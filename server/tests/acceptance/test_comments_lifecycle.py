"""계약: `docs/architecture/contracts/comments.md`(#481) "데이터"(지워지는 것)와 "경계와 오류".

- 답 주인이 답을 나만 보기로 바꾸면 다른 계정의 `GET`·`POST`는 `404`, 답 주인의 `GET`은 모두.
  다시 남기면 다른 계정이 숨기지 않은 한마디를 다시 받는다.
- 시즌 주인이 질문을 보관하면 그 답의 `GET`·`POST`는 누구에게나 `404`(답 주인 포함). 다시 보이게
  하면 다시 받고, 숨긴 것은 숨긴 채다. 질문 지우기도 `404`.
- 시즌 주인이 계정을 지워 주인 없는 시즌이 되면 주인이 쓴 한마디는 없고 참여자는 그대로 쓴다.
- 한마디를 쓴 계정이 계정을 지우면 그 한마디는 누구의 `GET`에도 없다(행도 없다).
- 답 주인이 계정을 지우거나 다이어리에서 답을 지우면 그 답의 한마디 행이 남지 않는다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support_answers import assert_error
from tests.acceptance.support_comments import (
    CommentApi,
    CommentWorld,
    as_comment_api,
    build_comment_world,
    comment_rows,
    marker,
)
from tests.acceptance.support_season_manage import Manage
from tests.acceptance.support_web import WebApi


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


def ids(items: list[dict[str, Any]]) -> list[str]:
    return [i["id"] for i in items]


async def all_ids(auth_db: Any) -> set[str]:
    return {str(r["id"]) for r in await comment_rows(auth_db)}


# ================================================================ 나만 보기


async def test_a_private_answer_hides_its_comments_from_others_and_sharing_again_brings_them_back(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    one = capi.write(w.b, w.a1, "하나")
    capi.clock.advance(timedelta(seconds=1))
    two = capi.write(w.c, w.a1, "둘")
    capi.set_private(w.a, w.a1, True)
    for p in (w.b, w.c, w.owner):
        assert_error(capi.get_comments(p.token, w.a1), 404, "not_found")
        assert_error(capi.post_comment(p.token, w.a1, {"body": "x"}), 404, "not_found")
    assert ids(capi.comments_ok(w.a, w.a1)) == [one["id"], two["id"]]
    assert await all_ids(auth_db) == {one["id"], two["id"]}
    capi.set_private(w.a, w.a1, False)
    for p in (w.b, w.c, w.owner):
        assert ids(capi.comments_ok(p, w.a1)) == [one["id"], two["id"]]
    capi.write(w.b, w.a1, "다시 쓴다")


# ================================================================ 질문 보관·지우기


def test_archiving_the_question_closes_the_answers_comments_to_everyone_until_shown_again(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    shown = capi.write(w.b, w.a1, "보이는 것")
    capi.clock.advance(timedelta(seconds=1))
    hidden = capi.write(w.c, w.a1, "숨긴 것")
    capi.hide(w.a, hidden["id"], True)
    m = Manage(capi)
    r = m.archive(w.owner.token, w.season_id, w.q1)
    assert r.status_code == 200, r.text
    for p in (w.owner, w.a, w.b, w.c):
        assert_error(capi.get_comments(p.token, w.a1), 404, "not_found")
    # 답 주인의 POST는 6단계 `own_answer`가 7단계보다 먼저다(계약 모호점으로 보고).
    for p in (w.owner, w.b, w.c):
        assert_error(capi.post_comment(p.token, w.a1, {"body": "x"}), 404, "not_found")
    r = m.unarchive(w.owner.token, w.season_id, w.q1)
    assert r.status_code == 200, r.text
    assert ids(capi.comments_ok(w.c, w.a1)) == [shown["id"], hidden["id"]]
    assert ids(capi.comments_ok(w.b, w.a1)) == [shown["id"]]
    assert ids(capi.comments_ok(w.owner, w.a1)) == [shown["id"]]
    owner_view = {i["id"]: i["is_hidden"] for i in capi.comments_ok(w.a, w.a1)}
    assert owner_view == {shown["id"]: False, hidden["id"]: True}
    capi.write(w.b, w.a1, "다시 쓴다")


def test_deleting_the_question_closes_the_answers_comments_to_everyone(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    secret = marker("deleted-question")
    capi.write(w.b, w.a1, secret)
    r = Manage(capi).delete_question(w.owner.token, w.season_id, w.q1)
    assert r.status_code in (200, 204), r.text
    for p in (w.owner, w.a, w.b, w.c):
        got = capi.get_comments(p.token, w.a1)
        assert_error(got, 404, "not_found")
        assert secret not in got.text


# ================================================================ 계정 삭제·답 지우기


async def test_when_the_author_deletes_their_account_their_comments_disappear_everywhere(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    gone_shown = capi.write(w.b, w.a1, "비의 것")
    gone_hidden = capi.write(w.b, w.answers["c1"], "비의 숨긴 것")
    capi.hide(w.c, gone_hidden["id"], True)
    stays = capi.write(w.c, w.a1, "씨의 것")
    capi.delete_me(w.b)
    assert await all_ids(auth_db) == {stays["id"]}
    for p in (w.a, w.c, w.owner):
        assert ids(capi.comments_ok(p, w.a1)) == [stays["id"]]
    assert capi.comments_ok(w.c, w.answers["c1"]) == []
    for p in (w.a, w.c, w.owner):
        r = capi.get_comments(p.token, w.a1)
        assert gone_shown["id"] not in r.text
        assert "비의 것" not in r.text


async def test_when_the_answer_owner_deletes_their_account_the_comments_on_their_answers_go(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    on_a1 = capi.write(w.b, w.a1, "가1에")
    on_a2 = capi.write(w.c, w.answers["a2"], "가2에")
    by_a = capi.write(w.a, w.answers["b1"], "가가 쓴 것")
    other = capi.write(w.c, w.answers["b1"], "비 답에")
    capi.delete_me(w.a)
    left = await all_ids(auth_db)
    assert left == {other["id"]}
    assert on_a1["id"] not in left and on_a2["id"] not in left and by_a["id"] not in left
    assert_error(capi.get_comments(w.b.token, w.a1), 404, "not_found")
    assert ids(capi.comments_ok(w.b, w.answers["b1"])) == [other["id"]]


async def test_deleting_an_answer_from_the_diary_deletes_its_comments(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.write(w.b, w.a1, "지워질 것")
    hidden = capi.write(w.c, w.a1, "지워질 숨긴 것")
    capi.hide(w.a, hidden["id"], True)
    stays = capi.write(w.b, w.answers["a2"], "남을 것")
    r = capi.delete_answer(w.a.token, w.a1)
    assert r.status_code == 204, r.text
    assert await comment_rows(auth_db, w.a1) == []
    assert await all_ids(auth_db) == {stays["id"]}
    assert_error(capi.get_comments(w.b.token, w.a1), 404, "not_found")
    assert_error(capi.delete_comment(w.c.token, hidden["id"]), 404, "not_found")


async def test_after_the_season_owner_deletes_their_account_participants_keep_commenting(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    by_owner = capi.write(w.owner, w.a1, "주인의 한마디")
    by_b = capi.write(w.b, w.a1, "비의 한마디")
    capi.delete_me(w.owner)
    assert by_owner["id"] not in await all_ids(auth_db)
    assert ids(capi.comments_ok(w.c, w.a1)) == [by_b["id"]]
    capi.write(w.c, w.a1, "주인 없는 시즌에서")
    assert len(capi.comments_ok(w.a, w.a1)) == 2


def test_a_deleted_account_session_cannot_use_the_endpoints(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    token = w.b.token
    capi.delete_me(w.b)
    for r in (
        capi.get_comments(token, w.a1),
        capi.post_comment(token, w.a1, {"body": "x"}),
        capi.delete_comment(token, made["id"]),
        capi.patch_comment(token, made["id"], {"is_hidden": True}),
    ):
        assert_error(r, 401, "unauthorized")
