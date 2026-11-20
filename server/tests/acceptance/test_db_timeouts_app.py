"""계약: `app.main` (#45, `server-foundation.md`).

- 앱은 lifespan에서 `DATABASE_URL`과 `DatabaseSettings()`를 읽어 `create_engine(url, settings)`로
  엔진을 만든다.
- 요청 처리 중 `lock_timeout`, `statement_timeout`, `pool_timeout`은 DB 오류다:
  `503 {"error": "unavailable"}`이고 그 트랜잭션은 아무것도 남기지 않는다.

잠금은 앱과 무관한 별도 연결에서 `LOCK TABLE ... IN ACCESS EXCLUSIVE MODE`로 쥔다.
쓰기 요청은 `POST /seasons`(시즌과 질문을 한 트랜잭션으로 저장, seasons 계약)를 쓴다.
"""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import SeasonApi, SeasonAppFactory, season_body
from tests.acceptance.support_db_settings import (
    DB_ENV,
    RANGES,
    LockHolder,
    clear_db_env,
    count_table_rows,
    table_name,
    wait_for_lock_waiter,
)

UNAVAILABLE = {"error": "unavailable"}


@pytest.fixture(autouse=True)
def no_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_db_env(monkeypatch)


def set_db_env(monkeypatch: pytest.MonkeyPatch, **values: int) -> None:
    for field, value in values.items():
        monkeypatch.setenv(DB_ENV[field], str(value))


def lock_seasons_sql() -> list[str]:
    return [f'LOCK TABLE "{table_name("Season")}" IN ACCESS EXCLUSIVE MODE']


def season_rows(database_url: str) -> tuple[int, int]:
    return (
        count_table_rows(database_url, table_name("Season")),
        count_table_rows(database_url, table_name("Question")),
    )


def timed(call: Any) -> tuple[httpx.Response, float]:
    started = time.monotonic()
    r = call()
    return r, time.monotonic() - started


def assert_unavailable(r: httpx.Response) -> None:
    assert r.status_code == 503, (r.status_code, r.text)
    assert r.json() == UNAVAILABLE


# ------------------------------------------------ lock_timeout


def test_write_that_waits_past_lock_timeout_is_503_and_saves_nothing(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    set_db_env(monkeypatch, lock_timeout_ms=200, statement_timeout_ms=60000)
    api: SeasonApi = season_app_factory()
    token, _ = api.login_user()
    # 잠금은 5초 뒤 스스로 풀린다. lock_timeout이 연결에 없으면 그때 201이 되어 실패한다.
    with LockHolder(migrated, lock_seasons_sql(), release_after=5):
        r, elapsed = timed(lambda: api.create_season(token, season_body(api.clock)))
    assert_unavailable(r)
    assert elapsed < 3.0, elapsed
    assert season_rows(migrated) == (0, 0)


def test_write_succeeds_when_the_lock_is_released_within_lock_timeout(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    set_db_env(monkeypatch, lock_timeout_ms=4000, statement_timeout_ms=60000)
    api: SeasonApi = season_app_factory()
    token, _ = api.login_user()
    with LockHolder(migrated, lock_seasons_sql(), release_after=0.4) as holder:
        r = api.create_season(token, season_body(api.clock))
        released = holder.released_at
    assert r.status_code == 201, r.text
    assert released is not None
    assert season_rows(migrated)[0] == 1


def test_app_after_a_lock_timeout_serves_the_next_write_normally(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    set_db_env(monkeypatch, lock_timeout_ms=150)
    api: SeasonApi = season_app_factory()
    token, _ = api.login_user()
    with LockHolder(migrated, lock_seasons_sql(), release_after=5):
        assert_unavailable(api.create_season(token, season_body(api.clock)))
    r = api.create_season(token, season_body(api.clock))
    assert r.status_code == 201, r.text
    assert season_rows(migrated)[0] == 1


# ------------------------------------------------ statement_timeout


def test_write_that_runs_past_statement_timeout_is_503_and_saves_nothing(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    # 잠금 대기도 문장 실행 시간에 든다. lock_timeout은 길게, statement_timeout은 짧게.
    set_db_env(monkeypatch, lock_timeout_ms=60000, statement_timeout_ms=300)
    api: SeasonApi = season_app_factory()
    token, _ = api.login_user()
    with LockHolder(migrated, lock_seasons_sql(), release_after=5):
        r, elapsed = timed(lambda: api.create_season(token, season_body(api.clock)))
    assert_unavailable(r)
    assert elapsed < 3.0, elapsed
    assert season_rows(migrated) == (0, 0)


# ------------------------------------------------ pool_timeout


def test_request_that_cannot_get_a_pool_connection_within_pool_timeout_is_503(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    # 연결 하나짜리 풀. 첫 요청이 잠금을 기다리며 그 연결을 쥐고 있는 동안
    # 둘째 요청은 빈 연결을 못 얻는다.
    set_db_env(
        monkeypatch,
        pool_size=1,
        max_overflow=0,
        pool_timeout_ms=300,
        lock_timeout_ms=10000,
        statement_timeout_ms=60000,
    )
    api: SeasonApi = season_app_factory()
    token, _ = api.login_user()
    with (
        LockHolder(migrated, lock_seasons_sql(), release_after=4) as holder,
        ThreadPoolExecutor(max_workers=1) as pool,
    ):
        first = pool.submit(api.create_season, token, season_body(api.clock))
        assert holder.pid is not None
        wait_for_lock_waiter(migrated, exclude_pids={holder.pid}, timeout=3)
        second, elapsed = timed(lambda: api.list_seasons(token))
        assert_unavailable(second)
        assert elapsed < 2.0, elapsed
        holder.release()
        r1 = first.result(timeout=30)
    # 첫 요청은 잠금이 lock_timeout 안에 풀렸으므로 정상이다.
    assert r1.status_code == 201, r1.text


# ------------------------------------------------ 설정값이 앱 연결에 반영된다


def test_app_with_range_edge_settings_serves_database_requests(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    set_db_env(monkeypatch, **{f: lo for f, (lo, _) in RANGES.items()})
    api: SeasonApi = season_app_factory()
    assert api.client.get("/health/db").status_code == 200
    token, _ = api.login_user()
    assert api.create_season(token, season_body(api.clock)).status_code == 201

    clear_db_env(monkeypatch)
    set_db_env(monkeypatch, **{f: hi for f, (_, hi) in RANGES.items()})
    api2: SeasonApi = season_app_factory()
    assert api2.client.get("/health/db").status_code == 200
    assert api2.list_seasons(token).status_code == 200


def test_app_treats_empty_database_settings_as_defaults(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    for name in DB_ENV.values():
        monkeypatch.setenv(name, "")
    api: SeasonApi = season_app_factory()
    r = api.client.get("/health/db")
    assert r.status_code == 200
    assert r.json() == {"database": "ok"}
    token, _ = api.login_user()
    assert api.create_season(token, season_body(api.clock)).status_code == 201


def test_app_reads_padded_and_whitespace_only_database_settings(
    migrated: str, monkeypatch: pytest.MonkeyPatch, season_app_factory: SeasonAppFactory
) -> None:
    # 계약(7bec7ff): 앞뒤 ASCII 공백류는 지우고, 공백류뿐이면 기본값.
    monkeypatch.setenv(DB_ENV["pool_size"], " 2\t")
    monkeypatch.setenv(DB_ENV["max_overflow"], "\n")
    monkeypatch.setenv(DB_ENV["lock_timeout_ms"], " 0150 ")
    api: SeasonApi = season_app_factory()
    assert api.client.get("/health/db").status_code == 200
    token, _ = api.login_user()
    # lock_timeout 150ms가 걸렸는지: 잠금을 5초 쥐고 있어도 곧바로 503.
    with LockHolder(migrated, lock_seasons_sql(), release_after=5):
        r, elapsed = timed(lambda: api.create_season(token, season_body(api.clock)))
    assert_unavailable(r)
    assert elapsed < 3.0, elapsed
