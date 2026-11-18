"""계약: `app.services.accounts.claim_guest`.

features.json `guest-claim`: 게스트가 인증하면 답이 계정으로 옮겨지고 다른 기기에서도 보인다.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select

# isort: split
from app.db.models import Answer
from app.services.accounts import claim_guest
from app.services.answers import Viewer, list_answers

# isort: split
from tests.acceptance.support import KST, Factory

REVEAL = datetime(2026, 12, 25, 0, 0, tzinfo=KST)
BEFORE = REVEAL - timedelta(days=3)
TOKEN = "guest-claim-me"


async def claim(db: Any, guest_token: str, user_id: uuid.UUID) -> int:
    """새 세션에서 claim_guest를 부르고, 호출 뒤 커밋해 다른 세션에서 결과를 볼 수 있게 한다."""
    async with db() as s:
        moved = await claim_guest(s, guest_token, user_id)
        await s.commit()
    return moved


async def owners(db: Any) -> dict[uuid.UUID, uuid.UUID | None]:
    async with db() as s:
        rows = (await s.execute(select(Answer.id, Answer.user_id))).all()
    return {r[0]: r[1] for r in rows}


async def test_claim_guest_moves_guest_answers_to_user_and_returns_count(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    s1 = await make.season(reveal_at=REVEAL)
    s2 = await make.season(reveal_at=REVEAL)
    q1 = await make.question(s1)
    q1b = await make.question(s1, position=2)
    q2 = await make.question(s2)
    # 답 계약(contracts/answers.md): 한 계정은 질문 하나에 답 하나.
    # 옮긴 뒤에도 (question_id, user_id)가 겹치지 않게 질문을 나눈다.
    a1 = await make.answer(q1, guest_token=TOKEN)
    a2 = await make.answer(q1b, guest_token=TOKEN)
    a3 = await make.answer(q2, guest_token=TOKEN)

    moved = await claim(db, TOKEN, user.id)

    assert moved == 3
    after = await owners(db)
    assert after[a1.id] == user.id
    assert after[a2.id] == user.id
    assert after[a3.id] == user.id


async def test_claim_guest_twice_returns_zero_the_second_time(db: Any, make: Factory) -> None:
    user = await make.user()
    season = await make.season()
    q = await make.question(season)
    q2 = await make.question(season, position=2)
    # 답 계약(contracts/answers.md): 한 계정은 질문 하나에 답 하나.
    # 옮긴 뒤에도 (question_id, user_id)가 겹치지 않게 질문을 나눈다.
    await make.answer(q, guest_token=TOKEN)
    await make.answer(q2, guest_token=TOKEN)

    assert await claim(db, TOKEN, user.id) == 2
    assert await claim(db, TOKEN, user.id) == 0


async def test_claim_guest_with_unknown_token_returns_zero(db: Any, make: Factory) -> None:
    user = await make.user()
    q = await make.question(await make.season())
    a = await make.answer(q, guest_token=TOKEN)

    assert await claim(db, "guest-unknown", user.id) == 0
    assert (await owners(db))[a.id] is None


async def test_claim_guest_does_not_touch_answers_already_linked_to_another_user(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    other = await make.user()
    q = await make.question(await make.season())
    linked = await make.answer(q, user=other, guest_token=TOKEN)
    free = await make.answer(q, guest_token=TOKEN)

    moved = await claim(db, TOKEN, user.id)

    assert moved == 1
    after = await owners(db)
    assert after[linked.id] == other.id
    assert after[free.id] == user.id


async def test_claim_guest_does_not_touch_answers_with_other_guest_token(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    q = await make.question(await make.season())
    mine = await make.answer(q, guest_token=TOKEN)
    others = await make.answer(q, guest_token="guest-someone-else")

    moved = await claim(db, TOKEN, user.id)

    assert moved == 1
    after = await owners(db)
    assert after[mine.id] == user.id
    assert after[others.id] is None


async def test_claimed_answers_are_mine_by_user_id_on_another_device(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    stranger = await make.user()
    season = await make.season(reveal_at=REVEAL)
    q = await make.question(season)
    claimed = await make.answer(q, guest_token=TOKEN, body="게스트로 쓴 답")
    theirs = await make.answer(q, user=stranger, body="남의 답")

    await claim(db, TOKEN, user.id)

    # 다른 기기: guest_token 없이 user_id 만으로 조회
    async with db() as s:
        views = {v.id: v for v in await list_answers(s, season.id, Viewer(user_id=user.id), BEFORE)}
    assert views[claimed.id].is_mine is True
    assert views[claimed.id].body == "게스트로 쓴 답"
    assert views[theirs.id].is_mine is False
    assert views[theirs.id].body is None


async def snapshot(db: Any) -> dict[uuid.UUID, tuple[uuid.UUID | None, str | None]]:
    async with db() as s:
        rows = (await s.execute(select(Answer.id, Answer.user_id, Answer.guest_token))).all()
    return {r[0]: (r[1], r[2]) for r in rows}


async def test_claim_guest_leaves_nothing_moved_when_caller_rolls_back(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    season = await make.season()
    q = await make.question(season)
    q2 = await make.question(season, position=2)
    # 답 계약(contracts/answers.md): 한 계정은 질문 하나에 답 하나.
    # 옮긴 뒤에도 (question_id, user_id)가 겹치지 않게 질문을 나눈다.
    a1 = await make.answer(q, guest_token=TOKEN)
    a2 = await make.answer(q2, guest_token=TOKEN)
    before = await snapshot(db)

    async with db() as s:
        moved = await claim_guest(s, TOKEN, user.id)
        await s.rollback()
    assert moved == 2

    # 새 세션에서 보면 아무 답도 옮겨지지 않았다.
    assert await snapshot(db) == before
    after = await owners(db)
    assert after[a1.id] is None
    assert after[a2.id] is None


async def test_claim_guest_after_rolled_back_claim_moves_answers_again(
    db: Any, make: Factory
) -> None:
    # 롤백된 호출은 "이미 옮김"으로 남지 않는다. 다시 부르면 0이 아니라 전부 옮긴다.
    user = await make.user()
    q = await make.question(await make.season())
    a = await make.answer(q, guest_token=TOKEN)

    async with db() as s:
        await claim_guest(s, TOKEN, user.id)
        await s.rollback()

    assert await claim(db, TOKEN, user.id) == 1
    assert (await owners(db))[a.id] == user.id


async def test_claim_guest_with_empty_token_moves_nothing_and_returns_zero(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    other = await make.user()
    season = await make.season()
    q = await make.question(season)
    q2 = await make.question(season, position=2)
    await make.answer(q, guest_token=TOKEN)
    await make.answer(q, guest_token="g")
    # 답 계약(contracts/answers.md): 한 계정은 질문 하나에 답 하나.
    # 옮긴 뒤에도 (question_id, user_id)가 겹치지 않게 질문을 나눈다.
    await make.answer(q, user=other)
    await make.answer(q2, user=other, guest_token="guest-other")
    before = await snapshot(db)

    moved = await claim(db, "", user.id)

    assert moved == 0
    assert await snapshot(db) == before


# ---------------------------------------------------------------- UNIQUE와 겹칠 때 (2ab98bc)
#
# 계약(server-foundation `claim_guest`): 옮기면 `(question_id, user_id)` UNIQUE를 어기게 되는 경우
# `IntegrityError`를 올린다. 호출자가 롤백하면 아무 답도 옮겨지지 않은 상태로 남는다.


async def _claim_expecting_integrity_error(db: Any, guest_token: str, user_id: uuid.UUID) -> None:
    from sqlalchemy.exc import IntegrityError

    async with db() as s:
        with pytest.raises(IntegrityError):
            await claim_guest(s, guest_token, user_id)
            await s.flush()
        await s.rollback()


async def test_claim_guest_raises_integrity_error_when_two_answers_of_the_token_share_a_question(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    season = await make.season()
    q = await make.question(season)
    q2 = await make.question(season, position=2)
    await make.answer(q, guest_token=TOKEN)
    await make.answer(q, guest_token=TOKEN)
    await make.answer(q2, guest_token=TOKEN)  # 겹치지 않는 답도 함께 옮겨지지 않는다
    before = await snapshot(db)

    await _claim_expecting_integrity_error(db, TOKEN, user.id)

    assert await snapshot(db) == before
    assert all(owner is None for owner in (await owners(db)).values())


async def test_claim_guest_raises_integrity_error_when_the_account_already_answered_the_question(
    db: Any, make: Factory
) -> None:
    user = await make.user()
    season = await make.season()
    q = await make.question(season)
    q2 = await make.question(season, position=2)
    own = await make.answer(q, user=user, body="계정으로 쓴 답")
    await make.answer(q, guest_token=TOKEN)
    other_q = await make.answer(q2, guest_token=TOKEN)
    before = await snapshot(db)

    await _claim_expecting_integrity_error(db, TOKEN, user.id)

    assert await snapshot(db) == before
    after = await owners(db)
    assert after[own.id] == user.id
    assert after[other_q.id] is None
