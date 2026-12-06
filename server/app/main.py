"""FastAPI 앱.

`create_app(sms_sender=..., clock=..., invite_code_factory=...)`이 앱을 만들고, `app`은 기본값으로
만든 앱이다. lifespan에서 DB 엔진(`DATABASE_URL`, `DatabaseSettings()`)과
`load_phone_crypto(Settings())`를 준비한다. 엔진은 만들기만 하고 접속은 요청 시점에 시도한다.
둘 중 하나라도 준비되지 않으면 `/auth/*`, `/seasons*`, `/invites/*`, `/me/*`, `/answers/*`는
모두 503이고 `/health`는 200이다. 잠금 대기·문장·빈 연결 대기 시간 초과도 DB 오류라 503이다.

문자 발송기(#47): `sms_sender`를 주면 그것을 쓴다. 주지 않으면 lifespan에서(시작할 때마다)
`SMS_SENDER`를 한 번 읽는다. `console`(앞뒤 ASCII 공백류 제거, ASCII 대소문자 무시)이면
`ConsoleSender()`, `solapi`이고 `SOLAPI_*` 세 값이 맞으면 `SolapiSender`(#64, INFO 한 줄), 그 밖이면
발송기 없음이다(WARNING 한 줄, 값 없이). 그때 `POST /auth/otp/request`와
`POST /me/delete/otp`는 503이다.

전역 오류 처리(#47): 잡히지 않은 예외는 `_CatchAll`이 `503 {"error": "unavailable"}`으로 바꾸고
`log_failure`로 한 줄 남긴다. 예외를 ASGI 서버로 다시 올리지 않는다. Starlette의
`exception_handler(Exception)`는 `ServerErrorMiddleware`가 응답 뒤 예외를 다시 올리므로 쓰지 않는다.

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
import logging
import os
import re
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any, Final, Literal

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import ConfigDict, Field, ValidationError, create_model
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.account_delete import AccountDeleteDeps
from app.api.account_delete import router as account_delete_router
from app.api.answers import AnswerDeps, answers_router, invite_answers_router, me_router
from app.api.auth import AuthDeps
from app.api.auth import router as auth_router
from app.api.common import log_failure, unavailable
from app.api.seasons import SeasonDeps, invites_router, seasons_router
from app.config import DatabaseSettings, Settings
from app.db.session import create_engine, create_sessionmaker
from app.invite_codes import generate_invite_code
from app.security.keys import PhoneCrypto, load_phone_crypto
from app.services.nicknames import suggestion_words
from app.sms import ConsoleSender, SmsSender, SolapiSender

logger = logging.getLogger(__name__)

DB_CHECK_TIMEOUT_SECONDS = 5.0

# `SMS_SENDER` 앞뒤에서 지우는 글자(server-foundation).
# 기본 `str.strip()`은 U+00A0 등도 지우므로 쓰지 않는다.
_SMS_SENDER_BLANKS: Final = " \t\n\r"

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
# FastAPI가 파라미터 있는 경로에 저절로 붙이는 검증 오류 응답과 그 스키마.
_AUTO_422: Final = "422"
_AUTO_422_SCHEMAS: Final = ("HTTPValidationError", "ValidationError")


def _document_errors(schema: dict[str, Any]) -> dict[str, Any]:
    """FastAPI가 만든 OpenAPI에 공통 오류 본문을 단다. 여러 번 불러도 결과가 같다."""
    components = schema.setdefault("components", {}).setdefault("schemas", {})
    components["Error"] = _Error.model_json_schema()
    for operations in schema.get("paths", {}).values():
        for operation in operations.values():
            responses: dict[str, Any] = operation.get("responses", {})
            auto = responses.get(_AUTO_422)
            if auto is not None and auto.get("description") == "Validation Error":
                del responses[_AUTO_422]
            for status, response in responses.items():
                if int(status) < 400:
                    continue
                response.setdefault("content", {"application/json": {"schema": dict(_ERROR_REF)}})
                if status in _ERROR_HEADERS:
                    response.setdefault("headers", _ERROR_HEADERS[status])
    for name in _AUTO_422_SCHEMAS:
        components.pop(name, None)
    return schema


class _Api(FastAPI):
    def openapi(self) -> dict[str, Any]:
        return _document_errors(super().openapi())


# `SOLAPI_*` 규칙(server-foundation, #64). `SolapiSender` 생성자도 같은 규칙으로 검사한다.
# 문제 있는 변수 이름을 모두 WARNING에 적으려고 여기서 값마다 따로 검사한다(app.sms의 `_` 이름은
# 모듈 밖에서 쓰지 않는다, backend.md 2절). 두 구현이 같은지는 단위 테스트가 hypothesis로 맞춰 본다.
_SOLAPI_CREDENTIAL: Final = re.compile(r"[A-Za-z0-9]{1,128}")
_SOLAPI_SENDER_NUMBER: Final = re.compile(r"[0-9]{8,12}")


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


# `/health/db`의 본문. 200은 "ok", 503은 "unavailable"(server-foundation).
_DatabaseHealth = create_model(
    "DatabaseHealth",
    __config__=ConfigDict(extra="forbid"),
    database=(_HealthState, ...),
)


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
) -> FastAPI:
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
        app.state.engine = engine
        app.state.auth = None
        app.state.seasons = None
        app.state.answers = None
        app.state.account_delete = None
        if engine is not None and crypto is not None:
            sessionmaker = create_sessionmaker(engine)
            app.state.auth = AuthDeps(sessionmaker, crypto, sender, now)
            app.state.seasons = SeasonDeps(sessionmaker, now, new_code)
            app.state.answers = AnswerDeps(sessionmaker, now)
            app.state.account_delete = AccountDeleteDeps(sessionmaker, crypto, sender, now)
        try:
            yield
        finally:
            app.state.auth = None
            app.state.seasons = None
            app.state.answers = None
            app.state.account_delete = None
            app.state.engine = None
            if engine is not None:
                await engine.dispose()

    app = _Api(title="Retrospect API", lifespan=lifespan)
    app.add_middleware(_CatchAll)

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
    app.include_router(me_router)
    app.include_router(account_delete_router)
    app.include_router(answers_router)
    return app


app = create_app()
