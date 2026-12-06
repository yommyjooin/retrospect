from __future__ import annotations

import asyncio
import logging
from typing import Any

import pytest
from fastapi.testclient import TestClient
from hypothesis import given
from hypothesis import strategies as st

from app.main import _CatchAll, _sms_sender_from_env, _solapi_value_ok, app
from app.sms import ConsoleSender, SolapiSender, _clean_credential, _clean_sender_number


@pytest.mark.parametrize("url", [None, "", "not a url at all"])
def test_health_db_is_503_without_usable_database_url(
    monkeypatch: pytest.MonkeyPatch, url: str | None
) -> None:
    if url is None:
        monkeypatch.delenv("DATABASE_URL", raising=False)
    else:
        monkeypatch.setenv("DATABASE_URL", url)
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        r = client.get("/health/db")
    assert r.status_code == 503
    assert r.json() == {"database": "unavailable"}


def test_health_db_failure_log_has_no_connection_details(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://who:pw-xyz@127.0.0.1:1/dbname")
    caplog.set_level(logging.DEBUG, logger="app")
    with TestClient(app) as client:
        assert client.get("/health/db").status_code == 503
    logged = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("app"))
    assert "database health check request failed" in logged
    for secret in ("who", "pw-xyz", "127.0.0.1", "dbname"):
        assert secret not in logged


async def test_console_sender_logs_masked_number_and_length_only(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="app.sms")
    sender = ConsoleSender()
    await sender.send("+821012345678", "인증번호 123456")
    assert [r.getMessage() for r in caplog.records] == [
        "sms not sent (console) to=+8210****5678 chars=11"
    ]


def test_console_senders_do_not_share_history() -> None:
    a, b = ConsoleSender(), ConsoleSender()
    a.sent.append(("x", "y"))
    assert b.sent == []


# ---------------------------------------------------------------- SMS_SENDER (#47)


@pytest.mark.parametrize("value", ["console", "CONSOLE", " \t\r\nConSole\n", "console\r\n"])
def test_sms_sender_from_env_accepts_ascii_console(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, value: str
) -> None:
    monkeypatch.setenv("SMS_SENDER", value)
    caplog.set_level(logging.DEBUG, logger="app")
    first, second = _sms_sender_from_env(), _sms_sender_from_env()
    assert isinstance(first, ConsoleSender) and isinstance(second, ConsoleSender)
    assert first is not second  # 시작할 때마다 새 인스턴스
    assert [r for r in caplog.records if r.levelno >= logging.WARNING] == []


@pytest.mark.parametrize(
    "value",
    [
        None,
        "",
        " \t",
        "solapi2",
        "con\u017fole",  # casefold()면 console이 된다
        "\u212aonsole",  # 켈빈 기호: 무관하지만 비 ASCII
        "\uff43\uff4f\uff4e\uff53\uff4f\uff4c\uff45",
        "\u00a0console",  # 기본 strip()이면 지워진다
        "console\u0085",
        "\x0bconsole",
        "console\x0c",
    ],
)
def test_sms_sender_from_env_rejects_everything_else_with_one_warning_without_value(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, value: str | None
) -> None:
    if value is None:
        monkeypatch.delenv("SMS_SENDER", raising=False)
    else:
        monkeypatch.setenv("SMS_SENDER", value)
    caplog.set_level(logging.DEBUG, logger="app")
    assert _sms_sender_from_env() is None
    lines = [r for r in caplog.records if r.levelno >= logging.WARNING]
    assert [(r.name, r.levelno) for r in lines] == [("app.main", logging.WARNING)]
    if value and value.strip():
        assert value.strip() not in lines[0].getMessage()


# ---------------------------------------------------------------- SMS_SENDER=solapi (#64)

_SOLAPI_VARS = ("SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER_NUMBER")
_PADS = st.text(alphabet=" \t\n\r", max_size=2)
_ODD = "-_+ .\u00a0\x0b\uff10\u0663\u017fA9z"


@given(core=st.one_of(st.text(max_size=10), st.text(alphabet="0123456789-" + _ODD, max_size=16)))
def test_main_checks_accept_exactly_what_the_constructor_accepts(core: str) -> None:
    value = " " + core + "\t"
    assert _solapi_value_ok("SOLAPI_API_KEY", value) == (_clean_credential(value) is not None)
    assert _solapi_value_ok("SOLAPI_API_SECRET", value) == (_clean_credential(value) is not None)
    assert _solapi_value_ok("SOLAPI_SENDER_NUMBER", value) == (
        _clean_sender_number(value) is not None
    )


@given(key=_PADS, secret=_PADS, number=st.text(alphabet="0123456789-", max_size=14))
def test_values_that_pass_the_main_checks_construct_a_sender(
    key: str, secret: str, number: str
) -> None:
    values = (key + "k" + key, secret + "s", number)
    if all(_solapi_value_ok(n, v) for n, v in zip(_SOLAPI_VARS, values, strict=True)):
        SolapiSender(*values)


def test_solapi_with_valid_values_logs_only_the_info_line(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("SMS_SENDER", " Solapi\n")
    for name, value in zip(_SOLAPI_VARS, ("k1", "s1", "010-1234-5678"), strict=True):
        monkeypatch.setenv(name, value)
    caplog.set_level(logging.DEBUG, logger="app")
    assert isinstance(_sms_sender_from_env(), SolapiSender)
    assert [(r.name, r.levelno, r.getMessage()) for r in caplog.records] == [
        ("app.main", logging.INFO, "SMS sender: solapi")
    ]


def test_solapi_warning_names_the_bad_variables_in_a_fixed_order(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("SMS_SENDER", "solapi")
    monkeypatch.setenv("SOLAPI_API_KEY", "")
    monkeypatch.setenv("SOLAPI_API_SECRET", "ok")
    monkeypatch.delenv("SOLAPI_SENDER_NUMBER", raising=False)
    caplog.set_level(logging.DEBUG, logger="app")
    assert _sms_sender_from_env() is None
    assert [(r.name, r.levelno, r.getMessage()) for r in caplog.records] == [
        (
            "app.main",
            logging.WARNING,
            "SMS sender SOLAPI is not ready (SOLAPI_API_KEY, SOLAPI_SENDER_NUMBER missing or "
            "invalid); SMS endpoints are unavailable",
        )
    ]


def test_solapi_values_are_not_read_for_console(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SMS_SENDER", "console")
    for name in _SOLAPI_VARS:
        monkeypatch.setenv(name, "bad value!")
    assert isinstance(_sms_sender_from_env(), ConsoleSender)


# ---------------------------------------------------------------- _CatchAll (#47)


class _Sent:
    def __init__(self) -> None:
        self.messages: list[dict[str, Any]] = []

    async def __call__(self, message: Any) -> None:
        self.messages.append(message)


async def _receive() -> Any:
    return {"type": "http.request", "body": b"", "more_body": False}


_HTTP_SCOPE: dict[str, Any] = {
    "type": "http",
    "method": "GET",
    "path": "/x",
    "headers": [],
    "query_string": b"",
}


def test_catch_all_after_the_response_started_logs_and_does_not_send_or_raise(
    caplog: pytest.LogCaptureFixture,
) -> None:
    async def inner(scope: Any, receive: Any, send: Any) -> None:
        await send({"type": "http.response.start", "status": 200, "headers": []})
        raise KeyError("secret-after-start")

    sent = _Sent()
    caplog.set_level(logging.DEBUG, logger="app")
    asyncio.run(_CatchAll(inner)(dict(_HTTP_SCOPE), _receive, sent))
    assert [m["type"] for m in sent.messages] == ["http.response.start"]
    assert [(r.name, r.levelno, r.getMessage()) for r in caplog.records] == [
        ("app.api.common", logging.ERROR, "unhandled request failed (KeyError)")
    ]
    assert "secret-after-start" not in caplog.text


def test_catch_all_before_the_response_sends_503_json() -> None:
    async def inner(scope: Any, receive: Any, send: Any) -> None:
        raise OSError("secret")

    sent = _Sent()
    asyncio.run(_CatchAll(inner)(dict(_HTTP_SCOPE), _receive, sent))
    start, body = sent.messages
    assert start["status"] == 503
    assert body["body"] == b'{"error":"unavailable"}'


def test_catch_all_leaves_non_http_scopes_and_base_exceptions_alone() -> None:
    async def failing(scope: Any, receive: Any, send: Any) -> None:
        raise RuntimeError("lifespan")

    async def cancelled(scope: Any, receive: Any, send: Any) -> None:
        raise asyncio.CancelledError

    with pytest.raises(RuntimeError):
        asyncio.run(_CatchAll(failing)({"type": "lifespan"}, _receive, _Sent()))
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(_CatchAll(cancelled)(dict(_HTTP_SCOPE), _receive, _Sent()))


def test_catch_all_sits_between_server_errors_and_exception_middleware() -> None:
    from starlette.middleware.errors import ServerErrorMiddleware
    from starlette.middleware.exceptions import ExceptionMiddleware

    layers: list[type] = []
    node: Any = app.build_middleware_stack()
    while hasattr(node, "app"):
        layers.append(type(node))
        node = node.app
    assert layers.index(ServerErrorMiddleware) < layers.index(_CatchAll)
    assert layers.index(_CatchAll) < layers.index(ExceptionMiddleware)
