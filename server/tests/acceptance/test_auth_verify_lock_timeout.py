"""계약: `server-foundation.md` 시간 제한과 동시성 문장의 예외(#45, #39 명확화 6e19676, 791806d).

- 요청 처리 중 잠금 대기 시간 초과(`lock_timeout`)는 DB 오류다: `503 {"error": "unavailable"}`이고
  그 트랜잭션은 아무것도 남기지 않는다(롤백).
- 동시성 문장의 "`503`이 아니다"는 잠금 순환(교착)으로 `503`이 나지 않는다는 뜻이다.
  앞선 트랜잭션이 순환 없이 `DB_LOCK_TIMEOUT_MS`보다 오래 잠금을 쥐면 `503`이고,
  동시성 문장의 예외다.

대상 경로는 계정이 있는 번호의 로그인 확인(`POST /auth/otp/verify`)이다. 확인은 저장된
인증번호(`otps`, `accounts-delete.md` 계약)를 읽어야 하므로, 앞선 트랜잭션이 그 표 전체를 쥐고
있으면 기다린다. 앞선 잠금은 앱과 무관한 별도 연결에서 `LOCK TABLE ... IN ACCESS EXCLUSIVE MODE`로
쥔다(`test_db_timeouts_app.py`와 같은 방식).

"아무것도 남기지 않는다"는 응답으로만 본다: 응답에 토큰이 없고, 잠금이 풀린 뒤 같은 인증번호가
그대로 성공한다(쓰이지 않았고, 틀린 시도·연속 실패 수에도 들어가지 않았다).
"""

from __future__ import annotations

import time
from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import Auth, AuthFactory, new_phone, wrong_code
from tests.acceptance.support_db_settings import DB_ENV, LockHolder, clear_db_env, table_name

UNAVAILABLE = {"error": "unavailable"}
# auth 계약: 인증번호당 틀린 시도 5번째에 그 인증번호는 무효가 된다.
WRONG_LIMIT = 5
# auth 계약: 한 번호의 연속 실패 수가 10이 되는 순간 그 번호는 잠긴다(429).
FAILURE_LOCK_LIMIT = 10


@pytest.fixture(autouse=True)
def no_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_db_env(monkeypatch)


def set_db_env(monkeypatch: pytest.MonkeyPatch, **values: int) -> None:
    for field, value in values.items():
        monkeypatch.setenv(DB_ENV[field], str(value))


def lock_otps_sql() -> list[str]:
    return [f'LOCK TABLE "{table_name("Otp")}" IN ACCESS EXCLUSIVE MODE']


def timed(call: Any) -> tuple[httpx.Response, float]:
    started = time.monotonic()
    r = call()
    return r, time.monotonic() - started


def assert_unavailable(r: httpx.Response) -> None:
    assert r.status_code == 503, (r.status_code, r.text)
    assert r.json() == UNAVAILABLE


def existing_account_with_fresh_code(auth: Auth) -> tuple[str, str, str]:
    """계정이 있는 번호와 그 계정 id, 지금 유효한 로그인 인증번호를 돌려준다."""
    phone = new_phone()
    body = auth.login(phone)
    assert body["is_new_user"] is True, body
    auth.clock.advance(timedelta(seconds=60))  # 다시 받기 간격
    code = auth.issue(phone)
    return phone, str(body["user"]["id"]), code


def assert_logs_into(auth: Auth, r: httpx.Response, user_id: str) -> None:
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user"]["id"] == user_id, body
    assert body["is_new_user"] is False, body
    me = auth.me(body["token"])
    assert me.status_code == 200, me.text
    assert me.json()["user"]["id"] == user_id


@pytest.mark.parametrize("code_kind", ["right", "wrong"])
def test_login_verify_held_past_db_lock_timeout_is_503_and_leaves_code_usable(
    migrated: str,
    monkeypatch: pytest.MonkeyPatch,
    auth_factory: AuthFactory,
    code_kind: str,
) -> None:
    set_db_env(monkeypatch, lock_timeout_ms=200, statement_timeout_ms=60000)
    auth = auth_factory()
    phone, user_id, code = existing_account_with_fresh_code(auth)
    sent = wrong_code(code) if code_kind == "wrong" else code

    # 잠금은 30초 뒤 스스로 풀린다. 확인이 기다리기만 하면(시간 제한 없음) 그때 200/400이 된다.
    # 틀린 시도가 세어졌다면 5번째에 인증번호가 무효가 되고, 연속 실패가 세어졌다면 10번째에
    # 번호가 잠기므로 10번 보낸다.
    with LockHolder(migrated, lock_otps_sql(), release_after=30):
        for i in range(max(WRONG_LIMIT, FAILURE_LOCK_LIMIT)):
            r, elapsed = timed(lambda: auth.verify(phone, sent))
            assert_unavailable(r)
            assert elapsed < 3.0, (i, elapsed)
            assert "token" not in r.text

    # 인증번호는 쓰이지 않았고 틀린 시도·연속 실패에도 들어가지 않았다: 맞는 code가 그대로 성공한다.
    assert_logs_into(auth, auth.verify(phone, code), user_id)


def test_login_verify_succeeds_after_a_lock_released_within_db_lock_timeout(
    migrated: str, monkeypatch: pytest.MonkeyPatch, auth_factory: AuthFactory
) -> None:
    # 시간 제한 안에 풀리는 잠금은 기다린 뒤 규칙대로 성공한다(503이 아니다).
    set_db_env(monkeypatch, lock_timeout_ms=4000, statement_timeout_ms=60000)
    auth = auth_factory()
    phone, user_id, code = existing_account_with_fresh_code(auth)
    with LockHolder(migrated, lock_otps_sql(), release_after=0.4) as holder:
        r = auth.verify(phone, code)
        answered_at = time.monotonic()
    assert holder.released_at is not None
    # 응답은 잠금이 풀린 뒤에 왔다(풀리기 전에 답하지 않았다).
    assert answered_at >= holder.released_at - 0.05, (answered_at, holder.released_at)
    assert_logs_into(auth, r, user_id)
