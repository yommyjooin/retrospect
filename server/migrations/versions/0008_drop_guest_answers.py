"""게스트 답 지우기: `answers.guest_token` 삭제, `user_id` NOT NULL, 시즌 목록 인덱스

계약: docs/architecture/server-foundation.md "마이그레이션 0008 (#70)".

- 올리기는 `answers`에 `user_id`가 NULL이거나 `guest_token`이 있는 행이 하나라도 있으면 실패한다.
  아무것도 바꾸지 않고 아무 값도 지우지 않는다(올릴 때 잃는 값 없음). 오류 문구에는 조건별 행 수만
  담는다(id·본문·토큰·닉네임은 담지 않는다). 사람이 그 행을 정리한 뒤 다시 올린다.
- 검사 전에 `seasons`, `answers`를 ACCESS EXCLUSIVE로 잠근다(앱과 같은 seasons → answers 순서).
  검사한 상태와 DDL을 적용하는 상태가 같다. 마이그레이션 전체가 한 트랜잭션이다(`env.py`).
- 올리기·내리기 모두 `SET LOCAL lock_timeout = '5s'` 뒤 같은 순서로 잠근다. `SET LOCAL`은 이 트랜잭션 끝까지
  유지된다 — 같은 `upgrade head`로 뒤 리비전을 함께 올리면 그것들도 5초 제한 아래에서 돈다.
- 내리기는 잃는 값이 없다. `guest_token` 열은 모두 NULL로 다시 생긴다(열 위치는 맨 끝).
- 배포 순서: 올릴 때 0008 먼저 → 새 코드. 되돌릴 때 코드 먼저 → `downgrade 0007`.
  새 코드의 `ON CONFLICT (question_id, user_id)`는 0007의 부분 인덱스를 arbiter로 찾지 못한다.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-02 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_UQ = "uq_answers_question_id_user_id"
_SEASON_INDEX = "ix_seasons_owner_user_id_created_at_id"


def _leftover_guest_rows_message(null_user_id: int, guest_token_set: int) -> str | None:
    """남은 게스트 행이 있으면 오류 문구, 없으면 None. 조건별 행 수만 담는다."""
    if not null_user_id and not guest_token_set:
        return None
    return (
        f"answers: {null_user_id} row(s) with user_id NULL, "
        f"{guest_token_set} row(s) with guest_token set; nothing was changed"
    )


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE seasons, answers IN ACCESS EXCLUSIVE MODE")
    null_user_id, guest_token_set = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT count(*) FILTER (WHERE user_id IS NULL), "
                "count(*) FILTER (WHERE guest_token IS NOT NULL) FROM answers"
            )
        )
        .one()
    )
    message = _leftover_guest_rows_message(null_user_id, guest_token_set)
    if message is not None:
        raise RuntimeError(message)

    op.drop_constraint(op.f("ck_answers_has_author_identity"), "answers", type_="check")
    op.drop_constraint(op.f("ck_answers_guest_token_not_empty"), "answers", type_="check")
    op.drop_index(op.f("ix_answers_guest_token"), table_name="answers")
    op.drop_column("answers", "guest_token")
    op.alter_column("answers", "user_id", existing_type=sa.Uuid(), nullable=False)
    # 부분 인덱스와 새 제약의 이름이 같아 먼저 지운다.
    op.drop_index(_UQ, table_name="answers")
    op.create_unique_constraint(op.f(_UQ), "answers", ["question_id", "user_id"])
    op.drop_index(op.f("ix_answers_question_id"), table_name="answers")
    # 만들고 나서 지운다.
    op.create_index(_SEASON_INDEX, "seasons", ["owner_user_id", sa.text("created_at DESC"), "id"])
    op.drop_index(op.f("ix_seasons_owner_user_id"), table_name="seasons")


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE seasons, answers IN ACCESS EXCLUSIVE MODE")
    op.create_index(op.f("ix_seasons_owner_user_id"), "seasons", ["owner_user_id"])
    op.drop_index(_SEASON_INDEX, table_name="seasons")
    op.create_index(op.f("ix_answers_question_id"), "answers", ["question_id"])
    op.drop_constraint(op.f(_UQ), "answers", type_="unique")
    op.create_index(
        _UQ,
        "answers",
        ["question_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("user_id IS NOT NULL"),
    )
    op.alter_column("answers", "user_id", existing_type=sa.Uuid(), nullable=True)
    op.add_column("answers", sa.Column("guest_token", sa.Text(), nullable=True))
    op.create_index(op.f("ix_answers_guest_token"), "answers", ["guest_token"])
    op.create_check_constraint(
        op.f("ck_answers_guest_token_not_empty"),
        "answers",
        "guest_token IS NULL OR char_length(guest_token) >= 1",
    )
    op.create_check_constraint(
        op.f("ck_answers_has_author_identity"),
        "answers",
        "user_id IS NOT NULL OR guest_token IS NOT NULL",
    )
