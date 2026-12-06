"""기본 주소 직접 접근 막기(#80 Worker, `ORIGIN_SECRET`) 인수 테스트 도우미.

계약: `docs/architecture/contracts/auth.md` "기본 주소 직접 접근 막기",
`docs/architecture/server-foundation.md` `ORIGIN_SECRET`.
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.

- `GuardedApi`는 테스트 클라이언트의 기본 헤더로 맞는 `X-Origin-Secret`을 붙인다. 그래서 기존
  도우미(`issue`, `web_login`, `new_season` …)는 Worker를 거친 요청처럼 그대로 쓴다.
- `call(..., secret=...)`은 그 헤더를 빼거나(`None`) 다른 값으로 바꿔 한 요청을 보낸다.
- 테스트 클라이언트는 헤더 값을 그대로 ASGI 앱에 넘긴다(앞뒤 공백·탭 포함). 실제 HTTP 서버는
  앞뒤 공백을 지울 수 있지만, 계약은 받은 값을 그대로 비교하라고 하므로 테스트는 그대로 보낸다.
"""

from __future__ import annotations

import logging
import secrets
import string
import threading
from dataclasses import dataclass
from typing import Any

import httpx
from starlette.testclient import TestClient, WebSocketDenialResponse
from starlette.websockets import WebSocketDisconnect

from tests.acceptance.support import _auth_headers
from tests.acceptance.support_web import ORIGIN, WebApi, cookie_header

__all__ = [
    "ALLOWED_CHARS",
    "NOT_FOUND",
    "SECRET_HEADER",
    "GuardedApi",
    "WsOutcome",
    "assert_blocked",
    "guard",
    "new_secret",
    "warnings_in",
    "ws_connect",
]

SECRET_HEADER = "X-Origin-Secret"
NOT_FOUND = {"error": "not_found"}
# 계약: ASCII 영문·숫자·`-`·`_`
ALLOWED_CHARS = string.ascii_letters + string.digits + "-_"

_DEFAULT = object()


def new_secret(length: int = 43) -> str:
    """허용 글자만으로 된 `length`자 비밀값. 실행마다 다르다. 영문 대소문자·숫자가 다 들어간다."""
    assert length >= 4
    while True:
        value = "".join(secrets.choice(ALLOWED_CHARS) for _ in range(length))
        if (
            any(c.islower() for c in value)
            and any(c.isupper() for c in value)
            and any(c.isdigit() for c in value)
        ):
            return value


def warnings_in(records: list[logging.LogRecord]) -> list[logging.LogRecord]:
    return [r for r in records if r.levelno >= logging.WARNING]


def assert_blocked(r: httpx.Response) -> None:
    """계약의 막는 `404`: `{"error": "not_found"}`, CORS 허용 헤더·세션 쿠키 `Set-Cookie` 없음."""
    assert r.status_code == 404, (r.status_code, r.text)
    assert r.json() == NOT_FOUND, r.text
    assert "access-control-allow-origin" not in r.headers, r.headers
    assert "access-control-allow-credentials" not in r.headers, r.headers
    cookies = [
        v for v in r.headers.get_list("set-cookie") if v.strip().startswith("__Host-session")
    ]
    assert cookies == [], cookies


class GuardedApi(WebApi):
    """맞는 `X-Origin-Secret`을 기본으로 붙이는 웹 요청 도우미."""

    def call(
        self,
        method: str,
        path: str,
        *,
        secret: str | bytes | None,
        cookie: str | None = None,
        bearer: str | None = None,
        origin: str | None = ORIGIN,
        x_client: str | None = "web",
        json: object = _DEFAULT,
        content: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        """요청 하나. `secret`이 `None`이면 `X-Origin-Secret`을 빼고, 아니면 그 값으로 보낸다.

        나머지는 `WebApi.send`와 같다(기본은 웹 요청, `Origin: ORIGIN`).
        """
        h: dict[str, Any] = dict(_auth_headers(bearer, None))
        if cookie is not None:
            h.update(cookie_header(cookie))
        if origin is not None:
            h["Origin"] = origin
        if x_client is not None:
            h["X-Client"] = x_client
        if headers:
            h.update(headers)
        if secret is not None:
            h[SECRET_HEADER] = secret  # 클라이언트 기본 헤더를 덮는다(바이트는 그대로 보낸다)
        kwargs: dict[str, Any] = {"headers": h}
        if content is not None:
            kwargs["content"] = content
            h.setdefault("Content-Type", "application/json")
        elif json is not _DEFAULT:
            kwargs["json"] = json
        self.client.cookies.clear()
        try:
            req = self.client.build_request(method, path, **kwargs)
            if secret is None and SECRET_HEADER in req.headers:
                del req.headers[SECRET_HEADER]
            return self._keep(self.client.send(req))
        finally:
            self.client.cookies.clear()

    def preflight(
        self, path: str, *, secret: str | bytes | None, origin: str = ORIGIN, method: str = "POST"
    ) -> httpx.Response:
        """허용 목록 안의 메서드·헤더를 묻는 사전 요청."""
        return self.call(
            "OPTIONS",
            path,
            secret=secret,
            origin=origin,
            x_client=None,
            headers={
                "Access-Control-Request-Method": method,
                "Access-Control-Request-Headers": "authorization, content-type, x-client",
            },
        )


def guard(api: WebApi, secret: str | None) -> GuardedApi:
    """`api`의 클라이언트를 그대로 쓰는 `GuardedApi`. `secret`이 있으면 기본 헤더로 붙인다."""
    g = GuardedApi(api.client, api.clock, api.sender)
    if secret is not None:
        api.client.headers[SECRET_HEADER] = secret
    return g


@dataclass(frozen=True)
class WsOutcome:
    """WebSocket 연결 요청의 결과.

    - `kind == "http"`: 연결을 열지 않고 HTTP 응답으로 거절함(`status`, `body`, `headers`).
    - `kind == "close"`: 연결을 열지 않고 WebSocket 닫기로 끝냄(`status`는 닫기 코드).
    - `kind == "open"`: 연결이 열림.
    """

    kind: str
    status: int | None = None
    body: bytes = b""
    headers: str = ""

    @property
    def refused_with_http_404(self) -> bool:
        return self.kind == "http" and self.status == 404


WS_TIMEOUT_SECONDS = 10.0


def ws_connect(client: TestClient, path: str, *, secret: str | bytes | None) -> WsOutcome:
    """`path`로 WebSocket 연결을 요청하고 첫 응답을 본다. `secret`이 `None`이면 헤더를 뺀다.

    `client`에는 기본 `X-Origin-Secret`이 없어야 한다(`guard(..., None)`).
    앱이 아무 응답도 하지 않으면(예: 예외) 멈추지 않도록 시간 제한을 둔다.
    """
    assert SECRET_HEADER not in client.headers, "기본 헤더가 없는 클라이언트를 쓴다"
    headers: dict[str, Any] = {}
    if secret is not None:
        headers[SECRET_HEADER] = secret
    result: list[WsOutcome | BaseException] = []

    def run() -> None:
        try:
            session = client.websocket_connect(path, headers=headers)
            session.__enter__()
        except WebSocketDenialResponse as denied:  # WebSocketDisconnect의 하위 클래스: 먼저
            result.append(
                WsOutcome(
                    "http",
                    denied.status_code,
                    denied.content,
                    repr(sorted(denied.headers.multi_items())),
                )
            )
        except WebSocketDisconnect as closed:
            result.append(WsOutcome("close", closed.code))
        except BaseException as exc:  # 테스트 스레드에서 다시 던진다
            result.append(exc)
        else:
            result.append(WsOutcome("open"))
            session.__exit__(None, None, None)

    worker = threading.Thread(target=run, daemon=True)
    worker.start()
    worker.join(WS_TIMEOUT_SECONDS)
    assert result, f"WebSocket 연결 요청 {path}에 {WS_TIMEOUT_SECONDS}초 안에 응답이 없음"
    got = result[0]
    if isinstance(got, BaseException):
        raise got
    return got
