"""입력 글자 검사 (server-foundation "`app.core.text`"). DB를 쓰지 않는다."""

from __future__ import annotations

import re
import uuid
from typing import Final

# 글 필드에 들어 있으면 안 되는 글자: U+0000과 짝 없는 서로게이트(U+D800-U+DFFF).
# `json.loads`는 이스케이프된 정상 서로게이트 쌍을 코드 포인트 하나로 합치므로, 남은 서로게이트는
# 모두 짝이 없다. UTF-8로 인코딩할 수 없어 DB까지 가면 503이 되므로 여기서 400으로 막는다.
_FORBIDDEN_CHARS: Final = re.compile("[\x00\ud800-\udfff]")


def has_forbidden_chars(value: str) -> bool:
    """U+0000 또는 짝 없는 서로게이트가 있으면 True."""
    return _FORBIDDEN_CHARS.search(value) is not None


def clean_text(raw: object, max_len: int) -> str | None:
    """문자열, 금지 글자 없음, 앞뒤 공백 제거 값이 1자 이상 max_len자 이하면 그 값. 아니면 None."""
    if not isinstance(raw, str) or has_forbidden_chars(raw):
        return None
    value = raw.strip()
    return value if 1 <= len(value) <= max_len else None


def parse_uuid(raw: object) -> uuid.UUID | None:
    """`uuid.UUID(raw)`가 받는 문자열이면 그 UUID. 아니면 None."""
    if not isinstance(raw, str):
        return None
    try:
        return uuid.UUID(raw)
    except ValueError:
        return None
