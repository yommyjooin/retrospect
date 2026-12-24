"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" → "성능",
`docs/architecture/contracts/answers.md` "질문 보태기 (#737)"(쿼리 수 상한 8, N+1 없음).

- N+1 없음(판정): 시즌 S1 = 공개 전 질문 1개, 보탠 질문 0개. 시즌 S2 = 보이는 공개 전 질문 30개(그중
  보탠 질문 29개, 보탠 사람 29명) + 보관한 질문 10개 + 공개일 질문 3개 + 답 1000개. 같은 엔드포인트·
  같은 종류의 보는 계정의 쿼리 수가 S1과 S2에서 같다. 두 시즌 모두 상한 이하다.
- `GET /invites/{code}/summary` 상한 8. `GET /seasons/{season_id}`·`GET /invites/{code}`는 #737 전과
  같은 수다. 그 수는 #737 전 코드(origin/main cc676fc5)에서 잰 값으로 고정한다(`BEFORE_737`).

S1에 참여자가 있으려면 답이 하나 있어야 한다. 계약은 S1의 답을 0개로 적었지만 "참여자" 종류의
보는 계정을 비교하려고 S1에는 그 참여자의 답 하나를 둔다(보고의 모호한 점).
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import AFTER, AnswerApi, Person
from tests.acceptance.support_contribute import DAY, set_state, unique_nick
from tests.acceptance.support_lists import count_queries, insert_answers, insert_users

CAP_SUMMARY = 8
# "#737 전과 같은 수": origin/main cc676fc5(0.12.0, 마이그레이션 0021까지)에서 잰 값. S1·S2 크기의
# 시즌, 보는 계정 종류(주인·참여자·답 없는 계정·로그인 없음)와 상관없이 같았다.
BEFORE_737 = {"season-detail-owner": 4, "invite": 3}
AT = datetime(2031, 1, 1, tzinfo=UTC)


@dataclass
class World:
    season: dict[str, Any]
    owner: Person
    participant: Person
    stranger: Person

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])

    @property
    def id(self) -> str:
        return str(self.season["id"])


def _people(aapi: AnswerApi) -> tuple[Person, Person, Person]:
    return (
        aapi.person(unique_nick("성능주인")),
        aapi.person(unique_nick("성능참여")),
        aapi.person(unique_nick("성능남")),
    )


def make_s1(aapi: AnswerApi) -> World:
    owner, participant, stranger = _people(aapi)
    season = aapi.new_season(
        owner, [{"text": "하나뿐인 질문", "zone": "present"}], reveal_at=aapi.clock() + 10 * DAY
    )
    w = World(season, owner, participant, stranger)
    aapi.answer(participant, w.code, season["questions"][0]["id"], "S1 참여자의 답")
    return w


async def make_s2(aapi: AnswerApi, auth_db: Any) -> World:
    owner, participant, stranger = _people(aapi)
    spec: list[dict[str, Any]] = [{"text": "주인의 보이는 질문", "zone": "past"}]
    spec += [{"text": f"보관할 질문 {i}", "zone": "present"} for i in range(10)]
    spec += [{"text": f"공개일 질문 {i}", "answer_phase": AFTER} for i in range(3)]
    season = aapi.new_season(owner, spec, reveal_at=aapi.clock() + 10 * DAY)
    w = World(season, owner, participant, stranger)
    ids = {q["text"]: q["id"] for q in season["questions"]}
    owner_q = ids["주인의 보이는 질문"]
    aapi.answer(participant, w.code, owner_q, "S2 참여자의 답")
    for i in range(10):
        await set_state(auth_db, ids[f"보관할 질문 {i}"], "archived")
    adders = await insert_users(auth_db, [f"보탬{secrets.token_hex(5)}" for _ in range(29)], AT)
    async with auth_db.connect() as conn:
        top = (
            await conn.execute(
                text("SELECT max(position) FROM questions WHERE season_id = :s"),
                {"s": uuid.UUID(w.id)},
            )
        ).scalar_one()
    contributed = [str(uuid.uuid4()) for _ in adders]
    async with auth_db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO questions (id, season_id, text, position, answer_phase, zone, "
                "state, added_by_user_id) "
                "VALUES (:id, :s, :t, :p, 'before_reveal', 'future', 'visible', :u)"
            ),
            [
                {
                    "id": uuid.UUID(q),
                    "s": uuid.UUID(w.id),
                    "t": f"보탠 질문 {i}",
                    "p": top + 1 + i,
                    "u": uuid.UUID(u),
                }
                for i, (q, u) in enumerate(zip(contributed, adders, strict=True))
            ],
        )
    visible = [owner_q, *contributed]
    # 보탠 사람마다 주인 질문에 답 하나(참여자). 나머지는 보이는 질문 30개에 고루(새 계정).
    rows: list[dict[str, Any]] = [
        {"question_id": owner_q, "created_at": AT, "user_id": u} for u in adders
    ]
    rows += [{"question_id": visible[i % 30], "created_at": AT} for i in range(1000 - 1 - 29)]
    await insert_answers(auth_db, rows)
    async with auth_db.connect() as conn:
        n = (
            await conn.execute(
                text(
                    "SELECT count(*) FROM answers a JOIN questions q ON q.id = a.question_id "
                    "WHERE q.season_id = :s"
                ),
                {"s": uuid.UUID(w.id)},
            )
        ).scalar_one()
    assert n == 1000
    return w


def _before_ids(pair: Any) -> set[str]:
    detail = pair["season-detail-owner"][1].json()["season"]["questions"]
    return {q["id"] for q in detail if q["answer_phase"] == "before_reveal" and not q["archived"]}


def counted(call: Callable[[], httpx.Response]) -> tuple[int, httpx.Response]:
    with count_queries() as captured:
        r = call()
    assert r.status_code == 200, r.text
    return len(captured), r


def _requests(aapi: AnswerApi, w: World) -> dict[str, Callable[[], httpx.Response]]:
    return {
        "summary-participant": lambda: aapi.summary(w.participant.token, w.code),
        "summary-owner": lambda: aapi.summary(w.owner.token, w.code),
        "summary-stranger": lambda: aapi.summary(w.stranger.token, w.code),
        "season-detail-owner": lambda: aapi.get_season(w.owner.token, w.id),
        "invite-anonymous": lambda: aapi.invite(w.code),
        "invite-participant": lambda: aapi.invite(
            w.code, headers={"Authorization": f"Bearer {w.participant.token}"}
        ),
        "invite-owner": lambda: aapi.invite(
            w.code, headers={"Authorization": f"Bearer {w.owner.token}"}
        ),
        "invite-stranger": lambda: aapi.invite(
            w.code, headers={"Authorization": f"Bearer {w.stranger.token}"}
        ),
    }


async def test_s1_and_s2_take_the_same_number_of_queries(aapi: AnswerApi, auth_db: Any) -> None:
    s1 = make_s1(aapi)
    s2 = await make_s2(aapi, auth_db)
    one = {k: counted(f) for k, f in _requests(aapi, s1).items()}
    two = {k: counted(f) for k, f in _requests(aapi, s2).items()}
    diff = {k: (one[k][0], two[k][0]) for k in one if one[k][0] != two[k][0]}
    assert not diff, diff
    for k in ("summary-participant", "summary-owner", "summary-stranger"):
        assert one[k][0] <= CAP_SUMMARY and two[k][0] <= CAP_SUMMARY, (k, one[k][0], two[k][0])
    for world in (one, two):
        assert world["season-detail-owner"][0] == BEFORE_737["season-detail-owner"]
        for k in ("invite-anonymous", "invite-participant", "invite-owner", "invite-stranger"):
            assert world[k][0] == BEFORE_737["invite"], (k, world[k][0])
    # S2는 정말 큰 시즌이다(준비가 맞는지).
    items = two["summary-participant"][1].json()["summary"]["questions"]
    assert sum(1 for q in items if q["question_id"] in _before_ids(two)) == 30
    assert sum(1 for q in items if q["added_by_nickname"] is not None) == 29
    detail = two["season-detail-owner"][1].json()["season"]["questions"]
    assert sum(1 for q in detail if q["archived"]) == 10
    assert sum(1 for q in detail if q["answer_phase"] == "after_reveal") == 3
