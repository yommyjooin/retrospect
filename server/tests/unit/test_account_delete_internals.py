"""계정 삭제 구현 세부: 문자 본문, 시즌 정렬, 인증번호 목적(틀린 시도 수·연속 실패 수), 계정 행
잠금, 번호 없는 계정, 지워진 시즌에 답 쓰기, 0007 downgrade 오류 문구.

계약 동작(검사 순서, 경계 시각, 삭제 범위, 동시성, 누출)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.db.models import (
    OTP_PURPOSE_ACCOUNT_DELETE,
    OTP_PURPOSE_LOGIN,
    AuthPhoneState,
    Otp,
    Question,
    Season,
    User,
)
from app.features.accounts import service as account_delete
from app.features.accounts.api import _sms_text as sms_text
from app.features.answers import service as answering
from app.features.auth import service as auth_service
from app.features.auth.service import lock_account
from app.security.keys import PhoneCrypto, generate_plaintext_keysets, load_phone_crypto
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
E164 = "+821023456789"


@pytest.fixture(scope="module")
def crypto() -> PhoneCrypto:
    return load_phone_crypto(Settings(database_url="unused", **generate_plaintext_keysets()))


# ---------------------------------------------------------------- DB 없음


def test_the_delete_sms_has_the_code_and_the_words_account_delete() -> None:
    text_ = sms_text("012345")
    assert "012345" in text_
    assert "계정 삭제" in text_


def test_newest_first_breaks_ties_by_id_string() -> None:
    a = uuid.UUID("00000000-0000-4000-8000-00000000000a")
    b = uuid.UUID("00000000-0000-4000-8000-00000000000b")
    c = uuid.UUID("00000000-0000-4000-8000-00000000000c")
    items = [
        account_delete.SeasonItem(b, "b", T0),
        account_delete.SeasonItem(c, "c", T0 + timedelta(seconds=1)),
        account_delete.SeasonItem(a, "a", T0),
    ]
    assert [s.title for s in account_delete._newest_first(items)] == ["c", "a", "b"]


# ---------------------------------------------------------------- 인증번호 목적


async def _issue(sm: SM, crypto: PhoneCrypto, purpose: str, when: datetime = T0) -> str:
    async with sm.begin() as s:
        issued = await auth_service.request_otp(s, crypto, E164, when, purpose)
    assert isinstance(issued, auth_service.Issued)
    return issued.code


async def test_request_otp_stores_the_purpose(sm: SM, crypto: PhoneCrypto) -> None:
    await _issue(sm, crypto, OTP_PURPOSE_LOGIN)
    await _issue(sm, crypto, OTP_PURPOSE_ACCOUNT_DELETE, T0 + timedelta(seconds=60))
    async with sm() as s:
        purposes = list((await s.scalars(select(Otp.purpose).order_by(Otp.id))).all())
    assert purposes == [OTP_PURPOSE_LOGIN, OTP_PURPOSE_ACCOUNT_DELETE]


async def test_the_default_purpose_is_login(sm: SM, crypto: PhoneCrypto) -> None:
    async with sm.begin() as s:
        assert isinstance(await auth_service.request_otp(s, crypto, E164, T0), auth_service.Issued)
    async with sm() as s:
        assert (await s.scalars(select(Otp.purpose))).one() == OTP_PURPOSE_LOGIN


@pytest.mark.parametrize(
    ("issued_for", "checked_for"),
    [
        (OTP_PURPOSE_ACCOUNT_DELETE, OTP_PURPOSE_LOGIN),
        (OTP_PURPOSE_LOGIN, OTP_PURPOSE_ACCOUNT_DELETE),
    ],
)
async def test_the_right_code_for_another_purpose_counts_a_failure_but_not_a_wrong_attempt(
    sm: SM, crypto: PhoneCrypto, issued_for: str, checked_for: str
) -> None:
    code = await _issue(sm, crypto, issued_for)
    async with sm.begin() as s:
        result = await auth_service.check_code(s, crypto, E164, code, T0, checked_for)
    assert isinstance(result, auth_service.Rejected)
    async with sm() as s:
        otp = (await s.scalars(select(Otp))).one()
        state = await s.get(AuthPhoneState, crypto.hash(E164))
    assert otp.wrong_attempts == 0
    assert otp.used_at is None
    assert state is not None and state.consecutive_failures == 1


async def test_a_wrong_code_for_the_right_purpose_adds_a_wrong_attempt(
    sm: SM, crypto: PhoneCrypto
) -> None:
    code = await _issue(sm, crypto, OTP_PURPOSE_ACCOUNT_DELETE)
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    async with sm.begin() as s:
        result = await auth_service.check_code(
            s, crypto, E164, wrong, T0, OTP_PURPOSE_ACCOUNT_DELETE
        )
    assert isinstance(result, auth_service.Rejected)
    async with sm() as s:
        assert (await s.scalars(select(Otp.wrong_attempts))).one() == 1


async def test_an_accepted_code_is_marked_used_and_resets_failures(
    sm: SM, crypto: PhoneCrypto
) -> None:
    code = await _issue(sm, crypto, OTP_PURPOSE_ACCOUNT_DELETE)
    async with sm.begin() as s:
        await auth_service.check_code(s, crypto, E164, "000000", T0, OTP_PURPOSE_LOGIN)
    async with sm.begin() as s:
        result = await auth_service.check_code(
            s, crypto, E164, code, T0, OTP_PURPOSE_ACCOUNT_DELETE
        )
    assert result == auth_service.Accepted(crypto.hash(E164))
    async with sm() as s:
        otp = (await s.scalars(select(Otp))).one()
        state = await s.get(AuthPhoneState, crypto.hash(E164))
    assert otp.used_at == T0
    assert state is not None and state.consecutive_failures == 0


# ---------------------------------------------------------------- 계정 행 잠금


async def _user(sm: SM, crypto: PhoneCrypto | None = None) -> uuid.UUID:
    uid = uuid.uuid4()
    async with sm.begin() as s:
        if crypto is None:
            s.add(User(id=uid))
        else:
            s.add(User(id=uid, phone_enc=crypto.encrypt(E164, uid), phone_hash=crypto.hash(E164)))
    return uid


async def test_lock_account_is_false_for_a_missing_account(sm: SM) -> None:
    async with sm.begin() as s:
        assert await lock_account(s, uuid.uuid4(), "share") is False
        assert await lock_account(s, uuid.uuid4(), "exclusive") is False


async def test_a_shared_account_lock_makes_the_exclusive_one_wait(sm: SM) -> None:
    uid = await _user(sm)
    async with sm.begin() as holder:
        assert await lock_account(holder, uid, "share")

        async def exclusive() -> bool:
            async with sm.begin() as s:
                return await lock_account(s, uid, "exclusive")

        task = asyncio.create_task(exclusive())
        await asyncio.sleep(0.3)
        assert not task.done(), "FOR UPDATE는 FOR KEY SHARE가 끝날 때까지 기다린다"
        # 공유 잠금끼리는 기다리지 않는다
        async with sm.begin() as other:
            await other.execute(text("SET LOCAL lock_timeout = '1s'"))
            assert await lock_account(other, uid, "share")
    assert await task is True


async def test_a_waiting_shared_lock_sees_the_deleted_account_as_missing(sm: SM) -> None:
    uid = await _user(sm)
    async with sm.begin() as deleter:
        assert await lock_account(deleter, uid, "exclusive")

        async def share() -> bool:
            async with sm.begin() as s:
                return await lock_account(s, uid, "share")

        task = asyncio.create_task(share())
        await asyncio.sleep(0.3)
        assert not task.done()
        await deleter.execute(delete(User).where(User.id == uid))
    assert await task is False


# ---------------------------------------------------------------- 번호 없는 계정


async def test_an_account_without_a_phone_cannot_request_or_use_a_delete_code(
    sm: SM, crypto: PhoneCrypto
) -> None:
    uid = await _user(sm)
    async with sm.begin() as s:
        assert isinstance(
            await account_delete.request_delete_otp(s, crypto, uid, T0), account_delete.NoPhone
        )
        assert isinstance(
            await account_delete.delete_account(s, crypto, uid, "123456", T0),
            account_delete.NoPhone,
        )
    async with sm() as s:
        assert await s.get(User, uid) is not None


async def test_the_delete_code_goes_to_the_decrypted_account_number(
    sm: SM, crypto: PhoneCrypto
) -> None:
    uid = await _user(sm, crypto)
    async with sm.begin() as s:
        issued = await account_delete.request_delete_otp(s, crypto, uid, T0)
    assert isinstance(issued, account_delete.DeleteCodeIssued)
    assert issued.e164 == E164
    async with sm() as s:
        otp = (await s.scalars(select(Otp))).one()
    assert otp.purpose == OTP_PURPOSE_ACCOUNT_DELETE
    assert crypto.otp_matches(otp.code_tag, E164, issued.code)


# ---------------------------------------------------------------- 지워진 시즌에 답 쓰기


async def test_answering_a_season_deleted_after_it_was_found_is_not_found(sm: SM) -> None:
    owner = await _user(sm)
    writer = uuid.uuid4()
    async with sm.begin() as s:
        s.add(User(id=writer, nickname="쓰는이", nickname_key="쓰는이", **icon_values()))
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        q = Question(season_id=season.id, text="q", position=1)
        s.add(q)
        await s.flush()
        qid = q.id
    async with sm.begin() as s:
        await s.execute(delete(Season).where(Season.id == season.id))
    async with sm.begin() as s:
        refused = await answering.create_answer(
            s, season, writer, {"question_id": str(qid), "body": "답"}, T0 - timedelta(days=1)
        )
    assert refused == answering.Refused("not_found")


# ---------------------------------------------------------------- 0007 downgrade 오류 문구


def test_downgrade_error_names_only_the_count() -> None:
    import importlib.util
    from pathlib import Path

    path = Path(__file__).resolve().parents[2] / "migrations/versions/0007_account_delete.py"
    spec = importlib.util.spec_from_file_location("m0007", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.revision == "0007" and module.down_revision == "0006"

    class _Bind:
        def scalar(self, _stmt: object) -> int:
            return 2

    class _Op:
        def get_bind(self) -> _Bind:
            return _Bind()

    module.op = _Op()  # type: ignore[attr-defined]
    with pytest.raises(RuntimeError) as info:
        module.downgrade()
    assert str(info.value).startswith("2 season(s) have no owner")
