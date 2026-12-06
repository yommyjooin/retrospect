"""인증 구현 세부: 인증번호·토큰 도우미, Retry-After 올림, advisory lock 키, 인증번호 MAC,
번호 상태 행, 오래된 인증번호 정리, 로그아웃 시 만료 세션 정리, 발송 실패·잘못된 시계 처리.

계약 동작(경계 시각, 제한, 잠금, 동시성, 누출)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.core import clock, locks
from app.db.models import AuthPhoneState, AuthSession, Otp
from app.features.auth import service
from app.features.auth.api import _TOKEN68_BEARER as _BEARER
from app.main import create_app
from app.security.keys import PhoneCrypto, generate_plaintext_keysets, load_phone_crypto
from app.security.tokens import is_otp_format, new_otp_code, new_session_token, token_digest

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
E164 = "+821023456789"
SEC = timedelta(seconds=1)


@pytest.fixture(scope="module")
def crypto() -> PhoneCrypto:
    keys = generate_plaintext_keysets()
    return load_phone_crypto(Settings(database_url="unused", **keys))


# ---------------------------------------------------------------- 도우미


def test_new_otp_code_pads_with_leading_zeros(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.security.tokens.secrets.randbelow", lambda n: 7)
    assert new_otp_code() == "000007"
    monkeypatch.setattr("app.security.tokens.secrets.randbelow", lambda n: n - 1)
    assert new_otp_code() == "999999"


@pytest.mark.parametrize(
    ("value", "ok"),
    [
        ("012345", True),
        ("12345", False),
        ("1234567", False),
        ("\uff11\uff12\uff13\uff14\uff15\uff16", False),  # 전각 숫자
        (123456, False),
    ],
)
def test_is_otp_format(value: object, ok: bool) -> None:
    assert is_otp_format(value) is ok


def test_session_token_and_digest() -> None:
    a, b = new_session_token(), new_session_token()
    assert a != b and len(a) >= 43
    assert token_digest(a) == token_digest(a)
    assert len(token_digest(a)) == 32
    assert token_digest(a) != token_digest(b)


@pytest.mark.parametrize(
    ("delta", "expected"),
    [
        (timedelta(0), 1),
        (-SEC, 1),
        (timedelta(microseconds=1), 1),
        (SEC, 1),
        (SEC + timedelta(microseconds=1), 2),
        (3600 * SEC, 3600),
    ],
)
def test_seconds_until_rounds_up_with_a_minimum_of_one(delta: timedelta, expected: int) -> None:
    assert clock.seconds_until(T0 + delta, T0) == expected


def test_require_aware_rejects_naive_datetimes() -> None:
    with pytest.raises(ValueError):
        clock.require_aware(datetime(2031, 1, 1))  # noqa: DTZ001 - naive가 입력이다
    assert clock.require_aware(T0) is T0


def test_advisory_lock_key_is_a_stable_int4(crypto: PhoneCrypto) -> None:
    h = crypto.hash(E164)
    key = service.advisory_lock_key(h)
    assert key == service.advisory_lock_key(h)
    assert -(2**31) <= key < 2**31
    assert -(2**31) <= locks.RETR < 2**31


@pytest.mark.parametrize(
    ("header", "token"),
    [
        ("Bearer abc", "abc"),
        ("bEaReR   a-b_c.d~e+f/g==", "a-b_c.d~e+f/g=="),
        ("Bearer\tabc", None),
        ("Bearer abc ", None),
        ("Bearer a=b", None),
        ("Bearerabc", None),
    ],
)
def test_bearer_header_grammar(header: str, token: str | None) -> None:
    m = _BEARER.fullmatch(header)
    assert (m.group(1) if m else None) == token


# ---------------------------------------------------------------- 인증번호 MAC


def test_otp_tag_is_bound_to_number_and_code_and_separated_from_phone_hash(
    crypto: PhoneCrypto,
) -> None:
    tag = crypto.otp_tag(E164, "123456")
    assert crypto.otp_matches(tag, E164, "123456")
    assert not crypto.otp_matches(tag, E164, "123457")
    assert not crypto.otp_matches(tag, "+821023456780", "123456")
    assert not crypto.otp_matches(tag[:-1] + bytes([tag[-1] ^ 1]), E164, "123456")
    assert tag.hex() != crypto.hash(E164)
    assert b"123456" not in tag


def test_otp_tag_from_another_keyset_does_not_match(crypto: PhoneCrypto) -> None:
    other = load_phone_crypto(Settings(database_url="unused", **generate_plaintext_keysets()))
    assert not crypto.otp_matches(other.otp_tag(E164, "123456"), E164, "123456")


# ---------------------------------------------------------------- 서비스 + 진짜 DB


async def _count(sm: SM, model: Any) -> int:
    async with sm() as s:
        n: int = await s.scalar(select(func.count()).select_from(model)) or 0
        return n


async def test_failure_for_a_number_without_codes_creates_one_state_row(
    sm: SM, crypto: PhoneCrypto
) -> None:
    for _ in range(3):
        async with sm.begin() as s:
            result = await service.verify_otp(s, crypto, E164, "000000", T0)
        assert isinstance(result, service.Rejected)
    async with sm() as s:
        state = await s.get(AuthPhoneState, crypto.hash(E164))
    assert state is not None and state.consecutive_failures == 3 and state.locked_until is None


async def test_tenth_failure_locks_and_resets_the_counter(sm: SM, crypto: PhoneCrypto) -> None:
    for _ in range(10):
        async with sm.begin() as s:
            await service.verify_otp(s, crypto, E164, "000000", T0)
    async with sm() as s:
        state = await s.get(AuthPhoneState, crypto.hash(E164))
    assert state is not None
    assert state.consecutive_failures == 0
    assert state.locked_until == T0 + service.LOCK_DURATION


async def test_accepted_request_deletes_codes_older_than_the_daily_window(
    sm: SM, crypto: PhoneCrypto
) -> None:
    for when in (T0, T0 + 60 * SEC, T0 + 86400 * SEC + 60 * SEC):
        async with sm.begin() as s:
            assert isinstance(await service.request_otp(s, crypto, E164, when), service.Issued)
    async with sm() as s:
        times = list((await s.scalars(select(Otp.issued_at).order_by(Otp.id))).all())
    # T0 + 86460초 기준으로 T0, T0+60초 모두 86400초 이상 지났다.
    assert times == [T0 + 86460 * SEC]


async def test_logout_of_an_expired_session_is_false_and_removes_the_row(
    sm: SM, crypto: PhoneCrypto
) -> None:
    async with sm.begin() as s:
        issued = await service.request_otp(s, crypto, E164, T0)
    assert isinstance(issued, service.Issued)
    async with sm.begin() as s:
        login = await service.verify_otp(s, crypto, E164, issued.code, T0)
    assert isinstance(login, service.LoggedIn)
    async with sm.begin() as s:
        assert await service.end_session(s, login.token, T0 + service.SESSION_TTL) is False
    assert await _count(sm, AuthSession) == 0


async def test_session_row_stores_only_the_token_digest(sm: SM, crypto: PhoneCrypto) -> None:
    async with sm.begin() as s:
        issued = await service.request_otp(s, crypto, E164, T0)
    assert isinstance(issued, service.Issued)
    async with sm.begin() as s:
        login = await service.verify_otp(s, crypto, E164, issued.code, T0)
    assert isinstance(login, service.LoggedIn)
    async with sm() as s:
        row = (await s.scalars(select(AuthSession))).one()
    assert row.token_hash == token_digest(login.token)
    assert row.expires_at == T0 + service.SESSION_TTL


# ---------------------------------------------------------------- API: 발송 실패, 잘못된 시계


class _FailingSender:
    def __init__(self) -> None:
        self.calls = 0

    async def send(self, to_e164: str, text: str) -> None:
        self.calls += 1
        raise RuntimeError("provider down " + to_e164 + text)


@pytest.fixture
def unit_app_env(unit_db_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    keys = generate_plaintext_keysets()
    monkeypatch.setenv("DATABASE_URL", unit_db_url)
    monkeypatch.setenv("PHONE_AEAD_KEYSET", keys["phone_aead_keyset"])
    monkeypatch.setenv("PHONE_MAC_KEYSET", keys["phone_mac_keyset"])
    monkeypatch.delenv("KMS_KEK_URI", raising=False)


def test_sms_failure_is_503_without_leaking_the_number_or_text(
    unit_app_env: None, sm: SM, caplog: pytest.LogCaptureFixture
) -> None:
    sender = _FailingSender()
    with TestClient(create_app(sms_sender=sender, clock=lambda: T0)) as client:
        r = client.post("/auth/otp/request", json={"phone": "010-2345-6789"})
        # 발송은 커밋 뒤라 그 요청도 수락으로 센다(다시 받기 간격이 걸린다).
        again = client.post("/auth/otp/request", json={"phone": "010-2345-6789"})
    assert r.status_code == 503 and r.json() == {"error": "unavailable"}
    assert again.status_code == 429
    assert sender.calls == 1
    assert "23456789" not in caplog.text and "provider down" not in caplog.text


def test_naive_clock_is_503(unit_app_env: None, sm: SM) -> None:
    naive = datetime(2031, 1, 1)  # noqa: DTZ001 - 계약 위반 시계를 흉내 낸다
    with TestClient(create_app(sms_sender=_FailingSender(), clock=lambda: naive)) as client:
        r = client.post("/auth/otp/request", json={"phone": "010-2345-6789"})
    assert r.status_code == 503
