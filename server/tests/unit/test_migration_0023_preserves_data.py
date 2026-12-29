"""마이그레이션 0022·0023(#737)과 그 뒤 리비전은 이미 있는 데이터를 하나도 바꾸지 않는다.

0021 스키마의 모든 표에 행을 채우고(답, 나만 보는 답, 보관·지운 질문, 닫힌·지운·주인 없는·고정된
시즌, 한마디, 세션, 연출 본 기록 포함) head까지 올린 뒤, 표마다 행 수와 기존 열 전체의 내용이 올리기
전과 같은지 본다. 새 열(`seasons.contribute_deadline`, `questions.added_by_user_id`)은 모두
NULL이다. head가 뒤 리비전으로 올라가도 같다: 0024-0026(#872)은 `users` 열 둘과 표 셋만 더한다.
"""

# ruff: noqa: S608
from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

# isort: split
from app.db.session import create_engine
from tests.acceptance.support import alembic_command, run_alembic

U1, U2, U3 = (uuid.uuid4() for _ in range(3))
S_OPEN, S_CLOSED, S_DELETED, S_OWNERLESS, S_FIXED = (uuid.uuid4() for _ in range(5))
Q_VISIBLE, Q_ARCHIVED, Q_DELETED, Q_AFTER = (uuid.uuid4() for _ in range(4))
Q_OTHER = {s: uuid.uuid4() for s in (S_CLOSED, S_DELETED, S_OWNERLESS, S_FIXED)}
A_PUBLIC, A_PRIVATE = uuid.uuid4(), uuid.uuid4()
T = "'2031-01-01T00:00:00Z'"
R = "'2031-12-25T00:00:00Z'"

_NEW_COLUMNS = {
    "seasons": {"contribute_deadline"},
    "questions": {"added_by_user_id"},
    "users": {"notices_opened_at", "notices_cleared_through"},
}
# 뒤 리비전이 만드는 표(#872). `comment_seen`은 백필이 채우고 나머지는 비어 있다.
_NEW_TABLES = {"comment_seen", "notice_answer_dismissals", "notice_season_dismissals"}


def _season(sid: uuid.UUID, owner: uuid.UUID | None, code: str, extra: str = "") -> str:
    cols, vals = ("", "")
    if extra:
        cols, vals = (f", {extra.split('=')[0]}", f", {extra.split('=')[1]}")
    owner_sql = f"'{owner}'" if owner else "NULL"
    return (
        "INSERT INTO seasons (id, owner_user_id, title, reveal_at, invite_code, created_at"
        f"{cols}) VALUES ('{sid}', {owner_sql}, '시즌 {code}', {R}, '{code}', {T}{vals})"
    )


def _question(qid: uuid.UUID, sid: uuid.UUID, pos: int, state: str, phase: str) -> str:
    zone = "'present'" if phase == "before_reveal" else "NULL"
    return (
        "INSERT INTO questions (id, season_id, text, position, answer_phase, state, zone) "
        f"VALUES ('{qid}', '{sid}', '질문 {pos}', {pos}, '{phase}', '{state}', {zone})"
    )


def _seed_statements() -> list[str]:
    icon = "icon_skin, icon_hair_style, icon_hair_color, icon_headwear, icon_headwear_color, " + (
        "icon_accessory, icon_accessory_color, icon_outfit_color, icon_scarf_color"
    )
    return [
        "INSERT INTO users (id, phone_enc, phone_hash, created_at, nickname, nickname_key, "
        f"{icon}, icon_change_tickets, nickname_change_tickets, azit_bubbles) VALUES "
        f"('{U1}', '\\x0102'::bytea, 'hash-1', {T}, '주인', 'jooin', 1,1,1,1,1,1,1,1,1, 0, 1, "
        "ARRAY['안녕', '둘'])",
        "INSERT INTO users (id, kakao_hash, created_at, nickname, nickname_key, "
        f"{icon}) VALUES ('{U2}', 'kakao-2', {T}, '참여', 'chamyeo', "
        "0,0,0,0,0,0,0,0,0)",
        f"INSERT INTO users (id, phone_hash, created_at) VALUES ('{U3}', 'hash-3', {T})",
        _season(S_OPEN, U1, "AAAAAAAA"),
        _season(S_CLOSED, U1, "BBBBBBBB", f"closed_at={T}"),
        _season(S_DELETED, U1, "CCCCCCCC", f"deleted_at={T}"),
        _season(S_OWNERLESS, None, "DDDDDDDD"),
        _season(S_FIXED, U1, "EEEEEEEE", f"roster_fixed_at={T}"),
        _question(Q_VISIBLE, S_OPEN, 1, "visible", "before_reveal"),
        _question(Q_ARCHIVED, S_OPEN, 2, "archived", "before_reveal"),
        _question(Q_DELETED, S_OPEN, 3, "deleted", "before_reveal"),
        _question(Q_AFTER, S_OPEN, 4, "visible", "after_reveal"),
        *(_question(q, s, 1, "visible", "before_reveal") for s, q in Q_OTHER.items()),
        "INSERT INTO answers (id, question_id, author_nickname, user_id, body, created_at) "
        f"VALUES ('{A_PUBLIC}', '{Q_VISIBLE}', '참여', '{U2}', '답 본문', {T})",
        "INSERT INTO answers (question_id, author_nickname, user_id, body, created_at, is_private)"
        f" VALUES ('{Q_ARCHIVED}', '참여', '{U2}', '나만 보는 답', {T}, true)",
        "INSERT INTO answers (id, question_id, author_nickname, user_id, body, created_at) "
        f"VALUES ('{A_PRIVATE}', '{Q_OTHER[S_CLOSED]}', '주인', '{U1}', '닫힌 시즌의 답', {T})",
        "INSERT INTO comments (answer_id, user_id, body, is_hidden, created_at) VALUES "
        f"('{A_PUBLIC}', '{U1}', '한마디', false, {T}), ('{A_PUBLIC}', '{U2}', '숨김', true, {T})",
        f"INSERT INTO reveal_seen (season_id, user_id, seen_at) VALUES ('{S_OPEN}', '{U2}', {T})",
        "INSERT INTO ornament_rosters (season_id, user_id, first_answered_at) VALUES "
        f"('{S_FIXED}', '{U2}', {T})",
        f"INSERT INTO otps (phone_hash, code_tag, issued_at, wrong_attempts, used_at, purpose) "
        f"VALUES ('hash-1', '\\x01'::bytea, {T}, 2, {T}, 'login'), "
        f"('hash-1', '\\x02'::bytea, {T}, 0, NULL, 'account_delete')",
        f"INSERT INTO auth_phone_states (phone_hash, consecutive_failures, locked_until) "
        f"VALUES ('hash-1', 3, {R})",
        "INSERT INTO auth_sessions (user_id, token_hash, created_at, expires_at) VALUES "
        f"('{U1}', '\\xaa'::bytea, {T}, {R}), ('{U2}', '\\xbb'::bytea, {T}, {R})",
        f"INSERT INTO icon_candidate_requests (user_id, requested_at) VALUES ('{U3}', {T})",
        f"INSERT INTO icon_holds (icon_key, user_id, release_at) VALUES ('k9', '{U3}', {R})",
        "INSERT INTO nickname_holds (nickname_key, user_id, release_at) "
        f"VALUES ('old', '{U3}', {R})",
        f"INSERT INTO nickname_suggestion_requests (user_id, requested_at) VALUES ('{U3}', {T})",
    ]


async def _snapshot(engine: AsyncEngine) -> dict[str, list[dict[str, Any]]]:
    """표마다 모든 행을 JSON으로(열 전체). 행 순서는 JSON 글로 정렬한다."""
    async with engine.connect() as conn:
        names = (
            await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                    "AND tablename <> 'alembic_version' ORDER BY 1"
                )
            )
        ).scalars()
        out: dict[str, list[dict[str, Any]]] = {}
        for name in list(names):
            rows = (
                await conn.execute(text(f"SELECT to_jsonb(t)::text FROM {name} t ORDER BY 1"))
            ).scalars()
            out[name] = [json.loads(r) for r in rows]
        return out


async def _clear(conn: AsyncConnection) -> None:
    names = ", ".join(
        (
            await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                    "AND tablename <> 'alembic_version'"
                )
            )
        ).scalars()
    )
    await conn.execute(text(f"TRUNCATE {names} CASCADE"))


@pytest_asyncio.fixture
async def engine(unit_db_url: str) -> AsyncIterator[AsyncEngine]:
    eng = create_engine(unit_db_url)
    yield eng
    await eng.dispose()


async def test_head_keeps_every_row_and_every_old_column_of_every_table(
    unit_db_url: str, engine: AsyncEngine
) -> None:
    async with engine.begin() as conn:
        await _clear(conn)
    run_alembic(unit_db_url, "downgrade", "0021")
    await engine.dispose()
    try:
        async with engine.begin() as conn:
            for stmt in _seed_statements():
                await conn.execute(text(stmt))
        before = await _snapshot(engine)
        await engine.dispose()
        run_alembic(unit_db_url, "upgrade", "head")
        after = await _snapshot(engine)
    finally:
        await engine.dispose()
        alembic_command(unit_db_url, "upgrade", "head").check_returncode()
        async with engine.begin() as conn:
            await _clear(conn)

    assert set(after) - set(before) == _NEW_TABLES and set(before) <= set(after)
    assert all(before[t] for t in before), [t for t in before if not before[t]]
    for table, old_rows in before.items():
        extra = _NEW_COLUMNS.get(table, set())
        new_rows = after[table]
        assert len(new_rows) == len(old_rows), table
        kept = sorted(
            json.dumps({k: v for k, v in r.items() if k not in extra}, sort_keys=True)
            for r in new_rows
        )
        assert kept == sorted(json.dumps(r, sort_keys=True) for r in old_rows), table
        for r in new_rows:
            assert all(r[c] is None for c in extra), table


@pytest.mark.parametrize("table", ["seasons", "questions"])
async def test_new_columns_exist_and_are_nullable_without_default(
    engine: AsyncEngine, table: str
) -> None:
    column = "contribute_deadline" if table == "seasons" else "added_by_user_id"
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT is_nullable, column_default FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = :t AND column_name = :c"
                ),
                {"t": table, "c": column},
            )
        ).one()
    assert tuple(row) == ("YES", None)


async def test_downgrade_refuses_while_a_season_has_a_chosen_deadline(
    unit_db_url: str, engine: AsyncEngine
) -> None:
    async with engine.begin() as conn:
        await _clear(conn)
        await conn.execute(text(_season(S_OPEN, None, "AAAAAAAA", f"contribute_deadline={T}")))
    head = await _version(engine)
    try:
        result = alembic_command(unit_db_url, "downgrade", "0022")
        assert result.returncode != 0
        assert "1 season(s)" in result.stderr + result.stdout
        await engine.dispose()
        async with engine.connect() as conn:
            version = (await conn.execute(text("SELECT version_num FROM alembic_version"))).all()
            deadline = (await conn.execute(text("SELECT contribute_deadline FROM seasons"))).all()
        assert [v[0] for v in version] == head
        assert deadline[0][0] is not None
        async with engine.begin() as conn:
            await conn.execute(text("UPDATE seasons SET contribute_deadline = NULL"))
        run_alembic(unit_db_url, "downgrade", "0022")
        run_alembic(unit_db_url, "upgrade", "head")
    finally:
        await engine.dispose()
        alembic_command(unit_db_url, "upgrade", "head").check_returncode()
        async with engine.begin() as conn:
            await _clear(conn)


async def _version(engine: AsyncEngine) -> list[str]:
    await engine.dispose()
    async with engine.connect() as conn:
        return [r[0] for r in await conn.execute(text("SELECT version_num FROM alembic_version"))]


async def _has_column(engine: AsyncEngine, table: str, column: str) -> bool:
    async with engine.connect() as conn:
        found = await conn.execute(
            text(
                "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' "
                "AND table_name = :t AND column_name = :c"
            ),
            {"t": table, "c": column},
        )
        return found.first() is not None


async def test_upgrade_commits_each_revision_so_a_failed_0023_leaves_0022(
    unit_db_url: str, engine: AsyncEngine
) -> None:
    """운영과 같은 길(명령줄과 같은 `cmd_opts`)로 0021 → head. 0023이 `seasons` 잠금을 못 잡아
    실패해도 0022는 커밋되어 남고, 다시 돌리면 0023까지 간다. 기존 데이터는 그대로다."""
    async with engine.begin() as conn:
        await _clear(conn)
    head = await _version(engine)
    run_alembic(unit_db_url, "downgrade", "0021")
    await engine.dispose()
    try:
        async with engine.begin() as conn:
            for stmt in _seed_statements():
                await conn.execute(text(stmt))
        before = await _snapshot(engine)
        await engine.dispose()

        blocker = create_engine(unit_db_url)
        try:
            async with blocker.connect() as held:
                await held.execute(text("LOCK TABLE seasons IN ROW EXCLUSIVE MODE"))
                failed = alembic_command(unit_db_url, "upgrade", "head")
                assert failed.returncode != 0
                assert "lock timeout" in (failed.stderr + failed.stdout).lower()
                await held.rollback()
        finally:
            await blocker.dispose()
        assert await _version(engine) == ["0022"]
        assert await _has_column(engine, "questions", "added_by_user_id")
        assert not await _has_column(engine, "seasons", "contribute_deadline")

        run_alembic(unit_db_url, "upgrade", "head")
        assert await _version(engine) == head
        after = await _snapshot(engine)
        for table, old_rows in before.items():
            extra = _NEW_COLUMNS.get(table, set())
            kept = [{k: v for k, v in r.items() if k not in extra} for r in after[table]]
            key = lambda r: json.dumps(r, sort_keys=True)  # noqa: E731
            assert sorted(kept, key=key) == sorted(old_rows, key=key), table
    finally:
        await engine.dispose()
        alembic_command(unit_db_url, "upgrade", "head").check_returncode()
        async with engine.begin() as conn:
            await _clear(conn)


async def test_downgrade_stays_one_transaction(unit_db_url: str, engine: AsyncEngine) -> None:
    """0023이 내리기를 거절하면 그 앞에서 내려간 것도 없다(버전이 그대로 head)."""
    async with engine.begin() as conn:
        await _clear(conn)
        await conn.execute(text(_season(S_OPEN, None, "AAAAAAAA", f"contribute_deadline={T}")))
    head = await _version(engine)
    try:
        assert alembic_command(unit_db_url, "downgrade", "0021").returncode != 0
        assert await _version(engine) == head
    finally:
        await engine.dispose()
        alembic_command(unit_db_url, "upgrade", "head").check_returncode()
        async with engine.begin() as conn:
            await _clear(conn)
