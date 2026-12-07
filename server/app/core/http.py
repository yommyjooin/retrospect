"""기능을 모르는 HTTP 도우미 (server-foundation "`app.core.http`").

- 오류 응답은 `{"error": <코드>}` 하나의 키다. 예외 메시지를 넣지 않는다.
- 요청 하나는 트랜잭션 하나다(`in_transaction`). 예외 때문에 503이 되면 `log_failure`로 한 줄을
  남긴다(server-foundation "예외 로그", #47). 실패 응답과 로그에는 예외 종류 이름만 남긴다.
- 세션 확인(`logged_in`)은 auth 기능에 있다(`app.features.auth`).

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
from typing import Any, Final, Protocol

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.datastructures import QueryParams

from app.core.clock import Clock, require_aware

# 로거 이름은 계약이 정한다(server-foundation "예외 로그": 로거 `app.api.common`). 정의가 이 모듈로
# 옮겨 왔어도 바꾸지 않는다. 이 로거는 `log_failure`만 쓴다.
_logger = logging.getLogger("app.api.common")

# `app.logs.format_record`가 읽는 레코드 속성 이름(그 모듈의 `_LINE_ATTR`와 같다). 새 공개 이름을
# 만들지 않으려고 import하지 않고 같은 값을 둔다. 같은지는 단위 테스트
# `tests/unit/test_logs_internals.py`가 본다.
_LINE_ATTR: Final = "_retro_line"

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


def log_failure(what: str, exc: BaseException) -> None:
    """예외 때문에 503이 될 때 남기는 기록 한 줄(server-foundation "예외 로그").

    등급: DB 오류(`SQLAlchemyError` 또는 `OSError` 인스턴스)는 WARNING, 그 밖은 ERROR.
    메시지에는 `what`(코드에 박힌 이름)과 예외 종류 이름만 넣는다. 예외 메시지(`str(exc)`)와
    트레이스백(`exc_info`)은 넣지 않는다. 표준 출력 줄(#80)에는 메시지 줄을 뺀 스택이 `stack`으로
    들어간다(예외 객체가 아니라 문자열만 레코드에 싣는다).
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
    _logger.log(level, "%s request failed (%s)", what, type(exc).__name__, extra={_LINE_ATTR: line})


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


def too_many_requests(retry_after: int) -> JSONResponse:
    return error(429, "too_many_requests", {"Retry-After": str(retry_after)})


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


def iso(value: datetime) -> str:
    """응답의 시각: UTC로 바꾼 ISO 8601."""
    return value.astimezone(UTC).isoformat()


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
