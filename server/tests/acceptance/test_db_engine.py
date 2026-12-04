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
from sqlalchemy import exc, text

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
    try:
        async with eng.connect() as conn:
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
    async def check() -> tuple[tuple[str, str], tuple[str, str]]:
        eng = create_engine(
            migrated,
            database_settings(pool_size=1, lock_timeout_ms=lock_ms, statement_timeout_ms=stmt_ms),
        )
        try:
            async with eng.connect() as conn:
                return (
                    await setting_ms(conn, "lock_timeout"),
                    await setting_ms(conn, "statement_timeout"),
                )
        finally:
            await eng.dispose()

    lock, stmt = run_async(check)
    assert lock == (str(lock_ms), "ms")
    assert stmt == (str(stmt_ms), "ms")


# ------------------------------------------------ 시간 제한이 실제로 걸린다


async def test_engine_statement_timeout_cancels_a_longer_statement(migrated: str) -> None:
    eng = create_engine(migrated, database_settings(statement_timeout_ms=200))
    try:
        async with eng.connect() as conn:
            started = time.monotonic()
            with pytest.raises(exc.DBAPIError) as excinfo:
                await conn.execute(text("SELECT pg_sleep(3)"))
            elapsed = time.monotonic() - started
        assert sqlstate(excinfo.value) == "57014"  # query_canceled
        assert elapsed < 1.5, elapsed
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
