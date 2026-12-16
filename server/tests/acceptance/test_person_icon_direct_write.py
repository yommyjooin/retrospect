"""계약: `docs/architecture/contracts/answers.md` "내부 모듈" 끝 문장(#76 2a, 5b9b024 대표 승인).

> API 밖에서 DB에 직접 쓰고 아직 커밋하지 않은 값과 `nickname_key`·`icon_key`가 같으면 `503`이다.
> 이미 커밋된 값과 같으면 `409 nickname_taken`·`409 icon_taken`이다(API끼리는 잠금으로 늘 `409`).

그리고 "`POST /me/profile`": 실패한 요청은 아무것도 바꾸지 않는다.

테스트 연결이 `users`에 직접 INSERT 또는 UPDATE를 하고 커밋하지 않은 채로 `POST /me/profile`을
보낸다. 응답이 오면 직접 쓰기를 되돌리고, 같은 요청을 다시 보내 `201`인지 본다(503이 그 겹침
때문이었고 남은 것이 없다는 뜻). 커밋된 경우는 직접 쓰기를 먼저 커밋하고 보낸다.
DB 이름은 계약의 `users`, `id`, `nickname`, `nickname_key`, 아이콘 열, `icon_key`,
`created_at`만 쓴다.
"""

from __future__ import annotations

import asyncio
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import AnswerApi, assert_error, nickname_key_of
from tests.acceptance.support_icons import icon, icon_columns, icon_key_of

# 손으로 정한 아이콘은 `outfit_color`가 7이 아니다(자동 아이콘 구역과 겹치지 않게, support_icons).
TARGET = icon(skin=4, hair_style=3, hair_color=2, headwear=0, headwear_color=5, accessory=0,
              accessory_color=6, outfit_color=1, scarf_color=2)  # fmt: skip
# 비교 키가 같다: 없음인 부위의 색과 `scarf_color`만 다르다.
SAME_KEY = {**TARGET, "headwear_color": 1, "accessory_color": 3, "scarf_color": 6}
OTHER = {**TARGET, "skin": 0}
BASE = {**TARGET, "skin": 1}  # UPDATE 전 직접 쓴 행의 아이콘
REQUEST_WAIT = 60.0

assert icon_key_of(SAME_KEY) == icon_key_of(TARGET)
assert len({icon_key_of(v) for v in (TARGET, OTHER, BASE)}) == 3

# (부딪치는 키, 직접 쓰기 종류, 직접 쓰기 전 행, 직접 쓰기로 바뀌는 값, 요청 본문, 409 코드)
CASES = [
    pytest.param(
        "insert",
        None,
        ("직접", SAME_KEY),
        {"nickname": "요청", "icon": TARGET},
        "icon_taken",
        id="icon-key-insert",
    ),
    pytest.param(
        "update",
        ("직접", BASE),
        ("직접", SAME_KEY),
        {"nickname": "요청", "icon": TARGET},
        "icon_taken",
        id="icon-key-update",
    ),
    pytest.param(
        "insert",
        None,
        ("Gini", OTHER),
        {"nickname": "GINI", "icon": TARGET},
        "nickname_taken",
        id="nickname-key-insert",
    ),
    pytest.param(
        "update",
        ("직접", BASE),
        ("Gini", BASE),
        {"nickname": "GINI", "icon": TARGET},
        "nickname_taken",
        id="nickname-key-update",
    ),
]


def _values(nickname: str, value: dict[str, int]) -> dict[str, Any]:
    return {"nickname": nickname, "nickname_key": nickname_key_of(nickname), **icon_columns(value)}


async def insert_row(
    conn: Any, row_id: uuid.UUID, nickname: str, value: dict[str, int], at: Any
) -> None:
    values = {"id": row_id, "created_at": at, **_values(nickname, value)}
    cols = ", ".join(values)
    binds = ", ".join(f":{c}" for c in values)
    await conn.execute(text(f"INSERT INTO users ({cols}) VALUES ({binds})"), values)  # noqa: S608


async def update_row(conn: Any, row_id: uuid.UUID, nickname: str, value: dict[str, int]) -> None:
    values = _values(nickname, value)
    sets = ", ".join(f"{c} = :{c}" for c in values)
    result = await conn.execute(
        text(f"UPDATE users SET {sets} WHERE id = :id"),  # noqa: S608
        {**values, "id": row_id},
    )
    assert result.rowcount == 1


async def direct_write(
    conn: Any, kind: str, row_id: uuid.UUID, after: tuple[str, dict[str, int]], at: Any
) -> None:
    if kind == "insert":
        await insert_row(conn, row_id, *after, at)
    else:
        await update_row(conn, row_id, *after)


async def prepare_row(engine: Any, before: tuple[str, dict[str, int]] | None, at: Any) -> uuid.UUID:
    row_id = uuid.uuid4()
    if before is not None:  # UPDATE 대상: 커밋된 다른 계정의 행
        async with engine.begin() as conn:
            await insert_row(conn, row_id, *before, at)
    return row_id


async def stored(engine: Any, user_id: uuid.UUID | str) -> tuple[Any, ...] | None:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT nickname, nickname_key, icon_key, icon_headwear_color, "
                    "icon_accessory_color, icon_scarf_color FROM users WHERE id = :id"
                ),
                {"id": uuid.UUID(str(user_id))},
            )
        ).one_or_none()
    return None if row is None else tuple(row)


def expected_row(nickname: str, value: dict[str, int]) -> tuple[Any, ...]:
    return (
        nickname,
        nickname_key_of(nickname),
        icon_key_of(value),
        value["headwear_color"],
        value["accessory_color"],
        value["scarf_color"],
    )


EMPTY = (None, None, None, None, None, None)


@pytest.mark.parametrize(("kind", "before", "after", "body", "code"), CASES)
async def test_a_profile_that_matches_an_uncommitted_direct_write_is_503_and_saves_nothing(
    aapi: AnswerApi,
    auth_db: Any,
    kind: str,
    before: tuple[str, dict[str, int]] | None,
    after: tuple[str, dict[str, int]],
    body: dict[str, Any],
    code: str,
) -> None:
    me = aapi.person()
    row_id = await prepare_row(auth_db, before, aapi.clock())
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        async with auth_db.connect() as conn:
            tx = await conn.begin()
            try:
                await direct_write(conn, kind, row_id, after, aapi.clock())
                future = pool.submit(aapi.post_profile, me.token, body)
                try:
                    r: httpx.Response = await asyncio.wait_for(
                        asyncio.wrap_future(future), REQUEST_WAIT
                    )
                except TimeoutError:
                    pytest.fail(f"{REQUEST_WAIT}초 안에 응답하지 않았다(직접 쓰기를 기다림)")
                assert conn.in_transaction(), "직접 쓰기는 응답이 올 때까지 커밋되지 않았다"
            finally:
                await tx.rollback()
    finally:
        pool.shutdown(wait=True)
    assert_error(r, 503, "unavailable")
    # 실패한 요청은 아무것도 바꾸지 않는다.
    assert await stored(auth_db, me.user_id) == EMPTY
    assert aapi.get_profile(me.token).json() == {
        "nickname": None,
        "icon": None,
        "nickname_changeable_at": None,
        "icon_changeable": False,
    }
    # 직접 쓰기가 되돌려졌으니 같은 요청은 받아진다(503이 그 겹침 때문이었고 남은 잠금이 없다).
    again = aapi.post_profile(me.token, body)
    assert again.status_code == 201, again.text
    assert again.json() == {"nickname": body["nickname"], "icon": body["icon"]}
    assert await stored(auth_db, me.user_id) == expected_row(body["nickname"], body["icon"])


@pytest.mark.parametrize(("kind", "before", "after", "body", "code"), CASES)
async def test_a_profile_that_matches_a_committed_direct_write_is_409_and_saves_nothing(
    aapi: AnswerApi,
    auth_db: Any,
    kind: str,
    before: tuple[str, dict[str, int]] | None,
    after: tuple[str, dict[str, int]],
    body: dict[str, Any],
    code: str,
) -> None:
    me = aapi.person()
    row_id = await prepare_row(auth_db, before, aapi.clock())
    async with auth_db.begin() as conn:
        await direct_write(conn, kind, row_id, after, aapi.clock())
    r = aapi.post_profile(me.token, body)
    assert_error(r, 409, code)
    assert await stored(auth_db, me.user_id) == EMPTY
    assert aapi.get_profile(me.token).json() == {
        "nickname": None,
        "icon": None,
        "nickname_changeable_at": None,
        "icon_changeable": False,
    }
    # 이미 덮인 값은 새로 쓰지 않는다: 직접 쓴 행도 그대로다.
    assert await stored(auth_db, row_id) == expected_row(*after)
