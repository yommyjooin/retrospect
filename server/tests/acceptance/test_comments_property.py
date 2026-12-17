"""계약: `docs/architecture/contracts/comments.md`(#481) 성질 기반 테스트.

1. 검사 순서: 무작위 상태(보는 계정, 지운 시즌, 혼자 시즌, 대상 답의 나만 보기, 질문 상태, 시각,
   고정된 시즌, 숨긴 한마디, 요청 본문)에서 `GET`·`POST`의 응답은 계약의 검사 순서로 정한 값과
   같다. 거절이면 행이 늘지 않고, 응답에 한마디 본문이 나오지 않는다. `GET` 200이면 "한마디를
   내려주나"대로다.
2. 어떤 순서로 쓰고·숨기고·다시 보이고·지워도:
   - 제3자(시즌 주인)의 `GET` = 숨기지 않은 한마디들, 최신순(`created_at`·`id` 내림차순, 12-17).
     `is_hidden`은 `null`.
   - 답 주인의 `GET` = 남은 한마디 모두, 같은 순서, `is_hidden`은 지금 값.
   - 쓴 계정의 `GET` = 숨기지 않은 것 + 자기가 쓴 숨긴 것, `is_hidden`은 `null`.
   - 남의 한마디 지우기·답 주인이 아닌 계정의 숨기기는 `404`이고 바뀌는 것이 없다.
   - 답 주인도 자기 답에 쓴다(12-17). 그 한마디는 숨길 수 없고(`PATCH` `404`) 답 주인에게
     `is_hidden: false`다.
   - 한 계정이 60초 창 안에 10개를 만들었으면 `429`(Q7-481b A). 모형은 `retry_after`.

상태는 계약에 있는 열(`seasons.deleted_at`, `seasons.visibility`, `seasons.roster_fixed_at`,
`answers.is_private`, `questions.state`)과 표 `comments`를 SQL로 바꿔 만든다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import Person
from tests.acceptance.support_comments import (
    ONE_US,
    CommentApi,
    CommentWorld,
    as_comment_api,
    assert_comment_item,
    assert_too_many,
    build_comment_world,
    clear_comments_sync,
    comment_rows_sync,
    fetch_sync,
    marker,
    retry_after,
    run_sync,
)
from tests.acceptance.support_web import WebApi

SETTINGS = settings(
    max_examples=150,
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


# ================================================================ 1. 검사 순서


def expected(
    *,
    method: str,
    viewer: str,
    deleted: bool,
    solo: bool,
    private: bool,
    q_state: str,
    revealed: bool,
    payload: str,
) -> tuple[int, str | None]:
    if deleted:
        return 404, "not_found"
    if viewer in ("stranger", "private_only"):
        return 403, "not_participant"
    if not revealed:
        return 409, "not_revealed"
    # 12-17 대표 Q7-481c B: 혼자 시즌 단계(전의 `409 solo_season`)는 없다.
    # `solo`는 판정에 들지 않는다.
    can_open = q_state == "visible" and (viewer == "answer_owner" or not private)
    if not can_open:
        return 404, "not_found"
    if method == "GET":
        return 200, None
    if payload == "broken":
        return 400, "invalid_body"
    if payload == "empty":
        return 400, "invalid_comment_body"
    return 201, None


def test_get_and_post_always_follow_the_check_order(capi: CommentApi, database_url: str) -> None:
    w = build_comment_world(capi)
    p = capi.person(f"나만{uuid.uuid4().hex[:6]}")
    p_answer = capi.answer(p, w.code, w.q3, "나만 볼 답")["id"]
    run_sync(
        database_url,
        [("UPDATE answers SET is_private = true WHERE id = :id", {"id": uuid.UUID(p_answer)})],
    )
    viewers: dict[str, Person] = {
        "answer_owner": w.a,
        "participant": w.b,
        "season_owner": w.owner,
        "stranger": w.stranger,
        "private_only": p,
    }
    sid = uuid.UUID(w.season_id)
    secret = marker("order-property")
    whens = {
        "1us-before": w.reveal - ONE_US,
        "at-reveal": w.reveal,
        "after": w.reveal + timedelta(days=3),
    }

    @given(
        method=st.sampled_from(["GET", "POST"]),
        viewer=st.sampled_from(sorted(viewers)),
        deleted=st.booleans(),
        solo=st.booleans(),
        private=st.booleans(),
        q_state=st.sampled_from(["visible", "archived", "deleted"]),
        when=st.sampled_from(sorted(whens)),
        fixed=st.booleans(),
        hidden=st.booleans(),
        payload=st.sampled_from(["ok", "broken", "empty"]),
    )
    @SETTINGS
    @example(
        method="POST",
        viewer="answer_owner",
        deleted=False,
        solo=True,
        private=False,
        q_state="visible",
        when="after",
        fixed=False,
        hidden=False,
        payload="ok",
    )
    @example(
        method="POST",
        viewer="participant",
        deleted=False,
        solo=True,
        private=False,
        q_state="visible",
        when="after",
        fixed=False,
        hidden=True,
        payload="ok",
    )
    @example(
        method="POST",
        viewer="season_owner",
        deleted=False,
        solo=True,
        private=False,
        q_state="visible",
        when="1us-before",
        fixed=False,
        hidden=False,
        payload="broken",
    )
    @example(
        method="POST",
        viewer="answer_owner",
        deleted=False,
        solo=False,
        private=True,
        q_state="visible",
        when="after",
        fixed=False,
        hidden=False,
        payload="ok",
    )
    @example(
        method="POST",
        viewer="answer_owner",
        deleted=False,
        solo=False,
        private=True,
        q_state="archived",
        when="after",
        fixed=False,
        hidden=False,
        payload="ok",
    )
    @example(
        method="POST",
        viewer="answer_owner",
        deleted=False,
        solo=False,
        private=False,
        q_state="visible",
        when="after",
        fixed=False,
        hidden=False,
        payload="ok",
    )
    @example(
        method="POST",
        viewer="answer_owner",
        deleted=False,
        solo=False,
        private=False,
        q_state="archived",
        when="after",
        fixed=False,
        hidden=False,
        payload="ok",
    )
    def check(
        method: str,
        viewer: str,
        deleted: bool,
        solo: bool,
        private: bool,
        q_state: str,
        when: str,
        fixed: bool,
        hidden: bool,
        payload: str,
    ) -> None:
        existing = uuid.uuid4()
        run_sync(
            database_url,
            [
                ("DELETE FROM comments", {}),
                (
                    "UPDATE seasons SET deleted_at = :d, visibility = :v, roster_fixed_at = :f "
                    "WHERE id = :id",
                    {
                        "d": w.reveal if deleted else None,
                        "v": "private" if solo else "link",
                        "f": w.reveal if fixed else None,
                        "id": sid,
                    },
                ),
                (
                    "UPDATE answers SET is_private = :p WHERE id = :id",
                    {"p": private, "id": uuid.UUID(w.a1)},
                ),
                (
                    "UPDATE questions SET state = :s WHERE id = :id",
                    {"s": q_state, "id": uuid.UUID(w.q1)},
                ),
                (
                    "INSERT INTO comments (id, answer_id, user_id, body, is_hidden, created_at) "
                    "VALUES (:id, :a, :u, :b, :h, :t)",
                    {
                        "id": existing,
                        "a": uuid.UUID(w.a1),
                        "u": uuid.UUID(w.c.user_id),
                        "b": secret,
                        "h": hidden,
                        "t": w.reveal,
                    },
                ),
            ],
        )
        capi.clock.set(whens[when])
        revealed = fixed or when != "1us-before"
        status, code = expected(
            method=method,
            viewer=viewer,
            deleted=deleted,
            solo=solo,
            private=private,
            q_state=q_state,
            revealed=revealed,
            payload=payload,
        )
        token = viewers[viewer].token
        if method == "GET":
            r = capi.get_comments(token, w.a1)
        elif payload == "broken":
            r = capi.post_comment_raw(token, w.a1, b"{")
        else:
            r = capi.post_comment(token, w.a1, {"body": "" if payload == "empty" else "새 글"})
        assert r.status_code == status, (status, code, r.status_code, r.text)
        rows = comment_rows_sync(database_url, w.a1)
        if code is not None:
            assert r.json() == {"error": code}, r.text
            assert secret not in r.text
            assert len(rows) == 1
            return
        if method == "POST":
            assert len(rows) == 2
            want_hidden = False if viewer == "answer_owner" else None
            assert assert_comment_item(r.json())["is_hidden"] is want_hidden
            assert secret not in r.text
            return
        items = r.json()["items"]
        served = not hidden or viewer == "answer_owner"
        assert [i["id"] for i in items] == ([str(existing)] if served else []), r.text
        if not served:
            assert secret not in r.text

    check()


# ================================================================ 2. 쓰고·숨기고·지우기


@dataclass
class Model:
    id: str
    author: str
    created_at: datetime
    hidden: bool


OPS = st.lists(
    st.one_of(
        st.tuples(st.just("write"), st.sampled_from(["a", "b", "c"]), st.booleans()),
        st.tuples(st.just("hide"), st.integers(0, 30), st.booleans()),
        st.tuples(st.just("delete"), st.integers(0, 30), st.booleans()),
        st.tuples(st.just("delete_other"), st.integers(0, 30), st.booleans()),
        st.tuples(st.just("hide_other"), st.integers(0, 30), st.booleans()),
    ),
    min_size=1,
    max_size=24,
)


def _order(models: list[Model]) -> list[Model]:
    return sorted(models, key=lambda m: (m.created_at, m.id), reverse=True)


def test_any_sequence_of_writes_hides_and_deletes_gives_each_viewer_the_right_list(
    capi: CommentApi, database_url: str
) -> None:
    w: CommentWorld = build_comment_world(capi)
    people = {"a": w.a, "b": w.b, "c": w.c, "owner": w.owner}

    @given(ops=OPS)
    @example(ops=[("write", "b", False)] * 11 + [("delete", 3, False), ("write", "b", True)])
    @example(ops=[("write", "a", False)] * 10 + [("hide", 0, True), ("write", "a", False)])
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(ops: list[tuple[str, Any, bool]]) -> None:
        clear_comments_sync(database_url)
        capi.clock.set(w.reveal + timedelta(hours=1))
        models: list[Model] = []
        for op, arg, flag in ops:
            if flag:  # 같은 시각을 만들려고 시계를 가끔만 움직인다
                capi.clock.advance(timedelta(microseconds=1))
            if op == "write":
                now = capi.clock()
                late = retry_after([m.created_at for m in models if m.author == arg], now)
                if late is not None:
                    r = capi.post_comment(people[arg].token, w.a1, {"body": "넘침"})
                    assert_too_many(r, late)
                    continue
                item = capi.write(people[arg], w.a1, f"{arg}-{len(models)}")
                models.append(Model(item["id"], arg, instant(item["created_at"]), False))
                continue
            if not models:
                continue
            target = models[arg % len(models)]
            if op == "hide":
                if target.author == "a":  # 답 주인이 자기 답에 쓴 한마디는 숨기지 않는다
                    r = capi.patch_comment(w.a.token, target.id, {"is_hidden": flag})
                    assert r.status_code == 404, r.text
                else:
                    capi.hide(w.a, target.id, flag)
                    target.hidden = flag
            elif op == "delete":
                r = capi.delete_comment(people[target.author].token, target.id)
                assert r.status_code == 204, r.text
                models.remove(target)
            elif op == "delete_other":
                for who in [x for x in ("a", "b", "c", "owner") if x != target.author]:
                    r = capi.delete_comment(people[who].token, target.id)
                    assert r.status_code == 404, r.text
            else:  # hide_other
                for who in (target.author, "owner"):
                    r = capi.patch_comment(people[who].token, target.id, {"is_hidden": True})
                    assert r.status_code == 404, r.text

        ordered = _order(models)
        third = capi.comments_ok(w.owner, w.a1)
        assert [i["id"] for i in third] == [m.id for m in ordered if not m.hidden]
        assert all(i["is_hidden"] is None and i["is_mine"] is False for i in third)

        owner_view = capi.comments_ok(w.a, w.a1)
        assert [(i["id"], i["is_hidden"]) for i in owner_view] == [
            (m.id, m.hidden) for m in ordered
        ]

        for who in ("b", "c"):
            got = capi.comments_ok(people[who], w.a1)
            want = [m for m in ordered if not m.hidden or m.author == who]
            assert [i["id"] for i in got] == [m.id for m in want]
            assert all(i["is_hidden"] is None for i in got)
            assert [i["is_mine"] for i in got] == [m.author == who for m in want]

        rows = fetch_sync(
            database_url,
            "SELECT id, is_hidden FROM comments WHERE answer_id = :a",
            {"a": uuid.UUID(w.a1)},
        )
        assert {(str(r["id"]), r["is_hidden"]) for r in rows} == {(m.id, m.hidden) for m in models}

    check()
