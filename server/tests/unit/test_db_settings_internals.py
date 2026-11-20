"""`DatabaseSettings`의 환경 변수 해석(`_env_integer`, `_DbEnvSource`), 엔진 인자, lifespan 경고."""

from __future__ import annotations

import logging
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config import DatabaseSettings, _env_integer
from app.db.session import create_engine
from app.main import _database_settings_from_env

NAMES = (
    "DB_POOL_SIZE",
    "DB_MAX_OVERFLOW",
    "DB_POOL_TIMEOUT_MS",
    "DB_LOCK_TIMEOUT_MS",
    "DB_STATEMENT_TIMEOUT_MS",
)


@pytest.fixture(autouse=True)
def _no_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in NAMES:
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("", None),
        (" \t\r\n", None),
        ("7", 7),
        (" 007\r\n", 7),
        ("0", 0),
        ("0000100000", 100000),  # 앞자리 0을 빼면 6자리
        ("000000000999999999", 999999999),  # 9자리까지는 int
        ("1000000000", "1000000000"),  # 10자리는 바꾸지 않는다(범위 밖)
        ("9" * 5000, "9" * 5000),  # int 변환 자릿수 한도를 넘어도 오류가 아니라 문자열
        ("+5", "+5"),
        ("\u00a07", "\u00a07"),
        ("\uff17", "\uff17"),
        ("7\n", 7),
        ("7\x0b", "7\x0b"),
    ],
)
def test_env_integer(raw: str, expected: int | str | None) -> None:
    assert _env_integer(raw) == expected


def test_long_digit_environment_value_is_a_validation_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DB_POOL_SIZE", "1" + "0" * 5000)
    with pytest.raises(ValidationError):
        DatabaseSettings()


def test_environment_does_not_override_arguments(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DB_POOL_SIZE", "9")
    assert DatabaseSettings(pool_size=3).pool_size == 3


def test_dotenv_file_is_not_read(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / ".env").write_text("DB_POOL_SIZE=9\n")
    monkeypatch.chdir(tmp_path)
    assert DatabaseSettings().pool_size == 5


def test_engine_gets_pool_and_session_settings_from_database_settings() -> None:
    eng = create_engine(
        "postgresql+asyncpg://u@h/db",
        DatabaseSettings(
            pool_size=2,
            max_overflow=3,
            pool_timeout_ms=1500,
            lock_timeout_ms=250,
            statement_timeout_ms=4000,
        ),
    )
    pool = eng.pool
    assert pool.size() == 2  # type: ignore[attr-defined]
    assert pool._max_overflow == 3  # type: ignore[attr-defined]
    assert pool._timeout == 1.5  # type: ignore[attr-defined]
    assert pool._pre_ping is True
    # lock_timeout·statement_timeout은 연결에서 SHOW로 확인한다(인수 테스트 test_db_engine).


def test_database_settings_warning_names_variables_once_without_values(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("DB_POOL_SIZE", "abc-secret")
    monkeypatch.setenv("db_lock_timeout_ms", "99")
    caplog.set_level(logging.DEBUG, logger="app")
    assert _database_settings_from_env() is None
    records = [r for r in caplog.records if r.name.startswith("app")]
    assert len(records) == 1
    assert records[0].levelno == logging.WARNING
    message = records[0].getMessage()
    assert "DB_LOCK_TIMEOUT_MS, DB_POOL_SIZE" in message
    assert "abc-secret" not in message
    assert "99" not in message
    assert records[0].exc_info is None


def test_valid_database_settings_log_nothing(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("DB_POOL_SIZE", "7")
    caplog.set_level(logging.DEBUG, logger="app")
    settings = _database_settings_from_env()
    assert settings is not None
    assert settings.pool_size == 7
    assert not [r for r in caplog.records if r.name.startswith("app")]
