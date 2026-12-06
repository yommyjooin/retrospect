"""계정 닉네임 (docs/architecture/contracts/answers.md "`GET /me/nickname`", "`PUT /me/nickname`").

- 닉네임 규칙은 RFC 8266 Nickname 프로필을 따른다(계약 "닉네임 규칙"). 정리(`clean_nickname`):
  NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로. 정리한 값이 1~20자이고,
  금지 글자(`is_forbidden_nickname_char`)가 없고, 보이는 글자(`L*`·`N*`·`P*`·`S*`)가 하나 이상이고,
  키가 빈 문자열이 아니어야 한다. 겹침은 `nickname_key_of`(정리한 값의 `str.lower()`에서 "키에서
  지우는 글자" U+200D·U+FE0E·U+FE0F를 지운 값)로 판단한다.
- 미할당 글자(`Cn`)·NFKC·`lower()`는 파이썬 `unicodedata`(3.12 = Unicode 15.0.0)를 따른다.
- 키는 파이썬에서만 계산한다. DB의 `lower()`는 정렬 규칙(locale)과 서버 버전에 따라 달라질 수 있어
  키를 DB CHECK로 묶지 않는다. 마이그레이션 0006은 이 규칙의 고정 사본을 따로 가진다(이 모듈을
  import하지 않는다).
- 닉네임 바꾸기는 새 `nickname_key`마다 트랜잭션 안의 `pg_advisory_xact_lock`(키의 SHA-256 앞
  4바이트)으로 줄 세운다. 어떤 키를 쓰는(UPDATE) 트랜잭션은 그 키의 잠금을 쥔 하나뿐이다
  (`nickname_key`를 쓰는 곳은 `set_nickname`뿐). 그래서 같은 키를 동시에 요청하면 하나만 200이고
  나머지는 409다. 다른 계정이 그 키를 떠나는 중이면(커밋 전) READ COMMITTED 스냅샷에 옛 값이 보여
  409다. 두 계정이 서로의 닉네임으로 맞바꾸려 하면 둘 다 409다. 어느 경우든 UNIQUE 위반에 닿지
  않는다. 서로 다른 키끼리는 줄을 서지 않는다.
- 잠금 순서: 계정 행 `FOR UPDATE`(호출자) → 이 잠금 하나 → 내 계정 행·내 답 행. 이 잠금을 쥔 채
  기다릴 수 있는 것은 내 답 행뿐이고(계정 삭제의 CASCADE), 계정 삭제는 이 잠금을 잡지 않으므로
  교착이 생기지 않는다.
- 이 UNIQUE 위반을 savepoint로 받는 방식(잠금 없이 UPDATE)은 쓰지 않는다. 맞바꾸기를 동시에
  하면 서로의 진행 중인 행을 기다리다 교착(503)이 난다.
- 계정 행을 바꾼 뒤 같은 트랜잭션에서 그 계정의 모든 답 `author_nickname`을 바꾼다. 답 작성은
  계정 행을 `FOR SHARE`로 읽으므로(`app.services.answering`) 바꾸는 중에 옛 닉네임으로 답이
  생기지 않는다.
- 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
import uuid
from dataclasses import dataclass
from typing import Final

from sqlalchemy import Integer, exists, func, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, User

NICKNAME_MAX: Final = 20

# pg_advisory_xact_lock(int4, int4)의 첫 키. 인증("RETR"), 시즌 생성("RETS")과 겹치지 않게
# 고정("RETN"). 둘째 키는 새 `nickname_key`에서 뽑는다(`_lock_key`).
NICKNAME_LOCK_NAMESPACE: Final = 0x5245544E

ZWJ: Final = "\u200d"
VS15: Final = "\ufe0e"
VS16: Final = "\ufe0f"
# 저장 값에는 남고 금지도 아니지만 비교 키에서는 지우는 글자.
KEY_REMOVED: Final = frozenset({ZWJ, VS15, VS16})
# `Cs`(짝 없는 서로게이트)·`Cn`(미할당)도 여기서 막는다. U+0000은 `Cc`다.
FORBIDDEN_CATEGORIES: Final = frozenset({"Cc", "Cf", "Co", "Cs", "Cn", "Zl", "Zp"})
# 계약의 Default_Ignorable_Code_Point 고정 목록(양 끝 포함). 한글 채움 문자 4개도 여기 들어 있다.
DEFAULT_IGNORABLE_RANGES: Final[tuple[tuple[int, int], ...]] = (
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
BRAILLE_BLANK: Final = "\u2800"
# 보이는 글자: 일반 범주의 첫 글자가 L, N, P, S.
VISIBLE_CATEGORY_GROUPS: Final = frozenset("LNPS")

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


def is_noncharacter(c: str) -> bool:
    """U+FDD0~U+FDEF와 모든 평면의 마지막 두 글자(U+xxFFFE, U+xxFFFF)."""
    o = ord(c)
    return 0xFDD0 <= o <= 0xFDEF or o & 0xFFFE == 0xFFFE


def is_default_ignorable(c: str) -> bool:
    o = ord(c)
    return any(lo <= o <= hi for lo, hi in DEFAULT_IGNORABLE_RANGES)


def is_forbidden_nickname_char(c: str) -> bool:
    """금지 글자 한 글자 판정. "키에서 지우는 글자" 3개는 허용한다."""
    if c in KEY_REMOVED:
        return False
    return (
        unicodedata.category(c) in FORBIDDEN_CATEGORIES
        or is_default_ignorable(c)
        or is_noncharacter(c)
        or c == BRAILLE_BLANK
    )


def has_forbidden_nickname_chars(value: str) -> bool:
    return any(is_forbidden_nickname_char(c) for c in value)


def has_visible_char(value: str) -> bool:
    """일반 범주가 `L*`·`N*`·`P*`·`S*`인 글자가 하나 이상이면 True."""
    return any(unicodedata.category(c)[0] in VISIBLE_CATEGORY_GROUPS for c in value)


def nickname_key_of(nickname: str) -> str:
    """비교 키: 정리한 값에 `str.lower()`, 그다음 "키에서 지우는 글자"를 모두 지운 값."""
    return "".join(c for c in nickname.lower() if c not in KEY_REMOVED)


def nickname_problem(nickname: str) -> str | None:
    """정리한 값으로 저장할 수 없는 이유. 저장할 수 있으면 None.

    이유는 고정된 짧은 말이고 닉네임 글자를 담지 않는다(로그에 남지 않게).
    """
    if not 1 <= len(nickname) <= NICKNAME_MAX:
        return "length"
    if has_forbidden_nickname_chars(nickname):
        return "forbidden_char"
    if not has_visible_char(nickname):
        return "no_visible_char"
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


def _lock_key(key: str) -> int:
    """`nickname_key`의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐이다."""
    return int.from_bytes(hashlib.sha256(key.encode("utf-8")).digest()[:4], "big", signed=True)


async def set_nickname(
    session: AsyncSession, user_id: uuid.UUID, nickname: str
) -> bool | NicknameTaken:
    """`nickname`은 `parse_nickname`을 통과한 값이다.

    저장했으면 첫 닉네임인지(bool), 겹치면 `NicknameTaken`.

    첫 닉네임 = 이 요청 전에 그 계정의 `nickname`이 null(`nickname_set` 이벤트의 `first_time`,
    contracts/events-and-logs.md). 겹침 검사 문장에서 함께 읽는다(문장 수는 그대로). 호출자가 계정
    행을 `FOR UPDATE`로 잡고 있으므로 읽은 뒤 바뀌지 않는다.
    """
    key = nickname_key_of(nickname)
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(NICKNAME_LOCK_NAMESPACE, Integer), literal(_lock_key(key), Integer)
            )
        )
    )
    # 잠근 뒤의 문장은 READ COMMITTED 새 스냅샷이라, 앞서 잠갔던 요청이 커밋한 값을 본다.
    checked = (
        await session.execute(
            select(
                exists().where(User.nickname_key == key, User.id != user_id).label("taken"),
                # `first`가 맞으려면 호출자가 계정 행을 `FOR UPDATE`로 잡고 있어야 한다
                # (`PUT /me/nickname`의 `account_lock="exclusive"`). 그래야 이 읽기와 아래
                # UPDATE 사이에 값이 바뀌지 않는다.
                select(User.nickname.is_(None))
                .where(User.id == user_id)
                .scalar_subquery()
                .label("first"),
            )
        )
    ).one()
    if checked.taken:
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
    return bool(checked.first)
