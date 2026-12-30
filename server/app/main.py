"""FastAPI 앱.

`create_app(sms_sender=..., clock=..., invite_code_factory=..., kakao_client=...)`이 앱을 만들고,
`app`은 기본값으로 만든 앱이다. lifespan에서 DB 엔진(`DATABASE_URL`, `DatabaseSettings()`)과
`load_phone_crypto(Settings())`를 준비한다. 엔진은 만들기만 하고 접속은 요청 시점에 시도한다.
둘 중 하나라도 준비되지 않으면 `/auth/*`, `/seasons*`, `/invites/*`, `/me/*`, `/answers/*`는
모두 503이고 `/health`는 200이다. 잠금 대기·문장·빈 연결 대기 시간 초과도 DB 오류라 503이다.

문자 발송기(#47): `sms_sender`를 주면 그것을 쓴다. 주지 않으면 lifespan에서(시작할 때마다)
`SMS_SENDER`를 한 번 읽는다. `console`(앞뒤 ASCII 공백류 제거, ASCII 대소문자 무시)이면
`ConsoleSender()`, `solapi`이고 `SOLAPI_*` 세 값이 맞으면 `SolapiSender`(#64, INFO 한 줄), 그 밖이면
발송기 없음이다(WARNING 한 줄, 값 없이). 그때 `POST /auth/otp/request`와
`POST /me/delete/otp`는 503이다.

카카오(#30): `kakao_client`를 주면 그것을 쓴다. 주지 않으면 lifespan에서(시작할 때마다) `KAKAO_*` 세
값을 읽는다(`_kakao_client_from_env`). 셋 다 없으면 카카오 꺼짐(기록 없음), 일부만 맞으면 꺼짐 +
WARNING 한 줄(문제 있는 이름만), 셋 다 맞으면 `KakaoApi` + INFO `Kakao login: on`. 꺼짐이면 카카오
엔드포인트(`/auth/kakao/*`, `/me/delete/kakao`)는 모든 검사보다 먼저 503이다.

전역 오류 처리(#47): 잡히지 않은 예외는 `_CatchAll`이 `503 {"error": "unavailable"}`으로 바꾸고
`log_failure`로 한 줄 남긴다. 예외를 ASGI 서버로 다시 올리지 않는다. Starlette의
`exception_handler(Exception)`는 `ServerErrorMiddleware`가 응답 뒤 예외를 다시 올리므로 쓰지 않는다.

웹(#80): `create_app()`이 불릴 때 `WEB_ORIGINS`를 한 번 읽어 `app.state.web_origins`(CSRF,
`app.features.auth`의 웹 세션)와 `_WebHeaders`(CORS, 캐시 금지)에 같은 집합을 준다.
같은 때 `ORIGIN_SECRET`을 한 번 읽어 `_OriginGuard`(기본 주소 직접 접근 막기)를 건다.
`_OriginGuard`는 `_RequestIds` 바로 안쪽이다: 막힌 `404`에도 `X-Request-Id`가 붙고(auth.md
"기본 주소 직접 접근 막기"), 그 밖의 모든 처리(요청 로그, CORS, 라우터)보다 먼저 막는다.

클라이언트 보고(#80, contracts/client-reports.md): `POST /client-reports`는 DB 없이 동작하고 언제나
`204`다. 라우터 lifespan이 앱 lifespan 안쪽에 합쳐져 앱마다 메모리 상태(IP 키 창, 버린 수)를
만들고 끝날 때 남은 버린 수를 남긴다. 시계는 `app.state.clock`으로 넘긴다.

로그(#80, contracts/events-and-logs.md): `create_app()`은 먼저 `configure_logging()`을 부르고
`K_REVISION`을 한 번 읽는다(서버 빌드 id). `_RequestIds`(가장 바깥)가 모든 HTTP 응답에
`X-Request-Id`를 붙이고 요청 컨텍스트(요청 id, 빌드 id)를 컨텍스트 변수에 둔다. 레코드 공장이
그 컨텍스트를 레코드 속성 `_retro_context`로 붙여 `app.logs.format_record`가 읽는다.
`_RequestLog`(`_OriginGuard` 안쪽)가 요청 로그 줄을 남긴다(막힌 요청은 남지 않는다).

요청 본문 크기 상한(#573): `_BodyLimit`가 `_CatchAll` 바로 안쪽에서 모든 HTTP 요청의 본문을
131072바이트로 막는다(`413 {"error": "body_too_large"}`). 바깥의 `_OriginGuard`·사전 요청 응답이
먼저 끝낸 요청은 본문을 보지 않는다. `Content-Length`가 상한을 넘으면 읽지 않고, 그 밖은
엔드포인트 전에 읽으면서 센다. `POST /client-reports`는 자기 상한(16384)을 따라 제외한다.
413도 `_WebHeaders`·`_RequestLog`를 지난다.

실패 응답과 로그에는 접속 문자열이나 예외 메시지를 넣지 않는다 (예외 종류 이름만).

OpenAPI(#86): 라우터가 엔드포인트마다 성공 모델과 오류 상태 코드를 적는다.
엔드포인트는 모든 분기에서 `Response`를 직접 돌려주므로 FastAPI는 `response_model`로
응답을 거르거나 바꾸지 않는다(문서에만 쓴다). `_Api.openapi`가 공통 오류 본문 `Error`
(`{"error": str}`)를 한 번 넣고, 내용이 없는 4xx·5xx 응답에 그 스키마와 헤더
(401 `WWW-Authenticate`, 429 `Retry-After`)를 단다. 경로 파라미터가 모두 `str`이라
실제로 나지 않는 FastAPI 자동 `422`는 지운다.
"""

from __future__ import annotations

import asyncio
import contextvars
import hmac
import logging
import os
import re
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any, Final, Literal

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import ConfigDict, Field, ValidationError, create_model
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import DatabaseSettings, Settings
from app.core.http import log_failure, unavailable
from app.db.session import create_engine, create_sessionmaker
from app.features.accounts import (
    AccountDeps,
    delete_router,
    nickname_router,
    profanity_problem,
    suggestion_words,
)
from app.features.answers import (
    AnswerDeps,
    answers_router,
    diary_router,
    invite_answers_router,
    people_count,
)
from app.features.auth import AuthDeps
from app.features.auth import router as auth_router
from app.features.azits import azits_router
from app.features.client_reports import router as client_reports_router
from app.features.comments import comments_router
from app.features.notices import notices_router
from app.features.seasons import SeasonDeps, invites_router, seasons_router
from app.invite_codes import generate_invite_code
from app.kakao import KakaoApi, KakaoClient
from app.logs import configure_logging
from app.security.keys import PhoneCrypto, load_phone_crypto
from app.sms import ConsoleSender, SmsSender, SolapiSender

logger = logging.getLogger(__name__)

DB_CHECK_TIMEOUT_SECONDS = 5.0

# `SMS_SENDER` 앞뒤에서 지우는 글자(server-foundation).
# 기본 `str.strip()`은 U+00A0 등도 지우므로 쓰지 않는다.
_SMS_SENDER_BLANKS: Final = " \t\n\r"

# `WEB_ORIGINS` 항목 형식(contracts/auth.md "허용 출처"). 앞뒤 공백류는 `SMS_SENDER`와 같다.
# `[a-z0-9]`는 ASCII만이다. `fullmatch`라 끝 줄바꿈도 틀린 항목이다.
_WEB_ORIGIN: Final = re.compile(
    r"https://[a-z0-9.-]+(?::[0-9]{1,5})?|http://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?"
)

# CORS(contracts/auth.md "CORS"). 사전 요청은 이 메서드·헤더(소문자 비교)만 허락한다.
_CORS_METHODS: Final = ("GET", "POST", "PUT", "PATCH", "DELETE")
_CORS_HEADERS: Final = ("Authorization", "Content-Type", "X-Client", "X-Account")
_CORS_HEADERS_LOWER: Final = frozenset(h.lower() for h in _CORS_HEADERS)
_CORS_MAX_AGE: Final = "600"
_PREFLIGHT_VARY: Final = "Origin, Access-Control-Request-Method, Access-Control-Request-Headers"
# 캐시 금지에서 빼는 경로(contracts/auth.md "캐시 금지").
_CACHEABLE_PATHS: Final = frozenset({"/health", "/health/db"})

# 기본 주소 직접 접근 막기(contracts/auth.md, #80 Worker). `[A-Za-z0-9]`는 ASCII만이다.
_ORIGIN_SECRET: Final = re.compile(r"[A-Za-z0-9_-]{32,}")
_ORIGIN_SECRET_HEADER: Final = b"x-origin-secret"
_UNGUARDED_PATH: Final = "/health"
# ASGI WebSocket 거절 응답 확장과, 그것이 없을 때 닫기 코드(정책 위반).
_WS_DENIAL: Final = "websocket.http.response"
_WS_POLICY_VIOLATION: Final = 1008

_HealthState = Literal["ok", "unavailable"]


# 오류 본문. 모든 엔드포인트의 4xx·5xx가 이 모양이다(`/health/db`의 503만 예외, server-foundation).
_Error = create_model(
    "Error",
    __config__=ConfigDict(extra="forbid"),
    error=(str, Field(description="오류 코드. 엔드포인트별 코드는 응답 설명에 있다.")),
)
_ERROR_REF: Final = {"$ref": "#/components/schemas/Error"}
_ERROR_HEADERS: Final[dict[str, dict[str, Any]]] = {
    "401": {
        "WWW-Authenticate": {
            "description": "항상 `Bearer`",
            "schema": {"type": "string", "const": "Bearer"},
        }
    },
    "429": {
        "Retry-After": {
            "description": "제한이 풀릴 때까지 남은 초(올림)",
            "schema": {"type": "integer", "minimum": 1},
        }
    },
}
# 쿠키 출처의 상태 바꾸는 요청은 로그인이 필요한 모든 엔드포인트에서 CSRF `403 forbidden`을 받는다
# (contracts/auth.md "웹 세션", #80). 검사가 `logged_in` 한 곳에 있으므로 문서도 여기서 한 번 단다:
# 401을 적은 상태 변경 메서드에 403 `forbidden`을 더한다(이미 403이 있으면 설명 앞에 붙인다).
_CSRF_METHODS: Final = frozenset({"post", "put", "patch", "delete"})
_FORBIDDEN: Final = "`forbidden`"
# 요청 헤더 `X-Account`가 세션 계정과 다르면 409(#755, `logged_in` 한 곳).
_ACCOUNT_CHANGED: Final = "`account_changed`(요청 헤더 `X-Account`가 세션 계정과 다름)"
# FastAPI가 파라미터 있는 경로에 저절로 붙이는 검증 오류 응답과 그 스키마.
_AUTO_422: Final = "422"
_AUTO_422_SCHEMAS: Final = ("HTTPValidationError", "ValidationError")


def _document_errors(schema: dict[str, Any]) -> dict[str, Any]:
    """FastAPI가 만든 OpenAPI에 공통 오류 본문을 단다. 여러 번 불러도 결과가 같다."""
    components = schema.setdefault("components", {}).setdefault("schemas", {})
    components["Error"] = _Error.model_json_schema()
    for path, operations in schema.get("paths", {}).items():
        for method, operation in operations.items():
            responses: dict[str, Any] = operation.get("responses", {})
            auto = responses.get(_AUTO_422)
            if auto is not None and auto.get("description") == "Validation Error":
                del responses[_AUTO_422]
            if method in _CSRF_METHODS and "401" in responses:
                responses = _document_csrf(operation)
                if not path.startswith("/auth/"):  # `/auth/*`는 `X-Account`를 보지 않는다
                    _document_account_changed(responses)
            for status, response in responses.items():
                if int(status) < 400:
                    continue
                response.setdefault("content", {"application/json": {"schema": dict(_ERROR_REF)}})
                if status in _ERROR_HEADERS:
                    response.setdefault("headers", _ERROR_HEADERS[status])
    for name in _AUTO_422_SCHEMAS:
        components.pop(name, None)
    return schema


def _document_csrf(operation: dict[str, Any]) -> dict[str, Any]:
    """`operation`의 응답에 403 `forbidden`을 더하고 응답 dict를 돌려준다. 여러 번 불러도 같다."""
    responses: dict[str, Any] = operation["responses"]
    forbidden = responses.get("403")
    if forbidden is None:
        responses["403"] = {"description": _FORBIDDEN}
        # 상태 코드 순서를 지킨다(문서·생성 타입이 호출마다 같게).
        responses = dict(sorted(responses.items()))
        operation["responses"] = responses
    elif _FORBIDDEN not in forbidden.get("description", ""):
        forbidden["description"] = f"{_FORBIDDEN}, {forbidden['description']}"
    return responses


def _document_account_changed(responses: dict[str, Any]) -> None:
    """409 `account_changed`를 더한다(이미 409가 있으면 설명 앞에 붙인다). 여러 번 불러도 같다."""
    conflict = responses.get("409")
    if conflict is None:
        responses["409"] = {"description": _ACCOUNT_CHANGED}
        ordered = dict(sorted(responses.items()))
        responses.clear()
        responses.update(ordered)
    elif _ACCOUNT_CHANGED not in conflict.get("description", ""):
        conflict["description"] = f"{_ACCOUNT_CHANGED}, {conflict['description']}"


_API_DOCS_BLANKS: Final = " \t\n\r"


def _api_docs_open_from_env() -> bool:
    """`API_DOCS`가 정확히 `on`일 때만 참(contracts/auth.md "API 문서 주소")."""
    return os.environ.get("API_DOCS", "").strip(_API_DOCS_BLANKS) == "on"


class _Api(FastAPI):
    def openapi(self) -> dict[str, Any]:
        return _document_errors(super().openapi())


# `SOLAPI_*` 규칙(server-foundation, #64). `SolapiSender` 생성자도 같은 규칙으로 검사한다.
# 문제 있는 변수 이름을 모두 WARNING에 적으려고 여기서 값마다 따로 검사한다(app.sms의 `_` 이름은
# 모듈 밖에서 쓰지 않는다, backend.md 2절). 두 구현이 같은지는 단위 테스트가 hypothesis로 맞춰 본다.
_SOLAPI_CREDENTIAL: Final = re.compile(r"[A-Za-z0-9]{1,128}")
_SOLAPI_SENDER_NUMBER: Final = re.compile(r"[0-9]{8,12}")


# 서버 빌드 id(contracts/events-and-logs.md "실행 환경"). `[A-Za-z0-9]`는 ASCII만이다.
_SERVER_BUILD: Final = re.compile(r"[A-Za-z0-9._-]{1,63}")
_UNKNOWN_BUILD: Final = "unknown"
_REQUEST_ID_HEADER: Final = "X-Request-Id"
_requests_logger = logging.getLogger("app.requests")
# `app.logs.format_record`가 읽는 레코드 속성 이름(그 모듈의 `_LINE_ATTR`, `_CONTEXT_ATTR`와 같다).
# 새 공개 이름을 만들지 않으려고 import하지 않고 같은 값을 둔다. 같은지는 단위 테스트
# (`tests/unit/test_logs_internals.py`)가 본다.
_LINE_ATTR: Final = "_retro_line"
_CONTEXT_ATTR: Final = "_retro_context"


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _database_settings_from_env() -> DatabaseSettings | None:
    """`DatabaseSettings()`. 틀린 값이 몇 개든 WARNING 한 줄(환경 변수 이름만, 값 없이)과 None."""
    failure: str | None = None
    try:
        return DatabaseSettings()
    except ValidationError as exc:
        fields = sorted(
            {str(err["loc"][0]) for err in exc.errors(include_input=False) if err["loc"]}
        )
        failure = ", ".join(f"DB_{field.upper()}" for field in fields) or type(exc).__name__
    except Exception as exc:  # 예상 밖의 오류도 내용 없이 종류만
        failure = type(exc).__name__
    # except 밖에서 남겨 원래 오류(입력값 포함)를 로그에 연결하지 않는다.
    logger.warning("database settings are invalid (%s); database features are unavailable", failure)
    return None


def _engine_from_env() -> AsyncEngine | None:
    url = os.environ.get("DATABASE_URL")
    if not url:
        logger.warning("DATABASE_URL is not set; database features are unavailable")
        return None
    settings = _database_settings_from_env()
    if settings is None:
        return None
    try:
        return create_engine(url, settings)
    except Exception as exc:  # 잘못된 URL이어도 앱은 뜬다
        logger.warning("invalid DATABASE_URL (%s)", type(exc).__name__)
        return None


def _phone_crypto_from_env() -> PhoneCrypto | None:
    failure: str | None = None
    try:
        return load_phone_crypto(Settings())
    except Exception as exc:  # 설정 검증 오류, 키셋 오류: 내용은 남기지 않는다
        failure = type(exc).__name__
    logger.warning("phone crypto is not ready (%s); auth is unavailable", failure)
    return None


def _solapi_value_ok(name: str, value: str | None) -> bool:
    if value is None:
        return False
    core = value.strip(_SMS_SENDER_BLANKS)
    if name == "SOLAPI_SENDER_NUMBER":
        # 공백류를 지운 **다음** 하이픈을 지운다(de14598).
        return _SOLAPI_SENDER_NUMBER.fullmatch(core.replace("-", "")) is not None
    return _SOLAPI_CREDENTIAL.fullmatch(core) is not None


def _solapi_sender_from_env() -> SmsSender | None:
    """`SOLAPI_*` 세 값으로 `SolapiSender`. 하나라도 없거나 틀리면 WARNING 한 줄(이름만)과 None."""
    names = ("SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER_NUMBER")
    values = {name: os.environ.get(name) for name in names}
    bad = [name for name in names if not _solapi_value_ok(name, values[name])]
    if bad:
        logger.warning(
            "SMS sender SOLAPI is not ready (%s missing or invalid); SMS endpoints are unavailable",
            ", ".join(bad),
        )
        return None
    key, secret, number = (str(values[name]) for name in names)
    failed = False
    try:
        sender = SolapiSender(key, secret, number)
    except ValueError:  # 위 검사와 생성자 규칙이 어긋난 경우(버그). 앱은 뜨고 발송기 없음
        failed = True
    if failed:
        logger.error("SMS sender SOLAPI rejected the settings; SMS endpoints are unavailable")
        return None
    logger.info("SMS sender: solapi")
    return sender


def _sms_sender_from_env() -> SmsSender | None:
    """`SMS_SENDER`로 기본 발송기를 고른다. 모르는 값이면 None(발송기 없음). 값은 남기지 않는다."""
    value = os.environ.get("SMS_SENDER", "").strip(_SMS_SENDER_BLANKS)
    # ASCII만 비교한다. casefold()는 U+017F를 s로 바꾼다. 전각 글자는 ASCII가 아니라 모르는 값.
    name = value.lower() if value.isascii() else ""
    if name == "console":
        return ConsoleSender()
    if name == "solapi":
        return _solapi_sender_from_env()
    logger.warning("SMS_SENDER is missing or unknown; SMS endpoints are unavailable")
    return None


# `KAKAO_*`(#30, server-foundation "실행 환경", contracts/auth.md "실행 환경").
_KAKAO_ENV: Final = ("KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_REDIRECT_URI")
# 한 값만 검사할 때 나머지 자리에 넣는 맞는 값. 형식 규칙은 `KakaoApi` 생성자 한 곳에만 둔다.
_KAKAO_PLACEHOLDERS: Final = ("placeholder", "placeholder", "http://localhost/placeholder")


def _kakao_value_ok(index: int, value: str) -> bool:
    """`_KAKAO_ENV[index]` 값 하나가 `KakaoApi` 생성자 규칙에 맞는지(공백류는 생성자가 지운다)."""
    args = list(_KAKAO_PLACEHOLDERS)
    args[index] = value
    try:
        KakaoApi(*args)
    except ValueError:
        return False
    return True


def _kakao_client_from_env() -> KakaoClient | None:
    """`KAKAO_*` 세 값으로 `KakaoApi`. 없으면 카카오 꺼짐(None).

    - 셋 다 없음(없음, 빈 값, 공백류뿐): 꺼짐, 기록 없음(로컬·테스트).
    - 하나라도 있는데 문제(없음·틀림)가 있으면: 꺼짐, WARNING 한 줄(문제 있는 이름만, 값 없이).
    - 셋 다 맞으면: `KakaoApi`, INFO `Kakao login: on`(값 없이).
    """
    values = [os.environ.get(name, "").strip(_SMS_SENDER_BLANKS) for name in _KAKAO_ENV]
    if not any(values):
        return None
    bad = [
        name
        for index, (name, value) in enumerate(zip(_KAKAO_ENV, values, strict=True))
        if not value or not _kakao_value_ok(index, value)
    ]
    if bad:
        logger.warning(
            "Kakao login is off (%s missing or invalid); Kakao endpoints are unavailable",
            ", ".join(bad),
        )
        return None
    client = KakaoApi(*values)
    logger.info("Kakao login: on")
    return client


# `/health/db`의 본문. 200은 "ok", 503은 "unavailable"(server-foundation).
_DatabaseHealth = create_model(
    "DatabaseHealth",
    __config__=ConfigDict(extra="forbid"),
    database=(_HealthState, ...),
)


def _web_origins_from_env() -> frozenset[str]:
    """`WEB_ORIGINS`의 허용 출처. 틀린 항목이 하나라도 있으면 빈 집합과 WARNING 한 줄(값 없이).

    없거나 비었거나 공백류뿐이면 빈 집합이고 경고하지 않는다.
    """
    raw = os.environ.get("WEB_ORIGINS", "")
    if raw.strip(_SMS_SENDER_BLANKS) == "":
        return frozenset()
    entries = [entry.strip(_SMS_SENDER_BLANKS) for entry in raw.split(",")]
    if all(_WEB_ORIGIN.fullmatch(entry) for entry in entries):
        return frozenset(entries)
    logger.warning("WEB_ORIGINS is invalid; web origins are disabled")
    return frozenset()


def _origin_secret_from_env() -> tuple[bool, bytes | None]:
    """`ORIGIN_SECRET`: (검사하는가, 비밀값). 막는 쪽이면 (True, None)과 WARNING 한 줄(값 없이)."""
    value = os.environ.get("ORIGIN_SECRET", "").strip(_SMS_SENDER_BLANKS)
    if value == "":
        return False, None
    if _ORIGIN_SECRET.fullmatch(value):
        return True, value.encode("ascii")
    logger.warning("ORIGIN_SECRET is invalid; every request except /health is rejected")
    return True, None


class _OriginGuard:
    """`X-Origin-Secret`이 비밀값과 바이트 그대로 같지 않은 요청을 `404`로 막는 순수 ASGI 미들웨어.

    `_RequestIds` 바로 안쪽(그 밖의 미들웨어보다 바깥)이라 요청 로그·사전 요청·CSRF·준비 확인보다
    먼저이고, 막은 응답에는 `X-Request-Id`만 붙고 요청 로그 줄은 남지 않는다. CORS
    허용 헤더·세션 쿠키가 붙지 않는다. 캐시 금지는 여기서 직접 붙인다. `/health`만 뺀다(HTTP만).
    WebSocket 연결 요청도 같은 규칙이다. 틀리면 연결을 열지 않고 `websocket.http.response`
    확장으로 같은 `404`를 보낸다. 서버에 그 확장이 없으면 `websocket.close`로 닫는다(열지 않음).
    lifespan 등 다른 scope는 그대로 넘긴다.
    `secret`이 None이면 막는 쪽(어떤 값도 맞지 않음). 헤더가 여러 개면 맞지 않는 것으로 본다.
    """

    def __init__(self, app: ASGIApp, secret: bytes | None) -> None:
        self.app = app
        self.secret = secret

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        kind = scope["type"]
        if kind == "http":
            passes = scope["path"] == _UNGUARDED_PATH or self._ok(scope)
        elif kind == "websocket":
            passes = self._ok(scope)  # `/health` 면제는 HTTP에만
        else:  # lifespan 등
            passes = True
        if passes:
            await self.app(scope, receive, send)
            return
        if kind == "websocket" and _WS_DENIAL not in (scope.get("extensions") or {}):
            # 서버가 거절 응답을 못 보내면 열지 않고 닫는다(ASGI: accept 전 close는 서버가 403).
            await send({"type": "websocket.close", "code": _WS_POLICY_VIOLATION})
            return
        # websocket scope면 Starlette가 `websocket.http.response.*`로 바꿔 보낸다(열리지 않음).
        blocked = JSONResponse(
            {"error": "not_found"}, status_code=404, headers={"Cache-Control": "no-store"}
        )
        await blocked(scope, receive, send)

    def _ok(self, scope: Scope) -> bool:
        values = [v for k, v in scope["headers"] if k.lower() == _ORIGIN_SECRET_HEADER]
        if self.secret is None or len(values) != 1:
            return False
        return hmac.compare_digest(values[0], self.secret)


_DOC_PATHS: Final = frozenset({"/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"})


class _ClosedDocs:
    """`API_DOCS`가 `on`이 아닐 때 네 문서 경로에 `404 {"error":"not_found"}`(#670).

    `_WebHeaders` 안쪽이라 no-store·CORS 헤더가 붙고, `_RequestIds`가 `X-Request-Id`를 붙인다.
    `ORIGIN_SECRET` 검사는 더 바깥이라 먼저다. 라우터를 거치지 않으니 요청 로그의 route는 null이다.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"] in _DOC_PATHS:
            await JSONResponse({"error": "not_found"}, status_code=404)(scope, receive, send)
            return
        await self.app(scope, receive, send)


class _WebHeaders:
    """CORS와 캐시 금지 헤더를 붙이는 순수 ASGI 미들웨어(contracts/auth.md "CORS", "캐시 금지").

    Starlette `CORSMiddleware`는 허용되지 않은 출처에도 `Access-Control-Allow-Credentials`를
    붙이므로 쓰지 않는다. `_CatchAll` 바깥에 놓여 404·405·검증 오류·전역 503에도 헤더가 붙는다.

    - 사전 요청(`OPTIONS` + `Access-Control-Request-Method`)은 앱으로 넘기지 않고 여기서 답한다.
      허용 출처이고 메서드·헤더가 목록 안이면 200, 아니면 400(본문 없음, 계약이 정하지 않음).
    - 그 밖의 응답: 허용 출처면 Allow-Origin(그 값), Allow-Credentials, Expose-Headers. 모든
      응답의 `Vary`에 `Origin`(계약보다 넓게 허용됨). `/health`, `/health/db` 밖은
      `Cache-Control: no-store`.

    요청 헤더 값은 로그에 남기지 않는다.
    """

    def __init__(self, app: ASGIApp, origins: frozenset[str]) -> None:
        self.app = app
        self.origins = origins

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_headers = Headers(scope=scope)
        origin = request_headers.get("origin")
        allowed = origin is not None and origin in self.origins
        if scope["method"] == "OPTIONS" and "access-control-request-method" in request_headers:
            await self._preflight(request_headers, origin if allowed else None)(
                scope, receive, send
            )
            return
        no_store = scope["path"] not in _CACHEABLE_PATHS

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                if allowed and origin is not None:
                    headers["Access-Control-Allow-Origin"] = origin
                    headers["Access-Control-Allow-Credentials"] = "true"
                    headers["Access-Control-Expose-Headers"] = "Retry-After, X-Request-Id"
                if "origin" not in _tokens(headers.getlist("vary")):
                    headers.add_vary_header("Origin")
                if no_store:
                    headers["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, receive, send_with_headers)

    def _preflight(self, request_headers: Headers, origin: str | None) -> Response:
        headers = {"Vary": _PREFLIGHT_VARY}
        if origin is None:
            return Response(status_code=400, headers=headers)
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        method = request_headers["access-control-request-method"]
        asked = _tokens(request_headers.getlist("access-control-request-headers"))
        if method not in _CORS_METHODS or not asked <= _CORS_HEADERS_LOWER:
            return Response(status_code=400, headers=headers)
        headers["Access-Control-Allow-Methods"] = ", ".join(_CORS_METHODS)
        headers["Access-Control-Allow-Headers"] = ", ".join(_CORS_HEADERS)
        headers["Access-Control-Max-Age"] = _CORS_MAX_AGE
        return Response(status_code=200, headers=headers)


def _tokens(values: list[str]) -> set[str]:
    """쉼표로 나뉜 헤더 값들(여러 줄)의 소문자 토큰. 빈 토큰은 버린다."""
    return {t.strip().lower() for value in values for t in value.split(",") if t.strip()}


# ---------------------------------------------------------------- 요청 id·요청 로그 (#80)


class _LogContext:
    """레코드 속성 `_retro_context`(app.logs의 약속): 요청 id(요청 밖이면 None)와 서버 빌드 id."""

    __slots__ = ("request_id", "server_build")

    def __init__(self, request_id: str | None, server_build: str) -> None:
        self.request_id = request_id
        self.server_build = server_build


_current: contextvars.ContextVar[_LogContext | None] = contextvars.ContextVar(
    "retro_log_context", default=None
)
# 요청 밖에서 만든 레코드의 컨텍스트. 마지막으로 만든 앱의 빌드 id.
_outside = _LogContext(None, _UNKNOWN_BUILD)


def _server_build_from_env() -> str:
    value = os.environ.get("K_REVISION")
    if value is not None and _SERVER_BUILD.fullmatch(value):
        return value
    return _UNKNOWN_BUILD


def _install_record_factory() -> None:
    """레코드를 만들 때 지금의 요청 컨텍스트를 붙이는 공장. 한 번만 감싼다."""
    previous = logging.getLogRecordFactory()
    if getattr(previous, "_retro_context_factory", False):
        return

    def factory(*args: Any, **kwargs: Any) -> logging.LogRecord:
        record = previous(*args, **kwargs)
        setattr(record, _CONTEXT_ATTR, _current.get() or _outside)
        return record

    factory._retro_context_factory = True  # type: ignore[attr-defined]
    logging.setLogRecordFactory(factory)


class _RequestIds:
    """모든 HTTP 응답에 새 `X-Request-Id`(소문자 16진수 32자)를 하나 붙이는 순수 ASGI 미들웨어.

    가장 바깥이라 `ORIGIN_SECRET` 404, 사전 요청, 없는 경로 404, 405, 전역 503에도 붙는다.
    요청의 `X-Request-Id`는 쓰지 않는다. 요청 처리 동안 `_current`에 컨텍스트를 둔다.
    """

    def __init__(self, app: ASGIApp, server_build: str) -> None:
        self.app = app
        self.server_build = server_build

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = uuid.uuid4().hex

        async def with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                del headers[_REQUEST_ID_HEADER]
                headers.append(_REQUEST_ID_HEADER, request_id)
            await send(message)

        token = _current.set(_LogContext(request_id, self.server_build))
        try:
            await self.app(scope, receive, with_id)
        finally:
            _current.reset(token)


def _is_preflight(scope: Scope, headers: Headers) -> bool:
    return scope["method"] == "OPTIONS" and "access-control-request-method" in headers


class _RequestLog:
    """요청 하나가 끝나면 요청 로그 줄 하나(`log_kind: "request"`)를 남기는 순수 ASGI 미들웨어.

    `_OriginGuard` 안쪽이라 막힌 요청은 남지 않는다. `/health`와 사전 요청도 남기지 않는다.
    경로는 라우트의 경로 틀만(맞는 라우트가 없으면 None). 응답을 시작하지 못한 요청은 남기지 않는다.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        if scope["path"] == _UNGUARDED_PATH or _is_preflight(scope, headers):
            await self.app(scope, receive, send)
            return
        started = time.monotonic_ns()
        status: int | None = None

        async def watch(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = int(message["status"])
            await send(message)

        try:
            await self.app(scope, receive, watch)
        finally:
            if status is not None:
                _log_request(scope, headers, status, started)


_CONVERTER = re.compile(r"\{(\w+):\w+\}")


def _log_request(scope: Scope, headers: Headers, status: int, started: int) -> None:
    route = getattr(scope.get("route"), "path", None)
    if isinstance(route, str):
        # 경로 변환자(`{nickname:path}`, #512)는 틀에서 뺀다. 로그의 route는 늘 `{이름}` 모양이다.
        route = _CONVERTER.sub(r"{\1}", route)
    line = {
        "log_kind": "request",
        "method": str(scope["method"]).upper(),
        "route": route if isinstance(route, str) else None,
        "status": status,
        "duration_ms": max(0, (time.monotonic_ns() - started) // 1_000_000),
        "platform": "web" if headers.get("x-client") == "web" else "other",
    }
    level = logging.WARNING if status >= 500 else logging.INFO
    _requests_logger.log(level, "request", extra={_LINE_ATTR: line})


_MAX_BODY_BYTES: Final = 131072
_CLIENT_REPORTS_PATH: Final = "/client-reports"
_HTTP_BLANKS: Final = b" \t"
_LIMIT_DIGITS: Final = str(_MAX_BODY_BYTES).encode()


def _declared_over_limit(scope: Scope) -> bool:
    """`Content-Length`가 정확히 하나이고 앞뒤 공백·탭을 지운 ASCII 숫자이며 상한보다 큰가."""
    values = [v for k, v in scope["headers"] if k.lower() == b"content-length"]
    if len(values) != 1:
        return False
    digits = values[0].strip(_HTTP_BLANKS)
    if not digits.isdigit():  # bytes.isdigit()는 ASCII 숫자만 본다
        return False
    digits = digits.lstrip(b"0")
    # `int()`를 쓰지 않는다: 아주 긴 수도 자릿수와 사전순으로 비교한다.
    return len(digits) > len(_LIMIT_DIGITS) or (
        len(digits) == len(_LIMIT_DIGITS) and digits > _LIMIT_DIGITS
    )


class _BodyLimit:
    """본문이 131072바이트를 넘으면 `413 {"error": "body_too_large"}`로 막는 순수 ASGI 미들웨어.

    `_CatchAll` 바로 안쪽이라 413에도 CORS·`X-Request-Id`·요청 로그가 붙고, 엔드포인트의 모든 검사
    (인증·CSRF·준비 확인)보다 먼저다. `POST /client-reports`는 자기 상한을 따르므로 건드리지 않는다.
    `Content-Length`가 상한을 넘으면 본문을 읽지 않는다. 그 밖은 `more_body: false`까지 읽으며 센다
    (헤더를 믿지 않는다). 상한을 넘기는 조각이 오면 그 조각을 버리고 더 읽지 않는다. 읽은 메시지는
    같은 순서로 안쪽 앱에 다시 준다. 버퍼는 상한 + 조각 하나를 넘지 않는다.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or (
            scope["method"] == "POST" and scope["path"] == _CLIENT_REPORTS_PATH
        ):
            await self.app(scope, receive, send)
            return
        if _declared_over_limit(scope):
            await self._too_large(scope, receive, send)
            return
        replay: list[Message] = []
        size = 0
        while True:
            message = await receive()
            if message["type"] != "http.request":  # http.disconnect: 모은 것과 함께 넘긴다
                replay.append(message)
                break
            size += len(message.get("body", b""))
            if size > _MAX_BODY_BYTES:
                await self._too_large(scope, receive, send)
                return
            replay.append(message)
            if not message.get("more_body"):
                break
        pending = iter(replay)

        async def replayed() -> Message:
            message = next(pending, None)
            return message if message is not None else await receive()

        await self.app(scope, replayed, send)

    @staticmethod
    async def _too_large(scope: Scope, receive: Receive, send: Send) -> None:
        await JSONResponse({"error": "body_too_large"}, status_code=413)(scope, receive, send)


class _CatchAll:
    """잡히지 않은 예외를 `503 {"error": "unavailable"}`으로 바꾸는 순수 ASGI 미들웨어.

    `ServerErrorMiddleware` 안쪽, `ExceptionMiddleware` 바깥에 놓인다(`add_middleware`). 그래서
    404·405·HTTPException·검증 오류는 안쪽에서 처리되고, 그 밖의 예외만 여기로 온다.
    예외는 다시 올리지 않는다(ASGI 서버가 트레이스백을 남기지 않게).
    응답이 이미 시작됐으면 503을 보낼 수 없으므로 기록만 한다.
    `BaseException`(취소 등)과 http가 아닌 scope(lifespan, websocket)는 건드리지 않는다.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def watch(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        failure: Exception
        try:
            await self.app(scope, receive, watch)
            return
        except Exception as exc:  # 어떤 예외든 같은 503. 종류 이름만 남긴다
            failure = exc
        log_failure("unhandled", failure)
        if not started:
            await unavailable()(scope, receive, send)


def create_app(
    *,
    sms_sender: SmsSender | None = None,
    clock: Callable[[], datetime] | None = None,
    invite_code_factory: Callable[[], str] | None = None,
    kakao_client: KakaoClient | None = None,
) -> FastAPI:
    global _outside
    configure_logging()
    _install_record_factory()
    server_build = _server_build_from_env()
    _outside = _LogContext(None, server_build)
    # 막는 이름 목록(`app/nickname_words.toml`)을 지금 읽는다. 파일이 없거나 틀리면 여기서
    # 예외로 끝나 앱이 시작하지 않는다(answers 계약 "막는 이름"). 읽은 목록은 프로세스에 한 번 둔다.
    suggestion_words()
    now: Callable[[], datetime] = clock if clock is not None else _utc_now
    new_code: Callable[[], str] = (
        invite_code_factory if invite_code_factory is not None else generate_invite_code
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = _engine_from_env()
        crypto = _phone_crypto_from_env()
        # 주입한 발송기가 있으면 환경 변수를 보지 않는다. 없으면 시작할 때마다 새로 읽는다.
        sender = sms_sender if sms_sender is not None else _sms_sender_from_env()
        # 카카오(#30)도 같다: 주입하면 `KAKAO_*`를 보지 않는다. None이면 카카오 꺼짐.
        kakao = kakao_client if kakao_client is not None else _kakao_client_from_env()
        app.state.engine = engine
        app.state.auth = None
        app.state.seasons = None
        app.state.answers = None
        app.state.accounts = None
        if engine is not None and crypto is not None:
            sessionmaker = create_sessionmaker(engine)
            app.state.auth = AuthDeps(sessionmaker, crypto, sender, now, kakao)
            app.state.seasons = SeasonDeps(
                sessionmaker, now, new_code, people_count, profanity_problem
            )
            app.state.answers = AnswerDeps(sessionmaker, now)
            app.state.accounts = AccountDeps(sessionmaker, crypto, sender, now, kakao)
        try:
            yield
        finally:
            app.state.auth = None
            app.state.seasons = None
            app.state.answers = None
            app.state.accounts = None
            app.state.engine = None
            if engine is not None:
                await engine.dispose()

    # `create_app()`이 불릴 때 한 번 읽는다(lifespan이 아니다). CSRF와 CORS가 같은 집합을 쓴다.
    web_origins = _web_origins_from_env()
    guarding, origin_secret = _origin_secret_from_env()
    # 닫히면 docs_url·redoc_url·openapi_url이 None이라 네 경로는 없는 경로 404와 같다.
    # `openapi()`는 이 값과 관계없이 같은 문서를 만든다(웹 타입 생성이 쓴다).
    docs_open = _api_docs_open_from_env()
    app = _Api(
        title="Retrospect API",
        lifespan=lifespan,
        docs_url="/docs" if docs_open else None,
        redoc_url="/redoc" if docs_open else None,
        openapi_url="/openapi.json" if docs_open else None,
    )
    app.state.web_origins = web_origins
    # 클라이언트 보고(#80)가 횟수 창과 분을 이 시계로 판단한다(contracts/client-reports.md).
    app.state.clock = now
    app.add_middleware(_BodyLimit)
    app.add_middleware(_CatchAll)
    if not docs_open:
        app.add_middleware(_ClosedDocs)
    # 나중에 넣은 미들웨어가 바깥이다. 바깥부터: ServerErrorMiddleware → _RequestIds →
    # (_OriginGuard) → _RequestLog → _WebHeaders → (_ClosedDocs) → _CatchAll → _BodyLimit → 라우터.
    app.add_middleware(_WebHeaders, origins=web_origins)
    app.add_middleware(_RequestLog)
    if guarding:
        app.add_middleware(_OriginGuard, secret=origin_secret)
    app.add_middleware(_RequestIds, server_build=server_build)

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get(
        "/health/db",
        response_model=_DatabaseHealth,
        responses={503: {"model": _DatabaseHealth, "description": "DB에 닿지 않음"}},
    )
    async def health_db(request: Request) -> JSONResponse:
        engine: AsyncEngine | None = getattr(request.app.state, "engine", None)
        if engine is not None:
            failure: Exception
            try:
                async with asyncio.timeout(DB_CHECK_TIMEOUT_SECONDS), engine.connect() as conn:
                    await conn.execute(text("SELECT 1"))
            except Exception as exc:  # 어떤 실패든 같은 503. 등급은 예외 종류로(log_failure)
                failure = exc
            else:
                return JSONResponse({"database": "ok"})
            log_failure("database health check", failure)
        return JSONResponse({"database": "unavailable"}, status_code=503)

    app.include_router(auth_router)
    app.include_router(seasons_router)
    app.include_router(invites_router)
    app.include_router(invite_answers_router)
    app.include_router(nickname_router)
    app.include_router(delete_router)
    app.include_router(answers_router)
    app.include_router(diary_router)
    app.include_router(comments_router)
    app.include_router(notices_router)
    app.include_router(azits_router)
    # 마지막에 넣는다: 라우터 lifespan이 시작할 때 모든 경로가 든 OpenAPI 경로 목록을 만든다.
    app.include_router(client_reports_router)
    return app


app = create_app()
