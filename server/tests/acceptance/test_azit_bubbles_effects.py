"""계약: `docs/architecture/contracts/azits.md` "아지트 말풍선 (#552)"
`PUT /me/azit/bubbles`의 동시성·쿼리 수·로그, "지우기".

- 같은 계정의 두 요청이 겹치면 결과는 두 요청 중 하나가 보낸 목록 그대로다(섞이지 않는다). 겹친
  요청의 응답은 `200`이다(`503`이 아니다).
- 쿼리 수: 말풍선 수와 상관없이 3개 이하(answers 계약 "쿼리 수"의 셈, 인증 쿼리 포함 전체. PM 전달
  c27a1fd 명확화).
- 서버는 말풍선 글과 거르기에 걸린 낱말을 로그(모든 로거·모든 레벨)·오류 본문·행동 이벤트에 남기지
  않는다. 새 행동 이벤트가 없다. 요청 로그의 `route`는 `/me/azit/bubbles`다.
- 계정 삭제(`POST /me/delete` 성공)는 그 계정의 말풍선 목록을 같은 트랜잭션에서 지운다. 삭제 뒤 DB
  어디에도 그 계정의 말풍선 글이 없다(PM 전달: 확정). `GET /me/delete/preview`에 새 키가 없다.
- 계정 삭제를 기다렸다가 처리된 `PUT`은 `401`이고, 인증 출처가 쿠키면 쿠키 지우기를 준다
  (auth 계약 "세션 쿠키", #872).
"""

from __future__ import annotations

import json
import logging
import uuid
from functools import partial
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import dump_database, run_concurrently
from tests.acceptance.support_answers import Person, assert_unauthorized, temp_nickname
from tests.acceptance.support_bubbles import (
    BUBBLE_CAP,
    BUBBLES_PATH,
    marker,
    markers,
    my_bubbles,
    put_bubbles,
    put_bubbles_ok,
)
from tests.acceptance.support_comments import build_comment_world
from tests.acceptance.support_lines import capture_lines
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_notices import add_comment, as_notice_api, release_after_blocked
from tests.acceptance.support_web import (
    WebApi,
    assert_cleared_cookie,
    assert_no_session_cookie,
    cookie_header,
)

# 계약 `PUT /me/azit/bubbles` 쿼리 수 상한(인증 포함 전체).
CAP_PUT = 3
ROUNDS = 5


@pytest.fixture
def owner(web: WebApi) -> Person:
    return web.person(temp_nickname())


# ---------------------------------------------------------------- 동시성


@pytest.mark.parametrize(
    "sizes", [(BUBBLE_CAP, BUBBLE_CAP), (BUBBLE_CAP, 1), (BUBBLE_CAP, 0)], ids=["n-n", "n-1", "n-0"]
)
def test_two_overlapping_puts_end_with_exactly_one_of_the_sent_lists_and_both_are_200(
    web: WebApi, owner: Person, sizes: tuple[int, int]
) -> None:
    put_bubbles_ok(web, owner, markers(BUBBLE_CAP, "Old"))
    for _ in range(ROUNDS):
        a = markers(sizes[0], "A")
        b = markers(sizes[1], "B")
        rs = run_concurrently(
            [
                partial(put_bubbles, web, owner.token, {"bubbles": a}),
                partial(put_bubbles, web, owner.token, {"bubbles": b}),
            ]
        )
        assert [r.status_code for r in rs] == [200, 200], [r.text for r in rs]
        assert rs[0].json() == {"bubbles": a}
        assert rs[1].json() == {"bubbles": b}
        final = my_bubbles(web, owner)
        assert final in (a, b), f"두 목록이 섞였다: {final} (a={a}, b={b})"


def test_many_overlapping_puts_end_with_one_whole_list(web: WebApi, owner: Person) -> None:
    lists = [markers(BUBBLE_CAP, f"L{i}") for i in range(6)]
    rs = run_concurrently(
        [partial(put_bubbles, web, owner.token, {"bubbles": items}) for items in lists]
    )
    assert [r.status_code for r in rs] == [200] * len(lists), [r.text for r in rs]
    assert my_bubbles(web, owner) in lists


def test_overlapping_puts_of_two_accounts_do_not_touch_each_other(web: WebApi) -> None:
    p, q = web.person(temp_nickname()), web.person(temp_nickname())
    for _ in range(ROUNDS):
        a, b = markers(BUBBLE_CAP, "P"), markers(BUBBLE_CAP, "Q")
        rs = run_concurrently(
            [
                partial(put_bubbles, web, p.token, {"bubbles": a}),
                partial(put_bubbles, web, q.token, {"bubbles": b}),
            ]
        )
        assert [r.status_code for r in rs] == [200, 200]
        assert my_bubbles(web, p) == a
        assert my_bubbles(web, q) == b


# ---------------------------------------------------------------- 쿼리 수


@pytest.mark.parametrize("before", [0, 1, BUBBLE_CAP], ids=["from-0", "from-1", "from-cap"])
def test_a_put_takes_at_most_three_queries_whatever_the_bubble_count(
    web: WebApi, owner: Person, before: int
) -> None:
    counts: dict[int, int] = {}
    for size in (0, 1, BUBBLE_CAP):
        put_bubbles_ok(web, owner, markers(before))
        items = markers(size)
        with count_queries() as captured:
            r = put_bubbles(web, owner.token, {"bubbles": items})
        assert r.status_code == 200, r.text
        assert len(captured) <= CAP_PUT, (size, [c.statement for c in captured])
        counts[size] = len(captured)
    assert counts[1] == counts[BUBBLE_CAP], counts


def test_sending_the_same_list_again_also_takes_at_most_three_queries(
    web: WebApi, owner: Person
) -> None:
    items = markers(BUBBLE_CAP)
    put_bubbles_ok(web, owner, items)
    with count_queries() as captured:
        r = put_bubbles(web, owner.token, {"bubbles": items})
    assert r.status_code == 200, r.text
    assert len(captured) <= CAP_PUT, [c.statement for c in captured]


# ---------------------------------------------------------------- 로그


def test_logs_have_no_bubble_text_or_blocked_word_and_use_the_route(
    web: WebApi, owner: Person, caplog: pytest.LogCaptureFixture
) -> None:
    saved = [marker("Log"), marker("Log")]
    blocked = ["Zq시발Zq", "rapeXq", "Zq씨발"]
    # 모든 레벨: 루트와 앱 로거(`app`, 앱이 INFO로 둔다)를 잠시 DEBUG로 내린다.
    with (
        caplog.at_level(logging.DEBUG),
        caplog.at_level(logging.DEBUG, logger="app"),
        capture_lines() as cap,
    ):
        assert put_bubbles_ok(web, owner, saved) == saved
        for text in blocked:
            r = put_bubbles(web, owner.token, {"bubbles": [text]})
            assert r.status_code == 400 and r.json() == {"error": "invalid_bubble"}
            assert text not in r.text
        r = put_bubbles(web, owner.token, {"bubbles": [*saved, "a" * 21]})
        assert r.status_code == 400
        r = put_bubbles(web, owner.token, {"bubbles": [*saved, 1]})
        assert r.status_code == 400
        assert my_bubbles(web, owner) == saved
    forbidden = {*saved, *blocked, "시발", "씨발", "rape"}
    lines = cap.lines()
    assert lines, "로그 줄을 잡지 못했다"
    found = [
        f"{ln.data.get('logger')}: {f}"
        for ln in lines
        for f in forbidden
        if f in ln.text + "\n" + ln.message
    ]
    assert found == [], found
    for rec in caplog.records:
        if rec.name.startswith(("httpx", "httpcore")):
            continue
        whole = repr(rec.__dict__) + rec.getMessage()
        hits = [f for f in forbidden if f in whole]
        assert hits == [], (rec.name, hits)
    routes = [d["route"] for d in cap.requests()]
    assert routes.count(BUBBLES_PATH) == 6, routes
    assert cap.events() == [], [json.dumps(e, ensure_ascii=False) for e in cap.events()]


# ---------------------------------------------------------------- 계정 삭제


async def test_deleting_the_account_removes_its_bubbles_from_the_database(
    web: WebApi, auth_db: Any
) -> None:
    gone = web.person(temp_nickname())
    stays = web.person(temp_nickname())
    gone_texts = markers(BUBBLE_CAP, "Gone")
    stay_texts = markers(1, "Stay")
    put_bubbles_ok(web, gone, gone_texts)
    put_bubbles_ok(web, stays, stay_texts)
    before, _ = await dump_database(auth_db)
    assert all(t in before for t in gone_texts), "삭제 전 DB에서 말풍선 글을 찾지 못했다(전제)"
    web.delete_me(gone)
    after, raw = await dump_database(auth_db)
    raw_text = "\n".join(b.decode("utf-8", errors="replace") for b in raw)
    left = [t for t in gone_texts if t in after or t in raw_text]
    assert left == [], f"지운 계정의 말풍선 글이 DB에 남았다: {left}"
    assert my_bubbles(web, stays) == stay_texts


def test_the_delete_preview_has_no_new_key_for_bubbles(web: WebApi, owner: Person) -> None:
    put_bubbles_ok(web, owner, markers(BUBBLE_CAP))
    body = web.preview_ok(owner)  # 키가 정확히 계약 PREVIEW_KEYS인지 본다
    assert not any("bubble" in k for k in body), sorted(body)


@pytest.mark.parametrize("source", ["cookie", "bearer", "bearer-with-cookie"])
async def test_a_put_waiting_for_the_account_delete_is_401_and_clears_only_a_cookie_session(
    web: WebApi, auth_db: Any, source: str
) -> None:
    """삭제가 그 계정의 답에 달린 한마디 행에서 멈춘 동안 온 `PUT`. 차례는 잠금으로 만든다."""
    w = build_comment_world(as_notice_api(web))
    w.open()
    code = web.delete_code(w.a)
    made = await add_comment(auth_db, w.a1, w.b, web.clock())
    token = w.a.token
    auths: dict[str, dict[str, Any]] = {
        "cookie": {"cookie": token},
        "bearer": {"bearer": token},
        "bearer-with-cookie": {"bearer": token, "headers": cookie_header(token)},
    }
    auth = auths[source]
    deleted, late = await release_after_blocked(
        auth_db,
        "SELECT id FROM comments WHERE id = :c FOR UPDATE",
        {"c": uuid.UUID(made)},
        [
            partial(web.delete_account, token, {"code": code}),
            partial(web.send, "PUT", BUBBLES_PATH, json={"bubbles": markers(1, "Late")}, **auth),
        ],
    )
    assert deleted.status_code == 204, deleted.text
    assert_unauthorized(late)
    if source == "cookie":
        assert_cleared_cookie(late)
    else:
        assert_no_session_cookie(late)
