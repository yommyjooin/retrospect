"""닉네임 비교 키에서 띄어쓰기를 빼고, 센 바꾸기 시각·잡아 둔 이름·제안 요청 기록을 더한다

계약: docs/architecture/contracts/answers.md "데이터"(`nickname_changed_at`, `nickname_holds`,
마이그레이션 `0010`), "닉네임 규칙"(비교 키), "`POST /me/nickname-suggestions`"(#76 2b).

**내리기는 잡아 둔 이름, 센 바꾸기 시각, 닉네임 제안 요청 기록을 잃는다.** 다시 올리면 모두 빈 채로
시작한다(30일 제한과 잡아 둔 이름이 없던 것처럼).

- 처음에 `users`를 ACCESS EXCLUSIVE로 잠근다(`SET LOCAL lock_timeout = '5s'`). 열 추가가 어차피 이 잠금을
  잡는다. 미리 잡아 두면 키를 다시 계산하는 동안 닉네임이 새로 생기거나 바뀌지 않는다. 마이그레이션
  전체가 한 트랜잭션이다(`env.py`). 내리기도 같은 잠금을 먼저 잡는다.
- 키 규칙은 이 리비전에 고정한 사본이다(`_key`: `str.lower()`에서 U+200D·U+FE0E·U+FE0F·U+0020을 지움).
  앱 코드를 import하지 않는다. 키는 파이썬에서만 계산한다(DB `lower()`는 locale에 따라 다르다). 단위
  테스트가 이 사본과 지금 서비스 함수의 결과가 같은지 확인한다.
- 0006 뒤 저장된 `nickname`은 이미 정리된 값이라 다시 검사하지 않는다. 다시 계산한 키가 둘 이상의
  계정에서 같으면 예외로 실패하고 아무것도 남지 않는다. 오류 문구에는 계정 id와 이유만 담는다. 겹침은
  DB에 쓰기 전에 파이썬에서 찾으므로 UNIQUE 위반 메시지(키 값을 담는다)도 나오지 않는다.
- 키가 바뀌는 행만 고친다. 중간에 UNIQUE가 부딪치지 않는다: 바뀌는 행의 새 키는 띄어쓰기가 없고, 바뀌는
  행의 지금 키는 띄어쓰기가 있다. 새 키가 바뀌지 않는 행의 키와 같으면 그 둘은 이미 겹침으로 걸린다.
  그래서 0006처럼 키를 먼저 NULL로 비우지 않는다(`ck_users_nickname_key_pair` 때문에 비울 수도 없다).
  내리기도 같은 이유로 부딪치지 않는다(옛 키에서 띄어쓰기만 빼면 새 키다).
- `nickname_changed_at`은 기본값 없는 NULL 열이라 메타데이터만 바뀐다. CHECK
  `ck_users_nickname_changed_at_requires_nickname`을 같은 잠금 안에서 바로 더한다. `NOT VALID` →
  `VALIDATE`로 나누지 않는다(backend.md 6절의 예외, 0009와 같은 이유): ACCESS EXCLUSIVE를 쥔 같은
  트랜잭션이라 나눠도 잠금 시간이 줄지 않고, 새 열이 모두 NULL이라 검사는 한 번 읽기다.
- 새 표 둘은 비어 있으므로 인덱스를 `CONCURRENTLY` 없이 만든다.
- 배포 순서: 0010 먼저 → 새 코드. 0010 뒤 옛 코드는 띄어쓰기가 든 키를 쓸 수 있다(`지 니`와 `지니`가
  따로). 그 사이가 짧도록 이어서 배포한다. 되돌릴 때는 코드 먼저 → `downgrade 0009`.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-06 00:00:00
"""

import uuid
from collections.abc import Iterable, Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# ---------------------------------------------------------------- 고정 사본 (바꾸지 않는다)
# 계약 "닉네임 규칙"의 비교 키(0f09585). 규칙이 바뀌면 새 리비전을 만든다.

_KEY_REMOVED_0006 = frozenset({"‍", "︎", "️"})
_KEY_REMOVED = _KEY_REMOVED_0006 | {" "}

_CHANGED_AT = "nickname_changed_at"
_CHANGED_AT_CHECK = "ck_users_nickname_changed_at_requires_nickname"
_HOLDS = "nickname_holds"
_HOLDS_INDEX = "ix_nickname_holds_user_id"
_REQUESTS = "nickname_suggestion_requests"
_REQUESTS_INDEX = "ix_nickname_suggestion_requests_user_id_requested_at"


def _key(nickname: str) -> str:
    """0010 규칙 비교 키."""
    return "".join(c for c in nickname.lower() if c not in _KEY_REMOVED)


def _key_0006(nickname: str) -> str:
    """0006·0009 규칙 비교 키(띄어쓰기를 빼지 않는다)."""
    return "".join(c for c in nickname.lower() if c not in _KEY_REMOVED_0006)


def _changed_keys(rows: Iterable[tuple[uuid.UUID, str, str]]) -> dict[uuid.UUID, str]:
    """(계정 id, 닉네임, 지금 키) → 새 키가 지금 키와 다른 계정의 새 키.

    새 키가 겹치면 RuntimeError(계정 id와 이유만).
    """
    problems: list[str] = []
    owner_of: dict[str, uuid.UUID] = {}
    changed: dict[uuid.UUID, str] = {}
    for user_id, nickname, current in rows:
        key = _key(nickname)
        if key in owner_of:
            problems.append(f"{user_id}: key_collides_with {owner_of[key]}")
            continue
        owner_of[key] = user_id
        if key != current:
            changed[user_id] = key
    if problems:
        detail = "; ".join(problems)
        raise RuntimeError(
            f"0010: 띄어쓰기를 뺀 비교 키가 겹치는 계정이 있다(사람이 정리): {detail}"
        )
    return changed


def _old_keys(rows: Iterable[tuple[uuid.UUID, str, str]]) -> dict[uuid.UUID, str]:
    """내리기: 0006 규칙 키가 지금 키와 다른 계정의 0006 규칙 키."""
    return {uid: k for uid, nick, current in rows if (k := _key_0006(nick)) != current}


# ---------------------------------------------------------------- 리비전

_users = sa.table(
    "users",
    sa.column("id", sa.Uuid()),
    sa.column("nickname", sa.Text()),
    sa.column("nickname_key", sa.Text()),
)


def _lock_users() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")


def _rewrite_keys(keys: dict[uuid.UUID, str]) -> None:
    if keys:
        op.get_bind().execute(
            sa.update(_users)
            .where(_users.c.id == sa.bindparam("uid"))
            .values(nickname_key=sa.bindparam("key")),
            [{"uid": uid, "key": key} for uid, key in keys.items()],
        )


def _named_rows() -> list[tuple[uuid.UUID, str, str]]:
    result = op.get_bind().execute(
        sa.select(_users.c.id, _users.c.nickname, _users.c.nickname_key)
        .where(_users.c.nickname.is_not(None))
        .order_by(_users.c.id)
    )
    return [(row.id, row.nickname, row.nickname_key) for row in result]


def upgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0010은 행을 읽어 키를 계산하므로 --sql(오프라인)로 만들 수 없다.")
    _lock_users()
    _rewrite_keys(_changed_keys(_named_rows()))

    op.execute(
        f"ALTER TABLE users ADD COLUMN {_CHANGED_AT} timestamptz, "
        f"ADD CONSTRAINT {_CHANGED_AT_CHECK} "
        f"CHECK (nickname IS NOT NULL OR {_CHANGED_AT} IS NULL)"
    )
    op.create_table(
        _HOLDS,
        sa.Column("nickname_key", sa.Text(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("release_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "nickname_key <> ''", name=op.f("ck_nickname_holds_nickname_key_nonempty")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_nickname_holds_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("nickname_key", name=op.f("pk_nickname_holds")),
    )
    op.create_index(_HOLDS_INDEX, _HOLDS, ["user_id"])
    op.create_table(
        _REQUESTS,
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_nickname_suggestion_requests_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_nickname_suggestion_requests")),
    )
    op.create_index(_REQUESTS_INDEX, _REQUESTS, ["user_id", "requested_at"])


def downgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError(
            "0010 내리기는 행을 읽어 키를 계산하므로 --sql(오프라인)로 만들 수 없다."
        )
    _lock_users()
    op.drop_index(_REQUESTS_INDEX, table_name=_REQUESTS)
    op.drop_table(_REQUESTS)
    op.drop_index(_HOLDS_INDEX, table_name=_HOLDS)
    op.drop_table(_HOLDS)
    op.execute(f"ALTER TABLE users DROP CONSTRAINT {_CHANGED_AT_CHECK}, DROP COLUMN {_CHANGED_AT}")
    _rewrite_keys(_old_keys(_named_rows()))
