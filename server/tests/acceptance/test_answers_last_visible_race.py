"""계약: `docs/architecture/contracts/answers.md`(#176, b1abeff) `PATCH /answers/{id}` "동시성"
(Q0-169h), `DELETE`의 "동시성은 `PATCH`의 계정·시즌 규칙과 같다".

- 같은 계정의 같은 시즌 답들에 대한 `PATCH`·`DELETE`가 동시에 와도(같은 답이든 다른 답이든), 그
  계정(혼자 시즌 아님, 지운 시즌 아님. 시즌 주인도 같다, 12-10 대표 결정 9)의 보이는 답이 처음에
  1개 이상이었다면 끝난 뒤 0개가 아니다. 공개 전·공개 후 같다(12-15 #420: `reveal_at - 1µs`와
  `reveal_at` 두 시각에서 돌린다). 혼자 시즌에는 이 규칙이 들지 않는다.
- 보이는 답을 0개로 만들었을 요청은 `409 last_visible_answer`이고 아무것도 바꾸지 않는다.
- 어느 요청도 `503`이 아니다. 잠금의 넓이(계정·시즌 또는 계정)는 보지 않는다(결과만 본다).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_answers import ONE_US, AnswerApi, Person, assert_error
from tests.acceptance.support_private import answer_row
from tests.acceptance.support_visible import LAST_VISIBLE, visible_count

ROUNDS = 5
WHEN = ["1us-before", "at-reveal"]


def _moment(reveal: datetime, when: str) -> datetime:
    return reveal - ONE_US if when == "1us-before" else reveal


@dataclass
class Pair:
    person: Person
    first: dict[str, Any]
    second: dict[str, Any]


@dataclass
class RaceWorld:
    season_id: str
    code: str
    reveal: datetime
    pairs: list[Pair]


def build_race_world(aapi: AnswerApi, n: int, when: str = "at-reveal") -> RaceWorld:
    """시즌 하나(공개 전 질문 둘), 보이는 답 둘씩인 계정 n개. 시계는 `when`(공개 1µs 전 또는 공개
    시각)으로 옮긴다."""
    tag = uuid.uuid4().hex[:6]
    owner = aapi.person(f"경주주인{tag}")
    reveal = aapi.clock() + timedelta(days=2)
    season = aapi.new_season(owner, ["하나", "둘"], reveal_at=reveal)
    code = season["invite_code"]
    q1, q2 = (q["id"] for q in season["questions"])
    pairs: list[Pair] = []
    for i in range(n):
        p = aapi.person(f"경주{tag}{i}")
        pairs.append(
            Pair(p, aapi.answer(p, code, q1, f"첫 답 {i}"), aapi.answer(p, code, q2, f"둘 {i}"))
        )
    aapi.clock.set(_moment(reveal, when))
    return RaceWorld(season["id"], code, reveal, pairs)


def _call(aapi: AnswerApi, how: str, token: str, answer_id: str) -> httpx.Response:
    if how == "private":
        return aapi.patch_answer(token, answer_id, {"is_private": True})
    if how == "private-body":
        return aapi.patch_answer(token, answer_id, {"is_private": True, "body": "동시 고침"})
    assert how == "delete"
    return aapi.delete_answer(token, answer_id)


SUCCESS = {"private": 200, "private-body": 200, "delete": 204}

KINDS = [
    pytest.param(("private", "private"), id="private-and-private"),
    pytest.param(("delete", "delete"), id="delete-and-delete"),
    pytest.param(("private", "delete"), id="private-and-delete"),
    pytest.param(("delete", "private-body"), id="delete-and-private-with-body"),
]


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
@pytest.mark.parametrize("kind", KINDS)
async def test_hiding_both_visible_answers_at_once_lets_exactly_one_through(
    aapi: AnswerApi, auth_db: Any, kind: tuple[str, str], when: str
) -> None:
    w = build_race_world(aapi, ROUNDS, when)
    for pair in w.pairs:
        rows = {a["id"]: await answer_row(auth_db, a["id"]) for a in (pair.first, pair.second)}
        targets = [(kind[0], pair.first["id"]), (kind[1], pair.second["id"])]
        rs = run_concurrently(
            [partial(_call, aapi, how, pair.person.token, aid) for how, aid in targets]
        )
        statuses = [r.status_code for r in rs]
        assert 503 not in statuses, [r.text for r in rs]
        ok = [i for i, r in enumerate(rs) if r.status_code == SUCCESS[targets[i][0]]]
        refused = [i for i, r in enumerate(rs) if r.status_code == 409]
        assert len(ok) == 1 and len(refused) == 1, [r.text for r in rs]
        assert_error(rs[refused[0]], 409, LAST_VISIBLE)
        # 거절된 답은 아무것도 바뀌지 않았다.
        loser = targets[refused[0]][1]
        assert await answer_row(auth_db, loser) == rows[loser]
        assert await visible_count(auth_db, pair.person.user_id, w.season_id) == 1


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
async def test_many_concurrent_hides_on_both_answers_never_leave_zero_visible_answers(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    w = build_race_world(aapi, ROUNDS, when)
    for pair in w.pairs:
        token = pair.person.token
        calls: list[Callable[[], httpx.Response]] = []
        for how in ("private", "delete", "private-body"):
            for aid in (pair.first["id"], pair.second["id"]):
                calls.append(partial(_call, aapi, how, token, aid))
        rs = run_concurrently(calls)
        statuses = [r.status_code for r in rs]
        assert set(statuses) <= {200, 204, 404, 409}, [r.text for r in rs]
        assert 409 in statuses, statuses
        for r in rs:
            if r.status_code == 409:
                assert r.json() == {"error": LAST_VISIBLE}
        assert await visible_count(auth_db, pair.person.user_id, w.season_id) == 1


async def test_concurrent_hides_of_the_same_answer_with_another_visible_answer_all_settle(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = build_race_world(aapi, 3)
    for pair in w.pairs:
        token, aid = pair.person.token, pair.first["id"]
        rs = run_concurrently([partial(_call, aapi, "private", token, aid) for _ in range(6)])
        assert [r.status_code for r in rs] == [200] * 6, [r.text for r in rs]
        rs = run_concurrently([partial(_call, aapi, "delete", token, aid) for _ in range(6)])
        assert sorted(r.status_code for r in rs) == [204] + [404] * 5, [r.text for r in rs]
        assert await answer_row(auth_db, aid) is None
        assert await visible_count(auth_db, pair.person.user_id, w.season_id) == 1


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
async def test_concurrent_hides_of_the_only_visible_answer_are_all_409(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    w = build_race_world(aapi, 3, when)
    for pair in w.pairs:
        # 둘째 답은 미리 지워 첫 답이 마지막 보이는 답이 되게 한다.
        assert aapi.delete_answer(pair.person.token, pair.second["id"]).status_code == 204
        token, aid = pair.person.token, pair.first["id"]
        before = await answer_row(auth_db, aid)
        calls: list[Callable[[], httpx.Response]] = [
            partial(_call, aapi, how, token, aid) for how in ("private", "delete") * 4
        ]
        rs = run_concurrently(calls)
        for r in rs:
            assert_error(r, 409, LAST_VISIBLE)
        assert await answer_row(auth_db, aid) == before


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
async def test_sharing_again_while_hiding_never_ends_with_zero_visible_answers(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    # 첫 답만 보이는 답(둘째는 나만 보는 답)인 채로
    # 첫 답 숨기기와 둘째 답 다시 남기기가 동시에 온다.
    w = build_race_world(aapi, ROUNDS, when)
    for pair in w.pairs:
        token = pair.person.token
        assert aapi.patch_answer(token, pair.second["id"], {"is_private": True}).status_code == 200
        rs = run_concurrently(
            [
                partial(_call, aapi, "private", token, pair.first["id"]),
                partial(aapi.patch_answer, token, pair.second["id"], {"is_private": False}),
            ]
        )
        assert rs[1].status_code == 200, rs[1].text
        assert rs[0].status_code in (200, 409), rs[0].text
        assert await visible_count(auth_db, pair.person.user_id, w.season_id) >= 1


# ================================================================ 시즌 주인 (12-10 대표 결정 9)


@dataclass
class OwnerPair:
    season_id: str
    pair: Pair


def build_owner_race_world(
    aapi: AnswerApi, n: int, visibility: str = "link", when: str = "at-reveal"
) -> list[OwnerPair]:
    """주인마다 시즌 하나(공개 전 질문 둘)에 주인 자신의 보이는 답 둘. 시계는 `when`으로 옮긴다.

    주인 아닌 참여자 하나도 링크 시즌에 답을 둔다(주인 혼자만 있는 시즌이 아님을 보이려고).
    """
    tag = uuid.uuid4().hex[:6]
    reveal = aapi.clock() + timedelta(days=2)
    out: list[OwnerPair] = []
    for i in range(n):
        owner = aapi.person(f"경주시즌주인{tag}{i}")
        season = aapi.new_season(owner, ["하나", "둘"], reveal_at=reveal, visibility=visibility)
        code = season["invite_code"]
        q1, q2 = (q["id"] for q in season["questions"])
        first = aapi.answer(owner, code, q1, f"주인 첫 답 {i}")
        second = aapi.answer(owner, code, q2, f"주인 둘 {i}")
        if visibility == "link":
            guest = aapi.person(f"경주손님{tag}{i}")
            aapi.answer(guest, code, q1, f"손님 답 {i}")
        out.append(OwnerPair(season["id"], Pair(owner, first, second)))
    aapi.clock.set(_moment(reveal, when))
    return out


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
@pytest.mark.parametrize("kind", KINDS)
async def test_a_link_season_owner_hiding_both_visible_answers_at_once_gets_exactly_one_through(
    aapi: AnswerApi, auth_db: Any, kind: tuple[str, str], when: str
) -> None:
    for op in build_owner_race_world(aapi, ROUNDS, when=when):
        pair = op.pair
        rows = {a["id"]: await answer_row(auth_db, a["id"]) for a in (pair.first, pair.second)}
        targets = [(kind[0], pair.first["id"]), (kind[1], pair.second["id"])]
        rs = run_concurrently(
            [partial(_call, aapi, how, pair.person.token, aid) for how, aid in targets]
        )
        statuses = [r.status_code for r in rs]
        assert 503 not in statuses, [r.text for r in rs]
        ok = [i for i, r in enumerate(rs) if r.status_code == SUCCESS[targets[i][0]]]
        refused = [i for i, r in enumerate(rs) if r.status_code == 409]
        assert len(ok) == 1 and len(refused) == 1, [r.text for r in rs]
        assert_error(rs[refused[0]], 409, LAST_VISIBLE)
        loser = targets[refused[0]][1]
        assert await answer_row(auth_db, loser) == rows[loser]
        assert await visible_count(auth_db, pair.person.user_id, op.season_id) == 1


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
async def test_many_concurrent_hides_by_a_link_season_owner_never_leave_zero_visible_answers(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    for op in build_owner_race_world(aapi, ROUNDS, when=when):
        pair = op.pair
        token = pair.person.token
        calls: list[Callable[[], httpx.Response]] = []
        for how in ("private", "delete", "private-body"):
            for aid in (pair.first["id"], pair.second["id"]):
                calls.append(partial(_call, aapi, how, token, aid))
        rs = run_concurrently(calls)
        statuses = [r.status_code for r in rs]
        assert set(statuses) <= {200, 204, 404, 409}, [r.text for r in rs]
        assert 409 in statuses, statuses
        for r in rs:
            if r.status_code == 409:
                assert r.json() == {"error": LAST_VISIBLE}
        assert await visible_count(auth_db, pair.person.user_id, op.season_id) == 1


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
async def test_concurrent_hides_of_a_link_season_owners_only_visible_answer_are_all_409(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    for op in build_owner_race_world(aapi, 3, when=when):
        pair = op.pair
        # 둘째 답은 미리 지워 첫 답이 마지막 보이는 답이 되게 한다.
        assert aapi.delete_answer(pair.person.token, pair.second["id"]).status_code == 204
        token, aid = pair.person.token, pair.first["id"]
        before = await answer_row(auth_db, aid)
        calls: list[Callable[[], httpx.Response]] = [
            partial(_call, aapi, how, token, aid) for how in ("private", "delete") * 4
        ]
        rs = run_concurrently(calls)
        for r in rs:
            assert_error(r, 409, LAST_VISIBLE)
        assert await answer_row(auth_db, aid) == before


@pytest.mark.parametrize("when", WHEN, ids=WHEN)
async def test_a_solo_season_owner_can_delete_both_answers_at_once_before_and_after_reveal(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    # 혼자 시즌에는 마지막 보이는 답 규칙이 들지 않는다: 동시에 지워도 둘 다 204.
    for op in build_owner_race_world(aapi, ROUNDS, visibility="private", when=when):
        pair = op.pair
        token = pair.person.token
        rs = run_concurrently(
            [
                partial(_call, aapi, "delete", token, pair.first["id"]),
                partial(_call, aapi, "delete", token, pair.second["id"]),
            ]
        )
        assert [r.status_code for r in rs] == [204, 204], [r.text for r in rs]
        assert await answer_row(auth_db, pair.first["id"]) is None
        assert await answer_row(auth_db, pair.second["id"]) is None
        assert await visible_count(auth_db, pair.person.user_id, op.season_id) == 0
