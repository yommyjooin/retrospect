from __future__ import annotations

import base64
import os

import pytest
from pydantic import ValidationError

from app.config import Settings


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://u@h/db")
    monkeypatch.setenv("PHONE_ENC_KEY", base64.b64encode(os.urandom(32)).decode())
    monkeypatch.setenv("PHONE_HASH_KEY", base64.b64encode(os.urandom(32)).decode())


def test_surrounding_whitespace_in_key_is_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    key = os.urandom(32)
    monkeypatch.setenv("PHONE_ENC_KEY", "  " + base64.b64encode(key).decode() + "\n")
    assert Settings().phone_enc_key == key


def test_missing_database_url_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL")
    with pytest.raises(ValidationError):
        Settings()


def test_validation_error_does_not_echo_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    short = base64.b64encode(b"s3cr3t-short-key").decode()
    monkeypatch.setenv("PHONE_ENC_KEY", short)
    with pytest.raises(ValidationError) as info:
        Settings()
    # pydantic은 기본으로 입력값을 메시지에 넣는다. 설정으로 막았는지 확인한다.
    assert short not in str(info.value)
    assert "s3cr3t-short-key" not in str(info.value)
