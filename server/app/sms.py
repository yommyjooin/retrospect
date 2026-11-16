"""문자 발송 인터페이스. 운영 구현(솔라피)은 대표 승인 후 추가한다 (ADR 0005)."""

from __future__ import annotations

import logging
from typing import Protocol

from app.security.phone import mask_phone

logger = logging.getLogger(__name__)


class SmsSender(Protocol):
    async def send(self, to_e164: str, text: str) -> None: ...


class ConsoleSender:
    """실제로 보내지 않는 로컬·테스트용 구현. 본문은 로그에 남기지 않는다."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    async def send(self, to_e164: str, text: str) -> None:
        self.sent.append((to_e164, text))
        logger.info("sms not sent (console) to=%s chars=%d", mask_phone(to_e164), len(text))
