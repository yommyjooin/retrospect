"""#64 인수 테스트 도우미: 솔라피 문자 발송기(`SolapiSender`)를 가짜 솔라피로 시험한다.

계약: `docs/architecture/server-foundation.md` "실행 환경"(`SMS_SENDER`, `SOLAPI_*`), "`app.sms`"
(`SmsSendError`, `SolapiSender`), `docs/architecture/contracts/auth.md` "실행 환경".

실제 솔라피(`api.solapi.com`)에는 절대 요청하지 않는다.
- `FakeSolapi`: 127.0.0.1 임의 포트의 가짜 HTTP 서버. `base_url`로 연결한다.
- `Script`: `httpx.MockTransport`. `transport`로 연결한다. 이때 `base_url`은 `.test` 주소
  (`SAFE_BASE_URL`)로 둬서, 구현이 `transport`를 무시해도 밖으로 나가지 않는다.
- `block_real_solapi`: 솔라피 호스트 이름 풀이를 막고 프록시 환경 변수를 지운다(안전망).

계약 이름(`SolapiSender`, `SmsSendError`)은 구현 전에는 모듈에 없으므로, mypy가 import 단계에서
막지 않도록 `importlib`로 가져온다(`support.create_auth_app`과 같은 방식).
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import importlib
import json
import re
import secrets
import socket
import string
import threading
import time
import traceback
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import httpx
import pytest

from tests.acceptance.support import RecordingSender

__all__ = [
    "ASCII_BLANKS",
    "AUTH_HEADER",
    "OK_BODY",
    "PATH",
    "PROXY_VARS",
    "REASONS",
    "SAFE_BASE_URL",
    "Attempt",
    "FakeSolapi",
    "Reply",
    "Script",
    "SolapiOutbox",
    "block_real_solapi",
    "closed_port_url",
    "exception_text",
    "expected_signature",
    "make_sender",
    "new_key",
    "new_sender_number",
    "outcome",
    "parse_auth",
    "raises",
    "raises_any",
    "respond",
    "sms_module",
    "stall",
    "verify_attempt",
]

PATH = "/messages/v4/send-many/detail"
SAFE_BASE_URL = "http://solapi.test"
ASCII_BLANKS = " \t\n\r"
REASONS = (
    "invalid_recipient",
    "connect",
    "timeout",
    "http_status",
    "bad_response",
    "rejected",
    "transport",
)
PROXY_VARS = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy")

# 계약의 모양 그대로: `HMAC-SHA256 apiKey=<>, date=<>, salt=<>, signature=<>`
AUTH_HEADER = re.compile(
    r"HMAC-SHA256 apiKey=(?P<key>[^,\s]+), date=(?P<date>[^,\s]+), "
    r"salt=(?P<salt>[^,\s]+), signature=(?P<signature>[^,\s]+)"
)
DATE_FORMAT = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z")
SALT_FORMAT = re.compile(r"[0-9a-f]{32}")
SIGNATURE_FORMAT = re.compile(r"[0-9a-f]{64}")

# 솔라피 성공 응답과 비슷한 모양(실패 목록이 빈 배열)
OK_BODY: dict[str, Any] = {
    "groupInfo": {"status": "SENDING", "count": {"total": 1, "registeredSuccess": 1}},
    "messageList": [{"messageId": "M4V0000000000000", "statusCode": "2000"}],
    "failedMessageList": [],
}


def sms_module() -> Any:
    """`app.sms` 모듈. 계약 이름이 아직 없으면 쓰는 곳에서 AttributeError로 실패한다."""
    return importlib.import_module("app.sms")


def new_key(n: int = 32) -> str:
    """실행마다 다른 ASCII 영문자·숫자 값(키·시크릿용)."""
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(n))


def new_sender_number() -> str:
    """실행마다 다른 발신번호(하이픈 없는 11자리 `07...`)."""
    return "07" + "".join(secrets.choice("0123456789") for _ in range(9))


def make_sender(
    api_key: str,
    api_secret: str,
    sender_number: str,
    **kwargs: Any,
) -> Any:
    sender = sms_module().SolapiSender(api_key, api_secret, sender_number, **kwargs)
    return sender


# ---------------------------------------------------------------- 인증 헤더 검사


def parse_auth(value: str) -> dict[str, str]:
    m = AUTH_HEADER.fullmatch(value)
    assert m is not None, "Authorization 헤더가 계약 모양이 아니다"
    return m.groupdict()


def expected_signature(secret: str, date: str, salt: str) -> str:
    return hmac.new(secret.encode(), (date + salt).encode(), hashlib.sha256).hexdigest()


@dataclass
class Attempt:
    """가짜 솔라피가 받은 요청 하나(가짜 서버든 MockTransport든 같은 모양)."""

    method: str
    target: str  # 경로와 질의(가짜 서버) 또는 전체 URL(MockTransport)
    headers: list[tuple[str, str]]
    body: bytes
    at: float = 0.0

    def header(self, name: str) -> list[str]:
        return [v for k, v in self.headers if k.lower() == name.lower()]

    def raw(self) -> str:
        """요청 어디에든(대상, 헤더 이름·값, 본문) 들어 있는지 볼 문자열."""
        head = "\n".join(f"{k}: {v}" for k, v in self.headers)
        return f"{self.method} {self.target}\n{head}\n\n" + self.body.decode("utf-8", "replace")

    def json(self) -> Any:
        return json.loads(self.body)

    def auth(self) -> dict[str, str]:
        values = self.header("Authorization")
        assert len(values) == 1, f"Authorization 헤더는 하나여야 한다: {len(values)}개"
        return parse_auth(values[0])

    def text(self) -> str:
        body = self.json()
        text: str = body["messages"][0]["text"]
        return text

    def to(self) -> str:
        to: str = self.json()["messages"][0]["to"]
        return to


def verify_attempt(attempt: Attempt, *, api_key: str, api_secret: str) -> dict[str, str]:
    """인증 헤더가 계약대로인지(키, date·salt 형식, 서명 재계산) 확인하고 값을 돌려준다."""
    auth = attempt.auth()
    assert auth["key"] == api_key, "apiKey가 생성자에 준 키(앞뒤 공백 지운 값)가 아니다"
    assert DATE_FORMAT.fullmatch(auth["date"]), auth["date"]
    assert SALT_FORMAT.fullmatch(auth["salt"]), auth["salt"]
    assert SIGNATURE_FORMAT.fullmatch(auth["signature"]), "signature는 소문자 hex 64자"
    want = expected_signature(api_secret, auth["date"], auth["salt"])
    assert hmac.compare_digest(auth["signature"], want), (
        "signature가 HMAC(secret, date+salt)가 아니다"
    )
    return auth


# ---------------------------------------------------------------- 가짜 솔라피 HTTP 서버


@dataclass
class Reply:
    """가짜 서버가 요청 하나에 돌려줄 것.

    - `delay`: 아무것도 보내기 전에 기다리는 초.
    - `trickle`: 상태줄·헤더를 바로 보낸 뒤 본문을 한 바이트씩 이 간격(초)으로 보낸다.
    - `drop`: 요청을 다 읽은 뒤 응답 없이 연결을 닫는다.
    """

    status: int = 200
    body: bytes = field(default_factory=lambda: json.dumps(OK_BODY).encode())
    content_type: str = "application/json"
    headers: dict[str, str] = field(default_factory=dict)
    delay: float = 0.0
    trickle: float = 0.0
    drop: bool = False

    @classmethod
    def of_json(cls, value: Any, status: int = 200, **kw: Any) -> Reply:
        return cls(status=status, body=json.dumps(value, ensure_ascii=False).encode(), **kw)


class _Handler(BaseHTTPRequestHandler):
    server: _Server

    def log_message(self, format: str, *args: Any) -> None:
        """표준 오류 출력에 요청 줄을 쓰지 않는다(누출 검사의 stdout/stderr를 깨끗하게)."""

    def _read_body(self) -> bytes:
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            chunks = []
            while True:
                size = int(self.rfile.readline().strip().split(b";")[0], 16)
                if size == 0:
                    self.rfile.readline()
                    break
                chunks.append(self.rfile.read(size))
                self.rfile.readline()
            return b"".join(chunks)
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length)

    def _handle(self) -> None:
        fake = self.server.fake
        body = self._read_body()
        attempt = Attempt(
            method=self.command,
            target=self.path,
            headers=list(self.headers.items()),
            body=body,
            at=time.monotonic(),
        )
        reply = fake.record(attempt)
        if reply.drop:
            self.close_connection = True
            return
        if reply.delay and fake.stopped.wait(reply.delay):
            return
        self.send_response(reply.status)
        self.send_header("Content-Type", reply.content_type)
        self.send_header("Content-Length", str(len(reply.body)))
        self.send_header("Connection", "close")
        for k, v in reply.headers.items():
            self.send_header(k, v)
        self.end_headers()
        if reply.trickle:
            for i in range(len(reply.body)):
                self.wfile.write(reply.body[i : i + 1])
                self.wfile.flush()
                if fake.stopped.wait(reply.trickle):
                    return
        else:
            self.wfile.write(reply.body)
        self.close_connection = True

    do_POST = _handle
    do_GET = _handle
    do_PUT = _handle
    do_PATCH = _handle
    do_DELETE = _handle


class _Server(ThreadingHTTPServer):
    daemon_threads = True
    block_on_close = False
    fake: FakeSolapi


class FakeSolapi:
    """127.0.0.1 임의 포트에 뜨는 가짜 솔라피. 받은 요청을 `attempts`에 쌓는다.

    응답은 `replies`(앞에서부터 하나씩), 비면 `default`. 기본은 성공(200, 실패 목록 빈 배열).
    """

    def __init__(self) -> None:
        self.attempts: list[Attempt] = []
        self.replies: list[Reply] = []
        self.default = Reply()
        self.stopped = threading.Event()
        self._lock = threading.Lock()
        self._server = _Server(("127.0.0.1", 0), _Handler)
        self._server.fake = self
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    @property
    def url(self) -> str:
        host, port = self._server.server_address[:2]
        return f"http://{host!s}:{port}"

    def record(self, attempt: Attempt) -> Reply:
        with self._lock:
            self.attempts.append(attempt)
            return self.replies.pop(0) if self.replies else self.default

    def seen(self) -> list[Attempt]:
        with self._lock:
            return list(self.attempts)

    def texts_to(self, to_e164: str) -> list[str]:
        domestic = "0" + to_e164.removeprefix("+82")
        return [a.text() for a in self.seen() if a.to() == domestic]

    def close(self) -> None:
        self.stopped.set()
        self._server.shutdown()
        self._server.server_close()


class SolapiOutbox(RecordingSender):
    """`Auth`·`DeleteApi` 도우미가 보는 "보낸 문자"를 가짜 솔라피가 받은 요청에서 읽는다."""

    def __init__(self, fake: FakeSolapi) -> None:
        super().__init__()
        self.fake = fake

    def texts_to(self, to_e164: str) -> list[str]:
        return self.fake.texts_to(to_e164)


def closed_port_url() -> str:
    """아무도 듣지 않는 127.0.0.1 포트(연결 거부)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return f"http://127.0.0.1:{port}"


# ---------------------------------------------------------------- httpx.MockTransport

Step = Callable[[httpx.Request], Any]


def respond(status: int = 200, *, json_body: Any = OK_BODY, content: bytes | None = None) -> Step:
    def step(request: httpx.Request) -> httpx.Response:
        if content is not None:
            return httpx.Response(status, content=content, request=request)
        return httpx.Response(status, json=json_body, request=request)

    return step


def raises(exc_type: type[httpx.RequestError], message: str) -> Step:
    def step(request: httpx.Request) -> httpx.Response:
        raise exc_type(message, request=request)

    return step


def stall(seconds: float) -> Step:
    """응답도 예외도 없이 `seconds`초 동안 붙잡는다(httpx 시간 제한이 닿지 않는 단계)."""

    async def step(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(seconds)
        return httpx.Response(200, json=OK_BODY, request=request)

    return step


def raises_any(exc: BaseException) -> Step:
    """httpx 예외가 아닌 것을 포함해 `exc`를 그대로 올린다."""

    def step(request: httpx.Request) -> httpx.Response:
        raise exc

    return step


class Script:
    """`httpx.MockTransport`. 시도마다 `steps`를 앞에서부터 하나씩 쓴다. 비면 성공."""

    def __init__(self, *steps: Step) -> None:
        self.steps = list(steps)
        self.attempts: list[Attempt] = []
        self.transport = httpx.MockTransport(self._handle)

    def _handle(self, request: httpx.Request) -> Any:
        body = request.read()
        self.attempts.append(
            Attempt(
                method=request.method,
                target=str(request.url),
                headers=list(request.headers.items()),
                body=body,
                at=time.monotonic(),
            )
        )
        step = self.steps.pop(0) if self.steps else respond()
        return step(request)


# ---------------------------------------------------------------- 실행·결과


def outcome(sender: Any, to_e164: str, text: str) -> BaseException | None:
    """새 이벤트 루프에서 `send`를 한 번 부르고, 올린 예외(없으면 None)를 돌려준다."""

    async def go() -> BaseException | None:
        try:
            await sender.send(to_e164, text)
        except Exception as exc:
            return exc
        return None

    return asyncio.run(go())


def exception_text(exc: BaseException) -> str:
    """예외에서 볼 수 있는 모든 글: 메시지, repr, args, 속성, 연결된 예외를 포함한 트레이스백."""
    parts = [str(exc), repr(exc), repr(exc.args)]
    parts.append(repr(getattr(exc, "__dict__", {})))
    parts.append(repr(getattr(exc, "__notes__", None)))
    parts.append("".join(traceback.format_exception(exc)))
    return "\n".join(parts)


# ---------------------------------------------------------------- 실제 솔라피 차단(안전망)


@contextmanager
def block_real_solapi(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    """`solapi.com` 호스트 이름 풀이를 막고 프록시 환경 변수를 지운다. 막힌 이름 목록을 준다.

    구현이 `base_url`·`transport`를 무시해도 실제 솔라피로 나가지 않게 하는 안전망이다.
    """
    for name in PROXY_VARS:
        monkeypatch.delenv(name, raising=False)
    blocked: list[str] = []
    original = socket.getaddrinfo

    def guarded(host: Any, *args: Any, **kwargs: Any) -> Any:
        name = host.decode() if isinstance(host, bytes) else str(host)
        if "solapi" in name.lower() or name.lower().endswith(".test"):
            blocked.append(name)
            raise socket.gaierror(socket.EAI_NONAME, "blocked by acceptance test")
        return original(host, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", guarded)
    yield blocked
