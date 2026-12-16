"""계약: `docs/architecture/contracts/comments.md`(#481) `GET /answers/{answer_id}/comments`,
"한마디 (`CommentItem`)", "판정"의 "한마디를 내려주나", "경계와 오류"의 공개 경계.

- 검사 순서: 인증 → `404 not_found`(UUID 아님, 없는 답, 지운 시즌) → `403 not_participant` →
  `409 not_revealed`(답 주인에게도) → `404 not_found`(남의 나만 보는 답, 보관·지운 질문의 답).
  2와 5는 구분할 수 없는 같은 응답이다.
- 성공 `200 {"items": [...]}`: 숨기지 않은 한마디는 모두, 숨긴 한마디는 답 주인과 쓴 계정에게만.
  순서는 최신순(12-17 대표): `created_at` 내림차순, 같으면 `id` 문자열 내림차순.
- `is_hidden`: 답 주인에게만 bool, 그 밖(답 주인이 아닌 쓴 계정 포함)에게는 `null`. 답 주인이 자기
  답에 쓴 한마디는 답 주인에게 늘 `false`. `is_mine`: 쓴 계정에게만 true.
- 공개 경계: `reveal_at - 1µs` `409`, `reveal_at` `200`. 고정된 시즌은 그 전에도 공개다.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support_answers import assert_error, comparable
from tests.acceptance.support_comments import (
    COMMENT_ITEM_KEYS,
    ONE_US,
    CommentApi,
    CommentWorld,
    as_comment_api,
    build_comment_world,
    marker,
    set_column,
)
from tests.acceptance.support_web import WebApi


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


def ids(items: list[dict[str, Any]]) -> list[str]:
    return [i["id"] for i in items]


def bodies(items: list[dict[str, Any]]) -> list[str]:
    return [i["body"] for i in items]


# ================================================================ 성공과 모양


def test_a_participant_reads_the_comments_on_anothers_answer_newest_first(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    first = capi.write(w.b, w.a1, "첫 한마디")
    capi.clock.advance(timedelta(seconds=1))
    second = capi.write(w.c, w.a1, "둘째 한마디")
    capi.clock.advance(timedelta(seconds=1))
    third = capi.write(w.b, w.a1, "셋째 한마디")
    for viewer in (w.owner, w.a, w.b, w.c):
        items = capi.comments_ok(viewer, w.a1)
        assert ids(items) == [third["id"], second["id"], first["id"]], viewer.nickname
        assert bodies(items) == ["셋째 한마디", "둘째 한마디", "첫 한마디"]
        assert {i["answer_id"] for i in items} == {w.a1}


def test_the_response_has_only_the_items_key_and_each_item_has_exactly_the_contract_keys(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    capi.write(w.b, w.a1, "모양 확인")
    r = capi.get_comments(w.a.token, w.a1)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"items"}
    [item] = body["items"]
    assert set(item) == COMMENT_ITEM_KEYS
    for forbidden in ("user_id", "author_id", "phone", "count", "answer_owner", "total"):
        assert forbidden not in item
    assert w.b.user_id not in r.text
    assert w.a.user_id not in r.text


def test_an_answer_without_comments_gives_an_empty_list(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    r = capi.get_comments(w.b.token, w.a1)
    assert r.status_code == 200, r.text
    assert r.json() == {"items": []}


def test_the_item_carries_the_authors_current_nickname_and_icon(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "닉네임 확인")
    assert made["author_nickname"] == w.b.nickname
    assert made["author_icon"] == w.b.icon
    new_name = f"새이름{uuid.uuid4().hex[:6]}"
    r = capi.put_nickname(w.b.token, {"nickname": new_name})
    assert r.status_code == 200, r.text
    [item] = capi.comments_ok(w.c, w.a1)
    assert item["author_nickname"] == new_name
    assert item["author_icon"] == w.b.icon


def test_created_at_is_the_clock_at_writing_and_does_not_change(
    capi: CommentApi, w: CommentWorld
) -> None:
    from tests.acceptance.support import instant

    at = w.reveal + timedelta(hours=3, microseconds=7)
    w.open(at)
    made = capi.write(w.b, w.a1, "시각")
    assert instant(made["created_at"]) == at
    capi.clock.advance(timedelta(days=1))
    capi.hide(w.a, made["id"], True)
    capi.hide(w.a, made["id"], False)
    [item] = capi.comments_ok(w.c, w.a1)
    assert instant(item["created_at"]) == at


def test_comments_written_at_the_same_instant_are_ordered_by_id_string_descending(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    made = [capi.write(p, w.a1, f"같은 때 {i}") for i, p in enumerate([w.b, w.c, w.b, w.c, w.b])]
    items = capi.comments_ok(w.owner, w.a1)
    assert ids(items) == sorted((m["id"] for m in made), reverse=True)


def test_order_is_newest_created_at_first_before_id(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = []
    for i in range(6):
        made.append(capi.write(w.b if i % 2 else w.c, w.a1, f"차례 {i}"))
        capi.clock.advance(timedelta(microseconds=1))
    items = capi.comments_ok(w.owner, w.a1)
    assert ids(items) == [m["id"] for m in reversed(made)]


# ================================================================ is_mine, is_hidden


def test_is_mine_is_true_only_for_the_author(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    capi.write(w.b, w.a1, "비의 한마디")
    for viewer, mine in ((w.b, True), (w.a, False), (w.c, False), (w.owner, False)):
        [item] = capi.comments_ok(viewer, w.a1)
        assert item["is_mine"] is mine, viewer.nickname


def test_is_hidden_is_a_bool_only_for_the_answer_owner_and_null_for_everyone_else(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    shown = capi.write(w.b, w.a1, "보이는 것")
    hidden = capi.write(w.b, w.a1, "숨길 것")
    capi.hide(w.a, hidden["id"], True)

    owner_view = {i["id"]: i for i in capi.comments_ok(w.a, w.a1)}
    assert owner_view[shown["id"]]["is_hidden"] is False
    assert owner_view[hidden["id"]]["is_hidden"] is True

    author_view = {i["id"]: i for i in capi.comments_ok(w.b, w.a1)}
    assert author_view[shown["id"]]["is_hidden"] is None
    assert author_view[hidden["id"]]["is_hidden"] is None

    for viewer in (w.c, w.owner):
        for item in capi.comments_ok(viewer, w.a1):
            assert item["is_hidden"] is None, viewer.nickname


def test_a_hidden_comment_reaches_only_the_answer_owner_and_its_author(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    secret = marker("hidden-comment")
    shown = capi.write(w.c, w.a1, "보이는 한마디")
    capi.clock.advance(timedelta(seconds=1))
    hidden = capi.write(w.b, w.a1, secret)
    capi.hide(w.a, hidden["id"], True)
    assert ids(capi.comments_ok(w.a, w.a1)) == [hidden["id"], shown["id"]]
    assert ids(capi.comments_ok(w.b, w.a1)) == [hidden["id"], shown["id"]]
    for viewer in (w.c, w.owner):
        r = capi.get_comments(viewer.token, w.a1)
        assert r.status_code == 200, r.text
        assert [i["id"] for i in r.json()["items"]] == [shown["id"]]
        assert secret not in r.text
        assert hidden["id"] not in r.text


def test_the_author_cannot_tell_that_the_comment_was_hidden(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "숨겨질까")
    before = capi.get_comments(w.b.token, w.a1)
    capi.hide(w.a, made["id"], True)
    after = capi.get_comments(w.b.token, w.a1)
    assert comparable(before) == comparable(after)


def test_unhiding_shows_the_comment_to_everyone_again_in_its_old_place(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    first = capi.write(w.b, w.a1, "하나")
    capi.clock.advance(timedelta(seconds=1))
    second = capi.write(w.c, w.a1, "둘")
    capi.hide(w.a, first["id"], True)
    assert ids(capi.comments_ok(w.owner, w.a1)) == [second["id"]]
    capi.hide(w.a, first["id"], False)
    assert ids(capi.comments_ok(w.owner, w.a1)) == [second["id"], first["id"]]


# ================================================================ 검사 순서


@pytest.mark.parametrize("path", ["not-a-uuid", "1234", "zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz"])
def test_a_path_that_is_not_a_uuid_is_404(capi: CommentApi, w: CommentWorld, path: str) -> None:
    w.open()
    assert_error(capi.get_comments(w.b.token, path), 404, "not_found")


def test_a_missing_answer_is_404(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    assert_error(capi.get_comments(w.b.token, str(uuid.uuid4())), 404, "not_found")


async def test_an_answer_in_a_deleted_season_is_404_for_everyone(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.write(w.b, w.a1, "지운 시즌")
    await set_column(auth_db, "seasons", "deleted_at", w.season_id, w.reveal)
    for viewer in (w.owner, w.a, w.b, w.stranger):
        assert_error(capi.get_comments(viewer.token, w.a1), 404, "not_found")


async def test_a_deleted_season_404_wins_over_not_participant_and_not_revealed(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    await set_column(auth_db, "seasons", "deleted_at", w.season_id, w.reveal)
    # 공개 전 + 함께하지 않은 사람: 2단계가 먼저다.
    assert_error(capi.get_comments(w.stranger.token, w.a1), 404, "not_found")


def test_a_logged_in_stranger_gets_403_and_no_comment_body(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    secret = marker("stranger-must-not-see")
    capi.write(w.b, w.a1, secret)
    r = capi.get_comments(w.stranger.token, w.a1)
    assert_error(r, 403, "not_participant")
    assert secret not in r.text
    assert secret not in str(r.headers)


async def test_an_account_with_only_private_answers_gets_403(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    secret = marker("private-only")
    capi.write(w.b, w.a1, secret)
    p = capi.person(f"나만{uuid.uuid4().hex[:6]}")
    item = capi.answer(p, w.code, w.q3, "나만 볼 답")
    await set_column(auth_db, "answers", "is_private", item["id"], True)
    r = capi.get_comments(p.token, w.a1)
    assert_error(r, 403, "not_participant")
    assert secret not in r.text


def test_not_participant_wins_over_not_revealed(capi: CommentApi, w: CommentWorld) -> None:
    w.open(w.reveal - ONE_US)
    assert_error(capi.get_comments(w.stranger.token, w.a1), 403, "not_participant")


def test_before_reveal_every_viewer_gets_409_even_the_answer_owner(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open(w.reveal - ONE_US)
    for viewer in (w.owner, w.a, w.b, w.c):
        assert_error(capi.get_comments(viewer.token, w.a1), 409, "not_revealed")


async def test_not_revealed_wins_over_a_private_answer_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    await set_column(auth_db, "answers", "is_private", w.a1, True)
    w.open(w.reveal - ONE_US)
    assert_error(capi.get_comments(w.b.token, w.a1), 409, "not_revealed")


def test_the_reveal_boundary_is_exactly_reveal_at(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    secret = marker("boundary")
    capi.write(w.b, w.a1, secret)
    capi.clock.set(w.reveal - ONE_US)
    r = capi.get_comments(w.c.token, w.a1)
    assert_error(r, 409, "not_revealed")
    assert secret not in r.text
    capi.clock.set(w.reveal)
    assert bodies(capi.comments_ok(w.c, w.a1)) == [secret]


async def test_a_fixed_season_is_revealed_even_before_reveal_at(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.write(w.b, w.a1, "고정")
    await set_column(auth_db, "seasons", "roster_fixed_at", w.season_id, w.reveal)
    capi.clock.set(w.reveal - timedelta(hours=1))
    assert bodies(capi.comments_ok(w.c, w.a1)) == ["고정"]


async def test_anothers_private_answer_is_404_and_the_answer_owner_still_reads_everything(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    secret = marker("on-private")
    made = capi.write(w.b, w.a1, secret)
    capi.clock.advance(timedelta(seconds=1))
    hidden = capi.write(w.c, w.a1, "숨긴 것")
    capi.hide(w.a, hidden["id"], True)
    capi.set_private(w.a, w.a1, True)
    for viewer in (w.b, w.c, w.owner):
        r = capi.get_comments(viewer.token, w.a1)
        assert_error(r, 404, "not_found")
        assert secret not in r.text
    assert ids(capi.comments_ok(w.a, w.a1)) == [hidden["id"], made["id"]]


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_an_answer_on_an_archived_or_deleted_question_is_404_even_for_the_answer_owner(
    capi: CommentApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    w.open()
    secret = marker(f"question-{state}")
    capi.write(w.b, w.a1, secret)
    await set_column(auth_db, "questions", "state", w.q1, state)
    for viewer in (w.owner, w.a, w.b, w.c):
        r = capi.get_comments(viewer.token, w.a1)
        assert_error(r, 404, "not_found")
        assert secret not in r.text


async def test_the_two_kinds_of_404_cannot_be_told_apart(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.write(w.c, w.answers["b1"], "비 답에 한마디")
    capi.set_private(w.b, w.answers["b1"], True)
    private_one = capi.get_comments(w.c.token, w.answers["b1"])
    missing = capi.get_comments(w.c.token, str(uuid.uuid4()))
    not_uuid = capi.get_comments(w.c.token, "not-a-uuid")
    await set_column(auth_db, "questions", "state", w.q1, "archived")
    archived = capi.get_comments(w.c.token, w.a1)
    assert private_one.status_code == 404
    assert comparable(private_one) == comparable(missing) == comparable(not_uuid)
    assert comparable(archived) == comparable(missing)


def test_the_season_owner_without_answers_reads_comments(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    capi.write(w.b, w.a1, "주인도 본다")
    assert bodies(capi.comments_ok(w.owner, w.a1)) == ["주인도 본다"]


def test_the_season_owner_without_a_nickname_reads_comments(capi: CommentApi) -> None:
    owner = capi.person()  # 닉네임 없음
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(owner, ["하나", "둘"], reveal_at=reveal)
    a = capi.person(f"가{uuid.uuid4().hex[:6]}")
    b = capi.person(f"나{uuid.uuid4().hex[:6]}")
    q1, q2 = (q["id"] for q in season["questions"])
    a1 = capi.answer(a, season["invite_code"], q1, "가 답")["id"]
    capi.answer(b, season["invite_code"], q2, "나 답")
    capi.clock.set(reveal)
    capi.write(b, a1, "닉네임 없는 주인도 본다")
    assert bodies(capi.comments_ok(owner, a1)) == ["닉네임 없는 주인도 본다"]


def test_comments_on_another_answer_are_not_mixed_in(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    capi.write(w.b, w.a1, "가1에")
    capi.write(w.b, w.answers["a2"], "가2에")
    capi.write(w.a, w.answers["c1"], "다1에")
    assert bodies(capi.comments_ok(w.c, w.a1)) == ["가1에"]
    assert bodies(capi.comments_ok(w.c, w.answers["a2"])) == ["가2에"]
