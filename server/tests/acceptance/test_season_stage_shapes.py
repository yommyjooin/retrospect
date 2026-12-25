"""계약: `contracts/seasons.md` `InviteSeason.stage`, `contracts/diary.md`
`DiarySeason.stage`(#293).

- 값은 `"before_reveal"`·`"revealed"`·`"past"` 셋이고 `GET /seasons`의 `stage`와 같은 규칙이다.
- `GET /invites/{code}`(로그인 없이도), 시즌 요약의 `season`, 다이어리 묶음에 있다. 누가 보든 같다.
- 닫힌 시즌과 지운 시즌(다이어리)도 같게 계산한다. 고정된 시즌은 공개일 전에도 `"revealed"`다.
- `past_season_at` 시각은 주지 않는다. 키는 정확히 정한 것뿐이다. 쿼리 수 상한은 그대로다.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import AUTH_T0, INVITE_SEASON_KEYS
from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_diary import DIARY_SEASON_KEYS, diary, diary_all
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_past import PastWorld, make_past_world, set_season
from tests.acceptance.support_season_manage import make_mw
from tests.acceptance.support_visible import set_deleted_at
from tests.acceptance.support_zones import DAY, US, clock_to, past_ok, put_past

WHEN: list[Any] = [
    pytest.param(lambda w: w.reveal_at - US, "before_reveal", id="1us-before-reveal"),
    pytest.param(lambda w: w.reveal_at, "revealed", id="at-reveal"),
    pytest.param(lambda w: w.past_at - US, "revealed", id="1us-before-past"),
    pytest.param(lambda w: w.past_at, "past", id="at-past"),
    pytest.param(lambda w: w.past_at + 300 * DAY, "past", id="long-past"),
]
When = Callable[[PastWorld], datetime]


def diary_stage(api: AnswerApi, p: Person, season_id: str) -> str:
    [bundle] = [s for s in diary_all(api, p) if s["id"] == season_id]
    return str(bundle["stage"])


def list_stage(api: AnswerApi, p: Person, code: str) -> str:
    [item] = [s for s in api.seasons_all(p.token) if s["invite_code"] == code]
    return str(item["stage"])


def invite_stages(w: PastWorld) -> set[str]:
    """로그인 없이 연 초대와, 네 사람이 받은 시즌 요약의 `stage`."""
    r = w.api.invite(w.code)
    assert r.status_code == 200, r.text
    out = {str(r.json()["season"]["stage"])}
    for p in (w.owner, w.a, w.b, w.stranger):
        out.add(str(w.api.summary_ok(p, w.code)["season"]["stage"]))
    return out


@pytest.mark.parametrize(
    "interval",
    [
        pytest.param(None, id="unchanged-14-days"),
        pytest.param(3 * DAY, id="3-days"),
        pytest.param(30 * DAY, id="30-days"),
    ],
)
@pytest.mark.parametrize(("when", "stage"), WHEN)
def test_invite_summary_and_diary_show_the_same_stage_as_the_season_list(
    aapi: AnswerApi, when: When, stage: str, interval: timedelta | None
) -> None:
    w = make_past_world(aapi, interval=interval)
    w.go(when(w))
    assert invite_stages(w) == {stage}
    for p in (w.owner, w.a, w.b):
        assert diary_stage(aapi, p, w.id) == stage
        assert list_stage(aapi, p, w.code) == stage


@pytest.mark.parametrize(("when", "stage"), WHEN)
async def test_a_closed_season_keeps_its_stage(
    aapi: AnswerApi, auth_db: Any, when: When, stage: str
) -> None:
    w = make_past_world(aapi)
    await set_season(auth_db, w.id, closed_at=AUTH_T0)
    w.go(when(w))
    assert aapi.invite(w.code).json()["season"]["closed"] is True
    assert invite_stages(w) == {stage}
    assert diary_stage(aapi, w.a, w.id) == stage


@pytest.mark.parametrize(("when", "stage"), WHEN)
async def test_a_deleted_season_keeps_its_stage_in_the_diary(
    aapi: AnswerApi, auth_db: Any, when: When, stage: str
) -> None:
    w = make_past_world(aapi)
    await set_deleted_at(auth_db, w.id, AUTH_T0)
    w.go(when(w))
    assert diary_stage(aapi, w.a, w.id) == stage


async def test_a_roster_fixed_season_is_revealed_before_the_reveal_time_and_turns_past_on_time(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    await set_season(auth_db, w.id, roster_fixed_at=w.reveal_at - DAY)
    w.go(w.reveal_at - US)
    assert invite_stages(w) == {"revealed"}
    [bundle] = [s for s in diary_all(aapi, w.a) if s["id"] == w.id]
    assert (bundle["revealed"], bundle["stage"]) == (False, "revealed")
    w.go(w.past_at - US)
    assert invite_stages(w) | {diary_stage(aapi, w.a, w.id)} == {"revealed"}
    w.go(w.past_at)
    assert invite_stages(w) | {diary_stage(aapi, w.a, w.id)} == {"past"}


def test_a_solo_season_shows_its_stage_to_its_owner(aapi: AnswerApi) -> None:
    w = make_mw(aapi, visibility="private")
    aapi.answer(w.owner, w.code, w.q(0), "혼자 쓴 답")
    for when, stage in (
        (w.reveal_at - US, "before_reveal"),
        (w.reveal_at, "revealed"),
        (w.past_at, "past"),
    ):
        clock_to(aapi, aapi.clock, when, w.owner)
        assert aapi.summary_ok(w.owner, w.code)["season"]["stage"] == stage
        assert diary_stage(aapi, w.owner, w.id) == stage


def test_a_changed_past_time_shows_from_the_next_request(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.reveal_at + 5 * DAY)
    sooner = w.reveal_at + 6 * DAY
    past_ok(put_past(aapi, w.owner.token, w.id, sooner), w.reveal_at, sooner)
    assert invite_stages(w) == {"revealed"}
    w.go(sooner)
    assert invite_stages(w) | {diary_stage(aapi, w.a, w.id)} == {"past"}


@pytest.mark.parametrize(("when", "stage"), WHEN)
def test_the_keys_are_exactly_the_contract_keys_in_every_stage(
    aapi: AnswerApi, when: When, stage: str
) -> None:
    w = make_past_world(aapi)
    w.go(when(w))
    invite = aapi.invite(w.code)
    summary = aapi.summary(w.a.token, w.code)
    book = diary(aapi, w.a.token)
    assert set(invite.json()["season"]) == INVITE_SEASON_KEYS
    assert set(summary.json()["season"]) == INVITE_SEASON_KEYS
    [bundle] = book.json()["seasons"]
    assert set(bundle) == DIARY_SEASON_KEYS
    assert (len(INVITE_SEASON_KEYS), len(DIARY_SEASON_KEYS)) == (10, 10)
    for r in (invite, summary, book):
        assert "past_season" not in r.text


def test_the_summary_and_diary_query_caps_stay_the_same_in_a_past_season(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    calls: list[tuple[int, Callable[[], Any]]] = [
        (8, lambda: aapi.summary(w.a.token, w.code)),
        (6, lambda: aapi.answers_page(w.a.token, w.code)),
        (4, lambda: diary(aapi, w.a.token)),
        (4, lambda: aapi.list_seasons(w.a.token)),
    ]
    for cap, call in calls:
        with count_queries() as captured:
            r = call()
        assert r.status_code == 200, r.text
        assert len(captured) <= cap, [c.statement for c in captured]
