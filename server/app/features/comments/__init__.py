"""comments 기능: 한마디 쓰기·보기·지우기·숨기기 (contracts/comments.md).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더").
"""

from app.features.comments.api import comments_router

__all__ = ["comments_router"]
