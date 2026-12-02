"""#44 시즌 요약·답 목록·페이지 나누기·쿼리 수 인수 테스트 도우미.

계약: `docs/architecture/contracts/answers.md` "`GET /invites/{code}/summary`",
"`GET /invites/{code}/answers`", "페이지 나누기", "쿼리 수",
`contracts/seasons.md` "`GET /seasons`".

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

from tests.acceptance.support import Factory, instant
from tests.acceptance.support_answers import (
    AFTER,
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
)

__all__ = [
    "BEFORE_KINDS",
    "GUEST_TOKEN",
    "NOT_VIEWABLE_AFTER_KINDS",
    "AnswerWorld",
    "answer_key",
    "build_world",
    "count_queries",
    "delete_answers_sql",
    "delete_seasons_sql",
    "insert_answers",
    "insert_users",
    "marker",
    "prepare_viewer",
    "season_key",
]

GUEST_TOKEN = f"guest-list-{uuid.uuid4().hex}"


def marker(name: str) -> str:
    """답 본문 표지. 응답·SELECT 결과에 나오는지 문자열로 찾는다."""
    return f"TREEMARK-{name}-{uuid.uuid4().hex}"


@dataclass
class AnswerWorld:
    owner: Person  # 이 시즌에 답 없음
    p1: Person  # 답 1개
    p2: Person  # 답 2개
    stranger: Person  # 이 시즌에 답 없음 (다른 시즌에는 있음)
    season: dict[str, Any]
    code: str
    reveal: datetime
    q_before: str
    q_before_2: str
    q_after: str
    other_code: str
    other_question: str
    bodies: dict[str, str] = field(default_factory=dict)  # 이름 -> 본문(고유 표지)
    owners: dict[str, Person | None] = field(default_factory=dict)  # 이름 -> 쓴 계정
    ids: dict[str, str] = field(default_factory=dict)  # 이름 -> 답 id

    def person(self, kind: str) -> Person:
        return {
            "owner": self.owner,
            "p1": self.p1,
            "p2": self.p2,
            "stranger": self.stranger,
        }[kind]

    def mine(self, p: Person) -> set[str]:
        return {n for n, o in self.owners.items() if o is not None and o.user_id == p.user_id}

    def in_season(self) -> set[str]:
        return {n for n in self.bodies if n != "other_season"}

    def questions(self) -> list[str]:
        return [self.q_before, self.q_before_2, self.q_after]


async def build_world(api: AnswerApi, make: Factory) -> AnswerWorld:
    """시즌 하나(질문: 공개 전 둘, 공개 뒤 하나)와 답 넷, 다른 시즌의 답 하나.

    답이 걸린 순서(1초 간격): p2_a(p2, 앞 하나), p1(앞 하나), p2_b(p2, 앞 둘),
    other_season(stranger, 다른 시즌), guest(ORM 게스트 답, 앞 둘).
    """
    clock = api.clock
    reveal = clock() + timedelta(days=2)
    owner = api.person(f"주인{secrets.token_hex(3)}")
    p1 = api.person(f"하나{secrets.token_hex(3)}")
    p2 = api.person(f"둘{secrets.token_hex(3)}")
    stranger = api.person(f"남{secrets.token_hex(3)}")
    season = api.new_season(
        owner,
        ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}],
        reveal_at=reveal,
    )
    other_owner = api.person(f"딴주인{secrets.token_hex(3)}")
    other = api.new_season(other_owner, ["딴 질문"], reveal_at=reveal)
    qs = [q["id"] for q in season["questions"]]
    w = AnswerWorld(
        owner=owner,
        p1=p1,
        p2=p2,
        stranger=stranger,
        season=season,
        code=season["invite_code"],
        reveal=reveal,
        q_before=qs[0],
        q_before_2=qs[1],
        q_after=qs[2],
        other_code=other["invite_code"],
        other_question=other["questions"][0]["id"],
    )

    def put(name: str, p: Person, code: str, qid: str) -> None:
        w.bodies[name] = marker(name)
        w.owners[name] = p
        clock.advance(timedelta(seconds=1))
        w.ids[name] = api.answer(p, code, qid, w.bodies[name])["id"]

    put("p2_a", p2, w.code, w.q_before)
    put("p1", p1, w.code, w.q_before)
    put("p2_b", p2, w.code, w.q_before_2)
    put("other_season", stranger, w.other_code, w.other_question)
    # 이 계약 밖(ORM)에서 넣은 게스트 답도 그 시즌의 답이다.
    w.bodies["guest"] = marker("guest")
    w.owners["guest"] = None
    row = await make.answer(
        SimpleNamespace(id=uuid.UUID(w.q_before_2)),
        nickname="게스트",
        guest_token=GUEST_TOKEN,
        body=w.bodies["guest"],
        created_at=clock() + timedelta(seconds=1),
    )
    w.ids["guest"] = str(row.id)
    clock.advance(timedelta(seconds=5))
    return w


async def prepare_viewer(api: AnswerApi, w: AnswerWorld, kind: str) -> Person:
    """kind에 맞는 보는 계정. 필요하면 상태를 만든다(공개 전에 불러야 한다)."""
    if kind == "owner_with_answer":
        w.bodies["owner"] = marker("owner")
        w.owners["owner"] = w.owner
        w.ids["owner"] = api.answer(w.owner, w.code, w.q_before, w.bodies["owner"])["id"]
        return w.owner
    if kind == "former_participant":
        for name in ("p2_a", "p2_b"):
            assert api.delete_answer(w.p2.token, w.ids[name]).status_code == 204
            del w.bodies[name], w.owners[name], w.ids[name]
        return w.p2
    return {
        "owner_without_answers": w.owner,
        "participant_one_answer": w.p1,
        "participant_two_answers": w.p2,
        "stranger": w.stranger,
    }[kind]


BEFORE_KINDS = [
    "owner_without_answers",
    "owner_with_answer",
    "participant_one_answer",
    "participant_two_answers",
    "stranger",
    "former_participant",
]
NOT_VIEWABLE_AFTER_KINDS = ["stranger", "former_participant"]


# ---------------------------------------------------------------- 정렬 키


def answer_key(item: dict[str, Any]) -> tuple[datetime, str]:
    """답 목록 순서: `created_at` 오름차순, 같으면 `id` 문자열 오름차순."""
    return instant(item["created_at"]), item["id"]


def season_key(item: dict[str, Any]) -> tuple[float, str]:
    """`GET /seasons` 순서: `created_at` 내림차순, 같으면 `id` 문자열 오름차순."""
    return -instant(item["created_at"]).timestamp(), item["id"]


# ---------------------------------------------------------------- 많은 행 넣기


async def insert_users(engine: Any, nicknames: list[str], at: datetime) -> list[str]:
    """번호 없는 계정(닉네임만)을 한 번에 넣는다. id 목록을 돌려준다."""
    from sqlalchemy import insert

    # isort: split
    from app.db.models import User

    rows = [
        {"id": uuid.uuid4(), "nickname": n, "nickname_key": n.lower(), "created_at": at}
        for n in nicknames
    ]
    async with engine.begin() as conn:
        await conn.execute(insert(User), rows)
    return [str(r["id"]) for r in rows]


async def insert_answers(engine: Any, rows: list[dict[str, Any]]) -> list[str]:
    """답 행을 한 번에 넣는다. 각 행: `question_id`, `created_at`, 그리고 선택으로
    `user_id`(없으면 게스트 토큰), `author_nickname`, `body`, `id`. id 목록을 돌려준다."""
    from sqlalchemy import insert

    # isort: split
    from app.db.models import Answer

    values = []
    for r in rows:
        user_id = r.get("user_id")
        values.append(
            {
                "id": uuid.UUID(r["id"]) if "id" in r else uuid.uuid4(),
                "question_id": uuid.UUID(r["question_id"]),
                "user_id": uuid.UUID(user_id) if user_id else None,
                "guest_token": None if user_id else f"bulk-{uuid.uuid4().hex}",
                "author_nickname": r.get("author_nickname", "벌크"),
                "body": r.get("body", marker("bulk")),
                "created_at": r["created_at"],
            }
        )
    if values:
        async with engine.begin() as conn:
            await conn.execute(insert(Answer), values)
    return [str(v["id"]) for v in values]


async def delete_answers_sql(engine: Any, ids: list[str]) -> None:
    """답 행을 API 밖에서 지운다(이어 받는 사이에 지워진 항목 만들기)."""
    from sqlalchemy import delete

    # isort: split
    from app.db.models import Answer

    async with engine.begin() as conn:
        await conn.execute(delete(Answer).where(Answer.id.in_([uuid.UUID(i) for i in ids])))


async def delete_seasons_sql(engine: Any, ids: list[str]) -> None:
    """시즌 행을 API 밖에서 지운다(질문·답은 FK CASCADE). 시즌 삭제 API는 없다."""
    from sqlalchemy import delete

    # isort: split
    from app.db.models import Season

    async with engine.begin() as conn:
        await conn.execute(delete(Season).where(Season.id.in_([uuid.UUID(i) for i in ids])))


# ---------------------------------------------------------------- 쿼리 수


@contextmanager
def count_queries() -> Iterator[list[Captured]]:
    """계약 "쿼리 수"의 셈: `sqlalchemy.engine.Engine` 클래스에 건 `before_cursor_execute`가
    불린 횟수. 잡는 동안 테스트는 다른 SQL을 실행하지 않는다."""
    with capture_app_sql() as captured:
        yield captured
