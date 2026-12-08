"""계약: `contracts/client-reports.md` "버린 수 (`log_kind: "report_drop"`)".

- 이유별로 센다: 요청 단위(`rate_limited`, `too_large`, `too_many_items`, `malformed`)는
  요청 하나를 1, 항목 단위(`invalid_item`, `extension`)는 항목 하나를 1.
- 분: `clock()`의 UTC 시각에서 초 이하를 버린 값. 보고 요청이 올 때 그 분이 세고 있는 분과
  다르고 합이 1 이상이면 먼저 지난 분의 줄 하나를 남기고 0으로 되돌린다. 합이 0이면 줄이 없다.
  앱이 끝날 때(lifespan 종료) 남은 수가 있으면 한 줄. 한 분에 앱마다 줄은 많아야 하나.
- 줄: `INFO`, `message` `"report_drop"`, `minute`(RFC 3339 UTC), `dropped`(합), `reasons`(여섯 키).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

# isort: split
from tests.acceptance.support_client_reports import (
    ReportsApp,
    ReportsFactory,
    SwitchClock,
    assert_204,
    drop_lines,
    error_item,
    page_view,
    parse_minute,
    reasons,
    report,
)
from tests.acceptance.support_lines import capture_lines

T0 = datetime(2031, 3, 14, 1, 0, 10, tzinfo=UTC)
MINUTE0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
US = timedelta(microseconds=1)
ONE = report(page_view())


def app_at(factory: ReportsFactory, when: datetime) -> ReportsApp:
    return factory(app_clock=SwitchClock(when))


def test_every_reason_is_counted_and_logged_once_when_the_next_minute_starts(
    reports_factory: ReportsFactory,
) -> None:
    app = app_at(reports_factory, T0)
    ip = "203.0.113.70"
    with capture_lines() as cap:
        assert_204(app.post(raw=b"{"))  # malformed
        assert_204(app.post(report()))  # malformed(빈 items)
        assert_204(app.post(raw=b"{" + b" " * 16384 + b"}"))  # too_large
        assert_204(app.post(report(*[page_view()] * 21)))  # too_many_items
        mixed = report(
            page_view(),
            {"type": "nope"},
            5,
            error_item(stack="chrome-extension://abc/x.js"),
            error_item(message="moz-extension://y"),
        )
        assert_204(app.post(mixed))  # invalid_item 2, extension 2
        for _ in range(32):
            assert_204(app.post(ONE, ip=ip))  # 30 받음, rate_limited 2
        assert drop_lines(cap) == []  # 같은 분에는 아직 없다
        app.clock.set(MINUTE0 + timedelta(minutes=1))
        assert_204(app.post(ONE))
        lines = drop_lines(cap)
    assert len(lines) == 1, lines
    line = lines[0]
    assert parse_minute(line["minute"]) == MINUTE0
    assert line["reasons"] == reasons(
        rate_limited=2, too_large=1, too_many_items=1, malformed=2, invalid_item=2, extension=2
    )
    assert line["dropped"] == 10


def test_the_drop_line_comes_before_the_lines_of_the_request_that_starts_a_new_minute(
    reports_factory: ReportsFactory,
) -> None:
    app = app_at(reports_factory, T0)
    with capture_lines() as cap:
        assert_204(app.post(raw=b"{"))
        app.clock.set(MINUTE0 + timedelta(minutes=1))
        assert_204(app.post(ONE))
        kinds = [ln.kind for ln in cap.lines() if ln.kind in ("report_drop", "page_view")]
    assert kinds == ["report_drop", "page_view"]


def test_one_microsecond_before_the_next_minute_is_still_the_same_minute(
    reports_factory: ReportsFactory,
) -> None:
    app = app_at(reports_factory, MINUTE0)
    with capture_lines() as cap:
        assert_204(app.post(raw=b"{"))
        app.clock.set(MINUTE0 + timedelta(minutes=1) - US)
        assert_204(app.post(raw=b"["))
        assert drop_lines(cap) == []
        app.clock.set(MINUTE0 + timedelta(minutes=1))
        assert_204(app.post(ONE))
        lines = drop_lines(cap)
    assert len(lines) == 1
    assert parse_minute(lines[0]["minute"]) == MINUTE0
    assert lines[0]["reasons"] == reasons(malformed=2)


def test_a_minute_without_drops_leaves_no_line(reports_factory: ReportsFactory) -> None:
    app = app_at(reports_factory, T0)
    with capture_lines() as cap:
        for m in range(4):
            app.clock.set(T0 + timedelta(minutes=m))
            assert_204(app.post(ONE))
        app.close()
    assert drop_lines(cap) == []


def test_at_most_one_line_per_minute_and_counts_restart_from_zero(
    reports_factory: ReportsFactory,
) -> None:
    app = app_at(reports_factory, T0)
    with capture_lines() as cap:
        assert_204(app.post(raw=b"{"))
        app.clock.set(T0 + timedelta(minutes=1))
        assert_204(app.post(raw=b"{" + b" " * 16384 + b"}"))  # 01:00 줄, 01:01 too_large 1
        assert_204(app.post(ONE))
        assert_204(app.post(raw=b"{"))  # 01:01 malformed 1
        assert len(drop_lines(cap)) == 1
        app.clock.set(T0 + timedelta(minutes=2))
        assert_204(app.post(ONE))
        lines = drop_lines(cap)
    assert [parse_minute(d["minute"]) for d in lines] == [
        MINUTE0,
        MINUTE0 + timedelta(minutes=1),
    ]
    assert lines[0]["reasons"] == reasons(malformed=1)
    assert lines[1]["reasons"] == reasons(too_large=1, malformed=1)
    assert lines[1]["dropped"] == 2


def test_a_dropped_request_in_a_new_minute_also_flushes_the_last_minute(
    reports_factory: ReportsFactory,
) -> None:
    app = app_at(reports_factory, T0)
    with capture_lines() as cap:
        assert_204(app.post(report({"type": "x"})))  # invalid_item 1
        app.clock.set(T0 + timedelta(minutes=5))
        assert_204(app.post(raw=b"nope"))
        lines = drop_lines(cap)
    assert len(lines) == 1
    assert parse_minute(lines[0]["minute"]) == MINUTE0
    assert lines[0]["reasons"] == reasons(invalid_item=1)


def test_remaining_counts_are_logged_once_when_the_app_shuts_down(
    reports_factory: ReportsFactory,
) -> None:
    app = app_at(reports_factory, T0)
    with capture_lines() as cap:
        assert_204(app.post(raw=b"{"))
        assert_204(app.post(report(error_item(stack="safari-web-extension://x/y.js"))))
        assert drop_lines(cap) == []
        app.close()
        app.close()
        lines = drop_lines(cap)
    assert len(lines) == 1
    assert parse_minute(lines[0]["minute"]) == MINUTE0
    assert lines[0]["reasons"] == reasons(malformed=1, extension=1)


def test_the_minute_is_taken_from_the_injected_clock_in_utc(
    reports_factory: ReportsFactory,
) -> None:
    from datetime import timezone

    kst = timezone(timedelta(hours=9))
    start = datetime(2031, 3, 14, 10, 0, 59, 999999, tzinfo=kst)  # = 01:00:59.999999 UTC
    app = app_at(reports_factory, start)
    with capture_lines() as cap:
        assert_204(app.post(raw=b"{"))
        app.close()
        lines = drop_lines(cap)
    assert len(lines) == 1
    assert parse_minute(lines[0]["minute"]) == MINUTE0
    assert str(lines[0]["minute"]).startswith("2031-03-14T01:00:00")
