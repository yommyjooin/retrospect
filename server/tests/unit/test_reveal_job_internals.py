"""`app.jobs.reveal` 구현 세부(#173): 다시 시도할 오류의 구분, 롤백 뒤 쉬기, 넘기기, 진입점.

계약 동작(명단·동시성·CLI 출력)은 인수 테스트(`tests/acceptance/test_reveal_*.py`)가 본다. 여기서는
DB 없이 가짜 세션으로 `_fix_season`의 갈래를 확인한다.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy.exc import DBAPIError

from app.jobs import reveal

NOW = datetime(2031, 6, 1, 12, tzinfo=UTC)
SID = uuid.uuid4()


class _Orig(Exception):
    def __init__(self, sqlstate: str | None) -> None:
        super().__init__("x")
        self.sqlstate = sqlstate


def _db_error(sqlstate: str | None) -> DBAPIError:
    return DBAPIError("stmt", None, _Orig(sqlstate))


class _Session:
    def __init__(self, log: list[str]) -> None:
        self.log = log

    async def __aenter__(self) -> _Session:
        return self

    async def __aexit__(self, *exc: object) -> None:
        self.log.append("closed")

    def begin(self) -> _Tx:
        return _Tx(self.log)


class _Tx:
    def __init__(self, log: list[str]) -> None:
        self.log = log

    async def __aenter__(self) -> None:
        self.log.append("begin")

    async def __aexit__(self, exc_type: object, *rest: object) -> None:
        self.log.append("rollback" if exc_type is not None else "commit")


@pytest.fixture
def log(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    events: list[str] = []

    async def sleep(seconds: float) -> None:
        assert seconds > 0
        events.append("sleep")

    monkeypatch.setattr(asyncio, "sleep", sleep)
    return events


def _maker(log: list[str]) -> Any:
    return lambda: _Session(log)


def _season(reveal_at: datetime = NOW, fixed: datetime | None = None) -> Any:
    return SimpleNamespace(reveal_at=reveal_at, roster_fixed_at=fixed)


def _script(monkeypatch: pytest.MonkeyPatch, lock: list[Any], write: list[Any]) -> None:
    """`_lock_season`·`_write_roster`가 차례로 돌려줄 값(예외면 올린다)."""

    async def fake_lock(session: Any, season_id: uuid.UUID) -> Any:
        item = lock.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item

    async def fake_write(session: Any, season_id: uuid.UUID, at: datetime, now: datetime) -> int:
        item = write.pop(0)
        if isinstance(item, BaseException):
            raise item
        return int(item)

    monkeypatch.setattr(reveal, "_lock_season", fake_lock)
    monkeypatch.setattr(reveal, "_write_roster", fake_write)


def test_sqlstate_is_read_from_the_driver_error() -> None:
    assert reveal._sqlstate(_db_error("55P03")) == "55P03"
    assert reveal._sqlstate(_db_error(None)) is None


async def test_a_season_lock_wait_timeout_is_retried_after_rollback_then_deferred(
    monkeypatch: pytest.MonkeyPatch, log: list[str]
) -> None:
    _script(monkeypatch, [_db_error("57014")] * reveal._ATTEMPTS, [])
    out = await reveal._fix_season(_maker(log), SID, NOW)
    assert out == reveal._Outcome(fixed=False, deferred="57014")
    # 쉬기는 늘 롤백 뒤, 마지막 시도 뒤에는 쉬지 않는다.
    assert log == ["begin", "rollback", "closed", "sleep"] * (reveal._ATTEMPTS - 1) + [
        "begin",
        "rollback",
        "closed",
    ]


async def test_a_statement_timeout_while_holding_the_season_is_raised_not_retried(
    monkeypatch: pytest.MonkeyPatch, log: list[str]
) -> None:
    _script(monkeypatch, [_season()], [_db_error("57014")])
    with pytest.raises(DBAPIError):
        await reveal._fix_season(_maker(log), SID, NOW)
    assert log == ["begin", "rollback", "closed"]


@pytest.mark.parametrize("code", ["55P03", "40P01", "23503", "40001"])
async def test_lock_conflicts_while_holding_the_season_are_retried(
    monkeypatch: pytest.MonkeyPatch, log: list[str], code: str
) -> None:
    _script(monkeypatch, [_season(), _season()], [_db_error(code), 3])
    out = await reveal._fix_season(_maker(log), SID, NOW)
    assert out == reveal._Outcome(fixed=True, rows=3)
    assert log == ["begin", "rollback", "closed", "sleep", "begin", "commit", "closed"]


@pytest.mark.parametrize("code", ["P0001", "23505", None])
async def test_other_db_errors_are_raised_at_once(
    monkeypatch: pytest.MonkeyPatch, log: list[str], code: str | None
) -> None:
    _script(monkeypatch, [_season()], [_db_error(code)])
    with pytest.raises(DBAPIError):
        await reveal._fix_season(_maker(log), SID, NOW)
    assert "sleep" not in log


@pytest.mark.parametrize(
    "season",
    [None, _season(fixed=NOW), _season(reveal_at=datetime(2031, 6, 1, 12, 0, 0, 1, tzinfo=UTC))],
    ids=["deleted", "already_fixed", "reveal_at_moved_later"],
)
async def test_a_season_that_is_gone_fixed_or_not_due_under_the_lock_is_skipped(
    monkeypatch: pytest.MonkeyPatch, log: list[str], season: Any
) -> None:
    _script(monkeypatch, [season], [])
    out = await reveal._fix_season(_maker(log), SID, NOW)
    assert out == reveal._Outcome(fixed=False)


def test_main_without_database_url_exits_1_and_prints_no_result(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert reveal._main() == 1
    assert '"seasons_fixed"' not in capsys.readouterr().out


def test_main_logs_only_the_exception_type(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    secret = "postgresql+asyncpg://u:pw-secret@127.0.0.1:1/x"
    monkeypatch.setenv("DATABASE_URL", secret)

    async def boom(url: str) -> Any:
        raise RuntimeError(url)

    monkeypatch.setattr(reveal, "_run_once", boom)
    assert reveal._main() == 1
    out = capsys.readouterr()
    assert "RuntimeError" in out.out
    assert "pw-secret" not in out.out + out.err
