"""`/me/nickname`, `/invites/{code}/summary`, `/invites/{code}/answers`, `/answers/{answer_id}`
엔드포인트 (docs/architecture/contracts/answers.md).

모두 로그인이 필요하다. 인증은 경로의 다른 검사(초대 코드 형식, `answer_id` 형식, 존재 여부)보다
먼저다(`app.api.common.logged_in`). 형식이 틀린 초대 코드는 세션을 확인한 뒤 시즌을 찾는 SELECT 없이
404다.

`GET /invites/{code}/answers`는 401 → 404 → limit → cursor → question_id 순서로 검사한다.

응답의 답(`AnswerItem`)에는 계정 id, 번호, 게스트 토큰이 없다. 로그에는 예외 종류 이름만 남긴다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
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
from app.services import nicknames
from app.services.answers import AnswerView
from app.services.seasons import find_by_invite_code

_WHAT = "answer"

# `GET /invites/{code}/answers` 페이지 크기 (contracts/answers.md).
_PAGE_DEFAULT = 50
_PAGE_MAX = 100

# 계약의 오류 코드 → 상태 코드.
_STATUS: Final = {
    "invalid_body": 400,
    "invalid_nickname": 400,
    "invalid_question": 400,
    "invalid_answer_body": 400,
    "not_participant": 403,
    "not_found": 404,
    "nickname_taken": 409,
    "nickname_required": 409,
    "question_closed": 409,
    "question_not_open": 409,
    "already_answered": 409,
    "season_full": 409,
    "answer_locked": 409,
}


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


def answer_item(view: AnswerView) -> dict[str, Any]:
    """계약 `AnswerItem`. 키는 정확히 이것뿐이다."""
    return {
        "id": str(view.id),
        "question_id": str(view.question_id),
        "author_nickname": view.author_nickname,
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


@me_router.get("/nickname")
async def get_nickname(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> str | None:
        return await nicknames.get_nickname(session, user_id)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    return JSONResponse({"nickname": result})


@me_router.put("/nickname")
async def put_nickname(request: Request) -> Response:
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> str | service.Refused:
        if body is None:
            return service.Refused("invalid_body")
        nickname = nicknames.parse_nickname(body.get("nickname"))
        if nickname is None:
            return service.Refused("invalid_nickname")
        saved = await nicknames.set_nickname(session, user_id, nickname)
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


# ---------------------------------------------------------------- /invites/{code}/*


@invite_answers_router.get("/{code}/summary")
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


def _summary_body(result: Any) -> dict[str, Any]:
    """`read_summary` 결과 → 응답 본문.

    서비스의 결과 클래스는 `_` 이름(계약 밖)이라 여기서 타입 이름으로 부르지 않는다.
    """
    summary = None
    if result.summary is not None:
        summary = {
            "questions": [
                {
                    "question_id": str(q.question_id),
                    "answer_count": q.answer_count,
                    "has_mine": q.has_mine,
                }
                for q in result.summary.questions
            ],
            "participants": [
                {"nickname": p.nickname, "is_me": p.is_me} for p in result.summary.participants
            ],
        }
    return {
        "season": invite_season(result.season),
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


@invite_answers_router.get("/{code}/answers")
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


@invite_answers_router.post("/{code}/answers")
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


@answers_router.patch("/{answer_id}")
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


@answers_router.delete("/{answer_id}")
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
