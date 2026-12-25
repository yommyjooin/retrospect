"""accounts 기능: 닉네임(contracts/answers.md "`/me/nickname`")과 계정 삭제
(contracts/accounts-delete.md).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더").
"""

from app.core.nickname import nickname_key_of
from app.features.accounts.api import AccountDeps, delete_router, nickname_router
from app.features.accounts.service import bubble_problem, profanity_problem, suggestion_words

__all__ = [
    "AccountDeps",
    "bubble_problem",
    "delete_router",
    "nickname_key_of",
    "nickname_router",
    "profanity_problem",
    "suggestion_words",
]
