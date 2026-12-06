"""계약: `docs/architecture/contracts/accounts-delete.md` `POST /me/delete/otp`, "인증번호 목적".

- 성공: `202 {"expires_in": 180, "resend_after": 60}`. 계정 번호(E.164)로 `"account_delete"`
  인증번호.
  `sms_sender.send(e164, text)`를 정확히 한 번, `text`에 인증번호 6자리와 `"계정 삭제"`.
- 요청 본문은 없고, 있으면 무시한다.
- 다시 받기 간격, 시간당·하루 횟수, 잠금 → `429`(문자 없음, 이전 인증번호 그대로). 문자 발송 실패 →
  `503`(수락으로 센다). 같은 번호의 로그인용 요청과 횟수를 함께 센다.
- 어느 쪽이든 새로 만들면 이 번호의 이전 인증번호는 목적과 상관없이 무효.
- `POST /auth/otp/verify`는 가장 최근 인증번호가 `"login"`일 때만 유효. `"account_delete"`
  인증번호의
  `code`를 보내면 `400 invalid_code`, 연속 실패 수에 세고, 그 인증번호의 틀린 시도 수는 늘지 않는다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, RecordingSender, e164, extract_code, wrong_code
from tests.acceptance.support_answers import Person, assert_error, assert_unauthorized
from tests.acceptance.support_delete import (
    DELETE_SMS_WORDS,
    SEC,
    DeleteApi,
    DeleteAppFactory,
    assert_429,
    assert_invalid_code,
    user_row,
)
from tests.acceptance.test_auth_sms_failure import FlakySender

HOUR = timedelta(hours=1)


def deleted(dapi: DeleteApi, token: str, code: str) -> bool:
    r = dapi.delete_account(token, {"code": code})
    if r.status_code == 204:
        return True
    assert_invalid_code(r)
    return False


# ---------------------------------------------------------------- 성공


def test_requesting_a_delete_code_returns_202_with_expiry_and_resend_after(
    dapi: DeleteApi,
) -> None:
    me = dapi.person("삭제요청")
    dapi.clock.advance(60 * SEC)
    r = dapi.delete_otp(me.token)
    assert r.status_code == 202, r.text
    assert r.json() == {"expires_in": 180, "resend_after": 60}


def test_the_delete_code_is_sent_once_to_the_accounts_e164_number_with_the_words_account_delete(
    dapi: DeleteApi, sender: RecordingSender
) -> None:
    me = dapi.person("문자대상")
    before = list(sender.sent)
    dapi.clock.advance(60 * SEC)
    assert dapi.delete_otp(me.token).status_code == 202
    new = sender.sent[len(before) :]
    assert len(new) == 1, "send는 정확히 한 번"
    to, text = new[0]
    assert to == e164(me.phone)
    assert DELETE_SMS_WORDS in text
    code = extract_code(text)
    assert len(code) == 6 and code.isascii() and code.isdigit()


def test_the_code_in_the_delete_sms_deletes_the_account(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person("문자번호")
    code = dapi.delete_code(me)
    r = dapi.delete_account(me.token, {"code": code})
    assert r.status_code == 204, r.text


@pytest.mark.parametrize(
    "content",
    [b"{", b"[]", b'"x"', b'{"phone": "01000000000"}', b'{"code": "123456"}'],
    ids=["broken", "array", "string", "phone", "code"],
)
def test_a_request_body_is_ignored(
    dapi: DeleteApi, sender: RecordingSender, content: bytes
) -> None:
    me = dapi.person()
    dapi.clock.advance(60 * SEC)
    r = dapi.delete_otp(me.token, content=content)
    assert r.status_code == 202, r.text
    assert sender.sent[-1][0] == e164(me.phone), "본문의 번호가 아니라 계정 번호로 보낸다"


def test_each_delete_code_is_a_new_six_digit_code(dapi: DeleteApi) -> None:
    me = dapi.person()
    codes = [dapi.delete_code(me) for _ in range(4)]
    assert all(len(c) == 6 and c.isdigit() for c in codes)


# ---------------------------------------------------------------- 인증


def test_requesting_a_delete_code_without_a_valid_login_is_401(
    dapi: DeleteApi, sender: RecordingSender, clock: FakeClock
) -> None:
    me = dapi.person()
    before = len(sender.sent)
    for r in (
        dapi.delete_otp(None),
        dapi.delete_otp(None, authorization=f"Basic {me.token}"),
        dapi.delete_otp("unknownTokenUnknownToken0123"),
    ):
        assert_unauthorized(r)
    assert dapi.logout(me.token).status_code == 204
    assert_unauthorized(dapi.delete_otp(me.token))
    assert len(sender.sent) == before


def test_an_expired_session_cannot_request_a_delete_code(dapi: DeleteApi, clock: FakeClock) -> None:
    me = dapi.person()
    clock.advance(timedelta(days=30))
    assert_unauthorized(dapi.delete_otp(me.token))


# ---------------------------------------------------------------- 다시 받기 간격 (두 목적 함께)


def test_a_delete_code_59_seconds_after_the_login_request_is_429_and_60_seconds_is_accepted(
    dapi: DeleteApi, clock: FakeClock, sender: RecordingSender
) -> None:
    me = dapi.person()  # 로그인 인증번호 요청이 수락된 시각 = 지금
    clock.advance(59 * SEC)
    before = len(sender.sent)
    assert_429(dapi.delete_otp(me.token), retry_after=1)
    assert len(sender.sent) == before, "429이면 문자를 보내지 않는다"
    clock.advance(1 * SEC)
    assert dapi.delete_otp(me.token).status_code == 202


def test_a_login_request_59_seconds_after_a_delete_code_is_429_and_60_seconds_is_accepted(
    dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    dapi.delete_code(me)
    clock.advance(59 * SEC)
    assert_429(dapi.request(me.phone), retry_after=1)
    clock.advance(1 * SEC)
    assert dapi.request(me.phone).status_code == 202


def test_a_second_delete_code_within_60_seconds_is_429(dapi: DeleteApi, clock: FakeClock) -> None:
    me = dapi.person()
    dapi.delete_code(me)
    clock.advance(59 * SEC)
    assert_429(dapi.delete_otp(me.token))


def test_a_429_does_not_invalidate_the_previous_delete_code(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    clock.advance(30 * SEC)
    assert_429(dapi.delete_otp(me.token))
    assert_429(dapi.request(me.phone))
    assert deleted(dapi, me.token, code)


# ---------------------------------------------------------------- 시간당·하루 횟수 (두 목적 함께)
# auth 계약 f75e36d(#76): 번호당 시간당 10번, 하루 20번. 삭제용도 같은 숫자를 따르고 함께 센다.


def _mixed_codes(dapi: DeleteApi, me: Person, n: int) -> None:
    """60초씩 지나며 삭제용·로그인용 인증번호를 번갈아 n번 받는다(모두 수락 확인)."""
    for i in range(n):
        if i % 2:
            dapi.login_code(me.phone)
        else:
            dapi.delete_code(me)


def test_the_hourly_limit_of_ten_counts_login_and_delete_requests_together(
    dapi: DeleteApi, clock: FakeClock, sender: RecordingSender
) -> None:
    me = dapi.person()  # 1: 로그인
    first = clock.now
    _mixed_codes(dapi, me, 9)  # 2-10
    clock.advance(60 * SEC)
    assert clock.now == first + 600 * SEC
    before = len(sender.sent)
    assert_429(dapi.delete_otp(me.token), retry_after=3600 - 600)
    assert_429(dapi.request(me.phone), retry_after=3600 - 600)
    assert len(sender.sent) == before


def test_the_hourly_window_frees_exactly_3600_seconds_after_the_first_request(
    dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    first = clock.now
    for _ in range(9):
        dapi.delete_code(me)
    clock.set(first + HOUR - timedelta(microseconds=1))
    assert_429(dapi.delete_otp(me.token), retry_after=1)
    clock.set(first + HOUR)
    assert dapi.delete_otp(me.token).status_code == 202


def test_the_daily_limit_of_twenty_counts_login_and_delete_requests_together(
    dapi: DeleteApi, clock: FakeClock, sender: RecordingSender
) -> None:
    me = dapi.person()  # 1
    first = clock.now
    for _ in range(9):  # 2-10
        dapi.delete_code(me)
    clock.advance(HOUR)  # 시간당 창이 비도록
    _mixed_codes(dapi, me, 10)  # 11-20
    clock.advance(HOUR)
    waited = clock.now - first
    before = len(sender.sent)
    retry = int((timedelta(days=1) - waited).total_seconds())
    assert_429(dapi.delete_otp(me.token), retry_after=retry)
    assert_429(dapi.request(me.phone), retry_after=retry)
    assert len(sender.sent) == before


def test_a_refused_delete_code_request_is_not_counted(dapi: DeleteApi, clock: FakeClock) -> None:
    me = dapi.person()  # 1
    for _ in range(8):  # 2-9
        dapi.delete_code(me)
        for _ in range(5):  # 간격 429는 세지 않는다
            assert_429(dapi.delete_otp(me.token))
    dapi.delete_code(me)  # 10: 거절이 세졌다면 여기서 429
    clock.advance(60 * SEC)
    assert_429(dapi.delete_otp(me.token))  # 11: 수락 10번이 찼다


# ---------------------------------------------------------------- 잠금


def test_a_locked_number_gets_429_for_a_delete_code_and_no_sms(
    dapi: DeleteApi, clock: FakeClock, sender: RecordingSender
) -> None:
    me = dapi.person()
    clock.advance(60 * SEC)
    for k in range(1, 11):  # 인증번호 없이 연속 실패 10번(auth 계약)
        assert_invalid_code(dapi.verify(me.phone, wrong_code("000000", k)))
    before = len(sender.sent)
    assert_429(dapi.delete_otp(me.token), retry_after=3600)
    assert len(sender.sent) == before
    clock.advance(HOUR)
    assert dapi.delete_otp(me.token).status_code == 202


# ---------------------------------------------------------------- 문자 발송 실패


def test_an_sms_failure_is_503_but_counts_as_accepted_and_issues_the_code(
    delete_app_factory: DeleteAppFactory, clock: FakeClock, auth_db: Any
) -> None:
    flaky = FlakySender()
    flaky.fail = False
    dapi = delete_app_factory(sms_sender=flaky)
    me = dapi.person()
    old = dapi.delete_code(me)
    clock.advance(60 * SEC)
    flaky.fail = True
    r = dapi.delete_otp(me.token)
    assert_error(r, 503, "unavailable")
    sent_code = extract_code(flaky.texts_to(e164(me.phone))[-1])
    assert DELETE_SMS_WORDS in flaky.texts_to(e164(me.phone))[-1]
    flaky.fail = False
    clock.advance(30 * SEC)
    assert_429(dapi.delete_otp(me.token))  # 수락으로 셌다: 간격
    if old != sent_code:
        assert not deleted(dapi, me.token, old), "새 인증번호가 발급돼 이전 것은 무효"
    assert deleted(dapi, me.token, sent_code), "실패한 문자의 인증번호도 발급된 것"


# ---------------------------------------------------------------- 목적: 새로 만들면 이전 것은 무효


async def test_a_login_request_invalidates_the_delete_code(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    login = dapi.login_code(me.phone)
    if login != code:
        assert not deleted(dapi, me.token, code)
    assert await user_row(auth_db, me.user_id) is not None
    assert dapi.verify(me.phone, login).status_code == 200


async def test_a_delete_code_request_invalidates_the_login_code(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    me = dapi.person()
    login = dapi.login_code(me.phone)
    code = dapi.delete_code(me)
    if login != code:
        assert_invalid_code(dapi.verify(me.phone, login))
    assert deleted(dapi, me.token, code)


def test_a_new_delete_code_invalidates_the_previous_delete_code(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    old = dapi.delete_code(me)
    new = dapi.delete_code(me)
    if old != new:
        assert not deleted(dapi, me.token, old)
    assert deleted(dapi, me.token, new)


# ---------------------------------------------------------------- 목적: 로그인 확인은 login만


async def test_a_delete_code_does_not_log_in(
    dapi: DeleteApi, auth_db: Any, sender: RecordingSender
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    r = dapi.verify(me.phone, code)
    assert_invalid_code(r)
    assert "token" not in r.text


def test_sending_the_delete_code_to_verify_does_not_add_to_its_wrong_attempts(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for _ in range(5):  # 삭제용 인증번호의 틀린 시도가 늘었다면 5번째에 무효가 된다
        assert_invalid_code(dapi.verify(me.phone, code))
    assert deleted(dapi, me.token, code)


def test_sending_the_delete_code_to_verify_counts_as_a_consecutive_failure(
    dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()  # 로그인 성공: 연속 실패 0
    code = dapi.delete_code(me)
    for _ in range(9):
        assert_invalid_code(dapi.verify(me.phone, code))
    assert_invalid_code(dapi.verify(me.phone, code))  # 10번째 실패 → 잠금
    assert_429(dapi.verify(me.phone, code), retry_after=3600)
    assert_429(dapi.delete_account(me.token, {"code": code}), retry_after=3600)


def test_after_nine_verify_failures_with_the_delete_code_the_delete_still_succeeds(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for _ in range(9):
        assert_invalid_code(dapi.verify(me.phone, code))
    assert deleted(dapi, me.token, code)
