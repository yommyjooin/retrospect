"""계약: `docs/architecture/contracts/answers.md` "닉네임 규칙"(#76 2b, 0f09585).

- 비교 키 `nickname_key_of`: 정리한 값에 `str.lower()`를 적용하고 "키에서 지우는 글자"와 U+0020을
  모두 지운 값. 다른 계정의 키와 같으면 겹침이다. 저장 값과 응답의 띄어쓰기는 쓴 그대로다.
- `지 니`와 `지니`, `포근한 털실`과 `포근한털실`은 같은 닉네임이다(저장은 각자 쓴 모양).
- 경계와 오류: `포근한털실`이 있으면 다른 계정의 `포근한 털실`, `포 근 한 털 실`은 `409`.
- 같은 계정의 모든 답의 `author_nickname`은 그 계정의 `nickname`과 같다. `participants[].nickname`은
  그 계정의 지금 값이다.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import (
    AnswerApi,
    assert_error,
    nickname_key_of,
    nickname_result,
    temp_nickname,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import is_blocked, load_words, profile_now, put_ok

KNIT = "포근한털실"
SPACED = ["포근한 털실", "포 근 한 털 실", "포근한털 실", " 포근 한털실 "]
SPACED_IDS = ["one-space", "every-gap", "last-gap", "ends-and-inside"]


async def stored(engine: Any, user_id: str) -> tuple[str | None, str | None]:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                text("SELECT nickname, nickname_key FROM users WHERE id = :id"),
                {"id": uuid.UUID(user_id)},
            )
        ).one()
    return row[0], row[1]


@pytest.mark.parametrize("value", SPACED, ids=SPACED_IDS)
def test_first_profile_with_only_spaces_different_from_another_accounts_nickname_is_409(
    aapi: AnswerApi, value: str
) -> None:
    aapi.person(KNIT)
    b = aapi.person()
    r = aapi.post_profile(b.token, {"nickname": value, "icon": fresh_icon()})
    assert_error(r, 409, "nickname_taken")
    assert profile_now(aapi, b)["nickname"] is None


@pytest.mark.parametrize("value", SPACED, ids=SPACED_IDS)
def test_changing_to_a_name_with_only_spaces_different_from_another_accounts_is_409(
    aapi: AnswerApi, value: str
) -> None:
    aapi.person(KNIT)
    b = aapi.person(temp_nickname())
    before = b.nickname
    r = aapi.put_nickname(b.token, {"nickname": value})
    assert_error(r, 409, "nickname_taken")
    assert profile_now(aapi, b)["nickname"] == before


def test_a_spaced_existing_name_blocks_the_same_letters_without_spaces(aapi: AnswerApi) -> None:
    aapi.person("포 근 한 털 실")
    b = aapi.person()
    r = aapi.post_profile(b.token, {"nickname": KNIT, "icon": fresh_icon()})
    assert_error(r, 409, "nickname_taken")
    c = aapi.person(temp_nickname())
    assert_error(aapi.put_nickname(c.token, {"nickname": "포근한 털 실"}), 409, "nickname_taken")


async def test_the_spacing_is_saved_and_shown_as_written_and_the_key_has_no_spaces(
    aapi: AnswerApi, auth_db: Any
) -> None:
    a = aapi.person("포근한 털실")
    assert a.nickname == "포근한 털실"
    assert profile_now(aapi, a)["nickname"] == "포근한 털실"
    assert aapi.get_nickname(a.token).json() == {"nickname": "포근한 털실"}
    assert await stored(auth_db, a.user_id) == ("포근한 털실", "포근한털실")

    season = aapi.new_season(a)
    code = season["invite_code"]
    item = aapi.answer(a, code, season["questions"][0]["id"], "털실 이야기")
    assert item["author_nickname"] == "포근한 털실"
    [listed] = aapi.answers_all(a, code)
    assert listed["author_nickname"] == "포근한 털실"
    summary = aapi.summary_ok(a, code)["summary"]
    assert [p["nickname"] for p in summary["participants"]] == ["포근한 털실"]


async def test_changing_only_the_spacing_of_ones_own_name_saves_the_new_shape_everywhere(
    aapi: AnswerApi, auth_db: Any
) -> None:
    a = aapi.person("포근한 털실")
    season = aapi.new_season(a)
    code = season["invite_code"]
    aapi.answer(a, code, season["questions"][0]["id"], "털실 이야기")

    assert put_ok(aapi, a, "포 근한털 실") == "포 근한털 실"
    assert await stored(auth_db, a.user_id) == ("포 근한털 실", "포근한털실")
    assert profile_now(aapi, a)["nickname"] == "포 근한털 실"
    assert [x["author_nickname"] for x in aapi.answers_all(a, code)] == ["포 근한털 실"]
    summary = aapi.summary_ok(a, code)["summary"]
    assert [p["nickname"] for p in summary["participants"]] == ["포 근한털 실"]


# ---------------------------------------------------------------- 성질

PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    max_examples=40,
)
# 반드시 있는 막는 낱말의 글자(`나`, `시`, `운`, `관`, `탈`, r)를 뺀 글자.
LETTERS = st.sampled_from(list("가다라마바아자차카타파하별빛숲털실abcdfgABCD019"))


def test_any_name_and_the_same_name_with_spaces_put_in_collide(aapi: AnswerApi) -> None:
    words = load_words()
    counter = {"n": 0}

    @given(base=st.text(alphabet=LETTERS, min_size=1, max_size=10), data=st.data())
    @PROPERTY_SETTINGS
    def check(base: str, data: st.DataObject) -> None:
        if nickname_result(base) is None or is_blocked(base, words):
            return
        counter["n"] += 1
        holder = f"{base}"
        # 글자 사이와 앞뒤에 U+0020을 임의로 넣는다(20자 이하).
        gaps = data.draw(st.lists(st.integers(0, 2), min_size=len(base) + 1,
                                  max_size=len(base) + 1))  # fmt: skip
        spaced = "".join(" " * g + c for g, c in zip(gaps, base, strict=False)) + " " * gaps[-1]
        if nickname_result(spaced) is None:
            return
        assert nickname_key_of(nickname_result(spaced) or "") == nickname_key_of(base)
        owner = aapi.person()
        r = aapi.post_profile(owner.token, {"nickname": holder, "icon": fresh_icon()})
        if r.status_code == 409:  # 앞 예시가 이미 같은 키를 썼다
            assert_error(r, 409, "nickname_taken")
            return
        assert r.status_code == 201, (holder, r.text)
        other = aapi.person()
        r = aapi.post_profile(other.token, {"nickname": spaced, "icon": fresh_icon()})
        assert_error(r, 409, "nickname_taken")
        # 쓴 쪽을 바꾸어도 같다: 띄어 쓴 이름이 먼저 있으면 붙여 쓴 이름이 겹친다.
        third = aapi.person()
        r = aapi.post_profile(third.token, {"nickname": base.upper(), "icon": fresh_icon()})
        assert_error(r, 409, "nickname_taken")

    check()
    assert counter["n"] > 0
