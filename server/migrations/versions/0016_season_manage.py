"""질문 상태(`questions.state`), 질문 위치 범위, 닫힌 시즌(`seasons.closed_at`)을 더한다

계약: docs/architecture/contracts/seasons.md "시즌 관리 (#280)" → "데이터".

- `questions.state` NOT NULL DEFAULT 'visible', CHECK `visible`·`archived`·`deleted`. 기본값이 상수라
  PostgreSQL 11+는 테이블을 다시 쓰지 않고, 이미 있는 행은 모두 'visible'로 읽힌다.
- `seasons.closed_at` timestamptz NULL. 메타데이터만 바뀐다.
- `questions.position` CHECK `1 <= position <= 200`(질문 더하기·지우기를 되풀이해도 행이 끝없이
  쌓이지 않게 하는 상한, 계약 4f3ef71). 이미 있는 행은 10 이하다.
- CHECK 둘은 `NOT VALID`로 넣고 `VALIDATE CONSTRAINT`를 따로 돌린다(backend.md 6절). 같은
  트랜잭션이라 잠금 시간은 줄지 않지만(아래 ACCESS EXCLUSIVE), 이 규칙을 지켜 두어 질문 표가
  커져도 같은 방식으로 읽힌다. 값 목록은 이 리비전에 고정한 사본이다.
- **잠금**: `seasons`와 `questions`를 ACCESS EXCLUSIVE로 한 번에 잠근다(표를 따로 잠그면 그 사이에
  앱 트랜잭션과 교착한다, 0015와 같다). `SET LOCAL lock_timeout = '2s'`: 앱 `lock_timeout`(3초)보다
  짧게 잡아 줄 선 읽기가 503이 되기 전에 마이그레이션이 먼저 포기한다(0012와 같은 이유). 못 잡으면
  실패하고 아무것도 바뀌지 않으니 다시 돌린다. 공개일 근처를 피해 배포한다(docs/ops/deploy.md).
- 내리기: `state`가 'visible'이 아닌 질문이나 닫힌 시즌이 하나라도 있으면 실패하고 아무것도 바꾸지
  않는다(보관·지운 질문이 다시 보이거나 닫힌 시즌이 열리면 안 된다). 오류 문구에는 개수만 담는다.
- 배포: 0016 먼저 → 새 코드(옛 코드는 새 열을 모르고 기본값이 채운다).

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-11 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_STATES = ("visible", "archived", "deleted")
_STATE_CHECK = "ck_questions_state_allowed"
_POSITION_CHECK = "ck_questions_position_range"


def _lock() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE seasons, questions IN ACCESS EXCLUSIVE MODE")


def upgrade() -> None:
    _lock()
    op.add_column(
        "questions",
        sa.Column("state", sa.Text(), nullable=False, server_default="visible"),
    )
    op.add_column("seasons", sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True))
    allowed = ", ".join(f"'{v}'" for v in _STATES)
    op.create_check_constraint(
        op.f(_STATE_CHECK), "questions", f"state IN ({allowed})", postgresql_not_valid=True
    )
    op.create_check_constraint(
        op.f(_POSITION_CHECK),
        "questions",
        "position >= 1 AND position <= 200",
        postgresql_not_valid=True,
    )
    op.execute(f"ALTER TABLE questions VALIDATE CONSTRAINT {_STATE_CHECK}")
    op.execute(f"ALTER TABLE questions VALIDATE CONSTRAINT {_POSITION_CHECK}")


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError(
            "0016 내리기는 보관·지운 질문과 닫힌 시즌을 세므로 --sql로 만들 수 없다."
        )
    _lock()
    bind = op.get_bind()
    hidden = bind.scalar(sa.text("SELECT count(*) FROM questions WHERE state <> 'visible'"))
    closed = bind.scalar(sa.text("SELECT count(*) FROM seasons WHERE closed_at IS NOT NULL"))
    if hidden or closed:
        raise RuntimeError(
            f"0016: {hidden} archived/deleted question(s) and {closed} closed season(s) exist; "
            "downgrading would show or reopen them. Restore them first."
        )
    op.drop_constraint(op.f(_POSITION_CHECK), "questions", type_="check")
    op.drop_constraint(op.f(_STATE_CHECK), "questions", type_="check")
    op.drop_column("seasons", "closed_at")
    op.drop_column("questions", "state")
