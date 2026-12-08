"""계약: `docs/architecture/contracts/seasons.md` "데이터" `Season.question_set`,
마이그레이션 `0012`(#172).

- 리비전 id `"0012"`, `down_revision` `"0011"`.
- 이미 있는 시즌 행을 `"custom"`으로 채운다. NOT NULL, CHECK(네 값), DB `server_default` `"custom"`.
- `downgrade`는 열과 제약만 지운다(`0011` 상태로 돌아가고 다른 행·열은 그대로).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    KST,
    UTC,
    alembic_command,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)

BASE = datetime(2031, 1, 1, tzinfo=UTC)
QUESTION_SETS = {"year_end", "n_day_challenge", "relationship", "custom"}
# 0011의 seasons 열(question_set 없음) 한 행을 텍스트로.
SEASON_0011_ROW = (
    "CAST(ROW(id, owner_user_id, title, theme, object_type, reveal_at, visibility,"
    " invite_code, created_at) AS text)"
)


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def _execute(url: str, sql: str, params: dict[str, Any] | None = None) -> None:
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text(sql), params or {})
    finally:
        await eng.dispose()


async def version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def season_columns(url: str) -> dict[str, tuple[Any, ...]]:
    """seasons 열 이름 → (자료형, NULL 허용, 기본값)."""
    rows = await _rows(
        url,
        "SELECT column_name, data_type, is_nullable, column_default "
        "FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'seasons'",
    )
    return {r[0]: tuple(r[1:]) for r in rows}


async def season_constraints(url: str) -> set[tuple[str, str]]:
    """seasons 제약 (이름, 정의)."""
    rows = await _rows(
        url,
        "SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint "
        "WHERE conrelid = 'public.seasons'::regclass",
    )
    return {(r[0], r[1]) for r in rows}


async def all_rows(url: str) -> dict[str, list[tuple[Any, ...]]]:
    """users·seasons·questions의 모든 행(정렬)."""
    out: dict[str, list[tuple[Any, ...]]] = {}
    for table in ("users", "seasons", "questions"):
        rows = await _rows(url, f"SELECT CAST(t AS text) FROM {table} AS t")  # noqa: S608
        out[table] = sorted(rows)
    return out


async def seed(url: str, n: int = 3) -> list[uuid.UUID]:
    """0011 스키마에 계정 하나와 시즌 n개(질문 하나씩), 주인 없는 시즌 하나를 SQL로 넣는다."""
    owner = uuid.uuid4()
    await _execute(
        url, "INSERT INTO users (id, created_at) VALUES (:id, :at)", {"id": owner, "at": BASE}
    )
    ids: list[uuid.UUID] = []
    for i in range(n + 1):
        sid = uuid.uuid4()
        ids.append(sid)
        await _execute(
            url,
            "INSERT INTO seasons (id, owner_user_id, title, theme, object_type, reveal_at,"
            " visibility, invite_code, created_at) "
            "VALUES (:id, :owner, :title, :theme, 'tree', :reveal, :vis, :code, :at)",
            {
                "id": sid,
                "owner": owner if i < n else None,
                "title": f"시즌 {i}",
                "theme": None if i % 2 else "테마",
                "reveal": datetime(2031, 12, 25, 19, tzinfo=KST) + timedelta(days=i),
                "vis": ("link", "private", "public")[i % 3],
                "code": random_invite_code(),
                "at": BASE + timedelta(seconds=i),
            },
        )
        await _execute(
            url,
            "INSERT INTO questions (id, season_id, text, position, answer_phase)"
            " VALUES (:id, :sid, :t, 1, 'before_reveal')",
            {"id": uuid.uuid4(), "sid": sid, "t": f"질문 {i}"},
        )
    return ids


@pytest.fixture
async def at_0011(migrated: str, engine: Any) -> Any:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0011")
    try:
        yield url
    finally:
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "downgrade", "0011")
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_revision_0012_comes_right_after_0011_and_adds_question_set(at_0011: str) -> None:
    url = at_0011
    assert await version(url) == ["0011"]
    assert "question_set" not in await season_columns(url)
    run_alembic(url, "upgrade", "0012")
    assert await version(url) == ["0012"]
    assert "question_set" in await season_columns(url)
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0011"]


async def test_migration_0012_fills_existing_seasons_with_custom_and_keeps_everything_else(
    at_0011: str,
) -> None:
    url = at_0011
    ids = await seed(url)
    before = await all_rows(url)
    old_seasons = await _rows(url, f"SELECT {SEASON_0011_ROW} FROM seasons")  # noqa: S608
    run_alembic(url, "upgrade", "0012")
    got = dict(await _rows(url, "SELECT id, question_set FROM seasons"))
    assert got == dict.fromkeys(ids, "custom")
    new_seasons = await _rows(url, f"SELECT {SEASON_0011_ROW} FROM seasons")  # noqa: S608
    assert sorted(new_seasons) == sorted(old_seasons)
    after = await all_rows(url)
    assert after["users"] == before["users"]
    assert after["questions"] == before["questions"]


async def test_after_0012_question_set_is_not_null_text_with_a_custom_default(
    at_0011: str,
) -> None:
    url = at_0011
    run_alembic(url, "upgrade", "0012")
    data_type, nullable, default = (await season_columns(url))["question_set"]
    assert data_type == "text"
    assert nullable == "NO"
    assert default is not None and "'custom'" in default


async def test_after_0012_the_check_allows_only_the_four_question_sets(at_0011: str) -> None:
    url = at_0011
    [sid, *_] = await seed(url, 1)
    run_alembic(url, "upgrade", "0012")
    for value in sorted(QUESTION_SETS):  # 마지막 값은 year_end
        await _execute(
            url, "UPDATE seasons SET question_set = :v WHERE id = :id", {"v": value, "id": sid}
        )
    bad: list[str | None] = ["", "YEAR_END", "christmas", None]
    for wrong in bad:
        with pytest.raises(IntegrityError):
            await _execute(
                url, "UPDATE seasons SET question_set = :v WHERE id = :id", {"v": wrong, "id": sid}
            )
    assert await _rows(url, "SELECT question_set FROM seasons WHERE id = :id", {"id": sid}) == [
        ("year_end",)
    ]


async def test_migration_0012_downgrade_drops_only_the_column_and_its_constraint(
    at_0011: str,
) -> None:
    url = at_0011
    await seed(url)
    columns = await season_columns(url)
    constraints = await season_constraints(url)
    before = await all_rows(url)
    run_alembic(url, "upgrade", "0012")
    assert await season_constraints(url) != constraints, "0012는 CHECK 제약을 더한다"
    run_alembic(url, "downgrade", "0011")
    assert await version(url) == ["0011"]
    assert await season_columns(url) == columns
    assert await season_constraints(url) == constraints
    assert await all_rows(url) == before


async def test_migration_0012_downgrade_keeps_seasons_created_after_the_upgrade(
    at_0011: str,
) -> None:
    url = at_0011
    await seed(url, 1)
    run_alembic(url, "upgrade", "0012")
    sid = uuid.uuid4()
    await _execute(
        url,
        "INSERT INTO seasons (id, owner_user_id, title, object_type, reveal_at, visibility,"
        " invite_code, created_at, question_set) "
        "VALUES (:id, NULL, '늦은 시즌', 'tree', :reveal, 'link', :code, :at, 'year_end')",
        {"id": sid, "reveal": BASE + timedelta(days=9), "code": random_invite_code(), "at": BASE},
    )
    run_alembic(url, "downgrade", "0011")
    assert await _rows(url, "SELECT title FROM seasons WHERE id = :id", {"id": sid}) == [
        ("늦은 시즌",)
    ]


async def test_migration_0012_round_trip_ends_with_custom(at_0011: str) -> None:
    url = at_0011
    ids = await seed(url)
    run_alembic(url, "upgrade", "head")
    run_alembic(url, "downgrade", "0011")
    result = alembic_command(url, "upgrade", "head")
    assert result.returncode == 0, result.stdout + result.stderr
    got = dict(await _rows(url, "SELECT id, question_set FROM seasons"))
    assert got == dict.fromkeys(ids, "custom")
