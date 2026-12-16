"""얼굴 바꾸기(#487) 인수 테스트 도우미.

계약: `docs/architecture/contracts/answers.md` "데이터"(`User.icon_change_tickets`, `icon_holds`),
"`GET /me/profile`"(`icon_changeable`), "`PUT /me/icon`", "`POST /me/icon-candidates`",
"`POST /me/profile`" ⑥(잡아 둔 아이콘).

기대값은 계약 문장을 그대로 옮긴 이 모듈의 함수로 계산한다(구현을 보지 않았다). DB는 계약에 이름이
나온 것만 읽고 쓴다: `users.id`·`nickname`·`nickname_key`·아이콘 9개 열·`icon_key`·
`icon_change_tickets`, `icon_holds.icon_key`·`user_id`·`release_at`.

변경권 2장 이상은 API로 만들 수 없다(계약: 어느 엔드포인트도 늘리지 않는다). 그래서 테스트가 DB에
직접 넣는다(`set_tickets`).
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Mapping
from datetime import datetime, timedelta
from typing import Any

import httpx

from tests.acceptance.support import FakeClock, _auth_headers
from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_icons import ICON_COLUMNS, ICON_KEYS, icon, icon_key_of

__all__ = [
    "DAYS_30",
    "PROFILE_KEYS",
    "IconTimeline",
    "active_icon_holds",
    "change_ok",
    "icon_hold_rows",
    "icon_owners",
    "insert_icon_holds",
    "named_icons",
    "profile_full",
    "put_icon",
    "put_icon_raw",
    "set_tickets",
    "stored_icon",
    "tickets",
]

# 계약: "30일"은 정확히 30 x 86400초다.
DAYS_30 = timedelta(seconds=30 * 86400)

# 계약 "`GET /me/profile`"(#76 2a, 2b, #487): 키는 정확히 이것뿐이다. 변경권 장수는 나오지 않는다.
PROFILE_KEYS = frozenset({"nickname", "icon", "nickname_changeable_at", "icon_changeable"})


def named_icons(n: int, *, outfit: int = 3) -> list[dict[str, int]]:
    """손으로 정한 서로 다른 비교 키의 아이콘 `n`개(`outfit_color`는 7이 아니다)."""
    assert outfit != 7 and n <= 5 * 4 * 8
    out: list[dict[str, int]] = []
    for i in range(n):
        out.append(
            icon(
                skin=i % 5,
                hair_style=(i // 5) % 4,
                hair_color=(i // 20) % 8,
                headwear=2,
                headwear_color=(i * 3) % 8,
                accessory=1,
                accessory_color=(i * 5) % 8,
                outfit_color=outfit,
                scarf_color=(i * 7) % 8,
            )
        )
    assert len({icon_key_of(v) for v in out}) == n
    return out


# ---------------------------------------------------------------- HTTP


def put_icon(
    api: AnswerApi, token: str | None, body: object, *, authorization: str | None = None
) -> httpx.Response:
    """`PUT /me/icon`(#487)."""
    return api._keep(
        api.client.put("/me/icon", json=body, headers=_auth_headers(token, authorization))
    )


def put_icon_raw(
    api: AnswerApi, token: str | None, content: bytes, *, authorization: str | None = None
) -> httpx.Response:
    headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
    return api._keep(api.client.put("/me/icon", content=content, headers=headers))


def change_ok(
    api: AnswerApi, p: Person, value: Mapping[str, int], *, changeable_after: bool
) -> dict[str, Any]:
    """`PUT /me/icon`이 `200 {"icon": value, "icon_changeable": changeable_after}`인지 본다."""
    r = put_icon(api, p.token, {"icon": dict(value)})
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    assert body == {"icon": dict(value), "icon_changeable": changeable_after}, body
    p.icon = dict(value)
    return body


def profile_full(api: AnswerApi, p: Person) -> dict[str, Any]:
    """`GET /me/profile` 200. 키가 정확히 `PROFILE_KEYS`이고 `icon_changeable`은 JSON bool."""
    r = api.get_profile(p.token)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    assert set(body) == PROFILE_KEYS, sorted(body)
    assert type(body["icon_changeable"]) is bool, body
    return body


# ---------------------------------------------------------------- DB (계약 이름만)


async def tickets(engine: Any, user_id: str) -> int:
    from sqlalchemy import text

    async with engine.connect() as conn:
        value = (
            await conn.execute(
                text("SELECT icon_change_tickets FROM users WHERE id = :id"),
                {"id": uuid.UUID(user_id)},
            )
        ).scalar_one()
    assert type(value) is int, value
    return value


async def set_tickets(engine: Any, user_id: str, n: int) -> None:
    """변경권 장수를 계약 밖에서 정한다(이벤트로 늘리는 길은 계약 밖)."""
    from sqlalchemy import text

    async with engine.begin() as conn:
        result = await conn.execute(
            text("UPDATE users SET icon_change_tickets = :n WHERE id = :id"),
            {"n": n, "id": uuid.UUID(user_id)},
        )
        assert result.rowcount == 1


async def stored_icon(engine: Any, user_id: str) -> tuple[dict[str, int] | None, str | None]:
    """DB의 (9개 값, `icon_key`). 아이콘이 없으면 (None, None)."""
    from sqlalchemy import text

    cols = ", ".join([*ICON_COLUMNS, "icon_key"])
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                text(f"SELECT {cols} FROM users WHERE id = :id"),  # noqa: S608
                {"id": uuid.UUID(user_id)},
            )
        ).one()
    values = tuple(row)
    if values[0] is None:
        assert all(v is None for v in values), values
        return None, None
    return dict(zip(ICON_KEYS, values[:-1], strict=True)), values[-1]


async def icon_hold_rows(
    engine: Any, user_id: str | None = None
) -> dict[str, tuple[str, datetime]]:
    """`icon_holds`의 행 전부(풀린 행 포함). 비교 키 -> (user_id, release_at)."""
    from sqlalchemy import text

    sql = "SELECT icon_key, user_id, release_at FROM icon_holds"
    params: dict[str, Any] = {}
    if user_id is not None:
        sql += " WHERE user_id = :id"
        params["id"] = uuid.UUID(user_id)
    async with engine.connect() as conn:
        rows = (await conn.execute(text(sql), params)).all()
    return {r[0]: (str(r[1]), r[2]) for r in rows}


async def active_icon_holds(
    engine: Any, now: datetime, user_id: str | None = None
) -> dict[str, tuple[str, datetime]]:
    """계약: `clock() < release_at`인 행만 잡아 둔 아이콘이다."""
    return {k: v for k, v in (await icon_hold_rows(engine, user_id)).items() if now < v[1]}


async def icon_owners(engine: Any, now: datetime) -> dict[str, set[str]]:
    """비교 키 -> 그 키를 지금 아이콘이나 (풀리지 않은) 잡아 둔 아이콘으로 가진 계정들."""
    from sqlalchemy import text

    out: dict[str, set[str]] = {}
    async with engine.connect() as conn:
        rows = (
            await conn.execute(text("SELECT icon_key, id FROM users WHERE icon_key IS NOT NULL"))
        ).all()
    for key, uid in rows:
        out.setdefault(key, set()).add(str(uid))
    for key, (uid, _) in (await active_icon_holds(engine, now)).items():
        out.setdefault(key, set()).add(uid)
    return out


async def insert_icon_holds(
    engine: Any, user_id: str, keys: Iterable[str], release_at: datetime
) -> None:
    """`user_id`가 `keys`를 `release_at`까지 잡아 둔 행을 계약 밖에서 넣는다."""
    from sqlalchemy import text

    rows = [{"u": uuid.UUID(user_id), "k": k, "r": release_at} for k in keys]
    if rows:
        async with engine.begin() as conn:
            await conn.execute(
                text("INSERT INTO icon_holds (user_id, icon_key, release_at) VALUES (:u, :k, :r)"),
                rows,
            )


# ---------------------------------------------------------------- 시계와 세션


class IconTimeline:
    """시계를 옮기고, 세션이 곧 만료될 계정은 경계보다 2분 앞에서 다시 로그인한다.

    세션은 발급 + 30일에 만료된다(auth 계약). 30일 경계를 보는 테스트가 쓴다.
    """

    def __init__(self, api: AnswerApi, clock: FakeClock) -> None:
        self.api = api
        self.clock = clock
        self.issued: dict[str, datetime] = {}

    def person(self, nickname: str | None = None, *, icon: dict[str, int] | None = None) -> Person:
        p = self.api.person(nickname, icon=icon)
        self.issued[p.user_id] = self.clock()
        return p

    def at(self, when: datetime, *people: Person) -> datetime:
        for p in people:
            if when - self.issued[p.user_id] >= timedelta(days=29):
                self.clock.set(when - timedelta(minutes=2))
                self.api.relogin(p)
                self.issued[p.user_id] = self.clock()
        return self.clock.set(when)
