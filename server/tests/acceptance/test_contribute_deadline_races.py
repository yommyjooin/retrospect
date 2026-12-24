"""계약: `docs/architecture/contracts/seasons.md` "보태기 마감 정하기 (#737)" → 잠금, "동시성".

- `PUT .../contribute-closes-at`은 시즌 행을 `FOR UPDATE`로 잠근 뒤 `clock()`을 한 번 읽는다.
  공개일·닫힘도 잠근 뒤 읽은 값으로 판단한다(결정적 테스트: 테스트 연결이 시즌 행을 쥔다).
- 두 기기의 요청이 동시에 오면 응답은 `200`·`400`·`409`뿐이다. `reveal-at`과 동시에 와도 같다.
  판정: 모두 끝난 뒤 `contribute_closes_at <= reveal_at`이고, 저장된 값은 `200`을 받은 마감 요청 중
  하나의 값(또는 처음 값)이다.

동시에 보내는 테스트는 `assert_season_detail`(보낸 순서로 적은 기대값)을 쓰지 않는다.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock, instant, run_concurrently
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    US,
    assert_error,
    hold_season_row,
    in_thread,
    make_cw,
    wait_for_lock,
)
from tests.acceptance.support_settings import stored_season

ROUNDS = 6


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


def body(when: datetime | None) -> dict[str, str | None]:
    return {"contribute_closes_at": None if when is None else when.isoformat()}


def put(aapi: AnswerApi, w: CW, when: datetime | None) -> httpx.Response:
    return aapi.put_contribute_closes_at(w.owner.token, w.id, body(when))


# ---------------------------------------------------------------- 잠근 뒤 읽기 (결정적)


async def test_the_put_reads_the_clock_after_locking(
    aapi: AnswerApi, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    d = clock() + timedelta(hours=1)
    async with hold_season_row(auth_db, w.id):
        call = in_thread(lambda: put(aapi, w, d))
        assert await wait_for_lock(auth_db, call), "마감 정하기가 시즌 잠금을 기다리지 않았다"
        clock.set(d)  # 기다리는 동안 보낸 마감이 지금이 된다
    assert_error(await call, 400, "invalid_contribute_closes_at")
    assert (await stored_season(auth_db, w.id))["contribute_deadline"] == w.deadline


@pytest.mark.parametrize("case", ["reveal-earlier", "revealed", "closed"])
async def test_the_put_judges_the_season_read_after_locking(
    aapi: AnswerApi, w: CW, clock: FakeClock, auth_db: Any, case: str
) -> None:
    d = clock() + 5 * DAY
    column, value, status, error = {
        "reveal-earlier": ("reveal_at", d - US, 400, "invalid_contribute_closes_at"),
        "revealed": ("reveal_at", clock(), 409, "season_revealed"),
        "closed": ("closed_at", clock(), 409, "season_closed"),
    }[case]
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: put(aapi, w, d))
        assert await wait_for_lock(auth_db, call), "마감 정하기가 시즌 잠금을 기다리지 않았다"
        await conn.execute(
            text(f"UPDATE seasons SET {column} = :v WHERE id = :id"),  # noqa: S608
            {"v": value, "id": uuid.UUID(w.id)},
        )
    assert_error(await call, status, error)
    assert (await stored_season(auth_db, w.id))["contribute_deadline"] == w.deadline


# ---------------------------------------------------------------- 같은 순간 출발


async def _judge(
    auth_db: Any, aapi: AnswerApi, w: CW, sent: list[datetime | None], rs: list[httpx.Response]
) -> None:
    """계약 "동시성"의 판정. `rs`의 앞 `len(sent)`개가 마감 요청의 응답이다."""
    shown = [(r.status_code, r.text) for r in rs]
    assert {r.status_code for r in rs} <= {200, 400, 409}, shown
    for r in rs:
        if r.status_code == 200:
            season = r.json()["season"]
            assert instant(season["contribute_closes_at"]) <= instant(season["reveal_at"]), shown
    row = await stored_season(auth_db, w.id)
    accepted = [d for d, r in zip(sent, rs, strict=False) if r.status_code == 200]
    # 보낸 값이 그때의 공개일과 같으면 `NULL`(공개 때까지)로 저장한다.
    allowed: set[datetime | None] = set(accepted) if accepted else {w.deadline}
    reveals = {instant(r.json()["season"]["reveal_at"]) for r in rs if r.status_code == 200}
    if reveals & {d for d in accepted if d is not None}:
        allowed.add(None)
    stored = row["contribute_deadline"]
    assert stored in allowed, (stored, allowed, shown)
    got = aapi.get_season(w.owner.token, w.id).json()["season"]
    reveal = instant(got["reveal_at"])
    assert reveal == row["reveal_at"]
    assert instant(got["contribute_closes_at"]) <= reveal
    assert instant(got["contribute_closes_at"]) == (
        reveal if stored is None else min(stored, reveal)
    )


async def test_concurrent_deadline_changes_end_with_one_of_the_accepted_values(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    clock.set(AUTH_T0)
    w = make_cw(aapi)
    for i in range(ROUNDS):
        good: list[datetime | None] = [
            clock() + timedelta(days=k + 1, microseconds=i) for k in range(5)
        ]
        good.append(None)
        bad: list[datetime | None] = [clock(), w.reveal_at + US]
        sent = good + bad
        rs = run_concurrently([partial(put, aapi, w, d) for d in sent])
        assert [r.status_code for r in rs] == [200] * len(good) + [400] * len(bad), [
            r.text for r in rs
        ]
        await _judge(auth_db, aapi, w, sent, rs)


async def test_deadline_changes_racing_reveal_changes_never_end_after_reveal(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        early = clock() + 4 * DAY
        # 앞당긴 공개일보다 이른 마감, 같은 마감, 늦은 마감. 순서에 따라 늦은 것은 200이나 400이다.
        sent: list[datetime | None] = [
            early - DAY,
            early,
            early + timedelta(days=1, microseconds=i),
        ]
        calls: list[Callable[[], httpx.Response]] = [partial(put, aapi, w, d) for d in sent]
        for reveal in (early, w.reveal_at + DAY):
            calls.append(
                partial(aapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": reveal.isoformat()})
            )
        rs = run_concurrently(calls)
        # 공개일 두 요청과 앞당긴 공개일보다 늦지 않은 마감은 어느 순서든 받는다.
        assert [rs[k].status_code for k in (0, 1, 3, 4)] == [200] * 4, [r.text for r in rs]
        if rs[2].status_code != 200:
            assert_error(rs[2], 400, "invalid_contribute_closes_at")
        await _judge(auth_db, aapi, w, sent, rs)
