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


def is_participant(*, has_answer: bool, has_visible_answer: bool, revealed: bool) -> bool:
    """참여자인가. 공개 전에는 그 시즌에 답이 하나라도 있나(나만 보는 답 포함), 공개(공개 시각
    포함)에는 보이는 답이 하나라도 있나(#176, Q0-169f). `has_visible_answer`면 `has_answer`다(부르는
    쪽이 지킨다).
    """
    return has_visible_answer if revealed else has_answer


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


def answer_list_scope(*, can_view: bool, revealed: bool) -> Literal["mine", "mine_and_shared"]:
    """답 목록이 주는 범위. 공개면서 볼 수 있는 계정이면 내 답 모두와 남의 남긴 답, 그 밖은 내 답만
    (#176: 볼 수 있는 계정이 아니어도 내 답은 받는다. 답이 없으면 빈 목록).

    범위에 드는 답 = `can_read_answer`가 참인 답(같은 `can_view`·`revealed`).
    """
    if can_view and revealed:
        return "mine_and_shared"
    return "mine"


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


def private_change_problem(
    *, is_solo_season: bool, current_is_private: bool, requested_is_private: bool
) -> str | None:
    """나만 보기·다시 남기기(`PATCH`의 `is_private`)의 혼자 시즌 거절 코드(#176, Q0-169g).

    혼자 시즌에서는 상태를 바꾸는 요청만 거절한다(같은 값은 받는다, 이미 나만 보는 답은 그대로).
    """
    if is_solo_season and requested_is_private != current_is_private:
        return "solo_season"
    return None


def hide_problem(
    *,
    revealed: bool,
    is_solo_season: bool,
    is_deleted_season: bool,
    answer_is_visible: bool,
    other_visible_count: int,
) -> str | None:
    """답 하나를 보이지 않게 만드는 요청(보이는 답의 나만 보기, 지우기)의 거절 코드(#176).

    공개 후 마지막 보이는 답이면 `"last_visible_answer"`(시즌 주인도 같다, 결정 9). 혼자 시즌
    (`is_solo_season`), 지운 시즌(C-176a), 이미 나만 보는 답, 공개 전은 거절하지 않는다.
    """
    if (
        revealed
        and not is_solo_season
        and not is_deleted_season
        and answer_is_visible
        and other_visible_count == 0
    ):
        return "last_visible_answer"
    return None
