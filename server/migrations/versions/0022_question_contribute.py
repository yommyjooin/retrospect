"""참여자가 보탠 질문 열 `questions.added_by_user_id`를 더한다

계약: docs/architecture/contracts/seasons.md "질문 보태기 (#737)" → "데이터". 설계:
progress/2026-12-24-737-contribute-design.md (db-reviewer 12-24 승인).

- `added_by_user_id uuid NULL`: 상수 NULL이라 표를 다시 쓰지 않는다. 이미 있는 행은 모두 NULL.
- FK `fk_questions_added_by_user_id_users`: `users.id` `ON DELETE SET NULL`(`NOT VALID` 뒤 `VALIDATE`).
- CHECK `ck_questions_added_by_before_reveal`: 보탠 질문은 공개 전 질문뿐(`NOT VALID` 뒤 `VALIDATE`).
- 부분 인덱스 `ix_questions_added_by_user_id (added_by_user_id) WHERE added_by_user_id IS NOT NULL`:
  계정 삭제(FK `SET NULL`과 보탠 질문 정리)가 쓴다. 질문의 대부분은 NULL이라 부분으로 둔다.
- **잠금**: `questions`를 ACCESS EXCLUSIVE로 먼저, 그다음 `users`를 SHARE ROW EXCLUSIVE로 잠근다
  (FK를 걸 때 필요한 가장 약한 잠금. 계정 삭제가 questions → users 순이라 같은 순서로 교착을
  피한다). `SET LOCAL lock_timeout = '2s'`: 앱 `lock_timeout`(3초)보다 짧게 잡아 줄 선 요청이
  503이 되기 전에 마이그레이션이 먼저 포기한다. 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시
  돌린다. 질문 30만 행에서 올리기 약 65ms를 쟀으므로 `CONCURRENTLY`는 쓰지 않는다.
- 내리기: 보탠 질문이 하나라도 있으면 실패하고 아무것도 바꾸지 않는다(보탠 사람 표시를 말없이
  잃지 않는다, 0016과 같다). 오류 문구에는 개수만 담는다.
- 배포: 0022 먼저 → 새 코드(옛 코드는 새 열을 모른다).

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-24 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_FK = "fk_questions_added_by_user_id_users"
_CHECK = "ck_questions_added_by_before_reveal"
_INDEX = "ix_questions_added_by_user_id"


def _lock() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE questions IN ACCESS EXCLUSIVE MODE")
    op.execute("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE")


def upgrade() -> None:
    _lock()
    op.add_column("questions", sa.Column("added_by_user_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f(_FK),
        "questions",
        "users",
        ["added_by_user_id"],
        ["id"],
        ondelete="SET NULL",
        postgresql_not_valid=True,
    )
    op.create_check_constraint(
        op.f(_CHECK),
        "questions",
        "added_by_user_id IS NULL OR answer_phase = 'before_reveal'",
        postgresql_not_valid=True,
    )
    op.execute(f"ALTER TABLE questions VALIDATE CONSTRAINT {_FK}")
    op.execute(f"ALTER TABLE questions VALIDATE CONSTRAINT {_CHECK}")
    op.create_index(
        op.f(_INDEX),
        "questions",
        ["added_by_user_id"],
        postgresql_where=sa.text("added_by_user_id IS NOT NULL"),
    )


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0022 내리기는 보탠 질문을 세므로 --sql로 만들 수 없다.")
    _lock()
    added = op.get_bind().scalar(
        sa.text("SELECT count(*) FROM questions WHERE added_by_user_id IS NOT NULL")
    )
    if added:
        raise RuntimeError(
            f"0022: {added} contributed question(s) exist; downgrading would lose who added them. "
            "Delete them first."
        )
    op.drop_index(op.f(_INDEX), table_name="questions")
    op.drop_constraint(op.f(_CHECK), "questions", type_="check")
    op.drop_constraint(op.f(_FK), "questions", type_="foreignkey")
    op.drop_column("questions", "added_by_user_id")
