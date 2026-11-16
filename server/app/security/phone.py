"""휴대폰 번호 정규화와 마스킹.

번호 원문은 예외 메시지나 로그에 넣지 않는다. 암호화와 조회 해시는
`app.security.keys.PhoneCrypto`가 맡는다 (ADR 0006).
"""

from __future__ import annotations

import re

import phonenumbers

# 숫자, 공백, 하이픈, 점, 괄호, 맨 앞 '+'만 허용한다. 글자가 섞인 입력은 번호로 보지 않는다.
_ALLOWED = re.compile(r"\+?[0-9 ()\-.]+")


def normalize_phone(raw: str) -> str:
    """한국 휴대폰 번호를 E.164(``+8210...``)로. 아니면 ValueError."""
    candidate = raw.strip()
    if not _ALLOWED.fullmatch(candidate):
        raise ValueError("not a phone number")
    try:
        parsed = phonenumbers.parse(candidate, "KR")
    except phonenumbers.NumberParseException:
        raise ValueError("not a phone number") from None
    if (
        parsed.country_code != 82
        or not phonenumbers.is_valid_number(parsed)
        or phonenumbers.region_code_for_number(parsed) != "KR"
        or phonenumbers.number_type(parsed) != phonenumbers.PhoneNumberType.MOBILE
    ):
        raise ValueError("not a Korean mobile number")
    e164: str = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
    return e164


def mask_phone(e164: str) -> str:
    """로그용. 앞 5자 + ``****`` + 끝 4자리."""
    return e164[:5] + "****" + e164[-4:]
