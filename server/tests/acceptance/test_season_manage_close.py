"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "`POST /seasons/{id}/close`",
"`POST /seasons/{id}/reopen`", "닫힌 시즌에서 막히는 것", "시즌 관리 경계"의 닫기·닫힌 시즌 줄,
`PUT /seasons/{id}/reveal-at` 3a, `contracts/answers.md` "닫힌 시즌·보관한 질문 (#280)".

- 닫기: ① 지난 시즌 `409 season_past`(이미 닫혔어도) ② 이미 닫혔으면 `200`(`closed_at` 그대로).
  성공: `closed_at = clock()`.
  공개 전·후 모두, 남의 답이 없어도 받는다.
- 다시 열기: ① 열린 시즌이면 `200` ② 공개 `409 season_revealed`. 성공: `closed_at`이 `NULL`.
- 닫힌 시즌에서 막히는 것: 질문 더하기·글 고치기·다시 보이기(`409 season_closed`), 공개일 바꾸기(3
  다음
  3a), 새 답(6단계 다음 6a), `PATCH`의 `is_private: false`와 `body` 키가 있는 모든 요청
  (⑤b, #426 Q-426a. 앞 판 #353은 나만 보는 답의 저장을 받았다).
- 막히지 않는 것: 읽기, 나만 보기(`{"is_private": true}`만), 답 지우기, 이름 고치기, 보관·지우기,
  "누가" 바꾸기, 시즌 닫기·지우기.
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
    US,
    Manage,
    assert_error,
    detail_ok,
    make_mw,
    season_row,
)
from tests.acceptance.support_visible import force_private, set_deleted_at


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def guest(aapi: AnswerApi) -> Person:
    return aapi.person(f"손님{uuid.uuid4().hex[:8]}")


def at(aapi: AnswerApi, clock: FakeClock, when: Any, *people: Person) -> None:
    clock.set(when)
    for p in people:
        aapi.relogin(p)


# ================================================================ 닫기


async def test_closing_sets_closed_at_to_now_and_returns_closed_true(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    got = detail_ok(m.close(w.owner.token, w.id))
    assert got["closed"] is True
    assert (await season_row(auth_db, w.id))["closed_at"] == aapi.clock()
    assert {k: v for k, v in got.items() if k != "closed"} == {
        k: v for k, v in w.season.items() if k != "closed"
    }


async def test_closing_a_closed_season_again_is_200_and_keeps_closed_at(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    first = (await season_row(auth_db, w.id))["closed_at"]
    clock.advance(timedelta(hours=3))
    before = await dump_database(auth_db)
    assert detail_ok(m.close(w.owner.token, w.id))["closed"] is True
    assert (await season_row(auth_db, w.id))["closed_at"] == first
    assert await dump_database(auth_db) == before


@pytest.mark.parametrize("when", ["before", "at-reveal", "after"])
def test_closing_works_before_and_after_reveal_without_others_answers(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, when: str
) -> None:
    t = {"before": w.reveal_at - US, "at-reveal": w.reveal_at, "after": w.reveal_at + timedelta(5)}
    at(aapi, clock, t[when], w.owner)
    assert detail_ok(m.close(w.owner.token, w.id))["closed"] is True


def test_one_microsecond_before_the_past_season_time_closing_is_200(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    at(aapi, clock, w.past_at - US, w.owner)
    detail_ok(m.close(w.owner.token, w.id))


async def test_at_the_past_season_time_closing_is_409_season_past(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    at(aapi, clock, w.past_at, w.owner)
    before = await dump_database(auth_db)
    assert_error(m.close(w.owner.token, w.id), 409, "season_past")
    assert await dump_database(auth_db) == before


async def test_closing_a_closed_past_season_is_409_season_past_not_200(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    at(aapi, clock, w.past_at - US, w.owner)
    detail_ok(m.close(w.owner.token, w.id))
    first = (await season_row(auth_db, w.id))["closed_at"]
    at(aapi, clock, w.past_at)  # 세션은 그대로 쓴다(60초 안 재로그인은 429)
    before = await dump_database(auth_db)
    assert_error(m.close(w.owner.token, w.id), 409, "season_past")
    assert (await season_row(auth_db, w.id))["closed_at"] == first
    assert await dump_database(auth_db) == before


# ================================================================ 다시 열기


async def test_reopening_sets_closed_at_back_to_null(m: Manage, w: MW, auth_db: Any) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    got = detail_ok(m.reopen(w.owner.token, w.id))
    assert got["closed"] is False
    assert (await season_row(auth_db, w.id))["closed_at"] is None


async def test_reopening_an_open_season_is_200_and_changes_nothing(
    m: Manage, w: MW, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    assert detail_ok(m.reopen(w.owner.token, w.id))["closed"] is False
    assert await dump_database(auth_db) == before


def test_an_open_season_reopen_is_200_even_after_reveal(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    at(aapi, clock, w.reveal_at, w.owner)
    detail_ok(m.reopen(w.owner.token, w.id))


def test_one_microsecond_before_reveal_reopening_is_200(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    at(aapi, clock, w.reveal_at - US, w.owner)
    assert detail_ok(m.reopen(w.owner.token, w.id))["closed"] is False


async def test_at_reveal_reopening_a_closed_season_is_409_season_revealed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    at(aapi, clock, w.reveal_at, w.owner)
    before = await dump_database(auth_db)
    assert_error(m.reopen(w.owner.token, w.id), 409, "season_revealed")
    assert (await season_row(auth_db, w.id))["closed_at"] is not None
    assert await dump_database(auth_db) == before


# ================================================================ 닫힌 시즌: 관리 쪽


def test_a_closed_season_blocks_adding_editing_and_unarchiving_questions(m: Manage, w: MW) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(2)))
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(m.add_question(w.owner.token, w.id, {"text": "새"}), 409, "season_closed")
    assert_error(m.edit_text(w.owner.token, w.id, w.q(0), "고침"), 409, "season_closed")
    assert_error(m.unarchive(w.owner.token, w.id, w.q(2)), 409, "season_closed")


def test_a_closed_season_still_allows_rename_archive_delete_question_and_visibility(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.rename(w.owner.token, w.id, {"title": "닫힌 뒤 이름"}))
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(2)))
    r = aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"})
    assert r.status_code == 200, r.text
    assert r.json()["season"]["closed"] is True
    r = aapi.put_visibility(w.owner.token, w.id, {"visibility": "link"})
    assert r.status_code == 200, r.text


async def test_changing_reveal_at_of_a_closed_season_is_409_season_closed(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    new = (aapi.clock() + timedelta(days=9)).isoformat()
    assert_error(aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new}), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_season_closed_on_reveal_at_comes_after_revealed_and_before_the_body(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(aapi.put_reveal_at_raw(w.owner.token, w.id, b"{"), 409, "season_closed")
    assert_error(
        aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": "bad"}), 409, "season_closed"
    )
    at(aapi, clock, w.reveal_at, w.owner)
    new = (aapi.clock() + timedelta(days=9)).isoformat()
    assert_error(
        aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new}), 409, "season_revealed"
    )


def test_after_reopening_reveal_at_can_change_again(m: Manage, aapi: AnswerApi, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.reopen(w.owner.token, w.id))
    new = (aapi.clock() + timedelta(days=9)).isoformat()
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new})
    assert r.status_code == 200, r.text


def test_reads_still_work_in_a_closed_season(m: Manage, aapi: AnswerApi, w: MW) -> None:
    g = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "답")
    detail_ok(m.close(w.owner.token, w.id))
    assert aapi.invite(w.code).status_code == 200
    assert aapi.summary_ok(g, w.code)["season"]["closed"] is True
    assert len(aapi.answers_all(g, w.code)) == 1
    detail_ok(aapi.get_season(w.owner.token, w.id))


def test_a_closed_season_is_still_revealed_at_reveal_at(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    g = guest(aapi)
    h = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "G 답")
    aapi.answer(h, w.code, w.q(0), "H 답")
    detail_ok(m.close(w.owner.token, w.id))
    at(aapi, clock, w.reveal_at, g)
    bodies = {a["body"] for a in aapi.answers_all(g, w.code)}
    assert bodies == {"G 답", "H 답"}


# ================================================================ 닫힌 시즌: 답 쪽


async def test_a_new_answer_in_a_closed_season_is_409_season_closed_and_saves_nothing(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = guest(aapi)
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(0), "body": "닫힌 뒤 답"})
    assert_error(r, 409, "season_closed")
    r = aapi.post_answer(w.owner.token, w.code, {"question_id": w.q(0), "body": "주인도"})
    assert_error(r, 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_after_reopening_a_new_answer_is_201(m: Manage, aapi: AnswerApi, w: MW) -> None:
    g = guest(aapi)
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.reopen(w.owner.token, w.id))
    aapi.answer(g, w.code, w.q(0), "다시 연 뒤 답")


def test_answer_checks_up_to_body_come_before_season_closed(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    g = guest(aapi)
    nameless = aapi.person()
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(aapi.post_answer_raw(g.token, w.code, b"[]"), 400, "invalid_body")
    r = aapi.post_answer(nameless.token, w.code, {"question_id": w.q(0), "body": "x"})
    assert_error(r, 409, "nickname_required")
    r = aapi.post_answer(g.token, w.code, {"question_id": str(uuid.uuid4()), "body": "x"})
    assert_error(r, 400, "invalid_question")
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(0), "body": "   "})
    assert_error(r, 400, "invalid_answer_body")


def test_season_closed_comes_before_question_not_open_and_already_answered(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    g = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "먼저 답")
    detail_ok(m.close(w.owner.token, w.id))
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(3), "body": "공개 전 공개일 질문"})
    assert_error(r, 409, "season_closed")
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(0), "body": "또"})
    assert_error(r, 409, "season_closed")


def test_season_closed_comes_before_not_participant_after_reveal(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    stranger = guest(aapi)
    detail_ok(m.close(w.owner.token, w.id))
    at(aapi, clock, w.reveal_at, stranger)
    r = aapi.post_answer(stranger.token, w.code, {"question_id": w.q(3), "body": "뒤"})
    assert_error(r, 409, "season_closed")


def test_answering_a_deleted_closed_season_is_404(m: Manage, aapi: AnswerApi, w: MW) -> None:
    g = guest(aapi)
    aapi.answer(w.owner, w.code, w.q(0), "주인 답")
    detail_ok(m.close(w.owner.token, w.id))
    assert m.delete_season(w.owner.token, w.id).status_code == 204
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(1), "body": "x"})
    assert_error(r, 404, "not_found")


@pytest.mark.parametrize(
    "body",
    [{"body": "고친 글"}, {"is_private": False}, {"is_private": False, "body": "x"}],
    ids=["edit", "republish", "republish-with-body"],
)
async def test_editing_or_republishing_in_a_closed_season_is_409_season_closed(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any, body: dict[str, Any]
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "원래 글")
    if body.get("is_private") is False:
        # g의 하나뿐인 보이는 답이라 API로는 409(12-15 #420): DB로 나만 보는 답으로 둔다.
        await force_private(auth_db, a["id"])
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    assert_error(aapi.patch_answer(g.token, a["id"], body), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_is_private_false_on_an_already_shown_answer_is_also_season_closed(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "남긴 답")
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(aapi.patch_answer(g.token, a["id"], {"is_private": False}), 409, "season_closed")


@pytest.mark.parametrize(
    "body",
    [{"body": "저장"}, {"is_private": True, "body": "저장"}],
    ids=["save", "save-and-is-private-true"],
)
async def test_saving_a_private_answer_with_a_body_in_a_closed_season_is_409_season_closed(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any, body: dict[str, Any]
) -> None:
    # #426(Q-426a 12-15 대표): 나만 보는 답의 저장도 닫힌 시즌에서는 거절한다(앞 판 #353은 200).
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "원래")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    assert_error(aapi.patch_answer(g.token, a["id"], body), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_hiding_with_is_private_true_only_is_200_in_a_closed_season(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "원래")
    b = aapi.answer(g, w.code, w.q(1), "남는 답")
    detail_ok(m.close(w.owner.token, w.id))
    item = aapi.set_private(g, a["id"], True)
    assert item["body"] == "원래"
    aapi.set_private(g, a["id"], True)  # 같은 값도 200
    # 남은 하나는 마지막 보이는 답: 닫힌 시즌 공개 전에도 `409`(12-15 #420).
    r = aapi.patch_answer(g.token, b["id"], {"is_private": True})
    assert_error(r, 409, "last_visible_answer")


def test_deleting_an_answer_is_204_in_a_closed_season(m: Manage, aapi: AnswerApi, w: MW) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "원래")
    b = aapi.answer(g, w.code, w.q(1), "남는 답")
    detail_ok(m.close(w.owner.token, w.id))
    assert aapi.delete_answer(g.token, a["id"]).status_code == 204
    # 남은 하나는 마지막 보이는 답: 공개 전에도 `409`(12-15 #420).
    assert_error(aapi.delete_answer(g.token, b["id"]), 409, "last_visible_answer")


def test_answer_patch_checks_before_season_closed_still_come_first(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "원래")
    detail_ok(m.close(w.owner.token, w.id))
    other = guest(aapi)
    assert_error(aapi.patch_answer(other.token, a["id"], {"body": "x"}), 404, "not_found")
    assert_error(aapi.patch_answer(g.token, a["id"], {}), 400, "invalid_body")
    assert_error(aapi.patch_answer(g.token, a["id"], {"body": ""}), 400, "invalid_answer_body")


async def test_season_deleted_comes_before_season_closed_on_patch(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "원래")
    detail_ok(m.close(w.owner.token, w.id))
    await set_deleted_at(auth_db, w.id, aapi.clock())
    assert_error(aapi.patch_answer(g.token, a["id"], {"body": "x"}), 409, "season_deleted")


def test_season_closed_comes_before_solo_season_on_patch(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, visibility="private")
    a = aapi.answer(w.owner, w.code, w.q(0), "혼자 답")
    detail_ok(m.close(w.owner.token, w.id))
    r = aapi.patch_answer(w.owner.token, a["id"], {"body": "x"})
    assert_error(r, 409, "season_closed")
    # #426(Q-426a): `body`가 있으면 `is_private: true`가 있어도 ⑤b에서 걸린다(⑥보다 먼저).
    r = aapi.patch_answer(w.owner.token, a["id"], {"is_private": True, "body": "x"})
    assert_error(r, 409, "season_closed")
    r = aapi.patch_answer(w.owner.token, a["id"], {"is_private": True})
    assert_error(r, 409, "solo_season")


def test_season_closed_comes_before_last_visible_answer_on_patch(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "하나뿐")
    detail_ok(m.close(w.owner.token, w.id))
    at(aapi, clock, w.reveal_at, g)
    assert_error(aapi.patch_answer(g.token, a["id"], {"body": "x"}), 409, "season_closed")
    # #426(Q-426a): 고친 글과 함께 나만 보기는 ⑤b에서 걸린다(⑦보다 먼저).
    r = aapi.patch_answer(g.token, a["id"], {"is_private": True, "body": "x"})
    assert_error(r, 409, "season_closed")
    r = aapi.patch_answer(g.token, a["id"], {"is_private": True})
    assert_error(r, 409, "last_visible_answer")
    assert_error(aapi.delete_answer(g.token, a["id"]), 409, "last_visible_answer")


def test_closed_season_boundary_example_from_the_contract(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "하나")
    b = aapi.answer(g, w.code, w.q(1), "둘")
    detail_ok(m.close(w.owner.token, w.id))
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(2), "body": "셋"})
    assert_error(r, 409, "season_closed")
    assert_error(aapi.patch_answer(g.token, a["id"], {"body": "고침"}), 409, "season_closed")
    aapi.set_private(g, a["id"], True)
    # b는 이제 마지막 보이는 답: 공개 전에도 지울 수 없다(12-15 #420).
    assert_error(aapi.delete_answer(g.token, b["id"]), 409, "last_visible_answer")
    detail_ok(m.reopen(w.owner.token, w.id))
    aapi.answer(g, w.code, w.q(2), "셋")
    assert aapi.delete_answer(g.token, b["id"]).status_code == 204
