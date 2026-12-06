"""계약: `docs/architecture/contracts/auth.md` "기본 주소 직접 접근 막기" (#80 Worker).

server-foundation `ORIGIN_SECRET`.

- `create_app()`이 불릴 때 `ORIGIN_SECRET`을 한 번 읽고 앞뒤 ASCII 공백류(U+0020, 탭, LF, CR)를
  지운다. 없음·빈 값·공백류뿐 → 검사 안 함. ASCII 영문·숫자·`-`·`_` 32자 이상 → 비밀값.
  그 밖 → 막는 쪽(어떤 헤더 값도 맞지 않음) + `WARNING` 한 줄(값 없음). 앱은 뜬다.
- 검사할 때 `/health`를 뺀 모든 요청은 `X-Origin-Secret`이 비밀값과 정확히 같아야 한다(앞뒤 공백도
  그대로). 아니면 `404 {"error": "not_found"}`. 이 404는 모든 검사(503, 403, 400, 401 …)보다
  먼저이고 DB에 쓰지 않고 문자를 보내지 않는다. 응답에 CORS 허용 헤더와 세션 쿠키
  `Set-Cookie`가 없다.
- 헤더 값과 `ORIGIN_SECRET` 값은 응답과 로그 어디에도 나오지 않는다.
- 비교 방식(`hmac.compare_digest`)은 테스트하지 않는다.

확인 수단: 인증 없는 `GET /auth/me`는 검사를 통과하면 `401 unauthorized`, 막히면 `404 not_found`다.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from app.security.phone import normalize_phone

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    FakeClock,
    RecordingSender,
    create_auth_app,
    dump_database,
    new_phone,
    season_body,
)
from tests.acceptance.support_answers import Person
from tests.acceptance.support_errors import ConsoleSends, marker, spy_logs
from tests.acceptance.support_origin_secret import (
    ALLOWED_CHARS,
    NOT_FOUND,
    GuardedApi,
    WsOutcome,
    assert_blocked,
    guard,
    new_secret,
    warnings_in,
    ws_connect,
)
from tests.acceptance.support_web import (
    ORIGIN,
    WebApi,
    WebAppFactory,
    assert_issued_cookie,
    header_tokens,
)
from tests.acceptance.test_auth_leaks import capture_every_logger, record_text

SEC = timedelta(seconds=1)
BLANKS = " \t\n\r"  # 계약이 지우는 앞뒤 공백류


@pytest.fixture
def secret() -> str:
    return new_secret()


@pytest.fixture
def guarded(web_app_factory: WebAppFactory, secret: str) -> GuardedApi:
    """`ORIGIN_SECRET=secret`, `WEB_ORIGINS=ORIGIN`인 앱. 기본으로 맞는 헤더를 붙인다."""
    return guard(web_app_factory(origin_secret=secret), secret)


def passes(api: GuardedApi, header: str | bytes | None) -> bool:
    """인증 없는 `GET /auth/me`: 검사를 통과하면 401, 막히면 404 not_found."""
    r = api.call("GET", "/auth/me", secret=header, origin=None, x_client=None)
    assert r.status_code in (401, 404), (r.status_code, r.text)
    if r.status_code == 404:
        assert r.json() == NOT_FOUND, r.text
        return False
    assert r.json() == {"error": "unauthorized"}, r.text
    return True


def health_ok(api: GuardedApi, header: str | bytes | None) -> None:
    r = api.call("GET", "/health", secret=header, origin=None, x_client=None)
    assert r.status_code == 200, (r.status_code, r.text)
    assert r.json() == {"status": "ok"}, r.text


def sendable(value: str) -> bytes | None:
    """헤더로 보낼 수 있으면 UTF-8 바이트(줄바꿈이 든 값은 헤더가 될 수 없다)."""
    if "\n" in value or "\r" in value:
        return None
    return value.encode()


# ================================================================ 값 읽기: 검사 안 함


@pytest.mark.parametrize(
    "value",
    [None, "", " ", " \t\r\n ", "\n"],
    ids=["unset", "empty", "space", "blank-mix", "newline"],
)
def test_without_an_origin_secret_requests_without_the_header_are_handled_as_before(
    web_app_factory: WebAppFactory, value: str | None
) -> None:
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=value), None)
    assert warnings_in(spy.records) == [], [r.getMessage() for r in warnings_in(spy.records)]
    assert passes(api, None)
    assert passes(api, "anything")
    r = api.call("GET", "/health/db", secret=None)
    assert r.status_code == 200, r.text
    r = api.call("POST", "/auth/otp/request", secret=None, json={"phone": new_phone()})
    assert r.status_code == 202, r.text
    r = api.preflight("/seasons", secret=None)
    assert r.status_code == 200, r.text
    assert r.headers.get("access-control-allow-origin") == ORIGIN


# ================================================================ 값 읽기: 비밀값

VALID_LENGTHS = {"exactly-32": 32, "33": 33, "64": 64, "256": 256}


@pytest.mark.parametrize("length", list(VALID_LENGTHS.values()), ids=list(VALID_LENGTHS))
def test_a_value_of_32_or_more_allowed_characters_is_the_secret(
    web_app_factory: WebAppFactory, length: int
) -> None:
    value = new_secret(length)
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=value), None)
    assert warnings_in(spy.records) == [], [r.getMessage() for r in warnings_in(spy.records)]
    assert passes(api, value)
    assert not passes(api, None)
    assert not passes(api, value[:-1])


@pytest.mark.parametrize(
    "value",
    ["-" * 16 + "_" * 16, "0123456789" * 3 + "42", "A" * 32],
    ids=["only-dash-underscore", "only-digits", "one-letter-repeated"],
)
def test_any_mix_of_allowed_characters_of_length_32_is_a_valid_secret(
    web_app_factory: WebAppFactory, value: str
) -> None:
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=value), None)
    assert warnings_in(spy.records) == []
    assert passes(api, value)
    assert not passes(api, None)


def test_the_secret_is_trimmed_of_space_tab_cr_and_lf(
    web_app_factory: WebAppFactory, secret: str
) -> None:
    raw = f"\r\n \t{secret} \t\n\r"
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=raw), None)
    assert warnings_in(spy.records) == []
    assert passes(api, secret)
    assert not passes(api, f" \t{secret} \t")


def test_a_value_trimmed_to_31_characters_is_not_a_secret(
    web_app_factory: WebAppFactory,
) -> None:
    short = new_secret(31)
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=f"  {short}\t"), None)
    found = warnings_in(spy.records)
    assert len(found) == 1, [(r.name, r.getMessage()) for r in found]
    assert not passes(api, short)
    assert not passes(api, None)


# ================================================================ 값 읽기: 막는 쪽

_CORE = new_secret(40)

BLOCKING_VALUES: dict[str, str] = {
    "31-chars": _CORE[:31],
    "one-char": "a",
    "inner-space": _CORE[:20] + " " + _CORE[20:],
    "inner-tab": _CORE[:20] + "\t" + _CORE[20:],
    "inner-newline": _CORE[:20] + "\n" + _CORE[20:],
    "plus": _CORE + "+",
    "slash": _CORE[:10] + "/" + _CORE[10:],
    "base64-padding": _CORE + "==",
    "dot": _CORE + ".",
    "tilde": _CORE + "~",
    "hangul": _CORE + "한",
    "fullwidth-letter": _CORE + "\uff21",
    "vertical-tab-leading": "\x0b" + _CORE,
    "vertical-tab-trailing": _CORE + "\x0b",
    "form-feed-trailing": _CORE + "\x0c",
    "nbsp-leading": "\u00a0" + _CORE,
    "ideographic-space-trailing": _CORE + "\u3000",
}


@pytest.mark.parametrize("value", list(BLOCKING_VALUES.values()), ids=list(BLOCKING_VALUES))
def test_a_value_that_is_not_a_valid_secret_blocks_every_header_and_logs_one_warning(
    web_app_factory: WebAppFactory, value: str
) -> None:
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=value), None)
    found = warnings_in(spy.records)
    assert len(found) == 1, [(r.name, r.getMessage()) for r in found]
    assert not passes(api, None)
    for header in {value.strip(BLANKS), value}:
        sent = sendable(header)
        if sent is not None:
            assert not passes(api, sent), repr(header)
    assert not passes(api, _CORE)
    # 앱은 뜬다: /health는 헤더 없이 200
    health_ok(api, None)


def test_the_warning_does_not_contain_the_origin_secret_value(
    web_app_factory: WebAppFactory, capfd: pytest.CaptureFixture[str]
) -> None:
    hidden = marker("secret").replace("-", "")
    value = f"{hidden}+{hidden}"  # `+` 때문에 막는 쪽
    capfd.readouterr()
    with spy_logs() as spy:
        api = guard(web_app_factory(origin_secret=value), None)
        passes(api, value)
    out, err = capfd.readouterr()
    assert len(warnings_in(spy.records)) == 1
    logged = spy.text() + "\n" + out + "\n" + err
    assert hidden not in logged, "ORIGIN_SECRET 값이 로그에 나옴"


# ================================================================ 읽는 때


def test_origin_secret_is_read_when_create_app_is_called(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, second = new_secret(), new_secret()
    monkeypatch.setenv("ORIGIN_SECRET", first)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    monkeypatch.setenv("ORIGIN_SECRET", second)
    other = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    monkeypatch.delenv("ORIGIN_SECRET")
    with TestClient(app) as c1, TestClient(other) as c2:
        a = GuardedApi(c1, FakeClock(), RecordingSender())
        b = GuardedApi(c2, FakeClock(), RecordingSender())
        assert passes(a, first)
        assert not passes(a, second)
        assert passes(b, second)
        assert not passes(b, first)
        assert not passes(a, None)


def test_restarting_the_same_app_keeps_the_secret_read_at_create_app(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = new_secret()
    monkeypatch.setenv("ORIGIN_SECRET", first)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    monkeypatch.delenv("ORIGIN_SECRET")
    for _ in range(2):
        with TestClient(app) as c:
            api = GuardedApi(c, FakeClock(), RecordingSender())
            assert passes(api, first)
            assert not passes(api, None)


# ================================================================ 검사 대상


@dataclass
class World:
    api: GuardedApi
    owner: Person
    invite_code: str
    question_id: str


@pytest.fixture
def world(guarded: GuardedApi) -> World:
    owner = guarded.web_login(nickname="주인")
    season = guarded.new_season(owner)
    return World(guarded, owner, season["invite_code"], season["questions"][0]["id"])


Call = Callable[[World, str | bytes | None], httpx.Response]

ENDPOINTS: dict[str, tuple[Call, int]] = {
    "health-db": (lambda w, s: w.api.call("GET", "/health/db", secret=s), 200),
    "missing-path": (lambda w, s: w.api.call("GET", "/no/such/path", secret=s), 404),
    "auth-me-bearer": (
        lambda w, s: w.api.call("GET", "/auth/me", secret=s, bearer=w.owner.token),
        200,
    ),
    "auth-me-cookie": (
        lambda w, s: w.api.call("GET", "/auth/me", secret=s, cookie=w.owner.token),
        200,
    ),
    "seasons-list": (
        lambda w, s: w.api.call("GET", "/seasons", secret=s, bearer=w.owner.token),
        200,
    ),
    "invite": (lambda w, s: w.api.call("GET", f"/invites/{w.invite_code}", secret=s), 200),
    "otp-request": (
        lambda w, s: w.api.call(
            "POST",
            "/auth/otp/request",
            secret=s,
            json={"phone": new_phone()},
            origin=None,
            x_client=None,
        ),
        202,
    ),
    "web-otp-request": (
        lambda w, s: w.api.call("POST", "/auth/otp/request", secret=s, json={"phone": new_phone()}),
        202,
    ),
    "cookie-create-season": (
        lambda w, s: w.api.call(
            "POST", "/seasons", secret=s, cookie=w.owner.token, json=season_body(w.api.clock)
        ),
        201,
    ),
    "preflight": (lambda w, s: w.api.preflight("/seasons", secret=s), 200),
}


@pytest.mark.parametrize("name", list(ENDPOINTS), ids=list(ENDPOINTS))
def test_a_request_without_the_header_is_404_not_found(world: World, name: str) -> None:
    call, _ = ENDPOINTS[name]
    assert_blocked(call(world, None))


@pytest.mark.parametrize("name", list(ENDPOINTS), ids=list(ENDPOINTS))
def test_a_request_with_the_right_header_is_handled_as_before(
    world: World, secret: str, name: str
) -> None:
    call, status = ENDPOINTS[name]
    r = call(world, secret)
    assert r.status_code == status, (name, r.status_code, r.text)
    if name in ("missing-path", "preflight", "auth-me-cookie"):
        # 막는 404와 구별: 허용 출처의 응답에는 CORS 허용 헤더가 있다
        assert r.headers.get("access-control-allow-origin") == ORIGIN, r.headers


WRONG_HEADERS: dict[str, Callable[[str], str]] = {
    "empty": lambda s: "",
    "leading-space": lambda s: " " + s,
    "trailing-space": lambda s: s + " ",
    "trailing-tab": lambda s: s + "\t",
    "swapped-case": lambda s: s.swapcase(),
    "upper-case": lambda s: s.upper(),
    "prefix-only": lambda s: s[:-1],
    "first-half": lambda s: s[: len(s) // 2],
    "one-more-char": lambda s: s + "a",
    "last-char-changed": lambda s: s[:-1] + ("A" if s[-1] != "A" else "B"),
    "doubled": lambda s: s + s,
    "other-secret": lambda s: new_secret(len(s)),
}


@pytest.mark.parametrize("make", list(WRONG_HEADERS.values()), ids=list(WRONG_HEADERS))
def test_a_request_with_a_header_not_exactly_the_secret_is_404(
    world: World, secret: str, make: Callable[[str], str]
) -> None:
    wrong = make(secret)
    assert wrong != secret
    assert_blocked(world.api.call("GET", "/auth/me", secret=wrong, bearer=world.owner.token))
    assert_blocked(world.api.call("GET", "/health/db", secret=wrong))
    assert_blocked(world.api.preflight("/seasons", secret=wrong))


def test_the_blocked_404_has_no_cors_headers_even_from_an_allowed_origin(world: World) -> None:
    for r in (
        world.api.call("GET", "/auth/me", secret=None, bearer=world.owner.token),
        world.api.call("GET", "/no/such/path", secret=None),
        world.api.call("POST", "/auth/otp/request", secret=None, json={"phone": new_phone()}),
        world.api.preflight("/seasons", secret=None),
        world.api.preflight("/auth/otp/verify", secret=None),
    ):
        assert_blocked(r)


def test_the_blocked_404_has_cache_control_no_store(world: World) -> None:
    # 캐시 금지 절: /health, /health/db와 사전 요청을 뺀 모든 응답(없는 경로의 404 포함)
    for path in ("/auth/me", "/no/such/path", f"/invites/{world.invite_code}"):
        r = world.api.call("GET", path, secret=None)
        assert_blocked(r)
        assert "no-store" in header_tokens(r, "cache-control"), (path, r.headers)


# ================================================================ /health


@pytest.mark.parametrize("header", [None, "", "wrong"], ids=["no-header", "empty", "wrong"])
def test_health_is_200_without_the_right_header_when_checking(
    guarded: GuardedApi, header: str | None
) -> None:
    health_ok(guarded, header)


@pytest.mark.parametrize("header", [None, "wrong"], ids=["no-header", "wrong"])
def test_health_is_200_without_the_header_even_when_blocking(
    web_app_factory: WebAppFactory, header: str | None
) -> None:
    api = guard(web_app_factory(origin_secret="too-short"), None)
    health_ok(api, header)
    assert_blocked(api.call("GET", "/health/db", secret=header))


# ================================================================ WebSocket 연결 요청
# 계약: WebSocket 연결 요청도 같은 검사를 받는다. 비밀이 맞지 않으면 연결을 열지 않고 HTTP `404`로
# 거절한다(본문은 정하지 않음). `/health` 면제는 HTTP 요청에만. WebSocket 엔드포인트는 없다.

WS_PATHS = {"auth-me": "/auth/me", "health": "/health", "missing-path": "/no/such/path"}

WS_WRONG_HEADERS: dict[str, Callable[[str], str | None]] = {
    "no-header": lambda s: None,
    "empty": lambda s: "",
    "trailing-space": lambda s: s + " ",
    "prefix-only": lambda s: s[:-1],
    "other-secret": lambda s: new_secret(len(s)),
}


@pytest.fixture
def ws_guarded(web_app_factory: WebAppFactory, secret: str) -> GuardedApi:
    """`ORIGIN_SECRET=secret`인 앱. 기본 `X-Origin-Secret`을 붙이지 않는다."""
    return guard(web_app_factory(origin_secret=secret), None)


def assert_ws_refused_with_404(outcome: WsOutcome, why: object, *leaked: str) -> None:
    assert outcome.refused_with_http_404, (why, outcome)
    for value in leaked:
        if value:
            assert value.encode() not in outcome.body, "헤더 값·비밀값이 응답에 나옴"
            assert value not in outcome.headers, "헤더 값·비밀값이 응답 헤더에 나옴"


@pytest.mark.parametrize("path", list(WS_PATHS.values()), ids=list(WS_PATHS))
def test_a_websocket_request_without_the_right_header_is_refused_with_http_404(
    ws_guarded: GuardedApi, secret: str, path: str
) -> None:
    for name, make in WS_WRONG_HEADERS.items():
        header = make(secret)
        outcome = ws_connect(ws_guarded.client, path, secret=header)
        assert_ws_refused_with_404(outcome, name, secret, header or "")


@pytest.mark.parametrize("path", list(WS_PATHS.values()), ids=list(WS_PATHS))
def test_a_websocket_request_with_the_right_header_is_not_refused_with_404(
    ws_guarded: GuardedApi, secret: str, path: str
) -> None:
    # 엔드포인트가 없으므로 그 뒤 결과(닫기, 403 …)는 정하지 않는다
    outcome = ws_connect(ws_guarded.client, path, secret=secret)
    assert not outcome.refused_with_http_404, outcome


@pytest.mark.parametrize("header", [None, "anything"], ids=["no-header", "any-header"])
def test_without_an_origin_secret_websocket_requests_are_not_refused_with_404(
    web_app_factory: WebAppFactory, header: str | None
) -> None:
    api = guard(web_app_factory(origin_secret=None), None)
    for path in WS_PATHS.values():
        outcome = ws_connect(api.client, path, secret=header)
        assert not outcome.refused_with_http_404, (path, outcome)


def test_when_blocking_a_websocket_request_to_health_is_also_refused_with_404(
    web_app_factory: WebAppFactory,
) -> None:
    value = "too-short"
    api = guard(web_app_factory(origin_secret=value), None)
    for path in WS_PATHS.values():
        for header in (None, value, new_secret()):
            outcome = ws_connect(api.client, path, secret=header)
            assert_ws_refused_with_404(outcome, (path, header is None), value, header or "")
    # HTTP `/health`는 여전히 면제
    health_ok(api, None)


# ================================================================ 세션 쿠키


async def test_the_blocked_404_never_issues_or_clears_the_session_cookie(
    world: World, auth_db: Any
) -> None:
    api = world.api
    phone = new_phone()
    code = api.issue(phone)
    before = await dump_database(auth_db)
    # 통과했다면 401 + 쿠키 지우기
    assert_blocked(api.call("GET", "/auth/me", secret=None, cookie="unknown-token"))
    assert_blocked(api.call("POST", "/auth/logout", secret=None, cookie="unknown-token"))
    # 통과했다면 204 + 쿠키 지우기
    assert_blocked(api.call("POST", "/auth/logout", secret=None, cookie=world.owner.token))
    # 통과했다면 200 + 쿠키 발급
    verify = api.call("POST", "/auth/otp/verify", secret=None, json={"phone": phone, "code": code})
    assert_blocked(verify)
    assert "token" not in verify.text
    assert await dump_database(auth_db) == before
    # 아무것도 바뀌지 않았다: 세션은 살아 있고 인증번호는 아직 유효하다
    assert api.send("GET", "/auth/me", cookie=world.owner.token).status_code == 200
    ok = api.web_verify(phone, code)
    assert ok.status_code == 200, ok.text
    assert_issued_cookie(ok)


# ================================================================ 부작용 없음


@pytest.mark.parametrize("x_client", [None, "web"], ids=["app-request", "web-request"])
async def test_a_blocked_otp_request_sends_nothing_writes_nothing_and_starts_no_interval(
    guarded: GuardedApi, auth_db: Any, secret: str, x_client: str | None
) -> None:
    phone = new_phone()
    before = await dump_database(auth_db)
    for _ in range(3):
        r = guarded.call(
            "POST", "/auth/otp/request", secret=None, json={"phone": phone}, x_client=x_client
        )
        assert_blocked(r)
    assert guarded.sender.sent == []
    assert await dump_database(auth_db) == before
    ok = guarded.call(
        "POST",
        "/auth/otp/request",
        secret=secret,
        json={"phone": phone},
        x_client=x_client,
    )
    assert ok.status_code == 202, ok.text
    assert len(guarded.sender.texts_to(normalize_phone(phone))) == 1


async def test_blocked_state_changing_requests_change_nothing(world: World, auth_db: Any) -> None:
    api = world.api
    guest = api.web_login(nickname="손님")
    qid = world.question_id
    answer = api.answer(guest, world.invite_code, qid, "처음 답")
    api.clock.advance(60 * SEC)
    sent = len(api.sender.sent)
    before = await dump_database(auth_db)
    calls: list[tuple[str, str, object]] = [
        ("POST", "/seasons", season_body(api.clock)),
        ("PUT", "/me/nickname", {"nickname": "바뀐이름"}),
        ("POST", f"/invites/{world.invite_code}/answers", {"question_id": qid, "body": "또"}),
        ("PATCH", f"/answers/{answer['id']}", {"body": "고친 답"}),
        ("DELETE", f"/answers/{answer['id']}", None),
        ("POST", "/me/delete/otp", None),
        ("POST", "/me/delete", {"code": "123456"}),
        ("POST", "/auth/logout", None),
    ]
    for method, path, body in calls:
        kw: dict[str, Any] = {"json": body} if body is not None else {}
        assert_blocked(api.call(method, path, secret=None, cookie=guest.token, **kw))
        assert_blocked(api.call(method, path, secret=None, bearer=guest.token, x_client=None, **kw))
    assert len(api.sender.sent) == sent, "막힌 요청은 문자를 보내지 않는다"
    assert await dump_database(auth_db) == before


# ================================================================ 순서: 404가 가장 먼저


def test_the_404_comes_before_csrf_403(guarded: GuardedApi, secret: str) -> None:
    p = guarded.web_login()
    evil = "https://evil.example"
    cases: list[dict[str, Any]] = [
        {
            "method": "POST",
            "path": "/auth/otp/request",
            "json": {"phone": new_phone()},
            "origin": evil,
        },
        {
            "method": "POST",
            "path": "/auth/otp/request",
            "json": {"phone": new_phone()},
            "origin": None,
        },
        {"method": "POST", "path": "/seasons", "json": {}, "cookie": p.token, "origin": None},
        {"method": "POST", "path": "/auth/logout", "cookie": p.token, "x_client": None},
    ]
    for case in cases:
        kw = {k: v for k, v in case.items() if k not in ("method", "path")}
        assert_blocked(guarded.call(case["method"], case["path"], secret=None, **kw))
        r = guarded.call(case["method"], case["path"], secret=secret, **kw)
        assert r.status_code == 403, (case, r.status_code, r.text)


def test_the_404_comes_before_400(guarded: GuardedApi, secret: str) -> None:
    token = guarded.web_login().token
    cases: list[tuple[str, str, dict[str, Any]]] = [
        ("POST", "/auth/otp/request", {"content": b"{"}),
        ("POST", "/auth/otp/request", {"json": {"phone": "not-a-phone"}}),
        ("POST", "/auth/otp/verify", {"json": {"phone": new_phone(), "code": "12"}}),
        ("POST", "/seasons", {"content": b"{", "bearer": token, "x_client": None}),
    ]
    for method, path, kw in cases:
        assert_blocked(guarded.call(method, path, secret=None, **kw))
        r = guarded.call(method, path, secret=secret, **kw)
        assert r.status_code == 400, (path, kw, r.status_code, r.text)


def test_the_404_comes_before_401(guarded: GuardedApi, secret: str) -> None:
    cases: list[tuple[str, str, dict[str, Any]]] = [
        ("GET", "/auth/me", {}),
        ("GET", "/auth/me", {"bearer": "unknown-token"}),
        ("GET", "/auth/me", {"cookie": "unknown-token"}),
        ("GET", "/seasons", {}),
        ("POST", "/seasons", {"json": {}, "bearer": "unknown-token", "x_client": None}),
    ]
    for method, path, kw in cases:
        assert_blocked(guarded.call(method, path, secret=None, **kw))
        r = guarded.call(method, path, secret=secret, **kw)
        assert r.status_code == 401, (path, kw, r.status_code, r.text)


def test_the_404_comes_before_the_429_of_the_resend_interval(
    guarded: GuardedApi, secret: str
) -> None:
    phone = new_phone()
    assert (
        guarded.call("POST", "/auth/otp/request", secret=secret, json={"phone": phone}).status_code
        == 202
    )
    assert_blocked(guarded.call("POST", "/auth/otp/request", secret=None, json={"phone": phone}))
    r = guarded.call("POST", "/auth/otp/request", secret=secret, json={"phone": phone})
    assert r.status_code == 429, r.text


def test_the_404_comes_before_the_503_of_a_naive_clock(
    web_app_factory: WebAppFactory, guarded: GuardedApi, secret: str
) -> None:
    p = guarded.web_login()

    class NaiveClock(FakeClock):
        def __call__(self) -> Any:
            return self.now.replace(tzinfo=None)

    naive = guard(web_app_factory(app_clock=NaiveClock(), origin_secret=secret), secret)
    assert_blocked(naive.call("POST", "/auth/logout", secret=None, cookie=p.token))
    r = naive.call("POST", "/auth/logout", secret=secret, cookie=p.token)
    assert r.status_code == 503, r.text


@pytest.fixture
def no_sender(
    auth_db: Any,
    clock: FakeClock,
    monkeypatch: pytest.MonkeyPatch,
    console_sends: ConsoleSends,
    secret: str,
) -> Iterator[GuardedApi]:
    """`SMS_SENDER` 없음, `sms_sender` 안 줌(= 발송기 없음), `ORIGIN_SECRET=secret`인 앱."""
    monkeypatch.delenv("SMS_SENDER", raising=False)
    monkeypatch.setenv("WEB_ORIGINS", ORIGIN)
    monkeypatch.setenv("ORIGIN_SECRET", secret)
    app = create_auth_app(clock=clock)
    with TestClient(app) as client:
        yield guard(WebApi(client, clock, RecordingSender()), secret)


def test_the_404_comes_before_the_no_sender_503(
    guarded: GuardedApi, no_sender: GuardedApi, console_sends: ConsoleSends, secret: str
) -> None:
    p = guarded.web_login()
    no_sender.clock.advance(60 * SEC)
    calls: list[tuple[str, dict[str, Any]]] = [
        ("/auth/otp/request", {"json": {"phone": new_phone()}, "x_client": None}),
        ("/auth/otp/request", {"json": {"phone": new_phone()}}),
        ("/me/delete/otp", {"bearer": p.token, "x_client": None}),
        ("/me/delete/otp", {"cookie": p.token}),
    ]
    for path, kw in calls:
        assert_blocked(no_sender.call("POST", path, secret=None, **kw))
        r = no_sender.call("POST", path, secret=secret, **kw)
        assert r.status_code == 503, (path, kw, r.status_code, r.text)
        assert r.json() == {"error": "unavailable"}
    assert console_sends.sent == []


_UNREADY_CHILD = """
import importlib, json, os
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
secret = os.environ["ORIGIN_SECRET"]
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    calls = {
        "health": ("GET", "/health", {}),
        "health_db": ("GET", "/health/db", {}),
        "me": ("GET", "/auth/me", {"headers": {"Authorization": "Bearer " + "a" * 43}}),
        "seasons": ("POST", "/seasons", {"json": {}, "headers": {"Authorization": "Bearer x"}}),
        "otp": ("POST", "/auth/otp/request", {"json": {"phone": "01012345678"}}),
        "invite": ("GET", "/invites/K7MQXP2R", {}),
    }
    for name, (method, path, kw) in calls.items():
        for label, header in (("without", None), ("with", secret)):
            headers = dict(kw.get("headers", {}))
            if header is not None:
                headers["X-Origin-Secret"] = header
            args = {k: v for k, v in kw.items() if k != "headers"}
            r = client.request(method, path, headers=headers, **args)
            out[name + ":" + label] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""


def test_the_404_comes_before_the_not_ready_503(migrated: str, secret: str) -> None:
    env = {
        **os.environ,
        "PHONE_AEAD_KEYSET": "{not json",
        "SMS_SENDER": "console",
        "ORIGIN_SECRET": secret,
    }
    env.pop("WEB_ORIGINS", None)
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _UNREADY_CHILD],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result = json.loads(line.removeprefix("RESULT:"))
    for label in ("without", "with"):
        assert result[f"health:{label}"]["status"] == 200, result
    for name in ("health_db", "me", "seasons", "otp", "invite"):
        got = result[f"{name}:without"]
        assert got["status"] == 404, (name, got)
        assert json.loads(got["text"]) == NOT_FOUND, (name, got)
    for name in ("me", "seasons", "otp", "invite"):
        got = result[f"{name}:with"]
        assert got["status"] == 503, (name, got)
        assert json.loads(got["text"]) == {"error": "unavailable"}, (name, got)


# ================================================================ 새지 않음


def test_the_secret_and_header_values_never_appear_in_responses_or_logs(
    web_app_factory: WebAppFactory, capfd: pytest.CaptureFixture[str]
) -> None:
    capfd.readouterr()
    value = new_secret(48)
    wrong_values = [marker("hdr"), value[:-1], " " + value, value.swapcase()]
    with capture_every_logger() as handler:
        api = guard(web_app_factory(origin_secret=f" {value}\n"), value)
        p = api.web_login()
        api.call("GET", "/auth/me", secret=value, cookie=p.token)
        api.call("GET", "/auth/me", secret=value)  # 401
        api.call("GET", "/no/such/path", secret=value)
        api.preflight("/seasons", secret=value)
        for wrong in [None, *wrong_values]:
            api.call("GET", "/auth/me", secret=wrong, cookie=p.token)
            api.call("POST", "/auth/otp/request", secret=wrong, json={"phone": new_phone()})
            api.call("GET", "/health/db", secret=wrong)
            api.preflight("/seasons", secret=wrong)
            api.call("GET", "/health", secret=wrong)
    out, err = capfd.readouterr()
    logged = "\n".join(record_text(r) for r in handler.records) + "\n" + out + "\n" + err
    responses = "\n".join(r.text + repr(sorted(r.headers.multi_items())) for r in api.history)
    for leaked in (value, *wrong_values):
        assert leaked not in logged, "헤더 값·ORIGIN_SECRET 값이 로그에 나옴"
        assert leaked not in responses, "헤더 값·ORIGIN_SECRET 값이 응답에 나옴"


# ================================================================ 성질

_BAD_CHARS = [" ", "\t", "\n", "+", "/", "=", ".", "~", "한", "\x0b", "\x0c", "\u00a0", "\u3000"]
_PAD = st.sampled_from(["", " ", "\t", "\n", "\r\n", " \t\r\n"])
_VALID_CORE = st.text(alphabet=ALLOWED_CHARS, min_size=28, max_size=40)


def _insert(core: str, bad: str, pos: int) -> str:
    i = pos % (len(core) + 1)
    return core[:i] + bad + core[i:]


_CORE_VALUES = st.one_of(
    _VALID_CORE,
    st.builds(_insert, _VALID_CORE, st.sampled_from(_BAD_CHARS), st.integers(0, 40)),
    st.text(alphabet=ALLOWED_CHARS + "".join(_BAD_CHARS) + "\r", max_size=40),
)


def _is_valid_secret(trimmed: str) -> bool:
    """계약의 판정(테스트가 직접 쓴 것): ASCII 영문·숫자·`-`·`_`만, 32자 이상."""
    return len(trimmed) >= 32 and all(c in ALLOWED_CHARS for c in trimmed)


@contextmanager
def app_with(monkeypatch: pytest.MonkeyPatch, value: str) -> Iterator[tuple[GuardedApi, list[Any]]]:
    monkeypatch.setenv("WEB_ORIGINS", ORIGIN)
    monkeypatch.setenv("ORIGIN_SECRET", value)
    with spy_logs() as spy:
        app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
        client = TestClient(app)
        client.__enter__()
    try:
        yield GuardedApi(client, FakeClock(), RecordingSender()), list(spy.records)
    finally:
        client.__exit__(None, None, None)


@settings(
    max_examples=40,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(core=_CORE_VALUES, left=_PAD, right=_PAD)
@example(core="a" * 32, left="", right="")
@example(core="a" * 31, left="", right="")
@example(core="a" * 32, left=" \t", right="\r\n")
@example(core="a" * 31 + " ", left="", right="")
@example(core="a" * 16 + " " + "a" * 16, left="", right="")
@example(core="\x0b" + "a" * 32, left="", right="")
@example(core="", left=" ", right="\n")
def test_a_request_passes_exactly_when_the_header_equals_a_valid_trimmed_secret(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, core: str, left: str, right: str
) -> None:
    value = left + core + right
    trimmed = value.strip(BLANKS)
    checking = trimmed != ""
    valid = checking and _is_valid_secret(trimmed)
    with app_with(monkeypatch, value) as (api, records):
        expected_warnings = 1 if checking and not valid else 0
        assert len(warnings_in(records)) == expected_warnings, (value, valid)
        assert passes(api, None) is (not checking), value
        if checking:
            sent = sendable(trimmed)
            if sent is not None:
                assert passes(api, sent) is valid, value
            if valid:
                assert not passes(api, trimmed[:-1]), value
                assert not passes(api, " " + trimmed), value
        health_ok(api, None)
