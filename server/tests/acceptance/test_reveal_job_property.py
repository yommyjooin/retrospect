"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "용어"·"데이터"·멱등.

성질(무작위 답 배치마다):
- 고정된 명단 = 그 시즌에 `created_at < reveal_at`인 보이는 답(`is_private = false`, 보이는 질문)이
  있는 계정, `first_answered_at`은 그런 답의 가장 이른 `created_at`(12-15 #420: 나만 보는 답과
  보관·지운 질문의 답은 보지 않는다). `batch_size`와 상관없다.
- `seasons_fixed`는 새로 공개 시각이 지난 시즌 수, `roster_rows`는 넣은 행 수.
- 같은 시계로 다시 돌리면 `(0, 0)`이고 아무것도 바뀌지 않는다.

배치는 DB에 직접 넣는다. 예시마다 새 시즌을 쓰고 그 시즌만 본다(앞 예시의 시즌은 이미 고정됐다).
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import timedelta
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_reveal import (
    JOB_T0,
    US,
    RevealWorld,
    fixed_at,
    roster,
    run_reveal_blocking,
    seed_answer,
    seed_season,
    seed_user,
)
from tests.acceptance.support_visible import set_question_state

# 공개 시각 기준 마이크로초. 경계(-1, 0)가 자주 나오게 한다.
OFFSETS = st.one_of(
    st.sampled_from([-1, 0, 1, -2]), st.integers(-(10**10), 10**10), st.integers(-50, 50)
)


@st.composite
def plans(draw: st.DrawFn) -> list[tuple[int, int, int, bool]]:
    """(계정 번호 0-4, 질문 0-2, 공개 시각 기준 µs, 나만 보는 답인가). 공개 뒤 질문(2)의 답은 공개
    시각 이후."""
    raw = draw(
        st.lists(
            st.tuples(st.integers(0, 4), st.integers(0, 2), OFFSETS, st.booleans()),
            min_size=0,
            max_size=12,
        )
    )
    seen: set[tuple[int, int]] = set()
    out: list[tuple[int, int, int, bool]] = []
    for who, q, off, private in raw:
        if (who, q) in seen:  # 계정은 질문 하나에 답 하나
            continue
        seen.add((who, q))
        out.append((who, q, abs(off) if q == 2 else off, private))
    return out


QUESTION_STATES = st.sampled_from(["visible", "archived", "deleted"])


def test_roster_is_exactly_the_accounts_with_a_visible_answer_before_reveal_at(
    auth_db: Any, migrated: str
) -> None:
    url = migrated
    counter = iter(range(10**6))

    @given(
        plan=plans(),
        seasons=st.integers(1, 3),
        batch_size=st.integers(1, 4),
        q2_state=QUESTION_STATES,
    )
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        plan: list[tuple[int, int, int, bool]], seasons: int, batch_size: int, q2_state: str
    ) -> None:
        n = next(counter)
        now = JOB_T0 + n * timedelta(days=1)

        async def seed() -> tuple[RevealWorld, list[uuid.UUID]]:
            from app.db.session import create_engine

            eng = create_engine(url)
            try:
                users = [await seed_user(eng) for _ in range(5)]
                w = RevealWorld()
                for k in range(seasons):
                    s = w.add_season(
                        await seed_season(
                            eng, reveal_at=now - k * US, owner=users[k] if k else None
                        )
                    )
                    qs = (s.q_before, s.q_before2, s.q_after)
                    for who, q, off, private in plan:
                        at = s.reveal_at + off * US
                        await seed_answer(eng, qs[q], users[who], at, is_private=private)
                        hidden_question = q == 1 and q2_state != "visible"
                        w.add_answer(
                            s.id, users[who], at, visible=not private and not hidden_question
                        )
                    if q2_state != "visible":
                        await set_question_state(eng, str(s.q_before2), q2_state)
                return w, users
            finally:
                await eng.dispose()

        async def read() -> tuple[set[Any], dict[uuid.UUID, Any]]:
            from app.db.session import create_engine

            eng = create_engine(url)
            try:
                return await roster(eng), await fixed_at(eng)
            finally:
                await eng.dispose()

        w, _ = asyncio.run(seed())
        mine = set(w.seasons)
        expected = w.expected(mine)
        result = run_reveal_blocking(url, lambda: now, batch_size=batch_size)
        assert (result.seasons_fixed, result.roster_rows) == (seasons, len(expected))
        rows, fixed = asyncio.run(read())
        assert {r for r in rows if r[0] in mine} == expected
        assert all(fixed[sid] == now for sid in mine)
        again = run_reveal_blocking(url, lambda: now, batch_size=batch_size)
        assert (again.seasons_fixed, again.roster_rows) == (0, 0)
        assert asyncio.run(read()) == (rows, fixed)

    check()
