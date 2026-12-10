"""답 판정 규칙: 누가 언제 어떤 답을 보고 어느 질문에 쓸 수 있나 (contracts/answers.md "판정 규칙").

순수 함수만 둔다(backend.md 0절, ADR 0008 12-07 보충). 인자는 키워드 인자이고 이미 읽은 값과
`now`뿐이다.
DB·세션·시계·HTTP 객체를 쓰지 않고 예외를 올리지 않는다(시간대 없는 시각은 부르는 쪽이 먼저 503으로
거른다). `service.py`는 데이터를 읽어 이 함수에 묻고, 같은 판정을 다른 곳에서 다시 쓰지 않는다.

SQL로 옮겨 쓴 곳(답 목록 WHERE, 시즌 요약의 볼 수 있는 계정 식)은 단위 테스트가 이 함수와 같은지
DB로 확인한다(`tests/unit/test_answer_rules_sql_internals.py`).
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from app.features.seasons import AFTER_REVEAL
from app.features.seasons import is_revealed as _season_is_revealed


def is_revealed(*, reveal_at: datetime, now: datetime) -> bool:
    """공개인가(시각만). 공개일과 정확히 같은 시각은 공개다.

    정의는 seasons 기능의 `is_revealed` 하나다(#172, 같은 판정을 두 곳에 두지 않는다). 고정된
    시즌(#173 `roster_fixed_at`)까지 보는 판정은 서비스가 seasons의 `is_revealed(...,
    roster_fixed_at=)`로 하고 결과를 `revealed`로 넘긴다.
    """
    return _season_is_revealed(reveal_at, now, roster_fixed_at=None)


def can_view_season(*, is_owner: bool, is_participant: bool) -> bool:
    """볼 수 있는 계정인가(시즌 주인 또는 참여자). 주인 없는 시즌은 `is_owner`가 늘 거짓이다."""
    return is_owner or is_participant


def can_read_answer(*, is_mine: bool, is_private: bool, can_view: bool, revealed: bool) -> bool:
    """답 하나의 행(id, 닉네임, `created_at`, 본문)을 보는 계정에게 내려줄 수 있나.

    공개 전에는 남의 답을 내려주지 않는다는 판정은 여기 한 곳에서만 한다.
    """
    if is_mine:
        return True
    return can_view and revealed and not is_private


def answer_list_scope(
    *, can_view: bool, revealed: bool
) -> Literal["none", "mine", "mine_and_shared"]:
    """답 목록이 주는 범위.

    범위에 드는 답 = `can_read_answer`가 참인 답(같은 `can_view`·`revealed`).
    """
    if not can_view:
        return "none"
    if not revealed:
        return "mine"
    return "mine_and_shared"


def write_problem(*, answer_phase: str, revealed: bool, can_view: bool) -> str | None:
    """답 작성 7·8단계의 거절 코드. 공개 전 질문은 언제나 받는다(공개 후에도)."""
    if answer_phase != AFTER_REVEAL:
        return None
    if not revealed:
        return "question_not_open"
    if not can_view:
        return "not_participant"
    return None


def reveal_seen_problem(*, revealed: bool, can_view: bool) -> str | None:
    """연출 본 기록의 거절 코드. 공개 전이 볼 수 있는지보다 먼저다."""
    if not revealed:
        return "not_revealed"
    if not can_view:
        return "not_participant"
    return None
