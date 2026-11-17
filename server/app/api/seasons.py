"""`/seasons`, `/invites/{code}` 엔드포인트 (docs/architecture/contracts/seasons.md).

`/seasons*` 검사 순서: 준비 안 됨(503) → Authorization 형식(401) → 시계가 naive면 503 → 세션 조회
(401) → 본문(400) → 생성 횟수(429) → 저장. 세션 조회부터는 DB를 거치므로 DB 오류는 503이다.

`/invites/{code}`: 준비 안 됨(503) → 코드 형식(404, DB를 거치지 않는다) → 조회. 시계도 인증도 쓰지
않는다. 응답에는 시즌 id, 주인 정보, 열람 범위, 답 본문, 닉네임을 넣지 않는다.

로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문은 넣지 않는다.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.invite_codes import normalize_invite_code
from app.services import seasons as service
from app.services.auth import Limited, require_aware, session_user_id

logger = logging.getLogger(__name__)

Clock = Callable[[], datetime]

# 형식이 맞는 토큰: 스킴 이름이 대소문자 구분 없이 Bearer, 공백 1개 이상, 그 뒤 공백 아닌 글자로
# 시작하는 나머지. auth 라우터(token68만 받음)보다 넓다. 맞지 않는 토큰은 세션 조회에서 401이 된다.
_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +(\S.*)", re.DOTALL)


@dataclass(frozen=True)
class SeasonDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.seasons`는 None."""

    sessionmaker: async_sessionmaker[AsyncSession]
    clock: Clock
    invite_code_factory: service.CodeFactory


class _Unavailable(Exception):
    """시각을 판단할 수 없거나 DB를 거치는 처리 중 실패. 응답은 503."""


class _Unauthorized:
    """세션이 없거나 만료됐다. 응답은 401."""


seasons_router = APIRouter(prefix="/seasons")
invites_router = APIRouter(prefix="/invites")


def _error(status: int, code: str, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"error": code}, status_code=status, headers=headers)


def _unavailable() -> JSONResponse:
    return _error(503, "unavailable")


def _unauthorized() -> JSONResponse:
    return _error(401, "unauthorized", {"WWW-Authenticate": "Bearer"})


def _not_found() -> JSONResponse:
    return _error(404, "not_found")


def _deps(request: Request) -> SeasonDeps | None:
    deps: SeasonDeps | None = getattr(request.app.state, "seasons", None)
    return deps


def bearer_token(header: str | None) -> str | None:
    if header is None:
        return None
    match = _BEARER.fullmatch(header)
    return match.group(1) if match else None


def _now(deps: SeasonDeps) -> datetime:
    """`clock()`. naive이거나 시계가 실패하면 `_Unavailable`."""
    failure: str | None = None
    try:
        return require_aware(deps.clock())
    except Exception as exc:  # naive 값(ValueError) 또는 시계 자체의 오류
        failure = type(exc).__name__
    logger.warning("season request has no usable clock (%s)", failure)
    raise _Unavailable


async def _in_transaction[T](deps: SeasonDeps, work: Callable[[AsyncSession], Awaitable[T]]) -> T:
    """`work`를 한 트랜잭션에서 실행하고 커밋한다. 어떤 실패든 `_Unavailable`."""
    failure: str | None = None
    try:
        async with deps.sessionmaker.begin() as session:
            return await work(session)
    except Exception as exc:  # DB 접속 실패, SQL 오류, 코드 생성기 오류 등은 모두 같은 503
        failure = type(exc).__name__
    # except 밖에서 올려 원래 예외(SQL과 파라미터가 실려 있다)를 연결하지 않는다.
    logger.warning("season request failed (%s)", failure)
    raise _Unavailable


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat()


def _questions(view: service.SeasonView) -> list[dict[str, Any]]:
    return [{"id": str(q.id), "position": q.position, "text": q.text} for q in view.questions]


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
        "answer_count": view.answer_count,
    }


def invite_season(view: service.SeasonView) -> dict[str, Any]:
    """계약 `InviteSeason`. 시즌 id, 주인, 열람 범위, 생성 시각은 넣지 않는다."""
    return {
        "invite_code": view.shown_invite_code,
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "reveal_at": _iso(view.reveal_at),
        "questions": _questions(view),
        "answer_count": view.answer_count,
    }


async def _json_object(request: Request) -> dict[str, Any] | None:
    raw = await request.body()
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):  # 깨진 JSON, UTF-8 아님, 너무 깊음
        return None
    return data if isinstance(data, dict) else None


async def _logged_in[T](
    request: Request,
    work: Callable[[AsyncSession, uuid.UUID, datetime], Awaitable[T]],
) -> T | Response:
    """준비·헤더·시계를 확인하고, 한 트랜잭션에서 세션 계정을 찾은 뒤 `work`를 부른다."""
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    token = bearer_token(request.headers.get("authorization"))
    if token is None:
        return _unauthorized()
    try:
        now = _now(deps)
    except _Unavailable:
        return _unavailable()

    async def run(session: AsyncSession) -> T | _Unauthorized:
        user_id = await session_user_id(session, token, now)
        if user_id is None:
            return _Unauthorized()
        return await work(session, user_id, now)

    try:
        result = await _in_transaction(deps, run)
    except _Unavailable:
        return _unavailable()
    if isinstance(result, _Unauthorized):
        return _unauthorized()
    return result


@seasons_router.post("")
async def create(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    code_factory = deps.invite_code_factory
    body = await _json_object(request)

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

    result = await _logged_in(request, work)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Invalid):
        return _error(400, result.code)
    if isinstance(result, Limited):
        return _error(429, "too_many_requests", {"Retry-After": str(result.retry_after)})
    if isinstance(result, service.CodesExhausted):
        logger.warning("season request failed (invite codes exhausted)")
        return _unavailable()
    return JSONResponse({"season": season_detail(result)}, status_code=201)


@seasons_router.get("")
async def list_mine(request: Request) -> Response:
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> list[service.SeasonView]:
        return await service.list_seasons(session, user_id)

    result = await _logged_in(request, work)
    if isinstance(result, Response):
        return result
    return JSONResponse({"seasons": [season_detail(v) for v in result]})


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

    result = await _logged_in(request, work)
    if isinstance(result, Response):
        return result
    if result is None:
        return _not_found()
    return JSONResponse({"season": season_detail(result)})


@invites_router.get("/{code}")
async def open_invite(request: Request, code: str) -> Response:
    deps = _deps(request)
    if deps is None:
        return _unavailable()
    try:
        normal = normalize_invite_code(code)
    except ValueError:
        return _not_found()

    async def work(session: AsyncSession) -> service.SeasonView | None:
        return await service.open_by_invite_code(session, normal)

    try:
        view = await _in_transaction(deps, work)
    except _Unavailable:
        return _unavailable()
    if view is None:
        return _not_found()
    return JSONResponse({"season": invite_season(view)})
