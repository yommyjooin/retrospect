"""계약: `contracts/client-reports.md` "상한", "경계와 오류".

- 본문 16384바이트 → 받음, 16385바이트 → 전부 버림(`too_large`).
- 항목 20개 → 받음, 21개 → 전부 버림(`too_many_items`), 0개 → 전부 버림(`malformed`).
- 메시지는 거른 뒤 500글자(코드 포인트), 스택은 거른 뒤 4096글자에서 자른다. 거르기 → 자르기 순서.
"""

from __future__ import annotations

import pytest

# isort: split
from tests.acceptance.support_client_reports import (
    ReportsApp,
    assert_204,
    body_of_size,
    client_lines,
    error_item,
    page_view,
    report,
)
from tests.acceptance.support_lines import capture_lines


def test_a_body_of_exactly_16384_bytes_is_taken(reports: ReportsApp) -> None:
    with capture_lines() as cap:
        assert_204(reports.post(raw=body_of_size(16384, page_view())))
    assert len(client_lines(cap, "page_view")) == 1


def test_a_body_of_16385_bytes_is_dropped_whole(reports: ReportsApp) -> None:
    with capture_lines() as cap:
        assert_204(reports.post(raw=body_of_size(16385, page_view(), page_view("/"))))
    assert client_lines(cap) == []


def test_a_multibyte_body_is_measured_in_bytes_not_characters(reports: ReportsApp) -> None:
    # 글자 수로는 16384보다 훨씬 적지만 바이트로는 넘는다("가"는 UTF-8 3바이트).
    body = report(page_view(), pad="가" * 5462)  # 5462글자, 16386바이트
    with capture_lines() as cap:
        assert_204(reports.post(body))
    assert client_lines(cap) == []


@pytest.mark.parametrize(("n", "kept"), [(1, 1), (20, 20), (21, 0)], ids=["one", "twenty", "21"])
def test_up_to_20_items_are_taken_and_21_drops_them_all(
    reports: ReportsApp, n: int, kept: int
) -> None:
    with capture_lines() as cap:
        assert_204(reports.post(report(*[page_view()] * n)))
    assert len(client_lines(cap, "page_view")) == kept


def test_21_items_drop_all_even_if_some_are_invalid(reports: ReportsApp) -> None:
    with capture_lines() as cap:
        assert_204(reports.post(report(*[page_view()] * 19, {"type": "x"}, 5)))
    assert client_lines(cap) == []


def one_error(app: ReportsApp, **item: object) -> dict[str, object]:
    with capture_lines() as cap:
        assert_204(app.post(report(error_item(**item))))
    lines = client_lines(cap, "client_error")
    assert len(lines) == 1, lines
    return lines[0]


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("a" * 500, "a" * 500),
        ("a" * 501, "a" * 500),
        ("가" * 501, "가" * 500),
        ("\U0001f384" * 501, "\U0001f384" * 500),
        ("", ""),
    ],
    ids=["500", "501", "501_hangul", "501_astral", "empty"],
)
def test_the_message_is_cut_at_500_code_points(
    reports: ReportsApp, message: str, expected: str
) -> None:
    assert one_error(reports, message=message)["error_message"] == expected


@pytest.mark.parametrize(
    ("stack", "expected"),
    [("s" * 4096, "s" * 4096), ("s" * 4097, "s" * 4096), ("나" * 4097, "나" * 4096)],
    ids=["4096", "4097", "4097_hangul"],
)
def test_the_stack_is_cut_at_4096_code_points(
    reports: ReportsApp, stack: str, expected: str
) -> None:
    assert one_error(reports, stack=stack)["stack"] == expected


def test_filtering_happens_before_cutting_for_the_message(reports: ReportsApp) -> None:
    # 거르기 먼저: "x"*497 + " 123456789" → "x"*497 + " <n>"(501글자) → 500글자로 자름.
    # 자르기 먼저였다면 "x"*497 + " 12"가 남는다. (공백: 영숫자 21글자 이상 토큰 규칙을 피한다.)
    line = one_error(reports, message="x" * 497 + " 123456789")
    assert line["error_message"] == "x" * 497 + " <n"


def test_filtering_happens_before_cutting_for_the_stack(reports: ReportsApp) -> None:
    line = one_error(reports, stack="y" * 4093 + " 98765")
    assert line["stack"] == "y" * 4093 + " <n"


def test_a_long_message_is_filtered_over_its_whole_length_before_cutting(
    reports: ReportsApp,
) -> None:
    # 거른 결과가 짧아지면 500글자 안에 더 많은 글이 남는다(자르고 거르면 뒤가 잘린다).
    message = "1234 " * 200  # 1000글자 → 거르면 "<n> " * 200 = 800글자 → 500글자
    assert one_error(reports, message=message)["error_message"] == ("<n> " * 200)[:500]
