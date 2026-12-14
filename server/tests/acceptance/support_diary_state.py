"""다이어리 질문 상태와 닫힌 시즌(#322) 인수 테스트 도우미.

계약: `docs/architecture/contracts/diary.md` "질문 상태와 닫힌 시즌 (#322)"과
"질문 상태와 닫힌 시즌의 경계". 준비는 그 절의 문장을 그대로 따른다:

링크 시즌 S, 시즌 주인 O, 참여자 A·B. 공개 전 질문 Q1·Q2·Q3(모두 보이는 질문)과 공개 뒤 질문 R1.
A는 Q1·Q2에 답한다(둘 다 `is_private: false`). B는 Q1에만 답한다. O는 Q3에만 답한다.

conftest가 아닌 일반 모듈이다. 시즌·질문·답은 API(`POST /seasons`, `POST /invites/{code}/answers`)로
만들고, 질문 보관·지우기, 시즌 닫기·다시 열기·지우기는 seasons 계약의 시즌 관리 엔드포인트로 한다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from tests.acceptance.support import instant
from tests.acceptance.support_answers import AFTER, AnswerApi, Person
from tests.acceptance.support_diary import diary_all
from tests.acceptance.support_lists import marker
from tests.acceptance.support_season_manage import Manage, detail_ok

__all__ = [
    "DAY",
    "SEC",
    "StateWorld",
    "answer_of",
    "build_state_world",
    "bundle_of",
    "visible_answer_ids",
]

DAY = timedelta(days=1)
SEC = timedelta(seconds=1)


def qtext(name: str) -> str:
    """질문 글 표지. 응답·SELECT 결과에 나오는지 문자열로 찾는다(200자 이하)."""
    return f"QMARK-{name}-{uuid.uuid4().hex}"


@dataclass
class StateWorld:
    """S 하나와 O·A·B. `ids`·`bodies`는 답 이름(`a_q1`, `a_q2`, `b_q1`, `o_q3`) -> 값."""

    api: AnswerApi
    m: Manage
    o: Person
    a: Person
    b: Person
    season: dict[str, Any]
    texts: dict[str, str]  # "q1".."q3", "r1" -> 질문 글
    ids: dict[str, str] = field(default_factory=dict)
    bodies: dict[str, str] = field(default_factory=dict)
    authors: dict[str, Person] = field(default_factory=dict)

    @property
    def sid(self) -> str:
        return str(self.season["id"])

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])

    @property
    def reveal_at(self) -> datetime:
        return instant(self.season["reveal_at"])

    def qid(self, name: str) -> str:
        """`q1`·`q2`·`q3`·`r1`의 질문 id."""
        index = {"q1": 0, "q2": 1, "q3": 2, "r1": 3}[name]
        return str(self.season["questions"][index]["id"])

    def people(self) -> dict[str, Person]:
        return {"o": self.o, "a": self.a, "b": self.b}

    def relogin_all(self) -> None:
        for p in self.people().values():
            self.api.relogin(p)

    def put(self, name: str, p: Person, question: str) -> str:
        """`p`가 `question`에 답한다(`201` 확인). 시계를 1초 움직여 `created_at`을 가른다."""
        self.api.clock.advance(SEC)
        self.bodies[name] = marker(f"state-{name}")
        item = self.api.answer(p, self.code, self.qid(question), self.bodies[name])
        self.ids[name] = str(item["id"])
        self.authors[name] = p
        return self.ids[name]

    def names_of(self, p: Person) -> set[str]:
        return {n for n, who in self.authors.items() if who.user_id == p.user_id}

    # ------------------------------------------------------------ 시즌 관리(seasons 계약)

    def archive(self, question: str) -> None:
        detail_ok(self.m.archive(self.o.token, self.sid, self.qid(question)))

    def unarchive(self, question: str) -> None:
        detail_ok(self.m.unarchive(self.o.token, self.sid, self.qid(question)))

    def delete_question(self, question: str) -> None:
        detail_ok(self.m.delete_question(self.o.token, self.sid, self.qid(question)))

    def hide(self, action: str, question: str) -> None:
        """`archive` 또는 `delete`."""
        if action == "archive":
            self.archive(question)
        else:
            assert action == "delete", action
            self.delete_question(question)

    def close(self) -> None:
        assert detail_ok(self.m.close(self.o.token, self.sid))["closed"] is True

    def reopen(self) -> None:
        assert detail_ok(self.m.reopen(self.o.token, self.sid))["closed"] is False

    def at(self, when: datetime) -> None:
        """시계를 옮기고 모두 다시 로그인한다(세션이 시계 기준이라)."""
        self.api.clock.set(when)
        self.relogin_all()

    def at_reveal(self, delta: timedelta = timedelta(0)) -> None:
        self.at(self.reveal_at + delta)


def build_state_world(api: AnswerApi, *, reveal_in: timedelta = 2 * DAY) -> StateWorld:
    """계약 "질문 상태와 닫힌 시즌의 경계"의 준비."""
    tag = uuid.uuid4().hex[:6]
    o = api.person(f"주{tag}")
    a = api.person(f"에이{tag}")
    b = api.person(f"비{tag}")
    texts = {"q1": qtext("q1"), "q2": qtext("q2"), "q3": qtext("q3"), "r1": qtext("r1")}
    season = api.new_season(
        o,
        [texts["q1"], texts["q2"], texts["q3"], {"text": texts["r1"], "answer_phase": AFTER}],
        reveal_at=api.clock() + reveal_in,
    )
    w = StateWorld(api=api, m=Manage(api), o=o, a=a, b=b, season=season, texts=texts)
    w.put("a_q1", a, "q1")
    w.put("a_q2", a, "q2")
    w.put("b_q1", b, "q1")
    w.put("o_q3", o, "q3")
    return w


def bundle_of(api: AnswerApi, p: Person, season_id: str) -> dict[str, Any]:
    """`p`의 다이어리(끝까지)에서 그 시즌 묶음. 없으면 실패한다."""
    got = {s["id"]: s for s in diary_all(api, p)}
    assert season_id in got, f"다이어리에 시즌 {season_id} 묶음이 없다: {sorted(got)}"
    bundle: dict[str, Any] = got[season_id]
    return bundle


def answer_of(bundle: dict[str, Any], answer_id: str) -> dict[str, Any]:
    found: list[dict[str, Any]] = [a for a in bundle["answers"] if a["id"] == answer_id]
    assert len(found) == 1, (answer_id, bundle["answers"])
    return found[0]


def visible_answer_ids(bundle: dict[str, Any]) -> set[str]:
    """계약 "화면이 셀 수 있는 것": 보이는 답 = `question_state`가 `"visible"`이고
    `is_private`가 `false`인 답."""
    return {
        a["id"]
        for a in bundle["answers"]
        if a["question_state"] == "visible" and a["is_private"] is False
    }
