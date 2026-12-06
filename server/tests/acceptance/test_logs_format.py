"""계약: `contracts/events-and-logs.md` "줄 형식", "등급 규칙"(uvicorn), "공개 이름".

- `format_record(record)`는 줄바꿈 없는 JSON 객체 한 줄이고, 공통 키(`severity`, `message`,
  `log_kind`, `logger`, `time`)가 있다. 레코드에 붙은 다른 속성(`extra`)은 줄에 나오지 않는다.
  예외를 올리지 않는다(형식을 만들 수 없는 값은 `"<unformattable>"`).
- 요청 처리 밖에서 만든 보통 줄은 `log_kind: "app"`이고 `request_id`가 없다.
- `configure_logging()`: 루트에 표준 출력 핸들러를 하나 더하고, 여러 번 불러도 핸들러·필터는
  하나이며, 다른 핸들러를 지우지 않는다. `uvicorn.access`는 아무것도 내보내지 않는다.
  `uvicorn.error`의 WebSocket 핸드셰이크 줄은 핸들러에 닿기 전에 `DEBUG`가 된다.

운영 순서를 흉내 내려고(uvicorn이 로깅을 먼저 설정하고 앱을 불러온다) 새 프로세스에서
`uvicorn.config.LOGGING_CONFIG`를 먼저 적용한 뒤 `configure_logging()`을 부르는 테스트가 있다.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import SERVER_DIR
from tests.acceptance.support_lines import (
    COMMON_KEYS,
    app_logs,
    check_line,
    format_record,
    token,
)

HANDSHAKE = "ASGI callable returned without completing handshake."
LEVELS = [logging.DEBUG, logging.INFO, logging.WARNING, logging.ERROR, logging.CRITICAL]


def make_record(
    name: str, level: int, msg: object, args: Any = None, extra: dict[str, Any] | None = None
) -> logging.LogRecord:
    record = logging.LogRecord(name, level, __file__, 1, msg, args, None)
    for k, v in (extra or {}).items():
        setattr(record, k, v)
    return record


# ---------------------------------------------------------------- format_record


@settings(max_examples=150, deadline=None)
@given(
    msg=st.one_of(st.text(), st.integers(), st.floats()),
    level=st.sampled_from(LEVELS),
    suffix=st.from_regex(r"[a-z]{0,6}", fullmatch=True),
    extra=st.dictionaries(st.from_regex(r"[a-z]{1,6}", fullmatch=True), st.text(), max_size=4),
)
def test_any_plain_record_outside_a_request_is_one_json_app_line_with_only_the_common_keys(
    msg: object, level: int, suffix: str, extra: dict[str, str]
) -> None:
    mark = token("xtr")
    name = f"acceptance.probe{suffix}"
    attrs = {f"zx_{k}_{mark}": f"{mark}{v}" for k, v in extra.items()}
    attrs[f"zx_plain_{mark}"] = mark
    record = make_record(name, level, msg, extra=attrs)
    text = format_record(record)
    data = check_line(text, record)
    assert data["log_kind"] == "app", data
    assert set(data) == COMMON_KEYS, sorted(data)
    assert data["logger"] == name
    assert data["severity"] == logging.getLevelName(level)
    assert mark not in text, "레코드의 다른 속성(extra)은 줄에 나오지 않는다"


class _BadStr:
    def __str__(self) -> str:
        raise RuntimeError("cannot show")

    def __repr__(self) -> str:
        raise RuntimeError("cannot show")


@pytest.mark.parametrize(
    ("msg", "args"),
    [
        ("%s and %s", ("only-one",)),
        ("%d apples", ("not-a-number",)),
        (_BadStr(), None),
        ("%s", (_BadStr(),)),
    ],
    ids=["too_few_args", "wrong_type", "msg_str_raises", "arg_str_raises"],
)
def test_format_record_does_not_raise_and_writes_unformattable_for_a_message_it_cannot_make(
    msg: object, args: Any
) -> None:
    record = make_record("acceptance.probe", logging.WARNING, msg, args)
    text = format_record(record)
    data = check_line(text, record)
    assert data["message"] == "<unformattable>", data


# ---------------------------------------------------------------- uvicorn 줄 (이 프로세스)


class _Keep(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.NOTSET)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


@contextmanager
def kept(*names: str) -> Iterator[_Keep]:
    """`names` 로거(빈 이름은 루트)에 직접 수집기를 단다."""
    keep = _Keep()
    loggers = [logging.getLogger(n) if n else logging.getLogger() for n in names]
    for lg in loggers:
        lg.addHandler(keep)
    try:
        yield keep
    finally:
        for lg in loggers:
            lg.removeHandler(keep)


@pytest.fixture
def configured() -> None:
    app_logs().configure_logging()


@pytest.mark.usefixtures("configured")
def test_uvicorn_handshake_line_is_lowered_to_debug_before_it_reaches_a_handler() -> None:
    with kept("uvicorn.error") as keep:
        logging.getLogger("uvicorn.error").error(HANDSHAKE)
    mine = [r for r in keep.records if r.name == "uvicorn.error"]
    assert len(mine) == 1, mine
    assert mine[0].levelno == logging.DEBUG
    assert mine[0].levelname == "DEBUG"


@pytest.mark.parametrize(
    ("logger", "message"),
    [
        ("uvicorn.error", "Exception in ASGI application"),
        ("uvicorn.error", HANDSHAKE.removesuffix(".")),
        ("uvicorn.error", HANDSHAKE + " "),
        ("uvicorn", HANDSHAKE),
        ("acceptance.probe", HANDSHAKE),
    ],
    ids=["other_message", "no_period", "trailing_space", "parent_logger", "other_logger"],
)
@pytest.mark.usefixtures("configured")
def test_other_uvicorn_lines_and_the_same_text_on_other_loggers_keep_their_level(
    logger: str, message: str
) -> None:
    with kept(logger) as keep:
        logging.getLogger(logger).error(message)
    mine = [r for r in keep.records if r.name == logger]
    assert len(mine) == 1, mine
    assert mine[0].levelno == logging.ERROR
    assert mine[0].levelname == "ERROR"


@pytest.mark.usefixtures("configured")
def test_uvicorn_access_reaches_no_root_or_uvicorn_handler() -> None:
    mark = token("access")
    with kept("", "uvicorn") as keep:
        logging.getLogger("uvicorn.access").info(
            '%s - "%s %s HTTP/%s" %d', "203.0.113.9:4321", "GET", f"/invites/{mark}", "1.1", 200
        )
        logging.getLogger("uvicorn.access").warning("access %s", mark)
    assert [r for r in keep.records if r.name == "uvicorn.access"] == []


def test_configure_logging_keeps_handlers_added_by_others(caplog: pytest.LogCaptureFixture) -> None:
    logs = app_logs()
    logs.configure_logging()
    logs.configure_logging()
    assert caplog.handler in logging.getLogger().handlers
    logging.getLogger("acceptance.probe").warning("still here")
    assert [r.getMessage() for r in caplog.records if r.name == "acceptance.probe"] == [
        "still here"
    ]


# ---------------------------------------------------------------- 새 프로세스 (운영 순서)

_SCRIPT = r"""
import json, logging, logging.config, sys
import uvicorn.config

logging.config.dictConfig(uvicorn.config.LOGGING_CONFIG)


class Keep(logging.Handler):
    def __init__(self):
        super().__init__(logging.NOTSET)
        self.names = []

    def emit(self, record):
        self.names.append(record.name)


keep = Keep()
root = logging.getLogger()
root.addHandler(keep)
import app.logs as logs


def snap():
    uv = logging.getLogger("uvicorn")
    err = logging.getLogger("uvicorn.error")
    return {
        "root": len(root.handlers),
        "uvicorn": len(uv.handlers),
        "uvicorn_error": len(err.handlers),
        "uvicorn_error_filters": len(err.filters),
        "keep": keep in root.handlers,
    }


mark, out = sys.argv[1], sys.argv[2]
before = snap()
logs.configure_logging()
once = snap()
logs.configure_logging()
logs.configure_logging()
thrice = snap()
keep.names.clear()
access = logging.getLogger("uvicorn.access")
access.info('%s - "%s %s HTTP/%s" %d', "203.0.113.9:4321", "GET", "/invites/" + mark, "1.1", 200)
access.warning("access " + mark)
logging.getLogger("uvicorn.error").error("ASGI callable returned without completing handshake.")
sys.stdout.flush()
sys.stderr.flush()
with open(out, "w") as f:
    json.dump({"before": before, "once": once, "thrice": thrice, "names": keep.names}, f)
"""


@pytest.fixture(scope="module")
def fresh_process(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    mark = token("fresh")
    out: Path = tmp_path_factory.mktemp("logs") / "result.json"
    env = {**os.environ}
    env.pop("K_REVISION", None)
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _SCRIPT, mark, str(out)],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, result.stderr[-4000:]
    data: dict[str, Any] = json.loads(out.read_text())
    data["mark"] = mark
    data["output"] = result.stdout + "\n" + result.stderr
    return data


def test_configure_logging_adds_exactly_one_root_handler_and_one_uvicorn_error_filter(
    fresh_process: dict[str, Any],
) -> None:
    before, once = fresh_process["before"], fresh_process["once"]
    assert once["root"] == before["root"] + 1, (before, once)
    assert once["uvicorn_error_filters"] == before["uvicorn_error_filters"] + 1, (before, once)


def test_configure_logging_called_again_adds_no_handler_or_filter_and_keeps_others(
    fresh_process: dict[str, Any],
) -> None:
    once, thrice = fresh_process["once"], fresh_process["thrice"]
    assert thrice == once, (once, thrice)
    assert once["keep"] is True and thrice["keep"] is True


def test_uvicorn_access_lines_reach_no_handler_and_nothing_is_written_after_uvicorn_setup(
    fresh_process: dict[str, Any],
) -> None:
    assert "uvicorn.access" not in fresh_process["names"], fresh_process["names"]
    assert fresh_process["mark"] not in fresh_process["output"], fresh_process["output"][-2000:]


def test_uvicorn_handshake_line_is_not_written_out(fresh_process: dict[str, Any]) -> None:
    assert HANDSHAKE not in fresh_process["output"], fresh_process["output"][-2000:]
