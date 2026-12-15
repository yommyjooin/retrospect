"""계약: `docs/architecture/contracts/reveal-job.md` (#173) 동시성.

- `run_reveal`이 동시에 여러 번 돌아도 시즌마다 `roster_fixed_at`은 한 번만 정해지고 명단 행이
  겹치거나 빠지지 않는다. `seasons_fixed` 합은 대상 시즌 수와 같다. 예외가 나지 않는다.
- 답 작성·수정·삭제는 고정 뒤에도 받는다(12-10 대표 결정 A). 어느 쓰기도 `503`이 아니다.
  각 쓰기는 고정의 앞이나 뒤 중 하나에 일어난 것처럼 끝난다(판정, 모두 끝난 뒤):
  - `201`이 고정보다 먼저 끝났고 지워지지 않았으며 `created_at < reveal_at`이면 명단에 있다.
  - 고정보다 먼저 `204`로 지운 답은 `first_answered_at`에 들지 않는다(12-15 #420: 링크 시즌의
    마지막 보이는 답은 지울 수 없으므로, 보이는 답 둘 중 이른 것을 지운다).
  - (12-15 #420) 나만 보는 답만 있는 계정(DB로 준비)의 다시 남기기(`PATCH` `is_private: false`,
    `200`)가 고정보다 먼저 끝나면 명단에 있고, 고정 뒤에 끝나면 명단에 없다.
  - 고정 뒤에 끝난 쓰기는 명단 행과 `roster_fixed_at`을 바꾸지 않는다.
  "고정보다 먼저/뒤"는 실제 시각 순서로 판정한다: 작업을 부르기 전에 응답이 끝난 쓰기는 고정보다
  먼저, 작업이 돌아온 뒤에 시작한 쓰기는 고정보다 뒤다. 겹친 쓰기는 어느 쪽이어도 되지만, 명단은
  고정 시점 DB 상태의 함수여야 한다(명단의 `first_answered_at`이 그 계정의 답 `created_at`).
- 시즌 잠금 대기 상한(1.5초): 다른 연결이 그 시즌 행을 `FOR UPDATE`로 계속 쥐고 있어도
  `run_reveal`은 예외 없이 끝나고, 그 시즌은 고정되지 않으며, 다른 대상 시즌은 고정된다.
- 계정 삭제·시즌 삭제와 동시에 돌 때: `run_reveal`은 예외 없이 끝나고, 삭제 응답은 `503`이
  아니다. 끝난 뒤 지워진 계정·시즌의 명단 행은 없다. 넘긴 시즌은 다음 실행이 고정한다.

작업은 자기 엔진·이벤트 루프로 다른 스레드에서 돈다. API 앱은 공개 1µs 전 시계, 작업은 공개
시각 시계를 쓴다(작업과 API 서버의 시계가 조금 다른 실제 상황). 경쟁은 확률적이라 여러 판 겨룬다.
"""

from __future__ import annotations

import asyncio
import random
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
from sqlalchemy import text

# isort: split
from tests.acceptance.support import instant, run_concurrently
from tests.acceptance.support_answers import Person
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_reveal import (
    JOB_T0,
    US,
    RevealWorld,
    fixed_at,
    fixed_clock,
    roster,
    roster_users,
    run_reveal_blocking,
    seed_answer,
    seed_season,
    seed_user,
)
from tests.acceptance.support_visible import LAST_VISIBLE, force_private

HOUR = timedelta(hours=1)
ROUNDS = 5


async def owner_of(engine: Any, season_id: uuid.UUID) -> uuid.UUID | None:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                text("SELECT owner_user_id FROM seasons WHERE id = :s"), {"s": season_id}
            )
        ).one()
        owner: uuid.UUID | None = row[0]
        return owner


def _codes(results: list[Any]) -> list[tuple[int, str]]:
    return [(r.status_code, r.text) for r in results if isinstance(r, httpx.Response)]


# ---------------------------------------------------------------- 작업끼리


async def test_overlapping_runs_fix_each_season_once_and_their_counts_add_up(
    auth_db: Any, migrated: str
) -> None:
    rng = random.Random(173)  # noqa: S311 - 재현 가능한 배치
    for round_no in range(3):
        now = JOB_T0 + round_no * 1000 * HOUR
        w = RevealWorld()
        users = [await seed_user(auth_db) for _ in range(5)]
        for i in range(24):
            s = w.add_season(
                await seed_season(
                    auth_db, reveal_at=now - (i + 1) * US, owner=users[i % 5] if i % 4 else None
                )
            )
            for u in rng.sample(users, rng.randrange(0, 4)):
                at = s.reveal_at - rng.randrange(1, 10**9) * US
                await seed_answer(auth_db, s.q_before, u, at)
                w.add_answer(s.id, u, at)
        due = w.due(now)
        expected = w.expected(due)
        calls: list[Callable[[], Any]] = [
            partial(run_reveal_blocking, migrated, fixed_clock(now), batch_size=b)
            for b in (1, 2, 3, 5, 100)
        ]
        results = run_concurrently(calls)
        assert sum(r.seasons_fixed for r in results) == len(due) == 24
        assert sum(r.roster_rows for r in results) == len(expected)
        assert {r for r in await roster(auth_db) if r[0] in due} == expected
        fixed = await fixed_at(auth_db)
        assert all(fixed[sid] == now for sid in due)


# ---------------------------------------------------------------- 답 작성·삭제와 함께


def _world(
    api: DeleteApi, tag: str, *, extra_before: bool = False
) -> tuple[dict[str, Any], Person, str, str, datetime]:
    owner = api.person(f"주{tag}")
    questions: list[Any] = [
        "공개 전 질문",
        {"text": "공개 뒤 질문", "answer_phase": "after_reveal"},
    ]
    if extra_before:
        questions.append("공개 전 둘째 질문")
    season = api.new_season(owner, questions, reveal_at=api.clock() + 2 * HOUR)
    q_before = season["questions"][0]["id"]
    q_after = season["questions"][1]["id"]
    return season, owner, q_before, q_after, instant(season["reveal_at"])


@dataclass
class Timed:
    """한 호출의 실제 시각 구간(`time.monotonic`)과 결과."""

    started: float
    ended: float
    result: Any


def timed(fn: Callable[[], Any], delay: float) -> Callable[[], Timed]:
    def go() -> Timed:
        time.sleep(delay)
        started = time.monotonic()
        result = fn()
        return Timed(started, time.monotonic(), result)

    return go


def split_by_job(writes: list[Timed], job: Timed) -> tuple[list[int], list[int]]:
    """작업을 부르기 전에 끝난 쓰기(고정보다 먼저)와 작업이 돌아온 뒤 시작한 쓰기(고정보다 뒤)의
    번호."""
    before = [i for i, w in enumerate(writes) if w.ended < job.started]
    after = [i for i, w in enumerate(writes) if w.started > job.ended]
    return before, after


async def roster_rows_of(engine: Any, season_id: uuid.UUID) -> dict[uuid.UUID, datetime]:
    return {u: at for s, u, at in await roster(engine) if s == season_id}


WRITERS = 8
# 쓰기는 0~0.6초에 흩어 놓고 작업은 그 가운데쯤 부른다. 판마다 고정보다 먼저 끝난 쓰기와 고정 뒤
# 시작한 쓰기가 생기게 한다.
WRITE_SPREAD = 0.6
JOB_DELAY = (0.2, 0.35)


async def test_answers_written_while_the_job_runs_are_on_the_roster_iff_they_got_201_before_it(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    rng = random.Random(1731)  # noqa: S311
    seen_before = seen_after = 0
    for round_no in range(ROUNDS):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        season, _owner, q_before, _q_after, reveal = _world(dapi, tag)
        code = season["invite_code"]
        early = dapi.person(f"먼저{tag}")
        early_answer = dapi.answer(early, code, q_before, "먼저 남긴 답")
        writers = [dapi.person(f"쓴{tag}{i}") for i in range(WRITERS)]
        dapi.clock.set(reveal - US)
        calls: list[Callable[[], Timed]] = [
            timed(
                partial(
                    dapi.post_answer, p.token, code, {"question_id": q_before, "body": "막 남김"}
                ),
                rng.uniform(0, WRITE_SPREAD),
            )
            for p in writers
        ]
        calls.append(
            timed(
                partial(run_reveal_blocking, migrated, fixed_clock(reveal)),
                rng.uniform(*JOB_DELAY),
            )
        )
        results = run_concurrently(calls)
        writes, job = results[:-1], results[-1]
        responses: list[httpx.Response] = [w.result for w in writes]
        # 고정 뒤에도 받는다. 409도 503도 없다.
        assert [r.status_code for r in responses] == [201] * WRITERS, _codes(responses)
        created = {
            uuid.UUID(p.user_id): instant(r.json()["answer"]["created_at"])
            for p, r in zip(writers, responses, strict=True)
        }
        assert all(at < reveal for at in created.values()), created
        sid = uuid.UUID(season["id"])
        assert (await fixed_at(auth_db))[sid] == reveal
        rows = await roster_rows_of(auth_db, sid)
        early_id = uuid.UUID(early.user_id)
        # 명단은 고정 시점 DB 상태의 함수: 그때 있던 답의 계정과 그 답의 created_at만.
        assert rows.get(early_id) == instant(early_answer["created_at"])
        assert set(rows) <= {early_id} | set(created), rows
        for uid, at in rows.items():
            if uid != early_id:
                assert at == created[uid], (uid, at, created[uid])
        before, after = split_by_job(writes, job)
        ids = [uuid.UUID(p.user_id) for p in writers]
        for i in before:
            assert ids[i] in rows, f"작업 전에 201을 받은 쓰기 {i}가 명단에 없다"
        for i in after:
            assert ids[i] not in rows, f"작업이 끝난 뒤 시작한 쓰기 {i}가 명단에 있다"
        seen_before += len(before)
        seen_after += len(after)
        # 고정 뒤의 쓰기(작성·고치기·지우기)는 명단과 roster_fixed_at을 바꾸지 않는다.
        snapshot = (await roster(auth_db), await fixed_at(auth_db))
        late = dapi.person(f"늦은{tag}")
        r = dapi.post_answer(late.token, code, {"question_id": q_before, "body": "늦은 답"})
        assert r.status_code == 201, r.text
        assert (
            dapi.patch_answer(early.token, early_answer["id"], {"body": "고침"}).status_code == 200
        )
        # 하나뿐인 보이는 답은 고정 뒤·공개 시각 전에도 지울 수 없다(12-15 #420).
        gone = dapi.delete_answer(early.token, early_answer["id"])
        assert (gone.status_code, gone.json()) == (409, {"error": LAST_VISIBLE}), gone.text
        assert (await roster(auth_db), await fixed_at(auth_db)) == snapshot
        dapi.clock.set(reveal + HOUR)
    # 판정의 두 쪽이 모두 실제로 겨뤄졌는지(아니면 이 테스트는 아무것도 가르지 못한다).
    assert seen_before > 0, "작업 전에 끝난 쓰기가 한 번도 없었다"
    assert seen_after > 0, "작업 뒤에 시작한 쓰기가 한 번도 없었다"


async def test_earlier_answers_deleted_while_the_job_runs_leave_first_answered_at_iff_204_before_it(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    # 12-15 #420: 마지막 보이는 답은 지울 수 없으므로 계정마다 보이는 답을 둘 두고 이른 것을 지운다.
    # 고정보다 먼저 지워졌으면 first_answered_at은 남은(늦은) 답의 시각, 고정 뒤면 이른 답의 시각.
    rng = random.Random(1732)  # noqa: S311
    seen_before = seen_after = 0
    for round_no in range(ROUNDS):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        season, _owner, q_before, _q_after, reveal = _world(dapi, tag, extra_before=True)
        q_second = season["questions"][2]["id"]
        code = season["invite_code"]
        people = [dapi.person(f"지울{tag}{i}") for i in range(WRITERS)]
        firsts = [dapi.answer(p, code, q_before, f"지울 답 {i}") for i, p in enumerate(people)]
        dapi.clock.advance(timedelta(seconds=1))
        seconds = [dapi.answer(p, code, q_second, f"남을 답 {i}") for i, p in enumerate(people)]
        dapi.clock.set(reveal - US)
        calls: list[Callable[[], Timed]] = [
            timed(partial(dapi.delete_answer, p.token, a["id"]), rng.uniform(0, WRITE_SPREAD))
            for p, a in zip(people, firsts, strict=True)
        ]
        calls.append(
            timed(
                partial(run_reveal_blocking, migrated, fixed_clock(reveal)),
                rng.uniform(*JOB_DELAY),
            )
        )
        results = run_concurrently(calls)
        writes, job = results[:-1], results[-1]
        responses: list[httpx.Response] = [w.result for w in writes]
        assert [r.status_code for r in responses] == [204] * WRITERS, _codes(responses)
        sid = uuid.UUID(season["id"])
        assert (await fixed_at(auth_db))[sid] == reveal
        rows = await roster_rows_of(auth_db, sid)
        ids = [uuid.UUID(p.user_id) for p in people]
        early_at = [instant(a["created_at"]) for a in firsts]
        late_at = [instant(a["created_at"]) for a in seconds]
        # 모두 보이는 답이 남아 있으니 모두 명단에 있다. 시각은 고정 시점 DB 상태의 함수.
        assert set(rows) == set(ids), rows
        for i, uid in enumerate(ids):
            assert rows[uid] in (early_at[i], late_at[i]), (uid, rows[uid])
        before, after = split_by_job(writes, job)
        for i in before:
            assert rows[ids[i]] == late_at[i], f"작업 전에 204를 받은 지우기 {i}의 답 시각이 남았다"
        for i in after:
            assert rows[ids[i]] == early_at[i], f"작업 뒤에 시작한 지우기 {i}가 명단을 바꿨다"
        seen_before += len(before)
        seen_after += len(after)
        dapi.clock.set(reveal + HOUR)
    assert seen_before > 0, "작업 전에 끝난 지우기가 한 번도 없었다"
    assert seen_after > 0, "작업 뒤에 시작한 지우기가 한 번도 없었다"


async def test_sharing_again_while_the_job_runs_is_on_the_roster_iff_200_before_it(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    # 12-15 #420(reveal-job): 나만 보는 답만 있는 계정(배포 전 데이터, DB로 준비)의 다시 남기기가
    # 고정보다 먼저 끝나면 명단에 있고(first_answered_at = 그 답의 created_at), 고정 뒤면 없다.
    rng = random.Random(1733)  # noqa: S311
    seen_before = seen_after = 0
    for round_no in range(ROUNDS):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        season, _owner, q_before, _q_after, reveal = _world(dapi, tag)
        code = season["invite_code"]
        people = [dapi.person(f"다시{tag}{i}") for i in range(WRITERS)]
        answers = [dapi.answer(p, code, q_before, f"숨긴 답 {i}") for i, p in enumerate(people)]
        for a in answers:
            await force_private(auth_db, a["id"])
        dapi.clock.set(reveal - US)
        calls: list[Callable[[], Timed]] = [
            timed(
                partial(dapi.patch_answer, p.token, a["id"], {"is_private": False}),
                rng.uniform(0, WRITE_SPREAD),
            )
            for p, a in zip(people, answers, strict=True)
        ]
        calls.append(
            timed(
                partial(run_reveal_blocking, migrated, fixed_clock(reveal)),
                rng.uniform(*JOB_DELAY),
            )
        )
        results = run_concurrently(calls)
        writes, job = results[:-1], results[-1]
        responses: list[httpx.Response] = [w.result for w in writes]
        assert [r.status_code for r in responses] == [200] * WRITERS, _codes(responses)
        sid = uuid.UUID(season["id"])
        assert (await fixed_at(auth_db))[sid] == reveal
        rows = await roster_rows_of(auth_db, sid)
        ids = [uuid.UUID(p.user_id) for p in people]
        created = {
            uuid.UUID(p.user_id): instant(a["created_at"])
            for p, a in zip(people, answers, strict=True)
        }
        assert set(rows) <= set(ids), rows
        for uid, at in rows.items():
            assert at == created[uid], (uid, at, created[uid])
        before, after = split_by_job(writes, job)
        for i in before:
            assert ids[i] in rows, f"작업 전에 200을 받은 다시 남기기 {i}의 계정이 명단에 없다"
        for i in after:
            assert ids[i] not in rows, f"작업 뒤에 시작한 다시 남기기 {i}의 계정이 명단에 있다"
        seen_before += len(before)
        seen_after += len(after)
        dapi.clock.set(reveal + HOUR)
    assert seen_before > 0, "작업 전에 끝난 다시 남기기가 한 번도 없었다"
    assert seen_after > 0, "작업 뒤에 시작한 다시 남기기가 한 번도 없었다"


async def test_answer_edits_while_the_job_runs_are_never_503(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    for round_no in range(3):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        season, _owner, q_before, _q_after, reveal = _world(dapi, tag)
        code = season["invite_code"]
        people = [dapi.person(f"고칠{tag}{i}") for i in range(4)]
        answers = [dapi.answer(p, code, q_before, "고칠 답") for p in people]
        dapi.clock.set(reveal - US)
        calls: list[Callable[[], Any]] = [
            partial(dapi.patch_answer, p.token, a["id"], {"body": "고친 답"})
            for p, a in zip(people, answers, strict=True)
        ]
        calls.append(partial(run_reveal_blocking, migrated, fixed_clock(reveal)))
        results = run_concurrently(calls)
        responses: list[httpx.Response] = results[:-1]
        # 고치기는 고정 앞이든 뒤든 받는다(`answer_locked`는 없다, #181·결정 A).
        assert [r.status_code for r in responses] == [200] * 4, _codes(responses)
        sid = uuid.UUID(season["id"])
        assert await roster_users(auth_db, sid) == {uuid.UUID(p.user_id) for p in people}
        assert (await fixed_at(auth_db))[sid] == reveal
        dapi.clock.set(reveal + HOUR)


# ---------------------------------------------------------------- 계정·시즌 삭제와 함께


async def test_account_and_season_deletion_while_the_job_runs_leaves_no_roster_rows_for_them(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    rng = random.Random(1733)  # noqa: S311
    for round_no in range(ROUNDS):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        # s_alone: 주인과 leaver만 답한 시즌. 두 계정 삭제가 끝나는 순서에 따라 정당한 결과가
        # 둘이다(accounts-delete.md "지울 시즌"·"남길 시즌"은 그 삭제 트랜잭션 안에서 판단):
        # leaver가 먼저면 주인 삭제 때 남의 답이 없어 지울 시즌, 주인이 먼저면 leaver의 답이
        # 남아 있어 남길 시즌(주인 없음). 어느 쪽이든 두 참여자가 모두 지워졌으니 명단 행은 없다.
        s_alone, alone_owner, qa, _, reveal = _world(dapi, f"혼{tag}")
        dapi.answer(alone_owner, s_alone["invite_code"], qa, "혼자 답")
        # s_kept: 주인과 남의 답 → 주인 삭제 뒤에도 남는다(주인 없는 시즌).
        s_kept, kept_owner, qk, _, reveal_k = _world(dapi, f"남{tag}")
        stay = dapi.person(f"머무는{tag}")
        leaver = dapi.person(f"떠나는{tag}")
        for p in (kept_owner, stay, leaver):
            dapi.answer(p, s_kept["invite_code"], qk, "남길 시즌 답")
        dapi.answer(leaver, s_alone["invite_code"], qa, "떠나는 사람 답")
        job_now = max(reveal, reveal_k)
        dapi.clock.set(job_now + US)
        deleting = [alone_owner, kept_owner, leaver]
        codes = [dapi.delete_code(p, wait=False) for p in deleting]
        calls: list[Callable[[], Any]] = [
            partial(dapi.delete_account, p.token, {"code": c})
            for p, c in zip(deleting, codes, strict=True)
        ]
        calls.append(
            partial(run_reveal_blocking, migrated, fixed_clock(job_now), delay=rng.uniform(0, 0.05))
        )
        results = run_concurrently(calls)  # 작업이 예외를 올리면 여기서 실패한다
        responses: list[httpx.Response] = results[:-1]
        assert [r.status_code for r in responses] == [204, 204, 204], _codes(responses)
        gone_users = {uuid.UUID(p.user_id) for p in deleting}
        alone = uuid.UUID(s_alone["id"])
        rows = await roster(auth_db)
        assert not [r for r in rows if r[1] in gone_users or r[0] == alone]
        # 넘긴 시즌은 다음 실행이 고정한다.
        await asyncio.to_thread(run_reveal_blocking, migrated, fixed_clock(job_now))
        kept = uuid.UUID(s_kept["id"])
        fixed = await fixed_at(auth_db)
        if alone in fixed:
            # 주인이 먼저 지워져 남길 시즌이 된 경우: 주인 없는 시즌으로 남고, 고정되며,
            # 남은 공개 전 참여자가 없으니 명단은 비어 있다.
            assert await owner_of(auth_db, alone) is None
            assert fixed[alone] is not None
            assert await roster_users(auth_db, alone) == set()
        assert fixed[kept] is not None
        assert await roster_users(auth_db, kept) == {uuid.UUID(stay.user_id)}
        dapi.clock.set(job_now + HOUR)


# ---------------------------------------------------------------- 잠금 대기 상한


# 계약은 한 시즌의 잠금 대기를 1.5초로 묶고 실행 안의 재시도는 허용한다. 재시도 횟수는 정하지
# 않으므로 상한은 넉넉히 잡되, 문장 시간 제한(10초)까지 기다리는 구현은 걸러낸다.
HELD_RUN_LIMIT_SECONDS = 8.0


async def test_a_season_row_held_for_update_is_skipped_without_error_and_others_are_fixed(
    auth_db: Any, migrated: str
) -> None:
    held_user = await seed_user(auth_db, nickname=f"쥔{uuid.uuid4().hex[:6]}")
    free_user = await seed_user(auth_db, nickname=f"풀{uuid.uuid4().hex[:6]}")
    held = await seed_season(auth_db, reveal_at=JOB_T0 - HOUR, owner=held_user)
    free = await seed_season(auth_db, reveal_at=JOB_T0 - 2 * HOUR, owner=free_user)
    await seed_answer(auth_db, held.q_before, held_user, held.reveal_at - HOUR)
    await seed_answer(auth_db, free.q_before, free_user, free.reveal_at - HOUR)

    async with auth_db.connect() as conn:
        tx = await conn.begin()
        await conn.execute(text("SELECT id FROM seasons WHERE id = :s FOR UPDATE"), {"s": held.id})
        started = time.monotonic()
        result = await asyncio.to_thread(run_reveal_blocking, migrated, fixed_clock(JOB_T0))
        elapsed = time.monotonic() - started
        # 쥔 채로 상태를 본다(다른 연결로 읽기는 막히지 않는다).
        fixed = await fixed_at(auth_db)
        rows = await roster(auth_db)
        await tx.rollback()

    assert elapsed < HELD_RUN_LIMIT_SECONDS, elapsed
    assert result.seasons_fixed == 1
    assert result.roster_rows == 1
    assert fixed[held.id] is None
    assert fixed[free.id] == JOB_T0
    assert {(r[0], r[1]) for r in rows} == {(free.id, free_user)}

    # 놓은 뒤 다음 실행이 넘긴 시즌을 고정한다.
    later = JOB_T0 + HOUR
    again = await asyncio.to_thread(run_reveal_blocking, migrated, fixed_clock(later))
    assert again.seasons_fixed == 1
    assert again.roster_rows == 1
    fixed = await fixed_at(auth_db)
    assert fixed[held.id] == later
    assert fixed[free.id] == JOB_T0
    assert await roster_users(auth_db, held.id) == {held_user}
    assert await roster_users(auth_db, free.id) == {free_user}
