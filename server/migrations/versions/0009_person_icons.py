"""사람 아이콘: `users`의 아이콘 9개 열·`icon_key` 생성 열, 후보 요청 기록 표

계약: docs/architecture/contracts/answers.md "데이터"(아이콘 열, 마이그레이션 `0009`), "사람 아이콘",
"공개 이름"(#76 2a, `icon_candidate_requests`).

- 처음에 `users`를 ACCESS EXCLUSIVE로 잠근다(`SET LOCAL lock_timeout = '5s'`). 열 추가가 어차피 이 잠금을
  잡는다. 미리 잡아 두면 채우기와 제약 추가 사이에 닉네임이 새로 생기지 않는다. 마이그레이션 전체가 한
  트랜잭션이다(`env.py`).
- 채우기: 이미 `nickname`이 있는 계정마다 서로 다른 비교 키의 아이콘을 넣는다. 규칙은 이 리비전에 고정한
  SQL이고 앱 코드를 import하지 않는다(나중에 앱 규칙이 바뀌어도 이 리비전의 동작은 같다).
  `id` 순서의 n번째 계정(1부터)이 비교 키 번호 `n * 16807 mod 380160`을 받는다. 16807은
  380160(= 2^8·3^3·5·11)과 서로소라 380,160명까지 번호가 겹치지 않는다. 번호를 혼합 기수
  (skin 5, hair_style 4, hair_color 8, 모자 33 = 없음 1 + 4종 x 8색, 장신구 9 = 없음 1 + 8색, outfit 8)로
  풀어 9개 값을 만든다. 없음인 부위의 색과 `scarf_color`는 0. 그 전에 아이콘을 가진 계정이 없으므로
  서로 다르면 "아무도 안 쓰는 키"다. 닉네임 계정이 380,160명보다 많으면 개수만 담은 오류로 실패한다.
- `icon_key`는 `GENERATED ALWAYS AS (...) STORED` 생성 열이다. 앱은 값을 쓰지 않고 DB가 9개 값에서
  계산한다(계약 "DB가 보장"). 생성 열·UNIQUE·CHECK 11개를 ALTER 한 문장으로 더해 테이블을 한 번만
  다시 쓰고 검사도 그 한 번에 한다.
- CHECK를 `NOT VALID` → `VALIDATE`로 나누지 않는다(backend.md 6절의 예외). 같은 트랜잭션에서 ACCESS
  EXCLUSIVE를 쥐고 있고 생성 열 추가가 어차피 테이블을 다시 쓰므로, 나눠도 잠금 시간이 줄지 않는다.
- 비교 키 식을 바꾸는 일(부위를 늘릴 때)은 PostgreSQL 버전과 상관없이 테이블을 다시 쓴다(16은 열을
  지우고 다시 더하고, 17의 `SET EXPRESSION`도 다시 쓴다). 새 리비전으로 한다.
- 배포 순서: 0009 먼저 → 새 코드. 0009 뒤 옛 코드의 `PUT /me/nickname`이 닉네임 없는 계정에 닉네임을
  넣으면 `ck_users_icon_with_nickname`에 걸려 503이다(처음 짓기는 새 코드의 `POST /me/profile`).
  되돌릴 때는 코드 먼저 → `downgrade 0008`.
- 내리기는 표·제약·`icon_key`·9개 열 순서로 지운다. **아이콘 값과 후보 요청 기록을 잃는다.** 다시 올리면
  위 규칙으로 새 아이콘을 준다.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-06 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# ---------------------------------------------------------------- 고정 사본 (바꾸지 않는다)

_PARTS: tuple[tuple[str, int], ...] = (
    ("skin", 5),
    ("hair_style", 4),
    ("hair_color", 8),
    ("headwear", 5),
    ("headwear_color", 8),
    ("accessory", 2),
    ("accessory_color", 8),
    ("outfit_color", 8),
    ("scarf_color", 8),
)
_COLUMNS = tuple(f"icon_{k}" for k, _ in _PARTS)
_KEY_SPACE = 380160
_STRIDE = 16807
_KEY_SQL = (
    "icon_skin::text || '.' || icon_hair_style::text || '.' || icon_hair_color::text || '.' || "
    "icon_headwear::text || '.' || "
    "CASE WHEN icon_headwear = 0 THEN '-' ELSE icon_headwear_color::text END || '.' || "
    "icon_accessory::text || '.' || "
    "CASE WHEN icon_accessory = 0 THEN '-' ELSE icon_accessory_color::text END || '.' || "
    "icon_outfit_color::text"
)
_UQ = "uq_users_icon_key"
_ALL_OR_NONE = "ck_users_icon_all_or_none"
_WITH_NICKNAME = "ck_users_icon_with_nickname"
_TABLE = "icon_candidate_requests"
_INDEX = "ix_icon_candidate_requests_user_id_requested_at"


def _range_name(key: str) -> str:
    return f"ck_users_icon_{key}_range"


# 번호 k(0 ≤ k < 380160, 위 `_STRIDE`·`_KEY_SPACE`와 같은 값)를 혼합 기수로 푼다: skin이 가장 낮은 자리, outfit이 가장 높은 자리.
_FILL_SQL = """
WITH n AS (
    SELECT id, (row_number() OVER (ORDER BY id) * 16807) % 380160 AS k
    FROM users WHERE nickname IS NOT NULL
), d AS (
    SELECT id, k % 5 AS s, (k / 5) % 4 AS hs, (k / 20) % 8 AS hc, (k / 160) % 33 AS hw,
           (k / 5280) % 9 AS ac, k / 47520 AS o
    FROM n
)
UPDATE users u SET
    icon_skin = d.s, icon_hair_style = d.hs, icon_hair_color = d.hc,
    icon_headwear = CASE WHEN d.hw = 0 THEN 0 ELSE 1 + (d.hw - 1) / 8 END,
    icon_headwear_color = CASE WHEN d.hw = 0 THEN 0 ELSE (d.hw - 1) % 8 END,
    icon_accessory = CASE WHEN d.ac = 0 THEN 0 ELSE 1 END,
    icon_accessory_color = CASE WHEN d.ac = 0 THEN 0 ELSE d.ac - 1 END,
    icon_outfit_color = d.o, icon_scarf_color = 0
FROM d WHERE u.id = d.id
"""


def upgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0009는 행 수를 확인하므로 --sql(오프라인)로 만들 수 없다.")
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")
    bind = op.get_bind()
    named = bind.execute(sa.text("SELECT count(*) FROM users WHERE nickname IS NOT NULL")).scalar()
    if int(named or 0) > _KEY_SPACE:
        raise RuntimeError(
            f"users: {named} named account(s) exceed {_KEY_SPACE} icon keys; nothing was changed"
        )
    op.execute("ALTER TABLE users " + ", ".join(f"ADD COLUMN {c} integer" for c in _COLUMNS))
    op.execute(_FILL_SQL)
    checks = [
        f"ADD CONSTRAINT {_range_name(k)} CHECK (icon_{k} BETWEEN 0 AND {n - 1})" for k, n in _PARTS
    ]
    op.execute(
        "ALTER TABLE users "
        f"ADD COLUMN icon_key text GENERATED ALWAYS AS ({_KEY_SQL}) STORED, "
        f"ADD CONSTRAINT {_UQ} UNIQUE (icon_key), "
        + ", ".join(checks)
        + f", ADD CONSTRAINT {_ALL_OR_NONE} CHECK (num_nulls({', '.join(_COLUMNS)}) IN (0, 9))"
        + f", ADD CONSTRAINT {_WITH_NICKNAME} CHECK ((nickname IS NULL) = (icon_skin IS NULL))"
    )
    op.create_table(
        _TABLE,
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_icon_candidate_requests_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_icon_candidate_requests")),
    )
    op.create_index(_INDEX, _TABLE, ["user_id", "requested_at"])


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")
    op.drop_index(_INDEX, table_name=_TABLE)
    op.drop_table(_TABLE)
    op.execute(
        "ALTER TABLE users "
        + ", ".join(
            f"DROP CONSTRAINT {name}"
            for name in (
                _WITH_NICKNAME,
                _ALL_OR_NONE,
                *(_range_name(k) for k, _ in _PARTS),
                _UQ,
            )
        )
    )
    op.drop_column("users", "icon_key")
    op.execute("ALTER TABLE users " + ", ".join(f"DROP COLUMN {c}" for c in _COLUMNS))
