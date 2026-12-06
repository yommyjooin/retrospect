"""로그인이 필요한 JSON 엔드포인트의 세션 확인.

대상: `/seasons*`, `/me/*`, `/invites/{code}/*`, `/answers/*`.

인증 순서(contracts/seasons.md "실행 환경", contracts/answers.md "공통"): 준비 안 됨(503) →
Authorization 형식(401) → 시계가 naive면 503 → 세션 조회(DB 오류 503, 모르는·만료된 토큰 401) →
엔드포인트별 검사. 세션 조회와 엔드포인트의 처리는 한 트랜잭션이다.

세션을 찾은 뒤 그 계정 행을 잠근다(기본 `FOR KEY SHARE`, 계정 행을 바꾸거나 지우는 요청은
`FOR UPDATE`). 계정 삭제(`app.services.account_delete`)는 계정 행을 `FOR UPDATE`로 잠그므로, 같은
계정의 다른 요청과 겹치면 한쪽이 끝날 때까지 기다린다. 삭제가 먼저 커밋되면 기다리던 요청은 행이
없어 401이다(답 작성·시즌 만들기가 지워진 계정으로 행을 남기거나 503이 되지 않는다). 잠금 순서는
계정 행 → advisory lock → 데이터 행이다. 세션이 없는 로그인 확인(`/auth/otp/verify`)도 번호의
계정 행을 `FOR KEY SHARE`로 먼저 잡고 번호 잠금을 잡아 같은 순서를 지킨다(`app.services.auth`, #39).

실패 응답과 로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문·닉네임은 넣지 않는다.

계약 경로 `app.api.common`의 `log_failure`, `read_page`, `encode_cursor`(server-foundation
"예외 로그", contracts/answers.md "페이지 나누기")와 나머지 HTTP 도우미는 `app.core.http`에 정의가
있고 여기서 다시 내보낸다.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Final, Literal

from fastapi import Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.http import (
    Deps,
    Unavailable,
    current_time,
    encode_cursor,
    error,
    in_transaction,
    json_object,
    log_failure,
    not_found,
    read_page,
    unauthorized,
    unavailable,
)
from app.db.models import User
from app.services.auth import session_user_id

__all__ = [
    "AccountLock",
    "Deps",
    "Unavailable",
    "bearer_token",
    "current_time",
    "encode_cursor",
    "error",
    "in_transaction",
    "json_object",
    "lock_account",
    "log_failure",
    "logged_in",
    "not_found",
    "read_page",
    "unauthorized",
    "unavailable",
]

# 세션 계정 행 잠금. "share" = FOR KEY SHARE(행을 지우는 것만 막는다), "exclusive" = FOR UPDATE.
AccountLock = Literal["share", "exclusive"]

# 형식이 맞는 토큰: 스킴 이름이 대소문자 구분 없이 Bearer, 공백 1개 이상, 그 뒤 공백 아닌 글자로
# 시작하는 나머지. auth 라우터(token68만 받음)보다 넓다. 맞지 않는 토큰은 세션 조회에서 401이 된다.
_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +(\S.*)", re.DOTALL)


class _Unauthorized:
    """세션이 없거나 만료됐다. 응답은 401."""


def bearer_token(header: str | None) -> str | None:
    if header is None:
        return None
    match = _BEARER.fullmatch(header)
    return match.group(1) if match else None


async def logged_in[T](
    request: Request,
    deps: Deps | None,
    work: Callable[[AsyncSession, uuid.UUID, datetime], Awaitable[T]],
    what: str,
    account_lock: AccountLock = "share",
) -> T | Response:
    """준비·헤더·시계를 확인하고, 한 트랜잭션에서 세션 계정을 찾아 잠근 뒤 `work`를 부른다."""
    if deps is None:
        return unavailable()
    token = bearer_token(request.headers.get("authorization"))
    if token is None:
        return unauthorized()
    try:
        now = current_time(deps.clock, what)
    except Unavailable:
        return unavailable()

    async def run(session: AsyncSession) -> T | _Unauthorized:
        user_id = await session_user_id(session, token, now)
        if user_id is None or not await lock_account(session, user_id, account_lock):
            return _Unauthorized()
        return await work(session, user_id, now)

    try:
        result = await in_transaction(deps, run, what)
    except Unavailable:
        return unavailable()
    if isinstance(result, _Unauthorized):
        return unauthorized()
    return result


async def lock_account(session: AsyncSession, user_id: uuid.UUID, mode: AccountLock) -> bool:
    """계정 행을 트랜잭션 끝까지 잠근다. 행이 없으면(그사이 삭제됨) False."""
    stmt = select(User.id).where(User.id == user_id)
    if mode == "exclusive":
        stmt = stmt.with_for_update()
    else:
        stmt = stmt.with_for_update(read=True, key_share=True)
    return await session.scalar(stmt) is not None
