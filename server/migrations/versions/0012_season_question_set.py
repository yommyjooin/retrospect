"""시즌에 질문 세트(`question_set`)를 더한다

계약: docs/architecture/contracts/seasons.md "데이터" `Season.question_set`(#172).

**내리기는 `question_set` 값을 잃는다.** 다시 올리면 모든 시즌이 `'custom'`으로 시작한다. 다른 열과
행은 그대로다.

- 올리기·내리기 모두 `SET LOCAL lock_timeout = '2s'`. 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다.
  2초는 앱 `lock_timeout`(3초)보다 짧게 잡은 값이다: 마이그레이션 뒤에 줄 선 `seasons` 읽기가 3초를
  넘겨 503이 되기 전에 마이그레이션이 먼저 포기한다.
- 열은 `NOT NULL DEFAULT 'custom'`으로 한 번에 더한다. 기본값이 상수라 PostgreSQL 11+는 테이블을 다시
  쓰지 않고(카탈로그의 missing value) 이미 있는 행은 모두 `'custom'`으로 읽힌다. 그래서 따로
  `UPDATE`로 채우지 않는다(모든 행을 다시 써 죽은 튜플만 남긴다). ACCESS EXCLUSIVE는 카탈로그를
  바꾸는 동안 잡힌다.
- CHECK는 `NOT VALID`로 넣고 `VALIDATE CONSTRAINT`를 따로 돌린다(backend.md 6절). 값 목록은 이
  리비전에 고정한 사본이다(앱 코드를 import하지 않는다).
- 배포 순서: 0012 먼저 → 새 코드(옛 코드는 이 열을 모르고, 기본값이 채운다). 되돌릴 때는 코드
  먼저 → `downgrade 0011`.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-07 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_QUESTION_SETS = ("year_end", "n_day_challenge", "relationship", "custom")
_COLUMN = "question_set"
_CHECK = "ck_seasons_question_set_allowed"


def _lock_timeout() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")


def upgrade() -> None:
    _lock_timeout()
    op.add_column(
        "seasons",
        sa.Column(_COLUMN, sa.Text(), nullable=False, server_default="custom"),
    )
    allowed = ", ".join(f"'{v}'" for v in _QUESTION_SETS)
    op.create_check_constraint(
        op.f(_CHECK), "seasons", f"{_COLUMN} IN ({allowed})", postgresql_not_valid=True
    )
    op.execute(f"ALTER TABLE seasons VALIDATE CONSTRAINT {_CHECK}")


def downgrade() -> None:
    _lock_timeout()
    op.drop_constraint(op.f(_CHECK), "seasons", type_="check")
    op.drop_column("seasons", _COLUMN)
