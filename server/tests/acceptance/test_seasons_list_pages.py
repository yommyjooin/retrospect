"""계약: `docs/architecture/contracts/seasons.md` "`GET /seasons`"(#44 페이지 나누기).

- 쿼리: `limit`(기본 20, 1~50), `cursor`(앞 응답의 `next_cursor`).
- `200 {"seasons": [OwnedSeasonItem | JoinedSeasonItem], "next_cursor": str | null}`. 이 파일의
  계정은 답한 시즌이 없어 주인 시즌만 나온다(답한 시즌은 `test_seasons_list_joined.py`, #257).
  `created_at` 내림차순, 같으면 `id` 문자열 오름차순. 한 번에 최대 `limit`개.
  없으면 빈 배열과 `null`.
- 검사 순서: 인증 401 → `invalid_limit` → `invalid_cursor`.

공통 규칙(limit 형식, cursor, 이어 받기)은 `test_list_pagination.py`.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, SeasonApi, season_body
from tests.acceptance.support_answers import AnswerApi, assert_error, assert_unauthorized
from tests.acceptance.support_lists import season_key

SEC = timedelta(seconds=1)


def owner_of(user_id: str) -> Any:
    return SimpleNamespace(id=uuid.UUID(user_id))


async def seasons_for(make: Factory, user_id: str, n: int, at: datetime) -> list[str]:
    return [
        str((await make.season(owner_of(user_id), created_at=at + i * SEC)).id) for i in range(n)
    ]


@pytest.mark.parametrize(
    ("n", "first_len", "has_next"),
    [
        pytest.param(19, 19, False, id="19"),
        pytest.param(20, 20, False, id="20"),
        pytest.param(21, 20, True, id="21"),
    ],
)
async def test_the_default_limit_is_20(
    api: SeasonApi, make: Factory, n: int, first_len: int, has_next: bool
) -> None:
    token, user_id = api.login_user()
    ids = await seasons_for(make, user_id, n, datetime(2031, 1, 1, tzinfo=UTC))
    page = api.seasons_page(token)
    assert [s["id"] for s in page["seasons"]] == list(reversed(ids))[:first_len]
    assert (page["next_cursor"] is not None) is has_next


@pytest.mark.parametrize("limit", ["1", "50"])
async def test_limit_1_and_50_are_accepted(api: SeasonApi, make: Factory, limit: str) -> None:
    token, user_id = api.login_user()
    ids = await seasons_for(make, user_id, 51, datetime(2031, 1, 1, tzinfo=UTC))
    page = api.seasons_page(token, limit=limit)
    assert [s["id"] for s in page["seasons"]] == list(reversed(ids))[: int(limit)]
    assert page["next_cursor"] is not None


@pytest.mark.parametrize("limit", ["0", "51", "100"])
def test_limit_outside_1_to_50_is_invalid_limit(api: SeasonApi, limit: str) -> None:
    token, _ = api.login_user()
    assert_error(api.list_seasons(token, limit=limit), 400, "invalid_limit")


def test_an_account_with_no_seasons_gets_an_empty_page_with_null_cursor(api: SeasonApi) -> None:
    token, _ = api.login_user()
    for limit in (None, "1", "50"):
        assert api.seasons_page(token, limit=limit) == {"seasons": [], "next_cursor": None}


def test_a_valid_cursor_from_another_account_on_an_account_with_no_seasons_is_empty(
    api: SeasonApi,
) -> None:
    a, _ = api.login_user()
    b, _ = api.login_user()
    for _ in range(3):
        assert api.create_season(a, season_body(api.clock)).status_code == 201
    cursor = api.seasons_page(a, limit=1)["next_cursor"]
    assert cursor is not None
    assert api.seasons_page(b, cursor=cursor) == {"seasons": [], "next_cursor": None}


# ---------------------------------------------------------------- 검사 순서


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer unknown-token-unknown-token", id="unknown-token"),
    ],
)
@pytest.mark.parametrize(
    "query",
    [
        pytest.param("limit=0", id="bad-limit"),
        pytest.param("cursor=", id="bad-cursor"),
        pytest.param("limit=abc&cursor=zzz", id="both"),
        pytest.param("limit=5&limit=5", id="limit-twice"),
    ],
)
def test_without_a_valid_login_the_list_is_401_before_limit_and_cursor_checks(
    api: SeasonApi, authorization: str | None, query: str
) -> None:
    assert_unauthorized(api.list_seasons(None, authorization=authorization, query=query))


def test_a_logged_out_session_is_401_even_with_a_bad_limit(api: SeasonApi) -> None:
    token, _ = api.login_user()
    assert api.logout(token).status_code == 204
    assert_unauthorized(api.list_seasons(token, limit="0", cursor=""))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_with_a_naive_clock_a_bad_limit_is_still_503_with_a_token(
    api: SeasonApi, season_app_factory: Any
) -> None:
    token, _ = api.login_user()
    naive = season_app_factory(app_clock=NaiveClock())
    r = naive.list_seasons(token, limit="0", cursor="")
    assert_error(r, 503, "unavailable")


def test_a_bad_limit_is_invalid_limit_before_a_bad_cursor(api: SeasonApi) -> None:
    token, _ = api.login_user()
    assert_error(api.list_seasons(token, limit="51", cursor="!!"), 400, "invalid_limit")
    assert_error(api.list_seasons(token, query="limit=-1&cursor=&cursor="), 400, "invalid_limit")


def test_a_bad_cursor_with_a_valid_limit_is_invalid_cursor(api: SeasonApi) -> None:
    token, _ = api.login_user()
    assert_error(api.list_seasons(token, limit="50", cursor="A" * 201), 400, "invalid_cursor")
    assert_error(api.list_seasons(token, cursor=""), 400, "invalid_cursor")


# ---------------------------------------------------------------- 순서 (페이지 경계)


@pytest.mark.parametrize("limit", [1, 2, 3, 5], ids=["limit-1", "limit-2", "limit-3", "limit-5"])
def test_seasons_with_the_same_created_at_keep_id_order_across_page_boundaries(
    api: SeasonApi, clock: FakeClock, limit: int
) -> None:
    token, _ = api.login_user()
    groups: list[list[str]] = []
    for size in (3, 1, 4):
        r = [api.create_season(token, season_body(clock)) for _ in range(size)]
        assert all(x.status_code == 201 for x in r)
        groups.append([x.json()["season"]["id"] for x in r])
        clock.advance(SEC)
    expected = [i for g in reversed(groups) for i in sorted(g)]
    got = api.seasons_all(token, limit=limit)
    assert [s["id"] for s in got] == expected
    keys = [season_key(s) for s in got]
    assert keys == sorted(keys)


async def test_only_the_session_accounts_seasons_are_on_every_page(
    api: SeasonApi, make: Factory
) -> None:
    mine, my_id = api.login_user()
    _, other_id = api.login_user()
    at = datetime(2031, 1, 1, tzinfo=UTC)
    my_ids = await seasons_for(make, my_id, 7, at)
    await seasons_for(make, other_id, 7, at)  # 같은 시각들
    assert [s["id"] for s in api.seasons_all(mine, limit=2)] == list(reversed(my_ids))


async def test_ownerless_seasons_are_not_listed_on_any_page(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    from sqlalchemy import update

    # isort: split
    from app.db.models import Season

    me = aapi.person("주인없음목록")
    at = datetime(2031, 1, 1, tzinfo=UTC)
    ids = await seasons_for(make, me.user_id, 6, at)
    async with auth_db.begin() as conn:
        await conn.execute(
            update(Season).where(Season.id == uuid.UUID(ids[2])).values(owner_user_id=None)
        )
    got = [s["id"] for s in aapi.seasons_all(me.token, limit=2)]
    assert got == [i for i in reversed(ids) if i != ids[2]]
