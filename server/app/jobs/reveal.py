"""공개일 예약 작업: 얼굴 장식 명단 고정 (contracts/reveal-job.md, #173).

공개 이름(계약): `RevealRunResult`, `run_reveal`. 실행 진입점은 `python -m app.jobs.reveal`.

- 대상: `reveal_at <= now`이고 `roster_fixed_at IS NULL`인 시즌. 잠금 없이
  `(reveal_at, id)` 순서의 keyset으로 `batch_size`개씩 가져온다(부분 인덱스
  `ix_seasons_reveal_at_unfixed`). keyset이라 다음 실행으로 넘긴 시즌을 같은 실행에서 다시
  집지 않고 실행이 끝난다.
- 시즌마다 한 트랜잭션, 문장 넷(공개 전 참여자가 없으면 셋):
  a. 시즌 행 `FOR UPDATE`. 대기 상한 1.5초(앞뒤로 `SET LOCAL statement_timeout`).
     답 작성·수정·삭제(`FOR KEY SHARE`), 공개일·"누가" 바꾸기(`FOR UPDATE`)와 같은 잠금이다.
     잠근 뒤 다시 본다: 행이 없거나(시즌 삭제) 이미 고정됐거나 `reveal_at > now`면
     건너뛴다.
  b. 공개 전 참여자(보이는 답, #420)의 계정 행 `FOR KEY SHARE NOWAIT`(id 순서).
  c. 잠근 계정만 `ornament_rosters`에 넣는다(`min(created_at)`, `created_at < reveal_at`인
     보이는 답만, #420).
  d. `roster_fixed_at = now`.
- 교착(db-reviewer 12-07): c의 FK 검사가 시즌 행을 쥔 채 계정 행을 기다리면 계정 삭제
  (계정 행 `FOR UPDATE` → RETR → RETA → 시즌 행)와 고리가 생긴다. b를 NOWAIT로 먼저
  잡으므로 작업은 시즌 행을 쥔 채 기다리지 않는다. 고리가 생길 수 없고, 부딪히면 늘 작업이
  55P03으로 물러난다(계정 삭제는 503이 아니다). a는 아무것도 쥐지 않은 채 기다린다.
  a 뒤에는 이 시즌에 새 답이 커밋되지 않으므로(답 작성은 시즌 행 `FOR KEY SHARE` 아래에서
  판단) b와 c 사이에 참여자가 늘지 않는다. 잠근 계정은 지워지지 않아 c에 FK 위반이 없다.
- 다시 시도: 55P03·40P01·23503·40001(어느 문장이든)과 a의 57014(대기 상한)는 그 시즌을
  롤백한 **뒤** 잠깐 쉬고 다시 한다(모두 `_ATTEMPTS`번). 그래도 안 되면 NULL로 두고 다음
  실행으로 넘긴다(세지 않는다). 그 밖의 DB 오류는 그 시즌을 롤백하고 예외를 올린다.
- 작업끼리: a에서 줄 서고 뒤 작업은 고정된 것을 보고 건너뛴다. SKIP LOCKED는 쓰지 않는다
  (답 작성의 `FOR KEY SHARE`도 건너뛰어 어느 실행도 고정하지 않는 시즌이 생긴다).
- 답 본문 열(`answers.body`)은 어떤 문장에도 없다. 바꾸는 행은 `ornament_rosters`와
  `seasons.roster_fixed_at`뿐이다. 로그에는 개수와 SQLSTATE만 남긴다(계정·시즌 id 없음).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import sys
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Final

from sqlalchemy import (
    ARRAY,
    ColumnElement,
    Row,
    Select,
    Uuid,
    any_,
    bindparam,
    false,
    func,
    insert,
    literal,
    select,
    text,
    tuple_,
    update,
)
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import DatabaseSettings
from app.core.clock import Clock, require_aware
from app.db.models import Answer, OrnamentRoster, Question, Season, User
from app.db.session import create_engine, create_sessionmaker
from app.logs import configure_logging

_logger = logging.getLogger("app.jobs.reveal")

# 한 시즌의 잠금 대기 상한(계약 "시즌 잠금 대기 상한", db-reviewer 12-07). 다른 경로의
# `lock_timeout`(기본 3초)보다 짧아 작업 뒤에 줄 선 공개일 바꾸기·계정 삭제가 503이 되지 않는다.
_SEASON_LOCK_WAIT_MS: Final = 1500
# 한 시즌을 몇 번까지 해 보나(처음 포함). 대기 상한에 걸리면 3 x 1.5초 + 쉬는 시간.
_ATTEMPTS: Final = 3
_BACKOFF_SECONDS: Final = 0.05
# 다시 해 볼 SQLSTATE: 잠금 없음(NOWAIT·lock_timeout), 교착, FK 위반, 직렬화 실패.
_RETRYABLE: Final = frozenset({"55P03", "40P01", "23503", "40001"})
# a(시즌 행 잠금 대기)에서만 다시 해 볼 SQLSTATE: statement_timeout(대기 상한).
_RETRYABLE_WAITING: Final = frozenset({"57014"})


@dataclass(frozen=True)
class RevealRunResult:
    """한 실행의 결과. `seasons_fixed`: 이번 실행이 `roster_fixed_at`을 정한 시즌 수,
    `roster_rows`: 이번 실행이 넣은 `ornament_rosters` 행 수."""

    seasons_fixed: int
    roster_rows: int


@dataclass(frozen=True)
class _Outcome:
    fixed: bool
    rows: int = 0
    deferred: str | None = None  # 넘겼으면 마지막 SQLSTATE


def _sqlstate(exc: DBAPIError) -> str | None:
    code = getattr(exc.orig, "sqlstate", None)
    return code if isinstance(code, str) else None


def _due(
    now: datetime, after: tuple[datetime, uuid.UUID] | None, limit: int
) -> Select[uuid.UUID, datetime]:
    stmt = (
        select(Season.id, Season.reveal_at)
        .where(Season.reveal_at <= now, Season.roster_fixed_at.is_(None))
        .order_by(Season.reveal_at, Season.id)
        .limit(limit)
    )
    if after is not None:
        at, sid = after
        stmt = stmt.where(
            tuple_(Season.reveal_at, Season.id)
            > tuple_(literal(at, Season.reveal_at.type), literal(sid, Uuid))
        )
    return stmt


def _pre_reveal(season_id: uuid.UUID, reveal_at: datetime) -> tuple[ColumnElement[bool], ...]:
    """그 시즌의 공개 전 보이는 답(`created_at < reveal_at`, 나만 보는 답·보관·지운 질문의 답 아님,
    #420) 조건. `Question` 조인과 함께 쓴다. 명단 계정 문장과 `first_answered_at` 문장이 같이
    쓴다."""
    return (
        Question.season_id == season_id,
        Answer.created_at < reveal_at,
        Answer.is_private.is_(false()),
        Question.state == "visible",
    )


async def _lock_season(
    session: AsyncSession, season_id: uuid.UUID
) -> Row[datetime, datetime | None] | None:
    """a. 시즌 행 `FOR UPDATE`, 대기 상한 `_SEASON_LOCK_WAIT_MS`. 넘으면 57014."""
    await session.execute(text(f"SET LOCAL statement_timeout = {_SEASON_LOCK_WAIT_MS}"))
    season = (
        await session.execute(
            select(Season.reveal_at, Season.roster_fixed_at)
            .where(Season.id == season_id)
            .with_for_update()
        )
    ).first()
    await session.execute(text("SET LOCAL statement_timeout = DEFAULT"))
    return season


async def _write_roster(
    session: AsyncSession, season_id: uuid.UUID, reveal_at: datetime, now: datetime
) -> int:
    """b-d. 넣은 명단 행 수."""
    answered = (
        select(Answer.user_id)
        .join(Question, Question.id == Answer.question_id)
        .where(*_pre_reveal(season_id, reveal_at))
    )
    locked = list(
        (
            await session.scalars(
                select(User.id)
                .where(User.id == any_(func.array(answered.scalar_subquery())))
                .order_by(User.id)
                .with_for_update(read=True, key_share=True, nowait=True)
            )
        ).all()
    )
    rows = 0
    if locked:
        first = (
            select(literal(season_id, Uuid), Answer.user_id, func.min(Answer.created_at))
            .join(Question, Question.id == Answer.question_id)
            .where(
                *_pre_reveal(season_id, reveal_at),
                # 배열 파라미터 하나: 참여자 수와 상관없이 같은 문장(IN 목록은 수만큼 파라미터).
                Answer.user_id == any_(bindparam("locked", locked, type_=ARRAY(Uuid))),
            )
            .group_by(Answer.user_id)
        )
        inserted = await session.scalars(
            insert(OrnamentRoster)
            .from_select(["season_id", "user_id", "first_answered_at"], first)
            .returning(OrnamentRoster.user_id)
        )
        rows = len(inserted.all())
    await session.execute(
        update(Season)
        .where(Season.id == season_id)
        .values(roster_fixed_at=now)
        .execution_options(synchronize_session=False)
    )
    return rows


async def _fix_season(
    sessionmaker: async_sessionmaker[AsyncSession], season_id: uuid.UUID, now: datetime
) -> _Outcome:
    """한 시즌을 고정한다. 부딪히면 롤백한 뒤 쉬고 다시, `_ATTEMPTS`번 뒤에는 넘긴다."""
    last = "unknown"
    for attempt in range(_ATTEMPTS):
        waiting = True
        try:
            async with sessionmaker() as session, session.begin():
                season = await _lock_season(session, season_id)
                waiting = False
                if season is None or season.roster_fixed_at is not None or season.reveal_at > now:
                    return _Outcome(fixed=False)
                rows = await _write_roster(session, season_id, season.reveal_at, now)
            return _Outcome(fixed=True, rows=rows)
        except DBAPIError as exc:
            code = _sqlstate(exc)
            if code is None or not (code in _RETRYABLE or (waiting and code in _RETRYABLE_WAITING)):
                raise
            last = code
        # 트랜잭션은 위 `async with`를 나오며 롤백됐다. 잠금을 쥐지 않은 채 쉰다.
        if attempt + 1 < _ATTEMPTS:
            await asyncio.sleep(_BACKOFF_SECONDS * 2**attempt * (0.5 + random.random()))  # noqa: S311
    return _Outcome(fixed=False, deferred=last)


async def run_reveal(
    sessionmaker: async_sessionmaker[AsyncSession], clock: Clock, *, batch_size: int = 100
) -> RevealRunResult:
    """공개 시각이 지난 시즌마다 얼굴 장식 명단을 한 번 고정한다(계약 "`app.jobs.reveal`").

    `clock()`은 처음에 한 번 읽는다. naive거나 `batch_size < 1`이면 SQL 전에 `ValueError`.
    """
    if batch_size < 1:
        raise ValueError("batch_size must be at least 1")
    now = require_aware(clock())
    fixed = rows = 0
    deferred: dict[str, int] = {}
    after: tuple[datetime, uuid.UUID] | None = None
    while True:
        async with sessionmaker() as session:
            batch = (await session.execute(_due(now, after, batch_size))).all()
        if not batch:
            break
        for season_id, _ in batch:
            outcome = await _fix_season(sessionmaker, season_id, now)
            if outcome.fixed:
                fixed += 1
                rows += outcome.rows
            elif outcome.deferred is not None:
                deferred[outcome.deferred] = deferred.get(outcome.deferred, 0) + 1
        after = (batch[-1].reveal_at, batch[-1].id)
    if deferred:
        # 개수와 SQLSTATE만(시즌 id 없음). 다음 실행이 고정한다.
        _logger.warning(
            "reveal: %d seasons deferred to the next run (%s)",
            sum(deferred.values()),
            ", ".join(f"{code}={n}" for code, n in sorted(deferred.items())),
        )
    return RevealRunResult(seasons_fixed=fixed, roster_rows=rows)


# ---------------------------------------------------------------- python -m app.jobs.reveal


async def _run_once(url: str) -> RevealRunResult:
    engine = create_engine(url, DatabaseSettings())
    try:
        return await run_reveal(create_sessionmaker(engine), lambda: datetime.now(UTC))
    finally:
        await engine.dispose()


def _main() -> int:
    """종료 코드. 성공이면 표준 출력 마지막 줄에 결과 JSON. 실패는 예외 종류만 로그에 남긴다."""
    configure_logging()
    url = os.environ.get("DATABASE_URL")
    if not url:
        _logger.error("reveal job failed: DATABASE_URL is not set")
        return 1
    try:
        result = asyncio.run(_run_once(url))
    except Exception as exc:  # 접속 문자열이 들어갈 수 있는 메시지·스택은 남기지 않는다
        _logger.error("reveal job failed: %s", type(exc).__name__)
        return 1
    line = {
        "job": "reveal",
        "seasons_fixed": result.seasons_fixed,
        "roster_rows": result.roster_rows,
    }
    sys.stdout.write(json.dumps(line) + "\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(_main())
