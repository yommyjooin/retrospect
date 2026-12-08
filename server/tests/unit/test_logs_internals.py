"""`app.logs`와 `app.main`의 로그 배선 내부 (#80, contracts/events-and-logs.md).

인수 테스트가 보지 않는 것: 표준 출력에 실제로 쓰이는지(핸들러 스트림), 쓰기 실패가 조용한지,
레코드 공장을 한 번만 감싸는지, 스택을 못 만들 때, 밀리초 시각 모양.
"""

from __future__ import annotations

import io
import json
import logging
import sys
from typing import Any

import pytest
from starlette.requests import Request

from app import logs
from app.core.http import _stack, log_failure
from app.main import _install_record_factory, _LogContext, _server_build_from_env


def _record(msg: object = "hello", level: int = logging.INFO, **extra: Any) -> logging.LogRecord:
    record = logging.LogRecord("app.probe", level, __file__, 1, msg, None, None)
    for k, v in extra.items():
        setattr(record, k, v)
    return record


def _request(headers: dict[str, str] | None = None) -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw})


def test_stdout_handler_writes_one_json_line_to_the_current_stdout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    out = io.StringIO()
    monkeypatch.setattr(sys, "stdout", out)
    logs._handler.handle(_record("첫 줄\n둘째 줄"))
    text = out.getvalue()
    assert text.endswith("\n") and text.count("\n") == 1
    assert text.isascii()
    assert json.loads(text)["message"] == "첫 줄\n둘째 줄"


def test_stdout_handler_level_is_info(monkeypatch: pytest.MonkeyPatch) -> None:
    out = io.StringIO()
    monkeypatch.setattr(sys, "stdout", out)
    assert logs._handler.level == logging.INFO
    logger = logging.getLogger("app.probe.debug")
    logger.setLevel(logging.DEBUG)
    logger.debug("quiet")
    assert out.getvalue() == ""


class _Broken(io.StringIO):
    def write(self, s: str) -> int:
        raise ValueError("closed")


def test_stdout_handler_swallows_write_errors_without_printing_the_record(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    err = io.StringIO()
    monkeypatch.setattr(sys, "stdout", _Broken())
    monkeypatch.setattr(sys, "stderr", err)
    logs._handler.handle(_record("secret-ish %s", logging.WARNING))
    assert err.getvalue() == ""


def test_time_has_milliseconds_and_z() -> None:
    assert logs._time(0.0) == "1970-01-01T00:00:00.000Z"
    assert logs._time(1.2345) == "1970-01-01T00:00:01.234Z"


def test_context_attribute_gives_request_id_only_to_app_request_and_server_error_lines() -> None:
    ctx = _LogContext("a" * 32, "rev-1")
    app_line = json.loads(logs.format_record(_record(_retro_context=ctx)))
    assert app_line["request_id"] == "a" * 32
    event = _record(
        "x",
        _retro_context=ctx,
        _retro_line={"log_kind": "event", "event": "otp_requested", "platform": "other"},
    )
    data = json.loads(logs.format_record(event))
    assert "request_id" not in data
    assert data["server_build"] == "rev-1"
    assert data["message"] == "otp_requested"


def test_unknown_line_kind_is_an_app_line() -> None:
    data = json.loads(logs.format_record(_record(_retro_line={"log_kind": "client_errors"})))
    assert data["log_kind"] == "app"
    assert set(data) == {"severity", "message", "log_kind", "logger", "time"}


@pytest.mark.parametrize("kind", ["page_view", "web_vital", "client_error", "report_drop"])
def test_client_report_kinds_carry_their_fields_and_the_kind_as_message(kind: str) -> None:
    """contracts/client-reports.md "남기는 값": `server_build`·`request_id`·ER 키가 없다."""
    from app.main import _LogContext

    context = _LogContext("0" * 32, "build-1")  # 요청 처리 중이어도
    record = _record(_retro_line={"log_kind": kind, "route": "/", "n": 1}, _retro_context=context)
    data = json.loads(logs.format_record(record))
    assert data == {
        "severity": data["severity"],
        "message": kind,
        "log_kind": kind,
        "logger": data["logger"],
        "time": data["time"],
        "route": "/",
        "n": 1,
    }


def test_format_record_falls_back_to_common_keys_when_a_field_cannot_be_written() -> None:
    record = _record(_retro_line={"log_kind": "request", "status": object()})
    data = json.loads(logs.format_record(record))
    assert data["message"] == "<unformattable>"
    assert data["log_kind"] == "app"
    assert data["severity"] == "INFO"


def test_log_event_rejects_unknown_names_and_wrong_fields() -> None:
    with pytest.raises(ValueError):
        logs.log_event(_request(), "page_view")
    with pytest.raises(ValueError):
        logs.log_event(_request(), "season_created")
    with pytest.raises(ValueError):
        logs.log_event(_request(), "otp_requested", extra_key="x")


def test_log_event_platform_is_web_only_for_exact_x_client(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="app.events")
    logs.log_event(_request({"X-Client": "web"}), "otp_requested")
    logs.log_event(_request({"X-Client": "Web"}), "otp_requested")
    platforms = [json.loads(logs.format_record(r))["platform"] for r in caplog.records]
    assert platforms == ["web", "other"]


def test_configure_logging_keeps_app_logger_at_info_and_root_level_untouched() -> None:
    root = logging.getLogger()
    before = root.level
    logs.configure_logging()
    assert root.level == before
    assert logging.getLogger("app").getEffectiveLevel() <= logging.INFO
    # 라이브러리 INFO 줄을 내보내지 않게 루트 등급은 그대로 둔다. SQLAlchemy도 WARNING 그대로.
    assert logging.getLogger("sqlalchemy").getEffectiveLevel() >= logging.WARNING
    assert logs._handler in root.handlers


def test_record_factory_is_wrapped_once() -> None:
    _install_record_factory()
    first = logging.getLogRecordFactory()
    _install_record_factory()
    assert logging.getLogRecordFactory() is first
    record = logging.getLogger("app.probe").makeRecord("app.probe", 20, "f", 1, "m", (), None)
    assert isinstance(getattr(record, "_retro_context", None), _LogContext)


@pytest.mark.parametrize(
    ("value", "expected"),
    [("rev-1", "rev-1"), (None, "unknown"), ("", "unknown"), ("a\n", "unknown")],
)
def test_server_build_from_env(
    monkeypatch: pytest.MonkeyPatch, value: str | None, expected: str
) -> None:
    if value is None:
        monkeypatch.delenv("K_REVISION", raising=False)
    else:
        monkeypatch.setenv("K_REVISION", value)
    assert _server_build_from_env() == expected


def test_stack_without_readable_frames_is_head_and_type(monkeypatch: pytest.MonkeyPatch) -> None:
    try:
        raise KeyError("hidden")
    except KeyError as exc:
        caught = exc

    def broken(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("no source")

    monkeypatch.setattr("traceback.StackSummary.extract", broken)
    assert _stack(caught) == "Traceback (most recent call last):\nKeyError"


def test_stack_ends_with_qualname_and_has_no_message() -> None:
    hidden = "hidden" + "-value"
    try:
        raise KeyError(hidden)
    except KeyError as exc:
        stack = _stack(exc)
    assert stack.startswith("Traceback (most recent call last):\n  File ")
    assert stack.endswith("\nKeyError")
    assert hidden not in stack


def test_log_failure_puts_only_strings_on_the_record(caplog: pytest.LogCaptureFixture) -> None:
    log_failure("probe", RuntimeError("hidden" + "-value"))
    (record,) = [r for r in caplog.records if r.name == "app.api.common"]
    line = record._retro_line  # type: ignore[attr-defined]
    assert all(isinstance(v, str) for v in line.values())
    assert "hidden-value" not in repr(record.__dict__)


def test_record_attribute_names_agree_across_modules() -> None:
    """`app.main`·`app.core.http`가 쓰는 레코드 속성 이름이 `app.logs`가 읽는 이름과 같다."""
    from app import main
    from app.core import http
    from app.features.client_reports import api as client_reports

    assert main._LINE_ATTR == http._LINE_ATTR == logs._LINE_ATTR == client_reports._LINE_ATTR
    assert main._CONTEXT_ATTR == logs._CONTEXT_ATTR
