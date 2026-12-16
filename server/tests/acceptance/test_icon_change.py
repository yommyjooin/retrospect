"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/icon`"(#487, 얼굴 바꾸기),
"`GET /me/profile`"의 `icon_changeable`, "`POST /me/profile`" ⑥(잡아 둔 아이콘), "데이터"의
`User.icon_change_tickets`·`icon_holds`, "공개 이름"(#487).
요구사항: `docs/product/requirements/person-icon-nickname.md` G절.

검사 순서(앞에서 걸리면 뒤는 보지 않는다. 걸린 요청은 아무것도 바꾸지 않는다):
1. 닉네임이 `NULL`이면 본문 검사보다 먼저 `409 profile_required`.
2. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`.
3. `icon`이 `Icon`이 아니면 `400 invalid_icon`.
4. `icon_key_of(icon)`이 지금 `icon_key`와 같으면 `200`(저장된 9개 값, 아무것도 바꾸지 않음).
   변경권 검사보다 먼저다.
5. 변경권이 0이면 `409 icon_change_unavailable`.
6. 다른 계정의 `icon_key`이거나 다른 계정이 잡아 둔 아이콘이면 `409 icon_taken`. 자신이 잡아 둔
   아이콘은 걸리지 않는다.
성공(4 말고): 9개 열을 바꾸고, 변경권을 1 줄이고, 떠나는 키를 `release_at = clock() + 30일`로 잡아
두고(이미 자신이 잡아 둔 키면 `release_at`만 새로), 새 키가 자신이 잡아 둔 키였으면 그 행을 지운다.
응답(4·성공): `{"icon": Icon, "icon_changeable": bool}`.

변경권 2장 이상은 DB에 직접 넣는다(`set_tickets`). 동시성은 `test_icon_change_race.py`, SELECT 결과
행은 `test_icon_change_leaks.py`, 모델과 맞춰 보는 성질은 `test_icon_change_property.py`, 후보는
`test_icon_change_candidates.py`, 마이그레이션은 `test_icon_change_migration.py`.
"""

from __future__ import annotations

import json
import uuid
from datetime import timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
    temp_nickname,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_icon_change import (
    DAYS_30,
    IconTimeline,
    active_icon_holds,
    change_ok,
    icon_hold_rows,
    insert_icon_holds,
    named_icons,
    profile_full,
    put_icon,
    put_icon_raw,
    set_tickets,
    stored_icon,
    tickets,
)
from tests.acceptance.support_icons import (
    ICON_KEYS,
    ICON_PARTS,
    icon,
    icon_key_of,
    is_valid_icon,
)

SEC = timedelta(seconds=1)
DAY = timedelta(days=1)
K = named_icons(8)  # 서로 다른 비교 키 8개(`outfit_color` 3)
PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)


def same_key_variant(value: dict[str, int], **changes: int) -> dict[str, int]:
    """비교 키가 같고 9개 값은 다른 아이콘(목도리 색, 없음인 부위의 색만 바꾼다)."""
    out = {**value, **changes}
    assert icon_key_of(out) == icon_key_of(value) and out != value
    return out


async def unchanged(
    engine: Any, p: Person, value: dict[str, int] | None, n: int, holds: dict[str, Any]
) -> None:
    """계정의 아이콘·변경권·잡아 둔 아이콘 전부가 그대로다."""
    assert await stored_icon(engine, p.user_id) == (
        (value, icon_key_of(value)) if value is not None else (None, None)
    )
    assert await tickets(engine, p.user_id) == n
    assert await icon_hold_rows(engine) == holds


@pytest.fixture
def tl(aapi: AnswerApi, clock: FakeClock) -> IconTimeline:
    return IconTimeline(aapi, clock)


# ---------------------------------------------------------------- 인증


NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
async def test_put_icon_without_a_valid_login_is_401_before_the_body(
    aapi: AnswerApi, auth_db: Any, authorization: str | None
) -> None:
    me = aapi.person("나야", icon=K[0])
    assert_unauthorized(put_icon_raw(aapi, None, b"{", authorization=authorization))
    assert_unauthorized(put_icon(aapi, None, {"icon": K[1]}, authorization=authorization))
    await unchanged(auth_db, me, K[0], 1, {})


async def test_put_icon_with_another_accounts_session_changes_only_that_account(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 권한 검사 누락이면 남의 세션으로 내 변경권이 줄어든다.
    me = aapi.person("나야", icon=K[0])
    other = aapi.person("남", icon=K[1])
    change_ok(aapi, other, K[2], changeable_after=False)
    assert await stored_icon(auth_db, me.user_id) == (K[0], icon_key_of(K[0]))
    assert await tickets(auth_db, me.user_id) == 1
    assert await tickets(auth_db, other.user_id) == 0
    assert set(await icon_hold_rows(auth_db, me.user_id)) == set()
    assert profile_full(aapi, me)["icon_changeable"] is True
    assert profile_full(aapi, me)["icon"] == K[0]
    change_ok(aapi, me, K[3], changeable_after=False)


# ---------------------------------------------------------------- 1. profile_required


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{", id="broken-json"),
        pytest.param(b"[]", id="array"),
        pytest.param(b"null", id="null"),
        pytest.param(b"{}", id="icon-missing"),
        pytest.param(json.dumps({"icon": {**K[0], "skin": 5}}).encode(), id="invalid-icon"),
        pytest.param(json.dumps({"icon": K[0]}).encode(), id="valid-icon"),
    ],
)
async def test_without_a_nickname_put_icon_is_409_profile_required_before_any_body_check(
    aapi: AnswerApi, auth_db: Any, content: bytes
) -> None:
    p = aapi.person()
    assert_error(put_icon_raw(aapi, p.token, content), 409, "profile_required")
    await unchanged(auth_db, p, None, 1, {})
    body = profile_full(aapi, p)
    assert body == {
        "nickname": None,
        "icon": None,
        "nickname_changeable": False,
        "icon_changeable": False,
    }
    # 나중에 처음 짓기는 그대로 된다(변경권도 그대로).
    r = aapi.post_profile(p.token, {"nickname": "나중", "icon": K[0]})
    assert r.status_code == 201, r.text
    assert await tickets(auth_db, p.user_id) == 1


# ---------------------------------------------------------------- 2. invalid_body


BAD_BODIES = [
    pytest.param(b"", id="empty"),
    pytest.param(b"{", id="broken-json"),
    pytest.param(b"[]", id="array"),
    pytest.param(b"null", id="null"),
    pytest.param(b'"icon"', id="string"),
    pytest.param(b"1", id="number"),
    pytest.param(json.dumps([{"icon": K[1]}]).encode(), id="array-of-object"),
]


@pytest.mark.parametrize("zero", [False, True], ids=["one-ticket", "zero-tickets"])
@pytest.mark.parametrize("content", BAD_BODIES)
async def test_a_body_that_is_not_a_json_object_is_400_invalid_body_before_the_ticket_check(
    aapi: AnswerApi, auth_db: Any, content: bytes, zero: bool
) -> None:
    p = aapi.person("나야", icon=K[0])
    n = 0 if zero else 1
    await set_tickets(auth_db, p.user_id, n)
    assert_error(put_icon_raw(aapi, p.token, content), 400, "invalid_body")
    await unchanged(auth_db, p, K[0], n, {})


# ---------------------------------------------------------------- 3. invalid_icon


def _with(**changes: object) -> dict[str, object]:
    out: dict[str, object] = dict(K[1])
    out.update(changes)
    return out


def _without(key: str) -> dict[str, object]:
    out: dict[str, object] = dict(K[1])
    del out[key]
    return out


MISSING = object()
BAD_ICONS = [
    pytest.param(MISSING, id="icon-missing"),
    pytest.param(None, id="icon-null"),
    pytest.param([0] * 9, id="icon-array"),
    pytest.param(icon_key_of(K[1]), id="icon-key-string"),
    pytest.param(_without("scarf_color"), id="scarf-color-missing"),
    pytest.param(_with(hat=0), id="extra-key"),
    pytest.param(_with(accessory=True), id="true-for-accessory"),
    pytest.param(_with(skin=False), id="false-for-skin"),
    pytest.param(_with(skin=1.0), id="float-1.0"),
    pytest.param(_with(skin="1"), id="string-1"),
    pytest.param(_with(skin=None), id="null-value"),
    pytest.param(_with(hair_color=-1), id="negative"),
    pytest.param(_with(skin=5), id="skin-5-one-past-max"),
    pytest.param(_with(scarf_color=8), id="scarf-8-one-past-max"),
    pytest.param(_with(outfit_color=2**64), id="huge"),
]


@pytest.mark.parametrize("zero", [False, True], ids=["one-ticket", "zero-tickets"])
@pytest.mark.parametrize("value", BAD_ICONS)
async def test_an_icon_that_is_not_nine_integers_in_range_is_400_invalid_icon_before_tickets(
    aapi: AnswerApi, auth_db: Any, value: object, zero: bool
) -> None:
    p = aapi.person("나야", icon=K[0])
    n = 0 if zero else 1
    await set_tickets(auth_db, p.user_id, n)
    body: dict[str, object] = {}
    if value is not MISSING:
        body["icon"] = value
    content = json.dumps(body).encode()
    if isinstance(value, dict) and isinstance(value.get("skin"), float):
        assert b'"skin": 1.0' in content  # JSON 소수 표기 그대로 보낸다
    assert_error(put_icon_raw(aapi, p.token, content), 400, "invalid_icon")
    await unchanged(auth_db, p, K[0], n, {})


JUNK = st.sampled_from([True, False, 0.0, 1.0, "0", "1", None, [0], {"v": 0}, 2**31])


@st.composite
def icon_like(draw: st.DrawFn) -> dict[str, object]:
    """맞는 아이콘에서 0~2개 값을 범위 끝·바로 밖·정수 아닌 값으로 바꾼다.

    가끔 키를 빼거나 더한다.
    """
    out: dict[str, object] = {k: draw(st.integers(0, n - 1)) for k, n in ICON_PARTS}
    for _ in range(draw(st.integers(0, 2))):
        key = draw(st.sampled_from(ICON_KEYS))
        n = dict(ICON_PARTS)[key]
        out[key] = draw(st.one_of(st.sampled_from([-1, 0, n - 1, n]), JUNK))
    if draw(st.integers(0, 9)) == 0:
        del out[draw(st.sampled_from(ICON_KEYS))]
    if draw(st.integers(0, 9)) == 0:
        out[draw(st.sampled_from(["hat", "SKIN", "icon_key", "scarf"]))] = 0
    return out


async def test_with_zero_tickets_any_icon_is_400_if_malformed_200_if_same_key_else_409(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 변경권 0장인 계정은 어떤 요청으로도 바뀌지 않는다: 형식이 틀리면 400, 같은 비교 키면
    # 200(저장된 값), 그 밖은 409 icon_change_unavailable.
    saved = icon(skin=4, hair_style=3, hair_color=7, headwear=0, headwear_color=7, accessory=0,
                 accessory_color=7, outfit_color=6, scarf_color=7)  # fmt: skip
    p = aapi.person("판정", icon=saved)
    await set_tickets(auth_db, p.user_id, 0)

    @given(value=icon_like())
    @example(value=dict(saved))
    @example(value={**saved, "scarf_color": 0})
    @example(value={**saved, "headwear_color": 0, "accessory_color": 1})
    @example(value={**saved, "skin": 5})
    @example(value={**saved, "skin": 0})
    @example(value={**saved, "headwear": 1})
    @settings(PROPERTY_SETTINGS, max_examples=150)
    def check(value: dict[str, object]) -> None:
        r = put_icon(aapi, p.token, {"icon": value})
        if not is_valid_icon(value):
            assert_error(r, 400, "invalid_icon")
        elif icon_key_of(value) == icon_key_of(saved):  # type: ignore[arg-type]
            assert r.status_code == 200, (value, r.text)
            assert r.json() == {"icon": saved, "icon_changeable": False}
        else:
            assert_error(r, 409, "icon_change_unavailable")

    check()
    await unchanged(auth_db, p, saved, 0, {})


async def test_other_keys_in_the_body_are_ignored_and_the_nickname_does_not_change(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("나는나", icon=K[0])
    r = put_icon(aapi, p.token, {"icon": K[1], "nickname": "바뀜", "icon_change_tickets": 9})
    assert r.status_code == 200, r.text
    assert r.json() == {"icon": K[1], "icon_changeable": False}
    body = profile_full(aapi, p)
    assert (body["nickname"], body["icon"], body["nickname_changeable"]) == ("나는나", K[1], True)
    assert aapi.get_nickname(p.token).json() == {"nickname": "나는나"}
    assert await tickets(auth_db, p.user_id) == 0


# ---------------------------------------------------------------- 4. 같은 비교 키


async def test_sending_the_current_icon_again_is_200_and_spends_nothing_and_holds_nothing(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("나야", icon=K[0])
    for _ in range(3):
        r = put_icon(aapi, p.token, {"icon": K[0]})
        assert r.status_code == 200, r.text
        assert r.json() == {"icon": K[0], "icon_changeable": True}
    await unchanged(auth_db, p, K[0], 1, {})
    assert profile_full(aapi, p)["icon_changeable"] is True


SAME_KEY_VARIANTS = [
    pytest.param({"scarf_color": 0}, id="scarf-only"),
    pytest.param({"headwear_color": 6}, id="none-headwear-color"),
    pytest.param({"accessory_color": 2}, id="none-accessory-color"),
    pytest.param(
        {"headwear_color": 1, "accessory_color": 1, "scarf_color": 3}, id="all-non-key-values"
    ),
]


@pytest.mark.parametrize("changes", SAME_KEY_VARIANTS)
async def test_the_same_comparison_key_with_other_non_key_values_is_200_and_saves_nothing(
    aapi: AnswerApi, auth_db: Any, changes: dict[str, int]
) -> None:
    # 저장된 아이콘: 모자·장신구가 없음이고 그 색 값은 0이 아니다.
    saved = icon(skin=1, hair_style=2, hair_color=3, headwear=0, headwear_color=4, accessory=0,
                 accessory_color=5, outfit_color=2, scarf_color=6)  # fmt: skip
    sent = same_key_variant(saved, **changes)
    p = aapi.person("나야", icon=saved)
    r = put_icon(aapi, p.token, {"icon": sent})
    assert r.status_code == 200, r.text
    assert r.json() == {"icon": saved, "icon_changeable": True}  # 저장된 9개 값
    await unchanged(auth_db, p, saved, 1, {})
    assert profile_full(aapi, p)["icon"] == saved


async def test_the_same_key_is_200_even_with_zero_tickets(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person("나야", icon=K[0])
    await set_tickets(auth_db, p.user_id, 0)
    r = put_icon(
        aapi, p.token, {"icon": same_key_variant(K[0], scarf_color=(K[0]["scarf_color"] + 1) % 8)}
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"icon": K[0], "icon_changeable": False}
    await unchanged(auth_db, p, K[0], 0, {})


async def test_a_retry_of_a_change_that_already_happened_is_200_and_does_not_renew_the_hold(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    # 응답을 못 받고 다시 보낸 요청: 변경권 0장이어도 200, 변경권을 두 번 쓰지 않는다.
    p = aapi.person("나야", icon=K[0])
    t = clock()
    change_ok(aapi, p, K[1], changeable_after=False)
    holds = {icon_key_of(K[0]): (p.user_id, t + DAYS_30)}
    assert await icon_hold_rows(auth_db) == holds
    clock.advance(5 * DAY)
    for _ in range(2):
        r = put_icon(aapi, p.token, {"icon": K[1]})
        assert r.status_code == 200, r.text
        assert r.json() == {"icon": K[1], "icon_changeable": False}
    await unchanged(auth_db, p, K[1], 0, holds)


# ---------------------------------------------------------------- 5. 변경권 0장


async def test_with_zero_tickets_a_new_icon_is_409_icon_change_unavailable_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("나야", icon=K[0])
    await set_tickets(auth_db, p.user_id, 0)
    assert_error(put_icon(aapi, p.token, {"icon": K[1]}), 409, "icon_change_unavailable")
    await unchanged(auth_db, p, K[0], 0, {})
    assert profile_full(aapi, p)["icon"] == K[0]
    # 그 키는 잡히지 않았다: 다른 계정이 쓸 수 있다.
    other = aapi.person()
    r = aapi.post_profile(other.token, {"nickname": "남", "icon": K[1]})
    assert r.status_code == 201, r.text


@pytest.mark.parametrize("holder_kind", ["current", "held"])
async def test_icon_change_unavailable_comes_before_icon_taken(
    aapi: AnswerApi, auth_db: Any, holder_kind: str
) -> None:
    p = aapi.person("나야", icon=K[0])
    other = aapi.person("남", icon=K[1])
    if holder_kind == "held":
        change_ok(aapi, other, K[2], changeable_after=False)  # 남이 K1을 잡아 둔다
    holds = await icon_hold_rows(auth_db)
    await set_tickets(auth_db, p.user_id, 0)
    assert_error(put_icon(aapi, p.token, {"icon": K[1]}), 409, "icon_change_unavailable")
    await unchanged(auth_db, p, K[0], 0, holds)


# ---------------------------------------------------------------- 6. icon_taken


@pytest.mark.parametrize("variant", ["exact", "same-key-other-scarf"])
async def test_another_accounts_current_key_is_409_icon_taken_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, variant: str
) -> None:
    p = aapi.person("나야", icon=K[0])
    other = aapi.person("남", icon=K[1])
    sent = (
        K[1]
        if variant == "exact"
        else same_key_variant(K[1], scarf_color=(K[1]["scarf_color"] + 3) % 8)
    )
    assert_error(put_icon(aapi, p.token, {"icon": sent}), 409, "icon_taken")
    await unchanged(auth_db, p, K[0], 1, {})
    assert await stored_icon(auth_db, other.user_id) == (K[1], icon_key_of(K[1]))
    # 실패는 변경권을 쓰지 않았다.
    change_ok(aapi, p, K[2], changeable_after=False)


async def test_another_accounts_held_key_is_409_icon_taken_with_the_same_response_as_a_current_key(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("나야", icon=K[0])
    holder = aapi.person("잡은이", icon=K[1])
    user = aapi.person("쓰는이", icon=K[2])
    change_ok(aapi, holder, K[3], changeable_after=False)  # holder가 K1을 잡아 둔다
    holds = await icon_hold_rows(auth_db)
    assert set(holds) == {icon_key_of(K[1])}
    held = put_icon(aapi, p.token, {"icon": K[1]})
    current = put_icon(aapi, p.token, {"icon": K[2]})
    assert_error(held, 409, "icon_taken")
    assert_error(current, 409, "icon_taken")
    # 응답은 겹친 상대가 지금 쓰는 계정인지 잡아 둔 계정인지 알리지 않는다.
    assert comparable(held) == comparable(current)
    await unchanged(auth_db, p, K[0], 1, holds)
    assert await stored_icon(auth_db, user.user_id) == (K[2], icon_key_of(K[2]))


async def test_ones_own_held_key_is_not_taken_and_changing_back_deletes_that_hold(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    p = aapi.person("나야", icon=K[0])
    await set_tickets(auth_db, p.user_id, 2)
    t1 = clock()
    change_ok(aapi, p, K[1], changeable_after=True)
    assert await icon_hold_rows(auth_db) == {icon_key_of(K[0]): (p.user_id, t1 + DAYS_30)}
    t2 = clock.advance(3 * DAY)
    # 자신이 잡아 둔 K0으로 되돌린다. 변경권 한 장을 쓴다. 목도리 색이 달라도 같은 키다.
    back = same_key_variant(K[0], scarf_color=(K[0]["scarf_color"] + 1) % 8)
    change_ok(aapi, p, back, changeable_after=False)
    assert await icon_hold_rows(auth_db) == {icon_key_of(K[1]): (p.user_id, t2 + DAYS_30)}
    assert await stored_icon(auth_db, p.user_id) == (back, icon_key_of(K[0]))
    assert await tickets(auth_db, p.user_id) == 0


@pytest.mark.parametrize(
    ("offset", "free"),
    [
        pytest.param(timedelta(0), True, id="release-at-now"),
        pytest.param(-ONE_US, True, id="release-at-1us-ago"),
        pytest.param(ONE_US, False, id="release-at-1us-later"),
    ],
)
async def test_another_accounts_hold_row_blocks_the_key_only_while_now_is_before_release_at(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, offset: timedelta, free: bool
) -> None:
    p = aapi.person("나야", icon=K[0])
    holder = aapi.person("잡은이", icon=K[1])
    await insert_icon_holds(auth_db, holder.user_id, [icon_key_of(K[2])], clock() + offset)
    r = put_icon(aapi, p.token, {"icon": K[2]})
    if free:
        assert r.status_code == 200, r.text
        assert r.json() == {"icon": K[2], "icon_changeable": False}
        assert await stored_icon(auth_db, p.user_id) == (K[2], icon_key_of(K[2]))
        # 끝난 뒤 K2는 내 지금 아이콘이고, 풀리지 않은 잡아 둔 행으로는 누구의 것도 아니다.
        active = await active_icon_holds(auth_db, clock())
        assert icon_key_of(K[2]) not in active
        assert active[icon_key_of(K[0])] == (p.user_id, clock() + DAYS_30)
    else:
        assert_error(r, 409, "icon_taken")
        await unchanged(
            auth_db, p, K[0], 1, {icon_key_of(K[2]): (holder.user_id, clock() + offset)}
        )


# ---------------------------------------------------------------- 성공의 효과


async def test_a_change_saves_all_nine_values_spends_one_ticket_and_holds_the_old_key_for_30_days(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    other = aapi.person("남", icon=K[5])
    p = aapi.person("나야", icon=K[0])
    assert await tickets(auth_db, p.user_id) == 1
    # 없음(0)인 부위의 색(6, 2)도 받은 그대로 저장·응답한다.
    new = icon(skin=3, hair_style=0, hair_color=5, headwear=0, headwear_color=6, accessory=0,
               accessory_color=2, outfit_color=1, scarf_color=4)  # fmt: skip
    t = clock()
    r = put_icon(aapi, p.token, {"icon": new})
    assert r.status_code == 200, r.text
    assert r.json() == {"icon": new, "icon_changeable": False}
    assert await stored_icon(auth_db, p.user_id) == (new, "3.0.5.0.-.0.-.1")
    assert await tickets(auth_db, p.user_id) == 0
    assert await icon_hold_rows(auth_db) == {icon_key_of(K[0]): (p.user_id, t + DAYS_30)}
    # 새로고침 뒤에도 새 값이다. 닉네임은 그대로다.
    assert profile_full(aapi, p) == {
        "nickname": "나야",
        "icon": new,
        "nickname_changeable": True,  # 닉네임 변경권은 따로 센다
        "icon_changeable": False,
    }
    # 다른 계정은 그대로다.
    assert profile_full(aapi, other)["icon"] == K[5]
    assert await tickets(auth_db, other.user_id) == 1
    # 다시 바꾸려는 요청은 거절된다.
    assert_error(put_icon(aapi, p.token, {"icon": K[1]}), 409, "icon_change_unavailable")


async def test_with_two_tickets_two_changes_hold_both_old_keys_and_changeable_turns_false_last(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    p = aapi.person("나야", icon=K[0])
    await set_tickets(auth_db, p.user_id, 2)
    assert profile_full(aapi, p)["icon_changeable"] is True
    t1 = clock()
    change_ok(aapi, p, K[1], changeable_after=True)
    assert profile_full(aapi, p)["icon_changeable"] is True
    assert await tickets(auth_db, p.user_id) == 1
    t2 = clock.advance(DAY)
    change_ok(aapi, p, K[2], changeable_after=False)
    assert profile_full(aapi, p)["icon_changeable"] is False
    assert await tickets(auth_db, p.user_id) == 0
    assert await icon_hold_rows(auth_db) == {
        icon_key_of(K[0]): (p.user_id, t1 + DAYS_30),
        icon_key_of(K[1]): (p.user_id, t2 + DAYS_30),
    }


async def test_leaving_a_key_whose_released_hold_belonged_to_another_account_holds_it_for_me(
    tl: IconTimeline, auth_db: Any
) -> None:
    api = tl.api
    b = tl.person("비", icon=K[0])
    a = tl.person()
    t1 = api.clock()
    change_ok(api, b, K[1], changeable_after=False)  # B가 K0을 t1 + 30일까지 잡아 둔다
    t2 = tl.at(t1 + DAYS_30, a, b)  # 풀렸다(행은 남아 있을 수 있다)
    r = api.post_profile(a.token, {"nickname": "에이", "icon": K[0]})
    assert r.status_code == 201, r.text
    t3 = tl.at(t2 + DAY, a)
    change_ok(api, a, K[2], changeable_after=False)  # A가 K0을 떠난다
    holds = await icon_hold_rows(auth_db)
    assert holds[icon_key_of(K[0])] == (a.user_id, t3 + DAYS_30)
    # 이제 B는 K0을 쓸 수 없다(A가 잡아 둔 아이콘).
    await set_tickets(auth_db, b.user_id, 1)
    tl.at(t3 + SEC, b)
    assert_error(put_icon(api, b.token, {"icon": K[0]}), 409, "icon_taken")


async def test_leaving_a_key_again_whose_own_hold_was_released_renews_that_hold(
    tl: IconTimeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("에이", icon=K[0])
    await set_tickets(auth_db, a.user_id, 3)
    t1 = api.clock()
    change_ok(api, a, K[1], changeable_after=True)  # K0 잡아 둠(t1 + 30일)
    t2 = tl.at(t1 + DAYS_30 + 10 * DAY, a)  # 풀렸다
    change_ok(api, a, K[0], changeable_after=True)  # K0으로 돌아온다, K1 잡아 둠(t2 + 30일)
    t3 = tl.at(t2 + DAY, a)
    change_ok(api, a, K[2], changeable_after=False)  # K0을 다시 떠난다
    holds = await icon_hold_rows(auth_db, a.user_id)
    assert holds[icon_key_of(K[0])] == (a.user_id, t3 + DAYS_30)
    assert holds[icon_key_of(K[1])] == (a.user_id, t2 + DAYS_30)
    assert await tickets(auth_db, a.user_id) == 0


@pytest.mark.parametrize("endpoint", ["put", "profile"])
@pytest.mark.parametrize(
    ("offset", "free"),
    [
        pytest.param(-ONE_US, False, id="release-minus-1us"),
        pytest.param(timedelta(0), True, id="release"),
    ],
)
async def test_the_old_key_is_taken_for_others_until_exactly_30_days_after_the_change(
    tl: IconTimeline, auth_db: Any, endpoint: str, offset: timedelta, free: bool
) -> None:
    api = tl.api
    a = tl.person("에이", icon=K[0])
    b = tl.person("비" if endpoint == "put" else None, icon=K[4] if endpoint == "put" else None)
    t = api.clock()
    change_ok(api, a, K[1], changeable_after=False)  # A가 K0을 떠난다
    tl.at(t + DAYS_30 + offset, a, b)
    sent = same_key_variant(K[0], scarf_color=(K[0]["scarf_color"] + 2) % 8)
    if endpoint == "put":
        r = put_icon(api, b.token, {"icon": sent})
    else:
        r = api.post_profile(b.token, {"nickname": "비", "icon": sent})
    if not free:
        assert_error(r, 409, "icon_taken")
        expected = (K[4], icon_key_of(K[4])) if endpoint == "put" else (None, None)
        assert await stored_icon(auth_db, b.user_id) == expected
        return
    assert r.status_code == (200 if endpoint == "put" else 201), r.text
    assert r.json()["icon"] == sent
    assert await stored_icon(auth_db, b.user_id) == (sent, icon_key_of(K[0]))


async def test_the_contract_example_k1_k2_then_k2_again_then_k3_then_b_on_k1(
    aapi: AnswerApi, auth_db: Any
) -> None:
    a = aapi.person("에이", icon=K[1])
    b = aapi.person()
    change_ok(aapi, a, K[2], changeable_after=False)
    assert set(await icon_hold_rows(auth_db, a.user_id)) == {icon_key_of(K[1])}
    change_ok(aapi, a, K[2], changeable_after=False)  # 바뀌는 것 없음
    assert_error(put_icon(aapi, a.token, {"icon": K[3]}), 409, "icon_change_unavailable")
    assert_error(aapi.post_profile(b.token, {"nickname": "비", "icon": K[1]}), 409, "icon_taken")
    assert await stored_icon(auth_db, a.user_id) == (K[2], icon_key_of(K[2]))
    assert await stored_icon(auth_db, b.user_id) == (None, None)


# ---------------------------------------------------------------- GET /me/profile icon_changeable


async def test_a_new_account_starts_with_one_ticket_and_profile_and_candidates_do_not_spend_it(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    p = aapi.person()
    assert await tickets(auth_db, p.user_id) == 1  # 닉네임 짓기 전에도 1장
    assert profile_full(aapi, p)["icon_changeable"] is False  # 닉네임이 없으면 false
    for _ in range(3):
        assert aapi.icon_candidates(p.token).status_code == 200
    r = aapi.post_profile(p.token, {"nickname": "처음", "icon": K[0]})
    assert r.status_code == 201, r.text
    assert await tickets(auth_db, p.user_id) == 1
    assert profile_full(aapi, p)["icon_changeable"] is True
    for _ in range(3):
        assert aapi.icon_candidates(p.token).status_code == 200
    again = aapi.post_profile(p.token, {"nickname": "처음", "icon": K[0]})  # ④ 200
    assert again.status_code == 200, again.text
    assert await tickets(auth_db, p.user_id) == 1
    assert profile_full(aapi, p)["icon_changeable"] is True
    assert await icon_hold_rows(auth_db) == {}


@pytest.mark.parametrize(
    ("n", "expected"),
    [
        pytest.param(0, False, id="zero"),
        pytest.param(1, True, id="one"),
        pytest.param(2, True, id="two"),
        pytest.param(7, True, id="seven"),
    ],
)
async def test_icon_changeable_is_true_exactly_when_a_named_account_has_a_ticket(
    aapi: AnswerApi, auth_db: Any, n: int, expected: bool
) -> None:
    p = aapi.person("나야", icon=K[0])
    blank = aapi.person()
    await set_tickets(auth_db, p.user_id, n)
    await set_tickets(auth_db, blank.user_id, n)
    body = profile_full(aapi, p)
    assert body == {
        "nickname": "나야",
        "icon": K[0],
        "nickname_changeable": True,  # 닉네임 변경권은 따로 센다(1장 그대로)
        "icon_changeable": expected,
    }
    # 변경권 장수는 응답에 나오지 않는다.
    assert not [v for v in body.values() if type(v) is int], body
    # 닉네임이 없으면 변경권이 있어도 false.
    assert profile_full(aapi, blank)["icon_changeable"] is False


async def test_failed_put_icon_requests_spend_no_ticket(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person("나야", icon=K[0])
    other = aapi.person("남", icon=K[1])
    holder = aapi.person("잡은이", icon=K[2])
    change_ok(aapi, holder, K[3], changeable_after=False)  # K2를 잡아 둔다
    assert_error(put_icon_raw(aapi, p.token, b"{"), 400, "invalid_body")
    assert_error(put_icon(aapi, p.token, {"icon": {**K[4], "skin": 9}}), 400, "invalid_icon")
    assert_error(put_icon(aapi, p.token, {"icon": K[1]}), 409, "icon_taken")
    assert_error(put_icon(aapi, p.token, {"icon": K[2]}), 409, "icon_taken")
    assert await tickets(auth_db, p.user_id) == 1
    assert profile_full(aapi, p)["icon_changeable"] is True
    assert set(await icon_hold_rows(auth_db, p.user_id)) == set()
    change_ok(aapi, p, K[4], changeable_after=False)
    assert await stored_icon(auth_db, other.user_id) == (K[1], icon_key_of(K[1]))


# ---------------------------------------------------------------- 이미 남긴 답과 보이는 곳


async def answer_rows(engine: Any, user_id: str) -> list[tuple[Any, ...]]:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text("SELECT * FROM answers WHERE user_id = :id ORDER BY id"),
                {"id": uuid.UUID(user_id)},
            )
        ).all()
    return [tuple(r) for r in rows]


async def test_after_a_change_every_answer_and_summary_shows_the_new_icon_from_the_next_request(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    owner = aapi.person("주인", icon=K[5])
    a = aapi.person("에이", icon=K[0])
    b = aapi.person("비", icon=K[6])
    past_reveal = clock() + DAY
    past = aapi.new_season(owner, ["지난 질문"], reveal_at=past_reveal)
    now_season = aapi.new_season(owner, ["지금 질문"], reveal_at=clock() + 100 * DAY)
    for season in (past, now_season):
        code, qid = season["invite_code"], season["questions"][0]["id"]
        aapi.answer(a, code, qid, f"에이의 답 {code}")
        aapi.answer(b, code, qid, f"비의 답 {code}")
    clock.set(past_reveal + DAY)  # 지난 시즌은 공개됐다
    before_rows = await answer_rows(auth_db, a.user_id)

    def a_icons(viewer: Person, code: str) -> set[str]:
        items = aapi.answers_all(viewer, code)
        return {icon_key_of(i["author_icon"]) for i in items if i["author_nickname"] == "에이"}

    def summary_icon(viewer: Person, code: str) -> dict[str, int]:
        summary = aapi.summary_ok(viewer, code)["summary"]
        [mine] = [x["icon"] for x in summary["participants"] if x["nickname"] == "에이"]
        return dict(mine)

    assert a_icons(b, past["invite_code"]) == {icon_key_of(K[0])}
    new = same_key_variant(K[1], scarf_color=(K[1]["scarf_color"] + 4) % 8)
    change_ok(aapi, a, new, changeable_after=False)

    for viewer in (a, b, owner):
        assert a_icons(viewer, past["invite_code"]) == {icon_key_of(new)}
        assert summary_icon(viewer, past["invite_code"]) == new
    # 공개 전 시즌: 내 답과 시즌 요약(볼 수 있는 계정)에도 새 아이콘.
    [mine] = aapi.answers_all(a, now_season["invite_code"])
    assert mine["author_icon"] == new
    for viewer in (a, owner):
        assert summary_icon(viewer, now_season["invite_code"]) == new
    # 새로 쓰는 답도 새 아이콘이다.
    third = aapi.new_season(owner, ["새 질문"], reveal_at=clock() + DAY)
    item = aapi.answer(a, third["invite_code"], third["questions"][0]["id"], "새 답")
    assert item["author_icon"] == new
    # 답 행은 바꾸지 않는다.
    after_rows = [r for r in await answer_rows(auth_db, a.user_id) if r in before_rows]
    assert after_rows == before_rows


async def test_after_a_change_every_session_of_the_account_sees_the_new_icon(
    aapi: AnswerApi, auth_db: Any
) -> None:
    a = aapi.person("에이", icon=K[0])
    first_token = a.token
    aapi.clock.advance(timedelta(minutes=2))  # 인증번호 다시 받기 간격
    aapi.relogin(a)  # 다른 기기의 세션
    change_ok(aapi, a, K[1], changeable_after=False)
    other_device = Person(phone=a.phone, token=first_token, user_id=a.user_id)
    body = profile_full(aapi, other_device)
    assert (body["icon"], body["icon_changeable"]) == (K[1], False)
    assert_error(put_icon(aapi, first_token, {"icon": K[2]}), 409, "icon_change_unavailable")


# ---------------------------------------------------------------- 요청 제한


async def test_put_icon_has_no_rate_limit(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person("나야", icon=K[0])
    for _ in range(40):  # 같은 순간에 후보 요청 제한(60초 10번)을 훨씬 넘는 수
        r = put_icon(aapi, p.token, {"icon": K[0]})
        assert r.status_code == 200, r.text
    for _ in range(15):
        assert_error(put_icon(aapi, p.token, {"icon": {**K[1], "skin": 7}}), 400, "invalid_icon")
    change_ok(aapi, p, K[1], changeable_after=False)
    for _ in range(15):
        assert_error(put_icon(aapi, p.token, {"icon": K[2]}), 409, "icon_change_unavailable")
    assert await tickets(auth_db, p.user_id) == 0


async def test_put_icon_requests_do_not_count_toward_the_candidate_limit(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    p = aapi.person("나야", icon=K[0])
    await set_tickets(auth_db, p.user_id, 2)
    for _ in range(9):
        assert aapi.icon_candidates(p.token).status_code == 200
    for _ in range(5):
        assert put_icon(aapi, p.token, {"icon": K[0]}).status_code == 200
    change_ok(aapi, p, K[1], changeable_after=True)
    assert_error(put_icon(aapi, p.token, {"icon": {}}), 400, "invalid_icon")
    assert aapi.icon_candidates(p.token).status_code == 200  # 10번째
    r = aapi.icon_candidates(p.token)
    assert_error(r, 429, "too_many_requests")
    # 후보 요청 제한에 걸려도 얼굴 바꾸기는 된다.
    change_ok(aapi, p, K[2], changeable_after=False)


# ---------------------------------------------------------------- POST /me/profile ⑥


@pytest.mark.parametrize("variant", ["exact", "same-key-other-scarf"])
async def test_a_first_profile_with_a_key_another_account_holds_is_409_icon_taken(
    aapi: AnswerApi, auth_db: Any, variant: str
) -> None:
    a = aapi.person("에이", icon=K[0])
    b = aapi.person()
    change_ok(aapi, a, K[1], changeable_after=False)  # A가 K0을 잡아 둔다
    holds = await icon_hold_rows(auth_db)
    sent = (
        K[0]
        if variant == "exact"
        else same_key_variant(K[0], scarf_color=(K[0]["scarf_color"] + 5) % 8)
    )
    assert_error(aapi.post_profile(b.token, {"nickname": "비", "icon": sent}), 409, "icon_taken")
    assert await stored_icon(auth_db, b.user_id) == (None, None)
    assert profile_full(aapi, b)["nickname"] is None
    assert await icon_hold_rows(auth_db) == holds
    ok = aapi.post_profile(b.token, {"nickname": "비", "icon": K[2]})
    assert ok.status_code == 201, ok.text


async def test_a_first_profile_with_a_taken_nickname_and_a_held_icon_is_nickname_taken(
    aapi: AnswerApi, auth_db: Any
) -> None:
    a = aapi.person("에이", icon=K[0])
    b = aapi.person()
    change_ok(aapi, a, K[1], changeable_after=False)
    r = aapi.post_profile(b.token, {"nickname": "에이", "icon": K[0]})
    assert_error(r, 409, "nickname_taken")  # ⑤가 ⑥보다 먼저
    assert await stored_icon(auth_db, b.user_id) == (None, None)


async def test_a_first_profile_with_a_key_in_another_accounts_unreleased_hold_row_is_icon_taken(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    # 커밋된 잡아 둔 행(계약 밖에서 넣음)만으로도 막힌다.
    b = aapi.person()
    holder = aapi.person("잡은이", icon=K[6])
    await insert_icon_holds(auth_db, holder.user_id, [icon_key_of(K[3])], clock() + DAY)
    assert_error(aapi.post_profile(b.token, {"nickname": "비", "icon": K[3]}), 409, "icon_taken")
    assert await stored_icon(auth_db, b.user_id) == (None, None)


# ---------------------------------------------------------------- 계정 삭제


@pytest.mark.parametrize("endpoint", ["put", "profile"])
async def test_deleting_an_account_releases_its_held_and_current_icons_right_away(
    dapi: DeleteApi, auth_db: Any, endpoint: str
) -> None:
    a = dapi.person("에이", icon=K[0])
    change_ok(dapi, a, K[1], changeable_after=False)  # K0 잡아 둠, K1 지금
    newcomer = dapi.person(
        temp_nickname() if endpoint == "put" else None, icon=K[4] if endpoint == "put" else None
    )
    if endpoint == "put":
        await set_tickets(auth_db, newcomer.user_id, 2)

    def take(value: dict[str, int]) -> Any:
        if endpoint == "put":
            return put_icon(dapi, newcomer.token, {"icon": value})
        return dapi.post_profile(newcomer.token, {"nickname": "새로온이", "icon": value})

    assert_error(take(K[0]), 409, "icon_taken")
    dapi.delete_me(a)
    assert await icon_hold_rows(auth_db) == {}
    r = take(K[0])
    assert r.status_code == (200 if endpoint == "put" else 201), r.text
    assert r.json()["icon"] == K[0]
    if endpoint == "put":
        change_ok(dapi, newcomer, K[1], changeable_after=False)  # 지운 계정의 지금 아이콘도


async def test_deleting_an_account_removes_only_its_icon_hold_rows(
    dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    a = dapi.person("에이", icon=K[0])
    b = dapi.person("비", icon=K[2])
    await set_tickets(auth_db, a.user_id, 2)
    change_ok(dapi, a, K[1], changeable_after=True)
    change_ok(dapi, a, K[3], changeable_after=False)
    tb = clock()
    change_ok(dapi, b, K[4], changeable_after=False)
    assert set(await icon_hold_rows(auth_db, a.user_id)) == {icon_key_of(K[0]), icon_key_of(K[1])}
    dapi.delete_me(a)
    assert await icon_hold_rows(auth_db) == {icon_key_of(K[2]): (b.user_id, tb + DAYS_30)}


# ---------------------------------------------------------------- 공개 이름


def test_the_public_names_of_icon_change_exist() -> None:
    import importlib

    # isort: split
    from app.db.models import User

    # 구현 전에도 타입 검사가 통과하게 이름으로 찾는다.
    IconHold = importlib.import_module("app.db.models").IconHold
    change_icon = importlib.import_module("app.features.accounts.service").change_icon

    assert IconHold.__table__.name == "icon_holds"
    assert {"icon_key", "user_id", "release_at"} <= set(IconHold.__table__.columns.keys())
    assert "icon_change_tickets" in User.__table__.columns
    assert callable(change_icon)
