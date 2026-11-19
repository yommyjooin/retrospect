"""계약: `app.config.DatabaseSettings` (#45, `docs/architecture/server-foundation.md` "설정").

- 필드·기본값: `pool_size=5`, `max_overflow=10`, `pool_timeout_ms=5000`, `lock_timeout_ms=3000`,
  `statement_timeout_ms=10000`.
- 환경 변수는 표의 이름(대소문자 구분 없음). 빈 문자열은 없음(기본값).
- 범위 밖이면 `pydantic.ValidationError`. 키셋·`DATABASE_URL` 없이도 만들 수 있다.
"""

from __future__ import annotations

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from pydantic import ValidationError

# isort: split
from tests.acceptance.support_db_settings import (
    DB_ENV,
    DEFAULTS,
    FIELDS,
    RANGES,
    clear_db_env,
    database_settings,
    env_vars,
)

FIELD_NAMES = list(FIELDS)


@pytest.fixture(autouse=True)
def no_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_db_env(monkeypatch)


def values_of(s: object) -> dict[str, int]:
    return {f: getattr(s, f) for f in FIELD_NAMES}


# ------------------------------------------------ 기본값과 생성 조건


def test_database_settings_have_the_contract_defaults_without_environment() -> None:
    s = database_settings()
    assert values_of(s) == DEFAULTS
    for f in FIELD_NAMES:
        assert type(getattr(s, f)) is int, f


def test_database_settings_can_be_created_without_keysets_or_database_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in ("DATABASE_URL", "PHONE_AEAD_KEYSET", "PHONE_MAC_KEYSET", "KMS_KEK_URI"):
        monkeypatch.delenv(name, raising=False)
    assert values_of(database_settings()) == DEFAULTS


def test_database_settings_can_be_created_with_broken_keysets(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("PHONE_AEAD_KEYSET", "   ")
    monkeypatch.setenv("PHONE_MAC_KEYSET", "")
    assert values_of(database_settings()) == DEFAULTS


# ------------------------------------------------ 환경 변수 이름


def test_database_settings_read_every_field_from_its_own_environment_variable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 다섯 값을 모두 다르게 둬서 이름이 엇갈려 연결되면 잡는다.
    wanted = {
        "pool_size": 7,
        "max_overflow": 3,
        "pool_timeout_ms": 1234,
        "lock_timeout_ms": 250,
        "statement_timeout_ms": 4321,
    }
    for f, v in wanted.items():
        monkeypatch.setenv(DB_ENV[f], str(v))
    assert values_of(database_settings()) == wanted


@pytest.mark.parametrize("field", FIELD_NAMES)
def test_database_settings_read_one_variable_and_keep_other_defaults(
    monkeypatch: pytest.MonkeyPatch, field: str
) -> None:
    lo, _ = RANGES[field]
    value = lo + 1 if lo + 1 != DEFAULTS[field] else lo + 2
    monkeypatch.setenv(DB_ENV[field], str(value))
    assert values_of(database_settings()) == {**DEFAULTS, field: value}


@pytest.mark.parametrize("case", ["lower", "mixed"])
@pytest.mark.parametrize("field", FIELD_NAMES)
def test_database_settings_environment_variable_names_are_case_insensitive(
    monkeypatch: pytest.MonkeyPatch, field: str, case: str
) -> None:
    name = DB_ENV[field]
    if case == "lower":
        name = name.lower()
    else:
        name = "".join(c.lower() if i % 2 else c for i, c in enumerate(name))
    lo, _ = RANGES[field]
    value = lo + 1 if lo + 1 != DEFAULTS[field] else lo + 2
    monkeypatch.setenv(name, str(value))
    assert getattr(database_settings(), field) == value


@pytest.mark.parametrize("field", FIELD_NAMES)
def test_database_settings_do_not_read_the_bare_field_name_as_environment_variable(
    monkeypatch: pytest.MonkeyPatch, field: str
) -> None:
    # 계약: 환경 변수는 표의 이름(`DB_...`)이다. 필드 이름 그대로는 읽지 않는다.
    lo, _ = RANGES[field]
    value = lo + 1 if lo + 1 != DEFAULTS[field] else lo + 2
    monkeypatch.setenv(field.upper(), str(value))
    assert getattr(database_settings(), field) == DEFAULTS[field]


@pytest.mark.parametrize("field", FIELD_NAMES)
def test_database_settings_empty_environment_variable_means_default(
    monkeypatch: pytest.MonkeyPatch, field: str
) -> None:
    monkeypatch.setenv(DB_ENV[field], "")
    assert values_of(database_settings()) == DEFAULTS


def test_database_settings_all_empty_environment_variables_mean_defaults(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in DB_ENV.values():
        monkeypatch.setenv(name, "")
    assert values_of(database_settings()) == DEFAULTS


# ------------------------------------------------ 범위 경계 (환경 변수)


EDGES = [(f, "min") for f in FIELD_NAMES] + [(f, "max") for f in FIELD_NAMES]
EDGE_IDS = [f"{f}-{side}" for f, side in EDGES]


@pytest.mark.parametrize(("field", "side"), EDGES, ids=EDGE_IDS)
def test_database_settings_accept_range_edges_from_environment(
    monkeypatch: pytest.MonkeyPatch, field: str, side: str
) -> None:
    lo, hi = RANGES[field]
    value = lo if side == "min" else hi
    monkeypatch.setenv(DB_ENV[field], str(value))
    assert getattr(database_settings(), field) == value


@pytest.mark.parametrize(("field", "side"), EDGES, ids=EDGE_IDS)
def test_database_settings_reject_one_past_range_edges_from_environment(
    monkeypatch: pytest.MonkeyPatch, field: str, side: str
) -> None:
    lo, hi = RANGES[field]
    value = lo - 1 if side == "min" else hi + 1
    monkeypatch.setenv(DB_ENV[field], str(value))
    with pytest.raises(ValidationError):
        database_settings()


@pytest.mark.parametrize("field", FIELD_NAMES)
def test_database_settings_reject_negative_values_from_environment(
    monkeypatch: pytest.MonkeyPatch, field: str
) -> None:
    monkeypatch.setenv(DB_ENV[field], "-1")
    with pytest.raises(ValidationError):
        database_settings()


NON_INTEGERS = {
    "word": "abc",
    "fraction": "1.5",
    "with_unit": "250ms",
    "two_numbers": "5 5",
    "double_sign": "--5",
}


@pytest.mark.parametrize("value", list(NON_INTEGERS.values()), ids=list(NON_INTEGERS))
@pytest.mark.parametrize("field", FIELD_NAMES)
def test_database_settings_reject_non_integer_environment_values(
    monkeypatch: pytest.MonkeyPatch, field: str, value: str
) -> None:
    monkeypatch.setenv(DB_ENV[field], value)
    with pytest.raises(ValidationError):
        database_settings()


# ------------------------------------------------ 범위 경계 (인자)


@pytest.mark.parametrize(("field", "side"), EDGES, ids=EDGE_IDS)
def test_database_settings_accept_range_edges_as_arguments(field: str, side: str) -> None:
    lo, hi = RANGES[field]
    value = lo if side == "min" else hi
    assert getattr(database_settings(**{field: value}), field) == value


@pytest.mark.parametrize(("field", "side"), EDGES, ids=EDGE_IDS)
def test_database_settings_reject_one_past_range_edges_as_arguments(field: str, side: str) -> None:
    lo, hi = RANGES[field]
    value = lo - 1 if side == "min" else hi + 1
    with pytest.raises(ValidationError):
        database_settings(**{field: value})


# ------------------------------------------------ 성질: 범위 안은 그대로, 밖은 거부


def in_range(field: str) -> st.SearchStrategy[int]:
    lo, hi = RANGES[field]
    return st.integers(min_value=lo, max_value=hi)


def out_of_range(field: str) -> st.SearchStrategy[int]:
    lo, hi = RANGES[field]
    return st.integers(max_value=lo - 1) | st.integers(min_value=hi + 1)


@st.composite
def field_and_value(draw: st.DrawFn, inside: bool) -> tuple[str, int]:
    field = draw(st.sampled_from(FIELD_NAMES))
    value = draw(in_range(field) if inside else out_of_range(field))
    return field, value


@settings(max_examples=300, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(fv=field_and_value(inside=True))
def test_any_in_range_value_is_kept_as_given(fv: tuple[str, int]) -> None:
    field, value = fv
    assert getattr(database_settings(**{field: value}), field) == value


@settings(max_examples=300, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(fv=field_and_value(inside=False))
def test_any_out_of_range_value_is_rejected(fv: tuple[str, int]) -> None:
    field, value = fv
    with pytest.raises(ValidationError):
        database_settings(**{field: value})


@settings(max_examples=200, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(fv=field_and_value(inside=True))
def test_any_in_range_environment_value_is_read_as_that_integer(fv: tuple[str, int]) -> None:
    field, value = fv
    with env_vars({DB_ENV[field]: str(value)}):
        s = database_settings()
    assert values_of(s) == {**DEFAULTS, field: value}


@settings(max_examples=200, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(fv=field_and_value(inside=False))
def test_any_out_of_range_environment_value_is_rejected(fv: tuple[str, int]) -> None:
    field, value = fv
    with env_vars({DB_ENV[field]: str(value)}), pytest.raises(ValidationError):
        database_settings()
