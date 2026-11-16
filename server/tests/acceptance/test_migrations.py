"""계약: `server/`에서 `alembic upgrade head`, `alembic downgrade base`가
DATABASE_URL 기준으로 동작한다.

testing.md: `upgrade head` → `downgrade base` → `upgrade head`가 모두 성공해야 한다.

이 테스트는 세션 공용 스키마를 내렸다 올린다. 끝날 때 반드시 head 상태로 되돌리고,
공용 엔진의 커넥션 풀을 비워 (지워졌다 다시 생긴 테이블에 대한) 캐시된 문장을 버린다.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import text

# isort: split
from app.db.base import Base
from app.db.models import Answer, Question, Season, User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import run_alembic


async def existing_model_tables(url: str) -> set[str]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            rows = await conn.execute(
                text(
                    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
                )
            )
            present = {r[0] for r in rows}
    finally:
        await eng.dispose()
    return present & {t.name for t in Base.metadata.sorted_tables}


async def test_migrations_upgrade_downgrade_upgrade_roundtrip(migrated: str, engine: Any) -> None:
    url = migrated
    model_tables = {t.name for t in Base.metadata.sorted_tables}
    assert {m.__table__.name for m in (User, Season, Question, Answer)} <= model_tables

    await engine.dispose()
    try:
        assert await existing_model_tables(url) == model_tables

        run_alembic(url, "downgrade", "base")
        assert await existing_model_tables(url) == set()

        run_alembic(url, "upgrade", "head")
        assert await existing_model_tables(url) == model_tables

        run_alembic(url, "downgrade", "base")
        assert await existing_model_tables(url) == set()
    finally:
        run_alembic(url, "upgrade", "head")
        await engine.dispose()

    assert await existing_model_tables(url) == model_tables


async def test_upgrade_head_is_idempotent(migrated: str) -> None:
    run_alembic(migrated, "upgrade", "head")
    run_alembic(migrated, "upgrade", "head")
