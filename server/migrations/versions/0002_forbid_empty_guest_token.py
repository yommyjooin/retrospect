"""forbid empty guest_token on answers

빈 문자열 guest_token은 식별자가 아니다. NULL이거나 1자 이상만 허용한다.
운영 데이터가 없어 기존 행 정리 없이 제약만 추가한다.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-16 00:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_check_constraint(
        op.f("ck_answers_guest_token_not_empty"),
        "answers",
        "guest_token IS NULL OR char_length(guest_token) >= 1",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_answers_guest_token_not_empty"), "answers", type_="check")
