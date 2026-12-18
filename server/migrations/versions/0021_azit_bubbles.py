"""아지트 말풍선 목록 열 `users.azit_bubbles`를 더한다

계약: docs/architecture/contracts/azits.md "아지트 말풍선 (#552)". 설계: db-reviewer 12-18 권고.

**내리기는 모든 계정의 말풍선 글을 잃는다.** 다시 올리면 모두 빈 목록이다. 운영에서는 내리지 않는다
(backend.md 6절).

- 올리기·내리기 모두 첫머리에 `SET LOCAL lock_timeout = '2s'`와 `LOCK TABLE users IN ACCESS EXCLUSIVE MODE`를
  둔다(0018과 같은 규칙). 못 잡으면 2초 뒤 실패해 아무것도 바뀌지 않는다.
- `azit_bubbles text[] NOT NULL DEFAULT '{}'::text[]`: 상수 기본값이라 표를 다시 쓰지 않는다(20만 행 24.6 ms).
  CHECK `ck_users_azit_bubbles_shape`는 같은 잠금 안에서 바로 검증한다(`NOT VALID`로 나누지 않는다. 같은
  트랜잭션이라 잠금 시간이 줄지 않고, 모든 행이 빈 배열이다).
- CHECK: 빈 배열이거나 1차원(하한 1)·3개 이하이고 모든 원소 길이가 1-20이다. NULL 원소는 `IS TRUE`로 거절한다
  (`char_length(NULL)`은 NULL이라 `BETWEEN`이 NULL이 되어 CHECK가 통과해 버린다). 상한 3(N)이 바뀌면 새
  리비전이 필요하다. 상한을 줄이려면 저장된 긴 목록을 먼저 잘라야 하고 이는 대표 승인 사항이다.

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-18 00:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0021"
down_revision: str | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 고정 사본(바꾸지 않는다). 값이 바뀌면 새 리비전을 만든다.
_COLUMN = "azit_bubbles"
_CHECK = "ck_users_azit_bubbles_shape"
_SHAPE = """CASE
  WHEN cardinality(azit_bubbles) = 0 THEN true
  WHEN array_ndims(azit_bubbles) = 1 AND array_lower(azit_bubbles, 1) = 1
       AND cardinality(azit_bubbles) <= 3 THEN
    (char_length(azit_bubbles[1]) BETWEEN 1 AND 20) IS TRUE
    AND (cardinality(azit_bubbles) < 2 OR char_length(azit_bubbles[2]) BETWEEN 1 AND 20) IS TRUE
    AND (cardinality(azit_bubbles) < 3 OR char_length(azit_bubbles[3]) BETWEEN 1 AND 20) IS TRUE
  ELSE false
END"""


def _lock_users() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")


def upgrade() -> None:
    _lock_users()
    op.execute(
        f"ALTER TABLE users ADD COLUMN {_COLUMN} text[] NOT NULL DEFAULT '{{}}'::text[], "
        f"ADD CONSTRAINT {_CHECK} CHECK ({_SHAPE})"
    )


def downgrade() -> None:
    _lock_users()
    op.execute(f"ALTER TABLE users DROP CONSTRAINT {_CHECK}, DROP COLUMN {_COLUMN}")
