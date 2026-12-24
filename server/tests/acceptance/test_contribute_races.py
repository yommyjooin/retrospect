"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" → "보태기 공통"(잠금),
"동시성". 진짜 DB, `503` 없음.

잠금: 요청은 시즌 행을 `FOR UPDATE`로 잠근 뒤 `clock()`을 한 번 읽는다. 참여자 판정, 단계, 질문·답
상태는 잠근 뒤에 읽는다. 판정 방법(`test_season_settings_lock_reads.py`와 같다): 테스트 연결이 시즌
행을 쥔 채 요청을 보내고, 요청이 잠금을 기다리는 것이 `pg_stat_activity`에 보이면 그 연결로 상태를
바꾸고(또는 시계를 옮기고) 놓아준다. 요청은 바뀐 상태로 판단해야 한다. 잠금을 기다리지 않고 먼저
끝난 요청은 실패다.

동시성(같은 순간 출발, 여러 번 되풀이):
- 같은 글을 두 계정이 동시에 보태면 정확히 하나만 `201`, 나머지 `409 duplicate_question`.
- 보이는 공개 전 질문 29개에 보태기 둘이 동시에 오면 정확히 하나만 `201`, 나머지
  `409 too_many_questions`. 끝난 뒤 30개 이하. 28개에 셋이면 정확히 둘이 `201`. 시즌 주인의
  질문 더하기·다시 보이기가 섞여도 같다("성능" 절).
- 고치기 vs 답 작성: 답 작성이 먼저면 고치기 `409 question_locked`이고 글이 그대로. 고치기가 먼저면
  둘 다 성공.
- 지우기 vs 답 작성: 정확히 하나만 성공(지우기 `204`면 답 `400 invalid_question`, 답 `201`이면
  지우기 `409 question_locked`).
- 보태기 vs 공개일 바꾸기·시즌 닫기: 시즌 잠금으로 순서가 선다.
- 보태기 vs 보는 계정의 계정 삭제: 삭제가 먼저면 보태기 `401`. 보태기가 먼저면 계정 삭제의 "보탠
  질문" 규칙(답 없는 질문은 지워진다).
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock, run_concurrently
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    US,
    Contrib,
    assert_error,
    assert_positions,
    hold_season_row,
    in_thread,
    make_cw,
    question_exists,
    question_rows,
    visible_before_count,
    wait_for_lock,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_season_manage import Manage

ROUNDS = 6


def statuses(rs: list[httpx.Response]) -> list[tuple[int, str]]:
    return [(r.status_code, r.text) for r in rs]


async def _insert_answer(conn: Any, question_id: str, user_id: str, body: str) -> None:
    await conn.execute(
        text(
            "INSERT INTO answers (id, question_id, author_nickname, user_id, body, created_at) "
            "VALUES (:id, :q, '잠금 중 답', :u, :b, :t)"
        ),
        {
            "id": uuid.uuid4(),
            "q": uuid.UUID(question_id),
            "u": uuid.UUID(user_id),
            "b": body,
            "t": datetime(2031, 1, 1, tzinfo=UTC),
        },
    )


async def _insert_question(conn: Any, season_id: str, text_: str, position: int) -> None:
    await conn.execute(
        text(
            "INSERT INTO questions (id, season_id, text, position, answer_phase, zone, state) "
            "VALUES (:id, :s, :t, :p, 'before_reveal', 'future', 'visible')"
        ),
        {"id": uuid.uuid4(), "s": uuid.UUID(season_id), "t": text_, "p": position},
    )


# ---------------------------------------------------------------- 잠근 뒤 읽기 (결정적)


async def test_the_deadline_is_judged_with_the_clock_read_after_locking(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    clock.set(w.closes_at - timedelta(seconds=1))
    async with hold_season_row(auth_db, w.id):
        call = in_thread(lambda: c.post(w.a.token, w.code, {"text": "잠금 뒤 시계"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        clock.set(w.closes_at)
    assert_error(await call, 409, "contribute_closed")


@pytest.mark.parametrize(
    ("column", "error"),
    [("contribute_deadline", "contribute_closed"), ("reveal_at", "season_revealed")],
    ids=["deadline", "reveal-at"],
)
async def test_the_deadline_uses_the_season_times_read_after_locking(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any, column: str, error: str
) -> None:
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.post(w.a.token, w.code, {"text": "잠금 뒤 시각"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        await conn.execute(
            text(f"UPDATE seasons SET {column} = :t WHERE id = :id"),  # noqa: S608
            {"t": clock(), "id": uuid.UUID(w.id)},
        )
    assert_error(await call, 409, error)
    assert not any(r["text"] == "잠금 뒤 시각" for r in await question_rows(auth_db, w.id))


async def test_a_deadline_postponed_while_a_contribution_waits_lets_it_in(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    clock.set(w.closes_at)
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.post(w.a.token, w.code, {"text": "잠금 중 미룬 마감"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        await conn.execute(
            text("UPDATE seasons SET contribute_deadline = NULL WHERE id = :id"),
            {"id": uuid.UUID(w.id)},
        )
    r = await call
    assert r.status_code == 201, r.text


async def test_closed_is_judged_after_locking(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.post(w.a.token, w.code, {"text": "잠금 뒤 닫힘"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        await conn.execute(
            text("UPDATE seasons SET closed_at = :t WHERE id = :id"),
            {"t": clock(), "id": uuid.UUID(w.id)},
        )
    assert_error(await call, 409, "season_closed")


async def test_participation_is_judged_after_locking(c: Contrib, w: CW, auth_db: Any) -> None:
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.post(w.loner.token, w.code, {"text": "잠금 중에 참여자가 됨"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        await _insert_answer(conn, w.q("다가올 질문"), w.loner.user_id, "잠금 중 답")
    r = await call
    assert r.status_code == 201, r.text


async def test_a_duplicate_committed_while_waiting_is_seen(c: Contrib, w: CW, auth_db: Any) -> None:
    top = max(r["position"] for r in await question_rows(auth_db, w.id))
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.post(w.a.token, w.code, {"text": "먼저 들어온 같은 글"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        await _insert_question(conn, w.id, "먼저 들어온 같은 글", top + 1)
    assert_error(await call, 409, "duplicate_question")


async def test_the_thirtieth_question_committed_while_waiting_is_counted(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [(f"주인 질문 {i}", "present") for i in range(29)])
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.post(w.a.token, w.code, {"text": "서른하나가 될 글"}))
        assert await wait_for_lock(auth_db, call), "보태기가 시즌 잠금을 기다리지 않았다"
        await _insert_question(conn, w.id, "잠금 중 서른째", 30)
    assert_error(await call, 409, "too_many_questions")
    assert visible_before_count(await question_rows(auth_db, w.id)) == 30


@pytest.mark.parametrize("body", [{"text": "잠금 중 고침"}, {"zone": "past"}], ids=["text", "zone"])
async def test_an_answer_committed_while_an_edit_waits_locks_the_edit(
    c: Contrib, w: CW, auth_db: Any, body: dict[str, Any]
) -> None:
    mine = c.add(w.a, w.code, "잠글 보탠 질문")
    before = await question_rows(auth_db, w.id)
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.patch(w.a.token, w.code, mine, body))
        assert await wait_for_lock(auth_db, call), "고치기가 시즌 잠금을 기다리지 않았다"
        await _insert_answer(conn, mine, w.b.user_id, "잠금 중 나래 답")
    assert_error(await call, 409, "question_locked")
    assert await question_rows(auth_db, w.id) == before


async def test_an_answer_committed_while_a_delete_waits_locks_the_delete(
    c: Contrib, w: CW, auth_db: Any
) -> None:
    mine = c.add(w.a, w.code, "지우려던 보탠 질문")
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.delete(w.a.token, w.code, mine))
        assert await wait_for_lock(auth_db, call), "지우기가 시즌 잠금을 기다리지 않았다"
        await _insert_answer(conn, mine, w.b.user_id, "잠금 중 나래 답")
    assert_error(await call, 409, "question_locked")
    assert await question_exists(auth_db, mine)


async def test_archiving_the_others_while_a_delete_waits_makes_it_the_last_question(
    c: Contrib, aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_cw(aapi, [("주인의 하나", "present"), ("공개일", None)])
    mine = c.add(w.a, w.code, "마지막이 될 보탠 질문")
    async with hold_season_row(auth_db, w.id) as conn:
        call = in_thread(lambda: c.delete(w.a.token, w.code, mine))
        assert await wait_for_lock(auth_db, call), "지우기가 시즌 잠금을 기다리지 않았다"
        await conn.execute(
            text("UPDATE questions SET state = 'archived' WHERE id = :q"),
            {"q": uuid.UUID(w.q("주인의 하나"))},
        )
    assert_error(await call, 409, "last_question")


async def test_the_edit_deadline_is_judged_with_the_clock_read_after_locking(
    c: Contrib, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    mine = c.add(w.a, w.code, "마감 걸릴 고치기")
    clock.set(w.closes_at - timedelta(seconds=1))
    async with hold_season_row(auth_db, w.id):
        call = in_thread(lambda: c.patch(w.a.token, w.code, mine, {"text": "늦은 고치기"}))
        assert await wait_for_lock(auth_db, call), "고치기가 시즌 잠금을 기다리지 않았다"
        clock.set(w.closes_at)
    assert_error(await call, 409, "contribute_closed")


# ---------------------------------------------------------------- 같은 순간 출발


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


async def test_two_accounts_contributing_the_same_text_at_once_get_exactly_one_201(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        same = f"동시에 같은 글 {i}"
        rs = run_concurrently(
            [
                partial(c.post, w.a.token, w.code, {"text": same}),
                partial(c.post, w.b.token, w.code, {"text": f" {same}?"}),
            ]
        )
        assert sorted(r.status_code for r in rs) == [201, 409], statuses(rs)
        loser = next(r for r in rs if r.status_code == 409)
        assert loser.json() == {"error": "duplicate_question"}
        rows = await question_rows(auth_db, w.id)
        assert sum(1 for r in rows if r["text"].startswith("동시에 같은 글")) == 1


async def test_two_contributions_at_29_get_exactly_one_201(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi, [(f"주인 질문 {k}", "present") for k in range(29)])
        rs = run_concurrently(
            [
                partial(c.post, w.a.token, w.code, {"text": f"가람 서른째 {i}"}),
                partial(c.post, w.b.token, w.code, {"text": f"나래 서른째 {i}"}),
            ]
        )
        assert sorted(r.status_code for r in rs) == [201, 409], statuses(rs)
        loser = next(r for r in rs if r.status_code == 409)
        assert loser.json() == {"error": "too_many_questions"}
        assert visible_before_count(await question_rows(auth_db, w.id)) == 30


async def test_an_edit_racing_an_answer_never_changes_text_after_the_answer(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    seen: set[str] = set()
    for i in range(ROUNDS * 2):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        mine = c.add(w.a, w.code, f"경쟁할 보탠 질문 {i}")
        new_text = f"경쟁 중 고친 글 {i}"
        edit = partial(c.patch, w.a.token, w.code, mine, {"text": new_text})
        answer = partial(aapi.post_answer, w.b.token, w.code, {"question_id": mine, "body": "답"})
        calls: list[Callable[[], httpx.Response]] = [edit, answer] if i % 2 == 0 else [answer, edit]
        rs = run_concurrently(calls)
        er, ar = (rs[0], rs[1]) if i % 2 == 0 else (rs[1], rs[0])
        assert 503 not in [r.status_code for r in rs], statuses(rs)
        assert ar.status_code == 201, statuses(rs)
        stored = next(r for r in await question_rows(auth_db, w.id) if r["id"] == mine)
        if er.status_code == 204:
            assert stored["text"] == new_text
            seen.add("edit-first")
        else:
            assert_error(er, 409, "question_locked")
            assert stored["text"] == f"경쟁할 보탠 질문 {i}"
            seen.add("answer-first")
    assert seen


async def test_a_delete_racing_an_answer_lets_exactly_one_succeed(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    seen: set[str] = set()
    for i in range(ROUNDS * 2):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        mine = c.add(w.a, w.code, f"지울지 답할지 {i}")
        delete = partial(c.delete, w.a.token, w.code, mine)
        answer = partial(aapi.post_answer, w.b.token, w.code, {"question_id": mine, "body": "답"})
        calls: list[Callable[[], httpx.Response]] = (
            [delete, answer] if i % 2 == 0 else [answer, delete]
        )
        rs = run_concurrently(calls)
        dr, ar = (rs[0], rs[1]) if i % 2 == 0 else (rs[1], rs[0])
        assert 503 not in [r.status_code for r in rs], statuses(rs)
        if dr.status_code == 204:
            assert_error(ar, 400, "invalid_question")
            assert not await question_exists(auth_db, mine)
            seen.add("delete-first")
        else:
            assert_error(dr, 409, "question_locked")
            assert ar.status_code == 201, statuses(rs)
            assert await question_exists(auth_db, mine)
            seen.add("answer-first")
    assert seen


async def test_a_contribution_racing_an_earlier_reveal_is_ordered_by_the_season_lock(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        new_reveal = clock() + 2 * DAY  # 정한 마감보다 이르다: 새 마감은 새 공개일이다
        assert new_reveal < w.closes_at
        rs = run_concurrently(
            [
                partial(c.post, w.a.token, w.code, {"text": f"공개일 경쟁 {i}"}),
                partial(
                    aapi.put_reveal_at, w.owner.token, w.id, {"reveal_at": new_reveal.isoformat()}
                ),
            ]
        )
        cr, rr = rs
        assert rr.status_code == 200, statuses(rs)
        # 지금은 옛 마감 앞이고 새 공개일 앞이다: 어느 순서든 보태진다.
        assert cr.status_code == 201, statuses(rs)
        clock.set(new_reveal - US)
        c.add(w.b, w.code, f"당긴 공개 직전 {i}")
        clock.set(new_reveal)
        assert_error(c.post(w.b.token, w.code, {"text": f"당긴 뒤 {i}"}), 409, "season_revealed")


async def test_a_contribution_racing_a_postponed_deadline_is_ordered_by_the_season_lock(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        clock.set(w.closes_at)  # 정한 마감이 막 지났다
        label = f"마감 경쟁 {i}"
        body = {"contribute_closes_at": (w.closes_at + DAY).isoformat()}
        cr, dr = rs = run_concurrently(
            [
                partial(c.post, w.a.token, w.code, {"text": label}),
                partial(aapi.put_contribute_closes_at, w.owner.token, w.id, body),
            ]
        )
        assert dr.status_code == 200, statuses(rs)
        if cr.status_code != 201:
            assert_error(cr, 409, "contribute_closed")
        stored = [r for r in await question_rows(auth_db, w.id) if r["text"] == label]
        assert len(stored) == (1 if cr.status_code == 201 else 0), statuses(rs)
        c.add(w.b, w.code, f"미룬 뒤 {i}")


async def test_a_contribution_racing_a_close_is_ordered_by_the_season_lock(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    m = Manage(aapi)
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi)
        rs = run_concurrently(
            [
                partial(c.post, w.a.token, w.code, {"text": f"닫기 경쟁 {i}"}),
                partial(m.close, w.owner.token, w.id),
            ]
        )
        cr, close = rs
        assert close.status_code == 200, statuses(rs)
        assert cr.status_code in (201, 409), statuses(rs)
        if cr.status_code == 409:
            assert cr.json() == {"error": "season_closed"}


async def test_a_contribution_racing_the_contributors_account_deletion(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    c = Contrib(dapi)
    seen: set[int] = set()
    for i in range(ROUNDS):
        clock.set(AUTH_T0 + i * timedelta(minutes=10))
        w = make_cw(dapi)
        code = dapi.delete_code(w.a)
        label = f"삭제 경쟁 {secrets.token_hex(4)}"
        rs = run_concurrently(
            [
                partial(c.post, w.a.token, w.code, {"text": label}),
                partial(dapi.delete_account, w.a.token, {"code": code}),
            ]
        )
        cr, dr = rs
        assert dr.status_code == 204, statuses(rs)
        assert cr.status_code in (201, 401), statuses(rs)
        seen.add(cr.status_code)
        rows = await question_rows(auth_db, w.id)
        assert all(r["added_by_user_id"] != w.a.user_id for r in rows), rows
        # 보태기가 먼저였어도 답 없는 보탠 질문은 계정 삭제가 지운다.
        assert all(r["text"] != label for r in rows), rows
    assert seen


async def test_three_contributions_at_28_get_exactly_two_201(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        w = make_cw(aapi, [(f"주인 질문 {k}", "present") for k in range(28)])
        aapi.answer(w.loner, w.code, w.q("주인 질문 5"), "혼자도 참여자가 됨")
        rs = run_concurrently(
            [
                partial(c.post, p.token, w.code, {"text": f"{name} 스물아홉째 {i}"})
                for name, p in (("가람", w.a), ("나래", w.b), ("혼자", w.loner))
            ]
        )
        assert sorted(r.status_code for r in rs) == [201, 201, 409], statuses(rs)
        loser = next(r for r in rs if r.status_code == 409)
        assert loser.json() == {"error": "too_many_questions"}
        rows = await question_rows(auth_db, w.id)
        assert visible_before_count(rows) == 30
        assert_positions(rows)


@pytest.mark.parametrize("owner_op", ["add", "unarchive"], ids=["owner-add", "owner-unarchive"])
async def test_a_contribution_and_an_owner_change_at_29_let_exactly_one_in(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any, owner_op: str
) -> None:
    m = Manage(aapi)
    for i in range(ROUNDS):
        clock.set(AUTH_T0)
        spec: list[tuple[str, str | None]] = [(f"주인 질문 {k}", "present") for k in range(29)]
        if owner_op == "unarchive":
            spec.append(("보관된 주인 질문", "future"))
        w = make_cw(aapi, spec)
        if owner_op == "unarchive":
            assert m.archive(w.owner.token, w.id, w.q("보관된 주인 질문")).status_code == 200
            owner_call = partial(m.unarchive, w.owner.token, w.id, w.q("보관된 주인 질문"))
        else:
            owner_call = partial(m.add_question, w.owner.token, w.id, {"text": f"주인 서른째 {i}"})
        rs = run_concurrently(
            [partial(c.post, w.a.token, w.code, {"text": f"가람 서른째 {i}"}), owner_call]
        )
        cr, orr = rs
        assert 503 not in (cr.status_code, orr.status_code), statuses(rs)
        ok = [cr.status_code == 201, orr.status_code in (200, 201)]
        assert ok.count(True) == 1, statuses(rs)
        loser = cr if not ok[0] else orr
        assert loser.status_code == 409 and loser.json() == {"error": "too_many_questions"}, (
            statuses(rs)
        )
        rows = await question_rows(auth_db, w.id)
        assert visible_before_count(rows) == 30
        assert_positions(rows)
