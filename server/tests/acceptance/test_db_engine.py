"""계약: `app.db.session.create_engine(url, settings=None)` (#45).

출처: `server-foundation.md` "`app.db`".

- `settings`가 `None`이면 `DatabaseSettings()`의 기본값(환경 변수를 읽지 않은 값).
- 풀: 크기 `pool_size`, 추가 `max_overflow`, 대기 `pool_timeout_ms`.
- 이 엔진이 여는 모든 연결은 `lock_timeout = <lock_timeout_ms>ms`,
  `statement_timeout = <statement_timeout_ms>ms`(`SHOW lock_timeout`이 그 값, 예: `3s`, `250ms`).
- 엔진을 만들 때 DB에 접속하지 않는다.

풀 동작은 내부 속성 대신 "동시에 몇 개를 열 수 있고, 그다음 하나는 얼마 만에 포기하는가"로 본다.
"""

from __future__ import annotations

import asyncio
import time
from contextlib import AsyncExitStack
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import event, exc, text

# isort: split
from tests.acceptance.support_db_settings import (
    DB_ENV,
    RANGES,
    LockHolder,
    clear_db_env,
    create_engine,
    database_settings,
    run_async,
)

ADVISORY_KEY = 454545
UNREACHABLE_URL = "postgresql+asyncpg://nobody:pw@127.0.0.1:1/nodb"  # 포트 1: 연결 거부


@pytest.fixture(autouse=True)
def no_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_db_env(monkeypatch)


async def show(conn: Any, name: str) -> str:
    value: str = (await conn.execute(text(f"SHOW {name}"))).scalar_one()
    return value


async def setting_ms(conn: Any, name: str) -> tuple[str, str]:
    row = (
        await conn.execute(
            text("SELECT setting, unit FROM pg_settings WHERE name = :n"), {"n": name}
        )
    ).one()
    return str(row[0]), str(row[1])


def hold_back_timeouts(engine: Any) -> dict[str, str]:
    """엔진이 접속 때 보내는 두 시간 제한을 받아 두고, 그 둘 없이 접속하게 한다.

    두 값은 asyncpg `server_settings`로 간다(`docs/architecture/overview.md` "DB").
    돌려준 dict는 접속할 때 찬다.
    """
    sent: dict[str, str] = {}

    def do_connect(_dialect: Any, _record: Any, _cargs: Any, cparams: dict[str, Any]) -> None:
        rest = dict(cparams.get("server_settings") or {})
        for name in ("lock_timeout", "statement_timeout"):
            if name in rest:
                sent[name] = rest.pop(name)
        cparams["server_settings"] = rest

    event.listen(engine.sync_engine, "do_connect", do_connect)
    return sent


async def as_postgres_reads(
    conn: Any, name: str, sent: dict[str, str], expected_ms: int
) -> tuple[str, str]:
    """(엔진이 보낸 값, `expected_ms`)를 PostgreSQL이 해석한 모양(`194ms`, `1min`)으로 돌려준다.

    문장의 시간 제한은 문장이 시작할 때의 값으로 걸린다. 한 문장 안에서 바꾸고 끝에 `0`으로 되돌려서
    이 문장도, 다음 문장(롤백 포함)도 제한을 받지 않는다.
    """
    assert name in sent, f"엔진이 접속할 때 {name}을 보내지 않았다: {sent}"
    row = (
        await conn.execute(
            text(
                "SELECT set_config(:name, :sent, true), set_config(:name, :expected, true), "
                "set_config(:name, '0', true)"
            ),
            {"name": name, "sent": sent[name], "expected": f"{expected_ms}ms"},
        )
    ).one()
    return str(row[0]), str(row[1])


def sqlstate(err: BaseException) -> str | None:
    """DBAPIError에서 PostgreSQL SQLSTATE를 꺼낸다(드라이버 예외 사슬을 따라간다)."""
    seen: BaseException | None = getattr(err, "orig", None) or err
    while seen is not None:
        code = getattr(seen, "sqlstate", None) or getattr(seen, "pgcode", None)
        if isinstance(code, str):
            return code
        seen = seen.__cause__
    return None


async def open_connections(engine: Any, n: int, stack: AsyncExitStack) -> list[Any]:
    conns = []
    for _ in range(n):
        conn = await stack.enter_async_context(engine.connect())
        await conn.execute(text("SELECT 1"))
        conns.append(conn)
    return conns


async def time_to_pool_timeout(engine: Any, limit: float = 10.0) -> float:
    """빈 연결이 없을 때 하나 더 열려고 하면 풀 대기 시간 초과로 실패하기까지 걸린 시간.

    `limit`초 안에 포기하지 않으면 그 자체로 실패다(테스트가 오래 매달리지 않게).
    """
    started = time.monotonic()
    try:
        async with asyncio.timeout(limit):
            with pytest.raises(exc.TimeoutError):
                async with engine.connect() as conn:
                    await conn.execute(text("SELECT 1"))
    except TimeoutError:
        pytest.fail(f"풀이 {limit}s 안에 대기를 포기하지 않았다")
    return time.monotonic() - started


# ------------------------------------------------ 만들 때 접속하지 않는다


async def test_create_engine_does_not_connect_to_the_database() -> None:
    eng = create_engine(UNREACHABLE_URL, database_settings())
    try:
        with pytest.raises((OSError, exc.DBAPIError, exc.InterfaceError)):
            async with eng.connect() as conn:
                await conn.execute(text("SELECT 1"))
    finally:
        await eng.dispose()


async def test_create_engine_without_settings_does_not_connect_to_the_database() -> None:
    eng = create_engine(UNREACHABLE_URL, pass_settings=False)
    await eng.dispose()


# ------------------------------------------------ 풀 크기·추가·대기


async def test_engine_pool_opens_pool_size_plus_max_overflow_connections_then_waits_pool_timeout(
    migrated: str,
) -> None:
    eng = create_engine(
        migrated, database_settings(pool_size=2, max_overflow=1, pool_timeout_ms=200)
    )
    try:
        async with AsyncExitStack() as stack:
            await open_connections(eng, 3, stack)
            waited = await time_to_pool_timeout(eng)
        assert 0.15 <= waited < 1.5, waited
    finally:
        await eng.dispose()


async def test_engine_pool_with_zero_overflow_opens_only_pool_size_connections(
    migrated: str,
) -> None:
    eng = create_engine(
        migrated, database_settings(pool_size=1, max_overflow=0, pool_timeout_ms=100)
    )
    try:
        async with AsyncExitStack() as stack:
            await open_connections(eng, 1, stack)
            waited = await time_to_pool_timeout(eng)
        assert waited < 1.0, waited
    finally:
        await eng.dispose()


async def test_engine_pool_timeout_is_in_milliseconds(migrated: str) -> None:
    eng = create_engine(
        migrated, database_settings(pool_size=1, max_overflow=0, pool_timeout_ms=1200)
    )
    try:
        async with AsyncExitStack() as stack:
            await open_connections(eng, 1, stack)
            waited = await time_to_pool_timeout(eng)
        assert 1.1 <= waited < 3.0, waited
    finally:
        await eng.dispose()


async def test_engine_pool_hands_a_returned_connection_to_a_waiter_within_pool_timeout(
    migrated: str,
) -> None:
    eng = create_engine(
        migrated, database_settings(pool_size=1, max_overflow=0, pool_timeout_ms=3000)
    )
    try:
        holder = await eng.connect()
        await holder.execute(text("SELECT 1"))

        async def give_back() -> None:
            await asyncio.sleep(0.3)
            await holder.close()

        task = asyncio.create_task(give_back())
        async with eng.connect() as conn:
            assert (await conn.execute(text("SELECT 1"))).scalar_one() == 1
        await task
    finally:
        await eng.dispose()


async def test_engine_pool_keeps_pool_size_connections_after_overflow_is_returned(
    migrated: str,
) -> None:
    eng = create_engine(
        migrated, database_settings(pool_size=2, max_overflow=2, pool_timeout_ms=200)
    )
    try:
        async with AsyncExitStack() as stack:
            await open_connections(eng, 4, stack)
        # 계약: pool_size = 늘 들고 있는 연결 수. 추가로 연 연결은 돌려받으면 닫는다.
        assert eng.pool.checkedin() == 2
    finally:
        await eng.dispose()


async def test_create_engine_without_settings_uses_defaults_and_ignores_environment(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 환경 변수를 모두 다른 값으로 둬도 settings=None이면 기본값이다.
    monkeypatch.setenv(DB_ENV["pool_size"], "1")
    monkeypatch.setenv(DB_ENV["max_overflow"], "0")
    monkeypatch.setenv(DB_ENV["pool_timeout_ms"], "100")
    monkeypatch.setenv(DB_ENV["lock_timeout_ms"], "250")
    monkeypatch.setenv(DB_ENV["statement_timeout_ms"], "1500")
    eng = create_engine(migrated, pass_settings=False)
    try:
        async with AsyncExitStack() as stack:
            conns = await open_connections(eng, 15, stack)  # 5 + 10
            for conn in conns:
                assert await show(conn, "lock_timeout") == "3s"
                assert await show(conn, "statement_timeout") == "10s"
        assert eng.pool.checkedin() == 5
        assert eng.pool.timeout() == pytest.approx(5.0)
    finally:
        await eng.dispose()


async def test_create_engine_with_none_settings_uses_defaults(migrated: str) -> None:
    eng = create_engine(migrated, None)
    try:
        async with eng.connect() as conn:
            assert await show(conn, "lock_timeout") == "3s"
            assert await show(conn, "statement_timeout") == "10s"
        assert eng.pool.timeout() == pytest.approx(5.0)
    finally:
        await eng.dispose()


# ------------------------------------------------ 모든 연결의 세션 설정


async def test_engine_connections_show_lock_and_statement_timeouts_from_settings(
    migrated: str,
) -> None:
    eng = create_engine(migrated, database_settings(lock_timeout_ms=250, statement_timeout_ms=1500))
    try:
        async with eng.connect() as conn:
            assert await show(conn, "lock_timeout") == "250ms"
            assert await show(conn, "statement_timeout") == "1500ms"
    finally:
        await eng.dispose()


async def test_every_connection_of_the_engine_has_the_timeouts_including_overflow_and_reopened(
    migrated: str,
) -> None:
    eng = create_engine(
        migrated,
        database_settings(
            pool_size=2,
            max_overflow=2,
            pool_timeout_ms=500,
            lock_timeout_ms=750,
            statement_timeout_ms=4500,
        ),
    )
    try:
        async with AsyncExitStack() as stack:
            conns = await open_connections(eng, 4, stack)
            pids = set()
            for conn in conns:
                pids.add((await conn.execute(text("SELECT pg_backend_pid()"))).scalar_one())
                assert await show(conn, "lock_timeout") == "750ms"
                assert await show(conn, "statement_timeout") == "4500ms"
            assert len(pids) == 4
        # 연결을 버리고 새로 열어도 같다.
        async with eng.connect() as conn:
            await conn.invalidate()
        async with eng.connect() as conn:
            assert await show(conn, "lock_timeout") == "750ms"
            assert await show(conn, "statement_timeout") == "4500ms"
        # 트랜잭션을 롤백한 뒤 같은 연결을 다시 받아도 그대로다.
        async with eng.connect() as conn:
            await conn.execute(text("SELECT 1"))
            await conn.rollback()
            assert await show(conn, "lock_timeout") == "750ms"
        async with eng.begin() as conn:
            assert await show(conn, "statement_timeout") == "4500ms"
    finally:
        await eng.dispose()


async def test_session_from_create_sessionmaker_uses_the_engine_timeouts(migrated: str) -> None:
    from app.db.session import create_sessionmaker

    eng = create_engine(migrated, database_settings(lock_timeout_ms=300, statement_timeout_ms=900))
    try:
        async with create_sessionmaker(eng)() as s:
            assert (await s.execute(text("SHOW lock_timeout"))).scalar_one() == "300ms"
            assert (await s.execute(text("SHOW statement_timeout"))).scalar_one() == "900ms"
    finally:
        await eng.dispose()


@pytest.mark.parametrize("field", ["lock_timeout_ms", "statement_timeout_ms"])
@pytest.mark.parametrize("side", ["min", "max"])
async def test_engine_connections_carry_range_edge_timeouts(
    migrated: str, field: str, side: str
) -> None:
    lo, hi = RANGES[field]
    value = lo if side == "min" else hi
    eng = create_engine(migrated, database_settings(**{field: value}))
    pg_name = field.removesuffix("_ms")
    # 100ms는 세션에서 읽는 문장과 첫 연결의 문장에도 걸린다(#781). 보낸 값으로 견준다.
    held = hold_back_timeouts(eng) if (field, side) == ("statement_timeout_ms", "min") else None
    try:
        async with eng.connect() as conn:
            if held is not None:
                got, expected = await as_postgres_reads(conn, pg_name, held, value)
                assert got == expected
            else:
                assert await setting_ms(conn, pg_name) == (str(value), "ms")
    finally:
        await eng.dispose()


@settings(
    max_examples=25,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(
    lock_ms=st.integers(
        min_value=RANGES["lock_timeout_ms"][0], max_value=RANGES["lock_timeout_ms"][1]
    ),
    stmt_ms=st.integers(
        min_value=RANGES["statement_timeout_ms"][0], max_value=RANGES["statement_timeout_ms"][1]
    ),
)
def test_any_in_range_timeouts_are_the_session_settings_of_engine_connections(
    migrated: str, lock_ms: int, stmt_ms: int
) -> None:
    """세션에서 `SHOW`로 읽지 않는다(#781).

    작은 `statement_timeout`(예: 194ms)은 읽는 문장뿐 아니라 SQLAlchemy가 엔진의 첫 연결에서 스스로
    보내는 문장(`show standard_conforming_strings` 등)에도 걸려, 느린 러너에서 시험이 끊긴다.
    그래서 엔진이 세션을 열 때 보내는 값을 받고, 그 둘만 뺀 채 접속해서 PostgreSQL이 해석한 값을
    견준다. 실제 세션의 `SHOW`는 위의 예시 시험들이, 제한이 걸리는지는 아래 시험들이 본다.
    """

    async def check() -> dict[str, tuple[str, str]]:
        eng = create_engine(
            migrated,
            database_settings(pool_size=1, lock_timeout_ms=lock_ms, statement_timeout_ms=stmt_ms),
        )
        sent = hold_back_timeouts(eng)
        try:
            async with eng.connect() as conn:
                return {
                    "lock_timeout": await as_postgres_reads(conn, "lock_timeout", sent, lock_ms),
                    "statement_timeout": await as_postgres_reads(
                        conn, "statement_timeout", sent, stmt_ms
                    ),
                }
        finally:
            await eng.dispose()

    for name, (got, expected) in run_async(check).items():
        assert got == expected, name


# ------------------------------------------------ 시간 제한이 실제로 걸린다


async def test_engine_statement_timeout_cancels_a_longer_statement(migrated: str) -> None:
    eng = create_engine(migrated, database_settings(statement_timeout_ms=1000))
    try:
        async with eng.connect() as conn:
            # 드라이버는 BEGIN을 첫 execute 안에서 보낸다. 먼저 트랜잭션을 열어, 아래에서
            # 끊기는 것이 BEGIN이 아니라 pg_sleep이게 한다(#781).
            # 접속이나 BEGIN이 끊기면 raises 밖이라 시험이 실패한다.
            await conn.execute(text("SELECT 1"))
            started = time.monotonic()
            with pytest.raises(exc.DBAPIError) as excinfo:
                await conn.execute(text("SELECT pg_sleep(10)"))
            elapsed = time.monotonic() - started
        assert sqlstate(excinfo.value) == "57014"  # query_canceled
        assert 0.9 <= elapsed < 5, elapsed
    finally:
        await eng.dispose()


async def test_engine_statement_within_statement_timeout_finishes(migrated: str) -> None:
    eng = create_engine(migrated, database_settings(statement_timeout_ms=2000))
    try:
        async with eng.connect() as conn:
            await conn.execute(text("SELECT pg_sleep(0.3)"))
    finally:
        await eng.dispose()


async def test_engine_lock_timeout_stops_waiting_for_a_lock_held_elsewhere(migrated: str) -> None:
    eng = create_engine(
        migrated, database_settings(lock_timeout_ms=200, statement_timeout_ms=60000)
    )
    try:
        with LockHolder(
            migrated, [f"SELECT pg_advisory_xact_lock({ADVISORY_KEY})"], release_after=5
        ):
            async with eng.connect() as conn:
                started = time.monotonic()
                with pytest.raises(exc.DBAPIError) as excinfo:
                    await conn.execute(text(f"SELECT pg_advisory_xact_lock({ADVISORY_KEY})"))
                elapsed = time.monotonic() - started
        assert sqlstate(excinfo.value) == "55P03"  # lock_not_available
        assert 0.15 <= elapsed < 1.5, elapsed
    finally:
        await eng.dispose()


async def test_engine_gets_a_lock_released_within_lock_timeout(migrated: str) -> None:
    eng = create_engine(
        migrated, database_settings(lock_timeout_ms=3000, statement_timeout_ms=60000)
    )
    try:
        with LockHolder(
            migrated, [f"SELECT pg_advisory_xact_lock({ADVISORY_KEY})"], release_after=0.3
        ):
            async with eng.begin() as conn:
                await conn.execute(text(f"SELECT pg_advisory_xact_lock({ADVISORY_KEY})"))
    finally:
        await eng.dispose()
