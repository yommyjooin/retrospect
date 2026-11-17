"""seasons.invite_code

초대 코드 (docs/architecture/contracts/seasons.md "데이터"). 이미 있는 시즌 행마다 서로 다른 정규형
코드를 채운 뒤 NOT NULL, UNIQUE, 정규형 CHECK를 건다. `downgrade`는 제약과 열을 지운다.

코드 생성은 이 파일 안에 둔다. 앱 코드가 나중에 바뀌어도 이 리비전의 동작은 그대로여야 하기 때문이다.

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-17 00:00:00
"""

import secrets
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"  # Crockford Base32 (I, L, O, U 없음)
_LENGTH = 8


def _new_code() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(_LENGTH))


def upgrade() -> None:
    op.add_column("seasons", sa.Column("invite_code", sa.Text(), nullable=True))

    bind = op.get_bind()
    ids = bind.execute(sa.text("SELECT id FROM seasons ORDER BY id")).scalars().all()
    used: set[str] = set()
    for season_id in ids:
        code = _new_code()
        while code in used:
            code = _new_code()
        used.add(code)
        bind.execute(
            sa.text("UPDATE seasons SET invite_code = :code WHERE id = :id"),
            {"code": code, "id": season_id},
        )

    op.alter_column("seasons", "invite_code", nullable=False)
    op.create_unique_constraint(op.f("uq_seasons_invite_code"), "seasons", ["invite_code"])
    op.create_check_constraint(
        op.f("ck_seasons_invite_code_normal_form"),
        "seasons",
        f"invite_code ~ '^[{_ALPHABET}]{{{_LENGTH}}}$'",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_seasons_invite_code_normal_form"), "seasons", type_="check")
    op.drop_constraint(op.f("uq_seasons_invite_code"), "seasons", type_="unique")
    op.drop_column("seasons", "invite_code")
