"""계약: `docs/architecture/contracts/answers.md`(#76 3덩어리) 나만 보기·다시 남기기·저장.

- "용어": 나만 보는 답(`is_private` true)은 쓴 계정에게만 보인다(시즌 주인에게도). 참여자는 공개
  전후 모두 보이는 답이 있는 계정이다(12-15 #420. 전에는 공개 전에 나만 보는 답도 셌다).
  나만 보는 답만 있는 계정은 API로 새로 생기지 않으므로(마지막 보이는 답의 나만 보기는 `409`)
  테스트는 `force_private`(DB `UPDATE`)로 배포 전 데이터를 흉내 낸다.
- `PATCH /answers/{answer_id}` `{"body"?, "is_private"?}`: ③ `invalid_body`(`is_private`가 JSON
  `true`/`false`가 아님, 두 키 모두 없음) ④ `invalid_answer_body`. 한 트랜잭션, 실패하면 아무것도
  바꾸지 않는다. 같은 값도 `200`. `id`, `question_id`, `created_at`, `author_nickname`은 그대로.
- 바뀐 값은 그다음 요청부터: 나만 보기 → 쓴 계정 말고 누구의 답 목록에도 없음, 다시 남기기 → 같은
  `created_at` 자리로. 허용된 나만 보기는 공개 전후 참여자·함께한 사람·`has_mine`을 바꾸지 않는다
  (보이는 답이 늘 하나 남는다, 12-15 #420).
- 고치기 전 본문은 어디에도 남지 않는다.
- 동시성: 응답은 `200`/`400`/`404`뿐, 최종 값은 `200` 요청들의 어떤 직렬 적용 결과.
- `GET /invites/{code}/answers`: 공개 후 = 내 답 모두 + 남의 남긴 답, 남의 나만 보는 답은 행째 없음.
  공개 전 = 내 답만(나만 보는 답 포함). `next_cursor`도 범위 안의 답만으로.
  새지 않는 것 3: 어느 요청이든 남의 나만 보는 답 본문과 파생값이 SELECT 결과 행에 없다.
- `AnswerItem.is_private`: 그 답의 값. 남의 항목은 늘 `false`.
"""

from __future__ import annotations

import itertools
from collections.abc import AsyncIterator
from datetime import timedelta
from functools import partial
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    RecordingSender,
    dump_database,
    instant,
    run_concurrently,
)
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Captured,
    Person,
    assert_answer_item,
    assert_error,
    assert_unauthorized,
    capture_app_sql,
    is_select,
    markers_in_rows,
    replace_bodies,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_private import (
    PrivateWorld,
    answer_row,
    build_private_world_kit,
    ids_of,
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


def patched(r: Any) -> dict[str, Any]:
    assert r.status_code == 200, r.text
    payload = r.json()
    assert set(payload) == {"answer"}, payload
    return assert_answer_item(payload["answer"])


def listed_ids(aapi: AnswerApi, p: Person, code: str, **kw: Any) -> list[str]:
    return ids_of(aapi.answers_all(p, code, **kw))


# ================================================================ PATCH 요청 검사


NOT_BOOL = [
    pytest.param(0, id="zero"),
    pytest.param(1, id="one"),
    pytest.param(1.0, id="float"),
    pytest.param("true", id="string-true"),
    pytest.param("false", id="string-false"),
    pytest.param(None, id="null"),
    pytest.param([], id="array"),
    pytest.param({}, id="object"),
]


@pytest.mark.parametrize("value", NOT_BOOL)
async def test_is_private_that_is_not_a_json_boolean_is_400_invalid_body(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, value: object
) -> None:
    for payload in ({"is_private": value}, {"is_private": value, "body": "고친 본문"}):
        r = aapi.patch_answer(pw.a.token, pw.ids["a1"], payload)
        assert_error(r, 400, "invalid_body")
    row = await answer_row(auth_db, pw.ids["a1"])
    assert row is not None
    assert (row["body"], row["is_private"]) == (pw.bodies["a1"], False)


@pytest.mark.parametrize("value", [pytest.param(0, id="zero"), pytest.param("true", id="string")])
def test_a_bad_is_private_is_invalid_body_before_a_bad_body(
    aapi: AnswerApi, pw: PrivateWorld, value: object
) -> None:
    r = aapi.patch_answer(pw.a.token, pw.ids["a1"], {"body": "", "is_private": value})
    assert_error(r, 400, "invalid_body")


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"body": "", "is_private": True}, id="empty-body-private"),
        pytest.param({"body": "  ", "is_private": False}, id="blank-body-shared"),
        pytest.param({"body": "가" * 2001, "is_private": True}, id="too-long-private"),
        pytest.param({"body": None, "is_private": True}, id="null-body-private"),
    ],
)
async def test_a_bad_body_with_a_good_is_private_is_400_and_changes_neither(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, payload: dict[str, Any]
) -> None:
    assert_error(aapi.patch_answer(pw.a.token, pw.ids["a1"], payload), 400, "invalid_answer_body")
    row = await answer_row(auth_db, pw.ids["a1"])
    assert row is not None
    assert (row["body"], row["is_private"]) == (pw.bodies["a1"], False)
    # 이미 나만 보는 답이면 `is_private: false`도 함께 무시된다.
    aapi.set_private(pw.a, pw.ids["a2"], True)
    r = aapi.patch_answer(pw.a.token, pw.ids["a2"], {"body": "", "is_private": False})
    assert_error(r, 400, "invalid_answer_body")
    row = await answer_row(auth_db, pw.ids["a2"])
    assert row is not None
    assert (row["body"], row["is_private"]) == (pw.bodies["a2"], True)


def test_someone_elses_answer_is_404_before_a_bad_is_private(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    for target in (pw.ids["b1"], "not-a-uuid", pw.q1):
        for payload in ({"is_private": True}, {"is_private": "x"}, {}):
            assert_error(aapi.patch_answer(pw.a.token, target, payload), 404, "not_found")
    # 시즌 주인도 남의 답을 나만 보기로 바꿀 수 없다.
    assert_error(
        aapi.patch_answer(pw.owner.token, pw.ids["a1"], {"is_private": True}), 404, "not_found"
    )


async def test_without_login_an_is_private_patch_is_401(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    assert_unauthorized(aapi.patch_answer(None, pw.ids["a1"], {"is_private": True}))
    assert_unauthorized(aapi.patch_answer(None, pw.ids["a1"], {"is_private": "x"}))
    row = await answer_row(auth_db, pw.ids["a1"])
    assert row is not None and row["is_private"] is False


# ================================================================ PATCH 성공


async def test_making_an_answer_private_keeps_its_id_question_created_at_author_and_body(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    before = await answer_row(auth_db, pw.ids["a1"])
    clock.advance(timedelta(hours=3, microseconds=5))
    item = aapi.set_private(pw.a, pw.ids["a1"], True)
    assert item["id"] == pw.ids["a1"]
    assert item["question_id"] == pw.q1
    assert item["author_nickname"] == pw.a.nickname
    assert item["body"] == pw.bodies["a1"]
    assert item["is_mine"] is True
    assert instant(item["created_at"]) == instant(pw.created["a1"])
    after = await answer_row(auth_db, pw.ids["a1"])
    assert before is not None and after is not None
    assert after["is_private"] is True
    assert {k: v for k, v in after.items() if k != "is_private"} == {
        k: v for k, v in before.items() if k != "is_private"
    }


async def test_a_new_answer_is_shared_and_its_row_is_not_private(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    item = aapi.answer(pw.b, pw.code, pw.q2, "새 답")
    assert item["is_private"] is False
    row = await answer_row(auth_db, item["id"])
    assert row is not None and row["is_private"] is False


@pytest.mark.parametrize(
    "steps",
    [
        pytest.param([False], id="shared-to-shared"),
        pytest.param([True, True], id="private-twice"),
        pytest.param([True, False, False], id="shared-again-twice"),
    ],
)
async def test_setting_the_same_is_private_value_again_is_200(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, steps: list[bool]
) -> None:
    for value in steps:
        aapi.set_private(pw.a, pw.ids["a1"], value)
    row = await answer_row(auth_db, pw.ids["a1"])
    assert row is not None and row["is_private"] is steps[-1]
    assert instant(row["created_at"].isoformat()) == instant(pw.created["a1"])


async def test_body_and_is_private_together_change_both(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    item = patched(
        aapi.patch_answer(pw.a.token, pw.ids["a1"], {"body": "  고쳐서 나만  ", "is_private": True})
    )
    assert (item["body"], item["is_private"]) == ("고쳐서 나만", True)
    row = await answer_row(auth_db, pw.ids["a1"])
    assert row is not None and (row["body"], row["is_private"]) == ("고쳐서 나만", True)
    item = patched(
        aapi.patch_answer(pw.a.token, pw.ids["a1"], {"is_private": False, "body": "다시 남김"})
    )
    assert (item["body"], item["is_private"]) == ("다시 남김", False)


async def test_saving_a_private_answer_with_only_a_body_keeps_it_private(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    item = patched(aapi.patch_answer(pw.a.token, pw.ids["a1"], {"body": "저장한 글"}))
    assert (item["body"], item["is_private"]) == ("저장한 글", True)
    clock.set(pw.reveal)
    assert pw.ids["a1"] not in listed_ids(aapi, pw.b, pw.code)
    mine = {a["id"]: a for a in aapi.answers_all(pw.a, pw.code)}
    assert (mine[pw.ids["a1"]]["body"], mine[pw.ids["a1"]]["is_private"]) == ("저장한 글", True)


async def test_making_shared_with_only_is_private_keeps_the_body(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    item = aapi.set_private(pw.a, pw.ids["a1"], False)
    assert item["body"] == pw.bodies["a1"]


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
        pytest.param(lambda w: w.reveal, id="at-reveal"),
        pytest.param(lambda w: w.reveal + timedelta(days=365), id="365-days-after"),
    ],
)
def test_private_and_shared_again_work_before_at_and_after_reveal(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(pw))
    pw.relogin_all(aapi)
    assert aapi.set_private(pw.a, pw.ids["a1"], True)["is_private"] is True
    assert aapi.set_private(pw.a, pw.ids["a1"], False)["is_private"] is False


def test_an_answer_to_the_after_reveal_question_can_be_made_private_and_shared_again(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    item = aapi.answer(pw.b, pw.code, pw.q_after, "공개 뒤 답")
    aapi.set_private(pw.b, item["id"], True)
    assert item["id"] not in listed_ids(aapi, pw.a, pw.code)
    assert item["id"] not in listed_ids(aapi, pw.owner, pw.code)
    aapi.set_private(pw.b, item["id"], False)
    assert item["id"] in listed_ids(aapi, pw.a, pw.code)


async def test_patching_a_private_answer_leaves_no_trace_of_the_old_body(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    old = pw.bodies["a1"]
    aapi.set_private(pw.a, pw.ids["a1"], True)
    patched(aapi.patch_answer(pw.a.token, pw.ids["a1"], {"body": "새 글", "is_private": False}))
    rows_text, raw = await dump_database(auth_db)
    assert old not in rows_text
    assert all(old.encode() not in b for b in raw)


# ================================================================ 목록: 공개 후


VIEWERS_OF_OTHERS = ["owner", "b", "c"]


@pytest.mark.parametrize("viewer", VIEWERS_OF_OTHERS)
def test_after_reveal_someone_elses_private_answer_is_not_in_any_list(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock, viewer: str
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(pw.reveal)
    p = pw.people()[viewer]
    for kw in ({}, {"question_id": pw.q1}, {"limit": 1}, {"limit": 100}):
        got = aapi.answers_all(p, pw.code, **kw)
        assert pw.ids["a1"] not in ids_of(got), (viewer, kw)
    r = aapi.answers_page(p.token, pw.code)
    assert pw.ids["a1"] not in r.text
    assert pw.bodies["a1"] not in r.text
    assert pw.created["a1"] not in r.text
    # 그 밖의 답은 모두 있다(남의 남긴 답 + 내 답).
    expected = [n for n in pw.order if n != "a1"]
    assert listed_ids(aapi, p, pw.code) == [pw.ids[n] for n in expected]


def test_after_reveal_the_author_sees_every_own_answer_with_is_private(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(pw.reveal)
    got = aapi.answers_all(pw.a, pw.code)
    assert ids_of(got) == [pw.ids[n] for n in pw.order]
    by_name = {pw.name_of(a["id"]): a for a in got}
    assert by_name["a1"]["is_private"] is True and by_name["a1"]["is_mine"] is True
    assert by_name["a1"]["body"] == pw.bodies["a1"]
    assert by_name["a2"]["is_private"] is False
    assert by_name["b1"]["is_private"] is False and by_name["b1"]["is_mine"] is False


def test_sharing_again_puts_the_answer_back_at_the_same_created_at_place(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    original = listed_ids(aapi, pw.b, pw.code)
    assert original == [pw.ids[n] for n in pw.order]
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.advance(timedelta(hours=1))
    assert pw.ids["a1"] not in listed_ids(aapi, pw.b, pw.code)
    aapi.set_private(pw.a, pw.ids["a1"], False)
    again = aapi.answers_all(pw.b, pw.code)
    assert ids_of(again) == original
    item = next(a for a in again if a["id"] == pw.ids["a1"])
    assert instant(item["created_at"]) == instant(pw.created["a1"])
    assert item["body"] == pw.bodies["a1"]


def test_shared_again_with_a_new_body_is_read_by_others_next(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    aapi.set_private(pw.a, pw.ids["a1"], True)
    patched(aapi.patch_answer(pw.a.token, pw.ids["a1"], {"is_private": False, "body": "새로 남김"}))
    seen = {a["id"]: a["body"] for a in aapi.answers_all(pw.owner, pw.code)}
    assert seen[pw.ids["a1"]] == "새로 남김"


async def test_next_cursor_is_null_when_only_someone_elses_private_answers_remain(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 순서: a1, b1, a2, c2. c2(마지막)를 나만 보는 답으로 → b가 limit 3으로 받으면 남은 것은 c2뿐.
    # c2는 c의 하나뿐인 보이는 답이라 API로는 바꿀 수 없다(12-15 #420): DB로 준비한다.
    await force_private(auth_db, pw.ids["c2"])
    clock.set(pw.reveal)
    page = aapi.answers_ok(pw.b, pw.code, limit=3)
    assert ids_of(page["answers"]) == [pw.ids["a1"], pw.ids["b1"], pw.ids["a2"]]
    assert page["next_cursor"] is None
    # 질문 하나로 걸러도 같다: q2의 답은 a2, c2 → limit 1이면 a2 뒤에 남은 것은 c2뿐.
    page = aapi.answers_ok(pw.b, pw.code, limit=1, question_id=pw.q2)
    assert ids_of(page["answers"]) == [pw.ids["a2"]]
    assert page["next_cursor"] is None


async def test_pages_with_any_limit_skip_someone_elses_private_answers(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    await force_private(auth_db, pw.ids["c2"])  # 나만 보는 답만 있는 c(배포 전 데이터)
    clock.set(pw.reveal)
    expected = [pw.ids["b1"], pw.ids["a2"]]
    for limit in (1, 2, 3, 50):
        assert listed_ids(aapi, pw.owner, pw.code, limit=limit) == expected, limit
    # c는 자기 c2를 받는다(나만 보는 답 포함). a1은 없다. c는 나만 보는 답만 있어 참여자가
    # 아니므로(12-15 #420) 자기 답만 받는다.
    assert listed_ids(aapi, pw.c, pw.code, limit=1) == [pw.ids["c2"]]
    # 다시 남기면 그다음 요청부터 참여자: 남의 남긴 답도 받는다(a1은 여전히 없다).
    aapi.set_private(pw.c, pw.ids["c2"], False)
    assert listed_ids(aapi, pw.c, pw.code, limit=1) == [pw.ids[n] for n in ("b1", "a2", "c2")]


async def test_the_season_owner_does_not_see_private_answers_even_with_no_answers_of_their_own(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    for name in pw.order:  # 모두 나만 보는 답(배포 전 데이터. API로는 마지막 답이 409)
        await force_private(auth_db, pw.ids[name])
    clock.set(pw.reveal)
    assert aapi.answers_ok(pw.owner, pw.code) == {"answers": [], "next_cursor": None}
    assert aapi.answers_ok(pw.stranger, pw.code) == {"answers": [], "next_cursor": None}


async def test_the_owners_own_private_answer_is_seen_only_by_the_owner(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 답")
    aapi.answer(pw.owner, pw.code, pw.q2, "주인의 둘째 답")
    aapi.set_private(pw.owner, mine["id"], True)
    clock.set(pw.reveal)
    assert mine["id"] in listed_ids(aapi, pw.owner, pw.code)
    for viewer in ("a", "b", "c"):
        assert mine["id"] not in listed_ids(aapi, pw.people()[viewer], pw.code)


# ================================================================ 목록: 공개 전


def test_before_reveal_the_author_lists_own_private_answers(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(pw.reveal - ONE_US)
    got = aapi.answers_all(pw.a, pw.code)
    assert ids_of(got) == [pw.ids["a1"], pw.ids["a2"]]
    assert [a["is_private"] for a in got] == [True, False]
    assert all(a["body"] is not None for a in got)
    # 남은 공개 전이라 서로의 답을 받지 않는다(주인도).
    assert listed_ids(aapi, pw.owner, pw.code) == []
    assert listed_ids(aapi, pw.b, pw.code) == [pw.ids["b1"]]


# ================================================================ 참여자·요약


@pytest.mark.parametrize("when", ["before-1us", "at-reveal"], ids=["before-1us", "at-reveal"])
async def test_making_the_last_visible_answer_private_is_409_and_the_author_stays_a_participant(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, when: str
) -> None:
    # 12-15 #420(전의 Q0-169f "공개 전 모두 나만 보기"를 덮음): a는 보이는 답 둘(a1, a2).
    # 하나는 바뀌고 남은 하나는 공개 1µs 전에도 `409 last_visible_answer`, 아무것도 바뀌지 않는다.
    clock.set(pw.reveal - ONE_US if when == "before-1us" else pw.reveal)
    count_before = aapi.invite(pw.code).json()["season"]["people_count"]
    aapi.set_private(pw.a, pw.ids["a1"], True)
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"]["is_participant"] is True
    assert s["season"]["people_count"] == count_before
    for payload in ({"is_private": True}, {"is_private": True, "body": "숨기며 고침"}):
        r = aapi.patch_answer(pw.a.token, pw.ids["a2"], payload)
        assert_error(r, 409, LAST_VISIBLE)
    row = await answer_row(auth_db, pw.ids["a2"])
    assert row is not None
    assert (row["body"], row["is_private"]) == (pw.bodies["a2"], False)
    s = aapi.summary_ok(pw.a, pw.code)
    assert s["viewer"]["is_participant"] is True
    assert s["summary"] is not None
    has_mine = {q["question_id"]: q["has_mine"] for q in s["summary"]["questions"]}
    assert has_mine == {pw.q1: True, pw.q2: True, pw.q_after: False}
    assert s["season"]["people_count"] == count_before
    # 고쳐 남기기(`body`만)는 마지막 보이는 답이어도 받는다.
    patched(aapi.patch_answer(pw.a.token, pw.ids["a2"], {"body": "고쳐 남김"}))


@pytest.mark.parametrize(
    "when", ["before-1us", "at-reveal", "after-1d"], ids=["before-1us", "at-reveal", "after-1d"]
)
async def test_a_private_only_account_is_neither_listed_nor_counted_before_or_after_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, when: str
) -> None:
    # 12-15 #420: 나만 보는 답만 있는 c(배포 전 데이터, DB로 준비)는 공개 전후 함께한 사람이 아니다.
    await force_private(auth_db, pw.ids["c2"])
    offsets = {"before-1us": -ONE_US, "at-reveal": timedelta(0), "after-1d": timedelta(days=1)}
    clock.set(pw.reveal + offsets[when])
    for viewer in ("owner", "a", "b"):
        s = aapi.summary_ok(pw.people()[viewer], pw.code)
        assert s["summary"] is not None
        names = [p["nickname"] for p in s["summary"]["participants"]]
        assert pw.c.nickname not in names, viewer
        assert sorted(names) == sorted(str(p.nickname) for p in (pw.owner, pw.a, pw.b))
        assert s["season"]["people_count"] == 3
    assert aapi.invite(pw.code).json()["season"]["people_count"] == 3
    c_view = aapi.summary_ok(pw.c, pw.code)
    assert c_view["viewer"]["is_participant"] is False
    assert c_view["summary"] is None
    assert c_view["season"]["people_count"] == 3
    # c는 공개 전후 자기 답(나만 보는 답)만 받는다.
    got = aapi.answers_all(pw.c, pw.code)
    assert ids_of(got) == [pw.ids["c2"]]
    assert got[0]["is_private"] is True and got[0]["body"] == pw.bodies["c2"]


async def test_a_private_only_accounts_people_count_is_the_same_1us_before_and_at_reveal(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    await force_private(auth_db, pw.ids["c2"])
    counts = []
    for at in (pw.reveal - ONE_US, pw.reveal):
        clock.set(at)
        counts.append(aapi.invite(pw.code).json()["season"]["people_count"])
        counts.append(aapi.summary_ok(pw.owner, pw.code)["season"]["people_count"])
    assert counts == [3, 3, 3, 3]


@pytest.mark.parametrize("when", ["before-1us", "at-reveal"], ids=["before-1us", "at-reveal"])
async def test_a_private_only_account_that_shares_one_again_is_a_participant_from_the_next_request(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, when: str
) -> None:
    await force_private(auth_db, pw.ids["c2"])
    clock.set(pw.reveal - ONE_US if when == "before-1us" else pw.reveal)
    assert aapi.summary_ok(pw.c, pw.code)["viewer"]["is_participant"] is False
    aapi.set_private(pw.c, pw.ids["c2"], False)
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["viewer"]["is_participant"] is True
    assert s["summary"] is not None
    assert pw.c.nickname in [p["nickname"] for p in s["summary"]["participants"]]
    assert s["season"]["people_count"] == 4
    assert aapi.invite(pw.code).json()["season"]["people_count"] == 4


async def test_deleting_every_answer_of_a_private_only_account_keeps_it_out(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 12-15 #420: 나만 보는 답만 있는 계정 B가 공개 전에 그 답을 모두 지우면(`204`) 그다음 요청에도
    # `summary`가 `null`이고 `participants`·`people_count`에 없다.
    await force_private(auth_db, pw.ids["c2"])
    clock.set(pw.reveal - ONE_US)
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["summary"] is None and s["viewer"]["is_participant"] is False
    r = aapi.delete_answer(pw.c.token, pw.ids["c2"])
    assert r.status_code == 204, r.text
    assert await answer_row(auth_db, pw.ids["c2"]) is None
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["summary"] is None
    assert s["viewer"]["is_participant"] is False
    assert s["season"]["people_count"] == 3
    clock.set(pw.reveal)
    assert aapi.answers_ok(pw.c, pw.code) == {"answers": [], "next_cursor": None}
    r = aapi.post_answer(pw.c.token, pw.code, {"question_id": pw.q_after, "body": "뒤"})
    assert_error(r, 403, "not_participant")
    # 공개 후에 공개 전 질문에 하나를 남기면 그다음 요청부터 참여자다.
    aapi.answer(pw.c, pw.code, pw.q1, "공개 뒤 처음 남김")
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["viewer"]["is_participant"] is True and s["season"]["people_count"] == 4


async def test_after_reveal_a_private_only_account_can_delete_its_private_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 나만 보는 답만 있는 c(배포 전 데이터) → 공개 후 참여자 아님. 나만 보는 답은 언제든 지운다.
    await force_private(auth_db, pw.ids["c2"])
    clock.set(pw.reveal)
    assert aapi.summary_ok(pw.c, pw.code)["summary"] is None
    r = aapi.post_answer(pw.c.token, pw.code, {"question_id": pw.q_after, "body": "뒤 답"})
    assert_error(r, 403, "not_participant")
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["summary"] is None and s["season"]["people_count"] == 3
    assert aapi.answers_ok(pw.c, pw.code) == {"answers": [], "next_cursor": None}


def test_a_private_answer_still_blocks_a_second_answer_to_the_same_question(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    for when in (pw.reveal - ONE_US, pw.reveal):
        clock.set(when)
        r = aapi.post_answer(pw.a.token, pw.code, {"question_id": pw.q1, "body": "또"})
        assert_error(r, 409, "already_answered")


# ================================================================ 동시성


def _apply(state: tuple[str, bool], payload: dict[str, Any]) -> tuple[str, bool]:
    body, private = state
    if "body" in payload:
        body = payload["body"].strip()
    if "is_private" in payload:
        private = payload["is_private"]
    return body, private


async def test_concurrent_patches_end_as_some_serial_order_of_the_200s(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    payloads: list[dict[str, Any]] = [
        {"body": "동시 하나"},
        {"is_private": True},
        {"body": "동시 둘", "is_private": False},
        {"is_private": False},
        {"body": " 동시 셋 ", "is_private": True},
        {"body": ""},  # 400: 아무것도 바꾸지 않는다
    ]
    rs = run_concurrently(
        [partial(aapi.patch_answer, pw.a.token, pw.ids["a1"], p) for p in payloads]
    )
    statuses = [r.status_code for r in rs]
    assert set(statuses) <= {200, 400, 404}, statuses
    assert statuses[-1] == 400
    assert statuses[:-1] == [200] * 5, [r.text for r in rs]
    row = await answer_row(auth_db, pw.ids["a1"])
    assert row is not None
    final = (row["body"], row["is_private"])
    start = (pw.bodies["a1"], False)
    ok = [p for p, r in zip(payloads, rs, strict=True) if r.status_code == 200]
    possible: set[tuple[str, bool]] = set()
    for perm in itertools.permutations(ok):
        state = start
        for p in perm:
            state = _apply(state, p)
        possible.add(state)
    assert final in possible, (final, possible)
    assert instant(row["created_at"].isoformat()) == instant(pw.created["a1"])


def test_concurrent_private_and_shared_again_never_answer_503(
    aapi: AnswerApi, pw: PrivateWorld
) -> None:
    payloads = [{"is_private": i % 2 == 0} for i in range(8)]
    rs = run_concurrently(
        [partial(aapi.patch_answer, pw.a.token, pw.ids["a2"], p) for p in payloads]
    )
    assert [r.status_code for r in rs] == [200] * 8, [r.text for r in rs]


# ================================================================ 새지 않는 것 3: SELECT 다시 실행


async def capture_list(aapi: AnswerApi, viewer: Person, code: str, **kw: Any) -> list[Captured]:
    with capture_app_sql() as captured:
        r = aapi.answers_page(viewer.token, code, **kw)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "답 목록 요청에서 SELECT를 잡지 못했다"
    return selects


LEAK_TIMES = [
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + timedelta(days=10), id="after"),
]
LEAK_SHAPES = [
    pytest.param({}, id="plain"),
    pytest.param({"limit": "1"}, id="limit-1"),
    pytest.param({"question_id": "q1"}, id="question"),
]


@pytest.mark.parametrize("viewer", ["owner", "b", "c", "stranger"])
@pytest.mark.parametrize("when", LEAK_TIMES)
@pytest.mark.parametrize("shape", LEAK_SHAPES)
async def test_rerun_of_every_list_select_returns_no_one_elses_private_body(
    aapi: AnswerApi,
    auth_db: Any,
    pw: PrivateWorld,
    clock: FakeClock,
    viewer: str,
    when: Any,
    shape: dict[str, str],
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(when(pw))
    kw = {k: (pw.q1 if v == "q1" else v) for k, v in shape.items()}
    selects = await capture_list(aapi, pw.people()[viewer], pw.code, **kw)
    rows = await rerun_selects(auth_db, selects)
    assert markers_in_rows(rows, {pw.bodies["a1"]}) == set(), (
        f"{viewer} 답 목록의 SELECT 결과 행에 남의 나만 보는 답 본문이 실려 옴\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    r1 = await rerun_selects_per_statement(auth_db, selects)
    await replace_bodies(auth_db, pw.bodies, {"a1"})
    r2 = await rerun_selects_per_statement(auth_db, selects)
    assert r1 == r2, (
        f"{viewer} 답 목록의 SELECT 결과가 남의 나만 보는 답 본문에 따라 달라짐(파생값)\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


async def test_rerun_for_the_author_does_depend_on_the_own_private_body(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 대조군: 쓴 계정은 자기 나만 보는 답을 받으므로 같은 절차에서 결과가 달라져야 한다.
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(pw.reveal)
    selects = await capture_list(aapi, pw.a, pw.code)
    rows = await rerun_selects(auth_db, selects)
    assert markers_in_rows(rows, {pw.bodies["a1"]}) == {pw.bodies["a1"]}
    r1 = await rerun_selects_per_statement(auth_db, selects)
    await replace_bodies(auth_db, pw.bodies, {"a1"})
    r2 = await rerun_selects_per_statement(auth_db, selects)
    assert r1 != r2


async def test_summary_selects_carry_no_private_body(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(pw.reveal)
    for viewer in ("owner", "a", "b", "stranger"):
        with capture_app_sql() as captured:
            r = aapi.summary(pw.people()[viewer].token, pw.code)
        assert r.status_code == 200, r.text
        rows = await rerun_selects(auth_db, [c for c in captured if is_select(c.statement)])
        assert markers_in_rows(rows, {pw.bodies["a1"]}) == set(), viewer
