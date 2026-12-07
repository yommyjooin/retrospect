"""#47 인수 테스트 도우미: 문자 발송기 선택, 전역 오류 처리, 예외 로그.

계약: `docs/architecture/server-foundation.md` "전역 오류 처리", "예외 로그", `SMS_SENDER`,
`docs/architecture/contracts/auth.md` "실행 환경".
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
구현 내부를 가정하지 않는다. 쓰는 것: `app.sms.ConsoleSender`(계약 이름), `create_app`의 공개 인자,
FastAPI 공개 API(`app.add_api_route`), 표준 `logging`.
"""

from __future__ import annotations

import importlib
import json
import logging
import secrets
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import httpx
import pytest

from tests.acceptance.support import FakeClock
from tests.acceptance.support_log_leaks import assert_no_int_codes
from tests.acceptance.test_auth_leaks import capture_every_logger, record_text

__all__ = [
    "BOOM_PATH",
    "UNAVAILABLE",
    "BoomSwitch",
    "ConsoleSends",
    "LogSpy",
    "RaisingClock",
    "app_records",
    "assert_one_app_line",
    "assert_unavailable_without",
    "attach_boom_route",
    "is_db_error",
    "is_request_log",
    "marker",
    "patch_console_sender",
    "spy_logs",
]

UNAVAILABLE = {"error": "unavailable"}
BOOM_PATH = "/__acceptance__/boom"


def marker(kind: str) -> str:
    """실행마다 다른 표식. 응답·로그에 나오면 샌 것이다."""
    return f"{kind}-{secrets.token_hex(8)}"


# ---------------------------------------------------------------- ConsoleSender 기록


class ConsoleSends:
    """`ConsoleSender.send`로 들어온 `(to_e164, text)`. 여러 스레드에서 불려도 안전하다."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []
        self._lock = threading.Lock()

    def add(self, to_e164: str, text: str) -> None:
        with self._lock:
            self.sent.append((to_e164, text))

    def to(self) -> list[str]:
        with self._lock:
            return [t for t, _ in self.sent]

    def texts_to(self, to_e164: str) -> list[str]:
        with self._lock:
            return [text for t, text in self.sent if t == to_e164]


def patch_console_sender(monkeypatch: pytest.MonkeyPatch) -> ConsoleSends:
    """`app.sms.ConsoleSender.send`(계약 이름)를 기록 함수로 바꾼다. 어느 인스턴스든 여기 모인다."""
    from app.sms import ConsoleSender

    sends = ConsoleSends()

    async def record(self: ConsoleSender, to_e164: str, text: str) -> None:
        sends.add(to_e164, text)

    monkeypatch.setattr(ConsoleSender, "send", record)
    return sends


# ---------------------------------------------------------------- 예외를 일으키는 공개 주입점


class RaisingClock(FakeClock):
    """`exc`가 있으면 불릴 때마다 그 예외를 올리는 시계(`create_app(clock=...)`)."""

    def __init__(self, start: datetime | None = None) -> None:
        if start is None:
            super().__init__()
        else:
            super().__init__(start)
        self.exc: BaseException | None = None

    def __call__(self) -> datetime:
        if self.exc is not None:
            raise self.exc
        return self.now


@dataclass
class BoomSwitch:
    """테스트 전용 라우트가 올릴 예외."""

    exc: BaseException | None = None


def attach_boom_route(app: Any, switch: BoomSwitch) -> None:
    """`GET BOOM_PATH`: `switch.exc`를 그대로 올리는 라우트를 FastAPI 공개 API로 붙인다.

    트랜잭션 밖, 어느 엔드포인트 코드도 거치지 않는 "잡히지 않은 예외"를 만든다.
    """

    async def boom() -> dict[str, str]:
        if switch.exc is not None:
            raise switch.exc
        return {"boom": "off"}

    app.add_api_route(BOOM_PATH, boom, methods=["GET"])


# ---------------------------------------------------------------- 예외 분류 (계약 그대로)


def is_db_error(exc: BaseException) -> bool:
    """계약: DB 오류 = `sqlalchemy.exc.SQLAlchemyError` 또는 `OSError`의 인스턴스."""
    from sqlalchemy.exc import SQLAlchemyError

    return isinstance(exc, SQLAlchemyError | OSError)


# ---------------------------------------------------------------- 로그 수집


@dataclass
class LogSpy:
    records: list[logging.LogRecord]

    def app(self) -> list[logging.LogRecord]:
        return app_records(self.records)

    def app_at_least_warning(self) -> list[logging.LogRecord]:
        """`app` 아래 WARNING 이상 기록. 요청 로그 줄(#80)은 뺀다(아래 `is_request_log`)."""
        return [r for r in self.app() if r.levelno >= logging.WARNING and not is_request_log(r)]

    def text(self) -> str:
        return "\n".join(record_text(r) for r in self.records)


@contextmanager
def spy_logs() -> Iterator[LogSpy]:
    """모든 로거의 모든 레벨 기록을 모은다(`test_auth_leaks.capture_every_logger`)."""
    with capture_every_logger() as handler:
        spy = LogSpy(handler.records)
        yield spy


def is_request_log(record: logging.LogRecord) -> bool:
    """`contracts/events-and-logs.md`의 요청 로그 줄(`log_kind: "request"`)인가.

    요청 로그는 `500` 이상이면 `WARNING`이라 "예외 로그 한 줄"(server-foundation)과 따로 센다.
    요청 로그인지는 `app.logs.format_record`의 줄로만 정해진다. 그 모듈이 없으면(#80 이전 구현)
    요청 로그도 없다.
    """
    try:
        logs = importlib.import_module("app.logs")
    except ModuleNotFoundError:
        return False
    line = json.loads(logs.format_record(record))
    return isinstance(line, dict) and line.get("log_kind") == "request"


def app_records(records: list[logging.LogRecord]) -> list[logging.LogRecord]:
    """계약: `app` 로거 아래(`app` 또는 `app.`로 시작하는 이름)의 기록."""
    return [r for r in records if r.name == "app" or r.name.startswith("app.")]


def assert_one_app_line(
    spy: LogSpy,
    *,
    level: int,
    type_names: set[str],
    forbidden: list[str],
    app_only: list[str] | None = None,
    codes: list[str] | None = None,
) -> logging.LogRecord:
    """`app` 로거 아래 WARNING 이상 기록이 정확히 하나이고 계약의 모양인지 확인한다.

    - 등급이 `level`.
    - 메시지(`getMessage()`)에 `type_names` 중 하나(예외 종류 이름)가 들어 있다.
    - `exc_info`, `exc_text`, `stack_info`가 없다(트레이스백 없음). 표준 출력 줄의 `stack`
      (메시지 없는 스택, events-and-logs.md "서버 오류 로그")은 이 검사 밖이다.
    - `forbidden`(예외 메시지 등)이 모든 로거의 어떤 기록에도(인자·추가 필드 포함) 없다.
    - `app_only`(SQL, 파라미터 등)가 `app` 아래 기록에 없다. 모든 로거를 DEBUG로 낮추면
      SQLAlchemy 엔진 로거가 SQL과 파라미터를 남기므로(테스트가 켠 것) 그 로거는 보지 않는다.
    - 모든 로거의 어떤 기록에도 트레이스백(`exc_info`)이 없다.
    - `codes`(인증번호)가 모든 로거의 어떤 기록에도 정수로 남지 않았다(`support_log_leaks`, #55).
    """
    lines = spy.app_at_least_warning()
    shown = [(r.name, r.levelname, r.getMessage()) for r in lines]
    assert len(lines) == 1, f"`app` 아래 WARNING 이상 기록은 정확히 한 줄이어야 한다: {shown}"
    rec = lines[0]
    assert rec.levelno == level, (logging.getLevelName(level), shown)
    msg = rec.getMessage()
    assert any(name in msg for name in type_names), (sorted(type_names), msg)
    assert rec.exc_info is None, "exc_info(트레이스백)를 남기지 않는다"
    assert rec.exc_text is None, "exc_text(트레이스백)를 남기지 않는다"
    assert rec.stack_info is None, "stack_info를 남기지 않는다"
    everything = spy.text()
    for secret in forbidden:
        assert secret not in everything, f"로그에 {secret!r}가 나옴"
    app_text = "\n".join(record_text(r) for r in spy.app())
    for secret in app_only or []:
        assert secret not in app_text, f"`app` 로그에 {secret!r}가 나옴"
    tracebacks = [r for r in spy.records if r.exc_info and r.exc_info[1] is not None]
    assert tracebacks == [], [(r.name, r.getMessage()) for r in tracebacks]
    if codes is not None:
        assert_no_int_codes(spy.records, codes)
    return rec


def assert_unavailable_without(r: httpx.Response, forbidden: list[str]) -> None:
    """`503 {"error": "unavailable"}` JSON이고, 본문·헤더에 `forbidden`이 없다."""
    assert r.status_code == 503, (r.status_code, r.text)
    assert r.headers.get("content-type", "").startswith("application/json"), r.headers
    assert r.json() == UNAVAILABLE, r.text
    exposed = r.text + "\n" + repr(sorted(r.headers.multi_items()))
    for secret in forbidden:
        assert secret not in exposed, f"응답에 {secret!r}가 나옴"
