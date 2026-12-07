"""계약: `contracts/events-and-logs.md` "등급 규칙" — uvicorn WebSocket 접속 줄 (12-06 명확화).

- 로거 `uvicorn.error`의 레코드 중 서식(`record.msg`)이 `%s - "WebSocket %s"`로 시작하는 것
  (`404`·`403`·`[accepted]` 모두)은 어느 핸들러에도 닿지 않는다(버린다). 접속 주소와 실제
  경로·쿼리(초대 코드)가 들어가기 때문이다.
- 그 밖의 `uvicorn.error` 메시지는 handshake 줄(`DEBUG`로 낮춤) 말고는 바꾸지 않는다.

uvicorn 0.54가 남기는 세 모양을 그대로 흉내 낸다(`websockets_impl.py`, `websockets_sansio_impl.py`,
`wsproto_impl.py`: 인자는 접속 주소, 쿼리가 붙은 실제 경로, 그리고 `%d` 모양만 상태 코드).

- 이 프로세스: `configure_logging()` 뒤 `uvicorn.error`·`uvicorn`·루트에 직접 단 수집기와 `caplog`
  어디에도 레코드가 닿지 않는다.
- 새 프로세스(운영 순서: uvicorn `LOGGING_CONFIG` → `configure_logging()`): 표준 출력·표준 오류에
  표식(주소, 초대 코드, 쿼리)이 없고, 같은 로거의 다른 메시지는 JSON 줄로 나간다.
"""

from __future__ import annotations

import json
import logging
import os
import secrets
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import INVITE_ALPHABET, SERVER_DIR
from tests.acceptance.support_lines import app_logs, check_line, token

WS_LOGGER = "uvicorn.error"
# uvicorn 0.54의 서식 그대로(인자 수: 2, 2, 3).
WS_FORMATS = {
    "accepted": '%s - "WebSocket %s" [accepted]',
    "rejected_403": '%s - "WebSocket %s" 403',
    "status_404": '%s - "WebSocket %s" %d',
}
WS_SHAPES = list(WS_FORMATS)


def invite_code() -> str:
    """보여주는 형 초대 코드(무작위)."""
    raw = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


def client_addr() -> str:
    return f"203.0.113.{secrets.randbelow(200) + 20}:{secrets.randbelow(50000) + 10000}"


def ws_args(shape: str, addr: str, path: str) -> tuple[Any, ...]:
    return (addr, path, 404) if shape == "status_404" else (addr, path)


class _Keep(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.NOTSET)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


@contextmanager
def kept_everywhere() -> Iterator[_Keep]:
    """`uvicorn.error`, `uvicorn`, 루트에 직접 수집기를 단다(어느 핸들러에도 닿지 않음을 본다)."""
    keep = _Keep()
    loggers = [logging.getLogger(WS_LOGGER), logging.getLogger("uvicorn"), logging.getLogger()]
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


# ---------------------------------------------------------------- 이 프로세스


@pytest.mark.parametrize("level", [logging.INFO, logging.WARNING], ids=["info", "warning"])
@pytest.mark.parametrize("shape", WS_SHAPES, ids=WS_SHAPES)
@pytest.mark.usefixtures("configured")
def test_uvicorn_websocket_connection_line_reaches_no_handler(
    shape: str, level: int, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    addr = client_addr()
    path = f"/invites/{invite_code()}?q={token('query')}"
    with kept_everywhere() as keep:
        logging.getLogger(WS_LOGGER).log(level, WS_FORMATS[shape], *ws_args(shape, addr, path))
    assert keep.records == [], [(r.name, r.getMessage()) for r in keep.records]
    assert [r for r in caplog.records if r.name == WS_LOGGER] == []
    assert addr not in caplog.text and path not in caplog.text


@pytest.mark.usefixtures("configured")
def test_uvicorn_websocket_connection_lines_of_every_shape_in_a_row_all_reach_no_handler(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)
    with kept_everywhere() as keep:
        for shape in WS_SHAPES:
            path = f"/ws/{invite_code()}"
            logging.getLogger(WS_LOGGER).info(
                WS_FORMATS[shape], *ws_args(shape, client_addr(), path)
            )
    assert keep.records == [], [(r.name, r.getMessage()) for r in keep.records]


@pytest.mark.parametrize(
    ("msg", "args"),
    [
        ("Started server process [%d]", (4242,)),
        ("Exception in ASGI application", ()),
        ('%s - "HTTP %s" 404', ("203.0.113.9:4321", "/x")),
        ('%s - "Websocket %s" 403', ("203.0.113.9:4321", "/x")),
        ('%s - "WebSocket" 403', ("203.0.113.9:4321",)),
        (' %s - "WebSocket %s" 403', ("203.0.113.9:4321", "/x")),
        ('203.0.113.9:4321 - "WebSocket /x" 403', ()),
    ],
    ids=[
        "startup",
        "asgi_exception",
        "http_shape",
        "lowercase_s",
        "no_path_slot",
        "leading_space",
        "already_formatted",
    ],
)
@pytest.mark.usefixtures("configured")
def test_other_uvicorn_error_messages_still_reach_handlers_unchanged(
    msg: str, args: tuple[Any, ...]
) -> None:
    mark = token("other")
    with kept_everywhere() as keep:
        logging.getLogger(WS_LOGGER).warning(msg + " " + mark, *args)
    expected = (msg + " " + mark) % args if args else msg + " " + mark
    mine = [r for r in keep.records if r.name == WS_LOGGER]
    # 수집기를 `uvicorn.error`에 직접 달았으니 적어도 한 번은 닿는다(전파 여부와 상관없이).
    assert mine, f"다른 메시지는 버리지 않는다: {msg!r}"
    for r in mine:
        assert r.levelno == logging.WARNING and r.levelname == "WARNING", r.levelname
        assert r.getMessage() == expected


# ---------------------------------------------------------------- 새 프로세스 (운영 순서)

_SCRIPT = r"""
import json, logging, logging.config, sys
import uvicorn.config

logging.config.dictConfig(uvicorn.config.LOGGING_CONFIG)


class Keep(logging.Handler):
    def __init__(self):
        super().__init__(logging.NOTSET)
        self.items = []

    def emit(self, record):
        self.items.append([record.name, record.getMessage()])


import app.logs as logs

logs.configure_logging()
# configure_logging은 uvicorn 로거의 핸들러를 바꾸므로 수집기는 그 뒤에 단다.
keep = Keep()
for name in ("", "uvicorn", "uvicorn.error"):
    logging.getLogger(name).addHandler(keep)
cases = json.loads(sys.argv[1])
err = logging.getLogger("uvicorn.error")
for fmt, args in cases["websocket"]:
    err.info(fmt, *args)
for fmt, args in cases["other"]:
    err.info(fmt, *args)
sys.stdout.flush()
sys.stderr.flush()
with open(sys.argv[2], "w") as f:
    json.dump({"kept": keep.items}, f)
"""


@pytest.fixture(scope="module")
def ws_process(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    marks: dict[str, list[str]] = {"websocket": [], "other": []}
    websocket: list[list[Any]] = []
    for shape in WS_SHAPES:
        addr = client_addr()
        code = invite_code()
        query = token("wsq")
        path = f"/invites/{code}?t={query}"
        websocket.append([WS_FORMATS[shape], list(ws_args(shape, addr, path))])
        marks["websocket"] += [addr, addr.split(":")[0], code, code.replace("-", ""), query]
    other_mark = token("other")
    other = [["Started server process [%s]", [other_mark]]]
    marks["other"].append(other_mark)
    out: Path = tmp_path_factory.mktemp("ws") / "result.json"
    env = {**os.environ}
    env.pop("K_REVISION", None)
    result = subprocess.run(  # noqa: S603
        [
            sys.executable,
            "-c",
            _SCRIPT,
            json.dumps({"websocket": websocket, "other": other}),
            str(out),
        ],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, result.stderr[-4000:]
    data: dict[str, Any] = json.loads(out.read_text())
    data["marks"] = marks
    data["stdout"] = result.stdout
    data["output"] = result.stdout + "\n" + result.stderr
    return data


def test_uvicorn_websocket_connection_lines_write_no_address_code_or_query_to_the_output(
    ws_process: dict[str, Any],
) -> None:
    output = ws_process["output"]
    shown = [m for m in ws_process["marks"]["websocket"] if m in output]
    assert shown == [], (shown, output[-2000:])
    assert '"WebSocket' not in output and "WebSocket " not in output, output[-2000:]


def test_uvicorn_websocket_connection_lines_reach_no_handler_after_uvicorn_setup(
    ws_process: dict[str, Any],
) -> None:
    marks = ws_process["marks"]["websocket"]
    reached = [item for item in ws_process["kept"] if any(m in item[1] for m in marks)]
    assert reached == [], reached


def test_another_uvicorn_error_message_is_still_written_as_a_json_line(
    ws_process: dict[str, Any],
) -> None:
    mark = ws_process["marks"]["other"][0]
    lines = [ln for ln in ws_process["stdout"].splitlines() if mark in ln]
    assert len(lines) == 1, ws_process["output"][-2000:]
    data = json.loads(lines[0])
    assert data["logger"] == WS_LOGGER, data
    assert data["severity"] == "INFO", data
    assert data["log_kind"] == "app", data
    assert data["message"] == f"Started server process [{mark}]", data
    record = logging.LogRecord(WS_LOGGER, logging.INFO, __file__, 1, data["message"], None, None)
    check_line(lines[0], record)
    assert any(mark in item[1] for item in ws_process["kept"] if item[0] == WS_LOGGER)
