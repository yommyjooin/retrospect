"""계약: `docs/architecture/contracts/seasons.md` "지난 시즌 전환 간격 (#330)"이 다른 곳에 주는
효과.

- `past_season_at` = `reveal_at` + 전환 간격. `SeasonDetail.past_season_at`, `GET /seasons`의
  `stage`(`OwnedSeasonItem`·`JoinedSeasonItem` 모두), 지난 시즌 판정(이름 고치기·닫기·다시
  보이기의 `season_past`)이 모두 이 값 하나를 따른다.
- 공개일 바꾸기는 간격을 바꾸지 않는다: 새 `past_season_at` = 새 `reveal_at` + 같은 간격.
- 닫힌 시즌도 정한 시각에 지난 시즌이 된다.
- 동시성: 전환 시각 바꾸기와 공개일 바꾸기가 같은 시즌에 동시에 와도 응답은 200·400·409뿐이고,
  끝난 뒤 간격은 1-90일. 둘 다 200이면 간격은 전환 시각 요청이 잠근 뒤 본 `reveal_at`과 보낸
  시각의 차이다.
- `app.features.seasons.rules`: `past_season_at(reveal_at, interval=14일)`,
  `is_past_season(reveal_at, now, *, interval=14일)`.
"""

from __future__ import annotations

import importlib
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta, timezone
from functools import partial
from typing import Any

import httpx
import pytest
from hypothesis import given
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import KST, FakeClock, instant, run_concurrently
from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_season_manage import (
    MW,
    Manage,
    assert_error,
    detail_of,
    make_mw,
    season_row,
)
from tests.acceptance.support_zones import (
    DAY,
    US,
    clock_to,
    expect_interval,
    past_ok,
    put_past,
)


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def set_interval(aapi: AnswerApi, w: MW, interval: timedelta) -> dict[str, Any]:
    sent = w.reveal_at + interval
    return past_ok(put_past(aapi, w.owner.token, w.id, sent), w.reveal_at, sent)


def at(aapi: AnswerApi, clock: FakeClock, when: datetime, *people: Person) -> None:
    clock_to(aapi, clock, when, *people)


def owner_stage(aapi: AnswerApi, w: MW) -> str:
    items = [s for s in aapi.seasons_all(w.owner.token) if s.get("id") == w.id]
    assert len(items) == 1, items
    return str(items[0]["stage"])


def joined_stage(aapi: AnswerApi, p: Person, w: MW) -> str:
    items = [s for s in aapi.seasons_all(p.token) if s["invite_code"] == w.code]
    assert len(items) == 1, items
    assert items[0]["is_owner"] is False
    return str(items[0]["stage"])


# ---------------------------------------------------------------- past_season_at·stage


def test_after_setting_30_days_the_detail_and_list_show_reveal_plus_30_days(
    aapi: AnswerApi, w: MW
) -> None:
    set_interval(aapi, w, 30 * DAY)
    assert instant(detail_of(aapi, w)["past_season_at"]) == w.reveal_at + 30 * DAY
    [item] = [s for s in aapi.seasons_all(w.owner.token) if s.get("id") == w.id]
    assert instant(item["past_season_at"]) == w.reveal_at + 30 * DAY


def test_stage_is_revealed_until_reveal_plus_interval_and_past_from_it(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    guest = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    aapi.answer(guest, w.code, w.q(0), "손님 답")
    set_interval(aapi, w, 30 * DAY)
    at(aapi, clock, w.reveal_at + 14 * DAY, w.owner, guest)
    assert (owner_stage(aapi, w), joined_stage(aapi, guest, w)) == ("revealed", "revealed")
    at(aapi, clock, w.reveal_at + 30 * DAY - US, w.owner, guest)
    assert (owner_stage(aapi, w), joined_stage(aapi, guest, w)) == ("revealed", "revealed")
    at(aapi, clock, w.reveal_at + 30 * DAY, w.owner, guest)
    assert (owner_stage(aapi, w), joined_stage(aapi, guest, w)) == ("past", "past")


def test_a_short_interval_makes_the_season_past_before_14_days(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    set_interval(aapi, w, 2 * DAY)
    at(aapi, clock, w.reveal_at + 2 * DAY - US, w.owner)
    assert owner_stage(aapi, w) == "revealed"
    at(aapi, clock, w.reveal_at + 2 * DAY, w.owner)
    assert owner_stage(aapi, w) == "past"


def test_an_unchanged_season_still_turns_past_at_14_days(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    at(aapi, clock, w.reveal_at + 14 * DAY - US, w.owner)
    assert owner_stage(aapi, w) == "revealed"
    at(aapi, clock, w.reveal_at + 14 * DAY, w.owner)
    assert owner_stage(aapi, w) == "past"


# ---------------------------------------------------------------- 지난 시즌 판정을 쓰는 다른 요청


def test_rename_follows_the_interval(m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW) -> None:
    set_interval(aapi, w, 20 * DAY)
    at(aapi, clock, w.reveal_at + 20 * DAY - US, w.owner)
    assert m.rename(w.owner.token, w.id, {"title": "직전"}).status_code == 200
    at(aapi, clock, w.reveal_at + 20 * DAY, w.owner)
    assert_error(m.rename(w.owner.token, w.id, {"title": "넘어감"}), 409, "season_past")


def test_close_follows_the_interval(m: Manage, aapi: AnswerApi, clock: FakeClock) -> None:
    w1, w2 = make_mw(aapi), make_mw(aapi)
    for x in (w1, w2):
        set_interval(aapi, x, 20 * DAY)
    at(aapi, clock, w1.reveal_at + 20 * DAY - US, w1.owner, w2.owner)
    assert m.close(w1.owner.token, w1.id).status_code == 200
    at(aapi, clock, w2.reveal_at + 20 * DAY, w1.owner, w2.owner)
    assert_error(m.close(w2.owner.token, w2.id), 409, "season_past")


def test_unarchive_follows_the_interval(m: Manage, aapi: AnswerApi, clock: FakeClock) -> None:
    w1, w2 = make_mw(aapi), make_mw(aapi)
    for x in (w1, w2):
        set_interval(aapi, x, 20 * DAY)
        assert m.archive(x.owner.token, x.id, x.q(1)).status_code == 200
    at(aapi, clock, w1.reveal_at + 20 * DAY - US, w1.owner, w2.owner)
    assert m.unarchive(w1.owner.token, w1.id, w1.q(1)).status_code == 200
    at(aapi, clock, w2.reveal_at + 20 * DAY, w1.owner, w2.owner)
    assert_error(m.unarchive(w2.owner.token, w2.id, w2.q(1)), 409, "season_past")


def test_a_longer_interval_keeps_rename_close_and_unarchive_open_after_14_days(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    set_interval(aapi, w, 60 * DAY)
    assert m.archive(w.owner.token, w.id, w.q(1)).status_code == 200
    at(aapi, clock, w.reveal_at + 14 * DAY, w.owner)
    assert m.rename(w.owner.token, w.id, {"title": "아직"}).status_code == 200
    assert m.unarchive(w.owner.token, w.id, w.q(1)).status_code == 200
    assert m.close(w.owner.token, w.id).status_code == 200


def test_a_closed_season_becomes_past_at_the_time_its_owner_set(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    assert m.close(w.owner.token, w.id).status_code == 200
    set_interval(aapi, w, 20 * DAY)
    at(aapi, clock, w.reveal_at + 20 * DAY - US, w.owner)
    assert owner_stage(aapi, w) == "revealed"
    at(aapi, clock, w.reveal_at + 20 * DAY, w.owner)
    assert owner_stage(aapi, w) == "past"
    assert_error(m.close(w.owner.token, w.id), 409, "season_past")


# ---------------------------------------------------------------- 공개일 바꾸기와 간격


async def test_changing_reveal_at_keeps_the_interval_so_past_season_at_moves_with_it(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    set_interval(aapi, w, 30 * DAY)
    new_reveal = aapi.clock() + timedelta(days=7, microseconds=5)
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
    assert r.status_code == 200, r.text
    assert instant(r.json()["season"]["past_season_at"]) == new_reveal + 30 * DAY
    assert instant(detail_of(aapi, w)["past_season_at"]) == new_reveal + 30 * DAY
    row = await season_row(auth_db, w.id)
    assert row["past_season_interval"] == 30 * DAY


def test_a_season_whose_interval_was_never_changed_gets_new_reveal_plus_14_days(
    aapi: AnswerApi, w: MW
) -> None:
    new_reveal = aapi.clock() + timedelta(days=7)
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
    assert r.status_code == 200, r.text
    assert instant(r.json()["season"]["past_season_at"]) == new_reveal + 14 * DAY


def test_after_changing_reveal_at_the_range_for_past_season_at_uses_the_new_reveal_at(
    aapi: AnswerApi, w: MW
) -> None:
    new_reveal = w.reveal_at + timedelta(days=10)
    assert (
        aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()}).status_code
        == 200
    )
    r = put_past(aapi, w.owner.token, w.id, new_reveal + DAY - US)
    assert_error(r, 400, "invalid_past_season_at")
    past_ok(put_past(aapi, w.owner.token, w.id, new_reveal + DAY), new_reveal, new_reveal + DAY)


def test_after_changing_reveal_at_the_stage_uses_new_reveal_plus_the_same_interval(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    set_interval(aapi, w, 5 * DAY)
    new_reveal = w.reveal_at + timedelta(days=3)
    assert (
        aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()}).status_code
        == 200
    )
    at(aapi, clock, new_reveal + 5 * DAY - US, w.owner)
    assert owner_stage(aapi, w) == "revealed"
    at(aapi, clock, new_reveal + 5 * DAY, w.owner)
    assert owner_stage(aapi, w) == "past"


# ---------------------------------------------------------------- 동시성


async def test_concurrent_past_season_at_and_reveal_at_changes_keep_the_interval_in_range(
    aapi: AnswerApi, auth_db: Any
) -> None:
    for trial in range(4):
        w = make_mw(aapi)
        r0 = w.reveal_at
        r1 = r0 + timedelta(days=50 + trial)
        sent = r0 + timedelta(days=60)  # r0 기준 60일, r1 기준 10일 - 둘 다 범위 안
        calls: list[Callable[[], httpx.Response]] = [
            partial(put_past, aapi, w.owner.token, w.id, sent),
            partial(aapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": r1.isoformat()}),
        ]
        past_r, reveal_r = run_concurrently(calls)
        assert past_r.status_code in (200, 400, 409), past_r.text
        assert reveal_r.status_code in (200, 400, 409), reveal_r.text
        row = await season_row(auth_db, w.id)
        interval = row["past_season_interval"]
        assert timedelta(days=1) <= interval <= timedelta(days=90), interval
        if past_r.status_code == 200 and reveal_r.status_code == 200:
            assert interval in (sent - r0, sent - r1), interval
            seen_reveal = instant(past_r.json()["season"]["reveal_at"])
            assert interval == sent - seen_reveal
        expect_interval(w.id, interval)
        detail_of(aapi, w)


# ---------------------------------------------------------------- 순수 함수


def rules() -> Any:
    return importlib.import_module("app.features.seasons.rules")


aware = st.datetimes(
    min_value=datetime(2001, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    max_value=datetime(2098, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    timezones=st.sampled_from([UTC, KST, timezone(timedelta(hours=-5, minutes=-30))]),
)
intervals = st.integers(min_value=86_400 * 10**6, max_value=90 * 86_400 * 10**6).map(
    lambda us: timedelta(microseconds=us)
)


def test_past_season_at_without_an_interval_is_still_reveal_plus_14_days() -> None:
    reveal = datetime(2026, 12, 25, 19, 0, tzinfo=KST)
    assert rules().past_season_at(reveal) == reveal + timedelta(days=14)
    assert rules().is_past_season(reveal, reveal + timedelta(days=14)) is True
    assert rules().is_past_season(reveal, reveal + timedelta(days=14) - US) is False


@given(reveal=aware, interval=intervals)
def test_past_season_at_is_reveal_plus_the_interval(reveal: datetime, interval: timedelta) -> None:
    assert rules().past_season_at(reveal, interval) == reveal + interval
    assert rules().past_season_at(reveal, interval=interval) == reveal + interval


@given(reveal=aware, interval=intervals, delta_us=st.integers(-(10**12), 10**12))
def test_is_past_season_is_exactly_now_at_or_after_reveal_plus_the_interval(
    reveal: datetime, interval: timedelta, delta_us: int
) -> None:
    now = (reveal + interval + timedelta(microseconds=delta_us)).astimezone(KST)
    assert rules().is_past_season(reveal, now, interval=interval) is (delta_us >= 0)


@given(reveal=aware, interval=intervals, now=aware)
def test_a_past_season_with_any_allowed_interval_is_always_revealed(
    reveal: datetime, interval: timedelta, now: datetime
) -> None:
    if rules().is_past_season(reveal, now, interval=interval):
        assert rules().is_revealed(reveal, now, roster_fixed_at=None) is True
