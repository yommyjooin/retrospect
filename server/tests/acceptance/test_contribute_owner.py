"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" →
"`SeasonDetail`에 더하는 것",
"시즌 주인과 보탠 질문", "질문 보태기의 경계"(시즌 주인, `added_by_nickname`), 그리고 그 절이 바꾼
"`PATCH /seasons/{season_id}/questions/{question_id}`" 글 고치기 ④·구역 바꾸기 ⑤, "지운 시즌"
(보탠 질문이 있는 시즌은 늘 `409 others_answered`).

- `SeasonDetail.questions` 항목은 여덟 키(`added_by_nickname` 더함). 보탠 질문은 보탠 사람의 지금
  닉네임, 주인 질문은 `null`. 닉네임을 바꾸면 다음 요청부터 새 값.
- 시즌 주인: 보탠 질문에 `{"text"}`·`{"text", "zone"}` → `409 question_locked`
  (답이 없어도, 동작 변경).
  `{"zone"}`·`{"zone_index"}`·보관·다시 보이기·지우기는 주인 질문과 같다.
  주인의 지우기는 행을 남긴다.
- 시즌 주인의 질문 더하기는 바뀌지 않는다: 욕설을 거르지 않고, 보태기 마감 뒤에도 공개 전이면 된다.

흐름 05 분기표 줄: "시즌 주인 / 공개 전 / 참여자가 보탠 질문"(글 안 됨, 구역·순서 됨, 보관 됨,
지우기 됨), "시즌 주인 / 공개 전 / 주인 질문, 답 없음"(마감 뒤에도 더하기 됨), "시즌 주인 / 공개 후"
(보관·지우기 됨), "닫힌 시즌"(시즌 주인 보관·지우기 됨).
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    US,
    Contrib,
    added_by_of,
    assert_error,
    assert_positions,
    detail_questions,
    make_cw,
    question_rows,
    unique_nick,
)
from tests.acceptance.support_season_manage import Manage, detail_ok


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


@pytest.fixture
def mine(c: Contrib, w: CW) -> str:
    return c.add(w.a, w.code, "가람이 보탠 질문")


# ---------------------------------------------------------------- SeasonDetail.added_by_nickname


def test_season_detail_shows_the_contributors_nickname_and_null_for_owner_questions(
    aapi: AnswerApi, w: CW, mine: str
) -> None:
    by_id = {q["id"]: q for q in detail_questions(aapi, w)}
    assert by_id[mine]["added_by_nickname"] == w.a.nickname
    for label in ("지난 질문", "오늘 질문", "다가올 질문", "공개일 질문"):
        assert by_id[w.q(label)]["added_by_nickname"] is None, label


def test_every_season_detail_question_has_exactly_eight_keys(
    aapi: AnswerApi, w: CW, mine: str
) -> None:
    keys = {
        "id",
        "position",
        "text",
        "answer_phase",
        "archived",
        "has_answers",
        "zone",
        "added_by_nickname",
    }
    for q in detail_questions(aapi, w):
        assert set(q) == keys, q


def test_the_owners_season_list_carries_the_same_added_by_nickname(
    aapi: AnswerApi, w: CW, mine: str
) -> None:
    listed = {s["id"]: s for s in aapi.seasons_all(w.owner.token)}
    assert listed[w.id]["questions"] == detail_questions(aapi, w)


def test_after_the_contributor_changes_nickname_the_next_request_has_the_new_value(
    aapi: AnswerApi, w: CW, mine: str
) -> None:
    new = unique_nick("새가람")
    r = aapi.put_nickname(w.a.token, {"nickname": f" {new} "})
    assert r.status_code == 200, r.text
    by_id = {q["id"]: q for q in detail_questions(aapi, w)}
    assert by_id[mine]["added_by_nickname"] == new


def test_an_archived_contributed_question_still_shows_its_contributor_to_the_owner(
    aapi: AnswerApi, m: Manage, w: CW, mine: str
) -> None:
    detail_ok(m.archive(w.owner.token, w.id, mine))
    by_id = {q["id"]: q for q in detail_questions(aapi, w)}
    assert by_id[mine]["archived"] is True
    assert by_id[mine]["added_by_nickname"] == w.a.nickname


def test_the_contributor_is_not_in_the_public_invite_response(
    aapi: AnswerApi, w: CW, mine: str
) -> None:
    r = aapi.invite(w.code)
    assert r.status_code == 200, r.text
    assert w.a.nickname is not None and w.a.nickname not in r.text
    assert "added_by" not in r.text
    q = next(q for q in r.json()["season"]["questions"] if q["id"] == mine)
    assert set(q) == {"id", "position", "text", "answer_phase", "zone"}


# ---------------------------------------------------------------- 주인의 글 고치기는 막힌다


@pytest.mark.parametrize(
    "body",
    [{"text": "주인이 고친 글"}, {"text": "주인이 고친 글", "zone": "past"}],
    ids=["text", "text-zone"],
)
async def test_the_owner_cannot_edit_the_text_of_a_contributed_question_even_without_answers(
    m: Manage, w: CW, mine: str, auth_db: Any, body: dict[str, Any]
) -> None:
    before = await question_rows(auth_db, w.id)
    assert_error(m.patch_question(w.owner.token, w.id, mine, body), 409, "question_locked")
    assert await question_rows(auth_db, w.id) == before


def test_the_owner_still_edits_the_text_of_an_owner_question(m: Manage, w: CW, mine: str) -> None:
    detail_ok(m.edit_text(w.owner.token, w.id, w.q("다가올 질문"), "주인이 고친 주인 질문"))


async def test_owner_text_edit_of_a_contributed_question_order_season_closed_beats_locked(
    m: Manage, w: CW, mine: str
) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(m.edit_text(w.owner.token, w.id, mine, "닫힌 뒤"), 409, "season_closed")


def test_owner_text_edit_of_a_contributed_question_locked_beats_invalid_text(
    m: Manage, w: CW, mine: str
) -> None:
    assert_error(m.edit_text(w.owner.token, w.id, mine, "가" * 201), 409, "question_locked")
    assert_error(m.edit_text(w.owner.token, w.id, mine, "오늘 질문"), 409, "question_locked")
    r = m.patch_question(w.owner.token, w.id, mine, {"text": "x", "zone": "today"})
    assert_error(r, 409, "question_locked")


# ---------------------------------------------------------------- 주인의 구역·순서·보관·지우기


async def test_the_owner_moves_a_contributed_question_to_another_zone(
    m: Manage, w: CW, mine: str, auth_db: Any
) -> None:
    season = detail_ok(m.patch_question(w.owner.token, w.id, mine, {"zone": "future"}))
    assert [q["id"] for q in season["questions"] if q["zone"] == "future"][-1] == mine
    rows = await question_rows(auth_db, w.id)
    assert_positions(rows)
    assert await added_by_of(auth_db, mine) == w.a.user_id


async def test_the_owner_moves_an_answered_contributed_question_by_zone(
    aapi: AnswerApi, m: Manage, w: CW, mine: str, auth_db: Any
) -> None:
    aapi.answer(w.b, w.code, mine, "나래 답")
    detail_ok(m.patch_question(w.owner.token, w.id, mine, {"zone": "past"}))
    assert_positions(await question_rows(auth_db, w.id))


async def test_the_owner_reorders_a_contributed_question(
    m: Manage, w: CW, mine: str, auth_db: Any
) -> None:
    c2 = Contrib(m.api)
    other = c2.add(w.b, w.code, "나래가 보탠 오늘 질문")
    season = detail_ok(m.patch_question(w.owner.token, w.id, other, {"zone_index": 1}))
    present = [q["id"] for q in season["questions"] if q["zone"] == "present"]
    assert present[0] == other
    assert await added_by_of(auth_db, other) == w.b.user_id


async def test_the_owner_archives_unarchives_and_deletes_a_contributed_question(
    aapi: AnswerApi, m: Manage, w: CW, mine: str, auth_db: Any
) -> None:
    detail_ok(m.archive(w.owner.token, w.id, mine))
    detail_ok(m.unarchive(w.owner.token, w.id, mine))
    season = detail_ok(m.delete_question(w.owner.token, w.id, mine))
    assert mine not in [q["id"] for q in season["questions"]]
    rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    assert rows[mine]["state"] == "deleted", "주인의 지우기는 행을 남긴다"
    assert rows[mine]["added_by_user_id"] == w.a.user_id


async def test_the_owner_archives_a_contributed_question_after_reveal_and_in_a_closed_season(
    m: Manage, c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    one = c.add(w.a, w.code, "공개 뒤 보관할 질문")
    two = c.add(w.b, w.code, "닫힌 뒤 지울 질문")
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.delete_question(w.owner.token, w.id, two))
    clock.set(w.reveal_at + DAY)
    detail_ok(m.archive(w.owner.token, w.id, one))


# ---------------------------------------------------------------- 주인의 질문 더하기는 그대로


def test_the_owners_add_is_not_profanity_filtered(m: Manage, w: CW) -> None:
    r = m.add_question(w.owner.token, w.id, {"text": "시발점에서 시발"})
    assert r.status_code == 201, r.text


def test_the_owner_adds_after_the_contribute_deadline_until_reveal(
    m: Manage, c: Contrib, w: CW, clock: FakeClock
) -> None:
    clock.set(w.reveal_at - US)
    assert_error(c.post(w.a.token, w.code, {"text": "참여자는 마감"}), 409, "contribute_closed")
    r = m.add_question(w.owner.token, w.id, {"text": "주인은 공개 직전까지"})
    assert r.status_code == 201, r.text
    assert set(r.json()) == {"season"}


def test_the_owners_add_counts_contributed_questions_toward_30(
    aapi: AnswerApi, m: Manage, c: Contrib
) -> None:
    w = make_cw(aapi, [(f"주인 질문 {i}", "present") for i in range(29)])
    c.add(w.a, w.code, "서른째는 보탠 질문")
    assert_error(
        m.add_question(w.owner.token, w.id, {"text": "주인 서른하나"}), 409, "too_many_questions"
    )


def test_the_owners_add_is_duplicate_of_a_contributed_question(
    m: Manage, c: Contrib, w: CW
) -> None:
    c.add(w.a, w.code, "보탠 글과 같은 글")
    r = m.add_question(w.owner.token, w.id, {"text": "보탠 글과 같은 글!"})
    assert_error(r, 409, "duplicate_question")


# ---------------------------------------------------------------- 시즌 지우기·혼자로 바꾸기


def test_a_season_with_a_contributed_question_cannot_be_deleted_or_made_solo(
    aapi: AnswerApi, m: Manage, w: CW, mine: str
) -> None:
    assert_error(m.delete_season(w.owner.token, w.id), 409, "others_answered")
    r = aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"})
    assert_error(r, 409, "others_answered")
