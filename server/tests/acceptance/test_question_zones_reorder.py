"""계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)" → "`PATCH
/seasons/{season_id}/questions/{question_id}`: 순서 바꾸기 (`{"zone_index"}`)", "질문 구역과
순서의 경계"의 순서 바꾸기·보관한 질문의 순서 줄.

- 구역 목록 = 대상과 같은 구역의 보이는 공개 전 질문(대상 포함), `position` 순. n = 길이.
- 검사 순서: ① `400 invalid_body` ② 공개 `409 season_revealed` ③ 닫힌 시즌 `409 season_closed`
  ④ 공개 뒤 질문 `409 reveal_question` ⑤ 보관한 질문 `409 question_locked` ⑥ `zone_index`가 JSON
  정수가 아니거나(불, `1.0`, 문자열, `null`) 1..n 밖이면 `400 invalid_zone_index`.
- 답이 달린 질문도 된다(Q-295c B).
- 성공: 대상이 구역 목록의 `zone_index`번째가 되고 다른 질문끼리 순서는 그대로. `zone_index` ≤
  n - 1이면 대상을 뺀 목록 L'의 `zone_index`번째 행 바로 앞, = n이면 L' 마지막 행 바로 뒤.
  같은 자리면 바뀌는 것 없음. `zone`, 글, `answer_phase`, `state`는 그대로. 가장 큰 `position`도
  그대로.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_season_manage import Manage, assert_error, detail_of
from tests.acceptance.support_visible import force_private
from tests.acceptance.support_zones import (
    US,
    ZW,
    assert_invariants,
    make_zw,
    move,
    ok,
    order,
    season_rows,
)

# past X, present P1 P2 P3, future F, 공개일 질문 R.
SPEC: list[tuple[str, str | None]] = [
    ("X", "past"),
    ("P1", "present"),
    ("P2", "present"),
    ("P3", "present"),
    ("F", "future"),
    ("R", None),
]


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> ZW:
    return make_zw(aapi, SPEC)


def mv(m: Manage, w: ZW, label: str, index: object) -> Any:
    return move(m, w, w.id_of(label), index)


# ---------------------------------------------------------------- 계약 경계의 예


def test_moving_the_last_of_three_to_index_1_puts_it_first_in_its_zone(m: Manage, w: ZW) -> None:
    got = ok(mv(m, w, "P3", 1))
    assert order(got, w) == ["X", "P3", "P1", "P2", "F", "R"]
    assert [q["position"] for q in got["questions"]] == [1, 2, 3, 4, 5, 6]


def test_moving_the_first_of_three_to_index_3_puts_it_last_in_its_zone(m: Manage, w: ZW) -> None:
    got = ok(mv(m, w, "P1", 3))
    assert order(got, w) == ["X", "P2", "P3", "P1", "F", "R"]


def test_moving_to_the_middle_puts_it_before_the_question_now_at_that_index(
    m: Manage, w: ZW
) -> None:
    got = ok(mv(m, w, "P1", 2))
    assert order(got, w) == ["X", "P2", "P1", "P3", "F", "R"]
    got = ok(mv(m, w, "P3", 2))
    assert order(got, w) == ["X", "P2", "P3", "P1", "F", "R"]


async def test_the_same_index_changes_nothing(m: Manage, w: ZW, auth_db: Any) -> None:
    before = await dump_database(auth_db)
    got = ok(mv(m, w, "P2", 2))
    assert order(got, w) == ["X", "P1", "P2", "P3", "F", "R"]
    assert await dump_database(auth_db) == before


async def test_reordering_keeps_zone_text_phase_state_and_the_top_position(
    m: Manage, w: ZW, auth_db: Any
) -> None:
    before = await season_rows(auth_db, w.id)
    got = ok(mv(m, w, "P3", 1))
    p3 = next(q for q in got["questions"] if q["id"] == w.id_of("P3"))
    assert (p3["zone"], p3["text"], p3["answer_phase"], p3["archived"]) == (
        "present",
        "P3",
        "before_reveal",
        False,
    )
    after = await season_rows(auth_db, w.id)
    assert len(after) == len(before)
    assert after[-1]["position"] == before[-1]["position"]
    assert_invariants(after)
    others = [r["id"] for r in after if r["id"] != w.id_of("P3")]
    assert others == [r["id"] for r in before if r["id"] != w.id_of("P3")]


def test_questions_of_other_zones_and_the_reveal_question_keep_their_positions(
    m: Manage, w: ZW
) -> None:
    got = ok(mv(m, w, "P1", 3))
    pos = {q["id"]: q["position"] for q in got["questions"]}
    for label in ("X", "F", "R"):
        assert pos[w.id_of(label)] == next(
            q["position"] for q in w.season["questions"] if q["id"] == w.id_of(label)
        )


def test_the_invite_shows_the_new_order(m: Manage, aapi: AnswerApi, w: ZW) -> None:
    ok(mv(m, w, "P3", 1))
    invite = aapi.invite(w.code).json()["season"]["questions"]
    assert [q["text"] for q in invite][:5] == ["X", "P3", "P1", "P2", "F"]


def test_a_zone_with_one_visible_question_accepts_only_index_1(m: Manage, w: ZW) -> None:
    ok(mv(m, w, "X", 1))
    assert_error(mv(m, w, "X", 2), 400, "invalid_zone_index")
    assert_error(mv(m, w, "F", 2), 400, "invalid_zone_index")


# ---------------------------------------------------------------- 보관·지운 질문


def test_contract_example_an_archived_question_keeps_its_place_right_after_its_neighbour(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("P1", "present"), ("X", "present"), ("P2", "present")])
    ok(m.archive(w.owner.token, w.id, w.id_of("X")))
    got = ok(mv(m, w, "P2", 1))
    assert order(got, w) == ["P2", "P1", "X"]
    assert [q["archived"] for q in got["questions"]] == [False, False, True]
    got = ok(m.unarchive(w.owner.token, w.id, w.id_of("X")))
    assert order(got, w) == ["P2", "P1", "X"]
    # 다시 보이게 한 뒤 구역 목록은 [P2, P1, X]다: X는 3번째다.
    got = ok(mv(m, w, "X", 3))
    assert order(got, w) == ["P2", "P1", "X"]
    got = ok(mv(m, w, "X", 1))
    assert order(got, w) == ["X", "P2", "P1"]


def test_archived_questions_are_not_counted_in_n(m: Manage, aapi: AnswerApi) -> None:
    w = make_zw(aapi, [("P1", "present"), ("X", "present"), ("P2", "present")])
    ok(m.archive(w.owner.token, w.id, w.id_of("X")))
    assert_error(mv(m, w, "P1", 3), 400, "invalid_zone_index")
    ok(mv(m, w, "P1", 2))


async def test_deleted_questions_are_not_counted_in_n_but_keep_their_rows(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_zw(aapi, [("P1", "present"), ("D", "present"), ("P2", "present")])
    ok(m.delete_question(w.owner.token, w.id, w.id_of("D")))
    assert_error(mv(m, w, "P1", 3), 400, "invalid_zone_index")
    got = ok(mv(m, w, "P1", 2))
    assert order(got, w) == ["P2", "P1"]
    rows = await season_rows(auth_db, w.id)
    assert_invariants(rows)
    assert len(rows) == 3


async def test_an_archived_question_is_question_locked(m: Manage, w: ZW, auth_db: Any) -> None:
    ok(m.archive(w.owner.token, w.id, w.id_of("P2")))
    before = await dump_database(auth_db)
    assert_error(mv(m, w, "P2", 1), 409, "question_locked")
    assert_error(mv(m, w, "P2", 99), 409, "question_locked")
    assert await dump_database(auth_db) == before


# ---------------------------------------------------------------- 답이 달린 질문 (Q-295c B)


@pytest.mark.parametrize("private", [False, True], ids=["public-answer", "private-answer"])
async def test_a_question_with_an_answer_can_be_reordered(
    m: Manage, aapi: AnswerApi, w: ZW, auth_db: Any, private: bool
) -> None:
    g = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    a = aapi.answer(g, w.code, w.id_of("P3"), "손님 답")
    if private:
        # 손님의 하나뿐인 답이라 API로는 409(12-15 #420): DB로 나만 보는 답으로 둔다.
        await force_private(auth_db, a["id"])
    got = ok(mv(m, w, "P3", 1))
    assert order(got, w)[1] == "P3"


# ---------------------------------------------------------------- invalid_zone_index


@pytest.mark.parametrize(
    "index",
    [0, -1, 4, 99, 2**63, True, False, 1.0, 2.5, "1", None, [1], {"i": 1}],
    ids=[
        "zero",
        "minus",
        "n-plus-1",
        "big",
        "huge",
        "true",
        "false",
        "float-1",
        "float",
        "string",
        "null",
        "list",
        "object",
    ],
)
async def test_an_index_outside_1_to_n_or_not_an_integer_is_invalid_zone_index(
    m: Manage, w: ZW, auth_db: Any, index: object
) -> None:
    before = await dump_database(auth_db)
    assert_error(mv(m, w, "P2", index), 400, "invalid_zone_index")
    assert await dump_database(auth_db) == before


def test_a_raw_float_with_zero_fraction_is_invalid_zone_index(m: Manage, w: ZW) -> None:
    r = m.patch_question_raw(w.owner.token, w.id, w.id_of("P2"), b'{"zone_index": 1.0}')
    assert_error(r, 400, "invalid_zone_index")


def test_the_reveal_question_is_reveal_question_before_the_index_check(m: Manage, w: ZW) -> None:
    assert_error(mv(m, w, "R", 1), 409, "reveal_question")
    assert_error(mv(m, w, "R", 0), 409, "reveal_question")


# ---------------------------------------------------------------- 공개·닫힌 시즌


def test_reordering_one_microsecond_before_reveal_is_200_and_at_reveal_is_season_revealed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    clock.set(w.reveal_at - US)
    aapi.relogin(w.owner)
    ok(mv(m, w, "P3", 1))
    clock.set(w.reveal_at)
    assert_error(mv(m, w, "P3", 3), 409, "season_revealed")
    assert_error(mv(m, w, "P3", 0), 409, "season_revealed")


async def test_a_closed_season_is_season_closed(m: Manage, w: ZW, auth_db: Any) -> None:
    ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    assert_error(mv(m, w, "P3", 1), 409, "season_closed")
    assert_error(mv(m, w, "P3", 0), 409, "season_closed")
    assert_error(mv(m, w, "R", 1), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_season_revealed_comes_before_season_closed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    ok(m.close(w.owner.token, w.id))
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(mv(m, w, "P3", 1), 409, "season_revealed")


@pytest.mark.parametrize(
    "body",
    [
        {"zone_index": 1, "zone": "past"},
        {"zone_index": 1, "text": "새 글"},
        {"zone_index": 1, "archived": False},
    ],
    ids=["with-zone", "with-text", "with-archived"],
)
def test_zone_index_with_another_bundle_key_is_invalid_body_even_after_reveal(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW, body: dict[str, Any]
) -> None:
    assert_error(m.patch_question(w.owner.token, w.id, w.id_of("P1"), body), 400, "invalid_body")
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(m.patch_question(w.owner.token, w.id, w.id_of("P1"), body), 400, "invalid_body")


def test_another_accounts_season_is_404(m: Manage, aapi: AnswerApi, w: ZW) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    assert_error(move(m, w, w.id_of("P1"), 1, token=other.token), 404, "not_found")


def test_detail_after_reordering_is_the_same_as_the_response(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    got = ok(mv(m, w, "P3", 1))
    assert detail_of(aapi, w)["questions"] == got["questions"]
