"""users.nickname, questions.answer_phase, answers (question_id, user_id) UNIQUE

답 계약 (docs/architecture/contracts/answers.md "데이터").

- `users.nickname`(1~20자 CHECK), `users.nickname_key`(UNIQUE, `nickname`의 ASCII 대문자만 소문자로
  바꾼 값 CHECK). 기존 계정은 둘 다 NULL.
- `questions.answer_phase`(`before_reveal` | `after_reveal`, NOT NULL, 기본값 `before_reveal`, CHECK).
  기존 질문은 `before_reveal`.
- `answers`의 `(question_id, user_id)` 부분 UNIQUE 인덱스(`user_id IS NOT NULL`인 행만). 기존 답에
  같은 쌍이 둘 이상이면 인덱스 생성이 실패하고 업그레이드 전체가 되돌려진다(정리하지 않는다).

`downgrade`는 추가한 것만 지운다. 값(닉네임, 질문 종류)은 사라진다.

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-18 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 앱 코드가 나중에 바뀌어도 이 리비전의 동작은 그대로여야 하므로 값을 여기 고정한다.
_NICKNAME_MAX = 20
_PHASES = ("before_reveal", "after_reveal")
_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def upgrade() -> None:
    op.add_column("users", sa.Column("nickname", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("nickname_key", sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f("ck_users_nickname_length"),
        "users",
        f"char_length(nickname) BETWEEN 1 AND {_NICKNAME_MAX}",
    )
    op.create_check_constraint(
        op.f("ck_users_nickname_key_matches"),
        "users",
        f"nickname_key IS NOT DISTINCT FROM translate(nickname, '{_UPPER}', '{_UPPER.lower()}')",
    )
    op.create_unique_constraint(op.f("uq_users_nickname_key"), "users", ["nickname_key"])

    op.add_column(
        "questions",
        sa.Column("answer_phase", sa.Text(), server_default="before_reveal", nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_questions_answer_phase_allowed"),
        "questions",
        "answer_phase IN ({})".format(", ".join(f"'{p}'" for p in _PHASES)),
    )

    op.create_index(
        "uq_answers_question_id_user_id",
        "answers",
        ["question_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("user_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_answers_question_id_user_id", table_name="answers")

    op.drop_constraint(op.f("ck_questions_answer_phase_allowed"), "questions", type_="check")
    op.drop_column("questions", "answer_phase")

    op.drop_constraint(op.f("uq_users_nickname_key"), "users", type_="unique")
    op.drop_constraint(op.f("ck_users_nickname_key_matches"), "users", type_="check")
    op.drop_constraint(op.f("ck_users_nickname_length"), "users", type_="check")
    op.drop_column("users", "nickname_key")
    op.drop_column("users", "nickname")
