"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" →
"`POST /invites/{code}/questions` (질문 보태기)", "보태기 공통", "질문 보태기의 경계".

- 요청 `{"text", "zone"(선택)}`. 다른 키는 무시한다.
- 검사 순서: 1 인증 `401` → 2 초대 코드 `404` → 3 `400 invalid_body` → 4 `403 not_contributor`
  (주인, 참여자가 아님) → 5 공개 `409 season_revealed`(고정된 시즌·지난 시즌 포함) → 6 닫힌 시즌
  `409 season_closed` → 7 `clock() >= contribute_closes_at` `409 contribute_closed` → 8 글
  `400 invalid_question_text` → 9 `400 invalid_zone` → 10 욕설 `400 question_text_blocked` →
  11 보이는 공개 전 질문 중 같은 글 `409 duplicate_question`
  (공개일 질문과는 비교하지 않음) → 12 보이는 공개 전 질문 30개
  `409 too_many_questions` → 13 가장 큰 `position` 200 이상 `409 too_many_questions`.
- 성공 `201 {"question_id"}`. 새 질문: visible, before_reveal, 앞뒤 공백 지운 글,
  구역(없거나 null이면
  present), `added_by_user_id` = 보는 계정, 그 구역의 끝 자리.
- 실패한 요청은 아무것도 바꾸지 않는다.

흐름 05 분기표 줄: "참여자 / 공개 전 / 보태기 마감 전 / 열린 시즌"(30개 안이면 됨), "참여자가 아닌
사람 / 어느 때든"(안 됨), "참여자 / 마감 뒤"(안 됨), "참여자 / 공개 후"(안 됨), "누구나 / 지난 시즌"
(안 됨), "닫힌 시즌"(안 됨), "주인 없는 시즌"(참여자 규칙만), "질문이 30개"(안 됨),
"지운 뒤 29개"(됨).
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi, assert_unauthorized, comparable
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    MISSING,
    US,
    Contrib,
    assert_error,
    assert_positions,
    detail_questions,
    insert_deleted_rows,
    insert_private_answer,
    make_cw,
    question_rows,
    set_state,
    visible_before_count,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_season_manage import Manage, detail_ok
from tests.acceptance.support_visible import set_deleted_at


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


def zones_in_detail(api: AnswerApi, w: CW) -> list[tuple[str, str | None]]:
    return [(q["id"], q["zone"]) for q in detail_questions(api, w)]


# ---------------------------------------------------------------- 성공


async def test_a_participant_contributes_a_question_and_gets_only_its_id(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    qid = c.add(w.a, w.code, "올해 가장 많이 웃은 날은?")
    rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    row = rows[qid]
    assert row["text"] == "올해 가장 많이 웃은 날은?"
    assert row["state"] == "visible"
    assert row["answer_phase"] == "before_reveal"
    assert row["zone"] == "present"
    assert row["added_by_user_id"] == w.a.user_id
    assert_positions(list(rows.values()))
    invite = aapi.invite(w.code).json()["season"]
    assert qid in [q["id"] for q in invite["questions"]]


def test_the_contributed_text_is_stored_without_leading_and_trailing_spaces(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    qid = c.add(w.a, w.code, "  \n 처음 해 본 일은?\t ")
    got = {q["id"]: q for q in detail_questions(aapi, w)}
    assert got[qid]["text"] == "처음 해 본 일은?"


async def test_other_keys_in_the_body_are_ignored(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    r = c.post(
        w.a.token,
        w.code,
        {
            "text": "무시할 키가 있는 질문",
            "answer_phase": "after_reveal",
            "added_by_user_id": w.b.user_id,
            "position": 1,
            "archived": True,
            "state": "archived",
            "question_id": str(uuid.uuid4()),
        },
    )
    assert r.status_code == 201, r.text
    qid = r.json()["question_id"]
    rows = await question_rows(auth_db, w.id)
    row = next(x for x in rows if x["id"] == qid)
    assert (row["answer_phase"], row["state"], row["zone"]) == (
        "before_reveal",
        "visible",
        "present",
    )
    assert row["added_by_user_id"] == w.a.user_id
    present = [x for x in rows if x["zone"] == "present"]
    assert present[-1]["id"] == qid, "구역 끝 자리(앞 자리 1이 아니다)"


@pytest.mark.parametrize(
    ("zone", "expected"),
    [
        (MISSING, "present"),
        (None, "present"),
        ("past", "past"),
        ("present", "present"),
        ("future", "future"),
    ],
    ids=["missing", "null", "past", "present", "future"],
)
async def test_the_new_question_goes_to_the_end_of_its_zone(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any, zone: object, expected: str
) -> None:
    before = [r["id"] for r in await question_rows(auth_db, w.id)]
    qid = c.add(w.a, w.code, "구역 끝에 놓일 질문", zone)
    rows = await question_rows(auth_db, w.id)
    assert_positions(rows)
    same_zone = [r["id"] for r in rows if r["zone"] == expected]
    assert same_zone[-1] == qid
    assert [r["id"] for r in rows if r["id"] != qid] == before, "다른 행의 상대 순서는 그대로"
    detail = zones_in_detail(aapi, w)
    assert [q for q, z in detail if z == expected][-1] == qid


@pytest.mark.parametrize(
    "zone",
    ["today", "", "PAST", 1, True, ["past"], {"zone": "past"}],
    ids=["today", "empty", "upper", "int", "bool", "list", "object"],
)
def test_a_zone_that_is_not_a_zone_value_is_invalid_zone(c: Contrib, w: CW, zone: object) -> None:
    assert_error(
        c.post(w.a.token, w.code, {"text": "구역이 틀린 질문", "zone": zone}), 400, "invalid_zone"
    )


def test_the_invite_code_is_normalized_like_the_summary(c: Contrib, w: CW) -> None:
    raw = w.code.replace("-", "").lower()
    r = c.post(w.a.token, raw, {"text": "코드 모양이 달라도"})
    assert r.status_code == 201, r.text


# ---------------------------------------------------------------- 누가


def test_a_logged_in_account_without_an_answer_is_not_a_contributor(c: Contrib, w: CW) -> None:
    assert_error(c.post(w.loner.token, w.code, {"text": "답 없는 사람"}), 403, "not_contributor")


@pytest.mark.parametrize("answered", [False, True], ids=["no-answer", "with-answer"])
def test_the_season_owner_is_not_a_contributor_even_with_an_answer(
    c: Contrib, aapi: AnswerApi, w: CW, answered: bool
) -> None:
    if answered:
        aapi.answer(w.owner, w.code, w.q("다가올 질문"), "주인의 답")
    assert_error(c.post(w.owner.token, w.code, {"text": "주인이 보태기"}), 403, "not_contributor")


async def test_an_account_with_only_a_private_answer_is_not_a_contributor(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    await insert_private_answer(auth_db, w.q("다가올 질문"), user_id=w.loner.user_id)
    assert_error(c.post(w.loner.token, w.code, {"text": "나만 보는 답만"}), 403, "not_contributor")


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_an_account_whose_answers_are_only_on_hidden_questions_is_not_a_contributor(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any, state: str
) -> None:
    aapi.answer(w.loner, w.code, w.q("다가올 질문"), "숨길 질문의 답")
    await set_state(auth_db, w.q("다가올 질문"), state)
    assert_error(
        c.post(w.loner.token, w.code, {"text": "숨은 질문의 답만"}), 403, "not_contributor"
    )


def test_without_login_it_is_401(c: Contrib, w: CW) -> None:
    assert_unauthorized(c.post(None, w.code, {"text": "로그인 없음"}))
    assert_unauthorized(c.post(None, w.code, {"text": "틀린 토큰"}, authorization="Bearer x"))


def test_after_answering_an_account_becomes_a_contributor_on_the_next_request(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    assert_error(c.post(w.loner.token, w.code, {"text": "아직 아님"}), 403, "not_contributor")
    aapi.answer(w.loner, w.code, w.q("다가올 질문"), "이제 답")
    c.add(w.loner, w.code, "이제 보탠다")


def test_the_owner_of_a_solo_season_is_not_a_contributor_and_others_get_404(
    c: Contrib, aapi: AnswerApi
) -> None:
    w = make_cw(aapi, [("혼자 질문", "present")], visibility="private")
    aapi.answer(w.owner, w.code, w.q("혼자 질문"), "주인 답")
    assert_error(c.post(w.owner.token, w.code, {"text": "혼자 보태기"}), 403, "not_contributor")
    for p in (w.a, w.loner):
        assert_error(c.post(p.token, w.code, {"text": "남이 보태기"}), 404, "not_found")


async def test_a_deleted_season_is_404_even_before_reveal(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    await set_deleted_at(auth_db, w.id, clock())
    for p in (w.a, w.owner, w.loner):
        assert_error(c.post(p.token, w.code, {"text": "지운 시즌"}), 404, "not_found")


@pytest.mark.parametrize(
    "code",
    ["not-a-code", "0000-0000", "ZZZZ-ZZZZ", "abc"],
    ids=["text", "zeros", "missing", "short"],
)
def test_a_bad_or_unknown_invite_code_is_404(c: Contrib, w: CW, code: str) -> None:
    assert_error(c.post(w.a.token, code, {"text": "코드가 없다"}), 404, "not_found")


async def test_all_invite_code_404_cases_look_the_same(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    solo = make_cw(aapi, [("혼자", "present")], visibility="private")
    gone = make_cw(aapi, [("지울", "present")])
    await set_deleted_at(auth_db, gone.id, clock())
    rs = [
        c.post(w.a.token, "not-a-code", {"text": "x"}),
        c.post(w.a.token, "ZZZZ-ZZZZ", {"text": "x"}),
        c.post(w.a.token, solo.code, {"text": "x"}),
        c.post(gone.a.token, gone.code, {"text": "x"}),
    ]
    assert len({comparable(r) for r in rs}) == 1, [(r.status_code, r.text) for r in rs]
    assert_error(rs[0], 404, "not_found")


async def test_a_participant_of_an_ownerless_season_still_contributes(
    dapi: DeleteApi, auth_db: Any
) -> None:
    c = Contrib(dapi)
    w = make_cw(dapi)
    dapi.delete_me(w.owner)
    qid = c.add(w.a, w.code, "주인 없는 시즌에 보탠다")
    rows = await question_rows(auth_db, w.id)
    assert any(r["id"] == qid and r["added_by_user_id"] == w.a.user_id for r in rows)


# ---------------------------------------------------------------- 때 (공개·닫힘·마감)


def test_one_microsecond_before_the_contribute_deadline_is_accepted(
    c: Contrib, w: CW, clock: FakeClock
) -> None:
    clock.set(w.closes_at - US)
    c.add(w.a, w.code, "마감 직전")


def test_at_the_contribute_deadline_it_is_contribute_closed(
    c: Contrib, w: CW, clock: FakeClock
) -> None:
    clock.set(w.closes_at)
    assert_error(c.post(w.a.token, w.code, {"text": "마감 정각"}), 409, "contribute_closed")


def test_one_microsecond_before_reveal_it_is_still_contribute_closed(
    c: Contrib, w: CW, clock: FakeClock
) -> None:
    clock.set(w.reveal_at - US)
    assert_error(c.post(w.a.token, w.code, {"text": "공개 직전"}), 409, "contribute_closed")


@pytest.mark.parametrize(
    "when", [timedelta(0), DAY, 14 * DAY, 15 * DAY], ids=["at-reveal", "after", "past-at", "past"]
)
def test_after_reveal_and_in_a_past_season_it_is_season_revealed(
    c: Contrib, w: CW, clock: FakeClock, when: timedelta
) -> None:
    clock.set(w.reveal_at + when)
    assert_error(c.post(w.a.token, w.code, {"text": "공개 뒤"}), 409, "season_revealed")


async def test_a_fixed_season_is_revealed_even_before_its_reveal_at(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    from tests.acceptance.support_reveal import mark_fixed

    clock.set(w.closes_at - US)
    await mark_fixed(auth_db, w.id, clock())
    assert_error(c.post(w.a.token, w.code, {"text": "고정된 시즌"}), 409, "season_revealed")


def test_postponing_reveal_does_not_move_the_deadline_the_owner_set(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    new_reveal = w.reveal_at + DAY
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
    assert r.status_code == 200, r.text
    clock.set(w.closes_at - US)
    c.add(w.a, w.code, "정한 마감 직전")
    for when in (w.closes_at, w.reveal_at, new_reveal - US):
        clock.set(when)
        assert_error(c.post(w.a.token, w.code, {"text": "마감 뒤"}), 409, "contribute_closed")


def test_postponing_reveal_keeps_an_unset_season_open_until_the_new_reveal(
    c: Contrib, aapi: AnswerApi, clock: FakeClock
) -> None:
    w = make_cw(aapi, closes_before=None)
    new_reveal = w.reveal_at + DAY
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
    assert r.status_code == 200, r.text
    clock.set(w.reveal_at)  # 예전 공개일
    c.add(w.a, w.code, "예전 공개일에 보탠다")
    clock.set(new_reveal - US)
    c.add(w.a, w.code, "새 공개 직전")
    clock.set(new_reveal)
    assert_error(c.post(w.a.token, w.code, {"text": "새 공개 정각"}), 409, "season_revealed")


def test_bringing_reveal_forward_past_the_deadline_keeps_contributing_until_the_new_reveal(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    new_reveal = clock() + 2 * DAY
    assert new_reveal < w.closes_at
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
    assert r.status_code == 200, r.text
    clock.set(new_reveal - US)
    c.add(w.a, w.code, "당긴 공개 직전")
    clock.set(new_reveal)
    assert_error(c.post(w.a.token, w.code, {"text": "당긴 공개 정각"}), 409, "season_revealed")


@pytest.mark.parametrize(
    "reveal_in",
    [timedelta(hours=1), timedelta(hours=72) - US, timedelta(hours=72)],
    ids=["1h", "72h-minus-1us", "72h"],
)
def test_an_unset_season_72_hours_or_less_before_reveal_still_takes_contributions(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, reveal_in: timedelta
) -> None:
    w = make_cw(aapi, reveal_in=reveal_in, closes_before=None)
    c.add(w.a, w.code, "72시간 안에 보탠다")
    clock.set(w.reveal_at - US)
    c.add(w.a, w.code, "공개 직전에 보탠다")


def test_a_closed_season_is_season_closed_and_reopening_allows_it_again(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    m = Manage(aapi)
    detail_ok(m.close(w.owner.token, w.id))
    assert_error(c.post(w.a.token, w.code, {"text": "닫힌 시즌"}), 409, "season_closed")
    detail_ok(m.reopen(w.owner.token, w.id))
    c.add(w.a, w.code, "다시 연 시즌")


# ---------------------------------------------------------------- 글


@pytest.mark.parametrize(
    ("text_", "ok"),
    [
        ("가" * 200, True),
        ("가" * 201, False),
        ("  " + "가" * 200 + "  ", True),
        ("가", True),
        ("   ", False),
        ("\n\t ", False),
        ("", False),
        ("앞\x00뒤", False),
    ],
    ids=["200", "201", "200-padded", "1", "spaces", "whitespace", "empty", "nul"],
)
def test_question_text_length_and_forbidden_characters(
    c: Contrib, w: CW, text_: str, ok: bool
) -> None:
    r = c.post(w.a.token, w.code, {"text": text_})
    if ok:
        assert r.status_code == 201, r.text
    else:
        assert_error(r, 400, "invalid_question_text")


def test_an_unpaired_surrogate_is_invalid_question_text(c: Contrib, w: CW) -> None:
    r = c.post(w.a.token, w.code, content=b'{"text": "\\ud800 \xec\xa7\x88\xeb\xac\xb8"}')
    assert_error(r, 400, "invalid_question_text")


@pytest.mark.parametrize(
    "body",
    [{}, {"text": None}, {"text": 7}, {"text": ["글"]}, {"text": {"t": "글"}}, {"zone": "past"}],
    ids=["no-key", "null", "int", "list", "object", "zone-only"],
)
def test_a_missing_or_non_string_text_is_invalid_question_text(
    c: Contrib, w: CW, body: dict[str, Any]
) -> None:
    assert_error(c.post(w.a.token, w.code, body), 400, "invalid_question_text")


@pytest.mark.parametrize(
    "content",
    [b"{", b"[]", b'"text"', b"null", b"1", b'["text", "x"]', b""],
    ids=["broken", "array", "string", "null", "number", "array-2", "empty"],
)
def test_a_body_that_is_not_a_json_object_is_invalid_body(
    c: Contrib, w: CW, content: bytes
) -> None:
    assert_error(c.post(w.a.token, w.code, content=content), 400, "invalid_body")


def test_a_missing_body_is_invalid_body(c: Contrib, w: CW) -> None:
    assert_error(c.post(w.a.token, w.code), 400, "invalid_body")


# ---------------------------------------------------------------- 욕설 거르기


BLOCKED = [
    pytest.param("시발", id="profanity"),
    pytest.param("올해 시발 뭐였지?", id="profanity-word"),
    pytest.param("시발점시발 어디?", id="allow-then-profanity"),
    pytest.param("rape", id="rape"),
    pytest.param("Rape", id="rape-upper"),
    pytest.param("\uff52\uff41\uff50\uff45", id="rape-fullwidth"),
    pytest.param("시\u200d발", id="zwj-inside"),
    pytest.param("올해의 grape와 rape", id="second-word"),
]
NOT_BLOCKED = [
    pytest.param("시발점은 어디였나요?", id="allow-word"),
    pytest.param("올해 시 발표회는?", id="across-words"),
    pytest.param("grape", id="grape"),
    pytest.param("시 발", id="spaced"),
    pytest.param("나", id="impersonation-exact-not-used"),
    pytest.param("운영자에게 묻고 싶은 것은?", id="impersonation-contains-not-used"),
    pytest.param("관리자", id="admin-not-used"),
    pytest.param("올해의\u200b질문 하나", id="nickname-forbidden-char-not-used"),
    pytest.param("올해 가장 오래 기억에 남을 하루를 하나만 꼽는다면?", id="long-over-20"),
]


@pytest.mark.parametrize("text_", BLOCKED)
def test_a_question_with_a_profanity_word_is_blocked(c: Contrib, w: CW, text_: str) -> None:
    r = c.post(w.a.token, w.code, {"text": text_})
    assert_error(r, 400, "question_text_blocked")


@pytest.mark.parametrize("text_", NOT_BLOCKED)
def test_a_question_that_only_looks_close_is_not_blocked(c: Contrib, w: CW, text_: str) -> None:
    r = c.post(w.a.token, w.code, {"text": text_})
    assert r.status_code == 201, r.text


# ---------------------------------------------------------------- 같은 글


def test_the_same_text_as_a_visible_question_is_duplicate(c: Contrib, aapi: AnswerApi) -> None:
    w = make_cw(aapi, [("올해 가장 큰 일은?", "present"), ("뒤에 볼 질문", None)])
    for t in (" 올해  가장 큰 일은 ? ", "올해, 가장 큰 일은!", "올해가장큰일은"):
        assert_error(c.post(w.a.token, w.code, {"text": t}), 409, "duplicate_question")


async def test_the_same_text_as_a_reveal_question_only_is_accepted(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    # 공개일 질문과는 비교하지 않는다(PM 12-24: 숨긴 공개일 질문의 글을 알아내지 못하게).
    w = make_cw(aapi, [("올해 가장 큰 일은?", "present"), ("뒤에 볼 질문", None)])
    r = c.post(w.a.token, w.code, {"text": " 뒤에  볼 질문. "})
    assert r.status_code == 201, r.text
    texts = [row["text"] for row in await question_rows(auth_db, w.id)]
    assert texts.count("뒤에 볼 질문") == 1 and "뒤에  볼 질문." in texts


def test_the_same_text_as_another_contributed_question_is_duplicate(c: Contrib, w: CW) -> None:
    c.add(w.a, w.code, "누가 먼저 보탰나?")
    assert_error(c.post(w.b.token, w.code, {"text": "누가 먼저 보탰나"}), 409, "duplicate_question")
    assert_error(
        c.post(w.a.token, w.code, {"text": "누가 먼저 보탰나?"}), 409, "duplicate_question"
    )


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_the_same_text_as_an_archived_or_deleted_question_is_accepted(
    c: Contrib, aapi: AnswerApi, auth_db: Any, state: str
) -> None:
    w = make_cw(aapi, [("숨길 같은 글", "present"), ("남을 질문", "present")])
    # a·b의 답은 "남을 질문"과 "숨길 같은 글"에 있다. 숨기기는 SQL로(보이는 답 0 검사 밖에서).
    await set_state(auth_db, w.q("숨길 같은 글"), state)
    c.add(w.a, w.code, "숨길 같은 글")


def test_case_differs_so_it_is_not_the_same_text(c: Contrib, aapi: AnswerApi) -> None:
    w = make_cw(aapi, [("Hi 질문", "present")])
    c.add(w.a, w.code, "hi 질문")


# ---------------------------------------------------------------- 30개와 행 상한


def befores(n: int) -> list[tuple[str, str | None]]:
    return [(f"주인 질문 {i}", "present") for i in range(n)]


async def test_29_visible_pre_reveal_questions_accept_one_more_and_30_refuse(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, befores(29))
    c.add(w.a, w.code, "서른째")
    assert_error(c.post(w.b.token, w.code, {"text": "서른하나째"}), 409, "too_many_questions")
    assert visible_before_count(await question_rows(auth_db, w.id)) == 30


async def test_archived_and_reveal_questions_are_not_counted_toward_30(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    spec = befores(30) + [(f"공개일 {i}", None) for i in range(3)]
    w = make_cw(aapi, spec)
    assert_error(c.post(w.a.token, w.code, {"text": "꽉 참"}), 409, "too_many_questions")
    m = Manage(aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q("주인 질문 29")))
    c.add(w.a, w.code, "보관 하나 뒤")
    assert_error(c.post(w.a.token, w.code, {"text": "다시 꽉 참"}), 409, "too_many_questions")


async def test_after_a_question_is_removed_from_30_a_contribution_fits_again(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, befores(29))
    mine = c.add(w.a, w.code, "내가 채운 서른째")
    assert_error(c.post(w.b.token, w.code, {"text": "자리 없음"}), 409, "too_many_questions")
    c.delete_ok(w.a, w.code, mine)
    c.add(w.b, w.code, "자리 생김")


async def test_with_the_largest_position_at_199_one_more_fits_and_then_the_row_cap_refuses(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [("오늘 하나", "present"), ("오늘 둘", "present")])
    await insert_deleted_rows(auth_db, w.id, 199)
    qid = c.add(w.a, w.code, "이백째 행")
    rows = await question_rows(auth_db, w.id)
    assert max(r["position"] for r in rows) == 200
    assert_positions(rows)
    assert next(r for r in rows if r["id"] == qid)["zone"] == "present"
    assert visible_before_count(rows) < 30
    assert_error(c.post(w.b.token, w.code, {"text": "행 상한"}), 409, "too_many_questions")


async def test_contributing_and_deleting_many_times_never_reaches_the_row_cap(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [("오늘 하나", "present")])
    for i in range(205):
        qid = c.add(w.a, w.code, f"잠깐 보탠 질문 {i}")
        c.delete_ok(w.a, w.code, qid)
    c.add(w.a, w.code, "그래도 보탠다")
    rows = await question_rows(auth_db, w.id)
    assert len(rows) == 2
    assert_positions(rows)


# ---------------------------------------------------------------- 검사 순서 (앞 단계가 이긴다)


async def test_401_beats_404_and_every_later_step(c: Contrib, w: CW) -> None:
    assert_unauthorized(c.post(None, "not-a-code", content=b"{"))
    assert_unauthorized(c.post("bad-token", w.code, content=b"{"))


def test_404_beats_invalid_body(c: Contrib, w: CW) -> None:
    assert_error(c.post(w.a.token, "ZZZZ-ZZZZ", content=b"{"), 404, "not_found")


def test_invalid_body_beats_not_contributor(c: Contrib, w: CW) -> None:
    assert_error(c.post(w.loner.token, w.code, content=b"[1]"), 400, "invalid_body")
    assert_error(c.post(w.owner.token, w.code, content=b"{"), 400, "invalid_body")


def test_not_contributor_beats_season_revealed(c: Contrib, w: CW, clock: FakeClock) -> None:
    clock.set(w.reveal_at)
    assert_error(c.post(w.loner.token, w.code, {"text": "x"}), 403, "not_contributor")
    assert_error(c.post(w.owner.token, w.code, {"text": "x"}), 403, "not_contributor")


def test_season_revealed_beats_season_closed(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    detail_ok(Manage(aapi).close(w.owner.token, w.id))
    clock.set(w.reveal_at)
    assert_error(c.post(w.a.token, w.code, {"text": "x"}), 409, "season_revealed")


def test_season_closed_beats_contribute_closed(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    detail_ok(Manage(aapi).close(w.owner.token, w.id))
    clock.set(w.closes_at)
    assert_error(c.post(w.a.token, w.code, {"text": "x"}), 409, "season_closed")


def test_contribute_closed_beats_invalid_question_text(c: Contrib, w: CW, clock: FakeClock) -> None:
    clock.set(w.closes_at)
    assert_error(c.post(w.a.token, w.code, {"text": "가" * 201}), 409, "contribute_closed")
    assert_error(c.post(w.a.token, w.code, {"text": 3, "zone": "x"}), 409, "contribute_closed")


def test_invalid_question_text_beats_invalid_zone(c: Contrib, w: CW) -> None:
    r = c.post(w.a.token, w.code, {"text": "가" * 201, "zone": "today"})
    assert_error(r, 400, "invalid_question_text")


def test_invalid_zone_beats_question_text_blocked(c: Contrib, w: CW) -> None:
    assert_error(c.post(w.a.token, w.code, {"text": "시발", "zone": "today"}), 400, "invalid_zone")


def test_question_text_blocked_beats_duplicate_question(c: Contrib, aapi: AnswerApi) -> None:
    # 시즌 주인의 질문은 거르지 않으므로 욕설이 든 보이는 질문이 있을 수 있다.
    w = make_cw(aapi, [("시발 같은 하루였나?", "present")])
    r = c.post(w.a.token, w.code, {"text": "시발 같은 하루였나?"})
    assert_error(r, 400, "question_text_blocked")


def test_duplicate_question_beats_too_many_questions(c: Contrib, aapi: AnswerApi) -> None:
    w = make_cw(aapi, befores(30))
    assert_error(c.post(w.a.token, w.code, {"text": "주인 질문 3"}), 409, "duplicate_question")


async def test_duplicate_question_beats_the_row_cap(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [("오늘 하나", "present")])
    await insert_deleted_rows(auth_db, w.id, 200)
    assert_error(c.post(w.a.token, w.code, {"text": "오늘 하나"}), 409, "duplicate_question")


# ---------------------------------------------------------------- 실패는 아무것도 바꾸지 않는다


async def test_failed_contributions_leave_the_database_unchanged(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    for r in (
        c.post(None, w.code, {"text": "로그인 없음"}),
        c.post(w.a.token, "ZZZZ-ZZZZ", {"text": "없는 코드"}),
        c.post(w.a.token, w.code, content=b"{"),
        c.post(w.loner.token, w.code, {"text": "답 없음"}),
        c.post(w.owner.token, w.code, {"text": "주인"}),
        c.post(w.a.token, w.code, {"text": "가" * 201}),
        c.post(w.a.token, w.code, {"text": "구역", "zone": "today"}),
        c.post(w.a.token, w.code, {"text": "시발"}),
        c.post(w.a.token, w.code, {"text": "오늘 질문"}),
    ):
        assert r.status_code in (400, 401, 403, 404, 409), r.text
    clock.set(w.closes_at)
    assert c.post(w.a.token, w.code, {"text": "마감"}).status_code == 409
    clock.set(w.reveal_at)
    assert c.post(w.a.token, w.code, {"text": "공개"}).status_code == 409
    assert await dump_database(auth_db) == before


def test_responses_have_no_cache(c: Contrib, w: CW) -> None:
    rs: list[httpx.Response] = [
        c.post(w.a.token, w.code, {"text": "캐시 없음"}),
        c.post(w.loner.token, w.code, {"text": "캐시 없음 2"}),
        c.post(None, w.code, {"text": "캐시 없음 3"}),
    ]
    assert [r.status_code for r in rs] == [201, 403, 401]
    for r in rs:
        assert r.headers.get("cache-control") == "no-store", (r.status_code, r.headers)
