"""요청 본문 크기 상한(#573) 인수 테스트 도우미.

계약: `docs/architecture/server-foundation.md` "요청 본문 크기 상한 (#573)",
`contracts/client-reports.md`(자기 상한), `contracts/auth.md`(CORS, 기본 주소 직접 접근 막기,
캐시 금지), `contracts/events-and-logs.md`(요청 id, 요청 로그 줄).
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.

- `drive()`는 앱에 ASGI로 직접 요청 하나를 보낸다. 테스트 클라이언트는 본문을 한 번에 다 읽어
  한 메시지로 넘기므로, "본문을 얼마나 읽었나"를 보려면 `receive`를 테스트가 쥐어야 한다.
  - 본문은 조각 목록(또는 끝없는 생성기)으로 준다. 앱이 `receive`를 부를 때마다 한 조각을 준다.
  - `consumed`: 응답 시작(`http.response.start`) 전에 앱에 넘긴 본문 바이트 수.
  - `stall=True`면 준 조각이 끝난 뒤 `receive`가 응답이 시작될 때까지 기다린다
    (보내다 멈춘 클라이언트).
  - 앱이 `deadline_s` 안에 응답하지 않으면 실패한다(멈추지 않는다).
- `on_portal()`은 `drive()`를 테스트 클라이언트가 lifespan을 연 같은 이벤트 루프에서 돌린다
  (DB 엔진이 그 루프에 묶여 있다).
- `chunks()`는 바이트를 조각으로 나누는 생성기다. 테스트 클라이언트에 `content=`로 넘기면
  `Content-Length` 없이 `Transfer-Encoding: chunked`로 보낸다(`assert_chunked_request`로 확인).
"""

from __future__ import annotations

import functools
import json
from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import anyio
import httpx

from tests.acceptance.support_lines import request_id_of

__all__ = [
    "LIMIT",
    "TOO_LARGE",
    "AsgiOutcome",
    "assert_chunked_request",
    "assert_no_store",
    "assert_too_large",
    "assert_too_large_outcome",
    "chunks",
    "crossing_prefix",
    "drive",
    "emoji_text",
    "endless",
    "largest_answer_body",
    "largest_season_body",
    "on_portal",
    "padded_json",
    "split_at",
]

LIMIT = 131072
TOO_LARGE = {"error": "body_too_large"}

# BMP 밖 글자(이모지 U+1F600..U+1F64F). JSON `ensure_ascii`로 쓰면 글자마다 `\uXXXX\uXXXX` 12바이트.
_EMOJI = [chr(cp) for cp in range(0x1F600, 0x1F650)]


def emoji_text(n: int, salt: int = 0) -> str:
    """BMP 밖 글자 `n`자(코드 포인트). 공백·금지 글자가 없다. `salt`로 글이 달라진다."""
    return "".join(_EMOJI[(i + salt) % len(_EMOJI)] for i in range(n))


# ---------------------------------------------------------------- 본문 만들기


def padded_json(size: int, body: dict[str, Any], key: str = "pad") -> bytes:
    """`body`에 모르는 키 `key`(문자열 `a`…)를 더해 정확히 `size`바이트가 되는 JSON 객체 바이트."""
    base = dict(body)
    base[key] = ""
    raw = json.dumps(base, separators=(",", ":")).encode()
    assert len(raw) <= size, (len(raw), size)
    base[key] = "a" * (size - len(raw))
    out = json.dumps(base, separators=(",", ":")).encode()
    assert len(out) == size, (len(out), size)
    return out


def largest_season_body(now: datetime) -> dict[str, Any]:
    """계약 "근거"의 가장 큰 정상 `POST /seasons` 본문.

    공개 전 질문 30개 + 공개일 질문 3개, 질문마다 200자, 이름 40자, 주제 40자, 모두 BMP 밖 글자.
    구역 순서는 줄지 않게(`past` 10, `present` 10, `future` 10) 둔다.
    """
    zones = ["past"] * 10 + ["present"] * 10 + ["future"] * 10
    questions: list[dict[str, Any]] = [
        {"text": emoji_text(200, salt=i), "answer_phase": "before_reveal", "zone": z}
        for i, z in enumerate(zones)
    ]
    questions += [
        {"text": emoji_text(200, salt=100 + i), "answer_phase": "after_reveal"} for i in range(3)
    ]
    return {
        "title": emoji_text(40, salt=7),
        "theme": emoji_text(40, salt=9),
        "questions": questions,
        "reveal_at": (now + timedelta(days=364)).isoformat(),
        "visibility": "link",
        "question_set": "custom",
    }


def largest_answer_body(question_id: str) -> dict[str, Any]:
    """계약 "근거"의 가장 큰 답 본문: 2000자 BMP 밖 글자."""
    return {"question_id": question_id, "body": emoji_text(2000, salt=3)}


# ---------------------------------------------------------------- 조각 나누기


def chunks(data: bytes, piece: int) -> Iterator[bytes]:
    """`data`를 `piece`바이트씩(마지막은 짧을 수 있다) 내주는 생성기."""
    assert piece >= 1
    for i in range(0, len(data), piece):
        yield data[i : i + piece]


def split_at(data: bytes, cuts: Iterable[int]) -> list[bytes]:
    """`cuts` 자리(정렬, 겹침·빈 조각 허용)에서 `data`를 자른다. 이어 붙이면 `data`다."""
    out: list[bytes] = []
    prev = 0
    for c in sorted(cuts):
        c = max(0, min(len(data), c))
        out.append(data[prev:c])
        prev = c
    out.append(data[prev:])
    assert b"".join(out) == data
    return out


ENDLESS_CAP = 4 * 1024 * 1024


def endless(piece: int = 4096, byte: bytes = b"a") -> Iterator[bytes]:
    """상한보다 훨씬 큰 본문(같은 크기 조각). 앱이 상한을 지키면 끝까지 가지 않는다.

    상한이 없는 앱이 메모리를 끝없이 쓰지 않도록 `ENDLESS_CAP`(4 MiB)을 넘기면 본문을 끝낸다.
    """
    block = byte * piece
    sent = 0
    while sent < ENDLESS_CAP:
        sent += piece
        yield block


def crossing_prefix(sizes: Iterable[int], limit: int = LIMIT) -> int:
    """조각 크기를 차례로 더해 처음으로 `limit + 1` 이상이 되는 합(그 조각까지 읽은 바이트 수)."""
    total = 0
    for s in sizes:
        total += s
        if total > limit:
            return total
    raise AssertionError(f"조각을 다 더해도 {limit}바이트를 넘지 않는다: {total}")


# ---------------------------------------------------------------- 응답 검사


def assert_no_store(r: httpx.Response) -> None:
    cache = [t.strip().lower() for v in r.headers.get_list("cache-control") for t in v.split(",")]
    assert "no-store" in cache, r.headers


def assert_too_large(r: httpx.Response, *, no_store: bool = True) -> None:
    """계약의 거절 응답: `413 {"error": "body_too_large"}`, `X-Request-Id`, `no-store`.

    `no_store=False`는 `/health`·`/health/db`용이다: auth.md "캐시 금지"가 그 응답을 빼고,
    413의 헤더는 "다른 응답과 같다".
    """
    assert r.status_code == 413, (r.status_code, r.text[:300])
    assert r.json() == TOO_LARGE, r.text[:300]
    request_id_of(r)
    if no_store:
        assert_no_store(r)


def assert_chunked_request(client: Any, method: str, path: str, content: Any) -> None:
    """테스트 클라이언트가 이 `content`를 `Content-Length` 없이 chunked로 보내는지 확인한다."""
    req = client.build_request(method, path, content=content)
    assert "content-length" not in req.headers, req.headers
    assert req.headers.get("transfer-encoding") == "chunked", req.headers


# ---------------------------------------------------------------- ASGI 직접 요청


@dataclass
class AsgiOutcome:
    """`drive()`의 결과."""

    status: int = 0
    headers: list[tuple[bytes, bytes]] = field(default_factory=list)
    body: bytes = b""
    consumed: int = 0  # 응답 시작 전에 앱에 넘긴 본문 바이트
    body_messages: int = 0  # 응답 시작 전에 앱에 넘긴 `http.request` 메시지 수
    finished_body: bool = False  # 응답 시작 전에 `more_body: false`까지 넘겼나

    def header_list(self, name: str) -> list[str]:
        key = name.lower().encode("latin-1")
        return [v.decode("latin-1") for k, v in self.headers if k.lower() == key]

    def json(self) -> Any:
        return json.loads(self.body)


def assert_too_large_outcome(out: AsgiOutcome) -> None:
    assert out.status == 413, (out.status, out.body[:300])
    assert out.json() == TOO_LARGE, out.body[:300]
    ids = out.header_list("x-request-id")
    assert len(ids) == 1, ids
    cache = [t.strip().lower() for v in out.header_list("cache-control") for t in v.split(",")]
    assert "no-store" in cache, out.headers


async def drive(
    app: Any,
    *,
    method: str = "POST",
    path: str = "/seasons",
    body: Iterable[bytes] = (),
    content_length: Sequence[str | bytes] | None = None,
    headers: Iterable[tuple[str, str | bytes]] = (),
    stall: bool = False,
    state: dict[str, Any] | None = None,
    deadline_s: float = 10.0,
) -> AsgiOutcome:
    """ASGI로 요청 하나를 보내고 결과를 돌려준다.

    - `content_length`: 보낼 `Content-Length` 헤더 값들(여러 개면 헤더가 여러 줄). `None`이면
      `Content-Length` 없이 `Transfer-Encoding: chunked`를 붙인다.
    - `body`: 앱이 `receive`를 부를 때마다 하나씩 줄 조각. 끝없는 생성기도 된다.
    - `stall`: 조각이 끝난 뒤 마지막 메시지(`more_body: false`)를 주지 않고 응답 시작까지 기다린다.
    """
    out = AsgiOutcome()
    started = anyio.Event()
    done = anyio.Event()
    it = iter(body)
    sentinel = object()
    pending: Any = next(it, sentinel)
    ended = False

    async def receive() -> dict[str, Any]:
        nonlocal pending, ended
        if started.is_set() or ended:
            await done.wait()
            return {"type": "http.disconnect"}
        if pending is sentinel:
            if stall:
                await started.wait()
                await done.wait()
                return {"type": "http.disconnect"}
            ended = True
            out.body_messages += 1
            out.finished_body = True
            return {"type": "http.request", "body": b"", "more_body": False}
        current: bytes = pending
        pending = next(it, sentinel)
        more = pending is not sentinel or stall
        out.consumed += len(current)
        out.body_messages += 1
        if not more:
            ended = True
            out.finished_body = True
        return {"type": "http.request", "body": current, "more_body": more}

    async def send(message: dict[str, Any]) -> None:
        if message["type"] == "http.response.start":
            out.status = int(message["status"])
            out.headers = [(bytes(k), bytes(v)) for k, v in message.get("headers", [])]
            started.set()
        elif message["type"] == "http.response.body":
            out.body += bytes(message.get("body", b""))
            if not message.get("more_body", False):
                done.set()

    raw: list[tuple[bytes, bytes]] = [(b"host", b"testserver")]
    if content_length is None:
        raw.append((b"transfer-encoding", b"chunked"))
    else:
        for v in content_length:
            raw.append((b"content-length", v if isinstance(v, bytes) else v.encode("latin-1")))
    has_type = False
    for k, v in headers:
        raw.append((k.lower().encode("latin-1"), v if isinstance(v, bytes) else v.encode("utf-8")))
        has_type = has_type or k.lower() == "content-type"
    if not has_type:
        raw.append((b"content-type", b"application/json"))
    path_only, _, query = path.partition("?")
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path_only,
        "raw_path": path_only.encode(),
        "query_string": query.encode(),
        "root_path": "",
        "headers": raw,
        "client": ("192.0.2.77", 50123),
        "server": ("testserver", 80),
        "state": dict(state or {}),
    }
    with anyio.fail_after(deadline_s):
        await app(scope, receive, send)
    done.set()
    assert started.is_set(), "앱이 응답을 시작하지 않고 끝났다"
    return out


def on_portal(client: Any, **kwargs: Any) -> AsgiOutcome:
    """테스트 클라이언트(`with`로 연 것)의 이벤트 루프에서 `drive(client.app, ...)`를 돌린다."""
    portal = client.portal
    assert portal is not None, "lifespan을 연 테스트 클라이언트여야 한다"
    state = dict(getattr(client, "app_state", {}) or {})
    fn: Callable[[], Any] = functools.partial(drive, client.app, state=state, **kwargs)
    result: AsgiOutcome = portal.call(fn)
    return result
