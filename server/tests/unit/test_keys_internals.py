from __future__ import annotations

import json
import pickle
import uuid

import pytest
import tink
from tink import aead, secret_key_access
from tink.proto import hmac_pb2, tink_pb2

from app.config import Settings
from app.security import keys
from app.security.keys import PhoneCrypto, load_phone_crypto

E164 = "+821012345678"


def _json(handle: tink.KeysetHandle) -> str:
    return tink.json_proto_keyset_format.serialize(handle, secret_key_access.TOKEN)


def _proto(keyset_json: str) -> tink_pb2.Keyset:
    handle = tink.json_proto_keyset_format.parse(keyset_json, secret_key_access.TOKEN)
    return tink_pb2.Keyset.FromString(
        tink.proto_keyset_format.serialize(handle, secret_key_access.TOKEN)
    )


def _from_proto(keyset: tink_pb2.Keyset) -> str:
    handle = tink.proto_keyset_format.parse(keyset.SerializeToString(), secret_key_access.TOKEN)
    return _json(handle)


@pytest.fixture
def pair() -> dict[str, str]:
    return keys.generate_plaintext_keysets()


def _settings(aead_keyset: str, mac_keyset: str, uri: str | None = None) -> Settings:
    return Settings(
        database_url="postgresql+asyncpg://u@h/db",
        phone_aead_keyset=aead_keyset,
        phone_mac_keyset=mac_keyset,
        kms_kek_uri=uri,
    )


def _with_extra_key(keyset_json: str, template: tink_pb2.KeyTemplate, status: int) -> str:
    merged = _proto(keyset_json)
    extra = _proto(_json(tink.new_keyset_handle(template)))
    key = extra.key[0]
    key.status = status
    merged.key.append(key)
    return _from_proto(merged)


def test_disabled_key_of_disallowed_type_is_still_rejected(pair: dict[str, str]) -> None:
    # 비활성 키도 나중에 다시 켜질 수 있으므로 형식 검사 대상이다.
    mixed = _with_extra_key(
        pair["phone_aead_keyset"], aead.aead_key_templates.AES128_GCM, tink_pb2.DISABLED
    )
    with pytest.raises(ValueError):
        load_phone_crypto(_settings(mixed, pair["phone_mac_keyset"]))


def test_hmac_key_shorter_than_32_bytes_is_rejected(pair: dict[str, str]) -> None:
    keyset = _proto(pair["phone_mac_keyset"])
    hmac_key = hmac_pb2.HmacKey.FromString(keyset.key[0].key_data.value)
    hmac_key.key_value = hmac_key.key_value[:16]
    keyset.key[0].key_data.value = hmac_key.SerializeToString()
    with pytest.raises(ValueError):
        load_phone_crypto(_settings(pair["phone_aead_keyset"], _from_proto(keyset)))


def test_decrypt_rejects_valid_ciphertext_whose_plaintext_is_not_utf8(
    pair: dict[str, str],
) -> None:
    crypto = load_phone_crypto(_settings(pair["phone_aead_keyset"], pair["phone_mac_keyset"]))
    uid = uuid.uuid4()
    primitive = tink.json_proto_keyset_format.parse(
        pair["phone_aead_keyset"], secret_key_access.TOKEN
    ).primitive(aead.Aead)
    token = primitive.encrypt(b"\xff\xfe", keys.PHONE_ENC_AAD_PREFIX + uid.bytes)
    with pytest.raises(ValueError) as info:
        crypto.decrypt(token, uid)
    assert info.value.__context__ is None


def test_decrypt_error_is_not_chained_to_tink_error(pair: dict[str, str]) -> None:
    crypto = load_phone_crypto(_settings(pair["phone_aead_keyset"], pair["phone_mac_keyset"]))
    with pytest.raises(ValueError) as info:
        crypto.decrypt(b"\x01garbage", uuid.uuid4())
    assert info.value.__cause__ is None
    assert info.value.__context__ is None


@pytest.mark.parametrize("uri", ["aws-kms://arn:aws:kms:x", "hcvault://x", "file:///tmp/k"])
def test_unsupported_kms_uri_scheme_is_rejected_without_network(
    pair: dict[str, str], uri: str
) -> None:
    with pytest.raises(ValueError) as info:
        load_phone_crypto(_settings(pair["phone_aead_keyset"], pair["phone_mac_keyset"], uri))
    assert info.value.__context__ is None
    assert uri not in str(info.value)


def test_phone_crypto_cannot_be_pickled(pair: dict[str, str]) -> None:
    crypto = load_phone_crypto(_settings(pair["phone_aead_keyset"], pair["phone_mac_keyset"]))
    with pytest.raises(TypeError):
        pickle.dumps(crypto)


def test_phone_crypto_has_no_instance_dict(pair: dict[str, str]) -> None:
    crypto = load_phone_crypto(_settings(pair["phone_aead_keyset"], pair["phone_mac_keyset"]))
    assert not hasattr(crypto, "__dict__")
    assert isinstance(crypto, PhoneCrypto)


def test_generate_keysets_are_single_key_json(pair: dict[str, str]) -> None:
    for value in pair.values():
        data = json.loads(value)
        assert len(data["key"]) == 1
        assert data["primaryKeyId"] == data["key"][0]["keyId"]


@pytest.mark.parametrize("argv", [[], ["gen"], ["generate", "extra"]])
def test_main_rejects_unknown_arguments(
    argv: list[str], capsys: pytest.CaptureFixture[str]
) -> None:
    assert keys.main(argv) == 2
    assert capsys.readouterr().out == ""


def test_main_generate_prints_one_json_object(capsys: pytest.CaptureFixture[str]) -> None:
    assert keys.main(["generate"]) == 0
    out = json.loads(capsys.readouterr().out)
    assert set(out) == {"phone_aead_keyset", "phone_mac_keyset"}
