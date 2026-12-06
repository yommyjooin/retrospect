"""`/me/delete/preview`, `/me/delete/otp`, `/me/delete` 엔드포인트
(docs/architecture/contracts/accounts-delete.md).

모두 로그인이 필요하다(`app.features.auth.logged_in`). `POST /me/delete`는 계정 행을 `FOR UPDATE`로
잠근 뒤 검사한다: 본문(400 invalid_body) → `code` 형식(400 invalid_code) → 잠금(429) → 인증번호
(400 invalid_code) → 삭제. 인증번호 확인과 삭제는 한 트랜잭션이고, 어느 단계든 DB 오류면 전부
롤백되고 503이다.

삭제용 인증번호 문자는 커밋 뒤에 보낸다(auth 계약 `POST /auth/otp/request`와 같다).
발송기가 없으면(`AccountDeleteDeps.sms_sender`가 None, #47) `POST /me/delete/otp`는
인증 검사를 포함한 모든 검사보다 먼저 503이고 DB에 가지 않는다. 응답과 로그에는
번호 원문·인증번호·세션 토큰·답 본문을 넣지 않는다. 실패 로그에는 예외 종류 이름만 남긴다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
요청 본문은 직접 읽는다(`openapi_extra`로 문서에만).
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import ConfigDict, Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import Clock
from app.core.http import error, json_object, unavailable
from app.core.limits import Limited
from app.features.auth import OTP_TTL, RESEND_INTERVAL, Rejected, logged_in
from app.security.keys import PhoneCrypto
from app.security.tokens import is_otp_format
from app.services import account_delete as service
from app.sms import SmsSender

logger = logging.getLogger(__name__)

_WHAT = "account delete"


@dataclass(frozen=True)
class AccountDeleteDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.account_delete`는
    None이다. `sms_sender`가 None이면 발송기 없음(#47)이다."""

    sessionmaker: async_sessionmaker[AsyncSession]
    crypto: PhoneCrypto
    sms_sender: SmsSender | None
    clock: Clock


router = APIRouter(prefix="/me")


# ---------------------------------------------------------------- OpenAPI 문서용 모양

_CLOSED: Final = ConfigDict(extra="forbid")

_SeasonItem = create_model(
    "DeleteSeasonItem", __config__=_CLOSED, id=(uuid.UUID, ...), title=(str, ...)
)
_DeletePreview = create_model(
    "DeletePreview",
    __config__=_CLOSED,
    answer_count=(int, Field(description="내 답 개수(모든 시즌)")),
    seasons_to_delete=(list[_SeasonItem], ...),
    seasons_to_keep=(list[_SeasonItem], ...),
)
_DeleteCodeSent = create_model(
    "DeleteCodeSent",
    __config__=_CLOSED,
    expires_in=(int, Field(description="인증번호 유효 시간(초)")),
    resend_after=(int, Field(description="다시 받을 수 있을 때까지(초)")),
)
_DeleteRequest = create_model("DeleteRequest", code=(str, Field(description="ASCII 숫자 6자리")))

_UNAVAILABLE: Final[dict[int | str, dict[str, Any]]] = {503: {"description": "`unavailable`"}}
_UNAUTHORIZED: Final[dict[int | str, dict[str, Any]]] = {401: {"description": "`unauthorized`"}}
_TOO_MANY: Final[dict[int | str, dict[str, Any]]] = {429: {"description": "`too_many_requests`"}}


@dataclass(frozen=True)
class _Refused:
    status: int
    code: str


def _deps(request: Request) -> AccountDeleteDeps | None:
    deps: AccountDeleteDeps | None = getattr(request.app.state, "account_delete", None)
    return deps


def _too_many(limited: Limited) -> JSONResponse:
    return error(429, "too_many_requests", {"Retry-After": str(limited.retry_after)})


def _season_items(items: tuple[service.SeasonItem, ...]) -> list[dict[str, Any]]:
    return [{"id": str(s.id), "title": s.title} for s in items]


def sms_text(code: str) -> str:
    """삭제용 인증번호 문자. 로그인 문자와 구분되게 "계정 삭제"를 넣는다."""
    return f"[Retrospect] 계정 삭제 인증번호 {code}. 요청하지 않았다면 입력하지 마세요."


@router.get(
    "/delete/preview",
    response_model=_DeletePreview,
    responses={**_UNAUTHORIZED, **_UNAVAILABLE},
)
async def preview(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> service.Preview:
        return await service.preview(session, user_id)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    return JSONResponse(
        {
            "answer_count": result.answer_count,
            "seasons_to_delete": _season_items(result.seasons_to_delete),
            "seasons_to_keep": _season_items(result.seasons_to_keep),
        }
    )


@router.post(
    "/delete/otp",
    status_code=202,
    response_model=_DeleteCodeSent,
    responses={**_UNAUTHORIZED, **_TOO_MANY, **_UNAVAILABLE},
)
async def request_code(request: Request) -> Response:
    deps = _deps(request)
    # 발송기 없음은 준비 실패와 같다: 인증(401)·간격·횟수·잠금(429)보다 먼저, DB에 가지 않는다.
    if deps is None or deps.sms_sender is None:
        return unavailable()
    sender = deps.sms_sender
    crypto = deps.crypto

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.DeleteCodeIssued | Limited | service.NoPhone:
        return await service.request_delete_otp(session, crypto, user_id, now)

    result = await logged_in(request, deps, work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, Limited):
        return _too_many(result)
    if isinstance(result, service.NoPhone):
        logger.warning("account delete code requested for an account without a phone")
        return unavailable()

    # 커밋한 뒤에 보낸다. DB 오류가 난 요청은 문자를 보내지 않는다.
    failure: str | None = None
    try:
        await sender.send(result.e164, sms_text(result.code))
    except Exception as exc:  # 발송 실패의 원인은 종류 이름만 남긴다
        failure = type(exc).__name__
    if failure is not None:
        logger.warning("account delete sms send failed (%s)", failure)
        return unavailable()
    return JSONResponse(
        {
            "expires_in": int(OTP_TTL.total_seconds()),
            "resend_after": int(RESEND_INTERVAL.total_seconds()),
        },
        status_code=202,
    )


@router.post(
    "/delete",
    status_code=204,
    responses={
        400: {"description": "`invalid_body`, `invalid_code`"},
        **_UNAUTHORIZED,
        **_TOO_MANY,
        **_UNAVAILABLE,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _DeleteRequest.model_json_schema()}},
        }
    },
)
async def delete(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    crypto = deps.crypto
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.Deleted | Limited | Rejected | service.NoPhone | _Refused:
        if body is None:
            return _Refused(400, "invalid_body")
        code = body.get("code")
        if not (isinstance(code, str) and is_otp_format(code)):
            return _Refused(400, "invalid_code")
        return await service.delete_account(session, crypto, user_id, code, now)

    # 계정 행을 지우므로 FOR UPDATE로 잠근다. 같은 계정의 다른 요청은 끝날 때까지 기다리거나 401.
    result = await logged_in(request, deps, work, _WHAT, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(result.status, result.code)
    if isinstance(result, Limited):
        return _too_many(result)
    if isinstance(result, Rejected | service.NoPhone):
        return error(400, "invalid_code")
    return Response(status_code=204)
