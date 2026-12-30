"""`/me/notices*`(GET 둘, POST 넷)와 `POST /answers/{answer_id}/comments/seen`
(docs/architecture/contracts/notifications.md).

모두 로그인이 필요하다(`app.features.auth.logged_in`: 인증, CSRF, `X-Account`). 오류 본문은
`{"error": "<코드>"}` 하나의 키다. 로그에는 예외 종류 이름만 남긴다. DB 준비 상태와 시계는 answers
기능과 같은 것을 쓴다(`app.state.answers`).

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서 `Response`를 직접 돌려준다.
"""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.http import error, json_object, not_found, unauthorized
from app.core.openapi import CLOSED, UNAUTHORIZED_DOC, UNAVAILABLE_DOC, request_body
from app.core.text import parse_uuid
from app.features.answers import AnswerDeps, IconDoc
from app.features.auth import logged_in
from app.features.notices import service

_WHAT = "notice"
_KINDS: Final = ("revealed", "comment")

_RevealedNotice = create_model(
    "RevealedNotice",
    __config__=CLOSED,
    kind=(str, Field(json_schema_extra={"enum": ["revealed"]})),
    at=(datetime, ...),
    is_new=(bool, ...),
    season_id=(uuid.UUID, ...),
    season_title=(str, ...),
    invite_code=(str, Field(description="보여주는 형 `XXXX-XXXX`")),
)
_CommentNotice = create_model(
    "CommentNotice",
    __config__=CLOSED,
    kind=(str, Field(json_schema_extra={"enum": ["comment"]})),
    at=(datetime, ...),
    is_new=(bool, ...),
    season_id=(uuid.UUID, ...),
    season_title=(str, ...),
    answer_id=(uuid.UUID, ...),
    question_text=(str, ...),
    author_nickname=(str, ...),
    author_icon=(IconDoc, ...),
    has_other_authors=(bool, ...),
)
_NoticeList = create_model(
    "NoticeList",
    __config__=CLOSED,
    items=(list[_RevealedNotice | _CommentNotice], ...),
    generated_at=(datetime, ...),
)
_NoticeDot = create_model("NoticeDot", __config__=CLOSED, has_new=(bool, ...))
_Opened = create_model("NoticesOpened", opened_at=(datetime, ...))
_Dismiss = create_model(
    "NoticeDismiss",
    kind=(str, Field(json_schema_extra={"enum": list(_KINDS)})),
    id=(str, Field(description="`season_id`(revealed) 또는 `answer_id`(comment)")),
    at=(datetime, Field(description="화면에 보인 그 줄의 `at`")),
)
_Restore = create_model(
    "NoticeRestore",
    kind=(str, Field(json_schema_extra={"enum": list(_KINDS)})),
    id=(str, ...),
)
_Clear = create_model(
    "NoticesClear", through=(datetime, Field(description="화면에 보인 목록의 `generated_at`"))
)
_Seen = create_model("CommentsSeen", comment_id=(str, ...))

_WRITE_ERRORS: Final[dict[int | str, dict[str, Any]]] = {
    400: {"description": "`invalid_body`"},
    **UNAUTHORIZED_DOC,
    **UNAVAILABLE_DOC,
}

notices_router = APIRouter()


def _deps(request: Request) -> AnswerDeps | None:
    deps: AnswerDeps | None = getattr(request.app.state, "answers", None)
    return deps


def _invalid_body() -> JSONResponse:
    return error(400, "invalid_body")


def _aware_time(raw: object) -> datetime | None:
    """시간대가 있는 ISO 8601 시각. 아니면 None.

    `fromisoformat`은 끝의 NUL을 받아들이므로 보이는 글자만인지 먼저 본다.
    """
    if not isinstance(raw, str) or not raw.isprintable() or "T" not in raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return None
    return None if parsed.utcoffset() is None else parsed


@notices_router.get(
    "/me/notices",
    response_model=_NoticeList,
    responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC},
)
async def list_notices(request: Request) -> Response:
    """알림 줄 목록(많아야 100줄). 아무것도 바꾸지 않고 계정 행을 잠그지 않는다."""

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> dict[str, Any]:
        return await service.list_notices(session, user_id, now)

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    return JSONResponse(result)


@notices_router.get(
    "/me/notices/dot",
    response_model=_NoticeDot,
    responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC},
)
async def notices_dot(request: Request) -> Response:
    """ "알림" 단추의 점."""

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> bool:
        return await service.has_new_notice(session, user_id, now)

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    return JSONResponse({"has_new": result})


async def _move_time(
    request: Request,
    key: str,
    save: Callable[[AsyncSession, uuid.UUID, datetime, datetime], Awaitable[bool]],
) -> Response:
    """`opened`와 `clear`: 본문의 시각 하나를 내 계정 행에 올린다. 행이 없으면 `401`."""
    payload = await json_object(request)

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> Response:
        value = _aware_time(payload.get(key)) if payload is not None else None
        if value is None:
            return _invalid_body()
        if not await save(session, user_id, value, now):
            return unauthorized()
        return Response(status_code=204)

    return await logged_in(request, _deps(request), work, _WHAT, account_lock="none")


@notices_router.post(
    "/me/notices/opened",
    status_code=204,
    responses=_WRITE_ERRORS,
    openapi_extra=request_body(_Opened),
)
async def notices_opened(request: Request) -> Response:
    """모아보기를 연 시각을 남긴다."""
    return await _move_time(request, "opened_at", service.mark_opened)


@notices_router.post(
    "/me/notices/clear",
    status_code=204,
    responses=_WRITE_ERRORS,
    openapi_extra=request_body(_Clear),
)
async def clear_notices(request: Request) -> Response:
    """모두 지우기."""
    return await _move_time(request, "through", service.clear_rows)


def _row_of(payload: dict[str, Any] | None) -> tuple[str, str] | None:
    """본문의 `(kind, id)`. 모양이 틀리면 None."""
    if payload is None:
        return None
    kind, target = payload.get("kind"), payload.get("id")
    if not isinstance(kind, str) or kind not in _KINDS or not isinstance(target, str):
        return None
    return kind, target


@notices_router.post(
    "/me/notices/dismiss",
    status_code=204,
    responses=_WRITE_ERRORS,
    openapi_extra=request_body(_Dismiss),
)
async def dismiss_notice(request: Request) -> Response:
    """줄 하나 지우기. 본문이 맞으면 대상이 무엇이든 `204`다. 계정 행 `FOR KEY SHARE`."""
    payload = await json_object(request)

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> Response:
        row = _row_of(payload)
        at = _aware_time(payload.get("at")) if payload is not None else None
        if row is None or at is None:
            return _invalid_body()
        target = parse_uuid(row[1])
        if target is not None:
            await service.dismiss_row(session, user_id, row[0], target, at, now)
        return Response(status_code=204)

    return await logged_in(request, _deps(request), work, _WHAT)


@notices_router.post(
    "/me/notices/restore",
    status_code=204,
    responses=_WRITE_ERRORS,
    openapi_extra=request_body(_Restore),
)
async def restore_notice(request: Request) -> Response:
    """한 줄 지우기 되돌리기. 계정 행 `FOR KEY SHARE`."""
    payload = await json_object(request)

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> Response:
        row = _row_of(payload)
        if row is None:
            return _invalid_body()
        target = parse_uuid(row[1])
        if target is not None:
            await service.restore_row(session, user_id, row[0], target)
        return Response(status_code=204)

    return await logged_in(request, _deps(request), work, _WHAT)


@notices_router.post(
    "/answers/{answer_id}/comments/seen",
    status_code=204,
    responses={**_WRITE_ERRORS, 404: {"description": "`not_found`"}},
    openapi_extra=request_body(_Seen),
)
async def mark_comments_seen(request: Request, answer_id: str) -> Response:
    """내 답의 한마디 목록이 화면에 보였다. 계정 행 `FOR KEY SHARE`."""
    wanted = parse_uuid(answer_id)
    payload = await json_object(request)

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> Response:
        if wanted is None:
            return not_found()
        raw = payload.get("comment_id") if payload is not None else None
        if not isinstance(raw, str):
            return _invalid_body()
        comment_id = parse_uuid(raw)
        if comment_id is None or not await service.mark_comments_seen(
            session, user_id, wanted, comment_id
        ):
            return not_found()
        return Response(status_code=204)

    return await logged_in(request, _deps(request), work, _WHAT)
