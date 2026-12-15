"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "`DELETE
/seasons/{season_id}`
(시즌 지우기)", "데이터"(시즌 지우기는 `deleted_at = clock()`), "지운 시즌", "시즌 관리 경계"의 시즌
지우기 줄.

- 검사 순서: ① 남의 답 행(그 시즌 질문 어느 상태든, 주인이 아닌 계정, 나만 보는 답 포함)이 하나라도
  있으면 `409 others_answered`. 남이 답을 모두 지웠으면 들지 않는다.
- 공개 전·공개 후·지난 시즌·닫힌 시즌 모두 받는다.
- 성공: `204`, 본문 없음. `deleted_at = clock()`. 그 뒤 이 시즌은 모든 경로에서 `404`(이 절의
  엔드포인트
  포함). 시즌·질문·답 행은 지우지 않는다(주인 답 행이 남는다).
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_season_manage import (
    MW,
    Manage,
    answer_rows_full,
    assert_error,
    detail_ok,
    make_mw,
    question_states,
    season_row,
)
from tests.acceptance.support_visible import force_private


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def guest(aapi: AnswerApi) -> Person:
    return aapi.person(f"손님{uuid.uuid4().hex[:8]}")


def deleted(m: Manage, w: MW) -> None:
    r = m.delete_season(w.owner.token, w.id)
    assert r.status_code == 204, r.text
    assert r.content == b""


# ---------------------------------------------------------------- 성공


async def test_a_season_without_answers_is_deleted_with_204_and_deleted_at_now(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    deleted(m, w)
    row = await season_row(auth_db, w.id)
    assert row["deleted_at"] == aapi.clock()
    assert len(await question_states(auth_db, w.id)) == 4


async def test_with_only_the_owners_answers_the_season_is_deleted_and_the_rows_stay(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    aapi.answer(w.owner, w.code, w.q(0), "주인 답 하나")
    a = aapi.answer(w.owner, w.code, w.q(1), "주인 답 둘")
    aapi.set_private(w.owner, a["id"], True)
    before = await answer_rows_full(auth_db, w.id)
    deleted(m, w)
    assert await answer_rows_full(auth_db, w.id) == before
    assert len(before) == 2


async def test_after_another_account_deletes_all_its_answers_the_season_can_be_deleted(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "남긴 답")
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")
    # 12-15 #420: 하나뿐인 보이는 답은 지울 수 없다. 나만 보는 답(DB로 준비)이면 지운다.
    assert_error(aapi.delete_answer(g.token, a["id"]), 409, "last_visible_answer")
    await force_private(auth_db, a["id"])
    assert aapi.delete_answer(g.token, a["id"]).status_code == 204
    deleted(m, w)


@pytest.mark.parametrize("when", ["at-reveal", "after-reveal", "past-season"])
def test_deleting_works_after_reveal_and_in_a_past_season(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, when: str
) -> None:
    t = {
        "at-reveal": w.reveal_at,
        "after-reveal": w.reveal_at + timedelta(days=1),
        "past-season": w.past_at + timedelta(days=1),
    }[when]
    clock.set(t)
    aapi.relogin(w.owner)
    deleted(m, w)


def test_deleting_works_in_a_closed_season(m: Manage, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    deleted(m, w)


def test_deleting_a_solo_season_with_the_owners_answer_works(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, visibility="private")
    aapi.answer(w.owner, w.code, w.q(0), "혼자 답")
    deleted(m, w)


# ---------------------------------------------------------------- others_answered


async def test_another_accounts_answer_is_409_others_answered_and_nothing_changes(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    aapi.answer(guest(aapi), w.code, w.q(0), "남의 답")
    before = await dump_database(auth_db)
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")
    assert await dump_database(auth_db) == before
    assert (await season_row(auth_db, w.id))["deleted_at"] is None


async def test_a_single_private_answer_of_another_account_is_409(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "나만 보는 답")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")


@pytest.mark.parametrize("action", ["archive", "delete"])
async def test_another_accounts_answer_on_a_hidden_question_is_409(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any, action: str
) -> None:
    g = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "보이는 질문 답")
    hidden = aapi.answer(g, w.code, w.q(1), "숨길 질문 답")
    detail_ok(m.hide_question(action, w.owner.token, w.id, w.q(1)))
    first = next(a for a in aapi.answers_all(g, w.code) if a["id"] != hidden["id"])
    # 남은 보이는 답이라 API로는 지울 수 없다(12-15 #420): 나만 보는 답으로 둔 뒤 지운다.
    await force_private(auth_db, first["id"])
    assert aapi.delete_answer(g.token, first["id"]).status_code == 204
    # 이제 남의 답은 숨긴 질문에만 있다.
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")


async def test_others_answered_in_the_detail_matches_whether_deleting_is_possible(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "답")
    assert detail_ok(aapi.get_season(w.owner.token, w.id))["others_answered"] is True
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")
    await force_private(auth_db, a["id"])  # 하나뿐인 보이는 답(API로는 409, 12-15 #420)
    assert aapi.delete_answer(g.token, a["id"]).status_code == 204
    assert detail_ok(aapi.get_season(w.owner.token, w.id))["others_answered"] is False
    deleted(m, w)


def test_others_answered_is_checked_after_reveal_too(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    aapi.answer(guest(aapi), w.code, w.q(0), "남의 답")
    clock.set(w.past_at)
    aapi.relogin(w.owner)
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")


# ---------------------------------------------------------------- 지운 뒤


def test_after_deleting_the_season_is_404_everywhere(m: Manage, aapi: AnswerApi, w: MW) -> None:
    g = guest(aapi)
    aapi.answer(w.owner, w.code, w.q(0), "주인 답")
    deleted(m, w)
    assert_error(aapi.get_season(w.owner.token, w.id), 404, "not_found")
    assert_error(aapi.invite(w.code), 404, "not_found")
    assert_error(aapi.summary(w.owner.token, w.code), 404, "not_found")
    assert_error(aapi.answers_page(w.owner.token, w.code), 404, "not_found")
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(1), "body": "x"})
    assert_error(r, 404, "not_found")
    new = (aapi.clock() + timedelta(days=9)).isoformat()
    assert_error(aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new}), 404, "not_found")
    assert_error(
        aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"}), 404, "not_found"
    )
    assert w.id not in [s["id"] for s in aapi.seasons_all(w.owner.token)]
    for r in m.all_endpoints(w.owner.token, w.id, w.q(1)):
        assert_error(r, 404, "not_found")


async def test_deleting_twice_is_404_and_deleted_at_stays(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    deleted(m, w)
    first = (await season_row(auth_db, w.id))["deleted_at"]
    clock.advance(timedelta(hours=1))
    assert_error(m.delete_season(w.owner.token, w.id), 404, "not_found")
    assert (await season_row(auth_db, w.id))["deleted_at"] == first


def test_the_owner_can_still_delete_their_answer_in_a_deleted_season(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    a = aapi.answer(w.owner, w.code, w.q(0), "주인 답")
    deleted(m, w)
    assert aapi.delete_answer(w.owner.token, a["id"]).status_code == 204
