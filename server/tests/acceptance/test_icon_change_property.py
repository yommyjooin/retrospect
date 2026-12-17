"""성질: 어떤 순서의 `PUT /me/icon`·`POST /me/profile`·시간 흐름 뒤에도 서버는 계약을 옮긴 모델과
같게 답하고, 한 비교 키는 지금 아이콘과 잡아 둔 아이콘을 통틀어 많아야 한 계정의 것이다(#487).

계약: `docs/architecture/contracts/answers.md` "데이터"(#487 "한 비교 키는 ... 많아야 한 계정의
것이다. 어떤 요청이 끝난 뒤에도 이 규칙이 지켜진다"), "`PUT /me/icon`" 검사 순서와 성공 효과,
"`POST /me/profile`" ④⑥.

모델(`World`)은 계약 문장을 그대로 옮겼다(구현을 보지 않았다). 요청마다 상태 코드·응답 본문을 맞춰
보고, 끝날 때마다 DB의 아이콘·변경권·풀리지 않은 잡아 둔 아이콘이 모델과 같은지 본다. 풀린 잡아 둔
행을 언제 지우는지는 계약이 정하지 않으므로 풀리지 않은 행만 비교한다.

예시마다 같은 계정 다섯을 다시 쓴다(로그인 비용). 예시 처음에 시계를 31일 옮기고 다시 로그인한 뒤
계약 밖 SQL로 계정을 처음 상태로 되돌린다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    fetch_rows,
    nickname_key_of,
    run_sql,
    temp_nickname,
)
from tests.acceptance.support_icon_change import DAYS_30, named_icons, put_icon
from tests.acceptance.support_icons import (
    ICON_COLUMNS,
    ICON_KEYS,
    fresh_icon,
    icon_columns,
    icon_key_of,
    writable_icon_columns,
)

POOL = named_icons(5, outfit=4)
WAITS = [timedelta(microseconds=1), timedelta(days=1), DAYS_30, timedelta(days=31)]
PROPERTY_SETTINGS = settings(
    deadline=None,
    max_examples=25,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)


@dataclass
class Account:
    person: Person
    nickname: str | None
    icon: dict[str, int] | None
    tickets: int

    @property
    def key(self) -> str | None:
        return None if self.icon is None else icon_key_of(self.icon)


@dataclass
class World:
    accounts: list[Account]
    holds: dict[str, tuple[str, datetime]] = field(default_factory=dict)

    def taken_by_other(self, key: str, uid: str, now: datetime) -> bool:
        for a in self.accounts:
            if a.person.user_id != uid and a.key == key:
                return True
        hold = self.holds.get(key)
        return hold is not None and hold[0] != uid and now < hold[1]

    def put(self, a: Account, value: dict[str, int], now: datetime) -> tuple[int, Any]:
        uid = a.person.user_id
        if a.nickname is None:
            return 409, {"error": "profile_required"}
        key = icon_key_of(value)
        if key == a.key:
            return 200, {"icon": a.icon, "icon_changeable": a.tickets >= 1}
        if a.tickets == 0:
            return 409, {"error": "icon_change_unavailable"}
        if self.taken_by_other(key, uid, now):
            return 409, {"error": "icon_taken"}
        assert a.key is not None
        self.holds[a.key] = (uid, now + DAYS_30)
        own = self.holds.get(key)
        if own is not None and own[0] == uid and now < own[1]:
            del self.holds[key]
        a.icon = dict(value)
        a.tickets -= 1
        return 200, {"icon": a.icon, "icon_changeable": a.tickets >= 1}

    def profile(
        self, a: Account, nickname: str, value: dict[str, int], now: datetime
    ) -> tuple[int, Any]:
        if a.nickname is not None:
            if nickname_key_of(nickname) == nickname_key_of(a.nickname) and value == a.icon:
                return 200, {"nickname": a.nickname, "icon": a.icon}
            return 409, {"error": "profile_exists"}
        if self.taken_by_other(icon_key_of(value), a.person.user_id, now):
            return 409, {"error": "icon_taken"}
        a.nickname = nickname
        a.icon = dict(value)
        return 201, {"nickname": nickname, "icon": a.icon}

    def active_holds(self, now: datetime) -> dict[str, tuple[str, datetime]]:
        return {k: v for k, v in self.holds.items() if now < v[1]}


def reset(
    url: str, world: World, initial: list[tuple[str | None, dict[str, int] | None, int]]
) -> None:
    """계정을 처음 상태로 되돌린다(계약 밖). 비교 키 UNIQUE를 피하려고 먼저 빈 자리로 옮긴다."""
    run_sql(url, "DELETE FROM icon_holds")
    for a in world.accounts:
        parked = icon_columns(fresh_icon())
        sets = ", ".join(f"{c} = :{c}" for c in parked)
        run_sql(
            url,
            f"UPDATE users SET {sets} WHERE id = :id AND nickname IS NOT NULL",  # noqa: S608
            {**parked, "id": uuid.UUID(a.person.user_id)},
        )
    for a, (nick, value, n) in zip(world.accounts, initial, strict=True):
        params: dict[str, Any] = {"id": uuid.UUID(a.person.user_id), "n": n}
        if nick is None or value is None:
            nulls = ", ".join(
                f"{c} = NULL" for c in ("nickname", "nickname_key", *writable_icon_columns())
            )
            sql = f"UPDATE users SET {nulls}, icon_change_tickets = :n WHERE id = :id"  # noqa: S608
        else:
            cols = icon_columns(value)
            params.update(cols)
            params.update(nick=nick, nkey=nickname_key_of(nick))
            sets = ", ".join(f"{c} = :{c}" for c in cols)
            sql = (
                f"UPDATE users SET nickname = :nick, nickname_key = :nkey, {sets}, "  # noqa: S608
                "icon_change_tickets = :n WHERE id = :id"
            )
        run_sql(url, sql, params)
        a.nickname, a.icon, a.tickets = nick, (dict(value) if value else None), n
    world.holds.clear()


def db_state(url: str, world: World, now: datetime) -> tuple[Any, Any]:
    ids = [uuid.UUID(a.person.user_id) for a in world.accounts]
    cols = ", ".join([*ICON_COLUMNS, "icon_key", "icon_change_tickets"])
    rows = fetch_rows(url, f"SELECT id, {cols} FROM users WHERE id = ANY(:ids)", {"ids": ids})  # noqa: S608
    users: dict[str, Any] = {}
    for r in rows:
        values = r[1 : 1 + len(ICON_KEYS)]
        users[str(r[0])] = (
            None if values[0] is None else dict(zip(ICON_KEYS, values, strict=True)),
            r[1 + len(ICON_KEYS)],
            r[2 + len(ICON_KEYS)],
        )
    holds = {
        r[0]: (str(r[1]), r[2])
        for r in fetch_rows(url, "SELECT icon_key, user_id, release_at FROM icon_holds")
        if now < r[2]
    }
    return users, holds


def one_owner_per_key(url: str, now: datetime) -> dict[str, set[str]]:
    owners: dict[str, set[str]] = {}
    for key, uid in fetch_rows(url, "SELECT icon_key, id FROM users WHERE icon_key IS NOT NULL"):
        owners.setdefault(key, set()).add(str(uid))
    for key, uid, release in fetch_rows(
        url, "SELECT icon_key, user_id, release_at FROM icon_holds"
    ):
        if now < release:
            owners.setdefault(key, set()).add(str(uid))
    return {k: v for k, v in owners.items() if len(v) > 1}


OPS = st.lists(
    st.one_of(
        st.tuples(st.just("put"), st.integers(0, 4), st.integers(0, 4), st.integers(0, 7)),
        st.tuples(st.just("profile"), st.integers(0, 4), st.integers(0, 4), st.integers(0, 7)),
        st.tuples(st.just("wait"), st.integers(0, len(WAITS) - 1), st.just(0), st.just(0)),
    ),
    min_size=1,
    max_size=10,
)


def test_any_sequence_of_icon_requests_matches_the_contract_model_and_one_owner_per_key(
    aapi: AnswerApi, migrated: str, clock: FakeClock
) -> None:
    people = [aapi.person() for _ in range(5)]
    world = World([Account(p, None, None, 1) for p in people])

    @given(ops=OPS, start_tickets=st.lists(st.integers(0, 2), min_size=3, max_size=3))
    @PROPERTY_SETTINGS
    def check(ops: list[tuple[str, int, int, int]], start_tickets: list[int]) -> None:
        clock.advance(timedelta(days=31))
        for p in people:
            aapi.relogin(p)
        # 계정 0-2는 닉네임과 POOL[0-2] 아이콘, 3-4는 닉네임 짓기 전(변경권 1장).
        initial: list[tuple[str | None, dict[str, int] | None, int]] = [
            (f"모델{i}", POOL[i], start_tickets[i]) for i in range(3)
        ]
        initial += [(None, None, 1), (None, None, 1)]
        reset(migrated, world, initial)
        for step, (kind, who, idx, scarf) in enumerate(ops):
            if kind == "wait":
                clock.advance(WAITS[who])
                if WAITS[who] >= timedelta(days=1):
                    for p in people:
                        aapi.relogin(p)
                continue
            a = world.accounts[who]
            value = {**POOL[idx], "scarf_color": scarf}
            now = clock()
            if kind == "put":
                r = put_icon(aapi, a.person.token, {"icon": value})
                expected = world.put(a, value, now)
            else:
                nick = a.nickname if a.nickname is not None else temp_nickname()
                r = aapi.post_profile(a.person.token, {"nickname": nick, "icon": value})
                expected = world.profile(a, nick, value, now)
            assert (r.status_code, r.json()) == expected, (step, kind, who, idx, ops)
            users, holds = db_state(migrated, world, now)
            for acc in world.accounts:
                assert users[acc.person.user_id] == (acc.icon, acc.key, acc.tickets), (step, ops)
            assert holds == world.active_holds(now), (step, ops)
            assert one_owner_per_key(migrated, now) == {}, (step, ops)

    check()
