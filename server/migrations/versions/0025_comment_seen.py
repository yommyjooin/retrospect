"""한마디를 본 시각 표 `comment_seen`을 만들고 지금 있는 한마디를 본 것으로 채운다

계약: docs/architecture/contracts/notifications.md "데이터와 마이그레이션". 설계:
progress/2026-12-28-872-server-memo.md "마이그레이션 0024-0026과 되돌리기".

- 백필: 한마디가 있는 답마다 답 주인의 행 하나, `seen_at` = 그 답의 마지막 `created_at`(숨긴 것,
  내가 쓴 것 포함). 표를 제약 없이 만들고 채운 뒤에 PK·인덱스·FK를 건다(제약이 있는 표에 넣으면
  한마디 100만에서 45초 넘게 걸린다, db-reviewer).
- **잠금**(앱 순서): `users` EXCLUSIVE → `answers` SHARE ROW EXCLUSIVE, `lock_timeout` 2초. `users`가
  SHARE ROW EXCLUSIVE면 계정 삭제와 교착한다. EXCLUSIVE는 읽기를 두고 행 잠금과 쓰기를 막아서
  백필 동안 로그인한 쓰기 요청이 기다린다. 한마디가 100만 개에 가까워지기 전에 올린다.
- **내리면 잃는다**: 본 시각. 다시 올리면 백필이 다시 돈다.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-29 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0025"
down_revision: str | None = "0024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "comment_seen"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users IN EXCLUSIVE MODE")
    op.execute("LOCK TABLE answers IN SHARE ROW EXCLUSIVE MODE")
    op.create_table(
        _TABLE,
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("answer_id", sa.Uuid(), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.execute(
        "INSERT INTO comment_seen (user_id, answer_id, seen_at) "
        "SELECT a.user_id, a.id, max(c.created_at) "
        "FROM comments c JOIN answers a ON a.id = c.answer_id GROUP BY a.id"
    )
    op.create_primary_key("pk_comment_seen", _TABLE, ["user_id", "answer_id"])
    op.create_index("ix_comment_seen_answer_id", _TABLE, ["answer_id"])
    for column, target in (("user_id", "users"), ("answer_id", "answers")):
        op.create_foreign_key(
            f"fk_comment_seen_{column}_{target}",
            _TABLE,
            target,
            [column],
            ["id"],
            ondelete="CASCADE",
        )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users, answers IN ACCESS EXCLUSIVE MODE")
    op.drop_table(_TABLE)
