"""계약: `app.security.phone`."""

from __future__ import annotations

import hashlib
import hmac
import os
import re
from collections.abc import Callable

import pytest
from hypothesis import given
from hypothesis import strategies as st

# isort: split
from app.security.phone import (
    decrypt_phone,
    encrypt_phone,
    hash_phone,
    mask_phone,
    normalize_phone,
)

E164 = "+821012345678"

# 010-[1-4]XXX-XXXX 는 phonenumbers 메타데이터에서 모두 유효한 휴대폰 번호 대역이다.
local_mobile = st.builds(
    lambda a, b: f"010{a}{b}",
    st.text(alphabet="1234", min_size=1, max_size=1).flatmap(
        lambda first: st.text(alphabet="0123456789", min_size=3, max_size=3).map(
            lambda rest: first + rest
        )
    ),
    st.text(alphabet="0123456789", min_size=4, max_size=4),
)
# 암호화·해시·마스킹은 번호 유효성과 무관하므로 +8210 + 8자리 전체 공간을 쓴다.
e164_mobile = st.text(alphabet="0123456789", min_size=8, max_size=8).map(lambda d: f"+8210{d}")


# ---------------------------------------------------------------- normalize_phone


@pytest.mark.parametrize(
    "raw",
    [
        "010-1234-5678",
        "01012345678",
        "+82 10 1234 5678",
        "+82-10-1234-5678",
        "+821012345678",
        "010 1234 5678",
    ],
)
def test_normalize_phone_converts_korean_mobile_formats_to_e164(raw: str) -> None:
    assert normalize_phone(raw) == E164


@given(local_mobile)
def test_normalize_phone_dashed_and_plain_forms_agree(digits: str) -> None:
    dashed = f"{digits[:3]}-{digits[3:7]}-{digits[7:]}"
    expected = "+82" + digits[1:]
    assert normalize_phone(digits) == expected
    assert normalize_phone(dashed) == expected
    assert normalize_phone(f"+82 {digits[1:3]} {digits[3:7]} {digits[7:]}") == expected


@given(e164_mobile)
def test_normalize_phone_output_is_e164_shape(e164: str) -> None:
    try:
        out = normalize_phone(e164)
    except ValueError:
        return  # 메타데이터상 무효 대역이면 ValueError가 맞다
    assert re.fullmatch(r"\+8210\d{8}", out)


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "   ",
        "abc",
        "010-1234",
        "12345",
        "010-1234-56789",
        "not a phone 010",
    ],
)
def test_normalize_phone_rejects_invalid_numbers(raw: str) -> None:
    with pytest.raises(ValueError):
        normalize_phone(raw)


@pytest.mark.parametrize(
    "raw",
    [
        "02-1234-5678",  # 서울 유선
        "031-123-4567",  # 경기 유선
        "+82 2 1234 5678",  # 서울 유선 (국제 형식)
        "070-1234-5678",  # 인터넷 전화
        "1588-1234",  # 대표번호
    ],
)
def test_normalize_phone_rejects_non_mobile_numbers(raw: str) -> None:
    with pytest.raises(ValueError):
        normalize_phone(raw)


# ---------------------------------------------------------------- hash_phone


def test_hash_phone_is_deterministic_for_same_input_and_key(hash_key: bytes) -> None:
    assert hash_phone(E164, hash_key) == hash_phone(E164, hash_key)


def test_hash_phone_differs_with_different_key(hash_key: bytes) -> None:
    assert hash_phone(E164, hash_key) != hash_phone(E164, os.urandom(32))


def test_hash_phone_differs_for_different_numbers(hash_key: bytes) -> None:
    assert hash_phone("+821012345678", hash_key) != hash_phone("+821012345679", hash_key)


@given(e164_mobile)
def test_hash_phone_is_lowercase_hex_of_64_chars(e164: str) -> None:
    key = b"k" * 32
    assert re.fullmatch(r"[0-9a-f]{64}", hash_phone(e164, key))


@given(e164_mobile)
def test_hash_phone_is_hmac_sha256_of_e164(e164: str) -> None:
    key = b"\x01" * 32
    expected = hmac.new(key, e164.encode("utf-8"), hashlib.sha256).hexdigest()
    assert hash_phone(e164, key) == expected


def test_hash_phone_does_not_contain_number(hash_key: bytes) -> None:
    assert "1012345678" not in hash_phone(E164, hash_key)


# ---------------------------------------------------------------- encrypt_phone / decrypt_phone


def test_encrypt_phone_returns_bytes(enc_key: bytes) -> None:
    assert isinstance(encrypt_phone(E164, enc_key), bytes)


def test_encrypt_phone_twice_gives_different_tokens(enc_key: bytes) -> None:
    assert encrypt_phone(E164, enc_key) != encrypt_phone(E164, enc_key)


@given(e164_mobile)
def test_encrypt_phone_token_does_not_contain_plaintext(e164: str) -> None:
    key = os.urandom(32)
    token = encrypt_phone(e164, key)
    assert e164.encode("utf-8") not in token
    assert e164[1:].encode("utf-8") not in token
    assert e164[3:].encode("utf-8") not in token


@given(e164_mobile)
def test_decrypt_phone_roundtrips_encrypt_phone(e164: str) -> None:
    key = os.urandom(32)
    assert decrypt_phone(encrypt_phone(e164, key), key) == e164


@given(local_mobile)
def test_decrypt_phone_roundtrips_normalized_numbers(digits: str) -> None:
    key = os.urandom(32)
    e164 = normalize_phone(digits)
    assert decrypt_phone(encrypt_phone(e164, key), key) == e164


def test_decrypt_phone_with_different_key_raises_value_error(enc_key: bytes) -> None:
    token = encrypt_phone(E164, enc_key)
    with pytest.raises(ValueError):
        decrypt_phone(token, os.urandom(32))


@given(st.data())
def test_decrypt_phone_rejects_any_single_bit_flip(data: st.DataObject) -> None:
    key = os.urandom(32)
    token = encrypt_phone(E164, key)
    index = data.draw(st.integers(min_value=0, max_value=len(token) - 1))
    bit = data.draw(st.integers(min_value=0, max_value=7))
    tampered = bytearray(token)
    tampered[index] ^= 1 << bit
    with pytest.raises(ValueError):
        decrypt_phone(bytes(tampered), key)


@pytest.mark.parametrize(
    "mutate",
    [
        pytest.param(lambda t: t[:-1], id="truncated-by-one"),
        pytest.param(lambda t: t[: len(t) // 2], id="truncated-half"),
        pytest.param(lambda t: b"", id="empty"),
        pytest.param(lambda t: t + b"\x00", id="extra-byte"),
    ],
)
def test_decrypt_phone_rejects_malformed_tokens(
    enc_key: bytes, mutate: Callable[[bytes], bytes]
) -> None:
    token = encrypt_phone(E164, enc_key)
    with pytest.raises(ValueError):
        decrypt_phone(mutate(token), enc_key)


# ---------------------------------------------------------------- mask_phone


def test_mask_phone_hides_middle_digits() -> None:
    assert mask_phone("+821012345678") == "+8210****5678"


@given(e164_mobile)
def test_mask_phone_keeps_prefix_and_last_four_only(e164: str) -> None:
    masked = mask_phone(e164)
    assert masked == e164[:5] + "****" + e164[-4:]
