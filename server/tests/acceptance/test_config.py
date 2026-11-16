"""계약: `app.config.Settings` (ADR 0006: Tink 키셋)."""

from __future__ import annotations

import json

import pytest
from pydantic import SecretStr, ValidationError

# isort: split
from app.config import Settings

# isort: split
from tests.acceptance.support import keyset_secrets, new_aead_keyset, new_mac_keyset

DB_URL = "postgresql+asyncpg://user:pw@db.example:5432/retrospect"
KEYSET_ENV = ["PHONE_AEAD_KEYSET", "PHONE_MAC_KEYSET"]


def value_last(keyset_json: str) -> str:
    """같은 키셋을, 키 재료(`value`)가 JSON 맨 끝에 오도록 다시 쓴다.

    잘린 입력값 표시(앞뒤 일부만 보여 주는 형식)로도 키 재료가 새는지 잡기 위해서다.
    """
    data = json.loads(keyset_json)
    keys = []
    for k in data["key"]:
        kd = k["keyData"]
        keys.append(
            {
                "keyId": k["keyId"],
                "status": k["status"],
                "outputPrefixType": k["outputPrefixType"],
                "keyData": {
                    "typeUrl": kd["typeUrl"],
                    "keyMaterialType": kd["keyMaterialType"],
                    "value": kd["value"],
                },
            }
        )
    return json.dumps({"primaryKeyId": data["primaryKeyId"], "key": keys})


def assert_no_fragment_of_keys(text: str, keyset_json: str, width: int = 12) -> None:
    """키 재료의 어떤 `width`자 조각도 text에 없어야 한다."""
    for secret in keyset_secrets(keyset_json):
        for i in range(len(secret) - width + 1):
            assert secret[i : i + width] not in text


@pytest.fixture
def env(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    values = {
        "DATABASE_URL": DB_URL,
        "PHONE_AEAD_KEYSET": value_last(new_aead_keyset()),
        "PHONE_MAC_KEYSET": value_last(new_mac_keyset()),
    }
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("KMS_KEK_URI", raising=False)
    return values


def error_text(exc: ValidationError) -> str:
    """계약: 검증 오류의 str, repr, errors() 어디에도 키셋 내용이 없어야 한다."""
    return f"{exc}\n{exc!r}\n{exc.errors()!r}"


def test_settings_load_database_url_and_keysets_as_secret_strings(env: dict[str, str]) -> None:
    s = Settings()
    assert s.database_url == DB_URL
    assert isinstance(s.phone_aead_keyset, SecretStr)
    assert isinstance(s.phone_mac_keyset, SecretStr)
    assert s.phone_aead_keyset.get_secret_value() == env["PHONE_AEAD_KEYSET"]
    assert s.phone_mac_keyset.get_secret_value() == env["PHONE_MAC_KEYSET"]


def test_settings_keysets_passed_as_arguments_are_secret_strings() -> None:
    aead_keyset, mac_keyset = new_aead_keyset(), new_mac_keyset()
    s = Settings(database_url=DB_URL, phone_aead_keyset=aead_keyset, phone_mac_keyset=mac_keyset)
    assert isinstance(s.phone_aead_keyset, SecretStr)
    assert isinstance(s.phone_mac_keyset, SecretStr)
    assert s.phone_aead_keyset.get_secret_value() == aead_keyset
    assert s.phone_mac_keyset.get_secret_value() == mac_keyset


def test_settings_repr_and_str_do_not_contain_keyset_contents(env: dict[str, str]) -> None:
    s = Settings()
    text = f"{s!r}\n{s!s}\n{s.phone_aead_keyset!r}\n{s.phone_mac_keyset!s}"
    for name in KEYSET_ENV:
        assert env[name] not in text
        assert_no_fragment_of_keys(text, env[name])


def test_settings_kms_kek_uri_defaults_to_none(env: dict[str, str]) -> None:
    assert Settings().kms_kek_uri is None


def test_settings_read_kms_kek_uri_from_environment(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    uri = "gcp-kms://projects/p/locations/asia-northeast3/keyRings/r/cryptoKeys/k"
    monkeypatch.setenv("KMS_KEK_URI", uri)
    assert Settings().kms_kek_uri == uri


def test_settings_do_not_validate_keyset_contents(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    # 계약: 키셋 내용의 유효성은 load_phone_crypto가 검사한다.
    monkeypatch.setenv("PHONE_AEAD_KEYSET", "not a keyset")
    monkeypatch.setenv("PHONE_MAC_KEYSET", "{}")
    s = Settings()
    assert s.phone_aead_keyset.get_secret_value() == "not a keyset"
    assert s.phone_mac_keyset.get_secret_value() == "{}"


@pytest.mark.parametrize("name", KEYSET_ENV)
def test_settings_reject_missing_keyset(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    monkeypatch.delenv(name)
    with pytest.raises(ValidationError):
        Settings()


BLANK = ["", " ", "   ", "\t", "\n", " \t\r\n "]


@pytest.mark.parametrize("value", BLANK, ids=repr)
@pytest.mark.parametrize("name", KEYSET_ENV)
def test_settings_reject_empty_or_whitespace_only_keyset(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize("value", BLANK, ids=repr)
@pytest.mark.parametrize("field", ["phone_aead_keyset", "phone_mac_keyset"])
def test_settings_reject_empty_or_whitespace_only_keyset_passed_as_argument(
    field: str, value: str
) -> None:
    kwargs = {
        "database_url": DB_URL,
        "phone_aead_keyset": new_aead_keyset(),
        "phone_mac_keyset": new_mac_keyset(),
    }
    kwargs[field] = value
    with pytest.raises(ValidationError):
        Settings(**kwargs)


@pytest.mark.parametrize(
    ("broken", "kept"),
    [
        ("PHONE_AEAD_KEYSET", "PHONE_MAC_KEYSET"),
        ("PHONE_MAC_KEYSET", "PHONE_AEAD_KEYSET"),
    ],
)
@pytest.mark.parametrize("how", ["missing", "empty", "whitespace"])
def test_settings_validation_error_does_not_contain_keyset_contents(
    env: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
    broken: str,
    kept: str,
    how: str,
) -> None:
    if how == "missing":
        monkeypatch.delenv(broken)
    else:
        monkeypatch.setenv(broken, "" if how == "empty" else "   ")
    with pytest.raises(ValidationError) as excinfo:
        Settings()
    text = error_text(excinfo.value)
    assert env[kept] not in text
    assert_no_fragment_of_keys(text, env[kept])


@pytest.mark.parametrize("field", ["phone_aead_keyset", "phone_mac_keyset"])
def test_settings_validation_error_from_arguments_does_not_contain_keyset_contents(
    field: str,
) -> None:
    kept_field = "phone_mac_keyset" if field == "phone_aead_keyset" else "phone_aead_keyset"
    kept = value_last(new_mac_keyset() if kept_field == "phone_mac_keyset" else new_aead_keyset())
    with pytest.raises(ValidationError) as excinfo:
        Settings(database_url=DB_URL, **{field: " ", kept_field: kept})
    text = error_text(excinfo.value)
    assert kept not in text
    assert_no_fragment_of_keys(text, kept)


def test_settings_validation_error_for_database_url_does_not_contain_keysets(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("DATABASE_URL")
    with pytest.raises(ValidationError) as excinfo:
        Settings()
    text = error_text(excinfo.value)
    for name in KEYSET_ENV:
        assert_no_fragment_of_keys(text, env[name])


# ------------------------------------------------ 검증 오류는 원래 오류를 연결하지 않는다


def assert_unchained(exc: BaseException) -> None:
    # 계약: 원래 오류는 입력 전체를 담고 있으므로 연결하지 않는다.
    assert exc.__cause__ is None, "ValidationError.__cause__ must be None"
    assert exc.__context__ is None, "ValidationError.__context__ must be None"


@pytest.mark.parametrize("how", ["missing", "empty", "whitespace"])
@pytest.mark.parametrize("name", KEYSET_ENV)
def test_settings_keyset_validation_error_has_no_cause_or_context(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch, name: str, how: str
) -> None:
    if how == "missing":
        monkeypatch.delenv(name)
    else:
        monkeypatch.setenv(name, "" if how == "empty" else " \t ")
    with pytest.raises(ValidationError) as excinfo:
        Settings()
    assert_unchained(excinfo.value)


def test_settings_validation_error_with_both_keysets_missing_has_no_cause_or_context(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in KEYSET_ENV:
        monkeypatch.delenv(name)
    with pytest.raises(ValidationError) as excinfo:
        Settings()
    assert_unchained(excinfo.value)


@pytest.mark.parametrize("value", BLANK, ids=repr)
@pytest.mark.parametrize("field", ["phone_aead_keyset", "phone_mac_keyset"])
def test_settings_keyset_argument_validation_error_has_no_cause_or_context(
    field: str, value: str
) -> None:
    kwargs: dict[str, object] = {
        "database_url": DB_URL,
        "phone_aead_keyset": new_aead_keyset(),
        "phone_mac_keyset": new_mac_keyset(),
    }
    kwargs[field] = value
    with pytest.raises(ValidationError) as excinfo:
        Settings(**kwargs)
    assert_unchained(excinfo.value)


def test_settings_missing_database_url_error_has_no_cause_or_context(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("DATABASE_URL")
    with pytest.raises(ValidationError) as excinfo:
        Settings()
    assert_unchained(excinfo.value)


@pytest.mark.parametrize("bad", [None, 5432, ["postgresql://x"]], ids=repr)
def test_settings_invalid_database_url_argument_error_has_no_cause_or_context(
    env: dict[str, str], bad: object
) -> None:
    with pytest.raises(ValidationError) as excinfo:
        Settings(database_url=bad)
    assert_unchained(excinfo.value)


# ------------------------------------------------ 빈 KMS_KEK_URI는 없음


@pytest.mark.parametrize("value", BLANK, ids=repr)
def test_settings_blank_kms_kek_uri_env_is_none(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("KMS_KEK_URI", value)
    assert Settings().kms_kek_uri is None


@pytest.mark.parametrize("value", BLANK, ids=repr)
def test_settings_blank_kms_kek_uri_argument_is_none(value: str) -> None:
    s = Settings(
        database_url=DB_URL,
        phone_aead_keyset=new_aead_keyset(),
        phone_mac_keyset=new_mac_keyset(),
        kms_kek_uri=value,
    )
    assert s.kms_kek_uri is None


def test_settings_non_blank_kms_kek_uri_argument_is_kept() -> None:
    uri = "gcp-kms://projects/p/locations/l/keyRings/r/cryptoKeys/k"
    s = Settings(
        database_url=DB_URL,
        phone_aead_keyset=new_aead_keyset(),
        phone_mac_keyset=new_mac_keyset(),
        kms_kek_uri=uri,
    )
    assert s.kms_kek_uri == uri


# ------------------------------------------------ kms_kek_uri 앞뒤 공백 제거

PADDED_URIS = ["  gcp-kms://x  ", "\tgcp-kms://x\n", " gcp-kms://x", "gcp-kms://x \r\n"]


@pytest.mark.parametrize("value", PADDED_URIS, ids=repr)
def test_settings_kms_kek_uri_argument_is_stripped_of_surrounding_whitespace(value: str) -> None:
    s = Settings(
        database_url=DB_URL,
        phone_aead_keyset=new_aead_keyset(),
        phone_mac_keyset=new_mac_keyset(),
        kms_kek_uri=value,
    )
    assert s.kms_kek_uri == "gcp-kms://x"


@pytest.mark.parametrize("value", PADDED_URIS, ids=repr)
def test_settings_kms_kek_uri_env_is_stripped_of_surrounding_whitespace(
    env: dict[str, str], monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("KMS_KEK_URI", value)
    assert Settings().kms_kek_uri == "gcp-kms://x"


def test_settings_kms_kek_uri_keeps_inner_whitespace() -> None:
    # 앞뒤만 제거한다. 가운데 공백은 그대로 둔다.
    s = Settings(
        database_url=DB_URL,
        phone_aead_keyset=new_aead_keyset(),
        phone_mac_keyset=new_mac_keyset(),
        kms_kek_uri="  gcp-kms://a b  ",
    )
    assert s.kms_kek_uri == "gcp-kms://a b"
