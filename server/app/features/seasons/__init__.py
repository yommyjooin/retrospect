"""seasons 기능: 시즌 만들기, 내 시즌 조회, 초대 코드로 열기 (contracts/seasons.md).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더").
"""

from app.features.seasons.api import SeasonDeps, invite_season, invites_router, seasons_router
from app.features.seasons.rules import (
    contribute_closes_at,
    is_past_season,
    is_revealed,
    season_stage,
)
from app.features.seasons.service import (
    AFTER_REVEAL,
    SeasonView,
    find_by_invite_code,
    find_invite_with_owner_nickname,
    view_of,
)

__all__ = [
    "AFTER_REVEAL",
    "SeasonDeps",
    "SeasonView",
    "contribute_closes_at",
    "find_by_invite_code",
    "find_invite_with_owner_nickname",
    "invite_season",
    "invites_router",
    "is_past_season",
    "is_revealed",
    "season_stage",
    "seasons_router",
    "view_of",
]
