"""azits 기능: 내 아지트·남의 아지트 조회와 기념품 셈, 말풍선 (contracts/azits.md, #501, #552).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더"). 계약의 공개 이름은
`azits_router`, `list_keepsakes` 둘뿐이다(`service.replace_bubbles`는 API가 부른다).
"""

from app.features.azits.api import azits_router
from app.features.azits.service import list_keepsakes

__all__ = ["azits_router", "list_keepsakes"]
