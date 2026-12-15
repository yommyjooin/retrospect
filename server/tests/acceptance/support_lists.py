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
from typing import Any

from sqlalchemy import text

from tests.acceptance.support import Factory, instant
from tests.acceptance.support_answers import (
    AFTER,
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
)
from tests.acceptance.support_icons import fresh_icon, icon_columns

__all__ = [
    "BEFORE_KINDS",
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


def marker(name: str) -> str:
    """답 본문 표지. 응답·SELECT 결과에 나오는지 문자열로 찾는다."""
    return f"TREEMARK-{name}-{uuid.uuid4().hex}"


@dataclass
class AnswerWorld:
    owner: Person  # 이 시즌에 답 없음
    p1: Person  # 답 1개
    p2: Person  # 답 2개
    p3: Person  # 답 1개(앞 둘), 가장 늦게 건 참여자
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
    qids: dict[str, str] = field(default_factory=dict)  # 이름 -> 질문 id
    order: list[str] = field(default_factory=list)  # 건 순서(이름)

    def person(self, kind: str) -> Person:
        return {
            "owner": self.owner,
            "p1": self.p1,
            "p2": self.p2,
            "p3": self.p3,
            "stranger": self.stranger,
        }[kind]

    def mine(self, p: Person) -> set[str]:
        return {n for n, o in self.owners.items() if o is not None and o.user_id == p.user_id}

    def in_season(self) -> set[str]:
        return {n for n in self.bodies if n != "other_season"}

    def questions(self) -> list[str]:
        return [self.q_before, self.q_before_2, self.q_after]

    def in_order(self) -> list[str]:
        """이 시즌 답의 이름을 건 순서(= `created_at` 오름차순)로."""
        return [n for n in self.order if n in self.in_season()]

    def name_of(self, answer_id: str) -> str:
        return next(n for n, i in self.ids.items() if i == answer_id)

    def question_of(self, name: str) -> str:
        return self.qids[name]

    def record(self, name: str, p: Person, item: dict[str, Any]) -> None:
        self.owners[name] = p
        self.ids[name] = item["id"]
        self.qids[name] = item["question_id"]
        self.order.append(name)


async def build_world(api: AnswerApi, make: Factory) -> AnswerWorld:
    """시즌 하나(질문: 공개 전 둘, 공개 뒤 하나)와 답 넷, 다른 시즌의 답 하나.

    답이 걸린 순서(1초 간격): p2_a(p2, 앞 하나), p1(앞 하나), p2_b(p2, 앞 둘),
    other_season(stranger, 다른 시즌), p3(p3, 앞 둘).
    주인(답 없음)도 닉네임이 있어 함께한 사람은 넷이다.
    """
    clock = api.clock
    reveal = clock() + timedelta(days=2)
    owner = api.person(f"주인{secrets.token_hex(3)}")
    p1 = api.person(f"하나{secrets.token_hex(3)}")
    p2 = api.person(f"둘{secrets.token_hex(3)}")
    p3 = api.person(f"셋{secrets.token_hex(3)}")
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
        p3=p3,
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
        clock.advance(timedelta(seconds=1))
        w.record(name, p, api.answer(p, code, qid, w.bodies[name]))

    put("p2_a", p2, w.code, w.q_before)
    put("p1", p1, w.code, w.q_before)
    put("p2_b", p2, w.code, w.q_before_2)
    put("other_season", stranger, w.other_code, w.other_question)
    put("p3", p3, w.code, w.q_before_2)
    clock.advance(timedelta(seconds=5))
    return w


async def prepare_viewer(
    api: AnswerApi, w: AnswerWorld, kind: str, *, engine: Any = None
) -> Person:
    """kind에 맞는 보는 계정. 필요하면 상태를 만든다(공개 전에 불러야 한다).

    `former_participant`(답을 모두 지운 계정)는 `engine`이 있어야 한다: 12-15 #420 뒤에는 링크
    시즌의 마지막 보이는 답을 지울 수 없으므로(`409 last_visible_answer`), 둘째 답을 DB로 나만 보는
    답으로 바꾼 뒤(배포 전 데이터 흉내) 지운다.
    """
    if kind == "owner_with_answer":
        w.bodies["owner"] = marker("owner")
        w.record("owner", w.owner, api.answer(w.owner, w.code, w.q_before, w.bodies["owner"]))
        return w.owner
    if kind == "former_participant":
        assert engine is not None, "former_participant는 engine이 필요하다"
        for name in ("p2_a", "p2_b"):
            if name == "p2_b":
                async with engine.begin() as conn:
                    await conn.execute(
                        text("UPDATE answers SET is_private = true WHERE id = :id"),
                        {"id": uuid.UUID(w.ids[name])},
                    )
            assert api.delete_answer(w.p2.token, w.ids[name]).status_code == 204
            del w.bodies[name], w.owners[name], w.ids[name]
            w.order.remove(name)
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
    """번호 없는 계정(닉네임과 아이콘)을 한 번에 넣는다. id 목록을 돌려준다."""
    from sqlalchemy import insert

    # isort: split
    from app.db.models import User

    # 닉네임이 있는 계정은 아이콘도 있다(#76 2a DB CHECK).
    rows = [
        {
            "id": uuid.uuid4(),
            "nickname": n,
            "nickname_key": n.lower(),
            "created_at": at,
            **icon_columns(fresh_icon()),
        }
        for n in nicknames
    ]
    async with engine.begin() as conn:
        await conn.execute(insert(User), rows)
    return [str(r["id"]) for r in rows]


async def insert_answers(engine: Any, rows: list[dict[str, Any]]) -> list[str]:
    """답 행을 한 번에 넣는다. 각 행: `question_id`, `created_at`, 그리고 선택으로
    `user_id`, `author_nickname`, `body`, `id`. id 목록을 돌려준다.

    `user_id`가 없는 행은 그 행만을 위한 새 계정(닉네임 있음)을 만들어 그 계정의 답으로 넣는다.
    `author_nickname`을 주지 않으면 그 계정의 닉네임이다. `Answer.user_id`는 NOT NULL이다(#70).
    """
    from sqlalchemy import insert

    # isort: split
    from app.db.models import Answer

    missing = [i for i, r in enumerate(rows) if not r.get("user_id")]
    new_nicks = [f"벌크{uuid.uuid4().hex[:12]}" for _ in missing]
    new_ids = (
        await insert_users(engine, new_nicks, min(r["created_at"] for r in rows)) if missing else []
    )
    made = {i: (u, n) for i, u, n in zip(missing, new_ids, new_nicks, strict=True)}
    values = []
    for i, r in enumerate(rows):
        user_id, nick = made.get(i, (r.get("user_id"), "벌크"))
        values.append(
            {
                "id": uuid.UUID(r["id"]) if "id" in r else uuid.uuid4(),
                "question_id": uuid.UUID(r["question_id"]),
                "user_id": uuid.UUID(user_id),
                "author_nickname": r.get("author_nickname", nick),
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
