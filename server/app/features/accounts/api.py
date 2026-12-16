"""accounts 기능의 엔드포인트: 닉네임과 계정 삭제.

`/me/nickname` (docs/architecture/contracts/answers.md "`GET /me/nickname`", "`PUT /me/nickname`"):
로그인이 필요하다. 실패 로그의 what은 `"answer"`다(옮기기 전 이름을 그대로 둔다).

`/me/profile`, `/me/icon`, `/me/icon-candidates`, `/me/nickname-suggestions` (contracts/answers.md
"`GET /me/profile`", "`POST /me/profile`", "`POST /me/icon-candidates`", #76 2a,
"`POST /me/nickname-suggestions`", #76 2b): 로그인이 필요하다.
실패 로그의 what은 `"profile"`, `"icon change"`, `"icon candidates"`, `"nickname suggestions"`다.
문서 모델 `Icon`은 answers 기능의 것(`IconDoc`)을 함께 쓴다.

`/me/delete/preview`, `/me/delete/otp`, `/me/delete`
(docs/architecture/contracts/accounts-delete.md): 모두 로그인이 필요하다
(`app.features.auth.logged_in`). `POST /me/delete`는 계정 행을 `FOR UPDATE`로 잠근 뒤 검사한다:
본문(400 invalid_body) → `code` 형식(400 invalid_code) → 잠금(429) → 인증번호(400 invalid_code)
→ 삭제. 인증번호 확인과 삭제는 한 트랜잭션이고, 어느 단계든 DB 오류면 전부 롤백되고 503이다.

삭제용 인증번호 문자는 커밋 뒤에 보낸다(auth 계약 `POST /auth/otp/request`와 같다).
발송기가 없으면(`AccountDeps.sms_sender`가 None, #47) `POST /me/delete/otp`는
인증 검사를 포함한 모든 검사보다 먼저 503이고 DB에 가지 않는다. 응답과 로그에는
번호 원문·인증번호·세션 토큰·답 본문을 넣지 않는다. 실패 로그에는 예외 종류 이름만 남긴다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
요청 본문은 직접 읽는다(`openapi_extra`로 문서에만).
"""

from __future__ import annotations

import dataclasses
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import Clock
from app.core.http import error, json_object, too_many_requests, unavailable
from app.core.limits import Limited
from app.core.openapi import (
    CLOSED,
    TOO_MANY_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    request_body,
)
from app.features.accounts import service
from app.features.answers import Icon, IconDoc
from app.features.auth import (
    KAKAO_PURPOSE_ACCOUNT_DELETE,
    OTP_TTL,
    RESEND_INTERVAL,
    Rejected,
    call_kakao_login,
    clear_kakao_state_cookie,
    clear_session_cookie,
    kakao_state_ok,
    logged_in,
)
from app.kakao import KakaoClient, KakaoError, KakaoLogin
from app.logs import log_event
from app.security.keys import PhoneCrypto
from app.security.tokens import is_otp_format
from app.sms import SmsSender

_logger = logging.getLogger(__name__)

_WHAT = "account delete"
_WHAT_KAKAO = "kakao account delete"
# 닉네임 실패 로그의 what. 옮기기 전(답 엔드포인트와 같은 파일)의 이름을 그대로 둔다.
_NICKNAME_WHAT = "answer"
_WHAT_PROFILE = "profile"
_WHAT_ICON_CANDIDATES = "icon candidates"
_WHAT_ICON_CHANGE = "icon change"
_WHAT_SUGGESTIONS = "nickname suggestions"

# 닉네임·처음 짓기 오류 코드 → 상태 코드(contracts/answers.md).
_NICKNAME_STATUS: Final = {
    "invalid_body": 400,
    "invalid_nickname": 400,
    "invalid_icon": 400,
    "nickname_taken": 409,
    "nickname_change_unavailable": 409,
    "icon_taken": 409,
    "icon_change_unavailable": 409,
    "profile_exists": 409,
    "profile_required": 409,
}


@dataclass(frozen=True)
class AccountDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.accounts`는
    None이다. `sms_sender`가 None이면 발송기 없음(#47)이다(문자를 보내는 `/me/delete/otp`만 503).
    `kakao`가 None이면 카카오 꺼짐(#30)이다(`/me/delete/kakao`만 503)."""

    sessionmaker: async_sessionmaker[AsyncSession]
    crypto: PhoneCrypto
    sms_sender: SmsSender | None
    clock: Clock
    kakao: KakaoClient | None


nickname_router = APIRouter(prefix="/me")
delete_router = APIRouter(prefix="/me")


# ---------------------------------------------------------------- OpenAPI 문서용 모양

_MyNickname = create_model(
    "MyNickname",
    __config__=CLOSED,
    nickname=(str | None, Field(description="정한 적 없으면 null")),
)
_SavedNickname = create_model(
    "SavedNickname", __config__=CLOSED, nickname=(str, ...), nickname_changeable=(bool, ...)
)
_MyProfile = create_model(
    "MyProfile",
    __config__=CLOSED,
    nickname=(str | None, Field(description="닉네임 짓기 전이면 null(아이콘과 함께)")),
    icon=(IconDoc | None, Field(description="닉네임 짓기 전이면 null(닉네임과 함께)")),
    nickname_changeable=(
        bool,
        Field(description="닉네임 바꾸기를 할 수 있나(닉네임이 있고 변경권 1장 이상)"),
    ),
    icon_changeable=(
        bool,
        Field(description="얼굴 바꾸기를 할 수 있나(닉네임이 있고 변경권 1장 이상)"),
    ),
)
_IconChanged = create_model(
    "IconChanged", __config__=CLOSED, icon=(IconDoc, ...), icon_changeable=(bool, ...)
)
_IconRequest = create_model("IconRequest", icon=(dict[str, int], ...))
_SavedProfile = create_model(
    "SavedProfile", __config__=CLOSED, nickname=(str, ...), icon=(IconDoc, ...)
)
_IconCandidates = create_model(
    "IconCandidates",
    __config__=CLOSED,
    candidates=(list[IconDoc], Field(description="안 쓰인 아이콘 최대 8개")),
)
_NicknameSuggestions = create_model(
    "NicknameSuggestions",
    __config__=CLOSED,
    suggestions=(list[str], Field(description="다른 계정이 쓰지 않는 닉네임 0-3개")),
)
_NicknameRequest = create_model("NicknameRequest", nickname=(str, ...))
_ProfileRequest = create_model("ProfileRequest", nickname=(str, ...), icon=(dict[str, int], ...))
_SeasonItem = create_model(
    "DeleteSeasonItem", __config__=CLOSED, id=(uuid.UUID, ...), title=(str, ...)
)
_DeletePreview = create_model(
    "DeletePreview",
    __config__=CLOSED,
    answer_count=(int, Field(description="내 답 개수(모든 시즌)")),
    seasons_to_delete=(list[_SeasonItem], ...),
    seasons_to_keep=(list[_SeasonItem], ...),
)
_DeleteCodeSent = create_model(
    "DeleteCodeSent",
    __config__=CLOSED,
    expires_in=(int, Field(description="인증번호 유효 시간(초)")),
    resend_after=(int, Field(description="다시 받을 수 있을 때까지(초)")),
)
_DeleteRequest = create_model("DeleteRequest", code=(str, Field(description="ASCII 숫자 6자리")))
_KakaoDeleteRequest = create_model(
    "KakaoDeleteRequest",
    code=(str, Field(description="카카오가 돌려준 인가 코드")),
    state=(str, Field(description="카카오가 돌려준 state")),
)
_WRONG_METHOD_DOC: Final[dict[int | str, dict[str, Any]]] = {
    409: {"description": "`wrong_login_method`"}
}
_FORBIDDEN_DOC: Final[dict[int | str, dict[str, Any]]] = {403: {"description": "`forbidden`"}}


@dataclass(frozen=True)
class _Refused:
    status: int
    code: str


def _deps(request: Request) -> AccountDeps | None:
    deps: AccountDeps | None = getattr(request.app.state, "accounts", None)
    return deps


def _season_items(items: tuple[service.SeasonItem, ...]) -> list[dict[str, Any]]:
    return [{"id": str(s.id), "title": s.title} for s in items]


def _sms_text(code: str) -> str:
    """삭제용 인증번호 문자. 로그인 문자와 구분되게 "계정 삭제"를 넣는다."""
    return f"[Retrospect] 계정 삭제 인증번호 {code}. 요청하지 않았다면 입력하지 마세요."


def _nickname_refused(code: str) -> _Refused:
    return _Refused(_NICKNAME_STATUS[code], code)


# ---------------------------------------------------------------- /me/nickname


@nickname_router.get(
    "/nickname", response_model=_MyNickname, responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC}
)
async def get_nickname(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> str | None:
        return await service.get_nickname(session, user_id)

    result = await logged_in(request, _deps(request), work, _NICKNAME_WHAT)
    if isinstance(result, Response):
        return result
    return JSONResponse({"nickname": result})


@nickname_router.put(
    "/nickname",
    response_model=_SavedNickname,
    responses={
        400: {"description": "`invalid_body`, `invalid_nickname`"},
        **UNAUTHORIZED_DOC,
        409: {
            "description": ("`profile_required`, `nickname_change_unavailable`, `nickname_taken`")
        },
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_NicknameRequest),
)
async def put_nickname(request: Request) -> Response:
    body = await json_object(request)
    nickname = None if body is None else service.parse_nickname(body.get("nickname"))

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[bool, dict[str, Any]] | _Refused:
        # 닉네임 바꾸기 전용(#76 2a): 처음 짓기 전이면 본문보다 먼저 409. 계정 행을 FOR UPDATE로
        # 잠갔으므로 처음 짓기(`POST /me/profile`)와 겹쳐도 이 판단과 쓰기 사이에 바뀌지 않는다.
        # 본문이 맞으면 `set_nickname`이 읽기 한 문장으로 함께 판단한다(쿼리 하나를 아낀다).
        if nickname is None:
            if await service.get_nickname(session, user_id) is None:
                return _nickname_refused("profile_required")
            return _nickname_refused("invalid_body" if body is None else "invalid_nickname")
        saved = await service.set_nickname(session, user_id, nickname, now)
        if isinstance(saved, service.ProfileRequired):
            return _nickname_refused("profile_required")
        if isinstance(saved, service.NicknameTaken):
            return _nickname_refused("nickname_taken")
        if isinstance(saved, str):
            return _nickname_refused(saved)
        return saved.changed, {"nickname": saved.nickname, "nickname_changeable": saved.changeable}

    # 계정 행을 바꾸므로 FOR UPDATE로 잠근다(같은 계정의 답 작성·계정 삭제와 줄 선다).
    result = await logged_in(
        request, _deps(request), work, _NICKNAME_WHAT, account_lock="exclusive"
    )
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(result.status, result.code)
    changed, payload = result
    # 커밋 뒤(contracts/events-and-logs.md "행동 이벤트"). 실제로 바뀐 `200`만 남긴다(같은 글자를
    # 다시 보낸 `200`은 남기지 않는다, #487). `first_time`은 이 요청 전에 닉네임이 null이었는지다.
    # null이면 `set_nickname`이 같은 잠금 안에서 `profile_required`로 거절하므로(#76 2a) `200`이면
    # 언제나 false다. 확인 문장을 더하지 않는다.
    if changed:
        log_event(request, "nickname_set", first_time=False)
    return JSONResponse(payload)


# ---------------------------------------------------------------- /me/profile, /me/icon-candidates


def _icon_body(icon: Icon) -> dict[str, int]:
    """계약 `Icon`: 9개 키와 저장한 값 그대로."""
    return dataclasses.asdict(icon)


def _profile_body(nickname: str | None, icon: Icon | None) -> dict[str, Any]:
    return {"nickname": nickname, "icon": None if icon is None else _icon_body(icon)}


@nickname_router.get(
    "/profile", response_model=_MyProfile, responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC}
)
async def get_profile(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> dict[str, Any]:
        profile = await service.get_profile(session, user_id, now)
        if profile is None:
            return {
                **_profile_body(None, None),
                "nickname_changeable": False,
                "icon_changeable": False,
            }
        return {
            **_profile_body(profile.nickname, profile.icon),
            "nickname_changeable": profile.nickname_changeable,
            "icon_changeable": profile.icon_changeable,
        }

    result = await logged_in(request, _deps(request), work, _WHAT_PROFILE)
    if isinstance(result, Response):
        return result
    return JSONResponse(result)


@nickname_router.post(
    "/profile",
    status_code=201,
    response_model=_SavedProfile,
    responses={
        200: {
            "model": _SavedProfile,
            "description": "이미 같은 닉네임·아이콘으로 지었음(바뀌는 것 없음)",
        },
        400: {"description": "`invalid_body`, `invalid_nickname`, `invalid_icon`"},
        **UNAUTHORIZED_DOC,
        409: {"description": "`profile_exists`, `nickname_taken`, `icon_taken`"},
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_ProfileRequest, icon="Icon"),
)
async def post_profile(request: Request) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[int, dict[str, Any]] | _Refused:
        # 검사 ①~③은 DB가 필요 없다. 인증 뒤에 계약 순서대로 알린다.
        if body is None:
            return _nickname_refused("invalid_body")
        nickname = service.parse_nickname(body.get("nickname"))
        if nickname is None:
            return _nickname_refused("invalid_nickname")
        icon = service.parse_icon(body.get("icon"))
        if icon is None:
            return _nickname_refused("invalid_icon")
        saved = await service.create_profile(session, user_id, nickname, icon, now)
        if isinstance(saved, str):
            return _nickname_refused(saved)
        return (201 if saved.created else 200), _profile_body(saved.nickname, saved.icon)

    # 계정 행을 바꾸므로 FOR UPDATE(같은 계정의 동시 요청은 줄 선다).
    result = await logged_in(request, _deps(request), work, _WHAT_PROFILE, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(result.status, result.code)
    status, payload = result
    # 커밋 뒤(contracts/events-and-logs.md "행동 이벤트"). 처음 지은 `201`만 남긴다. 같은
    # 프로필을 다시 보내 받은 `200`은 바뀐 것이 없으므로 남기지 않는다. `201`이면 이 요청 전에
    # 닉네임이 null이었으므로(`create_profile`이 같은 잠금 안에서 판단) `first_time`은 true다.
    if status == 201:
        log_event(request, "nickname_set", first_time=True)
    return JSONResponse(payload, status_code=status)


@nickname_router.put(
    "/icon",
    response_model=_IconChanged,
    responses={
        400: {"description": "`invalid_body`, `invalid_icon`"},
        **UNAUTHORIZED_DOC,
        409: {"description": "`profile_required`, `icon_change_unavailable`, `icon_taken`"},
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_IconRequest, icon="Icon"),
)
async def put_icon(request: Request) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | _Refused:
        result = await service.change_icon(session, user_id, body, now)
        if isinstance(result, str):
            return _nickname_refused(result)
        return {"icon": _icon_body(result.icon), "icon_changeable": result.changeable}

    # 계정 행을 바꾸므로 FOR UPDATE(같은 계정의 동시 요청·처음 짓기·후보와 줄 선다).
    result = await logged_in(
        request, _deps(request), work, _WHAT_ICON_CHANGE, account_lock="exclusive"
    )
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(result.status, result.code)
    return JSONResponse(result)


@nickname_router.post(
    "/icon-candidates",
    response_model=_IconCandidates,
    responses={
        **UNAUTHORIZED_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
)
async def icon_candidates(request: Request) -> Response:
    # 요청 본문은 보지 않는다.
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> list[Icon] | Limited:
        return await service.icon_candidates(session, user_id, now)

    # FOR UPDATE: 같은 계정의 후보 요청을 줄 세워 요청 제한을 넘는 수락이 없게 한다.
    result = await logged_in(
        request, _deps(request), work, _WHAT_ICON_CANDIDATES, account_lock="exclusive"
    )
    if isinstance(result, Response):
        return result
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    return JSONResponse({"candidates": [_icon_body(c) for c in result]})


@nickname_router.post(
    "/nickname-suggestions",
    response_model=_NicknameSuggestions,
    responses={
        400: {"description": "`invalid_body`, `invalid_nickname`"},
        **UNAUTHORIZED_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_NicknameRequest),
)
async def nickname_suggestions(request: Request) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> list[str] | Limited | _Refused:
        # 검사 ①② 는 DB가 필요 없다. 인증 뒤에 계약 순서대로 알린다.
        if body is None:
            return _nickname_refused("invalid_body")
        nickname = service.parse_nickname(body.get("nickname"))
        if nickname is None:
            return _nickname_refused("invalid_nickname")
        return await service.nickname_suggestions(session, user_id, nickname, now)

    # FOR UPDATE: 같은 계정의 제안 요청을 줄 세워 요청 제한을 넘는 수락이 없게 한다.
    result = await logged_in(
        request, _deps(request), work, _WHAT_SUGGESTIONS, account_lock="exclusive"
    )
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(result.status, result.code)
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    return JSONResponse({"suggestions": result})


# ---------------------------------------------------------------- /me/delete*


@delete_router.get(
    "/delete/preview",
    response_model=_DeletePreview,
    responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC},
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


@delete_router.post(
    "/delete/otp",
    status_code=202,
    response_model=_DeleteCodeSent,
    responses={**UNAUTHORIZED_DOC, **_WRONG_METHOD_DOC, **TOO_MANY_DOC, **UNAVAILABLE_DOC},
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
    ) -> service.DeleteCodeIssued | Limited | service.NoPhone | service.WrongLoginMethod:
        return await service.request_delete_otp(session, crypto, user_id, now)

    result = await logged_in(request, deps, work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.WrongLoginMethod):
        return error(409, "wrong_login_method")
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    if isinstance(result, service.NoPhone):
        _logger.warning("account delete code requested for an account without a phone")
        return unavailable()

    # 커밋한 뒤에 보낸다. DB 오류가 난 요청은 문자를 보내지 않는다.
    failure: str | None = None
    try:
        await sender.send(result.e164, _sms_text(result.code))
    except Exception as exc:  # 발송 실패의 원인은 종류 이름만 남긴다
        failure = type(exc).__name__
    if failure is not None:
        _logger.warning("account delete sms send failed (%s)", failure)
        return unavailable()
    return JSONResponse(
        {
            "expires_in": int(OTP_TTL.total_seconds()),
            "resend_after": int(RESEND_INTERVAL.total_seconds()),
        },
        status_code=202,
    )


@delete_router.post(
    "/delete",
    status_code=204,
    responses={
        400: {"description": "`invalid_body`, `invalid_code`"},
        **UNAUTHORIZED_DOC,
        **_WRONG_METHOD_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_DeleteRequest),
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
        # 1a. 카카오 계정이면 409(본문 검사보다 먼저, #30). 번호도 이 문장으로 읽는다.
        e164 = await service.account_phone_for_delete(session, crypto, user_id)
        if isinstance(e164, service.WrongLoginMethod):
            return _Refused(409, "wrong_login_method")
        if body is None:
            return _Refused(400, "invalid_body")
        code = body.get("code")
        if not (isinstance(code, str) and is_otp_format(code)):
            return _Refused(400, "invalid_code")
        if isinstance(e164, service.NoPhone):
            return e164
        return await service.delete_account(session, crypto, user_id, e164, code, now)

    # 계정 행을 지우므로 FOR UPDATE로 잠근다. 같은 계정의 다른 요청은 끝날 때까지 기다리거나 401.
    result = await logged_in(request, deps, work, _WHAT, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(result.status, result.code)
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    if isinstance(result, Rejected | service.NoPhone):
        return error(400, "invalid_code")
    log_event(request, "account_deleted")  # 커밋 뒤(contracts/accounts-delete.md, #80)
    # 인증 출처와 상관없이 쿠키 지우기를 준다(contracts/accounts-delete.md, auth.md "웹 세션").
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response


# ---------------------------------------------------------------- /me/delete/kakao (#30)


@delete_router.post(
    "/delete/kakao",
    status_code=204,
    responses={
        400: {"description": "`invalid_body`, `invalid_state`, `invalid_code`, `kakao_mismatch`"},
        **_FORBIDDEN_DOC,
        **UNAUTHORIZED_DOC,
        **_WRONG_METHOD_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_KakaoDeleteRequest),
)
async def delete_kakao(request: Request) -> Response:
    """카카오 계정의 다시 확인과 삭제(contracts/accounts-delete.md `POST /me/delete/kakao`).

    준비 안 됨·카카오 꺼짐 503 → CSRF 403(인증 출처와 상관없이) → 그 뒤 모든 응답에 state 쿠키
    지우기.
    """
    deps = _deps(request)
    if deps is None or deps.kakao is None:
        return unavailable()
    kakao = deps.kakao
    # CSRF는 `logged_in(csrf="always")`가 401보다 먼저 본다. 그 403에는 state 쿠키 지우기를 붙이지
    # 않는다.
    response = await _delete_kakao(request, deps, kakao)
    if response.status_code != 403:
        clear_kakao_state_cookie(response)
    return response


async def _delete_kakao(request: Request, deps: AccountDeps, kakao: KakaoClient) -> Response:
    crypto = deps.crypto
    body = await json_object(request)

    # 3-7: 카카오를 부르기 전의 트랜잭션(세션 조회 + 로그인 방법 읽기, SQL 2문장 이하). 잠그지
    # 않는다.
    async def check(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> _Refused | None:
        # None(세션 조회 뒤 그사이 계정이 지워짐)이면 계속 간다. 삭제 트랜잭션이 세션을 다시 보고
        # 401.
        is_kakao = await service.kakao_account_exists(session, user_id)
        if is_kakao is False:
            return _Refused(409, "wrong_login_method")
        if body is None:
            return _Refused(400, "invalid_body")
        if not kakao_state_ok(request, body.get("state"), KAKAO_PURPOSE_ACCOUNT_DELETE):
            return _Refused(400, "invalid_state")
        return None

    checked = await logged_in(request, deps, check, _WHAT_KAKAO, account_lock="none", csrf="always")
    if isinstance(checked, Response):
        return checked
    if isinstance(checked, _Refused):
        return error(checked.status, checked.code)
    if body is None:  # pragma: no cover - 위 check가 400 invalid_body를 냈다
        return error(400, "invalid_body")

    # 7-8: 인가 코드 형식과 카카오 호출(트랜잭션 밖).
    found = await call_kakao_login(kakao, body.get("code"))
    if isinstance(found, Response):
        return found
    confirmed: KakaoLogin = found

    # 9: 삭제 트랜잭션. 세션을 다시 확인하고 계정 행을 FOR UPDATE로 잠근다(`POST /me/delete`와
    # 같다).
    async def erase(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.Deleted | service.KakaoMismatch:
        return await service.delete_kakao_account(session, crypto, user_id, confirmed.user_id)

    result = await logged_in(request, deps, erase, _WHAT_KAKAO, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, service.KakaoMismatch):
        return error(400, "kakao_mismatch")

    # 커밋 뒤, 응답 전에 연결 끊기(대표 결정 12-09 A). 실패해도 204, 다시 시도하지 않는다.
    failure: str | None = None
    try:
        await kakao.unlink(confirmed.access_token)
    except Exception as exc:  # 원인은 종류 이름과 reason만 남긴다
        failure = type(exc).__name__
        if isinstance(exc, KakaoError):
            failure = f"{failure}, {exc.reason}"
    if failure is not None:
        _logger.warning("kakao unlink after account delete failed (%s)", failure)
    log_event(request, "account_deleted")
    # 인증 출처와 상관없이 세션 쿠키 지우기를 준다(state 쿠키 지우기는 호출자가 붙인다).
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response
