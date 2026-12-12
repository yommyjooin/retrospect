"""계약: `docs/architecture/contracts/cleanup-job.md` (#284) "용어"·"경계"·멱등·`batch_size`.

성질(무작위 세션·인증번호 배치와 `batch_size`마다):
- 지운 행 = `expires_at <= now - 1일`인 세션과 `issued_at <= now - 2일`인 인증번호, 정확히 그것.
  결과 개수도 그 수다. `batch_size`와 상관없다.
- 남는 행의 모든 열은 그대로다.
- 같은 시계로 다시 돌리면 `(0, 0)`이고 아무것도 바뀌지 않는다.

예시마다 `public` 표를 비우고 새로 넣는다.
"""

from __future__ import annotations

import asyncio
from datetime import timedelta
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import truncate_public_tables
from tests.acceptance.support_cleanup import (
    CLEAN_T0,
    DAY,
    US,
    CleanupWorld,
    otp_rows,
    run_cleanup_blocking,
    session_rows,
)
from tests.acceptance.support_reveal import seed_user

DAY_US = 86_400 * 1_000_000

# 기준(세션은 now - 1일, 인증번호는 now - 2일)에서 떨어진 마이크로초. 경계(-1, 0, 1)와
# now 근처(+1일 ± 1µs), 먼 값이 자주 나오게 한다.
OFFSETS = st.one_of(
    st.sampled_from([-1, 0, 1, -2, 2, DAY_US - 1, DAY_US, DAY_US + 1]),
    st.integers(-50, 50),
    st.integers(-(10**12), 10**12),
)

OTP_SHAPES = st.tuples(
    OFFSETS,
    st.sampled_from(["login", "account_delete"]),
    st.booleans(),
    st.integers(0, 5),
)


def test_exactly_the_rows_past_the_retention_boundary_are_deleted_for_any_batch_size(
    auth_db: Any, migrated: str
) -> None:
    url = migrated

    @given(
        sessions=st.lists(OFFSETS, max_size=10),
        otps=st.lists(OTP_SHAPES, max_size=10),
        batch_size=st.integers(1, 4),
        now_shift=st.integers(0, 10**6),
    )
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        sessions: list[int],
        otps: list[tuple[int, str, bool, int]],
        batch_size: int,
        now_shift: int,
    ) -> None:
        now = CLEAN_T0 + now_shift * US

        async def seed() -> tuple[CleanupWorld, Any]:
            from app.db.session import create_engine

            eng = create_engine(url)
            try:
                await truncate_public_tables(eng)
                users = [await seed_user(eng) for _ in range(2)]
                w = CleanupWorld()
                for i, off in enumerate(sessions):
                    await w.add_session(eng, users[i % 2], now - DAY + off * US)
                for off, purpose, used, wrong in otps:
                    at = now - 2 * DAY + off * US
                    await w.add_otp(
                        eng,
                        at,
                        purpose=purpose,
                        used_at=at + timedelta(seconds=30) if used else None,
                        wrong_attempts=wrong,
                    )
                return w, (await session_rows(eng), await otp_rows(eng))
            finally:
                await eng.dispose()

        async def read() -> Any:
            from app.db.session import create_engine

            eng = create_engine(url)
            try:
                return await session_rows(eng), await otp_rows(eng)
            finally:
                await eng.dispose()

        w, (s_before, o_before) = asyncio.run(seed())
        due_s, due_o = w.due_sessions(now), w.due_otps(now)
        result = run_cleanup_blocking(url, lambda: now, batch_size=batch_size)
        assert (result.sessions_deleted, result.otps_deleted) == (len(due_s), len(due_o))
        s_after, o_after = asyncio.run(read())
        assert s_after == {k: v for k, v in s_before.items() if k not in due_s}
        assert o_after == {k: v for k, v in o_before.items() if k not in due_o}
        again = run_cleanup_blocking(url, lambda: now, batch_size=batch_size)
        assert (again.sessions_deleted, again.otps_deleted) == (0, 0)
        assert asyncio.run(read()) == (s_after, o_after)

    check()
