"""notices 기능: 알림 모아보기 목록·점·"봤다"·지우기 (contracts/notifications.md).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더").
"""

from app.features.notices.api import notices_router

__all__ = ["notices_router"]
