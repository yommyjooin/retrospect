"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" →
"`SeasonDetail`·`InviteSeason`에
더하는 것", `contracts/answers.md` "닫힌 시즌·보관한 질문 (#280)", "용어"의 보이는 답.

- `SeasonDetail`: `closed`(닫힌 시즌), `others_answered`(남의 답 행이 하나라도: 나만 보는 답,
  보관·지운
  질문의 답 포함). `questions`는 보이는 질문과 보관한 질문(`position` 오름차순, 지운 질문 없음),
  항목에
  `archived`, `has_answers`(답 행이 하나라도, 나만 보는 답 포함).
- `InviteSeason`: `closed`. `questions`는 보이는 질문만(보관·지운 질문은 `id`도 없다).
- 시즌 요약: `season.questions`·`summary.questions`는 보이는 질문만. 참여자·함께한 사람은 보이는 답
  정의로(보관한 질문에만 답이 있는 계정은 공개 전후 모두 참여자가 아니다, 12-15 #420).
- 답 목록: 보이는 질문의 답만(보는 계정의 답도). `question_id`가 보관·지운 질문이면 `400
  invalid_question`.
  보관·지운 질문의 답 본문은 이 요청의 어느 SELECT 결과 행에도 없다.
- 답 작성 5단계: 보관·지운 질문이면 `400 invalid_question`.
- `hide_problem`은 보이는 답 정의로 센다: 보관·지운 질문의 답은 공개 후에도 언제든 나만 보기·지우기
  된다.
- `season_full`은 질문 상태와 상관없이 모든 답 행을 센다.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import (
    DETAIL_QUESTION_KEYS,
    INVITE_SEASON_KEYS,
    QUESTION_KEYS,
    SEASON_DETAIL_KEYS,
    FakeClock,
)
from tests.acceptance.support_answers import (
    AnswerApi,
    capture_app_sql,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_lists import insert_answers, marker
from tests.acceptance.support_season_manage import (
    MW,
    Manage,
    answer_rows_full,
    assert_error,
    detail_of,
    detail_ok,
    make_mw,
)
from tests.acceptance.support_visible import force_private


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


def guest(aapi: AnswerApi, tag: str = "손님") -> Any:
    return aapi.person(f"{tag}{uuid.uuid4().hex[:8]}")


# ---------------------------------------------------------------- 키 집합


def test_season_detail_keys_are_exactly_the_old_keys_plus_closed_and_others_answered(
    aapi: AnswerApi,
) -> None:
    w = make_mw(aapi)
    assert set(w.season) == SEASON_DETAIL_KEYS
    assert {
        "id",
        "title",
        "theme",
        "object_type",
        "visibility",
        "question_set",
        "reveal_at",
        "contribute_closes_at",
        "past_season_at",
        "created_at",
        "invite_code",
        "questions",
        "closed",
        "others_answered",
    } == SEASON_DETAIL_KEYS
    for q in w.season["questions"]:
        # #737: `added_by_nickname`을 더해 여덟 키다.
        assert (
            set(q)
            == DETAIL_QUESTION_KEYS
            == QUESTION_KEYS
            | {
                "archived",
                "has_answers",
                "added_by_nickname",
            }
        )


def test_invite_season_keys_are_exactly_the_old_keys_plus_closed_and_stage(aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    got = aapi.invite(w.code).json()["season"]
    assert set(got) == INVITE_SEASON_KEYS
    assert {
        "invite_code",
        "title",
        "theme",
        "object_type",
        "reveal_at",
        "questions",
        "people_count",
        "owner_nickname",
        "closed",
        "stage",  # #293
    } == INVITE_SEASON_KEYS
    for q in got["questions"]:
        assert set(q) == {"id", "position", "text", "answer_phase", "zone"}  # #295
    me = guest(aapi)
    summary = aapi.summary_ok(me, w.code)["season"]
    assert set(summary) == INVITE_SEASON_KEYS
    for q in summary["questions"]:
        assert set(q) == {"id", "position", "text", "answer_phase", "zone"}  # #295


def test_a_new_season_is_open_with_no_others_answers_and_no_archived_or_answered_questions(
    aapi: AnswerApi,
) -> None:
    w = make_mw(aapi)
    for got in (
        w.season,
        detail_of(aapi, w),
        aapi.list_seasons(w.owner.token).json()["seasons"][0],
    ):
        assert got["closed"] is False
        assert got["others_answered"] is False
        assert [(q["archived"], q["has_answers"]) for q in got["questions"]] == [(False, False)] * 4
    assert aapi.invite(w.code).json()["season"]["closed"] is False


def test_closed_shows_in_detail_list_invite_and_summary(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    closed = detail_ok(m.close(w.owner.token, w.id))
    assert closed["closed"] is True
    assert detail_of(aapi, w)["closed"] is True
    assert aapi.list_seasons(w.owner.token).json()["seasons"][0]["closed"] is True
    assert aapi.invite(w.code).json()["season"]["closed"] is True
    assert aapi.summary_ok(w.owner, w.code)["season"]["closed"] is True
    opened = detail_ok(m.reopen(w.owner.token, w.id))
    assert opened["closed"] is False
    assert aapi.invite(w.code).json()["season"]["closed"] is False


# ---------------------------------------------------------------- others_answered


def test_others_answered_is_false_with_only_the_owners_answers(aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    aapi.answer(w.owner, w.code, w.q(0), "주인 답")
    assert detail_of(aapi, w)["others_answered"] is False


async def test_others_answered_is_true_with_another_accounts_answer_and_false_after_it_is_deleted(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "손님 답")
    assert detail_of(aapi, w)["others_answered"] is True
    await force_private(auth_db, a["id"])  # 하나뿐인 보이는 답은 지울 수 없다(12-15 #420)
    assert aapi.delete_answer(g.token, a["id"]).status_code == 204
    assert detail_of(aapi, w)["others_answered"] is False


async def test_others_answered_counts_another_accounts_private_answer(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(0), "손님 답")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    assert detail_of(aapi, w)["others_answered"] is True


@pytest.mark.parametrize("action", ["archive", "delete"])
async def test_others_answered_counts_answers_on_archived_and_deleted_questions(
    m: Manage, aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "남는 답")
    aapi.answer(g, w.code, w.q(1), "숨길 질문의 답")
    detail_ok(m.hide_question(action, w.owner.token, w.id, w.q(1)))
    # 손님이 보이는 질문의 답을 지워도 숨긴 질문의 답 행이 남는다(공개 전).
    first = next(a for a in aapi.answers_all(g, w.code) if a["question_id"] == w.q(0))
    await force_private(auth_db, first["id"])  # 남은 보이는 답이라 API로는 409(12-15 #420)
    assert aapi.delete_answer(g.token, first["id"]).status_code == 204
    assert detail_of(aapi, w)["others_answered"] is True


# ---------------------------------------------------------------- questions: archived, has_answers


async def test_has_answers_is_true_once_any_answer_row_exists_including_a_private_one(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    a = aapi.answer(g, w.code, w.q(1), "답")
    await force_private(auth_db, a["id"])  # 하나뿐인 답(API로는 409, 12-15 #420)
    qs = detail_of(aapi, w)["questions"]
    assert [q["has_answers"] for q in qs] == [False, True, False, False]
    aapi.answer(w.owner, w.code, w.q(2), "주인 답")
    qs = detail_of(aapi, w)["questions"]
    assert [q["has_answers"] for q in qs] == [False, True, True, False]
    assert aapi.delete_answer(g.token, a["id"]).status_code == 204
    assert [q["has_answers"] for q in detail_of(aapi, w)["questions"]] == [
        False,
        False,
        True,
        False,
    ]


def test_has_answers_gives_no_count_or_author(aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    for i in range(3):
        aapi.answer(guest(aapi), w.code, w.q(0), f"답 {i}")
    q = detail_of(aapi, w)["questions"][0]
    assert q["has_answers"] is True
    assert set(q) == DETAIL_QUESTION_KEYS


def test_season_detail_lists_visible_and_archived_questions_in_position_order_without_deleted(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    got = detail_ok(m.delete_question(w.owner.token, w.id, w.q(2)))
    assert [q["id"] for q in got["questions"]] == [w.q(0), w.q(1), w.q(3)]
    assert [q["archived"] for q in got["questions"]] == [False, True, False]
    assert [q["position"] for q in got["questions"]] == [
        w.season["questions"][i]["position"] for i in (0, 1, 3)
    ]
    assert detail_of(aapi, w)["questions"] == got["questions"]


def test_the_invite_shows_only_visible_questions(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(2)))
    got = aapi.invite(w.code).json()["season"]["questions"]
    assert [q["id"] for q in got] == [w.q(0), w.q(3)]
    text = aapi.invite(w.code).text
    for hidden in (w.q(1), w.q(2), "질문 나", "질문 다"):
        assert hidden not in text


def test_the_summary_gives_only_visible_questions_in_season_and_summary(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "답")
    aapi.answer(g, w.code, w.q(1), "보관할 질문 답")
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(2)))
    for p in (g, w.owner):
        body = aapi.summary_ok(p, w.code)
        assert [q["id"] for q in body["season"]["questions"]] == [w.q(0), w.q(3)]
        assert body["summary"] is not None
        assert [q["question_id"] for q in body["summary"]["questions"]] == [w.q(0), w.q(3)]


def test_unarchiving_brings_the_question_back_to_the_invite_in_its_position(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    detail_ok(m.unarchive(w.owner.token, w.id, w.q(1)))
    got = aapi.invite(w.code).json()["season"]["questions"]
    assert [q["id"] for q in got] == [w.q(0), w.q(1), w.q(2), w.q(3)]


# ---------------------------------------------------------------- 답 목록


@pytest.mark.parametrize("action", ["archive", "delete"])
def test_the_answer_list_leaves_out_answers_on_hidden_questions_even_the_viewers_own(
    m: Manage, aapi: AnswerApi, clock: FakeClock, action: str
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    keep = aapi.answer(g, w.code, w.q(0), "남는 답")
    aapi.answer(g, w.code, w.q(1), "숨길 답")
    other = guest(aapi)
    other_keep = aapi.answer(other, w.code, w.q(0), "남의 남는 답")
    aapi.answer(other, w.code, w.q(1), "남의 숨길 답")
    detail_ok(m.hide_question(action, w.owner.token, w.id, w.q(1)))
    assert [a["id"] for a in aapi.answers_all(g, w.code)] == [keep["id"]]
    clock.set(w.reveal_at)
    g = aapi.relogin(g)
    got = {a["id"] for a in aapi.answers_all(g, w.code)}
    assert got == {keep["id"], other_keep["id"]}
    owner = aapi.relogin(w.owner)
    assert {a["id"] for a in aapi.answers_all(owner, w.code)} == got


@pytest.mark.parametrize("action", ["archive", "delete"])
def test_question_id_of_a_hidden_question_in_the_answer_list_is_invalid_question(
    m: Manage, aapi: AnswerApi, action: str
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    aapi.answer(g, w.code, w.q(1), "답")
    aapi.answer(g, w.code, w.q(0), "다른 답")
    detail_ok(m.hide_question(action, w.owner.token, w.id, w.q(1)))
    assert_error(aapi.answers_page(g.token, w.code, question_id=w.q(1)), 400, "invalid_question")
    assert_error(
        aapi.answers_page(w.owner.token, w.code, question_id=w.q(1)), 400, "invalid_question"
    )


@pytest.mark.parametrize("action", ["archive", "delete"])
async def test_no_select_of_the_answer_list_returns_a_body_on_a_hidden_question(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str
) -> None:
    w = make_mw(aapi)
    g = guest(aapi)
    hidden_mine = marker("hidden-mine")
    hidden_other = marker("hidden-other")
    other = guest(aapi)
    aapi.answer(g, w.code, w.q(0), "남는 답")
    aapi.answer(g, w.code, w.q(1), hidden_mine)
    aapi.answer(other, w.code, w.q(0), "남의 남는 답")
    aapi.answer(other, w.code, w.q(1), hidden_other)
    detail_ok(m.hide_question(action, w.owner.token, w.id, w.q(1)))
    clock.set(w.reveal_at - timedelta(microseconds=1))
    g = aapi.relogin(g)  # 한 번만: 같은 번호로 60초 안에 다시 받으면 429(auth 계약)
    for at in (w.reveal_at - timedelta(microseconds=1), w.reveal_at):
        clock.set(at)
        with capture_app_sql() as captured:
            r = aapi.answers_page(g.token, w.code)
        assert r.status_code == 200, r.text
        assert hidden_mine not in r.text and hidden_other not in r.text
        rows = await rerun_selects(auth_db, captured)
        assert markers_in_rows(rows, {hidden_mine, hidden_other}) == set()


# ---------------------------------------------------------------- 답 작성


@pytest.mark.parametrize("action", ["archive", "delete"])
async def test_answering_a_hidden_question_is_invalid_question_and_saves_nothing(
    m: Manage, aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    w = make_mw(aapi)
    detail_ok(m.hide_question(action, w.owner.token, w.id, w.q(1)))
    g = guest(aapi)
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(1), "body": "답"})
    assert_error(r, 400, "invalid_question")
    r = aapi.post_answer(w.owner.token, w.code, {"question_id": w.q(1), "body": "답"})
    assert_error(r, 400, "invalid_question")
    assert await answer_rows_full(auth_db, w.id) == []


def test_invalid_question_for_a_hidden_question_comes_before_the_body_check(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    g = guest(aapi)
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(1), "body": ""})
    assert_error(r, 400, "invalid_question")


# ---------------------------------------------------------------- 참여자(공개 후 보이는 답)


async def _account_with_answers_only_on_an_archived_question(
    m: Manage, aapi: AnswerApi, w: MW, engine: Any
) -> Any:
    """공개 전에 A·B에 답한 뒤 B를 보관하고(A가 남아 통과), A 답을 지운 계정.

    A 답은 이제 마지막 보이는 답이라 API로는 지울 수 없다(12-15 #420). DB로 나만 보는 답으로 둔 뒤
    지운다(배포 전 데이터 흉내).
    """
    x = guest(aapi, "엑스")
    a = aapi.answer(x, w.code, w.q(0), "지울 답")
    aapi.answer(x, w.code, w.q(1), "보관될 질문의 답")
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    assert_error(aapi.delete_answer(x.token, a["id"]), 409, "last_visible_answer")
    await force_private(engine, a["id"])
    assert aapi.delete_answer(x.token, a["id"]).status_code == 204
    return x


@pytest.mark.parametrize(
    "delta",
    [
        pytest.param(-timedelta(days=1), id="1d-before"),
        pytest.param(-timedelta(microseconds=1), id="1us-before"),
    ],
)
async def test_before_reveal_an_account_answering_only_archived_questions_is_not_a_participant(
    m: Manage, aapi: AnswerApi, auth_db: Any, clock: FakeClock, delta: timedelta
) -> None:
    # 12-15 #420(d): 보관한 질문의 답은 보이는 답이 아니다. 공개 전에도 참여자가 아니고 수에 없다.
    w = make_mw(aapi)
    x = await _account_with_answers_only_on_an_archived_question(m, aapi, w, auth_db)
    clock.set(w.reveal_at + delta)
    x = aapi.relogin(x)
    body = aapi.summary_ok(x, w.code)
    assert body["viewer"]["is_participant"] is False
    assert body["summary"] is None
    assert body["season"]["people_count"] == 1  # 주인(닉네임 있음)만
    assert aapi.invite(w.code).json()["season"]["people_count"] == 1
    owner = aapi.relogin(w.owner)
    names = [p["nickname"] for p in aapi.summary_ok(owner, w.code)["summary"]["participants"]]
    assert x.nickname not in names


async def test_after_reveal_an_account_with_answers_only_on_archived_questions_is_not_a_participant(
    m: Manage, aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    w = make_mw(aapi)
    x = await _account_with_answers_only_on_an_archived_question(m, aapi, w, auth_db)
    clock.set(w.reveal_at)
    x = aapi.relogin(x)
    body = aapi.summary_ok(x, w.code)
    assert body["viewer"]["is_participant"] is False
    assert body["summary"] is None
    assert body["season"]["people_count"] == 1  # 주인만
    owner = aapi.relogin(w.owner)
    names = [p["nickname"] for p in aapi.summary_ok(owner, w.code)["summary"]["participants"]]
    assert x.nickname not in names
    # 공개 뒤 질문에도 답하지 못한다(볼 수 있는 계정이 아님).
    r = aapi.post_answer(x.token, w.code, {"question_id": w.q(3), "body": "뒤"})
    assert_error(r, 403, "not_participant")


# ---------------------------------------------------------------- hide_problem


async def test_after_reveal_an_answer_on_an_archived_question_does_not_count_as_another_visible(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    w = make_mw(aapi)
    x = guest(aapi)
    a = aapi.answer(x, w.code, w.q(0), "보이는 답")
    c = aapi.answer(x, w.code, w.q(1), "보관될 질문의 답")
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    clock.set(w.reveal_at)
    x = aapi.relogin(x)
    assert_error(aapi.delete_answer(x.token, a["id"]), 409, "last_visible_answer")
    r = aapi.patch_answer(x.token, a["id"], {"is_private": True})
    assert_error(r, 409, "last_visible_answer")
    # 보관한 질문의 답은 공개 후에도 언제든 나만 보기·지우기 된다.
    assert aapi.set_private(x, c["id"], True)["is_private"] is True
    assert aapi.delete_answer(x.token, c["id"]).status_code == 204


def test_after_reveal_the_only_answer_on_a_deleted_question_can_be_deleted(
    m: Manage, aapi: AnswerApi, clock: FakeClock
) -> None:
    w = make_mw(aapi)
    x = guest(aapi)
    a = aapi.answer(x, w.code, w.q(0), "보이는 답")
    d = aapi.answer(x, w.code, w.q(1), "지울 질문의 답")
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    clock.set(w.reveal_at + timedelta(days=1))
    x = aapi.relogin(x)
    assert aapi.delete_answer(x.token, d["id"]).status_code == 204
    assert_error(aapi.delete_answer(x.token, a["id"]), 409, "last_visible_answer")


# ---------------------------------------------------------------- season_full


async def test_season_full_counts_answer_rows_on_archived_questions_too(
    m: Manage, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, ["남길 질문", "보관할 질문"])
    rows = [{"question_id": w.q(1), "created_at": aapi.clock()} for _ in range(1000)]
    ids = await insert_answers(auth_db, rows)
    # 보관해도 보이는 답 0 검사에 걸리지 않게 행을 모두 나만 보는 답으로 둔다(셈에는 든다).
    from sqlalchemy import text

    async with auth_db.begin() as conn:
        await conn.execute(
            text("UPDATE answers SET is_private = true WHERE id = ANY(:ids)"),
            {"ids": [uuid.UUID(i) for i in ids]},
        )
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    g = guest(aapi)
    r = aapi.post_answer(g.token, w.code, {"question_id": w.q(0), "body": "1001번째"})
    assert_error(r, 409, "season_full")
