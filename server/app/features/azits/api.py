"""`GET /me/azit`, `GET /azits/{nickname}` 엔드포인트 (docs/architecture/contracts/azits.md).

둘 다 로그인이 필요하다(`app.features.auth.logged_in`). 읽기만 하므로 계정 행을 잠그지 않는다
(`account_lock="none"`, 세션 조회가 문장 하나로 계정을 확인한다).

`GET /azits/{nickname}`의 검사 순서: 인증 → `limit` → `cursor` → 형식 틀림 `404`(SQL 없음) →
방문 불가 `404` → `200`. 조회 키는 `app.core.nickname.nickname_lookup_key`다. 로그에는 닉네임을
남기지 않는다(요청 로그의 `route`는 경로 틀이다).

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서 `Response`를 직접 돌려준다.
"""

from __future__ import annotations

import dataclasses
import uuid
from datetime import datetime
from typing import Any, Final, Literal

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.http import encode_cursor, error, iso, not_found, read_page
from app.core.nickname import nickname_lookup_key
from app.core.openapi import (
    CLOSED,
    NOT_FOUND_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    page_params,
)
from app.features.answers import AnswerDeps, IconDoc
from app.features.auth import logged_in
from app.features.azits import service
from app.invite_codes import format_invite_code

_WHAT = "azit"

# `GET /azits/{nickname}` 페이지 크기(contracts/azits.md, answers 계약 "페이지 나누기").
_PAGE_DEFAULT: Final = 50
_PAGE_MAX: Final = 100

azits_router = APIRouter()

# ---------------------------------------------------------------- OpenAPI 문서용 모양

_ReceivedDoc = Literal["received"]
_StateDoc = Literal["received", "upcoming"]
_Keepsake = create_model(
    "Keepsake",
    __config__=CLOSED,
    object_type=(str, Field(description="`Season.object_type`(지금은 tree)")),
    year=(int, Field(description="기념품 해(공개일의 Asia/Seoul 해)")),
    state=(_ReceivedDoc, Field(description="남의 아지트에는 받은 기념품만")),
    reveal_at=(None, Field(description="늘 null")),
)
_MyKeepsake = create_model(
    "MyKeepsake",
    __config__=CLOSED,
    object_type=(str, ...),
    year=(int, ...),
    state=(_StateDoc, ...),
    reveal_at=(
        datetime | None,
        Field(description="upcoming이면 그 항목의 공개 전 시즌 중 가장 이른 공개일, 아니면 null"),
    ),
    sole_answer_id=(
        uuid.UUID | None,
        Field(description="받은 기념품의 근거 답이 정확히 하나면 그 답 id(지우면 기념품이 빠진다)"),
    ),
)
_MyAzit = create_model(
    "MyAzit",
    __config__=CLOSED,
    nickname=(str | None, Field(description="닉네임을 짓기 전이면 null")),
    icon=(IconDoc | None, Field(description="닉네임을 짓기 전이면 null")),
    keepsakes=(list[_MyKeepsake], ...),
)
_JointSeason = create_model(
    "JointSeason",
    __config__=CLOSED,
    title=(str, ...),
    reveal_at=(datetime, ...),
    invite_code=(str, Field(description="보여주는 형 `XXXX-XXXX`")),
)
_Azit = create_model(
    "Azit",
    __config__=CLOSED,
    nickname=(str, ...),
    icon=(IconDoc, ...),
    keepsakes=(list[_Keepsake], Field(description="받은 기념품 전부. 페이지와 상관없다")),
    seasons=(list[_JointSeason], Field(description="함께한 시즌 한 페이지")),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)


def _deps(request: Request) -> AnswerDeps | None:
    deps: AnswerDeps | None = getattr(request.app.state, "answers", None)
    return deps


def _keepsake_item(k: Any, *, mine: bool) -> dict[str, Any]:
    """응답의 기념품 한 항목. `mine`이면 `sole_answer_id` 키가 더해진다(`MyKeepsake`)."""
    item: dict[str, Any] = {
        "object_type": k.object_type,
        "year": k.year,
        "state": k.state,
        "reveal_at": None if k.reveal_at is None else iso(k.reveal_at),
    }
    if mine:
        item["sole_answer_id"] = None if k.sole_answer_id is None else str(k.sole_answer_id)
    return item


def _season_item(season: Any) -> dict[str, str]:
    return {
        "title": season.title,
        "reveal_at": iso(season.reveal_at),
        "invite_code": format_invite_code(season.invite_code),
    }


def _cursor_of(season: Any) -> str:
    return encode_cursor(season.reveal_at, season.id)


@azits_router.get(
    "/me/azit",
    response_model=_MyAzit,
    responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC},
)
async def my_azit(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> dict[str, Any]:
        mine = await service.read_my_azit(session, user_id, now)
        return {
            "nickname": mine.nickname,
            "icon": None if mine.icon is None else dataclasses.asdict(mine.icon),
            "keepsakes": [_keepsake_item(k, mine=True) for k in mine.keepsakes],
        }

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    return JSONResponse(result)


@azits_router.get(
    "/azits/{nickname:path}",
    response_model=_Azit,
    responses={
        400: {"description": "`invalid_limit`, `invalid_cursor`"},
        **UNAUTHORIZED_DOC,
        **NOT_FOUND_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={"parameters": page_params(_PAGE_DEFAULT, _PAGE_MAX)},
)
async def azit(request: Request, nickname: str) -> Response:
    page = read_page(request.query_params, default=_PAGE_DEFAULT, maximum=_PAGE_MAX)
    key = nickname_lookup_key(nickname)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | str | None:
        if isinstance(page, str):
            return page
        if key is None:
            return None  # 형식 틀림: SQL 없이 404
        limit, after = page
        visit = await service.visit_azit(session, key, user_id, now, limit=limit, after=after)
        if visit is None:
            return None
        cursor = _cursor_of(visit.seasons[-1]) if visit.more and visit.seasons else None
        return {
            "nickname": visit.owner.nickname,
            "icon": dataclasses.asdict(visit.owner.icon),
            "keepsakes": [_keepsake_item(k, mine=False) for k in visit.keepsakes],
            "seasons": [_season_item(s) for s in visit.seasons],
            "next_cursor": cursor,
        }

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    if result is None:
        return not_found()
    return JSONResponse(result)
