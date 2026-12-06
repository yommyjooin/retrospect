"""`/seasons`, `/invites/{code}` 엔드포인트 (docs/architecture/contracts/seasons.md).

`/seasons*` 검사 순서: 준비 안 됨(503) → Authorization 형식(401) → 시계가 naive면 503 → 세션 조회
(401) → 본문(400) → 생성 횟수(429) → 저장. 세션 조회부터는 DB를 거치므로 DB 오류는 503이다.
`GET /seasons`는 세션 조회 뒤 `limit`(400 invalid_limit) → `cursor`(400 invalid_cursor) →
keyset 페이지.

`/invites/{code}`: 준비 안 됨(503) → 코드 형식(404, DB를 거치지 않는다) → 조회. 시계도 인증도 쓰지
않는다. 응답에는 시즌 id, 주인 정보, 열람 범위, 답 본문, 닉네임을 넣지 않는다(함께한 사람은 수만).

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
본문·쿼리는 직접 읽는다(`openapi_extra`로 문서에만).

로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문은 넣지 않는다.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final, Literal

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import ConfigDict, Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.common import (
    Clock,
    Unavailable,
    encode_cursor,
    error,
    in_transaction,
    json_object,
    logged_in,
    not_found,
    read_page,
    unavailable,
)
from app.invite_codes import normalize_invite_code
from app.services import answering
from app.services import seasons as service
from app.services.auth import Limited

logger = logging.getLogger(__name__)

_WHAT = "season"

# `GET /seasons` 페이지 크기 (contracts/seasons.md).
_PAGE_DEFAULT = 20
_PAGE_MAX = 50


@dataclass(frozen=True)
class SeasonDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.seasons`는 None."""

    sessionmaker: async_sessionmaker[AsyncSession]
    clock: Clock
    invite_code_factory: service.CodeFactory


seasons_router = APIRouter(prefix="/seasons")
invites_router = APIRouter(prefix="/invites")


# ---------------------------------------------------------------- OpenAPI 문서용 모양

_CLOSED: Final = ConfigDict(extra="forbid")
_Phase = Literal["before_reveal", "after_reveal"]
_ObjectType = Literal["tree"]
_Visibility = Literal["private", "link", "public"]
_SHOWN_CODE: Final = Field(
    description="보여주는 형 `XXXX-XXXX`",
    pattern=r"^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$",
)

_Question = create_model(
    "SeasonQuestion",
    __config__=_CLOSED,
    id=(uuid.UUID, ...),
    position=(int, ...),
    text=(str, ...),
    answer_phase=(_Phase, ...),
)
_SeasonDetail = create_model(
    "SeasonDetail",
    __config__=_CLOSED,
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
    __config__=_CLOSED,
    invite_code=(str, _SHOWN_CODE),
    title=(str, ...),
    theme=(str | None, ...),
    object_type=(_ObjectType, ...),
    reveal_at=(datetime, ...),
    questions=(list[_Question], Field(description="`position` 오름차순")),
    people_count=(int, Field(ge=0, description="함께한 사람 수")),
    owner_nickname=(
        str | None,
        Field(description="시즌 주인의 지금 닉네임. 주인이 없거나 닉네임이 없으면 null"),
    ),
)
_SeasonResult = create_model("SeasonResult", __config__=_CLOSED, season=(_SeasonDetail, ...))
_SeasonPage = create_model(
    "SeasonPage",
    __config__=_CLOSED,
    seasons=(list[_SeasonDetail], ...),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)
_InviteResult = create_model("InviteResult", __config__=_CLOSED, season=(_InviteSeason, ...))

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


def _page_params(default: int, maximum: int) -> list[dict[str, Any]]:
    """`limit`·`cursor` 쿼리 문서. 값은 `read_page`가 직접 읽는다."""
    return [
        {
            "name": "limit",
            "in": "query",
            "required": False,
            "schema": {"type": "integer", "minimum": 1, "maximum": maximum, "default": default},
        },
        {
            "name": "cursor",
            "in": "query",
            "required": False,
            "description": "앞 응답의 `next_cursor`",
            "schema": {"type": "string", "minLength": 1, "maxLength": 200},
        },
    ]


_UNAVAILABLE: Final[dict[int | str, dict[str, Any]]] = {503: {"description": "`unavailable`"}}
_UNAUTHORIZED: Final[dict[int | str, dict[str, Any]]] = {401: {"description": "`unauthorized`"}}
_NOT_FOUND: Final[dict[int | str, dict[str, Any]]] = {404: {"description": "`not_found`"}}


def _deps(request: Request) -> SeasonDeps | None:
    deps: SeasonDeps | None = getattr(request.app.state, "seasons", None)
    return deps


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat()


def _questions(view: service.SeasonView) -> list[dict[str, Any]]:
    return [
        {"id": str(q.id), "position": q.position, "text": q.text, "answer_phase": q.answer_phase}
        for q in view.questions
    ]


def season_detail(view: service.SeasonView) -> dict[str, Any]:
    """계약 `SeasonDetail`. 키는 정확히 이것뿐이다."""
    return {
        "id": str(view.id),
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "visibility": view.visibility,
        "reveal_at": _iso(view.reveal_at),
        "created_at": _iso(view.created_at),
        "invite_code": view.shown_invite_code,
        "questions": _questions(view),
    }


def invite_season(
    view: service.SeasonView, people_count: int, owner_nickname: str | None
) -> dict[str, Any]:
    """계약 `InviteSeason`. 시즌 id, 주인 계정 정보, 열람 범위, 생성 시각은 넣지 않는다.

    `people_count`는 함께한 사람 수(`app.services.answering.people_count`)다. `owner_nickname`은
    주인의 지금 `nickname`(`app.services.seasons.find_invite_with_owner_nickname`, #99)이다.
    """
    return {
        "invite_code": view.shown_invite_code,
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "reveal_at": _iso(view.reveal_at),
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
        **_UNAUTHORIZED,
        429: {"description": "`too_many_requests`"},
        **_UNAVAILABLE,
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
        return error(429, "too_many_requests", {"Retry-After": str(result.retry_after)})
    if isinstance(result, service.CodesExhausted):
        logger.warning("season request failed (invite codes exhausted)")
        return unavailable()
    return JSONResponse({"season": season_detail(result)}, status_code=201)


@seasons_router.get(
    "",
    response_model=_SeasonPage,
    responses={
        400: {"description": "`invalid_limit`, `invalid_cursor`"},
        **_UNAUTHORIZED,
        **_UNAVAILABLE,
    },
    openapi_extra={"parameters": _page_params(_PAGE_DEFAULT, _PAGE_MAX)},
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
    return JSONResponse({"seasons": [season_detail(v) for v in views], "next_cursor": cursor})


@seasons_router.get(
    "/{season_id}",
    response_model=_SeasonResult,
    responses={**_UNAUTHORIZED, **_NOT_FOUND, **_UNAVAILABLE},
)
async def detail(request: Request, season_id: str) -> Response:
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | None:
        try:
            wanted = uuid.UUID(season_id)
        except ValueError:
            return None
        return await service.get_season(session, user_id, wanted)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if result is None:
        return not_found()
    return JSONResponse({"season": season_detail(result)})


@invites_router.get(
    "/{code}", response_model=_InviteResult, responses={**_NOT_FOUND, **_UNAVAILABLE}
)
async def open_invite(request: Request, code: str) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    try:
        normal = normalize_invite_code(code)
    except ValueError:
        return not_found()

    async def work(session: AsyncSession) -> dict[str, Any] | None:
        # 문장 셋: 시즌(주인 닉네임과 함께), 질문, 함께한 사람 수.
        found = await service.find_invite_with_owner_nickname(session, normal)
        if found is None:
            return None
        season, owner_nickname = found
        view = await service.view_of(session, season)
        return invite_season(view, await answering.people_count(session, season), owner_nickname)

    try:
        shown = await in_transaction(deps, work, _WHAT)
    except Unavailable:
        return unavailable()
    if shown is None:
        return not_found()
    return JSONResponse({"season": shown})
