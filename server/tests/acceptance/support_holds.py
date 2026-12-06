"""한 요청의 트랜잭션을 커밋 직전에 붙잡아 두고 다른 요청을 겹치게 하는 도구(#76 2a 경쟁 테스트).

`test_nickname_race_same_new_nickname.py`(#52)와 같은 방법이다.
1. 테스트가 `users`에 임시 트리거(AFTER UPDATE)를 건다. 정한 계정의 행에서 정한 열이 바뀌면 트리거가
   테스트 연결이 쥔 advisory lock을 기다린다. 즉 그 요청의 트랜잭션은 행을 바꾼 뒤 커밋 전에 멈춘다.
2. 그 상태를 `pg_locks`로 확인한 뒤 다른 요청을 보낸다.
3. 다른 요청이 첫 요청 때문에 기다리거나 이미 응답한 것을 확인하고 잠금을 놓는다.

구현 내부를 가정하지 않는다. DB 이름은 계약의 `users`, `id`, `icon_key`, `nickname_key`만 쓴다.
트리거·함수는 `hold_updates`가 끝날 때 지운다.
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from concurrent.futures import Future
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

import httpx
import pytest
from sqlalchemy import text

LOCK_K1 = 0x52_7E_57_76  # 이 도구에만 쓰는 두 정수 advisory lock 키(#52 테스트와 다르다)
LOCK_K2 = 76
TRIGGER = "zz_test76_hold_profile_update"
FUNCTION = "zz_test76_hold_profile_update_fn"
WAIT_LIMIT = 20.0
POLL = 0.02


@dataclass
class Hold:
    engine: Any
    holder: Any
    holder_pid: int
    released: bool = False

    async def wait_until_held(self, f: Future[httpx.Response]) -> int:
        """붙잡힌 요청의 DB 백엔드 pid. 상한 안에 붙잡히지 않거나 요청이 끝나 버리면 실패한다."""

        async def probe() -> int | None:
            async with self.engine.connect() as conn:
                rows = (
                    await conn.execute(
                        text(
                            "SELECT l.pid FROM pg_locks l "
                            "WHERE l.locktype = 'advisory' AND NOT l.granted "
                            "AND l.classid = :k1 AND l.objid = :k2 AND l.objsubid = 2 "
                            "AND l.database = "
                            "(SELECT oid FROM pg_database WHERE datname = current_database()) "
                            "AND :holder = ANY(pg_blocking_pids(l.pid))"
                        ),
                        {"k1": LOCK_K1, "k2": LOCK_K2, "holder": self.holder_pid},
                    )
                ).all()
            assert len(rows) <= 1, rows
            return int(rows[0][0]) if rows else None

        return await wait_for("먼저 보낸 요청이 트리거에서 붙잡힌", probe, lambda: done_text(f))

    async def wait_until_overlapped(self, first_pid: int, f: Future[httpx.Response]) -> str:
        """나중 요청이 붙잡힌 요청 때문에 기다리거나 이미 응답했다."""

        async def probe() -> str | None:
            async with self.engine.connect() as conn:
                rows = (
                    await conn.execute(
                        text(
                            "SELECT a.pid FROM pg_stat_activity a "
                            "WHERE a.datname = current_database() AND a.pid <> pg_backend_pid() "
                            "AND a.pid <> :holder AND :pid = ANY(pg_blocking_pids(a.pid))"
                        ),
                        {"pid": first_pid, "holder": self.holder_pid},
                    )
                ).all()
            if rows:
                return "waiting"
            if f.done():
                return "answered"
            return None

        return await wait_for("나중 요청이 먼저 요청 때문에 기다리거나 응답한", probe)

    async def release(self) -> None:
        await self.holder.execute(
            text("SELECT pg_advisory_unlock(:k1, :k2)"), {"k1": LOCK_K1, "k2": LOCK_K2}
        )
        self.released = True


async def wait_for[T](
    what: str,
    probe: Callable[[], Awaitable[T | None]],
    fail_if: Callable[[], str | None] = lambda: None,
) -> T:
    deadline = time.monotonic() + WAIT_LIMIT
    while True:
        found = await probe()
        if found is not None:
            return found
        reason = fail_if()
        if reason is not None:
            pytest.fail(f"{what} 상태를 기다리는 중 실패: {reason}")
        if time.monotonic() > deadline:
            pytest.fail(f"{WAIT_LIMIT}초 안에 {what} 상태가 되지 않았다")
        await asyncio.sleep(POLL)


def done_text(f: Future[httpx.Response]) -> str | None:
    if not f.done():
        return None
    try:
        r = f.result()
    except Exception as e:  # 실패 메시지로 보여 준다
        return f"요청이 예외로 끝났다: {e!r}"
    return f"요청이 이미 응답했다: {r.status_code} {r.text}"


async def _drop(engine: Any) -> None:
    async with engine.begin() as conn:
        await conn.execute(text("SET LOCAL lock_timeout = '15s'"))
        await conn.execute(text(f"DROP TRIGGER IF EXISTS {TRIGGER} ON users"))
        await conn.execute(text(f"DROP FUNCTION IF EXISTS {FUNCTION}()"))


@asynccontextmanager
async def hold_updates(engine: Any, user_id: str, column: str) -> AsyncIterator[Hold]:
    """`user_id` 행의 `column`이 바뀌는 UPDATE를 커밋 전에 붙잡는다."""
    assert column in {"icon_key", "nickname_key"}, column
    uid = str(uuid.UUID(user_id))  # DDL은 바인드할 수 없어 형식을 확인한 뒤 리터럴로 넣는다
    await _drop(engine)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                f"CREATE FUNCTION {FUNCTION}() RETURNS trigger LANGUAGE plpgsql AS $$ "
                f"BEGIN PERFORM pg_advisory_xact_lock({LOCK_K1}, {LOCK_K2}); RETURN NEW; END $$"
            )
        )
        await conn.execute(
            text(
                f"CREATE TRIGGER {TRIGGER} AFTER UPDATE ON users FOR EACH ROW "
                f"WHEN (NEW.id = '{uid}'::uuid AND NEW.{column} IS DISTINCT FROM OLD.{column}) "
                f"EXECUTE FUNCTION {FUNCTION}()"
            )
        )
    holder = await engine.connect()
    hold: Hold | None = None
    try:
        await holder.execute(
            text("SELECT pg_advisory_lock(:k1, :k2)"), {"k1": LOCK_K1, "k2": LOCK_K2}
        )
        pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())
        hold = Hold(engine, holder, pid)
        yield hold
    finally:
        if hold is None or not hold.released:
            await holder.execute(text("SELECT pg_advisory_unlock_all()"))
        await holder.close()
        await _drop(engine)


async def assert_no_hold_leftovers(engine: Any) -> None:
    async with engine.connect() as conn:
        triggers = (
            await conn.execute(text("SELECT 1 FROM pg_trigger WHERE tgname = :n"), {"n": TRIGGER})
        ).all()
        functions = (
            await conn.execute(text("SELECT 1 FROM pg_proc WHERE proname = :n"), {"n": FUNCTION})
        ).all()
    assert (triggers, functions) == ([], []), (triggers, functions)
