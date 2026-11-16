from __future__ import annotations

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.security.phone import normalize_phone

E164 = "+821012345678"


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
