"""닉네임이 SELECT 결과 행에도 실려 오지 않는다(#76, 12-06 대표).

계약:
- `docs/architecture/contracts/answers.md` "`GET /invites/{code}/summary`",
  "`GET /invites/{code}/answers`": 볼 수 있는 계정이 아니면 이 요청에서 실행된 모든 SELECT를
  같은 파라미터로 다시 실행했을 때 결과 행 어디에도 다른 계정의 `nickname`·`nickname_key`가 없다.
- `docs/architecture/contracts/seasons.md` "`GET /invites/{code}`": 이 요청에서 실행된 모든
  SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 어떤 계정의
  `nickname`·`nickname_key`도 없다.

응답에 닉네임이 나오지 않는 것은 `test_summary.py`, `test_answers_list.py`, `test_invites.py`가
이미 본다. 여기서는 SELECT 결과 행만 본다(판정 도우미는 `support_answers`의 `capture_app_sql`,
`rerun_selects`, `markers_in_rows`).

닉네임은 ASCII 대문자를 넣어 `nickname`과 `nickname_key`(소문자)가 서로의 일부분이 아니게 한다.
그래서 `nickname_key`만 읽는 SELECT도 따로 보인다.
"""

from __future__ import annotations

import secrets
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    nickname_key_of,
    rerun_selects,
)


def unique_nickname(role: str) -> str:
    """다른 값과 우연히 겹치지 않는 닉네임. 대문자가 있어 키(소문자)와 글자가 다르다."""
    nick = f"{role}Q{secrets.token_hex(5).upper()}Z"
    assert len(nick) <= 20
    assert nickname_key_of(nick) != nick
    return nick


@dataclass
class NickWorld:
    owner: Person  # 닉네임 있는 시즌 주인, 이 시즌에 답 없음
    p1: Person  # 참여자
    p2: Person  # 참여자(답 둘)
    former: Person  # 답을 걸었다가 모두 지운 계정
    stranger: Person  # 이 시즌에 답 없음, 다른 시즌에 답 있음
    other_owner: Person  # 다른 시즌의 주인
    code: str
    reveal: datetime
    questions: list[str]
    people: list[Person] = field(default_factory=list)

    def person(self, kind: str) -> Person:
        return {
            "owner": self.owner,
            "p1": self.p1,
            "stranger": self.stranger,
            "former_participant": self.former,
        }[kind]

    def markers(self, *, except_for: Person | None = None) -> dict[str, str]:
        """표지 -> 설명. 각 계정의 `nickname`과 `nickname_key`(보는 계정 것은 뺀다)."""
        out: dict[str, str] = {}
        for p in self.people:
            if except_for is not None and p.user_id == except_for.user_id:
                continue
            assert p.nickname is not None
            out[p.nickname] = f"nickname of {p.user_id}"
            out[nickname_key_of(p.nickname)] = f"nickname_key of {p.user_id}"
        return out


async def build_nick_world(api: AnswerApi, engine: Any) -> NickWorld:
    from sqlalchemy import select

    # isort: split
    from app.db.models import User

    clock = api.clock
    reveal = clock() + timedelta(days=2)
    owner = api.person(unique_nickname("주인"))
    p1 = api.person(unique_nickname("하나"))
    p2 = api.person(unique_nickname("둘"))
    former = api.person(unique_nickname("지움"))
    stranger = api.person(unique_nickname("남"))
    other_owner = api.person(unique_nickname("딴"))
    season = api.new_season(owner, ["앞 하나", "앞 둘"], reveal_at=reveal)
    other = api.new_season(other_owner, ["딴 질문"], reveal_at=reveal)
    code = season["invite_code"]
    qs = [q["id"] for q in season["questions"]]

    def body() -> str:
        return f"닉누출본문-{uuid.uuid4().hex}"

    clock.advance(timedelta(seconds=1))
    api.answer(p1, code, qs[0], body())
    clock.advance(timedelta(seconds=1))
    api.answer(p2, code, qs[0], body())
    clock.advance(timedelta(seconds=1))
    api.answer(p2, code, qs[1], body())
    clock.advance(timedelta(seconds=1))
    gone = api.answer(former, code, qs[1], body())
    assert api.delete_answer(former.token, gone["id"]).status_code == 204
    clock.advance(timedelta(seconds=1))
    api.answer(stranger, other["invite_code"], other["questions"][0]["id"], body())
    clock.advance(timedelta(seconds=5))

    w = NickWorld(
        owner=owner,
        p1=p1,
        p2=p2,
        former=former,
        stranger=stranger,
        other_owner=other_owner,
        code=code,
        reveal=reveal,
        questions=qs,
        people=[owner, p1, p2, former, stranger, other_owner],
    )
    # 표지가 DB에 실제로 있는 값인지(키 계산이 틀려 아무것도 못 찾는 검사가 되지 않게).
    async with engine.connect() as conn:
        stored = {
            str(r[0]): (r[1], r[2])
            for r in await conn.execute(select(User.id, User.nickname, User.nickname_key))
        }
    for p in w.people:
        assert p.nickname is not None
        assert stored[p.user_id] == (p.nickname, nickname_key_of(p.nickname))
    # 함께한 사람: 주인 + p1 + p2 (former는 답을 모두 지웠다).
    assert api.invite(code).json()["season"]["people_count"] == 3
    return w


@pytest.fixture
async def nw(aapi: AnswerApi, engine: Any) -> NickWorld:
    return await build_nick_world(aapi, engine)


NOT_VIEWABLE = ["stranger", "former_participant"]
TIMES = [
    pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + timedelta(days=10), id="after"),
]


def selects_of(captured: list[Captured]) -> list[Captured]:
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "요청에서 SELECT를 잡지 못했다 (앱 엔진의 SQL이 잡혀야 한다)"
    return selects


async def leaked_nicknames(
    engine: Any, selects: list[Captured], markers: dict[str, str]
) -> list[str]:
    rows = await rerun_selects(engine, selects)
    return sorted(markers[m] for m in markers_in_rows(rows, set(markers)))


def leak_message(what: str, leaked: list[str], selects: list[Captured]) -> str:
    statements = [c.statement for c in selects]
    return f"{what}: SELECT 결과 행에 닉네임이 실려 옴 {leaked}\nSELECTs: {statements}"


# ---------------------------------------------------------------- 시즌 요약


@pytest.mark.parametrize("kind", NOT_VIEWABLE)
@pytest.mark.parametrize("when", TIMES)
async def test_summary_selects_for_an_account_that_cannot_view_return_no_other_nickname_or_key(
    aapi: AnswerApi, engine: Any, nw: NickWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    viewer = nw.person(kind)
    clock.set(when(nw))
    with capture_app_sql() as captured:
        r = aapi.summary(viewer.token, nw.code)
    assert r.status_code == 200, r.text
    assert r.json()["summary"] is None
    assert r.json()["season"]["people_count"] == 3
    selects = selects_of(captured)
    leaked = await leaked_nicknames(engine, selects, nw.markers(except_for=viewer))
    assert leaked == [], leak_message(f"{kind} 시즌 요약", leaked, selects)


async def test_summary_selects_for_a_viewer_do_carry_others_nicknames_so_the_check_can_see_them(
    aapi: AnswerApi, engine: Any, nw: NickWorld, clock: FakeClock
) -> None:
    # 대조군: 볼 수 있는 계정의 요약은 함께한 사람의 닉네임을 내려주므로 SELECT 결과 행에도 있다.
    # 이 검사가 닉네임을 찾을 수 있다는 것을 보인다(표지·다시 실행이 헛돌지 않음).
    clock.set(nw.reveal - ONE_US)
    with capture_app_sql() as captured:
        r = aapi.summary(nw.p1.token, nw.code)
    assert r.status_code == 200, r.text
    rows = await rerun_selects(engine, selects_of(captured))
    expected = {str(nw.owner.nickname), str(nw.p2.nickname)}
    assert markers_in_rows(rows, expected) == expected


# ---------------------------------------------------------------- 답 목록


@pytest.mark.parametrize("kind", NOT_VIEWABLE)
@pytest.mark.parametrize("when", TIMES)
@pytest.mark.parametrize("by_question", [False, True], ids=["all", "question_id"])
async def test_answer_list_selects_for_an_account_that_cannot_view_return_no_other_nickname_or_key(
    aapi: AnswerApi,
    engine: Any,
    nw: NickWorld,
    clock: FakeClock,
    kind: str,
    when: Any,
    by_question: bool,
) -> None:
    viewer = nw.person(kind)
    clock.set(when(nw))
    question_id = nw.questions[0] if by_question else None
    with capture_app_sql() as captured:
        r = aapi.answers_page(viewer.token, nw.code, question_id=question_id)
    assert r.status_code == 200, r.text
    assert r.json() == {"answers": [], "next_cursor": None}
    selects = selects_of(captured)
    leaked = await leaked_nicknames(engine, selects, nw.markers(except_for=viewer))
    assert leaked == [], leak_message(f"{kind} 답 목록", leaked, selects)


# ---------------------------------------------------------------- 초대 열기 (로그인 없음)


@pytest.mark.parametrize("when", TIMES)
@pytest.mark.parametrize(
    "auth", ["none", "owner_token", "participant_token"], ids=["none", "owner", "participant"]
)
async def test_invite_open_selects_return_no_nickname_or_key_of_any_account(
    aapi: AnswerApi, engine: Any, nw: NickWorld, clock: FakeClock, when: Any, auth: str
) -> None:
    # `Authorization` 헤더는 무시한다(계약). 헤더가 있어도 판정은 같다: 어떤 계정의 것도 없다.
    clock.set(when(nw))
    token = {"none": None, "owner_token": nw.owner.token, "participant_token": nw.p1.token}[auth]
    headers = {"Authorization": f"Bearer {token}"} if token else None
    with capture_app_sql() as captured:
        r = aapi.invite(nw.code, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["season"]["people_count"] == 3
    selects = selects_of(captured)
    leaked = await leaked_nicknames(engine, selects, nw.markers())
    assert leaked == [], leak_message("초대 열기", leaked, selects)
