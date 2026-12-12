"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "데이터 (마이그레이션
`0016`)".

- 리비전 id `"0016"`, `down_revision` `"0015"`. `questions.state`(NOT NULL, CHECK
  `visible`·`archived`·
  `deleted`, 기본 `visible`, 이미 있는 행은 `visible`), `seasons.closed_at`(시간대 있는 시각, 처음
  NULL),
  `questions.position` CHECK `1 <= position <= 200`(4f3ef71).
- `downgrade`는 더한 열·제약만 지운다. `"visible"`이 아닌 질문이나 닫힌 시즌이 하나라도 있으면
  실패하고 아무것도 바꾸지 않는다.

데이터는 공개 API로 만든다(head에서 만들고 0015로 내렸다가 다시 올린다).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import alembic_command, run_alembic, truncate_public_tables
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_season_manage import MW, Manage, detail_ok, make_mw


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


async def column(url: str, table: str, name: str) -> tuple[str, str, Any] | None:
    rows = await _rows(
        url,
        "SELECT is_nullable, data_type, column_default FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t AND column_name = :c",
        {"t": table, "c": name},
    )
    return (rows[0][0], rows[0][1], rows[0][2]) if rows else None


async def all_questions(url: str) -> set[tuple[Any, ...]]:
    return set(
        await _rows(url, "SELECT id, season_id, text, position, answer_phase FROM questions")
    )


async def all_seasons(url: str) -> set[tuple[Any, ...]]:
    return set(await _rows(url, "SELECT id, title, reveal_at, deleted_at FROM seasons"))


async def all_answers(url: str) -> set[tuple[Any, ...]]:
    return set(await _rows(url, "SELECT id, question_id, user_id, body, is_private FROM answers"))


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


def world(aapi: AnswerApi) -> MW:
    w = make_mw(aapi)
    g = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    aapi.answer(g, w.code, w.q(0), "손님 답")
    return w


async def test_revision_0016_comes_right_after_0015_and_adds_state_and_closed_at(
    mig: str,
) -> None:
    url = mig
    state = await column(url, "questions", "state")
    assert state is not None and state[0] == "NO"
    assert "visible" in str(state[2])
    closed = await column(url, "seasons", "closed_at")
    assert closed is not None and closed[:2] == ("YES", "timestamp with time zone")
    run_alembic(url, "downgrade", "0015")
    assert await version(url) == ["0015"]
    assert await column(url, "questions", "state") is None
    assert await column(url, "seasons", "closed_at") is None
    run_alembic(url, "upgrade", "0016")
    assert await version(url) == ["0016"]
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0015"]
    run_alembic(url, "upgrade", "head")


async def test_upgrading_to_0016_makes_existing_questions_visible_and_seasons_open(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    url = mig
    world(aapi)
    questions, seasons, answers = (
        await all_questions(url),
        await all_seasons(url),
        await all_answers(url),
    )
    await engine.dispose()
    run_alembic(url, "downgrade", "0015")
    run_alembic(url, "upgrade", "0016")
    assert await all_questions(url) == questions
    assert await all_seasons(url) == seasons
    assert await all_answers(url) == answers
    assert set(await _rows(url, "SELECT state FROM questions")) == {("visible",)}
    assert set(await _rows(url, "SELECT closed_at FROM seasons")) == {(None,)}
    run_alembic(url, "upgrade", "head")


async def test_the_database_refuses_an_unknown_question_state(mig: str, aapi: AnswerApi) -> None:
    url = mig
    w = world(aapi)
    for ok in ("archived", "deleted", "visible"):  # 계약의 세 값은 된다
        await _exec(
            url, "UPDATE questions SET state = :v WHERE id = :q", {"v": ok, "q": uuid.UUID(w.q(1))}
        )
    with pytest.raises(DBAPIError):
        await _exec(
            url,
            "UPDATE questions SET state = 'hidden' WHERE id = :q",
            {"q": uuid.UUID(w.q(1))},
        )
    with pytest.raises(DBAPIError):
        await _exec(
            url, "UPDATE questions SET state = NULL WHERE id = :q", {"q": uuid.UUID(w.q(1))}
        )


@pytest.mark.parametrize("make_blocker", ["archived", "deleted", "closed"])
async def test_downgrade_fails_and_changes_nothing_with_a_hidden_question_or_closed_season(
    mig: str, aapi: AnswerApi, engine: Any, make_blocker: str
) -> None:
    url = mig
    w = world(aapi)
    m = Manage(aapi)
    if make_blocker == "archived":
        detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    elif make_blocker == "deleted":
        detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    else:
        detail_ok(m.close(w.owner.token, w.id))
    before = (
        await version(url),
        set(await _rows(url, "SELECT * FROM questions")),
        set(await _rows(url, "SELECT * FROM seasons")),
        await all_answers(url),
    )
    await engine.dispose()
    result = alembic_command(url, "downgrade", "0015")
    assert result.returncode != 0, "보관·지운 질문이나 닫힌 시즌이 있으면 downgrade는 실패한다"
    after = (
        await version(url),
        set(await _rows(url, "SELECT * FROM questions")),
        set(await _rows(url, "SELECT * FROM seasons")),
        await all_answers(url),
    )
    assert after == before
    # 막던 것을 되돌리면 내릴 수 있다: 실패 원인이 그것이었다.
    await _exec(url, "UPDATE questions SET state = 'visible'")
    await _exec(url, "UPDATE seasons SET closed_at = NULL")
    run_alembic(url, "downgrade", "0015")
    assert await version(url) == ["0015"]
    run_alembic(url, "upgrade", "head")
