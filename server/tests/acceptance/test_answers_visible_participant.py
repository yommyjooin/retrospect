"""계약: `docs/architecture/contracts/answers.md`(#176, 12-15 #420) "용어"의 참여자·보이는 답·함께한
사람·나만 보는 답만 있는 계정, "경계와 오류"의 "나만 보는 답만 있는 계정 A", "공개 전 모두 지우기",
`GET /invites/{code}/answers`의 "볼 수 있는 계정이 아니면 보는 계정의 답만".

- 참여자: 공개 전·공개 시각·공개 후 모두 보이는 답 하나 이상(12-15 #420 대표 결정 A).
- 나만 보는 답만 있는 계정 A(배포 전 데이터. API로는 만들 수 없어 `force_private`로 DB에 준비):
  공개 전후 참여자가 아니다(`summary` `null`, `viewer.is_participant` false, 답 목록은 A의 답만
  (나만 보는 답 포함), 공개 뒤 질문 `403 not_participant`, 연출 본 기록 `403 not_participant`,
  `participants`·`people_count`(시즌 요약과 로그인 없는 `GET /invites/{code}` 둘 다)에서 빠짐).
  `people_count`는 `reveal_at - 1µs`와 `reveal_at`에 같다. A가 하나를 다시 남기면(`200`) 그다음
  요청부터 참여자다. API로 A를 만들려는 요청(마지막 보이는 답 나만 보기)은
  `409 last_visible_answer`.
- 공개 전 모두 지우기: 링크 시즌 참여자의 마지막 보이는 답 `DELETE`는 공개 전에도 `409`. 나만 보는
  답만 있는 계정은 그 답을 모두 지울 수 있고(`204`), 공개 후 공개 전 질문에 하나를 남기면 참여자다.

세계(`support_private.PrivateWorld`): 주인(답 없음), a(a1, a2), b(b1), c(c2), stranger.
함께한 사람은 처음에 주인·a·b·c 넷.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, RecordingSender
from tests.acceptance.support_answers import ONE_US, AnswerApi, Person, assert_error
from tests.acceptance.support_private import (
    PrivateWorld,
    answer_row,
    build_private_world_kit,
    ids_of,
    reveal_seen_rows,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import LAST_VISIBLE, force_private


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


AT_AND_AFTER = [
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(ONE_US, id="1us-after"),
    pytest.param(timedelta(days=365), id="365-days-after"),
]
ANY_TIME = [pytest.param(-ONE_US, id="1us-before"), *AT_AND_AFTER]
# #293: 새 답은 지난 시즌(공개 14일 뒤) 전까지만 받는다. 새 답의 다른 규칙은 그 전까지 본다.
FROM_REVEAL_UNTIL_PAST = [
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(ONE_US, id="1us-after"),
    pytest.param(timedelta(days=14) - ONE_US, id="1us-before-past"),
]


async def make_all_of_a_private(auth_db: Any, pw: PrivateWorld) -> None:
    """a의 답 둘을 모두 나만 보는 답으로 만든다(배포 전 데이터 흉내, DB `UPDATE`).

    12-15 #420 뒤에는 API로 이 상태를 만들 수 없다(둘째는 `409 last_visible_answer`).
    """
    await force_private(auth_db, pw.ids["a1"])
    await force_private(auth_db, pw.ids["a2"])


def go_to(aapi: AnswerApi, pw: PrivateWorld, delta: timedelta) -> None:
    aapi.clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)  # 세션 30일


def participant_names(aapi: AnswerApi, viewer: Person, code: str) -> list[str]:
    s = aapi.summary_ok(viewer, code)
    assert s["summary"] is not None
    return [p["nickname"] for p in s["summary"]["participants"]]


def invite_people_count(aapi: AnswerApi, code: str) -> int:
    r = aapi.invite(code)
    assert r.status_code == 200, r.text
    count: int = r.json()["season"]["people_count"]
    return count


# ============================================================ 나만 보는 답만 있는 계정 (12-15 #420)


@pytest.mark.parametrize("when", ["1us-before", "at-reveal"], ids=["1us-before", "at-reveal"])
async def test_making_the_last_of_two_visible_answers_private_is_409_so_the_api_cannot_make_one(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, when: str
) -> None:
    go_to(aapi, pw, -ONE_US if when == "1us-before" else timedelta(0))
    aapi.set_private(pw.a, pw.ids["a1"], True)
    assert_error(
        aapi.patch_answer(pw.a.token, pw.ids["a2"], {"is_private": True}), 409, LAST_VISIBLE
    )
    row = await answer_row(auth_db, pw.ids["a2"])
    assert row is not None and row["is_private"] is False
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"]["is_participant"] is True
    assert s["season"]["people_count"] == 4


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_an_account_whose_answers_are_all_private_gets_summary_null_before_and_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, delta)
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"] == {
        "is_owner": False,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert s["summary"] is None
    assert s["season"]["people_count"] == 3


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_an_account_whose_answers_are_all_private_lists_only_its_own_answers(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, delta)
    got = aapi.answers_all(pw.a, pw.code)
    assert ids_of(got) == [pw.ids["a1"], pw.ids["a2"]]
    for item in got:
        assert item["is_mine"] is True and item["is_private"] is True
        assert item["body"] == pw.bodies[pw.name_of(item["id"])]
    assert ids_of(aapi.answers_all(pw.a, pw.code, limit=1)) == [pw.ids["a1"], pw.ids["a2"]]
    assert ids_of(aapi.answers_all(pw.a, pw.code, question_id=pw.q1)) == [pw.ids["a1"]]
    assert ids_of(aapi.answers_all(pw.a, pw.code, question_id=pw.q2, limit=1)) == [pw.ids["a2"]]
    r = aapi.answers_page(pw.a.token, pw.code, limit=100)
    for name in ("b1", "c2"):
        assert pw.ids[name] not in r.text
        assert pw.bodies[name] not in r.text
    for p in (pw.b, pw.c):
        assert p.nickname and p.nickname not in r.text


async def test_the_own_list_of_an_all_private_account_pages_with_next_cursor_only_over_own_answers(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, timedelta(0))
    first = aapi.answers_ok(pw.a, pw.code, limit=1)
    assert ids_of(first["answers"]) == [pw.ids["a1"]]
    assert first["next_cursor"] is not None
    second = aapi.answers_ok(pw.a, pw.code, limit=1, cursor=first["next_cursor"])
    assert ids_of(second["answers"]) == [pw.ids["a2"]]
    # 남은 것은 남의 답(c2)뿐이므로 범위 밖: null.
    assert second["next_cursor"] is None


@pytest.mark.parametrize("delta", FROM_REVEAL_UNTIL_PAST)
async def test_from_reveal_an_all_private_account_cannot_answer_the_after_reveal_question(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, delta)
    r = aapi.post_answer(pw.a.token, pw.code, {"question_id": pw.q_after, "body": "뒤 답"})
    assert_error(r, 403, "not_participant")
    assert ids_of(aapi.answers_all(pw.a, pw.code)) == [pw.ids["a1"], pw.ids["a2"]]
    assert all(x["question_id"] != pw.q_after for x in aapi.answers_all(pw.owner, pw.code))


@pytest.mark.parametrize("delta", AT_AND_AFTER)
async def test_from_reveal_an_account_whose_answers_are_all_private_cannot_record_reveal_seen(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, delta)
    assert_error(aapi.reveal_seen(pw.a.token, pw.code), 403, "not_participant")
    assert await reveal_seen_rows(auth_db) == []


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_an_all_private_account_is_out_of_participants_and_people_count_at_any_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, delta)
    assert invite_people_count(aapi, pw.code) == 3
    for viewer in (pw.owner, pw.b, pw.c):
        s = aapi.summary_ok(viewer, pw.code)
        assert s["season"]["people_count"] == 3
        names = participant_names(aapi, viewer, pw.code)
        assert sorted(names) == sorted(
            [n for n in (pw.owner.nickname, pw.b.nickname, pw.c.nickname) if n]
        )
        assert pw.a.nickname not in names
    # 남의 목록에도 a의 답은 없다(나만 보는 답).
    for viewer in (pw.owner, pw.b, pw.c):
        assert {pw.ids["a1"], pw.ids["a2"]}.isdisjoint(ids_of(aapi.answers_all(viewer, pw.code)))
    # 낯선 사람이 받는 요약에도 사람 수만 3.
    s = aapi.summary_ok(pw.stranger, pw.code)
    assert s["summary"] is None and s["season"]["people_count"] == 3


async def test_the_people_count_does_not_change_at_reveal_for_an_all_private_account(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 12-15 #420: 공개 시각이 지나도 아무도 함께한 사람에 들거나 빠지지 않는다.
    await make_all_of_a_private(auth_db, pw)
    aapi.clock.set(pw.reveal - ONE_US)
    assert invite_people_count(aapi, pw.code) == 3
    assert aapi.summary_ok(pw.b, pw.code)["season"]["people_count"] == 3
    aapi.clock.set(pw.reveal)
    assert invite_people_count(aapi, pw.code) == 3
    assert aapi.summary_ok(pw.b, pw.code)["season"]["people_count"] == 3


async def test_an_all_private_account_does_not_read_others_shared_answers_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, timedelta(hours=1))
    r = aapi.answers_page(pw.a.token, pw.code, question_id=pw.q1)
    assert r.status_code == 200, r.text
    assert ids_of(r.json()["answers"]) == [pw.ids["a1"]]
    assert pw.bodies["b1"] not in r.text


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"is_private": False}, id="share-again"),
        pytest.param({"is_private": False, "body": "다시 남긴 글"}, id="share-again-with-body"),
    ],
)
async def test_sharing_one_again_after_reveal_makes_the_account_a_participant_from_the_next_request(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, payload: dict[str, Any]
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, timedelta(hours=2))
    assert aapi.summary_ok(pw.a, pw.code)["summary"] is None
    r = aapi.patch_answer(pw.a.token, pw.ids["a2"], payload)
    assert r.status_code == 200, r.text
    assert r.json()["answer"]["is_private"] is False

    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"]["is_participant"] is True
    assert s["summary"] is not None
    assert s["season"]["people_count"] == 4
    assert invite_people_count(aapi, pw.code) == 4
    assert pw.a.nickname in participant_names(aapi, pw.b, pw.code)
    got = {a["id"]: a for a in aapi.answers_all(pw.a, pw.code)}
    assert set(got) == set(pw.ids.values())
    assert got[pw.ids["b1"]]["body"] == pw.bodies["b1"]
    assert got[pw.ids["a1"]]["is_private"] is True
    created = aapi.post_answer(pw.a.token, pw.code, {"question_id": pw.q_after, "body": "뒤"})
    assert created.status_code == 201, created.text
    assert aapi.reveal_seen(pw.a.token, pw.code).status_code == 201
    row = await answer_row(auth_db, pw.ids["a2"])
    assert row is not None and row["is_private"] is False


def test_an_account_with_one_shared_answer_left_is_still_a_participant_after_reveal(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    go_to(aapi, pw, timedelta(0))
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"]["is_participant"] is True and s["summary"] is not None
    assert s["season"]["people_count"] == 4
    assert pw.bodies["b1"] in {a["body"] for a in aapi.answers_all(pw.a, pw.code)}


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_an_owner_whose_answers_are_all_private_still_views_but_is_not_a_participant(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    # 답은 공개 전에 남긴다(지난 시즌에는 새 답을 받지 않는다, #293).
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 답")
    go_to(aapi, pw, delta)
    # 링크 시즌 주인의 마지막 보이는 답 나만 보기는 `409`다(결정 9, 12-15 #420): DB로 준비한다.
    assert_error(
        aapi.patch_answer(pw.owner.token, mine["id"], {"is_private": True}), 409, LAST_VISIBLE
    )
    await force_private(auth_db, mine["id"])
    s = aapi.summary_ok(pw.owner, pw.code)
    assert s["viewer"] == {
        "is_owner": True,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    # 주인은 원래 볼 수 있는 계정이다: 요약과 남의 답을 받고, 닉네임이 있으니 함께한 사람이다.
    assert s["summary"] is not None
    assert pw.owner.nickname in participant_names(aapi, pw.owner, pw.code)
    assert s["season"]["people_count"] == 4
    if delta >= timedelta(0):
        assert pw.bodies["b1"] in {a["body"] for a in aapi.answers_all(pw.owner, pw.code)}


# ================================================================ 공개 전 모두 지우기 (12-15 #420)


@pytest.mark.parametrize("delta", [-ONE_US, -timedelta(days=1)], ids=["1us-before", "1d-before"])
async def test_before_reveal_deleting_the_last_visible_answer_is_409_and_keeps_participation(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    # 12-15 #420(전의 12-07 #169 "공개 전 모두 지우기"를 덮음).
    aapi.clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)
    assert aapi.delete_answer(pw.a.token, pw.ids["a1"]).status_code == 204
    assert aapi.summary_ok(pw.a, pw.code)["summary"] is not None  # a2가 남아 있다
    assert_error(aapi.delete_answer(pw.a.token, pw.ids["a2"]), 409, LAST_VISIBLE)
    row = await answer_row(auth_db, pw.ids["a2"])
    assert row is not None and row["body"] == pw.bodies["a2"] and row["is_private"] is False
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["summary"] is not None and s["viewer"]["is_participant"] is True
    assert invite_people_count(aapi, pw.code) == 4
    # c의 하나뿐인 답도 같다.
    assert_error(aapi.delete_answer(pw.c.token, pw.ids["c2"]), 409, LAST_VISIBLE)
    assert await answer_row(auth_db, pw.ids["c2"]) is not None
    aapi.clock.set(pw.reveal)
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["summary"] is not None and s["season"]["people_count"] == 4
    assert pw.a.nickname in participant_names(aapi, pw.b, pw.code)


async def test_a_private_only_account_that_deleted_every_answer_comes_back_by_answering_later(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await force_private(auth_db, pw.ids["c2"])  # 나만 보는 답만 있는 c(배포 전 데이터)
    aapi.clock.set(pw.reveal - ONE_US)
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["summary"] is None and s["season"]["people_count"] == 3
    go_to(aapi, pw, timedelta(days=1))
    assert aapi.summary_ok(pw.c, pw.code)["summary"] is None
    assert_error(aapi.reveal_seen(pw.c.token, pw.code), 403, "not_participant")
    item = aapi.answer(pw.c, pw.code, pw.q1, "다시 왔다")
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["viewer"]["is_participant"] is True and s["summary"] is not None
    assert s["season"]["people_count"] == 4
    got = {a["id"]: a for a in aapi.answers_all(pw.c, pw.code)}
    assert got[item["id"]]["is_mine"] is True
    assert got[pw.ids["b1"]]["body"] == pw.bodies["b1"]


async def test_an_all_private_account_comes_back_by_answering_a_before_question_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # c의 답은 c2 하나. 나만 보는 답으로 준비 → 공개 후 참여자 아님 → 공개 전 질문 q1에 남기면
    # 참여자.
    await force_private(auth_db, pw.ids["c2"])
    go_to(aapi, pw, timedelta(hours=3))
    assert aapi.summary_ok(pw.c, pw.code)["summary"] is None
    aapi.answer(pw.c, pw.code, pw.q1, "새로 남김")
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["viewer"]["is_participant"] is True and s["summary"] is not None
    assert pw.bodies["a1"] in {a["body"] for a in aapi.answers_all(pw.c, pw.code)}


@pytest.mark.parametrize("delta", ANY_TIME)
async def test_sharing_one_again_makes_a_private_only_account_a_participant_at_any_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await make_all_of_a_private(auth_db, pw)
    go_to(aapi, pw, delta)
    assert aapi.summary_ok(pw.a, pw.code)["viewer"]["is_participant"] is False
    assert invite_people_count(aapi, pw.code) == 3
    aapi.set_private(pw.a, pw.ids["a1"], False)
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"]["is_participant"] is True and s["summary"] is not None
    assert invite_people_count(aapi, pw.code) == 4
    # 이제 a1이 마지막 보이는 답이다: 다시 나만 보기는 `409`.
    assert_error(
        aapi.patch_answer(pw.a.token, pw.ids["a1"], {"is_private": True}), 409, LAST_VISIBLE
    )
