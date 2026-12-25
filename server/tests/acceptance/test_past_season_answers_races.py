"""계약: `docs/architecture/contracts/answers.md` "지난 시즌 (#293)"의 잠금.

`POST`·`PATCH`는 시즌 행 잠금 아래에서 읽은 `reveal_at`·전환 간격과, 잠금을 얻은 뒤의 `clock()`으로
지난 시즌인지 판단한다. 그래서 전환일 바꾸기의 앞이나 뒤에 일어난 것처럼 끝난다.

방법: 테스트 연결이 시즌 행을 `FOR UPDATE`로 쥔 동안 요청을 보내고, 그 요청이 잠금을 기다리는 것을
DB에서 본 뒤 시계나 시즌 행을 바꾸고 커밋한다. 시간 간격으로 순서를 맞추지 않는다.
"""

from __future__ import annotations

import threading
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import AUTH_T0, run_concurrently
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory, assert_error
from tests.acceptance.support_contribute import hold_season_row, in_thread, wait_for_lock
from tests.acceptance.support_past import SEASON_PAST, PastWorld, make_past_world
from tests.acceptance.support_season_manage import answer_rows_full
from tests.acceptance.support_zones import DAY, HOUR, US, put_past

KINDS = ["post", "patch"]


def request_of(w: PastWorld, kind: str) -> Callable[[], httpx.Response]:
    if kind == "post":
        return partial(w.post, w.b, 1, "경쟁 답")
    return partial(w.patch, w.a, "a0", {"body": "경쟁 고침"})


def assert_accepted(r: httpx.Response, kind: str) -> None:
    assert r.status_code == (201 if kind == "post" else 200), r.text


async def send_behind_a_lock(
    engine: Any,
    w: PastWorld,
    kind: str,
    *,
    clock_to: datetime | None = None,
    **columns: Any,
) -> httpx.Response:
    """잠금을 기다리는 요청 앞에서 시즌 행(`columns`)과 시계를 바꾸고 커밋한다."""
    async with hold_season_row(engine, w.id) as conn:
        call = in_thread(request_of(w, kind))
        assert await wait_for_lock(engine, call), "요청이 시즌 행 잠금을 기다리지 않는다"
        for name, value in columns.items():
            assert name in {"past_season_interval", "reveal_at"}, name
            await conn.execute(
                text(f"UPDATE seasons SET {name} = :v WHERE id = :id"),  # noqa: S608 - 위에서 거른다
                {"v": value, "id": uuid.UUID(w.id)},
            )
        if clock_to is not None:
            w.api.clock.set(clock_to)
    return await call


@pytest.mark.parametrize("kind", KINDS)
async def test_a_write_that_got_the_lock_after_the_past_time_is_refused(
    aapi: AnswerApi, auth_db: Any, kind: str
) -> None:
    w = make_past_world(aapi)
    before = await answer_rows_full(auth_db, w.id)
    w.go(w.past_at - US)
    r = await send_behind_a_lock(auth_db, w, kind, clock_to=w.past_at)
    assert_error(r, 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


@pytest.mark.parametrize("kind", KINDS)
async def test_a_write_waiting_behind_a_later_past_time_is_accepted(
    aapi: AnswerApi, auth_db: Any, kind: str
) -> None:
    # 바꾸기가 먼저 잠갔다: 옛 간격(14일)으로는 지난 시즌, 새 간격(30일)으로는 아니다.
    w = make_past_world(aapi)
    w.go(w.past_at - US)
    r = await send_behind_a_lock(
        auth_db, w, kind, clock_to=w.past_at + HOUR, past_season_interval=30 * DAY
    )
    assert_accepted(r, kind)


@pytest.mark.parametrize("kind", KINDS)
async def test_a_write_waiting_behind_an_earlier_past_time_is_refused(
    aapi: AnswerApi, auth_db: Any, kind: str
) -> None:
    # 공개 5일 뒤에 전환일을 1시간 뒤로 당겼고, 요청이 잠금을 얻었을 때 그 시각이 됐다.
    w = make_past_world(aapi)
    before = await answer_rows_full(auth_db, w.id)
    now = w.reveal_at + 5 * DAY
    w.go(now)
    r = await send_behind_a_lock(
        auth_db, w, kind, clock_to=now + HOUR, past_season_interval=5 * DAY + HOUR
    )
    assert_error(r, 409, SEASON_PAST)
    assert await answer_rows_full(auth_db, w.id) == before


@pytest.mark.parametrize("kind", KINDS)
async def test_a_write_waiting_behind_a_later_reveal_day_uses_the_new_reveal_day(
    aapi: AnswerApi, auth_db: Any, kind: str
) -> None:
    w = make_past_world(aapi, interval=DAY)
    w.go(w.reveal_at - US)
    r = await send_behind_a_lock(
        auth_db, w, kind, clock_to=w.past_at, reveal_at=w.reveal_at + 7 * DAY
    )
    assert_accepted(r, kind)


# ---------------------------------------------------------------- 진짜 경쟁


class StepClock:
    """부를 때마다 1µs씩 앞으로 가는 시계. 잠근 순서가 시각에 드러난다."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._now = AUTH_T0

    def __call__(self) -> datetime:
        with self._lock:
            self._now += US
            return self._now

    def set(self, when: datetime) -> datetime:
        with self._lock:
            self._now = when
            return when


@pytest.mark.parametrize("kind", KINDS)
async def test_when_moving_the_past_time_later_wins_the_concurrent_write_is_accepted_too(
    answer_app_factory: AnswerAppFactory, auth_db: Any, kind: str
) -> None:
    # 시각이 잠근 순서대로 오르므로, 바꾸기가 200이면 쓰기는 그 앞(아직 아님)이거나 뒤(미뤄짐)다.
    # 쓰기가 409면 그보다 뒤에 잠근 바꾸기도 409다.
    api = answer_app_factory(app_clock=StepClock())
    for lead in range(1, 9):
        w = make_past_world(api)
        w.go(w.past_at - timedelta(minutes=1))
        api.clock.set(w.past_at - lead * US)
        change = partial(put_past, api, w.owner.token, w.id, w.past_at + 10 * DAY)
        write = request_of(w, kind)
        calls: list[Callable[[], httpx.Response]] = [change, write] if lead % 2 else [write, change]
        rs = run_concurrently(calls)
        changed, written = (rs[0], rs[1]) if lead % 2 else (rs[1], rs[0])
        assert changed.status_code in (200, 409), changed.text
        if written.status_code == 409:
            assert_error(written, 409, SEASON_PAST)
        else:
            assert_accepted(written, kind)
        if changed.status_code == 200:
            assert_accepted(written, kind)
        rows = await answer_rows_full(auth_db, w.id)
        wrote = any(row["body"].startswith("경쟁") for row in rows)
        assert wrote is (written.status_code != 409)
        api.clock.set(AUTH_T0 + lead * DAY)
