"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "다른 계약에 더하는 것",
`contracts/answers.md` "실행 환경"·`POST /invites/{code}/answers` 7·
`PATCH`·`DELETE /answers/{id}`·`GET /invites/{code}/answers`,
`contracts/seasons.md` `PUT /seasons/{season_id}/reveal-at`·`visibility` 3.

고정된 시즌(`roster_fixed_at` 있음)은 `clock() < reveal_at`이어도 공개로 본다.
각 테스트는 같은 시계에서 고정되지 않은 같은 모양의 시즌(대조)과 결과가 다른지 함께 본다.
고정은 계약 밖에서 SQL로 하거나
(`roster_fixed_at`만), 앱보다 시계가 앞선 작업(`run_reveal`)으로 한다.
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
from tests.acceptance.support_reveal import fixed_at, mark_fixed, reveal_module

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


# ---------------------------------------------------------------- 답 작성


async def test_a_before_reveal_question_of_a_fixed_season_is_closed_before_reveal_at(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    newcomer = aapi.person(f"새손{uuid.uuid4().hex[:5]}")
    count = await answer_count(auth_db, p.fixed["id"])
    r = aapi.post_answer(
        newcomer.token, p.fixed["invite_code"], {"question_id": q(p.fixed, 0), "body": "늦음"}
    )
    assert_error(r, 409, "question_closed")
    assert await answer_count(auth_db, p.fixed["id"]) == count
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


async def test_editing_an_answer_of_a_fixed_season_is_answer_locked(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    mine = p.guest_answer[p.fixed["id"]]
    r = aapi.patch_answer(p.guest.token, mine["id"], {"body": "고친 답"})
    assert_error(r, 409, "answer_locked")
    listed = aapi.answers_all(p.guest, p.fixed["invite_code"])
    assert [a["body"] for a in listed if a["id"] == mine["id"]] == [mine["body"]]
    ok = aapi.patch_answer(p.guest.token, p.guest_answer[p.open["id"]]["id"], {"body": "고친 답"})
    assert ok.status_code == 200, ok.text


async def test_deleting_an_answer_of_a_fixed_season_is_answer_locked(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = await make_pair(aapi, auth_db)
    count = await answer_count(auth_db, p.fixed["id"])
    r = aapi.delete_answer(p.guest.token, p.guest_answer[p.fixed["id"]]["id"])
    assert_error(r, 409, "answer_locked")
    assert await answer_count(auth_db, p.fixed["id"]) == count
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


async def test_a_season_fixed_by_a_job_whose_clock_runs_ahead_is_revealed_for_the_api(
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
    aapi.clock.set(reveal - timedelta(seconds=1))  # API 시계는 작업보다 1초 늦다
    newcomer = aapi.person(f"늦손{tag}")
    r = aapi.post_answer(newcomer.token, code, {"question_id": q(season, 0), "body": "늦음"})
    assert_error(r, 409, "question_closed")
    assert_error(aapi.patch_answer(guest.token, mine["id"], {"body": "고침"}), 409, "answer_locked")
    assert_error(aapi.delete_answer(guest.token, mine["id"]), 409, "answer_locked")
    assert_error(
        aapi.put_reveal_at(owner.token, season["id"], {"reveal_at": (reveal + DAY).isoformat()}),
        409,
        "season_revealed",
    )
