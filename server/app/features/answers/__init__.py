"""answers 기능: 답 쓰기·고치기·지우기, 시즌 요약, 답 목록 (contracts/answers.md).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더").
"""

from app.features.answers.api import (
    AnswerDeps,
    IconDoc,
    answers_router,
    diary_router,
    invite_answers_router,
)
from app.features.answers.service import (
    AnswerView,
    Icon,
    can_view_season_clause,
    lock_season_key,
    locked_season_of_answer,
    people_count,
    season_lock_key,
)

__all__ = [
    "AnswerDeps",
    "AnswerView",
    "Icon",
    "IconDoc",
    "answers_router",
    "can_view_season_clause",
    "diary_router",
    "invite_answers_router",
    "lock_season_key",
    "locked_season_of_answer",
    "people_count",
    "season_lock_key",
]
