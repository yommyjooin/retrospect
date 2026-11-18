"""계정 닉네임 (docs/architecture/contracts/answers.md "`GET /me/nickname`", "`PUT /me/nickname`").

- 닉네임은 NFC로 정규화하고 앞뒤 공백을 지운 값이다. 겹침은 `nickname_key`(ASCII `A`~`Z`만
  소문자로 바꾼 값)로 판단한다.
- 닉네임 바꾸기는 모두 트랜잭션 안의 `pg_advisory_xact_lock` 하나로 줄 세운다. 그래서 서로 다른
  계정이 같은 키를 동시에 요청해도, 두 계정이 서로의 닉네임으로 맞바꾸려 해도 UNIQUE 위반이나
  교착 없이 한쪽만 받아들여지고 나머지는 겹침(409)이 된다. 닉네임 바꾸기는 드물어서 한 줄로
  충분하다.
- 계정 행을 바꾼 뒤 같은 트랜잭션에서 그 계정의 모든 답 `author_nickname`을 바꾼다. 답 작성은
  계정 행을 `FOR SHARE`로 읽으므로(`app.services.answering`) 바꾸는 중에 옛 닉네임으로 답이
  생기지 않는다.
- 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.
"""

from __future__ import annotations

import unicodedata
import uuid
from dataclasses import dataclass
from typing import Final

from sqlalchemy import Integer, func, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, User
from app.services.seasons import has_forbidden_chars

NICKNAME_MAX: Final = 20

# pg_advisory_xact_lock(int4, int4)의 키. 인증("RETR"), 시즌 생성("RETS")과 겹치지 않게
# 고정("RETN").
NICKNAME_LOCK_NAMESPACE: Final = 0x5245544E
NICKNAME_LOCK_KEY: Final = 0

_ASCII_LOWER: Final = str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")


@dataclass(frozen=True)
class NicknameTaken:
    """다른 계정이 같은 `nickname_key`를 쓰고 있다. 응답은 409."""


def parse_nickname(raw: object) -> str | None:
    """문자열이고, NFC → 앞뒤 공백 제거 값이 1~20자이고 금지 글자가 없으면 그 값. 아니면 None."""
    if not isinstance(raw, str) or has_forbidden_chars(raw):
        return None
    value = unicodedata.normalize("NFC", raw).strip()
    return value if 1 <= len(value) <= NICKNAME_MAX else None


def nickname_key(nickname: str) -> str:
    """ASCII 대문자 `A`~`Z`만 소문자로 바꾼 값. 다른 글자(한글, `Ä`, 전각 등)는 그대로."""
    return nickname.translate(_ASCII_LOWER)


async def get_nickname(session: AsyncSession, user_id: uuid.UUID) -> str | None:
    nickname: str | None = await session.scalar(select(User.nickname).where(User.id == user_id))
    return nickname


async def set_nickname(
    session: AsyncSession, user_id: uuid.UUID, nickname: str
) -> str | NicknameTaken:
    """`nickname`은 `parse_nickname`을 통과한 값이다. 바꾼 값 또는 `NicknameTaken`."""
    key = nickname_key(nickname)
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(NICKNAME_LOCK_NAMESPACE, Integer), literal(NICKNAME_LOCK_KEY, Integer)
            )
        )
    )
    # 잠근 뒤의 문장은 READ COMMITTED 새 스냅샷이라, 앞서 잠갔던 요청이 커밋한 값을 본다.
    taken = await session.scalar(
        select(User.id).where(User.nickname_key == key, User.id != user_id).limit(1)
    )
    if taken is not None:
        return NicknameTaken()
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(nickname=nickname, nickname_key=key)
        .execution_options(synchronize_session=False)
    )
    await session.execute(
        update(Answer)
        .where(Answer.user_id == user_id)
        .values(author_nickname=nickname)
        .execution_options(synchronize_session=False)
    )
    return nickname
