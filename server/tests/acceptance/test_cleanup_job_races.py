"""계약: `docs/architecture/contracts/cleanup-job.md` (#284) "다른 트랜잭션이 잠근 행"·"동시성".

- 다른 연결이 지울 행을 `FOR UPDATE`로 쥐고 있어도 `run_cleanup`은 기다리지 않고 예외 없이
  끝난다. 그 행은 남고(세지 않는다) 다른 지울 행은 모두 지워진다. 놓은 뒤 다시 돌리면 지워진다.
- 여러 실행이 동시에 돌아도 예외가 없고, 모든 실행이 끝난 뒤 지울 행은 남지 않으며, 개수의 합은
  지운 행 수와 같다(한 행을 두 번 세지 않는다).
- 작업과 동시에 도는 API 요청은 `503`이 아니고 작업이 없을 때와 같은 응답이다.
- 계정 삭제와 동시에 돌아도 작업은 예외 없이 끝나고, 계정 삭제가 지운 행은 세지 않는다.

작업은 자기 엔진·이벤트 루프로 다른 스레드에서 돈다. 경쟁은 확률적이라 여러 판 겨룬다.
"""

from __future__ import annotations

import asyncio
import json
import random
import time
from collections.abc import Callable
from datetime import timedelta
from functools import partial
from typing import Any

import httpx
from sqlalchemy import text

# isort: split
from tests.acceptance.support import new_phone, run_concurrently, truncate_public_tables
from tests.acceptance.support_cleanup import (
    CLEAN_T0,
    DAY,
    US,
    CleanupWorld,
    fixed_clock,
    otp_rows,
    run_cleanup_blocking,
    seed_otp,
    session_rows,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_reveal import seed_user

NOW = CLEAN_T0
HOUR = timedelta(hours=1)
# "기다리지 않는다": 쥔 행이 있을 때의 실행 시간은 쥔 행이 없을 때보다 이만큼 넘게 길지 않다.
# 앱의 `lock_timeout`(3초)이나 짧게 줄인 잠금 대기(예: 1.5초)를 기다리는 구현을 걸러낸다.
HELD_EXTRA_SECONDS = 1.0


async def _seed_many(engine: Any, now: Any, n: int, rng: random.Random) -> CleanupWorld:
    w = CleanupWorld()
    users = [await seed_user(engine) for _ in range(4)]
    for i in range(n):
        await w.add_session(engine, users[i % 4], now - DAY - rng.randrange(0, 10**10) * US)
        await w.add_otp(engine, now - 2 * DAY - rng.randrange(0, 10**10) * US)
    for i in range(n // 3):  # 남을 행
        await w.add_session(engine, users[i % 4], now - DAY + rng.randrange(1, 10**10) * US)
        await w.add_otp(engine, now - 2 * DAY + rng.randrange(1, 10**10) * US)
    return w


# ---------------------------------------------------------------- 작업끼리


async def test_overlapping_runs_delete_every_due_row_once_and_their_counts_add_up(
    auth_db: Any, migrated: str
) -> None:
    rng = random.Random(284)  # noqa: S311 - 재현 가능한 배치
    for round_no in range(3):
        now = NOW + round_no * 100 * DAY
        await truncate_public_tables(auth_db)  # 앞 판의 남은 행이 이번 판의 지울 행이 되지 않게
        w = await _seed_many(auth_db, now, 60, rng)
        before_s, before_o = await session_rows(auth_db), await otp_rows(auth_db)
        due_s, due_o = w.due_sessions(now), w.due_otps(now)
        calls: list[Callable[[], Any]] = [
            partial(run_cleanup_blocking, migrated, fixed_clock(now), batch_size=b)
            for b in (1, 2, 3, 7, 1000)
        ]
        results = run_concurrently(calls)  # 어느 실행이 예외를 올리면 여기서 실패한다
        # 모든 실행이 끝난 뒤를 본다.
        assert sum(r.sessions_deleted for r in results) == len(due_s)
        assert sum(r.otps_deleted for r in results) == len(due_o)
        after_s, after_o = await session_rows(auth_db), await otp_rows(auth_db)
        assert after_s == {k: v for k, v in before_s.items() if k not in due_s}
        assert after_o == {k: v for k, v in before_o.items() if k not in due_o}


# ---------------------------------------------------------------- 잠근 행


async def test_rows_held_for_update_are_skipped_without_waiting_and_deleted_by_the_next_run(
    auth_db: Any, migrated: str
) -> None:
    rng = random.Random(2841)  # noqa: S311
    # 쥔 행이 없을 때의 실행 시간(같은 크기의 배치).
    await _seed_many(auth_db, NOW - 300 * DAY, 10, rng)
    started = time.monotonic()
    await asyncio.to_thread(run_cleanup_blocking, migrated, fixed_clock(NOW - 300 * DAY))
    baseline = time.monotonic() - started
    await truncate_public_tables(auth_db)
    user = await seed_user(auth_db)

    w = await _seed_many(auth_db, NOW, 10, rng)
    held_s = await w.add_session(auth_db, user, NOW - 2 * DAY)
    held_o = await w.add_otp(auth_db, NOW - 3 * DAY)
    due_s, due_o = w.due_sessions(NOW), w.due_otps(NOW)
    before_s = await session_rows(auth_db)
    before_o = await otp_rows(auth_db)

    async with auth_db.connect() as conn:
        tx = await conn.begin()
        await conn.execute(
            text("SELECT id FROM auth_sessions WHERE id = :i FOR UPDATE"), {"i": held_s}
        )
        await conn.execute(text("SELECT id FROM otps WHERE id = :i FOR UPDATE"), {"i": held_o})
        started = time.monotonic()
        result = await asyncio.to_thread(
            run_cleanup_blocking, migrated, fixed_clock(NOW), batch_size=3
        )
        elapsed = time.monotonic() - started
        # 쥔 채로 상태를 본다(다른 연결로 읽기는 막히지 않는다).
        s_rows = await session_rows(auth_db)
        o_rows = await otp_rows(auth_db)
        await tx.rollback()

    assert elapsed < baseline + HELD_EXTRA_SECONDS, (elapsed, baseline)
    assert (result.sessions_deleted, result.otps_deleted) == (len(due_s) - 1, len(due_o) - 1)
    assert s_rows == {k: v for k, v in before_s.items() if k not in due_s or k == held_s}
    assert o_rows == {k: v for k, v in before_o.items() if k not in due_o or k == held_o}

    # 놓은 뒤 다음 실행이 넘긴 행을 지운다.
    again = await asyncio.to_thread(run_cleanup_blocking, migrated, fixed_clock(NOW))
    assert (again.sessions_deleted, again.otps_deleted) == (1, 1)
    assert await session_rows(auth_db) == {k: v for k, v in before_s.items() if k not in due_s}
    assert await otp_rows(auth_db) == {k: v for k, v in before_o.items() if k not in due_o}


# ---------------------------------------------------------------- API와 함께


def _codes(results: list[Any]) -> list[tuple[int, str]]:
    return [(r.status_code, r.text) for r in results if isinstance(r, httpx.Response)]


async def test_api_requests_while_the_job_runs_are_never_503_and_answer_as_without_it(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    rng = random.Random(2842)  # noqa: S311
    for round_no in range(3):
        base = NOW + round_no * 100 * DAY
        dapi.clock.set(base - 40 * DAY)
        old = [dapi.person() for _ in range(4)]  # 세션은 base - 10일에 만료, 인증번호는 40일 전
        dapi.clock.set(base - HOUR)
        live = [dapi.person() for _ in range(6)]
        quitters = [dapi.person() for _ in range(3)]
        verifiers = [new_phone() for _ in range(3)]
        dapi.clock.set(base - 120 * 1_000_000 * US)
        codes = [dapi.issue(p) for p in verifiers]
        dapi.clock.set(base)
        await _seed_many(auth_db, base, 20, rng)
        calls: list[Callable[[], Any]] = []
        calls += [partial(dapi.me, p.token) for p in live]
        calls += [partial(dapi.me, p.token) for p in old]
        calls += [partial(dapi.logout, p.token) for p in quitters]
        calls += [partial(dapi.request, new_phone()) for _ in range(4)]
        calls += [partial(dapi.verify, ph, c) for ph, c in zip(verifiers, codes, strict=True)]
        calls.append(
            partial(
                run_cleanup_blocking,
                migrated,
                fixed_clock(base + DAY - US),  # 작업 시계가 API보다 1일 미만 앞선다
                batch_size=rng.choice([1, 2, 5]),
                delay=rng.uniform(0, 0.05),
            )
        )
        results = run_concurrently(calls)
        responses: list[httpx.Response] = results[:-1]
        statuses = [r.status_code for r in responses]
        assert 503 not in statuses, _codes(responses)
        n_live, n_old, n_quit, n_req = len(live), len(old), len(quitters), 4
        expected = (
            [200] * n_live + [401] * n_old + [204] * n_quit + [202] * n_req + [200] * len(codes)
        )
        assert statuses == expected, _codes(responses)
        for p, r in zip(live, responses[:n_live], strict=True):
            assert r.json()["user"]["id"] == p.user_id


# ---------------------------------------------------------------- 계정 삭제와 함께


async def test_account_deletion_during_the_job_ends_without_error_and_rows_are_not_counted_twice(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    rng = random.Random(2843)  # noqa: S311
    for round_no in range(4):
        base = NOW + round_no * 100 * DAY
        dapi.clock.set(base - 40 * DAY)
        leavers = [dapi.person() for _ in range(3)]
        stayer = dapi.person()
        dapi.clock.set(base - HOUR)
        for p in [*leavers, stayer]:
            dapi.relogin(p)  # 옛 세션(base - 10일 만료)과 옛 인증번호(40일 전)가 지울 행이 된다
        dapi.clock.set(base)
        codes = [dapi.delete_code(p, wait=False) for p in leavers]
        # 계정 삭제와 상관없는 번호의 지울 인증번호(앱은 하루 창 밖의 행을 그 번호의 다음 수락 때
        # 지우므로, 작업만 지울 행은 직접 넣는다).
        seeded_o = {await seed_otp(auth_db, base - (3 + i) * DAY) for i in range(5)}
        rows_s = await session_rows(auth_db)
        job_now = base + rng.choice([timedelta(0), DAY - US])
        due_s = await _due_ids(auth_db, "auth_sessions", "expires_at", job_now - DAY)
        due_o = await _due_ids(auth_db, "otps", "issued_at", job_now - 2 * DAY)
        assert due_s and due_o
        calls: list[Callable[[], Any]] = [
            partial(dapi.delete_account, p.token, {"code": c})
            for p, c in zip(leavers, codes, strict=True)
        ]
        calls.append(
            partial(
                run_cleanup_blocking,
                migrated,
                fixed_clock(job_now),
                batch_size=rng.choice([1, 2, 1000]),
                delay=rng.uniform(0, 0.05),
            )
        )
        results = run_concurrently(calls)  # 작업이 예외를 올리면 여기서 실패한다
        responses: list[httpx.Response] = results[:-1]
        job = results[-1]
        assert [r.status_code for r in responses] == [204] * len(leavers), _codes(responses)
        after_s, after_o = await session_rows(auth_db), await otp_rows(auth_db)
        # 지울 행은 남지 않는다.
        assert not due_s & set(after_s)
        assert not due_o & set(after_o)
        # 계정 삭제가 지운 행(떠난 계정의 세션, 그 번호의 인증번호)은 작업이 세지 않을 수 있지만,
        # 작업이 센 수는 지울 행 수를 넘지 않는다(두 번 세지 않는다). 계정 삭제와 상관없는
        # 지울 행(남는 계정의 옛 세션·인증번호)은 작업이 지웠고 세었다.
        leaver_ids = {p.user_id for p in leavers}
        leaver_due_s = {k for k in due_s if json.loads(rows_s[k])["user_id"] in leaver_ids}
        assert len(due_s) - len(leaver_due_s) >= 1
        assert seeded_o <= due_o
        assert len(due_s) - len(leaver_due_s) <= job.sessions_deleted <= len(due_s)
        assert len(seeded_o) <= job.otps_deleted <= len(due_o)
        # 다시 돌리면 지울 것이 없다.
        again = await asyncio.to_thread(run_cleanup_blocking, migrated, fixed_clock(job_now))
        assert (again.sessions_deleted, again.otps_deleted) == (0, 0)


async def _due_ids(engine: Any, table: str, column: str, cutoff: Any) -> set[Any]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(f"SELECT id FROM {table} WHERE {column} <= :c"),  # noqa: S608 - 고정 이름
            {"c": cutoff},
        )
        return {r[0] for r in rows}
