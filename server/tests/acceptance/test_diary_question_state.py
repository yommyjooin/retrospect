"""계약: `docs/architecture/contracts/diary.md` "질문 상태와 닫힌 시즌 (#322)",
"화면이 셀 수 있는 것"(#322 보이는 답·마지막 보이는 답), "질문 상태와 닫힌 시즌의 경계".

- `question_state`는 요청을 처리하기 시작한 시점의 `Question.state`다(`"visible"`·`"archived"`·
  `"deleted"`). 보관한 질문·지운 질문의 답도 `answers`에 들고 `question_text`는 저장된 질문 글이다.
- 질문 상태는 `body`·`is_private`·`created_at`·`answer_phase`, 묶음이 되는지, 순서를 바꾸지 않는다.
- `is_closed`는 그 시점에 `Season.closed_at`이 `NULL`이 아니면 `true`다. 닫힌 시즌은 묶음이 되는지,
  순서, 답의 값을 바꾸지 않는다. 지운 시즌이면서 닫힌 시즌은 `is_deleted: true`, `is_closed: true`.
- 보이는 답 = `question_state == "visible"` 이고 `is_private == false`. 마지막 보이는 답 판정은
  보관·지운 질문의 답을 세지 않고 `is_closed`·`revealed`는 판정에 들지 않는다(12-15 #420: 공개
  전에도 `409 last_visible_answer`). 나만 보는 답만 남은 묶음은 API로 만들 수 없어 DB로 준비한다.

Q-322b·Q-322c(#353)는 이 파일에 넣지 않는다: 보관·지운 질문의 답에 `PATCH body`/`is_private: false`,
닫힌 시즌의 나만 보는 답 "저장"은 테스트하지 않는다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import AFTER, BEFORE, ONE_US, AnswerApi
from tests.acceptance.support_diary import (
    DIARY_ANSWER_KEYS,
    DIARY_SEASON_KEYS,
    QUESTION_STATES,
    diary,
    diary_all,
)
from tests.acceptance.support_diary_state import (
    DAY,
    StateWorld,
    answer_of,
    build_state_world,
    bundle_of,
    visible_answer_ids,
)
from tests.acceptance.support_lists import marker
from tests.acceptance.support_season_manage import assert_error, detail_ok
from tests.acceptance.support_visible import force_private

HIDE = [pytest.param("archive", id="archive"), pytest.param("delete", id="delete")]
STATE_OF = {"archive": "archived", "delete": "deleted"}


@pytest.fixture
def w(aapi: AnswerApi) -> StateWorld:
    return build_state_world(aapi)


def without(d: dict[str, Any], *keys: str) -> dict[str, Any]:
    return {k: v for k, v in d.items() if k not in keys}


def answers_without_state(bundle: dict[str, Any]) -> list[dict[str, Any]]:
    return [without(a, "question_state") for a in bundle["answers"]]


# ================================================================ 키


def test_a_diary_season_has_exactly_ten_keys_including_is_closed_invite_code_and_stage(
    w: StateWorld,
) -> None:
    bundle = bundle_of(w.api, w.a, w.sid)
    assert set(bundle) == DIARY_SEASON_KEYS
    assert len(DIARY_SEASON_KEYS) == 10  # #544: 여덟 → 아홉, #293: 아홉 → 열
    assert {"is_closed", "invite_code", "stage"} <= DIARY_SEASON_KEYS
    assert bundle["is_closed"] is False
    assert "closed_at" not in bundle


def test_a_diary_answer_still_has_exactly_eight_keys(w: StateWorld) -> None:
    bundle = bundle_of(w.api, w.a, w.sid)
    assert len(DIARY_ANSWER_KEYS) == 8
    for a in bundle["answers"]:
        assert set(a) == DIARY_ANSWER_KEYS
        assert a["question_state"] in QUESTION_STATES


def test_answers_to_visible_questions_have_question_state_visible(w: StateWorld) -> None:
    bundle = bundle_of(w.api, w.a, w.sid)
    assert [a["id"] for a in bundle["answers"]] == [w.ids["a_q1"], w.ids["a_q2"]]
    assert [a["question_state"] for a in bundle["answers"]] == ["visible", "visible"]


# ================================================================ 보관한 질문


def test_an_answer_to_an_archived_question_has_question_state_archived_and_keeps_its_values(
    w: StateWorld,
) -> None:
    before = bundle_of(w.api, w.a, w.sid)
    w.archive("q2")
    after = bundle_of(w.api, w.a, w.sid)
    q2 = answer_of(after, w.ids["a_q2"])
    assert q2["question_state"] == "archived"
    assert q2["question_text"] == w.texts["q2"]
    assert q2["question_id"] == w.qid("q2")
    assert q2["body"] == w.bodies["a_q2"]
    assert q2["is_private"] is False
    assert q2["answer_phase"] == BEFORE
    assert answer_of(after, w.ids["a_q1"])["question_state"] == "visible"
    # 질문 상태는 다른 값·순서·묶음을 바꾸지 않는다.
    assert answers_without_state(after) == answers_without_state(before)
    assert without(after, "answers") == without(before, "answers")


def test_unarchiving_makes_the_next_diary_request_show_visible(w: StateWorld) -> None:
    w.archive("q2")
    assert answer_of(bundle_of(w.api, w.a, w.sid), w.ids["a_q2"])["question_state"] == "archived"
    w.unarchive("q2")
    again = bundle_of(w.api, w.a, w.sid)
    assert answer_of(again, w.ids["a_q2"])["question_state"] == "visible"
    assert answer_of(again, w.ids["a_q2"])["question_text"] == w.texts["q2"]


def test_archiving_a_question_after_reveal_also_shows_archived(w: StateWorld) -> None:
    w.at_reveal(DAY)
    w.archive("q2")
    q2 = answer_of(bundle_of(w.api, w.a, w.sid), w.ids["a_q2"])
    assert (q2["question_state"], q2["question_text"]) == ("archived", w.texts["q2"])


# ================================================================ 지운 질문


@pytest.mark.parametrize(
    "path", [pytest.param(False, id="from-visible"), pytest.param(True, id="from-archived")]
)
def test_an_answer_to_a_deleted_question_has_question_state_deleted_and_keeps_the_stored_text(
    w: StateWorld, path: bool
) -> None:
    before = bundle_of(w.api, w.a, w.sid)
    if path:
        w.archive("q2")
    w.delete_question("q2")
    after = bundle_of(w.api, w.a, w.sid)
    q2 = answer_of(after, w.ids["a_q2"])
    assert q2["question_state"] == "deleted"
    assert q2["question_text"] == w.texts["q2"]
    assert q2["question_id"] == w.qid("q2")
    assert answer_of(after, w.ids["a_q1"])["question_state"] == "visible"
    assert answers_without_state(after) == answers_without_state(before)
    assert without(after, "answers") == without(before, "answers")


def test_a_deleted_question_stays_deleted_in_later_requests(w: StateWorld) -> None:
    w.delete_question("q2")
    for _ in range(2):
        q2 = answer_of(bundle_of(w.api, w.a, w.sid), w.ids["a_q2"])
        assert q2["question_state"] == "deleted"


async def test_a_bundle_with_only_a_private_answer_to_a_deleted_question_is_still_listed(
    w: StateWorld, auth_db: Any
) -> None:
    api = w.api
    assert api.delete_answer(w.a.token, w.ids["a_q1"]).status_code == 204
    # a_q2는 A의 마지막 보이는 답이라 API로는 나만 보기가 409다(12-15 #420): DB로 준비한다.
    assert_error(
        api.patch_answer(w.a.token, w.ids["a_q2"], {"is_private": True}), 409, "last_visible_answer"
    )
    await force_private(auth_db, w.ids["a_q2"])
    w.delete_question("q2")  # A의 보이는 답이 이미 0개라 보이는 답 0 검사에 걸리지 않는다
    bundle = bundle_of(api, w.a, w.sid)
    assert [
        (a["id"], a["question_state"], a["is_private"], a["question_text"])
        for a in bundle["answers"]
    ] == [(w.ids["a_q2"], "deleted", True, w.texts["q2"])]


async def test_a_bundle_with_only_an_answer_to_an_archived_question_is_still_listed(
    w: StateWorld, auth_db: Any
) -> None:
    api = w.api
    assert api.delete_answer(w.a.token, w.ids["a_q1"]).status_code == 204
    await force_private(auth_db, w.ids["a_q2"])  # 마지막 보이는 답(API로는 409, 12-15 #420)
    w.archive("q2")
    bundle = bundle_of(api, w.a, w.sid)
    assert [(a["id"], a["question_state"]) for a in bundle["answers"]] == [
        (w.ids["a_q2"], "archived")
    ]


# ================================================================ 공개 뒤 질문


def test_an_answer_to_a_reveal_question_is_always_visible(w: StateWorld) -> None:
    w.at_reveal()
    r1 = w.put("a_r1", w.a, "r1")
    assert_error(w.m.archive(w.o.token, w.sid, w.qid("r1")), 409, "reveal_question")
    assert_error(w.m.delete_question(w.o.token, w.sid, w.qid("r1")), 409, "reveal_question")
    bundle = bundle_of(w.api, w.a, w.sid)
    item = answer_of(bundle, r1)
    assert (item["question_state"], item["answer_phase"]) == ("visible", AFTER)
    assert item["question_text"] == w.texts["r1"]
    # 공개 뒤 질문의 답은 공개 전 질문의 답 뒤에 온다(순서 규칙 그대로).
    assert [a["id"] for a in bundle["answers"]] == [w.ids["a_q1"], w.ids["a_q2"], r1]


# ================================================================ 마지막 보이는 답


@pytest.mark.parametrize("action", HIDE)
def test_last_visible_answer_does_not_count_an_answer_to_a_hidden_question(
    w: StateWorld, action: str
) -> None:
    w.hide(action, "q2")
    w.at_reveal()
    bundle = bundle_of(w.api, w.a, w.sid)
    assert bundle["revealed"] is True
    assert answer_of(bundle, w.ids["a_q2"])["is_private"] is False
    assert visible_answer_ids(bundle) == {w.ids["a_q1"]}
    q1 = w.ids["a_q1"]
    assert_error(
        w.api.patch_answer(w.a.token, q1, {"is_private": True}), 409, "last_visible_answer"
    )
    assert_error(w.api.delete_answer(w.a.token, q1), 409, "last_visible_answer")
    assert answer_of(bundle_of(w.api, w.a, w.sid), q1)["is_private"] is False


def test_an_answer_to_an_archived_question_can_be_made_private_and_deleted_after_reveal(
    w: StateWorld,
) -> None:
    w.archive("q2")
    w.at_reveal()
    q2 = w.ids["a_q2"]
    r = w.api.patch_answer(w.a.token, q2, {"is_private": True})
    assert r.status_code == 200, r.text
    assert w.api.delete_answer(w.a.token, q2).status_code == 204
    bundle = bundle_of(w.api, w.a, w.sid)
    assert [a["id"] for a in bundle["answers"]] == [w.ids["a_q1"]]


def test_an_answer_to_a_deleted_question_can_be_deleted_after_reveal(w: StateWorld) -> None:
    w.delete_question("q2")
    w.at_reveal()
    assert w.api.delete_answer(w.a.token, w.ids["a_q2"]).status_code == 204
    bundle = bundle_of(w.api, w.a, w.sid)
    assert [a["id"] for a in bundle["answers"]] == [w.ids["a_q1"]]


def test_with_two_visible_answers_making_one_private_after_reveal_is_allowed(
    w: StateWorld,
) -> None:
    # 대조군: Q2가 보이는 질문이면 A의 보이는 답은 둘이라 Q1 나만 보기는 된다.
    w.at_reveal()
    bundle = bundle_of(w.api, w.a, w.sid)
    assert visible_answer_ids(bundle) == {w.ids["a_q1"], w.ids["a_q2"]}
    w.api.set_private(w.a, w.ids["a_q1"], True)


@pytest.mark.parametrize("action", HIDE)
def test_one_microsecond_before_reveal_the_last_visible_answer_rule_applies_too(
    w: StateWorld, action: str
) -> None:
    # 12-15 #420(전에는 공개 전이면 규칙이 들지 않았다).
    w.hide(action, "q2")
    w.at_reveal(-ONE_US)
    bundle = bundle_of(w.api, w.a, w.sid)
    assert bundle["revealed"] is False
    assert visible_answer_ids(bundle) == {w.ids["a_q1"]}
    q1 = w.ids["a_q1"]
    assert_error(
        w.api.patch_answer(w.a.token, q1, {"is_private": True}), 409, "last_visible_answer"
    )
    assert_error(w.api.delete_answer(w.a.token, q1), 409, "last_visible_answer")
    assert answer_of(bundle_of(w.api, w.a, w.sid), q1)["is_private"] is False
    r = w.api.patch_answer(w.a.token, q1, {"body": "고쳐 남김"})
    assert r.status_code == 200, r.text


# ================================================================ 닫힌 시즌


def test_closing_a_season_sets_is_closed_true_for_every_viewer_and_changes_nothing_else(
    w: StateWorld,
) -> None:
    before = {n: bundle_of(w.api, p, w.sid) for n, p in w.people().items()}
    w.close()
    for n, p in w.people().items():
        after = bundle_of(w.api, p, w.sid)
        assert after["is_closed"] is True, n
        assert without(after, "is_closed") == without(before[n], "is_closed"), n
        assert "closed_at" not in after


def test_reopening_before_reveal_makes_the_next_request_show_is_closed_false(
    w: StateWorld,
) -> None:
    w.close()
    assert bundle_of(w.api, w.a, w.sid)["is_closed"] is True
    w.reopen()
    for p in w.people().values():
        assert bundle_of(w.api, p, w.sid)["is_closed"] is False


def test_is_closed_flips_on_the_first_request_after_close_and_reopen(w: StateWorld) -> None:
    for _ in range(2):
        w.close()
        r = diary(w.api, w.a.token)
        assert r.status_code == 200
        [s] = [s for s in r.json()["seasons"] if s["id"] == w.sid]
        assert s["is_closed"] is True
        w.reopen()
        r = diary(w.api, w.a.token)
        [s] = [s for s in r.json()["seasons"] if s["id"] == w.sid]
        assert s["is_closed"] is False


def test_a_season_closed_after_reveal_stays_closed_because_it_cannot_be_reopened(
    w: StateWorld,
) -> None:
    w.at_reveal()
    w.close()
    assert_error(w.m.reopen(w.o.token, w.sid), 409, "season_revealed")
    bundle = bundle_of(w.api, w.a, w.sid)
    assert (bundle["revealed"], bundle["is_closed"]) == (True, True)


def test_a_closed_season_keeps_question_states(w: StateWorld) -> None:
    w.archive("q2")
    w.close()
    bundle = bundle_of(w.api, w.a, w.sid)
    assert bundle["is_closed"] is True
    assert [(a["id"], a["question_state"]) for a in bundle["answers"]] == [
        (w.ids["a_q1"], "visible"),
        (w.ids["a_q2"], "archived"),
    ]
    # 닫힌 시즌에서도 보관·지우기는 된다(seasons 계약). 다이어리는 새 상태를 보인다.
    w.delete_question("q2")
    bundle = bundle_of(w.api, w.a, w.sid)
    assert answer_of(bundle, w.ids["a_q2"])["question_state"] == "deleted"
    assert bundle["is_closed"] is True


@pytest.mark.parametrize(
    "delta",
    [pytest.param(-ONE_US, id="1us-before"), pytest.param(timedelta(0), id="at-reveal")],
)
def test_a_closed_season_applies_the_last_visible_answer_rule_before_and_after_reveal(
    w: StateWorld, delta: timedelta
) -> None:
    w.api.set_private(w.a, w.ids["a_q2"], True)
    w.close()
    w.at_reveal(delta)
    bundle = bundle_of(w.api, w.a, w.sid)
    assert (bundle["is_closed"], bundle["revealed"]) == (True, delta >= timedelta(0))
    assert visible_answer_ids(bundle) == {w.ids["a_q1"]}
    q1 = w.ids["a_q1"]
    assert_error(
        w.api.patch_answer(w.a.token, q1, {"is_private": True}), 409, "last_visible_answer"
    )
    assert_error(w.api.delete_answer(w.a.token, q1), 409, "last_visible_answer")


def test_a_closed_season_does_not_change_bundle_order(w: StateWorld) -> None:
    # A의 다른 시즌 U(공개일이 S보다 늦다)를 만든다. 순서는 reveal_at 내림차순: U, S.
    api = w.api
    u_owner = api.person(f"유{marker('u')[-6:]}")
    u = api.new_season(u_owner, ["유 질문"], reveal_at=w.reveal_at + DAY)
    api.answer(w.a, u["invite_code"], u["questions"][0]["id"], marker("a-u"))
    before = [s["id"] for s in diary_all(api, w.a)]
    assert before == [u["id"], w.sid]
    w.close()
    after = diary_all(api, w.a)
    assert [s["id"] for s in after] == before
    assert [s["is_closed"] for s in after] == [False, True]


# ======================================================== 지운 시즌이면서 닫힌 시즌 (Q-322a)


async def make_t(w: StateWorld, engine: Any, *, close: bool, delete: bool) -> dict[str, Any]:
    """O의 링크 시즌 T. 공개 전에 O와 C가 답한다. (닫기) → C가 답을 지운다 → (O가 T를 지운다).

    C의 답은 C의 마지막 보이는 답이라 API로는 지울 수 없다(12-15 #420). 지우기 전에 DB로 나만 보는
    답으로 바꾼다.
    """
    api = w.api
    c = api.person(f"씨{marker('c')[-6:]}")
    t = api.new_season(w.o, ["T 질문 하나"], reveal_at=w.reveal_at + 3 * DAY)
    qid = t["questions"][0]["id"]
    api.answer(w.o, t["invite_code"], qid, marker("o-t"))
    c_answer = api.answer(c, t["invite_code"], qid, marker("c-t"))
    if close:
        detail_ok(w.m.close(w.o.token, t["id"]))
    await force_private(engine, c_answer["id"])
    assert api.delete_answer(c.token, c_answer["id"]).status_code == 204
    if delete:
        r = w.m.delete_season(w.o.token, t["id"])
        assert r.status_code == 204, r.text
    return t


async def test_a_deleted_and_closed_season_has_is_deleted_true_and_is_closed_true(
    w: StateWorld, auth_db: Any
) -> None:
    t = await make_t(w, auth_db, close=True, delete=True)
    got = diary_all(w.api, w.o)
    assert [s["id"] for s in got] == [w.sid, t["id"]], "지운 시즌 묶음은 맨 아래"
    bundle = got[-1]
    assert (bundle["is_deleted"], bundle["is_closed"]) == (True, True)
    assert set(bundle) == DIARY_SEASON_KEYS


@pytest.mark.parametrize(
    ("close", "delete"),
    [
        pytest.param(False, True, id="deleted-only"),
        pytest.param(True, False, id="closed-only"),
        pytest.param(False, False, id="neither"),
    ],
)
async def test_is_deleted_and_is_closed_are_given_independently(
    w: StateWorld, auth_db: Any, close: bool, delete: bool
) -> None:
    t = await make_t(w, auth_db, close=close, delete=delete)
    bundle = bundle_of(w.api, w.o, t["id"])
    assert (bundle["is_deleted"], bundle["is_closed"]) == (delete, close)


async def test_a_deleted_and_closed_season_keeps_the_owners_answer_values(
    w: StateWorld, auth_db: Any
) -> None:
    t = await make_t(w, auth_db, close=True, delete=False)
    before = bundle_of(w.api, w.o, t["id"])
    r = w.m.delete_season(w.o.token, t["id"])
    assert r.status_code == 204, r.text
    after = bundle_of(w.api, w.o, t["id"])
    assert after["answers"] == before["answers"]
    # #544: 지운 시즌 묶음의 `invite_code`는 `null`이 된다(test_diary_invite_code.py).
    assert without(after, "is_deleted", "invite_code") == without(
        before, "is_deleted", "invite_code"
    )
    assert instant(after["reveal_at"]) == instant(before["reveal_at"])


def test_an_open_season_has_is_closed_false_for_every_viewer(w: StateWorld) -> None:
    for p in w.people().values():
        assert bundle_of(w.api, p, w.sid)["is_closed"] is False
