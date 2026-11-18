"""서비스 구현 세부: 빈 토큰 viewer, 같은 시각 정렬, 동시 병합.

공개 전 본문 조회 방식(SELECT 재실행), 빈 토큰 병합, 롤백은 인수 테스트가 지킨다.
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
from app.services.answers import Viewer, list_answers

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


# ---------------------------------------------------------------- list_answers


async def test_empty_guest_token_viewer_owns_nothing(sm: SM) -> None:
    # 빈 토큰 답은 DB가 막으므로, 빈 토큰 viewer가 아무 답(게스트 답 포함)과도 맞지 않는지 본다.
    owner, season, q = await _seed(sm)
    await _answer(sm, q, guest_token="g", body="게스트 답")
    await _answer(sm, q, user_id=owner.id, body="회원 답")
    async with sm() as s:
        before = await list_answers(s, season.id, Viewer(guest_token=""), BEFORE)
        after = await list_answers(s, season.id, Viewer(guest_token=""), REVEAL)
    assert [(v.is_mine, v.body) for v in before] == [(False, None), (False, None)]
    assert [v.is_mine for v in after] == [False, False]


async def test_unknown_season_lists_nothing_even_after_reveal(sm: SM) -> None:
    async with sm() as s:
        assert await list_answers(s, uuid.uuid4(), Viewer(), REVEAL + timedelta(days=1)) == []


async def test_equal_created_at_is_ordered_deterministically(sm: SM) -> None:
    _, season, q = await _seed(sm)
    t = datetime(2026, 12, 1, tzinfo=UTC)
    ids = sorted([(await _answer(sm, q, guest_token=f"g{i}", created_at=t)).id for i in range(5)])
    async with sm() as s:
        views = await list_answers(s, season.id, Viewer(), BEFORE)
    assert [v.id for v in views] == ids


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
