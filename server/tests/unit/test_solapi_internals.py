"""`app.sms.SolapiSender` 구현 세부(#64). 계약 동작은 인수 테스트(`test_sms_solapi*.py`)가 본다.

실제 솔라피에는 요청하지 않는다: `httpx.MockTransport` 또는 127.0.0.1 가짜 서버만 쓴다.
"""

from __future__ import annotations

import asyncio
import json
import logging
import socket
import threading
from collections.abc import Callable, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import httpx
import pytest

from app.sms import (
    SmsSendError,
    SolapiSender,
    _clean_credential,
    _clean_sender_number,
    _domestic,
    _error_name,
    _Failure,
    _judge,
)

TO = "+821012345678"
SAFE = "http://solapi.test"

Handler = Callable[[httpx.Request], Any]


class _CountingTransport(httpx.MockTransport):
    def __init__(self, handler: Handler) -> None:
        super().__init__(handler)
        self.requests: list[httpx.Request] = []
        self.closed = 0

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return await super().handle_async_request(request)

    async def aclose(self) -> None:
        self.closed += 1


def _ok(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"failedMessageList": []}, request=request)


def _sender(transport: httpx.AsyncBaseTransport, **kw: Any) -> SolapiSender:
    return SolapiSender(
        "key1", "secret1", "010-1234-5678", base_url=SAFE, transport=transport, **kw
    )


async def _failure(sender: SolapiSender, to: str = TO, text: str = "x") -> SmsSendError | None:
    try:
        await sender.send(to, text)
    except SmsSendError as exc:
        return exc
    return None


def _steps(*handlers: Handler) -> _CountingTransport:
    queue = list(handlers)

    def handle(request: httpx.Request) -> Any:
        return (queue.pop(0) if queue else _ok)(request)

    return _CountingTransport(handle)


def _raise(exc: BaseException) -> Handler:
    def handle(request: httpx.Request) -> httpx.Response:
        raise exc

    return handle


# ---------------------------------------------------------------- 예외 → reason


@pytest.mark.parametrize(
    ("exc", "reason", "attempts"),
    [
        (httpx.ConnectError("x"), "connect", 2),
        (httpx.ConnectTimeout("x"), "connect", 2),
        (httpx.ReadTimeout("x"), "timeout", 1),
        (httpx.WriteTimeout("x"), "timeout", 1),
        (httpx.PoolTimeout("x"), "transport", 1),
        (httpx.ProxyError("x"), "transport", 1),
        (httpx.RemoteProtocolError("x"), "transport", 1),
        (TimeoutError("not the deadline"), "transport", 1),
        (ConnectionRefusedError("x"), "transport", 1),
        (KeyError("x"), "transport", 1),
    ],
)
async def test_each_exception_maps_to_its_reason_without_chaining(
    exc: BaseException, reason: str, attempts: int
) -> None:
    transport = _steps(_raise(exc), _raise(exc))
    err = await _failure(_sender(transport))
    assert err is not None and err.reason == reason and str(err) == reason
    assert err.__cause__ is None and err.__context__ is None
    assert len(transport.requests) == attempts


async def test_the_attempt_deadline_is_timeout_and_not_retried() -> None:
    async def stall(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        return _ok(request)

    transport = _CountingTransport(stall)
    err = await _failure(_sender(transport, timeout_seconds=0.1))
    assert err is not None and err.reason == "timeout"
    assert err.__context__ is None
    assert len(transport.requests) == 1


async def test_a_connect_failure_then_success_retries_with_a_new_authorization() -> None:
    transport = _steps(_raise(httpx.ConnectError("x")))
    assert await _failure(_sender(transport)) is None
    first, second = (r.headers["Authorization"] for r in transport.requests)
    assert first != second
    assert transport.requests[0].content == transport.requests[1].content


async def test_cancellation_is_not_turned_into_a_send_error() -> None:
    async def stall(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        return _ok(request)

    task = asyncio.create_task(_sender(_CountingTransport(stall)).send(TO, "x"))
    await asyncio.sleep(0.05)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


# ---------------------------------------------------------------- 판정과 오류 이름


@pytest.mark.parametrize(
    ("status", "content", "expected"),
    [
        (200, b"{}", None),
        (200, b'{"failedMessageList": null}', None),
        (200, b'{"failedMessageList": []}', None),
        (200, b'{"failedMessageList": [{}]}', _Failure("rejected")),
        (
            200,
            b'{"failedMessageList": [{"statusCode": "3059"}]}',
            _Failure("rejected", None, "3059"),
        ),
        (200, b'{"failedMessageList": ["3059"]}', _Failure("rejected")),
        (200, b'{"failedMessageList": {}}', _Failure("rejected")),
        (200, b'{"failedMessageList": 0}', _Failure("rejected")),
        (200, b'{"failedMessageList": false}', _Failure("rejected")),
        (200, b'{"failedMessageList": ""}', _Failure("rejected")),
        (200, b"[]", _Failure("bad_response")),
        (200, b"null", _Failure("bad_response")),
        (200, b"", _Failure("bad_response")),
        (200, b"\xff\xfe\x00", _Failure("bad_response")),
        (200, b"[" * 100000, _Failure("bad_response")),
        (500, b'{"errorCode": "Internal_1"}', _Failure("http_status", 500, "Internal_1")),
        (400, b'{"errorCode": 7}', _Failure("http_status", 400)),
        (400, b"<html>", _Failure("http_status", 400)),
        (201, b'{"failedMessageList": []}', _Failure("http_status", 201)),
        (500, b'{"failedMessageList": [{"statusCode": "X"}]}', _Failure("http_status", 500)),
        (200, b'{"errorCode": "X", "failedMessageList": [1]}', _Failure("rejected")),
    ],
)
def test_judge(status: int, content: bytes, expected: _Failure | None) -> None:
    assert _judge(status, content) == expected


@pytest.mark.parametrize(
    ("value", "kept"),
    [
        ("A" * 64, True),
        ("A" * 65, False),
        ("", False),
        ("a_B_9", True),
        ("3059\n", False),
        ("٣", False),
        ("x-y", False),
        ("x y", False),
        (3059, False),
        (True, False),
        (None, False),
        (["X"], False),
    ],
)
def test_error_name(value: object, kept: bool) -> None:
    assert _error_name(value) == (value if kept else None)


@pytest.mark.parametrize(
    ("to", "domestic"),
    [
        ("+82212345678", "0212345678"),
        ("+821012345678", "01012345678"),
        ("+821012345678\n", None),
        ("+82\u0661\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667", None),
        ("+8221234567", None),
    ],
)
def test_domestic(to: str, domestic: str | None) -> None:
    assert _domestic(to) == domestic


async def test_failure_warning_has_reason_status_and_safe_name_only(
    caplog: pytest.LogCaptureFixture,
) -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"errorCode": "Busy", "msg": "m"}, request=request)

    caplog.set_level(logging.DEBUG, logger="app")
    await _failure(_sender(_steps(fail)))
    lines = [(r.name, r.levelno, r.getMessage()) for r in caplog.records]
    assert lines == [
        ("app.sms", logging.WARNING, "solapi send failed: reason=http_status status=503 error=Busy")
    ]


# ---------------------------------------------------------------- 요청과 클라이언트 수명


async def test_an_injected_transport_is_not_closed_and_carries_every_send() -> None:
    transport = _steps()
    sender = _sender(transport)
    for _ in range(3):
        assert await _failure(sender) is None
    assert transport.closed == 0
    assert len(transport.requests) == 3


async def test_a_lone_surrogate_in_the_text_is_sent_as_is() -> None:
    transport = _steps()
    text = "a\ud800b"
    assert await _failure(_sender(transport), text=text) is None
    body = json.loads(transport.requests[0].content)
    assert body["messages"][0]["text"] == text


def test_only_slashes_are_dropped_from_the_end_of_base_url() -> None:
    sender = SolapiSender("k", "s", "01012345678", base_url="http://h/preX//")
    assert repr(sender).startswith("SolapiSender(url='http://h/preX/messages/v4/send-many/detail'")


def test_repr_has_no_credentials() -> None:
    sender = SolapiSender("keyKEY1", "secretSECRET1", "01012345678", base_url="http://h/")
    assert repr(sender) == (
        "SolapiSender(url='http://h/messages/v4/send-many/detail', timeout_seconds=5.0)"
    )


class _Ok(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass

    def do_POST(self) -> None:
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        body = b'{"failedMessageList": []}'
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


@pytest.fixture
def local_server() -> Iterator[str]:
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Ok)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address[:2]
        yield f"http://{host!s}:{port}"
    finally:
        server.shutdown()
        server.server_close()


def _closed_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port: int = s.getsockname()[1]
    s.close()
    return port


async def test_proxy_environment_variables_are_ignored(
    local_server: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    proxy = f"http://127.0.0.1:{_closed_port()}"
    for name in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "all_proxy"):
        monkeypatch.setenv(name, proxy)
    monkeypatch.delenv("NO_PROXY", raising=False)
    monkeypatch.delenv("no_proxy", raising=False)
    sender = SolapiSender("k", "s", "01012345678", base_url=local_server)
    assert await _failure(sender) is None


async def test_the_default_transport_is_fresh_for_every_send(local_server: str) -> None:
    sender = SolapiSender("k", "s", "01012345678", base_url=local_server)
    assert await _failure(sender) is None
    assert await _failure(sender) is None


# ---------------------------------------------------------------- 생성자 규칙


@pytest.mark.parametrize(
    ("value", "clean"),
    [(" \tabc\r\n", "abc"), ("a" * 128, "a" * 128), ("a" * 129, None), ("\u00a0a", None)],
)
def test_clean_credential(value: str, clean: str | None) -> None:
    assert _clean_credential(value) == clean


@pytest.mark.parametrize(
    ("value", "clean"),
    [
        (" 010-1234-5678\t", "01012345678"),
        ("-\t01012345678", None),
        ("1234567", None),
        ("1234567890123", None),
        ("--12345678--", "12345678"),
    ],
)
def test_clean_sender_number(value: str, clean: str | None) -> None:
    assert _clean_sender_number(value) == clean


@pytest.mark.parametrize(
    ("args", "named"),
    [
        (("", "s", "01012345678"), ["api_key"]),
        (("k", "s s", "1"), ["api_secret", "sender_number"]),
    ],
)
def test_the_value_error_names_only_the_bad_parameters(
    args: tuple[str, str, str], named: list[str]
) -> None:
    with pytest.raises(ValueError) as info:
        SolapiSender(*args)
    assert str(info.value) == "invalid SolapiSender argument: " + ", ".join(named)
