"""휴대폰 번호 정규화, 조회용 해시, 암호화, 마스킹.

번호 원문은 예외 메시지나 로그에 넣지 않는다.

암호문 형식 (v1): ``0x01 || nonce(12) || AES-256-GCM(ciphertext || tag(16))``.
첫 바이트는 형식 버전이고 AAD로도 묶여 있어, 나중에 키·형식을 바꿀 때 구분할 수 있다.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re

import phonenumbers
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ENC_KEY_BYTES = 32
HASH_KEY_MIN_BYTES = 32
_VERSION = b"\x01"
_NONCE_BYTES = 12
_TAG_BYTES = 16
_AAD = b"retrospect:phone:v1"
_MIN_TOKEN = len(_VERSION) + _NONCE_BYTES + _TAG_BYTES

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


def hash_phone(e164: str, key: bytes) -> str:
    """조회·중복 방지용 HMAC-SHA256 (소문자 hex 64자)."""
    if len(key) < HASH_KEY_MIN_BYTES:
        raise ValueError(f"hash key must be at least {HASH_KEY_MIN_BYTES} bytes")
    return hmac.new(key, e164.encode("utf-8"), hashlib.sha256).hexdigest()


def encrypt_phone(e164: str, key: bytes) -> bytes:
    """AES-256-GCM. 호출마다 새 nonce."""
    if len(key) != ENC_KEY_BYTES:
        raise ValueError(f"encryption key must be {ENC_KEY_BYTES} bytes")
    nonce = os.urandom(_NONCE_BYTES)
    sealed = AESGCM(key).encrypt(nonce, e164.encode("utf-8"), _VERSION + _AAD)
    return _VERSION + nonce + sealed


def decrypt_phone(token: bytes, key: bytes) -> str:
    """`encrypt_phone`의 역. 키가 다르거나 토큰이 변조·손상됐으면 ValueError."""
    if len(key) != ENC_KEY_BYTES:
        raise ValueError(f"encryption key must be {ENC_KEY_BYTES} bytes")
    if len(token) < _MIN_TOKEN or token[:1] != _VERSION:
        raise ValueError("malformed phone token")
    nonce = token[1 : 1 + _NONCE_BYTES]
    sealed = token[1 + _NONCE_BYTES :]
    try:
        plain = AESGCM(key).decrypt(nonce, sealed, _VERSION + _AAD)
    except InvalidTag:
        raise ValueError("phone token failed authentication") from None
    try:
        return plain.decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError("malformed phone token") from None


def mask_phone(e164: str) -> str:
    """로그용. 앞 5자 + ``****`` + 끝 4자리."""
    return e164[:5] + "****" + e164[-4:]
