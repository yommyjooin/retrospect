"""`app.jobs.cleanup` 구현 세부(#284): SQL 전 검사, 배치 문장 순서, 실패 때 멈춤, 진입점.

계약 동작(경계·잠금·CLI)은 인수 테스트(`tests/acceptance/test_cleanup_job*.py`)가 본다.
여기서는 DB 없이 가짜 세션으로 확인한다.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy.exc import DBAPIError

from app.jobs import cleanup

NOW = datetime(2031, 6, 1, 12, tzinfo=UTC)


class _Result:
    def __init__(self, n: int) -> None:
        self.n = n

    def all(self) -> list[int]:
        return list(range(self.n))


class _Session:
    def __init__(self, log: list[str], counts: list[int], fail_on: int | None = None) -> None:
        self.log = log
        self.counts = counts
        self.fail_on = fail_on

    async def __aenter__(self) -> _Session:
        return self

    async def __aexit__(self, *exc: object) -> None:
        return None

    def begin(self) -> _Tx:
        return _Tx(self.log)

    async def execute(self, stmt: Any) -> _Result:
        sql = str(stmt)
        if sql.startswith("SET LOCAL"):
            self.log.append(sql)
            return _Result(0)
        self.log.append("delete " + ("auth_sessions" if "auth_sessions" in sql else "otps"))
        if self.fail_on is not None and len(self.counts) == self.fail_on:
            raise DBAPIError("stmt", None, Exception("x"))
        return _Result(self.counts.pop(0))


class _Tx:
    def __init__(self, log: list[str]) -> None:
        self.log = log

    async def __aenter__(self) -> None:
        self.log.append("begin")

    async def __aexit__(self, exc_type: object, *rest: object) -> None:
        self.log.append("rollback" if exc_type is not None else "commit")


def _maker(log: list[str], counts: list[int], fail_on: int | None = None) -> Any:
    return lambda: _Session(log, counts, fail_on)


@pytest.mark.parametrize("bad", [0, -1, True, 1.5, "10"])
async def test_bad_batch_size_raises_before_any_sql(bad: Any) -> None:
    log: list[str] = []
    with pytest.raises(ValueError):
        await cleanup.run_cleanup(_maker(log, []), lambda: NOW, batch_size=bad)
    assert log == []


async def test_naive_clock_raises_before_any_sql() -> None:
    log: list[str] = []
    with pytest.raises(ValueError):
        await cleanup.run_cleanup(_maker(log, []), lambda: datetime(2031, 6, 1))  # noqa: DTZ001
    assert log == []


async def test_batch_statement_order_and_short_batch_ends_table() -> None:
    log: list[str] = []
    result = await cleanup.run_cleanup(_maker(log, [2, 1, 0]), lambda: NOW, batch_size=2)
    assert result == cleanup.CleanupRunResult(sessions_deleted=3, otps_deleted=0)
    batch = [
        "begin",
        "SET LOCAL lock_timeout = 1000",
        "SET LOCAL statement_timeout = 1500",
    ]
    assert log[:3] == batch
    # DELETE 바로 뒤가 COMMIT이다.
    for i, entry in enumerate(log):
        if entry.startswith("delete"):
            assert log[i + 1] == "commit"
    assert log.count("delete auth_sessions") == 2
    assert log.count("delete otps") == 1


async def test_failure_rolls_back_and_skips_next_table() -> None:
    log: list[str] = []
    with pytest.raises(DBAPIError):
        await cleanup.run_cleanup(_maker(log, [0, 0], fail_on=2), lambda: NOW)
    assert log[-1] == "rollback"
    assert "delete otps" not in log


def test_main_without_database_url_returns_1(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert cleanup._main() == 1
