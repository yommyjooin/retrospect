"""한마디 표(`comments`)를 더한다

계약: docs/architecture/contracts/comments.md "데이터"(#481).

**한마디가 하나라도 있으면 내리기는 실패하고 아무것도 바꾸지 않는다**(남이 쓴 글을 말없이 지우지
않는다). 실패 메시지에는 본문도 개수도 담지 않는다.

- `comments`: 기본 키 `id`, FK `answer_id`(answers)와 `user_id`(users) 모두 `ON DELETE CASCADE`,
  CHECK `ck_comments_body_length`(`char_length(body)` 1~200). 빈 표라 CHECK를 `NOT VALID`로 넣고
  따로 검증할 필요가 없다. `created_at`에 기본값이 없다(앱이 `clock()`을 넣는다).
- 인덱스 둘(빈 표라 `CONCURRENTLY`가 필요 없다): `ix_comments_answer_id_created_at_id`
  `(answer_id, created_at, id)`는 한마디 목록의 정렬과 답을 지울 때의 CASCADE를,
  `ix_comments_user_id_answer_id` `(user_id, answer_id)`는 계정을 지울 때의 CASCADE와 계정과 답의 짝
  상한 세기를 받친다.
- **잠금**(db-reviewer #481): `SET LOCAL lock_timeout = '2s'`(0014~0018과 같은 이유) 뒤에 `users`와
  `answers`를 `SHARE ROW EXCLUSIVE`로 먼저 잠근다(FK를 달 때 두 표에 잡히는 잠금을 한 번에, 앱과 같은
  순서로). 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다. 내리기는 `users`, `answers`,
  `comments`를 `ACCESS EXCLUSIVE`로 잠근 뒤 `EXISTS`로 확인하므로 확인한 뒤 들어온 행이 없다.
- 배포: 0019 먼저 → 새 코드(새 표만 더하니 옛 코드는 영향이 없다). 되돌릴 때는 코드 먼저 →
  `downgrade 0018`.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-16 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "comments"
_BY_ANSWER = "ix_comments_answer_id_created_at_id"
_BY_USER = "ix_comments_user_id_answer_id"
# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_BODY_CHECK = "ck_comments_body_length"
_BODY_EXPR = "char_length(body) BETWEEN 1 AND 200"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users, answers IN SHARE ROW EXCLUSIVE MODE")
    op.create_table(
        _TABLE,
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("answer_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_hidden", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(_BODY_EXPR, name=op.f(_BODY_CHECK)),
        sa.ForeignKeyConstraint(
            ["answer_id"],
            ["answers.id"],
            name=op.f("fk_comments_answer_id_answers"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_comments_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_comments")),
    )
    op.create_index(_BY_ANSWER, _TABLE, ["answer_id", "created_at", "id"])
    op.create_index(_BY_USER, _TABLE, ["user_id", "answer_id"])


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0019 내리기는 한마디가 있는지 확인하므로 --sql로 만들 수 없다.")
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users, answers, comments IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM comments)")):
        raise RuntimeError(
            "0019: comments exist; downgrading would delete what people wrote. Delete them first."
        )
    op.drop_index(_BY_USER, table_name=_TABLE)
    op.drop_index(_BY_ANSWER, table_name=_TABLE)
    op.drop_table(_TABLE)
