"""계약: `docs/architecture/contracts/seasons.md` "`GET /seasons`"의 `closed`
(#322, `JoinedSeasonItem`).

- `closed`: 응답 시점에 그 시즌이 닫힌 시즌(`Season.closed_at`이 `NULL`이 아님)이면 `true`.
  다시 열면 그다음 요청부터 `false`. `OwnedSeasonItem`의 `closed`와 같은 이름·같은 값.
- 닫힌 시즌은 `stage`를 바꾸지 않는다(공개일과 지난 시즌 전환이 그대로 온다).
  닫힌 시즌도 목록에 남는다.
- `JoinedSeasonItem`의 키는 정확히 일곱 개(`invite_code`, `title`, `object_type`, `reveal_at`,
  `stage`, `closed`, `is_owner`).
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import JOINED_SEASON_ITEM_KEYS, assert_joined_season_item
from tests.acceptance.support_answers import ONE_US, AnswerApi, Person
from tests.acceptance.support_diary_state import DAY, StateWorld, build_state_world
from tests.acceptance.support_season_manage import assert_error

PAST = timedelta(days=14)


@pytest.fixture
def w(aapi: AnswerApi) -> StateWorld:
    return build_state_world(aapi)


def item_of(api: AnswerApi, p: Person, w: StateWorld) -> dict[str, Any]:
    found = [s for s in api.seasons_all(p.token) if s["invite_code"] == w.code]
    assert len(found) == 1, f"목록에 시즌이 한 번 있어야 한다: {found}"
    return found[0]


def test_a_joined_season_item_has_exactly_seven_keys_including_closed(w: StateWorld) -> None:
    item = item_of(w.api, w.a, w)
    assert set(item) == JOINED_SEASON_ITEM_KEYS
    assert {
        "invite_code",
        "title",
        "object_type",
        "reveal_at",
        "stage",
        "closed",
        "is_owner",
    } == JOINED_SEASON_ITEM_KEYS
    assert_joined_season_item(item)
    assert item["closed"] is False


def test_a_closed_season_stays_listed_with_closed_true_and_the_same_stage(w: StateWorld) -> None:
    before = {n: item_of(w.api, p, w) for n, p in (("a", w.a), ("b", w.b))}
    w.close()
    for n, p in (("a", w.a), ("b", w.b)):
        after = item_of(w.api, p, w)
        assert after["closed"] is True, n
        assert after["is_owner"] is False
        assert {k: v for k, v in after.items() if k != "closed"} == {
            k: v for k, v in before[n].items() if k != "closed"
        }, n


def test_reopening_before_reveal_makes_the_next_request_show_closed_false(w: StateWorld) -> None:
    w.close()
    assert item_of(w.api, w.a, w)["closed"] is True
    w.reopen()
    assert item_of(w.api, w.a, w)["closed"] is False
    w.close()
    assert item_of(w.api, w.a, w)["closed"] is True


def test_the_owned_item_and_the_joined_item_have_the_same_closed_value(w: StateWorld) -> None:
    for expected in (False, True, False):
        if expected:
            w.close()
        elif item_of(w.api, w.o, w)["closed"]:
            w.reopen()
        owned = item_of(w.api, w.o, w)
        joined = item_of(w.api, w.a, w)
        assert owned["is_owner"] is True and joined["is_owner"] is False
        assert owned["closed"] is joined["closed"] is expected


@pytest.mark.parametrize(
    ("close_at", "look_at", "stage"),
    [
        pytest.param(-DAY, -ONE_US, "before_reveal", id="before-reveal"),
        pytest.param(-DAY, timedelta(0), "revealed", id="closed-before-seen-at-reveal"),
        pytest.param(timedelta(0), DAY, "revealed", id="closed-at-reveal"),
        pytest.param(DAY, PAST - ONE_US, "revealed", id="1us-before-past"),
        pytest.param(DAY, PAST, "past", id="at-past"),
    ],
)
def test_a_closed_season_keeps_its_stage_through_reveal_and_past(
    w: StateWorld, close_at: timedelta, look_at: timedelta, stage: str
) -> None:
    w.at_reveal(close_at)
    w.close()
    w.at_reveal(look_at)
    item = item_of(w.api, w.a, w)
    assert (item["stage"], item["closed"]) == (stage, True)
    assert item_of(w.api, w.o, w)["stage"] == stage


def test_reopen_after_reveal_is_refused_and_closed_stays_true(w: StateWorld) -> None:
    w.at_reveal()
    w.close()
    assert_error(w.m.reopen(w.o.token, w.sid), 409, "season_revealed")
    assert item_of(w.api, w.a, w)["closed"] is True


def test_closed_is_a_value_of_the_season_not_of_the_viewer(aapi: AnswerApi) -> None:
    # 두 시즌 중 하나만 닫는다. 같은 참여자의 목록에서 닫은 시즌만 `closed: true`다.
    w1 = build_state_world(aapi)
    w2_owner = aapi.person(f"둘주{uuid.uuid4().hex[:6]}")
    s2 = aapi.new_season(w2_owner, ["둘째 시즌 질문"])
    aapi.answer(w1.a, s2["invite_code"], s2["questions"][0]["id"], "둘째 답")
    w1.close()
    by_code = {s["invite_code"]: s for s in aapi.seasons_all(w1.a.token)}
    assert by_code[w1.code]["closed"] is True
    assert by_code[s2["invite_code"]]["closed"] is False
    for s in by_code.values():
        assert_joined_season_item(s)
