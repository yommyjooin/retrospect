"""로그인이 필요한 JSON 엔드포인트의 공통 처리.

대상: `/seasons*`, `/me/*`, `/invites/{code}/*`, `/answers/*`.

인증 순서(contracts/seasons.md "실행 환경", contracts/answers.md "공통"): 준비 안 됨(503) →
Authorization 형식(401) → 시계가 naive면 503 → 세션 조회(DB 오류 503, 모르는·만료된 토큰 401) →
엔드포인트별 검사. 세션 조회와 엔드포인트의 처리는 한 트랜잭션이다.

세션을 찾은 뒤 그 계정 행을 잠근다(기본 `FOR KEY SHARE`, 계정 행을 바꾸거나 지우는 요청은
`FOR UPDATE`). 계정 삭제(`app.services.account_delete`)는 계정 행을 `FOR UPDATE`로 잠그므로, 같은
계정의 다른 요청과 겹치면 한쪽이 끝날 때까지 기다린다. 삭제가 먼저 커밋되면 기다리던 요청은 행이
없어 401이다(답 작성·시즌 만들기가 지워진 계정으로 행을 남기거나 503이 되지 않는다). 잠금 순서는
계정 행 → advisory lock → 데이터 행이다.
예외: 로그인 확인(`/auth/otp/verify`)은 번호 advisory lock을 먼저 잡고 세션 INSERT의 FK 검사로
계정 행에 KEY SHARE를 건다. 같은 번호의 계정 삭제와 겹치면 교착으로 한쪽이 503일 수 있다(#39).

실패 응답과 로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문·닉네임은 넣지 않는다.
예외 때문에 503이 되면 `log_failure`로 한 줄을 남긴다(server-foundation "예외 로그", #47).
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any, Final, Literal, Protocol

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import User
from app.services.auth import require_aware, session_user_id

logger = logging.getLogger(__name__)

Clock = Callable[[], datetime]

# 세션 계정 행 잠금. "share" = FOR KEY SHARE(행을 지우는 것만 막는다), "exclusive" = FOR UPDATE.
AccountLock = Literal["share", "exclusive"]

# 형식이 맞는 토큰: 스킴 이름이 대소문자 구분 없이 Bearer, 공백 1개 이상, 그 뒤 공백 아닌 글자로
# 시작하는 나머지. auth 라우터(token68만 받음)보다 넓다. 맞지 않는 토큰은 세션 조회에서 401이 된다.
_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +(\S.*)", re.DOTALL)


class Deps(Protocol):
    """시작할 때 준비가 끝난 것들(DB 세션 공장과 시계)."""

    @property
    def sessionmaker(self) -> async_sessionmaker[AsyncSession]: ...

    @property
    def clock(self) -> Clock: ...


class Unavailable(Exception):
    """시각을 판단할 수 없거나 DB를 거치는 처리 중 실패. 응답은 503."""


class _Unauthorized:
    """세션이 없거나 만료됐다. 응답은 401."""


def log_failure(what: str, exc: BaseException) -> None:
    """예외 때문에 503이 될 때 남기는 기록 한 줄(server-foundation "예외 로그").

    등급: DB 오류(`SQLAlchemyError` 또는 `OSError` 인스턴스)는 WARNING, 그 밖은 ERROR.
    메시지에는 `what`(코드에 박힌 이름)과 예외 종류 이름만 넣는다. 예외 메시지(`str(exc)`)와
    트레이스백(`exc_info`)은 넣지 않는다.
    드라이버 예외를 SQLAlchemy가 감싸지 않은 채 받으면 ERROR다.
    """
    level = logging.WARNING if isinstance(exc, SQLAlchemyError | OSError) else logging.ERROR
    logger.log(level, "%s request failed (%s)", what, type(exc).__name__)


def error(status: int, code: str, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"error": code}, status_code=status, headers=headers)


def unavailable() -> JSONResponse:
    return error(503, "unavailable")


def unauthorized() -> JSONResponse:
    return error(401, "unauthorized", {"WWW-Authenticate": "Bearer"})


def not_found() -> JSONResponse:
    return error(404, "not_found")


def bearer_token(header: str | None) -> str | None:
    if header is None:
        return None
    match = _BEARER.fullmatch(header)
    return match.group(1) if match else None


def current_time(clock: Clock, what: str) -> datetime:
    """`clock()`. naive이거나 시계가 실패하면 `Unavailable`."""
    failure: Exception
    try:
        return require_aware(clock())
    except Exception as exc:  # naive 값(ValueError, 그래서 ERROR) 또는 시계 자체의 오류
        failure = exc
    log_failure(what, failure)
    raise Unavailable


async def in_transaction[T](
    deps: Deps, work: Callable[[AsyncSession], Awaitable[T]], what: str
) -> T:
    """`work`를 한 트랜잭션에서 실행하고 커밋한다. 어떤 실패든 `Unavailable`."""
    failure: Exception
    try:
        async with deps.sessionmaker.begin() as session:
            return await work(session)
    except Exception as exc:  # DB 접속 실패, SQL 오류, 코드 생성기 오류 등은 모두 같은 503
        failure = exc
    # except 밖에서 올려 원래 예외(SQL과 파라미터가 실려 있다)를 연결하지 않는다.
    # 등급은 예외 종류로 나눈다(DB 오류 WARNING, 코드 생성기 등의 프로그래밍 오류 ERROR).
    log_failure(what, failure)
    raise Unavailable


async def json_object(request: Request) -> dict[str, Any] | None:
    """본문이 JSON 객체면 그 dict. 비었거나 깨졌거나 객체가 아니면 None."""
    raw = await request.body()
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):  # 깨진 JSON, UTF-8 아님, 너무 깊음
        return None
    return data if isinstance(data, dict) else None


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
