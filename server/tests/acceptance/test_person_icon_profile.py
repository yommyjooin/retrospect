"""계약: `docs/architecture/contracts/answers.md` "사람 아이콘", "`GET /me/profile`",
"`POST /me/profile`"(#76 2a, 12-06 대표).

- `Icon`: 키가 정확히 9개인 JSON 객체. 값은 JSON 정수(`true`/`false`, `1.0`, 문자열은 안 됨)이고
  `0 <= 값 < 개수`. 어긋나면 `400 invalid_icon`.
- 비교 키 `icon_key_of`: 8자리, 없음(0)인 부위의 색은 `-`, `scarf_color`는 들지 않는다.
  같은 비교 키는 서비스 전체에서 한 계정만. 없음인 부위의 색 값도 받은 그대로 저장하고 돌려준다.
- `GET /me/profile`: `200 {"nickname", "icon", "nickname_changeable", "icon_changeable"}`(#487).
  앞 둘은 둘 다 있거나 둘 다 `null`.
- `POST /me/profile` 검사 순서: ① `invalid_body`
  ② `invalid_nickname`(PUT과 같은 규칙) ③ `invalid_icon` ④ 이미 닉네임이 있으면: 닉네임 키와
  아이콘 9개 값이 모두 같으면 `200`(저장된 값), 아니면 `409 profile_exists`
  ⑤ `409 nickname_taken` ⑥ `409 icon_taken`. 성공은 `201`.
  실패한 요청은 아무것도 바꾸지 않는다. 서버가 준 후보인지는 따지지 않는다.

동시성은 `test_person_icon_race.py`, 후보는 `test_icon_candidates.py`, DB 제약과 마이그레이션은
`test_person_icon_data.py`.
"""

from __future__ import annotations

import json
import uuid
from typing import Any

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from app.db.models import User

# isort: split
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    assert_unauthorized,
    fetch_rows,
    nickname_key_of,
    nickname_result,
    run_sql,
)
from tests.acceptance.support_icons import (
    ICON_COLUMNS,
    ICON_KEYS,
    ICON_PARTS,
    fresh_icon,
    icon,
    icon_key_of,
    is_valid_icon,
    writable_icon_columns,
)

USERS = User.__table__.name
PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)
# 손으로 정한 아이콘은 `outfit_color`가 7이 아니다(자동 아이콘 구역과 겹치지 않게, support_icons).
NONE_PARTS = icon(skin=2, hair_style=1, hair_color=3, headwear=0, headwear_color=5, accessory=0,
                  accessory_color=6, outfit_color=4, scarf_color=2)  # fmt: skip


def stored_profile(url: str, user_id: str) -> tuple[Any, ...]:
    """DB의 (nickname, nickname_key, 9개 열..., icon_key)."""
    cols = ", ".join(["nickname", "nickname_key", *ICON_COLUMNS, "icon_key"])
    rows = fetch_rows(
        url,
        f"SELECT {cols} FROM {USERS} WHERE id = :id",  # noqa: S608
        {"id": uuid.UUID(user_id)},
    )
    assert len(rows) == 1
    return tuple(rows[0])


def expected_row(nickname: str | None, value: dict[str, int] | None) -> tuple[Any, ...]:
    if nickname is None or value is None:
        return (None,) * (2 + len(ICON_COLUMNS) + 1)
    return (
        nickname,
        nickname_key_of(nickname),
        *(value[k] for k in ICON_KEYS),
        icon_key_of(value),
    )


def reset_profiles(url: str, user_ids: list[str]) -> None:
    """hypothesis 예시 사이에 계정을 닉네임 짓기 전으로 되돌린다(계약 밖 정리)."""
    nulls = ", ".join(f"{c} = NULL" for c in ("nickname", "nickname_key", *writable_icon_columns()))
    run_sql(
        url,
        f"UPDATE {USERS} SET {nulls} WHERE id = ANY(:ids)",  # noqa: S608
        {"ids": [uuid.UUID(u) for u in user_ids]},
    )


def profile_of(api: AnswerApi, p: Person) -> dict[str, Any]:
    r = api.get_profile(p.token)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    # #487: 이 파일의 계정은 닉네임·얼굴을 바꾸지 않아 두 값 모두 닉네임이 있으면 true다.
    assert set(body) == {"nickname", "icon", "nickname_changeable", "icon_changeable"}, body
    assert body.pop("nickname_changeable") is (body["nickname"] is not None), body
    assert body.pop("icon_changeable") is (body["nickname"] is not None), body  # #487
    return body


# ---------------------------------------------------------------- 인증

NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
def test_profile_and_candidate_endpoints_without_a_valid_login_are_401_before_the_body(
    aapi: AnswerApi, authorization: str | None
) -> None:
    assert_unauthorized(aapi.get_profile(None, authorization=authorization))
    assert_unauthorized(aapi.post_profile_raw(None, b"{", authorization=authorization))
    body = {"nickname": "지니", "icon": fresh_icon()}
    assert_unauthorized(aapi.post_profile(None, body, authorization=authorization))
    assert_unauthorized(aapi.icon_candidates(None, authorization=authorization))


# ---------------------------------------------------------------- 성공과 GET


def test_a_first_profile_is_201_and_saves_the_cleaned_nickname_and_all_nine_values_as_sent(
    aapi: AnswerApi, migrated: str
) -> None:
    other = aapi.person("남의이름")
    p = aapi.person()
    assert profile_of(aapi, p) == {"nickname": None, "icon": None}
    assert stored_profile(migrated, p.user_id) == expected_row(None, None)

    # 없음(0)인 부위의 색(5, 6)도 받은 그대로 저장·응답한다. 닉네임은 정리한 값.
    r = aapi.post_profile(
        p.token, {"nickname": "  \uff27\uff49\uff4e\uff49\u3000트리 ", "icon": NONE_PARTS}
    )
    assert r.status_code == 201, r.text
    assert r.json() == {"nickname": "Gini 트리", "icon": NONE_PARTS}
    assert profile_of(aapi, p) == {"nickname": "Gini 트리", "icon": NONE_PARTS}
    assert aapi.get_nickname(p.token).json() == {"nickname": "Gini 트리"}
    assert stored_profile(migrated, p.user_id) == expected_row("Gini 트리", NONE_PARTS)
    assert stored_profile(migrated, p.user_id)[-1] == "2.1.3.0.-.0.-.4"
    # 다른 계정의 값은 그대로이고, 각자 자기 것만 받는다.
    assert profile_of(aapi, other) == {"nickname": "남의이름", "icon": other.icon}


# ---------------------------------------------------------------- ③ Icon 형식


def _with(**changes: object) -> dict[str, object]:
    out: dict[str, object] = dict(NONE_PARTS)
    out.update(changes)
    return out


def _without(key: str) -> dict[str, object]:
    out: dict[str, object] = dict(NONE_PARTS)
    del out[key]
    return out


MISSING = object()


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(MISSING, id="icon-missing"),
        pytest.param(None, id="icon-null"),
        pytest.param([0] * 9, id="icon-array"),
        pytest.param("2.1.3.0.-.0.-.4", id="icon-key-string"),
        pytest.param(_without("scarf_color"), id="scarf-color-missing"),
        pytest.param(_with(hat=0), id="extra-key"),
        pytest.param(_with(accessory=True), id="true-for-accessory"),
        pytest.param(_with(skin=False), id="false-for-skin"),
        pytest.param(_with(skin=1.0), id="float-1.0"),
        pytest.param(_with(skin="1"), id="string-1"),
        pytest.param(_with(skin=None), id="null-value"),
        pytest.param(_with(hair_color=-1), id="negative"),
        pytest.param(_with(outfit_color=2**64), id="huge"),
    ],
)
def test_an_icon_that_is_not_nine_json_integers_in_range_is_400_invalid_icon(
    aapi: AnswerApi, migrated: str, value: object
) -> None:
    p = aapi.person()
    body: dict[str, object] = {"nickname": "아이콘틀림"}
    if value is not MISSING:
        body["icon"] = value
    content = json.dumps(body).encode()
    if isinstance(value, dict) and isinstance(value.get("skin"), float):
        assert b'"skin": 1.0' in content  # JSON 소수 표기 그대로 보낸다
    assert_error(aapi.post_profile_raw(p.token, content), 400, "invalid_icon")
    assert profile_of(aapi, p) == {"nickname": None, "icon": None}
    assert stored_profile(migrated, p.user_id) == expected_row(None, None)


JUNK = st.sampled_from([True, False, 0.0, 1.0, "0", "1", None, [0], {"v": 0}, 2**31, -(2**31)])


@st.composite
def icon_like(draw: st.DrawFn) -> dict[str, object]:
    """맞는 아이콘에서 0~2개 값을 범위 끝·바로 밖·정수 아닌 값으로 바꾼다.
    가끔 키를 빼거나 더한다.

    한 번에 한 규칙만 어긋난 값이 자주 나와야 규칙 하나를 빠뜨린 구현이 드러난다.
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


def test_any_icon_is_judged_valid_exactly_when_every_key_is_an_integer_in_range(
    aapi: AnswerApi, migrated: str
) -> None:
    # 이미 지은 계정에 보낸다: 형식(③)이 틀리면 400, 맞으면 ④로 가서 저장된 것과 같으면 200,
    # 다르면 409 profile_exists. 어느 경우도 저장된 값은 그대로다.
    saved = icon(skin=4, hair_style=3, hair_color=7, headwear=4, headwear_color=7, accessory=1,
                 accessory_color=7, outfit_color=6, scarf_color=7)  # fmt: skip
    p = aapi.person("판정", icon=saved)

    @given(value=icon_like())
    @example(value=dict(saved))
    @example(value={**saved, "skin": 5})
    @example(value={**saved, "hair_style": 4})
    @example(value={**saved, "headwear": 5})
    @example(value={**saved, "accessory": 2})
    @example(value={**saved, "scarf_color": 8})
    @example(value={**saved, "accessory": True})
    @settings(PROPERTY_SETTINGS, max_examples=200)
    def check(value: dict[str, object]) -> None:
        r = aapi.post_profile(p.token, {"nickname": "판정", "icon": value})
        if not is_valid_icon(value):
            assert_error(r, 400, "invalid_icon")
        elif value == saved:
            assert r.status_code == 200, (value, r.text)
            assert r.json() == {"nickname": "판정", "icon": saved}
        else:
            assert_error(r, 409, "profile_exists")
        assert stored_profile(migrated, p.user_id) == expected_row("판정", saved), value

    check()


# ---------------------------------------------------------------- ② 닉네임 규칙은 PUT과 같다

FIRST_NICK_CHARS = [
    "a", "Z", "\uac00", " ", "\u3000", "\t", "\x00", "\u200b", "\u200d", "\ufe0f", "\uff27",
    "\u0301", "\u3164", "\u2800", "\ufdfa", "\u202e", "-",
]  # fmt: skip
FIRST_NICK_TEXT = st.text(alphabet=st.sampled_from(FIRST_NICK_CHARS), max_size=24)


def test_any_first_nickname_is_saved_in_cleaned_form_or_rejected_like_put(
    aapi: AnswerApi, migrated: str
) -> None:
    p = aapi.person()
    chosen = fresh_icon()

    @given(value=st.one_of(FIRST_NICK_TEXT, st.sampled_from(["가" * 20, "가" * 21, " a "])))
    @settings(PROPERTY_SETTINGS, max_examples=80)
    def check(value: str) -> None:
        expected = nickname_result(value)
        try:
            r = aapi.post_profile(p.token, {"nickname": value, "icon": chosen})
            if expected is None:
                assert_error(r, 400, "invalid_nickname")
                assert stored_profile(migrated, p.user_id) == expected_row(None, None)
            else:
                assert r.status_code == 201, (value, r.text)
                assert r.json() == {"nickname": expected, "icon": chosen}
                assert stored_profile(migrated, p.user_id) == expected_row(expected, chosen)
        finally:
            reset_profiles(migrated, [p.user_id])

    check()


# ---------------------------------------------------------------- ④ 이미 지은 계정


def test_sending_the_saved_profile_again_is_200_with_the_saved_values_and_changes_nothing(
    aapi: AnswerApi, migrated: str
) -> None:
    # 저장 응답을 못 받고 다시 누른 경우(요구사항 경계 상황). 닉네임은 키가 같으면 된다.
    p = aapi.person()
    r = aapi.post_profile(p.token, {"nickname": "Gini", "icon": NONE_PARTS})
    assert r.status_code == 201, r.text
    for spelling in ("Gini", "GINI", " \uff47\uff49\uff4e\uff49 "):
        again = aapi.post_profile(p.token, {"nickname": spelling, "icon": dict(NONE_PARTS)})
        assert again.status_code == 200, (spelling, again.text)
        assert again.json() == {"nickname": "Gini", "icon": NONE_PARTS}
    assert stored_profile(migrated, p.user_id) == expected_row("Gini", NONE_PARTS)


@pytest.mark.parametrize(
    ("nickname", "changes"),
    [
        pytest.param("다른이름", {}, id="other-nickname-same-icon"),
        pytest.param("Gini", {"outfit_color": 5}, id="same-nickname-other-icon-key"),
        # 비교 키는 같지만 9개 값이 다르다: 재시도가 아니다.
        pytest.param("Gini", {"scarf_color": 7}, id="same-nickname-scarf-only"),
        pytest.param("Gini", {"headwear_color": 0}, id="same-nickname-none-color-only"),
    ],
)
def test_a_second_profile_that_differs_in_the_nickname_key_or_any_of_nine_values_is_409(
    aapi: AnswerApi, migrated: str, nickname: str, changes: dict[str, int]
) -> None:
    p = aapi.person()
    assert aapi.post_profile(p.token, {"nickname": "Gini", "icon": NONE_PARTS}).status_code == 201
    second = {**NONE_PARTS, **changes}
    assert_error(
        aapi.post_profile(p.token, {"nickname": nickname, "icon": second}), 409, "profile_exists"
    )
    assert profile_of(aapi, p) == {"nickname": "Gini", "icon": NONE_PARTS}
    assert stored_profile(migrated, p.user_id) == expected_row("Gini", NONE_PARTS)


# ---------------------------------------------------------------- 검사 순서

TAKEN_ICON = icon(skin=1, hair_style=2, hair_color=3, headwear=0, headwear_color=1, accessory=1,
                  accessory_color=2, outfit_color=3, scarf_color=4)  # fmt: skip


@pytest.mark.parametrize(
    ("has_profile", "content", "expected"),
    [
        pytest.param(True, b"[]", (400, "invalid_body"), id="1-body-before-4-profile-exists"),
        pytest.param(True, b"{", (400, "invalid_body"), id="1-broken-json-before-4"),
        pytest.param(
            False,
            {"nickname": "", "icon": {"skin": 9}},
            (400, "invalid_nickname"),
            id="2-nickname-before-3-icon",
        ),
        pytest.param(
            True,
            {"nickname": "내이름", "icon": {**TAKEN_ICON, "skin": 5}},
            (400, "invalid_icon"),
            id="3-icon-before-4-profile-exists",
        ),
        pytest.param(
            True,
            {"nickname": "TAKEN", "icon": TAKEN_ICON},
            (409, "profile_exists"),
            id="4-profile-exists-before-5-and-6",
        ),
        pytest.param(
            False,
            {"nickname": "taken", "icon": TAKEN_ICON},
            (409, "nickname_taken"),
            id="5-nickname-taken-before-6-icon-taken",
        ),
        # 없음인 부위의 색과 목도리 색만 다르다: 비교 키가 같아 같은 아이콘이다.
        pytest.param(
            False,
            {"nickname": "새이름", "icon": {**TAKEN_ICON, "headwear_color": 7, "scarf_color": 0}},
            (409, "icon_taken"),
            id="6-icon-taken",
        ),
    ],
)
def test_profile_checks_run_in_contract_order_and_a_rejected_request_changes_nothing(
    aapi: AnswerApi, migrated: str, has_profile: bool, content: object, expected: tuple[int, str]
) -> None:
    owner_of_taken = aapi.person("Taken", icon=TAKEN_ICON)
    me = aapi.person("내이름") if has_profile else aapi.person()
    before = stored_profile(migrated, me.user_id)
    raw = content if isinstance(content, bytes) else json.dumps(content).encode()
    assert_error(aapi.post_profile_raw(me.token, raw), *expected)
    assert stored_profile(migrated, me.user_id) == before
    assert profile_of(aapi, owner_of_taken) == {"nickname": "Taken", "icon": TAKEN_ICON}
    if not has_profile:
        # 실패한 처음 짓기는 닉네임도 잡지 않았다: 다른 계정이 바로 쓸 수 있다.
        third = aapi.person()
        r = aapi.post_profile(third.token, {"nickname": "새이름", "icon": fresh_icon()})
        assert r.status_code == 201, r.text


def test_other_keys_in_the_profile_body_are_ignored(aapi: AnswerApi, migrated: str) -> None:
    p = aapi.person()
    other = aapi.person()
    r = aapi.post_profile(
        p.token,
        {
            "nickname": "지니",
            "icon": NONE_PARTS,
            "user_id": other.user_id,
            "icon_key": "1.1.1.1.-.0.-.1",
        },
    )
    assert r.status_code == 201, r.text
    assert r.json() == {"nickname": "지니", "icon": NONE_PARTS}
    assert stored_profile(migrated, other.user_id) == expected_row(None, None)
    assert stored_profile(migrated, p.user_id)[-1] == icon_key_of(NONE_PARTS)


# ---------------------------------------------------------------- 비교 키 (성질)

VALID_ICON = st.fixed_dictionaries({k: st.integers(0, n - 1) for k, n in ICON_PARTS}).filter(
    lambda v: v["outfit_color"] != 7  # 자동 아이콘 구역을 피한다
)


@st.composite
def icon_pair(draw: st.DrawFn) -> tuple[dict[str, int], dict[str, int]]:
    """(먼저 저장할 아이콘, 다른 계정이 보낼 아이콘). 비교 키가 같은 쌍이 자주 나오게 만든다."""
    first = draw(VALID_ICON)
    second = dict(first)
    how = draw(st.sampled_from(["key-preserving", "one-part", "any"]))
    if how == "key-preserving":
        second["scarf_color"] = draw(st.integers(0, 7))
        if first["headwear"] == 0:
            second["headwear_color"] = draw(st.integers(0, 7))
        if first["accessory"] == 0:
            second["accessory_color"] = draw(st.integers(0, 7))
    elif how == "one-part":
        k = draw(st.sampled_from([k for k in ICON_KEYS if k != "outfit_color"]))
        second[k] = draw(st.integers(0, dict(ICON_PARTS)[k] - 1))
    else:
        second = draw(VALID_ICON)
    return first, second


def _pair(first: dict[str, int], **changes: int) -> tuple[dict[str, int], dict[str, int]]:
    return first, {**first, **changes}


HW0 = icon(skin=1, headwear=0, headwear_color=1, accessory=1, accessory_color=2, outfit_color=3)
HW2 = icon(skin=1, headwear=2, headwear_color=1, accessory=0, accessory_color=2, outfit_color=3)


def test_a_second_account_gets_icon_taken_exactly_when_the_comparison_keys_are_equal(
    aapi: AnswerApi, migrated: str
) -> None:
    a = aapi.person()
    b = aapi.person()

    @given(pair=icon_pair())
    @example(pair=_pair(HW0, headwear_color=6))  # 모자 없음: 모자 색만 다름 -> 같은 아이콘
    @example(pair=_pair(HW2, accessory_color=7))  # 장신구 없음: 장신구 색만 다름 -> 같은 아이콘
    @example(pair=_pair(HW0, scarf_color=7))  # 목도리 색만 다름 -> 같은 아이콘
    @example(pair=_pair(HW2, headwear_color=6))  # 모자 있음: 모자 색이 다르면 다른 아이콘
    @example(pair=_pair(HW0, accessory_color=3))  # 장신구 있음: 장신구 색이 다르면 다른 아이콘
    @example(pair=_pair(HW0, headwear=1))  # 모자 없음 -> 있음(색 같음): 다른 아이콘
    @example(pair=_pair(HW2, accessory=1))  # 장신구 없음 -> 있음(색 같음): 다른 아이콘
    @settings(PROPERTY_SETTINGS, max_examples=100)
    def check(pair: tuple[dict[str, int], dict[str, int]]) -> None:
        first, second = pair
        try:
            r = aapi.post_profile(a.token, {"nickname": "먼저", "icon": first})
            assert r.status_code == 201, r.text
            r = aapi.post_profile(b.token, {"nickname": "나중", "icon": second})
            if icon_key_of(first) == icon_key_of(second):
                assert_error(r, 409, "icon_taken")
                assert stored_profile(migrated, b.user_id) == expected_row(None, None)
            else:
                assert r.status_code == 201, (first, second, r.text)
                assert r.json() == {"nickname": "나중", "icon": second}
                assert stored_profile(migrated, b.user_id) == expected_row("나중", second)
            assert stored_profile(migrated, a.user_id) == expected_row("먼저", first)
        finally:
            reset_profiles(migrated, [a.user_id, b.user_id])

    check()
