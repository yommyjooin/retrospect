"""`/auth/*` 엔드포인트 (docs/architecture/contracts/auth.md).

검사 순서: 준비 안 됨(503) → CSRF(403, 웹 요청인 `/otp/*`와 쿠키 출처의 로그아웃) →
본문/`phone`(400 invalid_phone) → `code`(400 invalid_code) 또는 Authorization 헤더·세션 쿠키(401)
→ DB. 웹 세션(쿠키 발급·지우기, 인증 출처)은 `app.api.web_session`(contracts/auth.md "웹 세션").
DB를 거치는 단계의 어떤 오류든 503이고 문자를 보내지 않는다.

`POST /otp/request`는 발송기가 없으면(`AuthDeps.sms_sender`가 None, #47) 모든 검사보다 먼저 503이고
DB에 가지 않는다.

로그에는 예외 종류 이름만 남긴다. 번호 원문·인증번호·토큰은 넣지 않는다. 시계·트랜잭션 실패는
`log_failure`(등급은 예외 종류로), 문자 발송 실패는 언제나 WARNING이다.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.common import log_failure
from app.api.web_session import (
    clear_session_cookie,
    csrf_ok,
    is_web_request,
    session_gate,
    set_session_cookie,
)
from app.logs import log_event
from app.security.keys import PhoneCrypto
from app.security.phone import normalize_phone
from app.security.tokens import is_otp_format
from app.services import auth as service
from app.sms import SmsSender

logger = logging.getLogger(__name__)

Clock = Callable[[], datetime]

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


def _error(status: int, code: str, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"error": code}, status_code=status, headers=headers)


def _unavailable() -> JSONResponse:
    return _error(503, "unavailable")


def _too_many(limited: service.Limited) -> JSONResponse:
    return _error(429, "too_many_requests", {"Retry-After": str(limited.retry_after)})


def _forbidden() -> JSONResponse:
    return _error(403, "forbidden")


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


def _bearer_token(header: str) -> str | None:
    match = _BEARER.fullmatch(header)
    return match.group(1) if match else None


async def _in_transaction[T](
    deps: AuthDeps, work: Callable[[AsyncSession, datetime], Awaitable[T]]
) -> T:
    """`work`를 한 트랜잭션에서 실행하고 커밋한다. 어떤 실패든 `_Unavailable`."""
    failure: Exception
    try:
        now = service.require_aware(deps.clock())
        async with deps.sessionmaker.begin() as session:
            return await work(session, now)
    except Exception as exc:  # 시계 오류, naive 값, DB 접속 실패, SQL 오류, 커밋 실패는 모두 503
        failure = exc
    # except 밖에서 올려 원래 예외(SQL과 파라미터가 실려 있다)를 연결하지 않는다.
    log_failure("auth", failure)
    raise _Unavailable


def _sms_text(code: str) -> str:
    return f"[Retrospect] 인증번호 {code}. 3분 안에 입력해 주세요."


@router.post("/otp/request")
async def otp_request(request: Request) -> Response:
    deps = _deps(request)
    # 발송기 없음은 준비 실패와 같다: 본문 검사(400)·간격·횟수·잠금(429)보다 먼저, DB에 가지 않는다.
    if deps is None or deps.sms_sender is None:
        return _unavailable()
    if is_web_request(request) and not csrf_ok(request):
        return _forbidden()
    sender = deps.sms_sender
    body = await _json_object(request)
    e164 = None if body is None else _phone(body)
    if e164 is None:
        return _error(400, "invalid_phone")

    async def work(session: AsyncSession, now: datetime) -> service.Issued | service.Limited:
        return await service.request_otp(session, deps.crypto, e164, now)

    try:
        result = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if isinstance(result, service.Limited):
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
    log_event(request, "otp_requested")
    return JSONResponse(
        {
            "expires_in": int(service.OTP_TTL.total_seconds()),
            "resend_after": int(service.RESEND_INTERVAL.total_seconds()),
        },
        status_code=202,
    )


@router.post("/otp/verify")
async def otp_verify(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    web = is_web_request(request)
    if web and not csrf_ok(request):
        return _forbidden()
    body = await _json_object(request)
    e164 = None if body is None else _phone(body)
    if body is None or e164 is None:
        return _error(400, "invalid_phone")
    code = body.get("code")
    if not (isinstance(code, str) and is_otp_format(code)):
        return _error(400, "invalid_code")

    async def work(
        session: AsyncSession, now: datetime
    ) -> service.LoggedIn | service.Limited | service.Rejected:
        return await service.verify_otp(session, deps.crypto, e164, code, now)

    try:
        result = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if isinstance(result, service.Limited):
        return _too_many(result)
    if isinstance(result, service.Rejected):
        return _error(400, "invalid_code")
    shown: dict[str, Any] = {
        "expires_at": result.expires_at.astimezone(UTC).isoformat(),
        "user": {"id": str(result.user_id), "phone": result.phone},
        "is_new_user": result.is_new_user,
    }
    log_event(request, "login_succeeded", is_new_user=result.is_new_user)
    if not web:
        return JSONResponse({"token": result.token, **shown})
    # 웹 요청: 토큰은 본문이 아니라 HttpOnly 세션 쿠키로만 준다.
    response = JSONResponse(shown)
    set_session_cookie(response, result.token)
    return response


@router.get("/me")
async def me(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    gate = session_gate(request, _bearer_token)
    if isinstance(gate, Response):
        return gate
    token = gate.token

    async def work(session: AsyncSession, now: datetime) -> service.CurrentUser | None:
        return await service.current_user(session, deps.crypto, token, now)

    try:
        user = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if user is None:
        return gate.unauthorized()
    return JSONResponse({"user": {"id": str(user.id), "phone": user.phone}})


@router.post("/logout")
async def logout(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    gate = session_gate(request, _bearer_token)
    if isinstance(gate, Response):
        return gate
    token = gate.token

    async def work(session: AsyncSession, now: datetime) -> bool:
        return await service.end_session(session, token, now)

    try:
        ended = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if not ended:
        return gate.unauthorized()
    # 인증 출처와 상관없이 쿠키 지우기를 준다(Bearer 로그아웃이어도).
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response
