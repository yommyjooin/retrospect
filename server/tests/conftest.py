"""모든 테스트의 루트 conftest. 병렬 실행(pytest-xdist) 때 워커마다 테스트 DB를 따로 준다(#148).

pytest는 이 파일을 `tests/acceptance/conftest.py`, `tests/unit/conftest.py`보다 먼저 import한다.
하위 conftest는 모듈을 import할 때 `TEST_DATABASE_URL`을 읽으므로, 여기서 모듈 수준에서 바꿔야 한다.

- 워커(`PYTEST_XDIST_WORKER`, 예: `gw0`)가 있으면 `TEST_DATABASE_URL`의 DB 이름 뒤에 `_<워커>`를
  붙인 DB(예: `retrospect_test_gw0`)를 지우고(`WITH (FORCE)`) 새로 만든 뒤, 환경 변수를 그 DB로
  바꾼다. 같은 서버의 `postgres` DB에 접속해서 만든다. 지난 실행이 남긴 연결·스키마는 함께 지워진다.
- 워커가 없으면(`-n` 없이, 또는 `-n 0`) 아무것도 하지 않는다. 지금처럼 `TEST_DATABASE_URL` 하나를
  쓴다.
- `TEST_DATABASE_URL`이 없으면 아무것도 하지 않는다. 없을 때의 실패는 하위 conftest가 낸다.
"""

from __future__ import annotations

import asyncio
import os

import pytest
from sqlalchemy import text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import create_async_engine


async def _recreate_database(admin_url: URL, name: str) -> None:
    """`admin_url` 서버에 `name` DB를 지우고 새로 만든다. DDL이라 AUTOCOMMIT으로 보낸다."""
    engine = create_async_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        async with engine.connect() as conn:
            quoted = conn.dialect.identifier_preparer.quote_identifier(name)
            await conn.execute(text(f"DROP DATABASE IF EXISTS {quoted} WITH (FORCE)"))
            await conn.execute(text(f"CREATE DATABASE {quoted}"))
    finally:
        await engine.dispose()


def _use_worker_database(base_url: str, worker: str) -> str:
    """워커 전용 DB를 새로 만들고 그 DB의 URL(비밀번호 포함)을 돌려준다."""
    url = make_url(base_url)
    name = f"{url.database}_{worker}"
    asyncio.run(_recreate_database(url.set(database="postgres"), name))
    return url.set(database=name).render_as_string(hide_password=False)


_worker = os.environ.get("PYTEST_XDIST_WORKER")
_base_url = os.environ.get("TEST_DATABASE_URL")
if _worker and _base_url:
    os.environ["TEST_DATABASE_URL"] = _use_worker_database(_base_url, _worker)


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """xdist 워커는 `serial` 테스트를 건너뛴다. 사유가 `-ra` 요약에 남는다(#235)."""
    if not _worker:
        return
    skip = pytest.mark.skip(reason="serial: run without -n, `uv run pytest -m serial` (#235)")
    for item in items:
        if item.get_closest_marker("serial"):
            item.add_marker(skip)
