"""계약: `docs/architecture/contracts/answers.md` "`PATCH` 검사 순서 표 (#353)" 성질 기반 테스트.
⑤b는 #426(Q-426a 12-15 대표)이 바꾼 판이다: 닫힌 시즌에서 `body` 키가 있으면 언제나 거절.

무작위 요청 키 조합, 그 답의 질문 상태(보이는·보관한·지운 질문), 닫힌 시즌인지, 그 답의 지금
`is_private`, 지운 시즌인지, 혼자 시즌인지, 같은 계정의 다른 보이는 답이 있는지, 시각(공개 전·공개
시각·공개 후·지난 시즌 전환 시각 앞뒤 #293. 12-15 #420: 마지막 보이는 답 판정은 시각과 상관없다)에서
항상 참인 것:

- 응답 코드는 표(⑤ → ⑤a → ⑤a-2 → ⑤b → ⑥ → ⑦ → `200`)로 정한 값과 같다.
- `409`면 그 답 행(`body`, `is_private`)과 같은 계정의 다른 답 행이 그대로다.
- `200`이면 응답과 행이 요청대로 바뀐다.
  `body`는 앞뒤 공백 제거, `is_private`는 보낸 값이고 없으면 그대로다.

질문 상태, `closed_at`, `deleted_at`, `visibility`, `is_private`, `body`는
계약에 있는 열을 SQL로 바꾼다.
그 상태를 만드는 엔드포인트의 규칙은 seasons 계약 테스트가 따로 본다.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import timedelta
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock
from tests.acceptance.support_answers import ONE_US, AnswerApi, assert_answer_item
from tests.acceptance.support_season_manage import make_mw

ORIG_T = "원래 대상 답"
ORIG_K = "원래 다른 답"
NEW = "고친 글"

PAYLOADS: list[dict[str, Any]] = [
    {"body": f"  {NEW}  "},
    {"is_private": True},
    {"is_private": False},
    {"body": f"  {NEW}  ", "is_private": True},
    {"body": f"  {NEW}  ", "is_private": False},
]


def run_many(url: str, statements: list[tuple[str, dict[str, Any]]]) -> None:
    """여러 SQL 문장을 한 트랜잭션으로 실행한다(동기 테스트의 hypothesis 예시 안에서만)."""
    from sqlalchemy import text

    # isort: split
    from app.db.session import create_engine

    async def go() -> None:
        eng = create_engine(url)
        try:
            async with eng.begin() as conn:
                for sql, params in statements:
                    await conn.execute(text(sql), params)
        finally:
            await eng.dispose()

    asyncio.run(go())


def fetch_answers(url: str, ids: list[str]) -> dict[str, tuple[str, bool]]:
    from sqlalchemy import text

    # isort: split
    from app.db.session import create_engine

    async def go() -> dict[str, tuple[str, bool]]:
        eng = create_engine(url)
        try:
            async with eng.connect() as conn:
                rows = await conn.execute(
                    text("SELECT id, body, is_private FROM answers WHERE id = ANY(:ids)"),
                    {"ids": [uuid.UUID(i) for i in ids]},
                )
                return {str(r[0]): (r[1], r[2]) for r in rows}
        finally:
            await eng.dispose()

    return asyncio.run(go())


def expected(
    payload: dict[str, Any],
    *,
    q_state: str,
    closed: bool,
    current_private: bool,
    season_deleted: bool,
    solo: bool,
    other_shown: bool,
    past: bool,
) -> str | None:
    """표의 응답 코드. `None`이면 `200`."""
    has_body = "body" in payload
    req = payload.get("is_private")
    if season_deleted:
        return "season_deleted"
    if q_state == "deleted":
        return "question_deleted"
    if q_state == "archived" and (has_body or req is False):
        return "question_archived"
    # #293 ⑤a-2: 지난 시즌에서는 `body` 키가 있으면 닫힌 시즌인지와 상관없이 거절.
    if past and has_body:
        return "season_past"
    # #426(Q-426a 12-15): 닫힌 시즌에서는 `body` 키가 있으면 지금 `is_private`와 상관없이 거절.
    if closed and (req is False or has_body):
        return "season_closed"
    if req is not None and solo and req != current_private:
        return "solo_season"
    answer_is_visible = q_state == "visible" and not current_private
    # 12-15 #420: 공개 여부와 상관없다(`revealed`는 이 판정에 들지 않는다).
    if req is True and answer_is_visible and not solo and not other_shown:
        return "last_visible_answer"
    return None


def test_patch_response_always_follows_the_check_order_table_and_409_changes_nothing(
    aapi: AnswerApi, clock: FakeClock, database_url: str
) -> None:
    w = make_mw(aapi, ["질문 가", "질문 나", "질문 다"])
    a = aapi.person(f"에이{uuid.uuid4().hex[:8]}")
    k = aapi.answer(a, w.code, w.q(0), ORIG_K)["id"]  # 다른 답, 질문 가는 늘 보이는 질문
    t = aapi.answer(a, w.code, w.q(1), ORIG_T)["id"]  # 대상
    target_q = uuid.UUID(w.q(1))
    sid = uuid.UUID(w.id)
    reveal = w.reveal_at
    past_at = w.past_at
    whens = [
        AUTH_T0 + timedelta(hours=1),
        reveal - ONE_US,
        reveal,
        reveal + timedelta(days=3),
        past_at - ONE_US,
        past_at,
        past_at + timedelta(days=3),
    ]

    @given(
        payload=st.sampled_from(PAYLOADS),
        q_state=st.sampled_from(["visible", "archived", "deleted"]),
        closed=st.booleans(),
        current_private=st.booleans(),
        season_deleted=st.booleans(),
        solo=st.booleans(),
        other_shown=st.booleans(),
        when=st.sampled_from(whens),
    )
    @settings(
        max_examples=200,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        payload: dict[str, Any],
        q_state: str,
        closed: bool,
        current_private: bool,
        season_deleted: bool,
        solo: bool,
        other_shown: bool,
        when: Any,
    ) -> None:
        run_many(
            database_url,
            [
                (
                    "UPDATE answers SET body = :b, is_private = :p WHERE id = :id",
                    {"b": ORIG_T, "p": current_private, "id": uuid.UUID(t)},
                ),
                (
                    "UPDATE answers SET body = :b, is_private = :p WHERE id = :id",
                    {"b": ORIG_K, "p": not other_shown, "id": uuid.UUID(k)},
                ),
                ("UPDATE questions SET state = :s WHERE id = :id", {"s": q_state, "id": target_q}),
                (
                    "UPDATE seasons SET closed_at = :c, deleted_at = :d, visibility = :v "
                    "WHERE id = :id",
                    {
                        "c": AUTH_T0 if closed else None,
                        "d": AUTH_T0 if season_deleted else None,
                        "v": "private" if solo else "link",
                        "id": sid,
                    },
                ),
            ],
        )
        clock.set(when)
        code = expected(
            payload,
            q_state=q_state,
            closed=closed,
            current_private=current_private,
            season_deleted=season_deleted,
            solo=solo,
            other_shown=other_shown,
            past=when >= past_at,
        )
        r = aapi.patch_answer(a.token, t, payload)
        rows = fetch_answers(database_url, [t, k])
        assert rows[k] == (ORIG_K, not other_shown)
        if code is not None:
            assert r.status_code == 409, (code, r.status_code, r.text)
            assert r.json() == {"error": code}, (code, r.text)
            assert rows[t] == (ORIG_T, current_private)
            return
        assert r.status_code == 200, (r.status_code, r.text)
        item = assert_answer_item(r.json()["answer"])
        want = (
            NEW if "body" in payload else ORIG_T,
            payload.get("is_private", current_private),
        )
        assert (item["body"], item["is_private"]) == want
        assert rows[t] == want

    check()
