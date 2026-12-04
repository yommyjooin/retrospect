"""초대 코드 (docs/architecture/contracts/seasons.md "초대 코드").

- 글자 집합: Crockford Base32 32글자. `I`, `L`, `O`, `U`는 없다.
- 정규형: 그 글자 8개(대문자). DB에는 정규형으로 저장한다.
- 보여주는 형: `XXXX-XXXX`. API 응답은 항상 이 형이다.
"""

from __future__ import annotations

import secrets
from typing import Final

ALPHABET: Final = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
LENGTH: Final = 8

_ALPHABET_SET: Final = frozenset(ALPHABET)
# 1단계: 지우는 글자. `-`(U+002D), 공백(U+0020), 탭(U+0009)뿐이다.
_REMOVE: Final = str.maketrans("", "", "- \t")
# 2·3단계: ASCII 소문자만 대문자로, 그리고 헷갈리는 글자를 숫자로. `str.upper()`는 쓰지 않는다
# (U+0131, U+017F 같은 비 ASCII 글자가 ASCII `I`, `S`가 되기 때문이다).
_READ_AS: Final = str.maketrans(
    {
        **{chr(c): chr(c - 32) for c in range(ord("a"), ord("z") + 1)},
        "O": "0",
        "o": "0",
        "I": "1",
        "i": "1",
        "L": "1",
        "l": "1",
    }
)


def is_normal_form(code: str) -> bool:
    return len(code) == LENGTH and all(c in _ALPHABET_SET for c in code)


def generate_invite_code() -> str:
    """정규형 하나. 글자마다 `secrets`로 32글자 중 하나를 고르게 고른다."""
    return "".join(secrets.choice(ALPHABET) for _ in range(LENGTH))


def normalize_invite_code(raw: str) -> str:
    """입력을 정규형으로. 읽을 수 없으면 `ValueError` (입력 내용은 메시지에 넣지 않는다)."""
    code = raw.translate(_REMOVE).translate(_READ_AS)
    if not is_normal_form(code):
        raise ValueError("not an invite code")
    return code


def format_invite_code(code: str) -> str:
    """정규형을 보여주는 형(`XXXX-XXXX`)으로. 정규형이 아니면 `ValueError`."""
    if not is_normal_form(code):
        raise ValueError("invite code is not in normal form")
    half = LENGTH // 2
    return f"{code[:half]}-{code[half:]}"
