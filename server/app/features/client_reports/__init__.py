"""클라이언트 보고 기능: `POST /client-reports`(contracts/client-reports.md, #80).

기능 밖에서는 여기서 내보내는 이름만 쓴다(server-foundation "기능 폴더"). 계약의 공개 이름은
`router`, `WEB_ROUTES` 둘뿐이다.
"""

from app.features.client_reports.api import WEB_ROUTES, router

__all__ = ["WEB_ROUTES", "router"]
