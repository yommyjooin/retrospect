"""서비스 구현 세부: 공개 전 본문 조회 방식, 빈 토큰, 트랜잭션 경계, 동시 병합."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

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


@contextmanager
def _capture(engine: AsyncEngine) -> Iterator[list[str]]:
    out: list[str] = []

    def before(_c: Any, _cur: Any, statement: str, *_a: Any) -> None:
        out.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", before)
    try:
        yield out
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", before)


# ---------------------------------------------------------------- list_answers


async def test_body_is_only_selected_by_a_query_restricted_to_my_answers(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    owner, season, q = await _seed(sm)
    mine = await _answer(sm, q, user_id=owner.id, body="내 답")
    theirs = await _answer(sm, q, guest_token="someone", body="남의 답")

    async with sm() as s:
        with _capture(unit_engine) as statements:
            views = await list_answers(s, season.id, Viewer(user_id=owner.id), BEFORE)

    assert {v.id: v.body for v in views} == {mine.id: "내 답", theirs.id: None}
    with_body = [st for st in statements if "answers.body" in st]
    assert len(with_body) == 1
    # 본문 조회는 id 목록과 소유 조건 둘 다로 제한된다.
    assert "answers.id IN" in with_body[0]
    assert "answers.user_id =" in with_body[0]


async def test_no_body_query_when_viewer_has_no_answers(sm: SM, unit_engine: AsyncEngine) -> None:
    _, season, q = await _seed(sm)
    await _answer(sm, q, guest_token="someone")
    async with sm() as s:
        with _capture(unit_engine) as statements:
            await list_answers(s, season.id, Viewer(guest_token="me"), BEFORE)
    assert not [st for st in statements if "answers.body" in st]


async def test_empty_guest_token_is_not_an_identity(sm: SM) -> None:
    _, season, q = await _seed(sm)
    await _answer(sm, q, guest_token="", body="빈 토큰의 답")
    async with sm() as s:
        views = await list_answers(s, season.id, Viewer(guest_token=""), BEFORE)
    assert [(v.is_mine, v.body) for v in views] == [(False, None)]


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


async def test_claim_with_empty_token_moves_nothing(sm: SM) -> None:
    owner, _, q = await _seed(sm)
    await _answer(sm, q, guest_token="")
    async with sm() as s:
        assert await claim_guest(s, "", owner.id) == 0
        await s.commit()
    assert await _owners(sm) == [None]


async def test_claim_is_not_committed_by_the_function(sm: SM) -> None:
    owner, _, q = await _seed(sm)
    await _answer(sm, q, guest_token="tok")
    async with sm() as s:
        assert await claim_guest(s, "tok", owner.id) == 1
        await s.rollback()
    assert await _owners(sm) == [None]


async def test_concurrent_claims_move_each_answer_once(sm: SM) -> None:
    owner, _, q = await _seed(sm)
    async with sm() as s:
        other = User()
        s.add(other)
        await s.commit()
    for _ in range(3):
        await _answer(sm, q, guest_token="tok")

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
