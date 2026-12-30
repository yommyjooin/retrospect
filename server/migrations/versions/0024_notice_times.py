"""알림 모아보기의 시각 열 둘 `users.notices_opened_at`, `users.notices_cleared_through`를 더한다

계약: docs/architecture/contracts/notifications.md "데이터와 마이그레이션". 설계:
progress/2026-12-28-872-server-memo.md "마이그레이션 0024-0026과 되돌리기".

- 둘 다 `timestamptz NULL`, 기본값 없음: 표를 다시 쓰지 않는다.
- **잠금**: `users` ACCESS EXCLUSIVE, `lock_timeout` 2초. 못 잡으면 실패하고 아무것도 바뀌지 않으니
  다시 돌린다.
- **내리면 잃는다**: 연 시각과 모두 지운 시각(지운 줄이 다시 보인다).
- 배포: 0024-0026 먼저 → 새 코드. 공개 시각을 피한다.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-29 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _lock() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")


def upgrade() -> None:
    _lock()
    for name in ("notices_opened_at", "notices_cleared_through"):
        op.add_column("users", sa.Column(name, sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    _lock()
    op.drop_column("users", "notices_cleared_through")
    op.drop_column("users", "notices_opened_at")
