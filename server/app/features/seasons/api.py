"""`/seasons`, `/invites/{code}` 엔드포인트 (docs/architecture/contracts/seasons.md).

`/seasons*` 검사 순서: 준비 안 됨(503) → Authorization 형식(401) → 시계가 naive면 503 → 세션 조회
(401) → 본문(400) → 생성 횟수(429) → 저장. 세션 조회부터는 DB를 거치므로 DB 오류는 503이다.
`GET /seasons`는 세션 조회 뒤 `limit`(400 invalid_limit) → `cursor`(400 invalid_cursor) →
keyset 페이지.

`/invites/{code}`: 준비 안 됨(503) → 코드 형식(404, DB를 거치지 않는다) → 조회(없거나 private면
404) → 시계(naive·예외면 503, #137). 시계는 공개 전 공개일 질문 문장 숨기기와 `invite_opened`의
`season_phase`에 같은 값으로 쓴다. 인증은 쓰지 않는다(자격 증명 유무는 이벤트 값에만, #80).
응답에는 시즌 id, 주인 정보, 열람 범위, 답 본문, 닉네임을 넣지 않는다(함께한 사람은 수만).
함께한 사람 수는 answers 기능의 정의(`people_count`)를 쓰고, 기능 방향(accounts → answers →
seasons → auth)을 지키려고 `app.main`이 `SeasonDeps.people_count`로 넣어 준다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
본문·쿼리는 직접 읽는다(`openapi_extra`로 문서에만).

로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문은 넣지 않는다.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Awaitable
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Literal, Protocol

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import Clock, require_aware
from app.core.http import (
    Unavailable,
    encode_cursor,
    error,
    in_transaction,
    iso,
    json_object,
    not_found,
    read_page,
    too_many_requests,
    unavailable,
)
from app.core.limits import Limited
from app.core.openapi import (
    CLOSED,
    NOT_FOUND_DOC,
    TOO_MANY_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    page_params,
)
from app.core.text import parse_uuid
from app.db.models import Season
from app.features.auth import logged_in
from app.features.seasons import service
from app.invite_codes import normalize_invite_code
from app.logs import log_event

_logger = logging.getLogger(__name__)

_WHAT = "season"

# 웹 세션 쿠키 이름(contracts/auth.md "웹 세션"). `invite_opened.signed_in`에서 있는지만 본다.
# auth 기능의 이름(`web_session._COOKIE`)은 공개하지 않았으므로 같은 값을 둔다.
_SESSION_COOKIE: Final = "__Host-session"

# `GET /seasons` 페이지 크기 (contracts/seasons.md).
_PAGE_DEFAULT = 20
_PAGE_MAX = 50


class _PeopleCount(Protocol):
    """answers 기능의 `people_count(session, season, *, now)` 모양(#176에서 `now` 추가)."""

    def __call__(
        self, session: AsyncSession, season: Season, *, now: datetime
    ) -> Awaitable[int]: ...


@dataclass(frozen=True)
class SeasonDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.seasons`는 None."""

    sessionmaker: async_sessionmaker[AsyncSession]
    clock: Clock
    invite_code_factory: service.CodeFactory
    # 함께한 사람 수(answers 기능의 `people_count`, 공개 전후로 정의가 다르다). `app.main`이 넣는다.
    people_count: _PeopleCount


seasons_router = APIRouter(prefix="/seasons")
invites_router = APIRouter(prefix="/invites")


# ---------------------------------------------------------------- OpenAPI 문서용 모양

_Phase = Literal["before_reveal", "after_reveal"]
_ObjectType = Literal["tree"]
_Visibility = Literal["private", "link", "public"]
_SHOWN_CODE: Final = Field(
    description="보여주는 형 `XXXX-XXXX`",
    pattern=r"^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$",
)

_Question = create_model(
    "SeasonQuestion",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    position=(int, ...),
    text=(str, ...),
    answer_phase=(_Phase, ...),
)
# `InviteSeason`의 질문. 공개 전 공개일(`after_reveal`) 질문은 `text`가 null이다(#137).
_InviteQuestion = create_model(
    "InviteSeasonQuestion",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    position=(int, ...),
    text=(
        str | None,
        Field(description="공개 전에는 `answer_phase`가 `after_reveal`인 질문이면 null"),
    ),
    answer_phase=(_Phase, ...),
)
_SeasonDetail = create_model(
    "SeasonDetail",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    title=(str, ...),
    theme=(str | None, ...),
    object_type=(_ObjectType, ...),
    visibility=(_Visibility, ...),
    reveal_at=(datetime, ...),
    created_at=(datetime, ...),
    invite_code=(str, _SHOWN_CODE),
    questions=(list[_Question], Field(description="`position` 오름차순")),
)
_InviteSeason = create_model(
    "InviteSeason",
    __config__=CLOSED,
    invite_code=(str, _SHOWN_CODE),
    title=(str, ...),
    theme=(str | None, ...),
    object_type=(_ObjectType, ...),
    reveal_at=(datetime, ...),
    questions=(list[_InviteQuestion], Field(description="`position` 오름차순")),
    people_count=(int, Field(ge=0, description="함께한 사람 수")),
    owner_nickname=(
        str | None,
        Field(description="시즌 주인의 지금 닉네임. 주인이 없거나 닉네임이 없으면 null"),
    ),
)
_SeasonResult = create_model("SeasonResult", __config__=CLOSED, season=(_SeasonDetail, ...))
_SeasonPage = create_model(
    "SeasonPage",
    __config__=CLOSED,
    seasons=(list[_SeasonDetail], ...),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)
_InviteResult = create_model("InviteResult", __config__=CLOSED, season=(_InviteSeason, ...))

# 요청 본문은 직접 읽는다(검사 순서와 오류 코드가 계약대로). 질문 항목은 글 또는 객체.
_NEW_SEASON: Final[dict[str, Any]] = {
    "title": "NewSeason",
    "type": "object",
    "required": ["title", "questions", "reveal_at"],
    "properties": {
        "title": {"type": "string", "description": "앞뒤 공백을 지운 1-40자"},
        "theme": {"anyOf": [{"type": "string"}, {"type": "null"}], "description": "0-40자"},
        "questions": {
            "type": "array",
            "minItems": 1,
            "maxItems": 10,
            "items": {
                "anyOf": [
                    {"type": "string"},
                    {
                        "type": "object",
                        "required": ["text"],
                        "properties": {
                            "text": {"type": "string"},
                            "answer_phase": {
                                "type": "string",
                                "enum": ["before_reveal", "after_reveal"],
                            },
                        },
                    },
                ]
            },
        },
        "reveal_at": {
            "type": "string",
            "format": "date-time",
            "description": "UTC 오프셋 포함 ISO 8601",
        },
    },
}


def _deps(request: Request) -> SeasonDeps | None:
    deps: SeasonDeps | None = getattr(request.app.state, "seasons", None)
    return deps


def _questions(view: service.SeasonView) -> list[dict[str, Any]]:
    return [
        {"id": str(q.id), "position": q.position, "text": q.text, "answer_phase": q.answer_phase}
        for q in view.questions
    ]


def _season_detail(view: service.SeasonView) -> dict[str, Any]:
    """계약 `SeasonDetail`. 키는 정확히 이것뿐이다."""
    return {
        "id": str(view.id),
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "visibility": view.visibility,
        "reveal_at": iso(view.reveal_at),
        "created_at": iso(view.created_at),
        "invite_code": view.shown_invite_code,
        "questions": _questions(view),
    }


def invite_season(
    view: service.SeasonView, people_count: int, owner_nickname: str | None
) -> dict[str, Any]:
    """계약 `InviteSeason`. 시즌 id, 주인 계정 정보, 열람 범위, 생성 시각은 넣지 않는다.

    `people_count`는 함께한 사람 수(answers 기능의 `people_count`)다. `owner_nickname`은 주인의
    지금 `nickname`(`find_invite_with_owner_nickname`, #99)이다.
    """
    return {
        "invite_code": view.shown_invite_code,
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "reveal_at": iso(view.reveal_at),
        "questions": _questions(view),
        "people_count": people_count,
        "owner_nickname": owner_nickname,
    }


@seasons_router.post(
    "",
    status_code=201,
    response_model=_SeasonResult,
    responses={
        400: {
            "description": "`invalid_body`, `invalid_title`, `invalid_theme`, "
            "`invalid_questions`, `invalid_reveal_at`"
        },
        **UNAUTHORIZED_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _NEW_SEASON}},
        }
    },
)
async def create(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    code_factory = deps.invite_code_factory
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | service.Invalid | Limited | service.CodesExhausted:
        # 인증(401)이 본문 검사(400)보다 먼저라서 세션을 확인한 뒤에 본문 결과를 쓴다.
        if body is None:
            return service.Invalid("invalid_body")
        new = service.parse_new_season(body, now)
        if isinstance(new, service.Invalid):
            return new
        return await service.create_season(session, user_id, new, now, code_factory)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Invalid):
        return error(400, result.code)
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    if isinstance(result, service.CodesExhausted):
        _logger.warning("season request failed (invite codes exhausted)")
        return unavailable()
    log_event(request, "season_created", season_id=str(result.id))
    return JSONResponse({"season": _season_detail(result)}, status_code=201)


@seasons_router.get(
    "",
    response_model=_SeasonPage,
    responses={
        400: {"description": "`invalid_limit`, `invalid_cursor`"},
        **UNAUTHORIZED_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={"parameters": page_params(_PAGE_DEFAULT, _PAGE_MAX)},
)
async def list_mine(request: Request) -> Response:
    # 쿼리 검사는 DB가 필요 없지만 인증(401)이 먼저라 세션을 확인한 뒤에 결과를 쓴다.
    page = read_page(request.query_params, default=_PAGE_DEFAULT, maximum=_PAGE_MAX)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[list[service.SeasonView], bool] | str:
        if isinstance(page, str):
            return page
        limit, after = page
        return await service.list_seasons(session, user_id, limit=limit, after=after)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    views, more = result
    cursor = encode_cursor(views[-1].created_at, views[-1].id) if more and views else None
    return JSONResponse({"seasons": [_season_detail(v) for v in views], "next_cursor": cursor})


@seasons_router.get(
    "/{season_id}",
    response_model=_SeasonResult,
    responses={**UNAUTHORIZED_DOC, **NOT_FOUND_DOC, **UNAVAILABLE_DOC},
)
async def detail(request: Request, season_id: str) -> Response:
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | None:
        wanted = parse_uuid(season_id)
        if wanted is None:
            return None
        return await service.get_season(session, user_id, wanted)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if result is None:
        return not_found()
    return JSONResponse({"season": _season_detail(result)})


@invites_router.get(
    "/{code}", response_model=_InviteResult, responses={**NOT_FOUND_DOC, **UNAVAILABLE_DOC}
)
async def open_invite(request: Request, code: str) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    try:
        normal = normalize_invite_code(code)
    except ValueError:
        return not_found()

    async def work(session: AsyncSession) -> tuple[dict[str, Any], uuid.UUID, str] | None:
        # 문장 셋: 시즌(주인 닉네임과 함께), 질문, 함께한 사람 수.
        found = await service.find_invite_with_owner_nickname(session, normal)
        if found is None:
            return None
        season, owner_nickname = found
        # 시즌을 찾은 뒤에만 시계를 읽는다: 없는 코드·private의 404는 시계와 상관없다. naive이거나
        # 예외면 여기서 올라가 503이다(#137). 같은 값을 공개일 질문 숨기기와 이벤트에 쓴다.
        now = require_aware(deps.clock())
        view = await service.view_of(session, season, now)
        people = await deps.people_count(session, season, now=now)
        shown = invite_season(view, people, owner_nickname)
        phase = "after_reveal" if now >= season.reveal_at else "before_reveal"
        return shown, season.id, phase

    try:
        found = await in_transaction(deps, work, _WHAT)
    except Unavailable:
        return unavailable()
    if found is None:
        return not_found()
    shown, season_id, phase = found
    _invite_opened(request, season_id, phase)
    return JSONResponse({"season": shown})


def _invite_opened(request: Request, season_id: uuid.UUID, phase: str) -> None:
    """`invite_opened` 이벤트(`200`에서만). `phase`는 응답을 만든 것과 같은 `clock()` 값으로 정했다
    (events-and-logs.md). 자격 증명은 있는지만 본다.
    """
    signed_in = "authorization" in request.headers or _SESSION_COOKIE in request.cookies
    log_event(
        request, "invite_opened", season_id=str(season_id), season_phase=phase, signed_in=signed_in
    )
