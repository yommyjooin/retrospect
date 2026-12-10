"""계약: `docs/architecture/contracts/answers.md` "`POST /me/icon-candidates`"(#76 2a).

- 요청 본문은 보지 않는다. `200 {"candidates": [Icon x 8]}`(안 쓰인 비교 키가 8개보다 적으면 남은
  것 모두, 0개면 빈 배열). 닉네임을 이미 지은 계정도 부를 수 있다. 8개의 `icon_key`는 서로 다르고,
  응답을 만들 때 어떤 계정의 `icon_key`와도 같지 않다. 서버는 후보를 잡아 두지 않는다.
  없음인 부위의 색 값도 범위 안이다.
- 요청 제한: 이 계정의 수락된 요청이 `(now - 60초, now]`에 이미 10번이거나
  `(now - 3600초, now]`에 이미 100번이면 `429 {"error": "too_many_requests"}` + `Retry-After`
  (가장 늦게 풀리는 제한까지 남은 초를 올림, 1 이상). 수락된 요청은 `200`으로 끝난 요청이고
  거절된 요청(`429`, `401`, `503`)은 세지 않는다. 계정 단위.
  시각은 `clock()`.
- 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 아이콘 값·`icon_key`·닉네임이 없다.
- 동시성: 같은 계정이 동시에 많이 요청해도 제한을 넘는 수락은 없다. 응답은 `200` 또는 `429`뿐.

"쓰인 키를 피하는지"는 쓰인 비교 키가 많은 DB에서 본다: 비교 키 전체(380,160)의 4분의 1을 쓰인
상태로 만든다. 쓰인 키를 보지 않는 구현의 후보 8개가 모두 안 쓰인 키일 확률은 0.75^8(약 10%)이고,
요청 5번(후보 40개)을 모두 통과할 확률은 0.75^40(약 0.001%)이다. 쓰인 키를 확인하는 구현에게 4분의
1은 무리가 없는 밀도다(후보를 넉넉히 뽑으면 된다).

안 쓰인 비교 키가 거의 없는 DB(#76 2a QA 반려 뒤): 비교 키 전체를 COPY로 채우고 몇 개만 남긴다
(한 테스트에 몇 초). 남은 것이 8개보다 적으면 정확히 그것 전부, 0개면 빈 배열이다. 남은 것이 8개
이상이지만 드물면(전체의 약 0.5%) 무작위로 몇 개 뽑아 보는 방식은 8개보다 적게 찾기 쉽다. 그래도
정확히 8개여야 한다.

쓰지 않은 것(e1d3912): `401`은 계정이 정해지지 않아 셀 대상이 없다. "센 뒤에 실패한 `503`"은 구현의
쿼리 순서를 알아야 만들 수 있어 쓰지 않는다.
"""

from __future__ import annotations

import random
import re
import uuid
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import FakeClock, run_concurrently
from tests.acceptance.support_answers import (
    AnswerApi,
    AnswerAppFactory,
    Captured,
    Person,
    assert_error,
    capture_app_sql,
    is_select,
    rerun_selects,
)
from tests.acceptance.support_icons import (
    ICON_COLUMNS,
    ICON_KEYS,
    all_icon_keys,
    assert_icon,
    icon_from_key,
    icon_key_is_generated,
    icon_key_of,
    icon_tuple,
)

pytestmark = pytest.mark.serial  # 38만 행 DB를 만든다. 병렬 CPU 경쟁에서 느려진다(#150, #235)

SEC = timedelta(seconds=1)
ONE_US = timedelta(microseconds=1)
DENSE_FRACTION = 4  # 비교 키 4개 중 1개를 쓰인 상태로
DENSE_REQUESTS = 5
KEY_PATTERN = re.compile(r"\d\.\d\.\d\.\d\.[\d-]\.\d\.[\d-]\.\d")
DENSE_NICK = re.compile(r"밀도[Qq]\d+[Zz]")


def candidates_ok(api: AnswerApi, p: Person) -> list[dict[str, int]]:
    r = api.icon_candidates(p.token)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"candidates"}, body
    candidates = body["candidates"]
    assert isinstance(candidates, list) and len(candidates) == 8, candidates
    for c in candidates:
        assert_icon(c)  # 키 9개, 정수, 범위 안(없음인 부위의 색 포함)
    keys = [icon_key_of(c) for c in candidates]
    assert len(set(keys)) == 8, f"후보의 비교 키가 겹친다: {keys}"
    return list(candidates)


def assert_too_many(r: httpx.Response, retry_after: int) -> None:
    assert_error(r, 429, "too_many_requests")
    assert r.headers.get("retry-after") == str(retry_after), (r.headers.get("retry-after"), r.text)


# ---------------------------------------------------------------- 쓰인 키가 많은 DB


async def fill_used_keys(engine: Any, keys: list[str], at: datetime) -> None:
    """`keys`마다 계정 하나(닉네임 `밀도Q{i}Z`, 그 비교 키의 아이콘)를 COPY로 넣는다(계약 밖)."""
    rng = random.Random(7602)  # noqa: S311 - 재현 가능한 테스트 데이터
    with_key = not icon_key_is_generated()  # 생성 열이면 DB가 계산한다
    columns = ["id", "nickname", "nickname_key", "created_at", *ICON_COLUMNS]
    if with_key:
        columns.append("icon_key")
    records = []
    for i, key in enumerate(keys):
        value = icon_from_key(key, scarf_color=rng.randrange(8), none_color=rng.randrange(8))
        nick = f"밀도Q{i}Z"
        record = (uuid.uuid4(), nick, nick.lower(), at, *icon_tuple(value))
        records.append((*record, key) if with_key else record)
    async with engine.connect() as conn:
        # 데이터 준비는 앱 요청이 아니다. 38만 행 COPY가 앱의 10초를 넘기므로 이 트랜잭션만 푼다.
        await conn.execute(text("SET LOCAL statement_timeout = 0"))
        raw = await conn.get_raw_connection()
        await raw.driver_connection.copy_records_to_table("users", records=records, columns=columns)
        await conn.commit()
    # 방금 넣은 행은 통계도 힌트 비트도 없어 첫 후보 쿼리가 부하에서 10초를 넘었다(#235).
    async with engine.connect() as conn:
        conn = await conn.execution_options(isolation_level="AUTOCOMMIT")
        await conn.execute(text("SET statement_timeout = 0"))
        try:
            await conn.execute(text("VACUUM (ANALYZE) users"))
        finally:  # 실패해도 제한 없는 연결이 풀로 돌아가지 않게 한다
            await conn.execute(text("RESET statement_timeout"))


@pytest.fixture
async def dense(aapi: AnswerApi, auth_db: Any) -> set[str]:
    """비교 키의 4분의 1이 쓰인 DB. 쓰인 비교 키 집합을 돌려준다."""
    every = list(all_icon_keys())
    assert len(every) == 380_160
    # 자동 아이콘(`outfit_color` 7) 구역은 비워 둔다: 이 테스트의 다른 계정이 쓴다.
    pool = [k for k in every if not k.endswith(".7")]
    used = random.Random(76).sample(  # noqa: S311
        pool, len(every) // DENSE_FRACTION
    )
    await fill_used_keys(auth_db, used, aapi.clock() - timedelta(days=1))
    return set(used)


async def used_keys_in_db(engine: Any) -> set[str]:
    from sqlalchemy import text

    async with engine.connect() as conn:
        rows = await conn.execute(text("SELECT icon_key FROM users WHERE icon_key IS NOT NULL"))
        return {r[0] for r in rows}


async def test_every_candidate_is_an_unused_comparison_key_even_when_a_quarter_are_used(
    aapi: AnswerApi, auth_db: Any, dense: set[str], clock: FakeClock
) -> None:
    me = aapi.person()
    named = aapi.person("이미있음")  # 손으로 고른 적 없는 다른 계정의 아이콘도 쓰인 키다
    used = await used_keys_in_db(auth_db)
    assert used == dense | {icon_key_of(named.icon or {})}
    seen: set[str] = set()
    for _ in range(DENSE_REQUESTS):
        for c in candidates_ok(aapi, me):
            key = icon_key_of(c)
            assert key not in used, f"이미 쓰인 비교 키가 후보로 왔다: {key}"
            seen.add(key)
        clock.advance(SEC)
    assert len(seen) >= 8


async def test_candidate_selects_return_no_other_accounts_icon_key_values_or_nickname(
    aapi: AnswerApi, auth_db: Any, dense: set[str], clock: FakeClock
) -> None:
    # 계약: 안 쓰였는지는 후보의 비교 키를 조건으로 넣어 확인한다. 쓰인 키를 읽어 오는 SELECT는
    # 결과 행에 다른 계정의 `icon_key`가 실린다. 밀도가 높아 뽑아 본 키 중 쓰인 것이 늘 있다.
    me = aapi.person()
    used_tuples: set[tuple[int, ...]] = set()
    async with auth_db.connect() as conn:
        from sqlalchemy import text

        cols = ", ".join(ICON_COLUMNS)
        for row in await conn.execute(
            text(f"SELECT {cols} FROM users WHERE icon_key IS NOT NULL")  # noqa: S608
        ):
            used_tuples.add(tuple(row))
    for _ in range(DENSE_REQUESTS):
        with capture_app_sql() as captured:
            r = aapi.icon_candidates(me.token)
        assert r.status_code == 200, r.text
        selects: list[Captured] = [c for c in captured if is_select(c.statement)]
        rows = await rerun_selects(auth_db, selects)
        leaked_keys, leaked_nicks, leaked_values = scan_dense(rows, dense, used_tuples)
        statements = [c.statement for c in selects]
        assert leaked_keys == set(), f"SELECT 결과 행에 쓰인 icon_key: {sorted(leaked_keys)[:5]}"
        assert leaked_nicks == set(), f"SELECT 결과 행에 닉네임: {sorted(leaked_nicks)[:5]}"
        assert leaked_values == set(), f"SELECT 결과 행에 아이콘 값: {statements}"
        assert not DENSE_NICK.search(r.text)
        clock.advance(SEC)


# ---------------------------------------------------------------- 안 쓰인 키가 거의 없는 DB


SPARSE_LEFT = 2000  # 8개 이상이지만 전체의 약 0.5%
SPARSE_REQUESTS = 5


def candidate_keys(api: AnswerApi, p: Person) -> list[str]:
    """`200 {"candidates": [...]}`의 비교 키들(개수는 보지 않는다). 모두 유효하고 서로 다르다."""
    r = api.icon_candidates(p.token)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"candidates"}, body
    assert isinstance(body["candidates"], list), body
    keys = [icon_key_of(assert_icon(c)) for c in body["candidates"]]
    assert len(set(keys)) == len(keys), f"후보의 비교 키가 겹친다: {keys}"
    return keys


async def leave_only(aapi: AnswerApi, engine: Any, left: set[str]) -> None:
    """`left`를 뺀 모든 비교 키를 다른 계정들이 쓰는 상태로 만든다."""
    used = [k for k in all_icon_keys() if k not in left]
    await fill_used_keys(engine, used, aapi.clock() - timedelta(days=1))
    assert len(await used_keys_in_db(engine)) == 380_160 - len(left)


@pytest.mark.parametrize("left_count", [1, 7, 8], ids=["left-1", "left-7", "left-8"])
async def test_when_8_or_fewer_keys_are_unused_the_candidates_are_exactly_all_of_them(
    aapi: AnswerApi, auth_db: Any, left_count: int
) -> None:
    me = aapi.person()  # 아이콘이 없는 계정
    left = set(random.Random(7607 + left_count).sample(list(all_icon_keys()), left_count))  # noqa: S311
    await leave_only(aapi, auth_db, left)
    keys = candidate_keys(aapi, me)
    assert set(keys) == left, f"남은 {sorted(left)} 대신 {sorted(keys)}"


async def test_when_no_key_is_unused_the_candidates_are_an_empty_list(
    aapi: AnswerApi, auth_db: Any
) -> None:
    me = aapi.person()
    await leave_only(aapi, auth_db, set())
    r = aapi.icon_candidates(me.token)
    assert r.status_code == 200, r.text
    assert r.json() == {"candidates": []}


async def test_when_unused_keys_are_rare_but_at_least_8_the_candidates_are_8_unused_keys(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    me = aapi.person()
    left = set(random.Random(7620).sample(list(all_icon_keys()), SPARSE_LEFT))  # noqa: S311
    await leave_only(aapi, auth_db, left)
    for i in range(SPARSE_REQUESTS):
        keys = candidate_keys(aapi, me)
        assert len(keys) == 8, (i, keys)
        assert set(keys) <= left, f"쓰인 비교 키가 후보로 왔다: {sorted(set(keys) - left)}"
        clock.advance(SEC)


def scan_dense(
    rows: list[list[Any]], used: set[str], used_tuples: set[tuple[int, ...]]
) -> tuple[set[str], set[str], set[tuple[int, ...]]]:
    """결과 행에서 쓰인 비교 키(문자열 안 어디든), 밀도 계정 닉네임, 9개 값이 이어진 칸을 찾는다."""
    keys: set[str] = set()
    nicks: set[str] = set()
    values: set[tuple[int, ...]] = set()
    for row in rows:
        ints: list[int] = []
        for cell in row:
            for s in _strings(cell):
                keys |= {k for k in KEY_PATTERN.findall(s) if k in used}
                nicks |= set(DENSE_NICK.findall(s))  # nickname과 nickname_key(소문자)
            if isinstance(cell, int) and not isinstance(cell, bool):
                ints.append(cell)
        for i in range(len(ints) - len(ICON_KEYS) + 1):
            window = tuple(ints[i : i + len(ICON_KEYS)])
            if window in used_tuples:
                values.add(window)
    return keys, nicks, values


def _strings(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value]
    if isinstance(value, bytes | bytearray | memoryview):
        return [bytes(value).decode("utf-8", errors="replace")]
    if isinstance(value, list | tuple):
        return [s for v in value for s in _strings(v)]
    if hasattr(value, "values") and callable(value.values):
        return [s for v in value.values() for s in _strings(v)]
    return [str(value)]


# ---------------------------------------------------------------- 모양과 잡아 두지 않음


def test_candidates_ignore_the_body_and_are_not_reserved_for_the_requester(
    aapi: AnswerApi,
) -> None:
    me = aapi.person()
    other = aapi.person()
    r = aapi.client.post(
        "/me/icon-candidates",
        content=b"{not json",
        headers={"Authorization": f"Bearer {me.token}", "Content-Type": "application/json"},
    )
    assert r.status_code == 200, r.text
    candidates = r.json()["candidates"]
    assert len(candidates) == 8
    # 받은 사람이 아닌 다른 계정이 그 후보로 먼저 지을 수 있다(서버는 후보를 잡아 두지 않는다).
    taken = aapi.post_profile(other.token, {"nickname": "가로챔", "icon": candidates[0]})
    assert taken.status_code == 201, taken.text
    mine = aapi.post_profile(me.token, {"nickname": "받은이", "icon": candidates[0]})
    assert_error(mine, 409, "icon_taken")
    ok = aapi.post_profile(me.token, {"nickname": "받은이", "icon": candidates[1]})
    assert ok.status_code == 201, ok.text
    # 이제 쓰인 두 키는 다음 후보로 오지 않는다.
    used = {icon_key_of(candidates[0]), icon_key_of(candidates[1])}
    fresh = aapi.person()
    assert not used & {icon_key_of(c) for c in candidates_ok(aapi, fresh)}


def test_an_account_that_already_has_a_nickname_and_icon_can_ask_for_candidates(
    aapi: AnswerApi,
) -> None:
    # 계약(e1d3912): 닉네임을 이미 지은 계정도 부를 수 있다.
    named = aapi.person("지은계정")
    candidates_ok(aapi, named)


# ---------------------------------------------------------------- 요청 제한


def test_the_eleventh_request_in_60_seconds_is_429_until_exactly_60_seconds_later(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    me = aapi.person()
    other = aapi.person()
    t0 = clock()
    for _ in range(10):
        candidates_ok(aapi, me)
    assert_too_many(aapi.icon_candidates(me.token), 60)
    candidates_ok(aapi, other)  # 계정 단위: 다른 계정은 영향이 없다
    clock.set(t0 + timedelta(seconds=30.7))
    assert_too_many(aapi.icon_candidates(me.token), 30)  # 남은 29.3초를 올림
    clock.set(t0 + 60 * SEC - ONE_US)
    assert_too_many(aapi.icon_candidates(me.token), 1)  # 남은 1µs도 1초
    clock.set(t0 + 60 * SEC)  # 창은 (now - 60초, now]: t0의 요청은 빠진다
    candidates_ok(aapi, me)


def test_the_101st_request_in_an_hour_is_429_with_retry_after_of_the_later_limit(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    me = aapi.person()
    t0 = clock()
    for minute in range(10):  # 분마다 10번: 1분 제한에는 걸리지 않고 1시간에 100번
        clock.set(t0 + minute * 60 * SEC)
        for _ in range(10):
            candidates_ok(aapi, me)
    # t0+540초: 1분 제한(t0+600초에 풀림)과 1시간 제한(t0+3600초에 풀림)이 함께 걸린다.
    assert_too_many(aapi.icon_candidates(me.token), 3060)
    clock.set(t0 + 600 * SEC)  # 1분 제한은 풀렸고 1시간 제한만 남는다
    assert_too_many(aapi.icon_candidates(me.token), 3000)
    clock.set(t0 + 3600 * SEC - ONE_US)
    assert_too_many(aapi.icon_candidates(me.token), 1)
    clock.set(t0 + 3600 * SEC)  # t0의 10번이 빠져 90번
    candidates_ok(aapi, me)


def test_rejected_candidate_requests_are_not_counted(aapi: AnswerApi, clock: FakeClock) -> None:
    me = aapi.person()
    t0 = clock()
    for _ in range(10):
        candidates_ok(aapi, me)
    clock.set(t0 + 30 * SEC)
    for _ in range(10):
        assert_too_many(aapi.icon_candidates(me.token), 30)
    # 거절된 10번을 셌다면 (t0, t0+60초]에 10번이 있어 429다.
    clock.set(t0 + 60 * SEC)
    for _ in range(10):
        candidates_ok(aapi, me)
    assert_too_many(aapi.icon_candidates(me.token), 60)


APPS = 4
BURST = 30
ROUNDS = 3


def test_concurrent_candidate_requests_never_accept_more_than_the_limit(
    answer_app_factory: AnswerAppFactory, clock: FakeClock
) -> None:
    apps = [answer_app_factory() for _ in range(APPS)]  # 앱마다 이벤트 루프가 따로 돈다
    me = apps[0].person()
    for rnd in range(ROUNDS):
        results = run_concurrently(
            [partial(apps[i % APPS].icon_candidates, me.token) for i in range(BURST)]
        )
        statuses = [r.status_code for r in results]
        assert set(statuses) <= {200, 429}, [(r.status_code, r.text) for r in results]
        assert statuses.count(200) <= 10, (rnd, statuses)
        for r in results:
            if r.status_code == 429:
                assert r.json() == {"error": "too_many_requests"}
        # 이 분에 남은 수락이 있으면 받아지고, 10번을 채웠으면 429다(넘는 수락은 없다).
        follow = [apps[0].icon_candidates(me.token) for _ in range(10 - statuses.count(200) + 1)]
        assert [f.status_code for f in follow[:-1]] == [200] * (len(follow) - 1), (rnd, statuses)
        assert follow[-1].status_code == 429, (rnd, statuses)
        clock.advance(61 * SEC)
