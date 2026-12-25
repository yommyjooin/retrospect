"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" → "데이터".

- `Question.added_by_user_id: UUID | None` — FK `users.id` `ON DELETE SET NULL`. 처음 `NULL`.
- CHECK: `added_by_user_id IS NULL OR answer_phase = 'before_reveal'`.
- 계정 삭제가 찾을 수 있게 `added_by_user_id`에 인덱스(모양은 db-reviewer. 여기서는 그 열이 맨 앞인
  인덱스가 있는지만 본다).
- 마이그레이션: 이미 있는 행은 `NULL`. `downgrade`는 더한 것을 지운다. 보탠 질문이 하나라도 있으면
  `downgrade`는 실패하고 아무것도 바꾸지 않는다.

리비전 번호는 계약이 정하지 않았다(PM이 구현 브리핑에서 정한다). 그래서 이 마이그레이션이
지금 head인 `0021` 뒤에 온다는 것만 가정하고 `downgrade 0021`로 내린다. 내리기 시험의 시즌은
보태기 마감을 정하지 않는다: 정한 마감도 내리기를 막는다(`test_contribute_deadline_migration.py`).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import alembic_command, run_alembic, truncate_public_tables
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_contribute import Contrib, make_cw

BASE = "0021"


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


async def column(url: str) -> tuple[str, str] | None:
    rows = await _rows(
        url,
        "SELECT is_nullable, data_type FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'questions' "
        "AND column_name = 'added_by_user_id'",
    )
    return (rows[0][0], rows[0][1]) if rows else None


async def version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


@pytest.fixture
async def mig(migrated: str, engine: Any, auth_db: Any) -> AsyncIterator[str]:
    """빈 DB, head 스키마. 끝나면 비우고 head로 되돌린다."""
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


# ---------------------------------------------------------------- 모양


async def test_added_by_user_id_is_a_nullable_uuid_column(mig: str) -> None:
    assert await column(mig) == ("YES", "uuid")


async def test_the_foreign_key_points_to_users_and_sets_null_on_delete(mig: str) -> None:
    rows = await _rows(
        mig,
        "SELECT confrelid::regclass::text, confdeltype::text FROM pg_constraint c "
        "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey) "
        "WHERE c.contype = 'f' AND c.conrelid = 'questions'::regclass "
        "AND a.attname = 'added_by_user_id'",
    )
    assert rows == [("users", "n")], rows


async def test_there_is_an_index_led_by_added_by_user_id(mig: str) -> None:
    rows = await _rows(
        mig,
        "SELECT i.indexrelid::regclass::text FROM pg_index i "
        "JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0] "
        "WHERE i.indrelid = 'questions'::regclass AND a.attname = 'added_by_user_id'",
    )
    assert rows, "added_by_user_id로 시작하는 인덱스가 없다"


async def test_a_reveal_question_cannot_have_a_contributor(
    mig: str, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi)
    with pytest.raises(IntegrityError):
        async with auth_db.begin() as conn:
            await conn.execute(
                text("UPDATE questions SET added_by_user_id = :u WHERE id = :q"),
                {"u": uuid.UUID(w.a.user_id), "q": uuid.UUID(w.q("공개일 질문"))},
            )
    async with auth_db.begin() as conn:
        await conn.execute(
            text("UPDATE questions SET added_by_user_id = :u WHERE id = :q"),
            {"u": uuid.UUID(w.a.user_id), "q": uuid.UUID(w.q("오늘 질문"))},
        )


async def test_deleting_the_user_row_sets_the_contributor_to_null(
    mig: str, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi)
    ghost = uuid.uuid4()
    async with auth_db.begin() as conn:
        await conn.execute(text("INSERT INTO users (id) VALUES (:u)"), {"u": ghost})
        await conn.execute(
            text("UPDATE questions SET added_by_user_id = :u WHERE id = :q"),
            {"u": ghost, "q": uuid.UUID(w.q("다가올 질문"))},
        )
        await conn.execute(text("DELETE FROM users WHERE id = :u"), {"u": ghost})
    rows = await _rows(
        mig,
        "SELECT added_by_user_id FROM questions WHERE id = :q",
        {"q": uuid.UUID(w.q("다가올 질문"))},
    )
    assert rows == [(None,)]


# ---------------------------------------------------------------- upgrade·downgrade


async def test_downgrading_removes_the_column_and_upgrading_fills_null(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    w = make_cw(aapi, closes_before=None)
    await engine.dispose()
    run_alembic(mig, "downgrade", BASE)
    assert await version(mig) == [BASE]
    assert await column(mig) is None
    run_alembic(mig, "upgrade", "head")
    assert await column(mig) is not None
    rows = await _rows(
        mig,
        "SELECT count(*) FROM questions WHERE season_id = :s AND added_by_user_id IS NULL",
        {"s": uuid.UUID(w.id)},
    )
    assert rows == [(4,)]


async def test_downgrade_fails_and_changes_nothing_while_a_contributed_question_exists(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    w = make_cw(aapi, closes_before=None)
    Contrib(aapi).add(w.a, w.code, "내리기를 막는 보탠 질문")
    snapshot = (await version(mig), set(await _rows(mig, "SELECT * FROM questions")))
    await engine.dispose()
    result = alembic_command(mig, "downgrade", BASE)
    assert result.returncode != 0, "보탠 질문이 있으면 내리기는 실패한다"
    assert (await version(mig), set(await _rows(mig, "SELECT * FROM questions"))) == snapshot
    assert await column(mig) is not None
