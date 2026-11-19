"""환경 변수 설정 (ADR 0006: Tink 키셋, #45: DB 연결 풀·시간 제한).

키셋은 `SecretStr`로 들고 있어 `repr`/`str`에 내용이 나오지 않는다. 키셋 내용의 유효성은
`app.security.keys.load_phone_crypto`가 검사하고, 여기서는 비었는지만 본다.

pydantic의 `hide_input_in_errors`는 `str`/`repr`에서만 입력값을 숨기고 `errors()`의 `input`
에는 그대로 남긴다. 필드가 빠졌을 때(`missing`) `input`은 입력 전체(다른 키셋 포함)다. 그래서
검증 오류를 잡아 `input`을 비운 새 `ValidationError`로 다시 올린다.
"""

from __future__ import annotations

import re
from typing import Annotated, Any, Final

from pydantic import Field, SecretStr, StrictInt, ValidationError, field_validator
from pydantic_core import InitErrorDetails, PydanticCustomError
from pydantic_settings import (
    BaseSettings,
    EnvSettingsSource,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
)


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


# DB 설정 환경 변수에서 앞뒤로 지우는 공백류(U+0020, 탭, LF, CR). 그 밖의 공백은 남아 정수가 아니다.
_ASCII_WS: Final = " \t\n\r"
_DIGITS: Final = re.compile("[0-9]+")
# 앞자리 0을 뗀 길이가 이보다 길면 어떤 범위보다도 크다. 문자열로 남겨 정수 검사에서 거부되게 한다
# (아주 긴 숫자열을 int로 바꾸지 않는다).
_MAX_SIGNIFICANT_DIGITS: Final = 9


def _env_integer(raw: str) -> int | str | None:
    """환경 변수 값 하나의 해석. None = 없음(기본값), int = 그 값, str = 정수가 아님."""
    stripped = raw.strip(_ASCII_WS)
    if not stripped:
        return None
    if _DIGITS.fullmatch(stripped) and len(stripped.lstrip("0")) <= _MAX_SIGNIFICANT_DIGITS:
        return int(stripped)
    return stripped


class _DbEnvSource(EnvSettingsSource):
    """`DB_*` 환경 변수를 계약의 정수 규칙(`server-foundation.md` "실행 환경")으로 미리 바꾼다.

    필드는 strict int라서 여기서 int로 바뀌지 않은 값(문자열)은 모두 `ValidationError`가 된다.
    인자로 직접 넘긴 값은 이 변환을 거치지 않으므로 파이썬 int(bool 제외)만 통과한다.
    """

    def __call__(self) -> dict[str, Any]:
        values: dict[str, Any] = {}
        for name, value in super().__call__().items():
            if not isinstance(value, str):
                values[name] = value
                continue
            parsed = _env_integer(value)
            if parsed is not None:
                values[name] = parsed
        return values


class DatabaseSettings(BaseSettings):
    """DB 연결 풀·시간 제한(`DB_POOL_SIZE` 등). 범위 밖이거나 정수가 아니면 `ValidationError`."""

    model_config = SettingsConfigDict(
        env_prefix="DB_", case_sensitive=False, extra="ignore", hide_input_in_errors=True
    )

    pool_size: Annotated[StrictInt, Field(ge=1, le=50)] = 5
    max_overflow: Annotated[StrictInt, Field(ge=0, le=50)] = 10
    pool_timeout_ms: Annotated[StrictInt, Field(ge=100, le=60000)] = 5000
    lock_timeout_ms: Annotated[StrictInt, Field(ge=100, le=60000)] = 3000
    statement_timeout_ms: Annotated[StrictInt, Field(ge=100, le=300000)] = 10000

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        # 인자와 프로세스 환경 변수만 읽는다(.env 파일·secrets 디렉터리는 읽지 않는다).
        return (init_settings, _DbEnvSource(settings_cls))
