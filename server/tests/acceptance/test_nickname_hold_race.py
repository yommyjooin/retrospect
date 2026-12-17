"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/nickname`" 동시성(#76 2b, 0f09585,
같은 계정 두 문장은 #487 12-17 변경권).

> 서로 다른 계정이 같은 키의 닉네임(누구의 지금 키·잡아 둔 키든)을 동시에 요청하면 많아야 하나만
> `200`(또는 `POST /me/profile`의 `201`)이고 나머지는 `409 nickname_taken`이다(`503`이 아니다).
> 모두 끝난 뒤 한 비교 키는 지금 키와 잡아 둔 키를 통틀어 많아야 한 계정의 것이다.
> 같은 계정이 서로 다른 닉네임으로 동시에 여러 번 요청하면 응답은 `200` 또는 `409`뿐이다(`503`이
> 아니다). 변경권 1장으로 실제로 바뀌는 `200`은 많아야 하나다. 끝난 뒤 `nickname_change_tickets`는
> 처음 장수에서 실제로 바뀐 `200`의 수를 뺀 값이다. 끝난 뒤 그 계정의 `nickname`은 실제로 바뀐
> `200`의 값이거나(바뀐 것이 없으면) 처음 값이고, 그 계정의 모든 답의 `author_nickname`이
> 그 값과 같다.
> 응답을 못 받고 같은 닉네임을 다시 보낸 요청이 첫 요청과 겹쳐도 응답은 `200` 또는
> `409 nickname_change_unavailable`이다(`503`이 아니다). 변경권은 한 번만 줄어든다.

겹침은 `support_holds`로 결정적으로 만든다(먼저 요청이 `users.nickname_key`를 바꾼 뒤 커밋 전에
붙잡혀 있는 동안 나중 요청을 보낸다). 여러 요청을 한꺼번에 보내는 경우도 함께 본다.
"""

from __future__ import annotations

import asyncio
import contextlib
import uuid
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_answers import (
    AnswerAppFactory,
    assert_error,
    nickname_key_of,
)
from tests.acceptance.support_holds import assert_no_hold_leftovers, hold_updates
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import (
    insert_holds,
    insert_named_users,
    key_owners,
    nickname_tickets,
    put_ok,
    set_nickname_tickets,
)


async def run_overlapped(
    engine: Any,
    held_user: str,
    first: Callable[[], httpx.Response],
    second: Callable[[], httpx.Response],
) -> tuple[httpx.Response, httpx.Response]:
    """`first()`가 `held_user`의 `nickname_key`를 바꾼 뒤 커밋 전에 붙잡힌 동안 `second()`."""
    pool = ThreadPoolExecutor(max_workers=2)
    futures: list[Future[httpx.Response]] = []
    try:
        async with hold_updates(engine, held_user, "nickname_key") as hold:
            first_f = pool.submit(first)
            futures.append(first_f)
            first_pid = await hold.wait_until_held(first_f)
            second_f = pool.submit(second)
            futures.append(second_f)
            await hold.wait_until_overlapped(first_pid, second_f)
            assert not first_f.done(), "먼저 요청은 잠금을 놓기 전에 끝나면 안 된다"
            await hold.release()
            first_r = await asyncio.wrap_future(first_f)
            second_r = await asyncio.wrap_future(second_f)
    finally:
        for f in futures:
            with contextlib.suppress(Exception):
                f.result(timeout=60)
        pool.shutdown(wait=True)
    await assert_no_hold_leftovers(engine)
    return first_r, second_r


async def holds_on_others_current_key(engine: Any, now: Any) -> int:
    """계약 판정(53cb0e9): 다른 계정의 `nickname_key`와 같고 `clock() < release_at`인
    잡아 둔 행 수."""
    async with engine.connect() as conn:
        n = (
            await conn.execute(
                text(
                    "SELECT count(*) FROM nickname_holds h JOIN users u "
                    "ON u.nickname_key = h.nickname_key AND u.id <> h.user_id "
                    "WHERE :now < h.release_at"
                ),
                {"now": now},
            )
        ).scalar_one()
    return int(n)


async def assert_one_owner_per_key(engine: Any, now: Any) -> dict[str, set[str]]:
    assert await holds_on_others_current_key(engine, now) == 0
    owners = await key_owners(engine, now)
    shared = {k: v for k, v in owners.items() if len(v) > 1}
    assert shared == {}, shared
    return owners


async def nickname_and_authors(engine: Any, user_id: str) -> tuple[str | None, set[str]]:
    async with engine.connect() as conn:
        nick = (
            await conn.execute(
                text("SELECT nickname FROM users WHERE id = :id"), {"id": uuid.UUID(user_id)}
            )
        ).scalar_one()
        authors = set(
            (
                await conn.execute(
                    text("SELECT author_nickname FROM answers WHERE user_id = :id"),
                    {"id": uuid.UUID(user_id)},
                )
            ).scalars()
        )
    return nick, authors


# ---------------------------------------------------------------- 다른 두 계정


@pytest.mark.parametrize("second_kind", ["put", "profile"])
@pytest.mark.parametrize("contested", ["free", "released-hold"])
async def test_two_accounts_asking_for_the_same_key_while_one_is_uncommitted_get_one_success(
    answer_app_factory: AnswerAppFactory, auth_db: Any, second_kind: str, contested: str
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    api = apps[0]
    a = api.person("임시에이")
    b = api.person("임시비" if second_kind == "put" else None)
    if contested == "released-hold":
        [c] = await insert_named_users(auth_db, ["옛주인"], api.clock())
        await insert_holds(auth_db, c, ["하늘"], api.clock())  # 이미 풀린 행
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: apps[0].put_nickname(a.token, {"nickname": "하늘"}),
        (lambda: apps[1].put_nickname(b.token, {"nickname": "하 늘"}))
        if second_kind == "put"
        else (lambda: apps[1].post_profile(b.token, {"nickname": "하 늘", "icon": fresh_icon()})),
    )
    statuses = [first_r.status_code, second_r.status_code]
    assert 503 not in statuses, (first_r.text, second_r.text)
    assert first_r.status_code == 200, first_r.text
    assert_error(second_r, 409, "nickname_taken")
    owners = await assert_one_owner_per_key(auth_db, api.clock())
    assert owners["하늘"] == {a.user_id}


async def test_asking_for_a_name_its_owner_is_leaving_right_now_is_taken(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    a = apps[0].person("별")
    b = apps[0].person("임시비")
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: apps[0].put_nickname(a.token, {"nickname": "하늘"}),  # A가 `별`을 떠나며 잡아 둔다
        lambda: apps[1].put_nickname(b.token, {"nickname": "별"}),
    )
    assert first_r.status_code == 200, first_r.text
    assert_error(second_r, 409, "nickname_taken")
    owners = await assert_one_owner_per_key(auth_db, apps[0].clock())
    assert owners["별"] == {a.user_id}


async def test_asking_for_a_held_name_while_its_holder_changes_back_to_it_is_taken(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    a = apps[0].person("별")
    b = apps[0].person("임시비")
    await set_nickname_tickets(auth_db, a.user_id, 2)
    put_ok(apps[0], a, "하늘")  # A가 `별`을 잡아 둔다
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: apps[0].put_nickname(
            a.token, {"nickname": "별"}
        ),  # 자신이 잡아 둔 이름(1장을 쓴다)
        lambda: apps[1].put_nickname(b.token, {"nickname": "별"}),
    )
    assert first_r.status_code == 200, first_r.text
    assert_error(second_r, 409, "nickname_taken")
    owners = await assert_one_owner_per_key(auth_db, apps[0].clock())
    assert owners["별"] == {a.user_id}
    assert owners["하늘"] == {a.user_id}


ACCOUNTS = 6


@pytest.mark.parametrize("contested", ["free", "released-hold"])
async def test_many_accounts_asking_for_one_key_at_once_get_at_most_one_success(
    answer_app_factory: AnswerAppFactory, auth_db: Any, contested: str
) -> None:
    apps = [answer_app_factory() for _ in range(3)]
    people = [apps[0].person(f"임시경쟁{i}") for i in range(ACCOUNTS)]
    fresh = [apps[0].person() for _ in range(ACCOUNTS)]
    if contested == "released-hold":
        [c] = await insert_named_users(auth_db, ["옛주인"], apps[0].clock())
        await insert_holds(auth_db, c, ["하늘"], apps[0].clock())
    calls: list[Callable[[], httpx.Response]] = []
    for i, p in enumerate(people):
        calls.append(partial(apps[i % 3].put_nickname, p.token, {"nickname": "하늘"}))
    for i, p in enumerate(fresh):
        body = {"nickname": "하 늘", "icon": fresh_icon()}
        calls.append(partial(apps[i % 3].post_profile, p.token, body))
    results = run_concurrently(calls)
    statuses = [r.status_code for r in results]
    assert set(statuses) <= {200, 201, 409}, [(r.status_code, r.text) for r in results]
    assert statuses.count(200) + statuses.count(201) <= 1, statuses
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "nickname_taken"}
    await assert_one_owner_per_key(auth_db, apps[0].clock())


# ---------------------------------------------------------------- 같은 계정


async def test_one_account_changing_twice_while_the_first_is_uncommitted_spends_one_ticket(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    api = apps[0]
    a = api.person("지니")
    season = api.new_season(a)
    api.answer(a, season["invite_code"], season["questions"][0]["id"], "답")
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: apps[0].put_nickname(a.token, {"nickname": "보리"}),
        lambda: apps[1].put_nickname(a.token, {"nickname": "구름"}),
    )
    assert first_r.status_code == 200, first_r.text
    assert first_r.json() == {"nickname": "보리", "nickname_changeable": False}
    assert_error(second_r, 409, "nickname_change_unavailable")
    assert await nickname_and_authors(auth_db, a.user_id) == ("보리", {"보리"})
    assert await nickname_tickets(auth_db, a.user_id) == 0
    owners = await assert_one_owner_per_key(auth_db, api.clock())
    assert owners["지니"] == {a.user_id}
    assert "구름" not in owners


async def test_one_account_sending_many_changes_at_once_with_one_ticket_gets_at_most_one_200(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory() for _ in range(3)]
    api = apps[0]
    a = api.person("지니")
    for q in range(2):
        season = api.new_season(a)
        api.answer(a, season["invite_code"], season["questions"][0]["id"], f"답{q}")
    names = [f"동시이름{i}" for i in range(8)]
    results = run_concurrently(
        [partial(apps[i % 3].put_nickname, a.token, {"nickname": n}) for i, n in enumerate(names)]
    )
    statuses = [r.status_code for r in results]
    assert set(statuses) <= {200, 409}, [(r.status_code, r.text) for r in results]
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "nickname_change_unavailable"}, r.text
    winners = [n for n, r in zip(names, results, strict=True) if r.status_code == 200]
    assert len(winners) <= 1, winners
    assert await nickname_tickets(auth_db, a.user_id) == 1 - len(winners)
    nick, authors = await nickname_and_authors(auth_db, a.user_id)
    assert nick == (winners[0] if winners else "지니")
    assert authors == {nick}
    owners = await assert_one_owner_per_key(auth_db, api.clock())
    assert {k for k, v in owners.items() if a.user_id in v} == (
        {"지니", nickname_key_of(winners[0])} if winners else {"지니"}
    )


@pytest.mark.parametrize("tickets", [2, 3])
async def test_with_more_tickets_concurrent_changes_spend_exactly_one_per_real_change(
    answer_app_factory: AnswerAppFactory, auth_db: Any, tickets: int
) -> None:
    apps = [answer_app_factory() for _ in range(3)]
    api = apps[0]
    a = api.person("지니")
    await set_nickname_tickets(auth_db, a.user_id, tickets)
    season = api.new_season(a)
    api.answer(a, season["invite_code"], season["questions"][0]["id"], "답")
    names = [f"여럿이름{i}" for i in range(6)]
    results = run_concurrently(
        [partial(apps[i % 3].put_nickname, a.token, {"nickname": n}) for i, n in enumerate(names)]
    )
    assert {r.status_code for r in results} <= {200, 409}, [r.text for r in results]
    winners = [n for n, r in zip(names, results, strict=True) if r.status_code == 200]
    assert len(winners) <= tickets, winners
    assert await nickname_tickets(auth_db, a.user_id) == tickets - len(winners)
    nick, authors = await nickname_and_authors(auth_db, a.user_id)
    assert nick in (winners or ["지니"])
    assert authors == {nick}


async def test_a_retry_of_the_same_nickname_overlapping_the_first_spends_one_ticket(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    api = apps[0]
    a = api.person("지니")
    season = api.new_season(a)
    api.answer(a, season["invite_code"], season["questions"][0]["id"], "답")
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: apps[0].put_nickname(a.token, {"nickname": "보리"}),
        lambda: apps[1].put_nickname(a.token, {"nickname": "보리"}),
    )
    assert first_r.status_code == 200, first_r.text
    assert first_r.json() == {"nickname": "보리", "nickname_changeable": False}
    if second_r.status_code == 200:
        assert second_r.json() == {"nickname": "보리", "nickname_changeable": False}
    else:
        assert_error(second_r, 409, "nickname_change_unavailable")
    assert await nickname_tickets(auth_db, a.user_id) == 0
    assert await nickname_and_authors(auth_db, a.user_id) == ("보리", {"보리"})
    owners = await assert_one_owner_per_key(auth_db, api.clock())
    assert owners["지니"] == {a.user_id}


async def test_many_retries_of_the_same_nickname_at_once_spend_one_ticket(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory() for _ in range(3)]
    api = apps[0]
    a = api.person("지니")
    results = run_concurrently(
        [partial(apps[i % 3].put_nickname, a.token, {"nickname": "보리"}) for i in range(8)]
    )
    for r in results:
        if r.status_code == 200:
            assert r.json() == {"nickname": "보리", "nickname_changeable": False}, r.text
        else:
            assert_error(r, 409, "nickname_change_unavailable")
    assert 200 in [r.status_code for r in results]
    assert await nickname_tickets(auth_db, a.user_id) == 0
    assert await nickname_and_authors(auth_db, a.user_id) == ("보리", set())


# ---------------------------------------------------------------- 불변식 (53cb0e9)

POOL = ["하늘", "하 늘", "바다", "별", "구름", "달빛", "숲", "HANA", "hana"]


async def test_after_any_mix_of_api_requests_no_hold_shares_another_accounts_current_key(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    import random
    from datetime import timedelta

    rng = random.Random(7676)  # noqa: S311 - 재현 가능한 순서
    apps = [answer_app_factory() for _ in range(3)]
    api = apps[0]
    clock = api.clock
    named = [api.person(f"임시불변{i}") for i in range(4)]
    blank = [api.person() for _ in range(4)]
    for step in range(12):
        calls: list[Callable[[], httpx.Response]] = []
        for i, p in enumerate(named):
            calls.append(partial(apps[i % 3].put_nickname, p.token, {"nickname": rng.choice(POOL)}))
        for i, p in enumerate(blank):
            body = {"nickname": rng.choice(POOL), "icon": fresh_icon()}
            calls.append(partial(apps[i % 3].post_profile, p.token, body))
        results = run_concurrently(calls)
        assert 503 not in [r.status_code for r in results], [r.text for r in results]
        assert await holds_on_others_current_key(auth_db, clock()) == 0, step
        await assert_one_owner_per_key(auth_db, clock())
        # 하루에서 40일 사이를 건너뛴다: 잡아 둔 이름이 풀린다. 변경권은 API로 늘지 않으므로
        # 계약 밖에서 다시 1장씩 넣는다(#487).
        clock.advance(timedelta(days=rng.choice([1, 10, 29, 30, 40])))
        for p in named:
            await set_nickname_tickets(auth_db, p.user_id, 1)
        for p in [*named, *blank]:
            api.relogin(p)
