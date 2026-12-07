"""`app.core.text` (#46): 시즌 글 검사와 답 본문 검사가 같은 규칙(`clean_text`)을 쓴다."""

from __future__ import annotations

import pytest

from app.core import text
from app.features.answers import service as answering
from app.features.seasons import service as seasons_service


@pytest.mark.parametrize(
    ("raw", "max_len", "expected"),
    [
        ("  가  ", 1, "가"),
        ("a" * 40, 40, "a" * 40),
        ("a" * 41, 40, None),
        (" " + "a" * 40 + "\n", 40, "a" * 40),  # 길이는 앞뒤 공백을 지운 뒤에 센다
        ("", 40, None),
        ("   \t\n", 40, None),
        ("가\x00나", 40, None),  # 금지 글자는 공백을 지우기 전에 본다
        (" \x00", 40, None),
        ("가" + chr(0xDC00), 40, None),
        (None, 40, None),
        (3, 40, None),
        (["a"], 40, None),
    ],
    # 노드 id에 공백·제어 글자가 들어가지 않게 이름을 붙인다(mutmut이 id로 테스트를 고른다).
    ids=[
        "strip-1",
        "40",
        "41",
        "length-after-strip",
        "empty",
        "blank",
        "nul-inside",
        "nul-before-strip",
        "lone-surrogate",
        "none",
        "int",
        "list",
    ],
)
def test_clean_text(raw: object, max_len: int, expected: str | None) -> None:
    assert text.clean_text(raw, max_len) == expected


@pytest.mark.parametrize(
    "raw",
    ["", " t ", "a" * 40, "a" * 41, "a" * 200, "a" * 201, "a" * 2000, "a" * 2001, "\x00", None, 1],
    ids=["empty", "t", "40", "41", "200", "201", "2000", "2001", "nul", "none", "int"],
)
def test_feature_parsers_are_clean_text_with_their_limits(raw: object) -> None:
    assert seasons_service._parse_title(raw) == text.clean_text(raw, 40)
    assert answering.parse_body(raw) == text.clean_text(raw, 2000)
    question = seasons_service._parse_question(raw)
    cleaned = text.clean_text(raw, 200)
    assert (question is None) == (cleaned is None)
    assert question is None or question.text == cleaned
