"""계약: `docs/architecture/contracts/answers.md` "`POST /me/profile`" 동시성(#76 2a).

> 서로 다른 계정이 같은 `icon_key`(또는 같은 `nickname_key`)로 동시에 요청하면 정확히 하나만
> `201`이고 나머지는 `409 icon_taken`(또는 `409 nickname_taken`)이다. 같은 계정이 동시에 여러 번
> 요청하면 저장은 한 번이고, 먼저 저장한 요청이 `201`, 나머지는 ④의 규칙대로 `200` 또는
> `409 profile_exists`다. 어느 경우도 `503`이 아니다.

붙잡힌 요청이 먼저 저장한 요청이다. 같은 계정 테스트는 그 요청이 `201`인지 본다(e1d3912).

겹침은 `support_holds`로 결정적으로 만든다: 먼저 보낸 요청이 `users` 행을 바꾼 뒤 커밋 전에 붙잡혀
있는 동안 나중 요청을 보낸다. 나중 요청은 먼저 요청의 변경을 아직 볼 수 없다.
"""

from __future__ import annotations

import asyncio
import contextlib
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import AnswerAppFactory, assert_error, nickname_key_of
from tests.acceptance.support_holds import assert_no_hold_leftovers, hold_updates
from tests.acceptance.support_icons import icon, icon_key_of

FIRST_ICON = icon(skin=3, hair_style=2, hair_color=1, headwear=0, headwear_color=4, accessory=1,
                  accessory_color=5, outfit_color=6, scarf_color=0)  # fmt: skip
SAME_KEY_ICON = {**FIRST_ICON, "headwear_color": 2, "scarf_color": 7}  # 비교 키가 같다
OTHER_ICON = {**FIRST_ICON, "skin": 0}


async def stored(engine: Any, user_id: str) -> tuple[Any, ...]:
    async with engine.connect() as conn:
        return tuple(
            (
                await conn.execute(
                    text("SELECT nickname, nickname_key, icon_key FROM users WHERE id = :id"),
                    {"id": uuid.UUID(user_id)},
                )
            ).one()
        )


async def run_overlapped(
    engine: Any, held_user: str, first: Any, second: Any
) -> tuple[httpx.Response, httpx.Response, str]:
    """`first()`를 커밋 전에 붙잡아 두고 `second()`를 겹쳐 보낸 뒤 둘의 응답을 돌려준다."""
    pool = ThreadPoolExecutor(max_workers=2)
    futures: list[Future[httpx.Response]] = []
    try:
        async with hold_updates(engine, held_user, "icon_key") as hold:
            first_f = pool.submit(first)
            futures.append(first_f)
            first_pid = await hold.wait_until_held(first_f)
            second_f = pool.submit(second)
            futures.append(second_f)
            overlap = await hold.wait_until_overlapped(first_pid, second_f)
            assert not first_f.done(), "먼저 요청은 잠금을 놓기 전에 끝나면 안 된다"
            await hold.release()
            first_r = await asyncio.wrap_future(first_f)
            second_r = await asyncio.wrap_future(second_f)
    finally:
        for f in futures:
            with contextlib.suppress(Exception):  # 정리 단계: 원래 실패를 가리지 않는다
                f.result(timeout=60)
        pool.shutdown(wait=True)
    await assert_no_hold_leftovers(engine)
    return first_r, second_r, overlap


@pytest.mark.parametrize(
    ("second_body", "code"),
    [
        pytest.param({"nickname": "나중", "icon": SAME_KEY_ICON}, "icon_taken", id="same-icon-key"),
        pytest.param(
            {"nickname": "\uff33\uff21\uff2d\uff25", "icon": OTHER_ICON},
            "nickname_taken",
            id="same-nick-key",
        ),
    ],
)
async def test_two_accounts_saving_the_same_key_while_one_is_uncommitted_get_one_201_one_409(
    answer_app_factory: AnswerAppFactory, auth_db: Any, second_body: dict[str, Any], code: str
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]  # 앱마다 이벤트 루프가 따로 돈다
    a = apps[0].person()
    b = apps[0].person()
    first_body: dict[str, Any] = {"nickname": "same", "icon": FIRST_ICON}
    first_r, second_r, _ = await run_overlapped(
        auth_db,
        a.user_id,
        lambda: apps[0].post_profile(a.token, first_body),
        lambda: apps[1].post_profile(b.token, second_body),
    )
    responses = {a.user_id: first_r, b.user_id: second_r}
    assert 503 not in {first_r.status_code, second_r.status_code}, (first_r.text, second_r.text)
    assert sorted([first_r.status_code, second_r.status_code]) == [201, 409], (
        first_r.text,
        second_r.text,
    )
    winner = a.user_id if first_r.status_code == 201 else b.user_id
    loser = b.user_id if winner == a.user_id else a.user_id
    assert_error(responses[loser], 409, code)
    won_icon: dict[str, int] = (first_body if winner == a.user_id else second_body)["icon"]
    assert responses[winner].json()["icon"] == won_icon
    nick = responses[winner].json()["nickname"]
    assert await stored(auth_db, winner) == (nick, nickname_key_of(nick), icon_key_of(won_icon))
    assert await stored(auth_db, loser) == (None, None, None)


@pytest.mark.parametrize(
    ("second_body", "expected"),
    [
        pytest.param({"nickname": "Gini", "icon": FIRST_ICON}, 200, id="same-body-is-a-retry"),
        pytest.param({"nickname": "GINI", "icon": FIRST_ICON}, 200, id="same-key-is-a-retry"),
        pytest.param({"nickname": "다른", "icon": OTHER_ICON}, 409, id="other-body"),
        pytest.param({"nickname": "Gini", "icon": SAME_KEY_ICON}, 409, id="same-key-other-values"),
    ],
)
async def test_one_account_saving_twice_while_the_first_is_uncommitted_saves_once(
    answer_app_factory: AnswerAppFactory,
    auth_db: Any,
    second_body: dict[str, Any],
    expected: int,
) -> None:
    apps = [answer_app_factory(), answer_app_factory()]
    me = apps[0].person()
    first_body = {"nickname": "Gini", "icon": FIRST_ICON}
    first_r, second_r, _ = await run_overlapped(
        auth_db,
        me.user_id,
        lambda: apps[0].post_profile(me.token, first_body),
        lambda: apps[1].post_profile(me.token, second_body),
    )
    assert first_r.status_code == 201, first_r.text
    assert first_r.json() == {"nickname": "Gini", "icon": FIRST_ICON}
    if expected == 200:
        assert second_r.status_code == 200, second_r.text
        assert second_r.json() == {"nickname": "Gini", "icon": FIRST_ICON}
    else:
        assert_error(second_r, 409, "profile_exists")
    assert await stored(auth_db, me.user_id) == ("Gini", "gini", icon_key_of(FIRST_ICON))
    assert apps[0].get_profile(me.token).json() == {
        "nickname": "Gini",
        "icon": FIRST_ICON,
        "nickname_changeable_at": None,
        "icon_changeable": True,
    }
