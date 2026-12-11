"""계약: `docs/architecture/contracts/seasons.md` "공개 이름"(#280)의 순수 함수 둘과 모델 열,
"용어"의
지난 시즌·질문 비교 키.

- `app.features.seasons.rules.is_past_season(reveal_at, now) -> bool`: `now >=
  past_season_at(reveal_at)`
  (= `reveal_at + 14일`). 시각(instant)으로 비교한다.
- `app.features.seasons.rules.question_text_key(text: str) -> str`: `str.isspace()`가 참인 글자와
  `unicodedata.category(c)`가 `P`·`Z`로 시작하는 글자를 모두 지운 문자열. 대소문자는 그대로.
- 모델 열 `Question.state`(기본 `"visible"`), `Season.closed_at`(처음 `NULL`).

아직 없는 모듈이라 `importlib`로 읽는다(타입 검사가 구현 전에도 통과하게).
"""

from __future__ import annotations

import importlib
import inspect
import unicodedata
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from hypothesis import example, given
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import KST

US = timedelta(microseconds=1)
FOURTEEN_DAYS = timedelta(days=14)


def rules() -> Any:
    return importlib.import_module("app.features.seasons.rules")


aware = st.datetimes(
    min_value=datetime(2001, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    max_value=datetime(2098, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    timezones=st.sampled_from([UTC, KST, timezone(timedelta(hours=-5, minutes=-30))]),
)
offsets = st.sampled_from([UTC, KST, timezone(timedelta(hours=-11)), timezone(timedelta(hours=13))])


def removed(c: str) -> bool:
    """계약 문장 그대로: 비교 키에서 지우는 글자."""
    return c.isspace() or unicodedata.category(c)[0] in ("P", "Z")


# ---------------------------------------------------------------- is_past_season


def test_is_past_season_is_false_one_microsecond_before_and_true_at_fourteen_days() -> None:
    reveal = datetime(2026, 12, 25, 19, 0, tzinfo=KST)
    assert rules().is_past_season(reveal, reveal + FOURTEEN_DAYS - US) is False
    assert rules().is_past_season(reveal, reveal + FOURTEEN_DAYS) is True
    assert rules().is_past_season(reveal, reveal + FOURTEEN_DAYS + US) is True
    assert rules().is_past_season(reveal, reveal) is False
    assert rules().is_past_season(reveal, reveal - timedelta(days=30)) is False


@given(reveal=aware, delta_us=st.integers(min_value=-(10**13), max_value=10**13), tz=offsets)
@example(reveal=datetime(2026, 12, 25, 10, 0, tzinfo=UTC), delta_us=0, tz=KST)
@example(reveal=datetime(2026, 12, 25, 10, 0, tzinfo=UTC), delta_us=-1, tz=KST)
def test_is_past_season_is_exactly_now_at_or_after_reveal_plus_fourteen_days(
    reveal: datetime, delta_us: int, tz: timezone
) -> None:
    now = (reveal + FOURTEEN_DAYS + timedelta(microseconds=delta_us)).astimezone(tz)
    assert rules().is_past_season(reveal, now) is (delta_us >= 0)


@given(reveal=aware, delta_us=st.integers(min_value=-(10**12), max_value=10**12))
def test_is_past_season_agrees_with_past_season_at(reveal: datetime, delta_us: int) -> None:
    now = reveal + timedelta(microseconds=delta_us) + FOURTEEN_DAYS
    assert rules().is_past_season(reveal, now) is (now >= rules().past_season_at(reveal))


@given(reveal=aware, now=aware)
def test_a_past_season_is_always_revealed(reveal: datetime, now: datetime) -> None:
    if rules().is_past_season(reveal, now):
        assert rules().is_revealed(reveal, now, roster_fixed_at=None) is True


# ---------------------------------------------------------------- question_text_key


@pytest.mark.parametrize(
    ("a", "b"),
    [
        ("올해 가장 큰 일은?", " 올해  가장 큰 일은 ? "),
        ("올해 가장 큰 일은?", "올해, 가장 큰 일은!"),
        ("???", "!!"),
        ("오늘\t무엇을\n했나", "오늘 무엇을 했나"),
        ("a\u3000b", "a b"),
        ("「따옴표」", "따옴표"),
        ("a\u00a0b", "ab"),
    ],
    ids=["spaces", "punct", "punct-only", "tab-newline", "ideographic-space", "brackets", "nbsp"],
)
def test_question_text_key_makes_contract_examples_the_same(a: str, b: str) -> None:
    assert rules().question_text_key(a) == rules().question_text_key(b)


@pytest.mark.parametrize(
    ("a", "b"),
    [("Hi", "hi"), ("가", "나"), ("a1", "a2"), ("?가?", "??")],
    ids=["case", "hangul", "digits", "letter-vs-punct"],
)
def test_question_text_key_keeps_case_and_other_characters(a: str, b: str) -> None:
    assert rules().question_text_key(a) != rules().question_text_key(b)


def test_question_text_key_of_punctuation_only_is_empty() -> None:
    assert rules().question_text_key("?!. ,") == ""
    assert rules().question_text_key("") == ""


def test_question_text_key_keeps_symbols_and_format_characters() -> None:
    # 범주 S*(기호), Cf(형식), N*(숫자)는 지우지 않는다.
    assert rules().question_text_key("♥ 2026 \u200b+") == "♥2026\u200b+"


@given(st.text(max_size=60))
def test_question_text_key_removes_exactly_spaces_punctuation_and_separators(text: str) -> None:
    assert rules().question_text_key(text) == "".join(c for c in text if not removed(c))


@given(st.text(max_size=60))
def test_question_text_key_is_idempotent_and_has_no_removed_characters(text: str) -> None:
    key = rules().question_text_key(text)
    assert isinstance(key, str)
    assert rules().question_text_key(key) == key
    assert not any(removed(c) for c in key)


@given(
    st.text(max_size=30),
    st.text(
        alphabet=st.characters(categories=["Po", "Ps", "Pe", "Pd", "Zs", "Zl", "Zp"]),
        max_size=5,
    ),
    st.text(max_size=30),
)
def test_inserting_punctuation_or_separators_does_not_change_the_key(
    left: str, noise: str, right: str
) -> None:
    assert rules().question_text_key(left + noise + right) == rules().question_text_key(
        left + right
    )


# ---------------------------------------------------------------- 시그니처와 모델


def test_the_two_rules_are_plain_functions_of_the_contract_arguments() -> None:
    for name, arity in (("is_past_season", 2), ("question_text_key", 1)):
        fn = getattr(rules(), name)
        assert not inspect.iscoroutinefunction(fn), name
        required = [
            p
            for p in inspect.signature(fn).parameters.values()
            if p.default is inspect.Parameter.empty
        ]
        assert len(required) == arity, (name, required)
        assert all(p.kind is not inspect.Parameter.KEYWORD_ONLY for p in required), name


def test_question_state_and_season_closed_at_are_model_columns() -> None:
    models = importlib.import_module("app.db.models")
    assert "state" in models.Question.__table__.columns
    assert "closed_at" in models.Season.__table__.columns
    assert models.Season.__table__.columns["closed_at"].nullable is True
    assert models.Question.__table__.columns["state"].nullable is False
