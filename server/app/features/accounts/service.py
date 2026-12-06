"""accounts 기능의 규칙·쿼리·잠금: 닉네임과 계정 삭제.

## 닉네임 (docs/architecture/contracts/answers.md "`GET /me/nickname`", "`PUT /me/nickname`")

- 닉네임 규칙은 RFC 8266 Nickname 프로필을 따른다(계약 "닉네임 규칙"). 정리(`_clean_nickname`):
  NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로. 정리한 값이 1~20자이고,
  금지 글자(`_is_forbidden_nickname_char`)가 없고, 보이는 글자(`L*`·`N*`·`P*`·`S*`)가 하나 이상이고,
  키가 빈 문자열이 아니어야 한다. 겹침은 `nickname_key_of`(정리한 값의 `str.lower()`에서 "키에서
  지우는 글자" U+200D·U+FE0E·U+FE0F를 지운 값)로 판단한다.
- 미할당 글자(`Cn`)·NFKC·`lower()`는 파이썬 `unicodedata`(3.12 = Unicode 15.0.0)를 따른다.
- 키는 파이썬에서만 계산한다. DB의 `lower()`는 정렬 규칙(locale)과 서버 버전에 따라 달라질 수 있어
  키를 DB CHECK로 묶지 않는다. 마이그레이션 0006은 이 규칙의 고정 사본을 따로 가진다(이 모듈을
  import하지 않는다).
- 닉네임 바꾸기는 새 `nickname_key`마다 트랜잭션 안의 advisory lock(`app.core.locks`, 키의 SHA-256
  앞 4바이트)으로 줄 세운다. 어떤 키를 쓰는(UPDATE) 트랜잭션은 그 키의 잠금을 쥔 하나뿐이다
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
  계정 행을 `FOR SHARE`로 읽으므로(answers 기능) 바꾸는 중에 옛 닉네임으로 답이
  생기지 않는다.
- 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.

## 계정 삭제 (docs/architecture/contracts/accounts-delete.md)

- 미리 보기(`preview`), 삭제용 인증번호(`request_delete_otp`), 삭제(`delete_account`).
- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. 커밋은 호출자가 한다.
- 삭제는 한 트랜잭션이다: 인증번호 확인(`app.features.auth.check_code`, 목적 `account_delete`)과
  삭제 1-6. 어느 문장이든 실패하면 호출자가 롤백하므로 인증번호도 쓰이지 않은 채로 남는다.
- 잠금 순서(교착을 피하려고 모든 경로가 같은 순서로 잡는다):
  1. 계정 행 `FOR UPDATE` — 호출자(`app.features.auth.logged_in`, `account_lock="exclusive"`).
     같은 계정의 다른 로그인 요청은 계정 행을 `FOR KEY SHARE` 이상으로 잡으므로 서로 기다린다.
     같은 번호의 로그인 확인(auth 기능의 `verify_otp`)도 번호 잠금 전에 그 계정 행을
     `FOR KEY SHARE`로 잡으므로 삭제와 교착하지 않고 기다린다(#39).
  2. 번호 advisory lock(auth 기능, "RETR") — 인증번호 요청·확인과 줄 선다.
  3. 내가 주인인 시즌마다 답 advisory lock(answers 기능, "RETA"), 키 오름차순.
     남이 그 시즌에 답을 쓰는 것과 줄 선다. 그 뒤에 "지울 시즌"·"남길 시즌"을 판단한다.
  4. 데이터 행(DELETE/UPDATE).
- 쿼리에는 계정 id, 시즌 id, `phone_hash`, `code_tag`만 넘긴다. 답 본문 열은 읽지 않는다.
  번호 원문은 `phone_enc`를 메모리에서 풀어 MAC 계산과 문자 발송에만 쓴다.
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Final

from sqlalchemy import Exists, SQLColumnExpression, delete, exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import require_aware
from app.core.limits import Limited
from app.core.locks import RETN, advisory_xact_lock, hashed_lock_key
from app.db.models import (
    OTP_PURPOSE_ACCOUNT_DELETE,
    Answer,
    AuthPhoneState,
    AuthSession,
    Otp,
    Question,
    Season,
    User,
)
from app.features import answers as answering
from app.features.auth import Accepted, Issued, Rejected, check_code, request_otp
from app.security.keys import PhoneCrypto

# ---------------------------------------------------------------- 닉네임

_NICKNAME_MAX: Final = 20

_ZWJ: Final = "\u200d"
_VS15: Final = "\ufe0e"
_VS16: Final = "\ufe0f"
# 저장 값에는 남고 금지도 아니지만 비교 키에서는 지우는 글자.
_KEY_REMOVED: Final = frozenset({_ZWJ, _VS15, _VS16})
# `Cs`(짝 없는 서로게이트)·`Cn`(미할당)도 여기서 막는다. U+0000은 `Cc`다.
_FORBIDDEN_CATEGORIES: Final = frozenset({"Cc", "Cf", "Co", "Cs", "Cn", "Zl", "Zp"})
# 계약의 Default_Ignorable_Code_Point 고정 목록(양 끝 포함). 한글 채움 문자 4개도 여기 들어 있다.
_DEFAULT_IGNORABLE_RANGES: Final[tuple[tuple[int, int], ...]] = (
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
_BRAILLE_BLANK: Final = "\u2800"
# 보이는 글자: 일반 범주의 첫 글자가 L, N, P, S.
_VISIBLE_CATEGORY_GROUPS: Final = frozenset("LNPS")

_SPACE_RUN: Final = re.compile(" {2,}")


@dataclass(frozen=True)
class NicknameTaken:
    """다른 계정이 같은 `nickname_key`를 쓰고 있다. 응답은 409."""


def _clean_nickname(value: str) -> str:
    """정리: ① NFKC ② `Zs`를 모두 U+0020으로 ③ 앞뒤 U+0020 제거 ④ 연속 U+0020을 하나로.

    U+0020만 지운다. 탭·줄바꿈 같은 다른 보이지 않는 글자는 남겨 금지 글자 검사가 막게 한다.
    """
    value = unicodedata.normalize("NFKC", value)
    value = "".join(" " if unicodedata.category(c) == "Zs" else c for c in value)
    return _SPACE_RUN.sub(" ", value.strip(" "))


def _is_noncharacter(c: str) -> bool:
    """U+FDD0~U+FDEF와 모든 평면의 마지막 두 글자(U+xxFFFE, U+xxFFFF)."""
    o = ord(c)
    return 0xFDD0 <= o <= 0xFDEF or o & 0xFFFE == 0xFFFE


def _is_default_ignorable(c: str) -> bool:
    o = ord(c)
    return any(lo <= o <= hi for lo, hi in _DEFAULT_IGNORABLE_RANGES)


def _is_forbidden_nickname_char(c: str) -> bool:
    """금지 글자 한 글자 판정. "키에서 지우는 글자" 3개는 허용한다."""
    if c in _KEY_REMOVED:
        return False
    return (
        unicodedata.category(c) in _FORBIDDEN_CATEGORIES
        or _is_default_ignorable(c)
        or _is_noncharacter(c)
        or c == _BRAILLE_BLANK
    )


def _has_forbidden_nickname_chars(value: str) -> bool:
    return any(_is_forbidden_nickname_char(c) for c in value)


def _has_visible_char(value: str) -> bool:
    """일반 범주가 `L*`·`N*`·`P*`·`S*`인 글자가 하나 이상이면 True."""
    return any(unicodedata.category(c)[0] in _VISIBLE_CATEGORY_GROUPS for c in value)


def nickname_key_of(nickname: str) -> str:
    """비교 키: 정리한 값에 `str.lower()`, 그다음 "키에서 지우는 글자"를 모두 지운 값."""
    return "".join(c for c in nickname.lower() if c not in _KEY_REMOVED)


def _nickname_problem(nickname: str) -> str | None:
    """정리한 값으로 저장할 수 없는 이유. 저장할 수 있으면 None.

    이유는 고정된 짧은 말이고 닉네임 글자를 담지 않는다(로그에 남지 않게).
    """
    if not 1 <= len(nickname) <= _NICKNAME_MAX:
        return "length"
    if _has_forbidden_nickname_chars(nickname):
        return "forbidden_char"
    if not _has_visible_char(nickname):
        return "no_visible_char"
    if not nickname_key_of(nickname):
        return "empty_key"
    return None


def parse_nickname(raw: object) -> str | None:
    """문자열이고, 정리한 값을 저장할 수 있으면(`_nickname_problem`이 None) 그 값. 아니면 None."""
    if not isinstance(raw, str):
        return None
    value = _clean_nickname(raw)
    return None if _nickname_problem(value) is not None else value


async def get_nickname(session: AsyncSession, user_id: uuid.UUID) -> str | None:
    nickname: str | None = await session.scalar(select(User.nickname).where(User.id == user_id))
    return nickname


def _lock_key(key: str) -> int:
    """`nickname_key`의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐이다."""
    return hashed_lock_key(key.encode("utf-8"))


async def set_nickname(
    session: AsyncSession, user_id: uuid.UUID, nickname: str
) -> str | NicknameTaken:
    """`nickname`은 `parse_nickname`을 통과한 값이다. 바꾼 값 또는 `NicknameTaken`."""
    key = nickname_key_of(nickname)
    # 네임스페이스 "RETN", 둘째 키는 새 `nickname_key`에서 뽑는다(`_lock_key`).
    await advisory_xact_lock(session, RETN, _lock_key(key))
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


# ---------------------------------------------------------------- 계정 삭제


@dataclass(frozen=True)
class SeasonItem:
    id: uuid.UUID
    title: str
    created_at: datetime


@dataclass(frozen=True)
class Preview:
    answer_count: int
    seasons_to_delete: tuple[SeasonItem, ...]
    seasons_to_keep: tuple[SeasonItem, ...]


@dataclass(frozen=True)
class NoPhone:
    """계정에 번호가 없다(예정: 카카오 계정). 이 계약은 번호 계정만 다룬다."""


@dataclass(frozen=True)
class Deleted:
    """삭제 1-6을 마쳤다. 커밋은 호출자가 한다."""


def _newest_first(items: Sequence[SeasonItem]) -> tuple[SeasonItem, ...]:
    """`created_at` 내림차순, 같으면 `id` 문자열 오름차순."""
    by_id = sorted(items, key=lambda s: str(s.id))
    return tuple(sorted(by_id, key=lambda s: s.created_at, reverse=True))


def _others_answer_in(season_id: SQLColumnExpression[uuid.UUID], user_id: uuid.UUID) -> Exists:
    """시즌에 남의 답(다른 계정의 답)이 있는지. 답 본문 열은 읽지 않는다."""
    return exists().where(
        Answer.question_id == Question.id,
        Question.season_id == season_id,
        Answer.user_id != user_id,
    )


async def _classify(
    session: AsyncSession, user_id: uuid.UUID
) -> tuple[list[SeasonItem], list[SeasonItem]]:
    """(지울 시즌, 남길 시즌). 이 문장을 실행한 시점의 DB 상태로 판단한다."""
    others = _others_answer_in(Season.id, user_id)
    rows = (
        await session.execute(
            select(Season.id, Season.title, Season.created_at, others.label("kept")).where(
                Season.owner_user_id == user_id
            )
        )
    ).all()
    to_delete = [SeasonItem(r.id, r.title, r.created_at) for r in rows if not r.kept]
    to_keep = [SeasonItem(r.id, r.title, r.created_at) for r in rows if r.kept]
    return to_delete, to_keep


async def preview(session: AsyncSession, user_id: uuid.UUID) -> Preview:
    count = await session.scalar(select(func.count(Answer.id)).where(Answer.user_id == user_id))
    to_delete, to_keep = await _classify(session, user_id)
    return Preview(int(count or 0), _newest_first(to_delete), _newest_first(to_keep))


async def _account_phone(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID
) -> str | None:
    """계정 번호(E.164). 번호 없는 계정이면 None. 원문은 반환값으로만 쓰고 저장·기록하지 않는다."""
    phone_enc = await session.scalar(select(User.phone_enc).where(User.id == user_id))
    if phone_enc is None:
        return None
    return crypto.decrypt(phone_enc, user_id)


@dataclass(frozen=True)
class DeleteCodeIssued:
    """수락된 삭제용 인증번호 요청. `e164`·`code`는 문자 발송에만 쓴다."""

    e164: str
    code: str


async def request_delete_otp(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID, now: datetime
) -> DeleteCodeIssued | Limited | NoPhone:
    require_aware(now)
    e164 = await _account_phone(session, crypto, user_id)
    if e164 is None:
        return NoPhone()
    issued = await request_otp(session, crypto, e164, now, OTP_PURPOSE_ACCOUNT_DELETE)
    if isinstance(issued, Issued):
        return DeleteCodeIssued(e164, issued.code)
    return issued


async def _lock_seasons(session: AsyncSession, user_id: uuid.UUID) -> None:
    """내가 주인인 시즌들의 답 잠금을 키 오름차순으로 잡는다(같은 키는 한 번)."""
    season_ids = (
        await session.scalars(select(Season.id).where(Season.owner_user_id == user_id))
    ).all()
    for key in sorted({answering.season_lock_key(sid) for sid in season_ids}):
        await answering.lock_season_key(session, key)


async def delete_account(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID, code: str, now: datetime
) -> Deleted | Limited | Rejected | NoPhone:
    """`code`는 이미 ASCII 숫자 6자리로 검사된 값이다. 계정 행은 호출자가 `FOR UPDATE`로 잠갔다."""
    require_aware(now)
    e164 = await _account_phone(session, crypto, user_id)
    if e164 is None:
        return NoPhone()
    checked = await check_code(session, crypto, e164, code, now, OTP_PURPOSE_ACCOUNT_DELETE)
    if not isinstance(checked, Accepted):
        return checked
    phone_hash = checked.phone_hash

    # 계정 행을 잠갔으니 새 시즌은 생기지 않는다. 남이 답을 쓰는 것과는 시즌 잠금으로 줄 선다.
    await _lock_seasons(session, user_id)
    to_delete, to_keep = await _classify(session, user_id)

    # 1. 내 답
    await session.execute(
        delete(Answer).where(Answer.user_id == user_id).execution_options(synchronize_session=False)
    )
    # 2. 지울 시즌(질문·답은 FK ON DELETE CASCADE)
    if to_delete:
        await session.execute(
            delete(Season)
            .where(Season.id.in_([s.id for s in to_delete]))
            .execution_options(synchronize_session=False)
        )
    # 3. 남길 시즌은 주인만 비운다
    if to_keep:
        await session.execute(
            update(Season)
            .where(Season.id.in_([s.id for s in to_keep]))
            .values(owner_user_id=None)
            .execution_options(synchronize_session=False)
        )
    # 4. 세션(다른 기기 포함)
    await session.execute(
        delete(AuthSession)
        .where(AuthSession.user_id == user_id)
        .execution_options(synchronize_session=False)
    )
    # 5. 이 번호의 인증번호와 번호 상태
    await session.execute(
        delete(Otp).where(Otp.phone_hash == phone_hash).execution_options(synchronize_session=False)
    )
    await session.execute(
        delete(AuthPhoneState)
        .where(AuthPhoneState.phone_hash == phone_hash)
        .execution_options(synchronize_session=False)
    )
    # 6. 계정 행
    await session.execute(
        delete(User).where(User.id == user_id).execution_options(synchronize_session=False)
    )
    return Deleted()
