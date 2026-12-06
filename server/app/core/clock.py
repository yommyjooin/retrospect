"""시계 도우미 (server-foundation "`app.core.clock`").

시각은 주입된 `clock`만 쓴다(backend.md 1절). 규칙 판단에 `datetime.now()`와 DB `now()`를
쓰지 않는다.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Final

Clock = Callable[[], datetime]

_US: Final = timedelta(microseconds=1)


def require_aware(now: datetime) -> datetime:
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be timezone-aware")
    return now


def seconds_until(release: datetime, now: datetime) -> int:
    """`release`까지 남은 시간을 초 단위로 올림. 최소 1 (Retry-After)."""
    remaining_us = (release - now) // _US
    return max(1, -(-remaining_us // 1_000_000))
