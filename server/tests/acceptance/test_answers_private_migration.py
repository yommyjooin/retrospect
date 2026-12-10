"""계약: `docs/architecture/contracts/answers.md` "데이터"
마이그레이션 `0011`(#76 3덩어리, aba8dad).

- 리비전 id `"0011"`, `down_revision` `"0010"`.
- `answers.is_private`(NOT NULL, DB `server_default` false, 기존 답은 `false`)와 `reveal_seen` 표
  (`season_id` FK `seasons.id` `ON DELETE CASCADE`, `user_id` FK `users.id` `ON DELETE CASCADE`,
  `seen_at` 시간대 있는 시각 NOT NULL, 기본 키 `(season_id, user_id)`)를 만든다.
- `downgrade`는 더한 열·표만 지운다. 나만 보는 답(`is_private = true`)이 하나라도 있으면
  `downgrade`는 실패하고 아무것도 바꾸지 않는다. 실패 메시지와 로그에 본문이 나오지 않는다.

데이터는 공개 API로 만든다(0010 스키마에 맞는 행을 SQL로 꾸미지 않는다): head에서 답을 만들고
0010으로 내렸다가 다시 올린다.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    alembic_command,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory
from tests.acceptance.support_lists import marker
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


async def tables(url: str) -> set[str]:
    rows = await _rows(
        url, "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
    )
    return {r[0] for r in rows}


async def answer_columns(url: str) -> dict[str, tuple[str, str | None]]:
    """`answers` 열 이름 → (is_nullable, column_default)."""
    rows = await _rows(
        url,
        "SELECT column_name, is_nullable, column_default FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'answers'",
    )
    return {r[0]: (r[1], r[2]) for r in rows}


async def answers_without_is_private(url: str) -> dict[uuid.UUID, tuple[Any, ...]]:
    rows = await _rows(
        url, "SELECT id, question_id, user_id, author_nickname, body, created_at FROM answers"
    )
    return {r[0]: r[1:] for r in rows}


async def is_private_by_id(url: str) -> dict[uuid.UUID, bool]:
    return {r[0]: r[1] for r in await _rows(url, "SELECT id, is_private FROM answers")}


async def reveal_seen_all(url: str) -> set[tuple[Any, ...]]:
    return set(await _rows(url, "SELECT season_id, user_id, seen_at FROM reveal_seen"))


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


def world_with_records(aapi: AnswerApi, clock: FakeClock) -> PrivateWorld:
    w = build_private_world(aapi)
    clock.set(w.reveal)
    for p in (w.a, w.owner):
        r = aapi.reveal_seen(p.token, w.code)
        assert r.status_code == 201, r.text
    return w


# ================================================================ 리비전과 스키마


async def test_revision_0011_comes_right_after_0010_and_adds_the_column_and_the_table(
    mig: str,
) -> None:
    url = mig
    run_alembic(url, "downgrade", "0010")
    assert await version(url) == ["0010"]
    assert "is_private" not in await answer_columns(url)
    assert "reveal_seen" not in await tables(url)
    run_alembic(url, "upgrade", "0011")
    assert await version(url) == ["0011"]
    cols = await answer_columns(url)
    assert cols["is_private"][0] == "NO"
    assert cols["is_private"][1] is not None and "false" in cols["is_private"][1].lower()
    assert "reveal_seen" in await tables(url)
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0010"]
    run_alembic(url, "upgrade", "head")


async def test_reveal_seen_has_the_contract_columns_key_and_cascading_foreign_keys(
    mig: str,
) -> None:
    url = mig
    cols = await _rows(
        url,
        "SELECT column_name, is_nullable, data_type FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'reveal_seen'",
    )
    by_name = {c[0]: (c[1], c[2]) for c in cols}
    assert set(by_name) == {"season_id", "user_id", "seen_at"}
    assert by_name["seen_at"] == ("NO", "timestamp with time zone")
    pk = await _rows(
        url,
        "SELECT a.attname FROM pg_constraint c "
        "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) "
        "WHERE c.conrelid = 'reveal_seen'::regclass AND c.contype = 'p'",
    )
    assert {r[0] for r in pk} == {"season_id", "user_id"}
    fks = await _rows(
        url,
        # confdeltype은 "char"라 드라이버가 bytes로 줄 수 있다. text로 바꿔 'c'(CASCADE)와 비교한다.
        "SELECT a.attname, c.confrelid::regclass::text, c.confdeltype::text FROM pg_constraint c "
        "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) "
        "WHERE c.conrelid = 'reveal_seen'::regclass AND c.contype = 'f'",
    )
    assert {(r[0], r[1], r[2]) for r in fks} == {
        ("season_id", "seasons", "c"),
        ("user_id", "users", "c"),
    }


async def test_deleting_a_user_row_deletes_its_reveal_seen_rows(
    mig: str, aapi: AnswerApi, make: Factory, clock: FakeClock
) -> None:
    url = mig
    w = world_with_records(aapi, clock)
    bare = await make.user()  # 답·시즌·세션이 없는 계정
    await _exec(
        url,
        "INSERT INTO reveal_seen (season_id, user_id, seen_at) VALUES (:s, :u, :t)",
        {"s": uuid.UUID(w.season_id), "u": bare.id, "t": clock()},
    )
    assert len(await reveal_seen_all(url)) == 3
    await _exec(url, "DELETE FROM users WHERE id = :u", {"u": bare.id})
    users_left = {r[1] for r in await reveal_seen_all(url)}
    assert users_left == {uuid.UUID(w.a.user_id), uuid.UUID(w.owner.user_id)}


# ================================================================ 기존 답과 왕복


async def test_upgrading_to_0011_makes_existing_answers_shared_and_keeps_their_other_columns(
    mig: str, aapi: AnswerApi, clock: FakeClock, engine: Any
) -> None:
    url = mig
    world_with_records(aapi, clock)
    before = await answers_without_is_private(url)
    assert len(before) == 4
    await engine.dispose()
    run_alembic(url, "downgrade", "0010")
    assert await answers_without_is_private(url) == before
    assert "reveal_seen" not in await tables(url)
    run_alembic(url, "upgrade", "0011")
    assert await answers_without_is_private(url) == before
    assert set((await is_private_by_id(url)).values()) == {False}
    assert await reveal_seen_all(url) == set()


async def test_a_row_inserted_without_is_private_is_shared(
    mig: str, aapi: AnswerApi, clock: FakeClock
) -> None:
    url = mig
    w = build_private_world(aapi)
    new_id = uuid.uuid4()
    await _exec(
        url,
        "INSERT INTO answers (id, question_id, user_id, author_nickname, body, created_at) "
        "VALUES (:id, :q, :u, :n, :b, :t)",
        {
            "id": new_id,
            "q": uuid.UUID(w.q_after),
            "u": uuid.UUID(w.a.user_id),
            "n": w.a.nickname,
            "b": "밖에서 넣은 답",
            "t": clock(),
        },
    )
    assert (await is_private_by_id(url))[new_id] is False


async def test_downgrade_without_private_answers_round_trips(
    mig: str, aapi: AnswerApi, clock: FakeClock, engine: Any
) -> None:
    url = mig
    w = world_with_records(aapi, clock)
    # 나만 보기로 바꿨다가 다시 남기면 나만 보는 답은 없다.
    aapi.set_private(w.a, w.ids["a1"], True)
    aapi.set_private(w.a, w.ids["a1"], False)
    before = await answers_without_is_private(url)
    await engine.dispose()
    run_alembic(url, "downgrade", "0010")
    run_alembic(url, "upgrade", "head")
    run_alembic(url, "downgrade", "0010")
    run_alembic(url, "upgrade", "head")
    assert await answers_without_is_private(url) == before


# ======================================================== 나만 보는 답이 있으면 내리지 않는다


async def test_downgrade_fails_and_changes_nothing_when_a_private_answer_exists(
    mig: str,
    aapi: AnswerApi,
    answer_app_factory: AnswerAppFactory,
    clock: FakeClock,
    engine: Any,
    caplog: pytest.LogCaptureFixture,
) -> None:
    url = mig
    w = world_with_records(aapi, clock)
    secret = marker("private-body")
    # 공개 후이므로 보이는 답이 둘인 a의 답을 쓴다(#176: 마지막 보이는 답은 숨길 수 없다).
    r = aapi.patch_answer(w.a.token, w.ids["a1"], {"body": secret, "is_private": True})
    assert r.status_code == 200, r.text
    before_answers = await answers_without_is_private(url)
    before_private = await is_private_by_id(url)
    before_seen = await reveal_seen_all(url)
    before_tables = await tables(url)
    before_columns = await answer_columns(url)
    before_version = await version(url)
    await engine.dispose()

    with caplog.at_level(logging.DEBUG):
        result = alembic_command(url, "downgrade", "0010")
    assert result.returncode != 0, "나만 보는 답이 있으면 downgrade는 실패한다"
    output = result.stdout + result.stderr + caplog.text
    assert secret not in output
    assert secret.split("-")[-1] not in output

    assert await version(url) == before_version
    assert await tables(url) == before_tables
    assert await answer_columns(url) == before_columns
    assert await answers_without_is_private(url) == before_answers
    assert await is_private_by_id(url) == before_private
    assert before_private[uuid.UUID(w.ids["a1"])] is True
    assert await reveal_seen_all(url) == before_seen

    # 그 답이 남에게 보이는 답이 되지 않았다(앱으로도 확인).
    fresh = answer_app_factory()
    fresh.clock.set(w.reveal + timedelta(seconds=1))
    seen = [a["id"] for a in fresh.answers_all(w.b, w.code)]
    assert w.ids["a1"] not in seen

    # 다시 남기면(나만 보는 답이 없으면) 내릴 수 있다.
    fresh.set_private(w.a, w.ids["a1"], False)
    await engine.dispose()
    run_alembic(url, "downgrade", "0010")
    assert await version(url) == ["0010"]
    run_alembic(url, "upgrade", "head")
