"""계약: `docs/architecture/contracts/answers.md` "`POST /me/icon-candidates`"(#487 보탬),
"`PUT /me/icon`" 경계.

> 8개의 `icon_key`는 서로 다르고, 응답을 만들 때 어떤 계정의 `icon_key`와도 같지 않고,
> 어떤 계정(보는 계정 포함)의 잡아 둔 아이콘과도 같지 않다(#487).
> 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 아이콘 값·`icon_key`·닉네임, 다른 계정의
> `icon_holds` 행 값이 없다(안 쓰였는지는 후보의 비교 키를 조건으로 넣어 확인한다).
> `POST /me/icon-candidates`는 `t + 30일 - 1마이크로초`까지 K를 후보로 주지 않는다.

후보 공간을 줄이는 방법은 `test_icon_candidates.py`와 같다: 비교 키의 4분의 1을 잡아 둔
상태로 만들면 잡아 둔 키를 보지 않는 구현의 후보 40개(요청 5번)가 모두 피할 확률은
0.75^40(약 0.001%)이다. 잡아 둔 행은 한 계정이 모두 가진다(`icon_holds.user_id`는 UNIQUE가
아니다). 남은 키가 몇 개뿐인 DB는 비교 키 전체를 다른 계정의 지금 아이콘으로 COPY해서 만든다.
"""

from __future__ import annotations

import random
import re
import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import (
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    rerun_selects,
)
from tests.acceptance.support_icon_change import (
    DAYS_30,
    IconTimeline,
    change_ok,
    insert_icon_holds,
)
from tests.acceptance.support_icons import (
    ICON_COLUMNS,
    all_icon_keys,
    assert_icon,
    icon_from_key,
    icon_key_is_generated,
    icon_key_of,
    icon_tuple,
)

pytestmark = pytest.mark.serial  # 수십만 행을 COPY한다(#150, #235)

SEC = timedelta(seconds=1)
ONE_US = timedelta(microseconds=1)
REQUESTS = 5
KEY_PATTERN = re.compile(r"\d\.\d\.\d\.\d\.[\d-]\.\d\.[\d-]\.\d")


def candidate_keys(api: AnswerApi, p: Person) -> list[str]:
    r = api.icon_candidates(p.token)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"candidates"}, body
    keys = [icon_key_of(assert_icon(c)) for c in body["candidates"]]
    assert len(set(keys)) == len(keys), keys
    return keys


async def _vacuum(engine: Any, table: str) -> None:
    async with engine.connect() as conn:
        conn = await conn.execution_options(isolation_level="AUTOCOMMIT")
        await conn.execute(text("SET statement_timeout = 0"))
        try:
            await conn.execute(text(f"VACUUM (ANALYZE) {table}"))
        finally:
            await conn.execute(text("RESET statement_timeout"))


async def copy_holds(engine: Any, user_id: str, keys: list[str], release_at: datetime) -> None:
    """`user_id`가 `keys`를 `release_at`까지 잡아 둔 행을 COPY로 넣는다(계약 밖)."""
    uid = uuid.UUID(user_id)
    records = [(k, uid, release_at) for k in keys]
    async with engine.connect() as conn:
        await conn.execute(text("SET LOCAL statement_timeout = 0"))
        raw = await conn.get_raw_connection()
        await raw.driver_connection.copy_records_to_table(
            "icon_holds", records=records, columns=["icon_key", "user_id", "release_at"]
        )
        await conn.commit()
    await _vacuum(engine, "icon_holds")


async def copy_users(engine: Any, keys: list[str], at: datetime) -> None:
    """`keys`마다 계정 하나(닉네임 `채움Q{i}Z`, 그 비교 키의 아이콘)를 COPY로 넣는다(계약 밖)."""
    rng = random.Random(48701)  # noqa: S311 - 재현 가능한 테스트 데이터
    with_key = not icon_key_is_generated()
    columns = ["id", "nickname", "nickname_key", "created_at", *ICON_COLUMNS]
    if with_key:
        columns.append("icon_key")
    records = []
    for i, key in enumerate(keys):
        value = icon_from_key(key, scarf_color=rng.randrange(8), none_color=rng.randrange(8))
        nick = f"채움Q{i}Z"
        record = (uuid.uuid4(), nick, nick.lower(), at, *icon_tuple(value))
        records.append((*record, key) if with_key else record)
    async with engine.connect() as conn:
        await conn.execute(text("SET LOCAL statement_timeout = 0"))
        raw = await conn.get_raw_connection()
        await raw.driver_connection.copy_records_to_table("users", records=records, columns=columns)
        await conn.commit()
    await _vacuum(engine, "users")


def dense_sample() -> list[str]:
    every = list(all_icon_keys())
    assert len(every) == 380_160
    pool = [k for k in every if not k.endswith(".7")]  # 자동 아이콘 구역은 비워 둔다
    return random.Random(487).sample(pool, len(every) // 4)  # noqa: S311


# ---------------------------------------------------------------- 잡아 둔 키가 많은 DB


@pytest.mark.parametrize("holder_kind", ["other", "self"])
async def test_candidates_never_offer_a_held_key_even_when_a_quarter_of_keys_are_held(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, holder_kind: str
) -> None:
    me = aapi.person("나는")
    other = aapi.person("남은")
    held = dense_sample()
    holder = me if holder_kind == "self" else other
    await copy_holds(auth_db, holder.user_id, held, clock() + timedelta(days=10))
    held_set = set(held)
    seen: set[str] = set()
    for _ in range(REQUESTS):
        keys = candidate_keys(aapi, me)
        assert len(keys) == 8, keys
        bad = set(keys) & held_set
        assert bad == set(), f"잡아 둔 비교 키가 후보로 왔다: {sorted(bad)}"
        seen |= set(keys)
        clock.advance(SEC)
    assert len(seen) >= 8


async def test_candidate_selects_return_no_other_accounts_icon_hold_rows(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    me = aapi.person("나는")
    holder = aapi.person("잡은")
    held = dense_sample()
    await copy_holds(auth_db, holder.user_id, held, clock() + timedelta(days=10))
    held_set = set(held)
    for _ in range(REQUESTS):
        with capture_app_sql() as captured:
            r = aapi.icon_candidates(me.token)
        assert r.status_code == 200, r.text
        selects: list[Captured] = [c for c in captured if is_select(c.statement)]
        rows = await rerun_selects(auth_db, selects)
        leaked: set[str] = set()
        for row in rows:
            for cell in row:
                if isinstance(cell, str):
                    leaked |= {k for k in KEY_PATTERN.findall(cell) if k in held_set}
                elif isinstance(cell, list | tuple):
                    leaked |= {k for k in cell if isinstance(k, str) and k in held_set}
        assert leaked == set(), (sorted(leaked)[:5], [c.statement for c in selects])
        assert holder.user_id not in r.text
        clock.advance(SEC)


# ---------------------------------------------------------------- 남은 키가 몇 개뿐인 DB


async def test_when_few_keys_are_free_candidates_are_exactly_the_unheld_and_released_ones(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    me = aapi.person("나는")
    other = aapi.person("남은")
    taken_by_people = {icon_key_of(me.icon or {}), icon_key_of(other.icon or {})}
    pool = [k for k in all_icon_keys() if k not in taken_by_people]
    left = random.Random(48702).sample(pool, 8)  # noqa: S311
    await copy_users(
        auth_db,
        [k for k in all_icon_keys() if k not in set(left) and k not in taken_by_people],
        clock() - timedelta(days=1),
    )
    now = clock()
    k_other_1us, k_mine, k_released_now, k_released_past = left[:4]
    await insert_icon_holds(auth_db, other.user_id, [k_other_1us], now + ONE_US)  # 아직 잡힘
    await insert_icon_holds(auth_db, me.user_id, [k_mine], now + timedelta(days=5))  # 내 것도 뺀다
    await insert_icon_holds(auth_db, other.user_id, [k_released_now], now)  # 지금 풀림
    await insert_icon_holds(auth_db, other.user_id, [k_released_past], now - SEC)
    expected = {k_released_now, k_released_past, *left[4:]}
    assert set(candidate_keys(aapi, me)) == expected
    clock.set(now + ONE_US)  # k_other_1us도 풀린다
    assert set(candidate_keys(aapi, me)) == expected | {k_other_1us}


async def test_a_left_key_comes_back_as_a_candidate_from_exactly_30_days_after_the_change(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    tl = IconTimeline(aapi, clock)
    f1, f2, f3 = random.Random(48703).sample(  # noqa: S311
        [k for k in all_icon_keys() if not k.endswith(".7")], 3
    )
    a = tl.person("에이", icon=icon_from_key(f1))
    b = tl.person()
    await copy_users(
        auth_db, [k for k in all_icon_keys() if k not in {f1, f2, f3}], clock() - timedelta(days=1)
    )
    assert set(candidate_keys(aapi, b)) == {f2, f3}
    t = clock()
    change_ok(aapi, a, icon_from_key(f2), changeable_after=False)  # A가 f1을 떠난다
    assert set(candidate_keys(aapi, b)) == {f3}
    tl.at(t + DAYS_30 - ONE_US, b)
    assert set(candidate_keys(aapi, b)) == {f3}
    tl.at(t + DAYS_30, b)
    assert set(candidate_keys(aapi, b)) == {f1, f3}
