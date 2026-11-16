"""계약: `app.security.phone` (정규화·마스킹).

암호화·조회 해시는 ADR 0006에서 `app.security.keys.PhoneCrypto`로 옮겨 `test_keys.py`에서 확인한다.
"""

from __future__ import annotations

import re

import pytest
from hypothesis import given
from hypothesis import strategies as st

# isort: split
from app.security.phone import mask_phone, normalize_phone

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
# 마스킹은 번호 유효성과 무관하므로 +8210 + 8자리 전체 공간을 쓴다.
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


# ---------------------------------------------------------------- mask_phone


def test_mask_phone_hides_middle_digits() -> None:
    assert mask_phone("+821012345678") == "+8210****5678"


@given(e164_mobile)
def test_mask_phone_keeps_prefix_and_last_four_only(e164: str) -> None:
    masked = mask_phone(e164)
    assert masked == e164[:5] + "****" + e164[-4:]
