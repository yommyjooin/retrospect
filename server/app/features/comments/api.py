"""`/answers/{answer_id}/comments`(GET, POST), `/comments/{comment_id}`(DELETE, PATCH)
(docs/architecture/contracts/comments.md).

모두 로그인이 필요하다. 인증은 경로의 다른 검사(UUID 형식, 존재 여부)보다 먼저다
(`app.features.auth.logged_in`). UUID가 아닌 경로는 DB를 보지 않고 `404 not_found`다.
오류 본문은 `{"error": "<코드>"}` 하나의 키다. 응답과 로그에 한마디 본문·번호를 담지 않는다
(로그에는 예외 종류 이름만 남긴다). 행동 이벤트 이름은 계약 밖이라 만들지 않는다.

DB 준비 상태와 시계는 answers 기능과 같은 것을 쓴다(`app.state.answers`). 답이 준비되지 않으면
이 엔드포인트도 `503`이다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서 `Response`를 직접 돌려준다.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.http import error, json_object, not_found, too_many_requests
from app.core.openapi import (
    CLOSED,
    NOT_FOUND_DOC,
    TOO_MANY_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    request_body,
)
from app.core.text import parse_uuid
from app.features.answers import AnswerDeps, IconDoc
from app.features.auth import logged_in
from app.features.comments import service

_WHAT = "comment"

# 계약의 오류 코드 → 상태 코드. `unauthorized`·`forbidden`·`unavailable`은 인증이 낸다.
_STATUS: Final = {
    "invalid_body": 400,
    "invalid_comment_body": 400,
    "not_participant": 403,
    "not_found": 404,
    "not_revealed": 409,
    "nickname_required": 409,
}

_CommentItem = create_model(
    "CommentItem",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    answer_id=(uuid.UUID, ...),
    author_nickname=(str, Field(description="쓴 계정의 지금 닉네임")),
    author_icon=(IconDoc, Field(description="쓴 계정의 지금 아이콘")),
    created_at=(datetime, ...),
    body=(str, ...),
    is_mine=(bool, Field(description="쓴 계정이 보는 계정이면 true")),
    is_hidden=(
        bool | None,
        Field(description="보는 계정이 답 주인이면 true/false. 그 밖의 계정(쓴 계정 포함)은 null"),
    ),
)
_CommentList = create_model("CommentList", __config__=CLOSED, items=(list[_CommentItem], ...))
_NewComment = create_model("NewComment", body=(str, Field(description="앞뒤 공백을 지운 1-200자")))
_CommentHidden = create_model("CommentHidden", is_hidden=(bool, ...))

comments_router = APIRouter()


def _deps(request: Request) -> AnswerDeps | None:
    deps: AnswerDeps | None = getattr(request.app.state, "answers", None)
    return deps


def _refused(code: str | service._TooManyRequests) -> JSONResponse:
    if isinstance(code, service._TooManyRequests):
        return too_many_requests(code.retry_after)
    return error(_STATUS[code], code)


@comments_router.get(
    "/answers/{answer_id}/comments",
    response_model=_CommentList,
    responses={
        **UNAUTHORIZED_DOC,
        403: {"description": "`not_participant`"},
        404: {"description": "`not_found`"},
        409: {"description": "`not_revealed`"},
        **UNAVAILABLE_DOC,
    },
)
async def list_comments(request: Request, answer_id: str) -> Response:
    """한 답의 한마디. 시즌 행을 잠그지 않는다(contracts/comments.md "성능과 동시성")."""
    wanted = parse_uuid(answer_id)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> list[dict[str, Any]] | str:
        if wanted is None:
            return "not_found"
        return await service.list_comments(session, wanted, user_id, now)

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return _refused(result)
    return JSONResponse({"items": result})


@comments_router.post(
    "/answers/{answer_id}/comments",
    status_code=201,
    response_model=_CommentItem,
    responses={
        400: {"description": "`invalid_body`, `invalid_comment_body`"},
        **UNAUTHORIZED_DOC,
        403: {"description": "`not_participant`"},
        **NOT_FOUND_DOC,
        409: {"description": "`not_revealed`, `nickname_required`"},
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_NewComment),
)
async def create_comment(request: Request, answer_id: str) -> Response:
    """답에 한마디 쓰기(남의 답과 내 답). 429는 `Retry-After`가 붙는다.
    계정 행 `FOR SHARE`(인증 기본값) → `RETC` → 시즌 → 답 순서다
    (`service.create_comment`)."""
    wanted = parse_uuid(answer_id)
    payload = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | str | service._TooManyRequests:
        if wanted is None:
            return "not_found"
        return await service.create_comment(session, wanted, user_id, payload, now)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, str | service._TooManyRequests):
        return _refused(result)
    return JSONResponse(result, status_code=201)


@comments_router.delete(
    "/comments/{comment_id}",
    status_code=204,
    responses={**UNAUTHORIZED_DOC, **NOT_FOUND_DOC, **UNAVAILABLE_DOC},
)
async def delete_comment(request: Request, comment_id: str) -> Response:
    """내가 쓴 한마디 지우기. 한 문장이라 계정 행을 잠그지 않는다."""
    wanted = parse_uuid(comment_id)

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> bool:
        if wanted is None:
            return False
        return await service.delete_comment(session, wanted, user_id)

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if not result:
        return not_found()
    return Response(status_code=204)


@comments_router.patch(
    "/comments/{comment_id}",
    response_model=_CommentItem,
    responses={
        400: {"description": "`invalid_body`"},
        **UNAUTHORIZED_DOC,
        **NOT_FOUND_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_CommentHidden),
)
async def set_comment_hidden(request: Request, comment_id: str) -> Response:
    """내 답에 달린 남의 한마디 숨기기·다시 보이기. 한 문장이라 계정 행을 잠그지 않는다."""
    wanted = parse_uuid(comment_id)
    payload = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | str:
        if wanted is None:
            return "not_found"
        return await service.set_comment_hidden(session, wanted, user_id, payload)

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return _refused(result)
    return JSONResponse(result)
