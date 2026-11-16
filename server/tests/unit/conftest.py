"""단위 테스트 픽스처. 진짜 PostgreSQL에 마이그레이션을 적용해서 쓴다 (mock 없음).

인수 테스트의 conftest와 독립이다. 같은 DB를 쓰므로 테스트마다 테이블을 비운다.
"""

from __future__ import annotations

import os
import subprocess
import sys
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.base import Base
from app.db.session import create_engine, create_sessionmaker

SERVER_DIR = Path(__file__).resolve().parents[2]


def _alembic(url: str, *args: str) -> None:
    subprocess.run(  # noqa: S603 - 고정된 인자로 alembic 실행
        [sys.executable, "-m", "alembic", *args],
        cwd=SERVER_DIR,
        env={**os.environ, "DATABASE_URL": url},
        check=True,
        capture_output=True,
        timeout=120,
    )


@pytest.fixture(scope="session")
def unit_db_url() -> Iterator[str]:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.fail("TEST_DATABASE_URL 환경 변수가 필요합니다.", pytrace=False)
    _alembic(url, "upgrade", "head")
    yield url


@pytest_asyncio.fixture(scope="session")
async def unit_engine(unit_db_url: str) -> AsyncIterator[AsyncEngine]:
    eng = create_engine(unit_db_url)
    yield eng
    await eng.dispose()


async def _truncate(engine: AsyncEngine) -> None:
    names = ", ".join(t.name for t in Base.metadata.sorted_tables)
    async with engine.begin() as conn:
        await conn.execute(text(f"TRUNCATE {names} CASCADE"))


@pytest_asyncio.fixture
async def sm(unit_engine: AsyncEngine) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    # 다른 테스트가 마이그레이션을 내렸다 올렸을 수 있으니 캐시된 커넥션을 버린다.
    await unit_engine.dispose()
    await _truncate(unit_engine)
    yield create_sessionmaker(unit_engine)
    await _truncate(unit_engine)
