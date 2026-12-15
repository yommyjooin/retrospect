"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" →
"`PATCH /seasons/{season_id}/questions/{question_id}`"의 요청 모양과 글 고치기, "시즌 관리 경계"의
글 고치기 줄.

- 요청은 `{"text": str}` 또는 `{"archived": bool}`. 두 키 중 정확히 하나. 둘 다·둘 다
  없음·`archived`가
  JSON `true`/`false`가 아님 → `400 invalid_body`.
- 글 고치기 검사 순서: ① `400 invalid_body` ② 공개 `409 season_revealed` ③ 닫힌 시즌 `409
  season_closed`
  ④ 보관한 질문이거나 답 행이 하나라도(나만 보는 답 포함) `409 question_locked` ⑤ 글 규칙(더하기
  ④와 같다)
  `400 invalid_question_text` ⑥ 이 질문 말고 보이는 질문 중 같은 글 `409 duplicate_question`.
- 공개 뒤 질문의 글도 이 규칙으로 고친다. 성공: 글만 바뀐다(`position`, `answer_phase`, `state`
  그대로).
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AFTER, AnswerApi
from tests.acceptance.support_season_manage import (
    MW,
    US,
    Manage,
    assert_error,
    detail_of,
    detail_ok,
    make_mw,
    question_row,
)
from tests.acceptance.support_visible import force_private


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def edit(m: Manage, w: MW, i: int, text: object) -> Any:
    return m.edit_text(w.owner.token, w.id, w.q(i), text)


# ---------------------------------------------------------------- 요청 모양


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"text": "글", "archived": True},
        {"text": "글", "archived": False},
        {"archived": None},
        {"archived": 1},
        {"archived": 0},
        {"archived": "true"},
        {"archived": []},
        {"position": 2},
    ],
    ids=["none", "both-true", "both-false", "null", "one", "zero", "string", "list", "other-key"],
)
async def test_a_body_without_exactly_one_valid_key_is_invalid_body(
    m: Manage, w: MW, auth_db: Any, body: dict[str, Any]
) -> None:
    before = await dump_database(auth_db)
    assert_error(m.patch_question(w.owner.token, w.id, w.q(0), body), 400, "invalid_body")
    assert await dump_database(auth_db) == before


def test_invalid_body_comes_first_even_when_revealed_or_closed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    both = {"text": "글", "archived": True}
    assert_error(m.patch_question(w.owner.token, w.id, w.q(0), both), 400, "invalid_body")
    assert_error(m.patch_question(w.owner.token, w.id, w.q(0), {}), 400, "invalid_body")


# ---------------------------------------------------------------- 성공


async def test_editing_a_question_without_answers_changes_only_its_text(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    before = await question_row(auth_db, w.q(1))
    got = detail_ok(edit(m, w, 1, "  고친 질문 글  "))
    q = next(q for q in got["questions"] if q["id"] == w.q(1))
    assert q["text"] == "고친 질문 글"
    after = await question_row(auth_db, w.q(1))
    assert {k: v for k, v in after.items() if k != "text"} == {
        k: v for k, v in before.items() if k != "text"
    }
    assert after["text"] == "고친 질문 글"
    others = [x for x in got["questions"] if x["id"] != w.q(1)]
    assert others == [x for x in w.season["questions"] if x["id"] != w.q(1)]
    assert detail_of(aapi, w) == got


async def test_a_reveal_question_text_is_edited_before_reveal_and_stays_after_reveal(
    m: Manage, w: MW, auth_db: Any
) -> None:
    got = detail_ok(edit(m, w, 3, "새 공개일 질문"))
    q = got["questions"][3]
    assert (q["text"], q["answer_phase"]) == ("새 공개일 질문", AFTER)
    assert (await question_row(auth_db, w.q(3)))["answer_phase"] == AFTER


def test_editing_to_its_own_text_is_200(m: Manage, w: MW) -> None:
    detail_ok(edit(m, w, 0, "질문 가"))
    detail_ok(edit(m, w, 0, " 질문, 가! "))


@pytest.mark.parametrize("index", [0, 3], ids=["before-reveal", "after-reveal"])
def test_two_hundred_code_points_are_accepted_for_either_question_phase(
    m: Manage, aapi: AnswerApi, w: MW, index: int
) -> None:
    limit = "🎄" * 200
    got = detail_ok(edit(m, w, index, f" {limit} "))
    assert got["questions"][index]["text"] == limit
    assert detail_of(aapi, w) == got


@pytest.mark.parametrize("index", [0, 3], ids=["before-reveal", "after-reveal"])
def test_more_than_two_hundred_code_points_leaves_the_question_unchanged(
    m: Manage, aapi: AnswerApi, w: MW, index: int
) -> None:
    before = detail_of(aapi, w)
    assert_error(edit(m, w, index, "🎄" * 201), 400, "invalid_question_text")
    assert detail_of(aapi, w) == before


def test_a_long_question_saved_at_creation_can_be_read_and_edited(
    m: Manage, aapi: AnswerApi
) -> None:
    original = "가" * 200
    w = make_mw(aapi, [original])
    assert detail_of(aapi, w)["questions"][0]["text"] == original

    updated = "나" * 200
    detail_ok(edit(m, w, 0, updated))
    assert detail_of(aapi, w)["questions"][0]["text"] == updated


@pytest.mark.parametrize(
    "text",
    ["", "  ", None, 5, ["x"], "a\u0000"],
    ids=["empty", "spaces", "null", "int", "list", "nul"],
)
def test_a_bad_text_is_invalid_question_text(m: Manage, w: MW, text: object) -> None:
    assert_error(edit(m, w, 0, text), 400, "invalid_question_text")


def test_a_lone_surrogate_is_invalid_question_text(m: Manage, w: MW) -> None:
    r = m.patch_question_raw(w.owner.token, w.id, w.q(0), b'{"text": "\\ud800"}')
    assert_error(r, 400, "invalid_question_text")


def test_editing_to_another_visible_questions_text_is_duplicate(m: Manage, w: MW) -> None:
    assert_error(edit(m, w, 0, "질문 나"), 409, "duplicate_question")
    assert_error(edit(m, w, 0, "질문, 나?"), 409, "duplicate_question")
    assert_error(edit(m, w, 0, "공개일 질문"), 409, "duplicate_question")


def test_editing_to_an_archived_or_deleted_questions_text_is_200(m: Manage, w: MW) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(2)))
    detail_ok(edit(m, w, 0, "질문 나"))
    # 지운 질문의 글과 같은 글도 된다(다른 질문으로).
    detail_ok(edit(m, w, 0, "질문 다"))


def test_texts_whose_keys_are_empty_are_the_same_when_editing(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["???", "다른 질문"])
    assert_error(edit(m, w, 1, "!!"), 409, "duplicate_question")
    detail_ok(edit(m, w, 0, "!!"))  # 자기 자신과는 비교하지 않는다


# ---------------------------------------------------------------- ② 공개, ③ 닫힘


def test_one_microsecond_before_reveal_editing_is_200(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    clock.set(w.reveal_at - US)
    aapi.relogin(w.owner)
    detail_ok(edit(m, w, 0, "공개 직전 고침"))


@pytest.mark.parametrize("i", [0, 3], ids=["before-question", "reveal-question"])
async def test_at_reveal_editing_is_409_season_revealed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any, i: int
) -> None:
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    before = await dump_database(auth_db)
    assert_error(edit(m, w, i, "늦은 고침"), 409, "season_revealed")
    assert await dump_database(auth_db) == before


def test_season_revealed_comes_before_season_closed_locked_and_text(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    aapi.answer(aapi.person("잠금손님"), w.code, w.q(0), "답")
    detail_ok(m.close(w.owner.token, w.id))
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(edit(m, w, 0, ""), 409, "season_revealed")


async def test_editing_in_a_closed_season_is_409_season_closed(
    m: Manage, w: MW, auth_db: Any
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    assert_error(edit(m, w, 0, "닫힌 뒤 고침"), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_season_closed_comes_before_locked_text_and_duplicate(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    aapi.answer(aapi.person("잠금손님"), w.code, w.q(0), "답")
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(edit(m, w, 0, ""), 409, "season_closed")
    assert_error(edit(m, w, 1, "질문 다"), 409, "season_closed")


# ---------------------------------------------------------------- ④ 잠김


def test_a_question_with_an_answer_is_question_locked(m: Manage, aapi: AnswerApi, w: MW) -> None:
    aapi.answer(aapi.person("답한손님"), w.code, w.q(0), "답")
    assert_error(edit(m, w, 0, "답 있는 질문 고침"), 409, "question_locked")


def test_a_question_with_only_the_owners_answer_is_question_locked(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    aapi.answer(w.owner, w.code, w.q(0), "주인 답")
    assert_error(edit(m, w, 0, "주인 답 있는 질문"), 409, "question_locked")


async def test_a_single_private_answer_also_locks_the_question(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = aapi.person("나만손님")
    a = aapi.answer(g, w.code, w.q(0), "답")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    assert_error(edit(m, w, 0, "나만 보는 답 있는 질문"), 409, "question_locked")


async def test_after_the_only_answer_is_deleted_the_question_can_be_edited(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    g = aapi.person("지운손님")
    a = aapi.answer(g, w.code, w.q(0), "답")
    await force_private(auth_db, a["id"])  # 하나뿐인 보이는 답은 지울 수 없다(12-15 #420)
    assert aapi.delete_answer(g.token, a["id"]).status_code == 204
    detail_ok(edit(m, w, 0, "답 지운 뒤 고침"))


def test_an_archived_question_is_question_locked(m: Manage, w: MW) -> None:
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    assert_error(edit(m, w, 1, "보관한 질문 고침"), 409, "question_locked")


def test_question_locked_comes_before_invalid_text_and_duplicate(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    aapi.answer(aapi.person("답한손님"), w.code, w.q(0), "답")
    assert_error(edit(m, w, 0, ""), 409, "question_locked")
    assert_error(edit(m, w, 0, "x" * 201), 409, "question_locked")
    assert_error(edit(m, w, 0, "질문 나"), 409, "question_locked")


def test_invalid_question_text_comes_before_duplicate(m: Manage, w: MW) -> None:
    assert_error(edit(m, w, 0, "질문 나\u0000"), 400, "invalid_question_text")
