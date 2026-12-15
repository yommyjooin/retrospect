"""계약: `docs/architecture/contracts/diary.md` "경계와 오류", "부수 효과",
"화면이 셀 수 있는 것"(#281).

- 나만 보기·다시 남기기·고치기(`PATCH`) 뒤 다음 요청에서 바뀐 값이 나온다.
  `created_at`과 순서는 그대로.
- 지우기(`DELETE`) 뒤 다음 요청에서 그 답이 없다. 그 시즌에 남은 답이 없으면 묶음도 없다.
  링크 시즌의 마지막 보이는 답은 공개 전후 지우지 못한다(12-15 #420). 남은 답을 모두 지우는 길은
  나만 보는 답만 남은 경우(배포 전 데이터, DB로 준비)다.
- 지운 시즌의 답: `PATCH`는 `409 season_deleted`(다이어리 그대로), `DELETE`는 받는다.
- 혼자 시즌의 `is_private` 바꾸기는 `409 solo_season`.
- 마지막 보이는 답은 응답만으로 셀 수 있고(`revealed`와 상관없다, 12-15 #420), 그 답의 나만 보기는
  `409 last_visible_answer`다.
- `GET /me/diary`는 읽기만 한다(DB가 바뀌지 않는다).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import dump_database, instant, run_concurrently
from tests.acceptance.support_answers import ONE_US, AnswerApi, Person, assert_error
from tests.acceptance.support_diary import diary, diary_ok
from tests.acceptance.support_visible import force_private, set_deleted_at, set_visibility

DAY = timedelta(days=1)


@dataclass
class Flow:
    me: Person
    other: Person
    owner: Person
    season: dict[str, Any]
    reveal: datetime
    a: list[str]  # me의 답 id, 질문 position 순(q1·q2·q3)


def build(aapi: AnswerApi, *, solo: bool = False) -> Flow:
    tag = uuid.uuid4().hex[:6]
    me = aapi.person(f"바꿈{tag}")
    other = aapi.person(f"딴{tag}")
    owner = me if solo else aapi.person(f"주{tag}")
    reveal = aapi.clock() + 2 * DAY
    season = aapi.new_season(owner, ["하나", "둘", "셋"], reveal_at=reveal)
    code = season["invite_code"]
    qs = [q["id"] for q in season["questions"]]
    a: list[str] = []
    for qid in reversed(qs):  # position과 거꾸로 답한다
        aapi.clock.advance(timedelta(seconds=1))
        a.insert(0, aapi.answer(me, code, qid, f"처음 {qid[:4]}")["id"])
    if not solo:
        aapi.answer(other, code, qs[0], "남의 답")
    return Flow(me, other, owner, season, reveal, a)


def bundle(aapi: AnswerApi, p: Person) -> dict[str, Any]:
    [only] = diary_ok(aapi, p)["seasons"]
    out: dict[str, Any] = only
    return out


def snapshot(b: dict[str, Any]) -> list[tuple[str, str, bool, datetime]]:
    return [(a["id"], a["body"], a["is_private"], instant(a["created_at"])) for a in b["answers"]]


WHEN = [
    pytest.param(-DAY, id="before"),
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(10 * DAY, id="after"),
]


@pytest.mark.parametrize("delta", WHEN)
def test_patched_body_and_is_private_show_up_on_the_next_request_with_the_same_order(
    aapi: AnswerApi, delta: timedelta
) -> None:
    f = build(aapi)
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    start = snapshot(bundle(aapi, f.me))
    assert [s[0] for s in start] == f.a
    r = aapi.patch_answer(f.me.token, f.a[1], {"body": "  고친 글  "})
    assert r.status_code == 200, r.text
    aapi.set_private(f.me, f.a[2], True)  # 보이는 답이 남아 있어 공개 후에도 된다
    got = snapshot(bundle(aapi, f.me))
    assert got == [
        start[0],
        (f.a[1], "고친 글", False, start[1][3]),
        (f.a[2], start[2][1], True, start[2][3]),
    ]
    aapi.set_private(f.me, f.a[2], False)  # 다시 남기기
    r = aapi.patch_answer(f.me.token, f.a[2], {"body": "저장", "is_private": True})
    assert r.status_code == 200, r.text
    got = snapshot(bundle(aapi, f.me))
    assert got[2] == (f.a[2], "저장", True, start[2][3])
    assert [g[0] for g in got] == f.a


@pytest.mark.parametrize("delta", WHEN)
def test_a_deleted_answer_is_gone_and_the_last_visible_one_cannot_be_deleted(
    aapi: AnswerApi, delta: timedelta
) -> None:
    f = build(aapi)
    aid = aapi.set_private(f.me, f.a[2], True)["id"]  # 나만 보는 답은 언제든 지운다
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    assert aapi.delete_answer(f.me.token, aid).status_code == 204
    assert [s[0] for s in snapshot(bundle(aapi, f.me))] == f.a[:2]
    assert aapi.delete_answer(f.me.token, f.a[1]).status_code == 204
    assert [s[0] for s in snapshot(bundle(aapi, f.me))] == f.a[:1]
    last = aapi.delete_answer(f.me.token, f.a[0])
    # 마지막 보이는 답은 공개 전후 지우지 못한다(answers 계약, 12-15 #420). 묶음 그대로.
    assert_error(last, 409, "last_visible_answer")
    assert [s[0] for s in snapshot(bundle(aapi, f.me))] == f.a[:1]


@pytest.mark.parametrize("delta", WHEN)
async def test_deleting_the_last_remaining_private_answer_removes_the_bundle(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    f = build(aapi)
    for aid in f.a:  # 나만 보는 답만 있는 계정(배포 전 데이터)
        await force_private(auth_db, aid)
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    for i, aid in enumerate(f.a):
        assert aapi.delete_answer(f.me.token, aid).status_code == 204
        if i < len(f.a) - 1:
            assert [s[0] for s in snapshot(bundle(aapi, f.me))] == f.a[i + 1 :]
    assert diary_ok(aapi, f.me) == {"seasons": [], "next_cursor": None}


async def test_in_a_deleted_season_patch_is_refused_and_the_diary_is_unchanged(
    aapi: AnswerApi, auth_db: Any
) -> None:
    f = build(aapi)
    await set_deleted_at(auth_db, f.season["id"], aapi.clock())
    before = bundle(aapi, f.me)
    assert before["is_deleted"] is True
    for payload in ({"body": "고침"}, {"is_private": True}, {"body": "x", "is_private": True}):
        assert_error(aapi.patch_answer(f.me.token, f.a[0], payload), 409, "season_deleted")
    assert bundle(aapi, f.me) == before


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_deleted_season_every_answer_can_be_deleted_and_then_the_bundle_is_gone(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    f = build(aapi)
    await set_deleted_at(auth_db, f.season["id"], aapi.clock())
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    for i, aid in enumerate(f.a):
        assert aapi.delete_answer(f.me.token, aid).status_code == 204
        if i < 2:
            assert [s[0] for s in snapshot(bundle(aapi, f.me))] == f.a[i + 1 :]
    assert diary_ok(aapi, f.me) == {"seasons": [], "next_cursor": None}


async def test_in_a_solo_season_changing_is_private_is_refused_and_the_diary_is_unchanged(
    aapi: AnswerApi, auth_db: Any
) -> None:
    f = build(aapi, solo=True)
    aapi.set_private(f.me, f.a[1], True)
    await set_visibility(auth_db, f.season["id"], "private")
    before = bundle(aapi, f.me)
    assert before["is_solo"] is True
    assert_error(aapi.patch_answer(f.me.token, f.a[0], {"is_private": True}), 409, "solo_season")
    assert_error(aapi.patch_answer(f.me.token, f.a[1], {"is_private": False}), 409, "solo_season")
    assert bundle(aapi, f.me) == before


def visible_in(b: dict[str, Any]) -> list[str]:
    return [a["id"] for a in b["answers"] if not a["is_private"]]


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_solo_season_every_answer_can_be_deleted_and_the_bundle_goes(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    # 혼자 시즌 묶음의 하나뿐인 답 `DELETE`는 공개 전(`reveal_at - 1µs`)에도 `204`(12-15 #420).
    f = build(aapi, solo=True)
    await set_visibility(auth_db, f.season["id"], "private")
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    assert bundle(aapi, f.me)["is_solo"] is True
    for aid in f.a:
        assert aapi.delete_answer(f.me.token, aid).status_code == 204
    assert diary_ok(aapi, f.me) == {"seasons": [], "next_cursor": None}


def last_visible(b: dict[str, Any]) -> str | None:
    """계약 "화면이 셀 수 있는 것": 혼자 아님, 지운 시즌 아님, 보이는 답이 하나뿐.

    12-15 #420: `revealed` 값과 상관없다(전에는 공개됐을 때만).
    """
    if b["is_solo"] or b["is_deleted"]:
        return None
    shown = visible_in(b)
    return shown[0] if len(shown) == 1 else None


@pytest.mark.parametrize("delta", WHEN)
def test_the_last_visible_answer_counted_from_the_diary_matches_the_servers_refusal(
    aapi: AnswerApi, delta: timedelta
) -> None:
    f = build(aapi)
    aapi.set_private(f.me, f.a[1], True)
    aapi.set_private(f.me, f.a[2], True)
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    b = bundle(aapi, f.me)
    counted = last_visible(b)
    r = aapi.patch_answer(f.me.token, f.a[0], {"is_private": True})
    # 공개 전(`revealed: false`)에도 셀 수 있고 서버도 거절한다(12-15 #420).
    assert b["revealed"] is (delta >= timedelta(0))
    assert counted == f.a[0]
    assert_error(r, 409, "last_visible_answer")
    assert bundle(aapi, f.me) == b
    assert_error(aapi.delete_answer(f.me.token, f.a[0]), 409, "last_visible_answer")
    # 고쳐 남기기(`{"body"}`)는 받는다.
    edited = aapi.patch_answer(f.me.token, f.a[0], {"body": "고쳐 남김"})
    assert edited.status_code == 200, edited.text


@pytest.mark.parametrize("delta", WHEN)
def test_with_two_visible_answers_none_is_the_last_visible_answer(
    aapi: AnswerApi, delta: timedelta
) -> None:
    f = build(aapi)
    aapi.set_private(f.me, f.a[2], True)
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    b = bundle(aapi, f.me)
    assert visible_in(b) == f.a[:2]
    assert last_visible(b) is None
    aapi.set_private(f.me, f.a[0], True)
    b = bundle(aapi, f.me)
    assert last_visible(b) == f.a[1]
    assert_error(
        aapi.patch_answer(f.me.token, f.a[1], {"is_private": True}), 409, "last_visible_answer"
    )


# ---------------------------------------------------------------- 부수 효과 없음


@pytest.mark.parametrize("delta", WHEN)
async def test_reading_the_diary_changes_nothing_in_the_database(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    f = build(aapi)
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    aapi.relogin(f.other)
    before = await dump_database(auth_db)
    for p in (f.me, f.other, f.owner):
        for limit in (None, 1):
            r = diary(aapi, p.token, limit=limit)
            assert r.status_code == 200, r.text
    r = diary(aapi, f.me.token, limit="0")
    assert r.status_code == 400
    assert await dump_database(auth_db) == before


def test_two_reads_in_a_row_give_the_same_bytes(aapi: AnswerApi) -> None:
    f = build(aapi)
    aapi.clock.set(f.reveal + DAY)
    aapi.relogin(f.me)
    first = diary(aapi, f.me.token)
    second = diary(aapi, f.me.token)
    assert first.status_code == second.status_code == 200
    assert first.content == second.content


# ---------------------------------------------------------------- 동시성


@pytest.mark.parametrize("delta", [-DAY, 10 * DAY], ids=["before", "after"])
def test_reads_racing_patches_and_deletes_are_all_200_and_each_is_one_consistent_state(
    aapi: AnswerApi, delta: timedelta
) -> None:
    # 계약 "성능과 동시성": 잠금 없이도 응답은 200이고, 요청 중 어느 한 시점의 상태다.
    f = build(aapi)
    tag = uuid.uuid4().hex[:6]
    owner2 = aapi.person(f"둘째주{tag}")
    second = aapi.new_season(owner2, ["가", "나"], reveal_at=f.reveal)
    code2 = second["invite_code"]
    b = [
        aapi.answer(f.me, code2, q["id"], f"둘째 {q['id'][:4]}")["id"] for q in second["questions"]
    ]
    aapi.set_private(f.me, f.a[2], True)
    aapi.set_private(f.me, b[1], True)
    aapi.clock.set(f.reveal + delta)
    aapi.relogin(f.me)
    start = {s["id"]: s for s in diary_ok(aapi, f.me)["seasons"]}
    known_bodies = {a["id"]: {a["body"]} for s in start.values() for a in s["answers"]}
    known_bodies[f.a[0]].add("동시에 고친 글")

    reads = [lambda: diary(aapi, f.me.token) for _ in range(8)]
    writes = [
        lambda: aapi.patch_answer(f.me.token, f.a[0], {"body": "동시에 고친 글"}),
        lambda: aapi.patch_answer(f.me.token, f.a[1], {"is_private": True}),
        lambda: aapi.delete_answer(f.me.token, f.a[2]),
        lambda: aapi.delete_answer(f.me.token, b[1]),  # 나만 보는 답: 언제든 지운다
        lambda: aapi.delete_answer(f.me.token, b[0]),
    ]
    results = run_concurrently([*reads, *writes, *reads])
    read_results = results[:8] + results[13:]
    for r in results[8:13]:
        assert r.status_code in (200, 204, 409), r.text
    for r in read_results:
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["next_cursor"] is None
        for s in body["seasons"]:
            assert s["id"] in start
            assert s["answers"], "빈 answers 묶음이 나왔다"
            ids = [a["id"] for a in s["answers"]]
            start_ids = [a["id"] for a in start[s["id"]]["answers"]]
            assert ids == [i for i in start_ids if i in ids], "순서가 바뀌었다"
            for a in s["answers"]:
                assert a["body"] in known_bodies[a["id"]], a
    final = diary_ok(aapi, f.me)
    assert all(s["answers"] for s in final["seasons"])
