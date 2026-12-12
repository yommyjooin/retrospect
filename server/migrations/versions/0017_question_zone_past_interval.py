"""질문 구역(`questions.zone`), 지난 시즌 전환 간격(`seasons.past_season_interval`), 지연 가능 UNIQUE

계약: docs/architecture/contracts/seasons.md "질문 구역과 순서 (#295)", "지난 시즌 전환 간격 (#330)".

- `questions.zone` TEXT NULL, `DEFAULT 'present'`(열을 더할 때 상수 기본값이라 표를 다시 쓰지
  않고 기존 행은 'present'로 읽힌다). 이어서 공개 뒤 질문(`answer_phase = 'after_reveal'`)만 NULL로
  UPDATE한다. CHECK `ck_questions_zone_by_phase`: 공개 전 질문은 `past`·`present`·`future`(`IS NOT NULL`을
  따로 건다: NULL이면 `IN`이 NULL이라 CHECK가 통과해 버린다), 공개 뒤 질문은 NULL. `position`은 바꾸지 않는다.
- `seasons.past_season_interval` INTERVAL NOT NULL `DEFAULT '14 days'`(기존 시즌은 모두 14일, 지운·
  닫힌·주인 없는 시즌 포함). CHECK `ck_seasons_past_season_interval_range`: 1일 이상 90일 이하.
  기본값은 `'14 days'::interval`로 쓴다(`'1209600 seconds'`로 쓰면 `336:00:00`으로 보인다).
  `reveal_at` + 간격은 파이썬에서만 계산한다(SQL에서 더하면 세션 TimeZone에 따라 1시간 달라진다).
- `uq_questions_season_id_position`을 같은 이름·열로 `DEFERRABLE INITIALLY IMMEDIATE`로 다시 만든다.
  지연 가능 UNIQUE는 `INITIALLY IMMEDIATE`여도 검사를 문장 끝에 해서, `position`을 다시 매기는 한
  문장 `UPDATE`가 중간에 겹쳐도 막히지 않는다. 이 UNIQUE는 `ON CONFLICT` 중재자도 FK 대상도 아니다.
- CHECK 둘은 `NOT VALID`로 넣고 `VALIDATE CONSTRAINT`를 따로 돌린다(backend.md 6절).
- **잠금**: `seasons`와 `questions`를 ACCESS EXCLUSIVE로 한 번에 잠근다. `SET LOCAL lock_timeout =
  '2s'`(0016과 같은 이유). 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다.
- 내리기: 공개 전 질문 중 `zone <> 'present'`인 것이나 `past_season_interval <> '14 days'`인 시즌이
  하나라도 있으면 실패하고 아무것도 바꾸지 않는다(주인이 정한 구역·간격을 말없이 잃지 않는다). 오류
  문구에는 개수만 담는다. 통과하면 UNIQUE를 지연 불가로 되돌리고 CHECK·열을 지운다.
- 배포: 운영 배포는 아직 없다(12-12). 배포하면 0017 → 새 코드 순서로 잇달아 한다. 그 사이 옛 코드가
  공개일 질문(`after_reveal`)을 INSERT하면 CHECK 위반이 나므로 시즌 만들기가 잠깐 실패한다
  (docs/ops/deploy.md).

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-12 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_ZONE_CHECK = "ck_questions_zone_by_phase"
_ZONE_EXPR = (
    "(answer_phase = 'before_reveal' AND zone IS NOT NULL "
    "AND zone IN ('past', 'present', 'future')) "
    "OR (answer_phase = 'after_reveal' AND zone IS NULL)"
)
_INTERVAL_CHECK = "ck_seasons_past_season_interval_range"
_INTERVAL_EXPR = (
    "past_season_interval >= '1 day'::interval AND past_season_interval <= '90 days'::interval"
)
_UNIQUE = "uq_questions_season_id_position"


def _lock() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE seasons, questions IN ACCESS EXCLUSIVE MODE")


def _recreate_unique(*, deferrable: bool) -> None:
    op.drop_constraint(op.f(_UNIQUE), "questions", type_="unique")
    op.create_unique_constraint(
        op.f(_UNIQUE),
        "questions",
        ["season_id", "position"],
        deferrable=True if deferrable else None,
        initially="IMMEDIATE" if deferrable else None,
    )


def upgrade() -> None:
    _lock()
    op.add_column(
        "questions", sa.Column("zone", sa.Text(), nullable=True, server_default="present")
    )
    op.execute("UPDATE questions SET zone = NULL WHERE answer_phase = 'after_reveal'")
    op.add_column(
        "seasons",
        sa.Column(
            "past_season_interval",
            sa.Interval(),
            nullable=False,
            server_default=sa.text("'14 days'::interval"),
        ),
    )
    op.create_check_constraint(
        op.f(_ZONE_CHECK), "questions", _ZONE_EXPR, postgresql_not_valid=True
    )
    op.create_check_constraint(
        op.f(_INTERVAL_CHECK), "seasons", _INTERVAL_EXPR, postgresql_not_valid=True
    )
    op.execute(f"ALTER TABLE questions VALIDATE CONSTRAINT {_ZONE_CHECK}")
    op.execute(f"ALTER TABLE seasons VALIDATE CONSTRAINT {_INTERVAL_CHECK}")
    _recreate_unique(deferrable=True)


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0017 내리기는 구역·간격을 세므로 --sql로 만들 수 없다.")
    _lock()
    bind = op.get_bind()
    zones = bind.scalar(
        sa.text(
            "SELECT count(*) FROM questions WHERE answer_phase = 'before_reveal' "
            "AND zone <> 'present'"
        )
    )
    intervals = bind.scalar(
        sa.text("SELECT count(*) FROM seasons WHERE past_season_interval <> '14 days'::interval")
    )
    if zones or intervals:
        raise RuntimeError(
            f"0017: {zones} question(s) with a chosen zone and {intervals} season(s) with a "
            "changed past-season interval exist; downgrading would lose them. Restore them first."
        )
    _recreate_unique(deferrable=False)
    op.drop_constraint(op.f(_INTERVAL_CHECK), "seasons", type_="check")
    op.drop_constraint(op.f(_ZONE_CHECK), "questions", type_="check")
    op.drop_column("seasons", "past_season_interval")
    op.drop_column("questions", "zone")
