"""서비스 구현 세부: 동시 병합.

빈 토큰 병합, 롤백은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Answer, Question, Season, User
from app.services.accounts import claim_guest

REVEAL = datetime(2030, 1, 1, tzinfo=UTC)
BEFORE = REVEAL - timedelta(days=1)

SM = async_sessionmaker[AsyncSession]


async def _seed(sm: SM) -> tuple[User, Season, Question]:
    async with sm() as s:
        owner = User()
        s.add(owner)
        await s.flush()
        season = Season(owner_user_id=owner.id, title="t", reveal_at=REVEAL)
        s.add(season)
        await s.flush()
        q = Question(season_id=season.id, text="q", position=1)
        s.add(q)
        await s.commit()
    return owner, season, q


async def _answer(sm: SM, q: Question, **kw: Any) -> Answer:
    kw.setdefault("author_nickname", "n")
    kw.setdefault("body", "본문")
    async with sm() as s:
        a = Answer(question_id=q.id, **kw)
        s.add(a)
        await s.commit()
    return a


# ---------------------------------------------------------------- claim_guest


async def _owners(sm: SM) -> list[uuid.UUID | None]:
    async with sm() as s:
        return list((await s.execute(select(Answer.user_id))).scalars())


async def test_concurrent_claims_move_each_answer_once(sm: SM) -> None:
    owner, _, q = await _seed(sm)
    async with sm() as s:
        other = User()
        s.add(other)
        await s.commit()
    # 한 계정은 질문 하나에 답 하나(부분 UNIQUE): 옮긴 뒤 겹치지 않게 질문을 나눈다.
    async with sm() as s:
        more = [Question(season_id=q.season_id, text="q", position=p) for p in (2, 3)]
        s.add_all(more)
        await s.commit()
    for question in (q, *more):
        await _answer(sm, question, guest_token="tok")

    async def claim(user_id: uuid.UUID) -> int:
        async with sm() as s:
            moved = await claim_guest(s, "tok", user_id)
            await asyncio.sleep(0.05)  # 다른 쪽이 같은 행을 기다리게 잡고 있는다
            await s.commit()
            return moved

    results = await asyncio.gather(claim(owner.id), claim(other.id))
    assert sorted(results) == [0, 3]
    owners = set(await _owners(sm))
    assert len(owners) == 1
    assert owners <= {owner.id, other.id}
