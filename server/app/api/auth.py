"""`/auth/*` 엔드포인트 (docs/architecture/contracts/auth.md).

검사 순서: 준비 안 됨(503) → 본문/`phone`(400 invalid_phone) → `code`(400 invalid_code) 또는
Authorization 헤더(401) → DB. DB를 거치는 단계의 어떤 오류든 503이고 문자를 보내지 않는다.

`POST /otp/request`는 발송기가 없으면(`AuthDeps.sms_sender`가 None, #47) 모든 검사보다 먼저 503이고
DB에 가지 않는다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
요청 본문은 직접 읽는다(`openapi_extra`로 문서에만).

로그에는 예외 종류 이름만 남긴다. 번호 원문·인증번호·토큰은 넣지 않는다. 시계·트랜잭션 실패는
`log_failure`(등급은 예외 종류로), 문자 발송 실패는 언제나 WARNING이다.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.common import log_failure
from app.core.clock import Clock, require_aware
from app.core.limits import Limited
from app.security.keys import PhoneCrypto
from app.security.phone import normalize_phone
from app.security.tokens import is_otp_format
from app.services import auth as service
from app.sms import SmsSender

logger = logging.getLogger(__name__)

# RFC 7235: 스킴 이름은 대소문자 무관, 스킴과 토큰 사이는 공백 1개 이상. 토큰은 token68 문법.
_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +([A-Za-z0-9\-._~+/]+=*)")


@dataclass(frozen=True)
class AuthDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.auth`는 None이다.

    `sms_sender`가 None이면 발송기 없음(#47)이다. 문자를 보내는 엔드포인트만 503이다.
    """

    sessionmaker: async_sessionmaker[AsyncSession]
    crypto: PhoneCrypto
    sms_sender: SmsSender | None
    clock: Clock


class _Unavailable(Exception):
    """DB를 거치는 처리 중 실패. 응답은 503."""


router = APIRouter(prefix="/auth")

# ---------------------------------------------------------------- OpenAPI 문서용 모양

_CLOSED: Final = ConfigDict(extra="forbid")

_PhoneRequest = create_model(
    "PhoneRequest", phone=(str, Field(description="`normalize_phone`이 받는 형식"))
)
_VerifyRequest = create_model(
    "VerifyRequest",
    phone=(str, Field(description="`normalize_phone`이 받는 형식")),
    code=(str, Field(description="ASCII 숫자 6자리")),
)
_LoginCodeSent = create_model(
    "LoginCodeSent",
    __config__=_CLOSED,
    expires_in=(int, Field(description="인증번호 유효 시간(초)")),
    resend_after=(int, Field(description="다시 받을 수 있을 때까지(초)")),
)
_AuthUser = create_model(
    "AuthUser",
    __config__=_CLOSED,
    id=(uuid.UUID, ...),
    phone=(str, Field(description="가린 번호(`mask_phone`)")),
)
_LoginResult = create_model(
    "LoginResult",
    __config__=_CLOSED,
    token=(str, Field(description="세션 토큰")),
    expires_at=(datetime, ...),
    user=(_AuthUser, ...),
    is_new_user=(bool, ...),
)
_CurrentUser = create_model("CurrentUser", __config__=_CLOSED, user=(_AuthUser, ...))


def _body(model: type[BaseModel]) -> dict[str, Any]:
    """요청 본문 문서. 본문은 직접 읽으므로(검사 순서와 오류 코드가 계약대로) 문서에만 적는다."""
    schema = {"content": {"application/json": {"schema": model.model_json_schema()}}}
    return {"requestBody": {"required": True, **schema}}


_UNAVAILABLE: Final[dict[int | str, dict[str, Any]]] = {503: {"description": "`unavailable`"}}
_TOO_MANY: Final[dict[int | str, dict[str, Any]]] = {429: {"description": "`too_many_requests`"}}
_UNAUTHORIZED: Final[dict[int | str, dict[str, Any]]] = {401: {"description": "`unauthorized`"}}


def _error(status: int, code: str, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"error": code}, status_code=status, headers=headers)


def _unavailable() -> JSONResponse:
    return _error(503, "unavailable")


def _too_many(limited: Limited) -> JSONResponse:
    return _error(429, "too_many_requests", {"Retry-After": str(limited.retry_after)})


def _unauthorized() -> JSONResponse:
    return _error(401, "unauthorized", {"WWW-Authenticate": "Bearer"})


def _deps(request: Request) -> AuthDeps | None:
    deps: AuthDeps | None = getattr(request.app.state, "auth", None)
    return deps


async def _json_object(request: Request) -> dict[str, Any] | None:
    raw = await request.body()
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):  # 깨진 JSON, UTF-8 아님, 너무 깊음
        return None
    return data if isinstance(data, dict) else None


def _phone(body: dict[str, Any]) -> str | None:
    raw = body.get("phone")
    if not isinstance(raw, str):
        return None
    try:
        return normalize_phone(raw)
    except ValueError:
        return None


def _bearer_token(request: Request) -> str | None:
    header = request.headers.get("authorization")
    if header is None:
        return None
    match = _BEARER.fullmatch(header)
    return match.group(1) if match else None


async def _in_transaction[T](
    deps: AuthDeps, work: Callable[[AsyncSession, datetime], Awaitable[T]]
) -> T:
    """`work`를 한 트랜잭션에서 실행하고 커밋한다. 어떤 실패든 `_Unavailable`."""
    failure: Exception
    try:
        now = require_aware(deps.clock())
        async with deps.sessionmaker.begin() as session:
            return await work(session, now)
    except Exception as exc:  # 시계 오류, naive 값, DB 접속 실패, SQL 오류, 커밋 실패는 모두 503
        failure = exc
    # except 밖에서 올려 원래 예외(SQL과 파라미터가 실려 있다)를 연결하지 않는다.
    log_failure("auth", failure)
    raise _Unavailable


def _sms_text(code: str) -> str:
    return f"[Retrospect] 인증번호 {code}. 3분 안에 입력해 주세요."


@router.post(
    "/otp/request",
    status_code=202,
    response_model=_LoginCodeSent,
    responses={400: {"description": "`invalid_phone`"}, **_TOO_MANY, **_UNAVAILABLE},
    openapi_extra=_body(_PhoneRequest),
)
async def otp_request(request: Request) -> Response:
    deps = _deps(request)
    # 발송기 없음은 준비 실패와 같다: 본문 검사(400)·간격·횟수·잠금(429)보다 먼저, DB에 가지 않는다.
    if deps is None or deps.sms_sender is None:
        return _unavailable()
    sender = deps.sms_sender
    body = await _json_object(request)
    e164 = None if body is None else _phone(body)
    if e164 is None:
        return _error(400, "invalid_phone")

    async def work(session: AsyncSession, now: datetime) -> service.Issued | Limited:
        return await service.request_otp(session, deps.crypto, e164, now)

    try:
        result = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if isinstance(result, Limited):
        return _too_many(result)

    # 커밋한 뒤에 보낸다. DB 오류가 난 요청은 문자를 보내지 않는다.
    failure: str | None = None
    try:
        await sender.send(e164, _sms_text(result.code))
    except Exception as exc:  # 발송 실패의 원인은 종류 이름만 남긴다
        failure = type(exc).__name__
    if failure is not None:
        logger.warning("sms send failed (%s)", failure)
        return _unavailable()
    return JSONResponse(
        {
            "expires_in": int(service.OTP_TTL.total_seconds()),
            "resend_after": int(service.RESEND_INTERVAL.total_seconds()),
        },
        status_code=202,
    )


@router.post(
    "/otp/verify",
    response_model=_LoginResult,
    responses={
        400: {"description": "`invalid_phone`, `invalid_code`"},
        **_TOO_MANY,
        **_UNAVAILABLE,
    },
    openapi_extra=_body(_VerifyRequest),
)
async def otp_verify(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    body = await _json_object(request)
    e164 = None if body is None else _phone(body)
    if body is None or e164 is None:
        return _error(400, "invalid_phone")
    code = body.get("code")
    if not (isinstance(code, str) and is_otp_format(code)):
        return _error(400, "invalid_code")

    async def work(
        session: AsyncSession, now: datetime
    ) -> service.LoggedIn | Limited | service.Rejected:
        return await service.verify_otp(session, deps.crypto, e164, code, now)

    try:
        result = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if isinstance(result, Limited):
        return _too_many(result)
    if isinstance(result, service.Rejected):
        return _error(400, "invalid_code")
    return JSONResponse(
        {
            "token": result.token,
            "expires_at": result.expires_at.astimezone(UTC).isoformat(),
            "user": {"id": str(result.user_id), "phone": result.phone},
            "is_new_user": result.is_new_user,
        }
    )


@router.get("/me", response_model=_CurrentUser, responses={**_UNAUTHORIZED, **_UNAVAILABLE})
async def me(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    token = _bearer_token(request)
    if token is None:
        return _unauthorized()

    async def work(session: AsyncSession, now: datetime) -> service.CurrentUser | None:
        return await service.current_user(session, deps.crypto, token, now)

    try:
        user = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if user is None:
        return _unauthorized()
    return JSONResponse({"user": {"id": str(user.id), "phone": user.phone}})


@router.post("/logout", status_code=204, responses={**_UNAUTHORIZED, **_UNAVAILABLE})
async def logout(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    token = _bearer_token(request)
    if token is None:
        return _unauthorized()

    async def work(session: AsyncSession, now: datetime) -> bool:
        return await service.end_session(session, token, now)

    try:
        ended = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if not ended:
        return _unauthorized()
    return Response(status_code=204)
