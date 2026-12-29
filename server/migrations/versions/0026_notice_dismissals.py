"""알림 줄의 지운 기록 표 `notice_answer_dismissals`, `notice_season_dismissals`를 만든다

계약: docs/architecture/contracts/notifications.md "데이터와 마이그레이션". 설계:
progress/2026-12-28-872-server-memo.md "마이그레이션 0024-0026과 되돌리기".

- 빈 표 둘. 0025와 나눈 까닭: FK가 `seasons` 잠금을 더해서 백필과 함께 잡으면 그동안 시즌 쓰기가
  멈춘다.
- **잠금**: `users` EXCLUSIVE → `seasons`, `answers` SHARE ROW EXCLUSIVE, `lock_timeout` 2초. `users`를
  먼저 잡는 순서를 바꾸지 않는다. `seasons`를 먼저 잡으면 공개일 작업과 교착한다.
- 내리기: 세 표 ACCESS EXCLUSIVE(표를 지우면 FK가 가리키는 세 표에 모두 걸린다). 앱과 겹치면
  교착해 내리기나 앱 요청 하나가 실패할 수 있다. 내리기가 실패하면 바뀐 것이 없으니 다시 돌린다.
- **내리면 잃는다**: 지운 기록(지운 줄이 다시 보인다).

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-29 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0026"
down_revision: str | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _user_id() -> sa.Column[object]:
    return sa.Column(
        "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )


def _through() -> sa.Column[object]:
    return sa.Column("through", sa.DateTime(timezone=True), nullable=False)


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users IN EXCLUSIVE MODE")
    op.execute("LOCK TABLE seasons, answers IN SHARE ROW EXCLUSIVE MODE")
    op.create_table(
        "notice_answer_dismissals",
        _user_id(),
        sa.Column(
            "answer_id", sa.Uuid(), sa.ForeignKey("answers.id", ondelete="CASCADE"), nullable=False
        ),
        _through(),
        sa.PrimaryKeyConstraint("user_id", "answer_id", name="pk_notice_answer_dismissals"),
    )
    op.create_index(
        "ix_notice_answer_dismissals_answer_id", "notice_answer_dismissals", ["answer_id"]
    )
    op.create_table(
        "notice_season_dismissals",
        _user_id(),
        sa.Column(
            "season_id", sa.Uuid(), sa.ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("kind", sa.Text(), nullable=False),
        _through(),
        sa.PrimaryKeyConstraint("user_id", "season_id", "kind", name="pk_notice_season_dismissals"),
        sa.CheckConstraint("kind IN ('revealed')", name=op.f("ck_notice_season_dismissals_kind")),
    )
    op.create_index(
        "ix_notice_season_dismissals_season_id", "notice_season_dismissals", ["season_id"]
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users, seasons, answers IN ACCESS EXCLUSIVE MODE")
    op.drop_table("notice_season_dismissals")
    op.drop_table("notice_answer_dismissals")
