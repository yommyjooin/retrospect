"""카카오 회원번호 열을 키 있는 해시 열로 바꾸고, 계정마다 로그인 방법을 하나로 묶는다

계약: docs/architecture/contracts/auth.md "카카오 로그인" "데이터"(#30, 마이그레이션 `0013`), ADR 0011.

- 처음에 `users`를 ACCESS EXCLUSIVE로 잠근다(`SET LOCAL lock_timeout = '5s'`). 이름 바꾸기가 어차피 이
  잠금을 잡는다. 미리 잡아 두면 아래 세기와 이름 바꾸기 사이에 `kakao_id` 값이 들어오지 못한다.
  마이그레이션 전체가 한 트랜잭션이다(`env.py`). 내리기도 같은 잠금을 먼저 잡는다.
- `kakao_id`가 NULL이 아닌 행이 있으면 아무것도 바꾸지 않고 실패한다. 오류 문구에는 행 수만 담는다.
  그 값은 앱이 쓴 적 없는 값이라 `PhoneCrypto.kakao_hash`의 결과인지 알 수 없다. 사람이 확인한다.
- 열과 UNIQUE 제약의 이름 바꾸기는 카탈로그만 바뀐다(제약 이름을 바꾸면 뒤의 인덱스 이름도 바뀐다).
- CHECK `ck_users_one_login_method`를 같은 잠금 안에서 바로 더한다. `NOT VALID` → `VALIDATE`로 나누지
  않는다(backend.md 6절의 예외, 0009·0010과 같은 이유): ACCESS EXCLUSIVE를 쥔 같은 트랜잭션이라 나눠도
  잠금 시간이 줄지 않고, 바로 위에서 `kakao_hash`가 모두 NULL임을 확인했으므로 검사는 한 번 읽기다.
- 내리기: CHECK를 지우고 이름을 되돌린다. 잃는 값은 없다(`kakao_hash` 값이 `kakao_id`에 남는다).
  **카카오 계정이 생긴 뒤 내리면, 다시 올리기는 위 사전 검사로 실패한다**(`kakao_id`에 값이 남으므로).
  운영에서는 downgrade를 쓰지 않고 앞으로 고치는 리비전을 새로 만든다(backend.md 6절).
- 배포 순서: 0013 먼저 → 새 코드. 옛 코드는 `kakao_id`를 쿼리에 쓰지 않으므로 0013 뒤에도 돈다.
  되돌릴 때는 코드 먼저 → `downgrade 0012`(로컬·스테이징).
- #181의 0011(`answers`)·#182의 0012(`seasons`)와 한 배포에서 `upgrade head`로 함께 올라가면 모두 한
  트랜잭션이다(`env.py`에 `transaction_per_migration` 없음). 잠금 순서는 0011의 `answers` ACCESS EXCLUSIVE와
  `reveal_seen` FK의 `users`·`seasons` SHARE ROW EXCLUSIVE → 0012의 `seasons` → 0013의 `users` ACCESS
  EXCLUSIVE(같은 트랜잭션 안 잠금 올리기).
  모든 잠금은 커밋까지 쥔다. 대기는 `lock_timeout`(0012는 2초, 0013은 5초)으로 끊기고, 실패·교착 판정이면 함께 올라간 리비전 모두
  롤백되어 그 앞(예: 0010)에 그대로 남는다. 다시 실행하면 된다.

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

_OLD_COLUMN = "kakao_id"
_NEW_COLUMN = "kakao_hash"
_OLD_UNIQUE = "uq_users_kakao_id"
_NEW_UNIQUE = "uq_users_kakao_hash"
_CHECK = "ck_users_one_login_method"


def _lock_users() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")


def _stored_kakao_ids() -> int:
    count = op.get_bind().scalar(
        sa.text(f"SELECT count(*) FROM users WHERE {_OLD_COLUMN} IS NOT NULL")  # noqa: S608
    )
    return int(count or 0)


def upgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0013은 행 수를 확인하므로 --sql(오프라인)로 만들 수 없다.")
    _lock_users()
    stored = _stored_kakao_ids()
    if stored:
        # 값은 담지 않는다(행 수만). 예외로 끝나면 트랜잭션이 롤백되어 아무것도 바뀌지 않는다.
        raise RuntimeError(f"0013: users.kakao_id has {stored} non-null rows; resolve them first")
    op.execute(f"ALTER TABLE users RENAME COLUMN {_OLD_COLUMN} TO {_NEW_COLUMN}")
    op.execute(f"ALTER TABLE users RENAME CONSTRAINT {_OLD_UNIQUE} TO {_NEW_UNIQUE}")
    op.execute(
        f"ALTER TABLE users ADD CONSTRAINT {_CHECK} "
        f"CHECK (num_nonnulls(phone_hash, {_NEW_COLUMN}) <= 1)"
    )


def downgrade() -> None:
    _lock_users()
    op.execute(f"ALTER TABLE users DROP CONSTRAINT {_CHECK}")
    op.execute(f"ALTER TABLE users RENAME CONSTRAINT {_NEW_UNIQUE} TO {_OLD_UNIQUE}")
    op.execute(f"ALTER TABLE users RENAME COLUMN {_NEW_COLUMN} TO {_OLD_COLUMN}")
