"""Alembic 환경. 접속 문자열은 `DATABASE_URL` 환경 변수에서만 읽는다 (async 엔진).

번호 암호화 키 같은 다른 설정은 마이그레이션에 필요 없으므로 읽지 않는다.
"""

from __future__ import annotations

import asyncio
import os
from logging.config import fileConfig

from alembic import command, context
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.db import models  # noqa: F401 - 모델을 metadata에 등록
from app.db.base import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def _database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL 환경 변수가 필요합니다.")
    return url


def run_migrations_offline() -> None:
    context.configure(
        url=_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def _commit_each_revision() -> bool:
    """`alembic upgrade`이면 리비전마다 트랜잭션을 나눈다(#737, db-reviewer).

    한 트랜잭션으로 여러 리비전을 올리면 앞 리비전이 잡은 잠금(예: 0022의 `questions`·`users`)을
    쥔 채 뒤 리비전의 잠금(0023의 `seasons`)을 기다린다. 앱은 시즌 행을 쥔 채 `questions`를 기다리므로
    교착이 난다. 나누면 한 번에 잠금 하나만 쥔다. 실패하면 앞 리비전까지 남고, 다시 실행하면 이어 간다.
    내리기는 나누지 않는다: 내리기 실패는 아무것도 바꾸지 않아야 한다(0007·0016·0022·0023).

    명령은 `config.cmd_opts.cmd[0]`(명령줄과 `tests/acceptance/support.py`가 같이 채운다)가
    `alembic.command.upgrade`인지로 본다. `cmd_opts`가 없는 호출(`command.upgrade()`를 직접 부름)은
    명령을 알 수 없어 한 트랜잭션이다(기존 동작).
    """
    opts = config.cmd_opts
    return (
        opts is not None
        and getattr(opts, "cmd", None) is not None
        and (opts.cmd[0] is command.upgrade)
    )


def _run_sync(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
        transaction_per_migration=_commit_each_revision(),
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = create_async_engine(_database_url(), poolclass=NullPool)
    try:
        async with engine.connect() as connection:
            await connection.run_sync(_run_sync)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
