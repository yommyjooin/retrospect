"""`/me/nickname`, `/me/profile`, `/me/icon-candidates`, `/me/nickname-suggestions`,
`/invites/{code}/summary`,
`/invites/{code}/answers`, `/answers/{answer_id}` 엔드포인트
(docs/architecture/contracts/answers.md).

모두 로그인이 필요하다. 인증은 경로의 다른 검사(초대 코드 형식, `answer_id` 형식, 존재 여부)보다
먼저다(`app.api.common.logged_in`). 형식이 틀린 초대 코드는 세션을 확인한 뒤 시즌을 찾는 SELECT 없이
404다.

`GET /invites/{code}/answers`는 401 → 404 → limit → cursor → question_id 순서로 검사한다.

응답의 답(`AnswerItem`)에는 계정 id, 번호가 없다. 로그에는 예외 종류 이름만 남긴다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
본문·쿼리는 직접 읽는다(`openapi_extra`로 문서에만).
문서 모델에는 기본값·예시를 두지 않는다(공개 전 남의 답 본문이 문서에 들어갈 자리가 없게).
"""

from __future__ import annotations

import dataclasses
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated, Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, WithJsonSchema, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.common import (
    Clock,
    encode_cursor,
    error,
    json_object,
    logged_in,
    not_found,
    read_page,
)
from app.api.seasons import invite_season
from app.invite_codes import normalize_invite_code
from app.services import answering as service
from app.services import nicknames, profiles
from app.services.answers import AnswerView
from app.services.auth import Limited
from app.services.seasons import find_by_invite_code

_WHAT = "answer"
_WHAT_PROFILE = "profile"
_WHAT_ICON_CANDIDATES = "icon candidates"
_WHAT_SUGGESTIONS = "nickname suggestions"

# `GET /invites/{code}/answers` 페이지 크기 (contracts/answers.md).
_PAGE_DEFAULT = 50
_PAGE_MAX = 100

# 계약의 오류 코드 → 상태 코드.
_STATUS: Final = {
    "invalid_body": 400,
    "invalid_nickname": 400,
    "invalid_question": 400,
    "invalid_answer_body": 400,
    "invalid_icon": 400,
    "not_participant": 403,
    "not_found": 404,
    "nickname_taken": 409,
    "nickname_change_too_soon": 409,
    "nickname_required": 409,
    "icon_taken": 409,
    "profile_exists": 409,
    "profile_required": 409,
    "question_closed": 409,
    "question_not_open": 409,
    "already_answered": 409,
    "season_full": 409,
    "answer_locked": 409,
}


# ---------------------------------------------------------------- OpenAPI 문서용 모양

_CLOSED: Final = ConfigDict(extra="forbid")

# 계약 "사람 아이콘"의 `Icon`: 9개 정수 키와 개수(`0 ≤ 값 < 개수`). 문서용 사본이다.
# `profiles`의 부위 표와 같아야 한다(단위 테스트가 대조한다).
_ICON_PARTS: Final[tuple[tuple[str, int], ...]] = (
    ("skin", 5),
    ("hair_style", 4),
    ("hair_color", 8),
    ("headwear", 5),
    ("headwear_color", 8),
    ("accessory", 2),
    ("accessory_color", 8),
    ("outfit_color", 8),
    ("scarf_color", 8),
)
_Icon = create_model(
    "Icon",
    __config__=_CLOSED,
    **{  # type: ignore[call-overload]
        name: (
            Annotated[int, WithJsonSchema({"type": "integer", "minimum": 0, "maximum": count - 1})],
            ...,
        )
        for name, count in _ICON_PARTS
    },
)

_AnswerItem = create_model(
    "AnswerItem",
    __config__=_CLOSED,
    id=(uuid.UUID, ...),
    question_id=(uuid.UUID, ...),
    author_nickname=(str, ...),
    author_icon=(_Icon, Field(description="쓴 계정의 지금 아이콘")),
    created_at=(datetime, ...),
    body=(
        str | None,
        Field(
            description=(
                "볼 수 없는 본문은 null(계약 `AnswerItem`). 공개 전에는 남의 답 행이 오지 않는다"
            )
        ),
    ),
    is_mine=(bool, ...),
)
_AnswerResult = create_model("AnswerResult", __config__=_CLOSED, answer=(_AnswerItem, ...))
_AnswerPage = create_model(
    "AnswerPage",
    __config__=_CLOSED,
    answers=(list[_AnswerItem], ...),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)
_MyNickname = create_model(
    "MyNickname",
    __config__=_CLOSED,
    nickname=(str | None, Field(description="정한 적 없으면 null")),
)
_SavedNickname = create_model("SavedNickname", __config__=_CLOSED, nickname=(str, ...))
_Viewer = create_model(
    "SummaryViewer", __config__=_CLOSED, is_owner=(bool, ...), is_participant=(bool, ...)
)
_QuestionSummary = create_model(
    "QuestionSummary",
    __config__=_CLOSED,
    question_id=(uuid.UUID, ...),
    has_mine=(bool, ...),
)
_Participant = create_model(
    "SummaryParticipant",
    __config__=_CLOSED,
    nickname=(str, ...),
    icon=(_Icon, ...),
    is_me=(bool, ...),
)
_SeasonSummary = create_model(
    "SeasonSummary",
    __config__=_CLOSED,
    questions=(list[_QuestionSummary], ...),
    participants=(list[_Participant], ...),
)
# 시즌 모양은 seasons 라우터가 문서에 올린 `InviteSeason`을 가리킨다(같은 값, seasons 계약).
# `$ref` 하나만 두면 pydantic이 자기 정의에서 찾으려다 실패하므로 `allOf`로 감싼다.
_InviteSeasonRef = Annotated[
    dict[str, Any],
    WithJsonSchema({"allOf": [{"$ref": "#/components/schemas/InviteSeason"}]}),
]
_SummaryResult = create_model(
    "SummaryResult",
    __config__=_CLOSED,
    season=(_InviteSeasonRef, ...),
    viewer=(_Viewer, ...),
    summary=(
        _SeasonSummary | None,
        Field(description="볼 수 있는 계정(참여자·시즌 주인)이 아니면 null"),
    ),
)

_MyProfile = create_model(
    "MyProfile",
    __config__=_CLOSED,
    nickname=(str | None, Field(description="닉네임 짓기 전이면 null(아이콘과 함께)")),
    icon=(_Icon | None, Field(description="닉네임 짓기 전이면 null(닉네임과 함께)")),
    nickname_changeable_at=(
        datetime | None,
        Field(description="센 바꾸기를 지금 할 수 없으면 할 수 있게 되는 시각. 아니면 null"),
    ),
)
_SavedProfile = create_model(
    "SavedProfile", __config__=_CLOSED, nickname=(str, ...), icon=(_Icon, ...)
)
_IconCandidates = create_model(
    "IconCandidates",
    __config__=_CLOSED,
    candidates=(list[_Icon], Field(description="안 쓰인 아이콘 최대 8개")),
)

_NicknameSuggestions = create_model(
    "NicknameSuggestions",
    __config__=_CLOSED,
    suggestions=(list[str], Field(description="다른 계정이 쓰지 않는 닉네임 0-3개")),
)

_NicknameRequest = create_model("NicknameRequest", nickname=(str, ...))
_ProfileRequest = create_model("ProfileRequest", nickname=(str, ...), icon=(dict[str, int], ...))
_NewAnswer = create_model("NewAnswer", question_id=(str, ...), body=(str, ...))
_AnswerEdit = create_model("AnswerEdit", body=(str, Field(description="앞뒤 공백을 지운 1-2000자")))


def _body(model: type[BaseModel], **refs: str) -> dict[str, Any]:
    """요청 본문 문서. 본문은 직접 읽으므로(검사 순서와 오류 코드가 계약대로) 문서에만 적는다.

    `refs`(속성 → 응답 문서의 스키마 이름)의 속성은 그 스키마를 가리키게 바꾼다. 따로 만든 모델
    스키마 안에서는 `components`를 찾지 못하므로 만든 뒤에 바꾼다.
    """
    json_schema = model.model_json_schema()
    for name, target in refs.items():
        json_schema["properties"][name] = {"allOf": [{"$ref": f"#/components/schemas/{target}"}]}
    schema = {"content": {"application/json": {"schema": json_schema}}}
    return {"requestBody": {"required": True, **schema}}


_UNAVAILABLE: Final[dict[int | str, dict[str, Any]]] = {503: {"description": "`unavailable`"}}
_UNAUTHORIZED: Final[dict[int | str, dict[str, Any]]] = {401: {"description": "`unauthorized`"}}
_NOT_FOUND: Final[dict[int | str, dict[str, Any]]] = {404: {"description": "`not_found`"}}
_LOCKED: Final[dict[int | str, dict[str, Any]]] = {409: {"description": "`answer_locked`"}}

# `GET /invites/{code}/answers` 쿼리 문서. 값은 `read_page`·`_question_filter`가 직접 읽는다.
_PAGE_PARAMS: Final[list[dict[str, Any]]] = [
    {
        "name": "question_id",
        "in": "query",
        "required": False,
        "description": "이 시즌의 질문 하나만",
        "schema": {"type": "string", "format": "uuid"},
    },
    {
        "name": "limit",
        "in": "query",
        "required": False,
        "schema": {"type": "integer", "minimum": 1, "maximum": _PAGE_MAX, "default": _PAGE_DEFAULT},
    },
    {
        "name": "cursor",
        "in": "query",
        "required": False,
        "description": "앞 응답의 `next_cursor`",
        "schema": {"type": "string", "minLength": 1, "maxLength": 200},
    },
]


@dataclass(frozen=True)
class AnswerDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.answers`는 None."""

    sessionmaker: async_sessionmaker[AsyncSession]
    clock: Clock


me_router = APIRouter(prefix="/me")
invite_answers_router = APIRouter(prefix="/invites")
answers_router = APIRouter(prefix="/answers")


def _deps(request: Request) -> AnswerDeps | None:
    deps: AnswerDeps | None = getattr(request.app.state, "answers", None)
    return deps


def _refused(refusal: service.Refused) -> JSONResponse:
    return error(_STATUS[refusal.code], refusal.code)


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat()


def _icon_body(icon: profiles.Icon) -> dict[str, int]:
    """계약 `Icon`: 9개 키와 저장한 값 그대로."""
    return dataclasses.asdict(icon)


def answer_item(view: AnswerView) -> dict[str, Any]:
    """계약 `AnswerItem`. 키는 정확히 이것뿐이다."""
    return {
        "id": str(view.id),
        "question_id": str(view.question_id),
        "author_nickname": view.author_nickname,
        "author_icon": _icon_body(view.author_icon),
        "created_at": _iso(view.created_at),
        "body": view.body,
        "is_mine": view.is_mine,
    }


def _invite_code(code: str) -> str | None:
    try:
        return normalize_invite_code(code)
    except ValueError:
        return None


# ---------------------------------------------------------------- /me/nickname


@me_router.get("/nickname", response_model=_MyNickname, responses={**_UNAUTHORIZED, **_UNAVAILABLE})
async def get_nickname(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> str | None:
        return await nicknames.get_nickname(session, user_id)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    return JSONResponse({"nickname": result})


@me_router.put(
    "/nickname",
    response_model=_SavedNickname,
    responses={
        400: {"description": "`invalid_body`, `invalid_nickname`"},
        **_UNAUTHORIZED,
        409: {"description": ("`profile_required`, `nickname_change_too_soon`, `nickname_taken`")},
        **_UNAVAILABLE,
    },
    openapi_extra=_body(_NicknameRequest),
)
async def put_nickname(request: Request) -> Response:
    body = await json_object(request)
    nickname = None if body is None else nicknames.parse_nickname(body.get("nickname"))

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> str | service.Refused:
        # 닉네임 바꾸기 전용(#76 2a): 처음 짓기 전이면 본문보다 먼저 409. 계정 행을 FOR UPDATE로
        # 잠갔으므로 처음 짓기(`POST /me/profile`)와 겹쳐도 이 판단과 쓰기 사이에 바뀌지 않는다.
        # 본문이 맞으면 `set_nickname`이 확인 문장 하나로 함께 판단한다(쿼리 하나를 아낀다).
        if nickname is None:
            if await nicknames.get_nickname(session, user_id) is None:
                return service.Refused("profile_required")
            return service.Refused("invalid_body" if body is None else "invalid_nickname")
        saved = await nicknames.set_nickname(session, user_id, nickname, now)
        if isinstance(saved, nicknames.ProfileRequired):
            return service.Refused("profile_required")
        if isinstance(saved, nicknames.NicknameChangeTooSoon):
            return service.Refused("nickname_change_too_soon")
        if isinstance(saved, nicknames.NicknameTaken):
            return service.Refused("nickname_taken")
        return saved

    # 계정 행을 바꾸므로 FOR UPDATE로 잠근다(같은 계정의 답 작성·계정 삭제와 줄 선다).
    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    return JSONResponse({"nickname": result})


# ---------------------------------------------------------------- /me/profile, /me/icon-candidates


def _profile_body(nickname: str | None, icon: profiles.Icon | None) -> dict[str, Any]:
    return {"nickname": nickname, "icon": None if icon is None else _icon_body(icon)}


@me_router.get("/profile", response_model=_MyProfile, responses={**_UNAUTHORIZED, **_UNAVAILABLE})
async def get_profile(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> dict[str, Any]:
        profile = await profiles.get_profile(session, user_id, now)
        if profile is None:
            return {**_profile_body(None, None), "nickname_changeable_at": None}
        at = profile.changeable_at
        return {
            **_profile_body(profile.nickname, profile.icon),
            "nickname_changeable_at": None if at is None else _iso(at),
        }

    result = await logged_in(request, _deps(request), work, _WHAT_PROFILE)
    if isinstance(result, Response):
        return result
    return JSONResponse(result)


@me_router.post(
    "/profile",
    status_code=201,
    response_model=_SavedProfile,
    responses={
        200: {
            "model": _SavedProfile,
            "description": "이미 같은 닉네임·아이콘으로 지었음(바뀌는 것 없음)",
        },
        400: {"description": "`invalid_body`, `invalid_nickname`, `invalid_icon`"},
        **_UNAUTHORIZED,
        409: {"description": "`profile_exists`, `nickname_taken`, `icon_taken`"},
        **_UNAVAILABLE,
    },
    openapi_extra=_body(_ProfileRequest, icon="Icon"),
)
async def post_profile(request: Request) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[int, dict[str, Any]] | service.Refused:
        # 검사 ①~③은 DB가 필요 없다. 인증 뒤에 계약 순서대로 알린다.
        if body is None:
            return service.Refused("invalid_body")
        nickname = nicknames.parse_nickname(body.get("nickname"))
        if nickname is None:
            return service.Refused("invalid_nickname")
        icon = profiles.parse_icon(body.get("icon"))
        if icon is None:
            return service.Refused("invalid_icon")
        saved = await profiles.create_profile(session, user_id, nickname, icon, now)
        if isinstance(saved, str):
            return service.Refused(saved)
        return (201 if saved.created else 200), _profile_body(saved.nickname, saved.icon)

    # 계정 행을 바꾸므로 FOR UPDATE(같은 계정의 동시 요청은 줄 선다).
    result = await logged_in(request, _deps(request), work, _WHAT_PROFILE, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    status, payload = result
    return JSONResponse(payload, status_code=status)


@me_router.post(
    "/icon-candidates",
    response_model=_IconCandidates,
    responses={
        **_UNAUTHORIZED,
        429: {"description": "`too_many_requests`"},
        **_UNAVAILABLE,
    },
)
async def icon_candidates(request: Request) -> Response:
    # 요청 본문은 보지 않는다.
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> list[profiles.Icon] | Limited:
        return await profiles.icon_candidates(session, user_id, now)

    # FOR UPDATE: 같은 계정의 후보 요청을 줄 세워 요청 제한을 넘는 수락이 없게 한다.
    result = await logged_in(
        request, _deps(request), work, _WHAT_ICON_CANDIDATES, account_lock="exclusive"
    )
    if isinstance(result, Response):
        return result
    if isinstance(result, Limited):
        return error(429, "too_many_requests", {"Retry-After": str(result.retry_after)})
    return JSONResponse({"candidates": [_icon_body(c) for c in result]})


@me_router.post(
    "/nickname-suggestions",
    response_model=_NicknameSuggestions,
    responses={
        400: {"description": "`invalid_body`, `invalid_nickname`"},
        **_UNAUTHORIZED,
        429: {"description": "`too_many_requests`"},
        **_UNAVAILABLE,
    },
    openapi_extra=_body(_NicknameRequest),
)
async def nickname_suggestions(request: Request) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> list[str] | Limited | service.Refused:
        # 검사 ①② 는 DB가 필요 없다. 인증 뒤에 계약 순서대로 알린다.
        if body is None:
            return service.Refused("invalid_body")
        nickname = nicknames.parse_nickname(body.get("nickname"))
        if nickname is None:
            return service.Refused("invalid_nickname")
        return await profiles.nickname_suggestions(session, user_id, nickname, now)

    # FOR UPDATE: 같은 계정의 제안 요청을 줄 세워 요청 제한을 넘는 수락이 없게 한다.
    result = await logged_in(
        request, _deps(request), work, _WHAT_SUGGESTIONS, account_lock="exclusive"
    )
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    if isinstance(result, Limited):
        return error(429, "too_many_requests", {"Retry-After": str(result.retry_after)})
    return JSONResponse({"suggestions": result})


# ---------------------------------------------------------------- /invites/{code}/*


@invite_answers_router.get(
    "/{code}/summary",
    response_model=_SummaryResult,
    responses={**_UNAUTHORIZED, **_NOT_FOUND, **_UNAVAILABLE},
)
async def summary(request: Request, code: str) -> Response:
    normal = _invite_code(code)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | None:
        if normal is None:
            return None  # 형식이 틀린 코드: 시즌을 찾지 않는다
        season = await find_by_invite_code(session, normal)
        if season is None:
            return None
        return _summary_body(await service.read_summary(session, season, user_id, now))

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if result is None:
        return not_found()
    return JSONResponse(result)


def _summary_body(result: service.SummaryResult) -> dict[str, Any]:
    """`read_summary` 결과 → 응답 본문."""
    summary = None
    if result.summary is not None:
        summary = {
            "questions": [
                {"question_id": str(q.question_id), "has_mine": q.has_mine}
                for q in result.summary.questions
            ],
            "participants": [
                {"nickname": p.nickname, "icon": _icon_body(p.icon), "is_me": p.is_me}
                for p in result.summary.participants
            ],
        }
    return {
        "season": invite_season(result.season, result.people_count),
        "viewer": {"is_owner": result.is_owner, "is_participant": result.participant},
        "summary": summary,
    }


def _question_filter(request: Request) -> tuple[bool, uuid.UUID | None]:
    """(맞는지, 질문 id). 없으면 (True, None).

    여러 번이거나 UUID가 아니면(빈 값 포함) (False, None).
    """
    values = request.query_params.getlist("question_id")
    if not values:
        return True, None
    wanted = service.parse_uuid(values[0]) if len(values) == 1 else None
    return wanted is not None, wanted


@invite_answers_router.get(
    "/{code}/answers",
    response_model=_AnswerPage,
    responses={
        400: {"description": "`invalid_limit`, `invalid_cursor`, `invalid_question`"},
        **_UNAUTHORIZED,
        **_NOT_FOUND,
        **_UNAVAILABLE,
    },
    openapi_extra={"parameters": _PAGE_PARAMS},
)
async def list_page(request: Request, code: str) -> Response:
    normal = _invite_code(code)
    # 쿼리 검사는 DB가 필요 없지만 401 → 404 → limit → cursor → question_id 순서로 알린다.
    page = read_page(request.query_params, default=_PAGE_DEFAULT, maximum=_PAGE_MAX)
    question_ok, question_id = _question_filter(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[list[AnswerView], bool] | service.Refused | str:
        if normal is None:
            return service.Refused("not_found")
        season = await find_by_invite_code(session, normal)
        if season is None:
            return service.Refused("not_found")
        if isinstance(page, str):
            return page
        if not question_ok:
            return service.Refused("invalid_question")
        limit, after = page
        return await service.list_answer_page(
            session, season, user_id, now, question_id=question_id, limit=limit, after=after
        )

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    if isinstance(result, service.Refused):
        return _refused(result)
    views, more = result
    cursor = encode_cursor(views[-1].created_at, views[-1].id) if more and views else None
    return JSONResponse({"answers": [answer_item(v) for v in views], "next_cursor": cursor})


@invite_answers_router.post(
    "/{code}/answers",
    status_code=201,
    response_model=_AnswerResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_question`, `invalid_answer_body`"},
        **_UNAUTHORIZED,
        403: {"description": "`not_participant`"},
        **_NOT_FOUND,
        409: {
            "description": "`nickname_required`, `question_closed`, `question_not_open`, "
            "`already_answered`, `season_full`"
        },
        **_UNAVAILABLE,
    },
    openapi_extra=_body(_NewAnswer),
)
async def create(request: Request, code: str) -> Response:
    normal = _invite_code(code)
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> AnswerView | service.Refused:
        if normal is None:
            return service.Refused("not_found")
        season = await find_by_invite_code(session, normal)
        if season is None:
            return service.Refused("not_found")
        if body is None:
            return service.Refused("invalid_body")
        return await service.create_answer(session, season, user_id, body, now)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    return JSONResponse({"answer": answer_item(result)}, status_code=201)


# ---------------------------------------------------------------- /answers/{answer_id}


async def _mine(
    session: AsyncSession, answer_id: str, user_id: uuid.UUID
) -> service.MyAnswer | None:
    wanted = service.parse_uuid(answer_id)
    if wanted is None:
        return None
    return await service.find_my_answer(session, wanted, user_id)


@answers_router.patch(
    "/{answer_id}",
    response_model=_AnswerResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_answer_body`"},
        **_UNAUTHORIZED,
        **_NOT_FOUND,
        **_LOCKED,
        **_UNAVAILABLE,
    },
    openapi_extra=_body(_AnswerEdit),
)
async def edit(request: Request, answer_id: str) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> AnswerView | service.Refused:
        mine = await _mine(session, answer_id, user_id)
        if mine is None:
            return service.Refused("not_found")
        if body is None:
            return service.Refused("invalid_body")
        text = service.parse_body(body.get("body"))
        if text is None:
            return service.Refused("invalid_answer_body")
        return await service.edit_answer(session, mine, text, now)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    return JSONResponse({"answer": answer_item(result)})


@answers_router.delete(
    "/{answer_id}",
    status_code=204,
    responses={**_UNAUTHORIZED, **_NOT_FOUND, **_LOCKED, **_UNAVAILABLE},
)
async def delete(request: Request, answer_id: str) -> Response:
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.Refused | None:
        mine = await _mine(session, answer_id, user_id)
        if mine is None:
            return service.Refused("not_found")
        return await service.delete_answer(session, mine, now)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    return Response(status_code=204)
