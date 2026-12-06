"""로그인이 필요한 JSON 엔드포인트의 공통 처리.

대상: `/seasons*`, `/me/*`, `/invites/{code}/*`, `/answers/*`.

인증 순서(contracts/seasons.md "실행 환경", contracts/answers.md "공통"): 준비 안 됨(503) →
쿠키 출처의 상태 변경 요청이면 CSRF(403) → Authorization 형식·세션 쿠키(401) → 시계가 naive면
503 → 세션 조회(DB 오류 503, 모르는·만료된 토큰 401) → 엔드포인트별 검사. 세션 조회와
엔드포인트의 처리는 한 트랜잭션이다. 인증 출처(Bearer 또는 `__Host-session` 쿠키)와 CSRF는
`app.api.web_session`이 판단한다(contracts/auth.md "웹 세션", #80). 쿠키 출처의 401은 쿠키
지우기를 붙인다.

세션을 찾은 뒤 그 계정 행을 잠근다(기본 `FOR KEY SHARE`, 계정 행을 바꾸거나 지우는 요청은
`FOR UPDATE`). 계정 삭제(`app.services.account_delete`)는 계정 행을 `FOR UPDATE`로 잠그므로, 같은
계정의 다른 요청과 겹치면 한쪽이 끝날 때까지 기다린다. 삭제가 먼저 커밋되면 기다리던 요청은 행이
없어 401이다(답 작성·시즌 만들기가 지워진 계정으로 행을 남기거나 503이 되지 않는다). 잠금 순서는
계정 행 → advisory lock → 데이터 행이다. 세션이 없는 로그인 확인(`/auth/otp/verify`)도 번호의
계정 행을 `FOR KEY SHARE`로 먼저 잡고 번호 잠금을 잡아 같은 순서를 지킨다(`app.services.auth`, #39).

실패 응답과 로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문·닉네임은 넣지 않는다.

예외 때문에 503이 되면 `log_failure`로 한 줄을 남긴다(server-foundation "예외 로그", #47).

페이지 나누기(contracts/answers.md "페이지 나누기"): `read_page`가 `limit`·`cursor`를 읽고
`encode_cursor`가 커서를 만든다. 커서는 서명하지 않고 위치(`created_at`, `id`)만 담는다:
epoch부터의 마이크로초(부호 있는 8바이트 big-endian) + UUID 16바이트 = 24바이트를 base64url로
적은 32글자(패딩 없음). `GET /seasons`와 `GET /invites/{code}/answers`가 같은 형식을 쓴다.
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import re
import traceback
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any, Final, Literal, Protocol

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.datastructures import QueryParams

from app.api.web_session import session_gate
from app.db.models import User
from app.services.auth import require_aware, session_user_id

logger = logging.getLogger(__name__)

Clock = Callable[[], datetime]

# `app.logs.format_record`가 읽는 레코드 속성 이름(그 모듈의 `_LINE_ATTR`와 같다). 새 공개 이름을
# 만들지 않으려고 import하지 않고 같은 값을 둔다. 같은지는 단위 테스트
# `tests/unit/test_logs_internals.py`가 본다.
_LINE_ATTR: Final = "_retro_line"

# 세션 계정 행 잠금. "share" = FOR KEY SHARE(행을 지우는 것만 막는다), "exclusive" = FOR UPDATE.
AccountLock = Literal["share", "exclusive"]

# 형식이 맞는 토큰: 스킴 이름이 대소문자 구분 없이 Bearer, 공백 1개 이상, 그 뒤 공백 아닌 글자로
# 시작하는 나머지. auth 라우터(token68만 받음)보다 넓다. 맞지 않는 토큰은 세션 조회에서 401이 된다.
_BEARER: Final = re.compile(r"[Bb][Ee][Aa][Rr][Ee][Rr] +(\S.*)", re.DOTALL)

# 페이지 나누기. `[0-9]`는 ASCII 숫자만이다(`str.isdigit`, `int()`는 유니코드 숫자와 `_`도 받는다).
_ASCII_DIGITS: Final = re.compile(r"[0-9]+")
_CURSOR_MAX: Final = 200
_CURSOR_SHAPE: Final = re.compile(r"[A-Za-z0-9_-]{32}")
_EPOCH: Final = datetime(1970, 1, 1, tzinfo=UTC)
_ONE_US: Final = timedelta(microseconds=1)

_Position = tuple[datetime, uuid.UUID]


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
    트레이스백(`exc_info`)은 넣지 않는다. 표준 출력 줄(#80)에는 메시지 줄을 뺀 스택이 `stack`으로
    들어간다(예외 객체가 아니라 문자열만 레코드에 실는다).
    드라이버 예외를 SQLAlchemy가 감싸지 않은 채 받으면 ERROR다.
    """
    level = logging.WARNING if isinstance(exc, SQLAlchemyError | OSError) else logging.ERROR
    # 표준 출력 줄(`app.logs.format_record`)의 `server_error` 필드.
    line = {
        "log_kind": "server_error",
        "failure": what,
        "exception": type(exc).__qualname__,
        "stack": _stack(exc),
    }
    logger.log(level, "%s request failed (%s)", what, type(exc).__name__, extra={_LINE_ATTR: line})


_STACK_HEAD: Final = "Traceback (most recent call last):\n"


def _stack(exc: BaseException) -> str:
    """`exc` 자신의 프레임만 담은 트레이스백. 마지막 줄은 예외 종류 이름 하나(메시지 없음).

    연결된 예외(`__cause__`, `__context__`)·노트·지역 변수 값은 넣지 않는다
    (contracts/events-and-logs.md "스택"). 프레임을 읽지 못하면 첫 줄과 마지막 줄만.
    """
    try:
        frames = traceback.StackSummary.extract(
            traceback.walk_tb(exc.__traceback__), capture_locals=False
        ).format()
    except Exception:  # 소스 줄을 읽지 못하는 등: 프레임 없이
        frames = []
    return _STACK_HEAD + "".join(frames) + type(exc).__qualname__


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
    gate = session_gate(request, bearer_token)
    if isinstance(gate, Response):
        return gate
    token = gate.token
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
        return gate.unauthorized()
    return result


async def lock_account(session: AsyncSession, user_id: uuid.UUID, mode: AccountLock) -> bool:
    """계정 행을 트랜잭션 끝까지 잠근다. 행이 없으면(그사이 삭제됨) False."""
    stmt = select(User.id).where(User.id == user_id)
    if mode == "exclusive":
        stmt = stmt.with_for_update()
    else:
        stmt = stmt.with_for_update(read=True, key_share=True)
    return await session.scalar(stmt) is not None


# ---------------------------------------------------------------- 페이지 나누기


def _limit(values: list[str], default: int, maximum: int) -> int | None:
    if not values:
        return default
    if len(values) > 1 or _ASCII_DIGITS.fullmatch(values[0]) is None:
        return None
    digits = values[0].lstrip("0")
    # 아주 긴 수는 `int()`의 자릿수 제한(ValueError)에 닿기 전에 범위 밖으로 본다.
    if len(digits) > len(str(maximum)):
        return None
    n = int(digits or "0")
    return n if 1 <= n <= maximum else None


def _decode_cursor(raw: str) -> _Position | None:
    """`encode_cursor`가 만든 모양이면 그 위치. 아니면 None."""
    if _CURSOR_SHAPE.fullmatch(raw) is None:
        return None
    try:
        data = base64.b64decode(raw, altchars=b"-_", validate=True)
    except (binascii.Error, ValueError):
        return None
    if len(data) != 24:
        return None
    micros = int.from_bytes(data[:8], "big", signed=True)
    try:
        at = _EPOCH + micros * _ONE_US
    except OverflowError:  # datetime 범위(1~9999년) 밖
        return None
    return at, uuid.UUID(bytes=data[8:])


def read_page(
    params: QueryParams, *, default: int, maximum: int
) -> tuple[int, _Position | None] | str:
    """`limit`·`cursor` 쿼리. 성공이면 `(limit, after)`.

    실패면 `"invalid_limit"` 또는 `"invalid_cursor"`.

    `limit`을 먼저 본다. 같은 이름이 여러 번이면 그 이름의 오류다. 예외를 올리지 않는다.
    """
    limit = _limit(params.getlist("limit"), default, maximum)
    if limit is None:
        return "invalid_limit"
    cursors = params.getlist("cursor")
    if not cursors:
        return limit, None
    if len(cursors) > 1 or not 1 <= len(cursors[0]) <= _CURSOR_MAX:
        return "invalid_cursor"
    after = _decode_cursor(cursors[0])
    if after is None:
        return "invalid_cursor"
    return limit, after


def encode_cursor(created_at: datetime, item_id: uuid.UUID) -> str:
    """정렬 순서에서 (`created_at`, `item_id`) 다음이라는 위치. 32글자."""
    micros = (created_at - _EPOCH) // _ONE_US
    data = micros.to_bytes(8, "big", signed=True) + item_id.bytes
    return base64.urlsafe_b64encode(data).decode("ascii")
