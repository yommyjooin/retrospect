"""문자 인증번호 로그인과 세션 (docs/architecture/contracts/auth.md).

- 모든 상태(인증번호, 횟수 제한, 연속 실패 잠금, 세션)는 DB에 있다. 앱 메모리에 두지 않는다.
- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 한 번호에 대한 요청·확인은 트랜잭션 안의 `pg_advisory_xact_lock`으로 줄 세운다. 그래서 여러 앱
  인스턴스가 동시에 같은 번호를 다뤄도 제한을 넘는 수락이나 중복 성공이 없다.
- 잠금 순서는 다른 경로와 같다: 계정 행 → 번호 advisory lock("RETR") → 데이터 행. 로그인 확인
  (`verify_otp`)은 세션이 없으므로 번호의 계정 행을 `FOR KEY SHARE`로 먼저 잡고 번호 잠금을 잡는다.
  그래서 같은 번호 계정의 삭제(계정 행 `FOR UPDATE` → 번호 잠금)와 겹쳐도 교착이 없다(#39).
- 커밋은 호출자가 한다(`async with sessionmaker.begin()`). 문자 발송은 커밋 뒤에 호출자가 한다.
- 쿼리에는 번호 원문·인증번호·세션 토큰을 넘기지 않는다. `phone_hash`, `code_tag`(MAC),
  `token_hash`(SHA-256)만 넘긴다. SQL 로그를 DEBUG로 켜도 원문이 나오지 않는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Final

from sqlalchemy import Integer, delete, func, literal, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    OTP_MAX_WRONG_ATTEMPTS,
    OTP_PURPOSE_LOGIN,
    AuthPhoneState,
    AuthSession,
    Otp,
    User,
)
from app.security.keys import PhoneCrypto
from app.security.phone import mask_phone
from app.security.tokens import new_otp_code, new_session_token, token_digest

OTP_TTL: Final = timedelta(seconds=180)
RESEND_INTERVAL: Final = timedelta(seconds=60)
# (창 길이, 그 창 안에서 이미 수락된 요청이 이만큼 있으면 거절)
REQUEST_WINDOWS: Final = ((timedelta(seconds=3600), 10), (timedelta(seconds=86400), 20))
LOCK_AFTER_FAILURES: Final = 10
LOCK_DURATION: Final = timedelta(seconds=3600)
SESSION_TTL: Final = timedelta(days=30)

# 인증번호 행은 하루 창을 지나면 어떤 규칙에도 쓰이지 않는다.
_OTP_RETENTION: Final = max(window for window, _ in REQUEST_WINDOWS)

# pg_advisory_xact_lock(int4, int4)의 첫 키. 다른 용도의 advisory lock과 겹치지 않게 고정("RETR").
ADVISORY_LOCK_NAMESPACE: Final = 0x52455452
_US: Final = timedelta(microseconds=1)


@dataclass(frozen=True)
class Limited:
    """429. `retry_after`는 모든 제한이 풀릴 때까지 남은 초(올림, 1 이상)."""

    retry_after: int


@dataclass(frozen=True)
class Issued:
    """수락된 인증번호 요청. `code`는 문자로만 보내고 저장·기록하지 않는다."""

    code: str


@dataclass(frozen=True)
class Rejected:
    """400 invalid_code. 어떤 실패인지 구분하지 않는다."""


@dataclass(frozen=True)
class LoggedIn:
    token: str
    expires_at: datetime
    user_id: uuid.UUID
    phone: str  # mask_phone 결과
    is_new_user: bool


@dataclass(frozen=True)
class CurrentUser:
    id: uuid.UUID
    phone: str | None  # mask_phone 결과. 번호 없는 계정(예정: 카카오)은 None


def require_aware(now: datetime) -> datetime:
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be timezone-aware")
    return now


def seconds_until(release: datetime, now: datetime) -> int:
    """`release`까지 남은 시간을 초 단위로 올림. 최소 1 (Retry-After)."""
    remaining_us = (release - now) // _US
    return max(1, -(-remaining_us // 1_000_000))


def advisory_lock_key(phone_hash: str) -> int:
    """`phone_hash`(Tink MAC hex)에서 뽑은 int4. 겹쳐도 줄을 더 세울 뿐 규칙은 틀리지 않는다."""
    tag = bytes.fromhex(phone_hash)[5:9]  # Tink prefix 5바이트 뒤 태그의 앞 4바이트
    return int.from_bytes(tag, "big", signed=True)


async def _lock_phone(session: AsyncSession, phone_hash: str) -> None:
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(ADVISORY_LOCK_NAMESPACE, Integer),
                literal(advisory_lock_key(phone_hash), Integer),
            )
        )
    )


def _active_lock(state: AuthPhoneState | None, now: datetime) -> datetime | None:
    if state is None or state.locked_until is None or now >= state.locked_until:
        return None
    return state.locked_until


async def _latest_otp(session: AsyncSession, phone_hash: str) -> Otp | None:
    return await session.scalar(
        select(Otp).where(Otp.phone_hash == phone_hash).order_by(Otp.id.desc()).limit(1)
    )


async def request_otp(
    session: AsyncSession,
    crypto: PhoneCrypto,
    e164: str,
    now: datetime,
    purpose: str = OTP_PURPOSE_LOGIN,
) -> Issued | Limited:
    """인증번호 요청. 수락하면 새 인증번호 행을 만든다(이전 것은 '가장 최근'이 아니게 되어 무효).

    간격·횟수·잠금은 번호 단위라 목적(`purpose`)과 상관없이 함께 센다.
    """
    require_aware(now)
    phone_hash = crypto.hash(e164)
    await _lock_phone(session, phone_hash)

    releases: list[datetime] = []
    state = await session.get(AuthPhoneState, phone_hash)
    locked_until = _active_lock(state, now)
    if locked_until is not None:
        releases.append(locked_until)

    latest = await _latest_otp(session, phone_hash)
    if latest is not None:
        releases.append(latest.issued_at + RESEND_INTERVAL)

    for window, limit in REQUEST_WINDOWS:
        # 창은 (now - 창, now]. 정확히 창 길이만큼 지난 요청은 세지 않는다.
        times = list(
            (
                await session.scalars(
                    select(Otp.issued_at)
                    .where(
                        Otp.phone_hash == phone_hash,
                        Otp.issued_at > now - window,
                        Otp.issued_at <= now,
                    )
                    .order_by(Otp.issued_at)
                )
            ).all()
        )
        if len(times) >= limit:
            # 창 안의 수가 limit - 1로 줄어드는 시각: 오래된 것부터 len - limit + 1개가 빠질 때.
            releases.append(times[len(times) - limit] + window)

    pending = [r for r in releases if r > now]
    if pending:
        return Limited(seconds_until(max(pending), now))

    code = new_otp_code()
    await session.execute(
        delete(Otp).where(Otp.phone_hash == phone_hash, Otp.issued_at <= now - _OTP_RETENTION)
    )
    session.add(
        Otp(
            phone_hash=phone_hash,
            code_tag=crypto.otp_tag(e164, code),
            issued_at=now,
            purpose=purpose,
        )
    )
    await session.flush()
    return Issued(code)


async def _lock_account_for_phone(session: AsyncSession, phone_hash: str) -> uuid.UUID | None:
    """번호의 계정 행을 `FOR KEY SHARE`로 트랜잭션 끝까지 잠근다. 계정이 없으면 None.

    번호 잠금보다 먼저 부른다(잠금 순서: 계정 행 → 번호 잠금). 삭제가 그 행을 `FOR UPDATE`로 잡고
    있으면 끝날 때까지 기다리고, 그사이 지워졌으면 None이다(READ COMMITTED에서 다시 읽는다).
    """
    return await session.scalar(
        select(User.id)
        .where(User.phone_hash == phone_hash)
        .with_for_update(key_share=True, read=True)
    )


async def _user_for_phone(
    session: AsyncSession,
    crypto: PhoneCrypto,
    e164: str,
    phone_hash: str,
    now: datetime,
    locked: uuid.UUID | None,
) -> tuple[uuid.UUID, bool]:
    """`phone_hash`가 같은 계정, 없으면 새로 만든다. (계정 id, 새로 만들었는지).

    `locked`는 번호 잠금 전에 `_lock_account_for_phone`으로 잠근 계정 id다. 있으면 그대로 쓴다.
    """
    if locked is not None:
        return locked, False
    user_id = uuid.uuid4()
    inserted = await session.scalar(
        pg_insert(User)
        .values(
            id=user_id,
            phone_enc=crypto.encrypt(e164, user_id),
            phone_hash=phone_hash,
            created_at=now,
        )
        .on_conflict_do_nothing(index_elements=[User.phone_hash])
        .returning(User.id)
    )
    if inserted is not None:
        return inserted, True
    # 잠금 전 조회 뒤에 다른 확인이 먼저 만든 경우(또는 번호 잠금 밖의 다른 경로). 이 계정 행의
    # KEY SHARE는 번호 잠금 뒤에 걸리지만, 그 계정을 `FOR UPDATE`로 쥔 삭제가 있으려면 이 확인이
    # 계정이 생긴 뒤 발급된 인증번호로 성공해야 한다(요청 본문은 잠금 전 조회보다 먼저 정해졌다).
    # 그래서 계약의 경합(두 요청 전에 계정이 있음)에서는 이 분기로 오지 않는다.
    winner = await session.scalar(select(User.id).where(User.phone_hash == phone_hash))
    if winner is None:  # pragma: no cover - UNIQUE 충돌 뒤에는 행이 있다
        raise RuntimeError("user row vanished after a phone_hash conflict")
    return winner, False


@dataclass(frozen=True)
class Accepted:
    """맞는 인증번호. 같은 트랜잭션에서 `used_at`을 채웠고 연속 실패 수를 0으로 되돌렸다."""

    phone_hash: str


async def check_code(
    session: AsyncSession,
    crypto: PhoneCrypto,
    e164: str,
    code: str,
    now: datetime,
    purpose: str,
) -> Accepted | Limited | Rejected:
    """번호 잠금 → 가장 최근 인증번호 확인. `code`는 이미 ASCII 숫자 6자리로 검사된 값이다.

    가장 최근 인증번호의 목적이 `purpose`가 아니면 그 인증번호는 없는 것과 같다(틀린 시도 수를
    늘리지 않는다). 실패는 목적과 상관없이 번호의 연속 실패 수에 센다.
    """
    require_aware(now)
    phone_hash = crypto.hash(e164)
    await _lock_phone(session, phone_hash)

    state = await session.get(AuthPhoneState, phone_hash)
    locked_until = _active_lock(state, now)
    if locked_until is not None:
        return Limited(seconds_until(locked_until, now))

    otp = await _latest_otp(session, phone_hash)
    usable = (
        otp is not None
        and otp.purpose == purpose
        and otp.used_at is None
        and otp.wrong_attempts < OTP_MAX_WRONG_ATTEMPTS
        and now - otp.issued_at < OTP_TTL
    )
    matches = otp is not None and crypto.otp_matches(otp.code_tag, e164, code)

    if otp is not None and usable and matches:
        otp.used_at = now
        if state is not None:
            state.consecutive_failures = 0
            state.locked_until = None
        await session.flush()
        return Accepted(phone_hash)

    if otp is not None and usable:
        otp.wrong_attempts += 1
    if state is None:
        state = AuthPhoneState(phone_hash=phone_hash, consecutive_failures=0)
        session.add(state)
    # 잠금이 풀린 뒤라면 연속 실패 수는 잠글 때 0으로 되돌려 두었다. 지난 잠금 시각만 지운다.
    state.locked_until = None
    state.consecutive_failures += 1
    if state.consecutive_failures >= LOCK_AFTER_FAILURES:
        state.locked_until = now + LOCK_DURATION
        state.consecutive_failures = 0
    await session.flush()
    return Rejected()


async def verify_otp(
    session: AsyncSession, crypto: PhoneCrypto, e164: str, code: str, now: datetime
) -> LoggedIn | Limited | Rejected:
    """로그인 인증번호 확인. `code`는 이미 ASCII 숫자 6자리로 검사된 값이다.

    계정 행(`FOR KEY SHARE`) → 번호 잠금(`check_code`) 순서다. 세션 INSERT의 FK 검사는 이미 잡은
    계정 행 잠금이라 기다리지 않는다.
    """
    require_aware(now)
    locked = await _lock_account_for_phone(session, crypto.hash(e164))
    checked = await check_code(session, crypto, e164, code, now, OTP_PURPOSE_LOGIN)
    if not isinstance(checked, Accepted):
        return checked
    user_id, is_new_user = await _user_for_phone(
        session, crypto, e164, checked.phone_hash, now, locked
    )
    token = new_session_token()
    expires_at = now + SESSION_TTL
    session.add(
        AuthSession(
            user_id=user_id,
            token_hash=token_digest(token),
            created_at=now,
            expires_at=expires_at,
        )
    )
    await session.flush()
    return LoggedIn(token, expires_at, user_id, mask_phone(e164), is_new_user)


async def current_user(
    session: AsyncSession, crypto: PhoneCrypto, token: str, now: datetime
) -> CurrentUser | None:
    """토큰의 세션이 있고 만료 전(`now < expires_at`)이면 그 계정. 아니면 None."""
    require_aware(now)
    row = (
        await session.execute(
            select(AuthSession.expires_at, User.id, User.phone_enc)
            .join(User, User.id == AuthSession.user_id)
            .where(AuthSession.token_hash == token_digest(token))
        )
    ).first()
    if row is None or now >= row.expires_at:
        return None
    phone = None if row.phone_enc is None else mask_phone(crypto.decrypt(row.phone_enc, row.id))
    return CurrentUser(row.id, phone)


async def session_user_id(session: AsyncSession, token: str, now: datetime) -> uuid.UUID | None:
    """토큰의 세션이 있고 만료 전(`now < expires_at`)이면 그 계정 id. 번호는 풀지 않는다."""
    require_aware(now)
    row = (
        await session.execute(
            select(AuthSession.user_id, AuthSession.expires_at).where(
                AuthSession.token_hash == token_digest(token)
            )
        )
    ).first()
    if row is None or now >= row.expires_at:
        return None
    user_id: uuid.UUID = row.user_id
    return user_id


async def end_session(session: AsyncSession, token: str, now: datetime) -> bool:
    """로그아웃. 유효한 세션이었으면 True. 만료된 세션 행도 이참에 지운다(응답은 401)."""
    require_aware(now)
    expires_at = await session.scalar(
        delete(AuthSession)
        .where(AuthSession.token_hash == token_digest(token))
        .returning(AuthSession.expires_at)
    )
    return expires_at is not None and now < expires_at
