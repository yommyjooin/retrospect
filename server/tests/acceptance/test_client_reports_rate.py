"""계약: `contracts/client-reports.md` "상한"(횟수), "IP 키", "경계와 오류".

- 같은 IP 키에서 `clock()` 기준 `(now - 60초, now]` 안에 이미 30번 받은 요청이 있으면 그 요청을 전부
  버린다(`rate_limited`). 30번째 → 받음, 31번째 → 버림. 첫 요청에서 정확히 60초 뒤 → 받음.
- 모든 요청을 센다(형식이 틀린 요청 포함). `rate_limited`로 버린 요청은 세지 않는다.
- IP 키: `X-Forwarded-For`의 첫 값(헤더 줄이 여럿이면 첫 줄, 쉼표 앞 첫 조각의 앞뒤 공백을 지움).
  읽지 못하면(포트·괄호) 연결 주소. IPv4는 그대로, IPv6는 앞 64비트, `::ffff:a.b.c.d`는 그 IPv4.
- 연결 호스트가 IP 모양이 아니면(TestClient `"testclient"`) 그 문자열이 키다(C-80h). 로그에 없다.
- 같은 앱 안에서는 하나의 창. 같은 앱에 같은 IP 키로 요청이 동시에 여러 개 와도 받는 수는 창마다
  30을 넘지 않는다("성능과 동시성").
"""

from __future__ import annotations

import asyncio
import json
from datetime import timedelta

import httpx
import pytest

# isort: split
from tests.acceptance.support_client_reports import (
    CONNECTION_IP,
    PATH,
    TEXT_PLAIN,
    ReportsApp,
    ReportsFactory,
    asgi_post,
    assert_204,
    client_lines,
    page_view,
    report,
)
from tests.acceptance.support_lines import capture_lines
from tests.acceptance.support_web import ORIGIN

ONE = report(page_view())
SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)


def fill(app: ReportsApp, ip: object, n: int = 30, **kw: object) -> None:
    """`ip`로 `n`번 보낸다(모두 204)."""
    for _ in range(n):
        assert_204(app.post(ONE, ip=ip, **kw))  # type: ignore[arg-type]


def taken(app: ReportsApp, ip: object, **kw: object) -> bool:
    """`ip`로 한 번 보내 받았는지(page_view 줄이 남았는지)."""
    with capture_lines() as cap:
        assert_204(app.post(ONE, ip=ip, **kw))  # type: ignore[arg-type]
    n = len(client_lines(cap, "page_view"))
    assert n in (0, 1)
    return n == 1


def test_the_30th_request_in_the_window_is_taken_and_the_31st_is_dropped(
    reports: ReportsApp,
) -> None:
    ip = "203.0.113.7"
    with capture_lines() as cap:
        fill(reports, ip, 30)
    assert len(client_lines(cap, "page_view")) == 30
    assert not taken(reports, ip)


def test_requests_spread_inside_the_window_count_together(reports: ReportsApp) -> None:
    ip = "203.0.113.8"
    for _ in range(30):
        fill(reports, ip, 1)
        reports.clock.set(reports.clock.now + SEC)  # 30초에 걸쳐
    assert not taken(reports, ip)


def test_a_request_exactly_60_seconds_after_the_first_is_outside_the_window(
    reports: ReportsApp,
) -> None:
    ip = "203.0.113.9"
    t0 = reports.clock.now
    fill(reports, ip, 30)
    reports.clock.set(t0 + 60 * SEC - US)
    assert not taken(reports, ip)  # 1마이크로초 전: 30번이 모두 창 안
    reports.clock.set(t0 + 60 * SEC)
    assert taken(reports, ip)  # (now-60초, now]: t0은 창 밖


def test_only_the_requests_that_left_the_window_free_up_room(reports: ReportsApp) -> None:
    ip = "203.0.113.10"
    t0 = reports.clock.now
    fill(reports, ip, 10)
    reports.clock.set(t0 + 30 * SEC)
    fill(reports, ip, 20)
    reports.clock.set(t0 + 60 * SEC)
    assert taken(reports, ip)  # 처음 10번이 빠졌다: 20 + 1
    fill(reports, ip, 9)  # 30번
    assert not taken(reports, ip)


def test_dropped_by_rate_requests_are_not_counted(reports: ReportsApp) -> None:
    ip = "203.0.113.11"
    t0 = reports.clock.now
    fill(reports, ip, 30)
    reports.clock.set(t0 + 59 * SEC)
    for _ in range(30):
        assert not taken(reports, ip)  # 모두 rate_limited, 세지 않는다
    reports.clock.set(t0 + 60 * SEC)
    assert taken(reports, ip)


def test_malformed_and_oversized_requests_are_counted(reports: ReportsApp) -> None:
    ip = "203.0.113.12"
    for _ in range(15):
        assert_204(reports.post(raw=b"{", ip=ip))
    for _ in range(15):
        assert_204(reports.post(raw=b"{" + b" " * 16384 + b"}", ip=ip))
    assert not taken(reports, ip)


def test_a_rate_limited_request_drops_all_of_its_items(reports: ReportsApp) -> None:
    ip = "203.0.113.13"
    fill(reports, ip, 30)
    with capture_lines() as cap:
        assert_204(reports.post(report(page_view(), page_view("/"), page_view()), ip=ip))
    assert client_lines(cap) == []


def test_concurrent_requests_from_one_key_take_at_most_30_in_the_window(
    reports: ReportsApp,
) -> None:
    # 같은 앱(lifespan은 테스트 클라이언트가 이미 열었다)에 한 이벤트 루프에서 80개를 동시에 보낸다.
    ip = "203.0.113.14"
    body = json.dumps(ONE).encode()
    headers = {"X-Forwarded-For": ip, "Content-Type": TEXT_PLAIN, "Origin": ORIGIN}

    async def burst() -> list[httpx.Response]:
        transport = httpx.ASGITransport(app=reports.app, client=(CONNECTION_IP, 50001))
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as c:
            return await asyncio.gather(
                *(c.post(PATH, content=body, headers=headers) for _ in range(80))
            )

    with capture_lines() as cap:
        responses = asyncio.run(burst())
    for r in responses:
        assert_204(r)
    assert len(client_lines(cap, "page_view")) == 30
    assert not taken(reports, ip)


# ---------------------------------------------------------------- IP 키


@pytest.mark.parametrize(
    ("first", "second", "same"),
    [
        ("203.0.113.7, 198.51.100.1", "203.0.113.7", True),
        ("203.0.113.7,198.51.100.1", "203.0.113.7, 192.0.2.99", True),
        ("  203.0.113.7  , 198.51.100.1", "203.0.113.7", True),
        ("198.51.100.1, 203.0.113.7", "203.0.113.7", False),
        ("2001:db8:1:2::1", "2001:db8:1:2::ffff", True),
        ("2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff", True),
        ("2001:db8:1:2::1", "2001:db8:1:3::1", False),
        ("2001:db8:1:2::1", "2001:db8:0:2::1", False),
        ("::ffff:203.0.113.7", "203.0.113.7", True),
        ("203.0.113.7", "203.0.113.8", False),
    ],
    ids=[
        "xff_first_of_two",
        "xff_spacing",
        "xff_trimmed",
        "xff_last_value_is_not_the_key",
        "v6_same_64",
        "v6_same_64_full",
        "v6_next_64",
        "v6_other_upper_bits",
        "v4_mapped_v6",
        "v4_neighbor",
    ],
)
def test_ip_keys(reports: ReportsApp, first: str, second: str, same: bool) -> None:
    fill(reports, first, 30)
    assert taken(reports, second) is not same
    assert not taken(reports, first)


def test_only_the_first_x_forwarded_for_header_line_is_used(reports: ReportsApp) -> None:
    a, b = "203.0.113.20", "203.0.113.21"
    for _ in range(30):
        assert_204(
            reports.post(ONE, ip=None, headers=[("X-Forwarded-For", a), ("X-Forwarded-For", b)])
        )
    assert not taken(reports, a)
    assert taken(reports, b)


@pytest.mark.parametrize(
    "unreadable",
    ["203.0.113.7:8080", "[2001:db8::1]", "[2001:db8::1]:443", "not-an-ip", ""],
    ids=["v4_port", "v6_brackets", "v6_brackets_port", "word", "empty"],
)
def test_an_unreadable_first_value_falls_back_to_the_connection_address(
    reports: ReportsApp, unreadable: str
) -> None:
    fill(reports, None, 30)  # 헤더 없음 → 연결 주소 CONNECTION_IP
    assert not taken(reports, f"{unreadable}, 198.51.100.1")
    assert not taken(reports, CONNECTION_IP)
    assert taken(reports, "198.51.100.1")  # 뒤 값으로 넘어가지 않았다(그 키는 비어 있다)


def test_without_the_header_the_connection_address_is_the_key(reports: ReportsApp) -> None:
    fill(reports, CONNECTION_IP, 30)
    assert not taken(reports, None)


def test_different_keys_have_separate_windows(reports: ReportsApp) -> None:
    fill(reports, "203.0.113.30", 30)
    assert taken(reports, "203.0.113.31")
    assert taken(reports, "2001:db8:9:9::1")
    assert taken(reports, None)


def test_a_connection_host_that_is_not_an_ip_is_itself_the_key(
    reports_factory: ReportsFactory,
) -> None:
    app = reports_factory(client_host="testclient")
    body = json.dumps(ONE).encode()

    def taken_from(host: str) -> bool:
        with capture_lines() as cap:
            assert asyncio.run(asgi_post(app.app, body, client_host=host)) == 204
        return len(client_lines(cap, "page_view")) == 1

    with capture_lines() as cap:
        for _ in range(30):
            assert_204(app.post(ONE, ip=None, user_agent=None))
        assert not taken(app, None, user_agent=None)  # 같은 호스트는 한 창
        assert taken_from("otherhost")  # 다른 호스트 문자열은 다른 키
        assert taken_from("unknown")  # 호스트 문자열과 "없음"의 키를 섞지 않는다
        assert taken(app, "203.0.113.50", user_agent=None)  # 헤더의 IP는 다른 키
        assert not taken_from("testclient")
        texts = [t for ln in cap.lines() for t in (ln.text, ln.message)]
    for text in texts:
        assert "testclient" not in text and "otherhost" not in text, text
