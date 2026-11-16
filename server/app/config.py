"""환경 변수 설정 (ADR 0006: Tink 키셋).

키셋은 `SecretStr`로 들고 있어 `repr`/`str`에 내용이 나오지 않는다. 키셋 내용의 유효성은
`app.security.keys.load_phone_crypto`가 검사하고, 여기서는 비었는지만 본다.

pydantic의 `hide_input_in_errors`는 `str`/`repr`에서만 입력값을 숨기고 `errors()`의 `input`
에는 그대로 남긴다. 필드가 빠졌을 때(`missing`) `input`은 입력 전체(다른 키셋 포함)다. 그래서
검증 오류를 잡아 `input`을 비운 새 `ValidationError`로 다시 올린다.
"""

from __future__ import annotations

from typing import Any

from pydantic import SecretStr, ValidationError, field_validator
from pydantic_core import InitErrorDetails, PydanticCustomError
from pydantic_settings import BaseSettings, SettingsConfigDict


def _without_inputs(exc: ValidationError) -> ValidationError:
    """`exc`와 같은 위치·종류·메시지를 갖되 입력값을 하나도 싣지 않은 ValidationError."""
    details: list[InitErrorDetails] = [
        {
            # 메시지는 이미 만들어진 문자열이다. context를 주지 않으므로 템플릿으로 다시
            # 해석되지 않는다(중괄호가 그대로 남는다).
            "type": PydanticCustomError(err["type"], err["msg"]),
            "loc": err["loc"],
            "input": None,
        }
        for err in exc.errors(include_url=False, include_context=False, include_input=False)
    ]
    return ValidationError.from_exception_data(exc.title, details, hide_input=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        case_sensitive=False, extra="ignore", hide_input_in_errors=True
    )

    database_url: str
    phone_aead_keyset: SecretStr
    phone_mac_keyset: SecretStr
    kms_kek_uri: str | None = None

    def __init__(self, **values: Any) -> None:
        redacted: ValidationError | None = None
        try:
            super().__init__(**values)
        except ValidationError as exc:
            redacted = _without_inputs(exc)
        # except 블록 밖에서 올려 원래 오류(입력값 포함)가 __context__로 따라가지 않게 한다.
        if redacted is not None:
            raise redacted

    @field_validator("phone_aead_keyset", "phone_mac_keyset")
    @classmethod
    def _not_blank(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip():
            raise ValueError("must not be empty or whitespace only")
        return value

    @field_validator("kms_kek_uri")
    @classmethod
    def _blank_uri_is_absent(cls, value: str | None) -> str | None:
        """빈 문자열·공백뿐이면 None(없음). 값이 있으면 앞뒤 공백을 뗀다."""
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None
