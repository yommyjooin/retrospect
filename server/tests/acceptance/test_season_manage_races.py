"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)"의 동시성 판정 넷(진짜 DB,
`503` 없음).

1. 보이는 답 0 검사(답 지우기·나만 보기): 링크 시즌에서(공개 전후 같다, 12-15 #420) X의 보이는 답이
   A와 B에 하나씩일 때,
   주인의 A 보관(또는 지우기)과 X의 B 답 지우기(또는 나만 보기)가 동시에 오면 정확히 하나가 `409`
   (`question_holds_last_visible_answer` 또는 `last_visible_answer`)이고, 끝난 뒤 X의 보이는 답은
   1개 이상.
2. 보이는 답 0 검사(답 작성, 4f3ef71): X에게 다른 답이 없을 때 주인의 A 보관(또는 지우기)과 X의 A 답
   작성이 동시에 오면 정확히 하나만 성공(보관 `409 question_holds_last_visible_answer` 또는 답 작성
   `400 invalid_question`). 끝난 뒤 숨긴 질문에 X의 답이 있으면 숨기기는 `409`였다.
3. 시즌 지우기 vs 답 작성: 끝난 뒤 시즌이 지운 시즌이면 남의 답 행이 없다. 지우기는 `204`·`409
   others_answered`, 답 작성은 `201`·`404`(또는 답 작성 계약의 다른 `4xx`).
4. 닫기 vs 답 작성: 닫기가 `200`(닫힘으로 바꿈)이면, 동시에 온 답 작성들이 끝난 뒤 그 시즌 답 행 중
   `created_at >= closed_at`인 것이 없다. 시계는 부를 때마다 1µs씩 앞으로 가서 순서가 시각에
   드러난다.

경쟁은 `run_concurrently`(같은 순간 출발)로 만들고 여러 번 되풀이한다. 판정은 어느 순서로 끝나도
참이어야 한다.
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

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock, run_concurrently
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory
from tests.acceptance.support_season_manage import (
    ARCHIVE,
    DELETE,
    HOLDS,
    Manage,
    answer_rows_full,
    make_mw,
    question_states,
    season_row,
    visible_answers_of,
)

ROUNDS = 6


def statuses(rs: list[httpx.Response]) -> list[tuple[int, str]]:
    return [(r.status_code, r.text) for r in rs]


class TickClock:
    """부를 때마다 1µs씩 앞으로 가는 시계(스레드 안전). 같은 시각이 두 번 나오지 않는다."""

    def __init__(self, start: datetime = AUTH_T0) -> None:
        self._lock = threading.Lock()
        self._now = start

    def __call__(self) -> datetime:
        with self._lock:
            self._now += timedelta(microseconds=1)
            return self._now

    def jump(self, to: datetime) -> None:
        with self._lock:
            self._now = max(self._now, to)


# ---------------------------------------------------------------- 1. 숨기기 vs 답 지우기·나만 보기


@pytest.mark.parametrize("phase", ["before-reveal", "at-reveal"])
@pytest.mark.parametrize("hide_how", ["delete-answer", "private-answer"])
@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
async def test_hiding_a_question_and_hiding_xs_other_answer_never_leave_x_at_zero(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str, hide_how: str, phase: str
) -> None:
    m = Manage(aapi)
    seen: set[str] = set()
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_mw(aapi, ["질문 A", "질문 B", "질문 C"])
        x = aapi.person(f"엑스{i}{uuid.uuid4().hex[:6]}")
        aapi.answer(x, w.code, w.q(0), "A 답")
        b = aapi.answer(x, w.code, w.q(1), "B 답")
        # 12-15 #420: 공개 전(1µs 전)에도 같은 판정이다.
        clock.set(
            w.reveal_at - (timedelta(microseconds=1) if phase == "before-reveal" else timedelta())
        )
        aapi.relogin(x)
        aapi.relogin(w.owner)
        hide_x: Callable[[], httpx.Response] = (
            partial(aapi.delete_answer, x.token, b["id"])
            if hide_how == "delete-answer"
            else partial(aapi.patch_answer, x.token, b["id"], {"is_private": True})
        )
        owner_call = partial(m.hide_question, action, w.owner.token, w.id, w.q(0))
        calls: list[Callable[[], httpx.Response]] = (
            [owner_call, hide_x] if i % 2 == 0 else [hide_x, owner_call]
        )
        rs = run_concurrently(calls)
        owner_r, x_r = (rs[0], rs[1]) if i % 2 == 0 else (rs[1], rs[0])
        assert 503 not in [r.status_code for r in rs], statuses(rs)
        conflicts = [r for r in rs if r.status_code == 409]
        assert len(conflicts) == 1, statuses(rs)
        assert owner_r.status_code in (200, 409), statuses(rs)
        assert x_r.status_code in (200, 204, 409), statuses(rs)
        assert conflicts[0].json() in ({"error": HOLDS}, {"error": "last_visible_answer"})
        if owner_r.status_code == 409:
            assert owner_r.json() == {"error": HOLDS}
            seen.add("owner-lost")
        else:
            assert x_r.json() == {"error": "last_visible_answer"}
            seen.add("x-lost")
        assert await visible_answers_of(auth_db, x.user_id, w.id) >= 1
    assert seen, "적어도 한 판정은 있었다"


# ---------------------------------------------------------------- 2. 숨기기 vs 그 질문에 답 작성


@pytest.mark.parametrize("phase", ["before-reveal", "after-reveal"])
@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
async def test_hiding_a_question_and_xs_first_answer_on_it_exactly_one_succeeds(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, action: str, phase: str
) -> None:
    m = Manage(aapi)
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_mw(aapi, ["질문 A", "질문 B"])
        x = aapi.person(f"엑스{i}{uuid.uuid4().hex[:6]}")
        if phase == "after-reveal":
            clock.set(w.reveal_at + timedelta(hours=1))
            aapi.relogin(x)
            aapi.relogin(w.owner)
        owner_call = partial(m.hide_question, action, w.owner.token, w.id, w.q(0))
        x_call = partial(aapi.post_answer, x.token, w.code, {"question_id": w.q(0), "body": "A"})
        rs = run_concurrently([owner_call, x_call] if i % 2 == 0 else [x_call, owner_call])
        owner_r, x_r = (rs[0], rs[1]) if i % 2 == 0 else (rs[1], rs[0])
        assert 503 not in [r.status_code for r in rs], statuses(rs)
        ok = [owner_r.status_code == 200, x_r.status_code == 201]
        assert sum(ok) == 1, statuses(rs)
        if owner_r.status_code == 200:
            assert x_r.status_code == 400 and x_r.json() == {"error": "invalid_question"}
        else:
            assert owner_r.status_code == 409 and owner_r.json() == {"error": HOLDS}
        rows = await answer_rows_full(auth_db, w.id)
        states = await question_states(auth_db, w.id)
        x_on_a = [r for r in rows if str(r["user_id"]) == x.user_id]
        if x_on_a:
            assert states[w.q(0)] == "visible"
            assert owner_r.status_code == 409
        else:
            assert states[w.q(0)] == ("archived" if action == ARCHIVE else "deleted")


# ---------------------------------------------------------------- 3. 시즌 지우기 vs 답 작성


async def test_deleting_a_season_and_answering_it_never_leave_others_answers_in_a_deleted_season(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    m = Manage(aapi)
    outcomes: set[tuple[int, int]] = set()
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_mw(aapi, ["질문 A", "질문 B"])
        guests = [aapi.person(f"손님{i}{j}{uuid.uuid4().hex[:6]}") for j in range(3)]
        calls: list[Callable[[], httpx.Response]] = [
            partial(aapi.post_answer, g.token, w.code, {"question_id": w.q(0), "body": "답"})
            for g in guests
        ]
        calls.insert(i % 4, partial(m.delete_season, w.owner.token, w.id))
        rs = run_concurrently(calls)
        del_r = rs[i % 4]
        answer_rs = [r for j, r in enumerate(rs) if j != i % 4]
        assert 503 not in [r.status_code for r in rs], statuses(rs)
        assert del_r.status_code in (204, 409), statuses(rs)
        if del_r.status_code == 409:
            assert del_r.json() == {"error": "others_answered"}
        for r in answer_rs:
            assert r.status_code == 201 or 400 <= r.status_code < 500, statuses(rs)
            if r.status_code == 404:
                assert r.json() == {"error": "not_found"}
        row = await season_row(auth_db, w.id)
        others = [
            r for r in await answer_rows_full(auth_db, w.id) if str(r["user_id"]) != w.owner.user_id
        ]
        if row["deleted_at"] is not None:
            assert del_r.status_code == 204
            assert others == [], others
            assert all(r.status_code != 201 for r in answer_rs), statuses(rs)
        else:
            assert del_r.status_code == 409
        outcomes.add((del_r.status_code, sum(r.status_code == 201 for r in answer_rs)))
    assert outcomes


# ---------------------------------------------------------------- 4. 닫기 vs 답 작성


@pytest.fixture
def tick() -> TickClock:
    return TickClock()


@pytest.fixture
def tapi(answer_app_factory: AnswerAppFactory, tick: TickClock) -> AnswerApi:
    return answer_app_factory(app_clock=tick)


async def test_after_a_close_no_answer_row_is_created_at_or_after_closed_at(
    tapi: AnswerApi, tick: TickClock, auth_db: Any
) -> None:
    m = Manage(tapi)
    for i in range(ROUNDS):
        w = make_mw(tapi, ["질문 A", "질문 B"])
        guests = [tapi.person(f"손님{i}{j}{uuid.uuid4().hex[:6]}") for j in range(4)]
        calls: list[Callable[[], httpx.Response]] = [
            partial(tapi.post_answer, g.token, w.code, {"question_id": w.q(j % 2), "body": "답"})
            for j, g in enumerate(guests)
        ]
        calls.insert(i % 5, partial(m.close, w.owner.token, w.id))
        rs = run_concurrently(calls)
        close_r = rs[i % 5]
        answer_rs = [r for j, r in enumerate(rs) if j != i % 5]
        assert 503 not in [r.status_code for r in rs], statuses(rs)
        assert close_r.status_code == 200, statuses(rs)
        assert close_r.json()["season"]["closed"] is True
        for r in answer_rs:
            assert r.status_code in (201, 409), statuses(rs)
            if r.status_code == 409:
                assert r.json() == {"error": "season_closed"}
        closed_at = (await season_row(auth_db, w.id))["closed_at"]
        assert closed_at is not None
        rows = await answer_rows_full(auth_db, w.id)
        assert all(r["created_at"] < closed_at for r in rows), (closed_at, rows)
        assert len(rows) == sum(r.status_code == 201 for r in answer_rs)
