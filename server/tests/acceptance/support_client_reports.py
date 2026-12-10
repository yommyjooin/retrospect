"""클라이언트 보고(#80) 인수 테스트 도우미.

계약: `docs/architecture/contracts/client-reports.md`, 줄 형식은 `contracts/events-and-logs.md`.
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.

- `ReportsApp.post`는 `POST /client-reports` 하나를 보낸다. 기본은 웹이 보내는 모양이다:
  `Content-Type: text/plain;charset=UTF-8`, `Origin: ORIGIN`, `X-Client` 없음, 쿠키 없음.
- IP: 기본은 요청마다 새 `X-Forwarded-For` 값(다른 IP 키)이다. 횟수 제한(IP 키별 30번)이 다른
  테스트의 요청 수에 걸리지 않게 한다. 횟수 제한을 보는 테스트는 `ip=`를 직접 준다.
  테스트 클라이언트의 연결 주소(`scope["client"]`)는 `CONNECTION_IP`다.
- 줄은 `support_lines.capture_lines()`로 모은다(모든 줄이 `check_line`을 거친다). 보고 줄
  (`page_view`, `web_vital`, `client_error`)과 `report_drop` 줄은 여기 `check_report_line`,
  `check_drop_line`이 계약의 키 집합·값 집합을 더 본다.
"""

from __future__ import annotations

import asyncio
import importlib
import itertools
import json
import re
from collections.abc import Callable, Iterable, Iterator
from contextlib import ExitStack
from datetime import UTC, datetime
from typing import Any

import httpx

from tests.acceptance.support_lines import COMMON_KEYS, LineCapture, request_id_of

__all__ = [
    "ALL_REASONS",
    "BROWSERS",
    "BUILD_SHAPES",
    "CLIENT_KINDS",
    "CONNECTION_IP",
    "MISSING",
    "OSES",
    "PATH",
    "PLATFORMS",
    "TEXT_PLAIN",
    "ReportsApp",
    "ReportsFactory",
    "SwitchClock",
    "app_api_routes",
    "asgi_post",
    "assert_204",
    "body_of_size",
    "check_drop_line",
    "check_report_line",
    "client_lines",
    "drop_lines",
    "error_item",
    "fresh_ip",
    "is_build_shape",
    "iter_texts",
    "page_view",
    "parse_minute",
    "reasons",
    "report",
    "vital",
    "web_routes",
]

PATH = "/client-reports"
TEXT_PLAIN = "text/plain;charset=UTF-8"
CONNECTION_IP = "192.0.2.10"

CLIENT_KINDS = ("page_view", "web_vital", "client_error")
PLATFORMS = frozenset({"web", "ios", "android", "other"})
BROWSERS = frozenset({"kakaotalk", "samsung", "chrome", "safari", "other"})
OSES = frozenset({"ios", "android", "other"})
ALL_REASONS = (
    "rate_limited",
    "too_large",
    "too_many_items",
    "malformed",
    "invalid_item",
    "extension",
)
SOURCES = frozenset({"onerror", "unhandledrejection", "handle_error", "api"})
VITALS = frozenset({"LCP", "INP", "CLS", "FCP", "TTFB"})
# 계약 "build 모양"(#209): 셋 중 하나와 전체가 같을 때만 남는다.
# `fullmatch`라 끝 줄바꿈도 맞지 않는다.
BUILD_SHAPES = (
    re.compile(r"[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9a-f]{6,12}"),
    re.compile(r"(?=[0-9]*[a-f])[0-9a-f]{7,40}"),
    re.compile(r"[0-9]{13}"),
)
REQUEST_ID = re.compile(r"[0-9a-f]{32}")

COMMON_REPORT_KEYS = COMMON_KEYS | {
    "route",
    "platform",
    "build",
    "signed_in",
    "browser",
    "browser_major",
    "os",
}
PAGE_VIEW_KEYS = COMMON_REPORT_KEYS
WEB_VITAL_KEYS = COMMON_REPORT_KEYS | {"name", "value"}
CLIENT_ERROR_KEYS = COMMON_REPORT_KEYS | {"source", "error_message", "stack"}
API_ERROR_KEYS = CLIENT_ERROR_KEYS | {"api_route", "status"}
DROP_KEYS = COMMON_KEYS | {"minute", "dropped", "reasons"}

_MISSING = object()
MISSING = _MISSING  # 본문 만들기에서 키를 빼라는 표시
_FRESH = object()
_ips = itertools.count(1)


def is_build_shape(value: str) -> bool:
    """계약 "build 모양" 셋 중 하나와 전체가 같은가."""
    return any(shape.fullmatch(value) for shape in BUILD_SHAPES)


def fresh_ip() -> str:
    """실행 안에서 겹치지 않는 IPv4(198.18.0.0/15, 벤치마크용 대역)."""
    n = next(_ips)
    return f"198.{18 + (n >> 16) % 2}.{(n >> 8) & 255}.{n & 255}"


# ---------------------------------------------------------------- 계약 이름


def web_routes() -> frozenset[str]:
    """계약 이름 `app.features.client_reports.WEB_ROUTES`(C-80a). 구현 전에는 없으므로
    `importlib`로 가져온다."""
    value: frozenset[str] = importlib.import_module("app.features.client_reports").WEB_ROUTES
    return value


def app_api_routes(app: Any) -> list[str]:
    """서버 경로 틀 목록: 이 앱의 OpenAPI `paths` 키(`app.openapi()["paths"]`, 계약 C-80f)."""
    paths: dict[str, Any] = app.openapi()["paths"]
    return sorted(paths)


# ---------------------------------------------------------------- 본문 만들기


def page_view(route: object = "/i/[code]") -> dict[str, Any]:
    return {"type": "page_view", "route": route}


def vital(name: object = "LCP", value: object = 1830.5, route: object = "/") -> dict[str, Any]:
    return {"type": "web_vital", "route": route, "name": name, "value": value}


def error_item(
    source: object = "onerror",
    message: object = "TypeError: x is undefined",
    stack: object = _MISSING,
    route: object = "/i/[code]",
    **extra: object,
) -> dict[str, Any]:
    item: dict[str, Any] = {"type": "error", "route": route, "source": source}
    if message is not _MISSING:
        item["message"] = message
    if stack is not _MISSING:
        item["stack"] = stack
    item.update(extra)
    return item


def report(*items: object, **top: object) -> dict[str, Any]:
    """본문 하나. 기본 `platform: web`, `build`, `signed_in: false`.

    `top`의 값이 `MISSING`이면 그 키를 뺀다.
    """
    body: dict[str, Any] = {
        "platform": "web",
        "build": "2026.12.20-a1b2c3",
        "signed_in": False,
        "items": list(items),
    }
    for key, value in top.items():
        if value is _MISSING:
            body.pop(key, None)
        else:
            body[key] = value
    return body


def body_of_size(size: int, *items: object) -> bytes:
    """정확히 `size`바이트인 올바른 본문(모르는 최상위 키 `pad`로 길이를 맞춘다)."""
    base = report(*items, pad="")
    raw = json.dumps(base, separators=(",", ":")).encode()
    assert len(raw) <= size, (len(raw), size)
    base["pad"] = "a" * (size - len(raw))
    out = json.dumps(base, separators=(",", ":")).encode()
    assert len(out) == size, (len(out), size)
    return out


# ---------------------------------------------------------------- 시계


class SwitchClock:
    """조작 가능한 시계. `mode`가 `"naive"`면 tz 없는 값, `"raise"`면 예외를 올린다."""

    def __init__(self, start: datetime) -> None:
        self.now = start
        self.mode = "ok"

    def __call__(self) -> datetime:
        if self.mode == "raise":
            raise RuntimeError("clock broken")
        if self.mode == "naive":
            return self.now.replace(tzinfo=None)
        return self.now

    def set(self, when: datetime) -> datetime:
        self.now = when
        return when


# ---------------------------------------------------------------- 앱


class ReportsApp:
    """`create_app()` 앱 하나와 그 테스트 클라이언트."""

    def __init__(self, app: Any, client: Any, clock: SwitchClock, stack: ExitStack) -> None:
        self.app = app
        self.client = client
        self.clock = clock
        self._stack = stack

    def close(self) -> None:
        """테스트 클라이언트를 닫는다(lifespan 종료). 두 번 불러도 된다."""
        self._stack.close()

    def post(
        self,
        body: object = _MISSING,
        *,
        raw: bytes | None = None,
        ip: object = _FRESH,
        content_type: str | None = TEXT_PLAIN,
        origin: str | None = None,
        headers: Iterable[tuple[str, str]] = (),
        user_agent: str | None = "testclient",
        method: str = "POST",
        path: str = PATH,
    ) -> httpx.Response:
        """요청 하나. `raw`가 있으면 그 바이트, 아니면 `body`를 JSON으로(없으면 본문 없음).

        `ip`: 기본은 새 IP(`X-Forwarded-For`), `None`이면 그 헤더를 보내지 않는다.
        `origin`: `None`이면 `Origin`을 보내지 않는다. `user_agent`가 `None`이면 그 헤더를 뺀다.
        """
        h: list[tuple[str, str]] = []
        if ip is _FRESH:
            h.append(("X-Forwarded-For", fresh_ip()))
        elif ip is not None:
            h.append(("X-Forwarded-For", str(ip)))
        if content_type is not None:
            h.append(("Content-Type", content_type))
        if origin is not None:
            h.append(("Origin", origin))
        if user_agent is not None:
            h.append(("User-Agent", user_agent))
        h.extend(headers)
        content: bytes | None = raw
        if content is None and body is not _MISSING:
            content = json.dumps(body, ensure_ascii=False).encode()
        self.client.cookies.clear()
        req = self.client.build_request(method, path, headers=h, content=content)
        if user_agent is None and "user-agent" in req.headers:
            del req.headers["user-agent"]
        if content_type is None and "content-type" in req.headers:
            del req.headers["content-type"]
        response: httpx.Response = self.client.send(req)
        self.client.cookies.clear()
        return response

    def send_many(self, n: int, body: object, **kw: Any) -> list[httpx.Response]:
        return [self.post(body, **kw) for _ in range(n)]


ReportsFactory = Callable[..., ReportsApp]


async def asgi_post(
    app: Any,
    body: bytes,
    *,
    client_host: str = CONNECTION_IP,
    headers: Iterable[tuple[str, str]] = (),
    on_end: Callable[[], None] | None = None,
) -> int:
    """ASGI로 직접 `POST /client-reports` 하나를 보내고 응답 상태를 돌려준다.

    lifespan은 이미 테스트 클라이언트가 열어 둔 앱에 쓴다. `client_host`는 `scope["client"]`의
    호스트다. `on_end`는 마지막 응답 본문 메시지(`more_body` 거짓)를 받은 그 순간에 부른다.
    본문을 다 넘긴 뒤의 `receive`는 응답이 끝날 때까지 기다렸다가 `http.disconnect`를 준다.
    """
    done = asyncio.Event()
    given = False
    status = 0

    async def receive() -> dict[str, Any]:
        nonlocal given
        if not given:
            given = True
            return {"type": "http.request", "body": body, "more_body": False}
        await done.wait()
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        nonlocal status
        if message["type"] == "http.response.start":
            status = int(message["status"])
        elif message["type"] == "http.response.body" and not message.get("more_body", False):
            if on_end is not None:
                on_end()
            done.set()

    raw_headers = [(b"host", b"testserver"), (b"content-length", str(len(body)).encode())]
    raw_headers += [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in headers]
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": PATH,
        "raw_path": PATH.encode(),
        "query_string": b"",
        "root_path": "",
        "headers": raw_headers,
        "client": (client_host, 50001),
        "server": ("testserver", 80),
        "state": {},
    }
    await app(scope, receive, send)
    done.set()
    return status


# ---------------------------------------------------------------- 응답·줄 검사


def assert_204(r: httpx.Response) -> None:
    """계약의 언제나 `204`: 본문 없음, `X-Request-Id` 하나, `Cache-Control: no-store`, 쿠키 없음."""
    assert r.status_code == 204, (r.status_code, r.text)
    assert r.content == b"", r.content
    request_id_of(r)
    cache = [t.strip().lower() for v in r.headers.get_list("cache-control") for t in v.split(",")]
    assert "no-store" in cache, r.headers
    assert r.headers.get_list("set-cookie") == [], r.headers.get_list("set-cookie")


def check_report_line(data: dict[str, Any]) -> dict[str, Any]:
    """`page_view`·`web_vital`·`client_error` 줄의 계약(키 집합, 등급, 메시지, 값 집합)."""
    kind = data["log_kind"]
    assert kind in CLIENT_KINDS, data
    assert "request_id" not in data, data
    assert "@type" not in data and "serviceContext" not in data, data
    if kind == "page_view":
        assert set(data) == PAGE_VIEW_KEYS, sorted(set(data) ^ PAGE_VIEW_KEYS)
        assert data["severity"] == "INFO" and data["message"] == "page_view", data
    elif kind == "web_vital":
        assert set(data) == WEB_VITAL_KEYS, sorted(set(data) ^ WEB_VITAL_KEYS)
        assert data["severity"] == "INFO" and data["message"] == "web_vital", data
        assert data["name"] in VITALS, data
        v = data["value"]
        assert type(v) in (int, float) and 0 <= v <= 3_600_000, data
    else:
        assert data["severity"] == "ERROR" and data["message"] == "client_error", data
        assert data["source"] in SOURCES, data
        if data["source"] == "api":
            allowed = API_ERROR_KEYS | {"api_request_id"}
            assert API_ERROR_KEYS <= set(data) <= allowed, sorted(set(data) ^ API_ERROR_KEYS)
            assert isinstance(data["api_route"], str), data
            s = data["status"]
            assert s is None or (type(s) is int and 0 <= s <= 599), data
            if "api_request_id" in data:
                assert REQUEST_ID.fullmatch(data["api_request_id"]), data
        else:
            assert set(data) == CLIENT_ERROR_KEYS, sorted(set(data) ^ CLIENT_ERROR_KEYS)
        assert isinstance(data["error_message"], str) and len(data["error_message"]) <= 500
        assert isinstance(data["stack"], str) and len(data["stack"]) <= 4096
    route = data["route"]
    assert isinstance(route, str) and (route == "unknown" or route in web_routes()), data
    assert data["platform"] in PLATFORMS, data
    b = data["build"]
    assert isinstance(b, str) and (b == "unknown" or is_build_shape(b)), data
    assert data["signed_in"] is None or type(data["signed_in"]) is bool, data
    assert data["browser"] in BROWSERS, data
    major = data["browser_major"]
    assert major is None or (type(major) is int and 0 <= major <= 9999), data
    if data["browser"] == "other":
        assert major is None, data
    assert data["os"] in OSES, data
    return data


def parse_minute(value: object) -> datetime:
    """RFC 3339 UTC 문자열을 읽는다(`Z` 또는 `+00:00`)."""
    assert isinstance(value, str), value
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]00:00)", value), value
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    offset = parsed.utcoffset()
    assert offset is not None and offset.total_seconds() == 0, value
    return parsed.astimezone(UTC)


def check_drop_line(data: dict[str, Any]) -> dict[str, Any]:
    """`report_drop` 줄의 계약."""
    assert data["log_kind"] == "report_drop", data
    assert set(data) == DROP_KEYS, sorted(set(data) ^ DROP_KEYS)
    assert data["severity"] == "INFO" and data["message"] == "report_drop", data
    reasons = data["reasons"]
    assert isinstance(reasons, dict) and set(reasons) == set(ALL_REASONS), reasons
    assert all(type(v) is int and v >= 0 for v in reasons.values()), reasons
    assert type(data["dropped"]) is int and data["dropped"] == sum(reasons.values()), data
    assert data["dropped"] >= 1, data
    minute = parse_minute(data["minute"])
    assert minute.second == 0 and minute.microsecond == 0, data
    return data


def client_lines(cap: LineCapture, kind: str | None = None) -> list[dict[str, Any]]:
    """보고 줄(종류 `kind`, 없으면 셋 모두). 모두 `check_report_line`을 거친다."""
    out = []
    for ln in cap.lines():
        if ln.kind in CLIENT_KINDS:
            check_report_line(ln.data)
            if kind is None or ln.kind == kind:
                out.append(ln.data)
    return out


def drop_lines(cap: LineCapture) -> list[dict[str, Any]]:
    return [check_drop_line(d) for d in cap.of_kind("report_drop")]


def reasons(**counts: int) -> dict[str, int]:
    """여섯 이유를 모두 가진 기대값."""
    unknown = set(counts) - set(ALL_REASONS)
    assert not unknown, unknown
    return {r: counts.get(r, 0) for r in ALL_REASONS}


def iter_texts(cap: LineCapture) -> Iterator[str]:
    """모든 앱 줄의 줄 글과 레코드 메시지."""
    for ln in cap.lines():
        yield ln.text
        yield ln.message
