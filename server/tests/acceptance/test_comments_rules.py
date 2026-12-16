"""계약: `docs/architecture/contracts/comments.md` "판정"과 "공개 이름"(34876ca)
`app.features.comments.rules`.

DB 없이 순수 함수 둘을 모든 인자 조합에서 확인한다. 이 파일은 DB 픽스처를 쓰지 않는다.

- `can_open_answer(*, is_mine, is_private, question_visible) -> bool`:
  `question_visible and (is_mine or not is_private)`.
- `comment_served(*, can_open, is_hidden, viewer_is_answer_owner, viewer_is_author) -> bool`:
  `can_open and (not is_hidden or viewer_is_answer_owner or viewer_is_author)`.
- 인자는 키워드 전용이다(answers 계약 "판정 규칙"과 같은 틀). 예외를 올리지 않는다.
"""

from __future__ import annotations

import importlib
import inspect
import itertools
from typing import Any

import pytest

BOOLS = (False, True)


def rules() -> Any:
    return importlib.import_module("app.features.comments.rules")


def _keyword_only_names(fn: Any) -> set[str]:
    params = inspect.signature(fn).parameters.values()
    assert all(p.kind is inspect.Parameter.KEYWORD_ONLY for p in params), [
        (p.name, p.kind) for p in params
    ]
    return {p.name for p in params}


def test_can_open_answer_takes_exactly_three_keyword_only_arguments() -> None:
    assert _keyword_only_names(rules().can_open_answer) == {
        "is_mine",
        "is_private",
        "question_visible",
    }


def test_comment_served_takes_exactly_four_keyword_only_arguments() -> None:
    assert _keyword_only_names(rules().comment_served) == {
        "can_open",
        "is_hidden",
        "viewer_is_answer_owner",
        "viewer_is_author",
    }


CAN_OPEN_CASES = list(itertools.product(BOOLS, BOOLS, BOOLS))


@pytest.mark.parametrize(
    ("is_mine", "is_private", "question_visible"),
    CAN_OPEN_CASES,
    ids=[f"mine{int(a)}-private{int(b)}-visible{int(c)}" for a, b, c in CAN_OPEN_CASES],
)
def test_can_open_answer_matches_the_contract_for_every_combination(
    is_mine: bool, is_private: bool, question_visible: bool
) -> None:
    got = rules().can_open_answer(
        is_mine=is_mine, is_private=is_private, question_visible=question_visible
    )
    assert got is (question_visible and (is_mine or not is_private))


def test_can_open_answer_named_cases() -> None:
    f = rules().can_open_answer
    # 내 나만 보는 답은 열 수 있다.
    assert f(is_mine=True, is_private=True, question_visible=True) is True
    # 남의 나만 보는 답은 열 수 없다.
    assert f(is_mine=False, is_private=True, question_visible=True) is False
    # 보관·지운 질문의 답은 답 주인도 열 수 없다.
    assert f(is_mine=True, is_private=False, question_visible=False) is False
    assert f(is_mine=False, is_private=False, question_visible=True) is True


SERVED_CASES = list(itertools.product(BOOLS, BOOLS, BOOLS, BOOLS))


@pytest.mark.parametrize(
    ("can_open", "is_hidden", "viewer_is_answer_owner", "viewer_is_author"),
    SERVED_CASES,
    ids=[
        f"open{int(a)}-hidden{int(b)}-owner{int(c)}-author{int(d)}" for a, b, c, d in SERVED_CASES
    ],
)
def test_comment_served_matches_the_contract_for_every_combination(
    can_open: bool, is_hidden: bool, viewer_is_answer_owner: bool, viewer_is_author: bool
) -> None:
    got = rules().comment_served(
        can_open=can_open,
        is_hidden=is_hidden,
        viewer_is_answer_owner=viewer_is_answer_owner,
        viewer_is_author=viewer_is_author,
    )
    want = can_open and (not is_hidden or viewer_is_answer_owner or viewer_is_author)
    assert got is want


def test_comment_served_named_cases() -> None:
    f = rules().comment_served
    # 숨긴 한마디는 제3자에게 나가지 않는다.
    assert (
        f(can_open=True, is_hidden=True, viewer_is_answer_owner=False, viewer_is_author=False)
        is False
    )
    # 숨긴 한마디는 답 주인과 쓴 계정에게 나간다.
    assert (
        f(can_open=True, is_hidden=True, viewer_is_answer_owner=True, viewer_is_author=False)
        is True
    )
    assert (
        f(can_open=True, is_hidden=True, viewer_is_answer_owner=False, viewer_is_author=True)
        is True
    )
    # 답을 열 수 없으면 쓴 계정에게도 나가지 않는다.
    assert (
        f(can_open=False, is_hidden=False, viewer_is_answer_owner=True, viewer_is_author=True)
        is False
    )
