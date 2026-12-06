"""`/me/nickname` 엔드포인트 (docs/architecture/contracts/answers.md "`GET /me/nickname`",
"`PUT /me/nickname`"). #46 옮기는 중의 자리: 다음 커밋에서 accounts 기능으로 옮긴다.

준비 상태와 로그 이름은 답 엔드포인트와 같다(`app.state.answers`, 실패 로그 what `"answer"`).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.http import Deps, error, json_object
from app.core.openapi import CLOSED, UNAUTHORIZED_DOC, UNAVAILABLE_DOC, request_body
from app.features.auth import logged_in
from app.services import nicknames

_WHAT = "answer"

# 계약의 오류 코드 → 상태 코드.
_STATUS: Final = {
    "invalid_body": 400,
    "invalid_nickname": 400,
    "nickname_taken": 409,
}

_MyNickname = create_model(
    "MyNickname",
    __config__=CLOSED,
    nickname=(str | None, Field(description="정한 적 없으면 null")),
)
_SavedNickname = create_model("SavedNickname", __config__=CLOSED, nickname=(str, ...))
_NicknameRequest = create_model("NicknameRequest", nickname=(str, ...))


@dataclass(frozen=True)
class _Refused:
    """계약의 오류 코드 하나. 상태 코드는 `_STATUS`."""

    code: str


nickname_router = APIRouter(prefix="/me")


def _deps(request: Request) -> Deps | None:
    deps: Deps | None = getattr(request.app.state, "answers", None)
    return deps


@nickname_router.get(
    "/nickname", response_model=_MyNickname, responses={**UNAUTHORIZED_DOC, **UNAVAILABLE_DOC}
)
async def get_nickname(request: Request) -> Response:
    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> str | None:
        return await nicknames.get_nickname(session, user_id)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    return JSONResponse({"nickname": result})


@nickname_router.put(
    "/nickname",
    response_model=_SavedNickname,
    responses={
        400: {"description": "`invalid_body`, `invalid_nickname`"},
        **UNAUTHORIZED_DOC,
        409: {"description": "`nickname_taken`"},
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_NicknameRequest),
)
async def put_nickname(request: Request) -> Response:
    body = await json_object(request)

    async def work(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> str | _Refused:
        if body is None:
            return _Refused("invalid_body")
        nickname = nicknames.parse_nickname(body.get("nickname"))
        if nickname is None:
            return _Refused("invalid_nickname")
        saved = await nicknames.set_nickname(session, user_id, nickname)
        if isinstance(saved, nicknames.NicknameTaken):
            return _Refused("nickname_taken")
        return saved

    # 계정 행을 바꾸므로 FOR UPDATE로 잠근다(같은 계정의 답 작성·계정 삭제와 줄 선다).
    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, _Refused):
        return error(_STATUS[result.code], result.code)
    return JSONResponse({"nickname": result})
