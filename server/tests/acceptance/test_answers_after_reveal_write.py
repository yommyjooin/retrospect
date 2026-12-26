"""계약: `docs/architecture/contracts/answers.md` "`POST /invites/{code}/answers`"(#76 3덩어리),
"경계와 오류"의 "공개일 경계", "공개 후 처음 남기기", "공개 후 읽기".

- 공개 전 질문은 `reveal_at - 1µs`, `reveal_at`, 지난 시즌 1µs 전(#293) 모두 `201`.
  `question_closed`는 이 계약의 어느 응답에도 나오지 않는다.
- 공개 뒤 질문: 공개 전이면 `409 question_not_open`, 공개 후 볼 수 있는 계정이 아니면
  `403 not_participant`(앞 것이 먼저).
- 함께하지 않은 사람 X가 공개 후 공개 전 질문에 답하면(`201`) 그다음 요청부터 참여자: 남의 남긴 답
  본문을 읽고, `summary`를 받고, 공개 뒤 질문에 답하고, 연출 본 기록이 `201`이다.
- 공개 후에 만든 답도 볼 수 있는 계정에게 바로 보인다. 응답 `is_private: false`.
- `already_answered`는 나만 보는 답이어도, `season_full`은 나만 보는 답도 센다.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, RecordingSender, instant
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Person,
    assert_answer_item,
    assert_error,
)
from tests.acceptance.support_lists import insert_answers
from tests.acceptance.support_private import (
    PrivateWorld,
    answer_row,
    build_private_world_kit,
    ids_of,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import force_private


@pytest.fixture(scope="module")
async def pw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[PrivateWorld]]:
    async with save_world(engine, sessionmaker, AnswerApi, build_private_world_kit) as saved:
        yield saved


@pytest.fixture
async def pw(
    pw_saved: SavedWorld[PrivateWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> PrivateWorld:
    return await pw_saved.load(WorldKit(aapi, make, engine, clock, sender))


def post(aapi: AnswerApi, p: Person, w: PrivateWorld, qid: str, body: str = "답") -> Any:
    return aapi.post_answer(p.token, w.code, {"question_id": qid, "body": body})


def created(r: Any) -> dict[str, Any]:
    assert r.status_code == 201, r.text
    payload = r.json()
    assert set(payload) == {"answer"}, payload
    return assert_answer_item(payload["answer"])


BOUNDARY = [
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(ONE_US, id="1us-after"),
    # #293: 지난 시즌 전까지만 받는다(기본 전환 간격 14일).
    pytest.param(timedelta(days=14) - ONE_US, id="1us-before-past"),
]


# ================================================================ 공개 전 질문은 지난 시즌 전까지


@pytest.mark.parametrize("delta", BOUNDARY)
@pytest.mark.parametrize("who", ["stranger", "owner", "b"])
async def test_a_before_reveal_question_accepts_an_answer_until_the_past_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, delta: timedelta, who: str
) -> None:
    now = clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)
    p = pw.people()[who]
    qid = pw.q2 if who == "b" else pw.q1  # b는 q1에 이미 답이 있다
    r = post(aapi, p, pw, qid, "  공개 즈음 답  ")
    assert "question_closed" not in r.text
    item = created(r)
    assert item["body"] == "공개 즈음 답"
    assert item["is_mine"] is True
    assert item["is_private"] is False
    assert item["author_nickname"] == p.nickname
    assert instant(item["created_at"]) == now
    row = await answer_row(auth_db, item["id"])
    assert row is not None and row["is_private"] is False


def test_question_closed_is_in_no_answer_response_after_reveal(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal + timedelta(days=3))
    responses = [
        post(aapi, pw.a, pw, pw.q1),  # 이미 답함
        post(aapi, pw.stranger, pw, pw.q1),  # 처음 남기기
        post(aapi, pw.stranger, pw, pw.q1),  # 방금 답함
        post(aapi, pw.owner, pw, pw.q2),
        aapi.patch_answer(pw.a.token, pw.ids["a1"], {"body": "공개 후 고침"}),
        aapi.patch_answer(pw.a.token, pw.ids["a1"], {"is_private": True}),
        aapi.delete_answer(pw.a.token, pw.ids["a2"]),
    ]
    for r in responses:
        assert r.status_code in (200, 201, 204, 409), r.text
        assert "question_closed" not in r.text
        assert "answer_locked" not in r.text


def test_answering_again_after_reveal_is_already_answered(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    assert_error(post(aapi, pw.a, pw, pw.q1), 409, "already_answered")


# ================================================================ 공개 뒤 질문 규칙 그대로


def test_after_reveal_question_is_not_open_before_reveal_even_for_a_stranger(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal - ONE_US)
    assert_error(post(aapi, pw.stranger, pw, pw.q_after), 409, "question_not_open")
    assert_error(post(aapi, pw.owner, pw, pw.q_after), 409, "question_not_open")
    assert_error(post(aapi, pw.a, pw, pw.q_after), 409, "question_not_open")


@pytest.mark.parametrize("delta", BOUNDARY[1:])
def test_after_reveal_question_refuses_a_stranger_with_not_participant(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock, delta: timedelta
) -> None:
    clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)
    assert_error(post(aapi, pw.stranger, pw, pw.q_after), 403, "not_participant")
    created(post(aapi, pw.owner, pw, pw.q_after))  # 주인은 답이 없어도
    created(post(aapi, pw.a, pw, pw.q_after))


# ================================================================ 공개 후 처음 남기기


async def test_a_stranger_who_answers_after_reveal_becomes_a_participant_from_the_next_request(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal + timedelta(days=1))
    x = pw.stranger
    people_before = aapi.invite(pw.code).json()["season"]["people_count"]
    # 아직 함께하지 않은 사람.
    assert aapi.answers_ok(x, pw.code) == {"answers": [], "next_cursor": None}
    s = aapi.summary_ok(x, pw.code)
    assert s["summary"] is None and s["viewer"]["is_participant"] is False
    assert_error(post(aapi, x, pw, pw.q_after), 403, "not_participant")
    assert_error(aapi.reveal_seen(x.token, pw.code), 403, "not_participant")

    mine = created(post(aapi, x, pw, pw.q1, "늦게 남긴 답"))

    # 그다음 요청부터 참여자.
    got = aapi.answers_all(x, pw.code)
    assert ids_of(got) == [*[pw.ids[n] for n in pw.order], mine["id"]]
    assert {a["body"] for a in got} == {*pw.bodies.values(), "늦게 남긴 답"}
    s = aapi.summary_ok(x, pw.code)
    assert s["viewer"]["is_participant"] is True
    assert s["summary"] is not None
    assert x.nickname in [p["nickname"] for p in s["summary"]["participants"]]
    assert s["season"]["people_count"] == people_before + 1
    created(post(aapi, x, pw, pw.q_after, "공개 뒤 답"))
    r = aapi.reveal_seen(x.token, pw.code)
    assert r.status_code == 201, r.text


@pytest.mark.parametrize("viewer", ["owner", "a", "c"])
def test_an_answer_made_after_reveal_is_seen_at_once_by_those_who_can_view(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock, viewer: str
) -> None:
    clock.set(pw.reveal + timedelta(hours=2))
    mine = created(post(aapi, pw.stranger, pw, pw.q2, "공개 후 새 답"))
    seen = {a["id"]: a for a in aapi.answers_all(pw.people()[viewer], pw.code)}
    assert seen[mine["id"]]["body"] == "공개 후 새 답"
    assert seen[mine["id"]]["is_mine"] is False
    assert seen[mine["id"]]["is_private"] is False
    # 목록 끝(가장 늦은 created_at)에 온다.
    assert list(seen)[-1] == mine["id"]


async def test_a_former_participant_can_come_back_after_reveal_by_answering_again(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 12-15 #420: 마지막 보이는 답은 공개 전에도 지울 수 없다. 답을 모두 지운 계정은 나만 보는 답만
    # 있던 계정(배포 전 데이터, DB로 준비)이 그 답을 지운 경우뿐이다.
    clock.set(pw.reveal - ONE_US)
    await force_private(auth_db, pw.ids["c2"])
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    clock.set(pw.reveal)
    assert aapi.summary_ok(pw.c, pw.code)["summary"] is None
    created(post(aapi, pw.c, pw, pw.q1, "다시 왔다"))
    assert aapi.summary_ok(pw.c, pw.code)["summary"] is not None
    assert pw.bodies["a1"] in {a["body"] for a in aapi.answers_all(pw.c, pw.code)}


# ================================================================ 나만 보는 답과 셈


async def test_already_answered_holds_when_the_existing_answer_is_private(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    await force_private(auth_db, pw.ids["b1"])  # b의 하나뿐인 답(API로는 409, 12-15 #420)
    for when in (pw.reveal - ONE_US, pw.reveal, pw.reveal + timedelta(days=1)):
        clock.set(when)
        assert_error(post(aapi, pw.b, pw, pw.q1), 409, "already_answered")


async def test_season_full_counts_private_answers(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 세계의 답 4개 중 2개를 나만 보기로 바꾸고, 밖에서 996개를 더해 1000개.
    aapi.set_private(pw.a, pw.ids["a1"], True)
    await force_private(auth_db, pw.ids["c2"])  # c의 하나뿐인 답(API로는 409, 12-15 #420)
    at = clock() - timedelta(hours=1)
    await insert_answers(
        auth_db, [{"question_id": pw.q2, "created_at": at + i * ONE_US} for i in range(996)]
    )
    clock.set(pw.reveal)
    assert_error(post(aapi, pw.stranger, pw, pw.q1), 409, "season_full")
    assert_error(post(aapi, pw.b, pw, pw.q_after), 409, "season_full")
    # 나만 보는 답 하나를 지우면 다시 받는다.
    assert aapi.delete_answer(pw.a.token, pw.ids["a1"]).status_code == 204
    created(post(aapi, pw.stranger, pw, pw.q1))
