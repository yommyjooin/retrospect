"""계약: `docs/architecture/contracts/azits.md` "공개 이름" — `app.core.nickname` (#501).

DB 없는 테스트다. 기대값은 answers 계약 "닉네임 규칙"을 테스트 쪽에서 옮긴 함수
(`support_answers.nickname_precis`, `nickname_result`, `nickname_key_of`)로 계산한다.

- `clean_nickname(value)`: NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 지움 → 연속 U+0020 하나로.
- `nickname_key_of(nickname)`: `str.lower()` 뒤 ZWJ·U+FE0E·U+FE0F·U+0020을 지운 값.
  `app.features.accounts.nickname_key_of`는 같은 객체다.
- `nickname_lookup_key(raw)`: 정리한 값이 길이 1-20, 금지 글자 없음, 보이는 글자 하나 이상, 비교
  키가
  빈 문자열 아님을 모두 만족하면 그 비교 키. 아니면 `None`. 막는 이름은 보지 않는다. 예외를 올리지
  않고 DB에 접근하지 않는다.
"""

from __future__ import annotations

import importlib
import inspect
from typing import Any

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_answers import (
    capture_app_sql,
    nickname_key_of,
    nickname_precis,
    nickname_result,
)
from tests.acceptance.support_azits import fullwidth


def core() -> Any:
    """계약 모듈 `app.core.nickname`. 구현 전에는 없으므로 `importlib`로 가져온다."""
    return importlib.import_module("app.core.nickname")


def expected_lookup(raw: str) -> str | None:
    cleaned = nickname_result(raw)
    return None if cleaned is None else nickname_key_of(cleaned)


# ---------------------------------------------------------------- 시그니처


def test_the_three_functions_have_the_contract_signatures() -> None:
    m = core()
    assert list(inspect.signature(m.nickname_key_of).parameters) == ["nickname"]
    assert list(inspect.signature(m.clean_nickname).parameters) == ["value"]
    assert list(inspect.signature(m.nickname_lookup_key).parameters) == ["raw"]


def test_accounts_reexports_the_same_nickname_key_of_object() -> None:
    accounts = importlib.import_module("app.features.accounts")
    assert accounts.nickname_key_of is core().nickname_key_of


# ---------------------------------------------------------------- 계약 예


def test_lookup_key_of_fullwidth_and_padded_names_is_the_plain_key() -> None:
    f = core().nickname_lookup_key
    assert f("\uff27\uff49\uff4e\uff49") == "gini"
    assert f(" gini ") == "gini"
    assert f("\uff27\uff49\uff4e\uff49") == f(" gini ") == f("GINI") == f("Gini")


def test_lookup_key_drops_spaces_inside_the_name() -> None:
    f = core().nickname_lookup_key
    assert f("포근한 털실") == "포근한털실"
    assert f("포근한털실") == "포근한털실"
    assert f("포근한　　털실") == "포근한털실"


@pytest.mark.parametrize(
    "raw",
    [
        pytest.param("", id="empty"),
        pytest.param("a" * 21, id="21-chars"),
        pytest.param("Gi​ni", id="zero-width-space"),
        pytest.param("ㅤ", id="hangul-filler"),
        pytest.param("́", id="combining-only"),
        pytest.param("‍", id="zwj-only"),
        pytest.param("   ", id="spaces-only"),
        pytest.param("　", id="ideographic-space-only"),
        pytest.param("지\t니", id="tab"),
        pytest.param("Gi‮ni", id="bidi-override"),
        pytest.param("Gini﷐", id="noncharacter"),
        pytest.param("Gini͸", id="unassigned"),
        pytest.param("⠀", id="braille-blank"),
        pytest.param("Gi\x00ni", id="nul"),
        pytest.param("Gi\ud800ni", id="lone-surrogate"),
    ],
)
def test_lookup_key_is_none_for_names_the_rules_reject(raw: str) -> None:
    assert core().nickname_lookup_key(raw) is None


def test_lookup_key_at_20_chars_is_a_key_and_at_21_chars_is_none() -> None:
    f = core().nickname_lookup_key
    assert f("가" * 20) == "가" * 20
    assert f("가" * 21) is None
    # 길이는 정리한 값으로 센다: 앞뒤 공백은 빠진다.
    assert f("  " + "가" * 20 + "  ") == "가" * 20


def test_lookup_key_keeps_names_that_are_blocked_words() -> None:
    # 막는 이름(answers 계약 "막는 이름")은 보지 않는다: 이미 저장된 닉네임은 그대로라서.
    f = core().nickname_lookup_key
    assert f("나") == "나"
    assert f("운영자") == "운영자"
    assert f("시발") == "시발"


def test_lookup_key_removes_the_key_removed_characters() -> None:
    f = core().nickname_lookup_key
    assert f("Gini‍") == "gini"
    assert f("Gini️") == "gini"
    assert f("❤️") == "❤"


def test_lookup_key_does_not_touch_the_database() -> None:
    with capture_app_sql() as captured:
        for raw in ("Gini", "", "a" * 21, "포근한 털실"):
            core().nickname_lookup_key(raw)
    assert captured == []


def test_clean_nickname_examples() -> None:
    clean = core().clean_nickname
    assert clean("\uff27\uff49\uff4e\uff49") == "Gini"
    assert clean("  지  니  ") == "지 니"
    assert clean("지　\u00a0니") == "지 니"
    assert clean("포근한 털실") == "포근한 털실"


def test_nickname_key_of_examples() -> None:
    key = core().nickname_key_of
    assert key("Gini") == "gini"
    assert key("포근한 털실") == "포근한털실"
    assert key("Ä") == "ä"
    assert key("Gini‍︎️") == "gini"


# ---------------------------------------------------------------- 성질

names = st.one_of(
    st.text(max_size=30),
    st.text(alphabet=st.sampled_from("Gin i지니 　‍️\uff27́​"), max_size=24),
)


@given(raw=names)
@settings(max_examples=400, deadline=None)
def test_lookup_key_follows_the_nickname_rules_for_any_text(raw: str) -> None:
    assert core().nickname_lookup_key(raw) == expected_lookup(raw)


@given(raw=st.text(max_size=30))
@settings(max_examples=300, deadline=None)
def test_clean_nickname_is_the_four_step_cleanup_for_any_text(raw: str) -> None:
    assert core().clean_nickname(raw) == nickname_precis(raw)


@given(raw=st.text(max_size=30))
@settings(max_examples=300, deadline=None)
def test_nickname_key_of_matches_the_rule_for_any_cleaned_text(raw: str) -> None:
    cleaned = nickname_precis(raw)
    assert core().nickname_key_of(cleaned) == nickname_key_of(cleaned)


@given(
    raw=st.text(
        alphabet=st.characters(min_codepoint=0x21, max_codepoint=0x7E), min_size=1, max_size=18
    )
)
@settings(max_examples=200, deadline=None)
def test_case_fullwidth_and_spacing_variants_share_one_lookup_key(raw: str) -> None:
    f = core().nickname_lookup_key
    base = f(raw)
    assert base == raw.lower()
    assert f(raw.upper()) == base
    assert f(raw.lower()) == base
    assert f(fullwidth(raw)) == base
    assert f(" " + raw + "　") == base
    spaced = " ".join(raw)
    if len(spaced) <= 20:
        assert f(spaced) == base


@given(raw=st.text(max_size=40))
@settings(max_examples=300, deadline=None)
def test_lookup_key_never_raises_and_returns_str_or_none(raw: str) -> None:
    value = core().nickname_lookup_key(raw)
    assert value is None or (isinstance(value, str) and value != "")
