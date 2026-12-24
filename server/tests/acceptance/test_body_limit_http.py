"""계약: `docs/architecture/server-foundation.md` "요청 본문 크기 상한 (#573)" — HTTP로 본 동작.

- 131072바이트 본문은 상한이 응답을 바꾸지 않는다. 131073바이트는 `413 {"error": "body_too_large"}`.
  `Content-Length`가 있는 요청과 없는(chunked) 요청 둘 다 같다.
- 모든 메서드·경로(없는 경로 포함)에 적용한다. 예외: `POST /client-reports`(언제나 `204`).
- 막는 순서: 기본 주소 직접 접근 `404` → CORS 사전 요청 → 본문 크기 상한 → 엔드포인트의 모든 검사.
  그래서 세션이 없거나 틀려도, CSRF가 틀려도, DB·키셋·발송기·카카오가 준비되지 않아도 `413`이다.
  이때 DB 접근, 세션 조회, 행동 이벤트 기록이 없다.
- `413` 응답 헤더는 다른 응답과 같다(`X-Request-Id`, CORS, `Cache-Control: no-store`).
  요청 로그 줄이 하나 남는다(`status` 413).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Callable, Iterator
from datetime import datetime
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import SERVER_DIR, new_phone, season_body
from tests.acceptance.support_answers import assert_error, assert_unauthorized, capture_app_sql
from tests.acceptance.support_body_limit import (
    LIMIT,
    assert_chunked_request,
    assert_too_large,
    chunks,
    padded_json,
)
from tests.acceptance.support_client_reports import assert_204
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_lines import (
    LogsAppFactory,
    assert_no_events,
    capture_lines,
    request_id_of,
    request_line_for,
)
from tests.acceptance.support_origin_secret import SECRET_HEADER, assert_blocked, new_secret
from tests.acceptance.support_web import (
    ORIGIN,
    SESSION_COOKIE,
    WebApi,
    assert_no_session_cookie,
    header_tokens,
)

MODES = ["content-length", "chunked"]
SOME_UUID = "0b7c4a52-6d0e-4c7e-9a43-2f1d6c3b8e15"
FAKE_TOKEN = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"


def content_for(mode: str, data: bytes) -> bytes | Iterator[bytes]:
    """`content-length`: 바이트 그대로(헤더가 붙는다). `chunked`: 8192바이트 조각 생성기."""
    if mode == "content-length":
        return data
    assert mode == "chunked", mode
    return chunks(data, 8192)


def call(
    app: Any,
    method: str,
    path: str,
    data: bytes,
    mode: str,
    headers: dict[str, str] | None = None,
) -> httpx.Response:
    """요청 하나. 기본 `Content-Type: application/json`. 테스트 클라이언트 쿠키 저장소는 비운다."""
    h = {"Content-Type": "application/json", **(headers or {})}
    if mode == "chunked":
        assert_chunked_request(app.client, method, path, chunks(data, 8192))
    app.client.cookies.clear()
    try:
        r: httpx.Response = app.client.request(
            method, path, content=content_for(mode, data), headers=h
        )
        return r
    finally:
        app.client.cookies.clear()


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def web_app(logs_app_factory: LogsAppFactory) -> WebApi:
    app: WebApi = logs_app_factory()
    return app


def season_bytes(app: WebApi, size: int, title: str = "본문 상한 경계") -> bytes:
    """정확히 `size`바이트인 올바른 `POST /seasons` 본문(모르는 키 `pad`로 길이를 맞춘다)."""
    return padded_json(size, season_body(app.clock, title=title))


# ---------------------------------------------------------------- 경계


@pytest.mark.parametrize("mode", MODES)
def test_a_season_body_of_exactly_131072_bytes_is_created_as_without_the_limit(
    web_app: WebApi, mode: str
) -> None:
    token, _ = web_app.login_user()
    r = call(web_app, "POST", "/seasons", season_bytes(web_app, LIMIT), mode, bearer(token))
    assert r.status_code == 201, r.text[:300]
    assert r.json()["season"]["title"] == "본문 상한 경계"
    assert len(web_app.seasons_all(token)) == 1


@pytest.mark.parametrize("mode", MODES)
def test_a_season_body_of_131073_bytes_is_413_and_creates_nothing(
    web_app: WebApi, mode: str
) -> None:
    token, _ = web_app.login_user()
    with capture_lines() as cap:
        r = call(web_app, "POST", "/seasons", season_bytes(web_app, LIMIT + 1), mode, bearer(token))
    assert_too_large(r)
    assert_no_events(cap)
    assert web_app.seasons_all(token) == []


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("size", [2, LIMIT], ids=["two-bytes", "limit"])
def test_broken_json_up_to_131072_bytes_still_reaches_the_endpoint_as_400_invalid_body(
    web_app: WebApi, mode: str, size: int
) -> None:
    token, _ = web_app.login_user()
    data = b"{" + b" " * (size - 1)
    r = call(web_app, "POST", "/seasons", data, mode, bearer(token))
    assert_error(r, 400, "invalid_body")


@pytest.mark.parametrize("mode", MODES)
def test_broken_json_of_131073_bytes_is_413_not_400(web_app: WebApi, mode: str) -> None:
    token, _ = web_app.login_user()
    r = call(web_app, "POST", "/seasons", b"{" + b" " * LIMIT, mode, bearer(token))
    assert_too_large(r)


@pytest.mark.parametrize("mode", MODES)
def test_a_multibyte_body_is_measured_in_bytes_not_characters(web_app: WebApi, mode: str) -> None:
    # 글자 수로는 131072보다 훨씬 적지만 UTF-8 바이트로는 넘는다("가"는 3바이트).
    token, _ = web_app.login_user()
    body = season_body(web_app.clock, pad="가" * 43691)
    data = json.dumps(body, ensure_ascii=False).encode()
    assert len(json.dumps(body, ensure_ascii=False)) < LIMIT < len(data)
    r = call(web_app, "POST", "/seasons", data, mode, bearer(token))
    assert_too_large(r)


# ---------------------------------------------------------------- 인증·준비 확인보다 먼저

WhoSetup = Callable[[WebApi], dict[str, str]]


def _no_auth(app: WebApi) -> dict[str, str]:
    return {}


def _wrong_bearer(app: WebApi) -> dict[str, str]:
    return bearer(FAKE_TOKEN)


def _malformed_authorization(app: WebApi) -> dict[str, str]:
    return {"Authorization": "Basic eDp5"}


def _valid_bearer(app: WebApi) -> dict[str, str]:
    token, _ = app.login_user()
    return bearer(token)


def _unknown_cookie(app: WebApi) -> dict[str, str]:
    return {"Cookie": f"{SESSION_COOKIE}={FAKE_TOKEN}", "Origin": ORIGIN, "X-Client": "web"}


def _valid_cookie_without_csrf(app: WebApi) -> dict[str, str]:
    p = app.web_login()
    return {"Cookie": f"{SESSION_COOKIE}={p.token}"}


def _valid_cookie_from_another_origin(app: WebApi) -> dict[str, str]:
    p = app.web_login()
    return {
        "Cookie": f"{SESSION_COOKIE}={p.token}",
        "Origin": "https://evil.example.com",
        "X-Client": "web",
    }


WHO: dict[str, WhoSetup] = {
    "no-auth": _no_auth,
    "wrong-bearer": _wrong_bearer,
    "malformed-authorization": _malformed_authorization,
    "valid-bearer": _valid_bearer,
    "unknown-cookie": _unknown_cookie,
    "valid-cookie-without-csrf": _valid_cookie_without_csrf,
    "valid-cookie-from-another-origin": _valid_cookie_from_another_origin,
}


# 본문을 읽는 엔드포인트와 본문을 읽지 않는 엔드포인트를 섞는다. 본문을 읽지 않는 엔드포인트에서
# 상한을 인증 뒤에 재면 `401`·`403`·`404`가 나온다.
WHO_TARGETS: list[tuple[str, str]] = [
    ("POST", "/seasons"),
    ("DELETE", f"/seasons/{SOME_UUID}"),
    ("POST", "/auth/logout"),
    ("PUT", "/me/nickname"),
]
WHO_TARGET_IDS = ["post-seasons", "delete-season", "post-logout", "put-nickname"]


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize(("method", "path"), WHO_TARGETS, ids=WHO_TARGET_IDS)
@pytest.mark.parametrize("who", list(WHO.values()), ids=list(WHO))
def test_over_the_limit_is_413_whoever_sends_it_with_no_db_access_or_event(
    web_app: WebApi, who: WhoSetup, method: str, path: str, mode: str
) -> None:
    headers = who(web_app)
    data = season_bytes(web_app, LIMIT + 1)
    with capture_lines() as cap, capture_app_sql() as sql:
        r = call(web_app, method, path, data, mode, headers)
    assert_too_large(r)
    assert_no_session_cookie(r)
    assert sql == [], f"413 요청이 DB에 닿았다: {[c.statement[:80] for c in sql]}"
    assert_no_events(cap)


@pytest.mark.parametrize("mode", MODES)
def test_over_the_limit_is_413_even_when_the_database_is_not_ready(
    logs_app_factory: LogsAppFactory, monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    app: WebApi = logs_app_factory(raise_server_exceptions=False)
    assert app.client.get("/health/db").status_code == 503  # 정말 준비 안 됨
    small = call(app, "POST", "/seasons", b"{}", mode, bearer(FAKE_TOKEN))
    assert_error(small, 503, "unavailable")
    big = call(app, "POST", "/seasons", b"{}" + b" " * LIMIT, mode, bearer(FAKE_TOKEN))
    assert_too_large(big)


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


@pytest.mark.parametrize("mode", MODES)
def test_over_the_limit_is_413_even_with_a_naive_clock(
    logs_app_factory: LogsAppFactory, mode: str
) -> None:
    app: WebApi = logs_app_factory(app_clock=NaiveClock(), raise_server_exceptions=False)
    small = call(app, "POST", "/seasons", b"{}", mode, bearer(FAKE_TOKEN))
    assert_error(small, 503, "unavailable")
    big = call(app, "POST", "/seasons", b"{}" + b" " * LIMIT, mode, bearer(FAKE_TOKEN))
    assert_too_large(big)


@pytest.mark.parametrize("mode", MODES)
def test_over_the_limit_is_413_even_when_kakao_is_off(web_app: WebApi, mode: str) -> None:
    web = {"Origin": ORIGIN, "X-Client": "web"}
    small = call(web_app, "POST", "/auth/kakao/start", b'{"purpose": "login"}', mode, web)
    assert_error(small, 503, "unavailable")
    big = call(web_app, "POST", "/auth/kakao/start", padded_json(LIMIT + 1, {}), mode, web)
    assert_too_large(big)


@pytest.mark.parametrize("mode", MODES)
def test_over_the_limit_is_413_even_without_an_sms_sender(bare: DeleteApi, mode: str) -> None:
    phone = new_phone()
    small = call(bare, "POST", "/auth/otp/request", json.dumps({"phone": phone}).encode(), mode)
    assert_error(small, 503, "unavailable")
    big = call(
        bare, "POST", "/auth/otp/request", padded_json(LIMIT + 1, {"phone": new_phone()}), mode
    )
    assert_too_large(big)


_UNREADY_CHILD = """
import importlib, json
from fastapi.testclient import TestClient

LIMIT = 131072
create_app = importlib.import_module("app.main").create_app
headers = {
    "Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789",
    "Content-Type": "application/json",
}
big = b"{}" + b" " * LIMIT


def pieces(data):
    for i in range(0, len(data), 8192):
        yield data[i : i + 8192]


out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    calls = {
        "small": lambda: client.post("/seasons", content=b"{}", headers=headers),
        "big_length": lambda: client.post("/seasons", content=big, headers=headers),
        "big_chunked": lambda: client.post("/seasons", content=pieces(big), headers=headers),
        "big_no_auth": lambda: client.post(
            "/seasons", content=big, headers={"Content-Type": "application/json"}
        ),
    }
    for name, fn in calls.items():
        r = fn()
        out[name] = {"status": r.status_code, "text": r.text[:300]}
print("RESULT:" + json.dumps(out))
"""

UNREADY_ENVS: dict[str, dict[str, str | None]] = {
    "broken-aead-keyset": {"PHONE_AEAD_KEYSET": "{not json"},
    "no-keysets": {"PHONE_AEAD_KEYSET": None, "PHONE_MAC_KEYSET": None},
    "bad-database-url": {"DATABASE_URL": "not-a-database-url"},
}


@pytest.mark.parametrize("changes", list(UNREADY_ENVS.values()), ids=list(UNREADY_ENVS))
def test_over_the_limit_is_413_even_when_startup_could_not_prepare_keysets_or_db(
    changes: dict[str, str | None],
) -> None:
    env = dict(os.environ)
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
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
    assert result["small"]["status"] == 503, result  # 정말 준비 안 됨
    for name in ("big_length", "big_chunked", "big_no_auth"):
        assert result[name]["status"] == 413, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "body_too_large"}, name


# ---------------------------------------------------------------- 413 응답의 헤더와 로그


@pytest.mark.parametrize("mode", MODES)
def test_a_413_for_an_allowed_origin_carries_the_cors_headers(web_app: WebApi, mode: str) -> None:
    headers = {"Origin": ORIGIN, "X-Client": "web"}
    r = call(web_app, "POST", "/seasons", b"x" * (LIMIT + 1), mode, headers)
    assert_too_large(r)
    assert r.headers.get_list("access-control-allow-origin") == [ORIGIN], r.headers
    assert r.headers.get("access-control-allow-credentials") == "true", r.headers
    exposed = header_tokens(r, "access-control-expose-headers")
    assert "x-request-id" in exposed and "retry-after" in exposed, exposed
    assert "origin" in header_tokens(r, "vary"), r.headers


@pytest.mark.parametrize("mode", MODES)
def test_a_413_for_another_origin_has_no_cors_allow_headers(web_app: WebApi, mode: str) -> None:
    headers = {"Origin": "https://evil.example.com", "X-Client": "web"}
    r = call(web_app, "POST", "/seasons", b"x" * (LIMIT + 1), mode, headers)
    assert_too_large(r)
    assert "access-control-allow-origin" not in r.headers, r.headers
    assert "access-control-allow-credentials" not in r.headers, r.headers


def test_each_413_has_its_own_new_request_id(web_app: WebApi) -> None:
    sent = "0123456789abcdef0123456789abcdef"
    data = b"x" * (LIMIT + 1)
    first = call(web_app, "POST", "/seasons", data, "content-length", {"X-Request-Id": sent})
    second = call(web_app, "POST", "/seasons", data, "chunked", {"X-Request-Id": sent})
    assert_too_large(first)
    assert_too_large(second)
    ids = {request_id_of(first), request_id_of(second)}
    assert len(ids) == 2 and sent not in ids, ids


@pytest.mark.parametrize("mode", MODES)
def test_a_413_leaves_exactly_one_request_log_line_with_status_413(
    web_app: WebApi, mode: str
) -> None:
    headers = {"Origin": ORIGIN, "X-Client": "web"}
    with capture_lines() as cap:
        r = call(web_app, "PUT", "/me/nickname", b"x" * (LIMIT + 1), mode, headers)
    assert_too_large(r)
    line = request_line_for(cap, r)
    assert line["status"] == 413, line
    assert line["method"] == "PUT", line
    assert line["platform"] == "web", line
    assert line["severity"] == "INFO", line
    assert len(cap.requests()) == 1, cap.requests()
    assert_no_events(cap)


# ---------------------------------------------------------------- 막는 순서


@pytest.mark.parametrize("mode", MODES)
def test_without_the_origin_secret_a_large_body_is_404_not_413(
    logs_app_factory: LogsAppFactory, mode: str
) -> None:
    secret = new_secret()
    app: WebApi = logs_app_factory(origin_secret=secret)
    for headers in ({}, {SECRET_HEADER: secret[:-1]}):
        with capture_lines() as cap:
            r = call(app, "POST", "/seasons", b"x" * (LIMIT + 1), mode, headers)
        assert_blocked(r)
        assert cap.requests() == [], "막은 요청은 요청 로그 줄을 남기지 않는다"


@pytest.mark.parametrize("mode", MODES)
def test_with_the_origin_secret_a_large_body_is_413(
    logs_app_factory: LogsAppFactory, mode: str
) -> None:
    secret = new_secret()
    app: WebApi = logs_app_factory(origin_secret=secret)
    r = call(app, "POST", "/seasons", b"x" * (LIMIT + 1), mode, {SECRET_HEADER: secret})
    assert_too_large(r)


@pytest.mark.parametrize("mode", MODES)
def test_a_cors_preflight_with_a_large_body_is_answered_as_usual(
    web_app: WebApi, mode: str
) -> None:
    headers = {
        "Origin": ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization, content-type, x-client",
    }
    r = call(web_app, "OPTIONS", "/seasons", b"x" * (LIMIT + 1), mode, headers)
    assert r.status_code == 200, (r.status_code, r.text[:300])
    assert r.headers.get_list("access-control-allow-origin") == [ORIGIN]
    assert "post" in header_tokens(r, "access-control-allow-methods")


# ---------------------------------------------------------------- POST /client-reports


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("size", [LIMIT + 1, 3 * LIMIT], ids=["limit-plus-one", "three-limits"])
def test_post_client_reports_over_131072_bytes_is_still_204(
    web_app: WebApi, mode: str, size: int
) -> None:
    headers = {"Content-Type": "text/plain;charset=UTF-8", "Origin": ORIGIN}
    r = call(web_app, "POST", "/client-reports", b"a" * size, mode, headers)
    assert_204(r)


# ---------------------------------------------------------------- 메서드·경로를 가리지 않는다

ENDPOINTS: list[tuple[str, str]] = [
    ("POST", "/seasons"),
    ("POST", "/auth/otp/request"),
    ("POST", "/auth/otp/verify"),
    ("POST", "/auth/logout"),
    ("PUT", "/me/nickname"),
    ("POST", "/me/profile"),
    ("PUT", "/me/icon"),
    ("PUT", "/me/azit/bubbles"),
    ("POST", "/me/delete"),
    ("PATCH", f"/seasons/{SOME_UUID}"),
    ("DELETE", f"/seasons/{SOME_UUID}"),
    ("PUT", f"/seasons/{SOME_UUID}/reveal-at"),
    ("PUT", f"/seasons/{SOME_UUID}/contribute-closes-at"),
    ("POST", "/invites/ABCD-EFGH/answers"),
    ("PATCH", f"/answers/{SOME_UUID}"),
    ("POST", f"/answers/{SOME_UUID}/comments"),
    ("PATCH", f"/comments/{SOME_UUID}"),
    ("GET", "/seasons"),
    ("GET", "/health"),
    ("POST", "/health"),
    ("OPTIONS", "/seasons"),
    ("PUT", "/client-reports"),
    ("GET", "/client-reports"),
    ("POST", "/no-such-path"),
    ("DELETE", "/no/such/path"),
]
ENDPOINT_IDS = [f"{m.lower()}{p.replace('/', '-').replace(SOME_UUID, 'id')}" for m, p in ENDPOINTS]


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize(("method", "path"), ENDPOINTS, ids=ENDPOINT_IDS)
def test_any_method_and_path_over_131072_bytes_is_413(
    web_app: WebApi, method: str, path: str, mode: str
) -> None:
    r = call(web_app, method, path, b"x" * (LIMIT + 1), mode)
    assert_too_large(r, no_store=not path.startswith("/health"))


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize(("method", "path"), ENDPOINTS, ids=ENDPOINT_IDS)
def test_any_method_and_path_at_131072_bytes_answers_as_for_a_one_byte_body(
    web_app: WebApi, method: str, path: str, mode: str
) -> None:
    tiny = call(web_app, method, path, b"x", mode)
    full = call(web_app, method, path, b"x" * LIMIT, mode)
    assert full.status_code != 413, full.text[:300]
    assert (full.status_code, full.content) == (tiny.status_code, tiny.content)


def test_an_unauthenticated_post_over_the_limit_is_413_not_401(web_app: WebApi) -> None:
    under = call(web_app, "POST", "/seasons", b"x" * LIMIT, "content-length")
    assert_unauthorized(under)
    assert_too_large(call(web_app, "POST", "/seasons", b"x" * (LIMIT + 1), "content-length"))
