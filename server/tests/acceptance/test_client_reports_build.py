"""계약: `contracts/client-reports.md` "build 모양 (#209)", "요청 본문" `build` 행, "남기는 값"의
`build` 열, "경계와 오류"의 `build` 예시.

- `build`는 둘 중 하나와 **전체가 같을 때만** 그 값으로 남는다:
  날짜와 커밋 `^[0-9]{4}\\.[0-9]{2}\\.[0-9]{2}-[0-9a-f]{6,7}$`,
  커밋 해시 `^(?=[0-9]*[a-f])[0-9a-f]{7}$`(a-f가 하나 이상).
- 해시 길이를 고정해 숫자가 7자리를 넘을 수 없다(휴대폰 번호가 통째로 들어가지 못한다).
- `$`는 문자열 끝이다(끝 줄바꿈 허용 안 함). 숫자는 ASCII `0-9`다.
- 맞지 않거나 문자열이 아니거나 없으면 `"unknown"`이다. 항목은 버리지 않는다.
"""

from __future__ import annotations

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_client_reports import (
    MISSING,
    ReportsApp,
    assert_204,
    client_lines,
    error_item,
    is_build_shape,
    page_view,
    report,
    vital,
)
from tests.acceptance.support_lines import capture_lines

# 비ASCII 숫자는 `chr`로 만든다(소스에 섞이면 RUF001). ids는 따로 준다.
FW0, FW1, FW2, FW4, FW6 = (chr(0xFF10 + d) for d in (0, 1, 2, 4, 6))
AR0, AR1, AR2, AR4, AR6 = (chr(0x0660 + d) for d in (0, 1, 2, 4, 6))
DV1 = chr(0x0967)


def build_of(app: ReportsApp, value: object) -> str:
    with capture_lines() as cap:
        assert_204(app.post(report(page_view(), build=value)))
    lines = client_lines(cap)
    assert len(lines) == 1, lines  # build가 틀려도 항목은 버리지 않는다
    b = lines[0]["build"]
    assert isinstance(b, str), b
    return b


# ---------------------------------------------------------------- 계약 예시 그대로


@pytest.mark.parametrize(
    "value",
    ["2026.12.20-a1b2c3", "2026.12.20-a1b2c3d", "a1b2c3d"],
    ids=["date_and_commit_6", "date_and_commit_7", "commit_hash"],
)
def test_contract_example_builds_are_kept_as_they_are(reports: ReportsApp, value: str) -> None:
    assert build_of(reports, value) == value


@pytest.mark.parametrize(
    "value",
    [
        "01012345678",
        "01012345678a",
        "2026.12.20-01012345678",
        "0101234567800",
        "1765324800000",
        "K7MQ-XP2R",
        "1234567",
        "a1b2c3d4",
        "2026.12.20-a1b2c3\n",
        "a" * 41,
    ],
    ids=[
        "phone",
        "phone_with_hex_letter",
        "date_with_phone",
        "phone_13_digits",
        "sveltekit_version_13_digits",
        "invite_code",
        "digits_only_7",
        "hash_8",
        "trailing_newline",
        "len_41",
    ],
)
def test_contract_example_builds_become_unknown(reports: ReportsApp, value: str) -> None:
    assert build_of(reports, value) == "unknown"


# ---------------------------------------------------------------- 날짜와 커밋


@pytest.mark.parametrize(
    ("value", "kept"),
    [
        ("2026.12.20-a1b2c3", True),
        ("2026.12.20-a1b2c3d", True),
        ("2026.12.20-123456", True),
        ("2026.12.20-1234567", True),
        ("0000.00.00-abcdef", True),
        ("2026.12.20-a1b2c", False),
        ("2026.12.20-a1b2c3d4", False),
        ("2026.12.20-a1b2c3d4e5f6", False),
        ("2026.12.20-01012345678", False),
        ("2026.12.20-A1B2C3", False),
        ("2026.12.20-a1b2g3", False),
        ("2026-12-20-a1b2c3", False),
        ("2026.12.20.a1b2c3", False),
        ("2026.12.20a1b2c3", False),
        ("26.12.20-a1b2c3", False),
        ("2026.1.20-a1b2c3", False),
        ("2026.12.2-a1b2c3", False),
        ("20261.12.20-a1b2c3", False),
        ("2026.12.20-a1b2c3\n", False),
        ("\n2026.12.20-a1b2c3", False),
        (" 2026.12.20-a1b2c3", False),
        ("2026.12.20-a1b2c3 ", False),
        ("2026.12.20-a1b2c3_x", False),
        ("2026.12.20-a1b2c3-01012345678", False),
        (FW2 + FW0 + FW2 + FW6 + ".12.20-a1b2c3", False),
        (AR2 + AR0 + AR2 + AR6 + ".12.20-a1b2c3", False),
    ],
    ids=[
        "hex_6",
        "hex_7",
        "hex_digits_only_6",
        "hex_digits_only_7",
        "zero_date",
        "hex_5",
        "hex_8",
        "hex_12",
        "hex_phone_11",
        "hex_upper",
        "non_hex_letter",
        "dashes_in_date",
        "dot_before_commit",
        "no_dash",
        "year_2",
        "month_1",
        "day_1",
        "year_5",
        "trailing_newline",
        "leading_newline",
        "leading_space",
        "trailing_space",
        "suffix",
        "phone_suffix",
        "fullwidth_year",
        "arabic_indic_year",
    ],
)
def test_date_and_commit_build_shape(reports: ReportsApp, value: str, kept: bool) -> None:
    assert build_of(reports, value) == (value if kept else "unknown")


# ---------------------------------------------------------------- 커밋 해시


@pytest.mark.parametrize(
    ("value", "kept"),
    [
        ("a1b2c3d", True),
        ("abcdefa", True),
        ("123456a", True),
        ("a123456", True),
        ("fffffff", True),
        ("a1b2c3", False),
        ("a1b2c3d4", False),
        ("01012345678a", False),
        ("a1b2c3d4e5f6", False),
        ("f" * 40, False),
        ("a" * 41, False),
        ("1234567", False),
        ("1765324800000", False),
        ("0101234567800", False),
        ("A1B2C3D", False),
        ("a1B2c3d", False),
        ("a1b2c3g", False),
        ("k7mqxp2r", False),
        ("a1b2c3d\n", False),
        ("a1b2c3d ", False),
        ("a1b2c3" + FW4, False),
        ("a1b2c3" + AR4, False),
        (FW1 * 13, False),
        (AR1 * 13, False),
        (DV1 * 13, False),
        ("a1b2-c3d", False),
    ],
    ids=[
        "len_7",
        "letters_only",
        "one_letter_last",
        "one_letter_first",
        "len_7_f",
        "len_6",
        "len_8",
        "phone_with_letter_12",
        "len_12",
        "len_40",
        "len_41",
        "digits_only_7",
        "digits_only_13_version",
        "digits_only_13_phone",
        "upper",
        "mixed_case",
        "non_hex_letter",
        "invite_code_8",
        "trailing_newline",
        "trailing_space",
        "fullwidth_digit",
        "arabic_indic_digit",
        "fullwidth_13",
        "arabic_indic_13",
        "devanagari_13",
        "dash",
    ],
)
def test_commit_hash_build_shape(reports: ReportsApp, value: str, kept: bool) -> None:
    assert build_of(reports, value) == (value if kept else "unknown")


# ---------------------------------------------------------------- 그 밖


@pytest.mark.parametrize(
    "value",
    [
        "",
        "A_b.c-9",
        "abc/def",
        "Bearer a1b2c3d",
        "v1.2.3",
        "main",
        1765324800000,
        12345,
        1.5,
        True,
        None,
        ["a1b2c3d"],
        {"build": "a1b2c3d"},
        MISSING,
    ],
    ids=[
        "empty",
        "old_rule_chars",
        "slash",
        "bearer",
        "semver",
        "word",
        "int_13_digits",
        "int",
        "float",
        "bool",
        "null",
        "list",
        "object",
        "missing",
    ],
)
def test_other_build_values_become_unknown(reports: ReportsApp, value: object) -> None:
    assert build_of(reports, value) == "unknown"


def test_the_same_build_is_on_every_line_of_the_request(reports: ReportsApp) -> None:
    for value, expected in (("a1b2c3d", "a1b2c3d"), ("1765324800000", "unknown")):
        with capture_lines() as cap:
            assert_204(reports.post(report(page_view(), vital(), error_item(), build=value)))
        lines = client_lines(cap)
        assert [d["log_kind"] for d in lines] == ["page_view", "web_vital", "client_error"]
        assert {d["build"] for d in lines} == {expected}


def test_an_unknown_build_value_never_reaches_any_line(reports: ReportsApp) -> None:
    value = "01012345678"
    with capture_lines() as cap:
        assert_204(reports.post(report(page_view(), error_item(), build=value)))
        joined = "\n".join(ln.text for ln in cap.lines())
    assert value not in joined


# ---------------------------------------------------------------- 성질


def _with_hex_letter(s: str) -> str:
    return s if any(c in "abcdef" for c in s) else s[:-1] + "a"


shaped = st.one_of(
    st.from_regex(r"[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9a-f]{6,7}", fullmatch=True),
    st.from_regex(r"[0-9a-f]{7}", fullmatch=True).map(_with_hex_letter),
)
# 예전 모양(#209 앞 판): 이제는 모두 "unknown"이어야 하는 값이 많이 섞인다.
old_shaped = st.one_of(
    st.from_regex(r"[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9a-f]{6,12}", fullmatch=True),
    st.from_regex(r"[0-9a-f]{7,40}", fullmatch=True).map(_with_hex_letter),
    st.from_regex(r"[0-9]{13}", fullmatch=True),
)
near_miss = st.one_of(
    shaped.map(lambda s: s + "\n"),
    shaped.map(lambda s: s.upper()),
    shaped.map(lambda s: s[:-1]),
    old_shaped,
    shaped.flatmap(lambda s: st.sampled_from("0a.-_gZ ").map(lambda c: s + c)),
    st.from_regex(r"[0-9]{1,40}", fullmatch=True),
    st.text(alphabet="0123456789abcdefABCDEF.-_\n ", max_size=45),
    st.text(max_size=45),
)


@settings(
    max_examples=200, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(value=shaped)
def test_any_build_in_one_of_the_two_shapes_is_kept(reports: ReportsApp, value: str) -> None:
    assert is_build_shape(value), value
    assert build_of(reports, value) == value


@settings(
    max_examples=300, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(value=near_miss)
def test_a_build_is_kept_exactly_when_it_has_one_of_the_two_shapes(
    reports: ReportsApp, value: str
) -> None:
    got = build_of(reports, value)
    assert got == (value if is_build_shape(value) else "unknown"), (value, got)
