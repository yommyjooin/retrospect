"""계약: `docs/architecture/contracts/auth.md` — `POST /auth/otp/verify` (로그인·계정 생성).

features.json `auth-otp`, `auth-otp-limits`. 시간은 가짜 시계로만 움직인다.
"""

from __future__ import annotations

import re
import uuid
from collections import Counter
from collections.abc import Callable
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from app.config import Settings
from app.security.keys import load_phone_crypto
from app.security.phone import mask_phone, normalize_phone

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    Auth,
    AuthFactory,
    Factory,
    FakeClock,
    RecordingSender,
    dashed,
    e164,
    intl,
    new_phone,
    run_concurrently,
    wrong_code,
)

SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)
INVALID_CODE = {"error": "invalid_code"}
INVALID_PHONE = {"error": "invalid_phone"}
URL_SAFE = re.compile(r"[A-Za-z0-9_\-.~]+")


def assert_invalid_code(r: httpx.Response) -> None:
    assert r.status_code == 400, r.text
    assert r.json() == INVALID_CODE


def _masked(name: str, value: str) -> str:
    """`X-Request-Id`는 응답마다 새로 만드는 무작위 값이라 비교에서 값만 가린다(#80)."""
    return "<request-id>" if name.lower() == "x-request-id" else value


def comparable(r: httpx.Response) -> tuple[int, bytes, list[tuple[str, str]]]:
    """응답을 구분할 수 있는 모든 것: 상태, 본문 바이트, 헤더(시각이 들어가는 date 제외)."""
    headers = sorted(
        (k.lower(), _masked(k, v)) for k, v in r.headers.items() if k.lower() != "date"
    )
    return r.status_code, r.content, headers


async def users(engine: Any) -> list[Any]:
    async with engine.connect() as conn:
        return list((await conn.execute(text("SELECT id, phone_enc, phone_hash FROM users"))).all())


# ---------------------------------------------------------------- 성공


def test_verify_with_the_correct_code_returns_token_expiry_masked_user_and_new_user_flag(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    clock.advance(10 * SEC)
    issued_at = clock.now
    r = auth.verify(phone, code)
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"token", "expires_at", "user", "is_new_user"}
    assert set(body["user"]) == {"id", "phone", "login_method"}  # #30 계정 모양
    assert body["user"]["login_method"] == "phone"
    assert isinstance(body["token"], str) and body["token"]
    assert str(uuid.UUID(body["user"]["id"])) == body["user"]["id"].lower()
    assert body["user"]["phone"] == mask_phone(e164(phone))
    assert body["is_new_user"] is True
    expires_at = datetime.fromisoformat(body["expires_at"])
    assert expires_at.utcoffset() is not None, "expires_at에는 UTC 오프셋이 있어야 한다"
    assert expires_at == issued_at + timedelta(days=30)


async def test_first_verify_creates_one_account_with_encrypted_phone_and_phone_hash(
    auth: Auth, auth_db: Any
) -> None:
    phone = new_phone()
    body = auth.login(phone)
    rows = await users(auth_db)
    assert len(rows) == 1
    user_id, phone_enc, phone_hash = rows[0]
    assert str(user_id) == body["user"]["id"]
    crypto = load_phone_crypto(Settings())
    assert phone_hash == crypto.hash(e164(phone))
    assert crypto.decrypt(bytes(phone_enc), user_id) == e164(phone)


async def test_logging_in_again_with_the_same_number_returns_the_same_account_not_new(
    auth: Auth, clock: FakeClock, auth_db: Any
) -> None:
    phone = new_phone()
    first = auth.login(dashed(phone))
    clock.advance(60 * SEC)
    second = auth.login(intl(phone))
    assert second["user"]["id"] == first["user"]["id"]
    assert second["is_new_user"] is False
    assert second["user"]["phone"] == mask_phone(e164(phone))
    assert len(await users(auth_db)) == 1


async def test_different_numbers_get_different_accounts(auth: Auth, auth_db: Any) -> None:
    a = auth.login(new_phone())
    b = auth.login(new_phone())
    assert a["user"]["id"] != b["user"]["id"]
    assert a["is_new_user"] is True and b["is_new_user"] is True
    assert len(await users(auth_db)) == 2


async def test_verify_uses_the_existing_account_whose_phone_hash_matches(
    auth: Auth, make: Factory, auth_db: Any
) -> None:
    phone = new_phone()
    crypto = load_phone_crypto(Settings())
    uid = uuid.uuid4()
    await make.user(
        id=uid, phone_enc=crypto.encrypt(e164(phone), uid), phone_hash=crypto.hash(e164(phone))
    )
    body = auth.login(phone)
    assert body["user"]["id"] == str(uid)
    assert body["is_new_user"] is False
    assert len(await users(auth_db)) == 1


def _is_mobile(raw: str) -> bool:
    try:
        normalize_phone(raw)
    except ValueError:
        return False
    return True


def test_any_accepted_input_formats_of_one_number_reach_one_account(
    auth: Auth, clock: FakeClock
) -> None:
    formats: list[Callable[[str], str]] = [str, dashed, intl, e164]
    accounts: dict[str, str] = {}  # 번호 -> 계정 id. hypothesis가 같은 예시를 다시 돌려도 성립한다.

    @given(
        subscriber=st.integers(min_value=20_000_000, max_value=99_999_999).filter(
            lambda n: _is_mobile(f"010{n}")
        ),
        first=st.sampled_from(range(4)),
        second=st.sampled_from(range(4)),
    )
    @settings(max_examples=25, deadline=None, suppress_health_check=[HealthCheck.too_slow])
    def check(subscriber: int, first: int, second: int) -> None:
        national = f"010{subscriber}"
        clock.advance(86400 * SEC)  # 같은 번호가 다시 나와도 횟수 제한에 걸리지 않게
        a = auth.login(formats[first](national))
        clock.advance(60 * SEC)
        b = auth.login(formats[second](national))
        assert a["is_new_user"] is (national not in accounts)
        assert b["is_new_user"] is False
        assert a["user"]["id"] == b["user"]["id"] == accounts.setdefault(national, a["user"]["id"])
        assert a["user"]["phone"] == b["user"]["phone"] == mask_phone(e164(national))

    check()


def test_session_token_is_url_safe_with_at_least_256_bits_and_differs_every_login(
    auth: Auth, clock: FakeClock
) -> None:
    tokens = []
    phone = new_phone()
    for _ in range(5):
        tokens.append(auth.login(phone)["token"])
        clock.advance(60 * SEC)
    for _ in range(15):
        tokens.append(auth.login(new_phone())["token"])
    for token in tokens:
        assert URL_SAFE.fullmatch(token), token
        # 256비트를 URL-safe 문자(최대 66종, 문자당 log2(66) < 6.05비트)로 담으려면 43자 이상이다.
        assert len(token) >= 43, len(token)
    assert len(set(tokens)) == len(tokens)


def test_verify_accepts_a_different_input_format_than_the_request(auth: Auth) -> None:
    phone = new_phone()
    code = auth.issue(dashed(phone))
    assert auth.verify(intl(phone), code).status_code == 200


# ---------------------------------------------------------------- 한 번만 사용, 만료


def test_a_code_works_only_once(auth: Auth) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    assert auth.verify(phone, code).status_code == 200
    assert_invalid_code(auth.verify(phone, code))


@pytest.mark.parametrize("elapsed", [0 * SEC, US, 179 * SEC, 180 * SEC - US], ids=str)
def test_code_is_valid_less_than_180_seconds_after_issue(
    auth: Auth, clock: FakeClock, elapsed: timedelta
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    clock.advance(elapsed)
    assert auth.verify(phone, code).status_code == 200


@pytest.mark.parametrize("elapsed", [180 * SEC, 180 * SEC + US, 181 * SEC, 3000 * SEC], ids=str)
def test_code_is_expired_from_180_seconds_after_issue(
    auth: Auth, clock: FakeClock, elapsed: timedelta
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    clock.advance(elapsed)
    assert_invalid_code(auth.verify(phone, code))


def test_code_succeeds_if_and_only_if_less_than_180_seconds_have_passed(
    auth: Auth, clock: FakeClock
) -> None:
    @given(gap_us=st.integers(min_value=0, max_value=400_000_000))
    @example(gap_us=179_999_999)
    @example(gap_us=180_000_000)
    @settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])
    def check(gap_us: int) -> None:
        phone = new_phone()
        clock.set(AUTH_T0)
        code = auth.issue(phone)
        clock.advance(timedelta(microseconds=gap_us))
        r = auth.verify(phone, code)
        if gap_us < 180_000_000:
            assert r.status_code == 200
        else:
            assert_invalid_code(r)

    check()


# ---------------------------------------------------------------- 인증번호당 틀림 5번


def test_four_wrong_codes_then_the_correct_code_succeeds(auth: Auth) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    for k in range(1, 5):
        assert_invalid_code(auth.verify(phone, wrong_code(code, k)))
    assert auth.verify(phone, code).status_code == 200


def test_five_wrong_codes_invalidate_the_code_even_for_the_correct_code(auth: Auth) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    for k in range(1, 6):
        assert_invalid_code(auth.verify(phone, wrong_code(code, k)))
    assert_invalid_code(auth.verify(phone, code))


def test_wrong_attempts_belong_to_one_code_and_do_not_carry_over_to_a_new_code(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    first = auth.issue(phone)
    for k in range(1, 5):
        assert_invalid_code(auth.verify(phone, wrong_code(first, k)))
    clock.advance(60 * SEC)
    second = auth.issue(phone)
    for k in range(1, 5):
        assert_invalid_code(auth.verify(phone, wrong_code(second, k)))
    # 연속 실패 8번(< 10), 이 인증번호의 틀림 4번(< 5)
    assert auth.verify(phone, second).status_code == 200


def test_a_new_code_works_after_the_previous_one_was_exhausted_by_five_wrong_attempts(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    first = auth.issue(phone)
    for k in range(1, 6):
        assert_invalid_code(auth.verify(phone, wrong_code(first, k)))
    clock.advance(60 * SEC)
    second = auth.issue(phone)
    assert auth.verify(phone, second).status_code == 200


# ---------------------------------------------------------------- 실패 응답이 구분되지 않음


def test_every_kind_of_verify_failure_gets_an_identical_400_invalid_code_response(
    auth: Auth, clock: FakeClock
) -> None:
    cases: dict[str, httpx.Response] = {}

    p = new_phone()
    c = auth.issue(p)
    cases["wrong code"] = auth.verify(p, wrong_code(c))

    p = new_phone()
    c = auth.issue(p)
    clock.advance(180 * SEC)
    cases["expired"] = auth.verify(p, c)

    p = new_phone()
    c = auth.issue(p)
    assert auth.verify(p, c).status_code == 200
    cases["already used"] = auth.verify(p, c)

    p = new_phone()
    c = auth.issue(p)
    for k in range(1, 6):
        auth.verify(p, wrong_code(c, k))
    cases["five wrong then correct"] = auth.verify(p, c)

    cases["never issued"] = auth.verify(new_phone(), "123456")

    p = new_phone()
    old = auth.issue(p)
    clock.advance(60 * SEC)
    new = auth.issue(p)
    while new == old:  # 확률 1e-6. 다를 때까지 다시 받는다.
        clock.advance(60 * SEC)
        new = auth.issue(p)
    cases["superseded"] = auth.verify(p, old)

    p, q = new_phone(), new_phone()
    cp = auth.issue(p)
    cq = auth.issue(q)
    if cp != cq:
        cases["other number's code"] = auth.verify(q, cp)

    for name, r in cases.items():
        assert r.status_code == 400, name
        assert r.json() == INVALID_CODE, name
    reference = comparable(cases["wrong code"])
    for name, r in cases.items():
        assert comparable(r) == reference, f"{name!r} 응답이 다른 실패와 구분된다"


# ---------------------------------------------------------------- 형식 오류


MALFORMED_CODES: list[object] = [
    "",
    "12345",
    "1234567",
    "abcdef",
    "12345a",
    " 123456",
    "123456 ",
    "123456\n",
    "12 345",
    "-12345",
    "+12345",
    "12.345",
    "１２３４５６",  # 전각 숫자  # noqa: RUF001
    "١٢٣٤٥٦",  # 아랍-인도 숫자
    "0x1234",
    123456,
    0,
    12345.0,
    None,
    True,
    ["123456"],
    {"code": "123456"},
]


@pytest.mark.parametrize("code", MALFORMED_CODES, ids=repr)
def test_code_that_is_not_exactly_six_ascii_digits_is_400_invalid_code(
    auth: Auth, code: object
) -> None:
    phone = new_phone()
    auth.issue(phone)
    assert_invalid_code(auth.verify(phone, code))


def test_missing_code_field_is_400_invalid_code(auth: Auth) -> None:
    phone = new_phone()
    auth.issue(phone)
    assert_invalid_code(auth.post_json("/auth/otp/verify", {"phone": phone}))


def test_malformed_codes_count_neither_as_attempts_nor_as_consecutive_failures(
    auth: Auth,
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    for bad in MALFORMED_CODES:  # 22번: 셌다면 인증번호 무효(5)와 잠금(10)을 모두 넘는다
        assert_invalid_code(auth.verify(phone, bad))
    assert auth.post_json("/auth/otp/verify", {"phone": phone}).status_code == 400
    assert auth.verify(phone, code).status_code == 200


# `str.isdigit()`이 참인 비ASCII 숫자 6자리. 형식 오류이므로 하나도 세지 않아야 한다.
NON_ASCII_SIX_DIGITS = [
    "１２３４５６",  # 전각  # noqa: RUF001
    "١٢٣٤٥٦",  # 아랍-인도
    "۱۲۳۴۵۶",  # 페르시아
    "१२३४५६",  # 데바나가리
    "১২৩৪৫৬",  # 벵골
    "๑๒๓๔๕๖",  # 태국
    "¹²³⁴⁵⁶",  # 위 첨자
    "𝟏𝟐𝟑𝟒𝟓𝟔",  # 수학 굵은 숫자  # noqa: RUF001
    "12345６",  # 마지막 한 자리만 전각  # noqa: RUF001
    "١23456",  # 첫 자리만 아랍-인도  # noqa: RUF001
    "߁߂߃߄߅߆",  # 응코
    "᠑᠒᠓᠔᠕᠖",  # 몽골
]


def test_six_non_ascii_digits_are_malformed_and_count_neither_as_attempts_nor_failures(
    auth: Auth,
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    for bad in NON_ASCII_SIX_DIGITS:  # 12번: 셌다면 인증번호 무효(5)와 잠금(10)을 모두 넘는다
        assert all(ch.isdigit() for ch in bad) and len(bad) == 6
        assert_invalid_code(auth.verify(phone, bad))
    assert auth.verify(phone, code).status_code == 200


_ascii_six_digits = re.compile(r"[0-9]{6}")


def test_any_code_that_is_not_six_ascii_digits_is_rejected_and_not_counted(auth: Auth) -> None:
    phone = new_phone()
    code = auth.issue(phone)

    @given(
        bad=st.one_of(
            st.text(alphabet=st.characters(exclude_categories=["Cs"]), max_size=12).filter(
                lambda s: _ascii_six_digits.fullmatch(s) is None
            ),
            st.text(alphabet=st.characters(categories=["Nd"]), min_size=6, max_size=6).filter(
                lambda s: _ascii_six_digits.fullmatch(s) is None
            ),
            st.integers(),
            st.none(),
            st.booleans(),
            st.lists(st.text(max_size=6), max_size=2),
        )
    )
    @settings(max_examples=200, deadline=None, suppress_health_check=[HealthCheck.too_slow])
    def check(bad: object) -> None:
        assert_invalid_code(auth.verify(phone, bad))

    check()
    assert auth.verify(phone, code).status_code == 200


@pytest.mark.parametrize("raw", ["", "abc", "02-123-4567", "070-1234-5678", "+1 202 555 0123"])
def test_verify_with_a_phone_normalize_phone_rejects_is_400_invalid_phone(
    auth: Auth, raw: str
) -> None:
    r = auth.verify(raw, "123456")
    assert r.status_code == 400
    assert r.json() == INVALID_PHONE


@pytest.mark.parametrize(
    "body",
    [
        {"code": "123456"},
        {"phone": None, "code": "123456"},
        {"phone": 1012345678, "code": "123456"},
        {"phone": ["01012345678"], "code": "123456"},
    ],
    ids=repr,
)
def test_verify_with_missing_or_mistyped_phone_is_400_invalid_phone(
    auth: Auth, body: dict[str, object]
) -> None:
    r = auth.post_json("/auth/otp/verify", body)
    assert r.status_code == 400
    assert r.json() == INVALID_PHONE


@pytest.mark.parametrize(
    "content",
    [b"{", b"not json", b"", b"[]", b"null", b'"01012345678"', b"123456", b"{}", b'{"code": 1}'],
)
def test_verify_with_broken_json_non_object_body_or_no_fields_is_400_invalid_phone(
    auth: Auth, content: bytes
) -> None:
    # 계약 "요청 검사 순서": 본문이 JSON 객체가 아니거나 깨졌으면 invalid_phone,
    # 필드가 없으면 phone 문제이므로 invalid_phone.
    r = auth.post_raw("/auth/otp/verify", content)
    assert r.status_code == 400
    assert r.json() == INVALID_PHONE


@pytest.mark.parametrize("phone", ["", "abc", "02-123-4567", None, 1012345678])
@pytest.mark.parametrize("code", ["", "12345", "abcdef", "１２３４５６", None, 123456])  # noqa: RUF001
def test_verify_with_both_phone_and_code_wrong_is_400_invalid_phone(
    auth: Auth, phone: object, code: object
) -> None:
    r = auth.verify(phone, code)
    assert r.status_code == 400
    assert r.json() == INVALID_PHONE


def test_verify_with_wrong_phone_and_missing_code_is_400_invalid_phone(auth: Auth) -> None:
    r = auth.post_json("/auth/otp/verify", {"phone": "02-123-4567"})
    assert r.status_code == 400
    assert r.json() == INVALID_PHONE


# ---------------------------------------------------------------- 동시성


ROUNDS = 5  # 경합은 타이밍에 따라 드러나므로 라운드마다 새 번호로 여러 번 확인한다


async def test_concurrent_verifies_with_the_same_correct_code_succeed_exactly_once(
    auth: Auth, auth_factory: AuthFactory, auth_db: Any
) -> None:
    other = auth_factory(sms_sender=RecordingSender())
    winners: list[str] = []
    for _ in range(ROUNDS):
        phone = new_phone()
        code = auth.issue(phone)
        apps = [auth, other] * 5  # 성공 1 + 실패 9: 연속 실패 잠금(10)에는 닿지 않는다
        results = run_concurrently([partial(a.verify, phone, code) for a in apps])
        statuses = Counter(r.status_code for r in results)
        assert statuses == {200: 1, 400: 9}, statuses
        for r in results:
            if r.status_code == 400:
                assert r.json() == INVALID_CODE
        winner = next(r for r in results if r.status_code == 200).json()
        assert winner["is_new_user"] is True
        winners.append(winner["user"]["id"])
    rows = await users(auth_db)
    assert len(rows) == ROUNDS, "같은 새 번호로 동시에 확인해도 번호마다 계정은 하나"
    assert sorted(str(r[0]) for r in rows) == sorted(winners)


def test_concurrent_wrong_codes_on_one_code_all_count_toward_its_five_attempts(
    auth: Auth, auth_factory: AuthFactory
) -> None:
    other = auth_factory(sms_sender=RecordingSender())
    for _ in range(ROUNDS):
        phone = new_phone()
        code = auth.issue(phone)
        apps = [auth, other, auth, other, auth]
        results = run_concurrently(
            [partial(a.verify, phone, wrong_code(code, k)) for k, a in enumerate(apps, 1)]
        )
        for r in results:
            assert_invalid_code(r)
        assert_invalid_code(auth.verify(phone, code))
