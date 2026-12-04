"""users.nickname_key를 RFC 8266 방식 키로 다시 계산한다

답 계약 (docs/architecture/contracts/answers.md "데이터" 마이그레이션 `0006`, "닉네임 규칙").

- 0005의 CHECK `ck_users_nickname_key_matches`(ASCII `A`~`Z`만 소문자)를 지운다. 새 키는 파이썬
  `str.lower()`라 DB 식으로 옮기면 정렬 규칙(locale)·서버 버전에 따라 달라질 수 있어 키 CHECK를
  새로 두지 않는다. 대신 `nickname`·`nickname_key`가 둘 다 NULL이거나 둘 다 아닌 CHECK
  `ck_users_nickname_key_pair`를 더한다.
- 이미 있는 행의 키를 이 파일에 고정한 규칙으로 다시 계산한다. 앱 코드를 import하지 않는다
  (나중에 `app.services.nicknames`가 바뀌어도 이 리비전의 동작은 같다). 단위 테스트가 이 사본과 지금
  서비스 함수의 결과가 같은지 확인한다.
- `nickname`이 정리 결과와 다르거나, `PUT /me/nickname`이 400을 낼 값이거나(길이, 금지 글자, 보이는
  글자 없음, 빈 키), 다시 계산한 키가 겹치면 예외로 업그레이드가 실패한다. 마이그레이션 전체가 한
  트랜잭션이라 CHECK 삭제까지 모두 되돌려진다(정리하지 않는다, 지금 운영 데이터 없음). 오류 문구에는
  계정 id와 이유만 담고 닉네임·키의 글자는 담지 않는다. 겹침은 DB에 쓰기 전에 파이썬에서 찾으므로
  UNIQUE 위반 메시지(키 값을 담는다)도 나오지 않는다.
- `downgrade`는 NULL 짝 CHECK를 지우고, 키를 0005 규칙(`translate`로 ASCII `A`~`Z`만 소문자)으로
  되돌리고 0005 CHECK를 되살린다. 새 키가 겹치지 않으면 0005 키도 겹치지 않는다(새 키가 더 많이
  같게 본다).
- 키를 바꾸는 동안 UNIQUE가 잠깐 겹치지 않게, 바꿀 행의 키를 먼저 모두 NULL로 둔다.
- `Cn`(미할당)·NFKC·`lower()`는 실행하는 파이썬의 `unicodedata`를 따른다(레포는 3.12 =
  Unicode 15.0.0으로 고정).

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-18 00:00:00
"""

import re
import unicodedata
import uuid
from collections.abc import Iterable, Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_OLD_CHECK = "ck_users_nickname_key_matches"
_PAIR_CHECK = "ck_users_nickname_key_pair"
_PAIR_SQL = "(nickname IS NULL) = (nickname_key IS NULL)"

# ---------------------------------------------------------------- 닉네임 규칙 고정 사본
# 계약 "닉네임 규칙" (f54ffe5, 358ae7d). 바꾸지 않는다. 규칙이 바뀌면 새 리비전을 만든다.

_NICKNAME_MAX = 20
_KEY_REMOVED = frozenset({"‍", "︎", "️"})
_FORBIDDEN_CATEGORIES = frozenset({"Cc", "Cf", "Co", "Cs", "Cn", "Zl", "Zp"})
_DEFAULT_IGNORABLE_RANGES: tuple[tuple[int, int], ...] = (
    (0x00AD, 0x00AD),
    (0x034F, 0x034F),
    (0x061C, 0x061C),
    (0x115F, 0x1160),
    (0x17B4, 0x17B5),
    (0x180B, 0x180F),
    (0x200B, 0x200F),
    (0x202A, 0x202E),
    (0x2060, 0x206F),
    (0x3164, 0x3164),
    (0xFE00, 0xFE0F),
    (0xFEFF, 0xFEFF),
    (0xFFA0, 0xFFA0),
    (0xFFF0, 0xFFF8),
    (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A),
    (0xE0000, 0xE0FFF),
)
_BRAILLE_BLANK = 0x2800
_SPACE_RUN = re.compile(" {2,}")


def _clean(value: str) -> str:
    """NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로."""
    value = unicodedata.normalize("NFKC", value)
    value = "".join(" " if unicodedata.category(c) == "Zs" else c for c in value)
    return _SPACE_RUN.sub(" ", value.strip(" "))


def _forbidden(c: str) -> bool:
    if c in _KEY_REMOVED:
        return False
    o = ord(c)
    return (
        unicodedata.category(c) in _FORBIDDEN_CATEGORIES
        or any(lo <= o <= hi for lo, hi in _DEFAULT_IGNORABLE_RANGES)
        or 0xFDD0 <= o <= 0xFDEF
        or o & 0xFFFE == 0xFFFE
        or o == _BRAILLE_BLANK
    )


def _key(nickname: str) -> str:
    return "".join(c for c in nickname.lower() if c not in _KEY_REMOVED)


def _problem(nickname: str) -> str | None:
    """저장할 수 없는 이유(글자를 담지 않는 고정 문구). 저장할 수 있으면 None."""
    if _clean(nickname) != nickname:
        return "not_cleaned"
    if not 1 <= len(nickname) <= _NICKNAME_MAX:
        return "length"
    if any(_forbidden(c) for c in nickname):
        return "forbidden_char"
    if not any(unicodedata.category(c)[0] in "LNPS" for c in nickname):
        return "no_visible_char"
    if not _key(nickname):
        return "empty_key"
    return None


def _new_keys(rows: Iterable[tuple[uuid.UUID, str]]) -> dict[uuid.UUID, str]:
    """계정 id → 새 키. 쓸 수 없는 행이 있으면 RuntimeError(계정 id와 이유만)."""
    problems: list[str] = []
    keys: dict[uuid.UUID, str] = {}
    owner_of: dict[str, uuid.UUID] = {}
    for user_id, nickname in rows:
        problem = _problem(nickname)
        if problem is not None:
            problems.append(f"{user_id}: {problem}")
            continue
        key = _key(nickname)
        if key in owner_of:
            problems.append(f"{user_id}: key_collides_with {owner_of[key]}")
            continue
        owner_of[key] = user_id
        keys[user_id] = key
    if problems:
        detail = "; ".join(problems)
        raise RuntimeError(f"0006: 새 닉네임 규칙에 맞지 않는 계정이 있다(사람이 정리): {detail}")
    return keys


# ---------------------------------------------------------------- 리비전

_users = sa.table(
    "users",
    sa.column("id", sa.Uuid()),
    sa.column("nickname", sa.Text()),
    sa.column("nickname_key", sa.Text()),
)


def upgrade() -> None:
    if op.get_context().as_sql:
        raise RuntimeError("0006은 행을 읽어 키를 계산하므로 --sql(오프라인)로 만들 수 없다.")
    op.drop_constraint(op.f(_OLD_CHECK), "users", type_="check")

    bind = op.get_bind()
    result = bind.execute(
        sa.select(_users.c.id, _users.c.nickname).where(_users.c.nickname.is_not(None))
    )
    keys = _new_keys((row.id, row.nickname) for row in result)
    if keys:
        bind.execute(
            sa.update(_users).where(_users.c.nickname.is_not(None)).values(nickname_key=None)
        )
        bind.execute(
            sa.update(_users)
            .where(_users.c.id == sa.bindparam("uid"))
            .values(nickname_key=sa.bindparam("key")),
            [{"uid": uid, "key": key} for uid, key in keys.items()],
        )
    op.create_check_constraint(op.f(_PAIR_CHECK), "users", _PAIR_SQL)


def downgrade() -> None:
    op.drop_constraint(op.f(_PAIR_CHECK), "users", type_="check")
    has_nickname = _users.c.nickname.is_not(None)
    op.execute(sa.update(_users).where(has_nickname).values(nickname_key=None))
    op.execute(
        sa.update(_users)
        .where(has_nickname)
        .values(nickname_key=sa.func.translate(_users.c.nickname, _UPPER, _UPPER.lower()))
    )
    op.create_check_constraint(
        op.f(_OLD_CHECK),
        "users",
        f"nickname_key IS NOT DISTINCT FROM translate(nickname, '{_UPPER}', '{_UPPER.lower()}')",
    )
