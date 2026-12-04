"""계약: `docs/architecture/contracts/seasons.md` "초대 코드 (`app.invite_codes`)".

- 글자 집합: Crockford Base32 `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (`I`, `L`, `O`, `U` 없음).
- 정규형: 그 글자 8개. 보여주는 형: `XXXX-XXXX`.
- `normalize_invite_code`: `-`, U+0020, U+0009 제거 → ASCII 소문자만 대문자로 → `O`→`0`, `I`·`L`→`1`
  → 정확히 8글자·글자 집합 안이 아니면 `ValueError`.
- `format_invite_code`: 정규형이 아니면 `ValueError`.
- `generate_invite_code`: 정규형 하나. 부를 때마다 독립(난수 품질 자체는 테스트하지 않는다).

DB가 필요 없는 순수 함수 테스트다.
"""

from __future__ import annotations

import types
from typing import Any

import pytest
from hypothesis import example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import INVITE_ALPHABET, invite_codes

REMOVABLE = "- \t"  # 계약 1단계에서 지우는 글자
# 계약 3단계: 입력에서 이렇게 읽는다 (대소문자 모두, 2단계에서 대문자가 된 뒤).
LOOKALIKES = {"0": "Oo", "1": "IiLl"}
# 정규화 뒤에도 글자 집합 밖으로 남아야 하는 글자들.
# - U: 글자 집합에 없고 대체 규칙도 없다.
# - 다른 공백(줄바꿈, CR, NBSP, 전각 공백): 지우는 것은 `-`, U+0020, U+0009뿐이다.
# - 다른 대시(en dash, 전각 하이픈, 마이너스 기호): `-`(U+002D)만 지운다.
# - ASCII가 아닌 글자: 대문자로 바꾸는 것은 ASCII 소문자뿐이다. U+0131과 U+017F는
#   `str.upper()`로 ASCII `I`, `S`가 되지만 ASCII 소문자가 아니므로 그대로 남아 `ValueError`다.
# - 다른 문자 체계의 숫자·전각 글자: `str.isdigit()`/`isalnum()`류 검사로는 통과한다.
BAD_CHARS = [
    "U",
    "u",
    "\n",
    "\r",
    chr(0x00A0),  # NBSP
    chr(0x3000),  # 전각 공백
    chr(0x2013),  # en dash
    chr(0xFF0D),  # 전각 하이픈
    chr(0x2212),  # 마이너스 기호
    "_",
    ".",
    "+",
    "/",
    "*",
    chr(0x0131),  # 점 없는 i: upper()가 "I"
    chr(0x017F),  # 긴 s: upper()가 "S"
    chr(0x212A),  # 켈빈 기호: lower()가 "k"
    chr(0x00E9),  # é
    chr(0xFF21),  # 전각 A
    chr(0xFF10),  # 전각 0
    chr(0x0663),  # 아랍-인도 숫자 3
    chr(0x0410),  # 키릴 A
    chr(0x0000),
    "가",
]


def mod() -> Any:
    return invite_codes()


canonical_codes = st.text(alphabet=INVITE_ALPHABET, min_size=8, max_size=8)


def is_canonical(s: str) -> bool:
    return len(s) == 8 and all(c in INVITE_ALPHABET for c in s)


@st.composite
def noisy_variants(draw: st.DrawFn) -> tuple[str, str]:
    """(정규형, 같은 정규형으로 읽혀야 하는 입력).

    글자마다 대소문자를 섞고, `0`/`1`은 헷갈리는 글자로 바꾸고, 사이사이와 앞뒤에
    `-`, 공백, 탭을 아무 개수나 끼운다.
    """
    code = draw(canonical_codes)
    out: list[str] = []
    for ch in code:
        out.append(draw(st.text(alphabet=REMOVABLE, max_size=3)))
        choices = [ch]
        if ch.isalpha():
            choices.append(ch.lower())
        choices.extend(LOOKALIKES.get(ch, ""))
        out.append(draw(st.sampled_from(choices)))
    out.append(draw(st.text(alphabet=REMOVABLE, max_size=3)))
    return code, "".join(out)


# ---------------------------------------------------------------- generate_invite_code


def test_generated_code_is_eight_characters_from_the_alphabet() -> None:
    for _ in range(500):
        code = mod().generate_invite_code()
        assert isinstance(code, str)
        assert len(code) == 8, code
        assert set(code) <= set(INVITE_ALPHABET), code


def test_generated_code_never_contains_i_l_o_u() -> None:
    seen = "".join(mod().generate_invite_code() for _ in range(500))
    assert not set(seen) & set("ILOUilou")


def test_generated_code_is_already_in_normal_form() -> None:
    m = mod()
    for _ in range(200):
        code = m.generate_invite_code()
        assert m.normalize_invite_code(code) == code


def test_generated_codes_differ_from_call_to_call() -> None:
    codes = [mod().generate_invite_code() for _ in range(1000)]
    # 32^8 공간에서 1000개가 겹칠 확률은 무시할 만하다. 같은 값이 나오면 호출이 독립이 아니다.
    assert len(set(codes)) == len(codes)


# ---------------------------------------------------------------- normalize_invite_code


@given(code=canonical_codes)
@settings(max_examples=300)
def test_normalizing_a_normal_form_code_returns_it_unchanged(code: str) -> None:
    assert mod().normalize_invite_code(code) == code


@given(code=canonical_codes)
@settings(max_examples=300)
def test_normalizing_the_display_form_returns_the_normal_form(code: str) -> None:
    m = mod()
    assert m.normalize_invite_code(m.format_invite_code(code)) == code


@given(pair=noisy_variants())
@settings(max_examples=500)
@example(pair=("K7MQXP2R", "k7mq-xp2r"))
@example(pair=("K7MQXP2R", "K7MQ XP2R"))
@example(pair=("K7MQXP2R", "K7MQ\tXP2R"))
@example(pair=("K7MQXP2R", " -K-7-M-Q-X-P-2-R- \t"))
@example(pair=("K7MQ0P1R", "K7MQOPIR"))
@example(pair=("K7MQ0P1R", "k7mqopLr"))
@example(pair=("00000000", "OoOo0O0o"))
@example(pair=("11111111", "IiLl1IlL"))
def test_case_hyphens_spaces_tabs_and_o_i_l_lookalikes_do_not_change_the_normal_form(
    pair: tuple[str, str],
) -> None:
    code, variant = pair
    assert mod().normalize_invite_code(variant) == code


@given(
    pair=noisy_variants(),
    position=st.integers(min_value=0, max_value=7),
    bad=st.sampled_from(BAD_CHARS),
)
@settings(max_examples=500)
def test_a_noisy_code_with_one_character_outside_the_alphabet_is_a_value_error(
    pair: tuple[str, str], position: int, bad: str
) -> None:
    _, variant = pair
    # 정규화 뒤에 남는 글자 8개 중 하나를 나쁜 글자로 바꾼다(길이는 그대로 8).
    kept = [i for i, c in enumerate(variant) if c not in REMOVABLE]
    cut = kept[position]
    broken = variant[:cut] + bad + variant[cut + 1 :]
    with pytest.raises(ValueError):
        mod().normalize_invite_code(broken)


@given(
    code=canonical_codes,
    index=st.integers(min_value=0, max_value=7),
    bad=st.sampled_from(BAD_CHARS),
)
@settings(max_examples=300)
def test_replacing_one_character_with_a_character_outside_the_alphabet_is_a_value_error(
    code: str, index: int, bad: str
) -> None:
    broken = code[:index] + bad + code[index + 1 :]
    with pytest.raises(ValueError):
        mod().normalize_invite_code(broken)


@given(
    chars=st.text(alphabet=INVITE_ALPHABET, max_size=24).filter(lambda s: len(s) != 8),
    noise=st.text(alphabet=REMOVABLE, max_size=4),
)
@settings(max_examples=300)
@example(chars="K7MQXP2", noise="")
@example(chars="K7MQXP2RA", noise="")
@example(chars="", noise="")
@example(chars="", noise="-")
@example(chars="", noise=" \t-")
def test_a_code_that_is_not_exactly_eight_characters_after_cleanup_is_a_value_error(
    chars: str, noise: str
) -> None:
    raw = noise + chars[:4] + noise + chars[4:] + noise
    with pytest.raises(ValueError):
        mod().normalize_invite_code(raw)


@pytest.mark.parametrize(
    "raw",
    [
        "K7MQXP2U",
        "k7mqxp2u",
        "K7MQ\nXP2R",
        "K7MQ" + chr(0x00A0) + "XP2R",
        "K7MQ" + chr(0x3000) + "XP2R",
        "K7MQ" + chr(0x2013) + "XP2R",
        "".join(chr(ord(c) + 0xFEE0) for c in "K7MQXP2R"),  # 전각 K7MQXP2R
        "K7MQXP2" + chr(0x0131),
        "K7MQXP2" + chr(0x017F),
        "K7MQ_XP2R",
        "K7MQXP2R" + chr(0),
    ],
)
def test_normalize_rejects_examples_from_the_contract_with_value_error(raw: str) -> None:
    with pytest.raises(ValueError):
        mod().normalize_invite_code(raw)


def test_normalize_returns_a_str() -> None:
    assert type(mod().normalize_invite_code("k7mq-xp2r")) is str


# ---------------------------------------------------------------- format_invite_code


@given(code=canonical_codes)
@settings(max_examples=300)
@example(code="K7MQXP2R")
def test_display_form_is_first_four_hyphen_last_four(code: str) -> None:
    shown = mod().format_invite_code(code)
    assert shown == f"{code[:4]}-{code[4:]}"
    assert len(shown) == 9


def test_format_example_from_the_contract() -> None:
    assert mod().format_invite_code("K7MQXP2R") == "K7MQ-XP2R"


@given(
    raw=st.text(
        alphabet=INVITE_ALPHABET + INVITE_ALPHABET.lower() + "ILOUilou- \t" + "".join(BAD_CHARS),
        max_size=12,
    ).filter(lambda s: not is_canonical(s))
)
@settings(max_examples=500)
@example(raw="K7MQ-XP2R")
@example(raw="k7mqxp2r")
@example(raw="K7MQOP1R")
@example(raw="K7MQXP2U")
@example(raw="K7MQXP2")
@example(raw="K7MQXP2RA")
@example(raw="")
@example(raw=" K7MQXP2R")
def test_format_rejects_anything_that_is_not_normal_form_with_value_error(raw: str) -> None:
    with pytest.raises(ValueError):
        mod().format_invite_code(raw)


# ---------------------------------------------------------------- 7f638c0: 공개 이름

PUBLIC_NAMES = {
    "ALPHABET",
    "LENGTH",
    "is_normal_form",
    "generate_invite_code",
    "normalize_invite_code",
    "format_invite_code",
}


def public_names(module: Any) -> set[str]:
    """모듈 수준에서 밑줄로 시작하지 않는 이름 중, 이 모듈이 정의한 것.

    제외 규칙(가져온 것은 공개 이름으로 보지 않는다):
    - 모듈 객체(`import secrets` 등).
    - `__module__`이 있고 그 값이 이 모듈이 아닌 객체: 가져온 함수·클래스(`from secrets import
      choice`), typing 형식(`Final` 등), `from __future__ import annotations`의 `annotations`.
    - 뮤테이션 도구(mutmut 3)가 실행 중에 모듈에 넣는 이름: `__mutmut`이 들어간 이름
      (`x_normalize_invite_code__mutmut_7` 등)과 `mutants_`로 시작하는 이름. 계약의 이름이 아니라
      `mutation.yml` 실행에서만 생기는 도구 산물이다.
    상수(str, int 등 `__module__`이 없는 값)는 모두 센다.
    """
    names = set()
    for name, obj in vars(module).items():
        if name.startswith("_") or isinstance(obj, types.ModuleType):
            continue
        if "__mutmut" in name or name.startswith("mutants_"):
            continue
        owner = getattr(obj, "__module__", None)
        if owner is not None and owner != module.__name__:
            continue
        names.add(name)
    return names


def test_the_public_names_are_exactly_the_six_from_the_contract() -> None:
    assert public_names(mod()) == PUBLIC_NAMES


def test_the_public_name_rule_ignores_only_mutation_tool_names() -> None:
    # 제외 규칙이 너무 넓어지지 않았는지: mutmut 이름은 빠지고, 그 밖의 새 공개 이름은 잡힌다.
    fake = types.ModuleType("app.invite_codes_fake")
    for name in PUBLIC_NAMES:
        setattr(fake, name, 1)
    fake.x_normalize_invite_code__mutmut_7 = 1  # type: ignore[attr-defined]
    fake.x_format_invite_code__mutmut_orig = 1  # type: ignore[attr-defined]
    fake.mutants_x_format_invite_code__mutmut = 1  # type: ignore[attr-defined]
    fake._private = 1  # type: ignore[attr-defined]
    assert public_names(fake) == PUBLIC_NAMES
    fake.EXTRA = "x"  # type: ignore[attr-defined]
    fake.mutmut_like = 1  # type: ignore[attr-defined]
    assert public_names(fake) == PUBLIC_NAMES | {"EXTRA", "mutmut_like"}


def test_alphabet_is_exactly_the_contract_string_in_order() -> None:
    alphabet = mod().ALPHABET
    assert type(alphabet) is str
    assert alphabet == "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    assert alphabet == INVITE_ALPHABET
    assert len(alphabet) == 32


def test_length_is_the_int_8() -> None:
    length = mod().LENGTH
    assert type(length) is int
    assert length == 8


@pytest.mark.parametrize(
    "code",
    ["K7MQXP2R", "00000000", "ZZZZZZZZ", "0123ABYZ", "HJKMNPQR", "STVWXYZ9"],
)
def test_is_normal_form_is_true_for_normal_form_codes(code: str) -> None:
    assert mod().is_normal_form(code) is True


@pytest.mark.parametrize(
    "code",
    [
        pytest.param("k7mqxp2r", id="lowercase"),
        pytest.param("K7MQxP2R", id="one-lowercase"),
        pytest.param("K7MQ-XP2R", id="display-form"),
        pytest.param("K7MQOP2R", id="has-O"),
        pytest.param("K7MQIP2R", id="has-I"),
        pytest.param("K7MQLP2R", id="has-L"),
        pytest.param("K7MQXP2U", id="has-U"),
        pytest.param("K7MQXP2", id="7-chars"),
        pytest.param("K7MQXP2RA", id="9-chars"),
        pytest.param("", id="empty"),
        pytest.param(" K7MQXP2R", id="leading-space"),
        pytest.param("K7MQ\tXP2", id="tab"),
        pytest.param("".join(chr(ord(c) + 0xFEE0) for c in "K7MQXP2R"), id="fullwidth"),
        pytest.param("K7MQXP2" + chr(0x0663), id="arabic-indic-digit"),
        pytest.param("K7MQXP2" + chr(0xD800), id="lone-surrogate"),
        pytest.param("K7MQXP2" + chr(0), id="nul"),
    ],
)
def test_is_normal_form_is_false_without_normalizing(code: str) -> None:
    assert mod().is_normal_form(code) is False


def test_is_normal_form_of_a_generated_code_is_always_true() -> None:
    m = mod()
    for _ in range(500):
        assert m.is_normal_form(m.generate_invite_code()) is True


@given(code=canonical_codes)
@settings(max_examples=300)
def test_is_normal_form_is_true_for_every_normal_form_code(code: str) -> None:
    assert mod().is_normal_form(code) is True


def normalizes_to_itself(raw: str) -> bool:
    try:
        return bool(mod().normalize_invite_code(raw) == raw)
    except ValueError:
        return False


@given(
    raw=st.one_of(
        st.text(max_size=12),
        st.text(
            alphabet=INVITE_ALPHABET
            + INVITE_ALPHABET.lower()
            + "ILOUilou- \t"
            + "".join(BAD_CHARS),
            max_size=12,
        ),
        canonical_codes,
        noisy_variants().map(lambda pair: pair[1]),
    )
)
@settings(max_examples=1000)
@example(raw="K7MQXP2R")
@example(raw="k7mqxp2r")
@example(raw="K7MQ-XP2R")
@example(raw="K7MQOP2R")
@example(raw="")
def test_is_normal_form_agrees_with_normalize_returning_the_input_unchanged(raw: str) -> None:
    result = mod().is_normal_form(raw)
    assert type(result) is bool
    assert result == normalizes_to_itself(raw)
    assert result == is_canonical(raw)


@given(raw=st.text(max_size=40))
@settings(max_examples=500)
def test_is_normal_form_never_raises(raw: str) -> None:
    assert type(mod().is_normal_form(raw)) is bool


@given(raw=st.text(max_size=12))
@settings(max_examples=500)
def test_format_accepts_exactly_what_is_normal_form_accepts(raw: str) -> None:
    m = mod()
    if m.is_normal_form(raw):
        assert m.format_invite_code(raw) == f"{raw[:4]}-{raw[4:]}"
    else:
        with pytest.raises(ValueError):
            m.format_invite_code(raw)
