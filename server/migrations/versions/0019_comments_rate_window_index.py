"""한마디 요청 수 창 인덱스: `(user_id, created_at)`를 더하고 `(user_id, answer_id)`를 지운다

계약: docs/architecture/contracts/comments.md `POST` 11단계(#481 Q7-481b A, 12-17).

- 한 계정이 지난 60초 창에 만든 한마디를 세는 문장(`user_id = $1 AND created_at > $2 AND
  created_at <= $3`)은 `(user_id, answer_id)` 인덱스로는 그 계정의 모든 행을 읽는다(3만 행에서
  버퍼 388, 1.3ms). `(user_id, created_at)`는 창 안의 행만 읽는다(Index Only Scan, 버퍼 4).
- `ix_comments_user_id_answer_id`는 지운다: 답별 개수 세기가 없어졌고, 계정을 지울 때의 CASCADE는
  새 인덱스의 앞 열 `user_id`가 받친다.
- **잠금**: `SET LOCAL lock_timeout = '2s'`(0014~0018과 같은 이유) 뒤에 `comments`를 ACCESS
  EXCLUSIVE로 잠그고 만들기 → 지우기 한 트랜잭션. 앱은 `comments`만 읽고 쓰는 문장이라 `users`·
  `answers`는 잠그지 않는다. 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다. 0018이 아직
  배포 전이라 표가 비어 있어 `CONCURRENTLY`가 필요 없다(운영에 행이 생긴 뒤 같은 변경이면 필요하다).
- 내리기는 옛 인덱스를 다시 만들고 새 인덱스를 지운다(잃는 값 없음).
- 배포: 0019 먼저 → 새 코드(옛 코드는 인덱스만 다르다). 되돌릴 때는 코드 먼저 → `downgrade 0018`.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-17 00:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "comments"
_BY_USER_TIME = "ix_comments_user_id_created_at"
_BY_USER_ANSWER = "ix_comments_user_id_answer_id"


def _lock() -> None:
    op.execute("SET LOCAL lock_timeout = '2s'")
    op.execute("LOCK TABLE comments IN ACCESS EXCLUSIVE MODE")


def upgrade() -> None:
    _lock()
    op.create_index(_BY_USER_TIME, _TABLE, ["user_id", "created_at"])
    op.drop_index(_BY_USER_ANSWER, table_name=_TABLE)


def downgrade() -> None:
    _lock()
    op.create_index(_BY_USER_ANSWER, _TABLE, ["user_id", "answer_id"])
    op.drop_index(_BY_USER_TIME, table_name=_TABLE)
