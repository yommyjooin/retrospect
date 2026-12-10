"""카카오 로그인(#30) 구현 세부: state 쿠키 글자와 판정, 인가 코드 형식, `KAKAO_*` 값 검사,
카카오 실패 응답 매핑, 찾기·만들기 경합 분기, 삭제의 해시 비교, 0013 오류 문구.

계약 동작(검사 순서, 쿠키 속성, 쿼리 수, 동시성, 누출)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import Request, Response
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.db.models import AuthSession, User
from app.features.accounts import service as accounts
from app.features.auth import service as auth_service
from app.features.auth.api import _kakao_code, call_kakao_login
from app.features.auth.kakao_state import (
    KAKAO_PURPOSE_ACCOUNT_DELETE,
    KAKAO_PURPOSE_LOGIN,
    clear_kakao_state_cookie,
    kakao_state_ok,
    new_kakao_state,
    set_kakao_state_cookie,
)
from app.kakao import KakaoCodeRejected, KakaoError, KakaoLogin
from app.main import _kakao_value_ok
from app.security.keys import PhoneCrypto, generate_plaintext_keysets, load_phone_crypto

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
COOKIE = "__Host-kakao_state"


@pytest.fixture(scope="module")
def crypto() -> PhoneCrypto:
    return load_phone_crypto(Settings(database_url="unused", **generate_plaintext_keysets()))


def _request(*cookie_lines: str) -> Request:
    headers = [(b"cookie", line.encode("latin-1")) for line in cookie_lines]
    return Request({"type": "http", "method": "POST", "path": "/", "headers": headers})


# ---------------------------------------------------------------- state 쿠키


def test_state_cookie_headers_are_written_exactly_as_decided() -> None:
    issued = Response()
    set_kakao_state_cookie(issued, "St4te_-x", KAKAO_PURPOSE_ACCOUNT_DELETE)
    cleared = Response()
    clear_kakao_state_cookie(cleared)
    assert issued.headers.getlist("set-cookie") == [
        f"{COOKIE}=d.St4te_-x; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Strict"
    ]
    assert cleared.headers.getlist("set-cookie") == [
        f"{COOKIE}=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict"
    ]


def test_a_new_state_is_43_url_safe_chars_without_a_dot() -> None:
    states = {new_kakao_state() for _ in range(50)}
    assert len(states) == 50
    for state in states:
        assert len(state) == 43 and "." not in state
        assert set(state) <= set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")


def test_the_cookie_value_splits_at_the_first_equals_and_the_first_dot() -> None:
    # 우리 state에는 `=`·`.`이 없지만, 나누는 자리는 첫 글자로 정해 둔다.
    assert kakao_state_ok(_request(f"{COOKIE}=l.a=b"), "a=b", KAKAO_PURPOSE_LOGIN)
    assert kakao_state_ok(_request(f"{COOKIE}=l.a.b"), "a.b", KAKAO_PURPOSE_LOGIN)
    assert kakao_state_ok(_request(f" \t{COOKIE}=l.SX \t"), "SX", KAKAO_PURPOSE_LOGIN)


def test_an_empty_issued_state_never_matches_an_empty_body_state() -> None:
    assert not kakao_state_ok(_request(f"{COOKIE}=l."), "", KAKAO_PURPOSE_LOGIN)


def test_a_state_matches_only_its_own_cookie_and_purpose() -> None:
    state = new_kakao_state()
    login = _request(f"{COOKIE}=l.{state}")
    assert kakao_state_ok(login, state, KAKAO_PURPOSE_LOGIN)
    assert not kakao_state_ok(login, state, KAKAO_PURPOSE_ACCOUNT_DELETE)
    assert not kakao_state_ok(login, state, "other")
    assert not kakao_state_ok(login, state + "x", KAKAO_PURPOSE_LOGIN)
    assert not kakao_state_ok(login, state[:-1], KAKAO_PURPOSE_LOGIN)
    deleting = _request(f"a=b; {COOKIE}=d.{state}; c=d")
    assert kakao_state_ok(deleting, state, KAKAO_PURPOSE_ACCOUNT_DELETE)


@pytest.mark.parametrize(
    "cookies",
    [
        (),
        ("other=l.S",),
        (f"{COOKIE}=",),
        (f"{COOKIE}=l.S; {COOKIE}=l.S",),  # 같은 이름이 둘
        (f"{COOKIE}=l.S", f"{COOKIE}=l.S"),  # 헤더 두 줄에 하나씩
        (f"{COOKIE}=lS",),  # 점 없음
        (f"{COOKIE}=l.",),  # state 없음
        (f"x{COOKIE}=l.S",),
        (f"X{COOKIE}=l.S",),  # 이름 앞뒤에서 지우는 것은 공백과 탭뿐
        (f"\x0c{COOKIE}=l.S",),
        (f"{COOKIE.lower()}=l.S",),
    ],
)
def test_a_missing_doubled_or_malformed_cookie_never_matches(cookies: tuple[str, ...]) -> None:
    assert not kakao_state_ok(_request(*cookies), "S", KAKAO_PURPOSE_LOGIN)


@pytest.mark.parametrize("state", [None, 7, ["S"], "", "\uff33", "S\ud800", "S "])
def test_a_body_state_that_is_not_the_same_ascii_string_never_matches(state: Any) -> None:
    assert not kakao_state_ok(_request(f"{COOKIE}=l.S"), state, KAKAO_PURPOSE_LOGIN)


# ---------------------------------------------------------------- 인가 코드 형식과 실패 매핑


@pytest.mark.parametrize(
    ("raw", "ok"),
    [
        ("a", True),
        ("!" + "~" * 511, True),
        ("a" * 513, False),
        ("", False),
        ("a b", False),
        ("a\x7f", False),
        ("코드", False),
        ("a\n", False),
        (b"abc", False),
        (None, False),
    ],
)
def test_the_kakao_code_format_is_1_to_512_printable_ascii(raw: object, ok: bool) -> None:
    assert (_kakao_code(raw) is not None) is ok


class _Kakao:
    def __init__(self, outcome: KakaoLogin | BaseException) -> None:
        self.outcome = outcome
        self.codes: list[str] = []

    def authorize_url(self, state: str) -> str:
        return state

    async def login(self, code: str) -> KakaoLogin:
        self.codes.append(code)
        if isinstance(self.outcome, BaseException):
            raise self.outcome
        return self.outcome

    async def unlink(self, access_token: str) -> None:
        return None


async def test_call_kakao_login_maps_each_outcome(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger="app")
    ok = KakaoLogin(user_id=5, access_token="t")
    assert await call_kakao_login(_Kakao(ok), "c") is ok

    bad_format = _Kakao(ok)
    refused = await call_kakao_login(bad_format, "")
    assert isinstance(refused, Response) and refused.status_code == 400
    assert bad_format.codes == []

    rejected = await call_kakao_login(_Kakao(KakaoCodeRejected()), "c")
    assert isinstance(rejected, Response) and rejected.status_code == 400
    assert caplog.records == []

    failed = await call_kakao_login(_Kakao(KakaoError("timeout")), "c")
    assert isinstance(failed, Response) and failed.status_code == 503
    other = await call_kakao_login(_Kakao(ValueError("secret-detail")), "c")
    assert isinstance(other, Response) and other.status_code == 503
    assert [r.getMessage() for r in caplog.records] == [
        "kakao login failed (KakaoError, timeout)",
        "kakao login failed (ValueError)",
    ]


def test_kakao_login_hides_its_values_in_str_and_repr() -> None:
    login = KakaoLogin(user_id=123456789, access_token="tok-value")
    assert str(login) == "KakaoLogin(...)" and repr(login) == "KakaoLogin()"


# ---------------------------------------------------------------- KAKAO_* 값 검사


@pytest.mark.parametrize(
    ("index", "value", "ok"),
    [
        (0, "Key123", True),
        (0, "key-1", False),
        (1, " sec \t", True),
        (1, "s" * 129, False),
        (2, "http://localhost:5173/auth/kakao", True),
        (2, "https://retro.dogu.im/k", True),
        (2, "https://retro.dogu.im", False),
        (2, "https://retro.dogu.im/k?x", False),
        (2, "https://retro.dogu.im/k#x", False),
        (2, "https://Retro.dogu.im/k", False),
        (2, "http://retro.dogu.im/k", False),
        (2, "https://retro.dogu.im:123456/k", False),
    ],
)
def test_each_kakao_env_value_is_checked_by_the_kakao_api_rules(
    index: int, value: str, ok: bool
) -> None:
    assert _kakao_value_ok(index, value) is ok


# ---------------------------------------------------------------- 찾기·만들기 (DB)


async def _sessions(sm: SM, user_id: uuid.UUID) -> int:
    async with sm() as s:
        rows = await s.scalars(select(AuthSession.id).where(AuthSession.user_id == user_id))
        return len(list(rows.all()))


async def test_login_with_kakao_creates_once_then_finds(sm: SM, crypto: PhoneCrypto) -> None:
    h = crypto.kakao_hash(4_000_000_001)
    async with sm.begin() as s:
        first = await auth_service.login_with_kakao(s, h, T0)
    async with sm.begin() as s:
        again = await auth_service.login_with_kakao(s, h, T0)
    assert first.is_new_user and not again.is_new_user
    assert first.user_id == again.user_id
    assert (first.phone, first.login_method) == (None, "kakao")
    assert first.token != again.token
    assert await _sessions(sm, first.user_id) == 2
    async with sm() as s:
        row = (
            await s.execute(
                select(User.kakao_hash, User.phone_hash, User.phone_enc, User.nickname).where(
                    User.id == first.user_id
                )
            )
        ).one()
    assert tuple(row) == (h, None, None, None)


async def test_a_conflicting_insert_finds_the_account_made_by_the_other_request(
    sm: SM, crypto: PhoneCrypto
) -> None:
    """찾기에서 없었는데 만들기가 충돌하는 분기(4문장): 다른 요청이 만든 행이 아직 커밋 전이면
    찾기는 못 보고, `ON CONFLICT`가 그 커밋을 기다린 뒤 아무것도 하지 않는다. 그다음 다시 찾는다."""
    h = crypto.kakao_hash(4_000_000_002)
    async with sm.begin() as fast:
        made = await auth_service.login_with_kakao(fast, h, T0)

        async def slow() -> auth_service.LoggedIn:
            async with sm.begin() as s:
                return await auth_service.login_with_kakao(s, h, T0)

        task = asyncio.create_task(slow())
        await asyncio.sleep(0.5)
        assert not task.done(), "만들기는 커밋 전인 같은 kakao_hash를 기다린다"
    result = await task
    assert made.is_new_user and not result.is_new_user
    assert result.user_id == made.user_id


async def test_a_new_kakao_account_is_created_at_the_injected_now(
    sm: SM, crypto: PhoneCrypto
) -> None:
    async with sm.begin() as s:
        made = await auth_service.login_with_kakao(s, crypto.kakao_hash(4_000_000_007), T0)
    async with sm() as s:
        assert await s.scalar(select(User.created_at).where(User.id == made.user_id)) == T0


async def test_finding_takes_key_share_so_a_no_key_update_does_not_block_it(
    sm: SM, crypto: PhoneCrypto
) -> None:
    """`FOR KEY SHARE`: 닉네임 바꾸기 같은 키가 아닌 열 UPDATE(FOR NO KEY UPDATE)와 겹쳐도
    기다리지 않고, 계정 삭제(FOR UPDATE)만 기다린다."""
    h = crypto.kakao_hash(4_000_000_008)
    async with sm.begin() as s:
        made = await auth_service.login_with_kakao(s, h, T0)
    async with sm.begin() as holder:
        await holder.execute(
            text("SELECT id FROM users WHERE id = :u FOR NO KEY UPDATE"), {"u": made.user_id}
        )
        async with sm.begin() as finder:
            await finder.execute(text("SET LOCAL lock_timeout = '300ms'"))
            assert await auth_service._find_kakao_account(finder, h) == made.user_id
    async with sm.begin() as holder:
        await holder.execute(
            text("SELECT id FROM users WHERE id = :u FOR UPDATE"), {"u": made.user_id}
        )
        async with sm.begin() as finder:
            await finder.execute(text("SET LOCAL lock_timeout = '300ms'"))
            with pytest.raises(DBAPIError):
                await auth_service._find_kakao_account(finder, h)


async def test_current_user_reports_the_login_method(sm: SM, crypto: PhoneCrypto) -> None:
    async with sm.begin() as s:
        kakao = await auth_service.login_with_kakao(s, crypto.kakao_hash(4_000_000_003), T0)
    async with sm() as s:
        me = await auth_service.current_user(s, crypto, kakao.token, T0)
    assert me is not None and (me.phone, me.login_method) == (None, "kakao")


# ---------------------------------------------------------------- 카카오 계정 삭제 (DB)


async def test_kakao_account_exists_tells_kakao_phone_and_gone(sm: SM, crypto: PhoneCrypto) -> None:
    phone_user = uuid.uuid4()
    async with sm.begin() as s:
        kakao = await auth_service.login_with_kakao(s, crypto.kakao_hash(4_000_000_004), T0)
        s.add(User(id=phone_user, phone_hash="p" * 74, created_at=T0))
    async with sm() as s:
        assert await accounts.kakao_account_exists(s, kakao.user_id) is True
        assert await accounts.kakao_account_exists(s, phone_user) is False
        assert await accounts.kakao_account_exists(s, uuid.uuid4()) is None


async def test_delete_kakao_account_refuses_another_member_and_a_phone_account(
    sm: SM, crypto: PhoneCrypto
) -> None:
    phone_user = uuid.uuid4()
    async with sm.begin() as s:
        kakao = await auth_service.login_with_kakao(s, crypto.kakao_hash(4_000_000_005), T0)
        s.add(User(id=phone_user, phone_hash="q" * 74, created_at=T0))
    async with sm.begin() as s:
        other = await accounts.delete_kakao_account(s, crypto, kakao.user_id, 4_000_000_006)
        # 저장 값이 없으면(번호 계정) 비교 없이 불일치(db-reviewer 3a ③).
        phone = await accounts.delete_kakao_account(s, crypto, phone_user, 4_000_000_005)
    assert isinstance(other, accounts.KakaoMismatch)
    assert isinstance(phone, accounts.KakaoMismatch)
    async with sm.begin() as s:
        done = await accounts.delete_kakao_account(s, crypto, kakao.user_id, 4_000_000_005)
    assert isinstance(done, accounts.Deleted)
    async with sm() as s:
        assert await s.get(User, kakao.user_id) is None
        assert await s.get(User, phone_user) is not None
    assert await _sessions(sm, kakao.user_id) == 0


async def test_the_login_method_of_an_account_is_judged_by_kakao_hash_only(
    sm: SM, crypto: PhoneCrypto
) -> None:
    """db-reviewer 3a ①: `phone_enc`가 있어도 `kakao_hash`가 있으면 카카오 계정이다(직접 쓴 행)."""
    uid = uuid.uuid4()
    async with sm.begin() as s:
        s.add(
            User(
                id=uid,
                phone_enc=crypto.encrypt("+821023456789", uid),
                kakao_hash="k" * 74,
                created_at=T0,
            )
        )
    async with sm() as s:
        assert isinstance(
            await accounts.account_phone_for_delete(s, crypto, uid), accounts.WrongLoginMethod
        )
        assert isinstance(
            await accounts.request_delete_otp(s, crypto, uid, T0), accounts.WrongLoginMethod
        )


@pytest.mark.parametrize("value", [0, 2**63, True, "1", 1.0])
def test_kakao_hash_refuses_ids_outside_the_range_with_a_fixed_message(
    crypto: PhoneCrypto, value: Any
) -> None:
    with pytest.raises(ValueError) as info:
        crypto.kakao_hash(value)
    assert str(info.value) == "kakao user id out of range"
