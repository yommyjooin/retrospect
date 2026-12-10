"""계약: `docs/architecture/server-foundation.md`
`PhoneCrypto.kakao_hash(kakao_user_id: int) -> str` (#30, ADR 0011).

- MAC 키셋 primary 키로 `b"retrospect:users.kakao_hash:" + str(kakao_user_id)`(10진수, 앞 0 없음,
  ASCII)에 MAC을 계산한 결과(prefix 5바이트 + 태그 32바이트)의 소문자 hex 74자.
- 같은 입력·키셋 → 같은 값, 다른 키셋 → 다른 값, 다른 회원번호 → 다른 값.
- 결과에 회원번호의 10진수 표기가 없다. 같은 숫자의 번호 해시와 입력 도메인이 다르다.
- 1 미만, 2^63-1 초과, `int`가 아님(bool 포함) → `ValueError`.

기대값은 tink로 직접 계산한다(`support_kakao.expected_kakao_hash`).
"""

from __future__ import annotations

import re

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from tink import mac

# isort: split
from app.config import Settings
from app.security.keys import PhoneCrypto, load_phone_crypto

# isort: split
from tests.acceptance.support import new_aead_keyset, new_mac_keyset, rotate_keyset, tink_prefix
from tests.acceptance.support_kakao import MAX_KAKAO_ID, expected_kakao_hash

HEX74 = re.compile(r"[0-9a-f]{74}")
kakao_ids = st.integers(min_value=1, max_value=MAX_KAKAO_ID)

_AEAD = new_aead_keyset()
_MAC = new_mac_keyset()


def load(aead_keyset: str, mac_keyset: str) -> PhoneCrypto:
    return load_phone_crypto(
        Settings(
            database_url="postgresql+asyncpg://user:pw@db.example:5432/retrospect",
            phone_aead_keyset=aead_keyset,
            phone_mac_keyset=mac_keyset,
        )
    )


_CRYPTO = load(_AEAD, _MAC)


def kakao_hash(crypto: PhoneCrypto, value: object) -> str:
    # 일부러 int가 아닌 값도 넣는다(ValueError 경우).
    result: str = crypto.kakao_hash(value)  # type: ignore[arg-type]
    return result


def test_kakao_hash_is_the_lowercase_hex_of_the_primary_key_mac_of_the_domain_separated_id() -> (
    None
):
    value = kakao_hash(_CRYPTO, 4321098765)
    assert HEX74.fullmatch(value), value
    assert value == expected_kakao_hash(4321098765, _MAC)
    assert bytes.fromhex(value)[:5] == tink_prefix(_MAC)


@pytest.mark.parametrize("kakao_id", [1, 9, 10, 1234567890, MAX_KAKAO_ID], ids=str)
def test_kakao_hash_accepts_the_boundaries_of_a_64_bit_member_id(kakao_id: int) -> None:
    assert kakao_hash(_CRYPTO, kakao_id) == expected_kakao_hash(kakao_id, _MAC)


@settings(max_examples=200, deadline=None)
@given(kakao_ids)
def test_kakao_hash_matches_the_contract_mac_for_any_member_id(kakao_id: int) -> None:
    value = kakao_hash(_CRYPTO, kakao_id)
    assert value == expected_kakao_hash(kakao_id, _MAC)
    assert HEX74.fullmatch(value)


@settings(max_examples=200, deadline=None)
@given(kakao_ids)
def test_kakao_hash_never_contains_the_decimal_member_id(kakao_id: int) -> None:
    # 10자리 안팎의 회원번호가 hex 안에 우연히 들어갈 확률은 무시할 만하다(짧은 번호는 뺀다).
    if kakao_id >= 10**6:
        assert str(kakao_id) not in kakao_hash(_CRYPTO, kakao_id)


@settings(max_examples=100, deadline=None)
@given(kakao_ids, kakao_ids)
def test_different_member_ids_give_different_hashes(a: int, b: int) -> None:
    if a != b:
        assert kakao_hash(_CRYPTO, a) != kakao_hash(_CRYPTO, b)


def test_kakao_hash_is_deterministic_for_the_same_id_and_keyset() -> None:
    again = load(new_aead_keyset(), _MAC)
    assert kakao_hash(_CRYPTO, 777000111) == kakao_hash(_CRYPTO, 777000111)
    assert kakao_hash(again, 777000111) == kakao_hash(_CRYPTO, 777000111)


def test_a_different_mac_keyset_gives_a_different_kakao_hash() -> None:
    other = load(_AEAD, new_mac_keyset())
    assert kakao_hash(other, 777000111) != kakao_hash(_CRYPTO, 777000111)


def test_kakao_hash_uses_the_primary_key_after_rotation() -> None:
    rotated = rotate_keyset(_MAC, mac.mac_key_templates.HMAC_SHA256_256BITTAG)
    crypto = load(_AEAD, rotated)
    assert kakao_hash(crypto, 555444333) == expected_kakao_hash(555444333, rotated)
    assert bytes.fromhex(kakao_hash(crypto, 555444333))[:5] == tink_prefix(rotated)


def test_kakao_hash_differs_from_the_phone_hash_of_the_same_digits() -> None:
    # 같은 숫자를 번호로 본 조회 해시(phone_hash)와 입력 도메인이 다르다.
    digits = 1012345678
    assert kakao_hash(_CRYPTO, digits) != _CRYPTO.hash("+82" + str(digits))
    assert kakao_hash(_CRYPTO, 821012345678) != _CRYPTO.hash("+821012345678")


BAD_IDS = {
    "zero": 0,
    "negative": -1,
    "over_int64": MAX_KAKAO_ID + 1,
    "true": True,
    "false": False,
    "decimal_string": "1234567890",
    "float": 1234567890.0,
    "none": None,
}


@pytest.mark.parametrize("value", list(BAD_IDS.values()), ids=list(BAD_IDS))
def test_kakao_hash_rejects_ids_out_of_range_or_not_int_with_value_error(value: object) -> None:
    with pytest.raises(ValueError):
        kakao_hash(_CRYPTO, value)
