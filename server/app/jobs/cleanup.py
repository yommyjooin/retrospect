"""정리 예약 작업: 만료된 세션·지난 인증번호 행 지우기 (contracts/cleanup-job.md, #284).

공개 이름(계약): `CleanupRunResult`, `run_cleanup`. 실행 진입점은 `python -m app.jobs.cleanup`.

- 지울 세션: `expires_at <= now - 1일`. 지울 인증번호: `issued_at <= now - 2일`.
- 표마다 `batch_size`개씩, 한 배치 = 한 트랜잭션 = 문장 셋(`SET LOCAL` 둘 + DELETE 하나).
  `DELETE ... WHERE id IN (SELECT id ... LIMIT n FOR UPDATE SKIP LOCKED)`라 남이 쥔 행은
  기다리지 않고 건너뛴다(다음 실행이 지운다). 배치가 `batch_size`보다 적게 지우면 그 표는 끝.
- 대기 상한(db-reviewer 12-12): `statement_timeout` 1.5초, DELETE 바로 뒤 커밋(그 사이에 다른
  await 없음). 작업이 쥔 행을 기다리는 API가 `lock_timeout`(3초) 안에 끝난다. `lock_timeout`은
  표 수준 잠금(배포 중 마이그레이션 등) 뒤에 줄 서지 않고 작업이 먼저 물러나기 위한 것이다.
- ORDER BY를 쓰지 않는다(정렬하면 PK 전체 훑기가 되어 순차 탐색보다 느리다).
- 실패하면 그 배치를 롤백하고 예외를 올린다. 이후 단계(다른 표)는 하지 않는다. 재시도 없음.
- 읽는 열은 `id`뿐이다. 번호·토큰 열은 어떤 문장에도 없다. 로그에는 개수만 남긴다.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Final

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import DatabaseSettings
from app.core.clock import Clock, require_aware
from app.db.models import AuthSession, Otp
from app.db.session import create_engine, create_sessionmaker
from app.logs import configure_logging

_logger = logging.getLogger("app.jobs.cleanup")

_SESSION_GRACE: Final = timedelta(days=1)
_OTP_RETENTION: Final = timedelta(days=2)
_LOCK_TIMEOUT_MS: Final = 1000
_STATEMENT_TIMEOUT_MS: Final = 1500


@dataclass(frozen=True)
class CleanupRunResult:
    """한 실행의 결과. `sessions_deleted`: 지운 `auth_sessions` 행 수,
    `otps_deleted`: 지운 `otps` 행 수."""

    sessions_deleted: int
    otps_deleted: int


async def _delete_sessions_batch(session: AsyncSession, cutoff: datetime, batch_size: int) -> int:
    due = (
        select(AuthSession.id)
        .where(AuthSession.expires_at <= cutoff)
        .limit(batch_size)
        .with_for_update(skip_locked=True)
    )
    result = await session.execute(
        delete(AuthSession).where(AuthSession.id.in_(due)).returning(AuthSession.id)
    )
    return len(result.all())


async def _delete_otps_batch(session: AsyncSession, cutoff: datetime, batch_size: int) -> int:
    due = (
        select(Otp.id)
        .where(Otp.issued_at <= cutoff)
        .limit(batch_size)
        .with_for_update(skip_locked=True)
    )
    result = await session.execute(delete(Otp).where(Otp.id.in_(due)).returning(Otp.id))
    return len(result.all())


async def _delete_all(
    sessionmaker: async_sessionmaker[AsyncSession], table: str, cutoff: datetime, batch_size: int
) -> int:
    """한 표를 배치로 지운다. 배치마다 새 트랜잭션. 남이 쥔 행이 있으면 덜 나와 끝난다."""
    delete_batch = _delete_sessions_batch if table == "sessions" else _delete_otps_batch
    total = 0
    while True:
        async with sessionmaker() as session, session.begin():
            await session.execute(text(f"SET LOCAL lock_timeout = {_LOCK_TIMEOUT_MS}"))
            await session.execute(text(f"SET LOCAL statement_timeout = {_STATEMENT_TIMEOUT_MS}"))
            # DELETE 뒤 COMMIT까지 다른 await 없음(행을 쥐는 시간).
            count = await delete_batch(session, cutoff, batch_size)
        total += count
        if count < batch_size:
            return total


async def run_cleanup(
    sessionmaker: async_sessionmaker[AsyncSession], clock: Clock, *, batch_size: int = 1000
) -> CleanupRunResult:
    """보관 기간이 지난 세션과 인증번호를 지운다(계약 "`app.jobs.cleanup`").

    `clock()`은 처음에 한 번 읽는다. naive거나 `batch_size`가 1 이상의 int가 아니면 SQL 전에
    `ValueError`.
    """
    if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size < 1:
        raise ValueError("batch_size must be an int of at least 1")
    now = require_aware(clock())
    sessions = await _delete_all(sessionmaker, "sessions", now - _SESSION_GRACE, batch_size)
    otps = await _delete_all(sessionmaker, "otps", now - _OTP_RETENTION, batch_size)
    return CleanupRunResult(sessions_deleted=sessions, otps_deleted=otps)


# ---------------------------------------------------------------- python -m app.jobs.cleanup


async def _run_once(url: str) -> CleanupRunResult:
    engine = create_engine(url, DatabaseSettings())
    try:
        return await run_cleanup(create_sessionmaker(engine), lambda: datetime.now(UTC))
    finally:
        await engine.dispose()


def _main() -> int:
    """종료 코드. 성공이면 표준 출력 마지막 줄에 결과 JSON. 실패는 예외 종류만 로그에 남긴다."""
    configure_logging()
    url = os.environ.get("DATABASE_URL")
    if not url:
        _logger.error("cleanup job failed: DATABASE_URL is not set")
        return 1
    try:
        result = asyncio.run(_run_once(url))
    except Exception as exc:  # 접속 문자열이 들어갈 수 있는 메시지·스택은 남기지 않는다
        _logger.error("cleanup job failed: %s", type(exc).__name__)
        return 1
    line = {
        "job": "cleanup",
        "sessions_deleted": result.sessions_deleted,
        "otps_deleted": result.otps_deleted,
    }
    sys.stdout.write(json.dumps(line) + "\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(_main())
