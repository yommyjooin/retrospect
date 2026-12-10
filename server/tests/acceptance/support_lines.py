"""#80 인수 테스트 도우미: 구조화 로그 줄, 요청 id, 행동 이벤트.

계약: `docs/architecture/contracts/events-and-logs.md`.
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.

- 줄은 계약대로 `app.logs.format_record(record)`로 만든다. 표준 출력 핸들러처럼 레코드를 받는 순간
  (`emit`, 같은 스레드·같은 컨텍스트)에 만든다. 요청 id처럼 요청 처리 중에만 있는 값을 놓치지 않게.
- 레코드는 루트 로거와 전파하지 않는(`propagate=False`) 로거에 다는 수집기로 받는다. 로거 등급은
  바꾸지 않는다: 앱이 정한 등급 그대로 만들어진 레코드만 본다(운영과 같은 조건).
- `check_line`은 모든 줄에 언제나 참인 계약 문장을 확인한다. 수집한 줄은 모두 이 검사를 거친다.
- 테스트 클라이언트(`httpx`, `httpcore`) 로거의 레코드는 앱 프로세스의 로그가 아니므로(테스트
  쪽이 보낸 요청 주소를 남긴다) 앱 줄 목록과 누출 검사에서 뺀다.
"""

from __future__ import annotations

import importlib
import json
import logging
import re
import secrets
import threading
import uuid
from collections.abc import Callable, Iterator
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass, field
from typing import Any

import httpx

__all__ = [
    "COMMON_KEYS",
    "ER_TYPE",
    "EVENT_BASE_KEYS",
    "EVENT_FIELDS",
    "LOG_KINDS",
    "REQUEST_ID",
    "REQUEST_KEYS",
    "SERVER_ERROR_KEYS",
    "STACK_HEAD",
    "Line",
    "LineCapture",
    "LogsAppFactory",
    "app_logs",
    "assert_no_events",
    "assert_one_event",
    "capture_lines",
    "check_line",
    "commit_fails",
    "format_record",
    "log_failure",
    "request_id_of",
    "request_line_for",
    "stack_lines",
    "token",
]

COMMON_KEYS = frozenset({"severity", "message", "log_kind", "logger", "time"})
LOG_KINDS = frozenset(
    {
        "event",
        "page_view",
        "web_vital",
        "client_error",
        "server_error",
        "request",
        "report_drop",
        "app",
    }
)
SEVERITIES = frozenset({"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"})
REQUEST_KEYS = COMMON_KEYS | {
    "request_id",
    "method",
    "route",
    "status",
    "duration_ms",
    "platform",
    "server_build",
}
EVENT_BASE_KEYS = COMMON_KEYS | {"event", "platform", "server_build"}
EVENT_FIELDS: dict[str, frozenset[str]] = {
    "invite_opened": frozenset({"season_id", "season_phase", "signed_in"}),
    "otp_requested": frozenset(),
    "login_succeeded": frozenset({"is_new_user", "method"}),  # `method`는 #30
    "nickname_set": frozenset({"first_time"}),
    "season_created": frozenset({"season_id"}),
    "answer_written": frozenset({"season_id", "question_phase"}),
    "answer_edited": frozenset({"season_id"}),
    "answer_deleted": frozenset({"season_id"}),
    "reveal_seen": frozenset({"season_id"}),
    "account_deleted": frozenset(),
}
SERVER_ERROR_KEYS = COMMON_KEYS | {"failure", "exception", "stack", "server_build"}
ER_KEYS = frozenset({"@type", "serviceContext"})
ER_TYPE = "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent"
STACK_HEAD = "Traceback (most recent call last):"
PHASES = frozenset({"before_reveal", "after_reveal"})
PLATFORMS = frozenset({"web", "other"})
LOGIN_METHODS = frozenset({"phone", "kakao"})

REQUEST_ID = re.compile(r"[0-9a-f]{32}")
# RFC 3339 UTC, `Z`로 끝남(소수 초는 있어도 없어도 된다).
TIME = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z")
BUILD = re.compile(r"[A-Za-z0-9._-]{1,63}")

# 테스트 클라이언트 쪽 로거(앱 프로세스의 로그가 아니다).
CLIENT_LOGGERS = ("httpx", "httpcore")


def app_logs() -> Any:
    """계약 모듈 `app.logs`. 구현 전에는 없으므로 mypy가 막지 않도록 `importlib`로 가져온다."""
    return importlib.import_module("app.logs")


def format_record(record: logging.LogRecord) -> str:
    text: str = app_logs().format_record(record)
    return text


def log_failure(what: str, exc: BaseException) -> None:
    """계약 이름 `app.api.common.log_failure(what, exc)`."""
    importlib.import_module("app.api.common").log_failure(what, exc)


def token(kind: str) -> str:
    """실행마다 다른 표식."""
    return f"{kind}{secrets.token_hex(8)}"


# ---------------------------------------------------------------- 줄 모으기


@dataclass
class Line:
    """레코드 하나와 그 순간 만든 줄."""

    record: logging.LogRecord
    text: str
    message: str  # record.getMessage() (만들 수 없으면 str(record.msg))
    data: dict[str, Any] = field(default_factory=dict)

    @property
    def kind(self) -> str:
        return str(self.data.get("log_kind"))


class _LineHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.NOTSET)
        self.items: list[tuple[logging.LogRecord, str, str]] = []
        self.errors: list[str] = []
        self._items_lock = threading.Lock()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            text = format_record(record)
        except BaseException as exc:
            with self._items_lock:
                self.errors.append(f"{record.name}: format_record가 {type(exc).__name__}를 올림")
            return
        try:
            message = record.getMessage()
        except Exception:
            message = str(record.msg)
        with self._items_lock:
            self.items.append((record, text, message))

    def snapshot(self) -> tuple[list[tuple[logging.LogRecord, str, str]], list[str]]:
        with self._items_lock:
            return list(self.items), list(self.errors)

    def clear(self) -> None:
        with self._items_lock:
            self.items.clear()
            self.errors.clear()


class LineCapture:
    """모은 줄. `lines()`는 앱 프로세스의 줄을 계약 검사(`check_line`)를 거쳐 돌려준다."""

    def __init__(self, handler: _LineHandler) -> None:
        self._handler = handler

    def clear(self) -> None:
        self._handler.clear()

    def all_lines(self) -> list[Line]:
        """테스트 클라이언트 로거까지 모든 줄. 모두 `check_line`을 거친다."""
        items, errors = self._handler.snapshot()
        assert errors == [], errors
        out: list[Line] = []
        for record, text, message in items:
            out.append(Line(record, text, message, check_line(text, record)))
        return out

    def lines(self) -> list[Line]:
        """앱 프로세스의 줄(테스트 클라이언트 로거 제외)."""
        return [
            ln
            for ln in self.all_lines()
            if not any(
                ln.record.name == n or ln.record.name.startswith(n + ".") for n in CLIENT_LOGGERS
            )
        ]

    def of_kind(self, kind: str) -> list[dict[str, Any]]:
        return [ln.data for ln in self.lines() if ln.kind == kind]

    def events(self, name: str | None = None) -> list[dict[str, Any]]:
        return [d for d in self.of_kind("event") if name is None or d["event"] == name]

    def requests(self) -> list[dict[str, Any]]:
        return self.of_kind("request")

    def server_errors(self) -> list[Line]:
        return [ln for ln in self.lines() if ln.kind == "server_error"]


@contextmanager
def capture_lines() -> Iterator[LineCapture]:
    """루트와 전파하지 않는 로거에 수집기를 단다. 로거 등급은 바꾸지 않는다."""
    handler = _LineHandler()
    loggers = [
        lg
        for lg in logging.Logger.manager.loggerDict.values()
        if isinstance(lg, logging.Logger) and not lg.propagate
    ]
    attached = [logging.getLogger(), *loggers]
    for lg in attached:
        lg.addHandler(handler)
    try:
        yield LineCapture(handler)
    finally:
        for lg in attached:
            lg.removeHandler(handler)


# ---------------------------------------------------------------- 줄 계약 검사


def stack_lines(stack: str) -> list[str]:
    """`stack` 값의 줄(끝의 빈 줄은 뺀다)."""
    lines = stack.split("\n")
    while lines and lines[-1] == "":
        lines.pop()
    return lines


def _is_uuid_text(value: object) -> bool:
    if not isinstance(value, str):
        return False
    try:
        return str(uuid.UUID(value)) == value
    except ValueError:
        return False


def check_line(text: str, record: logging.LogRecord) -> dict[str, Any]:
    """모든 줄에 언제나 참인 계약 문장(줄 형식, 종류별 키, 등급 규칙, Error Reporting 키)."""
    assert isinstance(text, str), type(text)
    assert "\n" not in text and "\r" not in text, f"줄바꿈 없는 한 줄이어야 한다: {text!r}"
    data = json.loads(text)
    assert isinstance(data, dict), text
    keys = set(data)
    assert keys >= COMMON_KEYS, (sorted(COMMON_KEYS - keys), text)
    assert data["severity"] in SEVERITIES, text
    assert data["severity"] == record.levelname, (data["severity"], record.levelname)
    assert isinstance(data["message"], str), text
    assert data["log_kind"] in LOG_KINDS, text
    assert data["logger"] == record.name, (data["logger"], record.name)
    assert isinstance(data["time"], str) and TIME.fullmatch(data["time"]), data["time"]

    kind = data["log_kind"]
    if keys & ER_KEYS:
        assert kind == "server_error" and data["severity"] == "ERROR", (
            f"Error Reporting 키는 ERROR server_error 줄에만: {text}"
        )
    if "request_id" in keys:
        assert kind in ("request", "server_error", "app"), f"{kind} 줄에 request_id: {text}"
        assert isinstance(data["request_id"], str) and REQUEST_ID.fullmatch(data["request_id"])
    if "server_build" in keys:
        sb = data["server_build"]
        assert isinstance(sb, str) and (sb == "unknown" or BUILD.fullmatch(sb)), text

    if kind == "event":
        _check_event(data, text)
    elif kind == "request":
        _check_request(data, text)
    elif kind == "server_error":
        _check_server_error(data, text)
    elif kind == "app":
        assert keys <= COMMON_KEYS | {"request_id"}, (sorted(keys - COMMON_KEYS), text)
    return data


def _check_event(data: dict[str, Any], text: str) -> None:
    name = data.get("event")
    assert name in EVENT_FIELDS, f"표에 없는 이벤트: {text}"
    assert set(data) == EVENT_BASE_KEYS | EVENT_FIELDS[name], (sorted(data), text)
    assert data["message"] == name, text
    assert data["severity"] == "INFO", text
    assert data["platform"] in PLATFORMS, text
    if "season_id" in data:
        assert _is_uuid_text(data["season_id"]), text
    for key in ("season_phase", "question_phase"):
        if key in data:
            assert data[key] in PHASES, text
    for key in ("signed_in", "is_new_user", "first_time"):
        if key in data:
            assert type(data[key]) is bool, text
    if "method" in data:
        assert data["method"] in LOGIN_METHODS, text


def _check_request(data: dict[str, Any], text: str) -> None:
    assert set(data) == REQUEST_KEYS, (sorted(set(data) ^ REQUEST_KEYS), text)
    assert data["message"] == "request", text
    assert isinstance(data["method"], str) and data["method"] == data["method"].upper(), text
    assert data["route"] is None or isinstance(data["route"], str), text
    status = data["status"]
    assert type(status) is int, text
    assert type(data["duration_ms"]) is int and data["duration_ms"] >= 0, text
    assert data["platform"] in PLATFORMS, text
    assert data["severity"] == ("WARNING" if status >= 500 else "INFO"), text


def _check_server_error(data: dict[str, Any], text: str) -> None:
    severity = data["severity"]
    assert severity in ("WARNING", "ERROR"), text
    allowed = SERVER_ERROR_KEYS | {"request_id"}
    if severity == "ERROR":
        allowed = allowed | ER_KEYS
        assert set(data) >= ER_KEYS, text
        assert data["@type"] == ER_TYPE, text
        assert data["serviceContext"] == {
            "service": "retrospect-api",
            "version": data["server_build"],
        }, text
        assert data["message"] == data["stack"], text
    else:
        # 레코드 메시지 그대로(server-foundation): 종류 이름은 `__name__`(qualname의 끝 조각).
        short = str(data["exception"]).rsplit(".", 1)[-1]
        assert data["message"] == f"{data['failure']} request failed ({short})", text
    assert SERVER_ERROR_KEYS <= set(data) <= allowed, (sorted(data), text)
    assert isinstance(data["failure"], str), text
    exc_name = data["exception"]
    assert isinstance(exc_name, str) and exc_name, text
    stack = stack_lines(data["stack"])
    assert stack[0] == STACK_HEAD, text
    assert stack[-1] == exc_name, f"스택 마지막 줄은 예외 종류 이름 하나: {stack[-1]!r}"
    assert len(stack) >= 2, text


# ---------------------------------------------------------------- 요청 id·이벤트


def request_id_of(r: httpx.Response) -> str:
    """응답의 `X-Request-Id`: 정확히 하나, 소문자 16진수 32자."""
    values = r.headers.get_list("x-request-id")
    assert len(values) == 1, f"X-Request-Id는 정확히 하나: {values} ({r.status_code})"
    assert REQUEST_ID.fullmatch(values[0]), values[0]
    return values[0]


def request_line_for(cap: LineCapture, r: httpx.Response) -> dict[str, Any]:
    """이 응답의 요청 로그 줄(정확히 하나)."""
    rid = request_id_of(r)
    found = [d for d in cap.requests() if d["request_id"] == rid]
    assert len(found) == 1, f"요청 로그 줄은 정확히 하나: {found} ({r.status_code})"
    return found[0]


def assert_one_event(cap: LineCapture, name: str) -> dict[str, Any]:
    """잡은 줄 가운데 이벤트 줄이 정확히 하나이고 그 이름이 `name`이다."""
    events = cap.events()
    assert [e["event"] for e in events] == [name], events
    return events[0]


def assert_no_events(cap: LineCapture) -> None:
    events = cap.events()
    assert events == [], events


# ---------------------------------------------------------------- 커밋 실패 만들기


@asynccontextmanager
async def commit_fails(engine: Any) -> Any:
    """`public`의 모든 테이블에 커밋 때 실패하는 지연 제약 트리거를 건다.

    `DEFERRABLE INITIALLY DEFERRED` 제약 트리거는 행을 쓰는 순간이 아니라 `COMMIT` 때 실행되므로,
    그 안에서 예외를 올리면 쓰기는 성공하고 커밋만 실패한다(PostgreSQL 공개 기능).
    """
    from sqlalchemy import text

    preparer = engine.sync_engine.dialect.identifier_preparer
    async with engine.begin() as conn:
        names = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables "
                        "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                    )
                )
            ).scalars()
        )
        await conn.execute(
            text(
                "CREATE OR REPLACE FUNCTION td80_fail_commit() RETURNS trigger "
                "LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'td80 commit blocked'; END $$"
            )
        )
        for n in names:
            await conn.execute(
                text(
                    f"CREATE CONSTRAINT TRIGGER td80_fail_commit "
                    f"AFTER INSERT OR UPDATE OR DELETE ON {preparer.quote(n)} "
                    "DEFERRABLE INITIALLY DEFERRED FOR EACH ROW "
                    "EXECUTE FUNCTION td80_fail_commit()"
                )
            )
    try:
        yield
    finally:
        async with engine.begin() as conn:
            for n in names:
                await conn.execute(
                    text(f"DROP TRIGGER IF EXISTS td80_fail_commit ON {preparer.quote(n)}")
                )
            await conn.execute(text("DROP FUNCTION IF EXISTS td80_fail_commit()"))


LogsAppFactory = Callable[..., Any]
"""`logs_app_factory` 픽스처의 타입. conftest 설명을 본다. `WebApi`를 돌려준다."""
