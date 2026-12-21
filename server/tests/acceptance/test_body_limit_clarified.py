"""계약: `docs/architecture/server-foundation.md` "요청 본문 크기 상한 (#573)" 명확화(0f9bc36).

- `Content-Length` 값의 앞뒤에서 지우는 글자는 공백(0x20)과 탭(0x09)뿐이다. 다른 글자(수직 탭,
  폼 피드, CR, LF, NBSP 등)가 앞뒤에 붙은 값은 ASCII 숫자만이 아니므로 "그 밖의 경우"다:
  서버는 본문을 세어 판단한다(작은 본문이면 `413`이 아니고, 131073번째 바이트에서 `413`).
- `413` 응답에는 `WWW-Authenticate`와 세션 쿠키 `Set-Cookie`를 넣지 않는다(틀린 Bearer 요청 포함).
"""

from __future__ import annotations

from collections.abc import Iterator

import httpx
import pytest

# isort: split
from tests.acceptance.support_body_limit import (
    LIMIT,
    AsgiOutcome,
    assert_chunked_request,
    assert_too_large,
    assert_too_large_outcome,
    chunks,
    crossing_prefix,
    endless,
    on_portal,
)
from tests.acceptance.support_lines import LogsAppFactory
from tests.acceptance.support_web import ORIGIN, SESSION_COOKIE, WebApi, assert_no_session_cookie

UNAUTHORIZED = {"error": "unauthorized"}
FAKE_TOKEN = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"


@pytest.fixture
def web_app(logs_app_factory: LogsAppFactory) -> WebApi:
    app: WebApi = logs_app_factory()
    return app


# ---------------------------------------------------------------- (a) 공백·탭만 지운다

OTHER_SPACE: dict[str, bytes] = {
    "vertical-tab-before": b"\x0b131073",
    "vertical-tab-after": b"131073\x0b",
    "form-feed-before": b"\x0c131073",
    "form-feed-after": b"131073\x0c",
    "cr-before": b"\r131073",
    "cr-after": b"131073\r",
    "lf-after": b"131073\n",
    "nbsp-before": b"\xa0131073",
    "space-and-vertical-tab": b" \x0b200000 ",
}


@pytest.mark.parametrize("value", list(OTHER_SPACE.values()), ids=list(OTHER_SPACE))
def test_a_large_content_length_with_other_whitespace_around_it_lets_a_small_body_through(
    web_app: WebApi, value: bytes
) -> None:
    out = on_portal(web_app.client, content_length=[value], body=[b"0123456789"])
    assert out.status == 401, (out.status, out.body[:300])
    assert out.json() == UNAUTHORIZED
    assert out.consumed == 10 and out.finished_body


@pytest.mark.parametrize("value", list(OTHER_SPACE.values()), ids=list(OTHER_SPACE))
def test_a_large_content_length_with_other_whitespace_around_it_counts_a_large_body(
    web_app: WebApi, value: bytes
) -> None:
    out = on_portal(web_app.client, content_length=[value], body=endless(6000))
    assert_too_large_outcome(out)
    assert out.consumed == crossing_prefix([6000] * 100)


@pytest.mark.parametrize(
    "value", [b" \t131073\t ", b"\t\t200000", b"131073  "], ids=["mixed", "tabs", "spaces"]
)
def test_spaces_and_tabs_around_a_large_content_length_are_removed(
    web_app: WebApi, value: bytes
) -> None:
    out = on_portal(web_app.client, content_length=[value], body=endless())
    assert_too_large_outcome(out)
    assert out.body_messages == 0


# ---------------------------------------------------------------- (b) 413에 WWW-Authenticate 없음

MODES = ["content-length", "chunked"]

SENDERS: dict[str, dict[str, str]] = {
    "no-auth": {},
    "wrong-bearer": {"Authorization": f"Bearer {FAKE_TOKEN}"},
    "malformed-authorization": {"Authorization": "Basic eDp5"},
    "empty-bearer": {"Authorization": "Bearer "},
    "unknown-cookie": {
        "Cookie": f"{SESSION_COOKIE}={FAKE_TOKEN}",
        "Origin": ORIGIN,
        "X-Client": "web",
    },
}


def _content(mode: str, data: bytes) -> bytes | Iterator[bytes]:
    return data if mode == "content-length" else chunks(data, 8192)


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("headers", list(SENDERS.values()), ids=list(SENDERS))
@pytest.mark.parametrize(
    ("method", "path"),
    [("POST", "/seasons"), ("POST", "/auth/logout"), ("PUT", "/me/nickname")],
    ids=["post-seasons", "post-logout", "put-nickname"],
)
def test_a_413_has_no_www_authenticate_or_session_cookie_header(
    web_app: WebApi, method: str, path: str, headers: dict[str, str], mode: str
) -> None:
    data = b"x" * (LIMIT + 1)
    if mode == "chunked":
        assert_chunked_request(web_app.client, method, path, chunks(data, 8192))
    web_app.client.cookies.clear()
    r: httpx.Response = web_app.client.request(
        method,
        path,
        content=_content(mode, data),
        headers={"Content-Type": "application/json", **headers},
    )
    web_app.client.cookies.clear()
    assert_too_large(r)
    assert r.headers.get_list("www-authenticate") == [], r.headers
    assert_no_session_cookie(r)


def test_a_413_before_reading_the_body_has_no_www_authenticate(web_app: WebApi) -> None:
    out: AsgiOutcome = on_portal(
        web_app.client,
        content_length=["200000"],
        body=[],
        stall=True,
        headers=[("authorization", f"Bearer {FAKE_TOKEN}")],
    )
    assert_too_large_outcome(out)
    assert out.header_list("www-authenticate") == [], out.headers
    assert out.header_list("set-cookie") == [], out.headers
