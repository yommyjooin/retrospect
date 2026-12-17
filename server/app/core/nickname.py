"""닉네임 글자 규칙 (contracts/answers.md "닉네임 규칙", contracts/azits.md "공개 이름").

기능을 모르는 순수 함수다(DB·세션·시계 없음, 예외를 올리지 않는다). 계정 기능(닉네임 정하기)과
답 목록의 `author_nickname` 거르기, 아지트 조회가 같은 규칙을 쓰도록 코어에 둔다(#501).

- 정리(`clean_nickname`): NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로.
- 비교 키(`nickname_key_of`): 정리한 값의 `str.lower()`에서 U+200D·U+FE0E·U+FE0F와 U+0020을 지운 값.
- 조회 키(`nickname_lookup_key`): 정리한 값이 길이·금지 글자·보이는 글자·빈 키 규칙을 통과하면 그
  비교 키. "막는 이름"은 보지 않는다(이미 저장된 닉네임은 막는 이름이어도 그대로라서).
- 미할당 글자(`Cn`)·NFKC·`lower()`는 파이썬 `unicodedata`(3.12 = Unicode 15.0.0)를 따른다.
- 마이그레이션 0006·0010은 이 규칙의 고정 사본을 따로 가진다(이 모듈을 import하지 않는다).
"""

from __future__ import annotations

import re
import unicodedata
from typing import Final

_NICKNAME_MAX: Final = 20

_ZWJ: Final = "\u200d"
_VS15: Final = "\ufe0e"
_VS16: Final = "\ufe0f"
# 저장 값에는 남고 금지도 아니지만 비교 키에서는 지우는 글자.
_KEY_REMOVED: Final = frozenset({_ZWJ, _VS15, _VS16})
# 비교 키에서 지우는 글자 전부: 위 3개와 U+0020(#76 2b, 띄어쓰기는 비교에서 뺀다).
_KEY_DROPPED: Final = _KEY_REMOVED | {" "}
# `Cs`(짝 없는 서로게이트)·`Cn`(미할당)도 여기서 막는다. U+0000은 `Cc`다.
_FORBIDDEN_CATEGORIES: Final = frozenset({"Cc", "Cf", "Co", "Cs", "Cn", "Zl", "Zp"})
# 계약의 Default_Ignorable_Code_Point 고정 목록(양 끝 포함). 한글 채움 문자 4개도 여기 들어 있다.
_DEFAULT_IGNORABLE_RANGES: Final[tuple[tuple[int, int], ...]] = (
    (0x00AD, 0x00AD),
    (0x034F, 0x034F),
    (0x061C, 0x061C),
    (0x115F, 0x1160),
    (0x17B4, 0x17B5),
    (0x180B, 0x180F),
    (0x200B, 0x200F),
    (0x202A, 0x202E),
    (0x2060, 0x206F),
    (0x3164, 0x3164),
    (0xFE00, 0xFE0F),
    (0xFEFF, 0xFEFF),
    (0xFFA0, 0xFFA0),
    (0xFFF0, 0xFFF8),
    (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A),
    (0xE0000, 0xE0FFF),
)
_BRAILLE_BLANK: Final = "\u2800"
# 보이는 글자: 일반 범주의 첫 글자가 L, N, P, S.
_VISIBLE_CATEGORY_GROUPS: Final = frozenset("LNPS")

_SPACE_RUN: Final = re.compile(" {2,}")


def clean_nickname(value: str) -> str:
    """정리: ① NFKC ② `Zs`를 모두 U+0020으로 ③ 앞뒤 U+0020 제거 ④ 연속 U+0020을 하나로.

    U+0020만 지운다. 탭·줄바꿈 같은 다른 보이지 않는 글자는 남겨 금지 글자 검사가 막게 한다.
    """
    value = unicodedata.normalize("NFKC", value)
    value = "".join(" " if unicodedata.category(c) == "Zs" else c for c in value)
    return _SPACE_RUN.sub(" ", value.strip(" "))


def _is_noncharacter(c: str) -> bool:
    """U+FDD0~U+FDEF와 모든 평면의 마지막 두 글자(U+xxFFFE, U+xxFFFF)."""
    o = ord(c)
    return 0xFDD0 <= o <= 0xFDEF or o & 0xFFFE == 0xFFFE


def _is_default_ignorable(c: str) -> bool:
    o = ord(c)
    return any(lo <= o <= hi for lo, hi in _DEFAULT_IGNORABLE_RANGES)


def _is_forbidden_nickname_char(c: str) -> bool:
    """금지 글자 한 글자 판정. "키에서 지우는 글자" 3개는 허용한다."""
    if c in _KEY_REMOVED:
        return False
    return (
        unicodedata.category(c) in _FORBIDDEN_CATEGORIES
        or _is_default_ignorable(c)
        or _is_noncharacter(c)
        or c == _BRAILLE_BLANK
    )


def _has_forbidden_nickname_chars(value: str) -> bool:
    return any(_is_forbidden_nickname_char(c) for c in value)


def _has_visible_char(value: str) -> bool:
    """일반 범주가 `L*`·`N*`·`P*`·`S*`인 글자가 하나 이상이면 True."""
    return any(unicodedata.category(c)[0] in _VISIBLE_CATEGORY_GROUPS for c in value)


def nickname_key_of(nickname: str) -> str:
    """비교 키: 정리한 값에 `str.lower()`, 그다음 "키에서 지우는 글자"와 U+0020을 모두 지운 값."""
    return "".join(c for c in nickname.lower() if c not in _KEY_DROPPED)


def _format_problem(nickname: str) -> str | None:
    """정리한 값이 글자 규칙(막는 이름 빼고)을 어기는 이유. 통과하면 None.

    이유는 고정된 짧은 말이고 닉네임 글자를 담지 않는다(로그에 남지 않게).
    """
    if not 1 <= len(nickname) <= _NICKNAME_MAX:
        return "length"
    if _has_forbidden_nickname_chars(nickname):
        return "forbidden_char"
    if not _has_visible_char(nickname):
        return "no_visible_char"
    if not nickname_key_of(nickname):
        return "empty_key"
    return None


def nickname_lookup_key(raw: str) -> str | None:
    """조회 키: `clean_nickname(raw)`가 글자 규칙을 통과하면 그 값의 비교 키, 아니면 None.

    막는 이름은 보지 않는다. DB에 접근하지 않고 예외를 올리지 않는다.
    """
    cleaned = clean_nickname(raw)
    if _format_problem(cleaned) is not None:
        return None
    return nickname_key_of(cleaned)
