"""정리 예약 작업 계약(`docs/architecture/contracts/cleanup-job.md`, #284) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
구현 내부를 가정하지 않는다. 계약에 이름이 나온 것(`app.jobs.cleanup.run_cleanup`,
`CleanupRunResult`, `app.db.session`)과 표 `auth_sessions`·`otps`의 열
(`docs/architecture/overview.md` 데이터 모델), DB 카탈로그만 쓴다.

- `app.jobs.cleanup`은 구현 전에는 없으므로 mypy가 import 단계에서 막지 않도록 `importlib`로
  가져온다.
- 행은 SQL로 직접 넣고 읽는다(계약 밖에서 넣은 행). 모델 속성 이름을 가정하지 않는다.
"""

from __future__ import annotations

import asyncio
import importlib
import secrets
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import text

__all__ = [
    "CLEAN_T0",
    "DAY",
    "OTP_KEEP",
    "SESSION_KEEP",
    "US",
    "CleanupWorld",
    "DeleteProbe",
    "cleanup_module",
    "delete_probe",
    "fixed_clock",
    "other_tables",
    "otp_rows",
    "run_cleanup_blocking",
    "seed_otp",
    "seed_phone_state",
    "seed_session",
    "session_rows",
]

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
# 계약 "용어": 지울 세션 `expires_at <= now - 1일`, 지울 인증번호 `issued_at <= now - 2일`.
SESSION_KEEP = timedelta(days=1)
OTP_KEEP = timedelta(days=2)
# 작업 테스트의 기준 시각. 실제 시스템 시각(2026)과 멀리 떨어뜨리고, 마이크로초를 0이 아닌 값으로
# 둔다(초 단위로 자르는 구현이 경계에서 드러나게).
CLEAN_T0 = datetime(2031, 7, 1, 9, 30, 0, 123457, tzinfo=UTC)


def fixed_clock(at: datetime) -> Callable[[], datetime]:
    """늘 `at`을 돌려주는 시계."""

    def clock() -> datetime:
        return at

    return clock


def cleanup_module() -> Any:
    """`app.jobs.cleanup` 모듈(계약 이름)."""
    return importlib.import_module("app.jobs.cleanup")


# ---------------------------------------------------------------- 계약 밖에서 행 넣기


async def seed_session(
    engine: Any,
    user_id: uuid.UUID,
    expires_at: datetime,
    *,
    created_at: datetime | None = None,
) -> uuid.UUID:
    """`auth_sessions` 행 하나. 토큰 해시는 무작위 32바이트."""
    sid = uuid.uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO auth_sessions (id, user_id, token_hash, created_at, expires_at) "
                "VALUES (:id, :u, :t, :c, :e)"
            ),
            {
                "id": sid,
                "u": user_id,
                "t": secrets.token_bytes(32),
                "c": created_at if created_at is not None else expires_at - timedelta(days=30),
                "e": expires_at,
            },
        )
    return sid


async def seed_otp(
    engine: Any,
    issued_at: datetime,
    *,
    phone_hash: str | None = None,
    purpose: str = "login",
    used_at: datetime | None = None,
    wrong_attempts: int = 0,
) -> int:
    """`otps` 행 하나. 돌려주는 것은 `id`."""
    async with engine.begin() as conn:
        row = (
            await conn.execute(
                text(
                    "INSERT INTO otps (phone_hash, code_tag, issued_at, wrong_attempts, used_at, "
                    "purpose) VALUES (:p, :c, :i, :w, :u, :pu) RETURNING id"
                ),
                {
                    "p": phone_hash if phone_hash is not None else "ph-" + secrets.token_hex(16),
                    "c": secrets.token_bytes(37),
                    "i": issued_at,
                    "w": wrong_attempts,
                    "u": used_at,
                    "pu": purpose,
                },
            )
        ).one()
    otp_id: int = row[0]
    return otp_id


async def seed_phone_state(
    engine: Any, phone_hash: str, failures: int, locked_until: datetime | None
) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO auth_phone_states (phone_hash, consecutive_failures, locked_until) "
                "VALUES (:p, :f, :l)"
            ),
            {"p": phone_hash, "f": failures, "l": locked_until},
        )


# ---------------------------------------------------------------- 읽기


async def session_rows(engine: Any) -> dict[uuid.UUID, str]:
    """`auth_sessions`의 모든 행: id → 모든 열(`to_jsonb` 텍스트)."""
    async with engine.connect() as conn:
        rows = await conn.execute(text("SELECT id, to_jsonb(t)::text FROM auth_sessions AS t"))
        return {r[0]: r[1] for r in rows}


async def otp_rows(engine: Any) -> dict[int, str]:
    """`otps`의 모든 행: id → 모든 열(`to_jsonb` 텍스트)."""
    async with engine.connect() as conn:
        rows = await conn.execute(text("SELECT id, to_jsonb(t)::text FROM otps AS t"))
        return {r[0]: r[1] for r in rows}


async def other_tables(engine: Any) -> dict[str, list[str]]:
    """`auth_sessions`·`otps`를 뺀 `public`의 모든 표의 모든 행(정렬한 JSON 텍스트)."""
    preparer = engine.sync_engine.dialect.identifier_preparer
    out: dict[str, list[str]] = {}
    async with engine.connect() as conn:
        tables = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                        "AND tablename NOT IN ('alembic_version', 'auth_sessions', 'otps')"
                    )
                )
            ).scalars()
        )
        for table in tables:
            q = preparer.quote(table)
            sql = f"SELECT to_jsonb(t)::text FROM {q} AS t"  # noqa: S608
            out[table] = sorted((await conn.execute(text(sql))).scalars())
    return out


# ---------------------------------------------------------------- 작업 실행


def run_cleanup_blocking(
    url: str,
    clock: Callable[[], datetime],
    *,
    batch_size: int | None = None,
    delay: float = 0.0,
) -> Any:
    """자기 엔진·이벤트 루프로 `run_cleanup`을 한 번 돌린다(다른 스레드에서 부를 때).

    결과(`CleanupRunResult`)를 돌려주고 예외는 그대로 올린다.
    """
    from app.db.session import create_engine, create_sessionmaker

    mod = cleanup_module()

    async def go() -> Any:
        if delay:
            await asyncio.sleep(delay)
        eng = create_engine(url)
        try:
            sm = create_sessionmaker(eng)
            if batch_size is None:
                return await mod.run_cleanup(sm, clock)
            return await mod.run_cleanup(sm, clock, batch_size=batch_size)
        finally:
            await eng.dispose()

    return asyncio.run(go())


# ---------------------------------------------------------------- 지우기 관찰·실패 주입


@dataclass
class DeleteProbe:
    """`delete_probe`가 남긴 기록을 읽는다."""

    engine: Any

    async def deletes(self) -> list[tuple[int, str, int]]:
        """커밋된 삭제 `(순번, 표 이름, 트랜잭션 id)`, 순번 순."""
        async with self.engine.connect() as conn:
            rows = await conn.execute(
                text("SELECT n, tbl, tx FROM cleanup_probe.deletes ORDER BY n")
            )
            return [(r[0], r[1], r[2]) for r in rows]

    async def failed_at(self) -> int | None:
        """실패시킨 삭제의 순번(실패가 없었으면 `None`). 시퀀스라 롤백돼도 남는다."""
        async with self.engine.connect() as conn:
            row = (
                await conn.execute(text("SELECT last_value, is_called FROM cleanup_probe.fail_at"))
            ).one()
            return int(row[0]) if row[1] else None


@asynccontextmanager
async def delete_probe(
    engine: Any, *, fail_table: str | None = None, fail_id: object = None
) -> AsyncIterator[DeleteProbe]:
    """`auth_sessions`·`otps`의 행 삭제마다 순번·표·트랜잭션 id를 `cleanup_probe` 스키마에 남긴다.

    `fail_table`과 `fail_id`를 주면 그 행의 삭제는 DB 오류가 된다(계약 "실패"). 실패한 삭제의 순번은
    롤백되지 않는 시퀀스 `fail_at`에 남는다. 끝나면 스키마를 지운다(트리거도 함께 지워진다).
    """
    fail_cond = "FALSE"
    if fail_table is not None:
        assert fail_table in ("auth_sessions", "otps")
        fail_cond = f"TG_TABLE_NAME = '{fail_table}' AND OLD.id::text = '{fail_id!s}'"
    statements = [
        "DROP SCHEMA IF EXISTS cleanup_probe CASCADE",
        "CREATE SCHEMA cleanup_probe",
        "CREATE SEQUENCE cleanup_probe.seq",
        "CREATE SEQUENCE cleanup_probe.fail_at",
        "CREATE TABLE cleanup_probe.deletes (n bigint PRIMARY KEY, tbl text NOT NULL, "
        "tx bigint NOT NULL)",
        "CREATE FUNCTION cleanup_probe.on_delete() RETURNS trigger LANGUAGE plpgsql AS $$ "  # noqa: S608
        "DECLARE k bigint; BEGIN "
        "k := nextval('cleanup_probe.seq'); "
        f"IF {fail_cond} THEN "
        "PERFORM setval('cleanup_probe.fail_at', k); "
        "RAISE EXCEPTION 'cleanup test failure'; END IF; "
        "INSERT INTO cleanup_probe.deletes (n, tbl, tx) "
        "VALUES (k, TG_TABLE_NAME, txid_current()); "
        "RETURN OLD; END $$",
        "CREATE TRIGGER cleanup_probe_s BEFORE DELETE ON auth_sessions "
        "FOR EACH ROW EXECUTE FUNCTION cleanup_probe.on_delete()",
        "CREATE TRIGGER cleanup_probe_o BEFORE DELETE ON otps "
        "FOR EACH ROW EXECUTE FUNCTION cleanup_probe.on_delete()",
    ]
    async with engine.begin() as conn:
        for s in statements:
            await conn.execute(text(s))
    try:
        yield DeleteProbe(engine)
    finally:
        async with engine.begin() as conn:
            await conn.execute(text("DROP SCHEMA IF EXISTS cleanup_probe CASCADE"))


# ---------------------------------------------------------------- 기대 결과


@dataclass
class CleanupWorld:
    """테스트가 넣은 세션·인증번호. 지울 행을 계약 정의로 계산한다."""

    sessions: dict[uuid.UUID, datetime] = field(default_factory=dict)  # id → expires_at
    otps: dict[int, datetime] = field(default_factory=dict)  # id → issued_at

    async def add_session(self, engine: Any, user_id: uuid.UUID, expires_at: datetime) -> uuid.UUID:
        sid = await seed_session(engine, user_id, expires_at)
        self.sessions[sid] = expires_at
        return sid

    async def add_otp(self, engine: Any, issued_at: datetime, **kw: Any) -> int:
        oid = await seed_otp(engine, issued_at, **kw)
        self.otps[oid] = issued_at
        return oid

    def due_sessions(self, now: datetime) -> set[uuid.UUID]:
        return {sid for sid, at in self.sessions.items() if at <= now - SESSION_KEEP}

    def due_otps(self, now: datetime) -> set[int]:
        return {oid for oid, at in self.otps.items() if at <= now - OTP_KEEP}
