"""구조화 로그 (docs/architecture/contracts/events-and-logs.md, #80).

공개 이름(계약): `configure_logging`, `format_record`, `log_event`.

- 모든 로그 레코드는 표준 출력에 JSON 한 줄(`format_record`)로 나간다. 공통 키는 `severity`,
  `message`, `log_kind`, `logger`, `time`(RFC 3339 UTC 밀리초, `Z`).
- 줄 종류는 레코드 속성 두 개로만 정한다. 다른 `extra` 속성은 줄에 나오지 않는다.
  - `_retro_line`: `{"log_kind": "event" | "request" | "server_error" | "page_view" | "web_vital"
    | "client_error" | "report_drop", ...그 종류의 필드}`. `log_event`(이 모듈), 요청 로그
    (`app.main`), `app.api.common.log_failure`, 클라이언트 보고(`app.features.client_reports`)가
    `extra`로 붙인다. 클라이언트 보고 줄의 `message`는 종류 이름 그대로다.
    값에는 개인정보·경로·id가 없다(이벤트의 `season_id`, 클라이언트 보고의 경로 틀과
    `api_request_id`만 예외, 계약 "넣지 않는 값", client-reports.md "남기는 값").
  - `_retro_context`: 레코드 공장(`app.main`)이 붙이는 요청 컨텍스트 객체. 속성 `request_id`
    (요청 처리 중이 아니면 None)와 `server_build`. 없으면 요청 밖이고 빌드 id는 `"unknown"`.
  이 두 이름은 import하는 이름이 아니라 레코드 속성 이름이다(새 공개 이름을 만들지 않으려고).
- `request_id`는 `request`, `server_error`, `app` 줄에만 넣는다. 이벤트·클라이언트 보고 줄에는 없다.
- 레코드의 `exc_info`, `stack_info`는 줄에 쓰지 않는다(예외 메시지가 들어간다). 서버 오류의 스택은
  `log_failure`가 메시지 줄을 뺀 채 `_retro_line["stack"]`으로 넘긴다.
- 줄은 ASCII만 쓴다(`ensure_ascii`). 표준 출력 인코딩과 상관없이 쓰기가 실패하지 않는다.

로거 구성(`configure_logging`): 루트 로거 등급은 건드리지 않고 `app` 로거만 INFO로 둔다.
라이브러리의 INFO 줄(요청 주소 등이 들어갈 수 있다)을 내보내지 않기 위해서다. SQLAlchemy는
import 때 `sqlalchemy` 로거를 WARNING으로 두므로(sqlalchemy/log.py 2.1) 루트와 상관없이 SQL·
파라미터를 남기지 않는다. 그 로거를 INFO 이하로 바꾸지 않는다.
"""

from __future__ import annotations

import contextlib
import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any, Final

from starlette.requests import Request

_LINE_ATTR: Final = "_retro_line"
_CONTEXT_ATTR: Final = "_retro_context"
_UNKNOWN_BUILD: Final = "unknown"
_UNFORMATTABLE: Final = "<unformattable>"
# 클라이언트 보고 줄(contracts/client-reports.md "남기는 값", "버린 수"): 받은 필드와 `message`만.
# `server_build`, `request_id`, Error Reporting 키가 없다.
_REPORT_KINDS: Final = frozenset({"page_view", "web_vital", "client_error", "report_drop"})
_KINDS: Final = frozenset({"event", "request", "server_error"}) | _REPORT_KINDS
# 요청 처리 중이면 request_id를 붙이는 종류.
_WITH_REQUEST_ID: Final = frozenset({"request", "server_error", "app"})

_ER_TYPE: Final = (
    "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent"
)
_SERVICE: Final = "retrospect-api"

# 계약 "이벤트 목록": 이름 → 더하는 키.
_EVENTS: Final[dict[str, frozenset[str]]] = {
    "invite_opened": frozenset({"season_id", "season_phase", "signed_in"}),
    "otp_requested": frozenset(),
    "login_succeeded": frozenset({"is_new_user", "method"}),  # method: "phone" | "kakao"(#30)
    "nickname_set": frozenset({"first_time"}),
    "season_created": frozenset({"season_id"}),
    "answer_written": frozenset({"season_id", "question_phase"}),
    "answer_edited": frozenset({"season_id"}),
    "answer_deleted": frozenset({"season_id"}),
    "reveal_seen": frozenset({"season_id"}),
    "account_deleted": frozenset(),
}

# uvicorn 0.54 `websockets_sansio_impl.py`·`wsproto_impl.py`의 글 그대로(계약 "등급 규칙").
_HANDSHAKE: Final = "ASGI callable returned without completing handshake."
# uvicorn 0.54 WebSocket 접속 줄 서식의 앞부분(`websockets_impl.py`, `websockets_sansio_impl.py`,
# `wsproto_impl.py`). 이 서식의 레코드는 버린다.
_WS_CONNECTION: Final = '%s - "WebSocket %s"'

_events = logging.getLogger("app.events")


# ---------------------------------------------------------------- 줄 만들기


def _time(created: float) -> str:
    at = datetime.fromtimestamp(created, UTC)
    return f"{at:%Y-%m-%dT%H:%M:%S}.{at.microsecond // 1000:03d}Z"


def _message(record: logging.LogRecord) -> str:
    try:
        return str(record.getMessage())
    except Exception:  # 인자가 맞지 않음, __str__ 실패 등
        return _UNFORMATTABLE


def _context(record: logging.LogRecord) -> tuple[str | None, str]:
    """(요청 id 또는 None, 서버 빌드 id)."""
    ctx = getattr(record, _CONTEXT_ATTR, None)
    rid = getattr(ctx, "request_id", None)
    build = getattr(ctx, "server_build", None)
    return (
        rid if isinstance(rid, str) else None,
        build if isinstance(build, str) else _UNKNOWN_BUILD,
    )


def _line(record: logging.LogRecord) -> dict[str, Any]:
    found = getattr(record, _LINE_ATTR, None)
    spec: dict[str, Any] = found if isinstance(found, dict) else {}
    kind = spec.get("log_kind")
    if kind not in _KINDS:
        kind, spec = "app", {}
    rid, build = _context(record)
    line: dict[str, Any] = {
        "severity": record.levelname,
        "message": "",
        "log_kind": kind,
        "logger": record.name,
        "time": _time(record.created),
    }
    fields = {k: v for k, v in spec.items() if k != "log_kind"}
    if kind == "event":
        line.update(fields)
        line["message"] = str(fields["event"])
        line["server_build"] = build
    elif kind == "request":
        line.update(fields)
        line["message"] = "request"
        line["server_build"] = build
    elif kind == "server_error":
        line.update(fields)
        line["server_build"] = build
        if record.levelno == logging.ERROR:
            line["message"] = str(fields["stack"])
            line["@type"] = _ER_TYPE
            line["serviceContext"] = {"service": _SERVICE, "version": build}
        else:
            line["message"] = _message(record)
    elif kind in _REPORT_KINDS:
        line.update(fields)
        line["message"] = kind
    else:
        line["message"] = _message(record)
    if kind in _WITH_REQUEST_ID and rid is not None:
        line["request_id"] = rid
    return line


def format_record(record: logging.LogRecord) -> str:
    """레코드 하나의 줄(줄바꿈 없는 JSON 객체). 예외를 올리지 않는다."""
    try:
        return json.dumps(_line(record), ensure_ascii=True)
    except Exception:  # 형식을 만들 수 없는 값: 공통 키만
        fallback: dict[str, Any] = {
            "severity": _UNFORMATTABLE,
            "message": _UNFORMATTABLE,
            "log_kind": "app",
            "logger": _UNFORMATTABLE,
            "time": "1970-01-01T00:00:00.000Z",
        }
        with contextlib.suppress(Exception):
            fallback["severity"] = str(record.levelname)
        with contextlib.suppress(Exception):
            fallback["logger"] = str(record.name)
        with contextlib.suppress(Exception):
            fallback["time"] = _time(record.created)
        return json.dumps(fallback, ensure_ascii=True)


# ---------------------------------------------------------------- 이벤트


def log_event(request: Request, event: str, **fields: str | bool) -> None:
    """이벤트 줄 하나. 표에 없는 이름이나 키는 프로그래밍 오류(`ValueError`)."""
    wanted = _EVENTS.get(event)
    if wanted is None or set(fields) != wanted:
        raise ValueError("unknown event or fields")
    platform = "web" if request.headers.get("x-client") == "web" else "other"
    spec: dict[str, Any] = {"log_kind": "event", "event": event, "platform": platform, **fields}
    _events.info(event, extra={_LINE_ATTR: spec})


# ---------------------------------------------------------------- 로거 구성


class _StdoutHandler(logging.Handler):
    """쓸 때마다 그때의 `sys.stdout`에 한 줄. 쓰기 실패는 조용히 버린다.

    `logging.Handler.handleError`는 레코드의 메시지와 인자를 stderr에 찍으므로 쓰지 않는다.
    """

    def emit(self, record: logging.LogRecord) -> None:
        line = format_record(record)
        try:
            stream = sys.stdout
            stream.write(line + "\n")
            stream.flush()
        except Exception:  # noqa: S110 - 닫힌 스트림 등: 로그 한 줄을 잃는 것이 낫다
            pass

    def handleError(self, record: logging.LogRecord) -> None:
        return


class _UvicornErrorRules(logging.Filter):
    """`uvicorn.error`에 거는 필터 하나(계약 "등급 규칙", uvicorn 0.54).

    - 서식(`record.msg`)이 `%s - "WebSocket %s"`로 시작하는 접속 줄(404·403·[accepted])은 버린다.
      인자에 접속 주소와 쿼리가 붙은 실제 경로(초대 코드)가 들어간다. 포맷한 메시지가 아니라
      서식으로 판단한다(인자 값과 상관없이).
    - WebSocket 핸드셰이크 줄은 버리지 않고 DEBUG로 낮춘다(표준 출력 핸들러는 INFO 이상).
    - 그 밖의 레코드는 그대로 둔다.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        if record.name != "uvicorn.error" or not isinstance(record.msg, str):
            return True
        if record.msg.startswith(_WS_CONNECTION):
            return False
        if _message(record) == _HANDSHAKE:
            record.levelno = logging.DEBUG
            record.levelname = logging.getLevelName(logging.DEBUG)
        return True


class _DropAll(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return False


_handler: Final = _StdoutHandler(logging.INFO)
_uvicorn_error_rules: Final = _UvicornErrorRules()
_drop_all: Final = _DropAll()


def configure_logging() -> None:
    """줄 형식·등급 규칙을 건다. 여러 번 불러도 핸들러·필터는 하나이고, 다른 핸들러는 남긴다."""
    root = logging.getLogger()
    if _handler not in root.handlers:
        root.addHandler(_handler)

    app_logger = logging.getLogger("app")
    if app_logger.level == logging.NOTSET or app_logger.level > logging.INFO:
        app_logger.setLevel(logging.INFO)

    # uvicorn이 먼저 건 핸들러(stderr, 자기 형식)를 우리 핸들러로 바꾼다. 처음 한 번만 바꾸고,
    # 그 뒤에 다른 곳이 단 핸들러는 지우지 않는다. 전파하면 루트에서 두 번 쓰이므로 끊는다.
    for name in ("uvicorn", "uvicorn.error"):
        lg = logging.getLogger(name)
        if _handler not in lg.handlers:
            lg.handlers = [_handler]
        lg.propagate = False
    error_logger = logging.getLogger("uvicorn.error")
    if _uvicorn_error_rules not in error_logger.filters:
        error_logger.addFilter(_uvicorn_error_rules)

    # 접근 로그 줄에는 실제 경로(초대 코드)가 들어간다. 어느 핸들러에도 닿지 않게 한다.
    access = logging.getLogger("uvicorn.access")
    if _drop_all not in access.filters:
        access.handlers = []
        access.addFilter(_drop_all)
    access.propagate = False
    access.disabled = True
