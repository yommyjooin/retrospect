"""계약: `docs/architecture/contracts/cleanup-job.md` (#284) "API 응답이 바뀌지 않는다".

같은 DB 상태와 같은 요청·`clock`에 대해, API 서버의 `clock()`이 작업의 `now`보다 1일 미만으로
앞서거나 뒤처질 때 작업 실행 전후의 응답이 같다.

- `GET /auth/me`, `POST /auth/logout`: 남은 세션은 `200`·`204`, 지운 세션의 토큰은 전후 모두 `401`.
- `POST /auth/otp/request`, `POST /me/delete/otp`: 다시 받기 간격과 시간당·하루 횟수 판단
  (`202`·`429`, `Retry-After`)이 같다.
- `POST /auth/otp/verify`, `POST /me/delete`: 유효한 인증번호 판단이 같다.

작업 시계는 API 시계보다 `1일 - 1µs` 앞서거나, 같거나, `1일 - 1µs` 뒤처진다(`SKEWS`).
작업은 테스트의 이벤트 루프에서 `run_cleanup(sessionmaker, ...)`로 돌린다.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import new_phone
from tests.acceptance.support_cleanup import CLEAN_T0, DAY, US, cleanup_module
from tests.acceptance.support_delete import DeleteApi, assert_429

X = CLEAN_T0  # API 서버가 요청을 판단하는 시각
SEC = timedelta(seconds=1)
MINUTE = timedelta(minutes=1)
HOUR = timedelta(hours=1)
SKEWS = [DAY - US, timedelta(0), -(DAY - US)]
SKEW_IDS = ["job_ahead", "job_same", "job_behind"]


async def run_job(sessionmaker: Any, now: datetime) -> Any:
    return await cleanup_module().run_cleanup(sessionmaker, lambda: now)


def same(a: httpx.Response, b: httpx.Response) -> None:
    assert a.status_code == b.status_code, (a.text, b.text)
    assert a.content == b.content, (a.text, b.text)
    assert a.headers.get("retry-after") == b.headers.get("retry-after")
    assert a.headers.get("www-authenticate") == b.headers.get("www-authenticate")


def _login_at(dapi: DeleteApi, at: datetime) -> Any:
    dapi.clock.set(at)
    return dapi.person()


# ---------------------------------------------------------------- 세션


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_session_answers_are_the_same_before_and_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    session_life = 30 * DAY
    long_gone = _login_at(dapi, X - session_life - 2 * DAY)  # 만료 X - 2일
    just_expired = _login_at(dapi, X - session_life - US)  # 만료 X - 1µs
    expires_now = _login_at(dapi, X - session_life)  # 만료 X: 이미 만료
    live = _login_at(dapi, X - session_life + US)  # 만료 X + 1µs: 아직 유효
    fresh = _login_at(dapi, X - HOUR)
    dapi.clock.set(X)
    people = [long_gone, just_expired, expires_now, live, fresh]
    before = [dapi.me(p.token) for p in people]
    assert [r.status_code for r in before] == [401, 401, 401, 200, 200]

    await run_job(sessionmaker, X + skew)

    after = [dapi.me(p.token) for p in people]
    for a, b in zip(before, after, strict=True):
        same(a, b)
    # 로그아웃: 지운 세션과 만료 세션은 401, 남은 세션은 204.
    logouts = [dapi.logout(p.token) for p in people]
    assert [r.status_code for r in logouts] == [401, 401, 401, 204, 204]
    for r in logouts[:3]:
        same(r, before[0])


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_the_job_deletes_expired_sessions_created_by_the_api_by_the_contract_boundary(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    from sqlalchemy import text

    session_life = 30 * DAY
    _login_at(dapi, X - session_life - 2 * DAY)
    _login_at(dapi, X - session_life - US)
    _login_at(dapi, X - session_life)
    _login_at(dapi, X - session_life + US)
    dapi.clock.set(X)
    job_now = X + skew
    async with sessionmaker() as s:
        expires = list((await s.execute(text("SELECT expires_at FROM auth_sessions"))).scalars())
    expected = sum(1 for e in expires if e <= job_now - DAY)
    result = await run_job(sessionmaker, job_now)
    assert result.sessions_deleted == expected
    async with sessionmaker() as s:
        left = list((await s.execute(text("SELECT expires_at FROM auth_sessions"))).scalars())
    assert sorted(left) == sorted(e for e in expires if e > job_now - DAY)


# ---------------------------------------------------------------- 인증번호 요청 횟수


def _fill_day(dapi: DeleteApi, phone: str, first: datetime) -> None:
    """`first`부터 61초 간격으로 10번, 한 시간 뒤부터 다시 10번 수락받는다(하루 20번)."""
    for block in range(2):
        for k in range(10):
            dapi.clock.set(first + block * (HOUR + MINUTE) + k * 61 * SEC)
            r = dapi.request(phone)
            assert r.status_code == 202, r.text


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_daily_limit_answer_for_otp_request_is_the_same_before_and_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    phone = new_phone()
    # 오래된 수락(창 밖)과 하루 창 안의 20번. 창 안의 첫 수락은 X - 1일 + 10분.
    dapi.clock.set(X - 3 * DAY)
    assert dapi.request(phone).status_code == 202
    _fill_day(dapi, phone, X - DAY + 10 * MINUTE)
    dapi.clock.set(X)
    before = dapi.request(phone)
    assert_429(before)
    await run_job(sessionmaker, X + skew)
    after = dapi.request(phone)
    same(before, after)


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_daily_limit_window_edge_is_the_same_before_and_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    # 창 안의 첫 수락이 X - 1일 + 1µs: X에서 아직 세고, 1초 뒤 풀린다.
    phone = new_phone()
    _fill_day(dapi, phone, X - DAY + US)
    dapi.clock.set(X)
    before = dapi.request(phone)
    assert_429(before, retry_after=1)
    await run_job(sessionmaker, X + skew)
    same(before, dapi.request(phone))


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_resend_interval_answer_for_otp_request_is_the_same_before_and_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    phone = new_phone()
    dapi.clock.set(X - 5 * DAY)
    assert dapi.request(phone).status_code == 202
    dapi.clock.set(X - 30 * SEC)
    assert dapi.request(phone).status_code == 202
    dapi.clock.set(X)
    before = dapi.request(phone)
    assert_429(before, retry_after=30)
    await run_job(sessionmaker, X + skew)
    same(before, dapi.request(phone))


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_otp_request_accepted_after_the_job_when_only_old_requests_exist(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    # 두 번호의 기록이 같다. 하나는 작업 전, 하나는 작업 뒤에 요청한다.
    a, b = new_phone(), new_phone()
    for at in (X - 4 * DAY, X - 3 * DAY, X - DAY - SEC):
        dapi.clock.set(at)
        assert dapi.request(a).status_code == 202
        assert dapi.request(b).status_code == 202
    dapi.clock.set(X)
    before = dapi.request(a)
    await run_job(sessionmaker, X + skew)
    after = dapi.request(b)
    same(before, after)
    assert before.status_code == 202


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_delete_otp_request_limits_are_the_same_before_and_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    dapi.clock.set(X - 3 * DAY)
    p = dapi.person()
    dapi.clock.set(X - 30 * SEC)
    r = dapi.delete_otp(p.token)
    assert r.status_code == 202, r.text
    dapi.clock.set(X)
    before = dapi.delete_otp(p.token)
    assert_429(before, retry_after=30)
    await run_job(sessionmaker, X + skew)
    same(before, dapi.delete_otp(p.token))


# ---------------------------------------------------------------- 인증번호 확인


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_a_valid_login_code_is_still_valid_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    phone = new_phone()
    dapi.clock.set(X - 3 * DAY)
    dapi.issue(phone)
    dapi.clock.set(X - 179 * SEC)
    code = dapi.issue(phone)
    dapi.clock.set(X)
    await run_job(sessionmaker, X + skew)
    r = dapi.verify(phone, code)
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_an_old_login_code_is_invalid_before_and_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    phones = [new_phone(), new_phone()]
    dapi.clock.set(X - 3 * DAY)
    codes = [dapi.issue(ph) for ph in phones]
    dapi.clock.set(X)
    before = dapi.verify(phones[0], codes[0])
    await run_job(sessionmaker, X + skew)
    after = dapi.verify(phones[1], codes[1])
    same(before, after)
    assert before.status_code == 400


@pytest.mark.parametrize("skew", SKEWS, ids=SKEW_IDS)
async def test_a_valid_delete_code_still_deletes_the_account_after_the_job(
    dapi: DeleteApi, sessionmaker: Any, skew: timedelta
) -> None:
    dapi.clock.set(X - 3 * DAY)
    p = dapi.person()
    dapi.clock.set(X - 179 * SEC)
    code = dapi.delete_code(p, wait=False)
    dapi.clock.set(X)
    await run_job(sessionmaker, X + skew)
    r = dapi.delete_account(p.token, {"code": code})
    assert r.status_code == 204, r.text
