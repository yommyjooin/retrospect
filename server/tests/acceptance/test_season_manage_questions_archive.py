"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → 보관(`archived: true`),
다시 보이기(`archived: false`), "`DELETE /seasons/{season_id}/questions/{question_id}`", "마지막
질문",
"시즌 관리 경계"의 보관·지우기·다시 보이기 줄. (보이는 답 0 검사는
`test_season_manage_last_visible.py`.)

- 보관 순서: ① invalid_body ② 이미 보관이면 `200`(바뀌는 것 없음) ③ 공개 뒤 질문 `409
  reveal_question`
  ④ 마지막 질문 `409 last_question` ⑤ 보이는 답 0 검사. 공개 전·후·지난 시즌·닫힌 시즌 모두 받는다.
- 다시 보이기 순서: ① invalid_body ② 이미 보이면 `200` ③ 지난 시즌 `409 season_past` ④ 닫힌 시즌
  `409 season_closed` ⑤ 공개 전 질문이고 보이는 공개 전 질문이 이미 30개 `409 too_many_questions`.
  같은 글 검사는 하지 않는다.
- 지우기 순서: ① 공개 뒤 질문 `409 reveal_question` ② 마지막 질문 `409 last_question` ③ 보이는 답 0
  검사.
  보관한 질문도 지운다. 공개 전·후·지난 시즌·닫힌 시즌 모두 받는다. 지운 질문은 어느 질문 목록에도
  없고
  다시 지우면 `404`, 되돌리지 않는다. 답 행은 그대로 남는다.
- 마지막 질문: 대상이 보이는 공개 전 질문이고 보이는 공개 전 질문이 그것 하나뿐. 보관한 질문을
  지우는
  요청은 걸리지 않는다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AFTER, AnswerApi
from tests.acceptance.support_season_manage import (
    ARCHIVE,
    DELETE,
    MW,
    US,
    Manage,
    answer_rows_full,
    assert_error,
    detail_of,
    detail_ok,
    make_mw,
    question_states,
)


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def move(aapi: AnswerApi, clock: FakeClock, w: MW, when: str) -> None:
    at = {
        "before-reveal": w.reveal_at - US,
        "at-reveal": w.reveal_at,
        "after-reveal": w.reveal_at + timedelta(days=3),
        "past-season": w.past_at,
    }[when]
    clock.set(at)
    aapi.relogin(w.owner)


WHEN = ["before-reveal", "at-reveal", "after-reveal", "past-season"]


# ================================================================ 보관


async def test_archiving_sets_state_archived_and_keeps_the_question_in_the_detail(
    m: Manage, w: MW, auth_db: Any
) -> None:
    got = detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    q = next(q for q in got["questions"] if q["id"] == w.q(1))
    assert q["archived"] is True
    assert (await question_states(auth_db, w.id))[w.q(1)] == "archived"


@pytest.mark.parametrize("when", WHEN)
def test_archiving_works_before_and_after_reveal_and_in_a_past_season(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, when: str
) -> None:
    move(aapi, clock, w, when)
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))


def test_archiving_works_in_a_closed_season(m: Manage, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    assert detail_ok(m.archive(w.owner.token, w.id, w.q(1)))["closed"] is True


async def test_archiving_an_archived_question_again_is_200_and_changes_nothing(
    m: Manage, w: MW, auth_db: Any
) -> None:
    first = detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    before = await dump_database(auth_db)
    assert detail_ok(m.archive(w.owner.token, w.id, w.q(1))) == first
    assert await dump_database(auth_db) == before


def test_already_archived_comes_before_last_question(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["하나", "둘"])
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    # 이제 "하나"만 보이는 공개 전 질문이지만, 이미 보관한 "둘"을 다시 보관하면 200이다.
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))


async def test_archiving_a_reveal_question_is_409_reveal_question(
    m: Manage, w: MW, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    assert_error(m.archive(w.owner.token, w.id, w.q(3)), 409, "reveal_question")
    assert await dump_database(auth_db) == before


def test_reveal_question_is_checked_after_reveal_too(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    move(aapi, clock, w, "after-reveal")
    assert_error(m.archive(w.owner.token, w.id, w.q(3)), 409, "reveal_question")


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
async def test_hiding_the_only_visible_before_question_is_last_question_even_with_a_reveal_question(
    m: Manage, aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    w = make_mw(aapi, ["하나뿐", {"text": "공개일", "answer_phase": AFTER}])
    before = await dump_database(auth_db)
    assert_error(m.hide_question(action, w.owner.token, w.id, w.q(0)), 409, "last_question")
    assert await dump_database(auth_db) == before


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
def test_a_question_becomes_last_when_the_others_are_archived_or_deleted(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    w = make_mw(aapi, ["하나", "둘", "셋"])
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(2)))
    assert_error(m.hide_question(action, w.owner.token, w.id, w.q(0)), 409, "last_question")


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
def test_reveal_question_comes_before_last_question(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    w = make_mw(aapi, ["하나뿐", {"text": "공개일", "answer_phase": AFTER}])
    assert_error(m.hide_question(action, w.owner.token, w.id, w.q(1)), 409, "reveal_question")


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
def test_last_question_comes_before_the_visible_answer_check(
    m: Manage, aapi: AnswerApi, clock: FakeClock, action: str
) -> None:
    w = make_mw(aapi, ["하나뿐", {"text": "공개일", "answer_phase": AFTER}])
    aapi.answer(aapi.person("유일답손님"), w.code, w.q(0), "유일한 답")
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(m.hide_question(action, w.owner.token, w.id, w.q(0)), 409, "last_question")


def test_two_visible_before_questions_can_lose_one(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["하나", "둘"])
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))


# ================================================================ 다시 보이기


async def test_unarchiving_sets_state_visible(m: Manage, w: MW, auth_db: Any) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    got = detail_ok(m.unarchive(w.owner.token, w.id, w.q(1)))
    assert next(q for q in got["questions"] if q["id"] == w.q(1))["archived"] is False
    assert (await question_states(auth_db, w.id))[w.q(1)] == "visible"
    assert detail_of(m.api, w) == got


async def test_unarchiving_a_visible_question_is_200_and_changes_nothing(
    m: Manage, w: MW, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(3)))
    assert await dump_database(auth_db) == before


@pytest.mark.parametrize("when", ["before-reveal", "at-reveal", "after-reveal"])
def test_unarchiving_works_before_and_after_reveal(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, when: str
) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    move(aapi, clock, w, when)
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(1)))


async def test_unarchiving_in_a_past_season_is_409_season_past(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    clock.set(w.past_at - US)
    aapi.relogin(w.owner)
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    clock.set(w.past_at)
    before = await dump_database(auth_db)
    assert_error(m.unarchive(w.owner.token, w.id, w.q(1)), 409, "season_past")
    assert await dump_database(auth_db) == before


def test_already_visible_comes_before_season_past(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    move(aapi, clock, w, "past-season")
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(1)))


async def test_unarchiving_in_a_closed_season_is_409_season_closed(
    m: Manage, w: MW, auth_db: Any
) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    assert_error(m.unarchive(w.owner.token, w.id, w.q(1)), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_season_past_comes_before_season_closed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.close(w.owner.token, w.id))
    move(aapi, clock, w, "past-season")
    assert_error(m.unarchive(w.owner.token, w.id, w.q(1)), 409, "season_past")


def _thirty_visible(m: Manage, aapi: AnswerApi) -> MW:
    w = make_mw(aapi, ["첫 질문", {"text": "공개일", "answer_phase": AFTER}])
    for i in range(29):
        detail_ok(m.add_question(w.owner.token, w.id, {"text": f"채움 {i}"}), 201)
    return w


def test_unarchiving_with_29_visible_before_questions_is_200_and_with_30_too_many(
    m: Manage, aapi: AnswerApi
) -> None:
    w = _thirty_visible(m, aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))  # 29개
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(0)))  # 30개
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))  # 29개
    detail_ok(m.add_question(w.owner.token, w.id, {"text": "새 서른째"}), 201)  # 30개
    assert_error(m.unarchive(w.owner.token, w.id, w.q(0)), 409, "too_many_questions")


def test_season_closed_comes_before_too_many(m: Manage, aapi: AnswerApi) -> None:
    w = _thirty_visible(m, aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))
    detail_ok(m.add_question(w.owner.token, w.id, {"text": "새 서른째"}), 201)
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(m.unarchive(w.owner.token, w.id, w.q(0)), 409, "season_closed")


def test_unarchiving_does_not_check_for_the_same_text(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["같은 글", "다른 글"])
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))
    detail_ok(m.add_question(w.owner.token, w.id, {"text": "같은 글"}), 201)
    got = detail_ok(m.unarchive(w.owner.token, w.id, w.q(0)))
    texts = [q["text"] for q in got["questions"] if not q["archived"]]
    assert texts.count("같은 글") == 2


# ================================================================ 지우기


async def test_deleting_sets_state_deleted_and_hides_the_question_everywhere(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    got = detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    assert w.q(1) not in [q["id"] for q in got["questions"]]
    assert (await question_states(auth_db, w.id))[w.q(1)] == "deleted"
    assert w.q(1) not in [q["id"] for q in detail_of(aapi, w)["questions"]]
    assert w.q(1) not in aapi.invite(w.code).text
    assert w.q(1) not in aapi.list_seasons(w.owner.token).text
    assert w.q(1) not in aapi.summary(w.owner.token, w.code).text


@pytest.mark.parametrize("when", WHEN)
def test_deleting_works_before_and_after_reveal_and_in_a_past_season(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, when: str
) -> None:
    move(aapi, clock, w, when)
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))


def test_deleting_works_in_a_closed_season(m: Manage, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))


def test_an_archived_question_can_be_deleted(m: Manage, w: MW) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    got = detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    assert w.q(1) not in [q["id"] for q in got["questions"]]


def test_deleting_an_archived_question_is_not_a_last_question_case(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi, ["남을 하나", "보관할 둘"])
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    # 보이는 공개 전 질문은 "남을 하나" 하나뿐이지만, 지우는 것은 보관한 질문이다.
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))


async def test_deleting_a_reveal_question_is_409_reveal_question(
    m: Manage, w: MW, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    assert_error(m.delete_question(w.owner.token, w.id, w.q(3)), 409, "reveal_question")
    assert await dump_database(auth_db) == before


async def test_deleting_twice_is_404_and_there_is_no_way_back(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    assert_error(m.delete_question(w.owner.token, w.id, w.q(1)), 404, "not_found")
    assert_error(m.unarchive(w.owner.token, w.id, w.q(1)), 404, "not_found")
    assert (await question_states(auth_db, w.id))[w.q(1)] == "deleted"


async def test_answer_rows_of_a_deleted_question_stay(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = aapi.person("남는답손님")
    aapi.answer(g, w.code, w.q(0), "다른 질문 답")
    kept = aapi.answer(g, w.code, w.q(1), "지울 질문 답")
    before = await answer_rows_full(auth_db, w.id)
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    after = await answer_rows_full(auth_db, w.id)
    assert after == before
    assert kept["id"] in {str(r["id"]) for r in after}


async def test_question_rows_and_texts_of_deleted_questions_stay(
    m: Manage, w: MW, auth_db: Any
) -> None:
    from tests.acceptance.support_season_manage import question_row

    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    row = await question_row(auth_db, w.q(1))
    assert row["text"] == "질문 나"
    assert row["state"] == "deleted"
