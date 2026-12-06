"""사람 아이콘과 처음 짓기 (#76 2a).

계약: docs/architecture/contracts/answers.md "사람 아이콘", "`GET /me/profile`",
"`POST /me/icon-candidates`", "`POST /me/profile`".

- `icon_key`(비교 키)는 DB 생성 열이다(`app.db.models.User`). 앱은 그 열을 쓰지 않고, 찾을 때만 같은
  식의 파이썬 사본 `_icon_key_of`로 값을 만든다. 단위 테스트가 380,160개 키 전부로 두 식을 대조한다.
- 비교 키 번호(`_key_number`, 0 ≤ 번호 < 380,160)는 혼합 기수다: skin(5)이 가장 낮은 자리, 그다음
  hair_style(4), hair_color(8), 모자(33 = 없음 1 + 4종 x 8색), 장신구(9 = 없음 1 + 8색), outfit(8).
- 처음 짓기(`create_profile`)는 닉네임 키 잠금("RETN", `app.services.nicknames`와 같은 키)과
  아이콘 키 잠금("RETI", 둘째 키 = 비교 키 번호라 겹치지 않는다)을 한 문장으로 잡은 뒤 확인하고
  쓴다.
  `nickname_key`를 쓰는 곳(여기와 `nicknames.set_nickname`)과 `icon_key`를 쓰는 곳(여기뿐)은 모두 그
  키의 잠금을 쥔 채 확인·쓰기를 하고 커밋까지 놓지 않는다. 그래서 잠근 뒤의 확인(READ COMMITTED 새
  스냅샷)은 앞서 같은 키를 쓴 요청의 커밋을 보고, 커밋 안 된 다른 계정의 같은 키를 만나지 않는다.
  API끼리는 UNIQUE 위반에 닿지 않고 409다. API 밖에서 직접 넣은 값과 부딪치면 503이다(계약).
- 두 잠금을 같은 SELECT의 대상 목록에 둔다. PostgreSQL은 대상 목록을 왼쪽부터 평가하므로 RETN → RETI
  순서이고, 두 잠금을 함께 잡는 곳은 이 문장 하나뿐이라 어느 트랜잭션이든 순서가 같아 교착이 없다.
  `PUT /me/nickname`은 RETN 하나만 잡는다. 잠금 순서: 계정 행 FOR UPDATE(호출자) → RETN → RETI.
- 후보(`icon_candidates`)는 비교 키 번호 512개를 무작위로 뽑아, 그중 안 쓰인 키만 SQL이 돌려준다
  (`NOT EXISTS`). 쓰인 키를 읽어 오지 않으므로 결과 행에 다른 계정의 아이콘·닉네임이 없다. 512개 중
  8개가 안 될 때만(키 공간이 거의 찼을 때) 같은 문장의 둘째 가지가 키 공간 전체에서 고른다.
- 요청 제한은 계정 행 FOR UPDATE(호출자)로 같은 계정의 요청을 줄 세우고, `icon_candidate_requests`의
  수락 기록으로 센다(auth의 인증번호 요청 제한과 같은 창 규칙). 기록은 200으로 끝날 요청만 남긴다.
- 처음 짓기의 닉네임 겹침은 다른 계정의 지금 키와 아직 안 풀린 잡아 둔 키(`nickname_holds`, #76
  2b)를 같은 문장에서 본다. 처음 짓기는 잡아 둔 행을 쓰지 않는다(떠나는 이름이 없다. 남의 풀린 행은
  그 키를 나중에 떠날 때 `nicknames.set_nickname`이 넘겨받는다).
- 닉네임 제안(`nickname_suggestions`, #76 2b): 후보는 `M + " " + B`(B = 요청 정리 값에서 U+0020을 뺀
  값)를 꾸밈말 전부로, 그 뒤 `M + " " + N`을 무작위 64쌍으로 만든다. 각 후보는 `parse_nickname`을
  그대로 통과해야 하고(정리해도 그대로, 규칙, 막는 이름), 비교 키가 요청 키·앞 후보 키와 달라야
  한다. 후보 키를 한 문장으로 보내 다른 계정의 지금 키도 안 풀린 잡아 둔 키도 아닌 것만 순서대로
  돌려받는다(`NOT EXISTS`, 쓰인 키를 읽어 오지 않는다). 앞에서 3개. `M + B`가 모두 앞이라 응답에서도
  앞이다(계약 순서). 쿼리 상한(5) 때문에 다시 뽑지 않는다. 제안은 잡아 두지 않는다. 요청 제한은
  아이콘 후보와 같은 규칙, 다른 기록 표(`nickname_suggestion_requests`)다.
- 시각은 호출자가 넘긴 `now`(`clock()`)만 쓴다. 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Final

from sqlalchemy import (
    ARRAY,
    DateTime,
    Integer,
    Text,
    Uuid,
    bindparam,
    delete,
    exists,
    func,
    insert,
    literal,
    or_,
    select,
)
from sqlalchemy import text as sql_text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, aliased

from app.db.models import IconCandidateRequest, NicknameHold, NicknameSuggestionRequest, User
from app.services.auth import Limited, require_aware, seconds_until
from app.services.nicknames import (
    NICKNAME_LOCK_NAMESPACE,
    nickname_key_of,
    parse_nickname,
    suggestion_words,
)

# (부위 키, 개수). `Icon`의 필드 순서와 같다.
_PARTS: Final[tuple[tuple[str, int], ...]] = (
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
_KEYS: Final = frozenset(k for k, _ in _PARTS)
_KEY_SPACE: Final = 380160

# pg_advisory_xact_lock(int4, int4)의 첫 키. 인증 RETR, 시즌 RETS, 닉네임 RETN, 답 RETA와
# 겹치지 않게 고정("RETI").
_ICON_LOCK_NAMESPACE: Final = 0x52455449

# (창 길이, 그 창 안에서 이미 수락된 요청이 이만큼 있으면 거절)
_WINDOWS: Final = ((timedelta(seconds=60), 10), (timedelta(seconds=3600), 100))
_RETENTION: Final = max(window for window, _ in _WINDOWS)
_CANDIDATES: Final = 8
_SAMPLE: Final = 512

_RNG: Final = secrets.SystemRandom()

# 센 바꾸기 간격(계약: 정확히 30 x 86400초). `nicknames._HOLD_DAYS`와 같아야 한다
# (단위 테스트가 대조).
_CHANGE_INTERVAL: Final = timedelta(days=30)
_SUGGESTIONS: Final = 3
_NOUN_PAIRS: Final = 64

_RequestTable = type[IconCandidateRequest] | type[NicknameSuggestionRequest]


@dataclass(frozen=True)
class Icon:
    """사람 아이콘 9개 값. 필드 이름은 계약 `Icon`의 키와 같다."""

    skin: int
    hair_style: int
    hair_color: int
    headwear: int
    headwear_color: int
    accessory: int
    accessory_color: int
    outfit_color: int
    scarf_color: int


@dataclass(frozen=True)
class _Profile:
    nickname: str
    icon: Icon
    created: bool = False
    # 센 바꾸기를 지금 할 수 없으면 할 수 있게 되는 시각(#76 2b). `get_profile`만 채운다.
    changeable_at: datetime | None = None


def parse_icon(raw: object) -> Icon | None:
    """키가 정확히 9개, 값은 JSON 정수(bool·소수 아님)이고 `0 <= 값 < 개수`면 `Icon`.

    아니면 None.
    """
    if not isinstance(raw, dict) or set(raw) != _KEYS:
        return None
    for key, count in _PARTS:
        value = raw[key]
        if type(value) is not int or not 0 <= value < count:
            return None
    return Icon(**{key: raw[key] for key, _ in _PARTS})


def _icon_key_of(icon: Icon) -> str:
    """계약 `icon_key_of`. DB 생성 열 식(`app.db.models._ICON_KEY_SQL`)의 파이썬 사본."""
    hc = "-" if icon.headwear == 0 else str(icon.headwear_color)
    ac = "-" if icon.accessory == 0 else str(icon.accessory_color)
    return (
        f"{icon.skin}.{icon.hair_style}.{icon.hair_color}.{icon.headwear}.{hc}."
        f"{icon.accessory}.{ac}.{icon.outfit_color}"
    )


def _key_number(icon: Icon) -> int:
    """비교 키 번호(0 ≤ 번호 < 380,160). 비교 키가 같으면 같고, 다르면 다르다."""
    hw = 0 if icon.headwear == 0 else 1 + (icon.headwear - 1) * 8 + icon.headwear_color
    ac = 0 if icon.accessory == 0 else 1 + icon.accessory_color
    return icon.skin + 5 * (
        icon.hair_style + 4 * (icon.hair_color + 8 * (hw + 33 * (ac + 9 * icon.outfit_color)))
    )


def _key_of_number(n: int) -> str:
    """`_key_number`의 역: 번호 → 비교 키 문자열."""
    s, n = n % 5, n // 5
    hs, n = n % 4, n // 4
    hc, n = n % 8, n // 8
    hw, n = n % 33, n // 33
    ac, o = n % 9, n // 9
    hw_part = "0.-" if hw == 0 else f"{1 + (hw - 1) // 8}.{(hw - 1) % 8}"
    ac_part = "0.-" if ac == 0 else f"1.{ac - 1}"
    return f"{s}.{hs}.{hc}.{hw_part}.{ac_part}.{o}"


def _icon_of_key(key: str) -> Icon:
    """비교 키 → 아이콘. 없음인 부위의 색과 목도리 색은 범위 안에서 무작위."""
    s, hs, hc, hw, hwc, acc, acc_c, o = key.split(".")
    return Icon(
        skin=int(s),
        hair_style=int(hs),
        hair_color=int(hc),
        headwear=int(hw),
        headwear_color=_RNG.randrange(8) if hwc == "-" else int(hwc),
        accessory=int(acc),
        accessory_color=_RNG.randrange(8) if acc_c == "-" else int(acc_c),
        outfit_color=int(o),
        scarf_color=_RNG.randrange(8),
    )


def _nickname_lock_key(key: str) -> int:
    """`nickname_key`의 SHA-256 앞 4바이트(signed int4). `nicknames.set_nickname`의 잠금 키와 같아야
    한다(단위 테스트가 대조한다)."""
    return int.from_bytes(hashlib.sha256(key.encode("utf-8")).digest()[:4], "big", signed=True)


def _icon_columns() -> tuple[InstrumentedAttribute[int | None], ...]:
    """`User`의 아이콘 9개 열(`Icon` 필드 순서)."""
    return (
        User.icon_skin,
        User.icon_hair_style,
        User.icon_hair_color,
        User.icon_headwear,
        User.icon_headwear_color,
        User.icon_accessory,
        User.icon_accessory_color,
        User.icon_outfit_color,
        User.icon_scarf_color,
    )


def _icon_values(icon: Icon) -> dict[str, int]:
    return {f"icon_{key}": getattr(icon, key) for key, _ in _PARTS}


def _stored_icon(values: tuple[int | None, ...]) -> Icon | None:
    """9개 열 값(모델 순서) → `Icon`. 아이콘이 없으면(NULL) None."""
    ints = [v for v in values if v is not None]
    if len(ints) != len(_PARTS):
        return None
    return Icon(*ints)


# ---------------------------------------------------------------- 조회


async def get_profile(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> _Profile | None:
    """보는 계정의 닉네임, 아이콘, 센 바꾸기를 할 수 있게 되는 시각. 닉네임 짓기 전이면 None.

    닉네임과 아이콘은 함께 있거나 함께 없다(DB CHECK).
    """
    require_aware(now)
    row = (
        await session.execute(
            select(User.nickname, User.nickname_changed_at, *_icon_columns()).where(
                User.id == user_id
            )
        )
    ).one()
    nickname, changed_at, *values = tuple(row)
    icon = _stored_icon(tuple(values))
    if nickname is None or icon is None:
        return None
    at = None if changed_at is None else changed_at + _CHANGE_INTERVAL
    return _Profile(nickname, icon, changeable_at=at if at is not None and now < at else None)


# ---------------------------------------------------------------- 처음 짓기


async def create_profile(
    session: AsyncSession, user_id: uuid.UUID, nickname: str, icon: Icon, now: datetime
) -> _Profile | str:
    """계약 검사 ④~⑥ 뒤 저장. `nickname`은 `nicknames.parse_nickname`, `icon`은 `parse_icon`을
    통과한 값이다. 호출자가 계정 행을 FOR UPDATE로 잠갔다. 거절이면 오류 코드 문자열.

    저장했으면 `created=True`, 같은 것이 이미 저장돼 있으면(다시 보낸 요청) `created=False`.
    """
    require_aware(now)
    key = nickname_key_of(nickname)
    icon_key = _icon_key_of(icon)
    # 왼쪽부터 평가: RETN → RETI (모듈 설명 참고).
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(NICKNAME_LOCK_NAMESPACE, Integer), literal(_nickname_lock_key(key), Integer)
            ),
            func.pg_advisory_xact_lock(
                literal(_ICON_LOCK_NAMESPACE, Integer), literal(_key_number(icon), Integer)
            ),
        )
    )
    # 잠근 뒤의 문장이라 새 스냅샷이다. 결과 행에는 내 값과 참·거짓 둘만 나온다.
    other = aliased(User)
    row = (
        await session.execute(
            select(
                User.nickname,
                User.nickname_key,
                *_icon_columns(),
                or_(
                    exists().where(other.nickname_key == key, other.id != user_id),
                    exists().where(
                        NicknameHold.nickname_key == key,
                        NicknameHold.user_id != user_id,
                        NicknameHold.release_at > now,
                    ),
                ).label("nickname_taken"),
                exists().where(other.icon_key == icon_key, other.id != user_id).label("icon_taken"),
            ).where(User.id == user_id)
        )
    ).one()
    saved_nickname, saved_key, *rest = tuple(row)
    nickname_taken, icon_taken = rest[-2], rest[-1]
    if saved_nickname is not None:
        saved_icon = _stored_icon(tuple(rest[:-2]))
        if saved_key == key and saved_icon == icon and saved_icon is not None:
            return _Profile(saved_nickname, saved_icon)
        return "profile_exists"
    if nickname_taken:
        return "nickname_taken"
    if icon_taken:
        return "icon_taken"
    await session.execute(
        User.__table__.update()
        .where(User.__table__.c.id == user_id)
        .values(nickname=nickname, nickname_key=key, **_icon_values(icon))
    )
    return _Profile(nickname, icon, created=True)


# ---------------------------------------------------------------- 후보

# 둘째 가지(`every_key`)는 380,160개 키를 만드는 식이다. `AS MATERIALIZED`와 그 안의
# `NOT (SELECT ok FROM enough)` 때문에 첫 가지로 8개가 찼으면 만들지 않는다(One-Time Filter).
_CANDIDATE_SQL: Final = sql_text(
    """
WITH sample AS (
    SELECT c.k, c.o FROM unnest(:keys) WITH ORDINALITY AS c(k, o)
    WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.icon_key = c.k)
    ORDER BY c.o LIMIT 8
), enough AS (SELECT count(*) = 8 AS ok FROM sample),
every_key AS MATERIALIZED (
    SELECT s || '.' || hs || '.' || hc || '.' || hw.part || '.' || acc.part || '.' || o AS k
    FROM generate_series(0, 4) s, generate_series(0, 3) hs, generate_series(0, 7) hc,
        (SELECT '0.-' AS part
         UNION ALL SELECT h || '.' || c FROM generate_series(1, 4) h, generate_series(0, 7) c) hw,
        (SELECT '0.-' AS part UNION ALL SELECT '1.' || c FROM generate_series(0, 7) c) acc,
        generate_series(0, 7) o
    WHERE NOT (SELECT ok FROM enough)
)
SELECT k FROM sample WHERE (SELECT ok FROM enough)
UNION ALL
(SELECT e.k FROM every_key e
 WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.icon_key = e.k)
 ORDER BY random() LIMIT 8)
"""
).bindparams(bindparam("keys", type_=ARRAY(Text)))


def _limit_release(times: list[datetime], now: datetime) -> datetime | None:
    """창마다 제한에 걸렸으면 풀리는 시각. 가장 늦은 것. 걸린 제한이 없으면 None."""
    releases: list[datetime] = []
    for window, limit in _WINDOWS:
        # 창은 (now - 창, now]. 정확히 창 길이만큼 지난 요청은 세지 않는다. 창 안의 요청은
        # `now - 창`보다 늦으므로 풀리는 시각은 늘 `now`보다 늦다.
        inside = [t for t in times if now - window < t <= now]
        if len(inside) >= limit:
            # 창 안의 수가 limit - 1로 줄어드는 시각: 오래된 것부터 len - limit + 1개가 빠질 때.
            releases.append(inside[len(inside) - limit] + window)
    return max(releases) if releases else None


async def _limited(
    session: AsyncSession, table: _RequestTable, user_id: uuid.UUID, now: datetime
) -> Limited | None:
    """`table`의 수락 기록으로 요청 제한을 센다(쿼리 1개). 걸렸으면 `Limited`."""
    times = list(
        (
            await session.scalars(
                select(table.requested_at)
                .where(
                    table.user_id == user_id,
                    table.requested_at > now - _RETENTION,
                    table.requested_at <= now,
                )
                .order_by(table.requested_at)
            )
        ).all()
    )
    release = _limit_release(times, now)
    return None if release is None else Limited(seconds_until(release, now))


async def _record(
    session: AsyncSession, table: _RequestTable, user_id: uuid.UUID, now: datetime
) -> None:
    """수락 기록 한 행을 남기고 그 계정의 1시간 지난 행을 지운다(한 문장)."""
    gone = (
        delete(table)
        .where(table.user_id == user_id, table.requested_at <= now - _RETENTION)
        .cte("gone")
    )
    await session.execute(insert(table).values(user_id=user_id, requested_at=now).add_cte(gone))


async def icon_candidates(
    session: AsyncSession, user_id: uuid.UUID, now: datetime
) -> list[Icon] | Limited:
    """안 쓰인 비교 키의 아이콘 8개(남은 키가 적으면 남은 것 모두). 호출자가 계정 행을 FOR UPDATE로
    잠갔다. 제한에 걸리면 `Limited`이고 아무것도 쓰지 않는다."""
    require_aware(now)
    limited = await _limited(session, IconCandidateRequest, user_id, now)
    if limited is not None:
        return limited

    keys = [_key_of_number(n) for n in _RNG.sample(range(_KEY_SPACE), _SAMPLE)]
    free = list((await session.scalars(_CANDIDATE_SQL, {"keys": keys})).all())

    await _record(session, IconCandidateRequest, user_id, now)
    return [_icon_of_key(k) for k in free[:_CANDIDATES]]


# ---------------------------------------------------------------- 닉네임 제안

# 후보 키 중 다른 계정의 지금 키도, 다른 계정의 안 풀린 잡아 둔 키도 아닌 것을 보낸 순서대로
# 앞에서 3개(`_SUGGESTIONS`).
_SUGGESTION_SQL: Final = sql_text(
    """
SELECT c.k FROM unnest(:keys) WITH ORDINALITY AS c(k, o)
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.nickname_key = c.k AND u.id <> :me)
  AND NOT EXISTS (SELECT 1 FROM nickname_holds h
                  WHERE h.nickname_key = c.k AND h.user_id <> :me AND h.release_at > :now)
ORDER BY c.o
LIMIT 3
"""
).bindparams(
    bindparam("keys", type_=ARRAY(Text)),
    bindparam("me", type_=Uuid()),
    bindparam("now", type_=DateTime(timezone=True)),
)


def _suggestion_candidates(nickname: str, rng: secrets.SystemRandom) -> dict[str, str]:
    """비교 키 → 후보. `M + B`(꾸밈말 전부, 무작위 순서)가 먼저, 그 뒤 `M + N` 무작위 쌍.

    `nickname`은 `parse_nickname`을 통과한 값이다. 사전은 넣은 순서를 지킨다.
    """
    modifiers, nouns = suggestion_words()
    b = nickname.replace(" ", "")
    pairs = len(modifiers) * len(nouns)
    shapes = [f"{m} {b}" for m in rng.sample(modifiers, len(modifiers))] + [
        f"{modifiers[i // len(nouns)]} {nouns[i % len(nouns)]}"
        for i in rng.sample(range(pairs), min(_NOUN_PAIRS, pairs))
    ]
    out: dict[str, str] = {}
    seen = {nickname_key_of(nickname)}
    for candidate in shapes:
        if parse_nickname(candidate) != candidate:
            continue
        key = nickname_key_of(candidate)
        if key not in seen:
            seen.add(key)
            out[key] = candidate
    return out


async def nickname_suggestions(
    session: AsyncSession, user_id: uuid.UUID, nickname: str, now: datetime
) -> list[str] | Limited:
    """닉네임 제안 0-3개. `nickname`은 `parse_nickname`을 통과한 값이다. 호출자가 계정 행을
    FOR UPDATE로 잠갔다. 제한에 걸리면 `Limited`이고 아무것도 쓰지 않는다."""
    require_aware(now)
    limited = await _limited(session, NicknameSuggestionRequest, user_id, now)
    if limited is not None:
        return limited

    candidates = _suggestion_candidates(nickname, _RNG)
    free = (
        await session.scalars(
            _SUGGESTION_SQL, {"keys": list(candidates), "me": user_id, "now": now}
        )
    ).all()

    await _record(session, NicknameSuggestionRequest, user_id, now)
    return [candidates[k] for k in free[:_SUGGESTIONS]]
