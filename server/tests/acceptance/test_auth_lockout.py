"""계약: `docs/architecture/contracts/auth.md` — "연속 실패 잠금".

한 번호의 연속 실패 수가 10이 되는 순간부터 3600초 동안 그 번호의 request/verify는 429.
인증번호가 없는 번호로 형식이 맞는 code를 보내는 것도 실패로 센다(계약: "인증번호가 없거나 만료된
경우 포함"). 그래서 대부분의 테스트는 인증번호 없이 실패를 쌓아, 다른 제한(다시 받기 간격 등)이
섞이지 않게 한다.
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta
from functools import partial

import httpx
import pytest

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    Auth,
    AuthFactory,
    FakeClock,
    RecordingSender,
    e164,
    new_phone,
    run_concurrently,
    wrong_code,
)

SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)
LOCK = 3600 * SEC
INVALID_CODE = {"error": "invalid_code"}


def assert_invalid_code(r: httpx.Response) -> None:
    assert r.status_code == 400, r.text
    assert r.json() == INVALID_CODE


def assert_429(r: httpx.Response, retry_after: int | None = None) -> None:
    assert r.status_code == 429, r.text
    assert r.json() == {"error": "too_many_requests"}
    value = r.headers.get("retry-after")
    assert value is not None and value.isascii() and value.isdigit() and int(value) >= 1, value
    if retry_after is not None:
        assert int(value) == retry_after


def fail(auth: Auth, phone: str, n: int, *, avoid: str = "000000", start: int = 1) -> None:
    """형식이 맞지만 틀린 code로 n번 실패시키고, 모두 400 invalid_code인지 확인한다."""
    for k in range(start, start + n):
        assert_invalid_code(auth.verify(phone, wrong_code(avoid, k)))


def lock(auth: Auth, clock: FakeClock, phone: str) -> datetime:
    """인증번호 없이 10번 실패시켜 잠근다. 잠긴 시각(10번째 실패 시각)을 돌려준다."""
    fail(auth, phone, 9)
    locked_at = clock.now
    assert_invalid_code(auth.verify(phone, "999999"))
    return locked_at


# ---------------------------------------------------------------- 9번 / 10번


def test_nine_consecutive_failures_then_the_correct_code_logs_in(auth: Auth) -> None:
    phone = new_phone()
    fail(auth, phone, 9)
    code = auth.issue(phone)
    assert auth.verify(phone, code).status_code == 200


def test_the_tenth_consecutive_failure_itself_returns_400_invalid_code(auth: Auth) -> None:
    phone = new_phone()
    fail(auth, phone, 9)
    assert_invalid_code(auth.verify(phone, "999999"))


def test_after_the_tenth_failure_verify_is_429_even_with_the_correct_code(
    auth: Auth,
) -> None:
    phone = new_phone()
    fail(auth, phone, 6)
    code = auth.issue(phone)
    for k in range(1, 5):  # 이 인증번호의 틀림 4번(< 5): 잠금이 아니면 아직 유효하다
        assert_invalid_code(auth.verify(phone, wrong_code(code, k)))
    assert_429(auth.verify(phone, code))


def test_after_the_tenth_failure_request_is_429_and_sends_no_sms(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    lock(auth, clock, phone)
    assert_429(auth.request(phone))
    assert sender.texts_to(e164(phone)) == []


def test_failures_without_a_code_and_with_an_expired_code_both_count(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    fail(auth, phone, 5)  # 발급된 인증번호 없음
    code = auth.issue(phone)
    clock.advance(180 * SEC)
    for _ in range(5):  # 만료된 인증번호(맞는 숫자)
        assert_invalid_code(auth.verify(phone, code))
    assert_429(auth.verify(phone, "123456"))


def test_failures_with_used_and_superseded_codes_count(auth: Auth, clock: FakeClock) -> None:
    phone = new_phone()
    used = auth.issue(phone)
    assert auth.verify(phone, used).status_code == 200  # 0에서 시작
    for _ in range(5):
        assert_invalid_code(auth.verify(phone, used))  # 이미 사용
    clock.advance(60 * SEC)
    old = auth.issue(phone)
    clock.advance(60 * SEC)
    new = auth.issue(phone)
    if old == new:
        pytest.skip("두 인증번호가 우연히 같음 (확률 1e-6)")
    for _ in range(5):
        assert_invalid_code(auth.verify(phone, old))  # 새 인증번호로 대체됨
    assert_429(auth.verify(phone, new))


def test_a_new_code_does_not_reset_the_consecutive_failure_count(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    c1 = auth.issue(phone)
    fail(auth, phone, 4, avoid=c1)
    clock.advance(60 * SEC)
    c2 = auth.issue(phone)
    fail(auth, phone, 4, avoid=c2)
    clock.advance(60 * SEC)
    c3 = auth.issue(phone)
    fail(auth, phone, 2, avoid=c3)  # 합계 10
    assert_429(auth.verify(phone, c3))


def test_a_successful_login_resets_the_consecutive_failure_count_to_zero(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    fail(auth, phone, 9)
    auth.login(phone)
    fail(auth, phone, 9)  # 0으로 돌아가지 않았다면 여기서 잠긴다
    clock.advance(60 * SEC)
    code = auth.issue(phone)
    assert auth.verify(phone, code).status_code == 200


# ---------------------------------------------------------------- 잠금 시간과 Retry-After


@pytest.mark.parametrize("endpoint", ["request", "verify"])
def test_lockout_is_still_active_one_microsecond_before_3600_seconds(
    auth: Auth, clock: FakeClock, endpoint: str
) -> None:
    phone = new_phone()
    locked_at = lock(auth, clock, phone)
    clock.set(locked_at + LOCK - US)
    r = auth.request(phone) if endpoint == "request" else auth.verify(phone, "123456")
    assert_429(r, 1)


def test_lockout_ends_exactly_3600_seconds_after_the_tenth_failure(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    locked_at = lock(auth, clock, phone)
    clock.set(locked_at + LOCK)
    code = auth.issue(phone)
    assert auth.verify(phone, code).status_code == 200


def test_verify_is_no_longer_429_exactly_3600_seconds_after_the_tenth_failure(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    locked_at = lock(auth, clock, phone)
    clock.set(locked_at + LOCK)
    assert_invalid_code(auth.verify(phone, "123456"))


@pytest.mark.parametrize("endpoint", ["request", "verify"])
@pytest.mark.parametrize(
    ("after", "retry_after"),
    [
        (0 * SEC, 3600),
        (timedelta(milliseconds=500), 3600),
        (SEC, 3599),
        (100 * SEC, 3500),
        (3599 * SEC, 1),
    ],
    ids=str,
)
def test_retry_after_during_lockout_is_seconds_until_it_ends_rounded_up(
    auth: Auth, clock: FakeClock, endpoint: str, after: timedelta, retry_after: int
) -> None:
    phone = new_phone()
    locked_at = lock(auth, clock, phone)
    clock.set(locked_at + after)
    r = auth.request(phone) if endpoint == "request" else auth.verify(phone, "123456")
    assert_429(r, retry_after)


def test_attempts_during_lockout_are_not_counted_and_do_not_extend_it(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    locked_at = lock(auth, clock, phone)
    clock.set(locked_at + 100 * SEC)
    for k in range(1, 6):
        assert_429(auth.verify(phone, wrong_code("000000", k)), 3500)
    clock.set(locked_at + 3000 * SEC)
    assert_429(auth.request(phone), 600)
    clock.set(locked_at + LOCK)
    # 잠금 중 시도를 셌다면 풀리자마자 다시 잠긴다.
    fail(auth, phone, 9)
    code = auth.issue(phone)
    assert auth.verify(phone, code).status_code == 200


def test_after_lockout_ends_the_failure_count_starts_again_from_zero(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    locked_at = lock(auth, clock, phone)
    clock.set(locked_at + LOCK)
    fail(auth, phone, 9)  # 10에서 이어졌다면 첫 실패부터 다시 잠긴다
    relocked_at = clock.now
    assert_invalid_code(auth.verify(phone, "999999"))  # 새로 10번째
    assert_429(auth.verify(phone, "123456"), 3600)
    clock.set(relocked_at + LOCK)
    assert auth.request(phone).status_code == 202


# ---------------------------------------------------------------- 겹친 제한: 가장 늦게 풀리는 시각


def test_retry_after_on_request_is_the_later_of_lockout_and_resend_interval(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    code = auth.issue(phone)  # 간격은 60초 뒤에 풀린다
    clock.advance(10 * SEC)
    fail(auth, phone, 10, avoid=code)  # 잠금은 지금부터 3600초
    assert_429(auth.request(phone), 3600)


def test_retry_after_on_request_is_the_later_of_lockout_and_daily_limit(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    code = ""
    # 하루 20번(계약 f75e36d, #76): 첫 시간 10번(0-540초), 둘째 시간 10번(3600-4140초).
    for s in [60 * i for i in range(10)] + [3600 + 60 * i for i in range(10)]:
        clock.set(AUTH_T0 + s * SEC)
        code = auth.issue(phone)
    clock.set(AUTH_T0 + 4200 * SEC)
    fail(auth, phone, 10, avoid=code)  # 7800초에 풀리는 잠금
    # request: 잠금(7800), 시간당(7200), 하루(86400) 중 가장 늦은 것.
    assert_429(auth.request(phone), 86400 - 4200)
    # verify에는 잠금만 걸린다.
    assert_429(auth.verify(phone, code), 3600)


# ---------------------------------------------------------------- 번호 단위, 여러 인스턴스


def test_lockout_is_per_number_and_other_numbers_are_unaffected(
    auth: Auth, clock: FakeClock
) -> None:
    locked, other = new_phone(), new_phone()
    lock(auth, clock, locked)
    assert_429(auth.request(locked))
    code = auth.issue(other)
    assert auth.verify(other, code).status_code == 200


def test_lockout_holds_across_app_instances_sharing_the_database(
    auth: Auth, auth_factory: AuthFactory, clock: FakeClock
) -> None:
    other = auth_factory(sms_sender=RecordingSender())
    phone = new_phone()
    fail(auth, phone, 5)
    fail(other, phone, 4, start=10)
    assert_invalid_code(auth.verify(phone, "999999"))  # 두 인스턴스 합계 10번째
    assert_429(other.request(phone), 3600)
    assert_429(auth_factory().verify(phone, "123456"), 3600)
    assert other.sender.sent == []


def test_concurrent_wrong_codes_all_count_toward_the_lockout(
    auth: Auth, auth_factory: AuthFactory
) -> None:
    other = auth_factory(sms_sender=RecordingSender())
    for _ in range(5):  # 경합은 타이밍에 따라 드러나므로 새 번호로 여러 번
        phone = new_phone()
        apps = [auth, other] * 5
        results = run_concurrently(
            [partial(a.verify, phone, wrong_code("000000", k)) for k, a in enumerate(apps, 1)]
        )
        assert Counter(r.status_code for r in results) == {400: 10}
        assert_429(auth.verify(phone, "123456"))
