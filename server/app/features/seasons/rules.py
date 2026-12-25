"""시즌 판정 규칙: 순수 함수(contracts/seasons.md "공개 이름 (#172)", ADR 0008 12-07 보충).

인자는 이미 읽은 값과 `now`뿐이다. DB, 세션, 시계 호출, HTTP 객체를 쓰지 않는다. 인자와 반환은 모두
시간대가 있는 `datetime`이고, 비교는 시각(instant)으로 한다(파이썬 aware `datetime` 비교가 그렇다).
"""

from __future__ import annotations

import unicodedata
from datetime import datetime, timedelta
from typing import Final

# 공개일 바꾸기의 범위(`PUT /seasons/{season_id}/reveal-at` 5).
_CHANGE_MIN_AHEAD: Final = timedelta(hours=1)
_CHANGE_MAX_AHEAD: Final = timedelta(days=365)
# 계산 시각(`SeasonDetail`): 지난 시즌 전환 = 공개 14일 뒤. 보태기 마감은 시즌 주인이 정한다(#737).
_PAST_SEASON_AFTER: Final = timedelta(days=14)


def is_revealed(reveal_at: datetime, now: datetime, *, roster_fixed_at: datetime | None) -> bool:
    """공개: 고정된 시즌(`roster_fixed_at` 있음, #173)이거나 `now >= reveal_at`.

    고정은 되돌릴 수 없는 공개 표시다(contracts/reveal-job.md). 작업의 시계가 API 서버보다 앞서도
    고정된 시즌은 공개로 본다. `roster_fixed_at`은 필수 키워드라 부르는 곳이 빠뜨릴 수 없다.
    """
    return roster_fixed_at is not None or now >= reveal_at


def reveal_at_change_ok(new: datetime, now: datetime) -> bool:
    """바꿀 공개일의 범위: `now + 1시간 <= new <= now + 365일`."""
    return now + _CHANGE_MIN_AHEAD <= new <= now + _CHANGE_MAX_AHEAD


def contribute_closes_at(reveal_at: datetime, contribute_deadline: datetime | None) -> datetime:
    """질문 보태기 마감(#737). 정하지 않았으면(`None`) `reveal_at`, 정했으면 둘 중 이른 시각.

    공개일을 앞당겨 정한 값이 `reveal_at`보다 늦어져도 마감은 공개 뒤로 가지 않는다."""
    if contribute_deadline is None:
        return reveal_at
    return min(contribute_deadline, reveal_at)


def past_season_at(reveal_at: datetime, interval: timedelta = _PAST_SEASON_AFTER) -> datetime:
    """지난 시즌 전환 시각 = `reveal_at` + 전환 간격(#330, 기본 14일)."""
    return reveal_at + interval


def is_past_season(
    reveal_at: datetime, now: datetime, *, interval: timedelta = _PAST_SEASON_AFTER
) -> bool:
    """지난 시즌: `now >= past_season_at(reveal_at, interval)`. 늘 공개다(간격은 1일 이상)."""
    return now >= past_season_at(reveal_at, interval)


def season_stage(
    reveal_at: datetime,
    now: datetime,
    *,
    roster_fixed_at: datetime | None,
    past_season_interval: timedelta,
) -> str:
    """시즌 단계(#293): 공개가 아니면 `before_reveal`, 전환 시각 전이면 `revealed`, 그 뒤 `past`.

    닫힌 시즌인지는 보지 않는다(단계를 바꾸지 않는다)."""
    if not is_revealed(reveal_at, now, roster_fixed_at=roster_fixed_at):
        return "before_reveal"
    return "past" if is_past_season(reveal_at, now, interval=past_season_interval) else "revealed"


def question_text_key(text: str) -> str:
    """질문 비교 키(Q5-17): 공백(`str.isspace()`)과 유니코드 범주 `P`·`Z`로 시작하는 글자를
    모두 지운 글. 대소문자는 바꾸지 않는다. 키가 같은 두 글은 같은 글이다(빈 키끼리도 같다)."""
    return "".join(
        c for c in text if not c.isspace() and unicodedata.category(c)[0] not in ("P", "Z")
    )
