"""계약: `docs/architecture/contracts/answers.md` "쿼리 수 (#44)",
`contracts/seasons.md` "`GET /seasons`".

- 셈: 요청 하나를 처리하는 동안 `sqlalchemy.engine.Engine` 클래스에 건
  `before_cursor_execute` 이벤트가 불린 횟수.
- 상한은 성공(2xx)하는 요청에 적용하고 데이터 수(시즌·질문·답·참여자 수)와 상관없다.
- 상한: `GET /seasons` 4, `GET /invites/{code}/summary` 8(#76 3덩어리, 7 → 8),
  `GET /invites/{code}/answers` 6, `POST /invites/{code}/answers` 9,
  `POST /invites/{code}/reveal-seen` 7(#76 3덩어리), `POST /me/icon-candidates` 5,
  `POST /me/profile` 7(#76 2b),
  `GET /me/profile` 3(#76 2a).

데이터 수를 바꿔(시즌 1·30개, 답 1·200개, 참여자 1·30명, 질문 1·10개) 같은 상한을 확인한다.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock
from tests.acceptance.support_answers import AFTER, ONE_US, AnswerApi, Person
from tests.acceptance.support_lists import count_queries, insert_answers, insert_users, marker

CAP_SEASONS = 4
CAP_SUMMARY = 8
CAP_LIST = 6
CAP_POST = 9
CAP_REVEAL_SEEN = 7
CAP_CANDIDATES = 5
CAP_PROFILE = 7
CAP_GET_PROFILE = 3


def counted(call: Callable[[], httpx.Response]) -> tuple[httpx.Response, int, list[str]]:
    with count_queries() as captured:
        r = call()
    return r, len(captured), [c.statement for c in captured]


def assert_within(
    call: Callable[[], httpx.Response], cap: int, label: str, status: int = 200
) -> httpx.Response:
    r, n, statements = counted(call)
    assert r.status_code == status, (label, r.status_code, r.text)
    assert n <= cap, f"{label}: 쿼리 {n}개 > 상한 {cap}\n" + "\n---\n".join(statements)
    return r


# ---------------------------------------------------------------- GET /seasons


@pytest.mark.parametrize("n_seasons", [1, 30], ids=["1-season", "30-seasons"])
async def test_listing_seasons_takes_at_most_4_queries_per_page(
    aapi: AnswerApi, make: Factory, auth_db: Any, n_seasons: int
) -> None:
    me = aapi.person(f"목록{secrets.token_hex(3)}")
    owner = SimpleNamespace(id=uuid.UUID(me.user_id))
    at = datetime(2031, 1, 1, tzinfo=UTC)
    for i in range(n_seasons):
        season = await make.season(owner, created_at=at + i * timedelta(seconds=1))
        qs = [await make.question(season, position=p, text=f"질문 {p}") for p in (1, 2, 3)]
        await insert_answers(
            auth_db,
            [{"question_id": str(q.id), "created_at": at} for q in qs for _ in range(2)],
        )
    r = assert_within(lambda: aapi.list_seasons(me.token), CAP_SEASONS, "GET /seasons")
    assert len(r.json()["seasons"]) == min(n_seasons, 20)
    assert all(len(s["questions"]) == 3 for s in r.json()["seasons"])
    assert_within(lambda: aapi.list_seasons(me.token, limit=50), CAP_SEASONS, "limit=50")
    assert_within(lambda: aapi.list_seasons(me.token, limit=1), CAP_SEASONS, "limit=1")
    cursor = r.json()["next_cursor"]
    if cursor is not None:
        assert_within(
            lambda: aapi.list_seasons(me.token, cursor=cursor), CAP_SEASONS, "second page"
        )


def test_listing_seasons_with_no_seasons_takes_at_most_4_queries(aapi: AnswerApi) -> None:
    me = aapi.person(f"빈목록{secrets.token_hex(3)}")
    assert_within(lambda: aapi.list_seasons(me.token), CAP_SEASONS, "empty")


# ---------------------------------------------------------------- 트리·답 목록·답 걸기


@dataclass
class Shape:
    questions: int
    participants: int  # 답이 있는 계정 수(보는 참여자 포함)
    answers: int  # 시즌의 답 수(보는 참여자의 답 1개 포함)


SHAPES = [
    pytest.param(Shape(questions=1, participants=1, answers=1), id="small"),
    pytest.param(Shape(questions=10, participants=30, answers=200), id="large"),
    # 계정은 질문 하나에 답 하나라 답이 많으면 참여자도 많다(#70: 게스트 답 없음).
    pytest.param(Shape(questions=1, participants=200, answers=200), id="many-answers-one-question"),
    pytest.param(Shape(questions=2, participants=30, answers=30), id="many-people"),
]


@dataclass
class Big:
    owner: Person
    viewer: Person  # 답 1개가 있는 참여자(로그인한 계정)
    stranger: Person
    code: str
    reveal: datetime
    questions: list[str]
    after_question: str


async def build_big(aapi: AnswerApi, auth_db: Any, shape: Shape) -> Big:
    clock = aapi.clock
    reveal = clock() + timedelta(days=2)
    owner = aapi.person(f"큰주인{secrets.token_hex(3)}")
    viewer = aapi.person(f"보는이{secrets.token_hex(3)}")
    stranger = aapi.person(f"남{secrets.token_hex(3)}")
    texts: list[Any] = [f"질문 {i}" for i in range(shape.questions)]
    texts.append({"text": "공개 뒤", "answer_phase": AFTER})
    if len(texts) > 10:
        texts = [*texts[:9], texts[-1]]
    season = aapi.new_season(owner, texts, reveal_at=reveal)
    qids = [q["id"] for q in season["questions"] if q["answer_phase"] != AFTER]
    after = next(q["id"] for q in season["questions"] if q["answer_phase"] == AFTER)
    aapi.answer(viewer, season["invite_code"], qids[0], marker("viewer"))
    others = shape.participants - 1
    remaining = shape.answers - 1
    rows: list[dict[str, Any]] = []
    at = clock() - timedelta(hours=1)
    if others > 0:
        user_ids = await insert_users(
            auth_db, [f"참{i}{secrets.token_hex(3)}" for i in range(others)], at
        )
        # 참여자마다 적어도 답 하나, 그다음 (질문, 계정) 조합을 차례로 채운다.
        combos = [(q, u) for q in qids for u in user_ids]
        for q, u in combos[: max(remaining, 0)]:
            rows.append({"question_id": q, "user_id": u, "created_at": at + len(rows) * ONE_US})
        assert {r["user_id"] for r in rows} == set(user_ids) or remaining < others
    else:
        for i in range(remaining):
            rows.append({"question_id": qids[i % len(qids)], "created_at": at + i * ONE_US})
    await insert_answers(auth_db, rows)
    return Big(owner, viewer, stranger, season["invite_code"], reveal, qids, after)


def viewers(b: Big) -> dict[str, Person]:
    return {"owner": b.owner, "participant": b.viewer, "stranger": b.stranger}


@pytest.mark.parametrize("shape", SHAPES)
@pytest.mark.parametrize("revealed", [False, True], ids=["before-reveal", "after-reveal"])
async def test_the_summary_takes_at_most_8_queries(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, shape: Shape, revealed: bool
) -> None:
    b = await build_big(aapi, auth_db, shape)
    clock.set(b.reveal if revealed else b.reveal - ONE_US)
    if revealed:
        # 연출 본 기록이 있는 계정과 없는 계정 모두 같은 상한(#76 3덩어리 `viewer.reveal_seen`).
        assert aapi.reveal_seen(b.viewer.token, b.code).status_code == 201
    for name, p in viewers(b).items():
        r = assert_within(partial(aapi.summary, p.token, b.code), CAP_SUMMARY, f"summary {name}")
        assert r.json()["viewer"]["reveal_seen"] is (revealed and name == "participant")
        if name != "stranger":
            s = r.json()["summary"]
            # 함께한 사람: 참여자 + 닉네임 있는 주인(답 없음).
            assert len(s["participants"]) == shape.participants + 1


@pytest.mark.parametrize("shape", SHAPES)
@pytest.mark.parametrize("revealed", [False, True], ids=["before-reveal", "after-reveal"])
async def test_the_answer_list_takes_at_most_6_queries(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, shape: Shape, revealed: bool
) -> None:
    b = await build_big(aapi, auth_db, shape)
    clock.set(b.reveal if revealed else b.reveal - ONE_US)
    for name, p in viewers(b).items():
        r = assert_within(partial(aapi.answers_page, p.token, b.code), CAP_LIST, f"list {name}")
        # 공개 전에는 보는 계정의 답만 온다(참여자 1개, 주인 0개).
        mine = 1 if name == "participant" else 0
        expected = {"stranger": 0}.get(name, min(shape.answers, 50) if revealed else mine)
        assert len(r.json()["answers"]) == expected
        assert_within(partial(aapi.answers_page, p.token, b.code, limit=100), CAP_LIST, "limit=100")
        assert_within(
            partial(aapi.answers_page, p.token, b.code, question_id=b.questions[0], limit=1),
            CAP_LIST,
            "question_id",
        )
        cursor = r.json()["next_cursor"]
        if cursor is not None:
            assert_within(
                partial(aapi.answers_page, p.token, b.code, cursor=cursor, limit=100),
                CAP_LIST,
                "cursor",
            )


@pytest.mark.parametrize("shape", SHAPES)
async def test_posting_an_answer_takes_at_most_9_queries(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, shape: Shape
) -> None:
    b = await build_big(aapi, auth_db, shape)
    clock.set(b.reveal - ONE_US)
    newcomer = aapi.person(f"새참여{secrets.token_hex(3)}")
    q = b.questions[-1]
    assert_within(
        lambda: aapi.post_answer(newcomer.token, b.code, {"question_id": q, "body": "새 답"}),
        CAP_POST,
        "POST before-reveal question (newcomer)",
        status=201,
    )
    assert_within(
        lambda: aapi.post_answer(b.owner.token, b.code, {"question_id": q, "body": "주인 답"}),
        CAP_POST,
        "POST before-reveal question (owner)",
        status=201,
    )
    clock.set(b.reveal)
    assert_within(
        lambda: aapi.post_answer(
            b.viewer.token, b.code, {"question_id": b.after_question, "body": "공개 뒤 답"}
        ),
        CAP_POST,
        "POST after-reveal question (participant)",
        status=201,
    )


# ---------------------------------------------------------------- POST /invites/{code}/reveal-seen


@pytest.mark.parametrize("shape", SHAPES)
async def test_recording_reveal_seen_takes_at_most_7_queries(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, shape: Shape
) -> None:
    b = await build_big(aapi, auth_db, shape)
    clock.set(b.reveal)
    for name, p in (("owner", b.owner), ("participant", b.viewer)):
        assert_within(
            partial(aapi.reveal_seen, p.token, b.code),
            CAP_REVEAL_SEEN,
            f"reveal-seen first ({name})",
            status=201,
        )
        assert_within(
            partial(aapi.reveal_seen, p.token, b.code),
            CAP_REVEAL_SEEN,
            f"reveal-seen again ({name})",
            status=200,
        )


# ---------------------------------------------------------------- /me/profile, 후보 (#76 2a)


@pytest.mark.parametrize("others", [0, 2000], ids=["no-other-accounts", "2000-accounts"])
async def test_profile_endpoints_take_at_most_their_query_caps(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, others: int
) -> None:
    # 후보마다 따로 쓰였는지 묻는 구현은 8번 이상 묻게 되어 상한 5를 넘는다.
    if others:
        await insert_users(
            auth_db, [f"쿼리{i}{secrets.token_hex(3)}" for i in range(others)], clock()
        )
    me = aapi.person()
    assert_within(lambda: aapi.get_profile(me.token), CAP_GET_PROFILE, "GET /me/profile (null)")
    r = assert_within(lambda: aapi.icon_candidates(me.token), CAP_CANDIDATES, "candidates")
    for _ in range(3):
        r = assert_within(lambda: aapi.icon_candidates(me.token), CAP_CANDIDATES, "again")
    chosen = r.json()["candidates"][0]
    body = {"nickname": f"쿼리나{secrets.token_hex(3)}", "icon": chosen}
    assert_within(lambda: aapi.post_profile(me.token, body), CAP_PROFILE, "POST 201", status=201)
    assert_within(lambda: aapi.post_profile(me.token, body), CAP_PROFILE, "POST retry 200")
    assert_within(lambda: aapi.get_profile(me.token), CAP_GET_PROFILE, "GET /me/profile")
