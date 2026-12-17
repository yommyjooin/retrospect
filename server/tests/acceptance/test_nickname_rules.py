"""계약: `docs/architecture/contracts/answers.md` "닉네임 규칙 (RFC 8266 Nickname 프로필을 따른다)",
"`PUT /me/nickname`", "경계와 오류"(닉네임). 계약 커밋 b294d39.

- 정리, 순서대로: (1) NFKC (2) `Zs`를 모두 U+0020으로 (3) 앞뒤 U+0020 제거 (4) 연속 U+0020을 하나로.
- 금지 글자(정리한 값에 하나라도 있으면 `400 invalid_nickname`): U+0000, 짝 없는 서로게이트,
  `Cc`, `Cf`(U+200D는 허용), `Co`, `Zl`, `Zp`, 한글 채움 문자 U+115F·U+1160·U+3164·U+FFA0.
- 길이: 정리한 값이 1-20 코드 포인트.
- 키 `nickname_key_of`: 정리한 값의 `str.lower()`에서 "키에서 지우는 글자"와 U+0020(#76 2b)을
  지운 값. 다른 계정의 키와 같으면
  `409 nickname_taken`.
- 계약의 "결과 예"는 하나씩 테스트 하나로 옮겼다.
"""

from __future__ import annotations

import unicodedata
import uuid
from typing import Any

import pytest
from sqlalchemy import select

# isort: split
from app.db.models import Answer, User

# isort: split
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    nickname_char_is_forbidden,
    nickname_key_of,
    nickname_precis,
    nickname_result,
    temp_nickname,
)
from tests.acceptance.support_icons import fresh_icon

ZWJ = "\u200d"
VS15 = "\ufe0e"  # 텍스트 모양 선택자
VS16 = "\ufe0f"  # 이모지 모양 선택자
HEART = "\u2764"
BRAILLE_BLANK = "\u2800"
COMBINING_ACUTE = "\u0301"
FULLWIDTH_GINI = "\uff27\uff49\uff4e\uff49"  # 전각 "Gini"
FULLWIDTH_A = "\uff21"
OGHAM_SPACE = "\u1680"  # Zs인데 NFKC가 바꾸지 않는다: 정리 \u2461가 따로 필요한 글자
IDEOGRAPHIC_SPACE = "\u3000"
LIGATURE_SALLA = "\ufdfa"  # NFKC로 18자가 되는 한 글자


def put_ok(api: AnswerApi, p: Person, nickname: str) -> str:
    r = api.put_nickname(p.token, {"nickname": nickname})
    assert r.status_code == 200, (nickname, r.text)
    assert set(r.json()) == {"nickname", "nickname_changeable"}, r.text  # #487
    value: str = r.json()["nickname"]
    return value


def get_value(api: AnswerApi, p: Person) -> str | None:
    r = api.get_nickname(p.token)
    assert r.status_code == 200, r.text
    value: str | None = r.json()["nickname"]
    return value


async def stored_user(engine: Any, user_id: str) -> tuple[str | None, str | None]:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                select(User.nickname, User.nickname_key).where(User.id == uuid.UUID(user_id))
            )
        ).one()
    return row[0], row[1]


def assert_collides(api: AnswerApi, first: str, second: str) -> None:
    """다른 계정이 `first`를 가진 뒤 `second`를 요청하면 409이고 아무것도 바뀌지 않는다."""
    a = api.person(temp_nickname())
    b = api.person(temp_nickname())
    saved_a = put_ok(api, a, first)
    original = b.nickname  # 처음 짓기만 한 계정: 센 바꾸기를 아직 할 수 있다(#76 2b)
    assert_error(api.put_nickname(b.token, {"nickname": second}), 409, "nickname_taken")
    assert get_value(api, b) == original
    assert get_value(api, a) == saved_a


# ---------------------------------------------------------------- 계약 "결과 예"

GINI_SPELLINGS = ["Gini", "gini", "GINI", FULLWIDTH_GINI]


@pytest.mark.parametrize("first", GINI_SPELLINGS)
@pytest.mark.parametrize("second", GINI_SPELLINGS)
def test_gini_gini_upper_gini_and_fullwidth_gini_all_collide(
    aapi: AnswerApi, first: str, second: str
) -> None:
    assert_collides(aapi, first, second)


def test_fullwidth_gini_is_saved_as_halfwidth_gini(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, FULLWIDTH_GINI) == "Gini"
    assert get_value(aapi, p) == "Gini"


@pytest.mark.parametrize(("first", "second"), [("Ä", "ä"), ("ä", "Ä")])
def test_a_umlaut_upper_and_lower_collide(aapi: AnswerApi, first: str, second: str) -> None:
    assert_collides(aapi, first, second)


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("Gini\u200b", id="gini-zero-width-space"),
        pytest.param("Gi\u202eni", id="gi-right-to-left-override-ni"),
        pytest.param("\u3164", id="hangul-filler-only"),
        pytest.param("지\t니", id="tab-inside"),
        # 계약 f54ffe5의 결과 예
        pytest.param("Gini\u034f", id="gini-combining-grapheme-joiner"),
        pytest.param("Gini\ufe00", id="gini-variation-selector-1"),
        pytest.param("Gini\ufdd0", id="gini-noncharacter"),
        pytest.param("Gini\u0378", id="gini-unassigned"),
        pytest.param(BRAILLE_BLANK, id="braille-blank-only"),
        pytest.param(COMBINING_ACUTE, id="combining-acute-only"),
    ],
)
async def test_contract_examples_that_are_400_invalid_nickname(
    aapi: AnswerApi, auth_db: Any, value: str
) -> None:
    p = aapi.person("원래값")
    assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")


async def test_gini_with_zwj_is_saved_with_the_zwj_and_key_gini(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, "Gini" + ZWJ) == "Gini" + ZWJ
    assert await stored_user(auth_db, p.user_id) == ("Gini" + ZWJ, "gini")


@pytest.mark.parametrize(("first", "second"), [("Gini", "Gini" + ZWJ), ("Gini" + ZWJ, "Gini")])
def test_gini_with_zwj_collides_with_gini(aapi: AnswerApi, first: str, second: str) -> None:
    assert_collides(aapi, first, second)


@pytest.mark.parametrize(("first", "second"), [("지 니", "지니"), ("지니", "지 니")])
def test_ji_ni_with_a_space_and_without_are_the_same_nickname(
    aapi: AnswerApi, first: str, second: str
) -> None:
    # 계약 0f09585(#76 2b): 띄어쓰기는 비교에서 뺀다. 저장은 각자 쓴 모양.
    assert_collides(aapi, first, second)


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("gini", "g\u0456ni", id="cyrillic-i"),
        pytest.param("a", "\u0430", id="cyrillic-a"),
        pytest.param("ozon", "\u03bfz\u03bfn", id="greek-omicron"),
    ],
)
def test_lookalike_letters_from_other_scripts_are_not_the_same_nickname(
    aapi: AnswerApi, first: str, second: str
) -> None:
    a = aapi.person(temp_nickname())
    b = aapi.person(temp_nickname())
    put_ok(aapi, a, first)
    assert put_ok(aapi, b, second) == second


# ---------------------------------------------------------------- 정리 \u2460: NFKC


@pytest.mark.parametrize(
    ("value", "saved"),
    [
        pytest.param(FULLWIDTH_GINI, "Gini", id="fullwidth-latin"),
        pytest.param("\uff11\uff12\uff13", "123", id="fullwidth-digits"),
        pytest.param("\uff76\uff80\uff76\uff85", "カタカナ", id="halfwidth-katakana"),
        pytest.param("\ufb01ne", "fine", id="fi-ligature"),
        pytest.param("x\u00b2", "x2", id="superscript-two"),
        pytest.param("\u2460", "1", id="circled-one"),
        pytest.param("\u212a", "K", id="kelvin-sign"),
        pytest.param(unicodedata.normalize("NFD", "지니"), "지니", id="nfd-hangul"),
        pytest.param("\u3131\u314f", "\uac00", id="compatibility-jamo-compose"),
    ],
)
def test_nfkc_is_applied_before_saving(aapi: AnswerApi, value: str, saved: str) -> None:
    assert unicodedata.normalize("NFKC", value) == saved
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, value) == saved
    assert get_value(aapi, p) == saved


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("123", "\uff11\uff12\uff13", id="fullwidth-digits"),
        pytest.param("fine", "\ufb01ne", id="ligature"),
        pytest.param("x2", "x\u00b2", id="superscript"),
        pytest.param("\uff76\uff80\uff76\uff85", "カタカナ", id="halfwidth-katakana-first"),
    ],
)
def test_values_that_are_the_same_after_nfkc_collide(
    aapi: AnswerApi, first: str, second: str
) -> None:
    assert_collides(aapi, first, second)


# ---------------------------------------------------------------- 정리 (2)-(4): 공백


ZS_SAMPLES = [
    " ",
    "\u00a0",
    OGHAM_SPACE,
    "\u2000",
    "\u2003",
    "\u2007",
    "\u200a",
    "\u202f",
    "\u205f",
    IDEOGRAPHIC_SPACE,
]


@pytest.mark.parametrize("space", ZS_SAMPLES, ids=[f"U+{ord(c):04X}" for c in ZS_SAMPLES])
def test_every_zs_space_inside_becomes_one_ascii_space(aapi: AnswerApi, space: str) -> None:
    assert unicodedata.category(space) == "Zs"
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, f"지{space}니") == "지 니"


@pytest.mark.parametrize("space", ZS_SAMPLES, ids=[f"U+{ord(c):04X}" for c in ZS_SAMPLES])
def test_zs_spaces_at_both_ends_are_removed(aapi: AnswerApi, space: str) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, f"{space}{space}지니{space}") == "지니"


@pytest.mark.parametrize(
    ("value", "saved"),
    [
        pytest.param("지  니", "지 니", id="two-spaces"),
        pytest.param("지     니", "지 니", id="five-spaces"),
        pytest.param(f"지 {OGHAM_SPACE}\u00a0{IDEOGRAPHIC_SPACE}니", "지 니", id="mixed-zs-run"),
        pytest.param(f"{OGHAM_SPACE}지  니 {OGHAM_SPACE}", "지 니", id="ends-and-inside"),
        pytest.param("a  b   c", "a b c", id="several-runs"),
    ],
)
def test_runs_of_spaces_are_saved_as_one_space(aapi: AnswerApi, value: str, saved: str) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, value) == saved


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("지 니", "지  니", id="two-spaces"),
        pytest.param("지 니", f"지{OGHAM_SPACE}니", id="ogham-space"),
        pytest.param("지 니", f"  지{IDEOGRAPHIC_SPACE} 니\u00a0", id="mixed"),
        pytest.param("지니", f"{OGHAM_SPACE}지니{OGHAM_SPACE}", id="ends"),
    ],
)
def test_values_that_are_the_same_after_space_cleaning_collide(
    aapi: AnswerApi, first: str, second: str
) -> None:
    assert_collides(aapi, first, second)


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(f"{OGHAM_SPACE}{IDEOGRAPHIC_SPACE}\u00a0 ", id="zs-only"),
        pytest.param(OGHAM_SPACE, id="ogham-only"),
        pytest.param("\u2003" * 25, id="many-em-spaces"),
    ],
)
async def test_a_value_of_only_zs_spaces_is_400(aapi: AnswerApi, auth_db: Any, value: str) -> None:
    p = aapi.person("원래값")
    assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("\t지니", id="leading-tab"),
        pytest.param("지니\n", id="trailing-newline"),
        pytest.param("\r\n지니", id="leading-crlf"),
        pytest.param("\x1c지니", id="leading-file-separator"),  # str.strip()은 지우는 Cc
        pytest.param("지니\x85", id="trailing-next-line"),  # str.strip()은 지우는 Cc
        pytest.param("\u200b지니", id="leading-zero-width-space"),
        pytest.param("지니\u2028", id="trailing-line-separator"),
        pytest.param("지니\u2029", id="trailing-paragraph-separator"),
        pytest.param(" \u3164지니", id="leading-hangul-filler"),
    ],
)
async def test_only_spaces_are_removed_from_the_ends_and_other_invisible_characters_are_400(
    aapi: AnswerApi, auth_db: Any, value: str
) -> None:
    p = aapi.person("원래값")
    assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")


# ---------------------------------------------------------------- 금지 글자


def _forbidden_samples() -> list[Any]:
    samples = {
        "Cc": ["\x00", "\x01", "\t", "\n", "\r", "\x1f", "\x7f", "\x85", "\x9f"],
        "Cf": [
            "\u00ad",
            "\u061c",
            "\u200b",
            "\u200c",
            "\u200e",
            "\u200f",
            "\u202a",
            "\u202b",
            "\u202c",
            "\u202d",
            "\u202e",
            "\u2060",
            "\u2066",
            "\u2067",
            "\u2068",
            "\u2069",
            "\ufeff",
            "\U000e0001",
        ],
        "Co": ["\ue000", "\uf8ff", "\U000f0000", "\U0010fffd"],
        "Zl": ["\u2028"],
        "Zp": ["\u2029"],
        "filler": ["\u115f", "\u1160", "\u3164", "\uffa0"],
        # 계약 f54ffe5: Default_Ignorable 고정 목록. 범주가 Cf가 아닌 것(Mn, Cn)을 골랐다.
        "ignorable-Mn": ["\u034f", "\u17b4", "\u180b", "\ufe00", "\ufe01", "\U000e0100"],
        "ignorable-other": [
            "\u180e",
            "\u2065",
            "\ufff0",
            "\U0001bca0",
            "\U0001d173",
            "\U000e0fff",
        ],
        "noncharacter": [
            "\ufdd0",
            "\ufdef",
            "\ufffe",
            "\uffff",
            "\U0001fffe",
            "\U0002ffff",
            "\U0010ffff",
        ],
        "Cn": ["\u0378", "\u0530", "\U0002fffd"],  # 파이썬 3.12(Unicode 15.0.0) 기준 미할당
        "braille-blank": [BRAILLE_BLANK],
    }
    params = []
    for kind, chars in samples.items():
        for c in chars:
            if kind in {"Cc", "Cf", "Co", "Zl", "Zp", "Cn"}:
                assert unicodedata.category(c) == kind, (hex(ord(c)), kind)
            if kind == "ignorable-Mn":
                assert unicodedata.category(c) == "Mn", hex(ord(c))
            assert nickname_char_is_forbidden(c), hex(ord(c))
            params.append(pytest.param(c, id=f"{kind}-U+{ord(c):04X}"))
    return params


FORBIDDEN = _forbidden_samples()


@pytest.mark.parametrize("char", FORBIDDEN)
async def test_a_forbidden_character_anywhere_is_400_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, char: str
) -> None:
    p = aapi.person("원래값")
    for value in (f"지{char}니", f"지니{char}", f"{char}지니", char, f"Gini {char}"):
        assert nickname_result(value) is None, value
        assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")


@pytest.mark.parametrize("char", FORBIDDEN)
def test_a_first_profile_with_a_forbidden_character_is_400_and_the_account_stays_null(
    aapi: AnswerApi, char: str
) -> None:
    # #76 2a: 처음 짓기(`POST /me/profile`)의 닉네임도 같은 규칙(검사 ②).
    p = aapi.person()
    r = aapi.post_profile(p.token, {"nickname": f"Gi{char}ni", "icon": fresh_icon()})
    assert_error(r, 400, "invalid_nickname")
    assert aapi.get_profile(p.token).json() == {
        "nickname": None,
        "icon": None,
        "nickname_changeable": False,
        "icon_changeable": False,
    }


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("\U0001f469\u200d\U0001f4bb", id="woman-technologist"),
        pytest.param("\U0001f468\u200d\U0001f469\u200d\U0001f467", id="family"),
        pytest.param("지" + ZWJ + "니", id="zwj-between-hangul"),
        pytest.param(ZWJ + "지니", id="leading-zwj"),
        pytest.param("지니" + ZWJ, id="trailing-zwj"),
    ],
)
async def test_zwj_is_allowed_and_kept_in_the_saved_value(
    aapi: AnswerApi, auth_db: Any, value: str
) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, value) == value
    assert await stored_user(auth_db, p.user_id) == (value, nickname_key_of(value))


# ---------------------------------------------------------------- 키에서 지우는 글자 (f54ffe5)


async def test_red_heart_with_vs16_is_saved_as_sent_and_its_key_is_the_bare_heart(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, HEART + VS16) == HEART + VS16
    assert await stored_user(auth_db, p.user_id) == (HEART + VS16, HEART)


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("Gini", "Gini" + VS16, id="gini-then-vs16"),
        pytest.param("Gini" + VS16, "gini", id="vs16-then-gini"),
        pytest.param("Gini" + VS15, "GINI", id="vs15"),
        pytest.param(HEART + VS16, HEART, id="heart-emoji-then-bare"),
        pytest.param(HEART, HEART + VS16, id="bare-then-heart-emoji"),
        pytest.param(HEART + VS15, HEART + VS16, id="text-then-emoji-presentation"),
        pytest.param("Gini" + ZWJ + VS16, "gini", id="zwj-and-vs16"),
    ],
)
def test_values_that_differ_only_by_key_removed_characters_collide(
    aapi: AnswerApi, first: str, second: str
) -> None:
    assert_collides(aapi, first, second)


@pytest.mark.parametrize(
    ("value", "key"),
    [
        pytest.param("Gini" + VS16, "gini", id="vs16"),
        pytest.param("Gini" + VS15, "gini", id="vs15"),
        pytest.param(f"A{VS16}{ZWJ}{VS15}b", "ab", id="all-three"),
        pytest.param("\U0001f468\u200d\U0001f469\ufe0f", "\U0001f468\U0001f469", id="emoji"),
    ],
)
async def test_vs15_and_vs16_are_allowed_kept_and_removed_from_the_key(
    aapi: AnswerApi, auth_db: Any, value: str, key: str
) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, value) == value
    assert await stored_user(auth_db, p.user_id) == (value, key)


# ---------------------------------------------------------------- 보이는 글자 (f54ffe5)


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(COMBINING_ACUTE, id="Mn-only"),
        pytest.param(COMBINING_ACUTE + "\u0302\u0303", id="Mn-x3"),
        pytest.param("\u20dd", id="Me-only"),
        pytest.param("\u0903", id="Mc-only"),
        pytest.param(f" {COMBINING_ACUTE} {COMBINING_ACUTE} ", id="Mn-and-spaces"),
        pytest.param(COMBINING_ACUTE + ZWJ, id="Mn-and-zwj"),
        pytest.param(COMBINING_ACUTE + VS16, id="Mn-and-vs16"),
    ],
)
async def test_a_value_without_a_letter_number_punctuation_or_symbol_is_400(
    aapi: AnswerApi, auth_db: Any, value: str
) -> None:
    assert nickname_result(value) is None
    p = aapi.person("원래값")
    assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("a", id="L"),
        pytest.param("7", id="N"),
        pytest.param("!", id="P"),
        pytest.param("\u2605", id="S-star"),
        pytest.param(HEART, id="S-heart"),
        pytest.param("e" + COMBINING_ACUTE, id="letter-and-Mn"),
        pytest.param(COMBINING_ACUTE + "_", id="Mn-then-punctuation"),
        pytest.param("\u0903" + "1", id="Mc-then-number"),
    ],
)
def test_one_visible_character_is_enough(aapi: AnswerApi, value: str) -> None:
    expected = nickname_precis(value)
    assert nickname_result(value) == expected
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, value) == expected


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(ZWJ, id="zwj-only"),
        pytest.param(ZWJ * 3, id="zwj-x3"),
        pytest.param(f"  {ZWJ}{IDEOGRAPHIC_SPACE}", id="zwj-between-stripped-spaces"),
        pytest.param(f"{OGHAM_SPACE}{ZWJ}{ZWJ} ", id="zwj-x2-with-zs-ends"),
        pytest.param(VS16, id="vs16-only"),
        pytest.param(ZWJ + VS15 + VS16, id="all-key-removed"),
    ],
)
async def test_a_value_whose_key_is_empty_is_400_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, value: str
) -> None:
    # 계약 172ed5c: 비교 키가 빈 문자열이면(U+200D만) 400 invalid_nickname.
    assert nickname_key_of(nickname_precis(value)) == ""
    assert nickname_result(value) is None
    p = aapi.person("원래값")
    assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")
    q = aapi.person()
    r = aapi.post_profile(q.token, {"nickname": value, "icon": fresh_icon()})
    assert_error(r, 400, "invalid_nickname")
    assert get_value(aapi, q) is None


def test_a_zwj_next_to_a_visible_character_still_has_a_nonempty_key(aapi: AnswerApi) -> None:
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, ZWJ + "a" + ZWJ) == ZWJ + "a" + ZWJ


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("\U0001f469\u200d\U0001f4bb", "\U0001f469\U0001f4bb", id="emoji-with-zwj"),
        pytest.param("\U0001f469\U0001f4bb", "\U0001f469\u200d\U0001f4bb", id="emoji-without"),
        pytest.param("지니", "지" + ZWJ + "니", id="hangul"),
        pytest.param("지니", ZWJ + "지니" + ZWJ, id="both-ends"),
    ],
)
def test_values_that_differ_only_by_zwj_collide(aapi: AnswerApi, first: str, second: str) -> None:
    assert_collides(aapi, first, second)


# ---------------------------------------------------------------- 길이(정리한 값의 코드 포인트)


@pytest.mark.parametrize(
    ("value", "saved"),
    [
        pytest.param(FULLWIDTH_A * 20, "A" * 20, id="20-fullwidth"),
        pytest.param(
            "가" * 10 + "  " + "가" * 9, "가" * 10 + " " + "가" * 9, id="21-to-20-collapse"
        ),
        pytest.param(
            "가" * 5 + "   " + "가" * 5 + "    " + "가" * 8,
            "가" * 5 + " " + "가" * 5 + " " + "가" * 8,
            id="25-to-20-two-runs",
        ),
        pytest.param(
            IDEOGRAPHIC_SPACE * 5 + "가" * 20 + OGHAM_SPACE * 3, "가" * 20, id="28-to-20-ends"
        ),
        pytest.param(
            LIGATURE_SALLA + "ab",
            unicodedata.normalize("NFKC", LIGATURE_SALLA) + "ab",
            id="3-expands-to-20",
        ),
        pytest.param("가" * 19 + ZWJ, "가" * 19 + ZWJ, id="19-plus-zwj-is-20"),
        pytest.param("\u3131" * 20, "\u1100" * 20, id="20-compatibility-jamo"),
    ],
)
def test_a_value_of_20_code_points_after_cleaning_is_saved(
    aapi: AnswerApi, value: str, saved: str
) -> None:
    assert len(saved) == 20
    assert nickname_result(value) == saved
    p = aapi.person(temp_nickname())
    assert put_ok(aapi, p, value) == saved


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(FULLWIDTH_A * 21, id="21-fullwidth"),
        pytest.param("가" * 10 + " " + "가" * 10, id="21-with-one-inner-space"),
        pytest.param(IDEOGRAPHIC_SPACE + "가" * 21 + IDEOGRAPHIC_SPACE, id="21-after-ends"),
        pytest.param(LIGATURE_SALLA + "abc", id="4-expands-to-21"),
        pytest.param(LIGATURE_SALLA * 2, id="2-expands-to-37"),
        pytest.param("가" * 20 + ZWJ, id="20-plus-zwj-is-21"),
    ],
)
async def test_a_value_of_21_code_points_after_cleaning_is_400(
    aapi: AnswerApi, auth_db: Any, value: str
) -> None:
    assert len(nickname_precis(value)) > 20
    p = aapi.person("원래값")
    assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == ("원래값", "원래값")


# ---------------------------------------------------------------- 답에 보이는 값


async def test_answers_show_the_cleaned_nickname(aapi: AnswerApi, auth_db: Any) -> None:
    owner = aapi.person("주인")
    me = aapi.person(f"{IDEOGRAPHIC_SPACE}\uff2a\uff49\uff4e\uff49  트리{OGHAM_SPACE}")
    assert me.nickname == "Jini 트리"
    s = aapi.new_season(owner)
    item = aapi.answer(me, s["invite_code"], s["questions"][0]["id"], "답")
    assert item["author_nickname"] == "Jini 트리"
    put_ok(aapi, me, f"새{IDEOGRAPHIC_SPACE}{IDEOGRAPHIC_SPACE}이름{ZWJ}")
    async with auth_db.connect() as conn:
        rows = (
            await conn.execute(
                select(Answer.author_nickname).where(Answer.user_id == uuid.UUID(me.user_id))
            )
        ).all()
    assert [r[0] for r in rows] == [f"새 이름{ZWJ}"]
    answers = aapi.answers_all(me, s["invite_code"])
    assert [a["author_nickname"] for a in answers] == [f"새 이름{ZWJ}"]
    summary = aapi.summary_ok(me, s["invite_code"])["summary"]
    # 함께한 사람: 나와 닉네임 있는 주인. `nickname_key` 순서로 "새 이름" < "주인".
    assert summary["participants"] == [
        {"nickname": f"새 이름{ZWJ}", "icon": me.icon, "is_me": True},
        {"nickname": "주인", "icon": owner.icon, "is_me": False},
    ]


def test_the_key_helper_matches_the_contract_examples() -> None:
    # 이 파일의 기대값 계산이 계약 예시와 맞는지 먼저 확인한다(서버를 거치지 않는다).
    assert {nickname_key_of(nickname_precis(v)) for v in GINI_SPELLINGS} == {"gini"}
    assert nickname_key_of("Ä") == nickname_key_of("ä")
    assert nickname_key_of(nickname_precis("Gini" + ZWJ)) == "gini"
    assert nickname_precis("지  니") == "지 니"
    assert nickname_key_of("지 니") == nickname_key_of("지니")  # 0f09585
    assert nickname_key_of("포근한 털실") == nickname_key_of("포근한털실") == "포근한털실"
    for bad in ("Gini\u200b", "Gi\u202eni", "\u3164", "지\t니", ZWJ):
        assert nickname_result(bad) is None
    for bad in ("\u034f", "\ufe00", "\ufdd0", "\u0378"):
        assert nickname_result("Gini" + bad) is None
    assert nickname_result(BRAILLE_BLANK) is None
    assert nickname_result(COMBINING_ACUTE) is None
    assert nickname_result(HEART + VS16) == HEART + VS16
    assert nickname_key_of(HEART + VS16) == HEART
    assert nickname_key_of("Gini" + VS16) == "gini"
