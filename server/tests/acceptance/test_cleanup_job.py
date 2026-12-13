"""계약: `docs/architecture/contracts/cleanup-job.md` (#284) `app.jobs.cleanup.run_cleanup`.

- 지울 세션: `expires_at <= now - 1일`. 지울 인증번호: `issued_at <= now - 2일`(목적, `used_at`,
  틀린 시도 수와 상관없음). 마이크로초까지 정확히 비교한다.
- 남는 행의 모든 열은 그대로, 다른 표(`users`, `auth_phone_states` 포함)도 그대로.
- `batch_size`: 한 트랜잭션은 한 표의 행을 `batch_size`개 이하로 지운다. 결과는 `batch_size`와
  상관없다. 1 이상의 `int`가 아니면 `ValueError`이고 아무것도 지우지 않는다.
- naive 시계는 `ValueError`이고 아무것도 지우지 않는다. `now`는 실행 시작에 한 번 읽는다.
- 멱등, 한 트랜잭션 DB 오류(실행이 멈추고 예외), 행동 이벤트 없음, 로그에 id·해시 없음.

행은 DB에 직접 넣는다(계약 밖에서 넣은 행). 시각은 실제 시스템 시각과 먼 값(2031)을 쓴다.
"""

from __future__ import annotations

import dataclasses
import inspect
import logging
import uuid
from datetime import datetime, timedelta, tzinfo
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import UTC
from tests.acceptance.support_cleanup import (
    CLEAN_T0,
    DAY,
    US,
    CleanupWorld,
    cleanup_module,
    delete_probe,
    other_tables,
    otp_rows,
    seed_otp,
    seed_phone_state,
    seed_session,
    session_rows,
)
from tests.acceptance.support_reveal import seed_answer, seed_season, seed_user

NOW = CLEAN_T0
HOUR = timedelta(hours=1)


async def run(sessionmaker: Any, now: datetime | Any, **kw: Any) -> Any:
    return await cleanup_module().run_cleanup(sessionmaker, lambda: now, **kw)


def counts(result: Any) -> tuple[int, int]:
    return (result.sessions_deleted, result.otps_deleted)


async def _world(engine: Any) -> CleanupWorld:
    """경계 근처와 먼 곳의 세션·인증번호, 다른 표의 행 몇 개."""
    w = CleanupWorld()
    users = [await seed_user(engine) for _ in range(3)]
    for i, off in enumerate(
        [
            -400 * DAY,
            -3 * DAY,
            -DAY - HOUR,
            -DAY - US,
            -DAY,  # 정확히 now - 1일: 지운다
            -DAY + US,  # 남는다
            -HOUR,
            -US,
            timedelta(0),  # 만료 = now: 남는다
            US,  # 아직 만료 전
            29 * DAY,
            DAY,
            -DAY - 7 * US,
        ]
    ):
        await w.add_session(engine, users[i % 3], NOW + off)
    purposes = ("login", "account_delete")
    for i, off in enumerate(
        [
            -900 * DAY,
            -2 * DAY - HOUR,
            -2 * DAY - US,
            -2 * DAY,  # 정확히 now - 2일: 지운다
            -2 * DAY + US,  # 남는다
            -DAY,
            -180 * 1_000_000 * US,
            timedelta(0),
            US,
            HOUR,
            -2 * DAY - 3 * US,
        ]
    ):
        at = NOW + off
        await w.add_otp(
            engine,
            at,
            purpose=purposes[i % 2],
            used_at=at + 5 * 1_000_000 * US if i % 3 == 0 else None,
            wrong_attempts=i % 6,
        )
    await seed_phone_state(engine, "ph-state-a", 3, None)
    await seed_phone_state(engine, "ph-state-b", 10, NOW - 400 * DAY)
    season = await seed_season(engine, reveal_at=NOW - 10 * DAY, owner=users[0])
    await seed_answer(engine, season.q_before, users[1], NOW - 20 * DAY)
    return w


async def _assert_after(engine: Any, w: CleanupWorld, now: datetime, before: Any) -> None:
    """지울 행만 사라지고, 남은 행의 모든 열과 다른 표는 그대로다."""
    s_before, o_before, others_before = before
    s_after = await session_rows(engine)
    o_after = await otp_rows(engine)
    assert set(s_after) == set(w.sessions) - w.due_sessions(now)
    assert set(o_after) == set(w.otps) - w.due_otps(now)
    assert {k: s_before[k] for k in s_after} == s_after
    assert {k: o_before[k] for k in o_after} == o_after
    assert await other_tables(engine) == others_before


async def _snapshot(engine: Any) -> Any:
    return (await session_rows(engine), await otp_rows(engine), await other_tables(engine))


# ---------------------------------------------------------------- 인터페이스


async def test_cleanup_run_result_is_a_frozen_dataclass_with_two_counts(
    auth_db: Any, sessionmaker: Any
) -> None:
    mod = cleanup_module()
    is_dataclass = dataclasses.is_dataclass(mod.CleanupRunResult)
    assert is_dataclass
    names = [f.name for f in dataclasses.fields(mod.CleanupRunResult)]
    assert names == ["sessions_deleted", "otps_deleted"]
    result: Any = await run(sessionmaker, NOW)
    same_class = result.__class__ is mod.CleanupRunResult
    assert same_class
    assert result == mod.CleanupRunResult(0, 0)
    assert type(result.sessions_deleted) is int
    assert type(result.otps_deleted) is int
    with pytest.raises(dataclasses.FrozenInstanceError):
        result.sessions_deleted = 1


def test_run_cleanup_is_async_and_batch_size_is_keyword_only_with_default_1000() -> None:
    fn = cleanup_module().run_cleanup
    assert inspect.iscoroutinefunction(fn)
    params = inspect.signature(fn).parameters
    assert list(params)[:2] == ["sessionmaker", "clock"]
    assert params["batch_size"].kind is inspect.Parameter.KEYWORD_ONLY
    assert params["batch_size"].default == 1000


# ---------------------------------------------------------------- 지울 행과 경계


async def test_only_due_sessions_and_otps_are_deleted_and_everything_else_is_unchanged(
    auth_db: Any, sessionmaker: Any
) -> None:
    w = await _world(auth_db)
    before = await _snapshot(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (len(w.due_sessions(NOW)), len(w.due_otps(NOW)))
    assert counts(result) == (6, 5)
    await _assert_after(auth_db, w, NOW, before)


async def test_session_expiring_exactly_one_day_before_now_is_deleted(
    auth_db: Any, sessionmaker: Any
) -> None:
    user = await seed_user(auth_db)
    sid = await seed_session(auth_db, user, NOW - DAY)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (1, 0)
    assert sid not in await session_rows(auth_db)


async def test_session_expiring_one_microsecond_after_now_minus_one_day_is_kept(
    auth_db: Any, sessionmaker: Any
) -> None:
    user = await seed_user(auth_db)
    sid = await seed_session(auth_db, user, NOW - DAY + US)
    before = await session_rows(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 0)
    assert await session_rows(auth_db) == before
    assert sid in before


@pytest.mark.parametrize(
    "offset",
    [timedelta(0), US, HOUR, 30 * DAY, -US, -HOUR, -DAY + US],
    ids=["expires_now", "plus_1us", "plus_1h", "plus_30d", "minus_1us", "minus_1h", "minus_1d_1us"],
)
async def test_sessions_not_expired_or_expired_less_than_a_day_ago_are_kept(
    auth_db: Any, sessionmaker: Any, offset: timedelta
) -> None:
    user = await seed_user(auth_db)
    await seed_session(auth_db, user, NOW + offset)
    before = await session_rows(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 0)
    assert await session_rows(auth_db) == before


async def test_otp_issued_exactly_two_days_before_now_is_deleted(
    auth_db: Any, sessionmaker: Any
) -> None:
    oid = await seed_otp(auth_db, NOW - 2 * DAY)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 1)
    assert oid not in await otp_rows(auth_db)


async def test_otp_issued_one_microsecond_after_now_minus_two_days_is_kept(
    auth_db: Any, sessionmaker: Any
) -> None:
    oid = await seed_otp(auth_db, NOW - 2 * DAY + US)
    before = await otp_rows(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 0)
    assert await otp_rows(auth_db) == before
    assert oid in before


@pytest.mark.parametrize(
    "offset",
    [-2 * DAY + US, -DAY, -DAY - HOUR, -180 * 1_000_000 * US, timedelta(0), US, DAY],
    ids=["minus_2d_1us", "minus_1d", "minus_25h", "minus_180s", "now", "plus_1us", "plus_1d"],
)
async def test_otps_issued_less_than_two_days_ago_or_in_the_future_are_kept(
    auth_db: Any, sessionmaker: Any, offset: timedelta
) -> None:
    await seed_otp(auth_db, NOW + offset, used_at=NOW + offset, wrong_attempts=5)
    before = await otp_rows(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 0)
    assert await otp_rows(auth_db) == before


@pytest.mark.parametrize("purpose", ["login", "account_delete"], ids=lambda p: p)
@pytest.mark.parametrize("used", [False, True], ids=["unused", "used"])
@pytest.mark.parametrize("wrong", [0, 3, 5], ids=lambda n: f"wrong{n}")
async def test_due_otps_are_deleted_whatever_their_purpose_use_and_wrong_attempts(
    auth_db: Any, sessionmaker: Any, purpose: str, used: bool, wrong: int
) -> None:
    issued = NOW - 2 * DAY
    due = await seed_otp(
        auth_db,
        issued,
        purpose=purpose,
        used_at=issued + 10 * 1_000_000 * US if used else None,
        wrong_attempts=wrong,
    )
    kept = await seed_otp(
        auth_db,
        issued + US,
        purpose=purpose,
        used_at=issued + 10 * 1_000_000 * US if used else None,
        wrong_attempts=wrong,
    )
    before = await otp_rows(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 1)
    assert await otp_rows(auth_db) == {kept: before[kept]}
    assert due not in await otp_rows(auth_db)


async def test_no_due_rows_gives_zero_counts_and_leaves_the_database_unchanged(
    auth_db: Any, sessionmaker: Any
) -> None:
    user = await seed_user(auth_db)
    await seed_session(auth_db, user, NOW - DAY + US)
    await seed_session(auth_db, user, NOW + DAY)
    await seed_otp(auth_db, NOW - 2 * DAY + US)
    await seed_phone_state(auth_db, "ph-only", 1, None)
    before = await _snapshot(auth_db)
    result = await run(sessionmaker, NOW)
    assert result == cleanup_module().CleanupRunResult(0, 0)
    assert await _snapshot(auth_db) == before


async def test_an_empty_database_gives_zero_counts(auth_db: Any, sessionmaker: Any) -> None:
    result = await run(sessionmaker, NOW)
    assert counts(result) == (0, 0)


async def test_users_and_phone_states_of_deleted_rows_are_not_touched(
    auth_db: Any, sessionmaker: Any
) -> None:
    user = await seed_user(auth_db)
    await seed_session(auth_db, user, NOW - 10 * DAY)
    await seed_otp(auth_db, NOW - 10 * DAY, phone_hash="ph-gone")
    await seed_phone_state(auth_db, "ph-gone", 9, NOW - 9 * DAY)
    others = await other_tables(auth_db)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (1, 1)
    assert await session_rows(auth_db) == {}
    assert await otp_rows(auth_db) == {}
    assert await other_tables(auth_db) == others
    assert len(others["users"]) == 1
    assert len(others["auth_phone_states"]) == 1


# ---------------------------------------------------------------- 시계


async def test_run_cleanup_uses_only_the_given_clock_not_the_system_time(
    auth_db: Any, sessionmaker: Any
) -> None:
    # 시계는 실제 시각(2026)보다 이르다. 2021 행은 실제로는 오래 지났지만 시계로는 미래다.
    past_now = datetime(2020, 1, 1, tzinfo=UTC)
    user = await seed_user(auth_db)
    old_s = await seed_session(auth_db, user, past_now - 2 * DAY)
    later_s = await seed_session(auth_db, user, datetime(2021, 1, 1, tzinfo=UTC))
    old_o = await seed_otp(auth_db, past_now - 3 * DAY)
    later_o = await seed_otp(auth_db, datetime(2021, 1, 1, tzinfo=UTC))
    result = await run(sessionmaker, past_now)
    assert counts(result) == (1, 1)
    assert set(await session_rows(auth_db)) == {later_s}
    assert set(await otp_rows(auth_db)) == {later_o}
    assert old_s not in await session_rows(auth_db)
    assert old_o not in await otp_rows(auth_db)


async def test_now_is_read_once_at_the_start_of_the_run(auth_db: Any, sessionmaker: Any) -> None:
    user = await seed_user(auth_db)
    due = [await seed_session(auth_db, user, NOW - DAY - i * US) for i in range(4)]
    soon_s = await seed_session(auth_db, user, NOW - DAY + US)
    due_o = [await seed_otp(auth_db, NOW - 2 * DAY - i * US) for i in range(4)]
    soon_o = await seed_otp(auth_db, NOW - 2 * DAY + US)
    calls: list[datetime] = []

    def ticking() -> datetime:
        value = NOW + len(calls) * DAY  # 부를 때마다 하루씩 간다
        calls.append(value)
        return value

    result = await cleanup_module().run_cleanup(sessionmaker, ticking, batch_size=1)
    assert calls, "clock을 한 번은 읽는다"
    assert counts(result) == (4, 4)
    assert set(await session_rows(auth_db)) == {soon_s}
    assert set(await otp_rows(auth_db)) == {soon_o}
    assert not set(due) & set(await session_rows(auth_db))
    assert not set(due_o) & set(await otp_rows(auth_db))


class _NoOffset(tzinfo):
    """`tzinfo`는 있지만 `utcoffset()`이 `None`인 시간대(naive로 본다)."""

    def utcoffset(self, dt: datetime | None) -> timedelta | None:
        return None

    def dst(self, dt: datetime | None) -> timedelta | None:
        return None

    def tzname(self, dt: datetime | None) -> str | None:
        return None


@pytest.mark.parametrize(
    "naive",
    [NOW.replace(tzinfo=None), NOW.replace(tzinfo=_NoOffset())],
    ids=["tzinfo_none", "utcoffset_none"],
)
async def test_a_naive_clock_is_a_value_error_and_deletes_nothing(
    auth_db: Any, sessionmaker: Any, naive: datetime
) -> None:
    await _world(auth_db)
    before = await _snapshot(auth_db)
    with pytest.raises(ValueError):
        await run(sessionmaker, naive)
    assert await _snapshot(auth_db) == before


# ---------------------------------------------------------------- batch_size


@pytest.mark.parametrize("batch_size", [1, 2, 3, 5, 1000], ids=lambda b: f"batch{b}")
async def test_batch_size_does_not_change_the_result(
    auth_db: Any, sessionmaker: Any, batch_size: int
) -> None:
    w = await _world(auth_db)
    before = await _snapshot(auth_db)
    result = await run(sessionmaker, NOW, batch_size=batch_size)
    assert counts(result) == (6, 5)
    await _assert_after(auth_db, w, NOW, before)


@pytest.mark.parametrize("batch_size", [1, 2, 3, 4], ids=lambda b: f"batch{b}")
async def test_one_transaction_deletes_at_most_batch_size_rows_of_one_table(
    auth_db: Any, sessionmaker: Any, batch_size: int
) -> None:
    user = await seed_user(auth_db)
    sessions = {await seed_session(auth_db, user, NOW - DAY - i * HOUR) for i in range(9)}
    otps = {await seed_otp(auth_db, NOW - 2 * DAY - i * HOUR) for i in range(7)}
    async with delete_probe(auth_db) as probe:
        result = await run(sessionmaker, NOW, batch_size=batch_size)
        deletes = await probe.deletes()
    assert counts(result) == (len(sessions), len(otps))
    per_tx: dict[tuple[int, str], int] = {}
    for _, table, tx in deletes:
        per_tx[(tx, table)] = per_tx.get((tx, table), 0) + 1
    assert sum(n for (_, t), n in per_tx.items() if t == "auth_sessions") == len(sessions)
    assert sum(n for (_, t), n in per_tx.items() if t == "otps") == len(otps)
    assert max(per_tx.values()) <= batch_size, per_tx
    assert await session_rows(auth_db) == {}
    assert await otp_rows(auth_db) == {}


@pytest.mark.parametrize(
    "batch_size",
    [0, -1, -1000, 1.5, 2.0, "10", None, True, False],
    ids=[
        "zero",
        "minus1",
        "minus1000",
        "float_1_5",
        "float_2_0",
        "str_10",
        "none",
        "bool_true",
        "bool_false",
    ],
)
async def test_batch_size_that_is_not_an_int_of_at_least_one_is_a_value_error_and_deletes_nothing(
    auth_db: Any, sessionmaker: Any, batch_size: Any
) -> None:
    await _world(auth_db)
    before = await _snapshot(auth_db)
    with pytest.raises(ValueError):
        await run(sessionmaker, NOW, batch_size=batch_size)
    assert await _snapshot(auth_db) == before


# ---------------------------------------------------------------- 멱등


async def test_running_again_with_the_same_clock_gives_zero_counts_and_changes_nothing(
    auth_db: Any, sessionmaker: Any
) -> None:
    w = await _world(auth_db)
    before = await _snapshot(auth_db)
    first = await run(sessionmaker, NOW)
    assert counts(first) == (6, 5)
    after_first = await _snapshot(auth_db)
    again = await run(sessionmaker, NOW)
    assert counts(again) == (0, 0)
    assert await _snapshot(auth_db) == after_first
    await _assert_after(auth_db, w, NOW, before)


async def test_a_later_run_deletes_only_rows_that_became_due_since(
    auth_db: Any, sessionmaker: Any
) -> None:
    w = await _world(auth_db)
    before = await _snapshot(auth_db)
    await run(sessionmaker, NOW)
    later = NOW + DAY
    newly_s = w.due_sessions(later) - w.due_sessions(NOW)
    newly_o = w.due_otps(later) - w.due_otps(NOW)
    assert newly_s and newly_o
    result = await run(sessionmaker, later)
    assert counts(result) == (len(newly_s), len(newly_o))
    await _assert_after(auth_db, w, later, before)


# ---------------------------------------------------------------- 한 트랜잭션 DB 오류


@pytest.mark.parametrize("fail_table", ["auth_sessions", "otps"], ids=lambda t: t)
async def test_a_db_error_stops_the_run_raises_and_keeps_already_committed_deletes(
    auth_db: Any, sessionmaker: Any, fail_table: str
) -> None:
    w = CleanupWorld()
    user = await seed_user(auth_db)
    for i in range(7):
        await w.add_session(auth_db, user, NOW - DAY - i * HOUR)
        await w.add_otp(auth_db, NOW - 2 * DAY - i * HOUR)
    await w.add_session(auth_db, user, NOW + DAY)
    await w.add_otp(auth_db, NOW - DAY)
    bad: object = (
        sorted(w.due_sessions(NOW), key=str)[3]
        if fail_table == "auth_sessions"
        else sorted(w.due_otps(NOW))[3]
    )
    before = await _snapshot(auth_db)
    async with delete_probe(auth_db, fail_table=fail_table, fail_id=bad) as probe:
        with pytest.raises(Exception):  # noqa: B017 - 계약은 예외 종류를 정하지 않는다
            await run(sessionmaker, NOW, batch_size=2)
        failed_at = await probe.failed_at()
        committed = await probe.deletes()
        s_rows = await session_rows(auth_db)
        o_rows = await otp_rows(auth_db)
    assert failed_at is not None, "실패시킨 행을 지우려 했다"
    # 실패한 트랜잭션의 행은 남는다.
    assert str(bad) in {str(k) for k in (*s_rows, *o_rows)}
    # 실행이 멈춘다: 실패 뒤에 커밋된 삭제가 없다(다른 표도 이어서 지우지 않는다).
    assert [n for n, _, _ in committed if n > failed_at] == []
    # 이미 커밋한 삭제는 남는다: 지워진 행 = 실패 전에 커밋된 삭제.
    gone_s = set(w.sessions) - set(s_rows)
    gone_o = set(w.otps) - set(o_rows)
    assert len(gone_s) == sum(1 for _, t, _ in committed if t == "auth_sessions")
    assert len(gone_o) == sum(1 for _, t, _ in committed if t == "otps")
    assert gone_s <= w.due_sessions(NOW)
    assert gone_o <= w.due_otps(NOW)
    # 남은 행의 열은 그대로.
    assert {k: before[0][k] for k in s_rows} == s_rows
    assert {k: before[1][k] for k in o_rows} == o_rows
    # 오류가 사라진 뒤 다시 돌리면 나머지를 지운다.
    again = await run(sessionmaker, NOW, batch_size=2)
    assert counts(again) == (
        len(w.due_sessions(NOW)) - len(gone_s),
        len(w.due_otps(NOW)) - len(gone_o),
    )
    await _assert_after(auth_db, w, NOW, before)


# ---------------------------------------------------------------- 기록


async def test_the_run_logs_no_event_and_no_ids_hashes_or_tokens(
    auth_db: Any, sessionmaker: Any, caplog: pytest.LogCaptureFixture
) -> None:
    user = await seed_user(auth_db)
    sid = await seed_session(auth_db, user, NOW - 3 * DAY)
    await seed_otp(auth_db, NOW - 3 * DAY, phone_hash="ph-marker-" + uuid.uuid4().hex)
    async with auth_db.connect() as conn:
        token_hash = (
            await conn.execute(
                text("SELECT token_hash FROM auth_sessions WHERE id = :i"), {"i": sid}
            )
        ).scalar_one()
        phone_hash, code_tag = (
            await conn.execute(text("SELECT phone_hash, code_tag FROM otps"))
        ).one()
    caplog.set_level(logging.DEBUG)
    result = await run(sessionmaker, NOW)
    assert counts(result) == (1, 1)
    assert [r for r in caplog.records if r.name.startswith("app.events")] == []
    from app.logs import format_record

    markers = {
        str(user),
        user.hex,
        str(sid),
        sid.hex,
        phone_hash,
        bytes(token_hash).hex(),
        bytes(code_tag).hex(),
    }
    for record in caplog.records:
        line = format_record(record) + record.getMessage()
        assert [m for m in markers if m in line] == [], line
