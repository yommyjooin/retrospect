"""답 하나의 보기 모양(`AnswerView`, server-foundation.md).

목록 조회 함수(`list_answers`, `count_answers`, `Viewer`)는 #69에서 지웠다. 답 목록은
`app.services.answering.list_answer_page`(`GET /invites/{code}/answers`)가 맡는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class AnswerView:
    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    created_at: datetime
    body: str | None
    is_mine: bool
