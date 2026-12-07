"""`/auth/*` 엔드포인트 (docs/architecture/contracts/auth.md)와 세션 확인(`logged_in`).

검사 순서: 준비 안 됨(503) → CSRF(403, 웹 요청인 `/otp/*`와 쿠키 출처의 로그아웃) →
본문/`phone`(400 invalid_phone) → `code`(400 invalid_code) 또는 Authorization 헤더·세션 쿠키(401)
→ DB. 웹 세션(쿠키 발급·지우기, 인증 출처, CSRF)은 `app.features.auth.web_session`
(contracts/auth.md "웹 세션", #80). DB를 거치는 단계의 어떤 오류든 503이고 문자를 보내지 않는다.

`POST /otp/request`는 발송기가 없으면(`AuthDeps.sms_sender`가 None, #47) 모든 검사보다 먼저 503이고
DB에 가지 않는다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
요청 본문은 직접 읽는다(`openapi_extra`로 문서에만).

로그에는 예외 종류 이름만 남긴다. 번호 원문·인증번호·토큰은 넣지 않는다. 시계·트랜잭션 실패는
`log_failure`(등급은 예외 종류로), 문자 발송 실패는 언제나 WARNING이다.

`logged_in`은 로그인이 필요한 JSON 엔드포인트(`/seasons*`, `/me/*`, `/invites/{code}/*`,
`/answers/*`)가 쓴다. 인증 순서(contracts/seasons.md "실행 환경", contracts/answers.md "공통"):
준비 안 됨(503) → 쿠키 출처의 상태 변경 요청이면 CSRF(403) → Authorization 형식·세션 쿠키(401) →
시계가 naive면 503 → 세션 조회(DB 오류 503, 모르는·만료된 토큰 401) → 엔드포인트별 검사. 세션
조회와 엔드포인트의 처리는 한 트랜잭션이다. 인증 출처(Bearer 또는 `__Host-session` 쿠키)와 CSRF는
`web_session.session_gate`가 판단한다. 쿠키 출처의 401은 쿠키 지우기를 붙인다.

세션을 찾은 뒤 그 계정 행을 잠근다(기본 `FOR KEY SHARE`, 계정 행을 바꾸거나 지우는 요청은
`FOR UPDATE`). 계정 삭제(accounts 기능)는 계정 행을 `FOR UPDATE`로 잠그므로, 같은 계정의 다른
요청과 겹치면 한쪽이 끝날 때까지 기다린다. 삭제가 먼저 커밋되면 기다리던 요청은 행이 없어
401이다(답 작성·시즌 만들기가 지워진 계정으로 행을 남기거나 503이 되지 않는다). 잠금 순서는
계정 행 → advisory lock → 데이터 행이다. 세션이 없는 로그인 확인(`/auth/otp/verify`)도 번호의
계정 행을 `FOR KEY SHARE`로 먼저 잡고 번호 잠금을 잡아 같은 순서를 지킨다(`verify_otp`, #39).
"""

from __future__ import annotations

import logging
import re
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import Clock
from app.core.http import (
    Deps,
    Unavailable,
    current_time,
    error,
    in_transaction,
    iso,
    json_object,
    too_many_requests,
    unavailable,
)
from app.core.limits import Limited
from app.core.openapi import (
    CLOSED,
    TOO_MANY_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    request_body,
)
from app.features.auth import service
from app.features.auth.service import AccountLock
from app.features.auth.web_session import (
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
from app.sms import SmsSender

_logger = logging.getLogger(__name__)

_WHAT = "auth"

# `/auth/*`의 Authorization. RFC 7235: 스킴 이름은 대소문자 무관, 스킴과 토큰 사이는 공백 1개 이상.
# 토큰은 token68 문법. 형식이 틀리면 DB에 가지 않고 401이다.
_TOKEN68_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +([A-Za-z0-9\-._~+/]+=*)")

# `logged_in`의 Authorization: 스킴 이름이 대소문자 구분 없이 Bearer, 공백 1개 이상, 그 뒤 공백 아닌
# 글자로 시작하는 나머지. `/auth/*`(token68만 받음)보다 넓다. 맞지 않는 토큰은 세션 조회에서 401이
# 된다. 두 정규식은 계약이 따로 정하므로 합치지 않는다.
_SESSION_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +(\S.*)", re.DOTALL)


@dataclass(frozen=True)
class AuthDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.auth`는 None이다.

    `sms_sender`가 None이면 발송기 없음(#47)이다. 문자를 보내는 엔드포인트만 503이다.
    """

    sessionmaker: async_sessionmaker[AsyncSession]
    crypto: PhoneCrypto
    sms_sender: SmsSender | None
    clock: Clock


class _Unauthorized:
    """세션이 없거나 만료됐다. 응답은 401."""


router = APIRouter(prefix="/auth")

# ---------------------------------------------------------------- OpenAPI 문서용 모양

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
    __config__=CLOSED,
    expires_in=(int, Field(description="인증번호 유효 시간(초)")),
    resend_after=(int, Field(description="다시 받을 수 있을 때까지(초)")),
)
_AuthUser = create_model(
    "AuthUser",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    phone=(str, Field(description="가린 번호(`mask_phone`)")),
)
_LoginResult = create_model(
    "LoginResult",
    __config__=CLOSED,
    token=(str, Field(description="세션 토큰")),
    expires_at=(datetime, ...),
    user=(_AuthUser, ...),
    is_new_user=(bool, ...),
)
# 웹 요청(`X-Client: web`)의 로그인 결과: `token` 키가 없고 토큰은 세션 쿠키로만 간다(#80).
_WebLoginResult = create_model(
    "WebLoginResult",
    __config__=CLOSED,
    expires_at=(datetime, ...),
    user=(_AuthUser, ...),
    is_new_user=(bool, ...),
)
_CurrentUser = create_model("CurrentUser", __config__=CLOSED, user=(_AuthUser, ...))
_FORBIDDEN_DOC: Final[dict[int | str, dict[str, Any]]] = {403: {"description": "`forbidden`"}}


def _deps(request: Request) -> AuthDeps | None:
    deps: AuthDeps | None = getattr(request.app.state, "auth", None)
    return deps


def _phone(body: dict[str, Any]) -> str | None:
    raw = body.get("phone")
    if not isinstance(raw, str):
        return None
    try:
        return normalize_phone(raw)
    except ValueError:
        return None


def _forbidden() -> JSONResponse:
    return error(403, "forbidden")


def _bearer_token(header: str) -> str | None:
    match = _TOKEN68_BEARER.fullmatch(header)
    return match.group(1) if match else None


async def _in_transaction[T](
    deps: AuthDeps, work: Callable[[AsyncSession, datetime], Awaitable[T]]
) -> T:
    """시계를 읽고 `work`를 한 트랜잭션에서 실행한다. 어떤 실패든 `Unavailable`.

    시계 오류·naive 값(`current_time`)과 DB 접속 실패·SQL 오류·커밋 실패(`in_transaction`)는 모두
    `log_failure("auth", 예외)` 한 줄을 남긴다. 시계는 세션을 열기 전에 읽는다.
    """
    now = current_time(deps.clock, _WHAT)

    async def run(session: AsyncSession) -> T:
        return await work(session, now)

    return await in_transaction(deps, run, _WHAT)


def _sms_text(code: str) -> str:
    return f"[Retrospect] 인증번호 {code}. 3분 안에 입력해 주세요."


@router.post(
    "/otp/request",
    status_code=202,
    response_model=_LoginCodeSent,
    responses={
        400: {"description": "`invalid_phone`"},
        **_FORBIDDEN_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_PhoneRequest),
)
async def otp_request(request: Request) -> Response:
    deps = _deps(request)
    # 발송기 없음은 준비 실패와 같다: 본문 검사(400)·간격·횟수·잠금(429)보다 먼저, DB에 가지 않는다.
    if deps is None or deps.sms_sender is None:
        return unavailable()
    if is_web_request(request) and not csrf_ok(request):
        return _forbidden()
    sender = deps.sms_sender
    body = await json_object(request)
    e164 = None if body is None else _phone(body)
    if e164 is None:
        return error(400, "invalid_phone")

    async def work(session: AsyncSession, now: datetime) -> service.Issued | Limited:
        return await service.request_otp(session, deps.crypto, e164, now)

    try:
        result = await _in_transaction(deps, work)
    except Unavailable:
        return unavailable()
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)

    # 커밋한 뒤에 보낸다. DB 오류가 난 요청은 문자를 보내지 않는다.
    failure: str | None = None
    try:
        await sender.send(e164, _sms_text(result.code))
    except Exception as exc:  # 발송 실패의 원인은 종류 이름만 남긴다
        failure = type(exc).__name__
    if failure is not None:
        _logger.warning("sms send failed (%s)", failure)
        return unavailable()
    log_event(request, "otp_requested")
    return JSONResponse(
        {
            "expires_in": int(service.OTP_TTL.total_seconds()),
            "resend_after": int(service.RESEND_INTERVAL.total_seconds()),
        },
        status_code=202,
    )


@router.post(
    "/otp/verify",
    response_model=_LoginResult | _WebLoginResult,
    responses={
        400: {"description": "`invalid_phone`, `invalid_code`"},
        **_FORBIDDEN_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_VerifyRequest),
)
async def otp_verify(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    web = is_web_request(request)
    if web and not csrf_ok(request):
        return _forbidden()
    body = await json_object(request)
    e164 = None if body is None else _phone(body)
    if body is None or e164 is None:
        return error(400, "invalid_phone")
    code = body.get("code")
    if not (isinstance(code, str) and is_otp_format(code)):
        return error(400, "invalid_code")

    async def work(
        session: AsyncSession, now: datetime
    ) -> tuple[datetime, service.LoggedIn | Limited | service.Rejected]:
        return now, await service.verify_otp(session, deps.crypto, e164, code, now)

    try:
        issued_at, result = await _in_transaction(deps, work)
    except Unavailable:
        return unavailable()
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    if isinstance(result, service.Rejected):
        return error(400, "invalid_code")
    shown: dict[str, Any] = {
        "expires_at": iso(result.expires_at),
        "user": {"id": str(result.user_id), "phone": result.phone},
        "is_new_user": result.is_new_user,
    }
    log_event(request, "login_succeeded", is_new_user=result.is_new_user)
    if not web:
        return JSONResponse({"token": result.token, **shown})
    # 웹 요청: 토큰은 본문이 아니라 HttpOnly 세션 쿠키로만 준다. Max-Age는 발급 시각부터
    # `expires_at`까지의 초다(계약: 30일 = 2592000).
    response = JSONResponse(shown)
    max_age = int((result.expires_at - issued_at).total_seconds())
    set_session_cookie(response, result.token, max_age)
    return response


@router.get("/me", response_model=_CurrentUser, responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC})
async def me(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    gate = session_gate(request, _bearer_token)
    if isinstance(gate, Response):
        return gate
    token = gate.token

    async def work(session: AsyncSession, now: datetime) -> service.CurrentUser | None:
        return await service.current_user(session, deps.crypto, token, now)

    try:
        user = await _in_transaction(deps, work)
    except Unavailable:
        return unavailable()
    if user is None:
        return gate.unauthorized()
    return JSONResponse({"user": {"id": str(user.id), "phone": user.phone}})


@router.post("/logout", status_code=204, responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC})
async def logout(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    gate = session_gate(request, _bearer_token)
    if isinstance(gate, Response):
        return gate
    token = gate.token

    async def work(session: AsyncSession, now: datetime) -> bool:
        return await service.end_session(session, token, now)

    try:
        ended = await _in_transaction(deps, work)
    except Unavailable:
        return unavailable()
    if not ended:
        return gate.unauthorized()
    # 인증 출처와 상관없이 쿠키 지우기를 준다(Bearer 로그아웃이어도).
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response


# ---------------------------------------------------------------- 로그인이 필요한 엔드포인트


def _session_token(header: str | None) -> str | None:
    if header is None:
        return None
    match = _SESSION_BEARER.fullmatch(header)
    return match.group(1) if match else None


async def logged_in[T](
    request: Request,
    deps: Deps | None,
    work: Callable[[AsyncSession, uuid.UUID, datetime], Awaitable[T]],
    what: str,
    account_lock: AccountLock = "share",
) -> T | Response:
    """준비·헤더·시계를 확인하고, 한 트랜잭션에서 세션 계정을 찾아 잠근 뒤 `work`를 부른다."""
    if deps is None:
        return unavailable()
    gate = session_gate(request, _session_token)
    if isinstance(gate, Response):
        return gate
    token = gate.token
    try:
        now = current_time(deps.clock, what)
    except Unavailable:
        return unavailable()

    async def run(session: AsyncSession) -> T | _Unauthorized:
        user_id = await service.session_user_id(session, token, now)
        if user_id is None or not await service.lock_account(session, user_id, account_lock):
            return _Unauthorized()
        return await work(session, user_id, now)

    try:
        result = await in_transaction(deps, run, what)
    except Unavailable:
        return unavailable()
    if isinstance(result, _Unauthorized):
        return gate.unauthorized()
    return result
