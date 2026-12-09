"""지운 시즌(`seasons.deleted_at`)을 더하고 답의 질문 FK를 `ON DELETE RESTRICT`로 바꾼다

계약: docs/architecture/contracts/answers.md "데이터"(FK RESTRICT, 마이그레이션 `0013`, #176),
contracts/seasons.md "지운 시즌".

**잠금: `seasons`, `questions`, `answers` 세 표 모두 ACCESS EXCLUSIVE를 커밋까지 잡는다**(db-reviewer
3a). 세 표의 읽기·쓰기가 모두 이 마이그레이션이 끝날 때까지 기다린다. 공개 시각(시즌 `reveal_at` 근처)을
피해서 배포한다(docs/ops/deploy.md).

- 마이그레이션 전체가 한 트랜잭션이다(`env.py`, `transaction_per_migration` 없음). 올리기·내리기 모두
  `SET LOCAL lock_timeout = '5s'` 바로 뒤에 `LOCK TABLE seasons, questions, answers IN ACCESS EXCLUSIVE
  MODE`로 세 표를 한 번에 잠근다. 순서(seasons, questions, answers)는 대부분의 앱 경로(초대 경로:
  시즌 → 질문 → 답)가 읽는 순서다. 답 행에서 시작하는 문장(PATCH·DELETE의 `find_my_answer`)과는
  문장 안에서 교착할 수 있고, 그때 그 요청이 503이거나 마이그레이션이 실패하므로(아무것도 바뀌지
  않음) 다시 실행한다(db-reviewer 3c). 표마다 따로 잠그면(DROP CONSTRAINT가 answers·
  questions, ADD COLUMN이 seasons) 그 사이에 앱 트랜잭션과 교착한다(db-reviewer 3a에서 재현). 5초를
  넘기면 실패하고 아무것도 남지 않으니 다시 실행한다.
- FK: PostgreSQL에는 ON DELETE 동작만 바꾸는 ALTER가 없어 지우고 같은 이름으로 다시 만든다. `NOT VALID`
  + 같은 트랜잭션 `VALIDATE`는 잠금 시간을 줄이지 못하므로(어차피 커밋까지 ACCESS EXCLUSIVE) 그냥
  `ADD CONSTRAINT`로 한 번에 검사한다(답 1.03M행에서 0.3초, db-reviewer 3a).
- `deleted_at`은 기본값 없는 NULL 열이라 메타데이터만 바뀐다(행을 다시 쓰지 않는다). 인덱스·CHECK 없음.
- 내리기: 지운 시즌이 하나라도 있으면 실패하고 아무것도 바꾸지 않는다(지운 시즌이 다시 열리지 않게,
  계약). 오류 문구에는 개수만 담는다. 지운 시즌이 없으면 잃는 값이 없다.
- 배포: 0013 먼저 → 새 코드. 옛 코드는 `deleted_at`을 모르지만 지운 시즌을 만드는 길이 아직 없다.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-09 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_FK = "fk_answers_question_id_questions"


def _lock() -> None:
    """잠금 대기 상한과 세 표 잠금. 대부분의 앱 경로(초대 경로: 시즌 → 질문 → 답)가 읽는 순서로 잡는다.

    답 행에서 시작하는 문장(PATCH·DELETE의 `find_my_answer`)과는 문장 안에서 교착할 수 있고, 그때
    그 요청이 503이거나 마이그레이션이 실패하므로(아무것도 바뀌지 않음) 다시 실행한다(db-reviewer 3c).
    """
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE seasons, questions, answers IN ACCESS EXCLUSIVE MODE")


def _answer_question_fk(ondelete: str) -> None:
    op.drop_constraint(_FK, "answers", type_="foreignkey")
    op.create_foreign_key(_FK, "answers", "questions", ["question_id"], ["id"], ondelete=ondelete)


def upgrade() -> None:
    _lock()
    _answer_question_fk("RESTRICT")
    op.add_column("seasons", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0013 내리기는 지운 시즌을 세므로 --sql(오프라인)로 만들 수 없다.")
    _lock()
    deleted = op.get_bind().scalar(
        sa.text("SELECT count(*) FROM seasons WHERE deleted_at IS NOT NULL")
    )
    if deleted:
        raise RuntimeError(
            f"0013: {deleted} deleted season(s) exist; downgrading would open them again. "
            "Restore or remove them first."
        )
    _answer_question_fk("CASCADE")
    op.drop_column("seasons", "deleted_at")
