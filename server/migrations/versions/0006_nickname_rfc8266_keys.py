"""users.nickname_key를 RFC 8266 방식 키로 다시 계산한다

답 계약 (docs/architecture/contracts/answers.md "데이터" 마이그레이션 `0006`, "닉네임 규칙").

- 0005의 CHECK `ck_users_nickname_key_matches`(ASCII `A`~`Z`만 소문자)를 지운다. 새 키는 파이썬
  `str.lower()`라 DB 식으로 옮기면 정렬 규칙(locale)·서버 버전에 따라 달라질 수 있어 CHECK를 새로
  두지 않는다.
- 이미 있는 행의 키를 `app.services.nicknames`의 함수(서비스와 같은 함수)로 다시 계산한다.
  `nickname`이 정리 결과와 다르거나, 금지 글자가 있거나, 길이가 맞지 않거나, 키가 빈 문자열이거나,
  다시 계산한 키가 겹치면 예외로 업그레이드가 실패한다. 마이그레이션 전체가 한 트랜잭션이라
  CHECK 삭제까지 모두 되돌려진다(정리하지 않는다, 지금 운영 데이터 없음). 오류 문구에는 계정 id와
  이유만 담고 닉네임 글자는 담지 않는다.
- `downgrade`는 키를 0005 규칙(`translate`로 ASCII `A`~`Z`만 소문자)으로 되돌리고 CHECK를 되살린다.
  새 키가 겹치지 않으면 0005 키도 겹치지 않는다(새 키가 더 많이 같게 본다).
- 키를 바꾸는 동안 UNIQUE가 잠깐 겹치지 않게, 바꿀 행의 키를 먼저 모두 NULL로 둔다.

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-18 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.services.nicknames import clean_nickname, nickname_key_of, nickname_problem

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_CHECK = "ck_users_nickname_key_matches"

_users = sa.table(
    "users",
    sa.column("id", sa.Uuid()),
    sa.column("nickname", sa.Text()),
    sa.column("nickname_key", sa.Text()),
)


def _new_keys(rows: Sequence[sa.Row[tuple[object, str]]]) -> dict[object, str]:
    """계정 id → 새 키. 쓸 수 없는 행이 있으면 RuntimeError(계정 id와 이유만)."""
    problems: list[str] = []
    keys: dict[object, str] = {}
    owner_of: dict[str, object] = {}
    for user_id, nickname in rows:
        if clean_nickname(nickname) != nickname:
            problems.append(f"{user_id}: not_cleaned")
            continue
        problem = nickname_problem(nickname)
        if problem is not None:
            problems.append(f"{user_id}: {problem}")
            continue
        key = nickname_key_of(nickname)
        if key in owner_of:
            problems.append(f"{user_id}: key_collides_with {owner_of[key]}")
            continue
        owner_of[key] = user_id
        keys[user_id] = key
    if problems:
        raise RuntimeError(
            "0006: 새 닉네임 규칙에 맞지 않는 계정이 있어 업그레이드하지 않는다. "
            "사람이 정리한 뒤 다시 올린다. " + "; ".join(problems)
        )
    return keys


def upgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0006은 행을 읽어 키를 계산하므로 --sql(오프라인)로 만들 수 없다.")
    op.drop_constraint(op.f(_CHECK), "users", type_="check")

    bind = op.get_bind()
    rows = bind.execute(
        sa.select(_users.c.id, _users.c.nickname).where(_users.c.nickname.is_not(None))
    ).all()
    keys = _new_keys(rows)
    if not keys:
        return
    bind.execute(sa.update(_users).where(_users.c.nickname.is_not(None)).values(nickname_key=None))
    bind.execute(
        sa.update(_users)
        .where(_users.c.id == sa.bindparam("uid"))
        .values(nickname_key=sa.bindparam("key")),
        [{"uid": uid, "key": key} for uid, key in keys.items()],
    )


def downgrade() -> None:
    has_nickname = _users.c.nickname.is_not(None)
    op.execute(sa.update(_users).where(has_nickname).values(nickname_key=None))
    op.execute(
        sa.update(_users)
        .where(has_nickname)
        .values(nickname_key=sa.func.translate(_users.c.nickname, _UPPER, _UPPER.lower()))
    )
    op.create_check_constraint(
        op.f(_CHECK),
        "users",
        f"nickname_key IS NOT DISTINCT FROM translate(nickname, '{_UPPER}', '{_UPPER.lower()}')",
    )
