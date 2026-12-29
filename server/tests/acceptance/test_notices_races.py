"""계약: `docs/architecture/contracts/notifications.md`(#872) "성능과 동시성".

같은 요청 둘, 두 기기의 다른 값, 답·계정 삭제와 겹침. 진짜 연결로 겹치고, 차례는 시간이 아니라
테스트 연결이 쥔 잠금으로 만든다(`support_notices.release_after_blocked`): 요청이 잠금에서 멈춘 것을
본 뒤에 다음 요청을 보내고, 모두 멈추면 잠금을 푼다. 어느 겹침에서도 `503`이 아니다.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_answers import assert_error, assert_unauthorized
from tests.acceptance.support_comments import CommentWorld, build_comment_world
from tests.acceptance.support_notices import (
    NoticeApi,
    add_comment,
    as_notice_api,
    comment_row,
    dismissals,
    fetch,
    iso,
    notice_state,
    release_after_blocked,
)
from tests.acceptance.support_web import (
    WebApi,
    assert_cleared_cookie,
    assert_no_session_cookie,
    cookie_header,
    session_set_cookies,
)

HOUR = timedelta(hours=1)
LOCK_USER = "SELECT id FROM users WHERE id = :u FOR UPDATE"
LOCK_COMMENT = "SELECT id FROM comments WHERE id = :c FOR UPDATE"
RECORDS = ("comment_seen", "notice_answer_dismissals", "notice_season_dismissals")

Send = Callable[[], httpx.Response]


@pytest.fixture
def napi(web: WebApi) -> NoticeApi:
    return as_notice_api(web)


@pytest.fixture
def w(napi: NoticeApi) -> CommentWorld:
    w = build_comment_world(napi)
    w.open(w.reveal + 3 * HOUR)
    return w


def user(w: CommentWorld) -> dict[str, Any]:
    return {"u": uuid.UUID(w.a.user_id)}


def opened(w: CommentWorld, at: datetime) -> Send:
    return partial(_napi(w).post_notice, w.a.token, "opened", {"opened_at": iso(at)})


def clear(w: CommentWorld, at: datetime) -> Send:
    return partial(_napi(w).post_notice, w.a.token, "clear", {"through": iso(at)})


def dismiss(w: CommentWorld, kind: str, at: datetime) -> Send:
    target = w.a1 if kind == "comment" else w.season_id
    body = {"kind": kind, "id": target, "at": iso(at)}
    return partial(_napi(w).post_notice, w.a.token, "dismiss", body)


def restore(w: CommentWorld, kind: str) -> Send:
    target = w.a1 if kind == "comment" else w.season_id
    return partial(_napi(w).post_notice, w.a.token, "restore", {"kind": kind, "id": target})


def seen(w: CommentWorld, comment_id: str) -> Send:
    return partial(_napi(w).post_seen, w.a.token, w.a1, {"comment_id": comment_id})


def _napi(w: CommentWorld) -> NoticeApi:
    assert isinstance(w.api, NoticeApi)
    return w.api


def all_204(responses: list[httpx.Response]) -> None:
    assert [r.status_code for r in responses] == [204] * len(responses), [
        (r.request.url.path, r.status_code, r.text) for r in responses
    ]


# ================================================================ 같은 요청 둘, 두 기기


@pytest.mark.parametrize("later_first", [True, False], ids=["later-first", "earlier-first"])
async def test_two_values_waiting_together_always_end_with_the_later_one(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, later_first: bool
) -> None:
    now = napi.clock()
    early, late = now - HOUR, now
    old = await add_comment(auth_db, w.a1, w.b, early)
    new = await add_comment(auth_db, w.a1, w.c, late)
    pairs: dict[str, tuple[Send, Send]] = {
        "opened": (opened(w, early), opened(w, late)),
        "clear": (clear(w, early), clear(w, late)),
        "comment": (dismiss(w, "comment", early), dismiss(w, "comment", late)),
        "revealed": (dismiss(w, "revealed", early), dismiss(w, "revealed", late)),
        "seen": (seen(w, old), seen(w, new)),
    }
    for pair in pairs.values():
        sends = list(reversed(pair)) if later_first else list(pair)
        all_204(await release_after_blocked(auth_db, LOCK_USER, user(w), sends))
    assert await notice_state(auth_db, w.a) == {
        "opened": late,
        "cleared": late,
        "seen": {w.a1: late},
        "dismissed": {("comment", w.a1): late, ("revealed", w.season_id): late},
    }


async def test_the_same_request_twice_at_once_is_204_twice(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = napi.clock()
    made = await add_comment(auth_db, w.a1, w.b, now)
    for send in (
        opened(w, now),
        seen(w, made),
        dismiss(w, "comment", now),
        dismiss(w, "revealed", now),
        restore(w, "comment"),
        restore(w, "revealed"),
        clear(w, now),
    ):
        all_204(await release_after_blocked(auth_db, LOCK_USER, user(w), [send, send]))
    assert await dismissals(auth_db) == {}
    for _ in range(3):
        all_204(run_concurrently([dismiss(w, "comment", now)] * 6 + [seen(w, made)] * 4))
        assert await dismissals(auth_db) == {("comment", w.a1): now}
        all_204([restore(w, "comment")()])


@pytest.mark.parametrize("other_is_later", [True, False], ids=["other-later", "other-earlier"])
async def test_a_first_record_written_by_another_device_at_the_same_time_is_merged(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, other_is_later: bool
) -> None:
    """다른 연결이 같은 기록을 먼저 넣고 아직 커밋하지 않았다. 커밋되면 늦은 값이 남는다."""
    now = napi.clock()
    mine = now - HOUR
    other = now if other_is_later else now - 2 * HOUR
    made = await add_comment(auth_db, w.a1, w.b, mine)
    ids = {**user(w), "t": other}
    cases: list[tuple[str, dict[str, Any], Send]] = [
        (
            "INSERT INTO comment_seen (user_id, answer_id, seen_at) VALUES (:u, :x, :t)",
            {**ids, "x": uuid.UUID(w.a1)},
            seen(w, made),
        ),
        (
            "INSERT INTO notice_answer_dismissals (user_id, answer_id, through) "
            "VALUES (:u, :x, :t)",
            {**ids, "x": uuid.UUID(w.a1)},
            dismiss(w, "comment", mine),
        ),
        (
            "INSERT INTO notice_season_dismissals (user_id, season_id, kind, through) "
            "VALUES (:u, :x, 'revealed', :t)",
            {**ids, "x": uuid.UUID(w.season_id)},
            dismiss(w, "revealed", mine),
        ),
    ]
    for sql, params, send in cases:
        all_204(await release_after_blocked(auth_db, sql, params, [send]))
    state = await notice_state(auth_db, w.a)
    want = max(mine, other)
    assert state["seen"] == {w.a1: want}
    assert set(state["dismissed"].values()) == {want} and len(state["dismissed"]) == 2


async def test_opened_and_clear_at_once_keep_both_values(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = napi.clock()
    for i, order in enumerate(([0, 1], [1, 0])):
        at, through = now - HOUR + i * HOUR, now - 2 * HOUR + i * HOUR
        both = [opened(w, at), clear(w, through)]
        sends = [both[k] for k in order]
        all_204(await release_after_blocked(auth_db, LOCK_USER, user(w), sends))
        state = await notice_state(auth_db, w.a)
        assert (state["opened"], state["cleared"]) == (at, through)


async def test_dismiss_and_restore_at_once_leave_one_of_the_two_results(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = napi.clock()
    await add_comment(auth_db, w.a1, w.b, now)
    for _ in range(4):
        sends = [dismiss(w, "comment", now), restore(w, "comment")]
        all_204(await release_after_blocked(auth_db, LOCK_USER, user(w), sends))
        kept = await dismissals(auth_db)
        assert kept in ({}, {("comment", w.a1): now})
        assert (comment_row(napi.rows(w.a), w.a1) is None) is bool(kept)


# ================================================================ 답·계정 삭제와 겹침


async def test_dismiss_and_seen_waiting_for_an_answer_delete_are_204_and_404(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    """답 삭제가 커밋 직전에 멈춘 동안 온 요청. FK 위반이면 `503`이 된다."""
    napi.answer(w.a, w.code, w.q3, "마지막까지 남는 보이는 답")
    made = await add_comment(auth_db, w.a1, w.b, napi.clock())
    gone, hidden, late = await release_after_blocked(
        auth_db,
        LOCK_COMMENT,
        {"c": uuid.UUID(made)},
        [
            partial(napi.delete_answer, w.a.token, w.a1),
            dismiss(w, "comment", napi.clock()),
            seen(w, made),
        ],
    )
    assert gone.status_code == 204, gone.text
    all_204([hidden])
    assert_error(late, 404, "not_found")
    for table in RECORDS:
        assert await fetch(auth_db, f"SELECT * FROM {table}") == [], table  # noqa: S608
    # 순서가 반대면 기록이 답과 함께 지워진다
    a2 = w.answers["a2"]
    napi.dismiss(w.a, "comment", a2, napi.clock())
    assert napi.delete_answer(w.a.token, a2).status_code == 204
    assert await dismissals(auth_db) == {}


async def test_every_write_waiting_for_the_account_delete_is_401_and_leaves_nothing(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    """계정 행이 없으면 다섯 쓰기 모두 `401`이다. 본문이 맞으면 늘 `204`라는 규칙보다 먼저다."""
    code = napi.delete_code(w.a)
    now = napi.clock()
    made = await add_comment(auth_db, w.a1, w.b, now)
    deleted, *writes = await release_after_blocked(
        auth_db,
        LOCK_COMMENT,
        {"c": uuid.UUID(made)},
        [
            partial(napi.delete_account, w.a.token, {"code": code}),
            opened(w, now),
            clear(w, now),
            dismiss(w, "comment", now),
            dismiss(w, "revealed", now),
            restore(w, "comment"),
            restore(w, "revealed"),
            seen(w, made),
        ],
    )
    assert deleted.status_code == 204, deleted.text
    assert len(writes) == 7
    for r in writes:
        assert_unauthorized(r)
    assert_unauthorized(napi.notices(w.a.token))
    for table in RECORDS:
        assert await fetch(auth_db, f"SELECT * FROM {table}") == [], table  # noqa: S608
    assert await fetch(auth_db, "SELECT id FROM users WHERE id = :u", **user(w)) == []


@pytest.mark.parametrize("source", ["cookie", "bearer", "bearer-with-cookie"])
async def test_the_401_after_the_account_delete_clears_the_cookie_only_for_a_cookie_request(
    web: WebApi, napi: NoticeApi, w: CommentWorld, auth_db: Any, source: str
) -> None:
    """auth 계약 "세션 쿠키": 인증 출처가 쿠키인 요청의 `401`은 쿠키 지우기를 준다. 인증을 지난 뒤에
    계정이 없어져 생긴 `401`도 같다. `Authorization`이 있으면 쿠키가 함께 와도 출처는 Bearer다.
    """
    code = napi.delete_code(w.a)
    at = iso(napi.clock())
    made = await add_comment(auth_db, w.a1, w.b, napi.clock())
    token = w.a.token
    auths: dict[str, dict[str, Any]] = {
        "cookie": {"cookie": token},
        "bearer": {"bearer": token},
        "bearer-with-cookie": {"bearer": token, "headers": cookie_header(token)},
    }
    auth = auths[source]
    comment = {"kind": "comment", "id": w.a1}
    requests: list[tuple[str, dict[str, str]]] = [
        ("/me/notices/opened", {"opened_at": at}),
        ("/me/notices/clear", {"through": at}),
        ("/me/notices/dismiss", {**comment, "at": at}),
        ("/me/notices/restore", comment),
        (f"/answers/{w.a1}/comments/seen", {"comment_id": made}),
    ]
    deleted, *writes = await release_after_blocked(
        auth_db,
        LOCK_COMMENT,
        {"c": uuid.UUID(made)},
        [
            partial(napi.delete_account, token, {"code": code}),
            *(partial(web.send, "POST", path, json=body, **auth) for path, body in requests),
        ],
    )
    assert deleted.status_code == 204, deleted.text
    for r in writes:
        assert_unauthorized(r)
    if source == "cookie":
        cleared = {r.request.url.path: len(session_set_cookies(r)) for r in writes}
        assert cleared == {path: 1 for path, _ in requests}
        for r in writes:
            assert_cleared_cookie(r)
    else:
        for r in writes:
            assert_no_session_cookie(r)
