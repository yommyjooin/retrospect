"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "다른 계약에 더하는 것",
`contracts/answers.md` "실행 환경"·`POST /invites/{code}/answers` 7·
`PATCH`·`DELETE /answers/{id}`(시즌 행 잠금 `FOR KEY SHARE` 아래)·`GET /invites/{code}/answers`·
`POST /invites/{code}/reveal-seen`(`409 not_revealed`, 고정된 시즌은 공개),
`contracts/seasons.md` `PUT /seasons/{season_id}/reveal-at`·`visibility` 3,
`contracts/events-and-logs.md` `invite_opened`의 `season_phase`.

고정된 시즌(`roster_fixed_at` 있음)은 `clock() < reveal_at`이어도 공개로 본다.
각 테스트는 같은 시계에서 고정되지 않은 같은 모양의 시즌(대조)과 결과가 다른지 함께 본다.
고정은 계약 밖에서 SQL로 하거나
(`roster_fixed_at`만), 앱보다 시계가 앞선 작업(`run_reveal`)으로 한다.

12-10 대표 결정 A: 답 작성·고치기·지우기는 고정 뒤에도 받는다(`question_closed`·`answer_locked`는
없다, #181). 고정 뒤의 쓰기는 명단 행과 `roster_fixed_at`을 바꾸지 않는다.
12-15 #420: 마지막 보이는 답의 나만 보기·`DELETE`는 공개 여부·고정과 상관없이
`409 last_visible_answer`다. 그래서 고정된 시즌에서 공개 시각 전에 마지막 보이는 답의 `DELETE`도
`409`이고, 고정되지 않은 대조 시즌도 같은 결과다(12-10 "공개 시각 전이면 지울 수 있다"는 덮였다).
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import timedelta
from functools import partial
from typing import Any

import httpx

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import AFTER, AnswerApi, Person
from tests.acceptance.support_lines import LogsAppFactory, assert_one_event, capture_lines
from tests.acceptance.support_reveal import (
    fixed_at,
    mark_fixed,
    reveal_module,
    roster,
    roster_users,
)
from tests.acceptance.support_visible import LAST_VISIBLE, force_private

HOUR = timedelta(hours=1)
DAY = timedelta(days=1)


def assert_error(r: httpx.Response, status: int, code: str) -> None:
    assert (r.status_code, r.json()) == (status, {"error": code}), r.text


@dataclass
class Pair:
    owner: Person
    guest: Person  # 두 시즌 모두 공개 전 질문에 답한 참여자
    fixed: dict[str, Any]
    open: dict[str, Any]  # 대조: 고정하지 않은 시즌
    guest_answer: dict[str, dict[str, Any]]  # 시즌 id -> guest의 답
    owner_answer: dict[str, dict[str, Any]]


def q(season: dict[str, Any], i: int) -> str:
    return str(season["questions"][i]["id"])


async def make_pair(aapi: AnswerApi, engine: Any) -> Pair:
    tag = uuid.uuid4().hex[:5]
    owner = aapi.person(f"고정주{tag}")
    guest = aapi.person(f"고정손{tag}")
    seasons = [
        aapi.new_season(
            owner,
            ["공개 전 질문", {"text": "공개 뒤 질문", "answer_phase": AFTER}],
            reveal_at=aapi.clock() + 2 * DAY,
        )
        for _ in range(2)
    ]
    guest_answer: dict[str, dict[str, Any]] = {}
    owner_answer: dict[str, dict[str, Any]] = {}
    for s in seasons:
        guest_answer[s["id"]] = aapi.answer(guest, s["invite_code"], q(s, 0), f"손님 답 {tag}")
        owner_answer[s["id"]] = aapi.answer(owner, s["invite_code"], q(s, 0), f"주인 답 {tag}")
    await mark_fixed(engine, seasons[0]["id"], aapi.clock())
    return Pair(owner, guest, seasons[0], seasons[1], guest_answer, owner_answer)


async def answer_count(engine: Any, season_id: str) -> int:
    from sqlalchemy import text

    async with engine.connect() as conn:
        return int(
            (
                await conn.execute(
                    text(
                        "SELECT count(*) FROM answers a JOIN questions q ON q.id = a.question_id "
                        "WHERE q.season_id = :s"
                    ),
                    {"s": uuid.UUID(season_id)},
                )
            ).scalar_one()
        )


async def fill_roster_from_answers(engine: Any, season_id: str) -> None:
    """계약 밖에서 고정된 시즌의 명단을 계약 정의로 채운다(`created_at < reveal_at`인 답의 계정,
    가장 이른 `created_at`). `mark_fixed`와 함께 써서 작업이 고정한 시즌과 같은 꼴로 둔다."""
    from sqlalchemy import text

    async with engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO ornament_rosters (season_id, user_id, first_answered_at) "
                "SELECT q.season_id, a.user_id, min(a.created_at) FROM answers a "
                "JOIN questions q ON q.id = a.question_id JOIN seasons s ON s.id = q.season_id "
                "WHERE q.season_id = :s AND a.user_id IS NOT NULL AND a.created_at < s.reveal_at "
                "GROUP BY q.season_id, a.user_id"
            ),
            {"s": uuid.UUID(season_id)},
        )


async def fixed_state(engine: Any) -> tuple[set[Any], dict[uuid.UUID, Any]]:
    """명단 행 전부와 모든 시즌의 `roster_fixed_at`."""
    return await roster(engine), await fixed_at(engine)


# ---------------------------------------------------------------- 답 작성


async def test_a_before_reveal_question_of_a_fixed_season_takes_answers_and_the_roster_stays(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    await fill_roster_from_answers(auth_db, p.fixed["id"])
    before = await fixed_state(auth_db)
    sid = uuid.UUID(p.fixed["id"])
    assert await roster_users(auth_db, sid) == {
        uuid.UUID(p.guest.user_id),
        uuid.UUID(p.owner.user_id),
    }
    newcomer = aapi.person(f"새손{uuid.uuid4().hex[:5]}")
    count = await answer_count(auth_db, p.fixed["id"])
    r = aapi.post_answer(
        newcomer.token, p.fixed["invite_code"], {"question_id": q(p.fixed, 0), "body": "늦음"}
    )
    assert r.status_code == 201, r.text
    assert instant(r.json()["answer"]["created_at"]) < instant(p.fixed["reveal_at"])
    assert await answer_count(auth_db, p.fixed["id"]) == count + 1
    # 고정 뒤의 쓰기는 명단 행과 `roster_fixed_at`을 바꾸지 않는다.
    assert await fixed_state(auth_db) == before
    assert uuid.UUID(newcomer.user_id) not in await roster_users(auth_db, sid)
    ok = aapi.post_answer(
        newcomer.token, p.open["invite_code"], {"question_id": q(p.open, 0), "body": "제때"}
    )
    assert ok.status_code == 201, ok.text


async def test_a_participant_can_answer_the_after_reveal_question_of_a_fixed_season(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    r = aapi.post_answer(
        p.guest.token, p.fixed["invite_code"], {"question_id": q(p.fixed, 1), "body": "공개 뒤"}
    )
    assert r.status_code == 201, r.text
    closed = aapi.post_answer(
        p.guest.token, p.open["invite_code"], {"question_id": q(p.open, 1), "body": "공개 뒤"}
    )
    assert_error(closed, 409, "question_not_open")


async def test_a_non_participant_gets_not_participant_on_a_fixed_seasons_after_question(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    newcomer = aapi.person(f"새손{uuid.uuid4().hex[:5]}")
    r = aapi.post_answer(
        newcomer.token, p.fixed["invite_code"], {"question_id": q(p.fixed, 1), "body": "구경"}
    )
    assert_error(r, 403, "not_participant")


# ---------------------------------------------------------------- 답 고치기·지우기


async def test_editing_an_answer_of_a_fixed_season_is_taken_and_the_roster_stays(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    await fill_roster_from_answers(auth_db, p.fixed["id"])
    before = await fixed_state(auth_db)
    mine = p.guest_answer[p.fixed["id"]]
    r = aapi.patch_answer(p.guest.token, mine["id"], {"body": "고친 답"})
    assert r.status_code == 200, r.text
    listed = aapi.answers_all(p.guest, p.fixed["invite_code"])
    assert [a["body"] for a in listed if a["id"] == mine["id"]] == ["고친 답"]
    assert await fixed_state(auth_db) == before
    ok = aapi.patch_answer(p.guest.token, p.guest_answer[p.open["id"]]["id"], {"body": "고친 답"})
    assert ok.status_code == 200, ok.text


async def test_deleting_the_last_visible_answer_of_a_fixed_season_before_reveal_at_is_409(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 12-15 #420(T6): 고정됐어도, 고정되지 않았어도 공개 시각 전 마지막 보이는 답은 지우지 못한다.
    p = await make_pair(aapi, auth_db)
    await fill_roster_from_answers(auth_db, p.fixed["id"])
    assert aapi.clock() < instant(p.fixed["reveal_at"])
    before = await fixed_state(auth_db)
    for season in (p.fixed, p.open):
        count = await answer_count(auth_db, season["id"])
        for person, answers in ((p.guest, p.guest_answer), (p.owner, p.owner_answer)):
            mine = answers[season["id"]]["id"]
            assert_error(aapi.delete_answer(person.token, mine), 409, LAST_VISIBLE)
            r = aapi.patch_answer(person.token, mine, {"is_private": True})
            assert_error(r, 409, LAST_VISIBLE)
        assert await answer_count(auth_db, season["id"]) == count
    assert await fixed_state(auth_db) == before


async def test_deleting_one_of_two_answers_of_a_fixed_season_is_taken_and_the_roster_stays(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    await fill_roster_from_answers(auth_db, p.fixed["id"])
    # 고정된 시즌은 공개로 보므로 참여자는 공개 뒤 질문에 둘째 답을 남길 수 있다.
    second = aapi.answer(p.guest, p.fixed["invite_code"], q(p.fixed, 1), "공개 뒤 둘째")
    before = await fixed_state(auth_db)
    count = await answer_count(auth_db, p.fixed["id"])
    r = aapi.delete_answer(p.guest.token, p.guest_answer[p.fixed["id"]]["id"])
    assert r.status_code == 204, r.text
    assert await answer_count(auth_db, p.fixed["id"]) == count - 1
    # 명단에 든 공개 전 답을 고정 뒤에 지웠어도 명단에 남는다.
    assert uuid.UUID(p.guest.user_id) in await roster_users(auth_db, uuid.UUID(p.fixed["id"]))
    assert await fixed_state(auth_db) == before
    # 남은 답은 마지막 보이는 답이다.
    assert_error(aapi.delete_answer(p.guest.token, second["id"]), 409, LAST_VISIBLE)


# ---------------------------------------------------------------- 답 목록


async def test_the_answer_list_of_a_fixed_season_shows_everyones_bodies_before_reveal_at(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    fixed = aapi.answers_all(p.guest, p.fixed["invite_code"])
    assert {a["id"]: a["body"] for a in fixed} == {
        p.guest_answer[p.fixed["id"]]["id"]: p.guest_answer[p.fixed["id"]]["body"],
        p.owner_answer[p.fixed["id"]]["id"]: p.owner_answer[p.fixed["id"]]["body"],
    }
    still_closed = aapi.answers_all(p.guest, p.open["invite_code"])
    assert [a["id"] for a in still_closed] == [p.guest_answer[p.open["id"]]["id"]]


# ---------------------------------------------------------------- 시즌 행 잠금 아래의 고치기·지우기


@asynccontextmanager
async def hold_season_row(engine: Any, season_id: str) -> AsyncIterator[None]:
    """테스트 연결이 시즌 행을 `FOR UPDATE`로 쥔다(`FOR KEY SHARE`와 겹치지 않는다).
    블록을 나오면 커밋해 놓아준다."""
    from sqlalchemy import text

    conn = await engine.connect()
    try:
        await conn.begin()
        await conn.execute(
            text("SELECT id FROM seasons WHERE id = :id FOR UPDATE"), {"id": uuid.UUID(season_id)}
        )
        yield
        await conn.commit()
    finally:
        await conn.close()


async def lock_waiters(engine: Any, within: float) -> int:
    """다른 백엔드가 잠금을 기다리는(`wait_event_type = 'Lock'`) 것이 보이면 그 수, 아니면 0."""
    from sqlalchemy import text

    deadline = time.monotonic() + within
    while True:
        async with engine.connect() as conn:
            n = int(
                (
                    await conn.execute(
                        text(
                            "SELECT count(*) FROM pg_stat_activity "
                            "WHERE datname = current_database() AND pid <> pg_backend_pid() "
                            "AND wait_event_type = 'Lock'"
                        )
                    )
                ).scalar_one()
            )
        if n or time.monotonic() >= deadline:
            return n
        await asyncio.sleep(0.01)


async def assert_waits_for_the_season_row(
    engine: Any, season_id: str, call: Callable[[], httpx.Response]
) -> httpx.Response:
    """다른 연결이 시즌 행을 `FOR UPDATE`로 쥔 동안 `call`은 잠금을 기다리며 끝나지 않고,
    놓으면 끝난다(앱 `lock_timeout` 3초보다 짧게 쥔다)."""
    async with hold_season_row(engine, season_id):
        pending = asyncio.ensure_future(asyncio.to_thread(call))
        waiting = await lock_waiters(engine, within=1.5)
        done_while_held = pending.done()
    r = await pending
    assert (waiting, done_while_held) == (1, False), r.text
    return r


async def test_editing_an_answer_waits_for_its_season_row_lock(
    aapi: AnswerApi, auth_db: Any
) -> None:
    """`answers.md` `PATCH`: 처리는 그 답의 시즌 행 잠금(`FOR KEY SHARE`) 아래에서 한다."""
    p = await make_pair(aapi, auth_db)
    for season in (p.fixed, p.open):
        mine = p.guest_answer[season["id"]]
        r = await assert_waits_for_the_season_row(
            auth_db,
            season["id"],
            partial(aapi.patch_answer, p.guest.token, mine["id"], {"body": "잠금 뒤"}),
        )
        assert r.status_code == 200, r.text
        assert r.json()["answer"]["body"] == "잠금 뒤"


async def test_deleting_an_answer_waits_for_its_season_row_lock(
    aapi: AnswerApi, auth_db: Any
) -> None:
    """`answers.md` `DELETE`: PATCH와 같은 시즌 잠금 아래에서 지운다."""
    p = await make_pair(aapi, auth_db)
    extra = aapi.person(f"잠금손{uuid.uuid4().hex[:5]}")
    for season in (p.fixed, p.open):
        # 지워지는 답: 나만 보는 답(DB로 준비). 마지막 보이는 답 규칙(12-15 #420)에 걸리지 않는다.
        mine = aapi.answer(extra, season["invite_code"], q(season, 0), "잠금 뒤 지울 답")
        await force_private(auth_db, mine["id"])
        count = await answer_count(auth_db, season["id"])
        r = await assert_waits_for_the_season_row(
            auth_db,
            season["id"],
            partial(aapi.delete_answer, extra.token, mine["id"]),
        )
        assert r.status_code == 204, r.text
        assert await answer_count(auth_db, season["id"]) == count - 1


# ---------------------------------------------------------------- 연출 본 기록


async def test_a_participant_can_record_reveal_seen_on_a_fixed_season_before_reveal_at(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    now = aapi.clock()
    assert now < instant(p.fixed["reveal_at"])
    r = aapi.reveal_seen(p.guest.token, p.fixed["invite_code"])
    assert (r.status_code, set(r.json())) == (201, {"reveal_seen_at"}), r.text
    assert instant(r.json()["reveal_seen_at"]) == now
    assert_error(aapi.reveal_seen(p.guest.token, p.open["invite_code"]), 409, "not_revealed")


# ---------------------------------------------------------------- invite_opened


def opened_phase(w: AnswerApi, code: str) -> str:
    with capture_lines() as cap:
        r = w.client.get(f"/invites/{code}")
    assert r.status_code == 200, r.text
    phase = assert_one_event(cap, "invite_opened")["season_phase"]
    assert isinstance(phase, str)
    return phase


async def test_invite_opened_of_a_fixed_season_has_season_phase_after_reveal_before_reveal_at(
    logs_app_factory: LogsAppFactory, auth_db: Any
) -> None:
    w = logs_app_factory()
    p = await make_pair(w, auth_db)
    assert w.clock() < instant(p.fixed["reveal_at"])
    w.client.cookies.clear()
    assert opened_phase(w, p.fixed["invite_code"]) == "after_reveal"
    assert opened_phase(w, p.open["invite_code"]) == "before_reveal"


# ---------------------------------------------------------------- 시즌 설정


async def test_changing_reveal_at_of_a_fixed_season_is_season_revealed(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    before = await fixed_at(auth_db)
    new_reveal = (aapi.clock() + 5 * DAY).isoformat()
    r = aapi.put_reveal_at(p.owner.token, p.fixed["id"], {"reveal_at": new_reveal})
    assert_error(r, 409, "season_revealed")
    # 검사 순서: 3(공개) 다음이 4(본문)다.
    bad = aapi.put_reveal_at_raw(p.owner.token, p.fixed["id"], b"{not json")
    assert_error(bad, 409, "season_revealed")
    got = aapi.get_season(p.owner.token, p.fixed["id"])
    assert instant(got.json()["season"]["reveal_at"]) == instant(p.fixed["reveal_at"])
    assert await fixed_at(auth_db) == before
    ok = aapi.put_reveal_at(p.owner.token, p.open["id"], {"reveal_at": new_reveal})
    assert ok.status_code == 200, ok.text


async def test_changing_visibility_of_a_fixed_season_is_season_revealed(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    before = await fixed_at(auth_db)
    r = aapi.put_visibility(p.owner.token, p.fixed["id"], {"visibility": "link"})
    assert_error(r, 409, "season_revealed")
    bad = aapi.put_visibility_raw(p.owner.token, p.fixed["id"], b"[")
    assert_error(bad, 409, "season_revealed")
    assert await fixed_at(auth_db) == before
    ok = aapi.put_visibility(p.owner.token, p.open["id"], {"visibility": "link"})
    assert ok.status_code == 200, ok.text


# ---------------------------------------------------------------- 작업으로 고정


async def test_writes_after_a_job_with_a_clock_ahead_fixed_the_season_leave_its_roster_as_is(
    aapi: AnswerApi, auth_db: Any, sessionmaker: Any
) -> None:
    tag = uuid.uuid4().hex[:5]
    owner = aapi.person(f"앞주{tag}")
    guest = aapi.person(f"앞손{tag}")
    season = aapi.new_season(
        owner, ["공개 전 질문", "공개 전 둘째"], reveal_at=aapi.clock() + 2 * HOUR
    )
    code = season["invite_code"]
    mine = aapi.answer(guest, code, q(season, 0), "공개 전 답")
    aapi.clock.advance(timedelta(seconds=1))
    other = aapi.answer(guest, code, q(season, 1), "공개 전 둘째 답")
    reveal = instant(season["reveal_at"])
    result = await reveal_module().run_reveal(sessionmaker, lambda: reveal)
    assert result.seasons_fixed == 1
    sid = uuid.UUID(season["id"])
    before = await fixed_state(auth_db)
    assert {(r[1], r[2]) for r in before[0] if r[0] == sid} == {
        (uuid.UUID(guest.user_id), instant(mine["created_at"]))
    }
    assert instant(mine["created_at"]) < instant(other["created_at"])
    assert before[1][sid] == reveal
    aapi.clock.set(reveal - timedelta(seconds=1))  # API 시계는 작업보다 1초 늦다
    # 고정 뒤 `clock() < reveal_at`에 남긴 공개 전 질문 답: 받지만 명단에는 없다(받아들인 틈).
    newcomer = aapi.person(f"늦손{tag}")
    r = aapi.post_answer(newcomer.token, code, {"question_id": q(season, 0), "body": "늦음"})
    assert r.status_code == 201, r.text
    assert instant(r.json()["answer"]["created_at"]) < reveal
    assert await fixed_state(auth_db) == before
    patched = aapi.patch_answer(guest.token, mine["id"], {"body": "고침"})
    assert patched.status_code == 200, patched.text
    assert await fixed_state(auth_db) == before
    deleted = aapi.delete_answer(guest.token, mine["id"])
    assert deleted.status_code == 204, deleted.text
    # 고정 뒤에 명단의 답을 지운 계정은 명단에 남는다(first_answered_at도 그대로).
    assert await fixed_state(auth_db) == before
    # 남은 하나는 마지막 보이는 답: 고정된 시즌에서 공개 시각 전에도 `409`(12-15 #420).
    assert_error(aapi.delete_answer(guest.token, other["id"]), 409, LAST_VISIBLE)
    assert await fixed_state(auth_db) == before
    # API는 이 시즌을 공개로 본다.
    assert_error(
        aapi.put_reveal_at(owner.token, season["id"], {"reveal_at": (reveal + DAY).isoformat()}),
        409,
        "season_revealed",
    )
    listed = aapi.answers_all(newcomer, code)
    # 손님의 남은 보이는 답(지울 수 없었다)과 늦은 답. `created_at` 오름차순.
    assert [a["body"] for a in listed] == ["공개 전 둘째 답", "늦음"]
