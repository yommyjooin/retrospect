"""계약: `app.security.keys` — `load_phone_crypto`, `PhoneCrypto`, 키셋 생성 명령 (ADR 0006).

테스트 키셋과 KEK는 구현을 거치지 않고 tink 공개 API로 직접 만든다 (`support.py`).
Tink 출력 형식(prefix = 버전 0x01 + 키 id 4바이트)과 AAD 문자열은 계약에 적힌 그대로 확인한다.
"""

from __future__ import annotations

import contextlib
import functools
import importlib
import json
import os
import re
import subprocess
import sys
import uuid
from collections.abc import Callable, Iterator
from typing import Any
from uuid import UUID

import pytest
import tink
from hypothesis import given
from hypothesis import strategies as st
from sqlalchemy import select
from tink import aead, mac, secret_key_access
from tink.proto import aes_gcm_pb2, common_pb2, hmac_pb2, tink_pb2

# isort: split
from app.config import Settings
from app.security.keys import PhoneCrypto, load_phone_crypto

# isort: split
from tests.acceptance.support import (
    AEAD_KEYSET_AAD,
    MAC_KEYSET_AAD,
    SERVER_DIR,
    Factory,
    edit_key,
    encrypt_keyset,
    hmac_sha256_keyset,
    keyset_from_templates,
    keyset_secrets,
    new_aead_keyset,
    new_kek,
    new_mac_keyset,
    parse_keyset,
    rotate_keyset,
    tink_prefix,
    with_prefix,
    without_key_material,
)

DB_URL = "postgresql+asyncpg://user:pw@db.example:5432/retrospect"
FAKE_KMS_URI = "gcp-kms://fake"
E164 = "+821012345678"
PHONE_ENC_AAD_PREFIX = b"retrospect:users.phone_enc:"

e164_mobile = st.text(alphabet="0123456789", min_size=8, max_size=8).map(lambda d: f"+8210{d}")


def settings(aead_keyset: str, mac_keyset: str, kms_kek_uri: str | None = None) -> Settings:
    return Settings(
        database_url=DB_URL,
        phone_aead_keyset=aead_keyset,
        phone_mac_keyset=mac_keyset,
        kms_kek_uri=kms_kek_uri,
    )


def load_plain(aead_keyset: str, mac_keyset: str) -> PhoneCrypto:
    return load_phone_crypto(settings(aead_keyset, mac_keyset))


def raw_key_bytes(keyset_json: str) -> list[bytes]:
    """키셋 안의 원본 키 바이트들 (AES-GCM 키 또는 HMAC 키)."""
    ks = tink_pb2.Keyset.FromString(
        tink.proto_keyset_format.serialize(parse_keyset(keyset_json), secret_key_access.TOKEN)
    )
    out: list[bytes] = []
    for key in ks.key:
        if key.key_data.type_url.endswith("AesGcmKey"):
            out.append(aes_gcm_pb2.AesGcmKey.FromString(key.key_data.value).key_value)
        elif key.key_data.type_url.endswith("HmacKey"):
            out.append(hmac_pb2.HmacKey.FromString(key.key_data.value).key_value)
    return out


def assert_no_keyset_material(text: str, *keysets: str) -> None:
    for ks in keysets:
        assert ks not in text
        for secret in keyset_secrets(ks):
            assert secret not in text
        if "encryptedKeyset" in ks:
            continue
        for raw in raw_key_bytes(ks):
            assert raw.hex() not in text
            assert repr(raw) not in text


@contextlib.contextmanager
def unchained_value_error() -> Iterator[Any]:
    with pytest.raises(ValueError) as excinfo:
        yield excinfo
    exc = excinfo.value
    assert exc.__cause__ is None, "ValueError.__cause__ must be None"
    assert exc.__context__ is None, "ValueError.__context__ must be None"


def load_error() -> contextlib.AbstractContextManager[Any]:
    """load_phone_crypto의 ValueError: 원인 예외를 연결하지 않는다 (계약)."""
    return unchained_value_error()


def decrypt_error() -> contextlib.AbstractContextManager[Any]:
    """PhoneCrypto.decrypt의 ValueError도 `__cause__`와 `__context__`가 None이다 (계약)."""
    return unchained_value_error()


def error_text(exc: BaseException) -> str:
    return f"{exc}\n{exc!r}"


@functools.cache
def shared_keysets() -> tuple[str, str]:
    """hypothesis 테스트용 (함수 스코프 픽스처를 쓸 수 없다)."""
    return new_aead_keyset(), new_mac_keyset()


@functools.cache
def shared_crypto() -> PhoneCrypto:
    return load_plain(*shared_keysets())


@pytest.fixture
def crypto(aead_keyset: str, mac_keyset: str) -> PhoneCrypto:
    return load_plain(aead_keyset, mac_keyset)


@pytest.fixture
def kek() -> aead.Aead:
    return new_kek()


# ================================================================ load_phone_crypto: 평문 키셋


def test_load_phone_crypto_reads_plaintext_keysets_when_kms_kek_uri_is_absent(
    aead_keyset: str, mac_keyset: str
) -> None:
    crypto = load_phone_crypto(settings(aead_keyset, mac_keyset))
    assert isinstance(crypto, PhoneCrypto)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


def test_load_phone_crypto_works_with_settings_from_environment() -> None:
    # conftest가 PHONE_AEAD_KEYSET / PHONE_MAC_KEYSET에 tink로 만든 평문 키셋을 넣어 둔다.
    crypto = load_phone_crypto(Settings())
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


def _edit_first_key(keyset_json: str, field: str, edit: Callable[[str], str]) -> str:
    data = json.loads(keyset_json)
    key_data = data["key"][0]["keyData"]
    key_data[field] = edit(key_data[field])
    return json.dumps(data)


BROKEN_JSON: list[Any] = [
    pytest.param(lambda ks: "{", id="open-brace"),
    pytest.param(lambda ks: "not json at all", id="not-json"),
    pytest.param(lambda ks: "null", id="null"),
    pytest.param(lambda ks: "[]", id="array"),
    pytest.param(lambda ks: "{}", id="empty-object"),
    pytest.param(lambda ks: '{"primaryKeyId": 1, "key": []}', id="no-keys"),
    pytest.param(lambda ks: ks[:-20], id="truncated-real-keyset"),
    pytest.param(
        lambda ks: _edit_first_key(ks, "value", lambda v: v[:8]), id="truncated-key-value"
    ),
    pytest.param(
        lambda ks: _edit_first_key(
            ks, "typeUrl", lambda v: "type.googleapis.com/google.crypto.tink.NoSuchKey"
        ),
        id="unknown-key-type",
    ),
]


@pytest.mark.parametrize("mutate", BROKEN_JSON)
def test_load_phone_crypto_rejects_broken_aead_keyset_json(
    aead_keyset: str, mac_keyset: str, mutate: Callable[[str], str]
) -> None:
    broken = mutate(aead_keyset)
    with load_error() as excinfo:
        load_plain(broken, mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), mac_keyset)
    for secret in keyset_secrets(aead_keyset):
        assert secret not in error_text(excinfo.value)


@pytest.mark.parametrize("mutate", BROKEN_JSON)
def test_load_phone_crypto_rejects_broken_mac_keyset_json(
    aead_keyset: str, mac_keyset: str, mutate: Callable[[str], str]
) -> None:
    broken = mutate(mac_keyset)
    with load_error() as excinfo:
        load_plain(aead_keyset, broken)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset)
    for secret in keyset_secrets(mac_keyset):
        assert secret not in error_text(excinfo.value)


def test_load_phone_crypto_rejects_mac_keyset_in_aead_slot(mac_keyset: str) -> None:
    with load_error() as excinfo:
        load_plain(new_mac_keyset(), mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), mac_keyset)


def test_load_phone_crypto_rejects_aead_keyset_in_mac_slot(aead_keyset: str) -> None:
    other = new_aead_keyset()
    with load_error() as excinfo:
        load_plain(aead_keyset, other)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, other)


def test_load_phone_crypto_rejects_swapped_keysets(aead_keyset: str, mac_keyset: str) -> None:
    with load_error() as excinfo:
        load_plain(mac_keyset, aead_keyset)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, mac_keyset)


def test_load_phone_crypto_rejects_encrypted_keysets_when_kms_kek_uri_is_absent(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead
) -> None:
    enc_aead = encrypt_keyset(aead_keyset, kek, AEAD_KEYSET_AAD)
    enc_mac = encrypt_keyset(mac_keyset, kek, MAC_KEYSET_AAD)
    with load_error() as excinfo:
        load_phone_crypto(settings(enc_aead, enc_mac))
    assert_no_keyset_material(error_text(excinfo.value), enc_aead, enc_mac)


# ================================================================ load_phone_crypto: 암호화 키셋


@pytest.fixture
def encrypted(aead_keyset: str, mac_keyset: str, kek: aead.Aead) -> tuple[str, str]:
    return (
        encrypt_keyset(aead_keyset, kek, AEAD_KEYSET_AAD),
        encrypt_keyset(mac_keyset, kek, MAC_KEYSET_AAD),
    )


def test_load_phone_crypto_reads_keysets_encrypted_with_kek_when_kms_kek_uri_is_set(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead, encrypted: tuple[str, str]
) -> None:
    crypto = load_phone_crypto(settings(*encrypted, kms_kek_uri=FAKE_KMS_URI), kek=kek)
    assert isinstance(crypto, PhoneCrypto)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


def test_encrypted_keysets_load_to_the_same_keys_as_their_plaintext(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead, encrypted: tuple[str, str]
) -> None:
    from_kms = load_phone_crypto(settings(*encrypted, kms_kek_uri=FAKE_KMS_URI), kek=kek)
    plain = load_plain(aead_keyset, mac_keyset)
    uid = uuid.uuid4()
    assert from_kms.decrypt(plain.encrypt(E164, uid), uid) == E164
    assert plain.decrypt(from_kms.encrypt(E164, uid), uid) == E164
    assert from_kms.hash(E164) == plain.hash(E164)


def test_load_phone_crypto_rejects_encrypted_keysets_with_different_kek(
    encrypted: tuple[str, str],
) -> None:
    with load_error() as excinfo:
        load_phone_crypto(settings(*encrypted, kms_kek_uri=FAKE_KMS_URI), kek=new_kek())
    assert_no_keyset_material(error_text(excinfo.value), *encrypted)


def test_load_phone_crypto_rejects_encrypted_keysets_put_in_each_others_slot(
    encrypted: tuple[str, str], kek: aead.Aead
) -> None:
    enc_aead, enc_mac = encrypted
    with load_error() as excinfo:
        load_phone_crypto(settings(enc_mac, enc_aead, kms_kek_uri=FAKE_KMS_URI), kek=kek)
    assert_no_keyset_material(error_text(excinfo.value), enc_aead, enc_mac)


def test_load_phone_crypto_rejects_aead_keyset_encrypted_with_mac_keyset_aad(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead
) -> None:
    # 키 타입은 맞지만 AAD가 다른 용도의 것이다.
    wrong_aead = encrypt_keyset(aead_keyset, kek, MAC_KEYSET_AAD)
    enc_mac = encrypt_keyset(mac_keyset, kek, MAC_KEYSET_AAD)
    with load_error():
        load_phone_crypto(settings(wrong_aead, enc_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)


def test_load_phone_crypto_rejects_mac_keyset_encrypted_with_aead_keyset_aad(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead
) -> None:
    enc_aead = encrypt_keyset(aead_keyset, kek, AEAD_KEYSET_AAD)
    wrong_mac = encrypt_keyset(mac_keyset, kek, AEAD_KEYSET_AAD)
    with load_error():
        load_phone_crypto(settings(enc_aead, wrong_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)


@pytest.mark.parametrize("aad", [b"", b"retrospect:keyset:phone", b"retrospect:keyset:phone-aead "])
def test_load_phone_crypto_rejects_keyset_encrypted_with_other_aad(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead, aad: bytes
) -> None:
    wrong_aead = encrypt_keyset(aead_keyset, kek, aad)
    enc_mac = encrypt_keyset(mac_keyset, kek, MAC_KEYSET_AAD)
    with load_error():
        load_phone_crypto(settings(wrong_aead, enc_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)


def test_load_phone_crypto_rejects_plaintext_keysets_when_kms_kek_uri_is_set(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead
) -> None:
    with load_error() as excinfo:
        load_phone_crypto(settings(aead_keyset, mac_keyset, kms_kek_uri=FAKE_KMS_URI), kek=kek)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, mac_keyset)


def test_load_phone_crypto_rejects_one_plaintext_keyset_when_kms_kek_uri_is_set(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead
) -> None:
    enc_aead = encrypt_keyset(aead_keyset, kek, AEAD_KEYSET_AAD)
    with load_error() as excinfo:
        load_phone_crypto(settings(enc_aead, mac_keyset, kms_kek_uri=FAKE_KMS_URI), kek=kek)
    assert_no_keyset_material(error_text(excinfo.value), mac_keyset)


@pytest.mark.parametrize("which", ["aead", "mac"])
def test_load_phone_crypto_rejects_tampered_encrypted_keyset(
    encrypted: tuple[str, str], kek: aead.Aead, which: str
) -> None:
    enc_aead, enc_mac = encrypted
    target = enc_aead if which == "aead" else enc_mac
    data = json.loads(target)
    body = data["encryptedKeyset"]
    # base64 본문 가운데 한 글자를 다른 글자로 바꾼다.
    i = len(body) // 2
    data["encryptedKeyset"] = body[:i] + ("A" if body[i] != "A" else "B") + body[i + 1 :]
    tampered = json.dumps(data)
    args = (tampered, enc_mac) if which == "aead" else (enc_aead, tampered)
    with load_error():
        load_phone_crypto(settings(*args, kms_kek_uri=FAKE_KMS_URI), kek=kek)


# ================================================================ 키셋 안 모든 키의 형식

AES256_GCM = aead.aead_key_templates.AES256_GCM
HMAC_OK = mac.mac_key_templates.HMAC_SHA256_256BITTAG

BAD_AEAD_TEMPLATES: list[Any] = [
    pytest.param(aead.aead_key_templates.AES128_GCM, id="aes128-gcm"),
    pytest.param(aead.aead_key_templates.AES128_GCM_RAW, id="aes128-gcm-raw"),
    pytest.param(aead.aead_key_templates.AES256_GCM_RAW, id="aes256-gcm-raw"),
    pytest.param(with_prefix(AES256_GCM, tink_pb2.LEGACY), id="aes256-gcm-legacy"),
    pytest.param(with_prefix(AES256_GCM, tink_pb2.CRUNCHY), id="aes256-gcm-crunchy"),
    pytest.param(aead.aead_key_templates.AES256_GCM_SIV, id="aes256-gcm-siv"),
    pytest.param(aead.aead_key_templates.AES256_EAX, id="aes256-eax"),
    pytest.param(aead.aead_key_templates.AES256_CTR_HMAC_SHA256, id="aes256-ctr-hmac"),
    pytest.param(aead.aead_key_templates.XCHACHA20_POLY1305, id="xchacha20-poly1305"),
]

BAD_MAC_TEMPLATES: list[Any] = [
    pytest.param(mac.mac_key_templates.HMAC_SHA256_128BITTAG, id="hmac-sha256-16-byte-tag"),
    pytest.param(with_prefix(HMAC_OK, tink_pb2.RAW), id="hmac-sha256-raw"),
    pytest.param(with_prefix(HMAC_OK, tink_pb2.LEGACY), id="hmac-sha256-legacy"),
    pytest.param(with_prefix(HMAC_OK, tink_pb2.CRUNCHY), id="hmac-sha256-crunchy"),
    pytest.param(mac.mac_key_templates.HMAC_SHA512_256BITTAG, id="hmac-sha512-32-byte-tag"),
    pytest.param(mac.mac_key_templates.HMAC_SHA512_512BITTAG, id="hmac-sha512-64-byte-tag"),
    pytest.param(mac.mac_key_templates.AES_CMAC, id="aes-cmac"),
]


def test_load_phone_crypto_accepts_keysets_whose_every_key_is_allowed() -> None:
    crypto = load_plain(
        keyset_from_templates(AES256_GCM, AES256_GCM),
        keyset_from_templates(HMAC_OK, HMAC_OK),
    )
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


@pytest.mark.parametrize("template", BAD_AEAD_TEMPLATES)
def test_load_phone_crypto_rejects_aead_keyset_with_disallowed_primary_key(
    template: Any, mac_keyset: str
) -> None:
    bad = keyset_from_templates(template)
    with load_error() as excinfo:
        load_plain(bad, mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), bad, mac_keyset)


@pytest.mark.parametrize("template", BAD_AEAD_TEMPLATES)
def test_load_phone_crypto_rejects_aead_keyset_with_disallowed_non_primary_key(
    template: Any, mac_keyset: str
) -> None:
    # primary는 허용 형식(AES-256-GCM, TINK)이고, 보조 키 하나만 허용되지 않는다.
    mixed = keyset_from_templates(AES256_GCM, template)
    with load_error() as excinfo:
        load_plain(mixed, mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), mixed, mac_keyset)


@pytest.mark.parametrize("template", BAD_AEAD_TEMPLATES)
def test_load_phone_crypto_rejects_aead_keyset_with_disallowed_key_behind_allowed_primary(
    template: Any, mac_keyset: str
) -> None:
    # 허용 키 두 개 사이에 허용되지 않는 키가 끼어 있다.
    mixed = keyset_from_templates(AES256_GCM, AES256_GCM, template, AES256_GCM)
    with load_error():
        load_plain(mixed, mac_keyset)


@pytest.mark.parametrize("template", BAD_MAC_TEMPLATES)
def test_load_phone_crypto_rejects_mac_keyset_with_disallowed_primary_key(
    template: Any, aead_keyset: str
) -> None:
    bad = keyset_from_templates(template)
    with load_error() as excinfo:
        load_plain(aead_keyset, bad)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, bad)


@pytest.mark.parametrize("template", BAD_MAC_TEMPLATES)
def test_load_phone_crypto_rejects_mac_keyset_with_disallowed_non_primary_key(
    template: Any, aead_keyset: str
) -> None:
    mixed = keyset_from_templates(HMAC_OK, template)
    with load_error() as excinfo:
        load_plain(aead_keyset, mixed)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, mixed)


def test_load_phone_crypto_rejects_encrypted_aead_keyset_with_raw_key(
    mac_keyset: str, kek: aead.Aead
) -> None:
    mixed = keyset_from_templates(AES256_GCM, aead.aead_key_templates.AES256_GCM_RAW)
    enc_aead = encrypt_keyset(mixed, kek, AEAD_KEYSET_AAD)
    enc_mac = encrypt_keyset(mac_keyset, kek, MAC_KEYSET_AAD)
    with load_error():
        load_phone_crypto(settings(enc_aead, enc_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)


def test_load_phone_crypto_rejects_encrypted_mac_keyset_with_short_tag_key(
    aead_keyset: str, kek: aead.Aead
) -> None:
    mixed = keyset_from_templates(HMAC_OK, mac.mac_key_templates.HMAC_SHA256_128BITTAG)
    enc_aead = encrypt_keyset(aead_keyset, kek, AEAD_KEYSET_AAD)
    enc_mac = encrypt_keyset(mixed, kek, MAC_KEYSET_AAD)
    with load_error():
        load_phone_crypto(settings(enc_aead, enc_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)


# ================================================================ 키 상태와 상관없이 모든 키의 형식

KEY_STATES_OTHER_THAN_ENABLED = ["DISABLED", "DESTROYED"]


@pytest.mark.parametrize("status", KEY_STATES_OTHER_THAN_ENABLED)
@pytest.mark.parametrize("template", BAD_AEAD_TEMPLATES)
def test_load_phone_crypto_rejects_aead_keyset_with_disallowed_key_that_is_not_enabled(
    template: Any, status: str, mac_keyset: str
) -> None:
    # primary는 허용 형식의 ENABLED 키. 허용되지 않는 보조 키는 DISABLED/DESTROYED 상태다.
    mixed = edit_key(keyset_from_templates(AES256_GCM, template), 1, status=status)
    with load_error() as excinfo:
        load_plain(mixed, mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), mixed, mac_keyset)


@pytest.mark.parametrize("status", KEY_STATES_OTHER_THAN_ENABLED)
@pytest.mark.parametrize("template", BAD_MAC_TEMPLATES)
def test_load_phone_crypto_rejects_mac_keyset_with_disallowed_key_that_is_not_enabled(
    template: Any, status: str, aead_keyset: str
) -> None:
    mixed = edit_key(keyset_from_templates(HMAC_OK, template), 1, status=status)
    with load_error() as excinfo:
        load_plain(aead_keyset, mixed)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, mixed)


@pytest.mark.parametrize("status", KEY_STATES_OTHER_THAN_ENABLED)
def test_load_phone_crypto_rejects_encrypted_aead_keyset_with_disabled_or_destroyed_raw_key(
    status: str, mac_keyset: str, kek: aead.Aead
) -> None:
    mixed = edit_key(
        keyset_from_templates(AES256_GCM, aead.aead_key_templates.AES256_GCM_RAW), 1, status=status
    )
    enc_aead = encrypt_keyset(mixed, kek, AEAD_KEYSET_AAD)
    enc_mac = encrypt_keyset(mac_keyset, kek, MAC_KEYSET_AAD)
    with load_error():
        load_phone_crypto(settings(enc_aead, enc_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)


def test_load_phone_crypto_accepts_allowed_disabled_secondary_keys() -> None:
    # 대조군: 형식이 허용되면 DISABLED 보조 키가 있어도 된다.
    aead_ks = edit_key(keyset_from_templates(AES256_GCM, AES256_GCM), 1, status="DISABLED")
    mac_ks = edit_key(keyset_from_templates(HMAC_OK, HMAC_OK), 1, status="DISABLED")
    crypto = load_plain(aead_ks, mac_ks)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164
    assert crypto.hash(E164)[:10] == tink_prefix(mac_ks).hex()


def test_load_phone_crypto_accepts_allowed_destroyed_secondary_keys() -> None:
    # 대조군: 계약은 DESTROYED 키에도 "허용 형식"만 요구한다.
    aead_ks = edit_key(keyset_from_templates(AES256_GCM, AES256_GCM), 1, status="DESTROYED")
    mac_ks = edit_key(keyset_from_templates(HMAC_OK, HMAC_OK), 1, status="DESTROYED")
    crypto = load_plain(aead_ks, mac_ks)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


# ================================================================ 키 재료가 없는 DESTROYED 키

NO_MATERIAL: list[Any] = [
    pytest.param("empty-value", id="empty-value"),
    pytest.param("no-key-data", id="no-key-data"),
]


@pytest.mark.parametrize("how", NO_MATERIAL)
def test_load_phone_crypto_accepts_destroyed_aead_key_without_key_material(
    how: str, mac_keyset: str
) -> None:
    aead_ks = without_key_material(
        keyset_from_templates(AES256_GCM, AES256_GCM), 1, how, status="DESTROYED"
    )
    crypto = load_plain(aead_ks, mac_keyset)
    uid = uuid.uuid4()
    token = crypto.encrypt(E164, uid)
    assert token[:5] == tink_prefix(aead_ks)
    assert crypto.decrypt(token, uid) == E164


@pytest.mark.parametrize("how", NO_MATERIAL)
def test_load_phone_crypto_accepts_destroyed_mac_key_without_key_material(
    how: str, aead_keyset: str
) -> None:
    mac_ks = without_key_material(
        keyset_from_templates(HMAC_OK, HMAC_OK), 1, how, status="DESTROYED"
    )
    crypto = load_plain(aead_keyset, mac_ks)
    digest = bytes.fromhex(crypto.hash(E164))
    assert digest[:5] == tink_prefix(mac_ks)
    parse_keyset(mac_ks).primitive(mac.Mac).verify_mac(digest, E164.encode("utf-8"))


@pytest.mark.parametrize("how", NO_MATERIAL)
def test_load_phone_crypto_skips_format_check_for_destroyed_key_without_key_material(
    how: str,
) -> None:
    # 계약: 재료 없는 DESTROYED 키는 형식 검사 없이 허용한다. 원래 형식이 RAW/AES-128이어도 된다.
    aead_ks = without_key_material(
        keyset_from_templates(AES256_GCM, aead.aead_key_templates.AES128_GCM_RAW),
        1,
        how,
        status="DESTROYED",
    )
    mac_ks = without_key_material(
        keyset_from_templates(HMAC_OK, with_prefix(HMAC_OK, tink_pb2.RAW)),
        1,
        how,
        status="DESTROYED",
    )
    crypto = load_plain(aead_ks, mac_ks)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164
    assert crypto.hash(E164)[:10] == tink_prefix(mac_ks).hex()


def test_load_phone_crypto_accepts_encrypted_keysets_with_destroyed_keys_without_material(
    kek: aead.Aead,
) -> None:
    aead_ks = without_key_material(
        keyset_from_templates(AES256_GCM, AES256_GCM), 1, "empty-value", status="DESTROYED"
    )
    mac_ks = without_key_material(
        keyset_from_templates(HMAC_OK, HMAC_OK), 1, "no-key-data", status="DESTROYED"
    )
    enc_aead = encrypt_keyset(aead_ks, kek, AEAD_KEYSET_AAD)
    enc_mac = encrypt_keyset(mac_ks, kek, MAC_KEYSET_AAD)
    crypto = load_phone_crypto(settings(enc_aead, enc_mac, kms_kek_uri=FAKE_KMS_URI), kek=kek)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


@pytest.mark.parametrize("status", ["ENABLED", "DISABLED"])
@pytest.mark.parametrize("how", NO_MATERIAL)
def test_load_phone_crypto_rejects_aead_key_without_key_material_that_is_not_destroyed(
    how: str, status: str, mac_keyset: str
) -> None:
    bad = without_key_material(keyset_from_templates(AES256_GCM, AES256_GCM), 1, how, status=status)
    with load_error() as excinfo:
        load_plain(bad, mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), mac_keyset)


@pytest.mark.parametrize("status", ["ENABLED", "DISABLED"])
@pytest.mark.parametrize("how", NO_MATERIAL)
def test_load_phone_crypto_rejects_mac_key_without_key_material_that_is_not_destroyed(
    how: str, status: str, aead_keyset: str
) -> None:
    bad = without_key_material(keyset_from_templates(HMAC_OK, HMAC_OK), 1, how, status=status)
    with load_error() as excinfo:
        load_plain(aead_keyset, bad)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset)


@pytest.mark.parametrize("how", NO_MATERIAL)
def test_load_phone_crypto_rejects_primary_key_without_key_material(
    how: str, aead_keyset: str, mac_keyset: str
) -> None:
    # 재료 없는 키가 primary면(ENABLED) 쓸 수 없는 키셋이다.
    bad_aead = without_key_material(aead_keyset, 0, how, status="ENABLED")
    bad_mac = without_key_material(mac_keyset, 0, how, status="ENABLED")
    with load_error():
        load_plain(bad_aead, mac_keyset)
    with load_error():
        load_plain(aead_keyset, bad_mac)


# ================================================================ 키 재료 타입은 SYMMETRIC

NON_SYMMETRIC_MATERIAL: list[Any] = [
    pytest.param("REMOTE", id="remote"),
    pytest.param("ASYMMETRIC_PRIVATE", id="asymmetric-private"),
    pytest.param("ASYMMETRIC_PUBLIC", id="asymmetric-public"),
    pytest.param("UNKNOWN_KEYMATERIAL", id="unknown"),
]


@pytest.mark.parametrize("index", [0, 1], ids=["primary", "secondary"])
@pytest.mark.parametrize("material", NON_SYMMETRIC_MATERIAL)
def test_load_phone_crypto_rejects_aead_keyset_with_non_symmetric_key_material(
    material: str, index: int, mac_keyset: str
) -> None:
    # 키 데이터 자체는 정상 AES-256-GCM, TINK. 키 재료 타입만 다르다.
    bad = edit_key(keyset_from_templates(AES256_GCM, AES256_GCM), index, key_material_type=material)
    with load_error() as excinfo:
        load_plain(bad, mac_keyset)
    assert_no_keyset_material(error_text(excinfo.value), bad, mac_keyset)


@pytest.mark.parametrize("index", [0, 1], ids=["primary", "secondary"])
@pytest.mark.parametrize("material", NON_SYMMETRIC_MATERIAL)
def test_load_phone_crypto_rejects_mac_keyset_with_non_symmetric_key_material(
    material: str, index: int, aead_keyset: str
) -> None:
    bad = edit_key(keyset_from_templates(HMAC_OK, HMAC_OK), index, key_material_type=material)
    with load_error() as excinfo:
        load_plain(aead_keyset, bad)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, bad)


@pytest.mark.parametrize("status", KEY_STATES_OTHER_THAN_ENABLED)
def test_load_phone_crypto_rejects_remote_key_material_in_disabled_or_destroyed_key(
    status: str, aead_keyset: str, mac_keyset: str
) -> None:
    bad_aead = edit_key(
        keyset_from_templates(AES256_GCM, AES256_GCM), 1, status=status, key_material_type="REMOTE"
    )
    bad_mac = edit_key(
        keyset_from_templates(HMAC_OK, HMAC_OK), 1, status=status, key_material_type="REMOTE"
    )
    with load_error():
        load_plain(bad_aead, mac_keyset)
    with load_error():
        load_plain(aead_keyset, bad_mac)


# ================================================================ HMAC 키 길이 32바이트 이상


@pytest.mark.parametrize("key_size", [16, 31], ids=lambda n: f"{n}-byte-key")
def test_load_phone_crypto_rejects_mac_keyset_with_short_hmac_primary_key(
    key_size: int, aead_keyset: str
) -> None:
    # HMAC-SHA256, 태그 32바이트, TINK — 키 길이만 짧다.
    bad = hmac_sha256_keyset(key_size)
    with load_error() as excinfo:
        load_plain(aead_keyset, bad)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, bad)


@pytest.mark.parametrize("key_size", [16, 31], ids=lambda n: f"{n}-byte-key")
def test_load_phone_crypto_rejects_mac_keyset_with_short_hmac_secondary_key(
    key_size: int, aead_keyset: str
) -> None:
    bad = hmac_sha256_keyset(32, key_size)
    with load_error():
        load_plain(aead_keyset, bad)


def test_load_phone_crypto_rejects_disabled_short_hmac_secondary_key(aead_keyset: str) -> None:
    bad = edit_key(hmac_sha256_keyset(32, 16), 1, status="DISABLED")
    with load_error():
        load_plain(aead_keyset, bad)


@pytest.mark.parametrize("key_size", [32, 33, 64], ids=lambda n: f"{n}-byte-key")
def test_load_phone_crypto_accepts_hmac_keys_of_at_least_32_bytes(
    key_size: int, aead_keyset: str
) -> None:
    mac_ks = hmac_sha256_keyset(key_size, 32)
    crypto = load_plain(aead_keyset, mac_ks)
    digest = bytes.fromhex(crypto.hash(E164))
    parse_keyset(mac_ks).primitive(mac.Mac).verify_mac(digest, E164.encode("utf-8"))


# ================================================================ 빈 KMS_KEK_URI는 없음


@pytest.mark.parametrize("uri", ["", " ", "\t\n "], ids=repr)
def test_load_phone_crypto_reads_plaintext_keysets_when_kms_kek_uri_is_blank(
    aead_keyset: str, mac_keyset: str, uri: str
) -> None:
    s = settings(aead_keyset, mac_keyset, kms_kek_uri=uri)
    assert s.kms_kek_uri is None
    crypto = load_phone_crypto(s)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


@pytest.mark.parametrize("uri", ["", "   "], ids=repr)
def test_load_phone_crypto_reads_plaintext_keysets_when_kms_kek_uri_env_is_blank(
    monkeypatch: pytest.MonkeyPatch, uri: str
) -> None:
    # conftest가 평문 키셋을 PHONE_* 환경 변수에 넣어 둔다.
    monkeypatch.setenv("KMS_KEK_URI", uri)
    s = Settings()
    assert s.kms_kek_uri is None
    crypto = load_phone_crypto(s)
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164


@pytest.mark.parametrize("uri", ["", "   "], ids=repr)
def test_load_phone_crypto_rejects_kek_when_kms_kek_uri_is_blank(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead, uri: str
) -> None:
    # 빈 URI는 "없음"이므로, kek를 넘기면 설정 오류다.
    with load_error():
        load_phone_crypto(settings(aead_keyset, mac_keyset, kms_kek_uri=uri), kek=kek)


# ================================================================ kek 오용


def test_load_phone_crypto_rejects_kek_without_kms_kek_uri_for_plaintext_keysets(
    aead_keyset: str, mac_keyset: str, kek: aead.Aead
) -> None:
    with load_error() as excinfo:
        load_phone_crypto(settings(aead_keyset, mac_keyset), kek=kek)
    assert_no_keyset_material(error_text(excinfo.value), aead_keyset, mac_keyset)


def test_load_phone_crypto_rejects_kek_without_kms_kek_uri_for_encrypted_keysets(
    encrypted: tuple[str, str], kek: aead.Aead
) -> None:
    with load_error():
        load_phone_crypto(settings(*encrypted), kek=kek)


# ================================================================ PhoneCrypto: 키를 노출하지 않음


def test_phone_crypto_repr_and_str_do_not_reveal_key_material(
    crypto: PhoneCrypto, aead_keyset: str, mac_keyset: str
) -> None:
    text = f"{crypto!r}\n{crypto!s}"
    assert_no_keyset_material(text, aead_keyset, mac_keyset)


# ================================================================ PhoneCrypto.encrypt / decrypt


def test_encrypt_returns_bytes(crypto: PhoneCrypto) -> None:
    assert isinstance(crypto.encrypt(E164, uuid.uuid4()), bytes)


def test_encrypt_twice_gives_different_tokens(crypto: PhoneCrypto) -> None:
    uid = uuid.uuid4()
    assert crypto.encrypt(E164, uid) != crypto.encrypt(E164, uid)


@given(e164_mobile, st.uuids())
def test_encrypt_token_does_not_contain_plaintext(e164: str, uid: UUID) -> None:
    token = shared_crypto().encrypt(e164, uid)
    assert e164.encode("utf-8") not in token
    assert e164[1:].encode("utf-8") not in token
    assert e164[3:].encode("utf-8") not in token


def test_encrypt_token_starts_with_tink_prefix_of_primary_key(
    crypto: PhoneCrypto, aead_keyset: str
) -> None:
    token = crypto.encrypt(E164, uuid.uuid4())
    assert token[:5] == tink_prefix(aead_keyset)


def test_encrypt_tokens_from_same_keyset_share_the_five_byte_prefix(crypto: PhoneCrypto) -> None:
    a = crypto.encrypt("+821012345678", uuid.uuid4())
    b = crypto.encrypt("+821099998888", uuid.uuid4())
    assert a[:5] == b[:5]
    assert a[5:] != b[5:]


def test_encrypt_tokens_from_different_keysets_have_different_prefix(
    crypto: PhoneCrypto, mac_keyset: str
) -> None:
    other = load_plain(new_aead_keyset(), mac_keyset)
    uid = uuid.uuid4()
    assert crypto.encrypt(E164, uid)[:5] != other.encrypt(E164, uid)[:5]


def test_encrypt_uses_aes_gcm_with_user_row_aad(crypto: PhoneCrypto, aead_keyset: str) -> None:
    # 계약의 AAD로 tink AEAD를 직접 돌려 복호화되는지 확인한다.
    uid = uuid.uuid4()
    token = crypto.encrypt(E164, uid)
    primitive = parse_keyset(aead_keyset).primitive(aead.Aead)
    assert primitive.decrypt(token, PHONE_ENC_AAD_PREFIX + uid.bytes) == E164.encode("utf-8")


def test_decrypt_reads_token_made_by_tink_with_user_row_aad(
    crypto: PhoneCrypto, aead_keyset: str
) -> None:
    uid = uuid.uuid4()
    primitive = parse_keyset(aead_keyset).primitive(aead.Aead)
    token = primitive.encrypt(E164.encode("utf-8"), PHONE_ENC_AAD_PREFIX + uid.bytes)
    assert crypto.decrypt(token, uid) == E164


@given(e164_mobile, st.uuids())
def test_decrypt_roundtrips_encrypt(e164: str, uid: UUID) -> None:
    crypto = shared_crypto()
    assert crypto.decrypt(crypto.encrypt(e164, uid), uid) == e164


@given(e164_mobile, st.uuids(), st.uuids())
def test_decrypt_with_other_user_id_raises_value_error(e164: str, uid: UUID, other: UUID) -> None:
    if uid == other:
        return
    crypto = shared_crypto()
    token = crypto.encrypt(e164, uid)
    with decrypt_error():
        crypto.decrypt(token, other)


def test_decrypt_with_user_id_differing_in_last_bit_raises_value_error(
    crypto: PhoneCrypto,
) -> None:
    uid = uuid.uuid4()
    neighbor = UUID(int=uid.int ^ 1)
    token = crypto.encrypt(E164, uid)
    with decrypt_error():
        crypto.decrypt(token, neighbor)


def test_decrypt_with_different_aead_keyset_raises_value_error(
    crypto: PhoneCrypto, mac_keyset: str
) -> None:
    uid = uuid.uuid4()
    token = crypto.encrypt(E164, uid)
    other = load_plain(new_aead_keyset(), mac_keyset)
    with decrypt_error():
        other.decrypt(token, uid)


@given(st.data())
def test_decrypt_rejects_any_single_bit_flip(data: st.DataObject) -> None:
    crypto = shared_crypto()
    uid = data.draw(st.uuids())
    token = crypto.encrypt(E164, uid)
    index = data.draw(st.integers(min_value=0, max_value=len(token) - 1))
    bit = data.draw(st.integers(min_value=0, max_value=7))
    tampered = bytearray(token)
    tampered[index] ^= 1 << bit
    with decrypt_error():
        crypto.decrypt(bytes(tampered), uid)


@pytest.mark.parametrize(
    "mutate",
    [
        pytest.param(lambda t: t[:-1], id="truncated-by-one"),
        pytest.param(lambda t: t[: len(t) // 2], id="truncated-half"),
        pytest.param(lambda t: t[:5], id="prefix-only"),
        pytest.param(lambda t: t[:1], id="one-byte"),
        pytest.param(lambda t: b"", id="empty"),
        pytest.param(lambda t: t + b"\x00", id="extra-byte"),
        pytest.param(lambda t: t[5:], id="prefix-stripped"),
    ],
)
def test_decrypt_rejects_malformed_tokens(
    crypto: PhoneCrypto, mutate: Callable[[bytes], bytes]
) -> None:
    uid = uuid.uuid4()
    token = crypto.encrypt(E164, uid)
    with decrypt_error():
        crypto.decrypt(mutate(token), uid)


@pytest.mark.parametrize("case", ["other-user-id", "tampered", "other-keyset", "empty-token"])
def test_decrypt_value_error_has_no_cause_or_context(
    crypto: PhoneCrypto, mac_keyset: str, case: str
) -> None:
    uid = uuid.uuid4()
    token = crypto.encrypt(E164, uid)
    reader, target, read_as = crypto, token, uid
    if case == "other-user-id":
        read_as = uuid.uuid4()
    elif case == "tampered":
        target = token[:-1] + bytes([token[-1] ^ 0x01])
    elif case == "other-keyset":
        reader = load_plain(new_aead_keyset(), mac_keyset)
    else:
        target = b""
    with pytest.raises(ValueError) as excinfo:
        reader.decrypt(target, read_as)
    assert excinfo.value.__cause__ is None
    assert excinfo.value.__context__ is None


def test_decrypt_error_message_does_not_contain_number_or_keys(
    crypto: PhoneCrypto, aead_keyset: str, mac_keyset: str
) -> None:
    uid = uuid.uuid4()
    token = crypto.encrypt(E164, uid)
    with decrypt_error() as excinfo:
        crypto.decrypt(token, uuid.uuid4())
    text = error_text(excinfo.value)
    assert "1012345678" not in text
    assert_no_keyset_material(text, aead_keyset, mac_keyset)


# ================================================================ 키 교체 (AEAD)


def test_rotated_aead_keyset_decrypts_tokens_made_with_old_primary_key(
    aead_keyset: str, mac_keyset: str
) -> None:
    old = load_plain(aead_keyset, mac_keyset)
    uid = uuid.uuid4()
    old_token = old.encrypt(E164, uid)

    rotated_keyset = rotate_keyset(aead_keyset, aead.aead_key_templates.AES256_GCM)
    rotated = load_plain(rotated_keyset, mac_keyset)
    assert rotated.decrypt(old_token, uid) == E164


def test_rotated_aead_keyset_encrypts_with_new_primary_key(
    aead_keyset: str, mac_keyset: str
) -> None:
    old = load_plain(aead_keyset, mac_keyset)
    rotated_keyset = rotate_keyset(aead_keyset, aead.aead_key_templates.AES256_GCM)
    rotated = load_plain(rotated_keyset, mac_keyset)
    uid = uuid.uuid4()

    old_token = old.encrypt(E164, uid)
    new_token = rotated.encrypt(E164, uid)
    assert new_token[:5] != old_token[:5]
    assert new_token[:5] == tink_prefix(rotated_keyset)
    assert rotated.decrypt(new_token, uid) == E164
    # 옛 키셋만 가진 서버는 새 키로 만든 토큰을 읽지 못한다.
    with decrypt_error():
        old.decrypt(new_token, uid)


def test_rotated_aead_keyset_still_binds_old_tokens_to_user_row(
    aead_keyset: str, mac_keyset: str
) -> None:
    uid = uuid.uuid4()
    old_token = load_plain(aead_keyset, mac_keyset).encrypt(E164, uid)
    rotated = load_plain(rotate_keyset(aead_keyset, aead.aead_key_templates.AES256_GCM), mac_keyset)
    with decrypt_error():
        rotated.decrypt(old_token, uuid.uuid4())


# ================================================================ PhoneCrypto.hash


def test_hash_is_deterministic_for_same_input_and_keyset(
    crypto: PhoneCrypto, aead_keyset: str, mac_keyset: str
) -> None:
    assert crypto.hash(E164) == crypto.hash(E164)
    # 같은 키셋으로 다시 만든 인스턴스도 같은 값 (서버 재시작 후 조회가 된다).
    assert load_plain(aead_keyset, mac_keyset).hash(E164) == crypto.hash(E164)


def test_hash_does_not_depend_on_aead_keyset(crypto: PhoneCrypto, mac_keyset: str) -> None:
    assert load_plain(new_aead_keyset(), mac_keyset).hash(E164) == crypto.hash(E164)


def test_hash_differs_with_different_mac_keyset(crypto: PhoneCrypto, aead_keyset: str) -> None:
    assert crypto.hash(E164) != load_plain(aead_keyset, new_mac_keyset()).hash(E164)


def test_hash_differs_for_different_numbers(crypto: PhoneCrypto) -> None:
    assert crypto.hash("+821012345678") != crypto.hash("+821012345679")


@given(e164_mobile, e164_mobile)
def test_hash_is_injective_on_sampled_numbers(a: str, b: str) -> None:
    crypto = shared_crypto()
    assert (crypto.hash(a) == crypto.hash(b)) == (a == b)


@given(e164_mobile)
def test_hash_is_lowercase_hex_of_74_chars(e164: str) -> None:
    assert re.fullmatch(r"[0-9a-f]{74}", shared_crypto().hash(e164))


@given(e164_mobile)
def test_hash_is_tink_mac_output_with_prefix_over_e164_utf8(e164: str) -> None:
    _, mac_keyset = shared_keysets()
    digest = bytes.fromhex(shared_crypto().hash(e164))
    assert len(digest) == 5 + 32
    # tink MAC으로 직접 검증한다 (verify_mac은 실패하면 TinkError).
    parse_keyset(mac_keyset).primitive(mac.Mac).verify_mac(digest, e164.encode("utf-8"))


def test_hash_starts_with_tink_prefix_of_primary_mac_key(
    crypto: PhoneCrypto, mac_keyset: str
) -> None:
    assert crypto.hash(E164)[:10] == tink_prefix(mac_keyset).hex()


def test_hashes_from_same_keyset_share_the_ten_hex_prefix(crypto: PhoneCrypto) -> None:
    a = crypto.hash("+821012345678")
    b = crypto.hash("+821099998888")
    assert a[:10] == b[:10]
    assert a[10:] != b[10:]


@pytest.mark.parametrize("e164", ["+821012345678", "+821000000000", "+821099999999"])
def test_hash_does_not_contain_number(crypto: PhoneCrypto, e164: str) -> None:
    h = crypto.hash(e164)
    assert e164 not in h
    assert e164[3:] not in h
    assert e164[1:] not in h


def test_rotated_mac_keyset_hashes_with_new_primary_key_only(
    aead_keyset: str, mac_keyset: str
) -> None:
    old = load_plain(aead_keyset, mac_keyset)
    rotated_keyset = rotate_keyset(mac_keyset, mac.mac_key_templates.HMAC_SHA256_256BITTAG)
    rotated = load_plain(aead_keyset, rotated_keyset)
    new_hash = rotated.hash(E164)
    assert new_hash[:10] == tink_prefix(rotated_keyset).hex()
    assert new_hash != old.hash(E164)


# ================================================================ 옛 원본 키 API는 대체됨


@pytest.mark.parametrize("name", ["hash_phone", "encrypt_phone", "decrypt_phone"])
def test_raw_key_phone_helpers_are_replaced_by_phone_crypto(name: str) -> None:
    phone = importlib.import_module("app.security.phone")
    assert not hasattr(phone, name)


# ================================================================ users 테이블에 저장


async def test_phone_crypto_outputs_are_stored_and_found_in_users_table(
    make: Factory, db: Any
) -> None:
    from app.db.models import User

    crypto = load_phone_crypto(Settings())
    user = await make.user(phone_hash=crypto.hash(E164))
    async with db() as s:
        row = (await s.execute(select(User).where(User.id == user.id))).scalar_one()
        row.phone_enc = crypto.encrypt(E164, user.id)
        await s.commit()

    async with db() as s:
        found = (
            await s.execute(select(User).where(User.phone_hash == crypto.hash(E164)))
        ).scalar_one()
    assert found.id == user.id
    assert len(found.phone_hash) == 74
    assert crypto.decrypt(bytes(found.phone_enc), found.id) == E164


async def test_phone_enc_copied_to_another_user_row_does_not_decrypt(
    make: Factory, db: Any
) -> None:
    from app.db.models import User

    crypto = load_phone_crypto(Settings())
    alice = await make.user()
    bob = await make.user()
    token = crypto.encrypt(E164, alice.id)
    async with db() as s:
        row = (await s.execute(select(User).where(User.id == bob.id))).scalar_one()
        row.phone_enc = token
        await s.commit()
    async with db() as s:
        stored = (await s.execute(select(User.phone_enc).where(User.id == bob.id))).scalar_one()
    with decrypt_error():
        crypto.decrypt(bytes(stored), bob.id)


# ======================================================= python -m app.security.keys generate


SECRET_ENV_NAMES = {"DATABASE_URL", "TEST_DATABASE_URL", "KMS_KEK_URI"}


def env_without_db_and_keysets() -> dict[str, str]:
    return {
        k: v
        for k, v in os.environ.items()
        if k not in SECRET_ENV_NAMES and not k.startswith("PHONE_")
    }


def run_generate(env: dict[str, str] | None = None) -> dict[str, Any]:
    result = subprocess.run(
        [sys.executable, "-m", "app.security.keys", "generate"],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    out = json.loads(result.stdout)
    assert isinstance(out, dict)
    return out


@pytest.fixture(scope="module")
def generated() -> dict[str, Any]:
    return run_generate()


def test_generate_prints_json_with_aead_and_mac_keysets(generated: dict[str, Any]) -> None:
    assert set(generated) == {"phone_aead_keyset", "phone_mac_keyset"}
    assert isinstance(generated["phone_aead_keyset"], str)
    assert isinstance(generated["phone_mac_keyset"], str)


def test_generated_keysets_load_as_plaintext_phone_crypto(generated: dict[str, Any]) -> None:
    crypto = load_plain(generated["phone_aead_keyset"], generated["phone_mac_keyset"])
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164
    assert re.fullmatch(r"[0-9a-f]{74}", crypto.hash(E164))


def _single_key(keyset_json: str) -> tink_pb2.Keyset.Key:
    ks = tink_pb2.Keyset.FromString(
        tink.proto_keyset_format.serialize(parse_keyset(keyset_json), secret_key_access.TOKEN)
    )
    primary = [k for k in ks.key if k.key_id == ks.primary_key_id]
    assert len(primary) == 1
    return primary[0]


def test_generated_aead_keyset_is_aes256_gcm_with_tink_prefix(generated: dict[str, Any]) -> None:
    key = _single_key(generated["phone_aead_keyset"])
    assert key.key_data.type_url == "type.googleapis.com/google.crypto.tink.AesGcmKey"
    assert key.output_prefix_type == tink_pb2.TINK
    assert key.status == tink_pb2.ENABLED
    assert len(aes_gcm_pb2.AesGcmKey.FromString(key.key_data.value).key_value) == 32


def test_generated_mac_keyset_is_hmac_sha256_with_256_bit_tag(generated: dict[str, Any]) -> None:
    key = _single_key(generated["phone_mac_keyset"])
    assert key.key_data.type_url == "type.googleapis.com/google.crypto.tink.HmacKey"
    assert key.output_prefix_type == tink_pb2.TINK
    assert key.status == tink_pb2.ENABLED
    hmac_key = hmac_pb2.HmacKey.FromString(key.key_data.value)
    assert hmac_key.params.hash == common_pb2.SHA256
    assert hmac_key.params.tag_size == 32
    assert len(hmac_key.key_value) >= 32


def test_generate_makes_new_keysets_each_time(generated: dict[str, Any]) -> None:
    again = run_generate()
    assert again["phone_aead_keyset"] != generated["phone_aead_keyset"]
    assert again["phone_mac_keyset"] != generated["phone_mac_keyset"]


def test_generate_works_without_any_db_or_keyset_environment_variables() -> None:
    env = env_without_db_and_keysets()
    assert not any(k.startswith("PHONE_") or k in SECRET_ENV_NAMES for k in env)
    out = run_generate(env)
    assert set(out) == {"phone_aead_keyset", "phone_mac_keyset"}
    crypto = load_plain(out["phone_aead_keyset"], out["phone_mac_keyset"])
    uid = uuid.uuid4()
    assert crypto.decrypt(crypto.encrypt(E164, uid), uid) == E164
