"""계약: `contracts/client-reports.md` "인터페이스" `POST /client-reports`, "실행 환경".

- 언제나 `204`, 본문 없음. 받은 경우, 일부·전부 버린 경우(크기·형식·횟수) 모두 같다.
  응답 헤더는 auth.md 공통(CORS, `Cache-Control: no-store`)과 `X-Request-Id`.
- 순서: `ORIGIN_SECRET` `404` → 사전 요청이면 auth.md CORS → 그 밖은 이 엔드포인트.
  `503`, CSRF `403`, `401`, `400`이 없다. `POST`만, 다른 메서드는 `405`.
- 인증 필요 없음: `Authorization`, 쿠키를 보지 않는다. CSRF 검사를 받지 않는다.
- `Content-Type`을 보지 않는다(`text/plain`으로 보내도 된다).
- DB를 쓰지 않는다: 준비 안 됨(`DATABASE_URL` 없음) 앱에서도 `204`, 받은 항목은 줄로 남는다.
- 시계: `clock()`이 naive이거나 예외를 올리면 그 요청의 보고는 모두 버린다(`204`, 세지 않음).
  이때 `server_error` 줄을 하나 남긴다(C-80i).
- 보고 줄은 `204` 응답을 마치기 전에 다 쓴다(C-80e).
- 요청 로그 줄은 events-and-logs 규칙대로 하나(`route: "/client-reports"`, `status: 204`).
"""

from __future__ import annotations

import asyncio
import json
from datetime import timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_client_reports import (
    PATH,
    TEXT_PLAIN,
    ReportsApp,
    ReportsFactory,
    asgi_post,
    assert_204,
    client_lines,
    drop_lines,
    error_item,
    page_view,
    report,
    vital,
)
from tests.acceptance.support_lines import capture_lines, request_id_of, request_line_for
from tests.acceptance.support_origin_secret import NOT_FOUND, SECRET_HEADER, new_secret
from tests.acceptance.support_web import ORIGIN, cookie_header, header_tokens

GOOD = report(page_view(), vital(), error_item())

# 모두 버려지는 본문(크기·형식·항목 수). 모두 204여야 한다.
BAD_BODIES: list[tuple[str, bytes]] = [
    ("empty", b""),
    ("not_json", b"{not json"),
    ("invalid_utf8", b'{"items": [{"type": "page_view", "route": "/\xff"}]}'),
    ("json_array", b"[]"),
    ("json_null", b"null"),
    ("json_string", b'"items"'),
    ("items_missing", json.dumps({"platform": "web"}).encode()),
    ("items_empty", json.dumps(report()).encode()),
    ("items_object", json.dumps({"items": {"type": "page_view", "route": "/"}}).encode()),
    ("items_21", json.dumps(report(*[page_view()] * 21)).encode()),
    ("too_large", b"{" + b" " * 16384 + b"}"),
]


@pytest.mark.parametrize("raw", [b for _, b in BAD_BODIES], ids=[i for i, _ in BAD_BODIES])
def test_every_dropped_body_still_gets_an_empty_204_and_logs_no_report_line(
    reports: ReportsApp, raw: bytes
) -> None:
    with capture_lines() as cap:
        r = reports.post(raw=raw)
    assert_204(r)
    assert client_lines(cap) == []


def test_an_accepted_report_gets_the_same_empty_204_as_a_dropped_one(reports: ReportsApp) -> None:
    with capture_lines() as cap:
        ok = reports.post(GOOD)
        bad = reports.post(raw=b"{")
    assert_204(ok)
    assert_204(bad)
    assert len(client_lines(cap)) == 3
    # 응답으로 무엇을 버렸는지 알 수 없다: 헤더 이름 집합이 같다.
    assert set(ok.headers.keys()) == set(bad.headers.keys())


@settings(
    max_examples=150, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(raw=st.binary(max_size=300))
def test_any_bytes_at_all_get_a_204(reports: ReportsApp, raw: bytes) -> None:
    assert_204(reports.post(raw=raw))


json_values = st.recursive(
    st.none() | st.booleans() | st.integers() | st.floats(allow_nan=False) | st.text(max_size=20),
    lambda children: (
        st.lists(children, max_size=4) | st.dictionaries(st.text(max_size=8), children, max_size=4)
    ),
    max_leaves=12,
)
item_like = st.fixed_dictionaries(
    {"type": st.sampled_from(["page_view", "web_vital", "error", "x"])},
    optional={
        "route": json_values,
        "name": json_values,
        "value": json_values,
        "source": json_values,
        "message": json_values,
        "stack": json_values,
        "api_route": json_values,
        "status": json_values,
        "request_id": json_values,
    },
)


@settings(
    max_examples=150, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(
    items=st.lists(item_like | json_values, max_size=22),
    platform=json_values,
    build=json_values,
    signed_in=json_values,
)
def test_any_json_shaped_report_gets_a_204_and_every_line_follows_the_contract(
    reports: ReportsApp, items: list[Any], platform: Any, build: Any, signed_in: Any
) -> None:
    body = report(*items, platform=platform, build=build, signed_in=signed_in)
    with capture_lines() as cap:
        r = reports.post(body)
    assert_204(r)
    lines = client_lines(cap)  # 줄마다 키 집합·값 집합을 본다
    assert len(lines) <= len(items)


# ---------------------------------------------------------------- 메서드, Content-Type


@pytest.mark.parametrize("method", ["GET", "PUT", "PATCH", "DELETE"])
def test_methods_other_than_post_are_405(reports: ReportsApp, method: str) -> None:
    r = reports.post(GOOD, method=method)
    assert r.status_code == 405, r.status_code
    request_id_of(r)


@pytest.mark.parametrize(
    "content_type",
    [
        None,
        "text/plain;charset=UTF-8",
        "text/plain",
        "application/json",
        "application/x-www-form-urlencoded",
    ],
    ids=["none", "text_plain_utf8", "text_plain", "json", "form"],
)
def test_the_body_is_read_as_json_whatever_the_content_type_says(
    reports: ReportsApp, content_type: str | None
) -> None:
    with capture_lines() as cap:
        r = reports.post(GOOD, content_type=content_type)
    assert_204(r)
    assert [d["log_kind"] for d in client_lines(cap)] == ["page_view", "web_vital", "client_error"]


# ---------------------------------------------------------------- 인증·쿠키·CSRF를 보지 않는다


@pytest.mark.parametrize(
    "headers",
    [
        [("Authorization", "Bearer wrong-token-value-0123456789")],
        [("Authorization", "garbage")],
        list(cookie_header("expired-or-unknown-session-token").items()),
        list(cookie_header("").items()),
        [("Authorization", "Bearer x"), *cookie_header("y").items()],
    ],
    ids=["bad_bearer", "bad_authorization", "unknown_cookie", "empty_cookie", "both"],
)
def test_credentials_are_ignored_no_401_and_no_cookie_clearing(
    reports: ReportsApp, headers: list[tuple[str, str]]
) -> None:
    with capture_lines() as cap:
        r = reports.post(GOOD, headers=headers, origin=ORIGIN)
    assert_204(r)  # Set-Cookie 없음(쿠키 지우기 없음)
    assert len(client_lines(cap)) == 3


@pytest.mark.parametrize(
    ("origin", "x_client"),
    [(None, None), ("null", None), ("https://evil.example", None), ("https://evil.example", "web")],
    ids=["no_origin", "null_origin", "other_origin", "other_origin_web_client"],
)
def test_no_csrf_check_even_with_a_cookie_and_a_foreign_or_missing_origin(
    reports: ReportsApp, origin: str | None, x_client: str | None
) -> None:
    headers = list(cookie_header("some-session-token").items())
    if x_client is not None:
        headers.append(("X-Client", x_client))
    with capture_lines() as cap:
        r = reports.post(GOOD, origin=origin, headers=headers)
    assert_204(r)
    assert len(client_lines(cap)) == 3


def test_a_foreign_origin_gets_204_without_cors_allow_headers(reports: ReportsApp) -> None:
    r = reports.post(GOOD, origin="https://evil.example")
    assert_204(r)
    assert "access-control-allow-origin" not in r.headers
    assert "access-control-allow-credentials" not in r.headers


def test_an_allowed_origin_gets_cors_headers_that_expose_the_request_id(
    reports: ReportsApp,
) -> None:
    r = reports.post(GOOD, origin=ORIGIN)
    assert_204(r)
    assert r.headers.get_list("access-control-allow-origin") == [ORIGIN]
    assert r.headers.get("access-control-allow-credentials") == "true"
    assert "x-request-id" in header_tokens(r, "access-control-expose-headers")
    assert "origin" in header_tokens(r, "vary")


# ---------------------------------------------------------------- 순서: ORIGIN_SECRET → 사전 요청


def preflight(app: ReportsApp, secret: str | None) -> Any:
    headers = [
        ("Access-Control-Request-Method", "POST"),
        ("Access-Control-Request-Headers", "content-type"),
    ]
    if secret is not None:
        headers.append((SECRET_HEADER, secret))
    return app.post(method="OPTIONS", origin=ORIGIN, headers=headers, content_type=None)


def test_without_the_origin_secret_a_report_is_404_and_logs_nothing(
    reports_factory: ReportsFactory,
) -> None:
    secret = new_secret()
    app = reports_factory(origin_secret=secret)
    with capture_lines() as cap:
        for sent in (None, secret + "x"):
            headers = [] if sent is None else [(SECRET_HEADER, sent)]
            r = app.post(GOOD, headers=headers, origin=ORIGIN)
            assert r.status_code == 404, r.status_code
            assert r.json() == NOT_FOUND
            assert "access-control-allow-origin" not in r.headers
            request_id_of(r)
    assert client_lines(cap) == []
    assert cap.requests() == []


def test_with_the_origin_secret_a_report_is_204_and_logged(reports_factory: ReportsFactory) -> None:
    secret = new_secret()
    app = reports_factory(origin_secret=secret)
    with capture_lines() as cap:
        r = app.post(GOOD, headers=[(SECRET_HEADER, secret)])
    assert_204(r)
    assert len(client_lines(cap)) == 3


def test_a_preflight_without_the_origin_secret_is_404_before_cors(
    reports_factory: ReportsFactory,
) -> None:
    app = reports_factory(origin_secret=new_secret())
    r = preflight(app, None)
    assert r.status_code == 404, r.status_code
    assert r.json() == NOT_FOUND
    assert "access-control-allow-origin" not in r.headers


def test_a_json_preflight_with_the_origin_secret_passes_by_the_cors_rules(
    reports_factory: ReportsFactory,
) -> None:
    secret = new_secret()
    app = reports_factory(origin_secret=secret)
    with capture_lines() as cap:
        r = preflight(app, secret)
    assert r.status_code == 200, r.status_code
    assert r.headers.get_list("access-control-allow-origin") == [ORIGIN]
    assert "post" in header_tokens(r, "access-control-allow-methods")
    assert "content-type" in header_tokens(r, "access-control-allow-headers")
    assert client_lines(cap) == []


# ---------------------------------------------------------------- DB를 쓰지 않는다


def test_an_unready_app_without_a_database_still_takes_reports(
    reports_factory: ReportsFactory,
) -> None:
    app = reports_factory(unready=True, raise_server_exceptions=False)
    assert app.client.get("/health/db").status_code == 503  # 정말 준비 안 됨
    with capture_lines() as cap:
        r = app.post(GOOD)
        bad = app.post(raw=b"[]")
    assert_204(r)
    assert_204(bad)
    assert [d["log_kind"] for d in client_lines(cap)] == ["page_view", "web_vital", "client_error"]


# ---------------------------------------------------------------- 시계


@pytest.mark.parametrize("mode", ["naive", "raise"])
def test_a_naive_or_failing_clock_drops_the_whole_report_with_204_and_is_not_counted(
    reports: ReportsApp, mode: str
) -> None:
    clock = reports.clock
    with capture_lines() as cap:
        clock.mode = mode
        r = reports.post(GOOD)
        clock.mode = "ok"
        clock.set(clock.now + timedelta(minutes=1))
        after = reports.post(report(page_view()))
        reports.close()
    assert_204(r)
    assert_204(after)
    assert len(client_lines(cap)) == 1  # 시계가 고쳐진 뒤의 보고만
    assert drop_lines(cap) == []  # 버린 수에 들어가지 않는다
    # C-80i: 시계가 틀린 요청 하나에 server_error 줄 하나(줄 형식은 capture_lines가 본다).
    errors = [ln.data for ln in cap.server_errors()]
    assert len(errors) == 1, errors
    assert errors[0].get("request_id") == request_id_of(r), errors
    if mode == "raise":
        assert errors[0]["exception"] == "RuntimeError", errors


def test_a_working_clock_leaves_no_server_error_line(reports: ReportsApp) -> None:
    with capture_lines() as cap:
        assert_204(reports.post(GOOD))
        assert_204(reports.post(raw=b"{"))
    assert cap.server_errors() == []


# ---------------------------------------------------------------- 줄은 응답 전에 (C-80e)


def test_report_lines_are_all_written_before_the_204_response_ends(reports: ReportsApp) -> None:
    body = json.dumps(GOOD).encode()
    headers = [("Content-Type", TEXT_PLAIN), ("X-Forwarded-For", "203.0.113.60")]
    at_end: list[int] = []
    with capture_lines() as cap:
        status = asyncio.run(
            asgi_post(
                reports.app,
                body,
                headers=headers,
                on_end=lambda: at_end.append(len(client_lines(cap))),
            )
        )
        total = len(client_lines(cap))
    assert status == 204
    assert at_end == [3], at_end  # 응답 본문이 끝나는 순간 이미 세 줄
    assert total == 3


# ---------------------------------------------------------------- 요청 로그, X-Request-Id


@pytest.mark.parametrize(
    "raw",
    [json.dumps(GOOD).encode(), b"{", b"{" + b" " * 16384 + b"}"],
    ids=["accepted", "malformed", "too_large"],
)
def test_each_report_request_leaves_exactly_one_request_line_with_204(
    reports: ReportsApp, raw: bytes
) -> None:
    with capture_lines() as cap:
        r = reports.post(raw=raw)
    line = request_line_for(cap, r)
    assert line["route"] == PATH
    assert line["status"] == 204
    assert line["method"] == "POST"
    assert line["severity"] == "INFO"


def test_report_lines_carry_no_request_id_and_not_this_requests_id_anywhere(
    reports: ReportsApp,
) -> None:
    with capture_lines() as cap:
        r = reports.post(GOOD)
    rid = request_id_of(r)
    lines = [ln for ln in cap.lines() if ln.kind in ("page_view", "web_vital", "client_error")]
    assert len(lines) == 3
    for ln in lines:
        assert "request_id" not in ln.data
        assert rid not in ln.text and rid not in ln.message


def test_report_lines_do_not_need_the_request_id_header_and_ignore_one_sent(
    reports: ReportsApp,
) -> None:
    sent = "0123456789abcdef0123456789abcdef"
    with capture_lines() as cap:
        r = reports.post(GOOD, headers=[("X-Request-Id", sent)])
    assert request_id_of(r) != sent
    assert len(client_lines(cap)) == 3
    for ln in cap.lines():
        if ln.kind in ("page_view", "web_vital", "client_error"):
            assert sent not in ln.text


def test_two_apps_have_separate_windows_and_counts(reports_factory: ReportsFactory) -> None:
    a = reports_factory()
    b = reports_factory()
    ip = "203.0.113.50"
    for _ in range(30):
        assert_204(a.post(report(page_view()), ip=ip))
    with capture_lines() as cap:
        assert_204(b.post(report(page_view()), ip=ip))
    assert len(client_lines(cap, "page_view")) == 1
