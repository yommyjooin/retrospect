"""계정 닉네임 (docs/architecture/contracts/answers.md "`GET /me/nickname`", "`PUT /me/nickname`").

- 닉네임 규칙은 RFC 8266 Nickname 프로필을 따른다(계약 "닉네임 규칙"). 정리(`clean_nickname`):
  NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로. 정리한 값에 금지 글자가
  없고(`has_forbidden_nickname_chars`) 1~20자이고 키가 빈 문자열이 아니어야 한다. 겹침은
  `nickname_key_of`(정리한 값의 `str.lower()`에서 U+200D를 지운 값)로 판단한다.
- 키는 파이썬에서만 계산한다. DB의 `lower()`는 정렬 규칙(locale)과 서버 버전에 따라 달라질 수 있어
  키를 DB CHECK로 묶지 않는다. 마이그레이션 0006도 이 모듈의 함수로 키를 다시 계산한다.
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

import re
import unicodedata
import uuid
from dataclasses import dataclass
from typing import Final

from sqlalchemy import Integer, func, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, User

NICKNAME_MAX: Final = 20

# pg_advisory_xact_lock(int4, int4)의 키. 인증("RETR"), 시즌 생성("RETS")과 겹치지 않게
# 고정("RETN").
NICKNAME_LOCK_NAMESPACE: Final = 0x5245544E
NICKNAME_LOCK_KEY: Final = 0

ZWJ: Final = "\u200d"
# 화면에 비어 보이는 한글 채움 문자. 범주가 `Lo`라 범주 검사로는 걸리지 않는다.
HANGUL_FILLERS: Final = frozenset({"\u115f", "\u1160", "\u3164", "\uffa0"})
# `Cs`(짝 없는 서로게이트)도 여기서 막는다. U+0000은 `Cc`다.
FORBIDDEN_CATEGORIES: Final = frozenset({"Cc", "Cf", "Co", "Cs", "Zl", "Zp"})

_SPACE_RUN: Final = re.compile(" {2,}")


@dataclass(frozen=True)
class NicknameTaken:
    """다른 계정이 같은 `nickname_key`를 쓰고 있다. 응답은 409."""


def clean_nickname(value: str) -> str:
    """정리: ① NFKC ② `Zs`를 모두 U+0020으로 ③ 앞뒤 U+0020 제거 ④ 연속 U+0020을 하나로.

    U+0020만 지운다. 탭·줄바꿈 같은 다른 보이지 않는 글자는 남겨 금지 글자 검사가 막게 한다.
    """
    value = unicodedata.normalize("NFKC", value)
    value = "".join(" " if unicodedata.category(c) == "Zs" else c for c in value)
    return _SPACE_RUN.sub(" ", value.strip(" "))


def has_forbidden_nickname_chars(value: str) -> bool:
    """`Cc`·`Cf`(U+200D 제외)·`Co`·`Cs`·`Zl`·`Zp` 또는 한글 채움 문자가 하나라도 있으면 True."""
    return any(
        c != ZWJ and (c in HANGUL_FILLERS or unicodedata.category(c) in FORBIDDEN_CATEGORIES)
        for c in value
    )


def nickname_key_of(nickname: str) -> str:
    """비교 키: 정리한 값에 `str.lower()`, 그다음 U+200D를 모두 지운 값."""
    return nickname.lower().replace(ZWJ, "")


def nickname_problem(nickname: str) -> str | None:
    """정리한 값으로 저장할 수 없는 이유. 저장할 수 있으면 None. 마이그레이션 0006도 쓴다.

    이유는 고정된 짧은 말이고 닉네임 글자를 담지 않는다(로그에 남지 않게).
    """
    if not 1 <= len(nickname) <= NICKNAME_MAX:
        return "length"
    if has_forbidden_nickname_chars(nickname):
        return "forbidden_char"
    if not nickname_key_of(nickname):
        return "empty_key"
    return None


def parse_nickname(raw: object) -> str | None:
    """문자열이고, 정리한 값을 저장할 수 있으면(`nickname_problem`이 None) 그 값. 아니면 None."""
    if not isinstance(raw, str):
        return None
    value = clean_nickname(raw)
    return None if nickname_problem(value) is not None else value


async def get_nickname(session: AsyncSession, user_id: uuid.UUID) -> str | None:
    nickname: str | None = await session.scalar(select(User.nickname).where(User.id == user_id))
    return nickname


async def set_nickname(
    session: AsyncSession, user_id: uuid.UUID, nickname: str
) -> str | NicknameTaken:
    """`nickname`은 `parse_nickname`을 통과한 값이다. 바꾼 값 또는 `NicknameTaken`."""
    key = nickname_key_of(nickname)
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
