"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "보이는 답 0 검사 (Q0-170e)",
"시즌 관리 경계"의 보이는 답 0 줄, `contracts/answers.md` "용어"의 보이는 답.

- 대상 질문을 보관·지운 뒤 보이는 답(보이는 질문에 달린 `is_private = false` 답)이 1개 이상에서
  0개가
  되는 계정이 하나라도 있으면 `409 question_holds_last_visible_answer`.
- 셈에 드는 계정: 링크 시즌은 시즌 주인을 포함해 모두. 혼자 시즌은 시즌 주인을 뺀 모두(링크 때 남긴
  남의 답은 센다).
- 공개 전·공개 후·지난 시즌·닫힌 시즌 모두 같다. 이미 보이는 답이 0인 계정은 들지 않는다.
- 거절 응답에 누구인지·몇 명인지 싣지 않는다(본문은 `{"error": ...}` 하나). 거절은 아무것도 바꾸지
  않는다.

세계: 링크 시즌, 공개 전 질문 A·B·C와 공개 뒤 질문 R. 계정 X가 A에만 남긴 답이 있다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AFTER, AnswerApi, Person
from tests.acceptance.support_season_manage import (
    ARCHIVE,
    DELETE,
    HOLDS,
    MW,
    US,
    Manage,
    assert_error,
    detail_ok,
    make_mw,
    question_states,
    set_visibility_sql,
    visible_answers_of,
)
from tests.acceptance.support_visible import force_private

ACTIONS = [ARCHIVE, DELETE]
PHASES = ["before-reveal", "at-reveal", "after-reveal", "closed", "past-season"]


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@dataclass
class LW:
    w: MW
    a: str
    b: str
    c: str
    r: str


def lw(aapi: AnswerApi, *, visibility: str | None = None) -> LW:
    w = make_mw(
        aapi,
        ["질문 A", "질문 B", "질문 C", {"text": "공개일 R", "answer_phase": AFTER}],
        visibility=visibility,
    )
    return LW(w, w.q(0), w.q(1), w.q(2), w.q(3))


def person(aapi: AnswerApi, tag: str = "엑스") -> Person:
    return aapi.person(f"{tag}{uuid.uuid4().hex[:8]}")


def to_phase(m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, phase: str) -> None:
    if phase == "closed":
        detail_ok(m.close(w.owner.token, w.id))
        at = w.reveal_at + timedelta(days=1)
    else:
        at = {
            "before-reveal": w.reveal_at - US,
            "at-reveal": w.reveal_at,
            "after-reveal": w.reveal_at + timedelta(days=1),
            "past-season": w.past_at,
        }[phase]
    clock.set(at)
    aapi.relogin(w.owner)


def hide(m: Manage, w: MW, action: str, qid: str) -> Any:
    return m.hide_question(action, w.owner.token, w.id, qid)


# ---------------------------------------------------------------- 기본: X의 보이는 답이 A에만


@pytest.mark.parametrize("phase", PHASES)
@pytest.mark.parametrize("action", ACTIONS)
async def test_hiding_the_question_with_someones_only_visible_answer_is_409_in_every_phase(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str, phase: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "X의 하나뿐인 답")
    to_phase(m, aapi, clock, s.w, phase)
    before = await dump_database(auth_db)
    r = hide(m, s.w, action, s.a)
    assert_error(r, 409, HOLDS)
    assert await dump_database(auth_db) == before
    assert (await question_states(auth_db, s.w.id))[s.a] == "visible"


@pytest.mark.parametrize("action", ACTIONS)
def test_the_rejection_says_nothing_about_who_or_how_many(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    s = lw(aapi)
    people = [person(aapi, f"사람{i}") for i in range(3)]
    for p in people:
        aapi.answer(p, s.w.code, s.a, f"{p.nickname}의 답")
    r = hide(m, s.w, action, s.a)
    assert r.status_code == 409
    assert r.json() == {"error": HOLDS}
    for p in people:
        assert p.nickname is not None and p.nickname not in r.text
        assert p.user_id not in r.text
    assert "3" not in r.text


@pytest.mark.parametrize("action", ACTIONS)
def test_after_x_answers_another_question_hiding_is_200(
    m: Manage, aapi: AnswerApi, clock: FakeClock, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "A 답")
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)
    clock.set(s.w.reveal_at + timedelta(days=1))  # 공개 후에도 공개 전 질문에 답할 수 있다
    aapi.relogin(x)
    aapi.relogin(s.w.owner)
    aapi.answer(x, s.w.code, s.b, "B 답")
    detail_ok(hide(m, s.w, action, s.a))


@pytest.mark.parametrize("action", ACTIONS)
async def test_visible_answers_in_another_season_do_not_keep_x_visible_in_this_one(
    m: Manage, aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    """셈은 그 시즌 안에서만: S1에서 X의 보이는 답은 A 하나, S2에는 X의 보이는 답이 둘."""
    s1 = lw(aapi)
    s2 = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s1.w.code, s1.a, "S1 A 답")
    aapi.answer(x, s2.w.code, s2.a, "S2 A 답")
    aapi.answer(x, s2.w.code, s2.b, "S2 B 답")
    before = await dump_database(auth_db)
    assert_error(hide(m, s1.w, action, s1.a), 409, HOLDS)
    assert await dump_database(auth_db) == before
    assert (await question_states(auth_db, s1.w.id))[s1.a] == "visible"
    # 대조: S2에서는 X에게 다른 보이는 답(B)이 남으므로 A를 숨길 수 있다.
    detail_ok(hide(m, s2.w, action, s2.a))


@pytest.mark.parametrize("action", ACTIONS)
def test_an_answer_on_the_reveal_question_also_keeps_x_visible(
    m: Manage, aapi: AnswerApi, clock: FakeClock, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "A 답")
    clock.set(s.w.reveal_at)
    aapi.relogin(x)
    aapi.relogin(s.w.owner)
    aapi.answer(x, s.w.code, s.r, "공개일 질문 답")  # 공개 뒤 질문의 답도 보이는 답이다
    detail_ok(hide(m, s.w, action, s.a))


@pytest.mark.parametrize("action", ACTIONS)
def test_a_private_answer_on_another_question_does_not_keep_x_visible(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "A 남긴 답")
    b = aapi.answer(x, s.w.code, s.b, "B 나만 보는 답")
    aapi.set_private(x, b["id"], True)
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)


@pytest.mark.parametrize("action", ACTIONS)
def test_an_answer_on_an_archived_question_does_not_keep_x_visible(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    y = person(aapi, "와이")
    aapi.answer(x, s.w.code, s.a, "A 답")
    aapi.answer(x, s.w.code, s.b, "B 답")
    aapi.answer(y, s.w.code, s.c, "Y는 C에")
    detail_ok(m.archive(s.w.owner.token, s.w.id, s.b))  # X에게 A가 남아 통과
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)


@pytest.mark.parametrize("action", ACTIONS)
def test_an_answer_on_a_deleted_question_does_not_keep_x_visible(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "A 답")
    aapi.answer(x, s.w.code, s.b, "B 답")
    detail_ok(m.delete_question(s.w.owner.token, s.w.id, s.b))
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)


@pytest.mark.parametrize("action", ACTIONS)
async def test_an_account_whose_answer_on_the_target_is_private_is_not_counted(
    m: Manage, aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    a = aapi.answer(x, s.w.code, s.a, "A 답")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    detail_ok(hide(m, s.w, action, s.a))


@pytest.mark.parametrize("action", ACTIONS)
async def test_after_reveal_an_account_with_only_a_private_answer_on_the_target_is_not_counted(
    m: Manage, aapi: AnswerApi, auth_db: Any, clock: FakeClock, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    a = aapi.answer(x, s.w.code, s.a, "A 답")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    clock.set(s.w.reveal_at + timedelta(days=1))
    aapi.relogin(s.w.owner)
    detail_ok(hide(m, s.w, action, s.a))


@pytest.mark.parametrize("action", ACTIONS)
async def test_an_account_already_at_zero_visible_answers_is_not_counted(
    m: Manage, aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    a_ans = aapi.answer(x, s.w.code, s.a, "A 답")
    aapi.answer(x, s.w.code, s.b, "B 답")
    detail_ok(m.archive(s.w.owner.token, s.w.id, s.b))
    # A 답은 X의 마지막 보이는 답이라 공개 전에도 지울 수 없다(12-15 #420).
    assert_error(aapi.delete_answer(x.token, a_ans["id"]), 409, "last_visible_answer")
    # 나만 보는 답(DB로 준비)으로 두고 지운다. 이제 X의 보이는 답은 0개(B는 보관한 질문).
    await force_private(auth_db, a_ans["id"])
    assert aapi.delete_answer(x.token, a_ans["id"]).status_code == 204
    if action == DELETE:
        detail_ok(m.delete_question(s.w.owner.token, s.w.id, s.b))
    else:
        detail_ok(m.archive(s.w.owner.token, s.w.id, s.b))  # 이미 보관(200)
    detail_ok(hide(m, s.w, action, s.a))


@pytest.mark.parametrize("action", ACTIONS)
def test_hiding_a_question_nobody_answered_is_200(m: Manage, aapi: AnswerApi, action: str) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "A 답")
    detail_ok(hide(m, s.w, action, s.c))


@pytest.mark.parametrize("action", ACTIONS)
def test_one_account_out_of_many_is_enough_to_reject(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    s = lw(aapi)
    for i in range(4):
        p = person(aapi, f"여럿{i}")
        aapi.answer(p, s.w.code, s.a, "A 답")
        aapi.answer(p, s.w.code, s.b, "B 답")
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "A 답만")
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)


# ---------------------------------------------------------------- 시즌 주인


@pytest.mark.parametrize("phase", ["before-reveal", "after-reveal"])
@pytest.mark.parametrize("action", ACTIONS)
def test_in_a_link_season_the_owners_only_visible_answer_also_holds_the_question(
    m: Manage, aapi: AnswerApi, clock: FakeClock, action: str, phase: str
) -> None:
    s = lw(aapi)
    aapi.answer(s.w.owner, s.w.code, s.a, "주인의 하나뿐인 답")
    to_phase(m, aapi, clock, s.w, phase)
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)


@pytest.mark.parametrize("phase", ["before-reveal", "after-reveal", "past-season"])
@pytest.mark.parametrize("action", ACTIONS)
async def test_in_a_solo_season_the_owners_only_answer_does_not_hold_the_question(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str, phase: str
) -> None:
    s = lw(aapi, visibility="private")
    aapi.answer(s.w.owner, s.w.code, s.a, "혼자 시즌 주인 답")
    to_phase(m, aapi, clock, s.w, phase)
    detail_ok(hide(m, s.w, action, s.a))
    assert await visible_answers_of(auth_db, s.w.owner.user_id, s.w.id) == 0


@pytest.mark.parametrize("phase", ["before-reveal", "after-reveal"])
@pytest.mark.parametrize("action", ACTIONS)
async def test_in_a_solo_season_anothers_answer_left_from_the_link_time_still_holds(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str, phase: str
) -> None:
    s = lw(aapi)
    x = person(aapi)
    aapi.answer(x, s.w.code, s.a, "링크 때 남긴 답")
    aapi.answer(s.w.owner, s.w.code, s.a, "주인 답")
    await set_visibility_sql(auth_db, s.w.id, "private")
    to_phase(m, aapi, clock, s.w, phase)
    assert_error(hide(m, s.w, action, s.a), 409, HOLDS)


async def test_switching_a_link_season_to_solo_lets_the_owner_hide_their_only_answer(
    m: Manage, aapi: AnswerApi
) -> None:
    s = lw(aapi)
    aapi.answer(s.w.owner, s.w.code, s.a, "주인 답")
    assert_error(m.archive(s.w.owner.token, s.w.id, s.a), 409, HOLDS)
    r = aapi.put_visibility(s.w.owner.token, s.w.id, {"visibility": "private"})
    assert r.status_code == 200, r.text
    detail_ok(m.archive(s.w.owner.token, s.w.id, s.a))


# ---------------------------------------------------------------- 결과


@pytest.mark.parametrize("action", ACTIONS)
async def test_an_accepted_hide_never_leaves_an_account_at_zero_from_one_or_more(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str
) -> None:
    s = lw(aapi)
    people = [person(aapi, f"사람{i}") for i in range(3)]
    aapi.answer(people[0], s.w.code, s.a, "A")
    aapi.answer(people[0], s.w.code, s.c, "C")
    aapi.answer(people[1], s.w.code, s.b, "B")
    aapi.answer(people[2], s.w.code, s.a, "A")
    aapi.answer(people[2], s.w.code, s.b, "B")
    clock.set(s.w.reveal_at)
    aapi.relogin(s.w.owner)
    everyone = [*people, s.w.owner]
    for target in (s.a, s.b, s.c):
        before = {p.user_id: await visible_answers_of(auth_db, p.user_id, s.w.id) for p in everyone}
        r = hide(m, s.w, action, target)
        after = {p.user_id: await visible_answers_of(auth_db, p.user_id, s.w.id) for p in everyone}
        broke = [u for u in before if before[u] >= 1 and after[u] == 0]
        if r.status_code == 200:
            assert broke == [], (target, before, after)
        else:
            assert r.status_code == 409 and r.json() in (
                {"error": HOLDS},
                {"error": "last_question"},
            )
            assert after == before
