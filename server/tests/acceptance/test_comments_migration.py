"""계약: `docs/architecture/contracts/comments.md`(#481) "데이터".

- 마이그레이션 `0019`(리비전 id `"0019"`, `down_revision` `"0018"` = #487 `0018_icon_change`.
  12-17 main 합침으로 0018에서 밀림)이 표 `comments`를 만든다:
  `id` UUID 기본 키, `answer_id` FK `answers.id` `ON DELETE CASCADE` NOT NULL, `user_id` FK
  `users.id` `ON DELETE CASCADE` NOT NULL, `body` text NOT NULL CHECK `char_length(body)` 1-200,
  `is_hidden` bool NOT NULL 기본값 `false`, `created_at` 시간대 있는 시각 NOT NULL.
- `downgrade`는 표를 지운다. 한마디 행이 하나라도 있으면 실패하고 아무것도 바꾸지 않는다.
  실패 메시지와 로그에 본문이 나오지 않는다.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    Factory,
    alembic_command,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_comments import (
    CommentApi,
    CommentWorld,
    as_comment_api,
    build_comment_world,
    marker,
)
from tests.acceptance.support_web import WebApi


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


async def tables(url: str) -> set[str]:
    rows = await _rows(
        url, "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
    )
    return {r[0] for r in rows}


async def comments_all(url: str) -> set[tuple[Any, ...]]:
    return set(
        await _rows(url, "SELECT id, answer_id, user_id, body, is_hidden, created_at FROM comments")
    )


@pytest.fixture
async def mig(migrated: str, engine: Any, auth_db: Any) -> AsyncIterator[str]:
    """빈 DB, head 스키마. 끝나면 비우고 head로 되돌린다(내린 채로 끝난 테스트가 있어도)."""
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


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


async def insert_comment(
    url: str, *, answer_id: Any, user_id: Any, body: str, with_hidden: bool = True
) -> uuid.UUID:
    cid = uuid.uuid4()
    if with_hidden:
        sql = (
            "INSERT INTO comments (id, answer_id, user_id, body, is_hidden, created_at) "
            "VALUES (:id, :a, :u, :b, false, now())"
        )
    else:
        sql = (
            "INSERT INTO comments (id, answer_id, user_id, body, created_at) "
            "VALUES (:id, :a, :u, :b, now())"
        )
    await _exec(url, sql, {"id": cid, "a": uuid.UUID(str(answer_id)), "u": user_id, "b": body})
    return cid


# ================================================================ 리비전과 스키마


async def test_revision_0019_comes_right_after_0018_and_adds_the_comments_table(
    mig: str, engine: Any
) -> None:
    url = mig
    await engine.dispose()
    run_alembic(url, "downgrade", "0018")
    assert await version(url) == ["0018"]
    assert "comments" not in await tables(url)
    run_alembic(url, "upgrade", "0019")
    assert await version(url) == ["0019"]
    assert "comments" in await tables(url)
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0018"]
    run_alembic(url, "upgrade", "head")


async def test_the_comments_table_has_the_contract_columns(mig: str) -> None:
    rows = await _rows(
        mig,
        "SELECT column_name, is_nullable, data_type, column_default "
        "FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'comments'",
    )
    cols = {r[0]: (r[1], r[2], r[3]) for r in rows}
    assert set(cols) == {"id", "answer_id", "user_id", "body", "is_hidden", "created_at"}
    assert cols["id"][1] == "uuid"
    assert cols["answer_id"][:2] == ("NO", "uuid")
    assert cols["user_id"][:2] == ("NO", "uuid")
    assert cols["body"][:2] == ("NO", "text")
    assert cols["is_hidden"][:2] == ("NO", "boolean")
    assert cols["is_hidden"][2] is not None and "false" in cols["is_hidden"][2].lower()
    assert cols["created_at"][:2] == ("NO", "timestamp with time zone")
    pk = await _rows(
        mig,
        "SELECT a.attname FROM pg_constraint c "
        "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) "
        "WHERE c.conrelid = 'comments'::regclass AND c.contype = 'p'",
    )
    assert {r[0] for r in pk} == {"id"}


async def test_the_foreign_keys_cascade_from_answers_and_users(mig: str) -> None:
    fks = await _rows(
        mig,
        "SELECT a.attname, c.confrelid::regclass::text, c.confdeltype::text FROM pg_constraint c "
        "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) "
        "WHERE c.conrelid = 'comments'::regclass AND c.contype = 'f'",
    )
    assert {(r[0], r[1], r[2]) for r in fks} == {
        ("answer_id", "answers", "c"),
        ("user_id", "users", "c"),
    }


@pytest.mark.parametrize(
    ("length", "ok"),
    [(0, False), (1, True), (200, True), (201, False)],
    ids=["0", "1", "200", "201"],
)
async def test_the_database_checks_body_length_1_to_200(
    mig: str, capi: CommentApi, length: int, ok: bool
) -> None:
    w: CommentWorld = build_comment_world(capi)
    body = "가" * length
    # 표가 있고 맞는 행은 들어간다(표가 없어서 실패하는 것과 구분한다).
    await insert_comment(mig, answer_id=w.a1, user_id=uuid.UUID(w.b.user_id), body="기준")
    if ok:
        await insert_comment(mig, answer_id=w.a1, user_id=uuid.UUID(w.b.user_id), body=body)
        return
    with pytest.raises(DBAPIError):
        await insert_comment(mig, answer_id=w.a1, user_id=uuid.UUID(w.b.user_id), body=body)


async def test_a_row_inserted_without_is_hidden_is_not_hidden(mig: str, capi: CommentApi) -> None:
    w = build_comment_world(capi)
    cid = await insert_comment(
        mig, answer_id=w.a1, user_id=uuid.UUID(w.b.user_id), body="기본값", with_hidden=False
    )
    [(hidden,)] = await _rows(mig, "SELECT is_hidden FROM comments WHERE id = :id", {"id": cid})
    assert hidden is False


async def test_deleting_a_user_row_or_an_answer_row_deletes_their_comments(
    mig: str, capi: CommentApi, make: Factory
) -> None:
    w = build_comment_world(capi)
    bare = await make.user()  # 답·시즌이 없는 계정
    by_bare = await insert_comment(mig, answer_id=w.a1, user_id=bare.id, body="맨 계정")
    on_b1 = await insert_comment(
        mig, answer_id=w.answers["b1"], user_id=uuid.UUID(w.c.user_id), body="비1에"
    )
    stays = await insert_comment(
        mig, answer_id=w.answers["c1"], user_id=uuid.UUID(w.b.user_id), body="남음"
    )
    await _exec(mig, "DELETE FROM users WHERE id = :u", {"u": bare.id})
    await _exec(mig, "DELETE FROM answers WHERE id = :a", {"a": uuid.UUID(w.answers["b1"])})
    left = {r[0] for r in await comments_all(mig)}
    assert left == {stays}
    assert by_bare not in left and on_b1 not in left


# ================================================================ 내리기


async def test_downgrade_without_comments_round_trips(mig: str, engine: Any) -> None:
    url = mig
    await engine.dispose()
    run_alembic(url, "downgrade", "0018")
    run_alembic(url, "upgrade", "head")
    run_alembic(url, "downgrade", "0018")
    run_alembic(url, "upgrade", "0019")
    assert await version(url) == ["0019"]
    assert "comments" in await tables(url)
    run_alembic(url, "upgrade", "head")


async def test_downgrade_fails_and_changes_nothing_when_a_comment_exists(
    mig: str,
    capi: CommentApi,
    engine: Any,
    caplog: pytest.LogCaptureFixture,
) -> None:
    url = mig
    w = build_comment_world(capi)
    capi.clock.set(w.reveal)
    secret = marker("migration-comment")
    capi.write(w.b, w.a1, secret)
    before_rows = await comments_all(url)
    before_tables = await tables(url)
    before_version = await version(url)
    await engine.dispose()

    with caplog.at_level(logging.DEBUG):
        result = alembic_command(url, "downgrade", "0018")
    assert result.returncode != 0, "한마디가 있으면 downgrade는 실패한다"
    output = result.stdout + result.stderr + caplog.text
    assert secret not in output
    assert secret.split("-")[-1] not in output

    assert await version(url) == before_version
    assert await tables(url) == before_tables
    assert await comments_all(url) == before_rows

    # 한마디를 지우면 내릴 수 있다.
    await _exec(url, "DELETE FROM comments")
    run_alembic(url, "downgrade", "0018")
    assert await version(url) == ["0018"]
    run_alembic(url, "upgrade", "head")
