"""계약: `docs/architecture/contracts/answers.md` "지난 시즌 (#293)"의 `PATCH /answers/{answer_id}`
(순서 ⑤a-2)와 지난 시즌에도 그대로인 것.

- 지난 시즌이고 `body` 키가 있으면 `409 season_past`. 보낸 `is_private`, 그 답의 지금 `is_private`와
  상관없다. 거절되면 `body`·`is_private` 모두 그대로다.
- `body`가 없는 요청(나만 보기, 다시 보이기)은 ⑤a-2에 걸리지 않고 뒤 단계는 그대로다.
- 겹침: 지운 시즌 → `season_deleted`, 지운 질문 → `question_deleted`, 보관한 질문의 `body` →
  `question_archived`, 닫힌 시즌의 `body` → `season_past`.
- 그대로인 것: 답 지우기, 시즌 요약, 답 목록, 연출 본 기록, 한마디, 다이어리.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import AUTH_T0
from tests.acceptance.support_answers import AnswerApi, assert_answer_item, assert_error
from tests.acceptance.support_comments import as_comment_api
from tests.acceptance.support_diary import diary_all
from tests.acceptance.support_lines import (
    LogsAppFactory,
    assert_no_events,
    assert_one_event,
    capture_lines,
)
from tests.acceptance.support_past import SEASON_PAST, make_past_world, set_season
from tests.acceptance.support_season_manage import answer_rows_full, make_mw
from tests.acceptance.support_visible import set_question_state
from tests.acceptance.support_zones import DAY, US, clock_to

BODY_PAYLOADS = [
    pytest.param({"body": "고친 글"}, id="body"),
    pytest.param({"body": "고친 글", "is_private": True}, id="body-and-private"),
    pytest.param({"body": "고친 글", "is_private": False}, id="body-and-shown"),
]


def patched(r: Any) -> dict[str, Any]:
    assert r.status_code == 200, r.text
    return assert_answer_item(r.json()["answer"])


# ---------------------------------------------------------------- 본문 고치기


@pytest.mark.parametrize(
    "interval",
    [
        pytest.param(None, id="unchanged-14-days"),
        pytest.param(DAY, id="1-day"),
        pytest.param(30 * DAY, id="30-days"),
        pytest.param(90 * DAY, id="90-days"),
    ],
)
async def test_editing_is_200_one_microsecond_before_the_past_time_and_409_at_it(
    aapi: AnswerApi, auth_db: Any, interval: timedelta | None
) -> None:
    w = make_past_world(aapi, interval=interval)
    w.go(w.past_at - US)
    assert patched(w.patch(w.a, "a0", {"body": "마지막 고침"}))["body"] == "마지막 고침"
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at)
    assert_error(w.patch(w.a, "a0", {"body": "늦은 고침"}), 409, SEASON_PAST)
    w.go(w.past_at + US)
    assert_error(w.patch(w.a, "a0", {"body": "늦은 고침"}), 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


def test_a_30_day_season_still_lets_an_answer_be_edited_14_days_after_reveal(
    aapi: AnswerApi,
) -> None:
    w = make_past_world(aapi, interval=30 * DAY)
    w.go(w.reveal_at + 14 * DAY)
    assert patched(w.patch(w.a, "a0", {"body": "아직 됨"}))["body"] == "아직 됨"


@pytest.mark.parametrize("payload", BODY_PAYLOADS)
@pytest.mark.parametrize("name", ["a0", "a2", "b0", "o0"])
async def test_in_a_past_season_any_body_edit_is_refused_and_changes_neither_body_nor_privacy(
    aapi: AnswerApi, auth_db: Any, name: str, payload: dict[str, Any]
) -> None:
    # a0: 보이는 답, a2: 나만 보는 답, b0: 마지막 보이는 답, o0: 시즌 주인의 답.
    w = make_past_world(aapi)
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at)
    p = {"a": w.a, "b": w.b, "o": w.owner}[name[0]]
    assert_error(w.patch(p, name, payload), 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


async def test_sending_the_same_body_again_is_also_refused_in_a_past_season(
    aapi: AnswerApi,
) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    assert_error(w.patch(w.a, "a0", {"body": w.bodies["a0"]}), 409, SEASON_PAST)


@pytest.mark.parametrize("payload", BODY_PAYLOADS)
async def test_the_owner_of_a_solo_season_cannot_edit_once_it_is_past(
    aapi: AnswerApi, auth_db: Any, payload: dict[str, Any]
) -> None:
    w = make_mw(aapi, visibility="private")
    item = aapi.answer(w.owner, w.code, w.q(0), "혼자 쓴 답")
    before = await answer_rows_full(auth_db, w.id)
    clock_to(aapi, aapi.clock, w.past_at, w.owner)
    assert_error(aapi.patch_answer(w.owner.token, item["id"], payload), 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


async def test_an_answer_to_an_after_reveal_question_cannot_be_edited_once_past(
    aapi: AnswerApi,
) -> None:
    w = make_past_world(aapi)
    w.go(w.reveal_at)
    r = w.post(w.a, 3, "공개 뒤 답")
    assert r.status_code == 201, r.text
    aid = r.json()["answer"]["id"]
    w.go(w.past_at)
    assert_error(aapi.patch_answer(w.a.token, aid, {"body": "늦음"}), 409, SEASON_PAST)


# ---------------------------------------------------------------- 겹침


@pytest.mark.parametrize("payload", BODY_PAYLOADS)
@pytest.mark.parametrize(
    ("state", "code"),
    [
        ("season-deleted", "season_deleted"),
        ("question-deleted", "question_deleted"),
        ("question-archived", "question_archived"),
        ("season-closed", SEASON_PAST),
        ("season-closed-question-archived", "question_archived"),
    ],
)
async def test_a_body_edit_in_a_past_season_with_another_state_follows_the_overlap_list(
    aapi: AnswerApi, auth_db: Any, state: str, code: str, payload: dict[str, Any]
) -> None:
    w = make_past_world(aapi)
    if state == "season-deleted":
        await set_season(auth_db, w.id, deleted_at=AUTH_T0)
    if state.startswith("season-closed"):
        await set_season(auth_db, w.id, closed_at=AUTH_T0)
    if "question" in state:
        await set_question_state(auth_db, w.q(1), state.rsplit("-", 1)[1])
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at)
    assert_error(w.patch(w.a, "a1", payload), 409, code)
    assert await answer_rows_full(auth_db, w.id) == before


async def test_a_closed_season_refuses_an_edit_as_closed_until_the_past_time(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    await set_season(auth_db, w.id, closed_at=AUTH_T0)
    w.go(w.past_at - US)
    assert_error(w.patch(w.a, "a0", {"body": "고침"}), 409, "season_closed")
    w.go(w.past_at)
    assert_error(w.patch(w.a, "a0", {"body": "고침"}), 409, SEASON_PAST)


def test_errors_of_the_first_four_steps_come_before_season_past(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    good = {"body": "고침"}
    assert_error(aapi.patch_answer(None, w.ids["a0"], good), 401, "unauthorized")
    assert_error(w.patch(w.b, "a0", good), 404, "not_found")
    assert_error(aapi.patch_answer(w.a.token, "x", good), 404, "not_found")
    assert_error(w.patch(w.a, "a0", {"body": "고침", "is_private": 1}), 400, "invalid_body")
    assert_error(w.patch(w.a, "a0", {}), 400, "invalid_body")
    for body in ("", " ", "가" * 2001, None):
        assert_error(w.patch(w.a, "a0", {"body": body}), 400, "invalid_answer_body")


# ---------------------------------------------------------------- 나만 보기·다시 보이기·지우기


async def test_hiding_and_showing_an_answer_still_work_in_a_past_season(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    assert patched(w.patch(w.a, "a0", {"is_private": True}))["is_private"] is True
    assert w.ids["a0"] not in {x["id"] for x in aapi.answers_all(w.b, w.code)}
    shown = patched(w.patch(w.a, "a2", {"is_private": False}))
    assert (shown["is_private"], shown["body"]) == (False, w.bodies["a2"])
    assert w.ids["a2"] in {x["id"] for x in aapi.answers_all(w.b, w.code)}


async def test_steps_after_the_past_check_stay_the_same_for_requests_without_a_body(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    assert_error(w.patch(w.b, "b0", {"is_private": True}), 409, "last_visible_answer")
    await set_season(auth_db, w.id, closed_at=AUTH_T0)
    assert_error(w.patch(w.a, "a2", {"is_private": False}), 409, "season_closed")
    assert patched(w.patch(w.a, "a0", {"is_private": True}))["is_private"] is True


def test_a_solo_past_season_still_says_solo_season_for_a_privacy_change(aapi: AnswerApi) -> None:
    w = make_mw(aapi, visibility="private")
    item = aapi.answer(w.owner, w.code, w.q(0), "혼자 쓴 답")
    clock_to(aapi, aapi.clock, w.past_at, w.owner)
    r = aapi.patch_answer(w.owner.token, item["id"], {"is_private": True})
    assert_error(r, 409, "solo_season")
    r = aapi.patch_answer(w.owner.token, item["id"], {"is_private": False})
    assert patched(r)["body"] == "혼자 쓴 답"
    assert aapi.delete_answer(w.owner.token, item["id"]).status_code == 204


async def test_deleting_an_answer_still_works_in_a_past_season_but_not_the_last_visible_one(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    for name in ("a0", "a2"):
        assert aapi.delete_answer(w.a.token, w.ids[name]).status_code == 204
    assert_error(aapi.delete_answer(w.a.token, w.ids["a1"]), 409, "last_visible_answer")
    left = {str(r["id"]) for r in await answer_rows_full(auth_db, w.id)}
    assert left == {w.ids["o0"], w.ids["a1"], w.ids["b0"]}


def test_an_answer_deleted_in_a_past_season_cannot_be_written_again(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    assert aapi.delete_answer(w.a.token, w.ids["a0"]).status_code == 204
    assert_error(w.post(w.a, 0), 409, SEASON_PAST)


# ---------------------------------------------------------------- 읽기·연출 본 기록·한마디·다이어리


def test_reading_and_reveal_seen_still_work_in_a_past_season(aapi: AnswerApi) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    summary = aapi.summary_ok(w.b, w.code)
    assert summary["summary"] is not None
    got = {x["id"]: x["body"] for x in aapi.answers_all(w.b, w.code)}
    assert got == {w.ids[n]: w.bodies[n] for n in ("o0", "a0", "a1", "b0")}
    assert aapi.reveal_seen(w.b.token, w.code).status_code == 201
    assert aapi.reveal_seen(w.b.token, w.code).status_code == 200
    assert aapi.summary_ok(w.b, w.code)["viewer"]["reveal_seen"] is True
    [bundle] = [s for s in diary_all(aapi, w.a) if s["id"] == w.id]
    assert {x["id"] for x in bundle["answers"]} == {w.ids[n] for n in ("a0", "a1", "a2")}


def test_comments_can_still_be_written_read_hidden_and_deleted_in_a_past_season(
    aapi: AnswerApi,
) -> None:
    w = make_past_world(aapi)
    w.go(w.past_at)
    capi = as_comment_api(aapi)
    c = capi.write(w.b, w.ids["a0"], "늦은 한마디")
    assert [x["id"] for x in capi.comments_ok(w.a, w.ids["a0"])] == [c["id"]]
    capi.hide(w.a, c["id"], True)
    assert capi.delete_comment(w.b.token, c["id"]).status_code == 204


# ---------------------------------------------------------------- 이벤트


def test_a_refused_edit_leaves_no_event_but_hiding_and_deleting_still_do(
    logs_app_factory: LogsAppFactory,
) -> None:
    api = logs_app_factory()
    w = make_past_world(api)
    w.go(w.past_at)
    with capture_lines() as cap:
        assert_error(w.patch(w.a, "a0", {"body": "늦음"}), 409, SEASON_PAST)
    assert_no_events(cap)
    with capture_lines() as cap:
        patched(w.patch(w.a, "a0", {"is_private": True}))
    assert assert_one_event(cap, "answer_edited")["season_id"] == w.id
    with capture_lines() as cap:
        assert api.delete_answer(w.a.token, w.ids["a0"]).status_code == 204
    assert assert_one_event(cap, "answer_deleted")["season_id"] == w.id
