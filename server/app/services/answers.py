"""답 하나의 보기 모양(`AnswerView`, server-foundation.md).

답 목록은 `app.services.answering.list_answer_page`(`GET /invites/{code}/answers`)가 맡는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime

from app.services.profiles import Icon


@dataclass(frozen=True)
class AnswerView:
    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    author_icon: Icon  # 쓴 계정의 지금 아이콘(#76 2a)
    created_at: datetime
    body: str | None
    is_mine: bool
