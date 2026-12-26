"""계약: `contracts/seasons.md` "공개 이름(#293)": `app.features.seasons`가 내보내는 순수 함수
`season_stage(reveal_at, now, *, roster_fixed_at, past_season_interval)`과
`is_past_season(reveal_at, now, *, interval=14일)`.

- 공개가 아니면 `"before_reveal"`, 공개이고 전환 시각 전이면 `"revealed"`, 전환 시각부터 `"past"`.
- 고정된 시즌(`roster_fixed_at` 있음)은 공개일 전에도 공개다.
- 닫힌 시즌인지는 인자에 없다(단계를 바꾸지 않는다). HTTP로는 `test_season_stage_shapes.py`가 본다.
"""

from __future__ import annotations

import importlib
import inspect
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from hypothesis import given
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import KST
from tests.acceptance.support_zones import DAY, US

REVEAL = datetime(2026, 12, 25, 19, 0, tzinfo=KST)
MAX_US = 90 * 86_400 * 10**6

reveals = st.datetimes(
    min_value=datetime(2001, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    max_value=datetime(2098, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    timezones=st.sampled_from([UTC, KST, timezone(timedelta(hours=-5, minutes=-30))]),
)
intervals = st.integers(86_400 * 10**6, MAX_US).map(lambda us: timedelta(microseconds=us))


def seasons() -> Any:
    return importlib.import_module("app.features.seasons")


def stage(
    now: datetime, *, fixed: datetime | None = None, interval: timedelta = 14 * DAY
) -> object:
    return seasons().season_stage(REVEAL, now, roster_fixed_at=fixed, past_season_interval=interval)


@pytest.mark.parametrize(
    "interval", [DAY, 14 * DAY, 30 * DAY, 90 * DAY], ids=lambda i: f"{i.days}d"
)
def test_stage_changes_exactly_at_reveal_and_at_reveal_plus_the_interval(
    interval: timedelta,
) -> None:
    past = REVEAL + interval
    got = [stage(t, interval=interval) for t in (REVEAL - US, REVEAL, past - US, past, past + US)]
    assert got == ["before_reveal", "revealed", "revealed", "past", "past"]


@pytest.mark.parametrize("fixed", [REVEAL - DAY, REVEAL + DAY], ids=["earlier", "later"])
def test_a_roster_fixed_season_is_revealed_before_the_reveal_time_and_past_on_time(
    fixed: datetime,
) -> None:
    past = REVEAL + 14 * DAY
    got = [stage(t, fixed=fixed) for t in (REVEAL - 30 * DAY, REVEAL - US, REVEAL, past - US, past)]
    assert got == ["revealed", "revealed", "revealed", "revealed", "past"]


@given(
    reveal=reveals,
    interval=intervals,
    delta_us=st.one_of(st.integers(-MAX_US, 2 * MAX_US), st.sampled_from([-1, 0, 1])),
    from_past=st.booleans(),
    fixed=st.booleans(),
)
def test_stage_agrees_with_the_reveal_and_past_rules_at_any_time(
    reveal: datetime, interval: timedelta, delta_us: int, from_past: bool, fixed: bool
) -> None:
    base = reveal + interval if from_past else reveal
    # 같은 순간이면 오프셋이 달라도 같다.
    now = (base + timedelta(microseconds=delta_us)).astimezone(KST)
    fixed_at = reveal if fixed else None
    got = seasons().season_stage(
        reveal, now, roster_fixed_at=fixed_at, past_season_interval=interval
    )
    if now >= reveal + interval:
        want = "past"
    elif fixed or now >= reveal:
        want = "revealed"
    else:
        want = "before_reveal"
    assert got == want
    assert (got == "past") is seasons().is_past_season(reveal, now, interval=interval)


def test_is_past_season_is_exported_with_a_14_day_default_interval() -> None:
    fn = seasons().is_past_season
    assert fn(REVEAL, REVEAL + 14 * DAY) is True
    assert fn(REVEAL, REVEAL + 14 * DAY - US) is False
    assert inspect.signature(fn).parameters["interval"].kind is inspect.Parameter.KEYWORD_ONLY


def test_season_stage_takes_exactly_the_contract_arguments_and_nothing_about_closing() -> None:
    fn = seasons().season_stage
    assert not inspect.iscoroutinefunction(fn)
    params = inspect.signature(fn).parameters
    assert set(params) == {"reveal_at", "now", "roster_fixed_at", "past_season_interval"}
    for name in ("roster_fixed_at", "past_season_interval"):
        assert params[name].kind is inspect.Parameter.KEYWORD_ONLY, name
        assert params[name].default is inspect.Parameter.empty, name
