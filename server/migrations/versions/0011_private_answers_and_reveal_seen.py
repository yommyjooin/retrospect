"""나만 보는 답(`answers.is_private`)과 연출 본 기록(`reveal_seen`)을 더한다

계약: docs/architecture/contracts/answers.md "데이터"(`Answer.is_private`, `reveal_seen`, 마이그레이션
`0011`, #76 3덩어리).

**나만 보는 답(`is_private = true`)이 하나라도 있으면 내리기는 실패하고 아무것도 바꾸지 않는다**(나만
보는 답이 남에게 보이는 답으로 바뀌지 않게, 계약 aba8dad). 오류 문구에는 개수만 담는다(답 id·본문 없음,
0007과 같은 방식). 나만 보는 답이 없으면 내리기는 연출 본 기록을 잃는다(다시 올리면 빈 표).

- 마이그레이션 전체가 한 트랜잭션이다(`env.py`). 올리기·내리기 모두 `SET LOCAL lock_timeout = '5s'`.
- `is_private`는 상수 기본값(`false`)이 있는 NOT NULL 열이라 PG 11+에서 메타데이터만 바뀐다(행을 다시
  쓰지 않는다). ACCESS EXCLUSIVE를 잠깐 잡는다. 인덱스는 두지 않는다: 거르기는 늘 "시즌의 질문 → 답"
  (시즌당 최대 1000행) 안에서 한다.
- `reveal_seen`은 새 빈 표라 인덱스를 `CONCURRENTLY` 없이 만든다. 기본 키 `(season_id, user_id)`가
  조회·`ON CONFLICT`·시즌 FK CASCADE를, `ix_reveal_seen_user_id`가 계정 FK CASCADE를 받친다.
- 내리기: `answers`를 ACCESS EXCLUSIVE로 먼저 잠그고(세는 동안 나만 보기로 바뀌지 않게) 나만 보는 답을
  센다. 0이 아니면 RuntimeError. 0이면 인덱스 → 표 → 열 순서로 지운다.
- 배포: 0011 먼저 → 새 코드(옛 코드는 새 열을 몰라도 기본값으로 동작한다). 공개 시각(시즌 `reveal_at`
  근처)을 피해서 배포한다. 잠금 대기 5초를 넘겨 실패하면 다시 실행한다(아무것도 남지 않는다).

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-07 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SEEN = "reveal_seen"
_SEEN_INDEX = "ix_reveal_seen_user_id"


def _lock_timeout() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")


def upgrade() -> None:
    _lock_timeout()
    op.add_column(
        "answers",
        sa.Column("is_private", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        _SEEN,
        sa.Column("season_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["season_id"],
            ["seasons.id"],
            name=op.f("fk_reveal_seen_season_id_seasons"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_reveal_seen_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("season_id", "user_id", name=op.f("pk_reveal_seen")),
    )
    op.create_index(_SEEN_INDEX, _SEEN, ["user_id"])


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0011 내리기는 나만 보는 답을 세므로 --sql(오프라인)로 만들 수 없다.")
    _lock_timeout()
    op.execute("LOCK TABLE answers IN ACCESS EXCLUSIVE MODE")
    private = op.get_bind().scalar(sa.text("SELECT count(*) FROM answers WHERE is_private"))
    if private:
        raise RuntimeError(
            f"0011: {private} private answer(s) exist; downgrading would show them to others. "
            "Share or delete them first."
        )
    op.drop_index(_SEEN_INDEX, table_name=_SEEN)
    op.drop_table(_SEEN)
    op.drop_column("answers", "is_private")
