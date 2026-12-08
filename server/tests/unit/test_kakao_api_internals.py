"""`app.kakao.KakaoApi` 구현 세부(#30). 계약 동작은 인수 테스트(`test_kakao_api.py`)가 본다.

실제 카카오에는 요청하지 않는다: `httpx.MockTransport` 또는 127.0.0.1 가짜 서버만 쓴다.
"""

from __future__ import annotations

import logging
import socket
import threading
from collections.abc import Callable, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import httpx
import pytest

from app.kakao import KakaoApi, KakaoError, _clean_credential, _clean_redirect_uri

Handler = Callable[[httpx.Request], Any]
REDIRECT = "https://retro.example.com/back"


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


def _steps(*handlers: Handler) -> _CountingTransport:
    queue = list(handlers)

    def handle(request: httpx.Request) -> Any:
        return queue.pop(0)(request)

    return _CountingTransport(handle)


def _json(status: int, body: Any) -> Handler:
    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json=body, request=request)

    return handle


def _raise(exc: BaseException) -> Handler:
    def handle(request: httpx.Request) -> httpx.Response:
        raise exc

    return handle


TOKEN_OK = _json(200, {"access_token": "at"})
ME_OK = _json(200, {"id": 42})


def _api(transport: httpx.AsyncBaseTransport, **kw: Any) -> KakaoApi:
    kw.setdefault("auth_base_url", "http://kauth.test")
    kw.setdefault("api_base_url", "http://kapi.test")
    return KakaoApi("key1", "secret1", REDIRECT, transport=transport, **kw)


async def _error(call: Any) -> BaseException:
    try:
        await call
    except Exception as exc:
        return exc
    raise AssertionError("예외가 올라와야 한다")


# ---------------------------------------------------------------- 생성자


@pytest.mark.parametrize(
    ("value", "clean"),
    [(" \tabc\r\n", "abc"), ("a" * 128, "a" * 128), ("a" * 129, None), ("\u00a0a", None)],
)
def test_clean_credential(value: str, clean: str | None) -> None:
    assert _clean_credential(value) == clean


@pytest.mark.parametrize(
    ("value", "clean"),
    [
        (f" \t{REDIRECT}\r\n", REDIRECT),
        (f"\u00a0{REDIRECT}", None),
        (f"{REDIRECT}\u00a0", None),
        ("https://h/", "https://h/"),
        ("https://h:65535/" + "a" * 199, "https://h:65535/" + "a" * 199),
        ("https://h:123456/a", None),
        ("http://localhost.evil/a", None),
        ("https://h/a b", None),
    ],
)
def test_clean_redirect_uri(value: str, clean: str | None) -> None:
    assert _clean_redirect_uri(value) == clean


@pytest.mark.parametrize(
    ("args", "named"),
    [
        (("", "s", REDIRECT), ["rest_api_key"]),
        (("k", "s s", "nope"), ["client_secret", "redirect_uri"]),
    ],
)
def test_the_value_error_names_only_the_bad_parameters(
    args: tuple[str, str, str], named: list[str]
) -> None:
    with pytest.raises(ValueError) as info:
        KakaoApi(*args)
    assert str(info.value) == "invalid KakaoApi argument: " + ", ".join(named)


def test_repr_shows_the_defaults_and_no_credentials() -> None:
    api = KakaoApi("keyKEY1", "secretSECRET1", REDIRECT)
    assert repr(api) == (
        "KakaoApi(auth_base_url='https://kauth.kakao.com', "
        "api_base_url='https://kapi.kakao.com', timeout_seconds=5.0)"
    )


def test_only_slashes_are_dropped_from_the_end_of_base_urls() -> None:
    api = KakaoApi("k", "s", REDIRECT, auth_base_url="http://h/aX//", api_base_url="http://g/X/")
    assert repr(api).startswith("KakaoApi(auth_base_url='http://h/aX', api_base_url='http://g/X',")


async def test_default_hosts_are_used_for_token_and_user_me() -> None:
    transport = _steps(TOKEN_OK, ME_OK)
    await KakaoApi("k", "s", REDIRECT, transport=transport).login("c")
    assert [str(r.url) for r in transport.requests] == [
        "https://kauth.kakao.com/oauth/token",
        "https://kapi.kakao.com/v2/user/me",
    ]


# ---------------------------------------------------------------- 실패 기록과 reason


@pytest.mark.parametrize(
    ("steps", "call", "message", "reason"),
    [
        (
            [_json(401, {"error": "invalid_client"})],
            "login",
            "kakao token failed: reason=http_status status=401 error=invalid_client",
            "http_status",
        ),
        (
            [_json(400, {"error": "invalid_grant"})],
            "login",
            "kakao token failed: reason=rejected status=400 error=invalid_grant",
            None,
        ),
        (
            [TOKEN_OK, _json(401, {"error": "invalid_token"})],
            "login",
            "kakao user_me failed: reason=http_status status=401 error=invalid_token",
            "http_status",
        ),
        (
            [TOKEN_OK, _raise(httpx.ReadTimeout("x"))],
            "login",
            "kakao user_me failed: reason=timeout",
            "timeout",
        ),
        (
            [TOKEN_OK, _json(200, {"id": "x"})],
            "login",
            "kakao user_me failed: reason=bad_response",
            "bad_response",
        ),
        (
            [_json(400, {"error": "KOE_x1"})],
            "unlink",
            "kakao unlink failed: reason=http_status status=400 error=KOE_x1",
            "http_status",
        ),
    ],
)
async def test_each_failure_logs_one_exact_line_and_raises_its_reason(
    caplog: pytest.LogCaptureFixture,
    steps: list[Handler],
    call: str,
    message: str,
    reason: str | None,
) -> None:
    caplog.set_level(logging.DEBUG, logger="app")
    api = _api(_steps(*steps))
    exc = await _error(api.unlink("at") if call == "unlink" else api.login("c"))
    assert [(r.name, r.levelno, r.getMessage()) for r in caplog.records] == [
        ("app.kakao", logging.WARNING, message)
    ]
    if reason is None:
        assert type(exc).__name__ == "KakaoCodeRejected"
    else:
        assert isinstance(exc, KakaoError) and exc.reason == reason


@pytest.mark.parametrize(
    ("exc", "reason", "attempts"),
    [
        (httpx.ConnectError("x"), "connect", 2),
        (httpx.ReadTimeout("x"), "timeout", 1),
        (httpx.PoolTimeout("x"), "transport", 1),
        (TimeoutError("not the deadline"), "transport", 1),
        (KeyError("x"), "transport", 1),
    ],
)
async def test_each_exception_maps_to_its_reason_without_chaining(
    exc: BaseException, reason: str, attempts: int
) -> None:
    transport = _steps(_raise(exc), _raise(exc))
    err = await _error(_api(transport).unlink("at"))
    assert isinstance(err, KakaoError) and err.reason == reason
    assert err.__cause__ is None and err.__context__ is None
    assert len(transport.requests) == attempts


async def test_a_redirect_is_not_followed_and_is_an_http_status() -> None:
    def moved(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"Location": "http://kauth.test/x"}, request=request)

    transport = _CountingTransport(moved)
    err = await _error(_api(transport).login("c"))
    assert isinstance(err, KakaoError) and err.reason == "http_status"
    assert len(transport.requests) == 1


async def test_an_injected_transport_is_not_closed_and_carries_every_call() -> None:
    transport = _steps(TOKEN_OK, ME_OK, _json(200, {}), TOKEN_OK, ME_OK)
    api = _api(transport)
    await api.login("c")
    await api.unlink("at")
    await api.login("c")
    assert transport.closed == 0
    assert len(transport.requests) == 5


class _Ok(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass

    def do_POST(self) -> None:
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        body = b"{}"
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
    api = KakaoApi("k", "s", REDIRECT, api_base_url=local_server)
    await api.unlink("at")
    await api.unlink(
        "at"
    )  # 기본 transport는 호출마다 새로 만든다(닫힌 클라이언트를 다시 쓰지 않는다)
