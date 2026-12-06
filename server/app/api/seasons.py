"""`/seasons`, `/invites/{code}` 엔드포인트 (docs/architecture/contracts/seasons.md).

`/seasons*` 검사 순서: 준비 안 됨(503) → Authorization 형식(401) → 시계가 naive면 503 → 세션 조회
(401) → 본문(400) → 생성 횟수(429) → 저장. 세션 조회부터는 DB를 거치므로 DB 오류는 503이다.
`GET /seasons`는 세션 조회 뒤 `limit`(400 invalid_limit) → `cursor`(400 invalid_cursor) →
keyset 페이지.

`/invites/{code}`: 준비 안 됨(503) → 코드 형식(404, DB를 거치지 않는다) → 조회. 응답에는 시계도
인증도 쓰지 않는다(시계와 자격 증명 유무는 `invite_opened` 이벤트 값에만, #80). 응답에는 시즌 id,
주인 정보, 열람 범위, 답 본문, 닉네임을 넣지 않는다(함께한 사람은 수만).

로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문은 넣지 않는다.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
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
from app.logs import log_event
from app.services import answering
from app.services import seasons as service
from app.services.auth import Limited, require_aware

logger = logging.getLogger(__name__)

_WHAT = "season"

# 웹 세션 쿠키 이름(contracts/auth.md "웹 세션"). `invite_opened.signed_in`에서 있는지만 본다.
_SESSION_COOKIE = "__Host-session"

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


def invite_season(view: service.SeasonView, people_count: int) -> dict[str, Any]:
    """계약 `InviteSeason`. 시즌 id, 주인, 열람 범위, 생성 시각은 넣지 않는다.

    `people_count`는 함께한 사람 수(`app.services.answering.people_count`)다.
    """
    return {
        "invite_code": view.shown_invite_code,
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "reveal_at": _iso(view.reveal_at),
        "questions": _questions(view),
        "people_count": people_count,
    }


@seasons_router.post("")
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
    log_event(request, "season_created", season_id=str(result.id))
    return JSONResponse({"season": season_detail(result)}, status_code=201)


@seasons_router.get("")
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


@seasons_router.get("/{season_id}")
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


@invites_router.get("/{code}")
async def open_invite(request: Request, code: str) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    try:
        normal = normalize_invite_code(code)
    except ValueError:
        return not_found()

    async def work(session: AsyncSession) -> tuple[dict[str, Any], uuid.UUID, datetime] | None:
        # 문장 셋: 시즌, 질문, 함께한 사람 수.
        season = await service.find_by_invite_code(session, normal)
        if season is None:
            return None
        view = await service.view_of(session, season)
        shown = invite_season(view, await answering.people_count(session, season))
        return shown, season.id, season.reveal_at

    try:
        found = await in_transaction(deps, work, _WHAT)
    except Unavailable:
        return unavailable()
    if found is None:
        return not_found()
    shown, season_id, reveal_at = found
    _invite_opened(request, deps.clock, season_id, reveal_at)
    return JSONResponse({"season": shown})


def _invite_opened(
    request: Request, clock: Clock, season_id: uuid.UUID, reveal_at: datetime
) -> None:
    """`invite_opened` 이벤트. 시계는 이벤트 값에만 쓴다: 시계가 실패하거나 naive면 이벤트만 빼고
    응답은 그대로 200이다(contracts/seasons.md, events-and-logs.md). 자격 증명은 있는지만 본다.
    """
    try:
        now = require_aware(clock())
    except Exception:  # 응답에 영향을 주지 않는다. 이벤트 줄은 계약이 정하지 않는다
        return
    phase = "after_reveal" if now >= reveal_at else "before_reveal"
    signed_in = "authorization" in request.headers or _SESSION_COOKIE in request.cookies
    log_event(
        request, "invite_opened", season_id=str(season_id), season_phase=phase, signed_in=signed_in
    )
