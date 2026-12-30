"""계약: `docs/architecture/contracts/notifications.md`(#872) "데이터와 마이그레이션 0024-0026".

- `0024`: `users.notices_opened_at`, `users.notices_cleared_through`. `0025`: `comment_seen`과 백필.
  `0026`: 지운 기록 표 둘. 리비전마다 따로 오르내린다.
- 백필: 그때 한마디가 있는 답마다 답 주인의 본 시각 하나(마지막 `comments.created_at`). 그래서 출시
  전에 온 한마디는 줄이 있고 점이 없다(기준 23). 공개됨 줄의 점은 켜진다(기준 70).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import run_alembic, truncate_public_tables
from tests.acceptance.support_comments import CommentWorld, build_comment_world
from tests.acceptance.support_notices import (
    NoticeApi,
    add_comment,
    as_notice_api,
    comment_row,
    execute,
    fetch,
    notice_state,
    revealed_row,
)
from tests.acceptance.support_web import WebAppFactory

HOUR = timedelta(hours=1)
USER_COLUMNS = {"notices_opened_at", "notices_cleared_through"}
SEEN = "comment_seen"
DISMISSALS = {"notice_answer_dismissals", "notice_season_dismissals"}


@pytest.fixture
async def mig(migrated: str, engine: Any, auth_db: Any) -> AsyncIterator[str]:
    """빈 DB, head 스키마. 끝나면 비우고 head로 되돌린다."""
    try:
        yield migrated
    finally:
        await engine.dispose()
        eng = create_engine(migrated)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(migrated, "upgrade", "head")
        await engine.dispose()


async def move(engine: Any, url: str, *steps: tuple[str, str]) -> None:
    await engine.dispose()
    for direction, revision in steps:
        run_alembic(url, direction, revision)


async def shape(engine: Any) -> tuple[str, set[str], set[str]]:
    """(리비전, `users`의 새 열, 새 표)."""
    [version] = await fetch(engine, "SELECT version_num FROM alembic_version")
    columns = await fetch(
        engine,
        "SELECT column_name AS n FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'users'",
    )
    tables = await fetch(engine, "SELECT tablename AS n FROM pg_tables WHERE schemaname = 'public'")
    return (
        version["version_num"],
        {r["n"] for r in columns} & USER_COLUMNS,
        {r["n"] for r in tables} & {SEEN, *DISMISSALS},
    )


async def test_the_three_revisions_go_up_and_down_one_by_one(mig: str, engine: Any) -> None:
    want = {
        "0023": ("0023", set[str](), set[str]()),
        "0024": ("0024", USER_COLUMNS, set[str]()),
        "0025": ("0025", USER_COLUMNS, {SEEN}),
        "0026": ("0026", USER_COLUMNS, {SEEN, *DISMISSALS}),
    }
    for direction, revisions in (
        ("downgrade", ["0026", "0025", "0024", "0023"]),
        ("upgrade", ["0024", "0025", "0026"]),
    ):
        for revision in revisions:
            await move(engine, mig, (direction, revision))
            assert await shape(engine) == want[revision], (direction, revision)


async def test_the_columns_keys_and_indexes_are_the_contract_ones(mig: str, engine: Any) -> None:
    aware = "timestamp with time zone"
    columns = await fetch(
        engine,
        "SELECT table_name AS t, column_name AS c, data_type AS d, is_nullable AS n, "
        "column_default AS v FROM information_schema.columns WHERE table_schema = 'public' "
        "AND (table_name = ANY(:tables) OR column_name = ANY(:columns))",
        tables=[SEEN, *DISMISSALS],
        columns=list(USER_COLUMNS),
    )
    assert {(r["t"], r["c"], r["d"], r["n"]) for r in columns} == {
        ("users", "notices_opened_at", aware, "YES"),
        ("users", "notices_cleared_through", aware, "YES"),
        (SEEN, "user_id", "uuid", "NO"),
        (SEEN, "answer_id", "uuid", "NO"),
        (SEEN, "seen_at", aware, "NO"),
        ("notice_answer_dismissals", "user_id", "uuid", "NO"),
        ("notice_answer_dismissals", "answer_id", "uuid", "NO"),
        ("notice_answer_dismissals", "through", aware, "NO"),
        ("notice_season_dismissals", "user_id", "uuid", "NO"),
        ("notice_season_dismissals", "season_id", "uuid", "NO"),
        ("notice_season_dismissals", "kind", "text", "NO"),
        ("notice_season_dismissals", "through", aware, "NO"),
    }
    assert [r for r in columns if r["t"] == "users" and r["v"] is not None] == []
    keys = await fetch(
        engine,
        "SELECT c.conrelid::regclass::text AS t, c.contype::text AS k, "
        "c.confrelid::regclass::text AS target, c.confdeltype::text AS on_delete, "
        "(SELECT string_agg(a.attname, ',' ORDER BY x.ord) FROM unnest(c.conkey) "
        " WITH ORDINALITY AS x(num, ord) JOIN pg_attribute a "
        " ON a.attrelid = c.conrelid AND a.attnum = x.num) AS cols, c.convalidated AS ok "
        "FROM pg_constraint c WHERE c.contype IN ('p', 'f') "
        "AND c.conrelid::regclass::text = ANY(:tables)",
        tables=[SEEN, *DISMISSALS],
    )
    assert all(r["ok"] for r in keys)
    primary = {(r["t"], r["cols"]) for r in keys if r["k"] == "p"}
    assert primary == {
        (SEEN, "user_id,answer_id"),
        ("notice_answer_dismissals", "user_id,answer_id"),
        ("notice_season_dismissals", "user_id,season_id,kind"),
    }
    foreign = {(r["t"], r["cols"], r["target"], r["on_delete"]) for r in keys if r["k"] == "f"}
    assert foreign == {
        (SEEN, "user_id", "users", "c"),
        (SEEN, "answer_id", "answers", "c"),
        ("notice_answer_dismissals", "user_id", "users", "c"),
        ("notice_answer_dismissals", "answer_id", "answers", "c"),
        ("notice_season_dismissals", "user_id", "users", "c"),
        ("notice_season_dismissals", "season_id", "seasons", "c"),
    }
    indexes = await fetch(
        engine,
        "SELECT i.indrelid::regclass::text AS t, i.indexrelid::regclass::text AS name, "
        "a.attname AS first FROM pg_index i JOIN pg_attribute a "
        "ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0] "
        "WHERE i.indisvalid AND i.indrelid::regclass::text = ANY(:tables)",
        tables=[SEEN, *DISMISSALS],
    )
    assert (SEEN, "ix_comment_seen_answer_id", "answer_id") in {
        (r["t"], r["name"], r["first"]) for r in indexes
    }
    assert {
        ("notice_answer_dismissals", "answer_id"),
        ("notice_season_dismissals", "season_id"),
    } <= {(r["t"], r["first"]) for r in indexes}


async def test_a_season_dismissal_takes_only_the_kind_revealed(
    mig: str, engine: Any, web_app_factory: WebAppFactory
) -> None:
    w = build_comment_world(as_notice_api(web_app_factory()))
    sql = (
        "INSERT INTO notice_season_dismissals (user_id, season_id, kind, through) "
        "VALUES (:u, :s, :k, :t)"
    )
    ids = {"u": uuid.UUID(w.a.user_id), "s": uuid.UUID(w.season_id), "t": w.reveal}
    assert await execute(engine, sql, k="revealed", **ids) == 1
    for kind in ("comment", "", "Revealed"):
        with pytest.raises(IntegrityError):
            await execute(engine, sql, k=kind, **ids)


async def test_comments_from_before_the_release_have_a_row_without_a_dot(
    mig: str, engine: Any, web_app_factory: WebAppFactory
) -> None:
    w: CommentWorld = build_comment_world(as_notice_api(web_app_factory()))
    a2, b1, c1 = (w.answers[k] for k in ("a2", "b1", "c1"))
    t = w.reveal + HOUR
    await add_comment(engine, w.a1, w.b, t)
    await add_comment(engine, w.a1, w.c, t + timedelta(microseconds=7))
    await add_comment(engine, a2, w.b, t)
    # 마지막 한마디는 숨긴 것과 내가 쓴 것도 든다
    await add_comment(engine, a2, w.c, t + HOUR, hidden=True)
    await add_comment(engine, b1, w.b, t + 2 * HOUR)
    await move(engine, mig, ("downgrade", "0023"), ("upgrade", "0025"))
    rows = await fetch(engine, "SELECT user_id, answer_id, seen_at FROM comment_seen")
    assert {(str(r["user_id"]), str(r["answer_id"]), r["seen_at"]) for r in rows} == {
        (w.a.user_id, w.a1, t + timedelta(microseconds=7)),
        (w.a.user_id, a2, t + HOUR),
        (w.b.user_id, b1, t + 2 * HOUR),
    }
    assert len(rows) == 3, "한마디가 없는 답에는 행이 없다"
    await move(engine, mig, ("upgrade", "head"))

    napi: NoticeApi = as_notice_api(web_app_factory())
    napi.clock.set(t + 3 * HOUR)
    listed = napi.rows(w.a)
    for answer in (w.a1, a2):
        row = comment_row(listed, answer)
        assert row is not None and row["is_new"] is False
    revealed = revealed_row(listed, w.season_id)
    assert revealed is not None and revealed["is_new"] is True
    assert napi.has_new(w.a) is True, "연출을 안 본 공개됨 줄의 점은 켜진다"
    assert napi.reveal_seen(w.a.token, w.code).status_code == 201
    assert napi.has_new(w.a) is False
    # 출시 뒤에 온 한마디는 점을 켠다
    napi.write(w.b, w.a1, "출시 뒤")
    napi.write(w.b, c1, "백필에 없던 답")
    assert napi.has_new(w.a) is True and napi.has_new(w.c) is True


async def test_going_down_and_up_loses_dismissals_but_keeps_answers_and_comments(
    mig: str, engine: Any, web_app_factory: WebAppFactory
) -> None:
    napi = as_notice_api(web_app_factory())
    w = build_comment_world(napi)
    w.open(w.reveal + HOUR)
    napi.write(w.b, w.a1, "남을 한마디")
    rows = napi.rows(w.a)
    for row in rows:
        napi.dismiss_row(w.a, row)
    napi.open_list(w.a)
    napi.clear(w.a)
    tables = ("answers", "comments")
    kept = [await fetch(engine, f"SELECT * FROM {t} ORDER BY id") for t in tables]  # noqa: S608
    await move(engine, mig, ("downgrade", "0023"), ("upgrade", "head"))
    state = await notice_state(engine, w.a)
    assert (state["opened"], state["cleared"], state["dismissed"]) == (None, None, {})
    assert kept == [
        await fetch(engine, f"SELECT * FROM {t} ORDER BY id")  # noqa: S608
        for t in tables
    ]
    again = as_notice_api(web_app_factory()).rows(w.a)
    assert [(r["kind"], r["at"]) for r in again] == [(r["kind"], r["at"]) for r in rows]
