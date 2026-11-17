"""인증번호(`otp`)와 세션 토큰(`token`)의 생성·형식·해시 (contracts/auth.md).

원문은 만들어 돌려줄 뿐 저장하지 않는다. DB에는 인증번호는 `PhoneCrypto.otp_tag`,
세션 토큰은 `token_digest`(SHA-256)만 둔다.
"""

from __future__ import annotations

import hashlib
import secrets
from typing import Final

OTP_LENGTH: Final = 6
_OTP_SPACE: Final = 10**OTP_LENGTH
_ASCII_DIGITS: Final = frozenset("0123456789")

# 32바이트 = 256비트 무작위. token_urlsafe는 base64url(패딩 없음)로 43자를 만든다.
TOKEN_BYTES: Final = 32


def new_otp_code() -> str:
    """`000000`부터 `999999`까지 전 범위의 6자리 문자열. 암호학적 난수."""
    return f"{secrets.randbelow(_OTP_SPACE):0{OTP_LENGTH}d}"


def is_otp_format(value: object) -> bool:
    """정확히 ASCII 숫자 6자리 문자열인지. 전각·다른 문자 체계 숫자는 아니다."""
    return (
        isinstance(value, str)
        and len(value) == OTP_LENGTH
        and all(ch in _ASCII_DIGITS for ch in value)
    )


def new_session_token() -> str:
    """URL-safe 세션 토큰. 32바이트 암호학적 난수에서 만든다."""
    return secrets.token_urlsafe(TOKEN_BYTES)


def token_digest(token: str) -> bytes:
    """세션 토큰의 저장·조회용 SHA-256 (32바이트). 토큰은 256비트 무작위라 소금이 필요 없다."""
    return hashlib.sha256(token.encode("utf-8")).digest()
