"""한마디 판정 규칙 (contracts/comments.md "판정").

순수 함수만 둔다(answers `rules`와 같은 틀): 키워드 인자, 이미 읽은 값, DB·시계·HTTP 없음,
예외 없음.
공개인지·볼 수 있는 계정인지는 answers·seasons의 판정을 부른다(여기서 다시 정의하지 않는다).
`service.py`는 SQL로 옮긴 같은 식(`_list_filter`)을 쓰고, 단위 테스트가 DB로 이 함수와 같은지
모든 조합에서 확인한다.
"""

from __future__ import annotations


def can_open_answer(*, is_mine: bool, is_private: bool, question_visible: bool) -> bool:
    """답을 열 수 있나(보기·쓰기 공통, 볼 수 있는 계정이고 공개된 뒤): 보이는 질문의 답이고, 내
    답이거나 나만 보는 답이 아니다."""
    return question_visible and (is_mine or not is_private)


def comment_served(
    *, can_open: bool, is_hidden: bool, viewer_is_answer_owner: bool, viewer_is_author: bool
) -> bool:
    """한마디를 내려주나: 답을 열 수 있고, 숨기지 않았거나 보는 계정이 답 주인·쓴 계정이다."""
    return can_open and (not is_hidden or viewer_is_answer_owner or viewer_is_author)
