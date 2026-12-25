"""계약: `docs/architecture/contracts/answers.md` "지난 시즌 (#293)"의
`POST /invites/{code}/answers`(순서 6a).

- 지난 시즌(`clock() >= reveal_at + 전환 간격`)이면 `409 season_past`. 누가 보내든, 어느 질문이든,
  이미 답했든 같다. 답 행과 행동 이벤트가 생기지 않는다.
- 1-6단계의 오류가 먼저다. 닫힌 시즌이면서 지난 시즌이면 `season_past`다.
- 경계: 전환 시각 1µs 전은 `201`, 그 시각은 `409`. 간격은 그 시즌의 값이다(14일로 고정하지 않는다).
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, instant
from tests.acceptance.support_answers import AnswerApi, Person, assert_answer_item, assert_error
from tests.acceptance.support_lines import (
    LogsAppFactory,
    assert_no_events,
    assert_one_event,
    capture_lines,
)
from tests.acceptance.support_lists import count_queries, insert_answers
from tests.acceptance.support_past import SEASON_PAST, PastWorld, make_past_world, set_season
from tests.acceptance.support_season_manage import answer_rows_full, make_mw
from tests.acceptance.support_visible import set_deleted_at, set_question_state
from tests.acceptance.support_zones import DAY, US, clock_to, past_ok, put_past

INTERVALS = [
    pytest.param(None, id="unchanged-14-days"),
    pytest.param(DAY, id="1-day"),
    pytest.param(5 * DAY + US, id="5-days-1us"),
    pytest.param(30 * DAY, id="30-days"),
    pytest.param(90 * DAY, id="90-days"),
]


def created(r: Any) -> dict[str, Any]:
    assert r.status_code == 201, r.text
    return assert_answer_item(r.json()["answer"])


def person_of(w: PastWorld, who: str) -> Person:
    return {"owner": w.owner, "a": w.a, "b": w.b, "stranger": w.stranger}[who]


# ---------------------------------------------------------------- 경계


@pytest.mark.parametrize("interval", INTERVALS)
async def test_a_new_answer_is_201_one_microsecond_before_the_past_time_and_409_at_it(
    aapi: AnswerApi, auth_db: Any, interval: timedelta | None
) -> None:
    w = make_past_world(aapi, interval=interval)
    w.go(w.past_at - US)
    item = created(w.post(w.stranger, 0, "마지막 순간의 답"))
    assert instant(item["created_at"]) == w.past_at - US
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at)
    assert_error(w.post(w.stranger, 1), 409, SEASON_PAST)
    assert_error(w.post(w.b, 1), 409, SEASON_PAST)
    w.go(w.past_at + US)
    assert_error(w.post(w.b, 1), 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


def test_a_30_day_season_still_takes_an_answer_14_days_after_reveal(aapi: AnswerApi) -> None:
    w = make_past_world(aapi, interval=30 * DAY)
    w.go(w.reveal_at + 14 * DAY)
    created(w.post(w.stranger, 0))
    created(w.post(w.b, 3))


def test_a_2_day_season_refuses_an_answer_before_14_days_have_passed(aapi: AnswerApi) -> None:
    w = make_past_world(aapi, interval=2 * DAY)
    w.go(w.reveal_at + 13 * DAY)
    assert_error(w.post(w.stranger, 0), 409, SEASON_PAST)


def test_a_season_long_past_still_refuses_new_answers(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.reveal_at + 365 * DAY)
    assert_error(w.post(w.stranger, 0), 409, SEASON_PAST)


def test_at_any_time_with_any_interval_an_answer_is_refused_exactly_from_the_past_time(
    aapi: AnswerApi, database_url: str
) -> None:
    from sqlalchemy import text

    # isort: split
    from app.db.session import create_engine

    w = make_mw(aapi)
    p = aapi.person(f"성질{uuid.uuid4().hex[:8]}")
    day_us = 86_400 * 10**6

    async def prepare(interval: timedelta) -> None:
        eng = create_engine(database_url)
        try:
            async with eng.begin() as conn:
                await conn.execute(text("DELETE FROM answers"))
                await conn.execute(
                    text("UPDATE seasons SET past_season_interval = :i WHERE id = :id"),
                    {"i": interval, "id": uuid.UUID(w.id)},
                )
        finally:
            await eng.dispose()

    @given(
        interval_us=st.one_of(
            st.integers(day_us, 20 * day_us), st.sampled_from([day_us, 14 * day_us])
        ),
        delta_us=st.one_of(st.integers(-day_us, 5 * day_us), st.sampled_from([-1, 0, 1])),
    )
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(interval_us: int, delta_us: int) -> None:
        interval = timedelta(microseconds=interval_us)
        asyncio.run(prepare(interval))
        aapi.clock.set(w.reveal_at + interval + timedelta(microseconds=delta_us))
        r = aapi.post_answer(p.token, w.code, {"question_id": w.q(0), "body": "답"})
        if delta_us >= 0:
            assert_error(r, 409, SEASON_PAST)
        else:
            created(r)

    check()


# ---------------------------------------------------------------- 누구든, 어느 질문이든


@pytest.mark.parametrize(
    ("who", "question"),
    [
        pytest.param("owner", 1, id="owner-before-reveal-question"),
        pytest.param("owner", 3, id="owner-after-reveal-question"),
        pytest.param("a", 3, id="participant-after-reveal-question"),
        pytest.param("b", 1, id="participant-before-reveal-question"),
        pytest.param("stranger", 0, id="stranger-before-reveal-question"),
        # 7-9단계보다 6a가 먼저다.
        pytest.param("stranger", 3, id="stranger-after-reveal-question-not-403"),
        pytest.param("b", 0, id="already-answered-question"),
        pytest.param("a", 2, id="already-answered-with-a-private-answer"),
    ],
)
async def test_in_a_past_season_every_new_answer_is_409_season_past_and_leaves_no_row(
    aapi: AnswerApi, auth_db: Any, who: str, question: int
) -> None:
    w = make_past_world(aapi)
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at)
    assert_error(w.post(person_of(w, who), question), 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


async def test_asking_for_a_private_answer_does_not_get_around_the_past_season_refusal(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at)
    assert_error(w.post(w.b, 1, is_private=True), 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


async def test_the_owner_of_a_solo_season_cannot_answer_once_it_is_past(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, visibility="private")
    clock_to(aapi, aapi.clock, w.past_at - US, w.owner)
    created(aapi.post_answer(w.owner.token, w.code, {"question_id": w.q(0), "body": "직전"}))
    before = await answer_rows_full(auth_db, w.id)
    aapi.clock.set(w.past_at)
    for i in (1, 3):
        r = aapi.post_answer(w.owner.token, w.code, {"question_id": w.q(i), "body": "늦음"})
        assert_error(r, 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


async def test_a_full_past_season_says_season_past_not_season_full(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    at = aapi.clock()
    await insert_answers(
        auth_db, [{"question_id": w.q(1), "created_at": at + i * US} for i in range(1000)]
    )
    w.go(w.past_at)
    assert_error(w.post(w.stranger, 0), 409, SEASON_PAST)


# ---------------------------------------------------------------- 겹침과 순서


@pytest.mark.parametrize("when", ["closed-before-reveal", "closed-after-reveal"])
async def test_a_closed_past_season_says_season_past_and_season_closed_just_before(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    w = make_past_world(aapi)
    at = AUTH_T0 if when == "closed-before-reveal" else w.reveal_at + DAY
    await set_season(auth_db, w.id, closed_at=at)
    w.go(w.past_at - US)
    assert_error(w.post(w.b, 1), 409, "season_closed")
    w.go(w.past_at)
    assert_error(w.post(w.b, 1), 409, SEASON_PAST)


async def test_a_roster_fixed_season_takes_answers_until_the_past_time(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    await set_season(auth_db, w.id, roster_fixed_at=w.reveal_at)
    w.go(w.past_at - US)
    created(w.post(w.b, 1))
    w.go(w.past_at)
    assert_error(w.post(w.b, 2), 409, SEASON_PAST)


async def test_errors_of_steps_1_to_6_come_before_season_past(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    await set_question_state(auth_db, w.q(1), "archived")
    await set_question_state(auth_db, w.q(2), "deleted")
    w.go(w.past_at)
    nameless = aapi.person()
    good = {"question_id": w.q(0), "body": "답"}
    assert_error(aapi.post_answer(None, w.code, good), 401, "unauthorized")
    assert_error(aapi.post_answer(w.b.token, "ZZZZ-ZZZZ", good), 404, "not_found")
    assert_error(aapi.post_answer_raw(w.b.token, w.code, b"{"), 400, "invalid_body")
    assert_error(aapi.post_answer(nameless.token, w.code, good), 409, "nickname_required")
    for qid in ("x", str(uuid.uuid4()), w.q(1), w.q(2)):
        r = aapi.post_answer(w.b.token, w.code, {"question_id": qid, "body": "답"})
        assert_error(r, 400, "invalid_question")
    for body in ("", "   ", "가" * 2001, None):
        r = aapi.post_answer(w.stranger.token, w.code, {"question_id": w.q(0), "body": body})
        assert_error(r, 400, "invalid_answer_body")
    # 대조: 앞 단계를 모두 지나면 지난 시즌이다.
    assert_error(aapi.post_answer(w.stranger.token, w.code, good), 409, SEASON_PAST)


async def test_a_deleted_past_season_is_still_404_for_a_new_answer(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    await set_deleted_at(auth_db, w.id, aapi.clock())
    w.go(w.past_at)
    assert_error(w.post(w.b, 1), 404, "not_found")


# ---------------------------------------------------------------- 전환일 바꾸기


def test_an_answer_follows_the_past_time_the_owner_last_set(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.reveal_at + 14 * DAY - US)
    later = w.reveal_at + 20 * DAY
    past_ok(put_past(aapi, w.owner.token, w.id, later), w.reveal_at, later)
    w.go(later - US)
    created(w.post(w.b, 1))
    w.go(later)
    assert_error(w.post(w.b, 2), 409, SEASON_PAST)


# ---------------------------------------------------------------- 이벤트·쿼리 수


def test_a_refused_answer_leaves_no_event_and_the_last_accepted_one_leaves_one(
    logs_app_factory: LogsAppFactory,
) -> None:
    api = logs_app_factory()
    w = make_past_world(api)
    w.go(w.past_at - US)
    with capture_lines() as cap:
        created(w.post(w.b, 1))
    assert assert_one_event(cap, "answer_written")["season_id"] == w.id
    w.go(w.past_at)
    with capture_lines() as cap:
        assert_error(w.post(w.b, 2), 409, SEASON_PAST)
        assert_error(w.post(w.owner, 3), 409, SEASON_PAST)
    assert_no_events(cap)


def test_an_answer_just_before_the_past_time_still_takes_at_most_9_queries(
    aapi: AnswerApi,
) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at - US)
    for p, i in ((w.stranger, 0), (w.b, 3), (w.owner, 1)):
        with count_queries() as captured:
            r = w.post(p, i)
        created(r)
        assert len(captured) <= 9, [c.statement for c in captured]
