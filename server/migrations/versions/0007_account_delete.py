"""계정 삭제: 주인 없는 시즌과 인증번호 목적

계정 삭제 계약 (docs/architecture/contracts/accounts-delete.md "데이터").

- `seasons.owner_user_id`를 NULL 허용으로 바꾸고, FK `users.id`를 `ON DELETE SET NULL`로 다시 만든다.
- `otps.purpose`(NOT NULL, `server_default` `'login'`, CHECK `login`|`account_delete`)를 더한다.
  이미 있는 인증번호는 server_default로 `'login'`이 된다.
- `downgrade`는 `owner_user_id`가 NULL인 시즌이 있으면 예외로 실패한다. 마이그레이션 전체가 한
  트랜잭션이라 아무것도 바뀌지 않는다. 오류 문구에는 개수만 담는다(시즌 id·제목은 담지 않는다).

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-18 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_FK = "fk_seasons_owner_user_id_users"
_PURPOSE_CHECK = "ck_otps_purpose_allowed"


def upgrade() -> None:
    op.drop_constraint(op.f(_FK), "seasons", type_="foreignkey")
    op.alter_column("seasons", "owner_user_id", existing_type=sa.Uuid(), nullable=True)
    op.create_foreign_key(
        op.f(_FK), "seasons", "users", ["owner_user_id"], ["id"], ondelete="SET NULL"
    )

    op.add_column("otps", sa.Column("purpose", sa.Text(), nullable=False, server_default="login"))
    op.create_check_constraint(
        op.f(_PURPOSE_CHECK), "otps", "purpose IN ('login', 'account_delete')"
    )


def downgrade() -> None:
    ownerless = op.get_bind().scalar(
        sa.text("SELECT count(*) FROM seasons WHERE owner_user_id IS NULL")
    )
    if ownerless:
        raise RuntimeError(
            f"{ownerless} season(s) have no owner; delete or reassign them before downgrading"
        )

    op.drop_constraint(op.f(_PURPOSE_CHECK), "otps", type_="check")
    op.drop_column("otps", "purpose")

    op.drop_constraint(op.f(_FK), "seasons", type_="foreignkey")
    op.alter_column("seasons", "owner_user_id", existing_type=sa.Uuid(), nullable=False)
    op.create_foreign_key(op.f(_FK), "seasons", "users", ["owner_user_id"], ["id"])
