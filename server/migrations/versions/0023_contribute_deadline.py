"""시즌 주인이 정하는 보태기 마감 열 `seasons.contribute_deadline`을 더한다

계약: docs/architecture/contracts/seasons.md "보태기 마감 정하기 (#737)" → "데이터". 설계:
progress/2026-12-24-737-contribute-design.md "보태기 마감".

- `contribute_deadline timestamptz NULL`, 기본값 없음: 상수 NULL이라 표를 다시 쓰지 않는다. 이미 있는
  시즌은 모두 NULL("공개 때까지"). FK·CHECK·인덱스는 없다(계약: `reveal_at`과 비교하는 CHECK 금지,
  이 열로 찾거나 거르는 문장 없음).
- **잠금**: `seasons`만 ACCESS EXCLUSIVE. `SET LOCAL lock_timeout = '2s'`: 앱 `lock_timeout`(3초)보다
  짧게 잡아 줄 선 요청이 503이 되기 전에 마이그레이션이 먼저 포기한다. 못 잡으면 실패하고 아무것도
  바뀌지 않으니 다시 돌린다.
- 내리기: 정한 마감이 하나라도 있으면 실패하고 아무것도 바꾸지 않는다(주인이 고른 값을 말없이 잃지
  않는다, 0016·0022와 같다). 오류 문구에는 개수만 담는다.
- 배포: 0023 먼저 → 새 코드(옛 코드는 새 열을 모르지만 INSERT에서 빠져도 NULL이라 계속 돈다).

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-24 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _lock() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE seasons IN ACCESS EXCLUSIVE MODE")


def upgrade() -> None:
    _lock()
    op.add_column(
        "seasons", sa.Column("contribute_deadline", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0023 내리기는 정한 마감을 세므로 --sql로 만들 수 없다.")
    _lock()
    chosen = op.get_bind().scalar(
        sa.text("SELECT count(*) FROM seasons WHERE contribute_deadline IS NOT NULL")
    )
    if chosen:
        raise RuntimeError(
            f"0023: {chosen} season(s) have a contribute deadline; downgrading would lose it. "
            "Clear them first."
        )
    op.drop_column("seasons", "contribute_deadline")
