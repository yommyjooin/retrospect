"""게스트(`guest_token`) → 계정(`user_id`) 병합."""

from __future__ import annotations

import uuid

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer


async def claim_guest(session: AsyncSession, guest_token: str, user_id: uuid.UUID) -> int:
    """`guest_token`으로 쓴, 아직 주인 없는 답을 `user_id`로 옮기고 옮긴 개수를 돌려준다.

    UPDATE 한 문장이라 원자적이다. 커밋은 호출자가 한다.
    멱등: 이미 옮긴 답은 `user_id IS NULL` 조건에서 빠지므로 다시 호출하면 0.
    동시에 두 번 불려도 행 잠금 뒤 조건을 다시 평가하므로 한쪽만 옮긴다.
    """
    if not guest_token:
        return 0
    stmt = (
        update(Answer)
        .where(Answer.guest_token == guest_token, Answer.user_id.is_(None))
        .values(user_id=user_id)
        .returning(Answer.id)
        .execution_options(synchronize_session="fetch")
    )
    moved = (await session.execute(stmt)).scalars().all()
    return len(moved)
