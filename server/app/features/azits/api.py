"""`GET /me/azit`, `GET /azits/{nickname}`, `PUT /me/azit/bubbles` 엔드포인트
(docs/architecture/contracts/azits.md).

모두 로그인이 필요하다(`app.features.auth.logged_in`). 계정 행을 따로 잠그지 않는다
(`account_lock="none"`, 세션 조회가 문장 하나로 계정을 확인한다). `PUT`의 잠금은 UPDATE의
행 잠금이다.

`PUT /me/azit/bubbles`의 검사 순서: 인증(웹 세션이면 CSRF) → `409 nickname_required` →
`400 invalid_body` → `400 invalid_bubble`. 본문 모양(`invalid_body`)은 여기서 보고 판정은
`service.replace_bubbles`가 한다(닉네임을 먼저 보려면 본문이 틀려도 그 함수를 부른다). 말풍선 글과
걸린 낱말은 로그·오류에 남기지 않는다.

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

from app.core.http import (
    encode_cursor,
    error,
    iso,
    json_object,
    not_found,
    read_page,
    unauthorized,
)
from app.core.nickname import nickname_lookup_key
from app.core.openapi import (
    CLOSED,
    NOT_FOUND_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    page_params,
    request_body,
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
    bubbles=(list[str], Field(description="말풍선 목록. 닉네임을 짓기 전이면 []")),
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
    bubbles=(list[str], Field(description="O의 말풍선 목록 전부. 페이지와 상관없다")),
)
_NewBubbles = create_model(
    "NewBubbles",
    bubbles=(list[str], Field(description="바꿀 말풍선 목록 전체. 빈 배열은 모두 비움")),
)
_Bubbles = create_model(
    "Bubbles",
    __config__=CLOSED,
    bubbles=(list[str], Field(description="저장한 목록(정리한 값, 보낸 순서)")),
)
# 계약의 오류 코드 → 상태 코드. `unauthorized`·`forbidden`·`unavailable`은 인증이 낸다.
_BUBBLE_STATUS: Final = {
    "nickname_required": 409,
    "invalid_body": 400,
    "invalid_bubble": 400,
}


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
            "bubbles": mine.bubbles,
        }

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    return JSONResponse(result)


def _bubble_list(payload: dict[str, Any] | None) -> list[str] | None:
    """본문 모양: JSON 객체에 `bubbles` 배열이 있고 원소가 모두 문자열이면 그 목록. 아니면 None."""
    if payload is None:
        return None
    raw = payload.get("bubbles")
    if not isinstance(raw, list) or not all(isinstance(b, str) for b in raw):
        return None
    return list(raw)


@azits_router.put(
    "/me/azit/bubbles",
    response_model=_Bubbles,
    responses={
        400: {"description": "`invalid_body`, `invalid_bubble`"},
        **UNAUTHORIZED_DOC,
        403: {"description": "`forbidden`(웹 세션 CSRF)"},
        409: {"description": "`nickname_required`"},
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_NewBubbles),
)
async def put_azit_bubbles(request: Request) -> Response:
    """내 말풍선 목록 전체를 바꾼다. 닉네임이 없으면 409가 본문 검사보다 먼저다."""
    bubbles = _bubble_list(await json_object(request))

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | str | Response:
        try:
            return {"bubbles": await service.replace_bubbles(session, user_id, bubbles)}
        except service._Refused as refused:
            # 계정 행이 없다. `logged_in`이 이 요청의 출처에 맞는 `401`로 바꾼다.
            return unauthorized() if refused.code == "unauthorized" else refused.code

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(_BUBBLE_STATUS[result], result)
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
            "bubbles": visit.bubbles,
        }

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    if result is None:
        return not_found()
    return JSONResponse(result)
