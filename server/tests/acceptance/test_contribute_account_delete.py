"""계약: `docs/architecture/contracts/accounts-delete.md` "보탠 질문 (#737)"(성공 3a).

- 대상: 삭제하는 계정이 보탠 질문 모두(어느 시즌이든, 어느 상태든, 지운 시즌 포함).
- 성공 1(내 답 지우기) 뒤에 판단한다. 그래서 "답 있음"은 남의 답만 센다.
  1. 답 있음 → 질문 행이 남고 `added_by_user_id`가 `NULL`이 된다.
  2. 답이 없고, 그 질문이 보이는 공개 전 질문이고, 그 시즌의 보이는 공개 전 질문이 그것 하나뿐이면
     → 행이 남는다(`NULL`). 그 시즌의 보이는 공개 전 질문이 모두 이 계정이 보탠 답 없는 질문이면
     `position`이 가장 큰 하나를 남기고 나머지를 지운다(PM 12-24).
  3. 그 밖 → 행을 지우고 그 시즌의 `position`을 1..N으로 다시 매긴다(상대 순서 그대로).
- 삭제 뒤 어느 행의 `added_by_user_id`에도 삭제한 계정의 id가 없다. 답이 없던 보탠 질문의 글은
  2의 경우 말고는 어느 표에도 없다.
- `GET /me/delete/preview`에 새 키를 더하지 않는다.
- 성능: 이 단계의 SQL 문장 수는 대상 질문 수·시즌 수가 늘어도 늘지 않고 5개 이하다(할 일 없는
  문장은 건너뛰어도 된다). 판정: 보탠 질문 1개(시즌 1개)인 계정과 40개(시즌 20개)인 계정의 삭제
  요청 쿼리 수가 같고, 보탠 질문 0개인 계정보다 5개 넘게 많지 않다.
- 동시성: 삭제와 다른 계정의 답 작성이 같은 보탠 질문에 동시에 오면, 답 작성이 먼저면 질문이 남고,
  삭제가 먼저면 답 작성은 `400 invalid_question`. `503`이 아니다.

흐름 05 "보탠 사람이 계정을 지움"(Q-737-3 B).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock, dump_database, run_concurrently
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    Contrib,
    assert_error,
    assert_positions,
    detail_questions,
    insert_private_answer,
    make_cw,
    question_exists,
    question_rows,
    set_state,
)
from tests.acceptance.support_delete import PREVIEW_KEYS, DeleteApi
from tests.acceptance.support_lists import count_queries, insert_answers
from tests.acceptance.support_season_manage import Manage, detail_ok
from tests.acceptance.support_visible import set_deleted_at

ROUNDS = 6


@pytest.fixture
def c(dapi: DeleteApi) -> Contrib:
    return Contrib(dapi)


@pytest.fixture
def w(dapi: DeleteApi) -> CW:
    return make_cw(dapi)


async def all_text(engine: Any) -> str:
    return str(await dump_database(engine))


async def test_the_contract_example_q1_q2_q3(
    c: Contrib, dapi: DeleteApi, w: CW, auth_db: Any
) -> None:
    q1 = c.add(w.a, w.code, "가람 Q1 답 없음", "past")
    q2 = c.add(w.a, w.code, "가람 Q2 나래 답 있음")
    q3 = c.add(w.a, w.code, "가람 Q3 자기 답만", "future")
    dapi.answer(w.b, w.code, q2, "나래가 Q2에 단 답")
    dapi.answer(w.a, w.code, q3, "가람이 Q3에 단 답")
    before = [r["id"] for r in await question_rows(auth_db, w.id)]
    dapi.delete_me(w.a)
    rows = await question_rows(auth_db, w.id)
    ids = [r["id"] for r in rows]
    assert q1 not in ids
    assert q3 not in ids
    assert q2 in ids
    assert next(r for r in rows if r["id"] == q2)["added_by_user_id"] is None
    assert_positions(rows)
    assert ids == [i for i in before if i not in (q1, q3)], "남은 행의 상대 순서는 그대로"
    detail = {q["id"]: q for q in detail_questions(dapi, w)}
    assert detail[q2]["added_by_nickname"] is None
    assert q1 not in detail and q3 not in detail
    everything = await all_text(auth_db)
    assert "가람 Q1 답 없음" not in everything
    assert "가람 Q3 자기 답만" not in everything
    assert "가람 Q2 나래 답 있음" in everything


async def test_a_private_answer_of_someone_else_keeps_the_question(
    c: Contrib, dapi: DeleteApi, w: CW, auth_db: Any
) -> None:
    q = c.add(w.a, w.code, "남의 나만 보는 답이 달린 보탠 질문")
    await insert_private_answer(auth_db, q)
    dapi.delete_me(w.a)
    rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    assert q in rows and rows[q]["added_by_user_id"] is None


async def test_the_last_visible_pre_reveal_question_is_kept_without_its_contributor(
    c: Contrib, dapi: DeleteApi, auth_db: Any
) -> None:
    w = make_cw(dapi, [("주인의 하나", "present"), ("공개일", None)])
    q1 = c.add(w.a, w.code, "하나만 남을 보탠 질문")
    # 시즌 주인이 다른 공개 전 질문을 모두 보관한 상태(보이는 답 0 검사 밖, DB로).
    await set_state(auth_db, w.q("주인의 하나"), "archived")
    dapi.delete_me(w.a)
    rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    assert q1 in rows
    assert rows[q1]["added_by_user_id"] is None
    assert rows[q1]["state"] == "visible"
    detail = {q["id"]: q for q in detail_questions(dapi, w)}
    assert detail[q1]["added_by_nickname"] is None


async def test_when_all_visible_questions_are_the_accounts_the_largest_position_one_stays(
    c: Contrib, dapi: DeleteApi, auth_db: Any
) -> None:
    # 보이는 공개 전 질문이 모두 이 계정이 보탠 답 없는 질문이면 position이 가장 큰 하나만 남는다
    # (PM 12-24). "future"를 먼저, "past"를 나중에 보태서 가장 늦게 보탠 것이 가장 크지 않게 한다.
    w = make_cw(dapi, [("주인의 하나", "present")])
    late_zone = c.add(w.a, w.code, "미래 구역에 먼저 보탠 질문", "future")
    early_zone = c.add(w.a, w.code, "과거 구역에 나중에 보탠 질문", "past")
    middle = c.add(w.a, w.code, "오늘 구역에 보탠 질문", "present")
    await set_state(auth_db, w.q("주인의 하나"), "archived")
    rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    assert rows[late_zone]["position"] > max(rows[early_zone]["position"], rows[middle]["position"])
    dapi.delete_me(w.a)
    after = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    assert late_zone in after
    assert after[late_zone]["added_by_user_id"] is None
    assert after[late_zone]["state"] == "visible"
    assert early_zone not in after and middle not in after
    assert_positions(list(after.values()))
    everything = await all_text(auth_db)
    assert "과거 구역에 나중에 보탠 질문" not in everything
    assert "오늘 구역에 보탠 질문" not in everything


async def test_the_last_question_rule_does_not_keep_one_when_another_visible_question_remains(
    c: Contrib, dapi: DeleteApi, auth_db: Any
) -> None:
    # 남는 보이는 공개 전 질문이 다른 사람 것이면 이 계정의 답 없는 보탠 질문은 모두 지워진다.
    w = make_cw(dapi, [("주인의 하나", "present")])
    q1 = c.add(w.a, w.code, "보탠 하나")
    q2 = c.add(w.a, w.code, "보탠 둘")
    dapi.delete_me(w.a)
    assert not await question_exists(auth_db, q1)
    assert not await question_exists(auth_db, q2)
    assert await question_exists(auth_db, w.q("주인의 하나"))


@pytest.mark.parametrize("how", ["archived", "deleted"])
async def test_a_hidden_unanswered_contributed_question_is_removed(
    c: Contrib, dapi: DeleteApi, w: CW, auth_db: Any, how: str
) -> None:
    m = Manage(dapi)
    q = c.add(w.a, w.code, f"주인이 {how} 보탠 질문")
    if how == "archived":
        detail_ok(m.archive(w.owner.token, w.id, q))
    else:
        detail_ok(m.delete_question(w.owner.token, w.id, q))
    dapi.delete_me(w.a)
    assert not await question_exists(auth_db, q)
    assert_positions(await question_rows(auth_db, w.id))


async def test_contributed_questions_in_a_deleted_and_a_closed_season_are_cleaned_too(
    c: Contrib, dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    gone = make_cw(dapi)
    closed = make_cw(dapi)
    revealed = make_cw(dapi)
    qs = {
        "gone": c.add(gone.a, gone.code, "지운 시즌의 보탠 질문"),
        "closed": c.add(closed.a, closed.code, "닫힌 시즌의 보탠 질문"),
        "revealed": c.add(revealed.a, revealed.code, "공개된 시즌의 보탠 질문"),
    }
    # 같은 사람(gone.a)이 다른 시즌에도 보탰다.
    dapi.answer(gone.a, closed.code, closed.q("다가올 질문"), "가람의 닫힌 시즌 답")
    dapi.answer(gone.a, revealed.code, revealed.q("다가올 질문"), "가람의 공개 시즌 답")
    qs["closed-mine"] = c.add(gone.a, closed.code, "같은 사람이 닫힌 시즌에 보탠 질문")
    qs["revealed-mine"] = c.add(gone.a, revealed.code, "같은 사람이 공개될 시즌에 보탠 질문")
    await set_deleted_at(auth_db, gone.id, clock())
    detail_ok(Manage(dapi).close(closed.owner.token, closed.id))
    clock.set(revealed.reveal_at)  # 모든 시즌이 공개된 뒤에도 같은 규칙이다
    dapi.delete_me(gone.a)
    for key in ("gone", "closed-mine", "revealed-mine"):
        assert not await question_exists(auth_db, qs[key]), key
    for key in ("closed", "revealed"):
        assert await question_exists(auth_db, qs[key]), key
    for s in (gone, closed, revealed):
        rows = await question_rows(auth_db, s.id)
        assert_positions(rows)
        assert all(r["added_by_user_id"] != gone.a.user_id for r in rows)


async def test_no_row_keeps_the_deleted_accounts_id_as_contributor(
    c: Contrib, dapi: DeleteApi, w: CW, auth_db: Any
) -> None:
    for i in range(3):
        q = c.add(w.a, w.code, f"가람 보탠 {i}")
        if i:
            dapi.answer(w.b, w.code, q, f"나래 답 {i}")
    dapi.delete_me(w.a)
    async with auth_db.connect() as conn:
        n = (
            await conn.execute(
                text("SELECT count(*) FROM questions WHERE added_by_user_id::text = :u"),
                {"u": w.a.user_id},
            )
        ).scalar_one()
    assert n == 0
    rows = await question_rows(auth_db, w.id)
    assert sum(1 for r in rows if r["text"].startswith("가람 보탠")) == 2


async def test_other_peoples_contributed_questions_are_untouched(
    c: Contrib, dapi: DeleteApi, w: CW, auth_db: Any
) -> None:
    theirs = c.add(w.b, w.code, "나래가 보탠 답 없는 질문")
    c.add(w.a, w.code, "가람이 보탠 답 없는 질문")
    dapi.delete_me(w.a)
    rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
    assert rows[theirs]["added_by_user_id"] == w.b.user_id
    detail = {q["id"]: q for q in detail_questions(dapi, w)}
    assert detail[theirs]["added_by_nickname"] == w.b.nickname


def test_the_preview_has_no_new_key(c: Contrib, dapi: DeleteApi, w: CW) -> None:
    c.add(w.a, w.code, "미리 보기에 세지 않는 질문")
    body = dapi.preview_ok(w.a)
    assert set(body) == PREVIEW_KEYS


async def test_deleting_while_someone_answers_a_contributed_question_never_503(
    c: Contrib, dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    seen: set[str] = set()
    for i in range(ROUNDS):
        clock.set(AUTH_T0 + i * timedelta(minutes=10))
        w = make_cw(dapi)
        q = c.add(w.a, w.code, f"삭제와 답 경쟁 {i}")
        code = dapi.delete_code(w.a)
        answer = partial(dapi.post_answer, w.b.token, w.code, {"question_id": q, "body": "답"})
        delete = partial(dapi.delete_account, w.a.token, {"code": code})
        calls: list[Callable[[], httpx.Response]] = [answer, delete] if i % 2 else [delete, answer]
        rs = run_concurrently(calls)
        ar, dr = (rs[0], rs[1]) if i % 2 else (rs[1], rs[0])
        assert dr.status_code == 204, (dr.status_code, dr.text)
        assert 503 not in (ar.status_code, dr.status_code)
        rows = {r["id"]: r for r in await question_rows(auth_db, w.id)}
        if ar.status_code == 201:
            assert q in rows and rows[q]["added_by_user_id"] is None
            seen.add("answer-first")
        else:
            assert_error(ar, 400, "invalid_question")
            assert q not in rows
            seen.add("delete-first")
    assert seen


# ---------------------------------------------------------------- 성능


async def _contributed_in_seasons(
    dapi: DeleteApi, auth_db: Any, who: Any, owner: Any, seasons: int, per_season: int
) -> list[str]:
    """시즌 `seasons`개(주인 `owner`)마다 `who`가 보탠 질문 `per_season`개를 SQL로 넣는다.
    홀수 번째(0부터) 보탠 질문에만 다른 계정의 답 하나를 단다. 그래서 1개인 계정의 질문은 답이
    없다. 질문 id 목록을 돌려준다."""
    at = datetime(2031, 1, 1, tzinfo=UTC)
    qids: list[str] = []
    for _ in range(seasons):
        season = dapi.new_season(
            owner, [{"text": "주인 질문", "zone": "present"}], reveal_at=dapi.clock() + 10 * DAY
        )
        rows = [
            {
                "id": uuid.uuid4(),
                "s": uuid.UUID(season["id"]),
                "t": f"보탠 질문 {uuid.uuid4().hex[:8]}",
                "p": 2 + k,
                "u": uuid.UUID(who.user_id),
            }
            for k in range(per_season)
        ]
        async with auth_db.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO questions (id, season_id, text, position, answer_phase, zone, "
                    "state, added_by_user_id) "
                    "VALUES (:id, :s, :t, :p, 'before_reveal', 'future', 'visible', :u)"
                ),
                rows,
            )
        qids += [str(r["id"]) for r in rows]
    await insert_answers(
        auth_db, [{"question_id": q, "created_at": at} for i, q in enumerate(qids) if i % 2 == 1]
    )
    return qids


def _delete_counted(dapi: DeleteApi, who: Any) -> list[str]:
    code = dapi.delete_code(who)
    with count_queries() as captured:
        r = dapi.delete_account(who.token, {"code": code})
    assert r.status_code == 204, r.text
    return [" ".join(x.statement.split())[:160] for x in captured]


async def test_account_delete_query_count_does_not_grow_with_contributed_questions(
    dapi: DeleteApi, auth_db: Any
) -> None:
    # 시즌 만들기는 계정마다 하루 20개라 주인을 나눈다.
    nothing = dapi.person("삭제셈없음")
    small = dapi.person("삭제셈작음")
    large = dapi.person("삭제셈큼")
    one_owner = dapi.person("삭제셈주인하나")
    await _contributed_in_seasons(dapi, auth_db, small, one_owner, seasons=1, per_season=1)
    big_owner = dapi.person("삭제셈주인스물")
    big = await _contributed_in_seasons(dapi, auth_db, large, big_owner, seasons=20, per_season=2)
    assert len(big) == 40
    n_nothing = _delete_counted(dapi, nothing)
    n_small = _delete_counted(dapi, small)
    n_large = _delete_counted(dapi, large)
    shown = "\n".join(["-- 보탠 질문 0개:", *n_nothing, "-- 1개:", *n_small, "-- 40개:", *n_large])
    # 늘지 않는다(1개와 40개가 같다).
    assert len(n_small) == len(n_large), shown
    # 이 단계는 5문장 이하다. 보탠 질문이 없는 계정은 이 단계의 문장을 건너뛰어도 된다
    # (7727e4f3). 그래서 0개 계정과의 차이가 이 단계 문장 수의 아래 한계다.
    assert 0 <= len(n_large) - len(n_nothing) <= 5, shown
    async with auth_db.connect() as conn:
        left = (
            await conn.execute(
                text("SELECT count(*) FROM questions WHERE id = ANY(:ids)"),
                {"ids": [uuid.UUID(q) for q in big]},
            )
        ).scalar_one()
    assert left == 20, "답이 달린 보탠 질문 20개만 남는다"
