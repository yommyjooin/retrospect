"""계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)" → "`PATCH
/seasons/{season_id}/questions/{question_id}`: 구역 바꾸기 (`{"zone"}`, `{"text", "zone"}`)",
"구역 끝 자리", "질문 구역과 순서의 경계"의 구역 바꾸기 줄.

검사 순서: ① `400 invalid_body` ② 공개 `409 season_revealed` ③ 닫힌 시즌 `409 season_closed`
④ 공개 뒤 질문 `409 reveal_question` ⑤ 보관한 질문 `409 question_locked`. `{"text", "zone"}`은
답 행이 하나라도 있으면(나만 보는 답 포함) `409 question_locked`. `{"zone"}`만은 답이 달린
질문도 받는다(Q-295c B) ⑥ `text`가 있으면 `400 invalid_question_text` ⑦ `zone`이 구역 값이
아니면(`null` 포함) `400 invalid_zone` ⑧ `text`가 있으면 `409 duplicate_question`.

성공 `200 {"season": SeasonDetail}`: 새 구역이 다르면 그 구역의 끝 자리로, 같으면 자리 그대로.
`text`가 있으면 글도 바뀐다(둘 다 바뀌거나 아무것도 안 바뀐다). `answer_phase`, `state`는
그대로. 구역 바꾸기는 가장 큰 `position`을 바꾸지 않는다.
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_season_manage import (
    Manage,
    assert_error,
    detail_of,
    missing_uuid,
)
from tests.acceptance.support_visible import force_private
from tests.acceptance.support_zones import (
    US,
    ZW,
    assert_invariants,
    make_zw,
    ok,
    order,
    season_rows,
    set_zone,
)

ABCR: list[tuple[str, str | None]] = [("A", "past"), ("B", "present"), ("C", "future"), ("R", None)]


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> ZW:
    return make_zw(aapi, ABCR)


def text_zone(m: Manage, w: ZW, label: str, text: object, zone: object) -> Any:
    return m.patch_question(w.owner.token, w.id, w.id_of(label), {"text": text, "zone": zone})


def q_of(season: dict[str, Any], w: ZW, label: str) -> dict[str, Any]:
    found: list[dict[str, Any]] = [q for q in season["questions"] if q["id"] == w.id_of(label)]
    assert len(found) == 1, found
    return found[0]


def guest_answers(aapi: AnswerApi, w: ZW, label: str) -> str:
    import uuid

    g = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    a = aapi.answer(g, w.code, w.id_of(label), "손님 답")
    return str(a["id"])


async def guest_answers_maybe_private(
    aapi: AnswerApi, w: ZW, label: str, engine: Any, *, private: bool
) -> None:
    """손님의 하나뿐인 답. `private`면 나만 보는 답으로 둔다(마지막 보이는 답이라 API로는 `409`,
    12-15 #420. DB로 준비한다)."""
    aid = guest_answers(aapi, w, label)
    if private:
        await force_private(engine, aid)


# ---------------------------------------------------------------- 성공


def test_contract_example_moving_a_past_question_to_future_puts_it_at_the_end_of_future(
    m: Manage, w: ZW
) -> None:
    got = ok(set_zone(m, w, w.id_of("A"), "future"))
    assert order(got, w) == ["B", "C", "A", "R"]
    assert [q["position"] for q in got["questions"]] == [1, 2, 3, 4]
    assert q_of(got, w, "A")["zone"] == "future"


def test_moving_a_future_question_to_past_puts_it_after_the_last_past(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("A", "past"), ("A2", "past"), ("B", "present"), ("C", "future")])
    got = ok(set_zone(m, w, w.id_of("C"), "past"))
    assert order(got, w) == ["A", "A2", "C", "B"]


def test_moving_to_a_zone_with_no_questions_uses_the_zone_end_rule(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("R", None), ("B", "present"), ("B2", "present")])
    got = ok(set_zone(m, w, w.id_of("B2"), "past"))
    # past 이하 순위의 행이 없으면 첫 공개 전 질문 행(B)의 바로 앞이다.
    assert order(got, w) == ["R", "B2", "B"]
    got = ok(set_zone(m, w, w.id_of("B2"), "future"))
    assert order(got, w) == ["R", "B", "B2"]


def test_moving_the_only_before_reveal_row_to_another_zone_puts_it_at_position_1(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("R", None), ("B", "present")])
    got = ok(set_zone(m, w, w.id_of("B"), "past"))
    # 대상을 뺀 공개 전 질문 행이 하나도 없으면 position 1이다("구역 끝 자리").
    assert order(got, w) == ["B", "R"]
    assert [q["position"] for q in got["questions"]] == [1, 2]
    assert q_of(got, w, "B")["zone"] == "past"


def test_sending_the_same_zone_keeps_the_place_and_does_not_move_to_the_end(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("A", "past"), ("B", "present"), ("B2", "present"), ("C", "future")])
    before = order(w.season, w)
    got = ok(set_zone(m, w, w.id_of("B"), "present"))
    assert order(got, w) == before
    got = ok(text_zone(m, w, "B", "B 고침", "present"))
    assert [q["id"] for q in got["questions"]] == [q["id"] for q in w.season["questions"]]
    assert q_of(got, w, "B")["text"] == "B 고침"


async def test_changing_the_zone_keeps_text_answer_phase_state_and_the_top_position(
    m: Manage, w: ZW, auth_db: Any
) -> None:
    before = await season_rows(auth_db, w.id)
    got = ok(set_zone(m, w, w.id_of("A"), "present"))
    a = q_of(got, w, "A")
    assert (a["text"], a["answer_phase"], a["archived"]) == ("A", "before_reveal", False)
    after = await season_rows(auth_db, w.id)
    assert len(after) == len(before)
    assert max(r["position"] for r in after) == max(r["position"] for r in before)
    assert [r["state"] for r in after] == ["visible"] * 4
    assert_invariants(after)
    # 다른 행끼리의 순서는 그대로다(불변식 3).
    others = [r["id"] for r in after if r["id"] != w.id_of("A")]
    assert others == [r["id"] for r in before if r["id"] != w.id_of("A")]
    assert order(got, w) == ["B", "A", "C", "R"]


def test_text_and_zone_together_change_both(m: Manage, w: ZW) -> None:
    got = ok(text_zone(m, w, "A", "  A 새 글  ", "future"))
    a = q_of(got, w, "A")
    assert (a["text"], a["zone"]) == ("A 새 글", "future")
    assert order(got, w) == ["B", "C", "A", "R"]


def test_text_and_zone_accepts_two_hundred_code_points_and_rejects_more(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    limit = "🎄" * 200
    got = ok(text_zone(m, w, "A", f" {limit} ", "future"))
    a = q_of(got, w, "A")
    assert (a["text"], a["zone"]) == (limit, "future")

    assert_error(text_zone(m, w, "A", limit + "🎄", "past"), 400, "invalid_question_text")
    assert detail_of(aapi, w) == got


def test_the_invite_shows_the_new_zone_and_order(m: Manage, aapi: AnswerApi, w: ZW) -> None:
    ok(set_zone(m, w, w.id_of("A"), "future"))
    invite = aapi.invite(w.code).json()["season"]["questions"]
    assert [q["text"] for q in invite[:3]] == ["B", "C", "A"]
    assert [q["zone"] for q in invite[:3]] == ["present", "future", "future"]


def test_an_archived_question_keeps_its_row_place_when_another_question_changes_zone(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("A", "past"), ("X", "past"), ("B", "present"), ("C", "future")])
    ok(m.archive(w.owner.token, w.id, w.id_of("X")))
    got = ok(set_zone(m, w, w.id_of("C"), "past"))
    # 끝 자리는 보관한 질문 X(어느 상태든)의 바로 뒤다.
    assert order(got, w) == ["A", "X", "C", "B"]


# ---------------------------------------------------------------- 답이 달린 질문 (Q-295c B)


@pytest.mark.parametrize("private", [False, True], ids=["public-answer", "private-answer"])
async def test_zone_only_on_a_question_with_an_answer_is_200(
    m: Manage, aapi: AnswerApi, w: ZW, auth_db: Any, private: bool
) -> None:
    await guest_answers_maybe_private(aapi, w, "A", auth_db, private=private)
    got = ok(set_zone(m, w, w.id_of("A"), "future"))
    assert q_of(got, w, "A")["zone"] == "future"
    assert q_of(got, w, "A")["has_answers"] is True


@pytest.mark.parametrize("private", [False, True], ids=["public-answer", "private-answer"])
async def test_text_and_zone_on_a_question_with_an_answer_is_question_locked_and_changes_nothing(
    m: Manage, aapi: AnswerApi, w: ZW, auth_db: Any, private: bool
) -> None:
    await guest_answers_maybe_private(aapi, w, "A", auth_db, private=private)
    before = await dump_database(auth_db)
    assert_error(text_zone(m, w, "A", "새 글", "future"), 409, "question_locked")
    assert await dump_database(auth_db) == before
    assert q_of(detail_of(aapi, w), w, "A")["zone"] == "past"


def test_question_locked_for_an_answered_question_comes_before_invalid_text_and_zone(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    guest_answers(aapi, w, "A")
    assert_error(text_zone(m, w, "A", "", "today"), 409, "question_locked")


def test_zone_only_on_an_answered_question_still_checks_the_zone_value(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    guest_answers(aapi, w, "A")
    assert_error(set_zone(m, w, w.id_of("A"), "today"), 400, "invalid_zone")


# ---------------------------------------------------------------- 거절


@pytest.mark.parametrize("bundle", ["zone", "text-zone"])
async def test_an_archived_question_is_question_locked(
    m: Manage, aapi: AnswerApi, auth_db: Any, bundle: str
) -> None:
    w = make_zw(aapi, [("A", "past"), ("B", "present")])
    ok(m.archive(w.owner.token, w.id, w.id_of("A")))
    before = await dump_database(auth_db)
    r = (
        set_zone(m, w, w.id_of("A"), "future")
        if bundle == "zone"
        else text_zone(m, w, "A", "새 글", "future")
    )
    assert_error(r, 409, "question_locked")
    assert await dump_database(auth_db) == before


def test_question_locked_for_an_archived_question_comes_before_invalid_zone(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_zw(aapi, [("A", "past"), ("B", "present")])
    ok(m.archive(w.owner.token, w.id, w.id_of("A")))
    assert_error(set_zone(m, w, w.id_of("A"), "today"), 409, "question_locked")


@pytest.mark.parametrize("bundle", ["zone", "text-zone"])
async def test_the_reveal_question_is_409_reveal_question(
    m: Manage, w: ZW, auth_db: Any, bundle: str
) -> None:
    before = await dump_database(auth_db)
    r = (
        set_zone(m, w, w.id_of("R"), "future")
        if bundle == "zone"
        else text_zone(m, w, "R", "새 공개일 질문", "future")
    )
    assert_error(r, 409, "reveal_question")
    assert await dump_database(auth_db) == before


def test_reveal_question_comes_before_invalid_zone_and_text(m: Manage, w: ZW) -> None:
    assert_error(set_zone(m, w, w.id_of("R"), None), 409, "reveal_question")
    assert_error(text_zone(m, w, "R", "", "today"), 409, "reveal_question")


@pytest.mark.parametrize(
    "zone",
    [None, "Past", "today", "", 1, True, ["past"], {"zone": "past"}],
    ids=["null", "capital", "today", "empty", "int", "bool", "list", "object"],
)
async def test_a_non_zone_value_including_null_is_invalid_zone(
    m: Manage, w: ZW, auth_db: Any, zone: object
) -> None:
    before = await dump_database(auth_db)
    assert_error(set_zone(m, w, w.id_of("A"), zone), 400, "invalid_zone")
    assert_error(text_zone(m, w, "A", "새 글", zone), 400, "invalid_zone")
    assert await dump_database(auth_db) == before


def test_invalid_question_text_comes_before_invalid_zone(m: Manage, w: ZW) -> None:
    assert_error(text_zone(m, w, "A", "", "today"), 400, "invalid_question_text")
    assert_error(text_zone(m, w, "A", "가" * 201, None), 400, "invalid_question_text")


async def test_invalid_zone_comes_before_duplicate_question_and_a_duplicate_changes_neither(
    m: Manage, aapi: AnswerApi, w: ZW, auth_db: Any
) -> None:
    assert_error(text_zone(m, w, "A", "B", "today"), 400, "invalid_zone")
    before = await dump_database(auth_db)
    assert_error(text_zone(m, w, "A", "B", "future"), 409, "duplicate_question")
    assert await dump_database(auth_db) == before
    a = q_of(detail_of(aapi, w), w, "A")
    assert (a["text"], a["zone"]) == ("A", "past")


def test_text_and_zone_with_its_own_text_is_not_a_duplicate(m: Manage, w: ZW) -> None:
    got = ok(text_zone(m, w, "A", "A", "present"))
    assert q_of(got, w, "A")["zone"] == "present"


# ---------------------------------------------------------------- 공개·닫힌 시즌


def test_changing_a_zone_one_microsecond_before_reveal_is_200_and_at_reveal_is_season_revealed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    clock.set(w.reveal_at - US)
    aapi.relogin(w.owner)
    ok(set_zone(m, w, w.id_of("A"), "present"))
    clock.set(w.reveal_at)
    assert_error(set_zone(m, w, w.id_of("A"), "future"), 409, "season_revealed")
    assert_error(text_zone(m, w, "B", "새 글", "future"), 409, "season_revealed")


@pytest.mark.parametrize("bundle", ["zone", "text-zone"])
async def test_a_closed_season_is_season_closed(
    m: Manage, w: ZW, auth_db: Any, bundle: str
) -> None:
    ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    r = (
        set_zone(m, w, w.id_of("A"), "future")
        if bundle == "zone"
        else text_zone(m, w, "A", "새 글", "future")
    )
    assert_error(r, 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_season_revealed_comes_before_season_closed_and_season_closed_before_reveal_question(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    ok(m.close(w.owner.token, w.id))
    assert_error(set_zone(m, w, w.id_of("R"), "future"), 409, "season_closed")
    assert_error(set_zone(m, w, w.id_of("A"), "today"), 409, "season_closed")
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(set_zone(m, w, w.id_of("A"), "today"), 409, "season_revealed")


def test_invalid_body_comes_before_season_revealed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    r = m.patch_question(w.owner.token, w.id, w.id_of("A"), {"zone": "past", "archived": True})
    assert_error(r, 400, "invalid_body")


def test_after_reopening_the_zone_can_be_changed_again(m: Manage, w: ZW) -> None:
    ok(m.close(w.owner.token, w.id))
    ok(m.reopen(w.owner.token, w.id))
    ok(set_zone(m, w, w.id_of("A"), "future"))


# ---------------------------------------------------------------- 404


def test_another_accounts_season_and_a_deleted_question_are_404(
    m: Manage, aapi: AnswerApi, w: ZW
) -> None:
    import uuid

    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    assert_error(set_zone(m, w, w.id_of("A"), "future", token=other.token), 404, "not_found")
    assert_error(set_zone(m, w, missing_uuid(), "future"), 404, "not_found")
    ok(m.delete_question(w.owner.token, w.id, w.id_of("B")))
    assert_error(set_zone(m, w, w.id_of("B"), "future"), 404, "not_found")
    assert_error(set_zone(m, w, w.id_of("B"), "today"), 404, "not_found")


# ---------------------------------------------------------------- 행 상한을 쓰지 않는다


async def test_with_200_question_rows_zone_change_and_reorder_still_work(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    import uuid

    from sqlalchemy import text

    w = make_zw(aapi, [("A", "past"), ("B", "present"), ("B2", "present")])
    async with auth_db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO questions (id, season_id, text, position, answer_phase, state, zone) "
                "VALUES (:id, :s, :t, :p, 'before_reveal', 'deleted', 'future')"
            ),
            [
                {"id": uuid.uuid4(), "s": uuid.UUID(w.id), "t": f"준비 {p}", "p": p}
                for p in range(4, 201)
            ],
        )
    assert_error(m.add_question(w.owner.token, w.id, {"text": "넘침"}), 409, "too_many_questions")
    got = ok(set_zone(m, w, w.id_of("A"), "present"))
    assert order(got, w) == ["B", "B2", "A"]
    got = ok(m.patch_question(w.owner.token, w.id, w.id_of("A"), {"zone_index": 1}))
    assert order(got, w) == ["A", "B", "B2"]
    rows = await season_rows(auth_db, w.id)
    assert_invariants(rows)
    assert rows[-1]["position"] == 200
