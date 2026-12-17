"""계약: `docs/architecture/contracts/comments.md`(#481) `POST` "잠금과 동시성", "성능과 동시성".

- 같은 계정이 동시에 여러 번 보내도(같은 답이든 다른 답이든) 그 계정이 한 60초 창 안에 만든
  한마디는 10개를 넘지 않는다. 경쟁 때문에 생기는 응답은 `201` 또는 `429 too_many_requests`뿐이다
  (`503`이 아니다). (12-17 대표 Q7-481b A: 전의 `409 comment_limit`은 없다.)
- 5-7단계 판정과 공개 판정은 그 답의 시즌 행 잠금 아래에서 읽는다. 같은 때의 나만 보기, 질문 보관,
  답 지우기의 앞이나 뒤에 일어난 것처럼 판정된다. 나만 보기 `200`이 먼저 끝났으면 한마디는
  `404`이고 행이 없다.
"""

from __future__ import annotations

from collections.abc import Callable
from functools import partial
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_answers import assert_error
from tests.acceptance.support_comments import (
    RATE,
    WINDOW,
    CommentApi,
    CommentWorld,
    as_comment_api,
    assert_too_many,
    build_comment_world,
    comment_rows,
)
from tests.acceptance.support_season_manage import Manage
from tests.acceptance.support_web import WebApi

ROUNDS = 4


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


def _post(capi: CommentApi, token: str, answer_id: str, body: str) -> httpx.Response:
    return capi.post_comment(token, answer_id, {"body": body})


def _count_by(rows: list[dict[str, Any]]) -> dict[str, int]:
    by_user: dict[str, int] = {}
    for r in rows:
        by_user[str(r["user_id"])] = by_user.get(str(r["user_id"]), 0) + 1
    return by_user


@pytest.mark.parametrize("already", [0, 5, 9], ids=["from-0", "from-5", "from-9"])
@pytest.mark.parametrize("spread", [False, True], ids=["one-answer", "many-answers"])
async def test_concurrent_posts_by_one_account_never_pass_10_in_a_window(
    capi: CommentApi, w: CommentWorld, auth_db: Any, already: int, spread: bool
) -> None:
    w.open()
    targets = [w.a1, w.answers["a2"], w.answers["c1"], w.answers["c2"]] if spread else [w.a1]
    for i in range(already):
        capi.write(w.b, targets[i % len(targets)], f"미리 {i}")
    for round_ in range(2):
        rs = run_concurrently(
            [
                partial(_post, capi, w.b.token, targets[i % len(targets)], f"동시 {round_}-{i}")
                for i in range(14)
            ]
        )
        statuses = [r.status_code for r in rs]
        assert set(statuses) <= {201, 429}, [r.text for r in rs]
        for r in rs:
            if r.status_code == 429:
                assert_too_many(r, 60)
        fresh = RATE - already if round_ == 0 else RATE
        assert statuses.count(201) == fresh, statuses
        rows = await comment_rows(auth_db)
        assert _count_by(rows) == {w.b.user_id: (round_ + 1) * RATE}
        capi.clock.advance(WINDOW)


async def test_concurrent_posts_by_two_accounts_each_stop_at_their_own_10(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(RATE - 3):
        capi.write(w.b, w.a1, f"비 {i}")
        capi.write(w.c, w.answers["b1"], f"씨 {i}")
    calls: list[Callable[[], httpx.Response]] = [
        partial(_post, capi, p.token, aid, f"{i}")
        for i in range(6)
        for p, aid in ((w.b, w.answers["c1"]), (w.c, w.a1))
    ]
    rs = run_concurrently(calls)
    assert {r.status_code for r in rs} <= {201, 429}, [r.text for r in rs]
    assert sum(1 for r in rs if r.status_code == 201) == 6
    assert _count_by(await comment_rows(auth_db)) == {w.b.user_id: RATE, w.c.user_id: RATE}


async def test_a_post_racing_the_answer_going_private_is_either_before_or_after_it(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(ROUNDS * 2):
        rs = run_concurrently(
            [
                partial(capi.patch_answer, w.a.token, w.a1, {"is_private": True}),
                partial(_post, capi, w.b.token, w.a1, f"경주 {i}"),
            ]
        )
        patch, post = rs
        assert patch.status_code == 200, patch.text
        assert post.status_code in (201, 404), post.text
        rows = await comment_rows(auth_db, w.a1)
        if post.status_code == 404:
            assert_error(post, 404, "not_found")
            assert all(r["body"] != f"경주 {i}" for r in rows)
        else:
            assert any(str(r["id"]) == post.json()["id"] for r in rows)
        capi.set_private(w.a, w.a1, False)
    # 나만 보기가 먼저 끝났으면 쓰기는 반드시 404이고 행이 없다.
    capi.set_private(w.a, w.a1, True)
    before = len(await comment_rows(auth_db, w.a1))
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "뒤"}), 404, "not_found")
    assert len(await comment_rows(auth_db, w.a1)) == before


async def test_a_post_racing_the_question_being_archived_is_either_before_or_after_it(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    m = Manage(capi)
    for i in range(ROUNDS):
        archive, post = run_concurrently(
            [
                partial(m.archive, w.owner.token, w.season_id, w.q1),
                partial(_post, capi, w.b.token, w.a1, f"보관 경주 {i}"),
            ]
        )
        assert archive.status_code == 200, archive.text
        assert post.status_code in (201, 404), post.text
        rows = await comment_rows(auth_db, w.a1)
        if post.status_code == 201:
            assert any(str(r["id"]) == post.json()["id"] for r in rows)
        else:
            assert_error(post, 404, "not_found")
            assert all(r["body"] != f"보관 경주 {i}" for r in rows)
        r = m.unarchive(w.owner.token, w.season_id, w.q1)
        assert r.status_code == 200, r.text


async def test_a_post_racing_the_answer_being_deleted_leaves_no_comment_and_no_503(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    targets = [w.answers["a1"], w.answers["b1"], w.answers["c1"]]
    owners = [w.a, w.b, w.c]
    poster = {w.a.user_id: w.b, w.b.user_id: w.c, w.c.user_id: w.a}
    for aid, owner in zip(targets, owners, strict=True):
        writer = poster[owner.user_id]
        delete, post = run_concurrently(
            [
                partial(capi.delete_answer, owner.token, aid),
                partial(_post, capi, writer.token, aid, "지우는 중"),
            ]
        )
        assert delete.status_code == 204, delete.text
        assert post.status_code in (201, 404), post.text
        assert await comment_rows(auth_db, aid) == []


async def test_a_post_racing_a_hide_patch_ends_consistent(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "숨김 경주 대상")
    for i in range(ROUNDS):
        value = i % 2 == 0
        hide, post = run_concurrently(
            [
                partial(capi.patch_comment, w.a.token, made["id"], {"is_hidden": value}),
                partial(_post, capi, w.b.token, w.a1, f"숨김 경주 {i}"),
            ]
        )
        assert hide.status_code == 200, hide.text
        assert post.status_code == 201, post.text
        assert post.json()["is_hidden"] is None
    rows = {str(r["id"]): r for r in await comment_rows(auth_db, w.a1)}
    assert rows[made["id"]]["is_hidden"] is False
    assert sum(1 for r in rows.values() if r["is_hidden"]) == 0
