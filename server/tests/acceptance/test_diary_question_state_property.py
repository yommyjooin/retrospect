"""계약: `docs/architecture/contracts/diary.md` "질문 상태와 닫힌 시즌 (#322)"과
"절대 일어나면 안 되는 것"(#322 줄) 성질 기반 테스트.

무작위 질문 상태(Q1·Q2·Q3 각각 보이는·보관한·지운 질문, 보이는 공개 전 질문은 하나 이상),
A의 답 나만 보기 여부, 닫힌 시즌인지, 시각에서 항상 참인 것:

- A의 S 묶음 답마다 `question_state` == 그때 DB의 `questions.state`, `question_text`는 저장된 글.
- A의 S 묶음 답 id·순서·`body`·`is_private`는 질문 상태·닫힘과 상관없이 같다.
- 세 계정 모두 `is_closed` == (`seasons.closed_at IS NOT NULL`).
- 어떤 계정의 응답에도 그 계정이 답하지 않은 보관한 질문·지운 질문의 글과 `id`가 없다.
- 화면이 세는 보이는 답(`"visible"` 이고 `is_private` 아님) 수 == DB의 보이는 답 수.

질문 상태와 `closed_at`은 계약에 있는 열(`questions.state`, `seasons.closed_at`)을 SQL로 바꾼다.
보관·지우기·닫기 엔드포인트의 규칙은 seasons 계약 테스트가 따로 본다. 여기서는 다이어리가 그 상태를
그대로 읽는지만 본다. 보이는 공개 전 질문이 하나도 없는 상태는 API로 만들 수 없어(마지막 질문 규칙)
만들지 않는다.
"""

from __future__ import annotations

import uuid
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock
from tests.acceptance.support_answers import ONE_US, AnswerApi, fetch_rows, run_sql
from tests.acceptance.support_diary import diary, diary_all
from tests.acceptance.support_diary_state import DAY, build_state_world, visible_answer_ids

STATE = st.sampled_from(["visible", "archived", "deleted"])


def test_question_state_and_is_closed_always_mirror_the_database_and_never_leak(
    aapi: AnswerApi, clock: FakeClock, database_url: str
) -> None:
    w = build_state_world(aapi)
    reveal = w.reveal_at
    a_answers = ["a_q1", "a_q2"]
    base = {s["id"]: s for s in diary_all(aapi, w.a)}[w.sid]
    base_rows = [(a["id"], a["body"], a["created_at"]) for a in base["answers"]]
    whens = [AUTH_T0 + DAY, reveal - ONE_US, reveal, reveal + 3 * DAY]
    questions = ["q1", "q2", "q3"]

    @given(
        states=st.tuples(STATE, STATE, STATE).filter(lambda t: "visible" in t),
        private=st.tuples(st.booleans(), st.booleans()),
        closed=st.booleans(),
        when=st.sampled_from(whens),
    )
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        states: tuple[str, str, str], private: tuple[bool, bool], closed: bool, when: Any
    ) -> None:
        for name, state in zip(questions, states, strict=True):
            run_sql(
                database_url,
                "UPDATE questions SET state = :s WHERE id = :id",
                {"s": state, "id": uuid.UUID(w.qid(name))},
            )
        for name, value in zip(a_answers, private, strict=True):
            run_sql(
                database_url,
                "UPDATE answers SET is_private = :p WHERE id = :id",
                {"p": value, "id": uuid.UUID(w.ids[name])},
            )
        run_sql(
            database_url,
            "UPDATE seasons SET closed_at = :c WHERE id = :id",
            {"c": AUTH_T0 if closed else None, "id": uuid.UUID(w.sid)},
        )
        clock.set(when)
        state_of = dict(zip(questions, states, strict=True))

        # A: 질문 상태·글·닫힘이 DB와 같고, 나머지는 그대로다.
        bundle = {s["id"]: s for s in diary_all(aapi, w.a)}[w.sid]
        assert bundle["is_closed"] is closed
        assert [(a["id"], a["body"], a["created_at"]) for a in bundle["answers"]] == base_rows
        for a, q, is_private in zip(bundle["answers"], ("q1", "q2"), private, strict=True):
            assert a["question_state"] == state_of[q], (q, a)
            assert a["question_text"] == w.texts[q]
            assert a["is_private"] is is_private
        db_visible = fetch_rows(
            database_url,
            "SELECT count(*) FROM answers a JOIN questions q ON q.id = a.question_id "
            "WHERE a.user_id = :u AND q.season_id = :s AND a.is_private = false "
            "AND q.state = 'visible'",
            {"u": uuid.UUID(w.a.user_id), "s": uuid.UUID(w.sid)},
        )[0][0]
        assert len(visible_answer_ids(bundle)) == db_visible

        # 모두: 답하지 않은 보관·지운 질문의 글·id가 응답에 없다. 닫힘 값은 같다.
        answered = {"a": {"q1", "q2"}, "b": {"q1"}, "o": {"q3"}}
        for who, p in w.people().items():
            r = diary(aapi, p.token)
            assert r.status_code == 200, r.text
            [s] = [s for s in r.json()["seasons"] if s["id"] == w.sid]
            assert s["is_closed"] is closed
            for q in questions:
                if q in answered[who] or state_of[q] == "visible":
                    continue
                assert w.texts[q] not in r.text, (who, q, state_of[q])
                assert w.qid(q) not in r.text, (who, q, state_of[q])

    check()
