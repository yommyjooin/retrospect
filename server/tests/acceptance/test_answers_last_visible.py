"""계약: `docs/architecture/contracts/answers.md`(#176, 12-15 #420) `PATCH /answers/{answer_id}`
검사 순서 ⑥, `DELETE /answers/{answer_id}` 검사 순서 ③, "경계와 오류"의 "마지막 보이는 답",
"시즌 주인(12-10 대표 결정 9)", 판정 규칙 `hide_problem`, `contracts/events-and-logs.md`(409에는
이벤트 없음), `contracts/seasons.md` `PUT /seasons/{season_id}/visibility`.

- 혼자 시즌이 아닌 시즌(링크·주인 없는 시즌)에서 누구든(시즌 주인 포함) 마지막 보이는 답에
  `{"is_private": true}`(본문과 함께여도)·`DELETE` → `409 last_visible_answer`, 아무것도 바뀌지
  않는다(본문 포함). 공개 전후 같다: `reveal_at - 1µs`에도 `409`(12-15 #420 Q0-420a B, 전에는
  공개 전이면 `200`/`204`).
- `{"body"}`(고쳐 남기기)와 `{"is_private": false}`는 마지막 보이는 답이어도 `200`.
- 혼자 시즌 주인의 마지막 보이는 답 `DELETE`는 공개 전후 `204`.
- 보이는 답이 둘이면 하나는 바뀌고 남은 하나가 마지막 보이는 답이 된다. 나만 보는 답은 공개 전후
  지운다(`204`). 나만 보는 답만 있는 계정은 API로 만들 수 없어 `force_private`(DB)로 준비한다.
  공개 뒤 질문의 답도 보이는 답으로 센다(Q0-169i).
- 링크 시즌 주인도 막힌다(12-10 대표 결정 9). 주인에게 답이 없거나 나만 보는 답만 있으면 걸리지
  않는다. 혼자 시즌에서는 누구든(시즌 주인 포함) 규칙이 들지 않는다(`DELETE` `204`).
- 혼자 시즌인지는 요청 때의 `visibility`로 판단한다: 링크 → 혼자 시즌으로 바꾸면 그다음 요청부터
  들지 않고, 다시 링크로 바꾸면 든다. `PUT .../visibility`는 공개 후 `409 season_revealed`라
  API로는 공개 전에만 바꿀 수 있다. 공개 후 바꾸기는 DB로 만든다(계약 밖 준비, 판단 시점만 본다).
- 주인 없는 시즌에서는 모든 참여자에게 규칙이 든다.
- 검사 순서: PATCH ① 401 ② 404 ③ 400 invalid_body ④ 400 invalid_answer_body ⑤ solo_season
  ⑥ last_visible_answer. DELETE ① 401 ② 404 ③ 409.

세계(`support_private.PrivateWorld`): 주인(답 없음), a(a1, a2), b(b1), c(c2), stranger.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, RecordingSender
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    assert_error,
    assert_unauthorized,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_lines import LogsAppFactory, assert_no_events, capture_lines
from tests.acceptance.support_private import (
    PrivateWorld,
    answer_row,
    build_private_world,
    build_private_world_kit,
    ids_of,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import (
    LAST_VISIBLE,
    SOLO_SEASON,
    force_private,
    set_visibility,
    visible_count,
)


@pytest.fixture(scope="module")
async def pw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[PrivateWorld]]:
    async with save_world(engine, sessionmaker, AnswerApi, build_private_world_kit) as saved:
        yield saved


@pytest.fixture
async def pw(
    pw_saved: SavedWorld[PrivateWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> PrivateWorld:
    return await pw_saved.load(WorldKit(aapi, make, engine, clock, sender))


PAST = timedelta(days=14)  # 기본 전환 간격. 공개일 + 이 값부터 지난 시즌이다(#293).
# 12-15 #420: 마지막 보이는 답 규칙은 공개 전후 같다.
UNTIL_PAST = [
    pytest.param(-timedelta(days=1), id="1-day-before"),
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(ONE_US, id="1us-after"),
    pytest.param(PAST - ONE_US, id="1us-before-past"),
]
ANY_TIME = [*UNTIL_PAST, pytest.param(timedelta(days=365), id="365-days-after")]
BEFORE_AND_AT = [pytest.param(-ONE_US, id="1us-before"), pytest.param(timedelta(0), id="at-reveal")]

HIDE_PAYLOADS = [
    pytest.param({"is_private": True}, id="private"),
    pytest.param({"is_private": True, "body": "고쳐서 나만"}, id="private-with-body"),
    pytest.param({"body": "고쳐서 나만", "is_private": True, "extra": 1}, id="private-extra-key"),
]


def hide_code(delta: timedelta, payload: dict[str, Any] | None) -> str:
    """마지막 보이는 답을 숨기는 요청의 오류 코드. #293: 지난 시즌에서 `body` 키가 있으면
    `season_past`가 먼저다. `body`가 없는 나만 보기와 지우기(`None`)는 시각과 상관없다."""
    if payload is not None and "body" in payload and delta >= PAST:
        return "season_past"
    return LAST_VISIBLE


def go_to(aapi: AnswerApi, pw: PrivateWorld, delta: timedelta) -> None:
    aapi.clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)


async def row_state(engine: Any, answer_id: str) -> dict[str, Any] | None:
    return await answer_row(engine, answer_id)


def ok_item(r: httpx.Response) -> dict[str, Any]:
    assert r.status_code == 200, r.text
    item: dict[str, Any] = r.json()["answer"]
    return item


# ================================================================ 마지막 보이는 답: 막힘


@pytest.mark.parametrize("payload", HIDE_PAYLOADS)
@pytest.mark.parametrize("delta", ANY_TIME)
async def test_making_the_last_visible_answer_private_is_409_and_changes_nothing_at_any_time(
    aapi: AnswerApi,
    auth_db: Any,
    pw: PrivateWorld,
    delta: timedelta,
    payload: dict[str, Any],
) -> None:
    go_to(aapi, pw, delta)
    before = await row_state(auth_db, pw.ids["b1"])
    r = aapi.patch_answer(pw.b.token, pw.ids["b1"], payload)
    assert_error(r, 409, hide_code(delta, payload))
    assert await row_state(auth_db, pw.ids["b1"]) == before
    if delta >= timedelta(0):
        # 남에게도 그대로 보인다(본문 그대로).
        seen = {a["id"]: a["body"] for a in aapi.answers_all(pw.a, pw.code)}
        assert seen[pw.ids["b1"]] == pw.bodies["b1"]
    assert aapi.summary_ok(pw.b, pw.code)["viewer"]["is_participant"] is True


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_deleting_the_last_visible_answer_is_409_and_keeps_the_row_at_any_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    go_to(aapi, pw, delta)
    before = await row_state(auth_db, pw.ids["c2"])
    r = aapi.delete_answer(pw.c.token, pw.ids["c2"])
    assert_error(r, 409, LAST_VISIBLE)
    assert await row_state(auth_db, pw.ids["c2"]) == before
    if delta >= timedelta(0):
        assert pw.ids["c2"] in ids_of(aapi.answers_all(pw.b, pw.code))
    assert aapi.summary_ok(pw.c, pw.code)["summary"] is not None
    assert aapi.summary_ok(pw.c, pw.code)["season"]["people_count"] == 4


@pytest.mark.parametrize("delta", BEFORE_AND_AT)
async def test_the_refused_request_can_be_sent_again_and_is_refused_again(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    go_to(aapi, pw, delta)
    before = await row_state(auth_db, pw.ids["b1"])
    for _ in range(2):
        assert_error(
            aapi.patch_answer(pw.b.token, pw.ids["b1"], {"is_private": True}), 409, LAST_VISIBLE
        )
        assert_error(aapi.delete_answer(pw.b.token, pw.ids["b1"]), 409, LAST_VISIBLE)
    assert await row_state(auth_db, pw.ids["b1"]) == before


# ================================================================ 마지막 보이는 답: 되는 것


@pytest.mark.parametrize("delta", UNTIL_PAST)
async def test_editing_only_the_body_of_the_last_visible_answer_is_200_until_the_past_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    go_to(aapi, pw, delta)
    item = ok_item(aapi.patch_answer(pw.b.token, pw.ids["b1"], {"body": "  공개 후 고침 "}))
    assert (item["body"], item["is_private"]) == ("공개 후 고침", False)
    row = await row_state(auth_db, pw.ids["b1"])
    assert row is not None and (row["body"], row["is_private"]) == ("공개 후 고침", False)


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"is_private": False}, id="same-value-false"),
        pytest.param({"is_private": False, "body": "다시"}, id="false-with-body"),
    ],
)
def test_after_reveal_is_private_false_on_the_last_visible_answer_is_200(
    aapi: AnswerApi, pw: PrivateWorld, payload: dict[str, Any]
) -> None:
    go_to(aapi, pw, timedelta(0))
    item = ok_item(aapi.patch_answer(pw.b.token, pw.ids["b1"], payload))
    assert item["is_private"] is False


async def test_one_microsecond_before_reveal_the_last_visible_answer_cannot_be_made_private(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 12-15 #420: 전에는 `200`이었다.
    go_to(aapi, pw, -ONE_US)
    before = await row_state(auth_db, pw.ids["b1"])
    r = aapi.patch_answer(pw.b.token, pw.ids["b1"], {"is_private": True, "body": "새"})
    assert_error(r, 409, LAST_VISIBLE)
    assert await row_state(auth_db, pw.ids["b1"]) == before
    s = aapi.summary_ok(pw.b, pw.code)
    assert s["viewer"]["is_participant"] is True and s["season"]["people_count"] == 4


async def test_one_microsecond_before_reveal_the_last_visible_answer_cannot_be_deleted(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 12-15 #420: 전에는 `204`였다.
    go_to(aapi, pw, -ONE_US)
    assert_error(aapi.delete_answer(pw.c.token, pw.ids["c2"]), 409, LAST_VISIBLE)
    assert await row_state(auth_db, pw.ids["c2"]) is not None


def _hide(aapi: AnswerApi, how: str, token: str, answer_id: str) -> httpx.Response:
    if how == "private":
        return aapi.patch_answer(token, answer_id, {"is_private": True})
    return aapi.delete_answer(token, answer_id)


HOW = ["private", "delete"]


@pytest.mark.parametrize("delta", BEFORE_AND_AT)
@pytest.mark.parametrize("first", HOW)
@pytest.mark.parametrize("second", HOW)
async def test_with_two_visible_answers_one_can_be_hidden_and_the_other_becomes_the_last(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, first: str, second: str, delta: timedelta
) -> None:
    go_to(aapi, pw, delta)
    r = _hide(aapi, first, pw.a.token, pw.ids["a1"])
    assert r.status_code == (200 if first == "private" else 204), r.text
    before = await row_state(auth_db, pw.ids["a2"])
    assert_error(_hide(aapi, second, pw.a.token, pw.ids["a2"]), 409, LAST_VISIBLE)
    assert await row_state(auth_db, pw.ids["a2"]) == before
    assert await visible_count(auth_db, pw.a.user_id, pw.season_id) == 1
    assert aapi.summary_ok(pw.a, pw.code)["viewer"]["is_participant"] is True


async def test_a_private_answer_can_be_deleted_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    go_to(aapi, pw, timedelta(days=3))
    assert aapi.delete_answer(pw.a.token, pw.ids["a1"]).status_code == 204
    assert await row_state(auth_db, pw.ids["a1"]) is None
    # a2는 그대로 마지막 보이는 답이다.
    assert_error(aapi.delete_answer(pw.a.token, pw.ids["a2"]), 409, LAST_VISIBLE)


@pytest.mark.parametrize("delta", BEFORE_AND_AT)
async def test_an_all_private_accounts_answers_can_all_be_deleted_before_and_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    # 나만 보는 답만 있는 계정(배포 전 데이터, DB로 준비): 보이는 답이 아니라 규칙이 들지 않는다.
    await force_private(auth_db, pw.ids["a1"])
    await force_private(auth_db, pw.ids["a2"])
    go_to(aapi, pw, delta)
    assert aapi.delete_answer(pw.a.token, pw.ids["a1"]).status_code == 204
    assert aapi.delete_answer(pw.a.token, pw.ids["a2"]).status_code == 204
    assert aapi.answers_ok(pw.a, pw.code) == {"answers": [], "next_cursor": None}


async def test_saving_the_body_of_a_private_answer_after_reveal_is_200(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    go_to(aapi, pw, timedelta(0))
    item = ok_item(aapi.patch_answer(pw.a.token, pw.ids["a1"], {"body": "저장"}))
    assert (item["body"], item["is_private"]) == ("저장", True)
    # 이미 나만 보는 답에 다시 `is_private: true`도 200(보이는 답 수가 줄지 않는다).
    item = ok_item(aapi.patch_answer(pw.a.token, pw.ids["a1"], {"is_private": True}))
    assert item["is_private"] is True


@pytest.mark.parametrize("first", HOW)
async def test_an_answer_to_the_after_reveal_question_counts_as_a_visible_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, first: str
) -> None:
    go_to(aapi, pw, timedelta(0))
    after = aapi.answer(pw.b, pw.code, pw.q_after, "공개 뒤 답")
    # b1을 숨길 수 있다: 공개 뒤 질문의 답이 보이는 답으로 남는다.
    r = _hide(aapi, first, pw.b.token, pw.ids["b1"])
    assert r.status_code in (200, 204), r.text
    assert_error(_hide(aapi, "private", pw.b.token, after["id"]), 409, LAST_VISIBLE)
    assert_error(_hide(aapi, "delete", pw.b.token, after["id"]), 409, LAST_VISIBLE)
    assert aapi.summary_ok(pw.b, pw.code)["viewer"]["is_participant"] is True


@pytest.mark.parametrize("first", HOW)
async def test_hiding_the_after_reveal_answer_first_leaves_the_before_answer_last(
    aapi: AnswerApi, pw: PrivateWorld, first: str
) -> None:
    go_to(aapi, pw, timedelta(0))
    after = aapi.answer(pw.b, pw.code, pw.q_after, "공개 뒤 답")
    r = _hide(aapi, first, pw.b.token, after["id"])
    assert r.status_code in (200, 204), r.text
    assert_error(_hide(aapi, "private", pw.b.token, pw.ids["b1"]), 409, LAST_VISIBLE)


def test_one_accounts_rule_does_not_depend_on_other_accounts_visible_answers(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    # 다른 계정(a)의 보이는 답이 둘이어도 b의 마지막 보이는 답은 막힌다.
    # 다른 시즌의 답도 세지 않는다.
    other = aapi.new_season(pw.owner, ["딴 시즌"], reveal_at=pw.reveal)
    aapi.answer(pw.b, other["invite_code"], other["questions"][0]["id"], "딴 시즌 답")
    go_to(aapi, pw, timedelta(0))
    assert_error(_hide(aapi, "private", pw.b.token, pw.ids["b1"]), 409, LAST_VISIBLE)
    assert_error(_hide(aapi, "delete", pw.b.token, pw.ids["b1"]), 409, LAST_VISIBLE)


# ================================================================ 시즌 주인 (12-10 대표 결정 9)


@pytest.mark.parametrize("payload", [*HIDE_PAYLOADS, pytest.param(None, id="delete")])
@pytest.mark.parametrize("delta", ANY_TIME)
async def test_the_owner_of_a_link_season_cannot_hide_the_last_visible_answer_at_any_time(
    aapi: AnswerApi,
    auth_db: Any,
    pw: PrivateWorld,
    delta: timedelta,
    payload: dict[str, Any] | None,
) -> None:
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 하나뿐인 답")
    go_to(aapi, pw, delta)
    before = await row_state(auth_db, mine["id"])
    if payload is None:
        r = aapi.delete_answer(pw.owner.token, mine["id"])
    else:
        r = aapi.patch_answer(pw.owner.token, mine["id"], payload)
    assert_error(r, 409, hide_code(delta, payload))
    assert await row_state(auth_db, mine["id"]) == before
    assert await visible_count(auth_db, pw.owner.user_id, pw.season_id) == 1
    if delta < timedelta(0):
        return  # 공개 전에는 남의 답을 받지 않는다
    # 남에게도 그대로 보인다(본문 그대로).
    seen = {a["id"]: a["body"] for a in aapi.answers_all(pw.a, pw.code)}
    assert seen[mine["id"]] == "주인의 하나뿐인 답"


async def test_the_link_season_owners_refused_hide_is_refused_again(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 하나뿐인 답")
    go_to(aapi, pw, timedelta(0))
    before = await row_state(auth_db, mine["id"])
    for _ in range(2):
        assert_error(
            aapi.patch_answer(pw.owner.token, mine["id"], {"is_private": True}), 409, LAST_VISIBLE
        )
        assert_error(aapi.delete_answer(pw.owner.token, mine["id"]), 409, LAST_VISIBLE)
    assert await row_state(auth_db, mine["id"]) == before


@pytest.mark.parametrize("how", HOW)
async def test_1us_before_reveal_the_link_season_owner_cannot_hide_the_last_visible_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, how: str
) -> None:
    # 12-15 #420 (c): 공개 전에도 시즌 주인의 마지막 보이는 답은 `409`.
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 하나뿐인 답")
    go_to(aapi, pw, -ONE_US)
    before = await row_state(auth_db, mine["id"])
    assert_error(_hide(aapi, how, pw.owner.token, mine["id"]), 409, LAST_VISIBLE)
    assert await row_state(auth_db, mine["id"]) == before
    assert await visible_count(auth_db, pw.owner.user_id, pw.season_id) == 1


async def test_the_link_season_owner_can_edit_only_the_body_of_the_last_visible_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 하나뿐인 답")
    go_to(aapi, pw, timedelta(0))
    item = ok_item(aapi.patch_answer(pw.owner.token, mine["id"], {"body": "  주인 고침 "}))
    assert (item["body"], item["is_private"]) == ("주인 고침", False)
    item = ok_item(aapi.patch_answer(pw.owner.token, mine["id"], {"is_private": False}))
    assert item["is_private"] is False


@pytest.mark.parametrize("first", HOW)
@pytest.mark.parametrize("second", HOW)
async def test_a_link_season_owner_with_two_visible_answers_can_hide_one_and_not_the_other(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, first: str, second: str
) -> None:
    one = aapi.answer(pw.owner, pw.code, pw.q1, "주인 하나")
    two = aapi.answer(pw.owner, pw.code, pw.q2, "주인 둘")
    go_to(aapi, pw, timedelta(0))
    r = _hide(aapi, first, pw.owner.token, one["id"])
    assert r.status_code == (200 if first == "private" else 204), r.text
    before = await row_state(auth_db, two["id"])
    assert_error(_hide(aapi, second, pw.owner.token, two["id"]), 409, LAST_VISIBLE)
    assert await row_state(auth_db, two["id"]) == before
    assert await visible_count(auth_db, pw.owner.user_id, pw.season_id) == 1


async def test_a_link_season_owners_after_reveal_answer_counts_as_a_visible_answer(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    # 주인은 답 없이도 공개 뒤 질문에 답할 수 있다. 그 답도 보이는 답으로 센다.
    go_to(aapi, pw, timedelta(0))
    after = aapi.answer(pw.owner, pw.code, pw.q_after, "주인의 공개 뒤 답")
    assert_error(_hide(aapi, "private", pw.owner.token, after["id"]), 409, LAST_VISIBLE)
    assert_error(_hide(aapi, "delete", pw.owner.token, after["id"]), 409, LAST_VISIBLE)


async def test_a_link_season_owner_with_only_private_answers_can_delete_them_all_and_still_views(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    one = aapi.answer(pw.owner, pw.code, pw.q1, "주인 하나")
    two = aapi.answer(pw.owner, pw.code, pw.q2, "주인 둘")
    aapi.set_private(pw.owner, one["id"], True)
    # 둘째는 마지막 보이는 답이라 API로는 `409`(12-15 #420): DB로 준비한다.
    assert_error(
        aapi.patch_answer(pw.owner.token, two["id"], {"is_private": True}), 409, LAST_VISIBLE
    )
    await force_private(auth_db, two["id"])
    go_to(aapi, pw, timedelta(0))
    # 나만 보는 답에 같은 값·본문만 고치기는 200(보이는 답 수가 줄지 않는다).
    assert ok_item(aapi.patch_answer(pw.owner.token, one["id"], {"is_private": True}))["is_private"]
    assert ok_item(aapi.patch_answer(pw.owner.token, two["id"], {"body": "저장"}))["is_private"]
    assert aapi.delete_answer(pw.owner.token, one["id"]).status_code == 204
    assert aapi.delete_answer(pw.owner.token, two["id"]).status_code == 204
    assert await row_state(auth_db, one["id"]) is None
    assert await row_state(auth_db, two["id"]) is None
    # 주인은 답과 상관없이 볼 수 있는 계정이다.
    s = aapi.summary_ok(pw.owner, pw.code)
    assert s["viewer"]["is_owner"] is True and s["summary"] is not None


def test_a_link_season_owner_without_answers_still_views_after_reveal(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    # 규칙은 답에만 든다: 답이 없는 주인은 걸릴 것이 없고 그대로 볼 수 있는 계정이다.
    go_to(aapi, pw, timedelta(0))
    s = aapi.summary_ok(pw.owner, pw.code)
    assert s["viewer"]["is_owner"] is True and s["summary"] is not None
    assert pw.ids["b1"] in ids_of(aapi.answers_all(pw.owner, pw.code))


# ---------------------------------------------------------------- 혼자 시즌: 규칙이 들지 않는다


@dataclass
class OwnSeason:
    season_id: str
    code: str
    answer_id: str


def own_season(aapi: AnswerApi, pw: PrivateWorld) -> OwnSeason:
    """주인만 답한(보이는 답 하나) 링크 시즌. 공개일은 `pw.reveal`."""
    season = aapi.new_season(pw.owner, ["주인만 답한 질문"], reveal_at=pw.reveal)
    mine = aapi.answer(pw.owner, season["invite_code"], season["questions"][0]["id"], "주인 답")
    return OwnSeason(season["id"], season["invite_code"], mine["id"])


def put_visibility_ok(aapi: AnswerApi, token: str, season_id: str, value: str) -> None:
    r = aapi.put_visibility(token, season_id, {"visibility": value})
    assert r.status_code == 200, r.text
    assert r.json()["season"]["visibility"] == value


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_the_owner_of_a_solo_season_can_delete_the_last_visible_answer_at_any_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    solo = aapi.new_season(pw.owner, ["혼자 질문"], reveal_at=pw.reveal, visibility="private")
    mine = aapi.answer(pw.owner, solo["invite_code"], solo["questions"][0]["id"], "혼자 답")
    go_to(aapi, pw, delta)
    assert aapi.delete_answer(pw.owner.token, mine["id"]).status_code == 204
    assert await row_state(auth_db, mine["id"]) is None


async def test_the_owner_of_a_solo_season_making_the_last_answer_private_is_solo_season_409(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    solo = aapi.new_season(pw.owner, ["혼자 질문"], reveal_at=pw.reveal, visibility="private")
    mine = aapi.answer(pw.owner, solo["invite_code"], solo["questions"][0]["id"], "혼자 답")
    go_to(aapi, pw, timedelta(0))
    before = await row_state(auth_db, mine["id"])
    r = aapi.patch_answer(pw.owner.token, mine["id"], {"is_private": True})
    assert_error(r, 409, SOLO_SEASON)
    assert await row_state(auth_db, mine["id"]) == before


async def test_in_a_solo_season_a_non_owners_last_visible_answer_can_be_deleted_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 계약 밖(DB)에서 남의 답이 있는 시즌을 혼자 시즌으로 둔다(API로는 `others_answered`).
    # 표 "혼자 시즌, 누구든": 시즌 주인이 아닌 계정에게도 규칙이 들지 않는다.
    await set_visibility(auth_db, pw.season_id, "private")
    go_to(aapi, pw, timedelta(0))
    assert aapi.delete_answer(pw.b.token, pw.ids["b1"]).status_code == 204
    assert await row_state(auth_db, pw.ids["b1"]) is None


async def test_a_link_season_made_solo_before_reveal_lets_the_owner_delete_the_last_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    own = own_season(aapi, pw)
    put_visibility_ok(aapi, pw.owner.token, own.season_id, "private")
    go_to(aapi, pw, timedelta(0))
    assert aapi.delete_answer(pw.owner.token, own.answer_id).status_code == 204
    assert await row_state(auth_db, own.answer_id) is None


@pytest.mark.parametrize("how", HOW)
async def test_a_season_made_solo_and_back_to_link_before_reveal_keeps_the_rule_for_the_owner(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, how: str
) -> None:
    own = own_season(aapi, pw)
    put_visibility_ok(aapi, pw.owner.token, own.season_id, "private")
    put_visibility_ok(aapi, pw.owner.token, own.season_id, "link")
    go_to(aapi, pw, timedelta(0))
    before = await row_state(auth_db, own.answer_id)
    assert_error(_hide(aapi, how, pw.owner.token, own.answer_id), 409, LAST_VISIBLE)
    assert await row_state(auth_db, own.answer_id) == before


async def test_the_rule_follows_the_visibility_at_the_time_of_each_request(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 공개 후 `PUT .../visibility`는 `409 season_revealed`라 바꾸기는 DB로 준비한다(계약 밖).
    own = own_season(aapi, pw)
    go_to(aapi, pw, timedelta(0))
    assert_error(
        aapi.put_visibility(pw.owner.token, own.season_id, {"visibility": "private"}),
        409,
        "season_revealed",
    )
    before = await row_state(auth_db, own.answer_id)
    assert_error(_hide(aapi, "delete", pw.owner.token, own.answer_id), 409, LAST_VISIBLE)
    await set_visibility(auth_db, own.season_id, "private")
    await set_visibility(auth_db, own.season_id, "link")
    assert_error(_hide(aapi, "delete", pw.owner.token, own.answer_id), 409, LAST_VISIBLE)
    assert await row_state(auth_db, own.answer_id) == before
    await set_visibility(auth_db, own.season_id, "private")
    assert aapi.delete_answer(pw.owner.token, own.answer_id).status_code == 204
    assert await row_state(auth_db, own.answer_id) is None


async def test_a_solo_season_turned_into_a_link_season_brings_the_rule_back_from_the_next_request(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    solo = aapi.new_season(pw.owner, ["혼자 질문"], reveal_at=pw.reveal, visibility="private")
    code, qid = solo["invite_code"], solo["questions"][0]["id"]
    mine = aapi.answer(pw.owner, code, qid, "혼자 답")
    go_to(aapi, pw, timedelta(0))
    await set_visibility(auth_db, solo["id"], "link")  # 공개 후라 API로는 못 바꾼다(계약 밖)
    before = await row_state(auth_db, mine["id"])
    assert_error(aapi.delete_answer(pw.owner.token, mine["id"]), 409, LAST_VISIBLE)
    assert_error(
        aapi.patch_answer(pw.owner.token, mine["id"], {"is_private": True}), 409, LAST_VISIBLE
    )
    assert await row_state(auth_db, mine["id"]) == before


# ================================================================ 주인 없는 시즌


@pytest.fixture
def ownerless(dapi: DeleteApi, auth_db: Any) -> PrivateWorld:
    w = build_private_world(dapi)
    dapi.delete_me(w.owner)  # 남의 답이 있으므로 남길 시즌(주인 없음)
    return w


@pytest.mark.parametrize("how", HOW)
async def test_in_an_ownerless_season_every_participant_keeps_the_last_visible_answer(
    dapi: DeleteApi, auth_db: Any, ownerless: PrivateWorld, how: str
) -> None:
    w = ownerless
    dapi.clock.set(w.reveal)
    for p, name in ((w.b, "b1"), (w.c, "c2")):
        before = await row_state(auth_db, w.ids[name])
        assert_error(_hide(dapi, how, p.token, w.ids[name]), 409, LAST_VISIBLE)
        assert await row_state(auth_db, w.ids[name]) == before
    # 둘 가진 a는 하나를 숨길 수 있다.
    r = _hide(dapi, how, w.a.token, w.ids["a1"])
    assert r.status_code in (200, 204), r.text


# ================================================================ 검사 순서


async def test_patch_without_login_is_401_before_the_last_visible_check(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    go_to(aapi, pw, timedelta(0))
    assert_unauthorized(aapi.patch_answer(None, pw.ids["b1"], {"is_private": True}))
    assert_unauthorized(aapi.delete_answer(None, pw.ids["b1"]))
    assert_unauthorized(
        aapi.patch_answer(None, pw.ids["b1"], {"is_private": True}, authorization="Bearer nope")
    )
    row = await row_state(auth_db, pw.ids["b1"])
    assert row is not None and row["is_private"] is False


def test_someone_elses_last_visible_answer_is_404_not_409(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    go_to(aapi, pw, timedelta(0))
    for p in (pw.owner, pw.a, pw.stranger):
        assert_error(
            aapi.patch_answer(p.token, pw.ids["b1"], {"is_private": True}), 404, "not_found"
        )
        assert_error(aapi.delete_answer(p.token, pw.ids["b1"]), 404, "not_found")


@pytest.mark.parametrize(
    ("payload", "code"),
    [
        pytest.param({"is_private": 1}, "invalid_body", id="not-bool"),
        pytest.param({"is_private": "true", "body": "x"}, "invalid_body", id="string-true"),
        pytest.param({"is_private": True, "body": ""}, "invalid_answer_body", id="empty-body"),
        pytest.param(
            {"is_private": True, "body": "가" * 2001}, "invalid_answer_body", id="too-long-body"
        ),
    ],
)
async def test_body_checks_come_before_the_last_visible_check(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, payload: dict[str, Any], code: str
) -> None:
    go_to(aapi, pw, timedelta(0))
    before = await row_state(auth_db, pw.ids["b1"])
    assert_error(aapi.patch_answer(pw.b.token, pw.ids["b1"], payload), 400, code)
    assert await row_state(auth_db, pw.ids["b1"]) == before


async def test_broken_json_is_invalid_body_before_the_last_visible_check(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    go_to(aapi, pw, timedelta(0))
    assert_error(aapi.patch_answer_raw(pw.b.token, pw.ids["b1"], b"{"), 400, "invalid_body")


async def test_solo_season_comes_before_last_visible_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 계약 밖(DB)에서 b의 답이 있는 시즌을 혼자 시즌으로 둔다. 12-10 결정 9 뒤로는 혼자 시즌에
    # ⑥이 들지 않지만, 어느 쪽이든 답은 `solo_season`이고 아무것도 바뀌지 않는다.
    await set_visibility(auth_db, pw.season_id, "private")
    go_to(aapi, pw, timedelta(0))
    before = await row_state(auth_db, pw.ids["b1"])
    r = aapi.patch_answer(pw.b.token, pw.ids["b1"], {"is_private": True})
    assert_error(r, 409, SOLO_SEASON)
    assert await row_state(auth_db, pw.ids["b1"]) == before


# ================================================================ 이벤트 (events-and-logs.md)


@pytest.mark.parametrize("case", ["patch-private-409", "patch-private-body-409", "delete-409"])
def test_a_last_visible_answer_409_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w = logs_app_factory(k_revision="rev-176")
    owner = w.person("주인")
    member = w.person("참여")
    season = w.new_season(owner, ["앞 질문"])
    answer = w.answer(member, season["invite_code"], season["questions"][0]["id"], "하나뿐")
    # 공개 8일 뒤. 지난 시즌(공개 14일 뒤, #293)이면 본문 고치기가 `season_past`로 먼저 걸린다.
    w.clock.set(w.clock() + timedelta(days=10))
    w.relogin(member)
    with capture_lines() as cap:
        if case == "patch-private-409":
            r = w.patch_answer(member.token, answer["id"], {"is_private": True})
        elif case == "patch-private-body-409":
            r = w.patch_answer(member.token, answer["id"], {"is_private": True, "body": "고침"})
        else:
            r = w.delete_answer(member.token, answer["id"])
    assert_error(r, 409, LAST_VISIBLE)
    assert_no_events(cap)


async def test_a_solo_season_409_leaves_no_event(
    logs_app_factory: LogsAppFactory, auth_db: Any
) -> None:
    w = logs_app_factory(k_revision="rev-176")
    owner = w.person("혼자주인")
    season = w.new_season(owner, ["앞 질문"])
    answer = w.answer(owner, season["invite_code"], season["questions"][0]["id"], "혼자 답")
    await set_visibility(auth_db, season["id"], "private")
    with capture_lines() as cap:
        r = w.patch_answer(owner.token, answer["id"], {"is_private": True})
    assert_error(r, 409, SOLO_SEASON)
    assert_no_events(cap)
