"""계정 닉네임 (docs/architecture/contracts/answers.md "닉네임 규칙", "막는 이름",
"`PUT /me/nickname`").

- 닉네임 규칙은 RFC 8266 Nickname 프로필을 따른다(계약 "닉네임 규칙"). 정리(`clean_nickname`):
  NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로. 정리한 값이 1~20자이고,
  금지 글자(`is_forbidden_nickname_char`)가 없고, 보이는 글자(`L*`·`N*`·`P*`·`S*`)가 하나 이상이고,
  키가 빈 문자열이 아니고, 막는 이름이 아니어야 한다. 겹침은 `nickname_key_of`(정리한 값의
  `str.lower()`에서 U+200D·U+FE0E·U+FE0F와 U+0020을 지운 값, #76 2b)로 판단한다.
- 미할당 글자(`Cn`)·NFKC·`lower()`는 파이썬 `unicodedata`(3.12 = Unicode 15.0.0)를 따른다.
- 키는 파이썬에서만 계산한다. DB의 `lower()`는 정렬 규칙(locale)과 서버 버전에 따라 달라질 수 있어
  키를 DB CHECK로 묶지 않는다. 마이그레이션 0006·0010은 이 규칙의 고정 사본을 따로 가진다(이 모듈을
  import하지 않는다).
- 막는 이름 목록은 `app/nickname_words.toml`(배열 6개)이다. 처음 쓸 때 한 번 읽어 둔다(`_words`).
  `create_app`이 `suggestion_words()`로 미리 읽으므로 파일이 틀리면 앱이 시작하지 않는다(계약).
  오류 문구에는 배열 이름만 담고 낱말은 담지 않는다. 막는 이름에 걸렸는지와 걸린 낱말은 로그에
  남기지 않는다.

닉네임 바꾸기(`set_nickname`, #76 2b):

- 검사 순서(계약 3-6): 같은 키 → 내가 잡아 둔 키(되돌리기) → 센 바꾸기 30일 → 다른 계정의 지금 키나
  아직 안 풀린 잡아 둔 키(409). 판단에 쓰는 값은 잠근 뒤 한 문장(`_CHECK_SQL`)으로 읽는다.
- 키를 **얻는** 요청은 새 키마다 트랜잭션 안의 `pg_advisory_xact_lock`(RETN, 둘째 키 = 키의 SHA-256
  앞 4바이트)으로 줄 세운다. 키를 얻는 곳은 여기와 `profiles.create_profile`뿐이고 둘 다 이 잠금을
  쥔 채 확인·쓰기를 하고 커밋까지 놓지 않는다. 잠근 뒤의 확인은 READ COMMITTED 새 스냅샷이라 앞서
  같은 키를 얻은 요청의 커밋을 본다.
- **떠나는** 키는 잠그지 않는다. 떠나는 키는 한 커밋 안에서 내 `users` 행에서 내 잡아 둔 행으로 옮겨
  가므로, 그 키를 노리는 다른 요청의 확인 문장은 커밋 전 스냅샷(지금 키로 보임)이든 뒤
  스냅샷(잡아 둔 키로 보임)이든 늘 "쓰임"을 본다. 그래서 지금 키와 잡아 둔 키를 통틀어 한 키는 한
  계정의 것이다(backend.md 3절 예외: 시각에 따라 달라 DB 제약으로 둘 수 없다).
- 같은 계정의 동시 요청은 호출자가 잡은 계정 행 `FOR UPDATE`로 줄 선다. 뒤 요청의 확인 문장은 앞
  요청이 커밋한 `nickname_changed_at`을 보므로 센 바꾸기는 하나만 된다.
- 잡아 둔 행 문장(`_HOLD_SQL`)은 얻는 키의 내 행(되돌리기)이나 풀린 남의 행을 지우고, 떠나는 키를 내
  잡아 둔 행으로 둔다(내 행이면 `release_at`만 새로, 풀린 남의 행이면 넘겨받음). 아직 안 풀린 남의
  행과 부딪치면(API 밖 직접 쓰기) 0행이라 예외로 끝난다(503).
- 잠금 순서(교착 방지): 계정 행 `FOR UPDATE`(호출자) → RETN → 내 `users` 행 → 내 `answers` 행 →
  `nickname_holds` 행(마지막). 잡아 둔 행을 맨 끝에 두는 이유: 남의 풀린 행을 지우거나 넘겨받을 때
  그 계정이 삭제 중이면 삭제는 (시즌 CASCADE로 내 답 행을 먼저 잠근 뒤) 계정 행 CASCADE로 그 잡아 둔
  행을 잠근다. 잡아 둔 행을 답보다 먼저 잡으면 서로 기다린다. 계정 삭제는 RETN을 잡지 않는다.
- 이 UNIQUE 위반을 savepoint로 받는 방식(잠금 없이 UPDATE)은 쓰지 않는다. 맞바꾸기를 동시에
  하면 서로의 진행 중인 행을 기다리다 교착(503)이 난다.
- 계정 행을 바꾼 뒤 같은 트랜잭션에서 그 계정의 모든 답 `author_nickname`을 바꾼다. 답 작성은
  계정 행을 `FOR SHARE`로 읽으므로(`app.services.answering`) 바꾸는 중에 옛 닉네임으로 답이
  생기지 않는다.
- 시각은 호출자가 넘긴 `now`(`clock()`)만 쓴다. 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.
"""

from __future__ import annotations

import functools
import hashlib
import re
import tomllib
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from importlib.resources import files
from importlib.resources.abc import Traversable
from typing import Final

from sqlalchemy import DateTime, Integer, Text, Uuid, bindparam, func, literal, select, update
from sqlalchemy import text as sql_text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Answer, User
from app.services.auth import require_aware

NICKNAME_MAX: Final = 20

# pg_advisory_xact_lock(int4, int4)의 첫 키. 인증("RETR"), 시즌 생성("RETS")과 겹치지 않게
# 고정("RETN"). 둘째 키는 새 `nickname_key`에서 뽑는다(`_lock_key`).
NICKNAME_LOCK_NAMESPACE: Final = 0x5245544E

ZWJ: Final = "\u200d"
VS15: Final = "\ufe0e"
VS16: Final = "\ufe0f"
# 저장 값에는 남고 금지도 아니지만 비교 키에서는 지우는 글자.
KEY_REMOVED: Final = frozenset({ZWJ, VS15, VS16})
# 비교 키에서 지우는 글자 전부: 위 3개와 U+0020(#76 2b, 띄어쓰기는 비교에서 뺀다).
_KEY_DROPPED: Final = KEY_REMOVED | {" "}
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
    """다른 계정이 같은 `nickname_key`를 쓰거나 아직 안 풀린 잡아 둔 이름으로 가졌다. 응답은 409."""


@dataclass(frozen=True)
class NicknameChangeTooSoon:
    """센 바꾸기인데 마지막 센 바꾸기 + 30일 전이다. 응답은 `409 nickname_change_too_soon`."""


@dataclass(frozen=True)
class ProfileRequired:
    """보는 계정에 닉네임이 없다(처음 짓기 전). 응답은 `409 profile_required`."""


# ---------------------------------------------------------------- 막는 이름 목록

_WORDS_FILE: Final = "nickname_words.toml"
_WORD_LISTS: Final = (
    "impersonation_exact",
    "impersonation_contains",
    "profanity",
    "profanity_allow",
    "modifiers",
    "nouns",
)
# 계약 "막는 이름": 목록에 반드시 있는 것(비교 키로 맞춘다).
_REQUIRED_WORDS: Final[dict[str, tuple[str, ...]]] = {
    "impersonation_exact": ("나",),
    "impersonation_contains": ("운영자", "관리자", "Retrospect", "탈퇴한 사용자"),
    "profanity": ("시발", "rape"),
    "profanity_allow": ("시발점", "grape"),
}


@dataclass(frozen=True)
class _Words:
    """목록 파일. 막는 데 쓰는 네 배열은 비교 키로, 꾸밈말·명사는 쓴 그대로 둔다."""

    exact: frozenset[str]
    contains: tuple[str, ...]
    profanity: tuple[str, ...]
    allow: tuple[str, ...]
    modifiers: tuple[str, ...]
    nouns: tuple[str, ...]


def _word_key(word: str) -> str:
    return nickname_key_of(clean_nickname(word))


def _load_words(source: Traversable) -> _Words:
    """목록 파일을 읽고 검사한다. 틀리면 RuntimeError(배열 이름과 이유만, 낱말은 담지 않는다)."""
    try:
        with source.open("rb") as f:
            data = tomllib.load(f)
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise RuntimeError(f"{_WORDS_FILE}: cannot read ({type(exc).__name__})") from None
    if set(data) != set(_WORD_LISTS):
        raise RuntimeError(f"{_WORDS_FILE}: arrays must be exactly {', '.join(_WORD_LISTS)}")
    lists: dict[str, tuple[str, ...]] = {}
    for name in _WORD_LISTS:
        value = data[name]
        if not isinstance(value, list) or not all(isinstance(w, str) for w in value):
            raise RuntimeError(f"{_WORDS_FILE}: {name} is not an array of strings")
        for i, word in enumerate(value):
            if not _word_key(word):
                raise RuntimeError(f"{_WORDS_FILE}: {name}[{i}] has an empty key")
        lists[name] = tuple(value)
    for name, required in _REQUIRED_WORDS.items():
        keys = {_word_key(w) for w in lists[name]}
        for i, word in enumerate(required):
            if _word_key(word) not in keys:
                raise RuntimeError(f"{_WORDS_FILE}: {name} misses required word #{i}")
    return _Words(
        exact=frozenset(_word_key(w) for w in lists["impersonation_exact"]),
        contains=tuple(_word_key(w) for w in lists["impersonation_contains"]),
        profanity=tuple(_word_key(w) for w in lists["profanity"]),
        allow=tuple(_word_key(w) for w in lists["profanity_allow"]),
        modifiers=lists["modifiers"],
        nouns=lists["nouns"],
    )


@functools.cache
def _words() -> _Words:
    """`app/nickname_words.toml`. 한 번 읽어 둔다.

    실패는 저장하지 않으므로 다음 호출이 다시 읽는다.
    """
    return _load_words(files("app").joinpath(_WORDS_FILE))


def suggestion_words() -> tuple[tuple[str, ...], tuple[str, ...]]:
    """제안 낱말 (꾸밈말, 명사). 목록 파일을 처음 읽는 호출이면 파일이 틀릴 때 RuntimeError."""
    words = _words()
    return words.modifiers, words.nouns


def _spans(key: str, word: str) -> list[tuple[int, int]]:
    """`word`가 `key`에 나타나는 모든 자리(겹치는 자리 포함). (시작, 끝)."""
    out: list[tuple[int, int]] = []
    start = key.find(word)
    while start != -1:
        out.append((start, start + len(word)))
        start = key.find(word, start + 1)
    return out


def _is_blocked(key: str, words: _Words) -> bool:
    """계약 "막는 이름" 1-3. `key`는 정리한 닉네임의 비교 키."""
    if key in words.exact:
        return True
    if any(w in key for w in words.contains):
        return True
    allowed = [span for w in words.allow for span in _spans(key, w)]
    return any(
        not any(a <= s and e <= b for a, b in allowed)
        for p in words.profanity
        for s, e in _spans(key, p)
    )


# ---------------------------------------------------------------- 규칙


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
    """비교 키: 정리한 값에 `str.lower()`, 그다음 "키에서 지우는 글자"와 U+0020을 모두 지운 값."""
    return "".join(c for c in nickname.lower() if c not in _KEY_DROPPED)


def nickname_problem(nickname: str) -> str | None:
    """정리한 값으로 저장할 수 없는 이유. 저장할 수 있으면 None.

    이유는 고정된 짧은 말이고 닉네임 글자나 걸린 낱말을 담지 않는다(로그에 남지 않게).
    """
    if not 1 <= len(nickname) <= NICKNAME_MAX:
        return "length"
    if has_forbidden_nickname_chars(nickname):
        return "forbidden_char"
    if not has_visible_char(nickname):
        return "no_visible_char"
    key = nickname_key_of(nickname)
    if not key:
        return "empty_key"
    if _is_blocked(key, _words()):
        return "blocked"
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


# ---------------------------------------------------------------- 바꾸기

# 센 바꾸기 간격과 잡아 두는 기간. 계약: 정확히 30 x 86400초.
_HOLD_DAYS: Final = timedelta(days=30)

_BINDS: Final = (
    bindparam("me", type_=Uuid()),
    bindparam("k", type_=Text()),
    bindparam("now", type_=DateTime(timezone=True)),
)

# 잠근 뒤의 한 문장(새 스냅샷). 결과는 내 값과 참·거짓뿐이다(다른 계정의 닉네임·키가 나오지 않는다).
# `old_key`는 내 지금 키다.
_CHECK_SQL: Final = sql_text(
    """
SELECT u.nickname IS NULL AS no_profile,
       u.nickname_key = :k AS same_key,
       u.nickname_key AS old_key,
       u.nickname_changed_at AS changed_at,
       EXISTS (SELECT 1 FROM nickname_holds h
               WHERE h.nickname_key = :k AND h.user_id = :me AND h.release_at > :now) AS my_hold,
       EXISTS (SELECT 1 FROM users o WHERE o.nickname_key = :k AND o.id <> :me)
       OR EXISTS (SELECT 1 FROM nickname_holds h
                  WHERE h.nickname_key = :k AND h.user_id <> :me AND h.release_at > :now) AS taken
FROM users u WHERE u.id = :me
"""
).bindparams(*_BINDS)

# 얻는 키 `k`: 내 행(되돌리기)이나 풀린 남의 행을 지운다. 떠나는 키 `old`: 내 잡아 둔 행으로 둔다.
# 이미 있으면 내 행이면 `release_at`만 새로, 풀린 남의 행이면 넘겨받는다. 안 풀린 남의 행이면 0행.
# `k`와 `old`는 다른 키라 두 부분은 서로 다른 행을 다룬다.
_HOLD_SQL: Final = sql_text(
    """
WITH gone AS (
    DELETE FROM nickname_holds
    WHERE nickname_key = :k AND (user_id = :me OR release_at <= :now)
)
INSERT INTO nickname_holds (nickname_key, user_id, release_at) VALUES (:old, :me, :release)
ON CONFLICT (nickname_key) DO UPDATE
    SET user_id = EXCLUDED.user_id, release_at = EXCLUDED.release_at
    WHERE nickname_holds.user_id = EXCLUDED.user_id OR nickname_holds.release_at <= :now
RETURNING 1
"""
).bindparams(
    *_BINDS,
    bindparam("old", type_=Text()),
    bindparam("release", type_=DateTime(timezone=True)),
)


class _HeldByAnother(RuntimeError):
    """떠나는 키를 다른 계정이 아직 안 풀린 채 잡아 두었다(API 밖 직접 쓰기). 503으로 끝난다."""


def _changeable_at(changed_at: datetime | None, now: datetime) -> datetime | None:
    """센 바꾸기를 지금 할 수 없으면 할 수 있게 되는 시각. 할 수 있으면 None."""
    if changed_at is None:
        return None
    at = changed_at + _HOLD_DAYS
    return at if now < at else None


async def set_nickname(
    session: AsyncSession, user_id: uuid.UUID, nickname: str, now: datetime
) -> str | NicknameTaken | NicknameChangeTooSoon | ProfileRequired:
    """계약 검사 3-6 뒤 바꾼 값. `nickname`은 `parse_nickname`을 통과한 값이다. 호출자가 계정 행을
    FOR UPDATE로 잠갔다. 거절이면 아무것도 쓰지 않는다."""
    require_aware(now)
    key = nickname_key_of(nickname)
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(NICKNAME_LOCK_NAMESPACE, Integer), literal(_lock_key(key), Integer)
            )
        )
    )
    row = (await session.execute(_CHECK_SQL, {"me": user_id, "k": key, "now": now})).one()
    if row.no_profile:
        return ProfileRequired()
    counted = False
    hold = True
    if row.same_key:
        hold = False  # 3: 모양만 바꾼다
    elif not row.my_hold:  # 4가 아니면 5·6: 센 바꾸기
        if _changeable_at(row.changed_at, now) is not None:
            return NicknameChangeTooSoon()
        if row.taken:
            return NicknameTaken()
        counted = True
    values: dict[str, object] = {"nickname": nickname, "nickname_key": key}
    if counted:
        values["nickname_changed_at"] = now
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(values)
        .execution_options(synchronize_session=False)
    )
    await session.execute(
        update(Answer)
        .where(Answer.user_id == user_id)
        .values(author_nickname=nickname)
        .execution_options(synchronize_session=False)
    )
    if hold:
        params = {
            "me": user_id,
            "k": key,
            "now": now,
            "old": row.old_key,
            "release": now + _HOLD_DAYS,
        }
        if (await session.execute(_HOLD_SQL, params)).first() is None:
            raise _HeldByAnother
    return nickname
