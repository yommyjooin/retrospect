"""답 작성·수정·삭제, 트리 요약, 답 목록 (docs/architecture/contracts/answers.md).

- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 공개일 전 남의 답 본문, 그리고 볼 수 있는 계정(참여자·시즌 주인)이 아닌 요청의 답 본문은 SQL
  조회 단계에서부터 읽지 않는다. 트리 요약은 본문 열을 어떤 SELECT에도 넣지 않는다. 답 목록
  (`list_answer_page`)은 볼 수 있는 계정일 때만 답 행을 읽고, 공개 전에는 본문 열을 `CASE`로 감싸
  보는 계정의 답 본문만 결과에 나온다. 수정·삭제는 내 답 행만 찾고 본문 열은 읽지 않는다.
- 목록은 keyset 페이지다(`created_at`, `id` 오름차순, `after` 위치 다음). OFFSET을 쓰지 않으므로
  이어 받는 사이에 답이 생기거나 지워져도 받은 답이 다시 오거나 남은 답을 건너뛰지 않는다.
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

from sqlalchemy import (
    ColumnElement,
    Integer,
    Select,
    case,
    exists,
    false,
    func,
    literal,
    null,
    select,
    true,
    tuple_,
)
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, Question, Season, User
from app.services.answers import AnswerView
from app.services.auth import require_aware
from app.services.seasons import AFTER_REVEAL, QuestionView, SeasonView, has_forbidden_chars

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
class _QuestionTally:
    """트리 요약의 질문 하나. 본문에서 나온 값은 없다."""

    question_id: uuid.UUID
    answer_count: int
    has_mine: bool


@dataclass(frozen=True)
class _Participant:
    nickname: str
    is_me: bool


@dataclass(frozen=True)
class _TreeSummary:
    questions: tuple[_QuestionTally, ...]
    participants: tuple[_Participant, ...]


@dataclass(frozen=True)
class Tree:
    """트리 조회 결과. `summary`는 볼 수 있는 계정이 아니면 None이다."""

    season: SeasonView
    is_owner: bool
    is_participant: bool
    summary: _TreeSummary | None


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


def _in_season(season_id: uuid.UUID) -> Select[uuid.UUID]:
    return select(Question.id).where(Question.season_id == season_id)


def _mine_in_season(season_id: uuid.UUID, user_id: uuid.UUID) -> ColumnElement[bool]:
    """이 시즌에 이 계정의 답이 있으면 참(`is_participant`와 같은 정의)."""
    return exists().where(Answer.user_id == user_id, Answer.question_id.in_(_in_season(season_id)))


async def _tally(
    session: AsyncSession, season: Season, user_id: uuid.UUID
) -> tuple[SeasonView, tuple[_QuestionTally, ...]]:
    """질문, 질문별 답 수, 보는 계정의 답이 있는 질문을 한 문장으로. 본문 열은 읽지 않는다.

    시즌의 `answer_count`는 질문별 답 수의 합(`count_answers`와 같은 셈)이다.
    `season`은 이미 읽은 행이라 `reveal_at`을 다시 읽지 않는다.
    """
    rows = (
        await session.execute(
            select(
                Question.id,
                Question.position,
                Question.text,
                Question.answer_phase,
                func.count(Answer.id).label("n"),
                func.coalesce(func.bool_or(Answer.user_id == user_id), false()).label("mine"),
            )
            .outerjoin(Answer, Answer.question_id == Question.id)
            .where(Question.season_id == season.id)
            .group_by(Question.id)
            .order_by(Question.position)
        )
    ).all()
    view = SeasonView(
        id=season.id,
        title=season.title,
        theme=season.theme,
        object_type=season.object_type,
        visibility=season.visibility,
        reveal_at=season.reveal_at,
        created_at=season.created_at,
        invite_code=season.invite_code,
        questions=tuple(QuestionView(r.id, r.position, r.text, r.answer_phase) for r in rows),
        answer_count=sum(int(r.n) for r in rows),
    )
    return view, tuple(_QuestionTally(r.id, int(r.n), bool(r.mine)) for r in rows)


async def _participants(
    session: AsyncSession, season_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[_Participant, ...]:
    """시즌 참여자(답이 있는 계정). 각자 가장 이른 답의 (`created_at`, `id`) 순서, 지금 닉네임.

    게스트 답(`user_id`가 NULL)은 참여자가 아니다. 답이 있는 계정은 닉네임이 있다(계약).
    """
    first = (
        select(Answer.user_id, Answer.created_at, Answer.id)
        .join(Question, Question.id == Answer.question_id)
        .where(Question.season_id == season_id, Answer.user_id.is_not(None))
        .order_by(Answer.user_id, Answer.created_at, Answer.id)
        .ext(distinct_on(Answer.user_id))
        .subquery()
    )
    rows = (
        await session.execute(
            select(User.nickname, (first.c.user_id == user_id).label("is_me"))
            .join(first, first.c.user_id == User.id)
            .order_by(first.c.created_at, first.c.id)
        )
    ).all()
    return tuple(_Participant(r.nickname, bool(r.is_me)) for r in rows)


async def read_tree(
    session: AsyncSession, season: Season, user_id: uuid.UUID, now: datetime
) -> Tree:
    """트리 요약. 답 본문과 본문에서 나온 값은 어떤 SELECT에도 없다(공개 전후 같음).

    볼 수 있는 계정(주인 또는 참여자)이 아니면 참여자 닉네임을 읽지 않는다.
    """
    require_aware(now)
    is_owner = season.owner_user_id == user_id
    view, questions = await _tally(session, season, user_id)
    participant = any(q.has_mine for q in questions)
    if not (is_owner or participant):
        return Tree(view, is_owner, participant, None)
    people = await _participants(session, season.id, user_id)
    return Tree(view, is_owner, participant, _TreeSummary(questions, people))


async def list_answer_page(
    session: AsyncSession,
    season: Season,
    user_id: uuid.UUID,
    now: datetime,
    *,
    question_id: uuid.UUID | None,
    limit: int,
    after: tuple[datetime, uuid.UUID] | None,
) -> tuple[list[AnswerView], bool] | Refused:
    """답 목록 한 페이지와 뒤에 더 있는지. `created_at` 오름차순, 같으면 `id` 오름차순.

    - `question_id`가 이 시즌의 질문이 아니면 `invalid_question`(볼 수 있는 계정인지보다 먼저).
    - 볼 수 있는 계정이 아니면 답 행을 읽지 않고 빈 페이지다.
    - 공개 전에는 본문 열을 `CASE`로 감싸 보는 계정의 답 본문만 SELECT 결과에 나온다.
    - `after`는 정렬 순서의 위치다(계정·시즌·필터를 담지 않는다). 그 위치의 답이 지워졌어도 된다.
    - `season.reveal_at`은 이미 읽은 행의 값을 쓴다.
    """
    require_aware(now)
    question_ok: ColumnElement[bool] = (
        exists().where(Question.id == question_id, Question.season_id == season.id)
        if question_id is not None
        else true()
    )
    checked = (
        await session.execute(
            select(
                question_ok.label("question_ok"),
                _mine_in_season(season.id, user_id).label("participant"),
            )
        )
    ).one()
    if not checked.question_ok:
        return Refused("invalid_question")
    if not (season.owner_user_id == user_id or checked.participant):
        return [], False

    is_mine = func.coalesce(Answer.user_id == user_id, false())
    body: ColumnElement[Any] = (
        Answer.body.expression
        if now >= season.reveal_at
        else case((is_mine, Answer.body), else_=null())
    )
    stmt = (
        select(
            Answer.id,
            Answer.question_id,
            Answer.author_nickname,
            Answer.created_at,
            is_mine.label("is_mine"),
            body.label("body"),
        )
        .join(Question, Question.id == Answer.question_id)
        .where(Question.season_id == season.id)
    )
    if question_id is not None:
        stmt = stmt.where(Answer.question_id == question_id)
    if after is not None:
        at, after_id = after
        stmt = stmt.where(
            tuple_(Answer.created_at, Answer.id)
            > tuple_(literal(at, Answer.created_at.type), literal(after_id, Answer.id.type))
        )
    stmt = stmt.order_by(Answer.created_at, Answer.id).limit(limit + 1)
    rows = (await session.execute(stmt)).all()
    views = [
        AnswerView(
            id=r.id,
            question_id=r.question_id,
            author_nickname=r.author_nickname,
            created_at=r.created_at,
            body=r.body,
            is_mine=bool(r.is_mine),
        )
        for r in rows[:limit]
    ]
    return views, len(rows) > limit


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

    # 4. 닉네임. FOR SHARE: 이 트랜잭션이 끝날 때까지 닉네임이 바뀌지 않는다.
    nickname = await session.scalar(
        select(User.nickname).where(User.id == user_id).with_for_update(read=True)
    )

    # 잠근 뒤의 검사 값을 한 문장(스냅샷 하나)으로 읽는다. 이 문장은 잠금을 잡은 뒤 시작하므로
    # 앞서 같은 잠금을 잡았던 요청이 커밋한 답과 계정 삭제(시즌 삭제)가 모두 보인다(READ COMMITTED).
    # 판단은 계약 순서 그대로 아래에서 한다.
    question_id = parse_uuid(body.get("question_id"))
    in_season = _in_season(season.id)
    checked = (
        await session.execute(
            select(
                exists().where(Season.id == season.id).label("alive"),
                select(Question.answer_phase)
                .where(Question.id == question_id, Question.season_id == season.id)
                .scalar_subquery()
                .label("phase"),
                _mine_in_season(season.id, user_id).label("participant"),
                exists()
                .where(Answer.question_id == question_id, Answer.user_id == user_id)
                .label("answered"),
                select(func.count(Answer.id))
                .where(Answer.question_id.in_(in_season))
                .scalar_subquery()
                .label("n"),
            )
        )
    ).one()
    if not checked.alive:
        return Refused("not_found")
    if nickname is None:
        return Refused("nickname_required")

    # 5. 이 시즌의 질문인지. `question_id`가 UUID가 아니면 NULL과 비교해 `phase`가 NULL이다.
    phase: str | None = checked.phase if question_id is not None else None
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
    if phase == AFTER_REVEAL and season.owner_user_id != user_id and not checked.participant:
        return Refused("not_participant")

    # 9, 10.
    if checked.answered:
        return Refused("already_answered")
    if int(checked.n) >= SEASON_ANSWER_LIMIT:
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
