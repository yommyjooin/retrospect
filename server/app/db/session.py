"""DB 엔진과 세션 공장 (`server-foundation.md` "`app.db`", #45).

- 풀 크기·추가 연결·빈 연결 대기는 `DatabaseSettings`에서 온다.
- `lock_timeout`·`statement_timeout`은 asyncpg `server_settings`(연결 시작 메시지)로 건다. 그래서
  넘침 연결, 다시 연 연결을 포함해 이 엔진이 여는 모든 연결이 같은 값을 갖고, 연결을 열 때 SET
  왕복이 따로 없다. PgBouncer transaction 모드처럼 연결 시작 설정이 서버 연결까지 가지 않는 환경을
  쓰게 되면 DB 역할(`ALTER ROLE ... SET`)이나 트랜잭션마다 `SET LOCAL`로 바꿔야 한다.
"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import DatabaseSettings


def create_engine(url: str, settings: DatabaseSettings | None = None) -> AsyncEngine:
    # None이면 기본값만 쓴다. model_construct는 __init__을 거치지 않아 환경 변수를 읽지 않는다.
    s = settings if settings is not None else DatabaseSettings.model_construct()
    # 연결은 첫 사용 시점에 맺는다. 여기서는 DB에 접속하지 않는다.
    return create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=s.pool_size,
        max_overflow=s.max_overflow,
        pool_timeout=s.pool_timeout_ms / 1000,
        connect_args={
            "server_settings": {
                "lock_timeout": f"{s.lock_timeout_ms}ms",
                "statement_timeout": f"{s.statement_timeout_ms}ms",
            }
        },
    )


def create_sessionmaker(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)
