"""계약: `docs/architecture/contracts/seasons.md` (#172) 동시성.

- `PUT /seasons/{season_id}/reveal-at`: 같은 시즌에 바꾸기가 동시에 여러 개 와도 응답은
  200·400·409뿐(503 아님), 끝난 뒤 저장된 reveal_at은 200을 받은 요청 중 하나의 값.
  바꾸기는 시즌 행을 잠근 뒤 clock()을 한 번 읽고 판단한다. 답 작성도 같은 잠금 아래에서
  reveal_at을 읽고 공개 전·공개를 판단한다(`contracts/answers.md` `POST /invites/{code}/answers`
  동시성). 판정: 바꾸기가 200이면, 모든 요청이 끝난 뒤 그 시즌에 공개 뒤 질문의 답 행이 없고
  공개 전 질문의 답 행은 모두 `created_at < reveal_at`(저장된 새 값)이다.
  #76 3덩어리부터 공개 전 질문은 공개 후에도 받으므로(`write_problem`), 바꾸기가 409(공개)여도
  공개 전 질문의 답은 201이다. 공개 뒤 질문의 답은 공개를 본 때만 201이다.
- `PUT /seasons/{season_id}/visibility`: "private"로 바꾸기와 다른 계정의 답 작성이 동시에 와도,
  끝난 뒤 시즌이 "private"이면 주인 아닌 계정의 답 행이 없다. 바꾸기는 200 또는 409
  others_answered, 답 작성은 201 또는 404(또는 답 작성 계약의 다른 4xx). 503은 없다.

답 작성과 바꾸기의 경쟁은 "공개 시각을 넘어가는 시계"로 만든다: 실제 시간(monotonic)으로 정한
순간 전에는 공개 1µs 전, 그 뒤에는 정확히 공개 시각을 돌려준다(뒤로 가지 않는다). 넘어가는
순간을 시행마다 조금씩 바꿔 여러 번 돌린다. 어느 순서로 끝나도 판정은 참이어야 한다.
"""

from __future__ import annotations

import asyncio
import random
import threading
import time
from collections.abc import Callable
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import AUTH_T0, instant, run_concurrently
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi, AnswerAppFactory
from tests.acceptance.support_settings import answer_rows, make_world, stored_season

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
TRIALS = 8


class SwitchClock:
    """`freeze(t)`면 늘 t. `arm(before, after, delay)`면 지금부터 delay초 뒤(monotonic)에
    before에서 after로 넘어간다. 여러 스레드에서 불려도 안전하고 뒤로 가지 않는다."""

    def __init__(self, start: datetime = AUTH_T0) -> None:
        self._lock = threading.Lock()
        self._before = start
        self._after: datetime | None = None
        self._switch_at: float | None = None

    def __call__(self) -> datetime:
        with self._lock:
            if self._switch_at is not None and time.monotonic() >= self._switch_at:
                assert self._after is not None
                return self._after
            return self._before

    @property
    def now(self) -> datetime:
        return self()

    def freeze(self, when: datetime) -> None:
        with self._lock:
            self._before, self._after, self._switch_at = when, None, None

    def arm(self, before: datetime, after: datetime, delay: float) -> None:
        with self._lock:
            self._before, self._after = before, after
            self._switch_at = time.monotonic() + delay


@pytest.fixture
def sclock() -> SwitchClock:
    return SwitchClock()


@pytest.fixture
def sapi(answer_app_factory: AnswerAppFactory, sclock: SwitchClock) -> AnswerApi:
    return answer_app_factory(app_clock=sclock)


def statuses(results: list[httpx.Response]) -> list[tuple[int, str]]:
    return [(r.status_code, r.text) for r in results]


# ---------------------------------------------------------------- 바꾸기끼리


async def test_concurrent_reveal_at_changes_end_with_one_of_the_accepted_values(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    sclock.freeze(AUTH_T0)
    w = make_world(sapi)
    for round_no in range(3):
        values = [AUTH_T0 + timedelta(days=3 + i, microseconds=round_no) for i in range(8)]
        bad = [AUTH_T0 + timedelta(minutes=30), AUTH_T0 + timedelta(days=400)]
        calls: list[Callable[[], httpx.Response]] = [
            partial(sapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": v.isoformat()})
            for v in [*values, *bad]
        ]
        results = run_concurrently(calls)
        codes = [r.status_code for r in results]
        assert set(codes) <= {200, 400, 409}, statuses(results)
        assert 503 not in codes
        assert codes[-2:] == [400, 400], statuses(results)
        accepted = {
            instant(r.json()["season"]["reveal_at"]) for r in results if r.status_code == 200
        }
        assert accepted, statuses(results)
        row = await stored_season(auth_db, w.id)
        assert row["reveal_at"] in accepted
        r = sapi.get_season(w.owner.token, w.id)
        got = instant(r.json()["season"]["reveal_at"])
        assert got == row["reveal_at"]
        assert instant(r.json()["season"]["contribute_closes_at"]) == got - timedelta(hours=72)


# ---------------------------------------------------------------- 바꾸기와 답 작성


async def test_a_reveal_at_change_and_answers_around_the_reveal_moment_serialize(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    rng = random.Random(172)  # noqa: S311 - 재현 가능한 시행 간격
    seen: set[int] = set()
    for _ in range(TRIALS):
        sclock.freeze(AUTH_T0)
        w = make_world(sapi)
        guest = sapi.person(f"손님{rng.randrange(10**9)}")
        late = sapi.person(f"늦게{rng.randrange(10**9)}")
        reveal = w.reveal_at
        new_reveal = reveal + DAY
        sclock.arm(reveal - US, reveal, delay=rng.uniform(0.0, 0.06))
        calls: list[Callable[[], httpx.Response]] = [
            partial(sapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()}),
            partial(
                sapi.post_answer, w.owner.token, w.code, {"question_id": w.q_after, "body": "뒤"}
            ),
            partial(
                sapi.post_answer, guest.token, w.code, {"question_id": w.q_before, "body": "앞"}
            ),
            partial(
                sapi.post_answer, late.token, w.code, {"question_id": w.q_before, "body": "막"}
            ),
        ]
        change, after_answer, *before_answers = run_concurrently(calls)
        assert change.status_code in (200, 409), change.text
        if change.status_code == 409:
            assert change.json() == {"error": "season_revealed"}
        # #76 3덩어리: 공개 전 질문은 공개 전에도 공개 시각에도 받는다(question_closed는 없다).
        for r in before_answers:
            assert r.status_code == 201, r.text
        assert after_answer.status_code in (201, 409), after_answer.text
        if after_answer.status_code == 409:
            assert after_answer.json() == {"error": "question_not_open"}, after_answer.text
        seen.add(change.status_code)
        row = await stored_season(auth_db, w.id)
        rows = await answer_rows(auth_db, w.id)
        assert len([a for a in rows if a["answer_phase"] == BEFORE]) == 2, rows
        if change.status_code == 200:
            # 바꾸기가 공개 전에 받아들여졌으면, 앞뒤 어느 답 작성도 공개를 보지 못했다.
            assert row["reveal_at"] == new_reveal
            assert after_answer.status_code == 409, after_answer.text
            assert [a for a in rows if a["answer_phase"] == AFTER] == [], rows
            for a in rows:
                assert a["answer_phase"] == BEFORE
                assert a["created_at"] < row["reveal_at"], (a, row["reveal_at"])
        else:
            assert row["reveal_at"] == reveal
        # 어느 경우든 공개 뒤 질문의 답은 저장된 공개일 이후에 쓰였다(공개 전으로 돌아가지 않는다).
        for a in rows:
            if a["answer_phase"] == AFTER:
                assert a["created_at"] >= row["reveal_at"], (a, row["reveal_at"])
    sclock.freeze(AUTH_T0)


class slow_season_updates:
    """`seasons` 행 UPDATE마다 `seconds`초 쉬는 트리거를 잠시 건다(바꾸기가 잠금을 오래 쥐게)."""

    def __init__(self, engine: Any, seconds: float) -> None:
        from app.db.models import Season

        self.engine = engine
        self.seconds = seconds
        self.table = engine.sync_engine.dialect.identifier_preparer.quote(Season.__table__.name)

    async def __aenter__(self) -> None:
        from sqlalchemy import text

        async with self.engine.begin() as conn:
            await conn.execute(
                text(
                    f"CREATE OR REPLACE FUNCTION {_SLOW_FN}() RETURNS trigger "
                    f"LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep({self.seconds}); "
                    "RETURN NEW; END $$"
                )
            )
            await conn.execute(
                text(
                    f"CREATE TRIGGER {_SLOW_FN} BEFORE UPDATE ON {self.table} "
                    f"FOR EACH ROW EXECUTE FUNCTION {_SLOW_FN}()"
                )
            )

    async def __aexit__(self, *exc: object) -> None:
        from sqlalchemy import text

        async with self.engine.begin() as conn:
            await conn.execute(text(f"DROP TRIGGER IF EXISTS {_SLOW_FN} ON {self.table}"))
            await conn.execute(text(f"DROP FUNCTION IF EXISTS {_SLOW_FN}()"))


_SLOW_FN = "retrospect_test_slow_season_update"


def _after(delay: float, call: Callable[[], httpx.Response]) -> Callable[[], httpx.Response]:
    def run() -> httpx.Response:
        time.sleep(delay)
        return call()

    return run


async def test_answers_starting_after_reveal_while_a_change_holds_the_season_use_its_new_value(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    # 바꾸기가 공개 1µs 전 시각으로 받아들여진 뒤 시즌 행을 고치는 동안(트리거로 늦춘다) 시계가
    # 공개 시각으로 넘어가고, 그때 시작한 답 작성은 바꾸기가 끝난 뒤의 reveal_at(새 값)으로
    # 판단해야 한다.
    # 바꾸기가 공개 뒤 시각을 읽었으면 409이고 판정은 그대로 참이다.
    for trial in range(3):
        sclock.freeze(AUTH_T0)
        w = make_world(sapi)
        guest = sapi.person(f"느린{trial}{w.id[:6]}")
        reveal = w.reveal_at
        new_reveal = reveal + DAY
        async with slow_season_updates(auth_db, 0.6):
            sclock.arm(reveal - US, reveal, delay=0.15)
            calls: list[Callable[[], httpx.Response]] = [
                partial(
                    sapi.put_reveal_at,
                    w.owner.token,
                    w.id,
                    {"reveal_at": new_reveal.isoformat()},
                ),
                _after(
                    0.3,
                    partial(
                        sapi.post_answer,
                        w.owner.token,
                        w.code,
                        {"question_id": w.q_after, "body": "뒤"},
                    ),
                ),
                _after(
                    0.3,
                    partial(
                        sapi.post_answer,
                        guest.token,
                        w.code,
                        {"question_id": w.q_before, "body": "앞"},
                    ),
                ),
            ]
            change, after_answer, before_answer = run_concurrently(calls)
        assert change.status_code in (200, 409), change.text
        rows = await answer_rows(auth_db, w.id)
        row = await stored_season(auth_db, w.id)
        if change.status_code == 200:
            assert row["reveal_at"] == new_reveal
            assert after_answer.status_code == 409, after_answer.text
            assert after_answer.json() == {"error": "question_not_open"}
            assert before_answer.status_code == 201, before_answer.text
            assert [a for a in rows if a["answer_phase"] == AFTER] == [], rows
            assert all(a["created_at"] < new_reveal for a in rows), rows
        else:
            assert row["reveal_at"] == reveal
    sclock.freeze(AUTH_T0)


class slow_answer_inserts:
    """`answers` INSERT마다 `seconds`초 쉬는 트리거를 잠시 건다(답 작성이 잠금을 오래 쥐게)."""

    def __init__(self, engine: Any, seconds: float) -> None:
        from app.db.models import Answer

        self.engine = engine
        self.seconds = seconds
        self.table = engine.sync_engine.dialect.identifier_preparer.quote(Answer.__table__.name)

    async def __aenter__(self) -> None:
        from sqlalchemy import text

        async with self.engine.begin() as conn:
            await conn.execute(
                text(
                    f"CREATE OR REPLACE FUNCTION {_SLOW_ANSWER_FN}() RETURNS trigger "
                    f"LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep({self.seconds}); "
                    "RETURN NEW; END $$"
                )
            )
            await conn.execute(
                text(
                    f"CREATE TRIGGER {_SLOW_ANSWER_FN} BEFORE INSERT ON {self.table} "
                    f"FOR EACH ROW EXECUTE FUNCTION {_SLOW_ANSWER_FN}()"
                )
            )

    async def __aexit__(self, *exc: object) -> None:
        from sqlalchemy import text

        async with self.engine.begin() as conn:
            await conn.execute(text(f"DROP TRIGGER IF EXISTS {_SLOW_ANSWER_FN} ON {self.table}"))
            await conn.execute(text(f"DROP FUNCTION IF EXISTS {_SLOW_ANSWER_FN}()"))


_SLOW_ANSWER_FN = "retrospect_test_slow_answer_insert"


async def test_a_change_that_waits_behind_an_after_reveal_answer_judges_reveal_after_the_wait(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    # 바꾸기는 시즌을 잠근 "뒤" clock()을 읽는다. 바꾸기 요청을 공개 1µs 전에 시작시키고, 시작
    # 직후에는 주인 계정 행을 테스트가 잠깐 쥐어(구현이 계정 행을 잠그면) 늦춘다. 그사이 공개
    # 시각이 되고 참여자의 공개 뒤 답이 시즌 잠금을 쥔 채 저장된다(트리거로 늦춘다). 바꾸기가
    # 공개 전 시각으로 판단해 200이 되면 공개 뒤 답 행이 남은 채 공개 전으로 돌아간다(판정 위반).
    from sqlalchemy import text

    from app.db.models import User

    users = auth_db.sync_engine.dialect.identifier_preparer.quote(User.__table__.name)
    for trial in range(3):
        sclock.freeze(AUTH_T0)
        w = make_world(sapi)
        p = sapi.person(f"참여{trial}{w.id[:6]}")
        sapi.answer(p, w.code, w.q_before, "앞")
        reveal = w.reveal_at
        new_reveal = reveal + DAY
        calls: list[Callable[[], httpx.Response]] = [
            partial(sapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()}),
            _after(
                0.2,
                partial(
                    sapi.post_answer, p.token, w.code, {"question_id": w.q_after, "body": "뒤"}
                ),
            ),
        ]
        async with slow_answer_inserts(auth_db, 0.5):
            holder = await auth_db.connect()
            try:
                await holder.begin()
                await holder.execute(
                    text(f"SELECT id FROM {users} WHERE id = :id FOR UPDATE"),  # noqa: S608
                    {"id": w.owner.user_id},
                )
                sclock.arm(reveal - US, reveal, delay=0.1)
                pending = asyncio.ensure_future(asyncio.to_thread(run_concurrently, calls))
                await asyncio.sleep(0.4)
                await holder.commit()
                change, answer = await pending
            finally:
                await holder.close()
        assert change.status_code in (200, 409), change.text
        assert answer.status_code in (201, 409), answer.text
        rows = await answer_rows(auth_db, w.id)
        row = await stored_season(auth_db, w.id)
        if change.status_code == 200:
            assert row["reveal_at"] == new_reveal
            assert [a for a in rows if a["answer_phase"] == AFTER] == [], rows
        else:
            assert change.json() == {"error": "season_revealed"}
            assert row["reveal_at"] == reveal
    sclock.freeze(AUTH_T0)


async def test_a_reveal_at_change_just_before_reveal_and_a_before_answer_both_succeed(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    sclock.freeze(AUTH_T0)
    w = make_world(sapi)
    guests = [sapi.person(f"동시{i}{w.id[:4]}") for i in range(4)]
    sclock.freeze(w.reveal_at - US)
    new_reveal = w.reveal_at - US + timedelta(hours=1)
    calls: list[Callable[[], httpx.Response]] = [
        partial(sapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()}),
        *[
            partial(sapi.post_answer, g.token, w.code, {"question_id": w.q_before, "body": "앞"})
            for g in guests
        ],
    ]
    results = run_concurrently(calls)
    assert [r.status_code for r in results] == [200, 201, 201, 201, 201], statuses(results)
    rows = await answer_rows(auth_db, w.id)
    assert len(rows) == 4
    assert all(r["created_at"] < new_reveal for r in rows)


# ---------------------------------------------------------------- private 바꾸기와 남의 답


async def test_making_private_while_others_answer_never_leaves_others_answers_in_a_private_season(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    rng = random.Random(1720)  # noqa: S311 - 재현 가능한 이름
    outcomes: set[tuple[int, int]] = set()
    for trial in range(TRIALS):
        sclock.freeze(AUTH_T0)
        w = make_world(sapi)
        sapi.answer(w.owner, w.code, w.q_before, "주인 답")
        guests = [sapi.person(f"남{trial}x{i}{rng.randrange(10**6)}") for i in range(3)]
        calls: list[Callable[[], httpx.Response]] = [
            partial(sapi.put_visibility, w.owner.token, w.id, {"visibility": "private"}),
            *[
                partial(
                    sapi.post_answer, g.token, w.code, {"question_id": w.q_before, "body": "남"}
                )
                for g in guests
            ],
        ]
        if trial % 2:
            calls.reverse()
        results = run_concurrently(calls)
        change = next(r for r in results if r.request.url.path.endswith("/visibility"))
        answers = [r for r in results if r is not change]
        assert change.status_code in (200, 409), change.text
        if change.status_code == 409:
            assert change.json() == {"error": "others_answered"}
        for r in answers:
            assert r.status_code != 503, r.text
            assert r.status_code in (201, 404) or 400 <= r.status_code < 500, r.text
            if r.status_code == 404:
                assert r.json() == {"error": "not_found"}
        row = await stored_season(auth_db, w.id)
        rows = await answer_rows(auth_db, w.id)
        others = [r for r in rows if str(r["user_id"]) != w.owner.user_id]
        if row["visibility"] == "private":
            assert others == [], others
            assert change.status_code == 200
            assert all(r.status_code != 201 for r in answers), statuses(answers)
        else:
            assert change.status_code == 409
            assert len(others) == sum(r.status_code == 201 for r in answers) >= 1
        outcomes.add((change.status_code, sum(r.status_code == 201 for r in answers)))
    assert outcomes


async def test_concurrent_private_and_link_changes_never_503(
    sapi: AnswerApi, sclock: SwitchClock, auth_db: Any
) -> None:
    sclock.freeze(AUTH_T0)
    w = make_world(sapi)
    calls: list[Callable[[], httpx.Response]] = [
        partial(sapi.put_visibility, w.owner.token, w.id, {"visibility": v})
        for v in ("private", "link") * 4
    ]
    results = run_concurrently(calls)
    assert [r.status_code for r in results] == [200] * 8, statuses(results)
    row = await stored_season(auth_db, w.id)
    assert row["visibility"] in ("private", "link")
