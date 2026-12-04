"""계약: `docs/architecture/contracts/accounts-delete.md` "데이터", server-foundation `Season`.

- `Season.owner_user_id`는 `NULL`을 허용한다. FK `users.id`는 `ON DELETE SET NULL`.
- `Otp.purpose`: `"login"` | `"account_delete"`. NOT NULL, DB `server_default` `"login"`, CHECK
  제약.
- 마이그레이션 `0007`(리비전 id `"0007"`, `down_revision` `"0006"`)이 위 두 가지를
  바꾼다. 기존 인증번호는 `"login"`.
  `downgrade`는 `owner_user_id`가 `NULL`인 시즌이 있으면 실패한다(실패하면 바뀐 것이 남지 않는다).
  없으면 NOT NULL·FK·`purpose`를 0006 상태로 되돌린다.
- testing.md: `upgrade head` → `downgrade` → `upgrade head`가 모두 성공한다.

head는 0008(#70) 이후일 수 있다. 0007 자체를 보는 테스트는 먼저 0007로 내린 뒤 본다.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

# isort: split
from app.db.models import Season, User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    UTC,
    new_phone,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_delete import DeleteAppFactory

USERS = User.__table__.name
SEASONS = Season.__table__.name
OTPS = "otps"  # 계약에 나온 테이블 이름
OWNER_OF = f"SELECT owner_user_id FROM {SEASONS} WHERE id = :id"  # noqa: S608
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


async def _execute(url: str, sql: str, params: dict[str, Any] | None = None) -> None:
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text(sql), params or {})
    finally:
        await eng.dispose()


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def schema_state(url: str) -> dict[str, Any]:
    """0007이 바꾸는 것만 모은 스키마 상태."""
    owner = await _rows(
        url,
        "SELECT is_nullable FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t AND column_name = 'owner_user_id'",
        {"t": SEASONS},
    )
    fk = await _rows(
        url,
        "SELECT rc.delete_rule, ccu.table_name, ccu.column_name "
        "FROM information_schema.referential_constraints rc "
        "JOIN information_schema.key_column_usage k "
        "  ON k.constraint_name = rc.constraint_name "
        " AND k.constraint_schema = rc.constraint_schema "
        "JOIN information_schema.constraint_column_usage ccu "
        "  ON ccu.constraint_name = rc.unique_constraint_name "
        " AND ccu.constraint_schema = rc.unique_constraint_schema "
        "WHERE k.table_schema = 'public' AND k.table_name = :t AND k.column_name = 'owner_user_id'",
        {"t": SEASONS},
    )
    purpose = await _rows(
        url,
        "SELECT is_nullable, column_default FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t AND column_name = 'purpose'",
        {"t": OTPS},
    )
    otp_checks = await _rows(
        url,
        "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c "
        "JOIN pg_class r ON r.oid = c.conrelid JOIN pg_namespace n ON n.oid = r.relnamespace "
        "WHERE n.nspname = 'public' AND r.relname = :t AND c.contype = 'c'",
        {"t": OTPS},
    )
    return {
        "owner_nullable": owner[0][0] if owner else None,
        "owner_fk": sorted(fk),
        "purpose": purpose[0] if purpose else None,
        "otp_checks": sorted(r[0] for r in otp_checks),
    }


async def alembic_version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def seed_season(url: str, *, owner: uuid.UUID | None) -> uuid.UUID:
    sid = uuid.uuid4()
    await _execute(
        url,
        f"INSERT INTO {SEASONS} "  # noqa: S608
        "(id, owner_user_id, title, theme, object_type, reveal_at, visibility, invite_code, "
        "created_at) VALUES (:id, :o, '마이그레이션 시즌', NULL, 'tree', :r, 'link', :c, :at)",
        {
            "id": sid,
            "o": owner,
            "r": datetime(2031, 12, 25, tzinfo=UTC),
            "c": random_invite_code(),
            "at": BASE,
        },
    )
    return sid


async def seed_user(url: str) -> uuid.UUID:
    uid = uuid.uuid4()
    await _execute(
        url,
        f"INSERT INTO {USERS} (id, created_at) VALUES (:id, :at)",  # noqa: S608
        {"id": uid, "at": BASE},
    )
    return uid


async def table_rows(url: str, table: str) -> list[str]:
    return sorted(
        r[0]
        for r in await _rows(url, f"SELECT row_to_json(t)::text FROM {table} AS t")  # noqa: S608
    )


@pytest.fixture
async def clean(migrated: str, engine: Any) -> Any:
    """빈 head DB. 테스트가 끝나면 비우고 head로 올린다."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        yield url
    finally:
        await _execute(url, f"DELETE FROM {SEASONS} WHERE owner_user_id IS NULL")  # noqa: S608
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


# ---------------------------------------------------------------- head 스키마


async def test_at_head_a_season_owner_is_nullable_and_its_fk_is_on_delete_set_null(
    clean: str,
) -> None:
    state = await schema_state(clean)
    assert state["owner_nullable"] == "YES"
    assert state["owner_fk"] == [("SET NULL", USERS, "id")]


async def test_a_season_can_be_stored_without_an_owner(clean: str) -> None:
    sid = await seed_season(clean, owner=None)
    rows = await _rows(clean, OWNER_OF, {"id": sid})
    assert rows == [(None,)]


async def test_deleting_a_user_row_sets_the_owner_of_their_seasons_to_null(clean: str) -> None:
    uid = await seed_user(clean)
    sid = await seed_season(clean, owner=uid)
    await _execute(clean, f"DELETE FROM {USERS} WHERE id = :id", {"id": uid})  # noqa: S608
    rows = await _rows(clean, OWNER_OF, {"id": sid})
    assert rows == [(None,)]


async def test_a_season_owner_must_still_be_an_existing_user(clean: str) -> None:
    with pytest.raises(DBAPIError):
        await seed_season(clean, owner=uuid.uuid4())


async def test_at_head_otp_purpose_is_not_null_defaults_to_login_and_has_a_check(
    clean: str,
) -> None:
    state = await schema_state(clean)
    assert state["purpose"] is not None, "otps.purpose 열이 있다"
    nullable, default = state["purpose"]
    assert nullable == "NO"
    assert default is not None and "'login'" in default
    assert any("purpose" in c for c in state["otp_checks"])


async def test_otp_purpose_accepts_only_login_and_account_delete(
    clean: str, delete_app_factory: DeleteAppFactory
) -> None:
    api = delete_app_factory()
    me = api.person()  # 로그인 인증번호 행 하나
    api.delete_code(me)  # 삭제용 인증번호 행 하나
    purposes = sorted(r[0] for r in await _rows(clean, f"SELECT purpose FROM {OTPS}"))  # noqa: S608
    assert purposes == ["account_delete", "login"]
    for ok in ("login", "account_delete"):
        await _execute(clean, f"UPDATE {OTPS} SET purpose = :p", {"p": ok})  # noqa: S608
    for bad in ("other", "LOGIN", "", "account-delete"):
        with pytest.raises(DBAPIError):
            await _execute(clean, f"UPDATE {OTPS} SET purpose = :p", {"p": bad})  # noqa: S608
    with pytest.raises(DBAPIError):
        await _execute(clean, f"UPDATE {OTPS} SET purpose = NULL")  # noqa: S608


# ---------------------------------------------------------------- 리비전 id (6ffd912)


async def test_revision_0007_steps_down_to_0006_and_back_up_to_0007(clean: str) -> None:
    url = clean
    run_alembic(url, "downgrade", "0007")
    assert await alembic_version(url) == ["0007"], '리비전 id는 "0007"'
    run_alembic(url, "downgrade", "-1")
    assert await alembic_version(url) == ["0006"], 'down_revision은 "0006"'
    run_alembic(url, "upgrade", "+1")
    assert await alembic_version(url) == ["0007"]
    run_alembic(url, "upgrade", "head")


# ---------------------------------------------------------------- 0007 왕복


async def test_migration_0007_round_trip_restores_the_0006_schema_and_back(clean: str) -> None:
    url = clean
    head = await schema_state(url)
    assert head["owner_nullable"] == "YES" and head["purpose"] is not None, "head는 0007 이후"
    run_alembic(url, "downgrade", "0006")
    at_0006 = await schema_state(url)
    assert await alembic_version(url) == ["0006"]
    assert at_0006["owner_nullable"] == "NO", "0006에서 owner_user_id는 NOT NULL"
    assert at_0006["purpose"] is None, "0006에는 purpose가 없다"
    assert at_0006["owner_fk"] and at_0006["owner_fk"][0][0] != "SET NULL"
    run_alembic(url, "upgrade", "head")
    assert await schema_state(url) == head
    run_alembic(url, "downgrade", "0006")
    assert await schema_state(url) == at_0006
    run_alembic(url, "upgrade", "head")
    assert await schema_state(url) == head


async def test_migration_0007_keeps_existing_rows_and_marks_existing_otps_as_login(
    clean: str, delete_app_factory: DeleteAppFactory, engine: Any
) -> None:
    url = clean
    api = delete_app_factory()
    me = api.person()
    api.delete_code(me)
    api.issue(new_phone())
    uid = await seed_user(url)
    await seed_season(url, owner=uid)
    otps_before = len(await _rows(url, f"SELECT 1 FROM {OTPS}"))  # noqa: S608
    seasons_before = await table_rows(url, SEASONS)
    users_before = await table_rows(url, USERS)
    assert otps_before == 3
    await engine.dispose()
    run_alembic(url, "downgrade", "0006")
    run_alembic(url, "upgrade", "head")
    purposes = [r[0] for r in await _rows(url, f"SELECT purpose FROM {OTPS}")]  # noqa: S608
    assert purposes == ["login"] * otps_before, "기존 인증번호는 login"
    assert await table_rows(url, SEASONS) == seasons_before
    assert await table_rows(url, USERS) == users_before


async def test_migration_0007_upgrades_and_downgrades_empty_tables(clean: str) -> None:
    run_alembic(clean, "downgrade", "0006")
    run_alembic(clean, "upgrade", "0007")
    run_alembic(clean, "downgrade", "0006")
    run_alembic(clean, "upgrade", "head")


# ----------------------------------------------------------- 주인 없는 시즌이 있으면 downgrade 실패


async def test_downgrade_fails_while_an_ownerless_season_exists_and_changes_nothing(
    clean: str, delete_app_factory: DeleteAppFactory, engine: Any
) -> None:
    url = clean
    api = delete_app_factory()
    me = api.person()
    api.delete_code(me)
    uid = await seed_user(url)
    await seed_season(url, owner=uid)
    ownerless = await seed_season(url, owner=None)
    await engine.dispose()
    # 0007 내리기만 본다(0008 내리기는 별도 트랜잭션일 수 있다).
    run_alembic(url, "downgrade", "0007")
    state = await schema_state(url)
    version = await alembic_version(url)
    seasons = await table_rows(url, SEASONS)
    otps = await table_rows(url, OTPS)

    result = alembic_result(url, "downgrade", "0006")

    assert result.returncode != 0, "주인 없는 시즌이 있으면 downgrade가 실패한다"
    assert await alembic_version(url) == version
    assert await schema_state(url) == state
    assert await table_rows(url, SEASONS) == seasons
    assert await table_rows(url, OTPS) == otps

    # 그 시즌을 사람이 정리하면 내려간다(실패 원인이 주인 없는 시즌이었다).
    await _execute(url, f"DELETE FROM {SEASONS} WHERE id = :id", {"id": ownerless})  # noqa: S608
    run_alembic(url, "downgrade", "0006")
    assert (await schema_state(url))["owner_nullable"] == "NO"
    run_alembic(url, "upgrade", "head")


async def test_downgrade_fails_for_an_ownerless_season_made_by_a_real_account_deletion(
    clean: str, delete_app_factory: DeleteAppFactory, engine: Any
) -> None:
    url = clean
    api = delete_app_factory()
    owner = api.person("내려갈주인")
    stayer = api.person("남는사람")
    season = api.new_season(owner, ["질문"])
    api.answer(stayer, season["invite_code"], season["questions"][0]["id"], "남는 답")
    api.delete_me(owner)
    await engine.dispose()
    run_alembic(url, "downgrade", "0007")  # 계정 답만 있으니 0008 내리기는 된다
    result = alembic_result(url, "downgrade", "0006")
    assert result.returncode != 0
    assert await alembic_version(url) == ["0007"]
    assert (await schema_state(url))["owner_nullable"] == "YES"
