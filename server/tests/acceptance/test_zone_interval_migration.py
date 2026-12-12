"""계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)" → "데이터", "지난 시즌
전환 간격 (#330)" → "데이터".

- `questions.zone`: 공개 전 질문은 `past`/`present`/`future`, 공개 뒤 질문은 NULL(CHECK).
  마이그레이션은 이미 있는 공개 전 질문 행(어느 상태든)을 `"present"`, 공개 뒤 질문 행을 NULL로
  채운다. `position`은 바꾸지 않는다. `downgrade`는 `"present"`가 아닌 공개 전 질문 행이 하나라도
  있으면 실패하고 아무것도 바꾸지 않는다.
- `seasons.past_season_interval`: NOT NULL, CHECK 1일 ≤ 간격 ≤ 90일, DB `server_default`와 ORM
  기본값 14일. 마이그레이션은 이미 있는 시즌 행(지운·닫힌·주인 없는 시즌 포함)을 14일로 채운다.
  `downgrade`는 14일이 아닌 시즌이 하나라도 있으면 실패하고 아무것도 바꾸지 않는다.

리비전 번호는 계약이 정하지 않았다(PM이 구현 브리핑에서 정한다). 그래서 두 마이그레이션이
`0016` 뒤에 온다는 것만 가정하고 `downgrade 0016`으로 내린다.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    Factory,
    alembic_command,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_answers import AFTER, AnswerApi
from tests.acceptance.support_season_manage import Manage, detail_ok
from tests.acceptance.support_zones import make_zw, past_ok, put_past

BASE = "0016"
DAY = timedelta(days=1)


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def _exec(url: str, sql: str, params: dict[str, Any] | None = None) -> None:
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text(sql), params or {})
    finally:
        await eng.dispose()


async def column(url: str, table: str, name: str) -> tuple[str, str, Any] | None:
    rows = await _rows(
        url,
        "SELECT is_nullable, data_type, column_default FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t AND column_name = :c",
        {"t": table, "c": name},
    )
    return (rows[0][0], rows[0][1], rows[0][2]) if rows else None


async def version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


@pytest.fixture
async def mig(migrated: str, engine: Any, auth_db: Any) -> AsyncIterator[str]:
    """빈 DB, head 스키마. 끝나면 비우고 head로 되돌린다."""
    url = migrated
    try:
        yield url
    finally:
        await engine.dispose()
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "upgrade", "head")
        await engine.dispose()


async def world(aapi: AnswerApi, make: Factory) -> list[str]:
    """여러 상태의 시즌·질문: 보이는·보관한·지운 공개 전 질문, 공개일 질문, 닫힌 시즌, 지운 시즌,
    주인 없는 시즌. 모두 기본 구역(`"present"`)과 기본 간격(14일)이다."""
    m = Manage(aapi)
    a = make_zw(aapi, [("가", "present"), ("나", "present"), ("다", "present"), ("R", None)])
    detail_ok(m.archive(a.owner.token, a.id, a.id_of("나")))
    detail_ok(m.delete_question(a.owner.token, a.id, a.id_of("다")))
    b = make_zw(aapi, [("R", None), ("하나", "present")])
    detail_ok(m.close(b.owner.token, b.id))
    c = make_zw(aapi, [("셋", "present")])
    assert m.delete_season(c.owner.token, c.id).status_code == 204
    ownerless = await make.season(SimpleNamespace(id=None), reveal_at=aapi.clock() + 3 * DAY)
    await make.question(ownerless, position=1)
    await make.question(ownerless, position=2, text="뒤", answer_phase=AFTER)
    return [a.id, b.id, c.id, str(ownerless.id)]


# ---------------------------------------------------------------- 열 모양


async def test_zone_and_past_season_interval_columns_have_the_contract_shape(mig: str) -> None:
    zone = await column(mig, "questions", "zone")
    assert zone is not None and zone[0] == "YES", zone
    interval = await column(mig, "seasons", "past_season_interval")
    assert interval is not None, interval
    assert interval[:2] == ("NO", "interval"), interval
    assert "14 day" in str(interval[2]), interval


async def test_downgrading_to_0016_removes_both_columns_and_upgrading_adds_them_back(
    mig: str, engine: Any
) -> None:
    await engine.dispose()
    run_alembic(mig, "downgrade", BASE)
    assert await version(mig) == [BASE]
    assert await column(mig, "questions", "zone") is None
    assert await column(mig, "seasons", "past_season_interval") is None
    run_alembic(mig, "upgrade", "head")
    assert await column(mig, "questions", "zone") is not None
    assert await column(mig, "seasons", "past_season_interval") is not None


# ---------------------------------------------------------------- 채우기


async def test_upgrading_fills_present_null_and_14_days_and_keeps_positions(
    mig: str, aapi: AnswerApi, make: Factory, engine: Any
) -> None:
    await world(aapi, make)
    questions = set(
        await _rows(mig, "SELECT id, season_id, text, position, answer_phase, state FROM questions")
    )
    seasons = set(await _rows(mig, "SELECT id, reveal_at, closed_at, deleted_at FROM seasons"))
    await engine.dispose()
    run_alembic(mig, "downgrade", BASE)
    run_alembic(mig, "upgrade", "head")
    after_q = set(
        await _rows(mig, "SELECT id, season_id, text, position, answer_phase, state FROM questions")
    )
    assert after_q == questions
    assert set(await _rows(mig, "SELECT id, reveal_at, closed_at, deleted_at FROM seasons")) == (
        seasons
    )
    zones = set(await _rows(mig, "SELECT answer_phase, zone FROM questions"))
    assert {z for phase, z in zones if phase == "before_reveal"} == {"present"}
    assert {z for phase, z in zones if phase == AFTER} == {None}
    states = {r[0] for r in await _rows(mig, "SELECT state FROM questions")}
    assert states == {"visible", "archived", "deleted"}
    intervals = {r[0] for r in await _rows(mig, "SELECT past_season_interval FROM seasons")}
    assert intervals == {timedelta(days=14)}


# ---------------------------------------------------------------- downgrade가 막는 것


@pytest.mark.parametrize("blocker", ["past-zone", "future-zone", "interval-30d", "interval-1d"])
async def test_downgrade_fails_and_changes_nothing_with_a_chosen_zone_or_interval(
    mig: str, aapi: AnswerApi, make: Factory, engine: Any, blocker: str
) -> None:
    await world(aapi, make)
    a = make_zw(aapi, [("가", "past"), ("나", "present"), ("다", "future")])
    m = Manage(aapi)
    # 구역을 정한 질문과 간격을 바꾼 시즌을 블로커 하나만 남기고 되돌린다.
    if blocker == "past-zone":
        detail_ok(m.patch_question(a.owner.token, a.id, a.id_of("다"), {"zone": "present"}))
    elif blocker == "future-zone":
        detail_ok(m.patch_question(a.owner.token, a.id, a.id_of("가"), {"zone": "present"}))
    else:
        for label in ("가", "다"):
            detail_ok(m.patch_question(a.owner.token, a.id, a.id_of(label), {"zone": "present"}))
        interval = 30 * DAY if blocker == "interval-30d" else DAY
        sent = a.reveal_at + interval
        past_ok(put_past(aapi, a.owner.token, a.id, sent), a.reveal_at, sent)
    snapshot = (
        await version(mig),
        set(await _rows(mig, "SELECT * FROM questions")),
        set(await _rows(mig, "SELECT * FROM seasons")),
    )
    await engine.dispose()
    result = alembic_command(mig, "downgrade", BASE)
    assert result.returncode != 0, "구역을 정한 질문이나 간격을 바꾼 시즌이 있으면 실패한다"
    after = (
        await version(mig),
        set(await _rows(mig, "SELECT * FROM questions")),
        set(await _rows(mig, "SELECT * FROM seasons")),
    )
    assert after == snapshot
    # 막던 것을 되돌리면 내릴 수 있다: 실패 원인이 그것이었다.
    await _exec(mig, "UPDATE questions SET zone = 'present' WHERE answer_phase = 'before_reveal'")
    await _exec(mig, "UPDATE seasons SET past_season_interval = interval '14 days'")
    run_alembic(mig, "downgrade", BASE)
    assert await version(mig) == [BASE]
    run_alembic(mig, "upgrade", "head")


# ---------------------------------------------------------------- CHECK와 기본값


@pytest.mark.parametrize(
    ("value", "accepted"),
    [
        (DAY - timedelta(microseconds=1), False),
        (DAY, True),
        (90 * DAY, True),
        (90 * DAY + timedelta(microseconds=1), False),
        (timedelta(0), False),
        (-DAY, False),
        (None, False),
    ],
    ids=["1d-minus-1us", "1d", "90d", "90d-plus-1us", "zero", "negative", "null"],
)
async def test_the_database_keeps_the_interval_between_1_and_90_days(
    mig: str, aapi: AnswerApi, value: timedelta | None, accepted: bool
) -> None:
    w = make_zw(aapi, [("가", "present")])
    sql = "UPDATE seasons SET past_season_interval = :v WHERE id = :s"
    params = {"v": value, "s": uuid.UUID(w.id)}
    # 열이 있고 14일은 받는다: 아래 거절이 열이 없어서가 아니라 CHECK 때문인지 가린다.
    await _exec(mig, sql, {"v": 14 * DAY, "s": uuid.UUID(w.id)})
    if accepted:
        await _exec(mig, sql, params)
        return
    with pytest.raises(IntegrityError):
        await _exec(mig, sql, params)


async def test_a_season_row_inserted_without_an_interval_gets_14_days(
    mig: str, aapi: AnswerApi, make: Factory
) -> None:
    orm = await make.season(SimpleNamespace(id=None), reveal_at=aapi.clock() + 3 * DAY)
    sid = uuid.uuid4()
    await _exec(
        mig,
        "INSERT INTO seasons (id, owner_user_id, title, object_type, reveal_at, visibility,"
        " invite_code, created_at) "
        "VALUES (:id, NULL, '직접 넣은 시즌', 'tree', :r, 'link', :code, :c)",
        {"id": sid, "r": aapi.clock() + 3 * DAY, "code": random_invite_code(), "c": aapi.clock()},
    )
    rows = await _rows(
        mig,
        "SELECT id, past_season_interval FROM seasons WHERE id IN (:a, :b)",
        {"a": orm.id, "b": sid},
    )
    assert {r[1] for r in rows} == {timedelta(days=14)}
    assert len(rows) == 2
