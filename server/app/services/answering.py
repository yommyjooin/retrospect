"""답 작성·수정·삭제와 트리 조회 (docs/architecture/contracts/answers.md).

- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 공개일 전 남의 답 본문, 그리고 볼 수 있는 계정(참여자·시즌 주인)이 아닌 요청의 답 본문은 SQL
  조회 단계에서부터 읽지 않는다. 트리의 답 목록은 `app.services.answers.list_answers`(공개 전에는
  메타데이터만 읽고 내 답 본문만 따로 읽는다)를 쓰고, 볼 수 있는 계정이 아니면 답 행을 아예 읽지
  않는다. 수정·삭제는 내 답 행만 찾고 본문 열은 읽지 않는다.
- 답 작성은 시즌마다 `pg_advisory_xact_lock`으로 줄 세운다(검사보다 먼저 잡는다). 그래서 같은
  계정이 같은 질문에 동시에 보내도, 한 시즌에 동시에 많이 와도 "이미 답함"과 "시즌 1000개"가
  경쟁 없이 판단된다(201/409만). 계정 삭제와도 이 잠금으로 줄 선다.
  `(question_id, user_id)` 부분 UNIQUE는 `ON CONFLICT DO NOTHING`으로 받아 경쟁이 남아도 409다.
- 답 작성은 계정 행을 `FOR SHARE`로 읽는다. 닉네임 바꾸기(`app.services.nicknames`)는 그 행을
  바꾸므로 둘이 겹치면 한쪽이 기다리고, 새 답의 `author_nickname`은 항상 계정의 지금 닉네임이다.
- 커밋은 호출자가 한다(`async with sessionmaker.begin()`). 답 본문과 닉네임은 로그에 남기지 않는다.
"""

from __future__ import annotations

import hashlib
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from sqlalchemy import Integer, exists, func, literal, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, Question, Season, User
from app.services.answers import AnswerView, Viewer, count_answers, list_answers
from app.services.auth import require_aware
from app.services.seasons import AFTER_REVEAL, SeasonView, has_forbidden_chars, view_of

BODY_MAX: Final = 2000
SEASON_ANSWER_LIMIT: Final = 1000

# pg_advisory_xact_lock(int4, int4)의 첫 키. 인증("RETR"), 시즌 생성("RETS"), 닉네임("RETN")과
# 겹치지 않게 고정("RETA"). 둘째 키는 시즌 id에서 뽑는다.
ANSWER_LOCK_NAMESPACE: Final = 0x52455441


@dataclass(frozen=True)
class Refused:
    """계약의 오류 코드 하나(`invalid_question`, `question_closed` 등). 상태 코드는 API가 정한다."""

    code: str


@dataclass(frozen=True)
class Tree:
    season: SeasonView
    is_owner: bool
    is_participant: bool
    answers: tuple[AnswerView, ...]


@dataclass(frozen=True)
class MyAnswer:
    """보는 계정의 답 하나(본문 없이). 수정·삭제가 잠겼는지 판단할 값을 함께 둔다."""

    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    created_at: datetime
    answer_phase: str
    reveal_at: datetime


# ---------------------------------------------------------------- 요청 검사 (DB 없음)


def parse_body(raw: object) -> str | None:
    """문자열, 금지 글자 없음, 앞뒤 공백 제거 값이 1~2000자면 그 값. 아니면 None."""
    if not isinstance(raw, str) or has_forbidden_chars(raw):
        return None
    value = raw.strip()
    return value if 1 <= len(value) <= BODY_MAX else None


def parse_uuid(raw: object) -> uuid.UUID | None:
    """`uuid.UUID(raw)`가 받는 문자열이면 그 UUID."""
    if not isinstance(raw, str):
        return None
    try:
        return uuid.UUID(raw)
    except ValueError:
        return None


def phase_refusal(answer_phase: str, reveal_at: datetime, now: datetime) -> Refused | None:
    """답 받는 기간. 공개 전 질문은 `now < reveal_at`, 공개 뒤 질문은 `now >= reveal_at`."""
    revealed = now >= reveal_at
    if answer_phase == AFTER_REVEAL:
        return None if revealed else Refused("question_not_open")
    return Refused("question_closed") if revealed else None


def is_locked(mine: MyAnswer, now: datetime) -> bool:
    """공개 뒤 질문의 답이거나 시즌이 공개면 고칠 수도 지울 수도 없다."""
    return mine.answer_phase == AFTER_REVEAL or now >= mine.reveal_at


def season_lock_key(season_id: uuid.UUID) -> int:
    """시즌 id의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐 규칙은 틀리지 않는다.

    id 앞 4바이트를 쓰지 않는다. UUIDv7은 앞부분이 시각이라 같은 시간대의 시즌이 한 키로 묶인다.
    """
    return int.from_bytes(hashlib.sha256(season_id.bytes).digest()[:4], "big", signed=True)


# ---------------------------------------------------------------- DB


async def is_participant(session: AsyncSession, season_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """이 시즌에 이 계정의 답(`Answer.user_id`)이 하나라도 있는지. 답 본문은 읽지 않는다."""
    in_season = select(Question.id).where(Question.season_id == season_id)
    found = await session.scalar(
        select(exists().where(Answer.user_id == user_id, Answer.question_id.in_(in_season)))
    )
    return bool(found)


async def read_tree(
    session: AsyncSession, season: Season, user_id: uuid.UUID, now: datetime
) -> Tree:
    require_aware(now)
    is_owner = season.owner_user_id == user_id
    participant = await is_participant(session, season.id, user_id)
    view = await view_of(session, season)
    if not (is_owner or participant):
        # 볼 수 있는 계정이 아니면 답 행을 읽지 않는다(본문도 닉네임도).
        return Tree(view, is_owner, participant, ())
    answers = await list_answers(session, season.id, Viewer(user_id=user_id), now)
    return Tree(view, is_owner, participant, tuple(answers))


async def lock_season_key(session: AsyncSession, key: int) -> None:
    """`season_lock_key`로 뽑은 키의 답 잠금(트랜잭션 끝까지)."""
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(ANSWER_LOCK_NAMESPACE, Integer), literal(key, Integer)
            )
        )
    )


async def _lock_season(session: AsyncSession, season_id: uuid.UUID) -> None:
    await lock_season_key(session, season_lock_key(season_id))


async def create_answer(
    session: AsyncSession,
    season: Season,
    user_id: uuid.UUID,
    body: Mapping[str, Any],
    now: datetime,
) -> AnswerView | Refused:
    """계약의 검사 4~10단계를 순서대로 하고 답을 건다. `body`는 JSON 객체다(3단계는 호출자).

    검사 전에 시즌을 잠근다. 계정 삭제(`app.services.account_delete`)는 지울 시즌을 판단하기 전에
    같은 잠금을 잡으므로, 잠근 뒤에도 시즌이 있으면 이 트랜잭션이 끝날 때까지 지워지지 않고, 이미
    지워졌으면 `not_found`다(질문을 못 찾아 `invalid_question`이 되거나 FK 위반 503이 되지 않는다).
    """
    require_aware(now)
    await _lock_season(session, season.id)
    if await session.scalar(select(Season.id).where(Season.id == season.id)) is None:
        return Refused("not_found")

    # 4. 닉네임. FOR SHARE: 이 트랜잭션이 끝날 때까지 닉네임이 바뀌지 않는다.
    nickname = await session.scalar(
        select(User.nickname).where(User.id == user_id).with_for_update(read=True)
    )
    if nickname is None:
        return Refused("nickname_required")

    # 5. 이 시즌의 질문인지.
    question_id = parse_uuid(body.get("question_id"))
    phase = None
    if question_id is not None:
        phase = await session.scalar(
            select(Question.answer_phase).where(
                Question.id == question_id, Question.season_id == season.id
            )
        )
    if question_id is None or phase is None:
        return Refused("invalid_question")

    # 6. 본문.
    text = parse_body(body.get("body"))
    if text is None:
        return Refused("invalid_answer_body")

    # 7. 답 받는 기간.
    closed = phase_refusal(phase, season.reveal_at, now)
    if closed is not None:
        return closed

    # 8. 공개 뒤 질문은 볼 수 있는 계정만.
    if (
        phase == AFTER_REVEAL
        and season.owner_user_id != user_id
        and not await is_participant(session, season.id, user_id)
    ):
        return Refused("not_participant")

    # 9, 10. 시즌을 잠근 뒤의 문장은 앞서 잠갔던 요청이 커밋한 답을 본다(READ COMMITTED).
    answered = await session.scalar(
        select(exists().where(Answer.question_id == question_id, Answer.user_id == user_id))
    )
    if answered:
        return Refused("already_answered")
    if await count_answers(session, season.id) >= SEASON_ANSWER_LIMIT:
        return Refused("season_full")

    answer_id = uuid.uuid4()
    inserted = await session.scalar(
        pg_insert(Answer)
        .values(
            id=answer_id,
            question_id=question_id,
            author_nickname=nickname,
            user_id=user_id,
            guest_token=None,
            body=text,
            created_at=now,
        )
        .on_conflict_do_nothing(
            index_elements=[Answer.question_id, Answer.user_id],
            index_where=Answer.user_id.is_not(None),
        )
        .returning(Answer.id)
    )
    if inserted is None:
        return Refused("already_answered")
    return AnswerView(
        id=answer_id,
        question_id=question_id,
        author_nickname=nickname,
        created_at=now,
        body=text,
        is_mine=True,
    )


async def find_my_answer(
    session: AsyncSession, answer_id: uuid.UUID, user_id: uuid.UUID
) -> MyAnswer | None:
    """보는 계정의 답이면 그 행(잠금, 본문 없이). 없거나 남의 답이면 None(구분하지 않는다)."""
    row = (
        await session.execute(
            select(
                Answer.id,
                Answer.question_id,
                Answer.author_nickname,
                Answer.created_at,
                Question.answer_phase,
                Season.reveal_at,
            )
            .join(Question, Question.id == Answer.question_id)
            .join(Season, Season.id == Question.season_id)
            .where(Answer.id == answer_id, Answer.user_id == user_id)
            .with_for_update(of=Answer)
        )
    ).first()
    if row is None:
        return None
    return MyAnswer(
        id=row.id,
        question_id=row.question_id,
        author_nickname=row.author_nickname,
        created_at=row.created_at,
        answer_phase=row.answer_phase,
        reveal_at=row.reveal_at,
    )


async def edit_answer(
    session: AsyncSession, mine: MyAnswer, text: str, now: datetime
) -> AnswerView | Refused:
    """본문만 바꾼다. `text`는 `parse_body`를 통과한 값이다. 옛 본문은 어디에도 옮기지 않는다."""
    require_aware(now)
    if is_locked(mine, now):
        return Refused("answer_locked")
    await session.execute(
        Answer.__table__.update().where(Answer.__table__.c.id == mine.id).values(body=text)
    )
    return AnswerView(
        id=mine.id,
        question_id=mine.question_id,
        author_nickname=mine.author_nickname,
        created_at=mine.created_at,
        body=text,
        is_mine=True,
    )


async def delete_answer(session: AsyncSession, mine: MyAnswer, now: datetime) -> Refused | None:
    require_aware(now)
    if is_locked(mine, now):
        return Refused("answer_locked")
    await session.execute(Answer.__table__.delete().where(Answer.__table__.c.id == mine.id))
    return None
