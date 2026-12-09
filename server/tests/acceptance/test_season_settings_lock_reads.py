"""계약: `docs/architecture/contracts/answers.md` `GET /invites/{code}/answers`(#172 잠금 아래 공개
판단), `docs/architecture/contracts/seasons.md` "`PUT /seasons/{season_id}/reveal-at`"(잠근 뒤의
`clock()`), "`PUT /seasons/{season_id}/visibility`" 3(같음).

- 답 목록의 공개 전·공개 판단은 공개일 바꾸기와 같은 시즌 잠금 아래에서 읽은 `reveal_at`으로
  한다. 판정: 공개 직전에 받아들여진 바꾸기가 커밋되기를 기다리는 동안 들어온 목록 요청은 새
  `reveal_at`으로 판단한다(아직 공개 전이면 남의 답 행·본문을 주지 않는다).
- 바꾸기는 시즌 행을 잠근 뒤 `clock()`을 한 번 읽고 그 값으로 3(공개)·5(범위)를 판단한다. 인증이
  그 전에 읽은 값은 3·5에 쓰지 않는다. visibility의 3도 같다.

순서는 시간 간격이 아니라 DB 상태로 맞춘다: 바꾸기가 시즌 행을 고치는 동안 트리거가
`pg_sleep`으로 늦추고, 테스트는 `pg_stat_activity`에서 그 대기(`PgSleep`)나 잠금 대기(`Lock`)가
보일 때까지 기다린 뒤 시계를 옮긴다.
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock, instant
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_settings import (
    HOUR,
    YEAR,
    SettingsWorld,
    assert_error,
    make_world,
    stored_season,
)

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
SECRET = "남의비밀본문172"
_SLOW_FN = "retrospect_test_slow_season_update_lr"


def _seasons_table(engine: Any) -> str:
    from app.db.models import Season

    return str(engine.sync_engine.dialect.identifier_preparer.quote(Season.__table__.name))


@asynccontextmanager
async def slow_season_updates(engine: Any, seconds: float) -> AsyncIterator[None]:
    """`seasons` 행 UPDATE마다 `seconds`초 쉬는 트리거(바꾸기가 잠금을 쥔 채 커밋 전에 머문다)."""
    from sqlalchemy import text

    table = _seasons_table(engine)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                f"CREATE OR REPLACE FUNCTION {_SLOW_FN}() RETURNS trigger "
                f"LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep({seconds}); "
                "RETURN NEW; END $$"
            )
        )
        await conn.execute(
            text(
                f"CREATE TRIGGER {_SLOW_FN} BEFORE UPDATE ON {table} "
                f"FOR EACH ROW EXECUTE FUNCTION {_SLOW_FN}()"
            )
        )
    try:
        yield
    finally:
        async with engine.begin() as conn:
            await conn.execute(text(f"DROP TRIGGER IF EXISTS {_SLOW_FN} ON {table}"))
            await conn.execute(text(f"DROP FUNCTION IF EXISTS {_SLOW_FN}()"))


async def wait_for_backend(engine: Any, wait_event_type: str, within: float = 5.0) -> bool:
    """같은 DB의 다른 백엔드가 `wait_event_type`(예: `Lock`, `Timeout`)으로 기다리면 `True`."""
    from sqlalchemy import text

    deadline = time.monotonic() + within
    while time.monotonic() < deadline:
        async with engine.connect() as conn:
            n = (
                await conn.execute(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND pid <> pg_backend_pid() "
                        "AND wait_event_type = :t"
                    ),
                    {"t": wait_event_type},
                )
            ).scalar_one()
        if n:
            return True
        await asyncio.sleep(0.01)
    return False


async def wait_for_pg_sleep(engine: Any, within: float = 5.0) -> bool:
    """트리거의 `pg_sleep` 중인 백엔드가 보이면 `True`(`wait_event = 'PgSleep'`)."""
    from sqlalchemy import text

    deadline = time.monotonic() + within
    while time.monotonic() < deadline:
        async with engine.connect() as conn:
            n = (
                await conn.execute(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND pid <> pg_backend_pid() "
                        "AND wait_event = 'PgSleep'"
                    )
                )
            ).scalar_one()
        if n:
            return True
        await asyncio.sleep(0.01)
    return False


@asynccontextmanager
async def hold_season_row(engine: Any, season_id: str) -> AsyncIterator[Any]:
    """테스트 연결이 시즌 행을 `FOR UPDATE`로 쥔다. 블록을 나오면 커밋해 놓아준다."""
    from sqlalchemy import text

    table = _seasons_table(engine)
    conn = await engine.connect()
    try:
        await conn.begin()
        await conn.execute(
            text(f"SELECT id FROM {table} WHERE id = :id FOR UPDATE"),  # noqa: S608
            {"id": uuid.UUID(season_id)},
        )
        yield conn
        await conn.commit()
    finally:
        await conn.close()


def _in_thread(call: Callable[[], httpx.Response]) -> asyncio.Future[httpx.Response]:
    return asyncio.ensure_future(asyncio.to_thread(call))


def assert_only_mine(page: dict[str, Any]) -> None:
    for item in page["answers"]:
        assert item["is_mine"] is True, page


# ---------------------------------------------------------------- 답 목록은 잠금 아래 reveal_at으로


async def test_a_list_arriving_while_a_pre_reveal_change_commits_judges_by_the_new_reveal_at(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi)
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    second = aapi.person(f"둘{uuid.uuid4().hex[:6]}")
    aapi.answer(other, w.code, w.q_before, SECRET)
    aapi.answer(second, w.code, w.q_before, "둘째 답")
    aapi.answer(w.owner, w.code, w.q_before, "주인 답")
    reveal = w.reveal_at
    new_reveal = reveal + DAY

    clock.set(reveal - US)
    async with slow_season_updates(auth_db, 1.2):
        change = _in_thread(
            lambda: aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
        )
        assert await wait_for_pg_sleep(auth_db), "바꾸기가 시즌 행을 고치는 단계에 오지 않았다"
        # 바꾸기는 받아들여졌고 커밋 전이다. 이제 옛 reveal_at으로는 공개다.
        clock.set(reveal)
        lists = [
            _in_thread(lambda: aapi.answers_page(w.owner.token, w.code)),
            _in_thread(lambda: aapi.answers_page(second.token, w.code)),
            _in_thread(lambda: aapi.answers_page(w.owner.token, w.code, question_id=w.q_before)),
        ]
        changed = await change
        got = [await f for f in lists]

    assert changed.status_code == 200, changed.text
    assert instant(changed.json()["season"]["reveal_at"]) == new_reveal
    row = await stored_season(auth_db, w.id)
    assert row["reveal_at"] == new_reveal
    for r in got:
        assert r.status_code == 200, r.text
        assert SECRET not in r.text, r.text
        page = r.json()
        assert_only_mine(page)
        assert len(page["answers"]) == 1, page
    owner_page = got[0].json()
    assert owner_page["answers"][0]["body"] == "주인 답"
    assert owner_page["next_cursor"] is None
    assert got[1].json()["answers"][0]["body"] == "둘째 답"

    # 대조: 새 공개일이 되면 같은 요청에서 남의 본문이 보인다(위 판정이 헛돌지 않는다).
    clock.set(new_reveal)
    r = aapi.answers_page(w.owner.token, w.code)
    assert r.status_code == 200, r.text
    assert SECRET in r.text


async def test_a_list_waiting_behind_a_change_never_gives_others_rows_even_without_bodies(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    # 공개 전에는 남의 답 행(`id`, `author_nickname` 등) 자체를 주지 않는다. 바꾸기 커밋을 기다린
    # 목록이 옛 reveal_at으로 판단하면 남의 행이 나온다.
    clock.set(AUTH_T0)
    w = make_world(aapi)
    others = [aapi.person(f"행{i}{uuid.uuid4().hex[:5]}") for i in range(3)]
    for p in others:
        aapi.answer(p, w.code, w.q_before, f"{SECRET}{p.user_id[:4]}")
    reveal = w.reveal_at
    new_reveal = reveal + HOUR * 5

    clock.set(reveal - US)
    async with slow_season_updates(auth_db, 1.2):
        change = _in_thread(
            lambda: aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
        )
        assert await wait_for_pg_sleep(auth_db)
        clock.set(reveal + 2 * HOUR)  # 옛 값으로는 공개, 새 값으로는 공개 전
        listed = _in_thread(lambda: aapi.answers_page(w.owner.token, w.code))
        changed = await change
        r = await listed

    assert changed.status_code == 200, changed.text
    assert r.status_code == 200, r.text
    assert r.json() == {"answers": [], "next_cursor": None}, r.text
    for p in others:
        assert p.nickname is not None
        assert p.nickname not in r.text


# ---------------------------------------------------------------- 바꾸기는 잠근 뒤의 clock()으로


async def test_a_reveal_at_change_that_waited_for_the_season_lock_past_reveal_is_season_revealed(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi)
    reveal = w.reveal_at
    clock.set(reveal - US)
    new_reveal = reveal + DAY
    async with hold_season_row(auth_db, w.id):
        change = _in_thread(
            lambda: aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
        )
        assert await wait_for_backend(auth_db, "Lock"), "바꾸기가 시즌 잠금을 기다리지 않았다"
        clock.set(reveal)
    r = await change
    assert_error(r, 409, "season_revealed")
    row = await stored_season(auth_db, w.id)
    assert row["reveal_at"] == reveal


async def test_a_reveal_at_change_judges_the_one_hour_floor_with_the_clock_read_after_locking(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    # 잠그기 전 시각으로는 정확히 +1시간(성공)이지만 잠근 뒤 시각으로는 1µs 모자란다(400).
    clock.set(AUTH_T0)
    w = make_world(aapi)
    t0 = AUTH_T0 + HOUR
    clock.set(t0)
    new_reveal = t0 + HOUR
    async with hold_season_row(auth_db, w.id):
        change = _in_thread(
            lambda: aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
        )
        assert await wait_for_backend(auth_db, "Lock")
        clock.set(t0 + US)
    r = await change
    assert_error(r, 400, "invalid_reveal_at")
    row = await stored_season(auth_db, w.id)
    assert row["reveal_at"] == w.reveal_at


async def test_a_reveal_at_change_judges_the_365_day_ceiling_with_the_clock_read_after_locking(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    # 잠그기 전 시각으로는 365일 + 1µs(400)이지만 잠근 뒤 시각으로는 정확히 365일(성공).
    clock.set(AUTH_T0)
    w = make_world(aapi)
    t0 = AUTH_T0 + HOUR
    clock.set(t0)
    new_reveal = t0 + YEAR + US
    async with hold_season_row(auth_db, w.id):
        change = _in_thread(
            lambda: aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
        )
        assert await wait_for_backend(auth_db, "Lock")
        clock.set(t0 + US)
    r = await change
    assert r.status_code == 200, r.text
    assert instant(r.json()["season"]["reveal_at"]) == new_reveal
    row = await stored_season(auth_db, w.id)
    assert row["reveal_at"] == new_reveal


async def test_a_visibility_change_that_waited_for_the_season_lock_past_reveal_is_season_revealed(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi)
    reveal = w.reveal_at
    clock.set(reveal - US)
    async with hold_season_row(auth_db, w.id):
        change = _in_thread(
            lambda: aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"})
        )
        assert await wait_for_backend(auth_db, "Lock"), "바꾸기가 시즌 잠금을 기다리지 않았다"
        clock.set(reveal)
    r = await change
    assert_error(r, 409, "season_revealed")
    row = await stored_season(auth_db, w.id)
    assert row["visibility"] == "link"


@pytest.mark.parametrize("hold_until", [timedelta(0), US], ids=["at_reveal", "after_reveal"])
async def test_after_a_change_accepted_one_microsecond_before_reveal_the_old_reveal_is_not_reveal(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, hold_until: timedelta
) -> None:
    # 대조: 잠금을 기다리지 않으면 공개 1µs 전 시각으로 판단해 받아들인다(위 409 판정이
    # "그냥 늘 409"로 통과하지 않게). 그 뒤 옛 공개 시각(과 1µs 뒤)의 visibility 바꾸기는 새
    # reveal_at으로 판단해 받아들여진다.
    clock.set(AUTH_T0)
    w: SettingsWorld = make_world(aapi)
    clock.set(w.reveal_at - US)
    new_reveal: datetime = w.reveal_at + DAY
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()})
    assert r.status_code == 200, r.text
    clock.set(w.reveal_at + hold_until)
    r2 = aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"})
    assert r2.status_code == 200, r2.text
