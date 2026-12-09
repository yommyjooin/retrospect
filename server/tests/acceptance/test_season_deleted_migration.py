"""계약: `docs/architecture/contracts/answers.md` "데이터" 마이그레이션 `0012`(#176),
`contracts/seasons.md` "지운 시즌".

- 리비전 id `"0012"`, `down_revision` `"0011"`.
- FK `answers.question_id → questions.id`를 `ON DELETE RESTRICT`로 바꾼다(전에는 `CASCADE`).
- `seasons.deleted_at`(시간대 있는 시각, NULL 허용)을 더한다. 기존 행은 `NULL`.
- `downgrade`는 FK를 `CASCADE`로 되돌리고 `deleted_at`을 지운다. 지운 시즌이 하나라도 있으면
  `downgrade`는 실패하고 아무것도 바꾸지 않는다.

데이터는 공개 API로 만든다(head에서 만들고 0011로 내렸다가 다시 올린다).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import alembic_command, run_alembic, truncate_public_tables
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_private import PrivateWorld, build_private_world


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


async def answer_question_fk(url: str) -> list[str]:
    """`answers.question_id` FK의 `confdeltype`('c' CASCADE, 'r' RESTRICT 등)."""
    rows = await _rows(
        url,
        # confdeltype은 "char"라 text로 바꿔 비교한다.
        "SELECT c.confdeltype::text FROM pg_constraint c "
        "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) "
        "WHERE c.conrelid = 'answers'::regclass AND c.contype = 'f' "
        "AND c.confrelid = 'questions'::regclass AND a.attname = 'question_id'",
    )
    return [r[0] for r in rows]


async def deleted_at_column(url: str) -> tuple[str, str] | None:
    """(is_nullable, data_type) 또는 열이 없으면 None."""
    rows = await _rows(
        url,
        "SELECT is_nullable, data_type FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'seasons' AND column_name = 'deleted_at'",
    )
    return (rows[0][0], rows[0][1]) if rows else None


async def seasons_without_deleted_at(url: str) -> dict[uuid.UUID, tuple[Any, ...]]:
    rows = await _rows(
        url,
        "SELECT id, owner_user_id, title, theme, reveal_at, invite_code, visibility, created_at "
        "FROM seasons",
    )
    return {r[0]: r[1:] for r in rows}


async def all_answers(url: str) -> set[tuple[Any, ...]]:
    return set(await _rows(url, "SELECT id, question_id, user_id, body, is_private FROM answers"))


async def all_questions(url: str) -> set[tuple[Any, ...]]:
    return set(await _rows(url, "SELECT id, season_id, text, position FROM questions"))


@pytest.fixture
async def mig(migrated: str, engine: Any, auth_db: Any) -> AsyncIterator[str]:
    """빈 DB, head 스키마. 끝나면 지운 시즌 표시를 지우고 비운 뒤 head로 되돌린다."""
    url = migrated
    try:
        yield url
    finally:
        await engine.dispose()
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "upgrade", "head")
        await engine.dispose()


def world(aapi: AnswerApi) -> PrivateWorld:
    return build_private_world(aapi)


# ================================================================ 리비전과 스키마


async def test_revision_0012_comes_right_after_0011_and_changes_the_fk_and_adds_deleted_at(
    mig: str,
) -> None:
    url = mig
    assert await answer_question_fk(url) == ["r"]
    assert await deleted_at_column(url) == ("YES", "timestamp with time zone")
    run_alembic(url, "downgrade", "0011")
    assert await version(url) == ["0011"]
    assert await answer_question_fk(url) == ["c"]
    assert await deleted_at_column(url) is None
    run_alembic(url, "upgrade", "0012")
    assert await version(url) == ["0012"]
    assert await answer_question_fk(url) == ["r"]
    assert await deleted_at_column(url) == ("YES", "timestamp with time zone")
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0011"]
    run_alembic(url, "upgrade", "head")


async def test_upgrading_to_0012_leaves_existing_seasons_not_deleted_and_keeps_every_row(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    url = mig
    world(aapi)
    seasons = await seasons_without_deleted_at(url)
    questions = await all_questions(url)
    answers = await all_answers(url)
    assert len(seasons) == 1 and len(answers) == 4
    await engine.dispose()
    run_alembic(url, "downgrade", "0011")
    assert await seasons_without_deleted_at(url) == seasons
    run_alembic(url, "upgrade", "0012")
    assert await seasons_without_deleted_at(url) == seasons
    assert await all_questions(url) == questions
    assert await all_answers(url) == answers
    deleted = await _rows(url, "SELECT deleted_at FROM seasons")
    assert deleted == [(None,)]


async def test_a_season_made_through_the_api_is_not_deleted(mig: str, aapi: AnswerApi) -> None:
    url = mig
    w = world(aapi)
    rows = await _rows(
        url, "SELECT deleted_at FROM seasons WHERE id = :id", {"id": uuid.UUID(w.season_id)}
    )
    assert rows == [(None,)]


async def test_downgrade_without_deleted_seasons_round_trips(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    url = mig
    world(aapi)
    seasons = await seasons_without_deleted_at(url)
    answers = await all_answers(url)
    await engine.dispose()
    for _ in range(2):
        run_alembic(url, "downgrade", "0011")
        run_alembic(url, "upgrade", "head")
    assert await seasons_without_deleted_at(url) == seasons
    assert await all_answers(url) == answers
    assert await answer_question_fk(url) == ["r"]


# ======================================================== 지운 시즌이 있으면 내리지 않는다


async def test_downgrade_fails_and_changes_nothing_when_a_deleted_season_exists(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    url = mig
    w = world(aapi)
    await _exec(
        url,
        "UPDATE seasons SET deleted_at = :t WHERE id = :id",
        {"t": aapi.clock(), "id": uuid.UUID(w.season_id)},
    )
    before_version = await version(url)
    before_seasons = await _rows(url, "SELECT * FROM seasons")
    before_answers = await all_answers(url)
    before_questions = await all_questions(url)
    await engine.dispose()

    result = alembic_command(url, "downgrade", "0011")
    assert result.returncode != 0, "지운 시즌이 있으면 downgrade는 실패한다"

    assert await version(url) == before_version
    assert await answer_question_fk(url) == ["r"]
    assert await deleted_at_column(url) == ("YES", "timestamp with time zone")
    assert await _rows(url, "SELECT * FROM seasons") == before_seasons
    assert await all_answers(url) == before_answers
    assert await all_questions(url) == before_questions

    # 지운 시즌이 없어지면(표시를 지우면) 내릴 수 있다: 실패 원인이 지운 시즌이었다.
    await _exec(url, "UPDATE seasons SET deleted_at = NULL")
    run_alembic(url, "downgrade", "0011")
    assert await version(url) == ["0011"]
    run_alembic(url, "upgrade", "head")
