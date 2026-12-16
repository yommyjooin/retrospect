"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/icon`" 동시성(#487).

> 같은 계정이 서로 다른 아이콘으로 동시에 여러 번 요청하면 응답은 `200` 또는 `409`뿐이다(`503`이
> 아니다). 변경권 1장으로 실제로 바뀌는 `200`은 많아야 하나다. 끝난 뒤 `icon_change_tickets`는 0
> 이상이고, 처음 장수에서 실제로 바뀐 `200`의 수를 뺀 값이다. 끝난 뒤 그 계정의 아이콘은 실제로 바뀐
> `200`의 값이거나(바뀐 것이 없으면) 처음 값이다.
>
> 서로 다른 계정이 같은 비교 키로 동시에 `PUT /me/icon` 또는 `POST /me/profile`을 보내면 많아야
> 하나만 성공하고 나머지는 `409 icon_taken`이다(`503`이 아니다). 한 계정이 K를 떠나는
> `PUT /me/icon`과 다른 계정의 K로 저장하는 요청이 동시에 와도 그 다른 계정은 `409 icon_taken`이다.

겹침은 `support_holds`로 결정적으로 만든다: 먼저 보낸 요청이 `users.icon_key`를 바꾼 뒤 커밋 전에
붙잡혀 있는 동안 나중 요청을 보낸다. 여러 요청을 한꺼번에 보내는 경우도 함께 본다.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from functools import partial
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_answers import AnswerAppFactory, assert_error
from tests.acceptance.support_holds import assert_no_hold_leftovers, hold_updates
from tests.acceptance.support_icon_change import (
    active_icon_holds,
    icon_owners,
    named_icons,
    put_icon,
    set_tickets,
    stored_icon,
    tickets,
)
from tests.acceptance.support_icons import icon_key_of

K = named_icons(12)


async def run_overlapped(
    engine: Any,
    held_user: str,
    first: Callable[[], httpx.Response],
    second: Callable[[], httpx.Response],
) -> tuple[httpx.Response, httpx.Response]:
    """`first()`가 `held_user`의 `icon_key`를 바꾼 뒤 커밋 전에 붙잡힌 동안 `second()`."""
    pool = ThreadPoolExecutor(max_workers=2)
    futures: list[Future[httpx.Response]] = []
    try:
        async with hold_updates(engine, held_user, "icon_key") as hold:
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


async def assert_one_owner_per_key(engine: Any, now: Any) -> dict[str, set[str]]:
    owners = await icon_owners(engine, now)
    shared = {k: v for k, v in owners.items() if len(v) > 1}
    assert shared == {}, shared
    return owners


# ---------------------------------------------------------------- 같은 계정


async def test_one_account_changing_twice_while_the_first_is_uncommitted_changes_once(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    a = apps[0].person("에이", icon=K[0])
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: put_icon(apps[0], a.token, {"icon": K[1]}),
        lambda: put_icon(apps[1], a.token, {"icon": K[2]}),
    )
    assert first_r.status_code == 200, first_r.text
    assert first_r.json() == {"icon": K[1], "icon_changeable": False}
    assert_error(second_r, 409, "icon_change_unavailable")
    assert await tickets(auth_db, a.user_id) == 0
    assert await stored_icon(auth_db, a.user_id) == (K[1], icon_key_of(K[1]))
    holds = await active_icon_holds(auth_db, apps[0].clock())
    assert holds.keys() == {icon_key_of(K[0])}
    await assert_one_owner_per_key(auth_db, apps[0].clock())


async def test_one_account_resending_the_same_icon_while_the_first_is_uncommitted_spends_once(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    # 응답을 못 받고 다시 보낸 요청이 첫 요청과 겹쳐도 변경권은 한 번만 쓴다.
    apps = [answer_app_factory(), answer_app_factory()]
    a = apps[0].person("에이", icon=K[0])
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: put_icon(apps[0], a.token, {"icon": K[1]}),
        lambda: put_icon(apps[1], a.token, {"icon": K[1]}),
    )
    assert first_r.status_code == 200, first_r.text
    assert second_r.status_code in {200, 409}, second_r.text
    if second_r.status_code == 200:
        assert second_r.json() == {"icon": K[1], "icon_changeable": False}
    else:
        assert second_r.json() == {"error": "icon_change_unavailable"}
    assert await tickets(auth_db, a.user_id) == 0
    assert await stored_icon(auth_db, a.user_id) == (K[1], icon_key_of(K[1]))
    holds = await active_icon_holds(auth_db, apps[0].clock())
    assert holds.keys() == {icon_key_of(K[0])}


@pytest.mark.parametrize("start", [1, 2], ids=["one-ticket", "two-tickets"])
async def test_one_account_sending_many_different_icons_at_once_changes_at_most_its_ticket_count(
    answer_app_factory: AnswerAppFactory, auth_db: Any, start: int
) -> None:
    apps = [answer_app_factory() for _ in range(3)]
    a = apps[0].person("에이", icon=K[0])
    await set_tickets(auth_db, a.user_id, start)
    wanted = K[1:9]
    results = run_concurrently(
        [partial(put_icon, apps[i % 3], a.token, {"icon": v}) for i, v in enumerate(wanted)]
    )
    statuses = [r.status_code for r in results]
    assert set(statuses) <= {200, 409}, [(r.status_code, r.text) for r in results]
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "icon_change_unavailable"}, r.text
    winners = [v for v, r in zip(wanted, results, strict=True) if r.status_code == 200]
    assert len(winners) <= start, winners
    assert await tickets(auth_db, a.user_id) == start - len(winners)
    value, key = await stored_icon(auth_db, a.user_id)
    if winners:
        assert value in winners, (value, winners)
    else:
        assert value == K[0]
    holds = await active_icon_holds(auth_db, apps[0].clock(), a.user_id)
    left = {icon_key_of(K[0])} | {icon_key_of(v) for v in winners}
    assert key not in holds
    assert set(holds) == left - {key}
    await assert_one_owner_per_key(auth_db, apps[0].clock())


# ---------------------------------------------------------------- 다른 계정


@pytest.mark.parametrize("first_kind", ["put", "profile"])
@pytest.mark.parametrize("second_kind", ["put", "profile"])
async def test_two_accounts_saving_the_same_key_while_one_is_uncommitted_get_one_success(
    answer_app_factory: AnswerAppFactory, auth_db: Any, first_kind: str, second_kind: str
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    a = apps[0].person("에이", icon=K[0]) if first_kind == "put" else apps[0].person()
    b = apps[0].person("비", icon=K[1]) if second_kind == "put" else apps[0].person()
    target = K[5]
    same_key = {**target, "scarf_color": (target["scarf_color"] + 1) % 8}

    def send(api_i: int, p: Any, kind: str, value: dict[str, int], nick: str) -> httpx.Response:
        if kind == "put":
            return put_icon(apps[api_i], p.token, {"icon": value})
        return apps[api_i].post_profile(p.token, {"nickname": nick, "icon": value})

    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: send(0, a, first_kind, target, "에이새"),
        lambda: send(1, b, second_kind, same_key, "비새"),
    )
    assert 503 not in {first_r.status_code, second_r.status_code}, (first_r.text, second_r.text)
    assert first_r.status_code == (200 if first_kind == "put" else 201), first_r.text
    assert_error(second_r, 409, "icon_taken")
    assert await stored_icon(auth_db, a.user_id) == (target, icon_key_of(target))
    expected_b = (K[1], icon_key_of(K[1])) if second_kind == "put" else (None, None)
    assert await stored_icon(auth_db, b.user_id) == expected_b
    if second_kind == "put":
        assert await tickets(auth_db, b.user_id) == 1
    await assert_one_owner_per_key(auth_db, apps[0].clock())


@pytest.mark.parametrize("second_kind", ["put", "profile"])
async def test_saving_a_key_its_owner_is_leaving_right_now_is_icon_taken(
    answer_app_factory: AnswerAppFactory, auth_db: Any, second_kind: str
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    a = apps[0].person("에이", icon=K[0])
    b = apps[0].person("비", icon=K[1]) if second_kind == "put" else apps[0].person()
    first_r, second_r = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: put_icon(apps[0], a.token, {"icon": K[2]}),  # A가 K0을 떠난다
        (lambda: put_icon(apps[1], b.token, {"icon": K[0]}))
        if second_kind == "put"
        else (lambda: apps[1].post_profile(b.token, {"nickname": "비", "icon": K[0]})),
    )
    assert first_r.status_code == 200, first_r.text
    assert_error(second_r, 409, "icon_taken")
    owners = await assert_one_owner_per_key(auth_db, apps[0].clock())
    assert owners[icon_key_of(K[0])] == {a.user_id}
    if second_kind == "put":
        assert await tickets(auth_db, b.user_id) == 1


ACCOUNTS = 5


async def test_many_accounts_asking_for_one_key_at_once_get_at_most_one_success(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory() for _ in range(3)]
    named = [apps[0].person(f"경쟁{i}", icon=K[i]) for i in range(ACCOUNTS)]
    blank = [apps[0].person() for _ in range(ACCOUNTS)]
    target = K[10]
    calls: list[Callable[[], httpx.Response]] = []
    for i, p in enumerate(named):
        value = {**target, "scarf_color": i % 8}
        calls.append(partial(put_icon, apps[i % 3], p.token, {"icon": value}))
    for i, p in enumerate(blank):
        body = {"nickname": f"빈{i}", "icon": {**target, "scarf_color": (i + 3) % 8}}
        calls.append(partial(apps[i % 3].post_profile, p.token, body))
    results = run_concurrently(calls)
    statuses = [r.status_code for r in results]
    assert set(statuses) <= {200, 201, 409}, [(r.status_code, r.text) for r in results]
    assert statuses.count(200) + statuses.count(201) <= 1, statuses
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "icon_taken"}, r.text
    for p, r in zip(named, results[:ACCOUNTS], strict=True):
        assert await tickets(auth_db, p.user_id) == (0 if r.status_code == 200 else 1)
    owners = await assert_one_owner_per_key(auth_db, apps[0].clock())
    assert len(owners.get(icon_key_of(target), set())) <= 1
