"""계약: `docs/architecture/contracts/answers.md` "데이터"(#487, 닉네임 변경권은 12-17).

- `User.icon_change_tickets: int`: NOT NULL, ORM 기본값과 DB `server_default` 모두 `1`, CHECK
  `icon_change_tickets >= 0`.
- `icon_holds`: `icon_key`(빈 문자열이 아닌 문자열, UNIQUE), `user_id`(FK `users.id`
  `ON DELETE CASCADE`), `release_at`(시간대 있는 시각, NOT NULL).
- `User.nickname_change_tickets: int`: NOT NULL, ORM 기본값과 DB `server_default` 모두 `1`, CHECK
  `nickname_change_tickets >= 0`. `User.nickname_changed_at`은 지운다.
- 마이그레이션(번호는 머지 순서대로 `"0018"` 또는 `"0019"`): `users.icon_change_tickets`·
  `users.nickname_change_tickets`(이미 있는 계정은 모두 `1`)와 `icon_holds` 표를 만들고,
  `users.nickname_changed_at`과 그 CHECK를 지운다. `downgrade`는 더한 열·표를 지우고
  `nickname_changed_at`을 `NULL`로 다시 만든다(값은 되살리지 않는다). 올리기·내리기 모두 첫머리에
  `SET LOCAL lock_timeout = '2s'`(`0014`와 같은 규칙).

번호가 머지 순서로 정해지므로 리비전 id를 박지 않는다: head에서 한 단계씩 내려가며 `icon_holds`,
두 변경권 열, `nickname_changed_at`이 함께 바뀌는 단계를 찾는다. 단계 수에 상한을 두지 않고 이력의
끝(base)까지 찾으므로, 뒤에 리비전이 더해져도 그대로 맞는다. 그 단계의 아래 리비전을 `before`라
부른다. 다시 만든 `nickname_changed_at`의 CHECK는 계약이 정하지 않아 보지 않는다.
UNIQUE는 기본 키로 구현될 수 있으므로 제약 이름은 보지 않고 동작(중복 거절)만 본다.
"""

from __future__ import annotations

import asyncio
import subprocess
import time
import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import UTC, alembic_command, run_alembic, truncate_public_tables

BASE = datetime(2031, 1, 1, tzinfo=UTC)


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def _exec(url: str, sql: str, params: dict[str, Any] | None = None) -> None:
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text(sql), params or {})
    finally:
        await eng.dispose()


async def version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def columns(url: str, table: str) -> dict[str, tuple[str, str, str | None]]:
    rows = await _rows(
        url,
        "SELECT column_name::text, data_type::text, is_nullable::text, column_default::text "
        "FROM information_schema.columns WHERE table_schema = 'public' AND table_name = :t",
        {"t": table},
    )
    return {r[0]: (r[1], r[2], r[3]) for r in rows}


async def tables(url: str) -> set[str]:
    rows = await _rows(url, "SELECT tablename::text FROM pg_tables WHERE schemaname = 'public'")
    return {r[0] for r in rows}


async def has_icon_change(url: str) -> tuple[bool, bool, bool, bool]:
    """(icon_holds 있음, icon_change_tickets 있음, nickname_change_tickets 있음,
    nickname_changed_at 없음). head에서는 모두 참, 아래 리비전에서는 모두 거짓."""
    cols = await columns(url, "users")
    return (
        "icon_holds" in await tables(url),
        "icon_change_tickets" in cols,
        "nickname_change_tickets" in cols,
        "nickname_changed_at" not in cols,
    )


async def every_user(url: str) -> list[tuple[Any, ...]]:
    return await _rows(
        url, "SELECT id, nickname, nickname_key, icon_key, created_at FROM users ORDER BY id"
    )


async def insert_user(url: str, **values: Any) -> uuid.UUID:
    uid = uuid.uuid4()
    row = {"id": uid, "created_at": BASE, **values}
    cols = ", ".join(row)
    params = ", ".join(f":{c}" for c in row)
    await _exec(url, f"INSERT INTO users ({cols}) VALUES ({params})", row)  # noqa: S608
    return uid


ICON_A = {"icon_skin": 1, "icon_hair_style": 2, "icon_hair_color": 3, "icon_headwear": 0,
          "icon_headwear_color": 4, "icon_accessory": 0, "icon_accessory_color": 5,
          "icon_outfit_color": 6, "icon_scarf_color": 7}  # fmt: skip
ICON_B = {**ICON_A, "icon_skin": 2}


async def seed(url: str) -> list[uuid.UUID]:
    """닉네임·아이콘 있는 계정 둘과 닉네임 짓기 전 계정 하나(계약 밖)."""
    from tests.acceptance.support_icons import ICON_KEYS, icon_key_is_generated, icon_key_of

    out = []
    for nick, cols in (("이전계정", ICON_A), ("이전둘", ICON_B)):
        values: dict[str, Any] = {"nickname": nick, "nickname_key": nick, **cols}
        if not icon_key_is_generated():
            values["icon_key"] = icon_key_of({k: cols[f"icon_{k}"] for k in ICON_KEYS})
        out.append(await insert_user(url, **values))
    out.append(await insert_user(url))
    # 아래 리비전에서 센 바꾸기를 한 적 있는 계정(지울 열에 값이 있다).
    await _exec(
        url, "UPDATE users SET nickname_changed_at = :t WHERE id = :i", {"t": BASE, "i": out[0]}
    )
    return out


@pytest.fixture
async def before(migrated: str, engine: Any) -> Any:
    """head에서 한 단계씩 내려가 #487 리비전 바로 아래에 선 DB. (url, before, icon_rev)."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        assert await has_icon_change(url) == (True, True, True, True), "head가 #487 모양이 아니다"
        icon_rev: str | None = None
        while current := await version(url):  # base까지 내려가면 빈 목록이다
            run_alembic(url, "downgrade", "-1")
            state = await has_icon_change(url)
            if state == (False, False, False, False):
                [icon_rev] = current
                break
            assert state == (True, True, True, True), f"서로 다른 리비전에서 바뀐다: {state}"
        assert icon_rev is not None, "base까지 내려가도 #487 리비전을 찾지 못했다"
        [below] = await version(url)
        assert icon_rev in {"0018", "0019"}, icon_rev
        assert int(below) == int(icon_rev) - 1, (below, icon_rev)
        yield url, below, icon_rev
    finally:
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_the_icon_migration_gives_every_existing_account_one_ticket(before: Any) -> None:
    url, _below, icon_rev = before
    ids = await seed(url)
    users_before = await every_user(url)
    run_alembic(url, "upgrade", icon_rev)
    assert await version(url) == [icon_rev]
    rows = await _rows(url, "SELECT id, icon_change_tickets FROM users")
    assert {r[0]: r[1] for r in rows} == {i: 1 for i in ids}
    assert await every_user(url) == users_before
    assert await _rows(url, "SELECT count(*) FROM icon_holds") == [(0,)]


async def test_the_migration_gives_every_existing_account_one_nickname_ticket_and_drops_changed_at(
    before: Any,
) -> None:
    url, _below, icon_rev = before
    ids = await seed(url)  # ids[0]은 nickname_changed_at이 있는 계정
    users_before = await every_user(url)
    run_alembic(url, "upgrade", icon_rev)
    rows = await _rows(url, "SELECT id, nickname_change_tickets FROM users")
    assert {r[0]: r[1] for r in rows} == {i: 1 for i in ids}
    cols = await columns(url, "users")
    assert "nickname_changed_at" not in cols
    assert await every_user(url) == users_before
    tickets = cols["nickname_change_tickets"]
    assert tickets[0] in {"integer", "smallint", "bigint"} and tickets[1] == "NO", tickets
    assert tickets[2] is not None and "1" in tickets[2], tickets
    fresh = await insert_user(url)  # server_default 1
    assert await _rows(
        url, "SELECT nickname_change_tickets FROM users WHERE id = :i", {"i": fresh}
    ) == [(1,)]
    # 닉네임이 없는 계정도 0장으로 둘 수 있다(전의 nickname_changed_at CHECK 같은 묶임이 없다).
    await _exec(url, "UPDATE users SET nickname_change_tickets = 0 WHERE id = :i", {"i": ids[2]})
    for bad in (-1, None):
        with pytest.raises(DBAPIError):
            await _exec(
                url,
                "UPDATE users SET nickname_change_tickets = :n WHERE id = :i",
                {"n": bad, "i": ids[0]},
            )


async def test_after_the_icon_migration_the_column_and_table_have_the_contract_shape(
    before: Any,
) -> None:
    url, _below, icon_rev = before
    a, b, blank = await seed(url)
    run_alembic(url, "upgrade", icon_rev)
    tickets = (await columns(url, "users"))["icon_change_tickets"]
    assert tickets[0] in {"integer", "smallint", "bigint"} and tickets[1] == "NO", tickets
    assert tickets[2] is not None and "1" in tickets[2], tickets
    holds = await columns(url, "icon_holds")
    assert {"icon_key", "user_id", "release_at"} <= set(holds)
    assert holds["release_at"][:2] == ("timestamp with time zone", "NO")
    for part in ("skin", "hair_style", "outfit_color", "scarf_color"):
        assert all(part not in c for c in holds), f"icon_holds에 아이콘 값 열이 있다: {holds}"
    # 새 계정은 server_default로 1장.
    fresh = await insert_user(url)
    assert await _rows(
        url, "SELECT icon_change_tickets FROM users WHERE id = :i", {"i": fresh}
    ) == [(1,)]
    # CHECK >= 0, NOT NULL.
    await _exec(url, "UPDATE users SET icon_change_tickets = 0 WHERE id = :i", {"i": a})
    for bad in (-1, None):
        with pytest.raises(DBAPIError):
            await _exec(
                url, "UPDATE users SET icon_change_tickets = :n WHERE id = :i", {"n": bad, "i": a}
            )
    insert = "INSERT INTO icon_holds (icon_key, user_id, release_at) VALUES (:k, :u, :r)"
    await _exec(url, insert, {"k": "1.2.3.0.-.0.-.5", "u": a, "r": BASE})
    await _exec(url, insert, {"k": "1.2.3.0.-.0.-.4", "u": a, "r": BASE})  # 한 계정이 여럿
    with pytest.raises(DBAPIError):  # 같은 비교 키는 한 행
        await _exec(url, insert, {"k": "1.2.3.0.-.0.-.5", "u": b, "r": BASE})
    with pytest.raises(DBAPIError):  # 빈 문자열이 아니다
        await _exec(url, insert, {"k": "", "u": b, "r": BASE})
    with pytest.raises(DBAPIError):  # release_at NOT NULL
        await _exec(url, insert, {"k": "1.2.3.0.-.0.-.3", "u": b, "r": None})
    with pytest.raises(DBAPIError):  # FK
        await _exec(url, insert, {"k": "1.2.3.0.-.0.-.2", "u": uuid.uuid4(), "r": BASE})
    # 계정을 지우면 그 계정의 행도 함께 지워진다.
    await _exec(url, insert, {"k": "1.2.3.0.-.0.-.1", "u": blank, "r": BASE})
    await _exec(url, "DELETE FROM users WHERE id = :i", {"i": a})
    assert await _rows(url, "SELECT icon_key, user_id FROM icon_holds") == [
        ("1.2.3.0.-.0.-.1", blank)
    ]


async def test_downgrade_drops_what_it_added_restores_changed_at_as_null_and_upgrade_works_again(
    before: Any,
) -> None:
    url, below, icon_rev = before
    user_cols = await columns(url, "users")
    table_names = await tables(url)
    ids = await seed(url)
    users_before = await every_user(url)
    run_alembic(url, "upgrade", icon_rev)
    await _exec(url, "UPDATE users SET icon_change_tickets = 0 WHERE id = :i", {"i": ids[0]})
    await _exec(url, "UPDATE users SET nickname_change_tickets = 0 WHERE id = :i", {"i": ids[1]})
    await _exec(
        url,
        "INSERT INTO icon_holds (icon_key, user_id, release_at) VALUES (:k, :u, :r)",
        {"k": "0.0.0.0.-.0.-.0", "u": ids[0], "r": BASE},
    )
    run_alembic(url, "downgrade", below)
    assert await version(url) == [below]
    assert await columns(url, "users") == user_cols  # nickname_changed_at이 같은 모양으로 돌아온다
    assert await tables(url) == table_names
    assert await every_user(url) == users_before
    # 값은 되살리지 않는다: 모두 NULL.
    assert await _rows(url, "SELECT count(*) FROM users WHERE nickname_changed_at IS NOT NULL") == [
        (0,)
    ]
    run_alembic(url, "upgrade", icon_rev)
    rows = await _rows(url, "SELECT id, icon_change_tickets, nickname_change_tickets FROM users")
    assert {r[0]: (r[1], r[2]) for r in rows} == {i: (1, 1) for i in ids}  # 다시 올리면 모두 1장


# ---------------------------------------------------------------- 잠금 대기 상한 (lock_timeout 2초)

LOCK_WAIT_MIN = 1.5
LOCK_WAIT_MAX = 2.9
HOLD_RELEASE_SECONDS = 8.0
POLL_SECONDS = 0.02


async def _blocked_wait_while_users_is_held(
    url: str, *args: str
) -> tuple[subprocess.CompletedProcess[str], float | None]:
    """다른 연결이 `users`를 ACCESS SHARE로 쥔 동안 `alembic <args>`를 돌린다."""
    eng = create_engine(url)
    try:
        async with eng.connect() as holder:
            tx = await holder.begin()
            await holder.execute(text("LOCK TABLE users IN ACCESS SHARE MODE"))
            pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())
            task = asyncio.create_task(asyncio.to_thread(alembic_command, url, *args))
            first: float | None = None
            last: float | None = None
            deadline = time.monotonic() + HOLD_RELEASE_SECONDS
            async with eng.connect() as watcher:
                while not task.done() and time.monotonic() < deadline:
                    blocked = (
                        await watcher.execute(
                            text(
                                "SELECT count(*) FROM pg_stat_activity "
                                "WHERE :p = ANY(pg_blocking_pids(pid))"
                            ),
                            {"p": pid},
                        )
                    ).scalar_one()
                    await watcher.commit()
                    now = time.monotonic()
                    if blocked:
                        first = now if first is None else first
                        last = now
                    await asyncio.sleep(POLL_SECONDS)
            await tx.rollback()
            result = await task
    finally:
        await eng.dispose()
    wait = None if first is None or last is None else last - first
    return result, wait


@pytest.mark.parametrize("direction", ["upgrade", "downgrade"])
async def test_the_icon_migration_gives_up_on_a_held_users_lock_in_2s_and_changes_nothing(
    before: Any, direction: str
) -> None:
    url, below, icon_rev = before
    await seed(url)
    if direction == "downgrade":
        run_alembic(url, "upgrade", icon_rev)
    start_version = await version(url)
    user_cols = await columns(url, "users")
    table_names = await tables(url)
    users_before = await every_user(url)
    target = icon_rev if direction == "upgrade" else below
    result, wait = await _blocked_wait_while_users_is_held(url, direction, target)
    out = result.stdout + result.stderr
    assert result.returncode != 0, f"잠금을 기다려 성공했다(대기 {wait}초)\n{out}"
    assert "lock timeout" in out, out
    assert wait is not None, "users 잠금에 막힌 적이 없다"
    assert LOCK_WAIT_MIN <= wait <= LOCK_WAIT_MAX, wait
    assert await version(url) == start_version
    assert await columns(url, "users") == user_cols
    assert await tables(url) == table_names
    assert await every_user(url) == users_before
    run_alembic(url, direction, target)
    assert await version(url) == [target]
