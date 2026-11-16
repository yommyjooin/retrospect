from __future__ import annotations

import pytest
from pydantic import ValidationError
from pydantic_core import InitErrorDetails, PydanticCustomError

from app.config import Settings, _without_inputs

SECRET = "s3cr3t-keyset-material-0123456789"


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://u@h/db")
    monkeypatch.setenv("PHONE_AEAD_KEYSET", SECRET + "-aead")
    monkeypatch.setenv("PHONE_MAC_KEYSET", SECRET + "-mac")
    monkeypatch.delenv("KMS_KEK_URI", raising=False)


def test_keyset_value_is_kept_verbatim_including_surrounding_whitespace(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 공백뿐인 값만 거부한다. 내용은 손대지 않고 load_phone_crypto에 넘긴다.
    monkeypatch.setenv("PHONE_AEAD_KEYSET", "  {} \n")
    assert Settings().phone_aead_keyset.get_secret_value() == "  {} \n"


def test_missing_database_url_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL")
    with pytest.raises(ValidationError) as info:
        Settings()
    assert [e["loc"] for e in info.value.errors()] == [("database_url",)]


def test_missing_field_error_carries_no_input_anywhere(monkeypatch: pytest.MonkeyPatch) -> None:
    # pydantic은 missing 오류의 input에 입력 전체(다른 키셋 포함)를 싣는다.
    monkeypatch.delenv("PHONE_MAC_KEYSET")
    with pytest.raises(ValidationError) as info:
        Settings()
    exc = info.value
    assert all(e["input"] is None for e in exc.errors())
    assert SECRET not in f"{exc}\n{exc!r}\n{exc.errors()!r}\n{exc.json()}"


def test_redacted_error_is_not_chained_to_the_original() -> None:
    with pytest.raises(ValidationError) as info:
        Settings(phone_aead_keyset=" ")
    assert info.value.__context__ is None
    assert info.value.__cause__ is None


def test_redacted_error_keeps_type_location_and_message(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL")
    monkeypatch.setenv("PHONE_MAC_KEYSET", "\t")
    with pytest.raises(ValidationError) as info:
        Settings()
    errors = {e["loc"]: (e["type"], e["msg"]) for e in info.value.errors()}
    assert errors == {
        ("database_url",): ("missing", "Field required"),
        ("phone_mac_keyset",): (
            "value_error",
            "Value error, must not be empty or whitespace only",
        ),
    }
    assert info.value.title == "Settings"


def test_without_inputs_does_not_reinterpret_braces_in_messages() -> None:
    details: list[InitErrorDetails] = [
        {"type": PydanticCustomError("x", "literal {braces}"), "loc": ("f",), "input": SECRET}
    ]
    original = ValidationError.from_exception_data("T", details)
    redacted = _without_inputs(original)
    assert redacted.errors()[0]["msg"] == "literal {braces}"
    assert redacted.errors()[0]["input"] is None
    assert SECRET not in repr(redacted.errors())


def test_wrong_type_for_kms_kek_uri_is_reported_without_input() -> None:
    with pytest.raises(ValidationError) as info:
        Settings(kms_kek_uri=123)
    assert info.value.errors()[0]["loc"] == ("kms_kek_uri",)
    assert info.value.errors()[0]["input"] is None


def test_kms_kek_uri_surrounding_whitespace_is_trimmed(monkeypatch: pytest.MonkeyPatch) -> None:
    uri = "gcp-kms://projects/p/locations/l/keyRings/r/cryptoKeys/k"
    monkeypatch.setenv("KMS_KEK_URI", f" \t{uri}\n ")
    assert Settings().kms_kek_uri == uri


def test_kms_kek_uri_inner_whitespace_is_kept() -> None:
    # 앞뒤만 뗀다. 안쪽 공백은 KMS 쪽에서 판단하게 그대로 둔다.
    s = Settings(kms_kek_uri="  gcp-kms://a b  ")
    assert s.kms_kek_uri == "gcp-kms://a b"


def test_explicit_none_kms_kek_uri_stays_none() -> None:
    assert Settings(kms_kek_uri=None).kms_kek_uri is None
