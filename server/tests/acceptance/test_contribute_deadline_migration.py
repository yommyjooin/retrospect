"""계약: `docs/architecture/contracts/seasons.md` "보태기 마감 정하기 (#737)" → "데이터".

- `Season.contribute_deadline`: 시간대 있는 시각, `NULL` 허용, 처음 값 `NULL`.
- `reveal_at`과 비교하는 CHECK는 없다(공개일을 앞당기면 저장된 값이 더 늦을 수 있다).
- 마이그레이션: 이미 있는 시즌은 모두 `NULL`. `downgrade`는 열을 지운다. `NULL`이 아닌 시즌이
  하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다.

리비전 번호는 계약이 정하지 않았다. `0021` 뒤에 온다는 것만 가정하고 `downgrade 0021`로 내린다.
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
from tests.acceptance.support import (
    Factory,
    alembic_command,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_contribute import DAY, make_cw

BASE = "0021"


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def column(url: str) -> list[tuple[Any, ...]]:
    return await _rows(
        url,
        "SELECT is_nullable, data_type, column_default FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'seasons' "
        "AND column_name = 'contribute_deadline'",
    )


async def version(url: str) -> list[tuple[Any, ...]]:
    return await _rows(url, "SELECT version_num FROM alembic_version")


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


async def test_contribute_deadline_is_a_nullable_timestamptz_without_a_default(mig: str) -> None:
    assert await column(mig) == [("YES", "timestamp with time zone", None)]


async def test_a_season_written_directly_has_no_deadline(make: Factory, auth_db: Any) -> None:
    season = await make.season()
    async with auth_db.connect() as conn:
        value = (
            await conn.execute(
                text("SELECT contribute_deadline FROM seasons WHERE id = :s"), {"s": season.id}
            )
        ).scalar_one()
    assert value is None


async def test_the_database_accepts_a_deadline_after_reveal(
    mig: str, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi)
    async with auth_db.begin() as conn:
        await conn.execute(
            text("UPDATE seasons SET contribute_deadline = :d WHERE id = :s"),
            {"d": w.reveal_at + DAY, "s": uuid.UUID(w.id)},
        )


async def test_downgrading_removes_the_column_and_upgrading_leaves_existing_seasons_unset(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    w = make_cw(aapi, closes_before=None)
    await engine.dispose()
    run_alembic(mig, "downgrade", BASE)
    assert await version(mig) == [(BASE,)]
    assert await column(mig) == []
    run_alembic(mig, "upgrade", "head")
    rows = await _rows(mig, "SELECT id, contribute_deadline FROM seasons")
    assert rows == [(uuid.UUID(w.id), None)]


async def test_downgrade_fails_and_changes_nothing_while_a_season_has_a_deadline(
    mig: str, aapi: AnswerApi, engine: Any
) -> None:
    make_cw(aapi, closes_before=None)
    make_cw(aapi)
    before = (await version(mig), set(await _rows(mig, "SELECT * FROM seasons")))
    await engine.dispose()
    result = alembic_command(mig, "downgrade", BASE)
    assert result.returncode != 0, "마감을 정한 시즌이 있으면 내리기는 실패한다"
    assert (await version(mig), set(await _rows(mig, "SELECT * FROM seasons"))) == before
