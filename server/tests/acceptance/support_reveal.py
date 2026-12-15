"""공개일 예약 작업 계약(`docs/architecture/contracts/reveal-job.md`, #173) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
구현 내부를 가정하지 않는다. 계약에 이름이 나온 것(`app.jobs.reveal.run_reveal`,
`RevealRunResult`, `ornament_rosters`, `seasons.roster_fixed_at`, 모델 `User`·`Season`·
`Question`·`Answer`, `app.db.session`)과 DB 카탈로그만 쓴다.

- `app.jobs.reveal`은 구현 전에는 없으므로 mypy가 import 단계에서 막지 않도록 `importlib`로
  가져온다.
- `roster_fixed_at`과 `ornament_rosters`는 모델 속성 이름을 가정하지 않고 SQL로 읽고 쓴다.
"""

from __future__ import annotations

import asyncio
import importlib
import uuid
from collections.abc import Callable, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import insert, text

from tests.acceptance.support import UTC, random_invite_code

__all__ = [
    "AFTER_PHASE",
    "BEFORE_PHASE",
    "JOB_T0",
    "US",
    "RevealWorld",
    "SeasonSeed",
    "all_rows_but_roster",
    "failing_season",
    "fixed_at",
    "fixed_clock",
    "mark_fixed",
    "reveal_module",
    "roster",
    "roster_users",
    "run_reveal_blocking",
    "seed_answer",
    "seed_season",
    "seed_user",
]

US = timedelta(microseconds=1)
BEFORE_PHASE = "before_reveal"
AFTER_PHASE = "after_reveal"
# 작업 테스트의 기준 시각. 실제 시스템 시각(2026)과 멀리 떨어뜨린다
# (작업이 시스템 시각을 쓰면 드러난다).
JOB_T0 = datetime(2031, 6, 1, 12, 0, 0, tzinfo=UTC)


def fixed_clock(at: datetime) -> Callable[[], datetime]:
    """늘 `at`을 돌려주는 시계."""

    def clock() -> datetime:
        return at

    return clock


def reveal_module() -> Any:
    """`app.jobs.reveal` 모듈(계약 이름)."""
    return importlib.import_module("app.jobs.reveal")


# ---------------------------------------------------------------- 계약 밖에서 행 넣기


async def seed_user(engine: Any, *, nickname: str | None = None) -> uuid.UUID:
    """계정 행 하나. 닉네임을 주면 `nickname_key`도 같은 값으로 두고 겹치지 않는 아이콘을 준다."""
    from app.db.models import User

    # isort: split
    from tests.acceptance.support_icons import fresh_icon, icon_columns

    uid = uuid.uuid4()
    values: dict[str, Any] = {"id": uid, "created_at": JOB_T0 - timedelta(days=400)}
    if nickname is not None:
        values["nickname"] = nickname
        values["nickname_key"] = nickname
        values.update(icon_columns(fresh_icon()))
    async with engine.begin() as conn:
        await conn.execute(insert(User).values(**values))
    return uid


@dataclass
class SeasonSeed:
    id: uuid.UUID
    reveal_at: datetime
    q_before: uuid.UUID
    q_before2: uuid.UUID
    q_after: uuid.UUID
    owner: uuid.UUID | None


async def seed_season(
    engine: Any,
    *,
    reveal_at: datetime,
    owner: uuid.UUID | None,
    visibility: str = "link",
    title: str | None = None,
) -> SeasonSeed:
    """시즌 하나와 질문 셋(공개 전, 공개 전, 공개 뒤)."""
    from app.db.models import Question, Season

    sid = uuid.uuid4()
    qids = [uuid.uuid4() for _ in range(3)]
    async with engine.begin() as conn:
        await conn.execute(
            insert(Season).values(
                id=sid,
                owner_user_id=owner,
                title=title or f"작업 시즌 {sid.hex[:8]}",
                theme=None,
                reveal_at=reveal_at,
                visibility=visibility,
                invite_code=random_invite_code(),
                created_at=reveal_at - timedelta(days=30),
            )
        )
        for pos, (qid, phase) in enumerate(
            zip(qids, (BEFORE_PHASE, BEFORE_PHASE, AFTER_PHASE), strict=True), start=1
        ):
            await conn.execute(
                insert(Question).values(
                    id=qid,
                    season_id=sid,
                    text=f"질문 {pos}",
                    position=pos,
                    answer_phase=phase,
                    # #295: 공개 전 질문 행은 구역이 있어야 한다(CHECK). 공개일 질문은 NULL.
                    zone="present" if phase == BEFORE_PHASE else None,
                )
            )
    return SeasonSeed(sid, reveal_at, qids[0], qids[1], qids[2], owner)


async def seed_answer(
    engine: Any,
    question_id: uuid.UUID,
    user_id: uuid.UUID,
    created_at: datetime,
    *,
    body: str | None = None,
    is_private: bool = False,
) -> uuid.UUID:
    """답 행 하나. `is_private`는 `answers.is_private`(나만 보는 답, 배포 전 데이터 흉내)."""
    from app.db.models import Answer

    aid = uuid.uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            insert(Answer).values(
                id=aid,
                question_id=question_id,
                author_nickname="작업손님",
                user_id=user_id,
                body=body if body is not None else f"작업 답 {aid.hex}",
                created_at=created_at,
                is_private=is_private,
            )
        )
    return aid


# ---------------------------------------------------------------- 읽기


async def roster(engine: Any) -> set[tuple[uuid.UUID, uuid.UUID, datetime]]:
    """`ornament_rosters`의 모든 행 `(season_id, user_id, first_answered_at)`."""
    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT season_id, user_id, first_answered_at FROM ornament_rosters")
        )
        return {(r[0], r[1], r[2]) for r in rows}


async def roster_users(engine: Any, season_id: uuid.UUID) -> set[uuid.UUID]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT user_id FROM ornament_rosters WHERE season_id = :s"), {"s": season_id}
        )
        return {r[0] for r in rows}


async def fixed_at(engine: Any) -> dict[uuid.UUID, datetime | None]:
    """모든 시즌의 `roster_fixed_at`."""
    async with engine.connect() as conn:
        rows = await conn.execute(text("SELECT id, roster_fixed_at FROM seasons"))
        return {r[0]: r[1] for r in rows}


async def mark_fixed(engine: Any, season_id: uuid.UUID | str, at: datetime) -> None:
    """계약 밖에서 시즌을 고정된 시즌으로 둔다(`roster_fixed_at`만)."""
    async with engine.begin() as conn:
        result = await conn.execute(
            text("UPDATE seasons SET roster_fixed_at = :at WHERE id = :id"),
            {"at": at, "id": uuid.UUID(str(season_id))},
        )
        assert result.rowcount == 1


async def all_rows_but_roster(engine: Any) -> dict[str, list[str]]:
    """`ornament_rosters`를 뺀 모든 표의 모든 행(정렬한 JSON 텍스트).

    `seasons`는 `roster_fixed_at` 열을 뺀다(작업이 바꿔도 되는 유일한 열).
    """
    preparer = engine.sync_engine.dialect.identifier_preparer
    out: dict[str, list[str]] = {}
    async with engine.connect() as conn:
        tables = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                        "AND tablename NOT IN ('alembic_version', 'ornament_rosters')"
                    )
                )
            ).scalars()
        )
        for table in tables:
            q = preparer.quote(table)
            if table == "seasons":
                sql = f"SELECT (to_jsonb(t) - 'roster_fixed_at')::text FROM {q} AS t"  # noqa: S608
            else:
                sql = f"SELECT to_jsonb(t)::text FROM {q} AS t"  # noqa: S608
            out[table] = sorted((await conn.execute(text(sql))).scalars())
    return out


# ---------------------------------------------------------------- 작업 실행


def run_reveal_blocking(
    url: str,
    clock: Callable[[], datetime],
    *,
    batch_size: int | None = None,
    delay: float = 0.0,
) -> Any:
    """자기 엔진·이벤트 루프로 `run_reveal`을 한 번 돌린다(다른 스레드에서 부를 때).

    결과(`RevealRunResult`)를 돌려주고 예외는 그대로 올린다.
    """
    from app.db.session import create_engine, create_sessionmaker

    mod = reveal_module()

    async def go() -> Any:
        if delay:
            await asyncio.sleep(delay)
        eng = create_engine(url)
        try:
            sm = create_sessionmaker(eng)
            if batch_size is None:
                return await mod.run_reveal(sm, clock)
            return await mod.run_reveal(sm, clock, batch_size=batch_size)
        finally:
            await eng.dispose()

    return asyncio.run(go())


@asynccontextmanager
async def failing_season(engine: Any, season_id: uuid.UUID) -> Any:
    """그 시즌의 명단 행 넣기와 `roster_fixed_at` 정하기가 DB 오류가 되게 하는 트리거.

    계약 "한 시즌의 트랜잭션이 DB 오류로 실패하면"을 만든다. 끝나면 트리거를 지운다.
    """
    sid = str(season_id)
    fn = "reveal_test_fail_" + season_id.hex[:12]
    statements = [
        f"CREATE FUNCTION {fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
        f"IF TG_TABLE_NAME = 'ornament_rosters' AND NEW.season_id = '{sid}'::uuid THEN "
        "RAISE EXCEPTION 'reveal test failure'; END IF; "
        f"IF TG_TABLE_NAME = 'seasons' AND NEW.id = '{sid}'::uuid "
        "AND NEW.roster_fixed_at IS NOT NULL THEN "
        "RAISE EXCEPTION 'reveal test failure'; END IF; "
        "RETURN NEW; END $$",
        f"CREATE TRIGGER {fn}_r BEFORE INSERT ON ornament_rosters "
        f"FOR EACH ROW EXECUTE FUNCTION {fn}()",
        f"CREATE TRIGGER {fn}_s BEFORE UPDATE ON seasons FOR EACH ROW EXECUTE FUNCTION {fn}()",
    ]
    async with engine.begin() as conn:
        for s in statements:
            await conn.execute(text(s))
    try:
        yield
    finally:
        async with engine.begin() as conn:
            await conn.execute(text(f"DROP TRIGGER IF EXISTS {fn}_r ON ornament_rosters"))
            await conn.execute(text(f"DROP TRIGGER IF EXISTS {fn}_s ON seasons"))
            await conn.execute(text(f"DROP FUNCTION IF EXISTS {fn}()"))


# ---------------------------------------------------------------- 기대 명단


@dataclass
class RevealWorld:
    """테스트가 넣은 시즌과 답. 기대 명단을 계약 정의로 계산한다."""

    seasons: dict[uuid.UUID, SeasonSeed] = field(default_factory=dict)
    # (시즌, 계정, created_at)
    answers: list[tuple[uuid.UUID, uuid.UUID, datetime]] = field(default_factory=list)
    # 보이는 답이 아닌 답(나만 보는 답, 보관·지운 질문의 답). 명단을 셀 때 뺀다(12-15 #420).
    hidden: set[int] = field(default_factory=set)

    def add_season(self, s: SeasonSeed) -> SeasonSeed:
        self.seasons[s.id] = s
        return s

    def add_answer(
        self, season: uuid.UUID, user: uuid.UUID, at: datetime, *, visible: bool = True
    ) -> None:
        if not visible:
            self.hidden.add(len(self.answers))
        self.answers.append((season, user, at))

    def due(self, now: datetime) -> set[uuid.UUID]:
        return {sid for sid, s in self.seasons.items() if s.reveal_at <= now}

    def expected(self, seasons: set[uuid.UUID]) -> set[tuple[uuid.UUID, uuid.UUID, datetime]]:
        """계약 정의: 시즌마다 `created_at < reveal_at`인 보이는 답이 있는 계정, 그 가장 이른 시각
        (12-15 #420: 나만 보는 답·보관·지운 질문의 답은 보지 않는다)."""
        first: dict[tuple[uuid.UUID, uuid.UUID], datetime] = {}
        for i, (sid, uid, at) in enumerate(self.answers):
            if i in self.hidden:
                continue
            if sid not in seasons or at >= self.seasons[sid].reveal_at:
                continue
            key = (sid, uid)
            if key not in first or at < first[key]:
                first[key] = at
        return {(s, u, at) for (s, u), at in first.items()}


def iter_ids(rows: set[tuple[uuid.UUID, uuid.UUID, datetime]]) -> Iterator[uuid.UUID]:
    for s, u, _ in rows:
        yield s
        yield u
