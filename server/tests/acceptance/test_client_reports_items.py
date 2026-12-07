"""계약: `contracts/client-reports.md` "요청 본문", "경로 틀", "남기는 값 (로그 줄)".

- 최상위: `platform`(`web`·`ios`·`android`, 그 밖 `other`), `build`(`^[A-Za-z0-9._-]{1,40}$`, 그 밖
  `unknown`), `signed_in`(bool, 그 밖 `null`). 모르는 키는 무시한다.
- 항목: 객체가 아니거나 `type`이 셋이 아니거나 필수 키 규칙에 맞지 않으면 그 항목만 버린다.
- 줄: 항목 하나에 줄 하나. 종류별 정확한 키 집합과 등급, `client_error`의 `message`는 고정
  `"client_error"`, Error Reporting 키 없음.
- `route`: `WEB_ROUTES`에 정확히 있으면 그 값, 아니면 `"unknown"`. `api_route`: 이 앱의 HTTP 라우트
  경로 문자열과 정확히 같으면 그 값, 아니면 `"unknown"`.
"""

from __future__ import annotations

import re

import pytest

# isort: split
from tests.acceptance.support_client_reports import (
    MISSING,
    ReportsApp,
    app_api_routes,
    assert_204,
    client_lines,
    error_item,
    page_view,
    report,
    vital,
    web_routes,
)
from tests.acceptance.support_lines import capture_lines

KEYS_PV = {
    "severity",
    "message",
    "log_kind",
    "logger",
    "time",
    "route",
    "platform",
    "build",
    "signed_in",
    "browser",
    "browser_major",
    "os",
}


def lines_for(app: ReportsApp, body: object, **kw: object) -> list[dict[str, object]]:
    with capture_lines() as cap:
        assert_204(app.post(body, **kw))  # type: ignore[arg-type]
    return client_lines(cap)


def only(app: ReportsApp, item: object, **top: object) -> dict[str, object]:
    lines = lines_for(app, report(item, **top))
    assert len(lines) == 1, lines
    return lines[0]


def kept(app: ReportsApp, item: object) -> bool:
    """`item`을 올바른 page_view 하나와 함께 보내 `item`이 줄로 남았는지."""
    lines = lines_for(app, report(page_view("/"), item))
    assert lines[0]["log_kind"] == "page_view", lines  # 다른 항목은 남는다
    assert len(lines) in (1, 2), lines
    return len(lines) == 2


# ---------------------------------------------------------------- 줄 모양


def test_a_page_view_line_has_exactly_its_keys(reports: ReportsApp) -> None:
    line = only(reports, page_view("/i/[code]"))
    assert set(line) == KEYS_PV
    assert line["severity"] == "INFO" and line["message"] == "page_view"
    assert line["route"] == "/i/[code]"
    assert line["platform"] == "web"
    assert line["build"] == "2026.12.20-a1b2c3"
    assert line["signed_in"] is False


def test_a_web_vital_line_has_the_page_view_keys_plus_name_and_value(reports: ReportsApp) -> None:
    line = only(reports, vital("INP", 1830.5, "/"))
    assert set(line) == KEYS_PV | {"name", "value"}
    assert line["severity"] == "INFO" and line["message"] == "web_vital"
    assert (line["name"], line["value"], line["route"]) == ("INP", 1830.5, "/")


def test_a_client_error_line_is_error_level_with_a_fixed_message_and_no_error_reporting_keys(
    reports: ReportsApp,
) -> None:
    line = only(reports, error_item("onerror", message="TypeError: boom", stack="at f"))
    assert set(line) == KEYS_PV | {"source", "error_message", "stack"}
    assert line["severity"] == "ERROR"
    assert line["message"] == "client_error"
    assert (line["source"], line["error_message"], line["stack"]) == (
        "onerror",
        "TypeError: boom",
        "at f",
    )
    assert "@type" not in line and "serviceContext" not in line


def test_an_api_error_line_adds_api_route_status_and_the_request_id(reports: ReportsApp) -> None:
    rid = "0123456789abcdef0123456789abcdef"
    line = only(
        reports,
        error_item(
            "api", message="m", api_route="/invites/{code}/answers", status=503, request_id=rid
        ),
    )
    assert set(line) == KEYS_PV | {
        "source",
        "error_message",
        "stack",
        "api_route",
        "status",
        "api_request_id",
    }
    assert (line["api_route"], line["status"], line["api_request_id"]) == (
        "/invites/{code}/answers",
        503,
        rid,
    )
    assert "request_id" not in line


def test_message_and_stack_default_to_empty_strings(reports: ReportsApp) -> None:
    line = only(reports, error_item("unhandledrejection", message=MISSING))
    assert line["error_message"] == "" and line["stack"] == ""


def test_items_keep_their_order_one_line_each(reports: ReportsApp) -> None:
    items = [page_view("/"), vital(), error_item(), page_view("/i/[code]"), vital("CLS", 0.1)]
    kinds = [d["log_kind"] for d in lines_for(reports, report(*items))]
    assert kinds == ["page_view", "web_vital", "client_error", "page_view", "web_vital"]


# ---------------------------------------------------------------- 최상위 키


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("web", "web"),
        ("ios", "ios"),
        ("android", "android"),
        ("Web", "other"),
        ("windows", "other"),
        (1, "other"),
        (None, "other"),
        (MISSING, "other"),
    ],
    ids=["web", "ios", "android", "capital", "other_word", "number", "null", "missing"],
)
def test_platform_values(reports: ReportsApp, value: object, expected: str) -> None:
    assert only(reports, page_view(), platform=value)["platform"] == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2026.12.20-a1b2c3", "2026.12.20-a1b2c3"),
        ("a" * 40, "a" * 40),
        ("A_b.c-9", "A_b.c-9"),
        ("a" * 41, "unknown"),
        ("", "unknown"),
        ("a b", "unknown"),
        ("abc/def", "unknown"),
        ("abc\n", "unknown"),
        (12345, "unknown"),
        (MISSING, "unknown"),
    ],
    ids=[
        "normal",
        "40",
        "all_chars",
        "41",
        "empty",
        "space",
        "slash",
        "newline",
        "number",
        "missing",
    ],
)
def test_build_values(reports: ReportsApp, value: object, expected: str) -> None:
    assert only(reports, page_view(), build=value)["build"] == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (True, True),
        (False, False),
        ("true", None),
        (1, None),
        (0, None),
        (None, None),
        (MISSING, None),
    ],
    ids=["true", "false", "string", "one", "zero", "null", "missing"],
)
def test_signed_in_values(reports: ReportsApp, value: object, expected: bool | None) -> None:
    line = only(reports, page_view(), signed_in=value)
    assert line["signed_in"] is expected


def test_unknown_top_level_and_item_keys_are_ignored(reports: ReportsApp) -> None:
    item = {**page_view(), "extra_item_key": "zzitemzz"}
    line = only(reports, item, extra_top_key="zztopzz")
    assert set(line) == KEYS_PV


# ---------------------------------------------------------------- 항목 규칙


@pytest.mark.parametrize(
    "item",
    [
        "page_view",
        5,
        None,
        ["page_view"],
        {"route": "/"},
        {"type": "pageview", "route": "/"},
        {"type": "PAGE_VIEW", "route": "/"},
        {"type": "page_view"},
        {"type": "page_view", "route": 1},
        {"type": "page_view", "route": None},
        {"type": "web_vital", "name": "LCP", "value": 1},
        {"type": "web_vital", "route": "/", "value": 1},
        {"type": "web_vital", "route": "/", "name": "lcp", "value": 1},
        {"type": "web_vital", "route": "/", "name": "FID", "value": 1},
        {"type": "web_vital", "route": "/", "name": "LCP"},
        {"type": "error", "source": "onerror"},
        {"type": "error", "route": "/"},
        {"type": "error", "route": "/", "source": "console"},
        {"type": "error", "route": "/", "source": "onerror", "message": 1},
        {"type": "error", "route": "/", "source": "onerror", "stack": ["a"]},
        {"type": "error", "route": "/", "source": "api", "message": {"a": 1}},
        {"type": "error", "route": "/", "source": "onerror", "message": None},
        {"type": "error", "route": "/", "source": "onerror", "stack": None},
        {"type": "error", "route": "/", "source": "api", "message": "x", "stack": None},
    ],
    ids=[
        "string",
        "number",
        "null",
        "array",
        "no_type",
        "unknown_type",
        "type_case",
        "pv_no_route",
        "pv_route_number",
        "pv_route_null",
        "wv_no_route",
        "wv_no_name",
        "wv_name_lowercase",
        "wv_name_unknown",
        "wv_no_value",
        "err_no_route",
        "err_no_source",
        "err_unknown_source",
        "err_message_number",
        "err_stack_array",
        "err_api_message_object",
        "err_message_null",
        "err_stack_null",
        "err_api_stack_null",
    ],
)
def test_an_invalid_item_alone_is_dropped(reports: ReportsApp, item: object) -> None:
    assert not kept(reports, item)


@pytest.mark.parametrize(
    "value",
    [0, 0.0, 1830.5, 3600000, 3600000.0, 1e-9],
    ids=["zero", "zero_float", "normal", "max", "max_float", "tiny"],
)
def test_web_vital_values_in_range_are_kept_as_received(reports: ReportsApp, value: float) -> None:
    line = only(reports, vital("LCP", value))
    assert line["value"] == value


@pytest.mark.parametrize(
    "value",
    [-1, -1e-9, 3600000.001, 3600001, True, False, "12", None, [1], {"v": 1}],
    ids=[
        "minus_one",
        "tiny_negative",
        "over_max_float",
        "over_max_int",
        "true",
        "false",
        "string",
        "null",
        "array",
        "object",
    ],
)
def test_web_vital_values_out_of_range_or_not_numbers_drop_the_item(
    reports: ReportsApp, value: object
) -> None:
    assert not kept(reports, vital("LCP", value))


@pytest.mark.parametrize("literal", ["NaN", "Infinity", "-Infinity"])
def test_non_finite_web_vital_values_drop_only_that_item(reports: ReportsApp, literal: str) -> None:
    raw = (
        '{"platform":"web","items":[{"type":"page_view","route":"/"},'
        '{"type":"web_vital","route":"/","name":"LCP","value":' + literal + "}]}"
    ).encode()
    with capture_lines() as cap:
        assert_204(reports.post(raw=raw))
    assert [d["log_kind"] for d in client_lines(cap)] == ["page_view"]


@pytest.mark.parametrize("name", ["LCP", "INP", "CLS", "FCP", "TTFB"])
def test_every_web_vital_name_is_taken(reports: ReportsApp, name: str) -> None:
    assert only(reports, vital(name, 1))["name"] == name


@pytest.mark.parametrize("source", ["onerror", "unhandledrejection", "handle_error", "api"])
def test_every_error_source_is_taken(reports: ReportsApp, source: str) -> None:
    assert only(reports, error_item(source))["source"] == source


# ---------------------------------------------------------------- api 키


@pytest.mark.parametrize("source", ["onerror", "unhandledrejection", "handle_error"])
def test_api_keys_are_ignored_unless_the_source_is_api(reports: ReportsApp, source: str) -> None:
    line = only(
        reports,
        error_item(
            source,
            api_route="/health",
            status=500,
            request_id="0123456789abcdef0123456789abcdef",
        ),
    )
    assert set(line) == KEYS_PV | {"source", "error_message", "stack"}


@pytest.mark.parametrize(
    ("status", "expected"),
    [
        (0, 0),
        (200, 200),
        (599, 599),
        (600, None),
        (-1, None),
        ("503", None),
        (503.5, None),
        (None, None),
        (MISSING, None),
    ],
    ids=["zero", "ok", "max", "600", "minus", "string", "fraction", "null", "missing"],
)
def test_api_status_is_an_integer_0_to_599_or_null(
    reports: ReportsApp, status: object, expected: int | None
) -> None:
    extra = {} if status is MISSING else {"status": status}
    line = only(reports, error_item("api", api_route="/health", **extra))
    assert line["status"] == expected and type(line["status"]) is type(expected)


@pytest.mark.parametrize(
    "request_id",
    [
        "0123456789ABCDEF0123456789ABCDEF",
        "0123456789abcdef0123456789abcde",
        "0123456789abcdef0123456789abcdef0",
        "0123456789abcdeg0123456789abcdef",
        12345,
        None,
        MISSING,
    ],
    ids=["upper", "31", "33", "not_hex", "number", "null", "missing"],
)
def test_a_bad_or_missing_request_id_leaves_no_api_request_id_key(
    reports: ReportsApp, request_id: object
) -> None:
    extra = {} if request_id is MISSING else {"request_id": request_id}
    line = only(reports, error_item("api", api_route="/health", status=503, **extra))
    assert "api_request_id" not in line
    assert line["status"] == 503


def test_every_route_of_this_app_is_kept_as_api_route(reports: ReportsApp) -> None:
    routes = app_api_routes(reports.app)
    assert "/invites/{code}/answers" in routes and "/health" in routes
    for chunk in range(0, len(routes), 20):
        part = routes[chunk : chunk + 20]
        lines = lines_for(reports, report(*[error_item("api", api_route=r) for r in part]))
        assert [d["api_route"] for d in lines] == part


@pytest.mark.parametrize(
    "api_route",
    [
        "/invites/K7MQ-XP2R/answers",
        "/invites/{code}/answers/",
        "/INVITES/{code}/answers",
        "invites/{code}/answers",
        "/no-such-route",
        "",
        5,
        None,
        MISSING,
    ],
    ids=[
        "real_path",
        "trailing_slash",
        "upper",
        "no_slash",
        "unknown",
        "empty",
        "number",
        "null",
        "missing",
    ],
)
def test_api_route_outside_the_server_routes_is_unknown(
    reports: ReportsApp, api_route: object
) -> None:
    extra = {} if api_route is MISSING else {"api_route": api_route}
    assert only(reports, error_item("api", **extra))["api_route"] == "unknown"


# ---------------------------------------------------------------- 웹 경로 틀


def test_web_routes_hold_route_ids_not_real_addresses() -> None:
    routes = web_routes()
    assert isinstance(routes, frozenset)
    assert {"/", "/i/[code]"} <= routes
    for r in routes:
        assert isinstance(r, str) and r.startswith("/"), r
        rest = re.sub(r"\[[A-Za-z_][A-Za-z0-9_]*\]", "", r)
        assert "[" not in rest and "]" not in rest, r
        assert "(" not in r, r  # 그룹 폴더 이름은 뺀다


def test_every_web_route_is_kept_as_is(reports: ReportsApp) -> None:
    routes = sorted(web_routes())
    for chunk in range(0, len(routes), 20):
        part = routes[chunk : chunk + 20]
        lines = lines_for(reports, report(*[page_view(r) for r in part]))
        assert [d["route"] for d in lines] == part


@pytest.mark.parametrize(
    "route",
    [
        "/i/K7MQ-XP2R",
        "/i/k7mqxp2r",
        "/I/[code]",
        "/i/[code]/",
        "i/[code]",
        "",
        "/no-such-page",
        "/i/[CODE]",
    ],
    ids=[
        "real_code",
        "real_code_lower",
        "upper",
        "trailing_slash",
        "no_slash",
        "empty",
        "unknown",
        "param_case",
    ],
)
def test_a_route_outside_the_web_routes_is_unknown(reports: ReportsApp, route: str) -> None:
    assert route not in web_routes()
    for item in (page_view(route), vital(route=route), error_item(route=route)):
        assert only(reports, item)["route"] == "unknown"
