"""계약: `docs/architecture/contracts/comments.md`(#481) `POST` 11단계와 "경계와 오류"의 요청 수.

12-17 대표 Q7-481b A(원문 "응 no limit"): 한마디 개수 상한(`409 comment_limit`)은 없다.
대신 요청 수 제한이 있다.

- 11단계 `429 too_many_requests`: 보는 계정이 만든 한마디 중 `created_at`이 `now - 60초`보다 뒤인
  것(어느 답이든, 숨긴 것 포함, 지운 것은 행이 없어 세지 않음)이 이미 10개. 위 경계는 없다:
  `now`보다 뒤 시각인 행도 센다(5fdb6c6). 시계를 먼저 읽고 잠금을 늦게 잡은 요청이, 시계를 늦게
  읽고 먼저 커밋한 요청의 행을 놓치지 않게 하기 위해서다(db-reviewer #481).
- `Retry-After`(정수 초, 1 이상) = 창 안 가장 이른 `created_at` + 60초까지 남은 초를 올림.
- 10번째 `201`, 11번째 `429`. 창이 지나면 다시 `201`. 한 계정이 한 답에 21개 이상 쓸 수 있다.
  다른 계정의 한마디는 세지 않는다. 여러 답에 쓴 한마디를 함께 센다. 거절된 요청은 세지 않는다.
- 11단계는 마지막 단계다. 앞 단계(`403`, `409 not_revealed`, `404`, `400`)가 먼저다.

성질: 쓰기·지우기·숨기기·시간 흐름(시계가 조금 뒤로 가는 것 포함)을 무작위로 섞어도,
응답(`201` 또는 `429`와 `Retry-After`) = 그 계정이 지금 가진 한마디의 `created_at`만으로 계산한 값.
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
from tests.acceptance.support_answers import assert_error
from tests.acceptance.support_comments import (
    ONE_US,
    RATE,
    WINDOW,
    CommentApi,
    CommentWorld,
    as_comment_api,
    assert_too_many,
    build_comment_world,
    clear_comments_sync,
    comment_count,
    comment_rows,
    retry_after,
    set_column,
)
from tests.acceptance.support_web import WebApi


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


async def _rows_by(engine: Any, user_id: str) -> int:
    rows = await comment_rows(engine)
    return sum(1 for r in rows if str(r["user_id"]) == user_id)


# ================================================================ 10번째와 11번째


async def test_the_10th_comment_in_a_window_is_accepted_and_the_11th_is_429(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(RATE):
        capi.write(w.b, w.a1, f"{i}번째")
    r = capi.post_comment(w.b.token, w.a1, {"body": "11번째"})
    assert_too_many(r, 60)
    assert "11번째" not in r.text
    assert len(await comment_rows(auth_db, w.a1)) == RATE


def test_comment_limit_error_code_never_appears(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    for i in range(25):
        capi.clock.advance(timedelta(seconds=7))
        r = capi.post_comment(w.b.token, w.a1, {"body": f"많이 {i}"})
        assert r.status_code == 201, r.text
        assert "comment_limit" not in r.text
    for _ in range(RATE + 2):
        r = capi.post_comment(w.b.token, w.a1, {"body": "몰아서"})
        assert "comment_limit" not in r.text
        assert r.status_code in (201, 429), r.text


async def test_one_account_can_write_21_or_more_comments_on_one_answer_across_windows(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for window in range(3):
        for i in range(RATE):
            capi.write(w.b, w.a1, f"창 {window} - {i}")
        assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 60)
        capi.clock.advance(WINDOW)
    capi.write(w.b, w.a1, "31번째")
    assert len(await comment_rows(auth_db, w.a1)) == 3 * RATE + 1
    assert len(capi.comments_ok(w.b, w.a1)) == 3 * RATE + 1


# ================================================================ 창의 경계


async def test_the_window_is_open_at_now_minus_60_seconds(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    t0 = capi.clock()
    for i in range(RATE):
        capi.write(w.b, w.a1, f"{i}")
    capi.clock.set(t0 + WINDOW - ONE_US)
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "1µs 전"}), 1)
    capi.clock.set(t0 + WINDOW)
    made = capi.write(w.b, w.a1, "정확히 60초")
    assert instant(made["created_at"]) == t0 + WINDOW
    assert await _rows_by(auth_db, w.b.user_id) == RATE + 1


@pytest.mark.parametrize(
    ("after", "seconds"),
    [
        (timedelta(0), 60),
        (ONE_US, 60),
        (timedelta(milliseconds=500), 60),
        (timedelta(seconds=1), 59),
        (timedelta(seconds=1, microseconds=1), 59),
        (timedelta(seconds=30, milliseconds=250), 30),
        (timedelta(seconds=59), 1),
        (timedelta(seconds=59, microseconds=1), 1),
        (WINDOW - ONE_US, 1),
    ],
    ids=["0s", "1us", "0_5s", "1s", "1s_1us", "30_25s", "59s", "59s_1us", "60s_minus_1us"],
)
def test_retry_after_is_seconds_left_until_the_earliest_comment_leaves_rounded_up(
    capi: CommentApi, w: CommentWorld, after: timedelta, seconds: int
) -> None:
    w.open()
    t0 = capi.clock()
    for i in range(RATE):
        capi.write(w.b, w.a1, f"{i}")
    capi.clock.set(t0 + after)
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), seconds)


async def test_after_the_earliest_comments_leave_the_window_the_next_earliest_sets_retry_after(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    t0 = capi.clock()
    for i in range(5):
        capi.write(w.b, w.a1, f"처음 {i}")
    capi.clock.set(t0 + timedelta(seconds=20))
    for i in range(5):
        capi.write(w.b, w.answers["c1"], f"20초 {i}")
    capi.clock.set(t0 + timedelta(seconds=30))
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "30초"}), 30)
    capi.clock.set(t0 + WINDOW)
    for i in range(5):
        capi.write(w.b, w.a1, f"60초 {i}")
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 20)
    capi.clock.set(t0 + timedelta(seconds=80) - ONE_US)
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 1)
    capi.clock.set(t0 + timedelta(seconds=80))
    capi.write(w.b, w.a1, "80초")
    assert await _rows_by(auth_db, w.b.user_id) == 16


# ======================================================== 시계를 먼저 읽고 잠금을 늦게 잡은 요청


async def test_a_request_with_an_earlier_clock_counts_a_row_committed_with_a_later_clock(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    """db-reviewer #481 재현(5fdb6c6): 같은 계정의 두 요청. B가 시계를 먼저 읽고(T), A가 늦게
    읽었지만(T+1ms) 먼저 커밋했다. B의 판정 때 A의 행은 `created_at`이 B의 `now`보다 뒤다.
    위 경계가 없으므로 그 행도 세어 B는 `429`다. 요청마다 `clock()`을 정해 이 순서를 고정한다."""
    w.open()
    t = w.reveal + timedelta(minutes=5)
    capi.clock.set(t - timedelta(seconds=10))
    for i in range(RATE - 1):
        capi.write(w.b, w.a1, f"미리 {i}")
    capi.clock.set(t + timedelta(milliseconds=1))
    a = capi.write(w.b, w.answers["c1"], "A: 늦게 읽은 시계, 먼저 커밋")
    assert instant(a["created_at"]) == t + timedelta(milliseconds=1)
    capi.clock.set(t)
    r = capi.post_comment(w.b.token, w.a1, {"body": "B: 먼저 읽은 시계, 늦게 커밋"})
    assert_too_many(r, 50)
    assert await _rows_by(auth_db, w.b.user_id) == RATE


async def test_rows_later_than_now_alone_fill_the_window(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    t = w.reveal + timedelta(minutes=5)
    capi.clock.set(t + timedelta(milliseconds=1))
    for i in range(RATE):
        capi.write(w.b, w.a1, f"늦은 시계 {i}")
    capi.clock.set(t)
    # 가장 이른 `created_at`(t + 1ms) + 60초 - t = 60.001초 → 올림 61.
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 61)
    capi.clock.set(t + timedelta(milliseconds=1) + WINDOW - ONE_US)
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 1)
    capi.clock.set(t + timedelta(milliseconds=1) + WINDOW)
    capi.write(w.b, w.a1, "창이 지남")
    assert await _rows_by(auth_db, w.b.user_id) == RATE + 1


# ================================================================ 무엇을 세나


async def test_comments_on_different_answers_count_together(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    targets = [w.a1, w.answers["a2"], w.answers["c1"], w.answers["c2"], w.answers["b1"]]
    for i in range(RATE):
        capi.write(w.b, targets[i % len(targets)], f"여러 답 {i}")
    for aid in targets:
        assert_too_many(capi.post_comment(w.b.token, aid, {"body": "넘침"}), 60)
    assert await comment_count(auth_db) == RATE


async def test_comments_in_another_season_count_together(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    other = build_comment_world(capi)
    theirs = capi.answer(w.b, other.code, other.q3, "다른 시즌의 내 답")
    capi.clock.set(max(w.reveal, other.reveal))
    for i in range(RATE - 1):
        capi.write(w.b, w.a1, f"이 시즌 {i}")
    capi.write(w.b, other.a1, "다른 시즌 10번째")
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "이 시즌 넘침"}), 60)
    assert_too_many(capi.post_comment(w.b.token, theirs["id"], {"body": "내 답 넘침"}), 60)
    assert await _rows_by(auth_db, w.b.user_id) == RATE


async def test_other_accounts_comments_do_not_count(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(RATE):
        capi.write(w.b, w.a1, f"비 {i}")
    for p in (w.c, w.owner, w.a):
        for i in range(RATE):
            capi.write(p, w.a1, f"{p.nickname} {i}")
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 60)
    assert len(await comment_rows(auth_db, w.a1)) == 4 * RATE


async def test_deleted_comments_do_not_count(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = [capi.write(w.b, w.a1, f"{i}") for i in range(RATE)]
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 60)
    r = capi.delete_comment(w.b.token, made[3]["id"])
    assert r.status_code == 204, r.text
    capi.write(w.b, w.a1, "지운 자리")
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "또 넘침"}), 60)
    assert await _rows_by(auth_db, w.b.user_id) == RATE


async def test_comments_removed_with_their_answer_do_not_count(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(RATE):
        capi.write(w.b, w.answers["c1"], f"{i}")
    r = capi.delete_answer(w.c.token, w.answers["c1"])
    assert r.status_code == 204, r.text
    capi.write(w.b, w.a1, "답이 지워진 뒤")
    assert await _rows_by(auth_db, w.b.user_id) == 1


def test_hidden_comments_count(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = [capi.write(w.b, w.a1, f"{i}") for i in range(RATE)]
    for m in made:
        capi.hide(w.a, m["id"], True)
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 60)
    assert_too_many(capi.post_comment(w.b.token, w.answers["c1"], {"body": "넘침"}), 60)


async def test_rejected_requests_do_not_count(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    t0 = capi.clock()
    capi.set_private(w.c, w.answers["c1"], True)
    for i in range(RATE - 1):
        capi.write(w.b, w.a1, f"{i}")
    for _ in range(3):
        assert_error(capi.post_comment_raw(w.b.token, w.a1, b"{"), 400, "invalid_body")
        assert_error(capi.post_comment(w.b.token, w.a1, {"body": " "}), 400, "invalid_comment_body")
        assert_error(capi.post_comment(w.b.token, w.answers["c1"], {"body": "x"}), 404, "not_found")
    capi.write(w.b, w.a1, "10번째")
    capi.clock.set(t0 + timedelta(seconds=30))
    for _ in range(5):
        assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 30)
    capi.clock.set(t0 + WINDOW)
    for i in range(RATE):
        capi.write(w.b, w.a1, f"다음 창 {i}")
    assert_too_many(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 60)
    assert await _rows_by(auth_db, w.b.user_id) == 2 * RATE


# ================================================================ 순서: 11단계는 마지막


async def test_earlier_steps_win_over_too_many_requests(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    outside = build_comment_world(capi)  # b가 답하지 않은 시즌, 공개일은 w와 같다
    capi.clock.advance(timedelta(hours=1))
    hidden = build_comment_world(capi)  # 공개일이 w보다 1시간 늦다
    early = capi.answer(w.b, hidden.code, hidden.q3, "공개 전 시즌의 내 답")
    w.open()
    assert capi.clock() < hidden.reveal
    capi.set_private(w.c, w.answers["c1"], True)
    for i in range(RATE):
        capi.write(w.b, w.a1, f"{i}")
    assert_error(capi.post_comment(None, w.a1, {"body": "x"}), 401, "unauthorized")
    assert_error(capi.post_comment(w.b.token, "not-a-uuid", {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment(w.b.token, str(uuid.uuid4()), {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment(w.b.token, outside.a1, {"body": "x"}), 403, "not_participant")
    assert_error(capi.post_comment(w.b.token, early["id"], {"body": "x"}), 409, "not_revealed")
    assert_error(capi.post_comment(w.b.token, w.answers["c1"], {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment_raw(w.b.token, w.a1, b"{"), 400, "invalid_body")
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": ""}), 400, "invalid_comment_body")
    await set_column(auth_db, "questions", "state", w.q1, "archived")
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "x"}), 404, "not_found")
    assert_too_many(capi.post_comment(w.b.token, w.answers["a2"], {"body": "x"}), 60)
    assert await _rows_by(auth_db, w.b.user_id) == RATE


# ================================================================ 성질


@dataclass
class Made:
    id: str
    author: str
    created_at: datetime


WAITS = [
    -timedelta(seconds=30),
    -timedelta(milliseconds=1),
    timedelta(0),
    ONE_US,
    timedelta(seconds=1),
    timedelta(seconds=7),
    timedelta(seconds=30),
    WINDOW - ONE_US,
    WINDOW,
]

RATE_OPS = st.lists(
    st.one_of(
        st.tuples(st.just("write"), st.sampled_from(["b", "c"]), st.integers(0, 3)),
        st.tuples(st.just("wait"), st.sampled_from(range(len(WAITS))), st.just(0)),
        st.tuples(st.just("delete"), st.integers(0, 40), st.just(0)),
        st.tuples(st.just("hide"), st.integers(0, 40), st.just(0)),
    ),
    min_size=1,
    max_size=40,
)

_ELEVEN_B = [("write", "b", i % 4) for i in range(RATE + 1)]


def test_any_mix_of_writes_deletes_hides_and_waits_matches_the_window_model(
    capi: CommentApi, database_url: str
) -> None:
    w: CommentWorld = build_comment_world(capi)
    people = {"b": w.b, "c": w.c}
    targets = [w.a1, w.answers["a2"], w.answers["b1"], w.answers["c1"]]

    @given(ops=RATE_OPS)
    @example(ops=_ELEVEN_B)
    @example(
        ops=[
            *[("write", "b", 0)] * 9,
            ("wait", 4, 0),
            ("write", "b", 1),
            ("wait", 1, 0),
            ("write", "b", 2),
        ]
    )
    @example(ops=[*_ELEVEN_B, ("wait", 7, 0), ("write", "b", 0), ("wait", 8, 0), ("write", "b", 1)])
    @example(ops=[*_ELEVEN_B, ("delete", 2, 0), ("write", "b", 2), ("write", "b", 3)])
    @example(ops=[*_ELEVEN_B, ("hide", 1, 0), ("write", "b", 0), ("write", "c", 0)])
    @example(
        ops=[
            *[("write", "b", 0)] * 5,
            ("wait", 6, 0),
            *[("write", "b", 1)] * 5,
            ("write", "b", 2),
            ("wait", 6, 0),
            ("write", "b", 3),
            *[("write", "b", 0)] * 5,
            ("write", "b", 0),
        ]
    )
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(ops: list[tuple[str, Any, int]]) -> None:
        clear_comments_sync(database_url)
        capi.clock.set(w.reveal + timedelta(hours=1))
        made: list[Made] = []
        for op, arg, extra in ops:
            if op == "wait":
                capi.clock.advance(WAITS[arg])
                continue
            if op == "write":
                now = capi.clock()
                want = retry_after([m.created_at for m in made if m.author == arg], now)
                r = capi.post_comment(people[arg].token, targets[extra], {"body": f"{arg}"})
                if want is None:
                    assert r.status_code == 201, (r.status_code, r.text, ops)
                    made.append(Made(r.json()["id"], arg, now))
                else:
                    assert_too_many(r, want)
                continue
            if not made:
                continue
            target = made[arg % len(made)]
            if op == "delete":
                r = capi.delete_comment(people[target.author].token, target.id)
                assert r.status_code == 204, r.text
                made.remove(target)
            else:  # hide: a1의 주인 a만 숨긴다. 숨겨도 센다.
                r = capi.patch_comment(w.a.token, target.id, {"is_hidden": True})
                assert r.status_code in (200, 404), r.text

    check()
