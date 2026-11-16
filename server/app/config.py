"""환경 변수 설정.

키 값은 base64로 받아 디코딩한 bytes로 들고 있는다. 검증 실패 메시지에 키 값을 넣지 않는다.
"""

from __future__ import annotations

import base64
import binascii
from typing import Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PHONE_ENC_KEY_BYTES = 32
PHONE_HASH_KEY_MIN_BYTES = 32


def _decode_b64(value: Any) -> bytes:
    if isinstance(value, bytes):
        value = value.decode("ascii", errors="strict")
    if not isinstance(value, str):
        raise ValueError("must be a base64 string")
    try:
        return base64.b64decode(value.strip(), validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("must be valid base64") from None


class Settings(BaseSettings):
    # 검증 오류에 입력값(키의 base64)을 싣지 않는다. 시작 실패 로그로 키가 새지 않게.
    model_config = SettingsConfigDict(
        case_sensitive=False, extra="ignore", hide_input_in_errors=True
    )

    database_url: str
    phone_enc_key: bytes
    phone_hash_key: bytes

    @field_validator("phone_enc_key", mode="before")
    @classmethod
    def _decode_enc_key(cls, value: Any) -> bytes:
        key = _decode_b64(value)
        if len(key) != PHONE_ENC_KEY_BYTES:
            raise ValueError(f"must decode to exactly {PHONE_ENC_KEY_BYTES} bytes")
        return key

    @field_validator("phone_hash_key", mode="before")
    @classmethod
    def _decode_hash_key(cls, value: Any) -> bytes:
        key = _decode_b64(value)
        if len(key) < PHONE_HASH_KEY_MIN_BYTES:
            raise ValueError(f"must decode to at least {PHONE_HASH_KEY_MIN_BYTES} bytes")
        return key
