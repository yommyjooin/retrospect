"""요청 제한 결과 (server-foundation "`app.core.limits`")."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Limited:
    """429. `retry_after`는 모든 제한이 풀릴 때까지 남은 초(올림, 1 이상)."""

    retry_after: int
