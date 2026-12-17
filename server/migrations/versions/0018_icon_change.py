"""얼굴·닉네임 변경권(`users.icon_change_tickets`, `users.nickname_change_tickets`)과 잡아 둔 아이콘 표(`icon_holds`)를 더하고, 닉네임 센 바꾸기 시각(`users.nickname_changed_at`)을 지운다

계약: docs/architecture/contracts/answers.md "데이터"(`User.icon_change_tickets`,
`User.nickname_change_tickets`, `icon_holds`, 마이그레이션), "`PUT /me/icon`", "`PUT /me/nickname`"(#487).

**내리기는 변경권 장수(얼굴·닉네임)와 잡아 둔 아이콘을 잃는다.** 다시 올리면 모든 계정이 두 변경권 1장씩으로
시작하고 잡아 둔 아이콘은 비어 있다(떠난 아이콘이 바로 다른 계정에 열린다). 운영에서는 내리지 않는다(backend.md
6절). 내리기는 `nickname_changed_at`을 NULL 열로 다시 만들 뿐 값을 되살리지 않는다(올리기가 지운 시각을 잃는다).
잡아 둔 이름(`nickname_holds`)은 이 리비전이 건드리지 않아 남는다.

**`nickname_changed_at`을 한 단계로 지운다**(12-17 대표 결정으로 30일 제한이 없어졌다). backend.md 6절은 열 삭제를
"코드에서 먼저 안 쓰게 하고 다음 릴리즈"로 하라고 하지만, 운영 배포가 아직 없고(이미 바꾼 계정도 없다) 계약이
그렇게 정했으므로 이 리비전이 지운다. 그래서 0018을 올린 뒤 새 코드가 뜨기 전까지 옛 코드는 그 열을 읽다가
`GET /me/profile`·`PUT /me/nickname`이 503이다(다른 요청은 영향이 없다). 배포는 0018 → 새 코드를 잇달아 하고,
되돌릴 때는 **코드와 `downgrade`를 함께**(코드 먼저가 아니라 같은 단계에서) 한다. 새 코드는 `nickname_changed_at`을
읽지 않고, 옛 코드는 `nickname_change_tickets`·`icon_holds`를 몰라도 `PUT /me/icon`이 없을 뿐 깨지지 않는다.

번호: 지금 `main`의 다음 번호다. #481의 `0018_comments`가 먼저 머지되면 이 파일을
`0019_icon_change.py`, 리비전 `"0019"`, `down_revision = "0018"`로 민다(머지 순서대로 뒤 PR이 민다).

- 올리기·내리기 모두 첫머리에 `SET LOCAL lock_timeout = '2s'`와 `LOCK TABLE users IN ACCESS EXCLUSIVE
  MODE`를 둔다(0014·0017과 같은 규칙). 열 추가와 CHECK가 어차피 이 잠금을 잡으므로 미리 잡아 두고,
  못 잡으면 2초 뒤 실패해 아무것도 바뀌지 않는다(다시 돌린다). 마이그레이션 전체가 한 트랜잭션이다
  (`env.py`).
- `icon_change_tickets`·`nickname_change_tickets` `integer NOT NULL DEFAULT 1`: PG 11+에서 상수 기본값은 표를
  다시 쓰지 않는다. 기존 계정은 모두 1이다. CHECK `ck_users_icon_change_tickets_nonneg`·
  `ck_users_nickname_change_tickets_nonneg`(`>= 0`)는 같은 잠금 안에서 바로 검증하는 CHECK로 더한다. 같은
  `ALTER TABLE` 문장에서 `nickname_changed_at`과 그 CHECK `ck_users_nickname_changed_at_requires_nickname`을
  지운다(열 삭제는 카탈로그만 바꾼다). `NOT VALID` → `VALIDATE`로 나누지 않는다(backend.md 6절의 예외,
  0010과 같은 이유): ACCESS EXCLUSIVE를 쥔 같은 트랜잭션이라 나눠도 잠금 시간이 줄지 않고, 모든
  행이 기본값 1이라 검사는 한 번 읽기다.
- `icon_holds`는 새 빈 표라 인덱스를 `CONCURRENTLY` 없이 만든다. 기본 키 `pk_icon_holds`(`icon_key`)가
  UNIQUE를 겸한다(`nickname_holds`와 같다). `ix_icon_holds_user_id`는 FK 열 인덱스다(계정 삭제의
  CASCADE가 `user_id`로 행을 찾는다).
- 내리기 순서: 인덱스 → 표 → 변경권 제약·열을 지우고 `nickname_changed_at`(NULL)과 그 CHECK를 되살린다.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-17 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_TICKETS = "icon_change_tickets"
_TICKETS_CHECK = "ck_users_icon_change_tickets_nonneg"
_NICK_TICKETS = "nickname_change_tickets"
_NICK_TICKETS_CHECK = "ck_users_nickname_change_tickets_nonneg"
_CHANGED_AT = "nickname_changed_at"
_CHANGED_AT_CHECK = "ck_users_nickname_changed_at_requires_nickname"
_HOLDS = "icon_holds"
_HOLDS_INDEX = "ix_icon_holds_user_id"


def _lock_users() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")


def upgrade() -> None:
    _lock_users()
    op.execute(
        f"ALTER TABLE users DROP CONSTRAINT {_CHANGED_AT_CHECK}, DROP COLUMN {_CHANGED_AT}, "
        f"ADD COLUMN {_TICKETS} integer NOT NULL DEFAULT 1, "
        f"ADD CONSTRAINT {_TICKETS_CHECK} CHECK ({_TICKETS} >= 0), "
        f"ADD COLUMN {_NICK_TICKETS} integer NOT NULL DEFAULT 1, "
        f"ADD CONSTRAINT {_NICK_TICKETS_CHECK} CHECK ({_NICK_TICKETS} >= 0)"
    )
    op.create_table(
        _HOLDS,
        sa.Column("icon_key", sa.Text(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("release_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("icon_key <> ''", name=op.f("ck_icon_holds_icon_key_nonempty")),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_icon_holds_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("icon_key", name=op.f("pk_icon_holds")),
    )
    op.create_index(_HOLDS_INDEX, _HOLDS, ["user_id"])


def downgrade() -> None:
    _lock_users()
    op.drop_index(_HOLDS_INDEX, table_name=_HOLDS)
    op.drop_table(_HOLDS)
    op.execute(
        f"ALTER TABLE users DROP CONSTRAINT {_NICK_TICKETS_CHECK}, DROP COLUMN {_NICK_TICKETS}, "
        f"DROP CONSTRAINT {_TICKETS_CHECK}, DROP COLUMN {_TICKETS}, "
        f"ADD COLUMN {_CHANGED_AT} timestamptz, "
        f"ADD CONSTRAINT {_CHANGED_AT_CHECK} CHECK (nickname IS NOT NULL OR {_CHANGED_AT} IS NULL)"
    )
