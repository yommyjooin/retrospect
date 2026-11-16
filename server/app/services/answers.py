"""답 목록. 공개일(`reveal_at`) 전에는 남의 답 본문을 DB에서 읽어오지도 않는다.

공개 전 조회는 두 단계다.
1. 목록 조회: 본문 컬럼 없이 메타데이터와 ``is_mine``(SQL에서 계산)만 가져온다.
2. 내 답이 있으면 본문 조회: ``WHERE id IN (내 답) AND (내 소유 조건)``으로 내 답 본문만 가져온다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, Question, Season


@dataclass(frozen=True)
class Viewer:
    user_id: uuid.UUID | None = None
    guest_token: str | None = None


@dataclass(frozen=True)
class AnswerView:
    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    created_at: datetime
    body: str | None
    is_mine: bool


def _owned_by(viewer: Viewer) -> ColumnElement[bool]:
    """viewer가 쓴 답이면 참. NULL끼리 맞아떨어지지 않도록 없는 식별자는 조건에서 뺀다."""
    conditions: list[ColumnElement[bool]] = []
    if viewer.user_id is not None:
        conditions.append(Answer.user_id == viewer.user_id)
    if viewer.guest_token:  # 빈 문자열 토큰은 식별자로 보지 않는다
        conditions.append(Answer.guest_token == viewer.guest_token)
    if not conditions:
        return false()
    # 비교 대상 컬럼이 NULL이면 결과가 NULL이 되므로 거짓으로 접는다.
    return func.coalesce(or_(*conditions), false())


async def list_answers(
    session: AsyncSession, season_id: uuid.UUID, viewer: Viewer, now: datetime
) -> list[AnswerView]:
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be timezone-aware")

    reveal_at = (
        await session.execute(select(Season.reveal_at).where(Season.id == season_id))
    ).scalar_one_or_none()
    if reveal_at is None:
        return []
    revealed = now >= reveal_at

    owned = _owned_by(viewer)
    in_season = (
        select(Answer.id)
        .join(Question, Question.id == Answer.question_id)
        .where(Question.season_id == season_id)
        .order_by(Answer.created_at, Answer.id)
    )
    meta_columns = (
        Answer.question_id,
        Answer.author_nickname,
        Answer.created_at,
        owned.label("is_mine"),
    )

    if revealed:
        rows = (await session.execute(in_season.add_columns(*meta_columns, Answer.body))).all()
        return [
            AnswerView(
                id=r.id,
                question_id=r.question_id,
                author_nickname=r.author_nickname,
                created_at=r.created_at,
                body=r.body,
                is_mine=bool(r.is_mine),
            )
            for r in rows
        ]

    rows = (await session.execute(in_season.add_columns(*meta_columns))).all()
    mine_ids = [r.id for r in rows if r.is_mine]
    my_bodies: dict[uuid.UUID, str] = {}
    if mine_ids:
        body_rows = await session.execute(
            select(Answer.id, Answer.body).where(Answer.id.in_(mine_ids), owned)
        )
        my_bodies = {r.id: r.body for r in body_rows}
    return [
        AnswerView(
            id=r.id,
            question_id=r.question_id,
            author_nickname=r.author_nickname,
            created_at=r.created_at,
            body=my_bodies.get(r.id),
            is_mine=bool(r.is_mine),
        )
        for r in rows
    ]


async def count_answers(session: AsyncSession, season_id: uuid.UUID) -> int:
    result = await session.execute(
        select(func.count(Answer.id))
        .join(Question, Question.id == Answer.question_id)
        .where(Question.season_id == season_id)
    )
    return int(result.scalar_one())
