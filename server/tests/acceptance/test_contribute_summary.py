"""계약: `docs/architecture/contracts/answers.md` "질문 보태기 (#737)"
(`GET /invites/{code}/summary`).

- `viewer`의 키는 정확히 다섯(`is_owner`, `is_participant`, `reveal_seen`, `can_contribute`,
  `contribute_closes_at`). `contribute_closes_at`은 `can_contribute`가 `true`일 때만 마감 시각이고
  아니면 `null`이다.
  `can_contribute`가 `true`인 조건(모두): 시즌 주인이 아님, 참여자, 공개 전, 열린 시즌,
  `clock() < contribute_closes_at`. 보이는 공개 전 질문 30개는 이 값에 들지 않는다.
- `summary.questions` 항목은 정확히 다섯 키(`question_id`, `has_mine`, `added_by_nickname`,
  `added_by_me`, `locked`).
  - `added_by_nickname`: 보탠 사람의 지금 닉네임. 보탠 질문이 아니거나 보탠 사람이 없으면 `null`.
  - `added_by_me`: 보탠 사람이 보는 계정이면 `true`.
  - `locked`: `added_by_me`면 그 질문의 답 있음(나만 보는 답 포함, 누구의 답이든). 아니면 늘 `null`.
- 새지 않는 것: (1) 보는 계정이 보탠 사람이 아닌 질문 Q에 다른 참여자 X의 답 하나를 더한 DB와 더하지
  않은 DB에서, 이 요청의 응답과 SELECT 결과 행이 같다(주인은 판정에서 뺀다). (2) 볼 수 있는 계정이
  아니면 `summary`가 null이고 결과 행에 보탠 사람의 `nickname`·`nickname_key`가 없다.
- 쿼리 수 상한 8은 그대로다(보탠 질문 수와 상관없다).
- seasons 계약: `GET /invites/{code}`의 SELECT 결과 행에 보탠 사람의
  `nickname`·`nickname_key`가 없다.

흐름 05 분기표 줄: "참여자가 아닌 사람(로그인 전·후) / 어느 때든"(버튼·문장 없음 = `can_contribute`
false), "참여자 / 공개 전 / 보태기 마감 전 / 열린 시즌"(true), "참여자 / 마감 뒤",
"참여자 / 공개 후",
"닫힌 시즌"(false), "질문이 30개"(버튼 대신 문장: 서버 값은 그대로 true, 화면이 센다).
"""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, instant
from tests.acceptance.support_answers import (
    AnswerApi,
    Captured,
    capture_app_sql,
    is_select,
    markers_in_rows,
    nickname_key_of,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_contribute import (
    CLOSE_BEFORE,
    CW,
    DAY,
    US,
    Contrib,
    insert_private_answer,
    make_cw,
    set_state,
    summary_items,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_lists import count_queries, insert_answers, insert_users
from tests.acceptance.support_season_manage import Manage, detail_ok

CAP_SUMMARY = 8


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


def viewer(api: AnswerApi, p: Any, code: str) -> dict[str, Any]:
    return dict(api.summary_ok(p, code)["viewer"])


# ---------------------------------------------------------------- 모양


def test_the_viewer_has_exactly_five_keys(aapi: AnswerApi, w: CW) -> None:
    for p in (w.owner, w.a, w.loner):
        assert set(viewer(aapi, p, w.code)) == {
            "is_owner",
            "is_participant",
            "reveal_seen",
            "can_contribute",
            "contribute_closes_at",
        }


def test_every_summary_question_has_exactly_five_keys(c: Contrib, aapi: AnswerApi, w: CW) -> None:
    c.add(w.a, w.code, "다섯 키 질문")
    for p in (w.owner, w.a, w.b):
        for q in summary_items(aapi, p, w.code).values():
            assert set(q) == {
                "question_id",
                "has_mine",
                "added_by_nickname",
                "added_by_me",
                "locked",
            }


# ---------------------------------------------------------------- 보탠 사람·내 것·잠김


def test_the_contract_example_for_contributor_other_participant_and_anonymous(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    q = c.add(w.a, w.code, "가람이 보탠 질문")
    aapi.answer(w.b, w.code, q, "나래가 공개 전에 단 답")
    a_view = summary_items(aapi, w.a, w.code)[q]
    assert (a_view["added_by_me"], a_view["locked"], a_view["added_by_nickname"]) == (
        True,
        True,
        w.a.nickname,
    )
    b_view = summary_items(aapi, w.b, w.code)[q]
    assert (b_view["added_by_me"], b_view["locked"], b_view["added_by_nickname"]) == (
        False,
        None,
        w.a.nickname,
    )
    r = aapi.invite(w.code)
    assert r.status_code == 200
    assert w.a.nickname is not None and w.a.nickname not in r.text


def test_owner_questions_have_no_contributor_and_locked_is_null(aapi: AnswerApi, w: CW) -> None:
    for p in (w.owner, w.a, w.b):
        for q in summary_items(aapi, p, w.code).values():
            assert q["added_by_nickname"] is None
            assert q["added_by_me"] is False
            assert q["locked"] is None


def test_an_unanswered_contributed_question_is_not_locked_for_its_contributor(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    q = c.add(w.a, w.code, "답 없는 보탠 질문")
    got = summary_items(aapi, w.a, w.code)[q]
    assert (got["added_by_me"], got["locked"], got["has_mine"]) == (True, False, False)


def test_the_contributors_own_answer_locks_the_question(c: Contrib, aapi: AnswerApi, w: CW) -> None:
    q = c.add(w.a, w.code, "내 답만 있는 질문")
    aapi.answer(w.a, w.code, q, "가람 자기 답")
    got = summary_items(aapi, w.a, w.code)[q]
    assert (got["locked"], got["has_mine"]) == (True, True)


async def test_a_private_answer_of_someone_else_locks_the_question_for_its_contributor(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    q = c.add(w.a, w.code, "나만 보는 답이 달린 질문")
    await insert_private_answer(auth_db, q)
    assert summary_items(aapi, w.a, w.code)[q]["locked"] is True
    b_view = summary_items(aapi, w.b, w.code)[q]
    assert b_view["locked"] is None and b_view["added_by_me"] is False


def test_the_owner_sees_the_contributor_but_not_locked(c: Contrib, aapi: AnswerApi, w: CW) -> None:
    q = c.add(w.a, w.code, "주인이 보는 보탠 질문")
    aapi.answer(w.b, w.code, q, "나래 답")
    got = summary_items(aapi, w.owner, w.code)[q]
    assert (got["added_by_nickname"], got["added_by_me"], got["locked"]) == (
        w.a.nickname,
        False,
        None,
    )


def test_a_nickname_change_shows_on_the_next_summary(c: Contrib, aapi: AnswerApi, w: CW) -> None:
    q = c.add(w.a, w.code, "이름 바꿀 사람이 보탠 질문")
    new = f"새가람{secrets.token_hex(4)}"
    assert aapi.put_nickname(w.a.token, {"nickname": new}).status_code == 200
    assert summary_items(aapi, w.b, w.code)[q]["added_by_nickname"] == new


def test_an_archived_contributed_question_is_not_in_the_summary(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    q = c.add(w.a, w.code, "주인이 보관할 보탠 질문")
    detail_ok(Manage(aapi).archive(w.owner.token, w.id, q))
    for p in (w.owner, w.a, w.b):
        assert q not in summary_items(aapi, p, w.code)


def test_after_the_contributor_deletes_the_account_an_answered_question_has_no_contributor(
    dapi: DeleteApi,
) -> None:
    c = Contrib(dapi)
    w = make_cw(dapi)
    q = c.add(w.a, w.code, "지울 사람이 보탠 질문")
    dapi.answer(w.b, w.code, q, "나래 답")
    dapi.delete_me(w.a)
    got = summary_items(dapi, w.b, w.code)[q]
    assert (got["added_by_nickname"], got["added_by_me"], got["locked"]) == (None, False, None)
    owner_view = summary_items(dapi, w.owner, w.code)[q]
    assert owner_view["added_by_nickname"] is None


# ---------------------------------------------------------------- can_contribute


def test_a_participant_can_contribute_until_one_microsecond_before_the_deadline(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    assert viewer(aapi, w.a, w.code)["can_contribute"] is True
    clock.set(w.closes_at - US)
    assert viewer(aapi, w.a, w.code)["can_contribute"] is True
    clock.set(w.closes_at)
    assert viewer(aapi, w.a, w.code)["can_contribute"] is False
    clock.set(w.reveal_at)
    assert viewer(aapi, w.a, w.code)["can_contribute"] is False


def test_the_owner_never_can_contribute(aapi: AnswerApi, w: CW, clock: FakeClock) -> None:
    assert viewer(aapi, w.owner, w.code)["can_contribute"] is False
    aapi.answer(w.owner, w.code, w.q("다가올 질문"), "주인 답")
    v = viewer(aapi, w.owner, w.code)
    assert (v["is_participant"], v["can_contribute"]) == (True, False)


def test_an_account_without_an_answer_cannot_contribute_and_gets_no_summary(
    aapi: AnswerApi, w: CW
) -> None:
    body = aapi.summary_ok(w.loner, w.code)
    assert body["viewer"]["can_contribute"] is False
    assert body["summary"] is None


async def test_an_account_with_only_a_private_answer_cannot_contribute(
    aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    await insert_private_answer(auth_db, w.q("다가올 질문"), user_id=w.loner.user_id)
    assert viewer(aapi, w.loner, w.code)["can_contribute"] is False


def test_closing_turns_it_off_and_reopening_turns_it_on(aapi: AnswerApi, w: CW) -> None:
    m = Manage(aapi)
    detail_ok(m.close(w.owner.token, w.id))
    assert viewer(aapi, w.a, w.code)["can_contribute"] is False
    detail_ok(m.reopen(w.owner.token, w.id))
    assert viewer(aapi, w.a, w.code)["can_contribute"] is True


def test_thirty_visible_questions_do_not_change_can_contribute(aapi: AnswerApi) -> None:
    w = make_cw(aapi, [(f"주인 질문 {i}", "present") for i in range(30)])
    assert viewer(aapi, w.a, w.code)["can_contribute"] is True


def closes(api: AnswerApi, p: Any, code: str) -> datetime | None:
    value = viewer(api, p, code)["contribute_closes_at"]
    return None if value is None else instant(value)


def test_moving_the_deadline_moves_can_contribute_and_the_shown_deadline(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    clock.set(w.closes_at)
    assert (viewer(aapi, w.a, w.code)["can_contribute"], closes(aapi, w.a, w.code)) == (False, None)
    new = w.closes_at + DAY
    r = aapi.put_contribute_closes_at(
        w.owner.token, w.id, {"contribute_closes_at": new.isoformat()}
    )
    assert r.status_code == 200, r.text
    assert (viewer(aapi, w.a, w.code)["can_contribute"], closes(aapi, w.a, w.code)) == (True, new)


def test_moving_reveal_later_does_not_move_a_passed_deadline(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    clock.set(w.closes_at)
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": (w.reveal_at + DAY).isoformat()})
    assert r.status_code == 200, r.text
    assert (viewer(aapi, w.a, w.code)["can_contribute"], closes(aapi, w.a, w.code)) == (False, None)


def test_a_participant_gets_the_deadline_until_one_microsecond_before_it(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    assert closes(aapi, w.a, w.code) == w.deadline
    assert w.deadline is not None and w.deadline < w.reveal_at
    clock.set(w.deadline - US)
    assert closes(aapi, w.a, w.code) == w.deadline
    for when in (w.deadline, w.reveal_at - US, w.reveal_at, w.reveal_at + DAY):
        clock.set(when)
        assert closes(aapi, w.a, w.code) is None, when


def test_in_an_unset_season_a_participant_gets_reveal_at_as_the_deadline(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    w = make_cw(aapi, closes_before=None)
    for when in (clock(), w.reveal_at - US):
        clock.set(when)
        body = aapi.summary_ok(w.a, w.code)
        assert body["viewer"]["can_contribute"] is True
        assert instant(body["viewer"]["contribute_closes_at"]) == w.reveal_at
        assert instant(body["season"]["reveal_at"]) == w.reveal_at
    clock.set(w.reveal_at)
    assert (viewer(aapi, w.a, w.code)["can_contribute"], closes(aapi, w.a, w.code)) == (False, None)


@pytest.mark.parametrize("before", [CLOSE_BEFORE, None], ids=["set", "unset"])
def test_whoever_cannot_contribute_gets_a_null_deadline(
    aapi: AnswerApi, before: timedelta | None
) -> None:
    w = make_cw(aapi, closes_before=before)
    aapi.answer(w.owner, w.code, w.q("다가올 질문"), "주인도 답한다")
    assert closes(aapi, w.owner, w.code) is None
    assert closes(aapi, w.loner, w.code) is None
    m = Manage(aapi)
    detail_ok(m.close(w.owner.token, w.id))
    assert closes(aapi, w.a, w.code) is None
    detail_ok(m.reopen(w.owner.token, w.id))
    assert closes(aapi, w.a, w.code) == w.closes_at


def test_the_invite_has_no_contribute_deadline(aapi: AnswerApi, w: CW) -> None:
    # `InviteSeason` 키 집합은 `assert_invite_season`이 본다. 여기서는 본문 어디에도 없음을 본다.
    assert w.deadline is not None
    text_ = aapi.invite(w.code).text
    assert "contribute" not in text_
    assert w.deadline.strftime("%Y-%m-%dT%H:%M") not in text_


async def test_a_fixed_season_cannot_be_contributed_to(
    aapi: AnswerApi, w: CW, auth_db: Any, clock: FakeClock
) -> None:
    from tests.acceptance.support_reveal import mark_fixed

    await mark_fixed(auth_db, w.id, clock())
    assert viewer(aapi, w.a, w.code)["can_contribute"] is False


async def test_an_account_whose_answer_is_only_on_a_hidden_question_cannot_contribute(
    aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    aapi.answer(w.loner, w.code, w.q("다가올 질문"), "숨길 질문의 답")
    assert viewer(aapi, w.loner, w.code)["can_contribute"] is True
    await set_state(auth_db, w.q("다가올 질문"), "archived")
    assert viewer(aapi, w.loner, w.code)["can_contribute"] is False


def test_a_participant_of_an_ownerless_season_can_contribute(dapi: DeleteApi) -> None:
    w = make_cw(dapi)
    dapi.delete_me(w.owner)
    assert viewer(dapi, w.a, w.code)["can_contribute"] is True


def test_viewer_can_contribute_agrees_with_post(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    # 화면은 이 값으로 버튼을 보인다(흐름 05). 같은 때 같은 사람의 보태기와 판정이 같다.
    for when in (w.closes_at - DAY, w.closes_at - US, w.closes_at, w.reveal_at):
        clock.set(when)
        for p in (w.owner, w.a, w.loner):
            can = viewer(aapi, p, w.code)["can_contribute"]
            r = c.post(p.token, w.code, {"text": f"판정 맞추기 {when.isoformat()} {p.user_id}"})
            assert (r.status_code == 201) == can, (when, p.user_id, r.status_code, r.text)


# ---------------------------------------------------------------- 새지 않는 것 1 (답 있음)


def selects(captured: list[Captured]) -> list[Captured]:
    return [x for x in captured if is_select(x.statement)]


async def test_a_non_contributor_learns_nothing_when_someone_answers_a_contributed_question(
    c: Contrib, aapi: AnswerApi, w: CW, engine: Any, auth_db: Any
) -> None:
    q = c.add(w.a, w.code, "가람이 보탠 질문")
    mine_b = c.add(w.b, w.code, "나래가 보탠 질문")
    # X: 이미 다른 질문에 보이는 답이 있는 참여자(보는 계정 b가 아님).
    x = aapi.person(f"엑스{secrets.token_hex(4)}")
    aapi.answer(x, w.code, w.q("다가올 질문"), "엑스의 다른 답")
    with capture_app_sql() as captured:
        r0 = aapi.summary(w.b.token, w.code)
    assert r0.status_code == 200, r0.text
    s0 = selects(captured)
    rows0 = await rerun_selects_per_statement(engine, s0)
    aapi.answer(x, w.code, q, "엑스가 Q에 단 답")
    with capture_app_sql() as captured1:
        r1 = aapi.summary(w.b.token, w.code)
    assert r1.status_code == 200, r1.text
    assert r1.json() == r0.json(), "응답이 같다"
    assert await rerun_selects_per_statement(engine, s0) == rows0, "같은 SELECT의 결과 행이 같다"
    assert await rerun_selects_per_statement(engine, selects(captured1)) == rows0
    assert summary_items(aapi, w.b, w.code)[mine_b]["locked"] is False


@pytest.mark.parametrize("private", [False, True], ids=["visible", "private"])
async def test_a_contributor_learns_nothing_about_other_contributed_questions(
    c: Contrib, aapi: AnswerApi, w: CW, engine: Any, auth_db: Any, private: bool
) -> None:
    mine_a = c.add(w.a, w.code, "가람이 보탠 질문")
    q_b = c.add(w.b, w.code, "나래가 보탠 질문")
    x = aapi.person(f"엑스{secrets.token_hex(4)}")
    aapi.answer(x, w.code, w.q("다가올 질문"), "엑스의 다른 답")
    with capture_app_sql() as captured:
        r0 = aapi.summary(w.a.token, w.code)
    s0 = selects(captured)
    rows0 = await rerun_selects_per_statement(engine, s0)
    if private:
        await insert_private_answer(auth_db, q_b, user_id=x.user_id)
    else:
        aapi.answer(x, w.code, q_b, "엑스가 나래 질문에 단 답")
    with capture_app_sql() as captured1:
        r1 = aapi.summary(w.a.token, w.code)
    assert r1.json() == r0.json()
    assert await rerun_selects_per_statement(engine, s0) == rows0
    assert await rerun_selects_per_statement(engine, selects(captured1)) == rows0
    assert summary_items(aapi, w.a, w.code)[mine_a]["locked"] is False


async def test_an_owner_question_answer_leaks_nothing_to_a_contributor(
    c: Contrib, aapi: AnswerApi, w: CW, engine: Any
) -> None:
    c.add(w.a, w.code, "가람이 보탠 질문")
    x = aapi.person(f"엑스{secrets.token_hex(4)}")
    aapi.answer(x, w.code, w.q("지난 질문"), "엑스 답")
    with capture_app_sql() as captured:
        r0 = aapi.summary(w.a.token, w.code)
    s0 = selects(captured)
    rows0 = await rerun_selects_per_statement(engine, s0)
    aapi.answer(x, w.code, w.q("다가올 질문"), "엑스가 주인 질문에 단 답")
    r1 = aapi.summary(w.a.token, w.code)
    assert r1.json() == r0.json()
    assert await rerun_selects_per_statement(engine, s0) == rows0


# ---------------------------------------------------------------- 새지 않는 것 2 (닉네임)


async def test_a_viewer_who_cannot_see_gets_no_summary_and_no_contributor_name_in_selects(
    c: Contrib, aapi: AnswerApi, engine: Any
) -> None:
    # 대문자를 넣어 `nickname`과 `nickname_key`가 서로의 일부분이 아니게 한다.
    tag = secrets.token_hex(3).upper()
    w = make_cw(aapi)
    a2 = aapi.person(f"Contrib{tag}Q")
    aapi.answer(a2, w.code, w.q("다가올 질문"), "보탤 사람 답")
    c.add(a2, w.code, "대문자 이름이 보탠 질문")
    assert a2.nickname is not None
    markers = {a2.nickname, nickname_key_of(a2.nickname)}
    assert nickname_key_of(a2.nickname) != a2.nickname
    with capture_app_sql() as captured:
        r = aapi.summary(w.loner.token, w.code)
    assert r.status_code == 200, r.text
    assert r.json()["summary"] is None
    assert a2.nickname not in r.text
    rows = await rerun_selects(engine, selects(captured))
    assert markers_in_rows(rows, markers) == set()


@pytest.mark.parametrize("auth", ["none", "owner", "participant"])
async def test_the_invite_selects_return_no_contributor_nickname_or_key(
    c: Contrib, aapi: AnswerApi, engine: Any, auth: str
) -> None:
    tag = secrets.token_hex(3).upper()
    w = make_cw(aapi)
    a2 = aapi.person(f"Adder{tag}Z")
    aapi.answer(a2, w.code, w.q("다가올 질문"), "보탤 사람 답")
    c.add(a2, w.code, "초대 열기에서 숨을 보탠 사람")
    assert a2.nickname is not None
    markers = {a2.nickname, nickname_key_of(a2.nickname)}
    token = {"none": None, "owner": w.owner.token, "participant": w.b.token}[auth]
    headers = {"Authorization": f"Bearer {token}"} if token else None
    with capture_app_sql() as captured:
        r = aapi.invite(w.code, headers=headers)
    assert r.status_code == 200, r.text
    assert a2.nickname not in r.text
    rows = await rerun_selects(engine, selects(captured))
    assert markers_in_rows(rows, markers) == set()


# ---------------------------------------------------------------- 쿼리 수


async def _season_with_contributed(
    aapi: AnswerApi, auth_db: Any, n_contributed: int
) -> tuple[CW, Any]:
    """주인 질문 1개 + 보탠 질문 `n_contributed`개(보탠 사람은 모두 다름, 각자 답 하나).

    보탠 질문 행과 계정·답은 SQL로 넣는다(쿼리 수 셈과 상관없는 준비).
    """
    from sqlalchemy import text

    w = make_cw(aapi, [("주인 질문", "present")])
    at = datetime(2031, 1, 1, tzinfo=UTC)
    users = await insert_users(
        auth_db, [f"보탬{secrets.token_hex(5)}" for _ in range(n_contributed)], at
    )
    qids = [str(uuid.uuid4()) for _ in users]
    async with auth_db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO questions "
                "(id, season_id, text, position, answer_phase, zone, state, added_by_user_id) "
                "VALUES (:id, :s, :t, :p, 'before_reveal', 'present', 'visible', :u)"
            ),
            [
                {
                    "id": uuid.UUID(q),
                    "s": uuid.UUID(w.id),
                    "t": f"보탠 질문 {i}",
                    "p": 2 + i,
                    "u": uuid.UUID(u),
                }
                for i, (q, u) in enumerate(zip(qids, users, strict=True))
            ],
        )
    # 보탠 사람마다 주인 질문에 보이는 답 하나(참여자), 보탠 질문 절반에 답 하나.
    await insert_answers(
        auth_db,
        [{"question_id": w.q("주인 질문"), "created_at": at, "user_id": u} for u in users]
        + [{"question_id": q, "created_at": at} for q in qids[::2]],
    )
    return w, users


@pytest.mark.parametrize("n", [1, 5, 29], ids=["one", "five", "twenty-nine"])
async def test_summary_takes_at_most_8_queries_with_many_contributed_questions(
    aapi: AnswerApi, auth_db: Any, n: int
) -> None:
    w, _ = await _season_with_contributed(aapi, auth_db, n)
    for p in (w.a, w.owner):
        with count_queries() as captured:
            r = aapi.summary(p.token, w.code)
        assert r.status_code == 200, r.text
        assert len(captured) <= CAP_SUMMARY, "\n---\n".join(x.statement for x in captured)
        items = r.json()["summary"]["questions"]
        assert sum(1 for q in items if q["added_by_nickname"] is not None) == n


async def test_summary_query_count_does_not_grow_with_contributed_questions(
    aapi: AnswerApi, auth_db: Any
) -> None:
    counts = []
    for n in (1, 29):
        w, _ = await _season_with_contributed(aapi, auth_db, n)
        with count_queries() as captured:
            r = aapi.summary(w.a.token, w.code)
        assert r.status_code == 200, r.text
        counts.append(len(captured))
    assert len(set(counts)) == 1, counts


async def test_summary_query_count_is_the_same_for_the_contributor_with_many_own_questions(
    c: Contrib, aapi: AnswerApi, clock: FakeClock
) -> None:
    # answers 계약: 보는 계정의 보탠 질문이 0개여도 29개여도 같다.
    counts = []
    for n in (0, 1, 29):
        w = make_cw(aapi, [("주인 질문", "present")])
        for i in range(n):
            q = c.add(w.a, w.code, f"내가 보탠 질문 {i}")
            if i % 2 == 0:
                aapi.answer(w.b, w.code, q, f"나래 답 {i}")
        with count_queries() as captured:
            r = aapi.summary(w.a.token, w.code)
        assert r.status_code == 200, r.text
        assert len(captured) <= CAP_SUMMARY
        counts.append(len(captured))
        items = summary_items(aapi, w.a, w.code)
        locked = [q["locked"] for q in items.values() if q["added_by_me"]]
        assert locked == [i % 2 == 0 for i in range(n)]
    assert len(set(counts)) == 1, counts


def test_the_contributed_question_order_follows_position(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    c.add(w.a, w.code, "지난 구역에 보탬", "past")
    c.add(w.b, w.code, "다가올 구역에 보탬", "future")
    invite_ids = [q["id"] for q in aapi.invite(w.code).json()["season"]["questions"]]
    for p in (w.a, w.b, w.owner):
        body = aapi.summary_ok(p, w.code)
        assert [q["question_id"] for q in body["summary"]["questions"]] == invite_ids
