"""지난 시즌(#293) 인수 테스트 도우미.

계약: `docs/architecture/contracts/answers.md` "지난 시즌 (#293)", `contracts/seasons.md`
`InviteSeason.stage`, `contracts/diary.md` `DiarySeason.stage`.

conftest가 아닌 일반 모듈이다. 시즌·답·전환일은 API로 만든다. API로 만들 수 없거나 그 규칙을 다른
테스트가 보는 상태(지운 시즌, 닫힌 시즌, 보관한 질문·지운 질문, 고정된 시즌)는 계약에 있는 열을
SQL로 바꾼다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_season_manage import MW, make_mw
from tests.acceptance.support_zones import clock_to, past_ok, put_past

__all__ = [
    "SEASON_PAST",
    "PastWorld",
    "make_past_world",
    "set_season",
]

SEASON_PAST = "season_past"
_SEASON_COLUMNS = frozenset(
    {"closed_at", "deleted_at", "roster_fixed_at", "visibility", "past_season_interval"}
)


async def set_season(engine: Any, season_id: str, **columns: Any) -> None:
    """시즌 행의 계약 열을 SQL로 바꾼다."""
    assert columns and set(columns) <= _SEASON_COLUMNS, columns
    sets = ", ".join(f"{name} = :{name}" for name in columns)
    async with engine.begin() as conn:
        result = await conn.execute(
            text(f"UPDATE seasons SET {sets} WHERE id = :id"),  # noqa: S608 - 이름은 위에서 거른다
            {**columns, "id": uuid.UUID(season_id)},
        )
    assert result.rowcount == 1, "테스트 데이터 오류: 시즌을 찾지 못함"


@dataclass
class PastWorld:
    """링크 시즌 하나(공개 전 질문 `q(0)`-`q(2)`, 공개 뒤 질문 `q(3)`)와 그 답들.

    답: `o0`(주인, q0), `a0`(a, q0), `a1`(a, q1), `a2`(a, q2, 나만 보는 답), `b0`(b, q0).
    a는 보이는 답이 둘이라 하나를 나만 보기로 바꾸거나 지울 수 있다. b와 주인은 하나다.
    `stranger`는 닉네임이 있고 이 시즌에 답이 없다. 시계는 공개 전 그대로다.
    """

    mw: MW
    a: Person
    b: Person
    stranger: Person
    interval: timedelta
    ids: dict[str, str] = field(default_factory=dict)
    bodies: dict[str, str] = field(default_factory=dict)

    @property
    def api(self) -> AnswerApi:
        return self.mw.api

    @property
    def owner(self) -> Person:
        return self.mw.owner

    @property
    def id(self) -> str:
        return self.mw.id

    @property
    def code(self) -> str:
        return self.mw.code

    @property
    def reveal_at(self) -> datetime:
        return self.mw.reveal_at

    @property
    def past_at(self) -> datetime:
        """지난 시즌 전환 시각 = 공개일 + 이 시즌의 전환 간격."""
        return self.reveal_at + self.interval

    def q(self, i: int) -> str:
        return self.mw.q(i)

    def go(self, when: datetime) -> None:
        """시계를 옮기고, 세션이 끝났을 수 있는 사람은 다시 로그인한다."""
        people = (self.owner, self.a, self.b, self.stranger)
        clock_to(self.api, self.api.clock, when, *people)

    def post(self, p: Person, i: int, body: str = "새 답", **extra: Any) -> httpx.Response:
        return self.api.post_answer(
            p.token, self.code, {"question_id": self.q(i), "body": body, **extra}
        )

    def patch(self, p: Person, name: str, payload: dict[str, Any]) -> httpx.Response:
        return self.api.patch_answer(p.token, self.ids[name], payload)


def make_past_world(api: AnswerApi, *, interval: timedelta | None = None) -> PastWorld:
    """`interval`을 주면 시즌 주인이 공개 전에 `PUT .../past-season-at`으로 전환일을 정한다."""
    mw = make_mw(api)
    tag = uuid.uuid4().hex[:8]
    w = PastWorld(
        mw=mw,
        a=api.person(f"에이{tag}"),
        b=api.person(f"비{tag}"),
        stranger=api.person(f"남{tag}"),
        interval=interval if interval is not None else timedelta(days=14),
    )
    for name, p, i in (
        ("o0", mw.owner, 0),
        ("a0", w.a, 0),
        ("a1", w.a, 1),
        ("a2", w.a, 2),
        ("b0", w.b, 0),
    ):
        w.bodies[name] = f"처음 글 {name} {tag}"
        w.ids[name] = str(api.answer(p, w.code, w.q(i), w.bodies[name])["id"])
    api.set_private(w.a, w.ids["a2"], True)
    if interval is not None:
        past_ok(put_past(api, w.owner.token, w.id, w.past_at), w.reveal_at, w.past_at)
    return w
