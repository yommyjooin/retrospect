"""auth: otps, auth_phone_states, auth_sessions

문자 인증번호 로그인과 세션 (docs/architecture/contracts/auth.md).
인증번호 원문과 세션 토큰 원문은 저장하지 않는다: `otps.code_tag`는 MAC, `auth_sessions.token_hash`는
SHA-256이다. 번호는 `phone_hash`로만 가리킨다.

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-16 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "auth_phone_states",
        sa.Column("phone_hash", sa.Text(), nullable=False),
        sa.Column("consecutive_failures", sa.Integer(), server_default="0", nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "consecutive_failures >= 0",
            name=op.f("ck_auth_phone_states_consecutive_failures_nonnegative"),
        ),
        sa.PrimaryKeyConstraint("phone_hash", name=op.f("pk_auth_phone_states")),
    )
    op.create_table(
        "otps",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("phone_hash", sa.Text(), nullable=False),
        sa.Column("code_tag", sa.LargeBinary(), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("wrong_attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "wrong_attempts BETWEEN 0 AND 5", name=op.f("ck_otps_wrong_attempts_range")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_otps")),
    )
    op.create_index("ix_otps_phone_hash_id", "otps", ["phone_hash", "id"], unique=False)
    op.create_table(
        "auth_sessions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_auth_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_sessions")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_auth_sessions_token_hash")),
    )
    op.create_index(op.f("ix_auth_sessions_user_id"), "auth_sessions", ["user_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_auth_sessions_user_id"), table_name="auth_sessions")
    op.drop_table("auth_sessions")
    op.drop_index("ix_otps_phone_hash_id", table_name="otps")
    op.drop_table("otps")
    op.drop_table("auth_phone_states")
