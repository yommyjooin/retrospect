"""#76 3덩어리(공개 후 쓰기, 나만 보기·다시 남기기, 연출 본 기록) 인수 테스트 도우미.

계약: `docs/architecture/contracts/answers.md`. conftest가 아닌 일반 모듈이다.
계약에 있는 열 이름(`answers.is_private`, `reveal_seen` 표)만 SQL로 읽는다.
"""

from __future__ import annotations

import secrets
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import text

from tests.acceptance.support_answers import AFTER, AnswerApi, Person
from tests.acceptance.support_lists import marker
from tests.acceptance.support_snapshot import WorldKit

__all__ = [
    "PrivateWorld",
    "answer_row",
    "build_private_world",
    "build_private_world_kit",
    "ids_of",
    "reveal_seen_rows",
]


@dataclass
class PrivateWorld:
    """시즌 하나(질문: 공개 전 둘 `q1`·`q2`, 공개 뒤 하나 `q_after`), 공개일 `reveal`(만든 뒤 2일).

    답(1초 간격, 이 순서로 `created_at`이 오른다):
    `a1`(a, q1), `b1`(b, q1), `a2`(a, q2), `c2`(c, q2).
    주인은 답이 없고 닉네임이 있다. `stranger`는 이 시즌에 답이 없다. 처음엔 모두 남긴 답이다.
    """

    owner: Person
    a: Person
    b: Person
    c: Person
    stranger: Person
    season_id: str
    code: str
    reveal: datetime
    q1: str
    q2: str
    q_after: str
    ids: dict[str, str] = field(default_factory=dict)
    bodies: dict[str, str] = field(default_factory=dict)
    created: dict[str, str] = field(default_factory=dict)  # 이름 -> 응답의 `created_at` 글자
    authors: dict[str, Person] = field(default_factory=dict)
    order: list[str] = field(default_factory=list)

    def people(self) -> dict[str, Person]:
        return {
            "owner": self.owner,
            "a": self.a,
            "b": self.b,
            "c": self.c,
            "stranger": self.stranger,
        }

    def name_of(self, answer_id: str) -> str:
        return next(n for n, i in self.ids.items() if i == answer_id)

    def relogin_all(self, api: AnswerApi) -> None:
        """시계를 크게 옮긴 뒤(세션 30일) 모두 다시 로그인한다."""
        for p in self.people().values():
            api.relogin(p)


def build_private_world(api: AnswerApi) -> PrivateWorld:
    clock = api.clock
    reveal = clock() + timedelta(days=2)
    tag = secrets.token_hex(3)
    owner = api.person(f"주인{tag}")
    a = api.person(f"가{tag}")
    b = api.person(f"나{tag}")
    c = api.person(f"다{tag}")
    stranger = api.person(f"남{tag}")
    season = api.new_season(
        owner, ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}], reveal_at=reveal
    )
    qs = [q["id"] for q in season["questions"]]
    w = PrivateWorld(
        owner=owner,
        a=a,
        b=b,
        c=c,
        stranger=stranger,
        season_id=season["id"],
        code=season["invite_code"],
        reveal=reveal,
        q1=qs[0],
        q2=qs[1],
        q_after=qs[2],
    )
    for name, p, q in (("a1", a, w.q1), ("b1", b, w.q1), ("a2", a, w.q2), ("c2", c, w.q2)):
        clock.advance(timedelta(seconds=1))
        w.bodies[name] = marker(f"private-{name}")
        item = api.answer(p, w.code, q, w.bodies[name])
        w.ids[name] = item["id"]
        w.created[name] = item["created_at"]
        w.authors[name] = p
        w.order.append(name)
    clock.advance(timedelta(seconds=5))
    return w


async def build_private_world_kit(kit: WorldKit) -> PrivateWorld:
    """`save_world`에 넘기는 만드는 함수."""
    return build_private_world(kit.api)


def ids_of(items: list[dict[str, Any]]) -> list[str]:
    return [a["id"] for a in items]


async def answer_row(engine: Any, answer_id: str) -> dict[str, Any] | None:
    """`answers` 행 전체(계약 열 `body`, `is_private`, `created_at` 등)."""
    async with engine.connect() as conn:
        row = (
            (
                await conn.execute(
                    text("SELECT * FROM answers WHERE id = :id"), {"id": uuid.UUID(answer_id)}
                )
            )
            .mappings()
            .one_or_none()
        )
    return dict(row) if row is not None else None


async def reveal_seen_rows(engine: Any) -> list[dict[str, Any]]:
    """`reveal_seen` 표의 모든 행(`season_id`, `user_id`, `seen_at`)."""
    async with engine.connect() as conn:
        rows = (
            (await conn.execute(text("SELECT season_id, user_id, seen_at FROM reveal_seen")))
            .mappings()
            .all()
        )
    return [dict(r) for r in rows]
