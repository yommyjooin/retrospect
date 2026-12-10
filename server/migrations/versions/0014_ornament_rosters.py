"""얼굴 장식 명단(`ornament_rosters`)과 시즌의 명단 고정 시각(`roster_fixed_at`)을 더한다

계약: docs/architecture/contracts/reveal-job.md "데이터"(#173).

**내리기는 명단과 고정 시각을 잃는다.** 다시 올리면 모든 시즌이 고정 전(`NULL`)으로 시작하고, 다음
작업 실행이 그때의 DB 상태로 다시 고정한다(그사이 지워진 답의 계정은 빠진다). 다른 열과 행은 그대로다.

- `roster_fixed_at`은 NULL 허용, 기본값 없음: 카탈로그만 바뀌고 테이블을 다시 쓰지 않는다. 이미 있는
  시즌은 `NULL`(다음 작업 실행이 고정한다).
- `ornament_rosters`: 기본 키 `(season_id, user_id)`(시즌 FK 인덱스 겸함), 두 FK 모두
  `ON DELETE CASCADE`(계정 삭제·시즌 삭제가 명단 행을 지운다). `user_id` 인덱스는 계정 삭제의
  CASCADE가 쓴다.
- 부분 인덱스 `ix_seasons_reveal_at_unfixed`: 작업의 대상 조회(`reveal_at <= now AND
  roster_fixed_at IS NULL`, `(reveal_at, id)` keyset). 고정된 시즌은 빠지므로 인덱스는 아직 고정 안 된
  시즌만큼만 크다. 출시 전이라 일반 `CREATE INDEX`(db-reviewer 12-07). 운영 뒤 같은 변경이면
  `CONCURRENTLY`.
- 올리기·내리기 모두 `SET LOCAL lock_timeout = '2s'`. 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다.
  2초는 앱 `lock_timeout`(3초)보다 짧게 잡은 값이다: 마이그레이션 뒤에 줄 선 `seasons` 읽기가 3초를
  넘겨 503이 되기 전에 마이그레이션이 먼저 포기한다(0013과 같다).
- 배포 순서: 0014 먼저 → 새 코드(옛 코드는 이 열·표를 모른다). 되돌릴 때는 코드 먼저 →
  `downgrade 0013`.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-07 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "ornament_rosters"
_COLUMN = "roster_fixed_at"
_UNFIXED = "ix_seasons_reveal_at_unfixed"


def _lock_timeout() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")


def upgrade() -> None:
    _lock_timeout()
    op.add_column("seasons", sa.Column(_COLUMN, sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        _UNFIXED,
        "seasons",
        ["reveal_at", "id"],
        postgresql_where=sa.text(f"{_COLUMN} IS NULL"),
    )
    op.create_table(
        _TABLE,
        sa.Column("season_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("first_answered_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["season_id"],
            ["seasons.id"],
            name=op.f("fk_ornament_rosters_season_id_seasons"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_ornament_rosters_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("season_id", "user_id", name=op.f("pk_ornament_rosters")),
    )
    op.create_index(op.f("ix_ornament_rosters_user_id"), _TABLE, ["user_id"])


def downgrade() -> None:
    _lock_timeout()
    op.drop_index(op.f("ix_ornament_rosters_user_id"), table_name=_TABLE)
    op.drop_table(_TABLE)
    op.drop_index(_UNFIXED, table_name="seasons")
    op.drop_column("seasons", _COLUMN)
