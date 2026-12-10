"""로그인 확인의 잠금 순서(#39): 계정 행 `FOR KEY SHARE` → 번호 잠금("RETR") → 데이터 행.

계정 삭제는 계정 행 `FOR UPDATE` → 번호 잠금 순서다. 로그인 확인이 번호 잠금을 먼저 잡으면 같은
번호의 두 요청이 교착한다. 여기서는 문장 순서·쿼리 수와, 삭제가 계정 행을 쥔 동안 확인이 번호 잠금을
잡지 않고 기다리는지를 결정적으로 본다. 계약 동작(경합 결과, 503 없음)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import asyncio
import re
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import event, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import Settings
from app.db.models import (
    OTP_PURPOSE_ACCOUNT_DELETE,
    OTP_PURPOSE_LOGIN,
    AuthPhoneState,
    AuthSession,
    User,
)
from app.features.accounts import service as account_delete
from app.features.auth import service
from app.features.auth.service import lock_account
from app.security.keys import PhoneCrypto, generate_plaintext_keysets, load_phone_crypto

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
E164 = "+821023456789"
SEC = timedelta(seconds=1)
# 기다리는 쪽이 정말 막혔는지 볼 시간
WAIT = 0.3


@pytest.fixture(scope="module")
def crypto() -> PhoneCrypto:
    return load_phone_crypto(Settings(database_url="unused", **generate_plaintext_keysets()))


@pytest.fixture
def statements(unit_engine: AsyncEngine) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", record)
    yield seen
    event.remove(unit_engine.sync_engine, "before_cursor_execute", record)


def _kind(statement: str) -> str:
    """문장을 짧은 이름으로. 비교를 읽기 쉽게 하려는 것이다."""
    s = " ".join(statement.split())
    if "pg_advisory_xact_lock" in s:
        return "lock phone"
    if s.startswith("SELECT users.id") and "FOR KEY SHARE" in s:
        return "lock account"
    if s.startswith("SELECT"):
        table = re.search(r"\bFROM (\w+)", s)
        assert table, s
        return f"select {table.group(1)}"
    write = re.match(r"(INSERT INTO|UPDATE|DELETE FROM) (\w+)", s)
    assert write, s
    verb = {"INSERT INTO": "insert", "UPDATE": "update", "DELETE FROM": "delete"}[write.group(1)]
    return f"{verb} {write.group(2)}"


async def _account(sm: SM, crypto: PhoneCrypto) -> uuid.UUID:
    uid = uuid.uuid4()
    async with sm.begin() as s:
        s.add(User(id=uid, phone_enc=crypto.encrypt(E164, uid), phone_hash=crypto.hash(E164)))
    return uid


async def _issue(sm: SM, crypto: PhoneCrypto, purpose: str, when: datetime) -> str:
    async with sm.begin() as s:
        issued = await service.request_otp(s, crypto, E164, when, purpose)
    assert isinstance(issued, service.Issued)
    return issued.code


async def _verify(sm: SM, crypto: PhoneCrypto, code: str, when: datetime) -> Any:
    async with sm.begin() as s:
        return await service.verify_otp(s, crypto, E164, code, when)


async def _failures(sm: SM, crypto: PhoneCrypto) -> int | None:
    async with sm() as s:
        state = await s.get(AuthPhoneState, crypto.hash(E164))
    return None if state is None else state.consecutive_failures


# ---------------------------------------------------------------- (a) 문장 순서와 쿼리 수


async def test_verify_for_an_existing_account_locks_the_account_before_the_phone(
    sm: SM, crypto: PhoneCrypto, statements: list[str]
) -> None:
    uid = await _account(sm, crypto)
    code = await _issue(sm, crypto, OTP_PURPOSE_LOGIN, T0)
    statements.clear()
    result = await _verify(sm, crypto, code, T0 + SEC)
    assert isinstance(result, service.LoggedIn)
    assert result.user_id == uid and result.is_new_user is False
    # 계정 행을 다시 찾지 않는다(쿼리 수는 #39 전과 같은 6).
    assert [_kind(s) for s in statements] == [
        "lock account",
        "lock phone",
        "select auth_phone_states",
        "select otps",
        "update otps",
        "insert auth_sessions",
    ]


async def test_verify_for_a_new_phone_inserts_the_account_without_a_second_lookup(
    sm: SM, crypto: PhoneCrypto, statements: list[str]
) -> None:
    code = await _issue(sm, crypto, OTP_PURPOSE_LOGIN, T0)
    statements.clear()
    result = await _verify(sm, crypto, code, T0 + SEC)
    assert isinstance(result, service.LoggedIn)
    assert result.is_new_user is True
    assert [_kind(s) for s in statements] == [
        "lock account",
        "lock phone",
        "select auth_phone_states",
        "select otps",
        "update otps",
        "insert users",
        "insert auth_sessions",
    ]


async def test_a_rejected_verify_also_locks_the_account_first(
    sm: SM, crypto: PhoneCrypto, statements: list[str]
) -> None:
    await _account(sm, crypto)
    code = await _issue(sm, crypto, OTP_PURPOSE_LOGIN, T0)
    statements.clear()
    wrong = "000000" if code != "000000" else "111111"
    assert isinstance(await _verify(sm, crypto, wrong, T0 + SEC), service.Rejected)
    kinds = [_kind(s) for s in statements]
    assert kinds[:2] == ["lock account", "lock phone"]
    assert "insert auth_sessions" not in kinds


# ---------------------------------------------------------------- (b) 삭제가 계정 행을 쥔 동안


async def test_verify_waits_on_the_account_row_without_taking_the_phone_lock(
    sm: SM, crypto: PhoneCrypto
) -> None:
    """A 경로: 삭제용 → 로그인용 순서로 받았다. 삭제(무효 code)가 계정 행을 쥐고 있는 동안 확인은
    번호 잠금을 잡지 않고 기다린다. 삭제는 번호 잠금을 바로 얻어 `Rejected`(실패 +1)로 커밋하고,
    그 뒤 확인이 성공해 실패 수를 0으로 되돌린다."""
    uid = await _account(sm, crypto)
    delete_code = await _issue(sm, crypto, OTP_PURPOSE_ACCOUNT_DELETE, T0)
    login_code = await _issue(sm, crypto, OTP_PURPOSE_LOGIN, T0 + 60 * SEC)
    now = T0 + 61 * SEC

    async with sm.begin() as deleter:
        assert await lock_account(deleter, uid, "exclusive")
        task = asyncio.create_task(_verify(sm, crypto, login_code, now))
        await asyncio.sleep(WAIT)
        assert not task.done(), "확인은 삭제가 쥔 계정 행을 기다린다"

        # 확인이 번호 잠금을 쥐고 있었다면 여기서 lock_timeout 오류가 난다(교착 감지 대신).
        await deleter.execute(text("SET LOCAL lock_timeout = '1s'"))
        e164 = await account_delete.account_phone_for_delete(deleter, crypto, uid)
        assert isinstance(e164, str)
        rejected = await account_delete.delete_account(deleter, crypto, uid, e164, delete_code, now)
        assert isinstance(rejected, service.Rejected)
        assert not task.done()

    result = await task
    assert isinstance(result, service.LoggedIn)
    assert result.user_id == uid and result.is_new_user is False
    assert await _failures(sm, crypto) == 0
    async with sm() as s:
        assert await s.scalar(select(AuthSession.user_id)) == uid


# ---------------------------------------------------------------- (c) 기다리는 동안 계정이 지워짐


async def test_verify_after_a_committed_delete_is_a_counted_failure_on_a_new_phone(
    sm: SM, crypto: PhoneCrypto
) -> None:
    """B 경로: 로그인용 → 삭제용 순서로 받았다. 삭제(맞는 code)가 커밋되면 기다리던 확인은 계정이
    없는 번호의 새 시도다: `Rejected`, 연속 실패 수 1, 계정·세션 없음(a8206f6)."""
    uid = await _account(sm, crypto)
    login_code = await _issue(sm, crypto, OTP_PURPOSE_LOGIN, T0)
    delete_code = await _issue(sm, crypto, OTP_PURPOSE_ACCOUNT_DELETE, T0 + 60 * SEC)
    now = T0 + 61 * SEC

    async with sm.begin() as deleter:
        assert await lock_account(deleter, uid, "exclusive")
        task = asyncio.create_task(_verify(sm, crypto, login_code, now))
        await asyncio.sleep(WAIT)
        assert not task.done()
        await deleter.execute(text("SET LOCAL lock_timeout = '1s'"))
        e164 = await account_delete.account_phone_for_delete(deleter, crypto, uid)
        assert isinstance(e164, str)
        deleted = await account_delete.delete_account(deleter, crypto, uid, e164, delete_code, now)
        assert isinstance(deleted, account_delete.Deleted)

    assert isinstance(await task, service.Rejected)
    assert await _failures(sm, crypto) == 1
    async with sm() as s:
        assert await s.scalar(select(User.id)) is None
        assert await s.scalar(select(AuthSession.id)) is None
