"""시즌 판정 규칙: 순수 함수(contracts/seasons.md "공개 이름 (#172)", ADR 0008 12-07 보충).

인자는 이미 읽은 값과 `now`뿐이다. DB, 세션, 시계 호출, HTTP 객체를 쓰지 않는다. 인자와 반환은 모두
시간대가 있는 `datetime`이고, 비교는 시각(instant)으로 한다(파이썬 aware `datetime` 비교가 그렇다).
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Final

# 공개일 바꾸기의 범위(`PUT /seasons/{season_id}/reveal-at` 5).
_CHANGE_MIN_AHEAD: Final = timedelta(hours=1)
_CHANGE_MAX_AHEAD: Final = timedelta(days=365)
# 계산 시각(`SeasonDetail`): 질문 보태기 마감 = 공개 72시간 전, 지난 시즌 전환 = 공개 14일 뒤.
_CONTRIBUTE_CLOSES_BEFORE: Final = timedelta(hours=72)
_PAST_SEASON_AFTER: Final = timedelta(days=14)


def is_revealed(reveal_at: datetime, now: datetime) -> bool:
    """공개: `now >= reveal_at`."""
    return now >= reveal_at


def reveal_at_change_ok(new: datetime, now: datetime) -> bool:
    """바꿀 공개일의 범위: `now + 1시간 <= new <= now + 365일`."""
    return now + _CHANGE_MIN_AHEAD <= new <= now + _CHANGE_MAX_AHEAD


def contribute_closes_at(reveal_at: datetime) -> datetime:
    """질문 보태기 마감 = `reveal_at - 72시간`."""
    return reveal_at - _CONTRIBUTE_CLOSES_BEFORE


def past_season_at(reveal_at: datetime) -> datetime:
    """지난 시즌 전환 시각 = `reveal_at + 14일`."""
    return reveal_at + _PAST_SEASON_AFTER
