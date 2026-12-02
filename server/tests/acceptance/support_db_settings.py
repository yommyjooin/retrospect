"""DB 연결 풀·시간 제한 계약(#45, `docs/architecture/server-foundation.md`)용 도우미.

- `DatabaseSettings`, `create_engine(url, settings)`는 구현 전에는 없거나 인자가 다르므로
  mypy가 import 단계에서 막지 않도록 `importlib`로 가져온다.
- 잠금은 앱과 무관한 별도 연결(asyncpg 직접, 자기 스레드·자기 이벤트 루프)에서 쥔다.
"""

from __future__ import annotations

import asyncio
import importlib
import os
import threading
import time
from collections.abc import Awaitable, Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from typing import Any

import asyncpg  # type: ignore[import-untyped]  # 스텁 없음
import pytest

__all__ = [
    "DB_ENV",
    "DEFAULTS",
    "FIELDS",
    "RANGES",
    "LockHolder",
    "clear_db_env",
    "count_table_rows",
    "create_engine",
    "database_settings",
    "database_settings_class",
    "env_vars",
    "lock_waiters",
    "raw_dsn",
    "run_async",
    "table_name",
    "wait_for_lock_waiter",
]

# 계약 표: 필드 -> (환경 변수, 기본값, 최솟값, 최댓값)
FIELDS: dict[str, tuple[str, int, int, int]] = {
    "pool_size": ("DB_POOL_SIZE", 5, 1, 50),
    "max_overflow": ("DB_MAX_OVERFLOW", 10, 0, 50),
    "pool_timeout_ms": ("DB_POOL_TIMEOUT_MS", 5000, 100, 60000),
    "lock_timeout_ms": ("DB_LOCK_TIMEOUT_MS", 3000, 100, 60000),
    "statement_timeout_ms": ("DB_STATEMENT_TIMEOUT_MS", 10000, 100, 300000),
}
DB_ENV = {field: spec[0] for field, spec in FIELDS.items()}
DEFAULTS = {field: spec[1] for field, spec in FIELDS.items()}
RANGES = {field: (spec[2], spec[3]) for field, spec in FIELDS.items()}

# 표의 이름이 아닌, 접두어 없는 필드 이름도 지운다(읽으면 안 되는 이름).
_ALL_NAMES = {name.upper() for name in DB_ENV.values()} | {f.upper() for f in FIELDS}


def database_settings(**kwargs: Any) -> Any:
    """`app.config.DatabaseSettings(**kwargs)`."""
    return importlib.import_module("app.config").DatabaseSettings(**kwargs)


def database_settings_class() -> Any:
    return importlib.import_module("app.config").DatabaseSettings


def create_engine(url: str, settings: Any = None, *, pass_settings: bool = True) -> Any:
    """`app.db.session.create_engine(url, settings)`. `pass_settings=False`면 인자 하나로 부른다."""
    module = importlib.import_module("app.db.session")
    if pass_settings:
        return module.create_engine(url, settings)
    return module.create_engine(url)


def clear_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """DB_* 관련 환경 변수를 대소문자 변형까지 모두 지운다."""
    for key in list(os.environ):
        if key.upper() in _ALL_NAMES:
            monkeypatch.delenv(key)


def raw_dsn(sqlalchemy_url: str) -> str:
    """`postgresql+asyncpg://...` -> asyncpg가 받는 `postgresql://...`."""
    return sqlalchemy_url.replace("postgresql+asyncpg://", "postgresql://", 1)


def run_async[T](fn: Callable[[], Awaitable[T]], timeout: float = 60) -> T:
    """코루틴 함수를 새 스레드의 새 이벤트 루프에서 끝까지 돌린다(테스트 루프와 섞지 않는다)."""

    def runner() -> T:
        async def main() -> T:
            return await fn()

        return asyncio.run(main())

    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(runner).result(timeout=timeout)


def table_name(model: str) -> str:
    """계약 모델(`app.db.models.<model>`)의 테이블 이름."""
    name: str = getattr(importlib.import_module("app.db.models"), model).__table__.name
    return name


def count_table_rows(database_url: str, table: str) -> int:
    async def go() -> int:
        conn = await asyncpg.connect(raw_dsn(database_url))
        try:
            quoted = '"' + table.replace('"', '""') + '"'
            value = await conn.fetchval(f"SELECT count(*) FROM {quoted}")  # noqa: S608
            return int(value)
        finally:
            await conn.close()

    return run_async(go)


def lock_waiters(database_url: str, *, exclude_pids: set[int]) -> int:
    """이 DB에서 잠금을 기다리는(wait_event_type = 'Lock') 다른 연결 수."""

    async def go() -> int:
        conn = await asyncpg.connect(raw_dsn(database_url))
        try:
            pids = await conn.fetch(
                "SELECT pid FROM pg_stat_activity "
                "WHERE datname = current_database() AND wait_event_type = 'Lock' "
                "AND pid <> pg_backend_pid()"
            )
            return len([r for r in pids if r["pid"] not in exclude_pids])
        finally:
            await conn.close()

    return run_async(go)


def wait_for_lock_waiter(database_url: str, *, exclude_pids: set[int], timeout: float) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if lock_waiters(database_url, exclude_pids=exclude_pids) > 0:
            return
        time.sleep(0.02)
    raise AssertionError(f"{timeout}s 안에 잠금을 기다리는 연결이 나타나지 않았다")


class LockHolder:
    """별도 연결에서 트랜잭션을 열고 `statements`를 실행해 잠금을 쥔다.

    `release_after`초가 지나거나 `release()`/컨텍스트 종료 시 롤백해서 놓는다.
    `with LockHolder(...) as h:` 안에서는 잠금이 이미 잡혀 있다.
    """

    def __init__(
        self, database_url: str, statements: list[str], *, release_after: float | None = None
    ) -> None:
        self.dsn = raw_dsn(database_url)
        self.statements = statements
        self.release_after = release_after
        self.pid: int | None = None
        self._ready = threading.Event()
        self._release = threading.Event()
        self._error: BaseException | None = None
        self._thread = threading.Thread(target=self._run, daemon=True)
        self.released_at: float | None = None

    def _run(self) -> None:
        async def main() -> None:
            conn = await asyncpg.connect(self.dsn)
            try:
                self.pid = conn.get_server_pid()
                tr = conn.transaction()
                await tr.start()
                for stmt in self.statements:
                    await conn.execute(stmt)
                self._ready.set()
                loop = asyncio.get_running_loop()
                await loop.run_in_executor(None, self._release.wait, self.release_after)
                await tr.rollback()
                self.released_at = time.monotonic()
            finally:
                await conn.close()

        try:
            asyncio.run(main())
        except BaseException as exc:
            self._error = exc
            self._ready.set()

    def __enter__(self) -> LockHolder:
        self._thread.start()
        assert self._ready.wait(timeout=30), "잠금을 쥐지 못했다"
        if self._error is not None:
            raise self._error
        return self

    def release(self) -> None:
        self._release.set()
        self._thread.join(timeout=30)

    def __exit__(self, *exc: object) -> None:
        self.release()
        if self._error is not None:
            raise self._error


@contextmanager
def env_vars(values: dict[str, str]) -> Iterator[None]:
    """hypothesis 안에서 쓰는 임시 환경 변수(함수 스코프 monkeypatch를 못 쓰는 곳)."""
    old = {k: os.environ.get(k) for k in values}
    os.environ.update(values)
    try:
        yield
    finally:
        for k, v in old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
