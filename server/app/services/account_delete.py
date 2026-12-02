"""계정 삭제 (docs/architecture/contracts/accounts-delete.md).

- 미리 보기(`preview`), 삭제용 인증번호(`request_delete_otp`), 삭제(`delete_account`).
- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. 커밋은 호출자가 한다.
- 삭제는 한 트랜잭션이다: 인증번호 확인(`app.services.auth.check_code`, 목적 `account_delete`)과
  삭제 1-6. 어느 문장이든 실패하면 호출자가 롤백하므로 인증번호도 쓰이지 않은 채로 남는다.
- 잠금 순서(교착을 피하려고 모든 경로가 같은 순서로 잡는다):
  1. 계정 행 `FOR UPDATE` — 호출자(`app.api.common.logged_in`, `account_lock="exclusive"`).
     같은 계정의 다른 로그인 요청은 계정 행을 `FOR KEY SHARE` 이상으로 잡으므로 서로 기다린다.
     같은 번호의 로그인 확인(`app.services.auth.verify_otp`)도 번호 잠금 전에 그 계정 행을
     `FOR KEY SHARE`로 잡으므로 삭제와 교착하지 않고 기다린다(#39).
  2. 번호 advisory lock(`app.services.auth`, "RETR") — 인증번호 요청·확인과 줄 선다.
  3. 내가 주인인 시즌마다 답 advisory lock(`app.services.answering`, "RETA"), 키 오름차순.
     남이 그 시즌에 답을 쓰는 것과 줄 선다. 그 뒤에 "지울 시즌"·"남길 시즌"을 판단한다.
  4. 데이터 행(DELETE/UPDATE).
- 쿼리에는 계정 id, 시즌 id, `phone_hash`, `code_tag`만 넘긴다. 답 본문 열은 읽지 않는다.
  번호 원문은 `phone_enc`를 메모리에서 풀어 MAC 계산과 문자 발송에만 쓴다.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Exists, SQLColumnExpression, delete, exists, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    OTP_PURPOSE_ACCOUNT_DELETE,
    Answer,
    AuthPhoneState,
    AuthSession,
    Otp,
    Question,
    Season,
    User,
)
from app.security.keys import PhoneCrypto
from app.services import answering
from app.services.auth import (
    Accepted,
    Issued,
    Limited,
    Rejected,
    check_code,
    request_otp,
    require_aware,
)


@dataclass(frozen=True)
class SeasonItem:
    id: uuid.UUID
    title: str
    created_at: datetime


@dataclass(frozen=True)
class Preview:
    answer_count: int
    seasons_to_delete: tuple[SeasonItem, ...]
    seasons_to_keep: tuple[SeasonItem, ...]


@dataclass(frozen=True)
class NoPhone:
    """계정에 번호가 없다(예정: 카카오 계정). 이 계약은 번호 계정만 다룬다."""


@dataclass(frozen=True)
class Deleted:
    """삭제 1-6을 마쳤다. 커밋은 호출자가 한다."""


def newest_first(items: Sequence[SeasonItem]) -> tuple[SeasonItem, ...]:
    """`created_at` 내림차순, 같으면 `id` 문자열 오름차순."""
    by_id = sorted(items, key=lambda s: str(s.id))
    return tuple(sorted(by_id, key=lambda s: s.created_at, reverse=True))


def _others_answer_in(season_id: SQLColumnExpression[uuid.UUID], user_id: uuid.UUID) -> Exists:
    """시즌에 남의 답(다른 계정 또는 `user_id`가 NULL)이 있는지. 답 본문 열은 읽지 않는다."""
    return exists().where(
        Answer.question_id == Question.id,
        Question.season_id == season_id,
        or_(Answer.user_id.is_(None), Answer.user_id != user_id),
    )


async def _classify(
    session: AsyncSession, user_id: uuid.UUID
) -> tuple[list[SeasonItem], list[SeasonItem]]:
    """(지울 시즌, 남길 시즌). 이 문장을 실행한 시점의 DB 상태로 판단한다."""
    others = _others_answer_in(Season.id, user_id)
    rows = (
        await session.execute(
            select(Season.id, Season.title, Season.created_at, others.label("kept")).where(
                Season.owner_user_id == user_id
            )
        )
    ).all()
    to_delete = [SeasonItem(r.id, r.title, r.created_at) for r in rows if not r.kept]
    to_keep = [SeasonItem(r.id, r.title, r.created_at) for r in rows if r.kept]
    return to_delete, to_keep


async def preview(session: AsyncSession, user_id: uuid.UUID) -> Preview:
    count = await session.scalar(select(func.count(Answer.id)).where(Answer.user_id == user_id))
    to_delete, to_keep = await _classify(session, user_id)
    return Preview(int(count or 0), newest_first(to_delete), newest_first(to_keep))


async def _account_phone(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID
) -> str | None:
    """계정 번호(E.164). 번호 없는 계정이면 None. 원문은 반환값으로만 쓰고 저장·기록하지 않는다."""
    phone_enc = await session.scalar(select(User.phone_enc).where(User.id == user_id))
    if phone_enc is None:
        return None
    return crypto.decrypt(phone_enc, user_id)


@dataclass(frozen=True)
class DeleteCodeIssued:
    """수락된 삭제용 인증번호 요청. `e164`·`code`는 문자 발송에만 쓴다."""

    e164: str
    code: str


async def request_delete_otp(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID, now: datetime
) -> DeleteCodeIssued | Limited | NoPhone:
    require_aware(now)
    e164 = await _account_phone(session, crypto, user_id)
    if e164 is None:
        return NoPhone()
    issued = await request_otp(session, crypto, e164, now, OTP_PURPOSE_ACCOUNT_DELETE)
    if isinstance(issued, Issued):
        return DeleteCodeIssued(e164, issued.code)
    return issued


async def _lock_seasons(session: AsyncSession, user_id: uuid.UUID) -> None:
    """내가 주인인 시즌들의 답 잠금을 키 오름차순으로 잡는다(같은 키는 한 번)."""
    season_ids = (
        await session.scalars(select(Season.id).where(Season.owner_user_id == user_id))
    ).all()
    for key in sorted({answering.season_lock_key(sid) for sid in season_ids}):
        await answering.lock_season_key(session, key)


async def delete_account(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID, code: str, now: datetime
) -> Deleted | Limited | Rejected | NoPhone:
    """`code`는 이미 ASCII 숫자 6자리로 검사된 값이다. 계정 행은 호출자가 `FOR UPDATE`로 잠갔다."""
    require_aware(now)
    e164 = await _account_phone(session, crypto, user_id)
    if e164 is None:
        return NoPhone()
    checked = await check_code(session, crypto, e164, code, now, OTP_PURPOSE_ACCOUNT_DELETE)
    if not isinstance(checked, Accepted):
        return checked
    phone_hash = checked.phone_hash

    # 계정 행을 잠갔으니 새 시즌은 생기지 않는다. 남이 답을 쓰는 것과는 시즌 잠금으로 줄 선다.
    await _lock_seasons(session, user_id)
    to_delete, to_keep = await _classify(session, user_id)

    # 1. 내 답
    await session.execute(
        delete(Answer).where(Answer.user_id == user_id).execution_options(synchronize_session=False)
    )
    # 2. 지울 시즌(질문·답은 FK ON DELETE CASCADE)
    if to_delete:
        await session.execute(
            delete(Season)
            .where(Season.id.in_([s.id for s in to_delete]))
            .execution_options(synchronize_session=False)
        )
    # 3. 남길 시즌은 주인만 비운다
    if to_keep:
        await session.execute(
            update(Season)
            .where(Season.id.in_([s.id for s in to_keep]))
            .values(owner_user_id=None)
            .execution_options(synchronize_session=False)
        )
    # 4. 세션(다른 기기 포함)
    await session.execute(
        delete(AuthSession)
        .where(AuthSession.user_id == user_id)
        .execution_options(synchronize_session=False)
    )
    # 5. 이 번호의 인증번호와 번호 상태
    await session.execute(
        delete(Otp).where(Otp.phone_hash == phone_hash).execution_options(synchronize_session=False)
    )
    await session.execute(
        delete(AuthPhoneState)
        .where(AuthPhoneState.phone_hash == phone_hash)
        .execution_options(synchronize_session=False)
    )
    # 6. 계정 행
    await session.execute(
        delete(User).where(User.id == user_id).execution_options(synchronize_session=False)
    )
    return Deleted()
