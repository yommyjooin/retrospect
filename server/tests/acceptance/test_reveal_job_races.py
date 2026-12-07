"""계약: `docs/architecture/contracts/reveal-job.md` (#173) 동시성.

- `run_reveal`이 동시에 여러 번 돌아도 시즌마다 `roster_fixed_at`은 한 번만 정해지고 명단 행이
  겹치거나 빠지지 않는다. `seasons_fixed` 합은 대상 시즌 수와 같다. 예외가 나지 않는다.
- 답 작성·삭제와 같은 시즌에 동시에 돌 때(판정, 모두 끝난 뒤):
  - `POST /invites/{code}/answers`가 `201`이고 그 답이 지워지지 않았으며
    `created_at < reveal_at`이면 그 계정은 명단에 있다.
  - 공개 전에 그 시즌의 자기 답을 모두 `204`로 지운 계정은 명단에 없다.
  - 고정 뒤에는 공개 전 질문에 답이 생기거나 지워지지 않는다(`409 question_closed`,
    `409 answer_locked`).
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


def _world(api: DeleteApi, tag: str) -> tuple[dict[str, Any], Person, str, str, datetime]:
    owner = api.person(f"주{tag}")
    season = api.new_season(
        owner,
        ["공개 전 질문", {"text": "공개 뒤 질문", "answer_phase": "after_reveal"}],
        reveal_at=api.clock() + 2 * HOUR,
    )
    q_before = season["questions"][0]["id"]
    q_after = season["questions"][1]["id"]
    return season, owner, q_before, q_after, instant(season["reveal_at"])


async def test_answers_written_while_the_job_runs_are_on_the_roster_iff_they_got_201(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    rng = random.Random(1731)  # noqa: S311
    for round_no in range(ROUNDS):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        season, _owner, q_before, _q_after, reveal = _world(dapi, tag)
        code = season["invite_code"]
        early = dapi.person(f"먼저{tag}")
        dapi.answer(early, code, q_before, "먼저 남긴 답")
        writers = [dapi.person(f"쓴{tag}{i}") for i in range(5)]
        dapi.clock.set(reveal - US)
        calls: list[Callable[[], Any]] = [
            partial(dapi.post_answer, p.token, code, {"question_id": q_before, "body": "막 남김"})
            for p in writers
        ]
        calls.append(
            partial(run_reveal_blocking, migrated, fixed_clock(reveal), delay=rng.uniform(0, 0.05))
        )
        results = run_concurrently(calls)
        responses: list[httpx.Response] = results[:-1]
        for r in responses:
            assert r.status_code in (201, 409), _codes(responses)
            if r.status_code == 409:
                assert r.json() == {"error": "question_closed"}, r.text
        accepted = {
            uuid.UUID(p.user_id)
            for p, r in zip(writers, responses, strict=True)
            if r.status_code == 201
        }
        sid = uuid.UUID(season["id"])
        assert await roster_users(auth_db, sid) == {uuid.UUID(early.user_id)} | accepted
        assert (await fixed_at(auth_db))[sid] == reveal
        # 고정 뒤에는 공개 전 질문에 새 답이 생기지 않는다.
        late = dapi.person(f"늦은{tag}")
        r = dapi.post_answer(late.token, code, {"question_id": q_before, "body": "늦은 답"})
        assert (r.status_code, r.json()) == (409, {"error": "question_closed"}), r.text
        dapi.clock.set(reveal + HOUR)


async def test_answers_deleted_while_the_job_runs_are_off_the_roster_iff_they_got_204(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    rng = random.Random(1732)  # noqa: S311
    for round_no in range(ROUNDS):
        tag = f"{round_no}{uuid.uuid4().hex[:4]}"
        season, _owner, q_before, _q_after, reveal = _world(dapi, tag)
        code = season["invite_code"]
        people = [dapi.person(f"지울{tag}{i}") for i in range(5)]
        answers = [dapi.answer(p, code, q_before, f"지울 답 {i}") for i, p in enumerate(people)]
        dapi.clock.set(reveal - US)
        calls: list[Callable[[], Any]] = [
            partial(dapi.delete_answer, p.token, a["id"])
            for p, a in zip(people, answers, strict=True)
        ]
        calls.append(
            partial(run_reveal_blocking, migrated, fixed_clock(reveal), delay=rng.uniform(0, 0.05))
        )
        results = run_concurrently(calls)
        responses: list[httpx.Response] = results[:-1]
        for r in responses:
            assert r.status_code in (204, 409), _codes(responses)
            if r.status_code == 409:
                assert r.json() == {"error": "answer_locked"}, r.text
        locked = {
            uuid.UUID(p.user_id)
            for p, r in zip(people, responses, strict=True)
            if r.status_code == 409
        }
        sid = uuid.UUID(season["id"])
        assert await roster_users(auth_db, sid) == locked
        # 고정 뒤에는 공개 전 답이 지워지지 않는다.
        for p, a, r in zip(people, answers, responses, strict=True):
            if r.status_code == 409:
                again = dapi.delete_answer(p.token, a["id"])
                assert (again.status_code, again.json()) == (409, {"error": "answer_locked"})
        dapi.clock.set(reveal + HOUR)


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
        for r in responses:
            assert r.status_code in (200, 409), _codes(responses)
            if r.status_code == 409:
                assert r.json() == {"error": "answer_locked"}, r.text
        sid = uuid.UUID(season["id"])
        assert await roster_users(auth_db, sid) == {uuid.UUID(p.user_id) for p in people}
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
