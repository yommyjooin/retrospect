"""계약: `docs/architecture/contracts/seasons.md` "혼자 시즌의 초대 코드 경로 (#172)",
`contracts/answers.md` "`GET /invites/{code}/summary`"(혼자 시즌 주인 예외), "쿼리 수".

- `GET /invites/{code}/summary`, `GET /invites/{code}/answers`, `POST /invites/{code}/answers`는
  시즌이 "private"이면 보는 계정이 그 시즌 주인일 때만 "link" 시즌과 같게 동작한다.
  그 밖의 계정은 404 not_found(형식이 틀린 코드·없는 코드와 구분할 수 없다). 검사 순서의 자리는
  지금 404가 나는 자리 그대로(인증 401이 먼저).
- `GET /invites/{code}`는 혼자 시즌의 주인에게도 404.
- 혼자 시즌의 주인이 답을 남기면 참여자다. 혼자 시즌에는 주인 말고 참여자가 생기지 않는다.
- `POST /invites/{code}/reveal-seen`(#76 3덩어리)도 혼자 시즌은 주인에게만 찾아진다.
- 혼자 시즌 주인의 `/invites/{code}/*` 요청도 같은 쿼리 수 상한(summary 8, answers 6, POST 9.
  summary는 #76 3덩어리 `viewer.reveal_seen`으로 7 → 8).
- 답 받는 기간은 #76 3덩어리 규칙(`write_problem`): 공개 전 질문은 공개 후에도 받고,
  공개 뒤 질문은 공개 전에 `409 question_not_open`. `question_closed`는 없다.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from datetime import timedelta
from functools import partial
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import INVITE_ALPHABET, Factory, FakeClock
from tests.acceptance.support_answers import (
    AFTER,
    ONE_US,
    AnswerApi,
    Person,
    capture_app_sql,
    comparable,
    is_select,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_settings import (
    SettingsWorld,
    answer_rows,
    assert_error,
    assert_unauthorized,
    make_world,
    season_ok,
)

CAP_SUMMARY = 8
CAP_LIST = 6
CAP_POST = 9


@pytest.fixture
def solo(aapi: AnswerApi) -> SettingsWorld:
    """혼자 시즌(`POST /seasons`의 `visibility: "private"`)과 그 주인."""
    w = make_world(aapi, visibility="private", nickname="혼자")
    assert w.season["visibility"] == "private"
    return w


def body_of(qid: str, text: str = "답") -> dict[str, str]:
    return {"question_id": qid, "body": text}


def other(aapi: AnswerApi, name: str = "남") -> Person:
    return aapi.person(f"{name}{uuid.uuid4().hex[:6]}")


def strip_codes(summary: dict[str, Any]) -> dict[str, Any]:
    """두 시즌의 요약을 비교할 수 있게 시즌마다 다른 값(id·코드)을 가린다."""
    season = dict(summary["season"])
    season["invite_code"] = "<code>"
    season["questions"] = [{**q, "id": "<id>"} for q in season["questions"]]
    s = summary["summary"]
    if s is not None:
        s = {**s, "questions": [{**q, "question_id": "<id>"} for q in s["questions"]]}
    return {**summary, "season": season, "summary": s}


def items_view(items: list[dict[str, Any]]) -> list[tuple[Any, ...]]:
    return [(a["author_nickname"], a["body"], a["is_mine"]) for a in items]


# ---------------------------------------------------------------- 주인: link 시즌과 같게


def test_the_owner_opens_the_summary_of_a_private_season(
    aapi: AnswerApi, solo: SettingsWorld
) -> None:
    body = aapi.summary_ok(solo.owner, solo.code)
    assert body["viewer"] == {
        "is_owner": True,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert body["summary"] is not None
    assert [q["question_id"] for q in body["summary"]["questions"]] == [
        solo.q_before,
        solo.q_after,
    ]
    assert body["season"]["invite_code"] == solo.code


def test_the_private_summary_for_the_owner_equals_the_link_summary(aapi: AnswerApi) -> None:
    owner = aapi.person(f"주인{uuid.uuid4().hex[:6]}")
    link = make_world(aapi, owner=owner)
    private = make_world(aapi, owner=owner, visibility="private")
    for w in (link, private):
        aapi.answer(owner, w.code, w.q_before, "내 답")
    a = aapi.summary_ok(owner, link.code)
    b = aapi.summary_ok(owner, private.code)
    assert strip_codes(a) == strip_codes(b)
    assert b["viewer"] == {
        "is_owner": True,
        "is_participant": True,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert b["season"]["people_count"] == 1


def test_the_owner_writes_an_answer_on_a_private_season_and_becomes_a_participant(
    aapi: AnswerApi, solo: SettingsWorld
) -> None:
    item = aapi.answer(solo.owner, solo.code, solo.q_before, "혼자 남기는 답")
    assert item["is_mine"] is True
    assert item["body"] == "혼자 남기는 답"
    summary = aapi.summary_ok(solo.owner, solo.code)
    assert summary["viewer"]["is_participant"] is True
    assert summary["summary"]["questions"][0]["has_mine"] is True
    assert [p["is_me"] for p in summary["summary"]["participants"]] == [True]


def test_the_owner_lists_answers_of_a_private_season(aapi: AnswerApi, solo: SettingsWorld) -> None:
    aapi.answer(solo.owner, solo.code, solo.q_before, "첫 답")
    items = aapi.answers_all(solo.owner, solo.code)
    assert items_view(items) == [(solo.owner.nickname, "첫 답", True)]
    only = aapi.answers_all(solo.owner, solo.code, question_id=solo.q_after)
    assert only == []


def test_answer_rules_on_a_private_season_are_the_same_as_on_a_link_season(
    aapi: AnswerApi, clock: FakeClock, solo: SettingsWorld
) -> None:
    owner = solo.owner
    r = aapi.post_answer(owner.token, solo.code, body_of(solo.q_after))
    assert_error(r, 409, "question_not_open")
    aapi.answer(owner, solo.code, solo.q_before, "하나")
    assert_error(
        aapi.post_answer(owner.token, solo.code, body_of(solo.q_before)), 409, "already_answered"
    )
    assert_error(aapi.post_answer_raw(owner.token, solo.code, b"["), 400, "invalid_body")
    assert_error(aapi.post_answer(owner.token, solo.code, body_of("x")), 400, "invalid_question")
    assert_error(
        aapi.post_answer(owner.token, solo.code, body_of(solo.q_before, " ")),
        400,
        "invalid_answer_body",
    )
    clock.set(solo.reveal_at - ONE_US)
    assert_error(
        aapi.post_answer(owner.token, solo.code, body_of(solo.q_after)), 409, "question_not_open"
    )
    assert_error(aapi.reveal_seen(owner.token, solo.code), 409, "not_revealed")
    clock.set(solo.reveal_at)
    # 공개 시각부터 공개 뒤 질문을 받고, 연출 본 기록을 남긴다(링크 시즌과 같다).
    aapi.answer(owner, solo.code, solo.q_after, "공개 뒤 답")
    r = aapi.reveal_seen(owner.token, solo.code)
    assert r.status_code == 201, r.text
    assert aapi.summary_ok(owner, solo.code)["viewer"]["reveal_seen"] is True
    # 공개 전 질문은 공개 후에도 받는다: 지운 뒤 다시 쓰면 201, 이미 있으면 already_answered.
    first = next(a for a in aapi.answers_all(owner, solo.code) if a["body"] == "하나")
    assert aapi.delete_answer(owner.token, first["id"]).status_code == 204
    aapi.answer(owner, solo.code, solo.q_before, "공개 뒤에 다시")
    assert_error(
        aapi.post_answer(owner.token, solo.code, body_of(solo.q_before)), 409, "already_answered"
    )
    items = aapi.answers_all(owner, solo.code)
    assert sorted(a["body"] for a in items) == ["공개 뒤 답", "공개 뒤에 다시"]


def test_the_owner_without_a_nickname_gets_nickname_required_not_404(aapi: AnswerApi) -> None:
    owner = aapi.person()  # 닉네임 없음
    season = aapi.new_season(owner, ["질문"], visibility="private")
    assert season["visibility"] == "private"
    r = aapi.post_answer(owner.token, season["invite_code"], body_of(season["questions"][0]["id"]))
    assert_error(r, 409, "nickname_required")
    assert aapi.summary(owner.token, season["invite_code"]).status_code == 200
    assert aapi.answers_page(owner.token, season["invite_code"]).status_code == 200


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(lambda c: c.replace("-", ""), id="normal"),
        pytest.param(lambda c: c.lower(), id="lowercase"),
        pytest.param(lambda c: c[:4] + "%20" + c[5:], id="space"),
    ],
)
def test_any_spelling_of_the_code_works_for_the_owner(
    aapi: AnswerApi, solo: SettingsWorld, spell: Any
) -> None:
    code = spell(solo.code)
    assert aapi.summary_ok(solo.owner, code) == aapi.summary_ok(solo.owner, solo.code)
    assert aapi.answers_page(solo.owner.token, code).status_code == 200
    r = aapi.post_answer(solo.owner.token, code, body_of(solo.q_before, "철자"))
    assert r.status_code == 201, r.text


def test_a_season_made_private_with_only_the_owners_answers_keeps_them(
    aapi: AnswerApi,
) -> None:
    w = make_world(aapi)
    aapi.answer(w.owner, w.code, w.q_before, "링크일 때 남긴 내 답")
    season_ok(aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"}))
    items = aapi.answers_all(w.owner, w.code)
    assert items_view(items) == [(w.owner.nickname, "링크일 때 남긴 내 답", True)]
    assert aapi.summary_ok(w.owner, w.code)["viewer"]["is_participant"] is True


# ------------------------------------------------ 주인에게도 GET /invites/{code}는 404


def test_get_invite_is_404_for_a_private_season_even_with_the_owners_token(
    aapi: AnswerApi, solo: SettingsWorld
) -> None:
    for headers in ({}, {"Authorization": f"Bearer {solo.owner.token}"}):
        assert_error(aapi.invite(solo.code, headers=headers), 404, "not_found")


# ---------------------------------------------------------------- 주인 아닌 계정: 404


def _missing_code(*taken: str) -> str:
    missing = "ZZZZZZZZ"
    while missing in {t.replace("-", "") for t in taken}:
        missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    return missing


def _calls(aapi: AnswerApi, token: str, code: str, qid: str) -> dict[str, httpx.Response]:
    return {
        "summary": aapi.summary(token, code),
        "answers": aapi.answers_page(token, code),
        "answers-question": aapi.answers_page(token, code, question_id=qid),
        "post": aapi.post_answer(token, code, body_of(qid)),
    }


async def test_another_account_gets_the_same_404_as_a_missing_code(
    aapi: AnswerApi, solo: SettingsWorld, auth_db: Any
) -> None:
    aapi.answer(solo.owner, solo.code, solo.q_before, "주인 답")
    stranger = other(aapi)
    private = _calls(aapi, stranger.token, solo.code, solo.q_before)
    missing = _calls(aapi, stranger.token, _missing_code(solo.code), solo.q_before)
    malformed = _calls(aapi, stranger.token, "ZZZZ-ZZZU", solo.q_before)
    for name in private:
        for group in (private, missing, malformed):
            assert_error(group[name], 404, "not_found")
        assert comparable(private[name]) == comparable(missing[name]) == comparable(malformed[name])
    rows = await answer_rows(auth_db, solo.id)
    assert {str(r["user_id"]) for r in rows} == {solo.owner.user_id}


def test_another_account_still_gets_404_after_reveal(
    aapi: AnswerApi, clock: FakeClock, solo: SettingsWorld
) -> None:
    clock.set(solo.reveal_at + timedelta(days=1))
    stranger = other(aapi)
    for r in _calls(aapi, stranger.token, solo.code, solo.q_after).values():
        assert_error(r, 404, "not_found")


def test_404_for_another_account_comes_before_body_and_nickname_checks(
    aapi: AnswerApi, solo: SettingsWorld
) -> None:
    no_nick = aapi.person()
    assert_error(aapi.post_answer_raw(no_nick.token, solo.code, b"{"), 404, "not_found")
    assert_error(
        aapi.post_answer(no_nick.token, solo.code, body_of(solo.q_before)), 404, "not_found"
    )
    assert_error(aapi.answers_page(no_nick.token, solo.code, limit="0"), 404, "not_found")


def test_without_login_the_private_paths_are_401_before_404(
    aapi: AnswerApi, solo: SettingsWorld
) -> None:
    for authorization in (None, "Basic eDp5", "Bearer unknownTokenUnknownToken0123"):
        assert_unauthorized(aapi.summary(None, solo.code, authorization=authorization))
        assert_unauthorized(aapi.answers_page(None, solo.code, authorization=authorization))
        assert_unauthorized(
            aapi.post_answer(None, solo.code, body_of(solo.q_before), authorization=authorization)
        )


async def test_an_ownerless_private_season_is_404_for_everyone(
    aapi: AnswerApi, make: Factory
) -> None:
    season = await make.season(
        SimpleNamespace(id=None), visibility="private", reveal_at=aapi.clock() + timedelta(days=2)
    )
    q = await make.question(season)
    someone = other(aapi)
    for r in _calls(aapi, someone.token, season.invite_code, str(q.id)).values():
        assert_error(r, 404, "not_found")


async def test_a_private_season_written_directly_opens_only_for_its_owner(
    aapi: AnswerApi, make: Factory
) -> None:
    owner = other(aapi, "주인")
    season = await make.season(
        SimpleNamespace(id=uuid.UUID(owner.user_id)),
        visibility="private",
        reveal_at=aapi.clock() + timedelta(days=2),
    )
    q = await make.question(season)
    assert aapi.summary(owner.token, season.invite_code).status_code == 200
    assert aapi.answers_page(owner.token, season.invite_code).status_code == 200
    assert aapi.post_answer(owner.token, season.invite_code, body_of(str(q.id))).status_code == 201
    stranger = other(aapi)
    assert_error(aapi.summary(stranger.token, season.invite_code), 404, "not_found")


def test_a_public_season_is_unchanged_by_this_rule(aapi: AnswerApi) -> None:
    # link 시즌은 그대로 누구나 연다(대조군).
    w = make_world(aapi)
    stranger = other(aapi)
    assert aapi.summary(stranger.token, w.code).status_code == 200
    aapi.answer(stranger, w.code, w.q_before, "링크 시즌 답")


# ---------------------------------------------------------------- 새지 않는 것(주인 요청)


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal_at - ONE_US, id="before"),
        pytest.param(lambda w: w.reveal_at, id="at-reveal"),
    ],
)
async def test_the_owners_private_summary_selects_carry_no_answer_body(
    aapi: AnswerApi, engine: Any, clock: FakeClock, solo: SettingsWorld, when: Any
) -> None:
    secret = f"혼자본문{uuid.uuid4().hex}"
    aapi.answer(solo.owner, solo.code, solo.q_before, secret)
    clock.set(when(solo))
    with capture_app_sql() as captured:
        r = aapi.summary(solo.owner.token, solo.code)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {secret}) == set()


# ---------------------------------------------------------------- 쿼리 수


def _within(
    call: Callable[[], httpx.Response], cap: int, label: str, status: int = 200
) -> httpx.Response:
    with count_queries() as captured:
        r = call()
    assert r.status_code == status, (label, r.status_code, r.text)
    assert len(captured) <= cap, f"{label}: {len(captured)} > {cap}\n" + "\n---\n".join(
        c.statement for c in captured
    )
    return r


def test_the_owners_private_requests_stay_within_the_query_caps(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person(f"혼자{uuid.uuid4().hex[:6]}")
    season = aapi.new_season(
        owner,
        [f"질문 {i}" for i in range(9)] + [{"text": "공개 뒤", "answer_phase": AFTER}],
        visibility="private",
    )
    assert season["visibility"] == "private"
    code = season["invite_code"]
    qs = season["questions"]
    for q in qs[:5]:
        _within(
            partial(aapi.post_answer, owner.token, code, body_of(q["id"])), CAP_POST, "POST", 201
        )
    _within(lambda: aapi.summary(owner.token, code), CAP_SUMMARY, "summary")
    _within(lambda: aapi.answers_page(owner.token, code), CAP_LIST, "answers")
    _within(lambda: aapi.answers_page(owner.token, code, limit=2), CAP_LIST, "answers limit=2")
    clock.set(clock.now + timedelta(days=2))
    owner = aapi.relogin(owner)
    _within(
        lambda: aapi.post_answer(owner.token, code, body_of(qs[-1]["id"])),
        CAP_POST,
        "POST after",
        201,
    )
    _within(lambda: aapi.summary(owner.token, code), CAP_SUMMARY, "summary after")
    _within(lambda: aapi.answers_page(owner.token, code), CAP_LIST, "answers after")
