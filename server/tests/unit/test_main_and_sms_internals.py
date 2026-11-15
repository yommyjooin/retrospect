from __future__ import annotations

import logging

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.sms import ConsoleSender


@pytest.mark.parametrize("url", [None, "", "not a url at all"])
def test_health_db_is_503_without_usable_database_url(
    monkeypatch: pytest.MonkeyPatch, url: str | None
) -> None:
    if url is None:
        monkeypatch.delenv("DATABASE_URL", raising=False)
    else:
        monkeypatch.setenv("DATABASE_URL", url)
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        r = client.get("/health/db")
    assert r.status_code == 503
    assert r.json() == {"database": "unavailable"}


def test_health_db_failure_log_has_no_connection_details(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://who:pw-xyz@127.0.0.1:1/dbname")
    caplog.set_level(logging.DEBUG, logger="app")
    with TestClient(app) as client:
        assert client.get("/health/db").status_code == 503
    logged = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("app"))
    assert "database health check failed" in logged
    for secret in ("who", "pw-xyz", "127.0.0.1", "dbname"):
        assert secret not in logged


async def test_console_sender_logs_masked_number_and_length_only(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="app.sms")
    sender = ConsoleSender()
    await sender.send("+821012345678", "인증번호 123456")
    assert [r.getMessage() for r in caplog.records] == [
        "sms not sent (console) to=+8210****5678 chars=11"
    ]


def test_console_senders_do_not_share_history() -> None:
    a, b = ConsoleSender(), ConsoleSender()
    a.sent.append(("x", "y"))
    assert b.sent == []
