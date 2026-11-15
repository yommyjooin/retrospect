from __future__ import annotations

import os

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.security.phone import (
    decrypt_phone,
    encrypt_phone,
    hash_phone,
    normalize_phone,
)

E164 = "+821012345678"


def test_token_layout_is_version_nonce_ciphertext_tag() -> None:
    token = encrypt_phone(E164, os.urandom(32))
    assert token[0] == 1
    assert len(token) == 1 + 12 + len(E164.encode()) + 16


def test_unknown_token_version_is_rejected() -> None:
    key = os.urandom(32)
    token = bytearray(encrypt_phone(E164, key))
    token[0] = 2
    with pytest.raises(ValueError):
        decrypt_phone(bytes(token), key)


@pytest.mark.parametrize("length", [0, 16, 24, 31, 33])
def test_encryption_key_must_be_32_bytes(length: int) -> None:
    with pytest.raises(ValueError):
        encrypt_phone(E164, os.urandom(length))
    token = encrypt_phone(E164, os.urandom(32))
    with pytest.raises(ValueError):
        decrypt_phone(token, os.urandom(length))


@pytest.mark.parametrize("length", [0, 16, 31])
def test_hash_key_shorter_than_32_bytes_is_rejected(length: int) -> None:
    with pytest.raises(ValueError):
        hash_phone(E164, os.urandom(length))


@pytest.mark.parametrize(
    "raw",
    ["(010) 1234-5678", "010.1234.5678", "  01012345678  ", "+82-10-1234-5678"],
)
def test_normalize_accepts_common_separators(raw: str) -> None:
    assert normalize_phone(raw) == E164


@pytest.mark.parametrize(
    "raw",
    [
        "010-1234-5678abc",
        "tel:01012345678",
        "010-1234-5678 ext 1",
        "++821012345678",
        "+1 650 253 0000",  # 미국 번호
        "+81 90 1234 5678",  # 일본 휴대폰
        "010\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18",  # 전각 숫자
    ],
)
def test_normalize_rejects_non_korean_or_decorated_input(raw: str) -> None:
    with pytest.raises(ValueError):
        normalize_phone(raw)


@given(st.text(alphabet="0123456789-", min_size=4, max_size=16))
def test_normalize_error_message_never_contains_the_input(raw: str) -> None:
    try:
        normalize_phone(raw)
    except ValueError as exc:
        digits = raw.replace("-", "")
        message = str(exc)
        assert raw not in message
        if len(digits) >= 4:
            assert digits not in message


def test_decrypt_error_message_does_not_contain_number() -> None:
    token = encrypt_phone(E164, os.urandom(32))
    with pytest.raises(ValueError) as info:
        decrypt_phone(token, os.urandom(32))
    assert "1012345678" not in str(info.value)
