"""계약: `docs/architecture/contracts/answers.md` "데이터" 마이그레이션 `0010`(#76 2b, 0f09585).

- 리비전 id `"0010"`, `down_revision` `"0009"`.
- 이미 있는 행의 `nickname_key`를 새 규칙(U+0020도 뺌)으로 다시 계산하고, `nickname_changed_at` 열,
  `nickname_holds` 표, 닉네임 제안 요청 기록 표를 만든다.
- 다시 계산한 키가 둘 이상의 계정에서 같으면 업그레이드가 실패한다. 실패하면 0010이 바꾼 것은
  하나도 남지 않는다. 실패 메시지와 로그에는 닉네임·키의 글자가 나오지 않는다.
- `downgrade`는 키를 0009 규칙(0006 규칙, 띄어쓰기를 빼지 않음)으로 다시 계산하고
  더한 열·표를 지운다.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import SERVER_DIR, UTC, run_alembic, truncate_public_tables
from tests.acceptance.support_answers import (
    AnswerAppFactory,
    assert_error,
    nickname_key_0006,
    nickname_key_of,
)
from tests.acceptance.support_icons import fresh_icon, icon_columns

BASE = datetime(2031, 1, 1, tzinfo=UTC)


def alembic_result(url: str, *args: str) -> subprocess.CompletedProcess[str]:
    env = {**os.environ, "DATABASE_URL": url}
    return subprocess.run(  # noqa: S603
        [sys.executable, "-m", "alembic", *args],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def users_by_id(url: str) -> dict[uuid.UUID, tuple[str | None, str | None]]:
    rows = await _rows(url, "SELECT id, nickname, nickname_key FROM users")
    return {r[0]: (r[1], r[2]) for r in rows}


async def schema(url: str) -> tuple[set[str], set[str]]:
    """(public 테이블 이름, users 열 이름)."""
    tables = {
        r[0]
        for r in await _rows(
            url, "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
        )
    }
    columns = {
        r[0]
        for r in await _rows(
            url,
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'users'",
        )
    }
    return tables, columns


async def version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def seed(
    url: str, nicknames: Sequence[str | None], key: Any = nickname_key_0006
) -> list[uuid.UUID]:
    """0009 스키마에 계정을 SQL로 넣는다. 닉네임이 있으면 아이콘도 있다(0009 CHECK)."""
    ids = [uuid.uuid4() for _ in nicknames]
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            for uid, nick in zip(ids, nicknames, strict=True):
                values: dict[str, Any] = {"id": uid, "created_at": BASE}
                if nick is not None:
                    values |= {"nickname": nick, "nickname_key": key(nick)}
                    values |= icon_columns(fresh_icon())
                cols = ", ".join(values)
                params = ", ".join(f":{c}" for c in values)
                await conn.execute(text(f"INSERT INTO users ({cols}) VALUES ({params})"), values)  # noqa: S608
    finally:
        await eng.dispose()
    return ids


@pytest.fixture
async def at_0009(migrated: str, engine: Any) -> Any:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0009")
    try:
        yield url
    finally:
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "downgrade", "0009")
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


ROWS = ["포근한 털실", "Gini", "지 니", "A b C", "Hi️ there", "하늘"]


async def test_revision_0010_comes_right_after_0009_and_adds_the_column_and_holds_table(
    at_0009: str,
) -> None:
    url = at_0009
    tables, columns = await schema(url)
    assert "nickname_holds" not in tables and "nickname_changed_at" not in columns
    run_alembic(url, "upgrade", "0010")
    assert await version(url) == ["0010"]
    tables, columns = await schema(url)
    assert "nickname_holds" in tables
    assert "nickname_changed_at" in columns
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0009"]


async def test_migration_0010_recomputes_keys_without_spaces_and_keeps_nicknames(
    at_0009: str,
) -> None:
    url = at_0009
    ids = await seed(url, [*ROWS, None])
    run_alembic(url, "upgrade", "0010")
    users = await users_by_id(url)
    for uid, nick in zip(ids, ROWS, strict=False):
        assert users[uid] == (nick, nickname_key_of(nick)), nick
    assert users[ids[-1]] == (None, None)
    assert users[ids[0]][1] == "포근한털실"
    rows = await _rows(url, "SELECT nickname_changed_at FROM users")
    assert {r[0] for r in rows} == {None}
    assert await _rows(url, "SELECT * FROM nickname_holds") == []


@pytest.mark.parametrize(
    "pair",
    [
        pytest.param(["포근한털실", "포근한 털실"], id="knit"),
        pytest.param(["지니", "지 니"], id="jini"),
        pytest.param(["Gi Ni", "gini"], id="case-and-space"),
    ],
)
async def test_migration_0010_fails_when_two_accounts_differ_only_in_spaces_and_changes_nothing(
    at_0009: str, pair: list[str]
) -> None:
    url = at_0009
    ids = await seed(url, [*pair, "하늘", None])
    before = await users_by_id(url)
    before_schema = await schema(url)
    result = alembic_result(url, "upgrade", "0010")
    assert result.returncode != 0, "다시 계산한 키가 겹치면 업그레이드가 실패한다"
    assert await users_by_id(url) == before
    assert await version(url) == ["0009"]
    assert await schema(url) == before_schema

    # 겹치는 계정 하나를 사람이 정리하면 올라간다(실패 원인이 겹침이었다).
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text("DELETE FROM users WHERE id = :id"), {"id": ids[1]})
    finally:
        await eng.dispose()
    run_alembic(url, "upgrade", "0010")
    assert (await users_by_id(url))[ids[0]] == (pair[0], nickname_key_of(pair[0]))


@pytest.mark.parametrize(
    ("pair", "fragments"),
    [
        pytest.param(["Qzx wvk", "qzxwvk"], ["qzx", "wvk"], id="ascii"),
        pytest.param(["뷁뛟 쀍", "뷁뛟쀍"], ["뷁", "뛟", "쀍"], id="hangul"),
    ],
)
async def test_migration_0010_failure_output_contains_no_nickname_or_key_characters(
    at_0009: str, pair: list[str], fragments: list[str]
) -> None:
    url = at_0009
    await seed(url, pair)
    result = alembic_result(url, "upgrade", "0010")
    assert result.returncode != 0
    output = (result.stdout + result.stderr).lower()
    for fragment in fragments:
        assert fragment.lower() not in output, fragment
        assert fragment.encode("unicode_escape").decode().lower() not in output, fragment


async def test_migration_0010_downgrade_restores_keys_with_spaces_and_drops_what_it_added(
    at_0009: str,
) -> None:
    url = at_0009
    ids = await seed(url, [*ROWS, None])
    before_schema = await schema(url)
    run_alembic(url, "upgrade", "0010")
    # 0010에서 새 규칙으로 들어온 계정도 0009 규칙으로 되돌린다.
    [late] = await seed(url, ["늦은 계정 Ab"], key=nickname_key_of)
    run_alembic(url, "downgrade", "0009")
    users = await users_by_id(url)
    for uid, nick in zip(ids, ROWS, strict=False):
        assert users[uid] == (nick, nickname_key_0006(nick)), nick
    assert users[late] == ("늦은 계정 Ab", "늦은 계정 ab")
    assert users[ids[-1]] == (None, None)
    assert await schema(url) == before_schema


async def test_migration_0010_round_trip_ends_with_new_keys(at_0009: str) -> None:
    url = at_0009
    ids = await seed(url, ROWS)
    run_alembic(url, "upgrade", "head")
    run_alembic(url, "downgrade", "0009")
    run_alembic(url, "upgrade", "head")
    users = await users_by_id(url)
    for uid, nick in zip(ids, ROWS, strict=True):
        assert users[uid] == (nick, nickname_key_of(nick)), nick


async def test_after_migration_0010_an_existing_spaced_name_blocks_the_joined_one(
    at_0009: str, engine: Any, answer_app_factory: AnswerAppFactory
) -> None:
    url = at_0009
    await seed(url, ["포근한 털실"])
    run_alembic(url, "upgrade", "head")
    await engine.dispose()
    api = answer_app_factory()
    p = api.person()
    for value in ("포근한털실", "포 근 한 털 실"):
        r = api.post_profile(p.token, {"nickname": value, "icon": fresh_icon()})
        assert_error(r, 409, "nickname_taken")
