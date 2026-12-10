"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "데이터", 마이그레이션 `0014`,
`contracts/accounts-delete.md` `POST /me/delete` 6단계(얼굴 장식 명단 행도 지워진다).

- 리비전 id `"0014"`, `down_revision` `"0013"`.
- 표 `ornament_rosters`: `season_id`(FK seasons ON DELETE CASCADE), `user_id`(FK users ON DELETE
  CASCADE), `first_answered_at`(timestamptz NOT NULL), 기본 키 `(season_id, user_id)`.
- `seasons.roster_fixed_at`(timestamptz, NULL 허용). 이미 있는 시즌은 `NULL`.
- `downgrade`는 더한 표·열만 지운다.
- 올리기·내리기 모두 첫머리에 `SET LOCAL lock_timeout = '2s'`: `seasons`를 못 잡으면 약 2초 안에
  실패하고 아무것도 바뀌지 않는다.
- 계정 삭제는 그 계정의 명단 행을 지운다. 시즌이 지워지면 그 시즌의 명단 행도 지워진다.
"""

from __future__ import annotations

import asyncio
import subprocess
import time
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
    instant,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_delete import (
    DeleteApi,
    account_footprint,
    footprint_left,
)
from tests.acceptance.support_reveal import (
    JOB_T0,
    fixed_at,
    reveal_module,
    roster,
    roster_users,
    seed_answer,
    seed_season,
    seed_user,
)

BASE = datetime(2031, 1, 1, tzinfo=UTC)
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)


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


async def tables(url: str) -> set[str]:
    rows = await _rows(url, "SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
    return {r[0] for r in rows}


async def columns(url: str, table: str) -> dict[str, tuple[Any, ...]]:
    rows = await _rows(
        url,
        "SELECT column_name, data_type, is_nullable, column_default "
        "FROM information_schema.columns WHERE table_schema = 'public' AND table_name = :t",
        {"t": table},
    )
    return {r[0]: tuple(r[1:]) for r in rows}


async def constraints(url: str, table: str) -> set[tuple[str, str]]:
    rows = await _rows(
        url,
        "SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint "
        "WHERE conrelid = to_regclass(:t)",
        {"t": f"public.{table}"},
    )
    return {(r[0], r[1]) for r in rows}


async def every_row(url: str) -> dict[str, list[tuple[Any, ...]]]:
    out: dict[str, list[tuple[Any, ...]]] = {}
    for table in sorted(await tables(url) - {"alembic_version"}):
        rows = await _rows(url, f"SELECT CAST(t AS text) FROM {table} AS t")  # noqa: S608
        out[table] = sorted(rows)
    return out


async def seed_0013(url: str, n: int = 3) -> list[uuid.UUID]:
    """0013 스키마에 계정, 시즌 n개(질문·답 하나씩), 주인 없는 시즌 하나를 SQL로 넣는다."""
    owner = uuid.uuid4()
    await _execute(
        url, "INSERT INTO users (id, created_at) VALUES (:id, :at)", {"id": owner, "at": BASE}
    )
    ids: list[uuid.UUID] = []
    for i in range(n + 1):
        sid, qid = uuid.uuid4(), uuid.uuid4()
        ids.append(sid)
        await _execute(
            url,
            "INSERT INTO seasons (id, owner_user_id, title, theme, object_type, reveal_at,"
            " visibility, invite_code, created_at) "
            "VALUES (:id, :owner, :title, NULL, 'tree', :reveal, :vis, :code, :at)",
            {
                "id": sid,
                "owner": owner if i < n else None,
                "title": f"시즌 {i}",
                "reveal": datetime(2030, 12, 25, 19, tzinfo=KST) + timedelta(days=i),
                "vis": ("link", "private", "public")[i % 3],
                "code": random_invite_code(),
                "at": BASE + timedelta(seconds=i),
            },
        )
        await _execute(
            url,
            "INSERT INTO questions (id, season_id, text, position, answer_phase)"
            " VALUES (:id, :sid, :t, 1, 'before_reveal')",
            {"id": qid, "sid": sid, "t": f"질문 {i}"},
        )
        await _execute(
            url,
            "INSERT INTO answers (id, question_id, author_nickname, user_id, body, created_at)"
            " VALUES (:id, :q, '닉', :u, :b, :at)",
            {"id": uuid.uuid4(), "q": qid, "u": owner, "b": f"답 {i}", "at": BASE},
        )
    return ids


@pytest.fixture
async def at_0013(migrated: str, engine: Any) -> Any:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0013")
    try:
        yield url
    finally:
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "downgrade", "0013")
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


# ---------------------------------------------------------------- 마이그레이션


async def test_revision_0014_comes_right_after_0013_and_adds_the_roster_table_and_column(
    at_0013: str,
) -> None:
    url = at_0013
    assert await version(url) == ["0013"]
    assert "ornament_rosters" not in await tables(url)
    assert "roster_fixed_at" not in await columns(url, "seasons")
    run_alembic(url, "upgrade", "0014")
    assert await version(url) == ["0014"]
    assert "ornament_rosters" in await tables(url)
    assert "roster_fixed_at" in await columns(url, "seasons")
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0013"]


async def test_migration_0014_leaves_existing_seasons_unfixed_and_keeps_every_other_row(
    at_0013: str,
) -> None:
    url = at_0013
    ids = await seed_0013(url)
    before = await every_row(url)
    run_alembic(url, "upgrade", "0014")
    got = dict(await _rows(url, "SELECT id, roster_fixed_at FROM seasons"))
    assert got == dict.fromkeys(ids)
    assert await _rows(url, "SELECT count(*) FROM ornament_rosters") == [(0,)]
    after = await every_row(url)
    for table in ("users", "questions", "answers"):
        assert after[table] == before[table], table
    run_alembic(url, "downgrade", "0013")
    assert await every_row(url) == before


async def test_after_0014_the_roster_table_has_the_contract_columns_and_keys(
    at_0013: str,
) -> None:
    url = at_0013
    run_alembic(url, "upgrade", "0014")
    cols = await columns(url, "ornament_rosters")
    assert set(cols) == {"season_id", "user_id", "first_answered_at"}
    assert cols["season_id"][:2] == ("uuid", "NO")
    assert cols["user_id"][:2] == ("uuid", "NO")
    assert cols["first_answered_at"][:2] == ("timestamp with time zone", "NO")
    fixed = (await columns(url, "seasons"))["roster_fixed_at"]
    assert fixed[:2] == ("timestamp with time zone", "YES")
    assert fixed[2] is None, "기본값 없음(처음에는 NULL)"
    defs = {d for _, d in await constraints(url, "ornament_rosters")}
    assert "PRIMARY KEY (season_id, user_id)" in defs
    assert "FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE" in defs
    assert "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE" in defs


async def test_after_0014_a_roster_row_is_unique_per_season_and_account(at_0013: str) -> None:
    url = at_0013
    [sid, *_] = await seed_0013(url, 1)
    run_alembic(url, "upgrade", "0014")
    [(uid,)] = await _rows(url, "SELECT id FROM users")
    insert = (
        "INSERT INTO ornament_rosters (season_id, user_id, first_answered_at) VALUES (:s, :u, :at)"
    )
    await _execute(url, insert, {"s": sid, "u": uid, "at": BASE})
    with pytest.raises(IntegrityError):
        await _execute(url, insert, {"s": sid, "u": uid, "at": BASE + HOUR})
    with pytest.raises(IntegrityError):
        await _execute(url, insert, {"s": sid, "u": uuid.uuid4(), "at": BASE})


async def test_migration_0014_downgrade_drops_only_the_roster_table_and_column(
    at_0013: str,
) -> None:
    url = at_0013
    await seed_0013(url)
    season_cols = await columns(url, "seasons")
    season_cons = await constraints(url, "seasons")
    table_names = await tables(url)
    before = await every_row(url)
    run_alembic(url, "upgrade", "0014")
    await _execute(url, "UPDATE seasons SET roster_fixed_at = :at", {"at": BASE})
    [(uid,)] = await _rows(url, "SELECT id FROM users")
    [(sid,), *_] = await _rows(url, "SELECT id FROM seasons")
    await _execute(
        url,
        "INSERT INTO ornament_rosters (season_id, user_id, first_answered_at) VALUES (:s, :u, :a)",
        {"s": sid, "u": uid, "a": BASE},
    )
    run_alembic(url, "downgrade", "0013")
    assert await version(url) == ["0013"]
    assert await tables(url) == table_names
    assert await columns(url, "seasons") == season_cols
    assert await constraints(url, "seasons") == season_cons
    assert await every_row(url) == before


async def test_migration_0014_round_trip_ends_with_unfixed_seasons(at_0013: str) -> None:
    url = at_0013
    ids = await seed_0013(url)
    run_alembic(url, "upgrade", "head")
    run_alembic(url, "downgrade", "0013")
    result = alembic_command(url, "upgrade", "head")
    assert result.returncode == 0, result.stdout + result.stderr
    got = dict(await _rows(url, "SELECT id, roster_fixed_at FROM seasons"))
    assert got == dict.fromkeys(ids)


# ---------------------------------------------------------------- FK CASCADE


async def test_deleting_a_season_row_deletes_its_roster_rows(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    s1 = await seed_season(auth_db, reveal_at=JOB_T0 - HOUR, owner=owner)
    s2 = await seed_season(auth_db, reveal_at=JOB_T0 - HOUR, owner=owner)
    for s in (s1, s2):
        await seed_answer(auth_db, s.q_before, a, s.reveal_at - DAY)
    await reveal_module().run_reveal(sessionmaker, lambda: JOB_T0)
    async with auth_db.begin() as conn:
        # 0015(#176): 답이 있는 질문·시즌 행은 DB가 지우지 못하므로 답을 먼저 지운다.
        await conn.execute(
            text(
                "DELETE FROM answers WHERE question_id IN "
                "(SELECT id FROM questions WHERE season_id = :id)"
            ),
            {"id": s1.id},
        )
        await conn.execute(text("DELETE FROM seasons WHERE id = :id"), {"id": s1.id})
    assert {r[0] for r in await roster(auth_db)} == {s2.id}


async def test_deleting_a_user_row_deletes_its_roster_rows(auth_db: Any, sessionmaker: Any) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    b = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=JOB_T0 - HOUR, owner=owner)
    await seed_answer(auth_db, s.q_before, a, s.reveal_at - DAY)
    await seed_answer(auth_db, s.q_before2, b, s.reveal_at - DAY)
    await reveal_module().run_reveal(sessionmaker, lambda: JOB_T0)
    async with auth_db.begin() as conn:
        await conn.execute(text("DELETE FROM answers WHERE user_id = :u"), {"u": a})
        await conn.execute(text("DELETE FROM users WHERE id = :u"), {"u": a})
    assert await roster_users(auth_db, s.id) == {b}


# ---------------------------------------------------------------- 계정 삭제 (accounts-delete 6)


async def test_account_deletion_removes_the_accounts_roster_rows_and_leaves_no_trace(
    dapi: DeleteApi, auth_db: Any, sessionmaker: Any
) -> None:
    tag = uuid.uuid4().hex[:5]
    owner = dapi.person(f"명주{tag}")
    stays = dapi.person(f"명남{tag}")
    leaver = dapi.person(f"명떠{tag}")
    season = dapi.new_season(owner, ["공개 전 질문"])
    code = season["invite_code"]
    qid = season["questions"][0]["id"]
    dapi.answer(stays, code, qid, f"남는 답 {tag}")
    mine = dapi.answer(leaver, code, qid, f"떠나는 사람 본문 {tag}")
    reveal = instant(season["reveal_at"])
    await reveal_module().run_reveal(sessionmaker, lambda: reveal)
    sid = uuid.UUID(season["id"])
    assert await roster_users(auth_db, sid) == {uuid.UUID(stays.user_id), uuid.UUID(leaver.user_id)}
    fixed = (await fixed_at(auth_db))[sid]
    fp = await account_footprint(auth_db, leaver.user_id, my_answer_bodies=[mine["body"]])
    dapi.clock.set(reveal + HOUR)
    dapi.delete_me(leaver)
    assert await roster_users(auth_db, sid) == {uuid.UUID(stays.user_id)}
    assert (await fixed_at(auth_db))[sid] == fixed, "남은 시즌의 고정 시각은 그대로"
    # 삭제한 계정의 값은 어느 표에도(`ornament_rosters` 포함, 표는 카탈로그로 훑는다) 남지 않는다.
    assert await footprint_left(auth_db, fp) == []


async def test_deleting_a_season_owner_removes_the_roster_rows_of_seasons_deleted_with_it(
    dapi: DeleteApi, auth_db: Any, sessionmaker: Any
) -> None:
    tag = uuid.uuid4().hex[:5]
    owner = dapi.person(f"혼주{tag}")
    season = dapi.new_season(owner, ["공개 전 질문"])
    dapi.answer(owner, season["invite_code"], season["questions"][0]["id"], "혼자 답")
    reveal = instant(season["reveal_at"])
    await reveal_module().run_reveal(sessionmaker, lambda: reveal)
    assert len(await roster(auth_db)) == 1
    dapi.clock.set(reveal + HOUR)
    dapi.delete_me(owner)
    assert await roster(auth_db) == set()


# ---------------------------------------------------------------- 잠금 대기 상한 (lock_timeout 2초)


# 계약: 올리기·내리기 모두 첫머리에 `SET LOCAL lock_timeout = '2s'`. 못 잡으면 실패하고 아무것도
# 바뀌지 않는다. 판정은 DB 쪽에서 본 잠금 대기 시간(다른 연결이 `seasons`를 쥐고 있는 동안 막힌
# 시간)으로 한다. alembic 시작 시간과 상관없다. 앱 `lock_timeout`(3초)보다 짧아야 한다.
LOCK_WAIT_MIN = 1.5
LOCK_WAIT_MAX = 2.9
# lock_timeout이 없는 구현은 이 시간 뒤 잠금이 풀려 성공하고, 테스트는 종료 코드로 실패한다.
HOLD_RELEASE_SECONDS = 8.0
POLL_SECONDS = 0.02


async def _blocked_wait_while_seasons_is_held(
    url: str, *args: str
) -> tuple[subprocess.CompletedProcess[str], float | None]:
    """다른 연결이 `seasons`를 ACCESS SHARE로 쥔 동안 `alembic <args>`를 돌린다.

    돌려주는 것: alembic 결과, DB에서 본 막힌 시간(초, 막힌 적이 없으면 `None`).
    """
    eng = create_engine(url)
    try:
        async with eng.connect() as holder:
            tx = await holder.begin()
            await holder.execute(text("LOCK TABLE seasons IN ACCESS SHARE MODE"))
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
                    # pg_stat_activity는 트랜잭션마다 한 번 찍은 사진이다. 매번 새로 본다.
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


async def test_migration_0014_upgrade_gives_up_on_a_held_seasons_lock_in_2s_and_changes_nothing(
    at_0013: str,
) -> None:
    url = at_0013
    await seed_0013(url)
    before = await every_row(url)
    season_cols = await columns(url, "seasons")
    table_names = await tables(url)
    result, wait = await _blocked_wait_while_seasons_is_held(url, "upgrade", "0014")
    out = result.stdout + result.stderr
    assert result.returncode != 0, f"잠금을 기다려 성공했다(대기 {wait}초)\n{out}"
    assert "lock timeout" in out, out
    assert wait is not None, "seasons 잠금에 막힌 적이 없다"
    assert LOCK_WAIT_MIN <= wait <= LOCK_WAIT_MAX, wait
    assert await version(url) == ["0013"]
    assert await tables(url) == table_names
    assert await columns(url, "seasons") == season_cols
    assert await every_row(url) == before
    # 잠금이 풀리면 다시 돌려 올라간다.
    run_alembic(url, "upgrade", "0014")
    assert await version(url) == ["0014"]


async def test_migration_0014_downgrade_gives_up_on_a_held_seasons_lock_in_2s_and_changes_nothing(
    at_0013: str,
) -> None:
    url = at_0013
    await seed_0013(url)
    run_alembic(url, "upgrade", "0014")
    await _execute(url, "UPDATE seasons SET roster_fixed_at = :at", {"at": BASE})
    [(uid,)] = await _rows(url, "SELECT id FROM users")
    [(sid,), *_] = await _rows(url, "SELECT id FROM seasons")
    await _execute(
        url,
        "INSERT INTO ornament_rosters (season_id, user_id, first_answered_at) VALUES (:s, :u, :a)",
        {"s": sid, "u": uid, "a": BASE},
    )
    before = await every_row(url)
    season_cols = await columns(url, "seasons")
    table_names = await tables(url)
    result, wait = await _blocked_wait_while_seasons_is_held(url, "downgrade", "0013")
    out = result.stdout + result.stderr
    assert result.returncode != 0, f"잠금을 기다려 성공했다(대기 {wait}초)\n{out}"
    assert "lock timeout" in out, out
    assert wait is not None, "seasons 잠금에 막힌 적이 없다"
    assert LOCK_WAIT_MIN <= wait <= LOCK_WAIT_MAX, wait
    assert await version(url) == ["0014"]
    assert await tables(url) == table_names
    assert await columns(url, "seasons") == season_cols
    assert await every_row(url) == before
    run_alembic(url, "downgrade", "0013")
    assert await version(url) == ["0013"]
