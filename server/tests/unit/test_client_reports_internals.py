"""`app.features.client_reports` 내부 단위 테스트(contracts/client-reports.md, #80 항목 8).

인수 테스트가 보지 않는 구현 세부: 주소 식이 계약의 식과 같은 범위를 잡는지, 16KB 최악 입력에서
거르기가 선형인지, UA·IP 키 경계, 횟수 창(LRU·정리·시계 거꾸로), 본문 읽기 중단, 예외 방어(C-80j),
시계 실패 요청은 분을 넘기지 않음, `WEB_ROUTES`와 `web/src/routes`가 같은지.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import Callable, Iterator, MutableMapping, Sequence
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from app.features.client_reports import WEB_ROUTES
from app.features.client_reports import api as cr
from app.main import create_app

T0 = datetime(2031, 3, 14, 1, 0, 10, tzinfo=UTC)
SITE = "https://retro.dogu.im"
ORIGINS = frozenset({SITE})
ONE = json.dumps({"items": [{"type": "page_view", "route": "/"}]}).encode()


# ---------------------------------------------------------------- 도우미


class _Clock:
    def __init__(self, now: datetime = T0) -> None:
        self.now = now
        self.mode = "ok"

    def __call__(self) -> datetime:
        if self.mode == "raise":
            raise RuntimeError("clock broken")
        if self.mode == "naive":
            return self.now.replace(tzinfo=None)
        return self.now


@pytest.fixture
def started(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, _Clock, TestClient]]:
    """lifespan을 연 앱(DB 없음 = 준비 안 됨. 이 엔드포인트는 상관없다)."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("WEB_ORIGINS", SITE)
    monkeypatch.delenv("ORIGIN_SECRET", raising=False)
    clock = _Clock()
    app = create_app(clock=clock)
    with TestClient(app, raise_server_exceptions=False) as client:
        yield app, clock, client


class _Asgi:
    """ASGI 직접 호출 하나의 기록: `receive` 호출 수(응답 시작 전), 상태."""

    def __init__(self) -> None:
        self.status = 0
        self.receives_before_response = 0
        self.started = False


def _scope(headers: list[tuple[bytes, bytes]], client: Any) -> dict[str, Any]:
    scope: dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/client-reports",
        "raw_path": b"/client-reports",
        "query_string": b"",
        "root_path": "",
        "headers": [(b"host", b"testserver"), *headers],
        "server": ("testserver", 80),
        "state": {},
    }
    if client is not _NO_CLIENT:
        scope["client"] = client
    return scope


_NO_CLIENT = object()


def _call(
    app: FastAPI,
    messages: list[dict[str, Any]],
    headers: Sequence[tuple[bytes, bytes]] = (),
    client: Any = ("192.0.2.10", 50001),
) -> _Asgi:
    record = _Asgi()
    queue = list(messages)

    async def receive() -> dict[str, Any]:
        if not record.started:
            record.receives_before_response += 1
        if queue:
            return queue.pop(0)
        await asyncio.sleep(0)
        return {"type": "http.disconnect"}

    async def send(message: MutableMapping[str, Any]) -> None:
        if message["type"] == "http.response.start":
            record.started = True
            record.status = int(message["status"])

    asyncio.run(app(_scope(list(headers), client), receive, send))
    return record


def _body(data: bytes) -> list[dict[str, Any]]:
    return [{"type": "http.request", "body": data, "more_body": False}]


def _lines(caplog: pytest.LogCaptureFixture, kind: str) -> list[dict[str, Any]]:
    out = []
    for r in caplog.records:
        spec = getattr(r, "_retro_line", None)
        if isinstance(spec, dict) and spec.get("log_kind") == kind:
            out.append(spec)
    return out


def _state(app: FastAPI) -> cr._State:
    state = app.state.client_reports
    assert isinstance(state, cr._State)
    return state


# ---------------------------------------------------------------- 주소 식


_NAIVE_ADDRESS = re.compile(r"[A-Za-z][A-Za-z0-9+.-]*://[^\s()\"'<>]*")


@settings(max_examples=500, deadline=None)
@given(st.text(alphabet="aZ19+.-:/ ()\"'<>x_\n", max_size=40))
def test_the_linear_address_pattern_matches_the_contract_pattern(text: str) -> None:
    naive = [m.span() for m in _NAIVE_ADDRESS.finditer(text)]
    ours = [m.span(1) for m in cr._ADDRESS.finditer(text)]
    assert ours == naive


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("https://a/x.js:1:2", ("https://a/x.js", ":1:2")),
        ("https://a/x.js:12", ("https://a/x.js", ":12")),
        ("https://a/x.js:1:2:3", ("https://a/x.js:1", ":2:3")),
        ("https://a/x.js:", ("https://a/x.js:", "")),
        ("https://a/x.js:1a", ("https://a/x.js:1a", "")),
        ("https://a/x.js:\u0661", ("https://a/x.js:\u0661", "")),
        ("https://a:8443", ("https://a", ":8443")),
        ("https://", ("https://", "")),
    ],
)
def test_split_location(address: str, expected: tuple[str, str]) -> None:
    assert cr._split_location(address) == expected


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        (f"{SITE}/_app/immutable/chunks/a.js?x#y", f"{SITE}/_app/immutable/chunks/a.js"),
        (f"{SITE}/_app/immutable/chunks/a.js#y?x", f"{SITE}/_app/immutable/chunks/a.js"),
        (f"{SITE}/_app", "<self>"),
        (f"{SITE}?/_app/", "<self>"),
        (f"{SITE}#/_app/", "<self>"),
        (SITE, "<self>"),
        ("HTTPS://retro.dogu.im/_app/immutable/chunks/a.js", "<other>"),
        ("https://RETRO.dogu.im/_app/immutable/chunks/a.js", "<other>"),
        ("https://retro.dogu.im@evil.example/_app/immutable/chunks/a.js", "<other>"),
    ],
)
def test_rewrite_address(address: str, expected: str) -> None:
    assert cr._rewrite_address(address, ORIGINS) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        # 보호 조각(주소·위치) 사이 조각마다 3-6을 한다. 조각 끝은 경계다.
        (f"1234{SITE}/_app/immutable/chunks/a.js", f"<n>{SITE}/_app/immutable/chunks/a.js"),
        (f"9{SITE}/_app/immutable/chunks/a.js:1:2", f"9{SITE}/_app/immutable/chunks/a.js:1:2"),
        (f"/i/{SITE}/_app/immutable/chunks/a.js", f"/i/{SITE}/_app/immutable/chunks/a.js"),
        (f"Bearer {SITE}/_app/immutable/chunks/a.js", f"Bearer {SITE}/_app/immutable/chunks/a.js"),
        ("x https://e/a:1234:5678 9999", "x <other>:1234:5678 <n>"),
        (f"{SITE}/_app/immutable/chunks/a.js:1:2:3", "<self>:2:3"),  # 경로에 `:1`이 남는다
        (
            f"{SITE}/_app/immutable/chunks/a.js:12345:6789 12345",
            f"{SITE}/_app/immutable/chunks/a.js:12345:6789 <n>",
        ),
    ],
)
def test_filter_segments(text: str, expected: str) -> None:
    assert cr._filter(text, ORIGINS) == expected


def test_filter_markers_are_not_filtered_again() -> None:
    assert cr._filter("/i/K7MQ-XP2R Bearer x", ORIGINS) == "/i/<code> Bearer <t>"
    for marker in ("<code>", "<t>", "<n>", "<self>", "<other>"):
        assert cr._filter_plain(marker) == marker


# ---------------------------------------------------------------- 16KB 최악 입력 (선형)

_WORST: dict[str, Callable[[int], str]] = {
    "same_letter": lambda n: "a" * n,
    "letter_plus": lambda n: ("a+" * n)[:n],
    "scheme_sep": lambda n: ("://" * n)[:n],
    "scheme_no_sep": lambda n: ("a:/" * n)[:n],
    "addresses": lambda n: ("a://" * n)[:n],
    "digits": lambda n: "1" * n,
    "digit_dots": lambda n: ("1." * n)[:n],
    "bearer": lambda n: ("Bearer " * n)[:n],
    "bearer_spaces": lambda n: "Bearer" + " " * (n - 6),
    "bearer_glued": lambda n: ("Bearer" * n)[:n],
    "invite_path": lambda n: ("/i/" * n)[:n],
    "invites_word": lambda n: ("/invites" * n)[:n],
    "dashed_prefix": lambda n: ("aaaa-" * n)[:n],
    "runs_of_20": lambda n: (("a" * 20 + " ") * n)[:n],
    "token_chars": lambda n: ("a1-_" * n)[:n],
    "extension_prefix": lambda n: ("chrome-extension:/" * n)[:n],
    "short_numbers": lambda n: ("123 " * n)[:n],
    "arabic_digits": lambda n: "\u0661" * n,
    "locations": lambda n: ("a://b" + ":1" * n)[:n],
    "code8_like": lambda n: ("k7mqxp2r9" * n)[:n],
}


def _best_of(fn: Callable[[], object], runs: int = 5) -> float:
    best = float("inf")
    for _ in range(runs):
        started = time.perf_counter()
        fn()
        best = min(best, time.perf_counter() - started)
    return best


@pytest.mark.parametrize("name", sorted(_WORST))
def test_filtering_a_16kb_worst_case_input_is_fast_and_linear(name: str) -> None:
    make = _WORST[name]
    big, small = make(16384), make(4096)
    assert len(big) == 16384

    def run(text: str) -> Callable[[], object]:
        return lambda: (cr._has_extension(text, text), cr._filter(text, ORIGINS))

    t_big = _best_of(run(big))
    t_small = _best_of(run(small))
    assert t_big < 0.05, (name, t_big)
    # 4배 길이에서 선형이면 약 4배, 제곱이면 약 16배. 아주 짧은 시간은 잡음이라 바닥을 둔다.
    assert t_big < max(8 * t_small, 0.002), (name, t_big, t_small)


def test_the_contract_address_pattern_as_written_would_be_quadratic() -> None:
    """위 시간 검사가 제곱 시간을 실제로 잡는지(식을 그대로 쓰면 걸린다)."""
    big, small = "a" * 16384, "a" * 4096
    t_big = _best_of(lambda: list(_NAIVE_ADDRESS.finditer(big)), runs=3)
    t_small = _best_of(lambda: list(_NAIVE_ADDRESS.finditer(small)), runs=3)
    assert t_big > 8 * t_small


# ---------------------------------------------------------------- User-Agent


def _ua_scope(*values: bytes) -> dict[str, Any]:
    return {"headers": [(b"user-agent", v) for v in values]}


@pytest.mark.parametrize(
    ("ua", "expected"),
    [
        (b"Chrome/99999.0", ("chrome", None, "other")),
        (b"Chrome/00120.0", ("chrome", 120, "other")),
        (b"Chrome/0000", ("chrome", 0, "other")),
        (b"Chrome/" + b"9" * 400, ("chrome", None, "other")),
        (b"chrome/1", ("other", None, "other")),
        (b"Chrome/x Chrome/12", ("chrome", 12, "other")),
        (b"KAKAOTALK  10", ("kakaotalk", None, "other")),
        (b"KAKAOTALK/x KAKAOTALK 5", ("kakaotalk", None, "other")),
        (b"Safari/1 Version/", ("other", None, "other")),
        (b"iPod Android", ("other", None, "ios")),
        (b"x" * 512, ("other", None, "other")),
        (b"Chrome/1 " + b"x" * 503, ("chrome", 1, "other")),
        (b"Chrome/1 " + b"x" * 504, ("other", None, "other")),
        ("Chrome/1 \u00e9".encode("latin-1"), ("chrome", 1, "other")),
    ],
)
def test_user_agent_rules(ua: bytes, expected: tuple[str, int | None, str]) -> None:
    assert cr._user_agent(_ua_scope(ua)) == expected


def test_only_the_first_user_agent_header_is_read() -> None:
    assert cr._user_agent(_ua_scope(b"iPhone CriOS/7", b"Android Chrome/9")) == ("chrome", 7, "ios")
    assert cr._user_agent({"headers": []}) == ("other", None, "other")
    assert cr._user_agent({}) == ("other", None, "other")


# ---------------------------------------------------------------- IP 키


def _xff(value: bytes, client: Any = ("192.0.2.10", 1)) -> dict[str, Any]:
    return {"headers": [(b"x-forwarded-for", value)], "client": client}


@pytest.mark.parametrize(
    ("scope", "expected"),
    [
        ({"headers": []}, "unknown"),
        ({"headers": [], "client": None}, "unknown"),
        ({"headers": [], "client": (None, 1)}, "unknown"),
        ({"headers": [], "client": ("testclient", 1)}, "h:testclient"),
        ({"headers": [], "client": ("unknown", 1)}, "h:unknown"),
        ({"headers": [], "client": ("::ffff:192.0.2.1", 1)}, "4:192.0.2.1"),
        ({"headers": [], "client": ("2001:db8:1:2::1", 1)}, "6:20010db800010002"),
        (_xff(b"203.0.113.7"), "4:203.0.113.7"),
        (_xff(b"\t203.0.113.7 ,1.2.3.4"), "4:203.0.113.7"),
        (_xff(b"fe80::1%eth0"), "6:fe80000000000000"),
        (_xff(b"::ffff:203.0.113.7"), "4:203.0.113.7"),
        (_xff(b"203.0.113.7:80"), "4:192.0.2.10"),
        (_xff(b"01.2.3.4"), "4:192.0.2.10"),
        (_xff(b"\xff\xfe"), "4:192.0.2.10"),
        (_xff(b"bad", client=None), "unknown"),
        ({"headers": [(b"X-Forwarded-For", b"203.0.113.9")]}, "4:203.0.113.9"),
    ],
)
def test_ip_key(scope: dict[str, Any], expected: str) -> None:
    assert cr._ip_key(scope) == expected


def test_a_scope_without_a_client_uses_the_unknown_key_end_to_end(
    started: tuple[FastAPI, _Clock, TestClient],
) -> None:
    app, _, _ = started
    for _ in range(30):
        assert _call(app, _body(ONE), client=_NO_CLIENT).status == 204
    assert _call(app, _body(ONE), client=None).status == 204  # 31번째: None도 같은 키
    window = _state(app).window.keys
    assert list(window) == ["unknown"]
    assert len(window["unknown"]) == 30


# ---------------------------------------------------------------- 횟수 창

US = 1
SEC = 1_000_000


def test_window_boundary_is_exclusive_of_now_minus_60_seconds() -> None:
    w = cr._Window()
    for _ in range(30):
        assert w.admit("k", 0)
    assert not w.admit("k", 60 * SEC - US)
    assert w.admit("k", 60 * SEC)


def test_window_forgets_idle_keys_from_the_least_recently_used_end() -> None:
    w = cr._Window()
    w.admit("a", 0)
    w.admit("b", 10 * SEC)
    w.admit("c", 20 * SEC)
    w.admit("b", 30 * SEC)  # 순서: a, c, b
    w.admit("d", 75 * SEC)  # a(0)는 창 밖, c(20)는 창 안 → a만 지운다
    assert list(w.keys) == ["c", "b", "d"]
    w.admit("d", 200 * SEC)  # c, b 모두 창 밖
    assert list(w.keys) == ["d"]


def test_window_keeps_at_most_10000_keys_dropping_the_least_recently_used() -> None:
    w = cr._Window()
    for i in range(cr._MAX_KEYS):
        w.admit(f"k{i}", i)
    w.admit("k0", cr._MAX_KEYS)  # k0을 최근으로
    w.admit("new", cr._MAX_KEYS + 1)
    assert len(w.keys) == cr._MAX_KEYS
    assert "k1" not in w.keys and "k0" in w.keys and "new" in w.keys


def test_window_counts_only_hits_up_to_now_when_the_clock_goes_back() -> None:
    w = cr._Window()
    for _ in range(30):
        assert w.admit("k", 100 * SEC)
    # 시계가 50초 뒤로: 기록(100초)은 (now-60, now] 밖(미래)이라 세지 않는다.
    assert w.admit("k", 50 * SEC)
    assert len(w.keys["k"]) <= cr._MAX_HITS


def test_a_rate_limited_request_is_not_recorded() -> None:
    w = cr._Window()
    for _ in range(30):
        w.admit("k", 0)
    for _ in range(5):
        assert not w.admit("k", SEC)
    assert len(w.keys["k"]) == 30


# ---------------------------------------------------------------- 본문 읽기


def test_a_content_length_over_the_limit_is_never_read(
    started: tuple[FastAPI, _Clock, TestClient],
) -> None:
    app, _, _ = started
    rec = _call(app, _body(b"{}"), headers=[(b"content-length", b"16385")])
    assert rec.status == 204
    assert rec.receives_before_response == 0
    assert _state(app).drops.counts["too_large"] == 1


@pytest.mark.parametrize("value", [b"16384", b"abc", b"-1", b"1, 2", b"016385x"])
def test_other_content_lengths_are_read_by_counting_bytes(
    started: tuple[FastAPI, _Clock, TestClient], value: bytes
) -> None:
    app, _, _ = started
    rec = _call(app, _body(ONE), headers=[(b"content-length", value)])
    assert rec.status == 204
    assert rec.receives_before_response == 1
    assert sum(_state(app).drops.counts.values()) == 0


def test_two_content_length_headers_are_not_trusted(
    started: tuple[FastAPI, _Clock, TestClient],
) -> None:
    app, _, _ = started
    headers = [(b"content-length", b"99999"), (b"content-length", b"99999")]
    rec = _call(app, _body(ONE), headers=headers)
    assert rec.receives_before_response == 1
    assert sum(_state(app).drops.counts.values()) == 0


def test_reading_stops_at_the_chunk_that_crosses_the_limit(
    started: tuple[FastAPI, _Clock, TestClient],
) -> None:
    app, _, _ = started
    chunks = [
        {"type": "http.request", "body": b" " * 8000, "more_body": True},
        {"type": "http.request", "body": b" " * 8000, "more_body": True},
        {"type": "http.request", "body": b" " * 8000, "more_body": True},  # 24000 > 16384
        {"type": "http.request", "body": b" " * 8000, "more_body": False},
    ]
    rec = _call(app, chunks)
    assert rec.status == 204
    assert rec.receives_before_response == 3
    assert _state(app).drops.counts["too_large"] == 1


def test_a_client_that_disconnects_gets_no_line_and_no_count(
    started: tuple[FastAPI, _Clock, TestClient], caplog: pytest.LogCaptureFixture
) -> None:
    app, _, _ = started
    caplog.set_level(logging.INFO)
    rec = _call(app, [{"type": "http.disconnect"}])
    assert rec.status == 204
    assert sum(_state(app).drops.counts.values()) == 0
    assert _lines(caplog, "server_error") == []
    assert _lines(caplog, "page_view") == []


def test_a_utf16_body_is_malformed() -> None:
    with pytest.raises(cr._Dropped) as caught:
        cr._parse(json.dumps({"items": [{"type": "page_view"}]}).encode("utf-16"))
    assert caught.value.reason == "malformed"


@pytest.mark.parametrize("raw", [b"[" * 100_000, b"\xef\xbb\xbf{}", b'{"items": [1e999999]}'])
def test_deep_or_odd_json_is_malformed_or_read(raw: bytes) -> None:
    try:
        cr._parse(raw)
    except cr._Dropped as dropped:
        assert dropped.reason == "malformed"


# ---------------------------------------------------------------- 분, 시계, 예외 방어


def test_a_failing_clock_request_does_not_roll_the_minute(
    started: tuple[FastAPI, _Clock, TestClient], caplog: pytest.LogCaptureFixture
) -> None:
    app, clock, _ = started
    caplog.set_level(logging.INFO)
    assert _call(app, _body(b"{")).status == 204  # 01:00 malformed 1
    clock.now = T0 + timedelta(minutes=1)
    for mode in ("raise", "naive"):
        clock.mode = mode
        assert _call(app, _body(ONE)).status == 204
    assert _lines(caplog, "report_drop") == []  # 분을 모르므로 넘기지 않는다
    assert len(_lines(caplog, "server_error")) == 2
    assert _state(app).drops.minute == T0.replace(second=0)
    clock.mode = "ok"
    assert _call(app, _body(ONE)).status == 204
    (drop,) = _lines(caplog, "report_drop")
    assert drop["minute"] == "2031-03-14T01:00:00Z"
    assert drop["reasons"]["malformed"] == 1


def test_a_naive_clock_failure_names_a_fixed_exception(
    started: tuple[FastAPI, _Clock, TestClient], caplog: pytest.LogCaptureFixture
) -> None:
    app, clock, _ = started
    clock.mode = "naive"
    _call(app, _body(ONE))
    (line,) = _lines(caplog, "server_error")
    assert (line["failure"], line["exception"]) == ("client report clock", "ValueError")


def test_an_unexpected_exception_gives_204_one_server_error_and_no_report_lines(
    started: tuple[FastAPI, _Clock, TestClient],
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app, _, _ = started
    caplog.set_level(logging.INFO)
    calls: list[int] = []
    real = cr._item_line

    def flaky(item: object, state: cr._State) -> Any:
        calls.append(1)
        if len(calls) == 2:
            raise KeyError("boom")
        return real(item, state)

    monkeypatch.setattr(cr, "_item_line", flaky)
    body = json.dumps({"items": [{"type": "page_view", "route": "/"}] * 3}).encode()
    rec = _call(app, _body(body))
    assert rec.status == 204
    errors = _lines(caplog, "server_error")
    assert [(e["failure"], e["exception"]) for e in errors] == [("client report", "KeyError")]
    assert _lines(caplog, "page_view") == []  # 첫 항목도 쓰지 않았다
    assert "boom" not in caplog.text


def test_shutdown_flushes_once_and_a_restart_starts_fresh(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    caplog.set_level(logging.INFO)
    app = create_app(clock=_Clock())
    with TestClient(app) as client:
        client.post("/client-reports", content=b"{")
        first = _state(app)
    assert len(_lines(caplog, "report_drop")) == 1
    first.drops.flush()  # 이미 0
    assert len(_lines(caplog, "report_drop")) == 1
    with TestClient(app):
        assert _state(app) is not first
        assert sum(_state(app).drops.counts.values()) == 0
    assert len(_lines(caplog, "report_drop")) == 1


def test_drop_line_shape() -> None:
    drops = cr._Drops()
    drops.roll(datetime(2031, 3, 14, 1, 2, tzinfo=UTC))
    drops.add("extension", 2)
    record_specs: list[dict[str, Any]] = []

    class _Grab(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            record_specs.append(record._retro_line)  # type: ignore[attr-defined]

    handler = _Grab()
    cr._logger.addHandler(handler)
    try:
        drops.roll(datetime(2031, 3, 14, 1, 3, tzinfo=UTC))
        drops.roll(datetime(2031, 3, 14, 1, 4, tzinfo=UTC))  # 합 0: 줄 없음
    finally:
        cr._logger.removeHandler(handler)
    assert record_specs == [
        {
            "log_kind": "report_drop",
            "minute": "2031-03-14T01:02:00Z",
            "dropped": 2,
            "reasons": {
                "rate_limited": 0,
                "too_large": 0,
                "too_many_items": 0,
                "malformed": 0,
                "invalid_item": 0,
                "extension": 2,
            },
        }
    ]


# ---------------------------------------------------------------- 웹 경로 틀


def _web_route_ids(routes: Path) -> set[str]:
    out = set()
    for page in routes.rglob("+page.svelte"):
        parts = [p for p in page.parent.relative_to(routes).parts if not p.startswith("(")]
        out.add("/" + "/".join(parts))
    return out


def _routes_folder() -> Path:
    """레포의 `web/src/routes`. 위로 올라가며 찾는다: mutmut은 테스트를 `server/mutants/tests/`에
    복사해 돌리므로 고정 깊이(`parents[3]`)로는 레포 뿌리에 닿지 않는다."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        routes = parent / "web" / "src" / "routes"
        if routes.is_dir():
            return routes
    raise AssertionError(f"web/src/routes not found above {here}")


def test_web_routes_match_the_sveltekit_routes_folder() -> None:
    routes = _routes_folder()
    assert _web_route_ids(routes) == WEB_ROUTES


def test_route_ids_drop_group_folders(tmp_path: Path) -> None:
    for rel in ("+page.svelte", "(app)/i/[code]/+page.svelte", "a/(g)/b/+page.svelte"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_text("")
    (tmp_path / "nopage").mkdir()
    (tmp_path / "nopage" / "+layout.svelte").write_text("")
    assert _web_route_ids(tmp_path) == {"/", "/i/[code]", "/a/b"}


# ---------------------------------------------------------------- 뮤테이션 보강 (mutmut 생존 변이)


@pytest.mark.parametrize(
    ("item", "reason"),
    [
        (5, "invalid_item"),
        ({"type": "nope", "route": "/"}, "invalid_item"),
        ({"type": "web_vital", "route": "/", "name": "FID", "value": 1}, "invalid_item"),
        ({"type": "web_vital", "route": "/", "name": "LCP"}, "invalid_item"),
        ({"type": "web_vital", "route": "/", "name": "LCP", "value": -1}, "invalid_item"),
        ({"type": "error", "route": "/", "source": "console"}, "invalid_item"),
        ({"type": "error", "route": "/", "source": "onerror", "message": None}, "invalid_item"),
        ({"type": "error", "route": "/", "source": "onerror", "stack": 1}, "invalid_item"),
        (
            {"type": "error", "route": "/", "source": "onerror", "stack": "moz-extension://x"},
            "extension",
        ),
    ],
)
def test_each_dropped_item_counts_its_reason(
    started: tuple[FastAPI, _Clock, TestClient],
    caplog: pytest.LogCaptureFixture,
    item: object,
    reason: str,
) -> None:
    app, _, _ = started
    caplog.set_level(logging.INFO)
    body = json.dumps({"items": [{"type": "page_view", "route": "/"}, item]}).encode()
    assert _call(app, _body(body)).status == 204
    counts = _state(app).drops.counts
    assert counts == {**dict.fromkeys(cr._REASONS, 0), reason: 1}
    assert _lines(caplog, "server_error") == []
    assert len(_lines(caplog, "page_view")) == 1


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        (b"[]", "malformed"),
        (b"{", "malformed"),
        (b"\xff", "malformed"),
        (b'{"items": {}}', "malformed"),
        (b'{"items": []}', "malformed"),
        (json.dumps({"items": [1] * 21}).encode(), "too_many_items"),
    ],
)
def test_parse_reasons(raw: bytes, reason: str) -> None:
    with pytest.raises(cr._Dropped) as caught:
        cr._parse(raw)
    assert caught.value.reason == reason
    assert str(caught.value) == reason


def test_an_app_used_without_its_lifespan_builds_its_state_on_first_use(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("WEB_ORIGINS", SITE)
    caplog.set_level(logging.INFO)
    clock = _Clock()
    app = create_app(clock=clock)
    assert getattr(app.state, "client_reports", None) is None
    assert _call(app, _body(ONE)).status == 204
    state = _state(app)
    assert state.clock is clock and state.origins == ORIGINS
    assert "/client-reports" in state.api_routes
    assert _call(app, _body(ONE)).status == 204
    assert _state(app) is state  # 두 번째 요청은 같은 상태
    assert len(_lines(caplog, "page_view")) == 2
    assert _lines(caplog, "server_error") == []


def test_instant_is_exact_integer_microseconds_and_the_utc_minute() -> None:
    us, minute = cr._instant(datetime(2031, 3, 14, 10, 0, 59, 999999, tzinfo=UTC))
    assert type(us) is int and us % 1_000_000 == 999_999
    assert minute == datetime(2031, 3, 14, 10, 0, tzinfo=UTC)
    kst = timezone(timedelta(hours=9))
    us2, minute2 = cr._instant(datetime(2031, 3, 14, 19, 0, 1, tzinfo=kst))
    assert minute2 == datetime(2031, 3, 14, 10, 0, tzinfo=UTC) and minute2.tzinfo is UTC
    assert us2 - us == -58 * 1_000_000 - 999_999


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        (
            f"{SITE}/_app/immutable/chunks/a.js?next=https://x/y",
            f"{SITE}/_app/immutable/chunks/a.js",
        ),
        (f"{SITE}X/_app/immutable/chunks/a.js", "<other>"),
        (f"{SITE}/_app/immutable/chunks/aXb.js?q", f"{SITE}/_app/immutable/chunks/aXb.js"),
    ],
)
def test_rewrite_address_cuts_only_at_its_own_delimiters(address: str, expected: str) -> None:
    assert cr._rewrite_address(address, ORIGINS) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (b"203.0.113.7, 198.51.100.1, 192.0.2.99", "4:203.0.113.7"),
        (b"203.0.113.7\x0b", "4:192.0.2.10"),  # ASCII 공백(스페이스·탭)만 지운다
    ],
)
def test_ip_key_first_value_edges(value: bytes, expected: str) -> None:
    assert cr._ip_key(_xff(value)) == expected


def test_a_content_length_with_other_whitespace_is_not_trusted(
    started: tuple[FastAPI, _Clock, TestClient],
) -> None:
    app, _, _ = started
    rec = _call(app, _body(ONE), headers=[(b"content-length", b"99999\x0b")])
    assert rec.receives_before_response == 1
    assert sum(_state(app).drops.counts.values()) == 0


def test_an_idle_key_whose_last_hit_is_exactly_at_the_cutoff_is_forgotten() -> None:
    w = cr._Window()
    w.admit("a", 0)
    w.admit("b", 60 * SEC)  # cutoff = 0: a의 마지막 기록(0)은 창 밖
    assert list(w.keys) == ["b"]


@pytest.mark.parametrize(
    "build",
    ["a1b2c3d", "abcdefa", "123456a", "0a1b2c3"],
)
def test_build_shapes_kept(build: str) -> None:
    assert cr._BUILD.fullmatch(build)


@pytest.mark.parametrize(
    "build",
    [
        "01012345678",
        "K7MQ-XP2R",
        "1234567",
        "2026.12.20-a1b2c3",
        "0101.23.45-678abcd",
        "a1b2c3d\n",
        "1765324800000",
        "01012345678a",
        "2026.12.20-01012345678",
        "a1b2c3d4",
        "2026.12.20-a1b2c3d4",
        "a" * 41,
        "\uff11" * 13,
        "2026.12.20-a1b2c",
    ],
)
def test_build_other_shapes_dropped(build: str) -> None:
    assert not cr._BUILD.fullmatch(build)


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("/_app/immutable/chunks/A1b2C3d4.js", f"{SITE}/_app/immutable/chunks/A1b2C3d4.js"),
        ("/_app/immutable/assets/a.b.c.css", f"{SITE}/_app/immutable/assets/a.b.c.css"),
        ("/_app/version.json?x", f"{SITE}/_app/version.json"),
        ("/_app/env.js?", f"{SITE}/_app/env.js"),
        ("/_app/immutable/chunks/01012345678.js", "<self>"),
        ("/_app/immutable/chunks/" + "a" * 21 + ".js", "<self>"),
        ("/_app/immutable/chunks/a.b.c.d.js", "<self>"),
        ("/_app/immutable/chunks/../x.js", "<self>"),
        ("/_app/immutable/other/x.js", "<self>"),
        ("/_app/foo/bar.js", "<self>"),
        ("/_app/immutable/chunks/x.js\n", "<self>"),
        ("/_app/immutable/chunks/x.js?a=0101234567", f"{SITE}/_app/immutable/chunks/x.js"),
    ],
)
def test_rewrite_address_kept_app_paths(path: str, expected: str) -> None:
    assert cr._rewrite_address(SITE + path, ORIGINS) == expected
