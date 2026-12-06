"""계약: `docs/architecture/contracts/answers.md` "막는 이름"(#76 2b, 12-06 대표 N8, 0f09585).

- 목록은 `server/app/nickname_words.toml` 하나. 문자열 배열 6개: `impersonation_exact`,
  `impersonation_contains`, `profanity`, `profanity_allow`, `modifiers`, `nouns`.
  각 낱말은 그 낱말의 `nickname_key_of` 값으로 맞춘다.
- 정리한 닉네임의 비교 키 K: (1) K가 `impersonation_exact`의 한 낱말과 같다 (2) K가
  `impersonation_contains`의 한 낱말을 품는다 (3) `profanity`의 한 낱말이 K에 나타나는 자리 중
  `profanity_allow`의 어떤 낱말이 나타나는 자리에 완전히 덮이지 않는 것이 있다 → 막는 이름.
- 막는 이름은 `400 invalid_nickname`. `POST /me/profile`, `PUT /me/nickname`,
  `POST /me/nickname-suggestions`의 입력에 적용한다. 이미 저장된 닉네임은 그대로 둔다(N16).
- 반드시 있는 것: `impersonation_exact`에 `나`, `impersonation_contains`에 `운영자`, `관리자`,
  `Retrospect`, `탈퇴한 사용자`, `profanity`에 `시발`, `profanity_allow`에 `시발점`.
- `modifiers`·`nouns`의 낱말은 그 자체로 닉네임 규칙을 통과하고 막는 이름이 아니다. 모든
  `modifiers` + U+0020 + 모든 `nouns` 조합도 막는 이름이 아니고 20자 이하다.
- 응답과 로그에 목록이나 걸린 낱말이 나오지 않는다.

테스트는 반드시 있는 낱말만 이름으로 쓴다. 성질 테스트의 기대값은 파일의 목록에 계약 규칙을 적용해
계산한다.
"""

from __future__ import annotations

import logging
import tomllib
import uuid
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    nickname_result,
    temp_nickname,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import (
    REQUIRED_WORDS,
    WORD_LISTS,
    WORDS_FILE,
    assert_suggestions,
    is_blocked,
    load_words,
    profile_now,
    word_key,
)

BLOCKED = [
    pytest.param("나", id="na-exact"),
    pytest.param(" 나 ", id="na-exact-spaces"),
    pytest.param("운영자", id="operator"),
    pytest.param("진짜운영자", id="operator-inside"),
    pytest.param("운 영 자 1", id="operator-spaced"),
    pytest.param("관리자", id="admin"),
    pytest.param("관리자님", id="admin-prefix"),
    pytest.param("Retrospect", id="retrospect"),
    pytest.param("retrospect", id="retrospect-lower"),
    pytest.param("RETROSPECT봇", id="retrospect-upper-bot"),
    pytest.param("re trospect", id="retrospect-spaced"),
    pytest.param("\uff32\uff45\uff54\uff52\uff4f\uff53\uff50\uff45\uff43\uff54", id="retro-fullw"),
    pytest.param("나의Retrospect", id="retrospect-inside"),
    pytest.param("탈퇴한 사용자", id="withdrawn"),
    pytest.param("탈퇴한사용자", id="withdrawn-joined"),
    pytest.param("탈퇴한 사용자2", id="withdrawn-suffix"),
    pytest.param("시발", id="profanity"),
    pytest.param("시 발", id="profanity-spaced"),
    pytest.param("시발점시발", id="allow-then-profanity"),
    pytest.param("시발시발점", id="profanity-then-allow"),
    pytest.param("점시발", id="profanity-after-jeom"),
]
ALLOWED = [
    pytest.param("나무", id="namu"),
    pytest.param("하나", id="hana"),
    pytest.param("나 무", id="na-mu-spaced"),
    pytest.param("시발점", id="allow-word"),
    pytest.param("시발 점", id="allow-word-spaced"),
    pytest.param("시발점시발점", id="allow-twice"),
]


def _value(param: Any) -> str:
    value: str = param.values[0]
    return value


# ---------------------------------------------------------------- 목록 파일


def test_the_word_file_is_toml_with_exactly_the_six_string_arrays() -> None:
    with WORDS_FILE.open("rb") as f:
        data = tomllib.load(f)
    assert set(data) == set(WORD_LISTS), sorted(data)
    for name in WORD_LISTS:
        assert isinstance(data[name], list), name
        assert all(isinstance(w, str) for w in data[name]), name


@pytest.mark.parametrize(
    ("list_name", "word"),
    [(name, w) for name, ws in REQUIRED_WORDS.items() for w in ws],
    ids=[
        "exact-na",
        "contains-operator",
        "contains-admin",
        "contains-retrospect",
        "contains-withdrawn",
        "profanity",
        "profanity-allow",
    ],
)
def test_the_word_file_has_every_word_the_contract_requires(list_name: str, word: str) -> None:
    words = load_words()
    assert word_key(word) in words.keys(list_name), (list_name, word)


def test_every_modifier_and_noun_passes_the_rules_and_is_not_blocked() -> None:
    words = load_words()
    for w in (*words.modifiers, *words.nouns):
        assert nickname_result(w) is not None, w
        assert not is_blocked(w, words), w


def test_every_modifier_space_noun_pair_is_not_blocked_and_at_most_20_chars() -> None:
    words = load_words()
    for m in words.modifiers:
        for n in words.nouns:
            pair = f"{m} {n}"
            assert len(pair) <= 20, pair
            assert not is_blocked(pair, words), pair


def test_the_contract_examples_follow_from_the_rule_and_the_file() -> None:
    words = load_words()
    for p in BLOCKED:
        assert is_blocked(_value(p), words), _value(p)
    for p in ALLOWED:
        assert not is_blocked(_value(p), words), _value(p)


# ---------------------------------------------------------------- 세 엔드포인트


def via_profile(api: AnswerApi, value: str) -> tuple[httpx.Response, Person]:
    p = api.person()
    return api.post_profile(p.token, {"nickname": value, "icon": fresh_icon()}), p


def via_put(api: AnswerApi, value: str) -> tuple[httpx.Response, Person]:
    p = api.person(temp_nickname())
    return api.put_nickname(p.token, {"nickname": value}), p


def via_suggestions(api: AnswerApi, value: str) -> tuple[httpx.Response, Person]:
    p = api.person()
    return api.nickname_suggestions(p.token, {"nickname": value}), p


ENDPOINTS = [
    pytest.param(via_profile, id="post-profile"),
    pytest.param(via_put, id="put-nickname"),
    pytest.param(via_suggestions, id="suggestions"),
]
Call = Callable[[AnswerApi, str], tuple[httpx.Response, Person]]


@pytest.mark.parametrize("call", ENDPOINTS)
@pytest.mark.parametrize("value", BLOCKED)
def test_a_blocked_name_is_400_invalid_nickname_and_changes_nothing(
    aapi: AnswerApi, call: Call, value: str
) -> None:
    r, p = call(aapi, value)
    assert_error(r, 400, "invalid_nickname")
    assert r.json() == {"error": "invalid_nickname"}
    assert profile_now(aapi, p)["nickname"] == p.nickname


@pytest.mark.parametrize("call", ENDPOINTS)
@pytest.mark.parametrize("value", ALLOWED)
def test_a_name_that_only_looks_close_to_a_blocked_word_is_accepted(
    aapi: AnswerApi, call: Call, value: str
) -> None:
    r, p = call(aapi, value)
    if call is via_suggestions:
        assert_suggestions(r)
        return
    assert r.status_code in (200, 201), (value, r.text)
    assert r.json()["nickname"] == nickname_result(value)
    assert profile_now(aapi, p)["nickname"] == nickname_result(value)


def test_the_400_for_a_blocked_name_cannot_be_told_apart_from_a_forbidden_character(
    aapi: AnswerApi,
) -> None:
    p = aapi.person(temp_nickname())
    blocked = aapi.put_nickname(p.token, {"nickname": "관리자"})
    forbidden = aapi.put_nickname(p.token, {"nickname": "Gini​"})
    assert (blocked.status_code, blocked.content) == (forbidden.status_code, forbidden.content)
    assert "관리자" not in blocked.text


def test_blocked_names_leave_no_word_in_the_logs(
    aapi: AnswerApi, caplog: pytest.LogCaptureFixture
) -> None:
    p = aapi.person(temp_nickname())
    with caplog.at_level(logging.DEBUG):
        for value in ("관리자", "RETROSPECT봇", "시발점시발", "탈퇴한사용자"):
            assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
            assert_error(
                aapi.nickname_suggestions(p.token, {"nickname": value}), 400, "invalid_nickname"
            )
    logs = "\n".join(r.getMessage() for r in caplog.records).lower()
    for fragment in ("관리자", "retrospect", "시발", "탈퇴한"):
        assert fragment not in logs, fragment


# ---------------------------------------------------------------- 이미 저장된 이름


async def test_an_already_saved_blocked_name_is_left_as_it_is(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 계약 밖에서 저장된 막는 이름(목록이 늘기 전에 지은 이름과 같은 상태)을 만든다.
    p = aapi.person(temp_nickname())
    from sqlalchemy import text

    async with auth_db.begin() as conn:
        await conn.execute(
            text("UPDATE users SET nickname = '관리자', nickname_key = '관리자' WHERE id = :id"),
            {"id": uuid.UUID(p.user_id)},
        )
    body = profile_now(aapi, p)
    assert body["nickname"] == "관리자"
    assert aapi.get_nickname(p.token).json() == {"nickname": "관리자"}
    # 다른 계정은 여전히 그 키를 쓸 수 없다(겹침 검사 전에 막는 이름 검사가 400).
    q = aapi.person()
    r = aapi.post_profile(q.token, {"nickname": "관리자", "icon": fresh_icon()})
    assert_error(r, 400, "invalid_nickname")
    # 그대로 둔 계정도 다른 이름으로는 바꿀 수 있다.
    r = aapi.put_nickname(p.token, {"nickname": "Qzx별빛"})
    assert r.status_code == 200, r.text
    assert profile_now(aapi, p)["nickname"] == "Qzx별빛"


# ---------------------------------------------------------------- 성질

FRAGMENTS = st.sampled_from(
    [
        "나",
        "무",
        "하",
        "가",
        "운영",
        "자",
        "관리",
        "시",
        "발",
        "점",
        "탈퇴한",
        "사용자",
        "Retro",
        "spect",
        "RE",
        "tro",
        " ",
        "별",
    ]
)
PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    max_examples=150,
)


def test_a_name_is_rejected_as_blocked_exactly_when_the_rule_says_so(aapi: AnswerApi) -> None:
    # 프로필이 이미 있는 계정의 `POST /me/profile`: ② 닉네임 검사 다음이 ③ 아이콘 검사다.
    # 아이콘을 틀리게 보내면 막는 이름은 `invalid_nickname`, 아니면 `invalid_icon`이고
    # 바뀌는 것이 없다.
    words = load_words()
    p = aapi.person(temp_nickname())

    @given(parts=st.lists(FRAGMENTS, min_size=1, max_size=8))
    @PROPERTY_SETTINGS
    def check(parts: list[str]) -> None:
        value = "".join(parts)
        if nickname_result(value) is None:
            return
        r = aapi.post_profile(p.token, {"nickname": value, "icon": {}})
        expected = "invalid_nickname" if is_blocked(value, words) else "invalid_icon"
        assert_error(r, 400, expected)

    check()
