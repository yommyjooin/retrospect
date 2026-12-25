"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/nickname`" 동시성 문장.

> 다른 계정의 `nickname_key`와 같으면 `409 nickname_taken`. 바뀌는 것은 없다.
> 동시성: 서로 다른 계정이 같은 키의 닉네임을 동시에 요청하면 정확히 하나만 `200`이고 나머지는
> `409 nickname_taken`이다(`503`이 아니다).

`test_nickname.py`의 동시 요청 테스트는 요청이 실제로 겹치지 않아도 통과한다. 여기서는 순서를 정해
겹침을 결정적으로 만든다(이슈 #52).

1. 옛 닉네임이 서로 다른 두 계정 중 먼저 가는 쪽(`first`)의 `users` 행 `nickname_key`가 바뀌는
   순간, 테스트가 걸어 둔 임시 트리거(AFTER UPDATE)가 테스트 연결이 쥔 advisory lock을 기다린다.
   즉 `first`의 트랜잭션은 닉네임을 바꾼 뒤 커밋 전에 붙잡힌다.
2. 그 상태를 `pg_locks`·`pg_blocking_pids`로 확인한 뒤, 다른 계정(`second`)이 같은 키의 새 닉네임을
   요청한다.
3. `second`의 요청이 끝나지 않았고 `second`의 DB 백엔드가 `first`의 백엔드 때문에 기다리는 것을
   확인한 뒤 잠금을 놓는다.

`first`는 이미 행을 바꿨으므로 `200`, `second`는 커밋된 `first`의 키와 겹치므로
`409 nickname_taken`.
`503`은 없다. 대기 확인에는 상한 시간이 있고, 넘으면 무엇을 기다렸는지 적고 실패한다.

구현 내부를 가정하지 않는다. DB 이름은 `docs/architecture/overview.md`의 `users`(`id`, `nickname`,
`nickname_key`)만 쓴다. 트리거·함수는 매 테스트의 `finally`에서 지운다.
"""

from __future__ import annotations

import asyncio
import contextlib
import time
import uuid
from collections.abc import Awaitable, Callable
from concurrent.futures import Future, ThreadPoolExecutor
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import (
    AnswerAppFactory,
    Person,
    assert_error,
    nickname_key_of,
    nickname_result,
)

# 두 정수 형식 advisory lock 키. 한 정수(bigint) 형식과는 키 공간이 다르고(`pg_locks.objsubid` 2),
# 값도 이 테스트에만 쓰는 임의 값이라 앱이 쓰는 잠금과 겹치지 않는다.
LOCK_K1 = 0x52_7E_57_52  # "R~WR"
LOCK_K2 = 52
TRIGGER = "zz_test52_hold_nickname_update"
FUNCTION = "zz_test52_hold_nickname_update_fn"
WAIT_LIMIT = 20.0  # 초. 대기 상태 확인의 상한.
POLL = 0.02


async def _install_hold_trigger(engine: Any, held_user_id: str) -> None:
    """`held_user_id` 행의 `nickname_key`가 바뀌면 커밋 전에 advisory lock을 기다리게 한다."""
    uid = str(uuid.UUID(held_user_id))  # UUID 형식 확인 뒤 리터럴로 넣는다(DDL은 바인드 불가).
    # 강제 종료된 이전 실행이 남긴 잔재가 있어도 막히지 않게 먼저 지운다.
    await _drop_hold_trigger(engine)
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
                f"WHEN (NEW.id = '{uid}'::uuid "
                f"AND NEW.nickname_key IS DISTINCT FROM OLD.nickname_key) "
                f"EXECUTE FUNCTION {FUNCTION}()"
            )
        )


async def _drop_hold_trigger(engine: Any) -> None:
    async with engine.begin() as conn:
        await conn.execute(text("SET LOCAL lock_timeout = '15s'"))
        await conn.execute(text(f"DROP TRIGGER IF EXISTS {TRIGGER} ON users"))
        await conn.execute(text(f"DROP FUNCTION IF EXISTS {FUNCTION}()"))


async def _wait_for[T](
    what: str,
    probe: Callable[[], Awaitable[T | None]],
    fail_if: Callable[[], str | None] = lambda: None,
    last_seen: Callable[[], str] = lambda: "",
) -> T:
    """`probe()`가 None이 아닌 값을 돌려줄 때까지 기다린다.

    상한(`WAIT_LIMIT`)을 넘거나 `fail_if()`가 이유를 돌려주면 `last_seen()`을 붙여 실패한다.
    """
    deadline = time.monotonic() + WAIT_LIMIT
    while True:
        found = await probe()
        if found is not None:
            return found
        reason = fail_if()
        if reason is not None:
            pytest.fail(f"{what}을(를) 기다리는 중 실패: {reason}{last_seen()}")
        if time.monotonic() > deadline:
            pytest.fail(f"{WAIT_LIMIT}초 안에 {what} 상태가 되지 않았다{last_seen()}")
        await asyncio.sleep(POLL)


async def _backend_waiting_on_test_lock(engine: Any, holder_pid: int) -> int | None:
    """테스트 advisory lock을 기다리고(granted=false), 그 원인이 `holder_pid`인 백엔드."""
    async with engine.connect() as conn:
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
                {"k1": LOCK_K1, "k2": LOCK_K2, "holder": holder_pid},
            )
        ).all()
    assert len(rows) <= 1, f"테스트 잠금을 기다리는 백엔드는 하나뿐이어야 한다: {rows}"
    return int(rows[0][0]) if rows else None


async def _backends_blocked_by(engine: Any, pid: int) -> list[tuple[int, str | None]]:
    """`pid` 때문에 기다리는 백엔드와 그 대기 종류(`wait_event_type`)."""
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT a.pid, a.wait_event_type FROM pg_stat_activity a "
                    "WHERE a.datname = current_database() AND a.pid <> pg_backend_pid() "
                    "AND :pid = ANY(pg_blocking_pids(a.pid))"
                ),
                {"pid": pid},
            )
        ).all()
    return [(int(r[0]), r[1]) for r in rows]


async def _rows_with_key(engine: Any, key: str) -> list[str]:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(text("SELECT id FROM users WHERE nickname_key = :k"), {"k": key})
        ).all()
    return [str(r[0]) for r in rows]


async def _stored(engine: Any, user_id: str) -> tuple[str | None, str | None]:
    async with engine.connect() as conn:
        nick, key = (
            await conn.execute(
                text("SELECT nickname, nickname_key FROM users WHERE id = :id"),
                {"id": uuid.UUID(user_id)},
            )
        ).one()
    return nick, key


async def _assert_no_leftovers(engine: Any) -> None:
    """임시 트리거·함수와 테스트 advisory lock이 이 DB에 남아 있지 않다."""
    async with engine.connect() as conn:
        triggers = (
            await conn.execute(
                text("SELECT tgname FROM pg_trigger WHERE tgname = :n"), {"n": TRIGGER}
            )
        ).all()
        functions = (
            await conn.execute(
                text("SELECT proname FROM pg_proc WHERE proname = :n"), {"n": FUNCTION}
            )
        ).all()
        held = (
            await conn.execute(
                text(
                    "SELECT l.pid FROM pg_locks l WHERE l.locktype = 'advisory' "
                    "AND l.classid = :k1 AND l.objid = :k2 AND l.objsubid = 2 "
                    "AND l.database = "
                    "(SELECT oid FROM pg_database WHERE datname = current_database()) "
                ),
                {"k1": LOCK_K1, "k2": LOCK_K2},
            )
        ).all()
    assert (triggers, functions, held) == ([], [], []), (triggers, functions, held)


def _response_or_none(f: Future[httpx.Response]) -> str | None:
    if not f.done():
        return None
    try:
        r = f.result()
    except Exception as e:  # 실패 메시지로 그대로 보여 준다
        return f"요청이 예외로 끝났다: {e!r}"
    return f"요청이 이미 응답했다: {r.status_code} {r.text}"


@pytest.mark.parametrize("held", ["A", "B"])
@pytest.mark.parametrize(
    ("first_value", "second_value"),
    [("같은새이름", "같은새이름"), ("Gini", "\uff27\uff29\uff2e\uff29")],  # 둘째는 전각 GINI
    ids=["same-value", "same-key-other-spelling"],
)
async def test_another_account_asking_for_the_same_key_while_the_first_is_uncommitted_gets_409(
    answer_app_factory: AnswerAppFactory,
    auth_db: Any,
    held: str,
    first_value: str,
    second_value: str,
) -> None:
    first_app = answer_app_factory()
    second_app = answer_app_factory()  # 앱마다 TestClient의 이벤트 루프가 따로 돈다.
    a: Person = first_app.person("옛닉A")
    b: Person = first_app.person("옛닉B")
    first, second = (a, b) if held == "A" else (b, a)
    first_old, second_old = first.nickname, second.nickname
    assert first_old is not None and second_old is not None and first_old != second_old
    key = nickname_key_of(first_value)
    # 두 값은 서로 다른 글자일 수 있지만 계약 규칙으로 키가 같다.
    second_stored = nickname_result(second_value)
    assert second_stored is not None and nickname_key_of(second_stored) == key

    pool = ThreadPoolExecutor(max_workers=2)
    first_f: Future[httpx.Response] | None = None
    second_f: Future[httpx.Response] | None = None
    holder: Any = None
    released = False
    try:
        await _install_hold_trigger(auth_db, first.user_id)
        holder = await auth_db.connect()
        await holder.execute(
            text("SELECT pg_advisory_lock(:k1, :k2)"), {"k1": LOCK_K1, "k2": LOCK_K2}
        )
        holder_pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())

        # 1. first: 닉네임을 바꾼 뒤 커밋 전에 트리거에서 테스트 잠금을 기다린다.
        first_f = pool.submit(first_app.put_nickname, first.token, {"nickname": first_value})
        first_pid = await _wait_for(
            "먼저 보낸 요청의 DB 백엔드가 트리거에서 테스트 잠금을 기다리는",
            lambda: _backend_waiting_on_test_lock(auth_db, holder_pid),
            lambda: _response_or_none(first_f),
        )
        assert not first_f.done(), "먼저 보낸 요청은 잠금을 놓기 전에 끝나면 안 된다"

        # 2. second: 같은 키의 새 닉네임. first가 커밋 전이므로 first 때문에 기다리게 된다.
        second_f = pool.submit(second_app.put_nickname, second.token, {"nickname": second_value})

        # 겹침이 성립하는 상태는 둘 중 하나다.
        # (a) second의 백엔드가 first의 백엔드 때문에 Lock 대기 중.
        # (b) second가 이미 `409 nickname_taken`으로 끝났고 first는 아직 테스트 잠금을 기다린다
        #     (계약상 나중 요청의 올바른 응답이다). 그 밖의 이른 응답(200, 503 등)은 실패.
        # `wait_event_type`은 잠금 줄에 선 것보다 조금 늦게 채워진다. `pg_stat_activity`는 열끼리
        # 맞추지 않으므로(문서 "ephemeral discrepancies") `Lock`이 될 때까지 다시 본다(#760).
        blocked: list[tuple[int, str | None]] = []

        async def second_overlapped() -> str | None:
            nonlocal blocked
            blocked = [
                p for p in await _backends_blocked_by(auth_db, first_pid) if p[0] != holder_pid
            ]
            if blocked:
                assert len(blocked) == 1, f"first 때문에 기다리는 백엔드는 second 하나뿐: {blocked}"
                if blocked[0][1] != "Lock":
                    return None
                assert not second_f.done(), _response_or_none(second_f)
                return "waiting"
            return "answered-409" if second_answered_409() else None

        def second_answered_409() -> bool:
            if not second_f.done() or second_f.exception() is not None:
                return False
            r = second_f.result()
            return r.status_code == 409 and r.json() == {"error": "nickname_taken"}

        overlap = await _wait_for(
            "나중 요청이 먼저 보낸 요청의 백엔드 때문에 기다리거나 409로 끝난",
            second_overlapped,
            # probe 직후에 온 409는 실패가 아니다. 다음 probe가 (b)로 센다.
            lambda: None if second_answered_409() else _response_or_none(second_f),
            lambda: f" (마지막으로 본 (pid, wait_event_type): {blocked})",
        )
        assert overlap in {"waiting", "answered-409"}
        # 겹침 증거: 이 시점에 first는 끝나지 않았고 여전히 테스트 잠금을 기다린다.
        assert not first_f.done(), _response_or_none(first_f)
        assert await _backend_waiting_on_test_lock(auth_db, holder_pid) == first_pid

        # 3. 잠금을 놓는다.
        await holder.execute(
            text("SELECT pg_advisory_unlock(:k1, :k2)"), {"k1": LOCK_K1, "k2": LOCK_K2}
        )
        released = True
        first_r = await asyncio.wrap_future(first_f)
        second_r = await asyncio.wrap_future(second_f)
    finally:
        if holder is not None:
            if not released:
                await holder.execute(text("SELECT pg_advisory_unlock_all()"))
            await holder.close()
        for f in (first_f, second_f):
            if f is not None:
                # 정리 단계. 원래 실패를 가리지 않는다.
                with contextlib.suppress(Exception):
                    f.result(timeout=60)
        pool.shutdown(wait=True)
        await _drop_hold_trigger(auth_db)

    assert first_r.status_code != 503 and second_r.status_code != 503, (
        first_r.text,
        second_r.text,
    )
    assert first_r.status_code == 200, first_r.text
    assert first_r.json() == {"nickname": first_value, "nickname_changeable": False}
    assert_error(second_r, 409, "nickname_taken")

    assert await _rows_with_key(auth_db, key) == [first.user_id]
    assert await _stored(auth_db, first.user_id) == (first_value, key)
    assert await _stored(auth_db, second.user_id) == (second_old, nickname_key_of(second_old))
    assert first_app.get_nickname(second.token).json() == {"nickname": second_old}
    assert first_app.get_nickname(first.token).json() == {"nickname": first_value}
    await _assert_no_leftovers(auth_db)


async def test_no_hold_trigger_function_or_test_lock_is_left_in_the_database(
    auth_db: Any,
) -> None:
    """파일 안 실행 순서와 관계없이 성립한다(경쟁 테스트도 각자 끝에서 같은 것을 확인한다)."""
    await _assert_no_leftovers(auth_db)
