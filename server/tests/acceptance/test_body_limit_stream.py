"""계약: `docs/architecture/server-foundation.md` "요청 본문 크기 상한 (#573)" — 본문을 얼마나 읽나.

ASGI로 앱에 직접 요청을 보내 `receive`가 넘긴 바이트를 센다(`support_body_limit.drive`).
요청은 로그인 없는 `POST /seasons`다. 상한에 걸리지 않으면 인증 `401`, 걸리면 `413`이다.

- `Content-Length`가 정확히 하나이고, 앞뒤 ASCII 공백을 지운 ASCII 10진수이고, 131072보다 크면:
  본문을 한 바이트도 읽지 않고 `413`(본문을 덜 보냈거나 안 보내도).
- 그 밖(`Content-Length` 없음, 131072 이하, 둘 이상, 10진수가 아님): 엔드포인트 전에 본문을 읽고,
  131073번째 바이트가 든 조각에서 더 읽지 않고 `413`. 131072바이트 이하면 끝까지 읽고 넘긴다.
- 상한보다 먼저 응답하는 요청(기본 주소 직접 접근 `404`, CORS 사전 요청)은 본문을 보지 않는다.
- `POST /client-reports`는 이 상한을 쓰지 않는다(언제나 `204`).
"""

from __future__ import annotations

import math
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_body_limit import (
    LIMIT,
    AsgiOutcome,
    assert_too_large_outcome,
    crossing_prefix,
    endless,
    on_portal,
    split_at,
)
from tests.acceptance.support_lines import LogsAppFactory
from tests.acceptance.support_origin_secret import NOT_FOUND, SECRET_HEADER, new_secret
from tests.acceptance.support_web import ORIGIN, WebApi

UNAUTHORIZED = {"error": "unauthorized"}


@pytest.fixture
def web_app(logs_app_factory: LogsAppFactory) -> WebApi:
    app: WebApi = logs_app_factory()
    return app


def send(app: WebApi, **kwargs: Any) -> AsgiOutcome:
    return on_portal(app.client, **kwargs)


def assert_passed_on(out: AsgiOutcome, size: int) -> None:
    """상한이 응답을 바꾸지 않았다: 본문을 끝까지 넘겼고 엔드포인트 규칙(로그인 없음 `401`)대로."""
    assert out.status == 401, (out.status, out.body[:300])
    assert out.json() == UNAUTHORIZED, out.body[:300]
    assert out.consumed == size, (out.consumed, size)
    assert out.finished_body, "본문 끝(`more_body: false`)까지 읽어야 한다"


# ---------------------------------------------------------------- Content-Length가 상한보다 큼

OVER_LENGTHS = {
    "limit-plus-one": "131073",
    "two-hundred-thousand": "200000",
    "thirty-nines": "9" * 30,
    "spaces-around": " 131073 ",
    "tab-before": "\t131073",
    "tab-after": "131073\t",
    "leading-zeros": "000131073",
}


@pytest.mark.parametrize("value", list(OVER_LENGTHS.values()), ids=list(OVER_LENGTHS))
def test_a_content_length_over_131072_is_413_before_reading_any_body_byte(
    web_app: WebApi, value: str
) -> None:
    out = send(web_app, content_length=[value], body=endless())
    assert_too_large_outcome(out)
    assert out.body_messages == 0, f"본문을 읽었다: {out.consumed}바이트"


def test_a_content_length_over_131072_with_only_a_few_bytes_sent_is_413_without_waiting(
    web_app: WebApi,
) -> None:
    # 몇 바이트만 보내고 멈춘 클라이언트. 앱이 본문을 기다리면 시간 제한에 걸려 실패한다.
    out = send(web_app, content_length=["200000"], body=[b'{"title": "'], stall=True)
    assert_too_large_outcome(out)
    assert out.body_messages == 0


def test_a_content_length_over_131072_with_no_body_sent_is_413_without_waiting(
    web_app: WebApi,
) -> None:
    out = send(web_app, content_length=["1000000000"], body=[], stall=True)
    assert_too_large_outcome(out)
    assert out.body_messages == 0


def test_a_content_length_of_exactly_131072_is_read_whole_and_passed_on(web_app: WebApi) -> None:
    data = b"x" * LIMIT
    out = send(web_app, content_length=[str(LIMIT)], body=split_at(data, range(0, LIMIT, 10000)))
    assert_passed_on(out, LIMIT)


def test_a_content_length_of_131072_with_leading_zeros_is_not_over_the_limit(
    web_app: WebApi,
) -> None:
    out = send(web_app, content_length=["0000131072"], body=[b"y" * LIMIT])
    assert_passed_on(out, LIMIT)


# ---------------------------------------------------------------- 본문을 세어 읽기 (chunked 등)


@pytest.mark.parametrize(
    "piece", [1000, 4096, 65536, 131072, 131073, 300000], ids=lambda p: f"piece-{p}"
)
def test_a_chunked_body_stops_being_read_at_the_chunk_with_byte_131073(
    web_app: WebApi, piece: int
) -> None:
    out = send(web_app, content_length=None, body=endless(piece))
    assert_too_large_outcome(out)
    expected = math.ceil((LIMIT + 1) / piece) * piece
    assert out.consumed == expected, (out.consumed, expected)
    assert out.body_messages == math.ceil((LIMIT + 1) / piece)


def test_a_chunked_body_of_exactly_131072_bytes_is_read_whole_and_passed_on(
    web_app: WebApi,
) -> None:
    data = b"z" * LIMIT
    out = send(web_app, content_length=None, body=split_at(data, [1, 2, 70000, LIMIT - 1]))
    assert_passed_on(out, LIMIT)


def test_a_chunked_body_of_131073_bytes_is_413(web_app: WebApi) -> None:
    data = b"z" * (LIMIT + 1)
    out = send(web_app, content_length=None, body=split_at(data, [LIMIT]))
    assert_too_large_outcome(out)
    assert out.consumed == LIMIT + 1


def test_a_chunked_body_where_byte_131073_comes_alone_after_empty_chunks_is_413(
    web_app: WebApi,
) -> None:
    pieces = [b"q" * LIMIT, b"", b"", b"q", b"never read"]
    out = send(web_app, content_length=None, body=pieces)
    assert_too_large_outcome(out)
    assert out.consumed == LIMIT + 1


@pytest.mark.parametrize("declared", ["0", "10", "131072"], ids=lambda d: f"declared-{d}")
def test_a_small_content_length_does_not_let_a_larger_body_through(
    web_app: WebApi, declared: str
) -> None:
    # `Content-Length`가 131072 이하여도 실제 본문을 센다(헤더만 믿으면 이 구멍이 생긴다).
    out = send(web_app, content_length=[declared], body=endless(5000))
    assert_too_large_outcome(out)
    assert out.consumed == crossing_prefix([5000] * 100)


NOT_ONE_DECIMAL: dict[str, list[str | bytes]] = {
    "two-headers-both-over": ["131073", "131073"],
    "two-headers-over-and-small": ["131073", "10"],
    "plus-sign": ["+131073"],
    "trailing-letter": ["131073x"],
    "hex": ["0x20001"],
    "exponent": ["1.3e5"],
    "fraction": ["131073.0"],
    "underscore": ["131_073"],
    "arabic-indic-digits": ["\u0661\u0663\u0661\u0660\u0667\u0663".encode()],
    "fullwidth-digits": ["\uff11\uff13\uff11\uff10\uff17\uff13".encode()],
    "inner-space": ["131 073"],
    "empty": [""],
}


@pytest.mark.parametrize("values", list(NOT_ONE_DECIMAL.values()), ids=list(NOT_ONE_DECIMAL))
def test_a_content_length_that_is_not_one_ascii_decimal_makes_the_server_count_a_small_body(
    web_app: WebApi, values: list[str | bytes]
) -> None:
    out = send(web_app, content_length=values, body=[b"0123456789"])
    assert_passed_on(out, 10)


@pytest.mark.parametrize("values", list(NOT_ONE_DECIMAL.values()), ids=list(NOT_ONE_DECIMAL))
def test_a_content_length_that_is_not_one_ascii_decimal_makes_the_server_count_a_large_body(
    web_app: WebApi, values: list[str | bytes]
) -> None:
    out = send(web_app, content_length=values, body=endless(7000))
    assert_too_large_outcome(out)
    assert out.consumed == crossing_prefix([7000] * 100)


# ---------------------------------------------------------------- 성질


@st.composite
def split_bodies(draw: st.DrawFn) -> tuple[int, list[int]]:
    n = draw(
        st.one_of(
            st.integers(LIMIT - 300, LIMIT + 300),
            st.integers(0, 2 * LIMIT),
            st.sampled_from([0, 1, LIMIT, LIMIT + 1]),
        )
    )
    cuts = draw(st.lists(st.integers(0, n), max_size=12))
    return n, cuts


@settings(
    max_examples=80,
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)
@given(case=split_bodies(), with_length=st.booleans())
def test_whether_a_body_is_413_depends_only_on_its_byte_count_not_on_how_it_is_split(
    web_app: WebApi, case: tuple[int, list[int]], with_length: bool
) -> None:
    n, cuts = case
    pieces = split_at(b"b" * n, cuts)
    out = send(
        web_app,
        content_length=[str(n)] if with_length else None,
        body=pieces,
    )
    if n <= LIMIT:
        assert_passed_on(out, n)
    else:
        assert_too_large_outcome(out)
        if with_length:
            assert out.body_messages == 0
        else:
            assert out.consumed == crossing_prefix(len(p) for p in pieces)


# ---------------------------------------------------------------- 상한보다 먼저 응답하는 요청


def test_a_cors_preflight_with_a_large_body_is_answered_without_reading_it(
    web_app: WebApi,
) -> None:
    preflight = [
        ("origin", ORIGIN),
        ("access-control-request-method", "POST"),
        ("access-control-request-headers", "authorization, content-type, x-client"),
    ]
    for length in (["200000"], None):
        out = send(
            web_app,
            method="OPTIONS",
            path="/seasons",
            content_length=length,
            body=endless(),
            headers=preflight,
        )
        assert out.status == 200, (length, out.status, out.body[:300])
        assert out.header_list("access-control-allow-origin") == [ORIGIN], out.headers
        assert out.body_messages == 0, f"사전 요청의 본문을 읽었다: {out.consumed}바이트"


def test_without_the_origin_secret_a_large_body_is_404_and_is_not_read(
    logs_app_factory: LogsAppFactory,
) -> None:
    secret = new_secret()
    app: WebApi = logs_app_factory(origin_secret=secret)
    for headers in ([], [(SECRET_HEADER, secret + "x")]):
        for length in (["200000"], None):
            out = send(app, content_length=length, body=endless(), headers=headers)
            assert out.status == 404, (headers, length, out.status, out.body[:300])
            assert out.json() == NOT_FOUND
            assert out.body_messages == 0, f"막은 요청의 본문을 읽었다: {out.consumed}바이트"


def test_with_the_origin_secret_a_large_body_is_413(logs_app_factory: LogsAppFactory) -> None:
    secret = new_secret()
    app: WebApi = logs_app_factory(origin_secret=secret)
    out = send(app, content_length=["200000"], body=endless(), headers=[(SECRET_HEADER, secret)])
    assert_too_large_outcome(out)
    assert out.body_messages == 0
    out = send(app, content_length=None, body=endless(4096), headers=[(SECRET_HEADER, secret)])
    assert_too_large_outcome(out)
    assert out.consumed == crossing_prefix([4096] * 100)


# ---------------------------------------------------------------- POST /client-reports


@pytest.mark.parametrize(
    "length", [["1000000000"], ["200000"], None], ids=["huge-length", "over-length", "chunked"]
)
def test_post_client_reports_with_a_body_over_131072_bytes_is_still_204(
    web_app: WebApi, length: list[str] | None
) -> None:
    out = send(
        web_app,
        path="/client-reports",
        content_length=length,
        body=endless(8192),
        headers=[("content-type", "text/plain;charset=UTF-8"), ("x-forwarded-for", "198.51.100.7")],
    )
    assert out.status == 204, (out.status, out.body[:300])
    assert out.body == b""
