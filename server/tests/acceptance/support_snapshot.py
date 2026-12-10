"""테스트 세계를 파일(모듈)마다 한 번 만들고, 테스트마다 그 상태로 되돌린다(#153).

세계(사람·시즌·답)는 지금처럼 공개 API로 만든다. 바뀌는 것은 횟수뿐이다. 테스트마다가 아니라
모듈마다 한 번 만들고, 만든 직후의 `public` 테이블 행을 같은 DB의 사진 스키마(`snap_...`)에
복사해 둔다. 테스트마다 트랜잭션 하나로 `TRUNCATE ... RESTART IDENTITY` → `INSERT ... SELECT`
(FK 순서) → `setval`로 되돌린다. 되돌린 직후 모든 행과 시퀀스 값의 지문(md5)이 사진과 같은지
검사한다(다르면 setup 오류).

되돌리기는 기존 `truncate_public_tables`와 같은 데이터 수준이다. 테이블·열·FK·시퀀스는 앱 모델이
아니라 DB 카탈로그로 찾는다. identity 열은 `OVERRIDING SYSTEM VALUE`로 값을 그대로 넣는다.
생성 열(`icon_key` 등)은 열 목록에서 빼서 DB가 다시 계산하게 한다. 시퀀스는 사진 때 값으로,
불린 적 없으면 `start_value`로 맞춘다.

새로 만든 세계와 되돌린 세계가 같은 이유: 제한·인증번호·세션 상태는 모두 DB에 있다
(`contracts/auth.md` "앱마다 상태를 메모리에 두지 않는다"). 테스트 쪽 상태도 함께 맞춘다.

- `FakeClock`: 만든 직후 시각으로 `set`.
- `RecordingSender`: 만들 때 보낸 문자를 테스트의 `sender`에 복사(같은 sender로 만들던 때와 같게).
- `Auth.history`(받은 응답 목록)는 되돌리지 않는다. 사진 모드에서는 세계를 만들 때 받은 응답이
  테스트 api의 `history`에 없다. 대상 파일에서 `history`로 누출 검사를 하려면 새로 만들기 모드를
  쓰거나, 테스트 안에서 받은 응답만 보도록 쓴다.
- 세계 객체: 테스트마다 `copy.deepcopy`. 만들 때 쓴 api·`Factory`·시계·sender를 가리키는 참조는
  그 테스트의 것으로 바꾼다. 엔진은 복사하지 않는다.

**쓰는 법** (`test_answers_list.py`의 `tw`):

    @pytest.fixture(scope="module")
    async def tw_saved(engine, sessionmaker) -> AsyncIterator[SavedWorld[AnswerWorld]]:
        build = lambda kit: build_world(kit.api, kit.make)
        async with save_world(engine, sessionmaker, AnswerApi, build) as saved:
            yield saved

    @pytest.fixture
    async def tw(tw_saved, aapi, make, engine, clock, sender) -> AnswerWorld:
        return await tw_saved.load(WorldKit(aapi, make, engine, clock, sender))

함수 픽스처는 `make`(= `db`)와 api 픽스처(= `auth_db`)에 의존해야 한다. 그래야 테이블을 비우는
두 픽스처가 언제나 되돌리기보다 먼저 돈다(뒤에 돌면 세계가 지워진다. 지문 검사는 되돌린 직후만
본다).

**테스트마다 새로 만들기**: 환경 변수 `RETROSPECT_WORLD_FRESH=1`이면 사진을 쓰지 않고 예전처럼
테스트마다 그 테스트의 api로 세계를 새로 만든다. 섞임이 의심될 때 두 방식의 결과를 비교한다.

    RETROSPECT_WORLD_FRESH=1 uv run pytest tests/acceptance/test_answers_list.py
"""

from __future__ import annotations

import copy
import itertools
import os
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from tests.acceptance.support import Factory, FakeClock, RecordingSender, create_auth_app

__all__ = [
    "FRESH_ENV",
    "SNAPSHOT_PREFIX",
    "DbSnapshot",
    "SavedWorld",
    "WorldKit",
    "drop_leftover_snapshots",
    "fresh_mode",
    "restore_snapshot",
    "save_world",
    "take_snapshot",
]

FRESH_ENV = "RETROSPECT_WORLD_FRESH"
SNAPSHOT_PREFIX = "snap_"

_TABLES = (
    "SELECT tablename::text FROM pg_tables "
    "WHERE schemaname = 'public' AND tablename <> 'alembic_version' ORDER BY tablename"
)
_COLUMNS = """
SELECT c.relname::text, a.attname::text, a.attidentity = 'a', a.attgenerated <> ''
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.relname, a.attnum
"""
_FKS = """
SELECT child.relname::text, parent.relname::text
FROM pg_constraint k
JOIN pg_class child ON child.oid = k.conrelid
JOIN pg_class parent ON parent.oid = k.confrelid
JOIN pg_namespace n ON n.oid = child.relnamespace
WHERE k.contype = 'f' AND n.nspname = 'public'
"""
_SEQUENCES = (
    "SELECT sequencename::text, start_value, last_value FROM pg_sequences "
    "WHERE schemaname = 'public' ORDER BY sequencename"
)
_SEQUENCE_STATE = (
    "SELECT coalesce(string_agg(sequencename || '=' || coalesce(last_value::text, '-'), ','"
    " ORDER BY sequencename), '') FROM pg_sequences WHERE schemaname = 'public'"
)

_names = itertools.count(1)


def fresh_mode() -> bool:
    """`RETROSPECT_WORLD_FRESH`가 비어 있지 않고 `0`이 아니면 테스트마다 새로 만든다."""
    return os.environ.get(FRESH_ENV, "") not in ("", "0")


def _q(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


async def _driver(conn: Any) -> Any:
    """SQLAlchemy 연결 밑의 asyncpg 연결. 여러 문장을 한 번에(simple query) 보내려고 쓴다."""
    fairy = await conn.get_raw_connection()
    return fairy.driver_connection


def _fk_order(tables: list[str], fks: list[tuple[str, str]]) -> list[str]:
    """부모 테이블이 먼저 오는 순서. 순환이 있으면 실패한다."""
    deps = {t: {p for c, p in fks if c == t and p != t} for t in tables}
    out: list[str] = []
    while deps:
        ready = sorted(t for t, d in deps.items() if d <= set(out))
        if not ready:
            raise AssertionError(f"FK 순환이 있어 넣는 순서를 정할 수 없다: {deps}")
        out += ready
        for t in ready:
            del deps[t]
    return out


def _fingerprint_sql(tables: list[str]) -> str:
    """모든 `public` 테이블의 행(`row::text`)과 시퀀스 값을 묶은 md5 하나."""
    per_table = [
        f"SELECT {name!r}::text AS t, count(*) AS n, "  # noqa: S608
        "md5(coalesce(string_agg(x::text, E'\\n' ORDER BY x::text), '')) AS h "
        f"FROM public.{_q(name)} AS x"
        for name in tables
    ]
    rows = (
        "(SELECT coalesce(string_agg(t || ':' || n || ':' || h, ',' ORDER BY t), '') "  # noqa: S608
        f"FROM ({' UNION ALL '.join(per_table)}) AS s)"
        if per_table
        else "''"
    )
    return f"SELECT md5({rows} || '|' || ({_SEQUENCE_STATE}))"


@dataclass
class DbSnapshot:
    """사진 하나. `restore_sql`은 되돌리는 문장들이다(트랜잭션은 `restore_snapshot`이 연다)."""

    schema: str
    tables: list[str]
    restore_sql: str
    fingerprint_sql: str
    fingerprint: str


async def fingerprint(engine: Any, snap: DbSnapshot) -> str:
    async with engine.connect() as conn:
        raw = await _driver(conn)
        return str(await raw.fetchval(snap.fingerprint_sql))


async def take_snapshot(engine: Any, schema: str) -> DbSnapshot:
    """지금 `public` 테이블 행을 `schema`에 복사하고, 되돌리는 SQL을 만들어 둔다."""
    if not schema.startswith(SNAPSHOT_PREFIX):
        raise ValueError(f"사진 스키마 이름은 {SNAPSHOT_PREFIX}로 시작해야 한다: {schema}")
    async with engine.connect() as conn:
        raw = await _driver(conn)
        tables = [r[0] for r in await raw.fetch(_TABLES)]
        columns: dict[str, list[tuple[str, bool, bool]]] = {}
        for table, column, always, generated in await raw.fetch(_COLUMNS):
            columns.setdefault(table, []).append((column, always, generated))
        fks = [(r[0], r[1]) for r in await raw.fetch(_FKS)]
        sequences = [(r[0], r[1], r[2]) for r in await raw.fetch(_SEQUENCES)]

        copy_sql = [f"DROP SCHEMA IF EXISTS {_q(schema)} CASCADE", f"CREATE SCHEMA {_q(schema)}"]
        restore: list[str] = []
        if tables:
            listed = ", ".join(f"public.{_q(t)}" for t in tables)
            restore.append(f"TRUNCATE {listed} RESTART IDENTITY CASCADE")
        for table in _fk_order(tables, fks):
            stored = [c for c, _always, generated in columns[table] if not generated]
            names = ", ".join(_q(c) for c in stored)
            override = " OVERRIDING SYSTEM VALUE" if any(a for _c, a, _g in columns[table]) else ""
            copy_sql.append(
                f"CREATE TABLE {_q(schema)}.{_q(table)} AS SELECT {names} FROM public.{_q(table)}"  # noqa: S608
            )
            restore.append(
                f"INSERT INTO public.{_q(table)} ({names}){override} "  # noqa: S608
                f"SELECT {names} FROM {_q(schema)}.{_q(table)}"
            )
        for name, start, last in sequences:
            value, called = (start, "false") if last is None else (last, "true")
            restore.append(f"SELECT setval('public.{_q(name)}', {int(value)}, {called})")

        await raw.execute(";\n".join(copy_sql))
        fp_sql = _fingerprint_sql(tables)
        return DbSnapshot(
            schema=schema,
            tables=tables,
            restore_sql=";\n".join(restore),
            fingerprint_sql=fp_sql,
            fingerprint=str(await raw.fetchval(fp_sql)),
        )


async def restore_snapshot(engine: Any, snap: DbSnapshot) -> None:
    """사진 상태로 되돌리고, 지문이 사진과 같은지 검사한다."""
    async with engine.connect() as conn:
        raw = await _driver(conn)
        # 트랜잭션은 asyncpg가 연다. 중간에 실패하면 롤백하고 오류를 다시 올리므로, 연결이 실패한
        # 트랜잭션 상태로 풀에 돌아가지 않는다.
        async with raw.transaction():
            await raw.execute(snap.restore_sql)
        got = await raw.fetchval(snap.fingerprint_sql)
    if got != snap.fingerprint:
        raise AssertionError(
            f"되돌린 DB가 사진({snap.schema})과 다르다: 되돌리는 중에 다른 연결이 DB를 바꿨거나 "
            "사진에 없는 상태가 있다"
        )


async def drop_snapshot(engine: Any, snap: DbSnapshot) -> None:
    async with engine.connect() as conn:
        raw = await _driver(conn)
        await raw.execute(f"DROP SCHEMA IF EXISTS {_q(snap.schema)} CASCADE")


async def drop_leftover_snapshots(engine: Any) -> list[str]:
    """지난 실행이 남긴 사진 스키마(`snap_`로 시작)를 지운다. 지운 이름을 돌려준다."""
    async with engine.connect() as conn:
        raw = await _driver(conn)
        names = [
            r[0]
            for r in await raw.fetch(
                "SELECT nspname::text FROM pg_namespace WHERE starts_with(nspname, $1)",
                SNAPSHOT_PREFIX,
            )
        ]
        for name in names:
            await raw.execute(f"DROP SCHEMA IF EXISTS {_q(name)} CASCADE")
    return names


# ---------------------------------------------------------------- 세계 픽스처 도우미


@dataclass
class WorldKit:
    """세계를 만들 때 쓰는 것들. 만드는 함수는 이것만 받는다."""

    api: Any
    make: Factory
    engine: Any
    clock: FakeClock
    sender: RecordingSender


type Builder[W] = Callable[[WorldKit], Awaitable[W]]


@dataclass
class SavedWorld[W]:
    """모듈마다 한 번 만든 세계. `load`가 테스트마다 되돌린 세계를 준다."""

    build: Builder[W]
    engine: Any
    world: W | None = None
    kit: WorldKit | None = None
    snapshot: DbSnapshot | None = None
    now: datetime | None = None
    sent: tuple[tuple[str, str], ...] = ()

    async def load(self, kit: WorldKit) -> W:
        """이 테스트의 api·시계·sender로 세계를 준다.

        새로 만들기 모드면 그 자리에서 만든다. 아니면 DB를 사진으로 되돌리고, 시계를 만든 직후
        시각으로 맞추고, 만들 때 보낸 문자를 `kit.sender`에 넣고, 세계 객체를 복사해서 준다.
        """
        if self.snapshot is None:
            return await self.build(kit)
        if self.world is None or self.kit is None or self.now is None:
            raise RuntimeError("사진은 있는데 세계·도구·시각이 없다")
        await restore_snapshot(self.engine, self.snapshot)
        kit.clock.set(self.now)
        kit.sender.sent.extend(self.sent)
        built = self.kit
        memo: dict[int, Any] = {
            id(built): kit,
            id(built.api): kit.api,
            id(built.make): kit.make,
            id(built.clock): kit.clock,
            id(built.sender): kit.sender,
            id(self.engine): self.engine,
            id(kit.engine): kit.engine,
        }
        return copy.deepcopy(self.world, memo)


@asynccontextmanager
async def save_world[W](
    engine: Any,
    sessionmaker: Any,
    api_class: Callable[[Any, FakeClock, RecordingSender], Any],
    build: Builder[W],
    *,
    app_kwargs: dict[str, Any] | None = None,
) -> AsyncIterator[SavedWorld[W]]:
    """모듈 픽스처용. 빈 DB에 자체 앱(`create_app(sms_sender=..., clock=FakeClock())`)으로 `build`를
    한 번 돌리고 사진을 찍는다. 끝나면 사진을 지우고 DB를 비운다.

    `api_class`는 `AnswerApi`, `DeleteApi`처럼 `(client, clock, sender)`로 만드는 도우미다.
    `app_kwargs`는 `create_app`에 더 넘길 인자다(예: `kakao_client`, #30).
    새로 만들기 모드면 아무것도 만들지 않는다.
    """
    from fastapi.testclient import TestClient

    from tests.acceptance.support import truncate_public_tables

    saved: SavedWorld[W] = SavedWorld(build=build, engine=engine)
    if fresh_mode():
        yield saved
        return
    await truncate_public_tables(engine)
    clock = FakeClock()
    sender = RecordingSender()
    try:
        app = create_auth_app(sms_sender=sender, clock=clock, **(app_kwargs or {}))
        with TestClient(app) as client:
            kit = WorldKit(
                api_class(client, clock, sender), Factory(sessionmaker), engine, clock, sender
            )
            saved.world = await build(kit)
        saved.kit = kit
        saved.now = clock.now
        saved.sent = tuple(sender.sent)
        saved.snapshot = await take_snapshot(
            engine, f"{SNAPSHOT_PREFIX}{os.getpid()}_{next(_names)}"
        )
        yield saved
    finally:
        if saved.snapshot is not None:
            await drop_snapshot(engine, saved.snapshot)
        await truncate_public_tables(engine)
