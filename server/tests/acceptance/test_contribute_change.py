"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" →
"`PATCH /invites/{code}/questions/{question_id}` (보탠 사람의 고치기)",
"`DELETE /invites/{code}/questions/{question_id}` (보탠 사람의 지우기)", "질문 보태기의 경계".

PATCH
- 키 묶음은 `{"text"}`, `{"zone"}`, `{"text", "zone"}` 중 하나. 셋 다 없거나
  `archived`·`zone_index`가
  있으면 `400 invalid_body`. 다른 키는 무시한다.
- 검사 순서: 1 `401` → 2 초대 코드 `404` → 3 질문 `404`(UUID 아님, 없음, 이 시즌 질문 아님, 보관한
  질문, 지운 질문, 보탠 사람이 보는 계정이 아님. 구분할 수 없다) → 4 `400 invalid_body` → 5
  `409 season_revealed` → 6 `409 season_closed` → 7 `409 contribute_closed` → 8 답 있음
  `409 question_locked`(키 묶음과 상관없이) → 9 `400 invalid_question_text`
  → 10 `400 invalid_zone`(`null` 포함) → 11 `400 question_text_blocked`
  → 12 `409 duplicate_question`(이 질문 말고 보이는 공개 전 질문만. 공개일 질문과는 비교하지 않음).
- 성공 `204`. 글이 바뀌고, 새 구역이 다르면 그 구역 끝 자리로. 같으면 자리 그대로. 같은 값도 `204`.
  `answer_phase`, `state`, `added_by_user_id`는 그대로. 참여자 판정을 다시 하지 않는다.

DELETE
- 요청 본문은 보지 않는다. 1-3은 PATCH와 같다. 4 공개 → 5 닫힌 시즌 → 6 마감 → 7 답 있음
  `409 question_locked` → 8 마지막 질문 `409 last_question`.
- 성공 `204`. 행이 DB에서 사라지고 `position`은 1..N(다른 행의 상대 순서 그대로). 다시 지우면 `404`.

흐름 05 분기표 줄: "참여자 / 내가 보탠 질문, 답 없음 / 마감 전"(글 됨, 구역은 글과 함께 됨,
보관 안 됨,
지우기 됨), "참여자 / 내가 보탠 질문, 답 있음"(모두 안 됨), "참여자 / 남의 질문"(모두 안 됨),
"참여자 / 공개 전 / 보태기 마감 뒤"(고치기·지우기 안 됨), "참여자 / 공개 후"(안 됨), "누구나 /
지난 시즌"(참여자 안 됨), "닫힌 시즌"(참여자 안 됨), "남은 질문이 하나"(지우기 안 됨).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi, assert_unauthorized, comparable
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    US,
    Contrib,
    assert_error,
    assert_positions,
    detail_questions,
    insert_private_answer,
    make_cw,
    question_exists,
    question_rows,
    set_state,
)
from tests.acceptance.support_season_manage import Manage, detail_ok
from tests.acceptance.support_visible import set_deleted_at


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


@pytest.fixture
def mine(c: Contrib, w: CW) -> str:
    """`a`가 보탠, 답 없는 질문(구역 present)."""
    return c.add(w.a, w.code, "가람이 보탠 질문")


def row_of(rows: list[dict[str, Any]], qid: str) -> dict[str, Any]:
    return next(r for r in rows if r["id"] == qid)


# ---------------------------------------------------------------- PATCH 성공


async def test_the_contributor_edits_the_text_of_an_unanswered_contributed_question(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, auth_db: Any
) -> None:
    before = await question_rows(auth_db, w.id)
    c.change_ok(w.a, w.code, mine, {"text": "  고친 질문  "})
    after = await question_rows(auth_db, w.id)
    got = row_of(after, mine)
    assert got["text"] == "고친 질문"
    old = row_of(before, mine)
    for key in ("position", "answer_phase", "state", "zone", "added_by_user_id"):
        assert got[key] == old[key], key
    assert [r["id"] for r in after] == [r["id"] for r in before]
    detail = {q["id"]: q for q in detail_questions(aapi, w)}
    assert detail[mine]["text"] == "고친 질문"


@pytest.mark.parametrize("zone", ["past", "future"])
async def test_changing_the_zone_moves_the_question_to_the_end_of_the_new_zone(
    c: Contrib, w: CW, mine: str, auth_db: Any, zone: str
) -> None:
    before = [r["id"] for r in await question_rows(auth_db, w.id) if r["id"] != mine]
    c.change_ok(w.a, w.code, mine, {"zone": zone})
    rows = await question_rows(auth_db, w.id)
    assert_positions(rows)
    assert row_of(rows, mine)["zone"] == zone
    assert [r["id"] for r in rows if r["zone"] == zone][-1] == mine
    assert [r["id"] for r in rows if r["id"] != mine] == before


async def test_text_and_zone_change_together(c: Contrib, w: CW, mine: str, auth_db: Any) -> None:
    c.change_ok(w.a, w.code, mine, {"text": "함께 고친 글", "zone": "past"})
    rows = await question_rows(auth_db, w.id)
    got = row_of(rows, mine)
    assert (got["text"], got["zone"]) == ("함께 고친 글", "past")
    assert [r["id"] for r in rows if r["zone"] == "past"][-1] == mine
    assert_positions(rows)


async def test_the_same_zone_keeps_the_place(c: Contrib, w: CW, auth_db: Any) -> None:
    first = c.add(w.a, w.code, "먼저 보탠 오늘 질문")
    c.add(w.b, w.code, "나중에 보탠 오늘 질문")
    before = await question_rows(auth_db, w.id)
    c.change_ok(w.a, w.code, first, {"zone": "present"})
    after = await question_rows(auth_db, w.id)
    assert after == before


async def test_sending_the_same_text_is_204_and_changes_nothing(
    c: Contrib, w: CW, mine: str, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    c.change_ok(w.a, w.code, mine, {"text": "가람이 보탠 질문"})
    c.change_ok(w.a, w.code, mine, {"text": " 가람이 보탠 질문 ", "zone": "present"})
    assert await dump_database(auth_db) == before


async def test_other_keys_are_ignored(c: Contrib, w: CW, mine: str, auth_db: Any) -> None:
    c.change_ok(
        w.a,
        w.code,
        mine,
        {
            "text": "다른 키와 함께",
            "position": 1,
            "answer_phase": "after_reveal",
            "added_by_user_id": w.b.user_id,
            "state": "archived",
        },
    )
    got = row_of(await question_rows(auth_db, w.id), mine)
    assert got["text"] == "다른 키와 함께"
    assert (got["answer_phase"], got["state"]) == ("before_reveal", "visible")
    assert got["added_by_user_id"] == w.a.user_id


async def test_the_contributor_still_edits_after_losing_participation(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, auth_db: Any
) -> None:
    # 참여자 판정을 다시 하지 않는다. a의 보이는 답이 0이 된 상태를 DB로 만든다.
    await set_state(auth_db, w.q("오늘 질문"), "archived")
    c.change_ok(w.a, w.code, mine, {"text": "참여 뒤에도"})
    c.delete_ok(w.a, w.code, mine)


# ---------------------------------------------------------------- PATCH 키 묶음


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"position": 2},
        {"archived": True},
        {"text": "글", "archived": False},
        {"zone_index": 0},
        {"zone": "past", "zone_index": 0},
        {"text": "글", "zone_index": 1},
    ],
    ids=[
        "empty",
        "position-only",
        "archived",
        "text-archived",
        "zone-index",
        "zone-zone-index",
        "text-zone-index",
    ],
)
def test_a_wrong_key_bundle_is_invalid_body(
    c: Contrib, w: CW, mine: str, body: dict[str, Any]
) -> None:
    assert_error(c.patch(w.a.token, w.code, mine, body), 400, "invalid_body")


@pytest.mark.parametrize(
    "content", [b"{", b"[]", b'"text"', b"null"], ids=["broken", "array", "string", "null"]
)
def test_a_body_that_is_not_a_json_object_is_invalid_body(
    c: Contrib, w: CW, mine: str, content: bytes
) -> None:
    assert_error(c.patch(w.a.token, w.code, mine, content=content), 400, "invalid_body")


@pytest.mark.parametrize(
    ("body", "code"),
    [
        ({"text": "가" * 201}, "invalid_question_text"),
        ({"text": "  "}, "invalid_question_text"),
        ({"text": 5}, "invalid_question_text"),
        ({"text": None}, "invalid_question_text"),
        ({"zone": "today"}, "invalid_zone"),
        ({"zone": 1}, "invalid_zone"),
        # 고치기의 null은 "기본 구역"이 아니다(보태기의 null → present와 다르다, 7727e4f3).
        ({"zone": None}, "invalid_zone"),
        ({"text": "고친 글", "zone": None}, "invalid_zone"),
        ({"zone": ""}, "invalid_zone"),
        ({"zone": "Past"}, "invalid_zone"),
        ({"text": "시발"}, "question_text_blocked"),
        ({"text": "rape", "zone": "past"}, "question_text_blocked"),
    ],
    ids=[
        "201",
        "spaces",
        "int",
        "null-text",
        "today",
        "int-zone",
        "null-zone",
        "text-and-null-zone",
        "empty-zone",
        "capitalized-zone",
        "profanity",
        "rape",
    ],
)
async def test_bad_text_or_zone_is_refused_and_nothing_changes(
    c: Contrib, w: CW, mine: str, auth_db: Any, body: dict[str, Any], code: str
) -> None:
    before = await dump_database(auth_db)
    assert_error(c.patch(w.a.token, w.code, mine, body), 400, code)
    assert await dump_database(auth_db) == before


def test_200_characters_is_accepted(c: Contrib, w: CW, mine: str) -> None:
    c.change_ok(w.a, w.code, mine, {"text": "나" * 200})


@pytest.mark.parametrize(
    "text_",
    ["시발점은 어디?", "grape", "올해 시 발표회는?", "나"],
    ids=["allow", "grape", "across", "na"],
)
def test_text_that_only_looks_close_is_accepted(c: Contrib, w: CW, mine: str, text_: str) -> None:
    c.change_ok(w.a, w.code, mine, {"text": text_})


def test_the_same_text_as_another_visible_question_is_duplicate(
    c: Contrib, w: CW, mine: str
) -> None:
    assert_error(
        c.patch(w.a.token, w.code, mine, {"text": " 오늘, 질문 "}), 409, "duplicate_question"
    )


def test_the_same_text_as_a_reveal_question_only_is_accepted_on_edit(
    c: Contrib, w: CW, mine: str
) -> None:
    # 공개일 질문과는 비교하지 않는다(POST 11과 같은 이유).
    c.change_ok(w.a, w.code, mine, {"text": "공개일 질문"})


async def test_the_same_text_as_an_archived_question_is_accepted(
    c: Contrib, w: CW, mine: str, auth_db: Any
) -> None:
    await set_state(auth_db, w.q("다가올 질문"), "archived")
    c.change_ok(w.a, w.code, mine, {"text": "다가올 질문"})


# ---------------------------------------------------------------- 답 있음 → 잠김


@pytest.mark.parametrize(
    "body",
    [{"text": "고치려 한 글"}, {"zone": "past"}, {"text": "글과 구역", "zone": "future"}],
    ids=["text", "zone-only", "text-zone"],
)
@pytest.mark.parametrize("who", ["other", "own", "private"])
async def test_an_answered_contributed_question_is_locked_for_any_bundle(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, auth_db: Any, body: dict[str, Any], who: str
) -> None:
    if who == "other":
        aapi.answer(w.b, w.code, mine, "나래가 단 답")
    elif who == "own":
        aapi.answer(w.a, w.code, mine, "가람 자기 답")
    else:
        await insert_private_answer(auth_db, mine)
    before = await dump_database(auth_db)
    assert_error(c.patch(w.a.token, w.code, mine, body), 409, "question_locked")
    assert await dump_database(auth_db) == before


@pytest.mark.parametrize("who", ["other", "own", "private"])
async def test_an_answered_contributed_question_cannot_be_deleted(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, auth_db: Any, who: str
) -> None:
    if who == "other":
        aapi.answer(w.b, w.code, mine, "나래가 단 답")
    elif who == "own":
        aapi.answer(w.a, w.code, mine, "가람 자기 답")
    else:
        await insert_private_answer(auth_db, mine)
    assert_error(c.delete(w.a.token, w.code, mine), 409, "question_locked")
    assert await question_exists(auth_db, mine)


async def test_after_the_only_answer_is_deleted_the_question_unlocks(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str
) -> None:
    item = aapi.answer(w.b, w.code, mine, "곧 지울 답")
    assert_error(c.patch(w.a.token, w.code, mine, {"zone": "past"}), 409, "question_locked")
    assert aapi.delete_answer(w.b.token, item["id"]).status_code == 204
    c.change_ok(w.a, w.code, mine, {"zone": "past"})


# ---------------------------------------------------------------- DELETE 성공


async def test_deleting_an_unanswered_contributed_question_removes_the_row_and_renumbers(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    past = c.add(w.a, w.code, "지울 지난 질문", "past")
    c.add(w.b, w.code, "남을 오늘 질문")
    before = [r["id"] for r in await question_rows(auth_db, w.id) if r["id"] != past]
    c.delete_ok(w.a, w.code, past)
    rows = await question_rows(auth_db, w.id)
    assert not await question_exists(auth_db, past)
    assert [r["id"] for r in rows] == before
    assert_positions(rows)
    assert past not in [q["id"] for q in detail_questions(aapi, w)]
    assert past not in [q["id"] for q in aapi.invite(w.code).json()["season"]["questions"]]
    dump = str(await dump_database(auth_db))
    assert "지울 지난 질문" not in dump, "질문 글은 어느 표에도 남지 않는다"


async def test_deleting_again_is_404(c: Contrib, w: CW, mine: str) -> None:
    c.delete_ok(w.a, w.code, mine)
    assert_error(c.delete(w.a.token, w.code, mine), 404, "not_found")
    assert_error(c.patch(w.a.token, w.code, mine, {"text": "지운 뒤"}), 404, "not_found")


def test_delete_ignores_the_body(c: Contrib, w: CW) -> None:
    one = c.add(w.a, w.code, "본문 무시 하나")
    two = c.add(w.a, w.code, "본문 무시 둘")
    for qid, content in ((one, b"{"), (two, b'{"zone": "x"}')):
        r = c.delete(w.a.token, w.code, qid, content=content)
        assert r.status_code == 204, r.text


async def test_the_last_visible_pre_reveal_question_cannot_be_deleted(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [("주인의 하나", "present"), ("공개일", None)])
    mine = c.add(w.a, w.code, "하나 남을 보탠 질문")
    # 시즌 주인이 다른 공개 전 질문을 모두 보관한 상태(보이는 답 0 검사 밖에서 DB로).
    await set_state(auth_db, w.q("주인의 하나"), "archived")
    assert_error(c.delete(w.a.token, w.code, mine), 409, "last_question")
    assert await question_exists(auth_db, mine)


async def test_question_locked_beats_last_question(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [("주인의 하나", "present")])
    mine = c.add(w.a, w.code, "답 달린 마지막")
    aapi.answer(w.b, w.code, mine, "나래 답")
    await set_state(auth_db, w.q("주인의 하나"), "archived")
    assert_error(c.delete(w.a.token, w.code, mine), 409, "question_locked")


# ---------------------------------------------------------------- 질문 404 (구분할 수 없다)


async def _not_mine_targets(c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any) -> dict[str, str]:
    m = Manage(aapi)
    others = c.add(w.b, w.code, "나래가 보탠 질문")
    archived = c.add(w.a, w.code, "주인이 보관한 내 질문")
    detail_ok(m.archive(w.owner.token, w.id, archived))
    removed = c.add(w.a, w.code, "주인이 지운 내 질문")
    detail_ok(m.delete_question(w.owner.token, w.id, removed))
    elsewhere = make_cw(aapi, [("딴 시즌 질문", "present")], owner=None)
    aapi.answer(w.a, elsewhere.code, elsewhere.q("딴 시즌 질문"), "딴 시즌 답")
    foreign = c.add(w.a, elsewhere.code, "딴 시즌에 내가 보탠 질문")
    return {
        "not-uuid": "not-a-uuid",
        "missing": str(uuid.uuid4()),
        "owner-question": w.q("오늘 질문"),
        "reveal-question": w.q("공개일 질문"),
        "others-contributed": others,
        "owner-archived-mine": archived,
        "owner-deleted-mine": removed,
        "mine-in-another-season": foreign,
    }


async def test_every_question_404_case_looks_the_same_for_patch_and_delete(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    targets = await _not_mine_targets(c, aapi, w, auth_db)
    before = await dump_database(auth_db)
    patches = {k: c.patch(w.a.token, w.code, q, {"text": "남의 것"}) for k, q in targets.items()}
    deletes = {k: c.delete(w.a.token, w.code, q) for k, q in targets.items()}
    for group in (patches, deletes):
        for r in group.values():
            assert_error(r, 404, "not_found")
        assert len({comparable(r) for r in group.values()}) == 1, {
            k: (r.status_code, r.text) for k, r in group.items()
        }
    assert await dump_database(auth_db) == before


def test_the_owner_cannot_use_the_contributor_endpoints(c: Contrib, w: CW, mine: str) -> None:
    assert_error(c.patch(w.owner.token, w.code, mine, {"text": "주인이 고침"}), 404, "not_found")
    assert_error(c.delete(w.owner.token, w.code, mine), 404, "not_found")
    assert_error(c.patch(w.b.token, w.code, mine, {"zone": "past"}), 404, "not_found")
    assert_error(c.delete(w.loner.token, w.code, mine), 404, "not_found")


async def test_a_deleted_season_and_a_bad_code_are_404_before_the_question(
    c: Contrib, w: CW, mine: str, clock: FakeClock, auth_db: Any
) -> None:
    assert_error(c.patch(w.a.token, "ZZZZ-ZZZZ", mine, {"text": "x"}), 404, "not_found")
    assert_error(c.delete(w.a.token, "not-a-code", mine), 404, "not_found")
    await set_deleted_at(auth_db, w.id, clock())
    assert_error(c.patch(w.a.token, w.code, mine, {"text": "x"}), 404, "not_found")
    assert_error(c.delete(w.a.token, w.code, mine), 404, "not_found")


def test_without_login_both_are_401(c: Contrib, w: CW, mine: str) -> None:
    assert_unauthorized(c.patch(None, w.code, mine, {"text": "x"}))
    assert_unauthorized(c.delete(None, w.code, mine))
    assert_unauthorized(c.patch(None, "bad", "bad", content=b"{"))
    assert_unauthorized(c.delete("not-a-token", "bad", "bad"))


# ---------------------------------------------------------------- 때 (마감·공개·닫힘)


Call = Callable[[Contrib, CW, str], httpx.Response]
PATCH_TEXT: Call = lambda c, w, q: c.patch(w.a.token, w.code, q, {"text": "때 고치기"})  # noqa: E731
PATCH_ZONE: Call = lambda c, w, q: c.patch(w.a.token, w.code, q, {"zone": "past"})  # noqa: E731
DELETE: Call = lambda c, w, q: c.delete(w.a.token, w.code, q)  # noqa: E731
CALLS = [
    pytest.param(PATCH_TEXT, id="patch-text"),
    pytest.param(PATCH_ZONE, id="patch-zone"),
    pytest.param(DELETE, id="delete"),
]


@pytest.mark.parametrize("call", CALLS)
def test_one_microsecond_before_the_deadline_edit_and_delete_work(
    c: Contrib, w: CW, mine: str, clock: FakeClock, call: Call
) -> None:
    clock.set(w.closes_at - US)
    r = call(c, w, mine)
    assert r.status_code == 204, r.text


@pytest.mark.parametrize("call", CALLS)
def test_at_the_deadline_edit_and_delete_are_contribute_closed(
    c: Contrib, w: CW, mine: str, clock: FakeClock, call: Call
) -> None:
    clock.set(w.closes_at)
    assert_error(call(c, w, mine), 409, "contribute_closed")


@pytest.mark.parametrize("call", CALLS)
@pytest.mark.parametrize("after", [0, 1, 14, 15], ids=["at-reveal", "day-1", "past-at", "past"])
def test_after_reveal_edit_and_delete_are_season_revealed(
    c: Contrib, w: CW, mine: str, clock: FakeClock, call: Call, after: int
) -> None:
    clock.set(w.reveal_at + after * DAY)
    assert_error(call(c, w, mine), 409, "season_revealed")


@pytest.mark.parametrize("call", CALLS)
def test_in_a_closed_season_edit_and_delete_are_season_closed(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, call: Call
) -> None:
    detail_ok(Manage(aapi).close(w.owner.token, w.id))
    assert_error(call(c, w, mine), 409, "season_closed")


def test_postponing_the_deadline_reopens_editing_until_the_new_deadline(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, clock: FakeClock
) -> None:
    clock.set(w.closes_at)
    assert_error(c.delete(w.a.token, w.code, mine), 409, "contribute_closed")
    new = w.closes_at + DAY
    r = aapi.put_contribute_closes_at(
        w.owner.token, w.id, {"contribute_closes_at": new.isoformat()}
    )
    assert r.status_code == 200, r.text
    clock.set(new - US)
    c.change_ok(w.a, w.code, mine, {"text": "늦춘 마감 직전"})
    clock.set(new)
    assert_error(c.delete(w.a.token, w.code, mine), 409, "contribute_closed")


def test_postponing_reveal_does_not_reopen_editing_after_the_deadline(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, clock: FakeClock
) -> None:
    clock.set(w.closes_at)
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": (w.reveal_at + DAY).isoformat()})
    assert r.status_code == 200, r.text
    assert_error(c.patch(w.a.token, w.code, mine, {"text": "x"}), 409, "contribute_closed")
    assert_error(c.delete(w.a.token, w.code, mine), 409, "contribute_closed")


@pytest.mark.parametrize("call", CALLS)
def test_in_an_unset_season_edit_and_delete_work_until_one_microsecond_before_reveal(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, call: Call
) -> None:
    w = make_cw(aapi, closes_before=None)
    first = c.add(w.a, w.code, "공개 직전까지 고칠 질문")
    second = c.add(w.a, w.code, "공개 뒤 고치려는 질문")
    clock.set(w.reveal_at - US)
    r = call(c, w, first)
    assert r.status_code == 204, r.text
    clock.set(w.reveal_at)
    assert_error(call(c, w, second), 409, "season_revealed")


# ---------------------------------------------------------------- 검사 순서


def test_question_404_beats_invalid_body(c: Contrib, w: CW) -> None:
    assert_error(c.patch(w.a.token, w.code, w.q("오늘 질문"), {}), 404, "not_found")
    assert_error(c.patch(w.a.token, w.code, "x", content=b"{"), 404, "not_found")


def test_code_404_beats_question_404(c: Contrib, w: CW, mine: str) -> None:
    r1 = c.patch(w.a.token, "ZZZZ-ZZZZ", "not-a-uuid", {"text": "x"})
    r2 = c.patch(w.a.token, w.code, "not-a-uuid", {"text": "x"})
    assert_error(r1, 404, "not_found")
    assert_error(r2, 404, "not_found")


def test_invalid_body_beats_season_revealed(c: Contrib, w: CW, mine: str, clock: FakeClock) -> None:
    clock.set(w.reveal_at)
    assert_error(c.patch(w.a.token, w.code, mine, {"archived": True}), 400, "invalid_body")


@pytest.mark.parametrize("call", CALLS)
def test_season_revealed_beats_season_closed(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, clock: FakeClock, call: Call
) -> None:
    detail_ok(Manage(aapi).close(w.owner.token, w.id))
    clock.set(w.reveal_at)
    assert_error(call(c, w, mine), 409, "season_revealed")


@pytest.mark.parametrize("call", CALLS)
def test_season_closed_beats_contribute_closed(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, clock: FakeClock, call: Call
) -> None:
    detail_ok(Manage(aapi).close(w.owner.token, w.id))
    clock.set(w.closes_at)
    assert_error(call(c, w, mine), 409, "season_closed")


@pytest.mark.parametrize("call", CALLS)
def test_contribute_closed_beats_question_locked(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, clock: FakeClock, call: Call
) -> None:
    aapi.answer(w.b, w.code, mine, "잠그는 답")
    clock.set(w.closes_at)
    assert_error(call(c, w, mine), 409, "contribute_closed")


def test_question_locked_beats_invalid_text_zone_and_blocked(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str
) -> None:
    aapi.answer(w.b, w.code, mine, "잠그는 답")
    for body in (
        {"text": "가" * 201},
        {"zone": "today"},
        {"text": "시발"},
        {"text": "오늘 질문"},
    ):
        assert_error(c.patch(w.a.token, w.code, mine, body), 409, "question_locked")


def test_invalid_question_text_beats_invalid_zone(c: Contrib, w: CW, mine: str) -> None:
    r = c.patch(w.a.token, w.code, mine, {"text": "", "zone": "today"})
    assert_error(r, 400, "invalid_question_text")


def test_invalid_zone_beats_question_text_blocked(c: Contrib, w: CW, mine: str) -> None:
    r = c.patch(w.a.token, w.code, mine, {"text": "시발", "zone": "today"})
    assert_error(r, 400, "invalid_zone")


def test_question_text_blocked_beats_duplicate_question(c: Contrib, aapi: AnswerApi) -> None:
    w = make_cw(aapi, [("시발 같은 하루였나?", "present")])
    mine = c.add(w.a, w.code, "평범한 질문")
    r = c.patch(w.a.token, w.code, mine, {"text": "시발 같은 하루였나"})
    assert_error(r, 400, "question_text_blocked")


# ---------------------------------------------------------------- 실패는 아무것도 바꾸지 않는다


async def test_failed_edits_and_deletes_leave_the_database_unchanged(
    c: Contrib, aapi: AnswerApi, w: CW, mine: str, clock: FakeClock, auth_db: Any
) -> None:
    locked = c.add(w.b, w.code, "나래가 보탠 잠긴 질문")
    aapi.answer(w.a, w.code, locked, "가람 답")
    before = await dump_database(auth_db)
    for r in (
        c.patch(w.a.token, w.code, mine, {"text": "가" * 201}),
        c.patch(w.a.token, w.code, mine, {"zone": "today"}),
        c.patch(w.a.token, w.code, mine, {"text": "오늘 질문"}),
        c.patch(w.a.token, w.code, mine, {"text": "시발", "zone": "past"}),
        c.patch(w.b.token, w.code, locked, {"zone": "past"}),
        c.delete(w.b.token, w.code, locked),
        c.delete(w.b.token, w.code, mine),
    ):
        assert r.status_code in (400, 404, 409), r.text
    clock.set(w.closes_at)
    assert c.delete(w.a.token, w.code, mine).status_code == 409
    assert c.patch(w.a.token, w.code, mine, {"zone": "past"}).status_code == 409
    assert await dump_database(auth_db) == before
