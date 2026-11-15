"""계약: `app.config.Settings`."""

from __future__ import annotations

import base64
import os

import pytest
from pydantic import ValidationError

# isort: split
from app.config import Settings

DB_URL = "postgresql+asyncpg://user:pw@db.example:5432/retrospect"


def b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


@pytest.fixture
def env(monkeypatch: pytest.MonkeyPatch) -> dict[str, bytes]:
    enc = os.urandom(32)
    hsh = os.urandom(48)
    monkeypatch.setenv("DATABASE_URL", DB_URL)
    monkeypatch.setenv("PHONE_ENC_KEY", b64(enc))
    monkeypatch.setenv("PHONE_HASH_KEY", b64(hsh))
    return {"enc": enc, "hash": hsh}


def test_settings_load_database_url_and_decode_base64_keys(env: dict[str, bytes]) -> None:
    s = Settings()
    assert s.database_url == DB_URL
    assert isinstance(s.phone_enc_key, bytes)
    assert isinstance(s.phone_hash_key, bytes)
    assert s.phone_enc_key == env["enc"]
    assert s.phone_hash_key == env["hash"]


@pytest.mark.parametrize("name", ["PHONE_ENC_KEY", "PHONE_HASH_KEY"])
def test_settings_reject_missing_key(
    env: dict[str, bytes], monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    monkeypatch.delenv(name)
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize("name", ["PHONE_ENC_KEY", "PHONE_HASH_KEY"])
@pytest.mark.parametrize("value", ["%%% not base64 %%%", "abc", "@@@@"])
def test_settings_reject_non_base64_key(
    env: dict[str, bytes], monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize("length", [0, 1, 16, 31, 33, 64])
def test_settings_reject_phone_enc_key_not_exactly_32_bytes(
    env: dict[str, bytes], monkeypatch: pytest.MonkeyPatch, length: int
) -> None:
    monkeypatch.setenv("PHONE_ENC_KEY", b64(os.urandom(length)))
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize("length", [0, 1, 16, 31])
def test_settings_reject_phone_hash_key_shorter_than_32_bytes(
    env: dict[str, bytes], monkeypatch: pytest.MonkeyPatch, length: int
) -> None:
    monkeypatch.setenv("PHONE_HASH_KEY", b64(os.urandom(length)))
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize("length", [32, 33, 64])
def test_settings_accept_phone_hash_key_of_32_bytes_or_more(
    env: dict[str, bytes], monkeypatch: pytest.MonkeyPatch, length: int
) -> None:
    key = os.urandom(length)
    monkeypatch.setenv("PHONE_HASH_KEY", b64(key))
    assert Settings().phone_hash_key == key
