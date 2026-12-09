"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "다른 계약에 더하는 것",
`contracts/answers.md` "실행 환경"·`POST /invites/{code}/answers` 7·
`PATCH`·`DELETE /answers/{id}`·`GET /invites/{code}/answers`,
`contracts/seasons.md` `PUT /seasons/{season_id}/reveal-at`·`visibility` 3.

고정된 시즌(`roster_fixed_at` 있음)은 `clock() < reveal_at`이어도 공개로 본다.
각 테스트는 같은 시계에서 고정되지 않은 같은 모양의 시즌(대조)과 결과가 다른지 함께 본다.
고정은 계약 밖에서 SQL로 하거나
(`roster_fixed_at`만), 앱보다 시계가 앞선 작업(`run_reveal`)으로 한다.

12-10 대표 결정 A: 답 작성·고치기·지우기는 고정 뒤에도 받는다(`question_closed`·`answer_locked`는
없다, #181). 고정 뒤의 쓰기는 명단 행과 `roster_fixed_at`을 바꾸지 않는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import httpx

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import AFTER, AnswerApi, Person
from tests.acceptance.support_reveal import (
    fixed_at,
    mark_fixed,
    reveal_module,
    roster,
    roster_users,
)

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


async def test_deleting_an_answer_of_a_fixed_season_is_taken_and_the_account_stays_on_the_roster(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    await fill_roster_from_answers(auth_db, p.fixed["id"])
    before = await fixed_state(auth_db)
    count = await answer_count(auth_db, p.fixed["id"])
    r = aapi.delete_answer(p.guest.token, p.guest_answer[p.fixed["id"]]["id"])
    assert r.status_code == 204, r.text
    assert await answer_count(auth_db, p.fixed["id"]) == count - 1
    # 그 시즌의 자기 답을 모두 지웠어도 고정 뒤에 지웠으니 명단에 남는다.
    assert uuid.UUID(p.guest.user_id) in await roster_users(auth_db, uuid.UUID(p.fixed["id"]))
    assert await fixed_state(auth_db) == before
    ok = aapi.delete_answer(p.guest.token, p.guest_answer[p.open["id"]]["id"])
    assert ok.status_code == 204, ok.text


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
    season = aapi.new_season(owner, ["공개 전 질문"], reveal_at=aapi.clock() + 2 * HOUR)
    code = season["invite_code"]
    mine = aapi.answer(guest, code, q(season, 0), "공개 전 답")
    reveal = instant(season["reveal_at"])
    result = await reveal_module().run_reveal(sessionmaker, lambda: reveal)
    assert result.seasons_fixed == 1
    sid = uuid.UUID(season["id"])
    before = await fixed_state(auth_db)
    assert {(r[1], r[2]) for r in before[0] if r[0] == sid} == {
        (uuid.UUID(guest.user_id), instant(mine["created_at"]))
    }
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
    # 고정 뒤에 지운 답의 계정은 명단에 남는다.
    assert await fixed_state(auth_db) == before
    # API는 이 시즌을 공개로 본다.
    assert_error(
        aapi.put_reveal_at(owner.token, season["id"], {"reveal_at": (reveal + DAY).isoformat()}),
        409,
        "season_revealed",
    )
    listed = aapi.answers_all(newcomer, code)
    assert [a["body"] for a in listed] == ["늦음"]
