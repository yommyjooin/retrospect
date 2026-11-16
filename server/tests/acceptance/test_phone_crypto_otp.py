"""계약: `docs/architecture/server-foundation.md` — `PhoneCrypto.otp_tag`, `otp_matches`.

`otp_tag`는 MAC 키셋 primary 키로 `b"retrospect:otps.code_tag:" + e164 + b":" + code`의 MAC
(prefix 5바이트 + 태그 32바이트 = 37바이트). 테스트는 tink로 같은 MAC을 직접 계산해 비교한다.
키 교체 키셋은 기존 테스트와 같은 방식(`tink.proto`, support.rotate_keyset)으로 만든다.
"""

from __future__ import annotations

from collections.abc import Callable

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from tink import mac

# isort: split
from app.config import Settings
from app.security.keys import PhoneCrypto, load_phone_crypto

# isort: split
from tests.acceptance.support import (
    new_aead_keyset,
    new_mac_keyset,
    parse_keyset,
    rotate_keyset,
    tink_prefix,
)

E164 = "+821012345678"
CODE = "048213"
DOMAIN = b"retrospect:otps.code_tag:"

e164_mobile = st.text(alphabet="0123456789", min_size=8, max_size=8).map(lambda d: f"+8210{d}")
codes = st.text(alphabet="0123456789", min_size=6, max_size=6)


def load(aead_keyset: str, mac_keyset: str) -> PhoneCrypto:
    return load_phone_crypto(
        Settings(
            database_url="postgresql+asyncpg://user:pw@db.example:5432/retrospect",
            phone_aead_keyset=aead_keyset,
            phone_mac_keyset=mac_keyset,
        )
    )


def expected_tag(mac_keyset: str, e164: str, code: str) -> bytes:
    primitive = parse_keyset(mac_keyset).primitive(mac.Mac)
    return primitive.compute_mac(DOMAIN + e164.encode() + b":" + code.encode())


@pytest.fixture
def crypto(aead_keyset: str, mac_keyset: str) -> PhoneCrypto:
    return load(aead_keyset, mac_keyset)


# ---------------------------------------------------------------- otp_tag


def test_otp_tag_is_the_37_byte_primary_key_mac_of_the_domain_separated_input(
    crypto: PhoneCrypto, mac_keyset: str
) -> None:
    tag = crypto.otp_tag(E164, CODE)
    assert isinstance(tag, bytes)
    assert len(tag) == 37
    assert tag[:5] == tink_prefix(mac_keyset)
    assert tag == expected_tag(mac_keyset, E164, CODE)


def test_otp_tag_is_deterministic_for_the_same_input_and_keyset(
    crypto: PhoneCrypto, aead_keyset: str, mac_keyset: str
) -> None:
    again = load(aead_keyset, mac_keyset)
    assert crypto.otp_tag(E164, CODE) == crypto.otp_tag(E164, CODE) == again.otp_tag(E164, CODE)


def test_otp_tag_differs_from_the_phone_hash_of_the_same_number(crypto: PhoneCrypto) -> None:
    tag = crypto.otp_tag(E164, CODE)
    assert tag != bytes.fromhex(crypto.hash(E164))
    assert tag.hex() != crypto.hash(E164)


@settings(max_examples=100, deadline=None)
@given(a=e164_mobile, b=e164_mobile, ca=codes, cb=codes)
def test_otp_tag_differs_when_the_number_or_the_code_differs(
    a: str, b: str, ca: str, cb: str
) -> None:
    c = _module_crypto()
    if (a, ca) != (b, cb):
        assert c.otp_tag(a, ca) != c.otp_tag(b, cb)


@settings(max_examples=100, deadline=None)
@given(e164=e164_mobile, code=codes)
def test_otp_tag_contains_neither_the_number_nor_the_code(e164: str, code: str) -> None:
    tag = _module_crypto().otp_tag(e164, code)
    for raw in (e164, e164[1:], e164[3:], "0" + e164[3:]):
        assert raw.encode() not in tag
    assert code.encode() not in tag  # 37바이트 무작위 값과 6바이트가 우연히 겹칠 확률 ~1e-13


def test_otp_tag_uses_the_code_text_as_given_including_leading_zero(crypto: PhoneCrypto) -> None:
    # 인증번호 문자열 그대로 입력에 들어간다: "048213"과 "48213"은 다른 입력이다.
    assert crypto.otp_tag(E164, "048213") != crypto.otp_tag(E164, "48213")


def test_otp_tags_differ_between_keysets(aead_keyset: str, mac_keyset: str) -> None:
    other = load(aead_keyset, new_mac_keyset())
    assert load(aead_keyset, mac_keyset).otp_tag(E164, CODE) != other.otp_tag(E164, CODE)


# ---------------------------------------------------------------- otp_matches


def test_otp_matches_its_own_tag(crypto: PhoneCrypto) -> None:
    assert crypto.otp_matches(crypto.otp_tag(E164, CODE), E164, CODE) is True


def test_otp_matches_a_tag_made_with_the_old_primary_after_rotation(
    aead_keyset: str, mac_keyset: str
) -> None:
    old = load(aead_keyset, mac_keyset)
    tag = old.otp_tag(E164, CODE)
    rotated_keyset = rotate_keyset(mac_keyset, mac.mac_key_templates.HMAC_SHA256_256BITTAG)
    rotated = load(aead_keyset, rotated_keyset)
    new_tag = rotated.otp_tag(E164, CODE)
    assert new_tag[:5] == tink_prefix(rotated_keyset) != tag[:5], "새 태그는 새 primary로"
    assert rotated.otp_matches(tag, E164, CODE) is True
    assert rotated.otp_matches(new_tag, E164, CODE) is True


def test_otp_does_not_match_a_tag_from_another_keyset(aead_keyset: str, mac_keyset: str) -> None:
    other = load(aead_keyset, new_mac_keyset())
    tag = other.otp_tag(E164, CODE)
    assert load(aead_keyset, mac_keyset).otp_matches(tag, E164, CODE) is False


def test_otp_does_not_match_another_number_or_another_code(crypto: PhoneCrypto) -> None:
    tag = crypto.otp_tag(E164, CODE)
    assert crypto.otp_matches(tag, "+821012345679", CODE) is False
    assert crypto.otp_matches(tag, E164, "048214") is False
    assert crypto.otp_matches(tag, E164, "48213") is False


def test_otp_does_not_match_the_phone_hash_bytes(crypto: PhoneCrypto) -> None:
    assert crypto.otp_matches(bytes.fromhex(crypto.hash(E164)), E164, CODE) is False


@settings(max_examples=150, deadline=None)
@given(
    position=st.integers(min_value=0, max_value=36), flip=st.integers(min_value=1, max_value=255)
)
def test_otp_does_not_match_a_tampered_tag(position: int, flip: int) -> None:
    c = _module_crypto()
    tag = bytearray(c.otp_tag(E164, CODE))
    tag[position] ^= flip
    assert c.otp_matches(bytes(tag), E164, CODE) is False


@pytest.mark.parametrize(
    "make",
    [
        lambda t: b"",
        lambda t: t[:5],
        lambda t: t[:-1],
        lambda t: t + b"\x00",
        lambda t: t[5:],
        lambda t: t * 2,
        lambda t: b"\x00" * 37,
        lambda t: b"\x01" * 4,
    ],
    ids=["empty", "prefix-only", "short-1", "long+1", "no-prefix", "doubled", "zeros", "4-bytes"],
)
def test_otp_does_not_match_bytes_of_a_different_length_or_shape_and_raises_nothing(
    crypto: PhoneCrypto, make: Callable[[bytes], bytes]
) -> None:
    candidate = make(crypto.otp_tag(E164, CODE))
    assert isinstance(candidate, bytes)
    assert crypto.otp_matches(candidate, E164, CODE) is False


# ---------------------------------------------------------------- 비ASCII 인증번호 (입력은 UTF-8)

NON_ASCII_CODES = [
    "１２３４５６",  # 전각  # noqa: RUF001
    "١٢٣٤٥٦",  # 아랍-인도
    "१२३४५६",  # 데바나가리
    "𝟏𝟐𝟑𝟒𝟓𝟔",  # 수학 굵은 숫자  # noqa: RUF001
    "12345６",  # 마지막 한 자리만 전각  # noqa: RUF001
    "인증번호",
    "😀",
]

non_ascii_text = st.text(alphabet=st.characters(exclude_categories=["Cs"]), max_size=12).filter(
    lambda t: not t.isascii()
)


@pytest.mark.parametrize("code", NON_ASCII_CODES)
def test_otp_tag_of_a_non_ascii_code_is_the_mac_of_its_utf8_bytes(
    crypto: PhoneCrypto, mac_keyset: str, code: str
) -> None:
    assert crypto.otp_tag(E164, code) == expected_tag(mac_keyset, E164, code)


@settings(max_examples=100, deadline=None)
@given(code=non_ascii_text)
def test_otp_tag_of_any_unicode_code_is_the_mac_of_its_utf8_bytes(code: str) -> None:
    c = _module_crypto()
    assert c.otp_tag(E164, code) == expected_tag(_module_mac_keyset(), E164, code)


@pytest.mark.parametrize("code", NON_ASCII_CODES)
def test_otp_does_not_match_an_ascii_code_tag_with_a_non_ascii_code_and_raises_nothing(
    crypto: PhoneCrypto, code: str
) -> None:
    tag = crypto.otp_tag(E164, "123456")
    assert crypto.otp_matches(tag, E164, code) is False


@settings(max_examples=100, deadline=None)
@given(code=non_ascii_text)
def test_otp_does_not_match_an_ascii_code_tag_with_any_unicode_code(code: str) -> None:
    c = _module_crypto()
    assert c.otp_matches(c.otp_tag(E164, "123456"), E164, code) is False


@pytest.mark.parametrize("code", NON_ASCII_CODES)
def test_otp_matches_a_non_ascii_code_tag_with_the_same_code(
    crypto: PhoneCrypto, code: str
) -> None:
    assert crypto.otp_matches(crypto.otp_tag(E164, code), E164, code) is True


# ---------------------------------------------------------------- hypothesis 용 공용 crypto

_crypto_cache: list[PhoneCrypto] = []
_mac_keyset_cache: list[str] = []


def _module_mac_keyset() -> str:
    if not _mac_keyset_cache:
        _mac_keyset_cache.append(new_mac_keyset())
    return _mac_keyset_cache[0]


def _module_crypto() -> PhoneCrypto:
    """hypothesis 테스트는 함수 단위 픽스처를 쓰지 않는다. 모듈에서 한 번 만든 키셋을 쓴다."""
    if not _crypto_cache:
        _crypto_cache.append(load(new_aead_keyset(), _module_mac_keyset()))
    return _crypto_cache[0]
