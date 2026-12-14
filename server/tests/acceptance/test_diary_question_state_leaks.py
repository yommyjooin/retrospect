"""계약: `docs/architecture/contracts/diary.md` "절대 일어나면 안 되는 것"(#322 줄),
"질문 상태와 닫힌 시즌의 경계"의 "남에게 새지 않음"·"지우기"·"공개 전 남의 본문".

- 응답과 이 요청의 SELECT 결과 행 어디에도 보는 계정이 답하지 않은 보관한 질문·지운 질문의 글
  (`Question.text`)과 그 `id`가 없다. 시즌 주인이 보는 계정이어도 같다.
- 공개 전(`clock() = reveal_at - 1µs`) A의 다이어리에는 B·O의 답 본문과 답 `id`가 없다. 질문 상태와
  상관없이 같다.

판정 방법은 `test_diary_leaks.py`와 같다: 요청에서 실행된 SELECT를 같은 파라미터로 다시 실행한 결과
행을 문자열로 훑는다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_diary import diary, diary_all
from tests.acceptance.support_diary_state import DAY, StateWorld, build_state_world

HIDE = [pytest.param("archive", id="archive"), pytest.param("delete", id="delete")]
TIMES = [
    pytest.param(-DAY, id="before"),
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(10 * DAY, id="after"),
]
# B는 Q2에 답하지 않았다. O는 시즌 주인이고 Q2에 답하지 않았다.
NON_ANSWERERS = [pytest.param("b", id="participant-b"), pytest.param("o", id="owner-o")]


def capture(api: AnswerApi, viewer: Person, limit: int | None = None) -> list[Captured]:
    with capture_app_sql() as captured:
        r = diary(api, viewer.token, limit=limit)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "다이어리 요청에서 SELECT를 잡지 못했다"
    return selects


def go(api: AnswerApi, action: str, delta: timedelta) -> StateWorld:
    w = build_state_world(api)
    w.hide(action, "q2")
    w.at_reveal(delta)
    return w


# ================================================================ 응답


@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer", NON_ANSWERERS)
@pytest.mark.parametrize("action", HIDE)
def test_a_hidden_question_the_viewer_did_not_answer_is_not_in_the_response(
    aapi: AnswerApi, action: str, viewer: str, delta: timedelta
) -> None:
    w = go(aapi, action, delta)
    p = w.people()[viewer]
    for limit in (None, 1, 50):
        r = diary(aapi, p.token, limit=limit)
        assert r.status_code == 200, r.text
        assert w.texts["q2"] not in r.text
        assert w.qid("q2") not in r.text
    # 보는 계정의 묶음은 그대로 있다(대조군: 응답이 비어서 통과한 것이 아니다).
    assert w.sid in {s["id"] for s in diary_all(aapi, p)}


@pytest.mark.parametrize("action", HIDE)
def test_the_viewer_who_answered_the_hidden_question_does_get_its_text_and_id(
    aapi: AnswerApi, action: str
) -> None:
    # 대조군: 위 판정에 쓰는 표지가 응답에 실제로 실릴 수 있다.
    w = go(aapi, action, timedelta(0))
    r = diary(aapi, w.a.token)
    assert w.texts["q2"] in r.text and w.qid("q2") in r.text


def test_the_owner_who_archived_a_question_does_not_get_it_even_after_unarchive_and_rearchive(
    aapi: AnswerApi,
) -> None:
    w = build_state_world(aapi)
    w.archive("q2")
    w.unarchive("q2")
    w.archive("q2")
    for p in (w.o, w.b):
        r = diary(aapi, p.token)
        assert w.texts["q2"] not in r.text and w.qid("q2") not in r.text


@pytest.mark.parametrize("action", HIDE)
def test_a_closed_season_does_not_leak_a_hidden_question_either(
    aapi: AnswerApi, action: str
) -> None:
    w = build_state_world(aapi)
    w.hide(action, "q2")
    w.close()
    for p in (w.o, w.b):
        r = diary(aapi, p.token)
        assert r.status_code == 200
        assert w.texts["q2"] not in r.text and w.qid("q2") not in r.text


# ================================================================ SELECT 다시 실행


@pytest.mark.parametrize("limit", [None, 1], ids=["default", "limit-1"])
@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer", NON_ANSWERERS)
@pytest.mark.parametrize("action", HIDE)
async def test_rerun_of_every_select_has_no_text_or_id_of_a_hidden_question_not_answered(
    aapi: AnswerApi,
    engine: Any,
    action: str,
    viewer: str,
    delta: timedelta,
    limit: int | None,
) -> None:
    w = go(aapi, action, delta)
    p = w.people()[viewer]
    selects = capture(aapi, p, limit)
    rows = await rerun_selects(engine, selects)
    leaked = markers_in_rows(rows, {w.texts["q2"], w.qid("q2")})
    assert leaked == set(), (
        f"{viewer} 다이어리 SELECT 결과 행에 답하지 않은 {action} 질문이 실려 옴: "
        f"{sorted(leaked)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


@pytest.mark.parametrize("action", HIDE)
async def test_rerun_of_the_answerers_selects_does_contain_the_hidden_question_text(
    aapi: AnswerApi, engine: Any, action: str
) -> None:
    # 대조군: 판정 방법이 질문 글을 잡는다(A는 Q2에 답했으니 글이 실린다).
    w = go(aapi, action, timedelta(0))
    rows = await rerun_selects(engine, capture(aapi, w.a))
    assert markers_in_rows(rows, {w.texts["q2"]}) == {w.texts["q2"]}


# ================================================================ 공개 전 남의 본문


STATES = [
    pytest.param(None, id="visible"),
    pytest.param("archive", id="archived"),
    pytest.param("delete", id="deleted"),
]


@pytest.mark.parametrize("state", STATES)
async def test_one_microsecond_before_reveal_others_answer_bodies_and_ids_are_not_in_the_diary(
    aapi: AnswerApi, engine: Any, state: str | None
) -> None:
    w = build_state_world(aapi)
    if state is not None:
        w.hide(state, "q2")
    w.at_reveal(-ONE_US)
    others = {n for n in w.ids if n not in w.names_of(w.a)}
    assert others == {"b_q1", "o_q3"}
    r = diary(aapi, w.a.token)
    assert r.status_code == 200
    for n in others:
        assert w.bodies[n] not in r.text, n
        assert w.ids[n] not in r.text, n
    rows = await rerun_selects(engine, capture(aapi, w.a))
    forbidden = {w.bodies[n] for n in others} | {w.ids[n] for n in others}
    assert markers_in_rows(rows, forbidden) == set()


@pytest.mark.parametrize("state", STATES)
def test_one_microsecond_before_reveal_the_diary_has_exactly_the_viewers_answers(
    aapi: AnswerApi, state: str | None
) -> None:
    w = build_state_world(aapi)
    if state is not None:
        w.hide(state, "q2")
    w.at_reveal(-ONE_US)
    for name, p in w.people().items():
        got = {a["id"]: a["body"] for s in diary_all(aapi, p) for a in s["answers"]}
        assert got == {w.ids[n]: w.bodies[n] for n in w.names_of(p)}, name
