"""계약: `docs/architecture/contracts/seasons.md` "`POST /seasons/{season_id}/questions` (질문
더하기)"의 `zone`, "질문 구역과 순서 (#295)" → "구역 끝 자리", "`POST
/seasons/{season_id}/questions`의 `zone`", "position 불변식", "질문 구역과 순서의 경계".

- 요청 `{"text", "zone"(선택)}`. `zone`이 없거나 `null`이면 `"present"`. 구역 값이 아니면
  `400 invalid_zone`(검사 ④a: `invalid_question_text` 다음, `duplicate_question` 앞).
- 자리: 그 구역의 끝 자리. 대상을 뺀 공개 전 질문 행(어느 상태든) 중 구역 순위가 `z` 이하인 행이
  있으면 그중 가장 뒤 행의 바로 뒤, 없으면 가장 앞 공개 전 질문 행의 바로 앞. 그 뒤 1..N으로 다시
  매긴다(공개 뒤 질문 행도 든다). 더한 뒤 가장 큰 `position`은 더하기 전 + 1.
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi
from tests.acceptance.support_season_manage import Manage, assert_error, detail_of
from tests.acceptance.support_zones import (
    MISSING,
    US,
    ZW,
    add_in,
    assert_invariants,
    make_zw,
    ok,
    order,
    season_rows,
)

# 계약 경계의 시즌: past A, present B, future C(position 1-3), 공개일 질문 R(4).
ABCR: list[tuple[str, str | None]] = [("A", "past"), ("B", "present"), ("C", "future"), ("R", None)]


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> ZW:
    return make_zw(aapi, ABCR)


def positions(season: dict[str, Any]) -> list[int]:
    return [q["position"] for q in season["questions"]]


def by_text(season: dict[str, Any], text: str) -> dict[str, Any]:
    found: list[dict[str, Any]] = [q for q in season["questions"] if q["text"] == text]
    assert len(found) == 1, found
    return found[0]


# ---------------------------------------------------------------- 계약 경계의 예


def test_adding_a_past_question_puts_it_after_the_last_past_question(m: Manage, w: ZW) -> None:
    got = ok(add_in(m, w, "D", "past"), 201)
    assert order(got, w) == ["A", "D", "B", "C", "R"]
    assert positions(got) == [1, 2, 3, 4, 5]
    assert by_text(got, "D")["zone"] == "past"


def test_adding_a_future_question_puts_it_after_the_last_future_and_before_the_reveal_question(
    m: Manage, w: ZW
) -> None:
    got = ok(add_in(m, w, "E", "future"), 201)
    assert order(got, w) == ["A", "B", "C", "E", "R"]
    assert positions(got) == [1, 2, 3, 4, 5]


@pytest.mark.parametrize("zone", [MISSING, None, "present"], ids=["no-key", "null", "present"])
def test_adding_without_a_zone_or_with_null_puts_a_present_question_at_the_end_of_present(
    m: Manage, w: ZW, zone: object
) -> None:
    got = ok(add_in(m, w, "P", zone), 201)
    assert order(got, w) == ["A", "B", "P", "C", "R"]
    p = by_text(got, "P")
    assert (p["zone"], p["answer_phase"], p["position"]) == ("present", BEFORE, 3)


def test_adding_a_past_question_to_a_season_without_past_puts_it_right_before_the_first_before_reveal_row(  # noqa: E501
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("R", None), ("B", "present"), ("C", "future")])
    got = ok(add_in(m, w, "D", "past"), 201)
    # 공개일 질문이 맨 앞이어도 position 1이 아니라 첫 공개 전 질문 행(B)의 바로 앞이다.
    assert order(got, w) == ["R", "D", "B", "C"]
    assert positions(got) == [1, 2, 3, 4]


def test_adding_a_present_question_with_only_future_questions_goes_before_the_first_future(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("C", "future"), ("C2", "future"), ("R", None)])
    got = ok(add_in(m, w, "P", "present"), 201)
    assert order(got, w) == ["P", "C", "C2", "R"]


def test_adding_a_future_question_with_only_past_questions_goes_after_the_last_past(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("A", "past"), ("A2", "past")])
    got = ok(add_in(m, w, "F", "future"), 201)
    assert order(got, w) == ["A", "A2", "F"]


def test_a_reveal_question_between_zones_keeps_its_relative_place(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("A", "past"), ("R", None), ("C", "future")])
    got = ok(add_in(m, w, "D", "past"), 201)
    assert order(got, w) == ["A", "D", "R", "C"]
    got = ok(add_in(m, w, "P", "present"), 201)
    assert order(got, w) == ["A", "D", "P", "R", "C"]
    assert positions(got) == [1, 2, 3, 4, 5]


# ---------------------------------------------------------------- 어느 상태든 행이 자리를 지킨다


async def test_the_end_of_a_zone_counts_an_archived_question(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_zw(aapi, [("A", "past"), ("A2", "past"), ("B", "present")])
    ok(m.archive(w.owner.token, w.id, w.id_of("A2")))
    got = ok(add_in(m, w, "D", "past"), 201)
    assert order(got, w) == ["A", "A2", "D", "B"]
    assert [q["archived"] for q in got["questions"]] == [False, True, False, False]
    assert_invariants(await season_rows(auth_db, w.id))


async def test_the_end_of_a_zone_counts_a_deleted_question_row(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_zw(aapi, [("A", "past"), ("A2", "past"), ("B", "present")])
    ok(m.delete_question(w.owner.token, w.id, w.id_of("A2")))
    got = ok(add_in(m, w, "D", "past"), 201)
    # 지운 질문은 응답에 없지만 행(position 2)은 남아 D는 그 뒤(position 3)다.
    assert order(got, w) == ["A", "D", "B"]
    assert positions(got) == [1, 3, 4]
    rows = await season_rows(auth_db, w.id)
    assert [r["text"] for r in rows] == ["A", "A2", "D", "B"]
    assert [r["state"] for r in rows] == ["visible", "deleted", "visible", "visible"]
    assert_invariants(rows)


async def test_rows_after_the_new_question_move_back_by_one_and_the_top_grows_by_one(
    m: Manage, w: ZW, auth_db: Any
) -> None:
    before = await season_rows(auth_db, w.id)
    got = ok(add_in(m, w, "D", "past"), 201)
    after = await season_rows(auth_db, w.id)
    assert len(after) == len(before) + 1
    assert after[-1]["position"] == before[-1]["position"] + 1
    old = {r["id"]: r["position"] for r in before}
    for r in after:
        if r["text"] == "D":
            continue
        assert r["position"] == old[r["id"]] + (1 if old[r["id"]] >= 2 else 0), r
    # 다른 행끼리의 순서는 그대로다(불변식 3).
    assert [r["id"] for r in after if r["text"] != "D"] == [r["id"] for r in before]
    assert_invariants(after)
    assert order(got, w) == ["A", "D", "B", "C", "R"]


def test_the_added_zone_shows_in_the_invite_and_the_participant_sees_the_same_order(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    ok(add_in(m, w, "D", "past"), 201)
    invite = aapi.invite(w.code).json()["season"]
    assert [q["position"] for q in invite["questions"]] == [1, 2, 3, 4, 5]
    texts = [q["text"] for q in invite["questions"] if q["answer_phase"] == BEFORE]
    assert texts == ["A", "D", "B", "C"]
    assert [q["zone"] for q in invite["questions"] if q["answer_phase"] == BEFORE] == [
        "past",
        "past",
        "present",
        "future",
    ]
    assert invite["questions"][-1]["answer_phase"] == AFTER


def test_adding_twice_to_the_same_zone_keeps_the_order_of_adding(m: Manage, w: ZW) -> None:
    ok(add_in(m, w, "D1", "past"), 201)
    got = ok(add_in(m, w, "D2", "past"), 201)
    assert order(got, w) == ["A", "D1", "D2", "B", "C", "R"]


# ---------------------------------------------------------------- invalid_zone


@pytest.mark.parametrize(
    "zone",
    ["Past", "today", "", "PRESENT", " past", 1, 0, True, False, ["past"], {"zone": "past"}],
    ids=[
        "capital",
        "today",
        "empty",
        "upper",
        "lead-space",
        "int-1",
        "int-0",
        "true",
        "false",
        "list",
        "object",
    ],
)
async def test_a_non_zone_value_is_400_invalid_zone_and_saves_nothing(
    m: Manage, w: ZW, auth_db: Any, zone: object
) -> None:
    before = await dump_database(auth_db)
    assert_error(add_in(m, w, "구역 틀림", zone), 400, "invalid_zone")
    assert await dump_database(auth_db) == before


def test_invalid_question_text_comes_before_invalid_zone(m: Manage, w: ZW) -> None:
    assert_error(add_in(m, w, "", "today"), 400, "invalid_question_text")
    assert_error(add_in(m, w, "가" * 201, 3), 400, "invalid_question_text")


def test_invalid_body_comes_before_invalid_zone(m: Manage, w: ZW) -> None:
    assert_error(m.add_question_raw(w.owner.token, w.id, b'["zone"]'), 400, "invalid_body")


def test_invalid_zone_comes_before_duplicate_question(m: Manage, w: ZW) -> None:
    assert_error(add_in(m, w, "A", "today"), 400, "invalid_zone")
    assert_error(add_in(m, w, "A", "past"), 409, "duplicate_question")


async def test_invalid_zone_comes_before_too_many_questions(m: Manage, aapi: AnswerApi) -> None:
    w = make_zw(aapi, [(f"질문 {i}", "present") for i in range(10)])
    for i in range(20):
        ok(add_in(m, w, f"채움 {i}"), 201)
    assert_error(add_in(m, w, "서른한째", "today"), 400, "invalid_zone")
    assert_error(add_in(m, w, "서른한째", "future"), 409, "too_many_questions")


def test_season_revealed_and_season_closed_come_before_invalid_zone(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    ok(m.close(w.owner.token, w.id))
    assert_error(add_in(m, w, "닫힘", "today"), 409, "season_closed")
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(add_in(m, w, "공개", "today"), 409, "season_revealed")


def test_adding_with_a_zone_one_microsecond_before_reveal_is_201_and_at_reveal_is_409(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    clock.set(w.reveal_at - US)
    aapi.relogin(w.owner)
    ok(add_in(m, w, "직전", "future"), 201)
    clock.set(w.reveal_at)
    assert_error(add_in(m, w, "공개 시각", "future"), 409, "season_revealed")


# ---------------------------------------------------------------- 행 상한과 구역


async def test_with_199_rows_and_a_reveal_question_last_the_new_question_takes_199_and_the_top_is_200(  # noqa: E501
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    import uuid

    from sqlalchemy import text

    w = make_zw(aapi, [("첫", "present"), ("R", None)])
    async with auth_db.begin() as conn:
        # R(position 2)을 199로 옮기고 그 사이를 지운 질문 행으로 채운다(1..199 모양).
        await conn.execute(
            text("UPDATE questions SET position = 199 WHERE id = :q"),
            {"q": uuid.UUID(w.id_of("R"))},
        )
        await conn.execute(
            text(
                "INSERT INTO questions (id, season_id, text, position, answer_phase, state, zone) "
                "VALUES (:id, :s, :t, :p, 'before_reveal', 'deleted', 'present')"
            ),
            [
                {"id": uuid.uuid4(), "s": uuid.UUID(w.id), "t": f"준비 {p}", "p": p}
                for p in range(2, 199)
            ],
        )
    got = ok(add_in(m, w, "이백째"), 201)
    assert by_text(got, "이백째")["position"] == 199
    assert by_text(got, "R")["position"] == 200
    assert_invariants(await season_rows(auth_db, w.id))
    assert_error(add_in(m, w, "이백한째", "past"), 409, "too_many_questions")


def test_detail_after_adding_is_the_same_as_the_add_response(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    got = ok(add_in(m, w, "D", "past"), 201)
    assert detail_of(aapi, w)["questions"] == got["questions"]
