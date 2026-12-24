"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "`POST
/seasons/{season_id}/questions`
(질문 더하기)", "용어"의 질문 비교 키, "시즌 관리 경계"의 질문 더하기·같은 글 줄.

- 요청 `{"text": str}`. 더한 질문은 늘 공개 전 질문이다(`answer_phase` 키는 무시).
- 검사 순서: ① 공개 `409 season_revealed` ② 닫힌 시즌 `409 season_closed` ③ `400 invalid_body`
  ④ `text`가 문자열이 아니거나 공백 제거 뒤 1-200자가 아니거나 금지 글자 (#296)
     `400 invalid_question_text`
  ⑤ 보이는 질문(두 종류 모두) 중 같은 글 `409 duplicate_question`(보관·지운 질문과는 비교하지
  않는다)
  ⑥ 보이는 공개 전 질문이 이미 30개 `409 too_many_questions`(보관·지운·공개 뒤 질문은 세지 않는다).
- 보태기 마감이 지나도 공개 전이면 받는다.
- 성공 `201 {"season": SeasonDetail}`: 새 질문 `state` visible, `answer_phase` before_reveal, 공백
  제거 글. 자리는 그 구역의 끝 자리(#295 "구역 끝 자리", `zone`이 없으면 `"present"`)이고, 더한
  뒤 그 시즌 모든 질문 행(어느 상태든)의 가장 큰 `position`은 더하기 전 + 1이다.
  구역 규칙 자체는 `test_question_zones_add.py`가 본다.
- 같은 글: 비교 키(`isspace`와 유니코드 범주 P*/Z* 글자를 지운 것)가 같으면 같은 글. 대소문자는
  그대로.
  비교 키가 빈 문자열인 글끼리도 같은 글(c62d96c).
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database, instant
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi
from tests.acceptance.support_season_manage import (
    MW,
    US,
    Manage,
    assert_error,
    detail_ok,
    make_mw,
    question_row,
    question_states,
)


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def add(m: Manage, w: MW, text: object) -> Any:
    return m.add_question(w.owner.token, w.id, {"text": text})


def added(season: dict[str, Any], text: str) -> dict[str, Any]:
    """응답에서 글이 `text`인 질문 하나(#295: 더한 질문은 맨 뒤가 아니라 구역 끝 자리에 온다)."""
    found: list[dict[str, Any]] = [q for q in season["questions"] if q["text"] == text]
    assert len(found) == 1, (text, season["questions"])
    return found[0]


def top_position(season: dict[str, Any]) -> int:
    return max(int(q["position"]) for q in season["questions"])


def fill_to(m: Manage, w: MW, visible_before: int, current: int) -> None:
    """보이는 공개 전 질문이 `current`개인 시즌을 `visible_before`개가 되게 채운다."""
    for i in range(visible_before - current):
        detail_ok(add(m, w, f"채움 질문 {i}"), 201)


# ---------------------------------------------------------------- 성공


async def test_adding_a_question_gives_201_and_a_visible_before_reveal_question_at_the_end(
    m: Manage, w: MW, auth_db: Any
) -> None:
    got = detail_ok(add(m, w, "  새로 더한 질문은?  "), 201)
    new = added(got, "새로 더한 질문은?")
    assert new["answer_phase"] == BEFORE
    assert new["zone"] == "present"
    assert new["archived"] is False and new["has_answers"] is False
    # 기본 시즌은 "present" 질문 셋 + 공개일 질문이라 새 질문은 공개일 질문 바로 앞이다(#295).
    assert top_position(got) == top_position(w.season) + 1
    assert [q["id"] for q in got["questions"] if q["id"] != new["id"]] == [
        q["id"] for q in w.season["questions"]
    ]
    assert [q["id"] for q in got["questions"]][-2:] == [new["id"], w.q(3)]
    row = await question_row(auth_db, new["id"])
    assert row["state"] == "visible"
    assert row["text"] == "새로 더한 질문은?"


def test_answer_phase_in_the_body_is_ignored_and_the_question_is_before_reveal(
    m: Manage, w: MW
) -> None:
    r = m.add_question(w.owner.token, w.id, {"text": "뒤로 보내려 해도", "answer_phase": AFTER})
    assert added(detail_ok(r, 201), "뒤로 보내려 해도")["answer_phase"] == BEFORE


def test_the_added_question_shows_in_the_invite_and_can_be_answered(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    got = detail_ok(add(m, w, "초대에서 보일 질문"), 201)
    new = added(got, "초대에서 보일 질문")
    qid = new["id"]
    invite = aapi.invite(w.code).json()["season"]["questions"]
    assert [q for q in invite if q["id"] == qid] == [
        {
            "id": qid,
            "position": new["position"],
            "text": "초대에서 보일 질문",
            "answer_phase": BEFORE,
            "zone": "present",
        }
    ]
    guest = aapi.person("새질문손님")
    aapi.answer(guest, w.code, qid, "답")


async def test_the_new_position_counts_archived_and_deleted_questions_too(
    m: Manage, w: MW, auth_db: Any
) -> None:
    top = top_position(w.season)
    # 보관·지운 질문 행도 자리를 지킨다. 더할 때마다 가장 큰 position(공개일 질문)이 1씩 크고,
    # 새 "present" 질문은 그 바로 앞이다(#295 "구역 끝 자리": 어느 상태든 그 구역의 행 뒤).
    got = detail_ok(add(m, w, "지울 질문"), 201)
    a = added(got, "지울 질문")
    got = detail_ok(add(m, w, "보관할 질문"), 201)
    b = added(got, "보관할 질문")
    assert (a["position"], b["position"], top_position(got)) == (top, top + 1, top + 2)
    detail_ok(m.archive(w.owner.token, w.id, b["id"]))
    detail_ok(m.delete_question(w.owner.token, w.id, a["id"]))
    got = detail_ok(add(m, w, "그다음 질문"), 201)
    c = added(got, "그다음 질문")
    assert (c["position"], top_position(got)) == (top + 2, top + 3)
    detail_ok(m.delete_question(w.owner.token, w.id, b["id"]))
    got = detail_ok(add(m, w, "또 그다음 질문"), 201)
    d = added(got, "또 그다음 질문")
    assert (d["position"], top_position(got)) == (top + 3, top + 4)
    states = await question_states(auth_db, w.id)
    assert (states[a["id"]], states[b["id"]]) == ("deleted", "deleted")


def test_after_contribute_closes_at_but_before_reveal_adding_is_accepted(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    deadline = clock() + timedelta(hours=1)
    r = aapi.put_contribute_closes_at(
        w.owner.token, w.id, {"contribute_closes_at": deadline.isoformat()}
    )
    assert instant(detail_ok(r)["contribute_closes_at"]) == deadline
    assert deadline < w.reveal_at - timedelta(hours=1)
    clock.set(w.reveal_at - timedelta(hours=1))
    aapi.relogin(w.owner)
    detail_ok(add(m, w, "마감 뒤 질문"), 201)


# ---------------------------------------------------------------- ① 공개


def test_one_microsecond_before_reveal_adding_is_201(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    clock.set(w.reveal_at - US)
    aapi.relogin(w.owner)
    detail_ok(add(m, w, "공개 직전 질문"), 201)


async def test_at_reveal_adding_is_409_season_revealed_and_saves_nothing(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    before = await dump_database(auth_db)
    assert_error(add(m, w, "늦은 질문"), 409, "season_revealed")
    clock.set(w.past_at)
    assert_error(add(m, w, "더 늦은 질문"), 409, "season_revealed")
    assert await dump_database(auth_db) == before


def test_season_revealed_comes_before_season_closed_invalid_body_and_text(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert_error(add(m, w, "닫히고 공개됨"), 409, "season_revealed")
    assert_error(m.add_question_raw(w.owner.token, w.id, b"{"), 409, "season_revealed")
    assert_error(add(m, w, ""), 409, "season_revealed")


# ---------------------------------------------------------------- ② 닫힌 시즌


async def test_adding_to_a_closed_season_is_409_season_closed(
    m: Manage, w: MW, auth_db: Any
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    before = await dump_database(auth_db)
    assert_error(add(m, w, "닫힌 시즌 질문"), 409, "season_closed")
    assert await dump_database(auth_db) == before


def test_season_closed_comes_before_invalid_body_text_duplicate_and_count(m: Manage, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(m.add_question_raw(w.owner.token, w.id, b"[]"), 409, "season_closed")
    assert_error(add(m, w, "x" * 201), 409, "season_closed")
    assert_error(add(m, w, "질문 가"), 409, "season_closed")


def test_after_reopening_adding_works_again(m: Manage, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.reopen(w.owner.token, w.id))
    detail_ok(add(m, w, "다시 연 뒤 질문"), 201)


# ---------------------------------------------------------------- ④ 글


def test_two_hundred_code_points_are_accepted_and_two_hundred_one_are_invalid(
    m: Manage, w: MW
) -> None:
    limit = "🎄" * 200
    got = detail_ok(add(m, w, f" {limit} "), 201)
    added(got, limit)
    assert_error(add(m, w, limit + "🎄"), 400, "invalid_question_text")


@pytest.mark.parametrize(
    "text",
    ["", "   ", "\n\t", None, 3, False, ["질문"], {"text": "질문"}, "a\u0000b"],
    ids=["empty", "spaces", "whitespace", "null", "int", "bool", "list", "object", "nul"],
)
async def test_a_bad_text_is_invalid_question_text_and_saves_nothing(
    m: Manage, w: MW, auth_db: Any, text: object
) -> None:
    before = await dump_database(auth_db)
    assert_error(add(m, w, text), 400, "invalid_question_text")
    assert await dump_database(auth_db) == before


def test_a_missing_text_is_invalid_question_text(m: Manage, w: MW) -> None:
    assert_error(m.add_question(w.owner.token, w.id, {}), 400, "invalid_question_text")


def test_a_lone_surrogate_in_the_text_is_invalid_question_text(m: Manage, w: MW) -> None:
    r = m.add_question_raw(w.owner.token, w.id, b'{"text": "\\udc00?"}')
    assert_error(r, 400, "invalid_question_text")


def test_invalid_body_comes_before_invalid_question_text(m: Manage, w: MW) -> None:
    assert_error(m.add_question_raw(w.owner.token, w.id, b"{"), 400, "invalid_body")


# ---------------------------------------------------------------- ⑤ 같은 글


@pytest.mark.parametrize(
    "text",
    [" 올해  가장 큰 일은 ? ", "올해, 가장 큰 일은!", "올해가장큰일은", "올해\u3000가장 큰 일은。"],
    ids=["spaces", "punctuation", "no-spaces", "ideographic"],
)
async def test_the_same_text_as_a_visible_question_is_409_duplicate_question(
    m: Manage, aapi: AnswerApi, auth_db: Any, text: str
) -> None:
    w = make_mw(aapi, ["올해 가장 큰 일은?"])
    before = await dump_database(auth_db)
    assert_error(add(m, w, text), 409, "duplicate_question")
    assert await dump_database(auth_db) == before


def test_the_same_text_as_a_visible_reveal_question_is_duplicate_too(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi, ["앞 질문", {"text": "읽는 기분은?", "answer_phase": AFTER}])
    assert_error(add(m, w, "읽는 기분은"), 409, "duplicate_question")


def test_case_differences_are_different_texts(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["Hi"])
    detail_ok(add(m, w, "hi"), 201)
    assert_error(add(m, w, "H i!"), 409, "duplicate_question")


def test_texts_whose_keys_are_empty_are_the_same_text(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["???"])
    assert_error(add(m, w, "!!"), 409, "duplicate_question")
    assert_error(add(m, w, "? ?"), 409, "duplicate_question")


def test_a_text_with_a_new_key_after_punctuation_only_is_not_duplicate(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi, ["???"])
    detail_ok(add(m, w, "?가?"), 201)


def test_the_same_text_as_an_archived_question_is_accepted(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["올해 가장 큰 일은?", "다른 질문"])
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))
    detail_ok(add(m, w, "올해, 가장 큰 일은!"), 201)


def test_the_same_text_as_a_deleted_question_is_accepted(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["올해 가장 큰 일은?", "다른 질문"])
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(0)))
    detail_ok(add(m, w, "올해 가장 큰 일은?"), 201)


def test_adding_the_same_text_twice_is_201_then_duplicate(m: Manage, w: MW) -> None:
    detail_ok(add(m, w, "두 번 더하기"), 201)
    assert_error(add(m, w, "두 번 더하기"), 409, "duplicate_question")


def test_invalid_question_text_comes_before_duplicate(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["질문"])
    assert_error(add(m, w, "질문\u0000"), 400, "invalid_question_text")


# ---------------------------------------------------------------- ⑥ 30개


def test_with_29_visible_before_questions_adding_is_201_and_with_30_it_is_too_many(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi, ["첫 질문", {"text": "공개일 질문", "answer_phase": AFTER}])
    fill_to(m, w, 29, 1)  # 공개 뒤 질문은 세지 않으므로 공개 전 질문 29개
    got = detail_ok(add(m, w, "서른째 질문"), 201)
    assert sum(1 for q in got["questions"] if q["answer_phase"] == BEFORE) == 30
    assert_error(add(m, w, "서른한째 질문"), 409, "too_many_questions")


def test_archived_questions_are_not_counted_toward_30(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["첫 질문"])
    fill_to(m, w, 30, 1)
    assert_error(add(m, w, "넘침"), 409, "too_many_questions")
    detail_ok(m.archive(w.owner.token, w.id, w.q(0)))
    detail_ok(add(m, w, "보관 뒤 질문"), 201)
    assert_error(add(m, w, "다시 넘침"), 409, "too_many_questions")


def test_deleted_questions_are_not_counted_toward_30(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["첫 질문"])
    fill_to(m, w, 30, 1)
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(0)))
    detail_ok(add(m, w, "지운 뒤 질문"), 201)


def test_duplicate_comes_before_too_many(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi, ["첫 질문"])
    fill_to(m, w, 30, 1)
    assert_error(add(m, w, "첫 질문"), 409, "duplicate_question")


# ---------------------------------------------------------------- ⑦ 행 상한 (4f3ef71)


async def _insert_question_rows(auth_db: Any, season_id: str, rows: list[tuple[int, str]]) -> None:
    """테스트 준비: 질문 행(`position`, `state`)을 DB에 직접 넣는다(한 트랜잭션).

    계약 열 `text`, `position`, `answer_phase`, `state`, `zone`(#295, 공개 전 질문은 구역 필수)만
    쓴다.
    """
    import uuid

    from sqlalchemy import text

    async with auth_db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO questions (id, season_id, text, position, answer_phase, state, zone) "
                "VALUES (:id, :s, :t, :p, 'before_reveal', :st, 'present')"
            ),
            [
                {
                    "id": uuid.uuid4(),
                    "s": uuid.UUID(season_id),
                    "t": f"준비 행 {position}",
                    "p": position,
                    "st": state,
                }
                for position, state in rows
            ],
        )


async def _insert_question_row(auth_db: Any, season_id: str, position: int, state: str) -> None:
    await _insert_question_rows(auth_db, season_id, [(position, state)])


async def _fill_rows_to(auth_db: Any, season_id: str, top: int, last_state: str) -> None:
    """질문 하나(`position` 1)인 시즌의 질문 행을 `position` 1..top이 되게 채운다.

    #295 position 불변식 1(행이 N개면 position은 1..N)을 지키는 준비다. 가운데 행은 지운 질문,
    맨 끝 행(`top`)은 `last_state`다.
    """
    rows = [(p, "deleted") for p in range(2, top)] + [(top, last_state)]
    await _insert_question_rows(auth_db, season_id, rows)


@pytest.mark.parametrize("state", ["deleted", "archived", "visible"])
async def test_with_the_largest_position_199_adding_gives_position_200_then_too_many(
    m: Manage, aapi: AnswerApi, auth_db: Any, state: str
) -> None:
    w = make_mw(aapi, ["첫 질문"])
    await _fill_rows_to(auth_db, w.id, 199, state)
    got = detail_ok(add(m, w, "이백째"), 201)
    # 공개일 질문이 없고 모두 "present"라 새 질문이 맨 끝(position 200)이다(#295 경계).
    assert added(got, "이백째")["position"] == 200
    before = await dump_database(auth_db)
    assert_error(add(m, w, "이백한째"), 409, "too_many_questions")
    assert await dump_database(auth_db) == before


async def test_the_row_limit_holds_even_with_few_visible_questions_after_deleting(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, ["첫 질문"])
    await _fill_rows_to(auth_db, w.id, 199, "deleted")
    new = added(detail_ok(add(m, w, "이백째"), 201), "이백째")
    detail_ok(m.delete_question(w.owner.token, w.id, new["id"]))
    # 보이는 공개 전 질문은 하나뿐이어도 가장 큰 position이 200이라 더할 수 없다.
    assert_error(add(m, w, "또 더하기"), 409, "too_many_questions")


async def test_duplicate_comes_before_the_row_limit(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, ["첫 질문"])
    await _fill_rows_to(auth_db, w.id, 200, "deleted")
    assert_error(add(m, w, "첫 질문"), 409, "duplicate_question")
    assert_error(add(m, w, "새 질문"), 409, "too_many_questions")


async def test_the_database_refuses_a_question_position_outside_1_to_200(
    aapi: AnswerApi, auth_db: Any
) -> None:
    from sqlalchemy.exc import IntegrityError

    w = make_mw(aapi, ["첫 질문"])
    for bad in (0, 201):
        with pytest.raises(IntegrityError):
            await _insert_question_row(auth_db, w.id, bad, "deleted")
    await _insert_question_row(auth_db, w.id, 200, "deleted")
