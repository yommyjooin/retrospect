"""계약: `docs/architecture/contracts/comments.md`(#481) `DELETE /comments/{comment_id}`,
`PATCH /comments/{comment_id}`.

`DELETE`:
- 검사 순서: 인증 → `404 not_found`(UUID 아님, 없는 한마디, 보는 계정이 쓴 한마디가 아님. 구분할
  수 없다). 그 밖에는 답·질문·시즌 상태와 상관없이 받는다.
- 성공 `204` 본문 없음, 행이 지워진다. 두 번째는 `404`.

`PATCH`:
- 검사 순서: 인증 → `404 not_found`(UUID 아님, 없는 한마디, 보는 계정이 답 주인이 아님. 쓴 계정도
  `404`. 답 주인이 자기 답에 쓴 한마디도 `404`, 12-17) → `400 invalid_body`(JSON 객체 아님·깨짐,
  `is_hidden` 없음, 값이 JSON bool 아님).
- 성공 `200`: 바뀐 뒤의 `CommentItem`(답 주인 시점). 같은 값이면 바뀌는 것 없이 `200`.
  `created_at`·`body`는 바뀌지 않는다. 다른 키는 무시한다. 상태와 상관없이 받는다.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support_answers import assert_error, assert_unauthorized, comparable
from tests.acceptance.support_comments import (
    ONE_US,
    CommentApi,
    CommentWorld,
    as_comment_api,
    assert_comment_item,
    build_comment_world,
    comment_rows,
    set_column,
)
from tests.acceptance.support_season_manage import Manage
from tests.acceptance.support_web import WebApi


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


async def row_of(auth_db: Any, comment_id: str) -> dict[str, Any] | None:
    rows = [r for r in await comment_rows(auth_db) if str(r["id"]) == comment_id]
    return rows[0] if rows else None


# ================================================================ DELETE


async def test_the_author_deletes_a_comment_and_the_row_is_gone(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    keep = capi.write(w.c, w.a1, "남는 것")
    gone = capi.write(w.b, w.a1, "지울 것")
    r = capi.delete_comment(w.b.token, gone["id"])
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert await row_of(auth_db, gone["id"]) is None
    assert await row_of(auth_db, keep["id"]) is not None
    for viewer in (w.a, w.b, w.c, w.owner):
        assert [i["id"] for i in capi.comments_ok(viewer, w.a1)] == [keep["id"]]


def test_deleting_the_same_comment_twice_is_404_the_second_time(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "두 번")
    assert capi.delete_comment(w.b.token, made["id"]).status_code == 204
    assert_error(capi.delete_comment(w.b.token, made["id"]), 404, "not_found")


async def test_nobody_but_the_author_can_delete_a_comment(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "남의 한마디")
    for p in (w.a, w.c, w.owner, w.stranger):
        assert_error(capi.delete_comment(p.token, made["id"]), 404, "not_found")
    assert await row_of(auth_db, made["id"]) is not None


async def test_the_three_kinds_of_delete_404_cannot_be_told_apart(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "남의 한마디")
    others = capi.delete_comment(w.a.token, made["id"])
    missing = capi.delete_comment(w.a.token, str(uuid.uuid4()))
    not_uuid = capi.delete_comment(w.a.token, "not-a-uuid")
    assert others.status_code == 404
    assert comparable(others) == comparable(missing) == comparable(not_uuid)


def test_delete_without_a_session_is_401(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    assert_unauthorized(capi.delete_comment(None, made["id"]))
    assert_unauthorized(capi.delete_comment(None, "not-a-uuid"))


async def _state(capi: CommentApi, w: CommentWorld, auth_db: Any, state: str) -> None:
    """한마디를 쓴 뒤 답·질문·시즌을 `state`로 만든다."""
    if state == "before-reveal":
        capi.clock.set(w.reveal - ONE_US)
    elif state == "private-answer":
        capi.set_private(w.a, w.a1, True)
    elif state in ("archived", "deleted"):
        await set_column(auth_db, "questions", "state", w.q1, state)
    elif state == "closed-season":
        r = Manage(capi).close(w.owner.token, w.season_id)
        assert r.status_code == 200, r.text
    elif state == "deleted-season":
        await set_column(auth_db, "seasons", "deleted_at", w.season_id, w.reveal)
    elif state == "solo-season":
        await set_column(auth_db, "seasons", "visibility", w.season_id, "private")
    elif state == "past-season":
        capi.clock.set(w.past_at + timedelta(days=1))
    else:
        raise AssertionError(state)


STATES = [
    "before-reveal",
    "private-answer",
    "archived",
    "deleted",
    "closed-season",
    "deleted-season",
    "solo-season",
    "past-season",
]


@pytest.mark.parametrize("state", STATES)
async def test_the_author_can_delete_whatever_the_answer_question_or_season_state(
    capi: CommentApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "어떤 상태든")
    await _state(capi, w, auth_db, state)
    r = capi.delete_comment(w.b.token, made["id"])
    assert r.status_code == 204, (state, r.text)
    assert await row_of(auth_db, made["id"]) is None


async def test_the_author_can_delete_a_hidden_comment(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "숨긴 뒤 지우기")
    capi.hide(w.a, made["id"], True)
    assert capi.delete_comment(w.b.token, made["id"]).status_code == 204
    assert await row_of(auth_db, made["id"]) is None
    assert capi.comments_ok(w.a, w.a1) == []


# ================================================================ PATCH


async def test_the_answer_owner_hides_a_comment_and_gets_the_owners_view(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "숨길 한마디")
    capi.clock.advance(timedelta(hours=1))
    r = capi.patch_comment(w.a.token, made["id"], {"is_hidden": True})
    assert r.status_code == 200, r.text
    item = assert_comment_item(r.json())
    assert item["id"] == made["id"]
    assert item["is_hidden"] is True
    assert item["is_mine"] is False
    assert item["body"] == made["body"]
    assert item["created_at"] == made["created_at"]
    assert item["author_nickname"] == w.b.nickname
    assert item["answer_id"] == w.a1
    row = await row_of(auth_db, made["id"])
    assert row is not None and row["is_hidden"] is True
    assert row["body"] == "숨길 한마디"


async def test_unhiding_sets_is_hidden_back_to_false(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "되돌리기")
    capi.hide(w.a, made["id"], True)
    item = capi.hide(w.a, made["id"], False)
    assert item["is_hidden"] is False
    row = await row_of(auth_db, made["id"])
    assert row is not None and row["is_hidden"] is False


@pytest.mark.parametrize("value", [True, False], ids=["hide", "show"])
async def test_sending_the_same_value_again_is_200_and_changes_nothing(
    capi: CommentApi, w: CommentWorld, auth_db: Any, value: bool
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "같은 값")
    capi.hide(w.a, made["id"], value)
    before = await row_of(auth_db, made["id"])
    item = capi.hide(w.a, made["id"], value)
    assert item["is_hidden"] is value
    assert await row_of(auth_db, made["id"]) == before


async def test_other_patch_keys_are_ignored(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "원래 글")
    before = await row_of(auth_db, made["id"])
    r = capi.patch_comment(
        w.a.token,
        made["id"],
        {
            "is_hidden": True,
            "body": "바꾼 글",
            "created_at": "2001-01-01T00:00:00+00:00",
            "user_id": w.a.user_id,
            "answer_id": w.answers["b1"],
        },
    )
    assert r.status_code == 200, r.text
    after = await row_of(auth_db, made["id"])
    assert before is not None and after is not None
    assert after["is_hidden"] is True
    for col in ("body", "created_at", "user_id", "answer_id", "id"):
        assert after[col] == before[col], col


@pytest.mark.parametrize("who", ["author", "third-party", "season-owner", "stranger"])
async def test_only_the_answer_owner_can_hide_others_get_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any, who: str
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "숨길 수 없음")
    p = {"author": w.b, "third-party": w.c, "season-owner": w.owner, "stranger": w.stranger}[who]
    assert_error(capi.patch_comment(p.token, made["id"], {"is_hidden": True}), 404, "not_found")
    row = await row_of(auth_db, made["id"])
    assert row is not None and row["is_hidden"] is False


async def test_patch_404_wins_over_an_invalid_body(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    assert_error(capi.patch_comment_raw(w.b.token, made["id"], b"{"), 404, "not_found")
    assert_error(capi.patch_comment_raw(w.a.token, "not-a-uuid", b"{"), 404, "not_found")
    assert_error(capi.patch_comment_raw(w.a.token, str(uuid.uuid4()), b"[]"), 404, "not_found")


def test_the_kinds_of_patch_404_cannot_be_told_apart(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    by_author = capi.patch_comment(w.b.token, made["id"], {"is_hidden": True})
    missing = capi.patch_comment(w.b.token, str(uuid.uuid4()), {"is_hidden": True})
    not_uuid = capi.patch_comment(w.b.token, "not-a-uuid", {"is_hidden": True})
    assert by_author.status_code == 404
    assert comparable(by_author) == comparable(missing) == comparable(not_uuid)


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"{",
        b"[]",
        b"true",
        b"{}",
        b'{"hidden": true}',
        b'{"is_hidden": "true"}',
        b'{"is_hidden": 1}',
        b'{"is_hidden": 0}',
        b'{"is_hidden": null}',
        b'{"is_hidden": [true]}',
        b'{"is_hidden": 1.0}',
    ],
    ids=[
        "empty",
        "broken",
        "array",
        "bare-true",
        "no-key",
        "other-key",
        "string-true",
        "one",
        "zero",
        "null",
        "list",
        "float",
    ],
)
async def test_a_patch_body_without_a_json_bool_is_400_invalid_body_and_changes_nothing(
    capi: CommentApi, w: CommentWorld, auth_db: Any, content: bytes
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    before = await row_of(auth_db, made["id"])
    assert_error(capi.patch_comment_raw(w.a.token, made["id"], content), 400, "invalid_body")
    assert await row_of(auth_db, made["id"]) == before


def test_patch_without_a_session_is_401(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    assert_unauthorized(capi.patch_comment(None, made["id"], {"is_hidden": True}))
    assert_unauthorized(capi.patch_comment(None, "not-a-uuid", {"is_hidden": True}))


@pytest.mark.parametrize("state", STATES)
async def test_the_answer_owner_can_hide_and_show_whatever_the_state(
    capi: CommentApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "어떤 상태든")
    await _state(capi, w, auth_db, state)
    r = capi.patch_comment(w.a.token, made["id"], {"is_hidden": True})
    assert r.status_code == 200, (state, r.text)
    assert r.json()["is_hidden"] is True
    r = capi.patch_comment(w.a.token, made["id"], {"is_hidden": False})
    assert r.status_code == 200, (state, r.text)
    assert r.json()["is_hidden"] is False


def test_a_hidden_comment_stays_hidden_after_private_and_share_again(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    shown = capi.write(w.c, w.a1, "보이는 것")
    hidden = capi.write(w.b, w.a1, "숨긴 것")
    capi.hide(w.a, hidden["id"], True)
    capi.set_private(w.a, w.a1, True)
    assert_error(capi.get_comments(w.c.token, w.a1), 404, "not_found")
    capi.set_private(w.a, w.a1, False)
    assert [i["id"] for i in capi.comments_ok(w.c, w.a1)] == [shown["id"]]
    owner_view = {i["id"]: i["is_hidden"] for i in capi.comments_ok(w.a, w.a1)}
    assert owner_view == {shown["id"]: False, hidden["id"]: True}


# ================================================================ 12-17: 자기 답에 쓴 한마디


@pytest.mark.parametrize("value", [True, False], ids=["hide", "show"])
async def test_the_answer_owners_own_comment_cannot_be_hidden_and_patch_is_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any, value: bool
) -> None:
    w.open()
    own = capi.write(w.a, w.a1, "내 답에 내가")
    before = await row_of(auth_db, own["id"])
    r = capi.patch_comment(w.a.token, own["id"], {"is_hidden": value})
    assert_error(r, 404, "not_found")
    assert await row_of(auth_db, own["id"]) == before
    for p in (w.b, w.owner):
        assert_error(capi.patch_comment(p.token, own["id"], {"is_hidden": value}), 404, "not_found")
    [item] = capi.comments_ok(w.a, w.a1)
    assert item["is_hidden"] is False


async def test_the_own_comment_patch_404_wins_over_an_invalid_body_and_matches_other_404s(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    own = capi.write(w.a, w.a1, "내 것")
    assert_error(capi.patch_comment_raw(w.a.token, own["id"], b"{"), 404, "not_found")
    own_r = capi.patch_comment(w.a.token, own["id"], {"is_hidden": True})
    missing = capi.patch_comment(w.a.token, str(uuid.uuid4()), {"is_hidden": True})
    assert comparable(own_r) == comparable(missing)


async def test_the_answer_owner_deletes_their_own_comment_on_their_own_answer(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    own = capi.write(w.a, w.a1, "지울 내 것")
    other = capi.write(w.b, w.a1, "남의 것")
    assert capi.delete_comment(w.a.token, own["id"]).status_code == 204
    assert await row_of(auth_db, own["id"]) is None
    # 답 주인이어도 남이 쓴 한마디는 지우지 못한다(숨기기만).
    assert_error(capi.delete_comment(w.a.token, other["id"]), 404, "not_found")


def test_hiding_others_still_works_when_the_answer_owner_also_commented(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    own = capi.write(w.a, w.a1, "내 것")
    capi.clock.advance(timedelta(seconds=1))
    other = capi.write(w.b, w.a1, "남의 것")
    capi.hide(w.a, other["id"], True)
    assert [i["id"] for i in capi.comments_ok(w.c, w.a1)] == [own["id"]]
    owner_view = [(i["id"], i["is_hidden"]) for i in capi.comments_ok(w.a, w.a1)]
    assert owner_view == [(other["id"], True), (own["id"], False)]
