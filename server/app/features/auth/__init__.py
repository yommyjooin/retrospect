"""auth 기능: 문자 인증번호 로그인과 세션 (contracts/auth.md).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더").
"""

from app.features.auth.api import AuthDeps, logged_in, router
from app.features.auth.service import (
    OTP_TTL,
    RESEND_INTERVAL,
    Accepted,
    Issued,
    Rejected,
    check_code,
    request_otp,
)
from app.features.auth.web_session import clear_session_cookie

__all__ = [
    "OTP_TTL",
    "RESEND_INTERVAL",
    "Accepted",
    "AuthDeps",
    "Issued",
    "Rejected",
    "check_code",
    "clear_session_cookie",
    "logged_in",
    "request_otp",
    "router",
]
