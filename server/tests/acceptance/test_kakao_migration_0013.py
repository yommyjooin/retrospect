"""계약: `docs/architecture/contracts/auth.md` "카카오 로그인" "데이터"
마이그레이션 `0013` (#30, ADR 0011). #181이 `0011`을, #182가 `0012`를 먼저 써서 다음 번호가 됐다.

- 리비전 id `"0013"`, `down_revision` `"0012"`.
- 올리기: `kakao_id`가 NULL이 아닌 행이 있으면 아무것도 바꾸지 않고 실패한다(오류 문구에는 행 수만).
  그다음 `kakao_id` → `kakao_hash` 열 이름, `uq_users_kakao_id` → `uq_users_kakao_hash`,
  CHECK `ck_users_one_login_method`(`num_nonnulls(phone_hash, kakao_hash) <= 1`) 추가.
- 내리기: CHECK를 지우고 이름을 되돌린다. 값은 잃지 않는다.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import UTC, alembic_command, run_alembic, truncate_public_tables

BASE = datetime(2031, 1, 1, tzinfo=UTC)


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


async def user_columns(url: str) -> set[str]:
    rows = await _rows(
        url,
        "SELECT column_name::text FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'users'",
    )
    return {r[0] for r in rows}


async def user_constraints(url: str) -> set[str]:
    rows = await _rows(
        url, "SELECT conname::text FROM pg_constraint WHERE conrelid = 'users'::regclass"
    )
    return {r[0] for r in rows}


async def insert_user(url: str, **values: Any) -> uuid.UUID:
    uid = uuid.uuid4()
    row = {"id": uid, "created_at": BASE, **values}
    cols = ", ".join(row)
    params = ", ".join(f":{c}" for c in row)
    await _exec(url, f"INSERT INTO users ({cols}) VALUES ({params})", row)  # noqa: S608
    return uid


@pytest.fixture
async def at_0012(migrated: str, engine: Any) -> Any:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0012")
    try:
        yield url
    finally:
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "downgrade", "0012")
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_revision_0013_comes_right_after_0012_and_renames_kakao_id_to_kakao_hash(
    at_0012: str,
) -> None:
    url = at_0012
    assert "kakao_id" in await user_columns(url)
    run_alembic(url, "upgrade", "0013")
    assert await version(url) == ["0013"]
    columns = await user_columns(url)
    assert "kakao_hash" in columns and "kakao_id" not in columns
    names = await user_constraints(url)
    assert {"uq_users_kakao_hash", "ck_users_one_login_method"} <= names
    assert "uq_users_kakao_id" not in names
    run_alembic(url, "downgrade", "-1")
    assert await version(url) == ["0012"]


async def test_upgrade_to_0013_fails_and_changes_nothing_when_kakao_id_has_values(
    at_0012: str,
) -> None:
    url = at_0012
    marks = [f"kakao-{secrets.token_hex(8)}" for _ in range(2)]
    for m in marks:
        await insert_user(url, kakao_id=m)
    result = alembic_command(url, "upgrade", "0013")
    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert all(m not in output for m in marks), "오류 문구에 값이 나오면 안 된다(행 수만)"
    assert await version(url) == ["0012"]
    assert "kakao_id" in await user_columns(url)
    assert "ck_users_one_login_method" not in await user_constraints(url)
    stored = {r[0] for r in await _rows(url, "SELECT kakao_id FROM users")}
    assert stored == set(marks)


async def test_after_0013_a_row_with_both_phone_hash_and_kakao_hash_is_rejected(
    at_0012: str,
) -> None:
    url = at_0012
    run_alembic(url, "upgrade", "0013")
    await insert_user(url, phone_hash="p" * 74)
    await insert_user(url, kakao_hash="k" * 74)
    await insert_user(url)
    with pytest.raises(IntegrityError):
        await insert_user(url, phone_hash="q" * 74, kakao_hash="j" * 74)
    with pytest.raises(IntegrityError):
        await insert_user(url, kakao_hash="k" * 74)


async def test_downgrade_from_0013_keeps_the_values_in_kakao_id_and_drops_the_check(
    at_0012: str,
) -> None:
    url = at_0012
    run_alembic(url, "upgrade", "0013")
    value = "h" * 74
    uid = await insert_user(url, kakao_hash=value)
    run_alembic(url, "downgrade", "0012")
    columns = await user_columns(url)
    assert "kakao_id" in columns and "kakao_hash" not in columns
    names = await user_constraints(url)
    assert "uq_users_kakao_id" in names
    assert not names & {"uq_users_kakao_hash", "ck_users_one_login_method"}
    assert await _rows(url, "SELECT kakao_id FROM users WHERE id = :i", {"i": uid}) == [(value,)]
    await insert_user(url, phone_hash="r" * 74, kakao_id="both-allowed-again")
