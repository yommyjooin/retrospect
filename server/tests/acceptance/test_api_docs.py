"""계약: `docs/architecture/contracts/auth.md` "API 문서 주소 (`API_DOCS`)" (#670).

- 대상 경로는 넷: `/docs`, `/docs/oauth2-redirect`, `/redoc`, `/openapi.json`.
- `create_app()`이 불릴 때 `API_DOCS`를 한 번 읽는다. 앞뒤 ASCII 공백류(U+0020, 탭, U+000A,
  U+000D — 같은 계약의 `WEB_ORIGINS`·`ORIGIN_SECRET`과 같은 네 글자)를 지운 값이
  정확히 `on`(소문자)일 때만 네 경로를 연다.
- 그 밖(없음, 빈 값, `ON`, `true`, `1` …)이면 네 경로는 없는 경로와 같다: 모든 메서드에
  `404 {"error": "not_found"}`, 헤더도 다른 없는 경로의 `404`와 같다(`Cache-Control: no-store`,
  `X-Request-Id`, 허용한 출처면 CORS 헤더).
- "기본 주소 직접 접근 막기"의 `ORIGIN_SECRET` 검사가 먼저다. 열었어도 비밀이 맞지 않으면 그 `404`.
- `app.openapi()`는 `API_DOCS`와 관계없이 같은 문서를 돌려준다.

"다른 없는 경로의 404"는 같은 앱에 보낸 `UNKNOWN_PATH` 요청(같은 메서드·같은 헤더)의 응답이다.
두 응답은 상태와 헤더(이름과 값, 여러 줄 포함)가 같아야 한다. `X-Request-Id`는 응답마다 다르므로
형식만 본다. 본문은 계약이 적은 `{"error": "not_found"}`로 본다. 지금 다른 없는 경로의 본문은
프레임워크 기본 `{"detail": "Not Found"}`라, 두 본문이 같은지와 본문 길이(`Content-Length`)는
비교하지 않는다(#670 보고의 모호한 점).
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_origin_secret import (
    NOT_FOUND,
    GuardedApi,
    assert_blocked,
    guard,
    new_secret,
)
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory, header_tokens

DOC_PATHS = ["/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"]
DOC_IDS = ["docs", "oauth2-redirect", "redoc", "openapi-json"]
UNKNOWN_PATH = "/td670-no-such-path"
METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]
BLANKS = " \t\n\r"  # 계약이 지우는 앞뒤 공백류
OTHER_ORIGIN = "https://not-allowed.example.com"
REQUEST_ID = re.compile(r"^[0-9a-f]{32}$")

# 닫히는 값: 없음, 빈 값, 공백류뿐, 대소문자가 다른 값, 다른 켜짐 표현
CLOSED_VALUES: dict[str, str | None] = {
    "unset": None,
    "empty": "",
    "blank-mix": " \t\r\n ",
    "upper-ON": "ON",
    "title-On": "On",
    "true": "true",
    "one": "1",
    "yes": "yes",
    "on-dot": "on.",
    "o-space-n": "o n",
    "nbsp-around": "\u00a0on\u00a0",
    "ideographic-space-before": "\u3000on",
    "vertical-tab-after": "on\x0b",
    "form-feed-before": "\x0con",
    "fullwidth-on": "\uff4f\uff4e",
}

# 여는 값: 앞뒤 공백류를 지우면 정확히 `on`
OPEN_VALUES: dict[str, str] = {
    "on": "on",
    "space-around": " on ",
    "tab-before": "\ton",
    "newline-after": "on\n",
    "crlf-around": "\r\non\r\n",
}


# ---------------------------------------------------------------- 도우미


@pytest.fixture
def docs_app(web_app_factory: WebAppFactory, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    """`API_DOCS=value`(None이면 지움)로 `create_app()`을 띄운다. `WEB_ORIGINS=ORIGIN`."""

    def make(value: str | None, *, origin_secret: str | None = None) -> WebApi:
        if value is None:
            monkeypatch.delenv("API_DOCS", raising=False)
        else:
            monkeypatch.setenv("API_DOCS", value)
        return web_app_factory(origin_secret=origin_secret)

    yield make


def send(api: WebApi, method: str, path: str, origin: str | None) -> httpx.Response:
    return api.send(method, path, origin=origin, x_client=None)


def comparable_headers(r: httpx.Response) -> list[tuple[str, str]]:
    """`X-Request-Id`·`Content-Length`를 뺀 모든 헤더 줄(이름은 소문자). 순서는 보지 않는다."""
    skip = {"x-request-id", "content-length"}
    return sorted((k.lower(), v) for k, v in r.headers.multi_items() if k.lower() not in skip)


def assert_request_id(r: httpx.Response) -> None:
    ids = r.headers.get_list("x-request-id")
    assert len(ids) == 1, ids
    assert REQUEST_ID.fullmatch(ids[0]), ids


def assert_same_as_unknown(
    actual: httpx.Response, unknown: httpx.Response, *, method: str, origin: str | None
) -> None:
    """닫힌 문서 경로의 응답이 같은 요청을 없는 경로에 보낸 응답과 같다."""
    where = (method, str(actual.request.url), origin)
    assert actual.status_code == 404, (where, actual.status_code, actual.text)
    assert unknown.status_code == 404, (where, unknown.status_code, unknown.text)
    if method != "HEAD":
        assert actual.json() == NOT_FOUND, (where, actual.text)
    if method == "HEAD":
        assert actual.content == b"", (where, actual.content)
    assert "no-store" in header_tokens(actual, "cache-control"), (where, actual.headers)
    assert_request_id(actual)
    if origin == ORIGIN:
        assert actual.headers.get("access-control-allow-origin") == ORIGIN, (where, actual.headers)
        assert actual.headers.get("access-control-allow-credentials") == "true", where
        assert "x-request-id" in header_tokens(actual, "access-control-expose-headers"), where
    else:
        assert "access-control-allow-origin" not in actual.headers, (where, actual.headers)
        assert "access-control-allow-credentials" not in actual.headers, (where, actual.headers)
    assert comparable_headers(actual) == comparable_headers(unknown), where


def assert_closed(api: WebApi, path: str, *, origins: tuple[str | None, ...]) -> None:
    for origin in origins:
        for method in METHODS:
            actual = send(api, method, path, origin)
            unknown = send(api, method, UNKNOWN_PATH, origin)
            assert_same_as_unknown(actual, unknown, method=method, origin=origin)


def assert_open(api: WebApi) -> None:
    for path in DOC_PATHS:
        r = send(api, "GET", path, ORIGIN)
        assert r.status_code == 200, (path, r.status_code, r.text[:200])
        assert "no-store" in header_tokens(r, "cache-control"), (path, r.headers)
        assert_request_id(r)
    r = send(api, "GET", "/openapi.json", None)
    assert r.headers.get("content-type", "").startswith("application/json"), r.headers
    doc = r.json()
    assert doc == api.client.app.openapi()
    assert isinstance(doc.get("openapi"), str), doc.keys()
    assert "/auth/me" in doc["paths"], sorted(doc["paths"])


def canonical(doc: dict[str, Any]) -> str:
    return json.dumps(doc, sort_keys=True, ensure_ascii=False)


# ================================================================ 닫힘


@pytest.mark.parametrize("path", DOC_PATHS, ids=DOC_IDS)
@pytest.mark.parametrize("value", list(CLOSED_VALUES.values()), ids=list(CLOSED_VALUES))
def test_doc_paths_answer_like_an_unknown_path_unless_api_docs_is_exactly_on(
    docs_app: Any, value: str | None, path: str
) -> None:
    api = docs_app(value)
    assert_closed(api, path, origins=(ORIGIN, None, OTHER_ORIGIN))


@pytest.mark.parametrize("path", DOC_PATHS, ids=DOC_IDS)
def test_closed_doc_paths_have_no_store_request_id_and_cors_for_an_allowed_origin(
    docs_app: Any, path: str
) -> None:
    # 기본(운영) 상태: `API_DOCS` 없음. 위 비교와 별개로 계약이 적은 헤더를 하나씩 본다.
    api = docs_app(None)
    r = send(api, "GET", path, ORIGIN)
    assert r.status_code == 404, r.text
    assert r.json() == {"error": "not_found"}
    assert "no-store" in header_tokens(r, "cache-control"), r.headers
    assert_request_id(r)
    assert r.headers.get("access-control-allow-origin") == ORIGIN, r.headers
    assert r.headers.get("access-control-allow-credentials") == "true", r.headers


def test_closed_doc_paths_give_a_different_request_id_per_response(docs_app: Any) -> None:
    api = docs_app(None)
    ids = [send(api, "GET", p, None).headers["x-request-id"] for p in DOC_PATHS * 2]
    assert len(set(ids)) == len(ids), ids


def test_closed_doc_paths_do_not_serve_documents_under_a_head_request(docs_app: Any) -> None:
    api = docs_app("ON")
    for path in DOC_PATHS:
        r = send(api, "HEAD", path, None)
        assert r.status_code == 404, (path, r.status_code)


# ================================================================ 열림


@pytest.mark.parametrize("value", list(OPEN_VALUES.values()), ids=list(OPEN_VALUES))
def test_doc_paths_open_when_api_docs_is_on_after_trimming_ascii_blanks(
    docs_app: Any, value: str
) -> None:
    assert_open(docs_app(value))


def test_open_openapi_json_is_the_same_document_as_app_openapi(docs_app: Any) -> None:
    api = docs_app("on")
    r = send(api, "GET", "/openapi.json", ORIGIN)
    assert r.status_code == 200, r.text
    assert canonical(r.json()) == canonical(api.client.app.openapi())


def test_opening_doc_paths_does_not_open_other_unknown_paths(docs_app: Any) -> None:
    api = docs_app("on")
    for method in ("GET", "POST"):
        r = send(api, method, UNKNOWN_PATH, ORIGIN)
        assert r.status_code == 404, (method, r.text)


# ================================================================ 한 번 읽기


def test_api_docs_set_to_on_after_create_app_does_not_open_doc_paths(
    docs_app: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = docs_app(None)
    monkeypatch.setenv("API_DOCS", "on")
    for path in DOC_PATHS:
        actual = send(api, "GET", path, ORIGIN)
        unknown = send(api, "GET", UNKNOWN_PATH, ORIGIN)
        assert_same_as_unknown(actual, unknown, method="GET", origin=ORIGIN)


def test_api_docs_removed_after_create_app_keeps_doc_paths_open(
    docs_app: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = docs_app("on")
    monkeypatch.delenv("API_DOCS", raising=False)
    assert_open(api)


def test_each_app_reads_its_own_api_docs_value(docs_app: Any) -> None:
    opened = docs_app("on")
    closed = docs_app(None)
    assert_open(opened)
    assert_closed(closed, "/openapi.json", origins=(ORIGIN,))
    assert_open(opened)


# ================================================================ ORIGIN_SECRET이 먼저


@pytest.mark.parametrize("path", DOC_PATHS, ids=DOC_IDS)
def test_open_doc_paths_still_give_the_origin_secret_404_without_the_secret(
    docs_app: Any, path: str
) -> None:
    secret = new_secret()
    api: GuardedApi = guard(docs_app("on", origin_secret=secret), secret)
    for header in (None, secret[:-1], secret + "x", " " + secret, "wrong"):
        for method in METHODS:
            r = api.call(method, path, secret=header, x_client=None)
            if method == "HEAD":
                assert r.status_code == 404, (method, header is None, r.status_code)
                assert "access-control-allow-origin" not in r.headers, r.headers
                continue
            assert_blocked(r)
            assert_request_id(r)


def test_open_doc_paths_serve_documents_with_the_right_origin_secret(docs_app: Any) -> None:
    secret = new_secret()
    api: GuardedApi = guard(docs_app("on", origin_secret=secret), secret)
    for path in DOC_PATHS:
        r = api.call("GET", path, secret=secret, x_client=None)
        assert r.status_code == 200, (path, r.status_code, r.text[:200])
    r = api.call("GET", "/openapi.json", secret=secret, x_client=None)
    assert r.json() == api.client.app.openapi()


@pytest.mark.parametrize("path", DOC_PATHS, ids=DOC_IDS)
def test_closed_doc_paths_with_the_right_origin_secret_answer_like_an_unknown_path(
    docs_app: Any, path: str
) -> None:
    secret = new_secret()
    api: GuardedApi = guard(docs_app(None, origin_secret=secret), secret)
    for method in METHODS:
        actual = api.call(method, path, secret=secret, x_client=None)
        unknown = api.call(method, UNKNOWN_PATH, secret=secret, x_client=None)
        assert_same_as_unknown(actual, unknown, method=method, origin=ORIGIN)


@pytest.mark.parametrize("path", DOC_PATHS, ids=DOC_IDS)
def test_closed_doc_paths_without_the_origin_secret_give_the_origin_secret_404(
    docs_app: Any, path: str
) -> None:
    secret = new_secret()
    api: GuardedApi = guard(docs_app(None, origin_secret=secret), secret)
    for header in (None, "wrong"):
        r = api.call("GET", path, secret=header, x_client=None)
        assert_blocked(r)
        assert_request_id(r)
        assert "no-store" in header_tokens(r, "cache-control"), r.headers


# ================================================================ app.openapi()


def test_app_openapi_returns_the_same_document_whatever_api_docs_is(docs_app: Any) -> None:
    values: list[str | None] = [None, "on", "ON", "", " on ", "true"]
    docs = [canonical(docs_app(v).client.app.openapi()) for v in values]
    assert len(set(docs)) == 1, [len(d) for d in docs]
    first = json.loads(docs[0])
    assert isinstance(first.get("openapi"), str)
    assert "/auth/me" in first["paths"], sorted(first["paths"])


def test_app_openapi_works_on_a_closed_app_even_though_openapi_json_is_404(
    docs_app: Any,
) -> None:
    api = docs_app(None)
    assert send(api, "GET", "/openapi.json", None).status_code == 404
    doc = api.client.app.openapi()
    assert "/auth/me" in doc["paths"]
    assert send(api, "GET", "/openapi.json", None).status_code == 404


# ================================================================ 성질

_ENV_TEXT = st.text(
    alphabet=st.characters(blacklist_categories=["Cs"], blacklist_characters="\x00"),
    max_size=12,
)
_NEAR_ON = st.builds(
    lambda pre, word, post: pre + word + post,
    st.text(alphabet=BLANKS + "\x0b\x0c\u00a0\u3000\u2003\x85", max_size=3),
    st.sampled_from(["on", "On", "oN", "ON", "o n", "onn", "oon", "on on", "0n", "\uff4f\uff4e"]),
    st.text(alphabet=BLANKS + "\x0b\x0c\u00a0\u3000\u2003\x85", max_size=3),
)


def _opens(value: str) -> bool:
    return value.strip(BLANKS) == "on"


@settings(
    max_examples=25,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(value=st.one_of(_ENV_TEXT, _NEAR_ON).filter(lambda v: not _opens(v)))
@example(value="ON")
@example(value=" On\t")
@example(value="\u00a0on")
@example(value="on\x0c")
def test_any_api_docs_value_that_is_not_on_after_trimming_keeps_doc_paths_closed(
    docs_app: Any, value: str
) -> None:
    api = docs_app(value)
    for path in DOC_PATHS:
        actual = send(api, "GET", path, ORIGIN)
        unknown = send(api, "GET", UNKNOWN_PATH, ORIGIN)
        assert_same_as_unknown(actual, unknown, method="GET", origin=ORIGIN)


@settings(
    max_examples=15,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(pre=st.text(alphabet=BLANKS, max_size=4), post=st.text(alphabet=BLANKS, max_size=4))
def test_on_wrapped_in_any_ascii_blanks_opens_doc_paths(docs_app: Any, pre: str, post: str) -> None:
    api = docs_app(pre + "on" + post)
    r = send(api, "GET", "/openapi.json", None)
    assert r.status_code == 200, (repr(pre), repr(post), r.text[:200])
