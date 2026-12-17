"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/icon`" 숨김(#487).

> 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 아이콘 값·닉네임·`icon_key`, 다른 계정의
> `icon_holds` 행 값이 없다(쓰이는지는 요청의 비교 키를 조건으로 넣은 `EXISTS`의 참·거짓으로만
> 확인한다). 응답은 겹친 상대가 지금 쓰는 계정인지 잡아 둔 계정인지 알리지 않는다.

그래서 요청의 비교 키와 같은 값이라도 다른 계정의 행에서 온 `icon_key`·`icon_holds` 값이 결과
행에 나오면 실패로 본다. 단, 요청 뒤 그 비교 키가 보는 계정 자신의 지금 키이면(같은 키, 성공)
그 글자는 표지에서 뺀다(내 값).

판정은 `test_icon_candidates.py`·`test_nickname_select_leaks.py`와 같다: 요청 동안 앱이 실행한
SELECT를 같은 파라미터로 별도 연결에서 다시 실행하고, 결과 행에서 표지를 찾는다. 표지: 다른 계정의
`nickname`(대문자 포함), `nickname_key`(소문자), `icon_key`, 다른 계정이 잡아 둔 비교 키, 한 행의
정수 칸이 다른 계정의 아이콘 9개 값을 모두 품는지(`icon_values_in_rows`).
"""

from __future__ import annotations

import secrets
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import (
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    nickname_key_of,
    rerun_selects,
)
from tests.acceptance.support_icon_change import (
    change_ok,
    icon_hold_rows,
    insert_icon_holds,
    put_icon,
    set_tickets,
)
from tests.acceptance.support_icons import (
    icon,
    icon_from_key,
    icon_key_of,
    icon_values_in_rows,
    icons_do_not_contain_each_other,
)

# 계정마다 9개 값의 묶음이 서로를 품지 않는 아이콘(`outfit_color`는 7이 아니다).
ICONS = {
    role: icon(skin=a, hair_style=b, hair_color=c, headwear=d, headwear_color=e, accessory=1,
               accessory_color=f, outfit_color=g, scarf_color=h)
    for role, (a, b, c, d, e, f, g, h) in {
        "me": (4, 3, 7, 4, 6, 5, 6, 3),
        "user": (3, 2, 6, 3, 5, 4, 5, 2),
        "holder": (2, 1, 5, 2, 4, 3, 4, 1),
        "holder_now": (1, 0, 4, 1, 3, 2, 3, 0),
        "free": (0, 3, 3, 4, 2, 1, 2, 6),
        "my_new": (4, 2, 2, 3, 1, 0, 1, 5),
    }.items()
}  # fmt: skip
assert icons_do_not_contain_each_other(list(ICONS.values()))
# holder가 잡아 둔 키(풀리지 않은 것 둘, 풀린 것 하나). 9개 값은 두지 않는다(키만).
HELD = ["0.0.0.1.1.1.1.0", "0.0.0.1.2.1.2.0"]
RELEASED = "0.0.0.1.3.1.3.0"


def unique_nickname(role: str) -> str:
    nick = f"{role}Q{secrets.token_hex(4).upper()}Z"
    assert nickname_key_of(nick) != nick and nickname_key_of(nick) not in nick
    return nick


async def world(api: AnswerApi, engine: Any, clock: FakeClock) -> dict[str, Person]:
    me = api.person(unique_nickname("나"), icon=ICONS["me"])
    user = api.person(unique_nickname("쓰는"), icon=ICONS["user"])
    holder = api.person(unique_nickname("잡은"), icon=ICONS["holder"])
    change_ok(api, holder, ICONS["holder_now"], changeable_after=False)  # `holder` 아이콘을 잡아 둠
    await insert_icon_holds(engine, holder.user_id, HELD, clock() + timedelta(days=3))
    await insert_icon_holds(engine, holder.user_id, [RELEASED], clock() - timedelta(days=1))
    await set_tickets(engine, me.user_id, 3)
    return {"me": me, "user": user, "holder": holder}


def markers(people: dict[str, Person], *, exempt_key: str | None) -> dict[str, str]:
    out: dict[str, str] = {}
    for role in ("user", "holder"):
        p = people[role]
        assert p.nickname is not None and p.icon is not None
        out[p.nickname] = f"nickname of {role}"
        out[nickname_key_of(p.nickname)] = f"nickname_key of {role}"
        out[icon_key_of(p.icon)] = f"icon_key of {role}"
    out[icon_key_of(ICONS["holder"])] = "held key of holder (left by change)"
    for k in [*HELD, RELEASED]:
        out[k] = "held key of holder"
    if exempt_key is not None:
        out.pop(exempt_key, None)
    return out


SCENARIOS = [
    pytest.param("free", id="free-key-success"),
    pytest.param("user", id="other-current-key-taken"),
    pytest.param("held", id="other-held-key-taken"),
    pytest.param("left", id="key-other-left-taken"),
    pytest.param("released", id="released-hold-key-success"),
    pytest.param("same", id="same-key"),
    pytest.param("zero", id="zero-tickets"),
]


@pytest.mark.parametrize("scenario", SCENARIOS)
async def test_put_icon_selects_and_response_carry_no_other_accounts_icon_hold_or_nickname(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, scenario: str
) -> None:
    people = await world(aapi, auth_db, clock)
    me = people["me"]
    sent: dict[str, Any]
    if scenario == "free":
        sent = ICONS["free"]
    elif scenario == "user":
        sent = ICONS["user"]
    elif scenario == "held":
        sent = icon_from_key(HELD[0], scarf_color=5)
    elif scenario == "left":
        sent = ICONS["holder"]
    elif scenario == "released":
        sent = icon_from_key(RELEASED, scarf_color=5)
    elif scenario == "same":
        sent = {**ICONS["me"], "scarf_color": 0}
    else:
        await set_tickets(auth_db, me.user_id, 0)
        sent = ICONS["my_new"]
    with capture_app_sql() as captured:
        r = put_icon(aapi, me.token, {"icon": sent})
    expected = {
        "free": 200,
        "user": 409,
        "held": 409,
        "left": 409,
        "released": 200,
        "same": 200,
        "zero": 409,
    }[scenario]
    assert r.status_code == expected, r.text
    selects: list[Captured] = [c for c in captured if is_select(c.statement)]
    assert selects, "SELECT를 하나도 잡지 못했다(잡는 도구 확인)"
    rows = await rerun_selects(auth_db, selects)
    # 같은 키(내 지금 키)·성공한 키(이제 내 키)·풀린 키(이제 내 키)는 내 값이라 표지에서 뺀다.
    mine = icon_key_of(sent) if scenario in {"same", "free", "released"} else None
    marks = markers(people, exempt_key=mine)
    leaked = markers_in_rows(rows, set(marks))
    statements = [c.statement for c in selects]
    assert leaked == set(), ({marks[m] for m in leaked}, statements)
    others_icons = {
        "icon values of user": ICONS["user"],
        "icon values of holder": ICONS["holder_now"],
    }
    assert icon_values_in_rows(rows, others_icons) == set(), statements
    for m in markers(people, exempt_key=None):
        assert m not in r.text, (m, r.text)
    # 잡아 둔 행은 그대로(실패) 또는 내 행만 늘었다(성공).
    holds = await icon_hold_rows(auth_db)
    for k in [*HELD, icon_key_of(ICONS["holder"])]:
        assert holds[k][0] == people["holder"].user_id
