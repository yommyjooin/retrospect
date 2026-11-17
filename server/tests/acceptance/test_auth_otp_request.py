"""계약: `docs/architecture/contracts/auth.md` — `POST /auth/otp/request`.

features.json `auth-otp`, `auth-otp-limits`. 시간은 가짜 시계(`clock` 픽스처)로만 움직인다.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable
from datetime import timedelta
from functools import partial

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from app.security.phone import normalize_phone

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    Auth,
    AuthFactory,
    FakeClock,
    RecordingSender,
    dashed,
    e164,
    extract_code,
    intl,
    new_phone,
    run_concurrently,
)

SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)
TOO_MANY = {"error": "too_many_requests"}
ACCEPTED = {"expires_in": 180, "resend_after": 60}


def assert_429(r: httpx.Response, retry_after: int | None = None) -> None:
    assert r.status_code == 429, r.text
    assert r.json() == TOO_MANY
    value = r.headers.get("retry-after")
    assert value is not None, "429에는 Retry-After 헤더가 있어야 한다"
    assert value.isascii() and value.isdigit() and int(value) >= 1, value
    if retry_after is not None:
        assert int(value) == retry_after


def accept(auth: Auth, phone: str) -> None:
    r = auth.request(phone)
    assert r.status_code == 202, r.text


# ---------------------------------------------------------------- 성공


def test_request_returns_202_with_expires_in_180_and_resend_after_60(auth: Auth) -> None:
    r = auth.request(new_phone())
    assert r.status_code == 202
    assert r.json() == ACCEPTED


def test_request_sends_exactly_one_sms_to_the_e164_number_with_the_six_digit_code(
    auth: Auth, sender: RecordingSender
) -> None:
    phone = new_phone()
    auth.request(dashed(phone))
    assert len(sender.sent) == 1
    to, text = sender.sent[0]
    assert to == e164(phone)
    code = extract_code(text)
    assert len(code) == 6 and code.isascii() and code.isdigit()


def national(phone: str) -> str:
    return phone


@pytest.mark.parametrize("fmt", [national, dashed, intl, e164], ids=lambda f: f.__name__)
def test_request_accepts_every_input_format_normalize_phone_accepts(
    auth: Auth, sender: RecordingSender, fmt: Callable[[str], str]
) -> None:
    phone = new_phone()
    raw = fmt(phone)
    assert normalize_phone(raw) == e164(phone)
    r = auth.request(raw)
    assert r.status_code == 202
    assert [to for to, _ in sender.sent] == [e164(phone)]


def test_request_response_is_the_same_whether_or_not_the_number_has_an_account(
    auth: Auth, clock: FakeClock
) -> None:
    existing = new_phone()
    auth.login(existing)
    clock.advance(60 * SEC)
    with_account = auth.request(existing)
    without_account = auth.request(new_phone())
    assert with_account.status_code == without_account.status_code == 202
    assert with_account.json() == without_account.json() == ACCEPTED


def test_issued_codes_are_six_ascii_digits_spread_over_the_full_range_including_leading_zero(
    auth: Auth, sender: RecordingSender
) -> None:
    # 300개 표본: 앞자리 0이 한 번도 안 나올 확률 0.9**300 ~ 2e-14. 자리마다 숫자 분포도 대략 본다.
    n = 300
    for _ in range(n):
        accept(auth, new_phone())
    codes = sender.codes()
    assert len(codes) == n
    for code in codes:
        assert len(code) == 6 and code.isascii() and code.isdigit(), code
    assert any(c[0] == "0" for c in codes), (
        "앞자리 0인 인증번호가 나와야 한다(000000-999999 전 범위)"
    )
    assert len(set(codes)) >= n - 3, "인증번호가 너무 자주 겹친다"
    for position in range(6):
        counts = Counter(c[position] for c in codes)
        assert set(counts) == set("0123456789"), (position, counts)
        # 기대값 30, 표준편차 ~5.2. 아주 느슨한 범위다.
        assert all(5 <= v <= 80 for v in counts.values()), (position, counts)


# ---------------------------------------------------------------- 형식 오류


INVALID_PHONES = [
    "",
    "   ",
    "abc",
    "010",
    "02-123-4567",
    "031-123-4567",
    "070-1234-5678",
    "1588-1234",
    "+1 202 555 0123",
    "010-1234-56789",
]


@pytest.mark.parametrize("raw", INVALID_PHONES)
def test_request_with_a_number_normalize_phone_rejects_is_400_invalid_phone_and_sends_nothing(
    auth: Auth, sender: RecordingSender, raw: str
) -> None:
    with pytest.raises(ValueError):
        normalize_phone(raw)
    r = auth.request(raw)
    assert r.status_code == 400
    assert r.json() == {"error": "invalid_phone"}
    assert sender.sent == []


@pytest.mark.parametrize(
    "content",
    [
        b"{",
        b"not json",
        b"",
        b"[]",
        b"null",
        b'"01012345678"',
        b"{}",
        b'{"phone": null}',
        b'{"phone": 1012345678}',
        b'{"phone": ["01012345678"]}',
        b'{"phone": {"n": "01012345678"}}',
        b'{"phone": true}',
    ],
)
def test_request_with_broken_json_missing_or_mistyped_phone_is_400_invalid_phone(
    auth: Auth, sender: RecordingSender, content: bytes
) -> None:
    r = auth.post_raw("/auth/otp/request", content)
    assert r.status_code == 400
    assert r.json() == {"error": "invalid_phone"}
    assert sender.sent == []


_json_non_strings = st.recursive(
    st.none() | st.booleans() | st.integers() | st.floats(allow_nan=False, allow_infinity=False),
    lambda inner: (
        st.lists(inner, max_size=3) | st.dictionaries(st.text(max_size=5), inner, max_size=3)
    ),
    max_leaves=5,
)


def _rejected_by_normalize(raw: str) -> bool:
    try:
        normalize_phone(raw)
    except ValueError:
        return True
    return False


def test_any_phone_value_normalize_phone_rejects_or_non_string_is_400_and_sends_nothing(
    auth: Auth, sender: RecordingSender
) -> None:
    @given(
        phone=_json_non_strings
        | st.text(alphabet=st.characters(exclude_categories=["Cs"]), max_size=30).filter(
            _rejected_by_normalize
        )
    )
    @settings(max_examples=150, deadline=None, suppress_health_check=[HealthCheck.too_slow])
    def check(phone: object) -> None:
        r = auth.request(phone)
        assert r.status_code == 400
        assert r.json() == {"error": "invalid_phone"}

    check()
    assert sender.sent == []


# ---------------------------------------------------------------- 이전 인증번호 무효화


def test_new_request_invalidates_all_previous_codes_of_the_number(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    codes = [auth.issue(phone)]
    for _ in range(2):
        clock.advance(60 * SEC)
        codes.append(auth.issue(phone))
    latest = codes[-1]
    for old in {c for c in codes[:-1] if c != latest}:
        r = auth.verify(phone, old)
        assert r.status_code == 400
        assert r.json() == {"error": "invalid_code"}
    assert auth.verify(phone, latest).status_code == 200


def test_request_for_another_number_does_not_invalidate_this_numbers_code(auth: Auth) -> None:
    mine, other = new_phone(), new_phone()
    code = auth.issue(mine)
    auth.issue(other)
    assert auth.verify(mine, code).status_code == 200


# ---------------------------------------------------------------- 다시 받기 간격


@pytest.mark.parametrize("elapsed", [0 * SEC, US, SEC, 59 * SEC, 60 * SEC - US], ids=str)
def test_resend_less_than_60_seconds_after_the_last_accepted_request_is_429(
    auth: Auth, clock: FakeClock, sender: RecordingSender, elapsed: timedelta
) -> None:
    phone = new_phone()
    accept(auth, phone)
    clock.advance(elapsed)
    assert_429(auth.request(phone))
    assert len(sender.sent) == 1


def test_resend_exactly_60_seconds_after_the_last_accepted_request_is_accepted(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    accept(auth, phone)
    clock.advance(60 * SEC)
    r = auth.request(phone)
    assert r.status_code == 202
    assert r.json() == ACCEPTED
    assert len(sender.sent) == 2


@pytest.mark.parametrize(
    ("elapsed", "retry_after"),
    [
        (0 * SEC, 60),
        (timedelta(milliseconds=500), 60),
        (SEC, 59),
        (10 * SEC, 50),
        (59 * SEC, 1),
        (60 * SEC - US, 1),
    ],
    ids=str,
)
def test_retry_after_for_resend_interval_is_remaining_seconds_rounded_up(
    auth: Auth, clock: FakeClock, elapsed: timedelta, retry_after: int
) -> None:
    phone = new_phone()
    accept(auth, phone)
    clock.advance(elapsed)
    assert_429(auth.request(phone), retry_after)


def test_resend_interval_is_measured_from_the_last_accepted_request_not_a_rejected_one(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    accept(auth, phone)
    clock.advance(30 * SEC)
    assert_429(auth.request(phone))
    clock.advance(30 * SEC)  # 수락된 요청에서 60초, 거절된 요청에서 30초
    assert auth.request(phone).status_code == 202


def test_rejected_request_sends_no_sms_and_keeps_the_previous_code_valid(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    clock.advance(30 * SEC)
    assert_429(auth.request(phone))
    assert len(sender.sent) == 1
    assert auth.verify(phone, code).status_code == 200


def test_resend_interval_is_per_number(auth: Auth, clock: FakeClock) -> None:
    accept(auth, new_phone())
    clock.advance(SEC)
    assert auth.request(new_phone()).status_code == 202


def test_limits_apply_to_the_number_whatever_input_format_is_used(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    accept(auth, dashed(phone))
    clock.advance(30 * SEC)
    assert_429(auth.request(intl(phone)))
    assert_429(auth.request(e164(phone)))
    assert_429(auth.request(phone))


def test_resend_is_accepted_if_and_only_if_at_least_60_seconds_have_passed(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    @given(gap_us=st.integers(min_value=0, max_value=150_000_000))
    @example(gap_us=59_999_999)
    @example(gap_us=60_000_000)
    @settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])
    def check(gap_us: int) -> None:
        phone = new_phone()
        clock.set(AUTH_T0)
        accept(auth, phone)
        clock.advance(timedelta(microseconds=gap_us))
        r = auth.request(phone)
        if gap_us >= 60_000_000:
            assert r.status_code == 202
            assert len(sender.texts_to(e164(phone))) == 2
        else:
            remaining_us = 60_000_000 - gap_us
            assert_429(r, -(-remaining_us // 1_000_000))  # 올림
            assert len(sender.texts_to(e164(phone))) == 1

    check()


# ---------------------------------------------------------------- 시간당 5번


def _accept_five_in_the_first_hour(auth: Auth, clock: FakeClock, phone: str) -> None:
    """AUTH_T0 + 0, 60, 120, 180, 240초에 수락."""
    clock.set(AUTH_T0)
    for i in range(5):
        if i:
            clock.advance(60 * SEC)
        accept(auth, phone)


def test_sixth_request_within_3600_seconds_after_five_accepted_is_429_without_sms(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    _accept_five_in_the_first_hour(auth, clock, phone)
    clock.set(AUTH_T0 + 300 * SEC)
    # 첫 요청(AUTH_T0)이 창에서 빠지는 AUTH_T0 + 3600초까지 남은 시간.
    assert_429(auth.request(phone), 3300)
    assert len(sender.sent) == 5


def test_hourly_window_stops_counting_a_request_exactly_3600_seconds_old(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    _accept_five_in_the_first_hour(auth, clock, phone)
    clock.set(AUTH_T0 + 3600 * SEC - US)
    assert_429(auth.request(phone), 1)
    clock.set(AUTH_T0 + 3600 * SEC)
    assert auth.request(phone).status_code == 202
    assert len(sender.sent) == 6


def test_rejected_requests_do_not_count_toward_the_hourly_limit(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    clock.set(AUTH_T0)
    accept(auth, phone)
    for s in (10, 20, 30, 40):
        clock.set(AUTH_T0 + s * SEC)
        assert_429(auth.request(phone))
    for s in (60, 120, 180, 240):  # 수락 2-5번째. 거절을 셌다면 여기서 막힌다.
        clock.set(AUTH_T0 + s * SEC)
        assert auth.request(phone).status_code == 202
    assert len(sender.sent) == 5


def test_hourly_limit_is_per_number(auth: Auth, clock: FakeClock) -> None:
    _accept_five_in_the_first_hour(auth, clock, new_phone())
    clock.advance(60 * SEC)
    assert auth.request(new_phone()).status_code == 202


# ---------------------------------------------------------------- 하루 10번

# 수락 시각(AUTH_T0 기준 초): 첫 시간 5번, 둘째 시간 5번. 시간당 제한에는 걸리지 않는다.
TEN_IN_A_DAY = [0, 60, 120, 180, 240, 3600, 3660, 3720, 3780, 3840]


def _accept_ten_in_a_day(auth: Auth, clock: FakeClock, phone: str) -> None:
    for s in TEN_IN_A_DAY:
        clock.set(AUTH_T0 + s * SEC)
        accept(auth, phone)


def test_eleventh_request_within_86400_seconds_after_ten_accepted_is_429_without_sms(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    _accept_ten_in_a_day(auth, clock, phone)
    # 7200초: 직전 3600초 창 (3600, 7200]에는 4번뿐이라 시간당 제한은 아니다. 하루 제한만 걸린다.
    clock.set(AUTH_T0 + 7200 * SEC)
    assert_429(auth.request(phone), 86400 - 7200)
    assert len(sender.sent) == 10


def test_daily_window_stops_counting_a_request_exactly_86400_seconds_old(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    phone = new_phone()
    _accept_ten_in_a_day(auth, clock, phone)
    clock.set(AUTH_T0 + 86400 * SEC - US)
    assert_429(auth.request(phone), 1)
    clock.set(AUTH_T0 + 86400 * SEC)
    assert auth.request(phone).status_code == 202
    assert len(sender.sent) == 11


def test_daily_limit_is_per_number(auth: Auth, clock: FakeClock) -> None:
    _accept_ten_in_a_day(auth, clock, new_phone())
    clock.set(AUTH_T0 + 7200 * SEC)
    assert auth.request(new_phone()).status_code == 202


# ---------------------------------------------------------------- 겹친 제한: 가장 늦게 풀리는 시각


def test_retry_after_is_the_later_of_resend_interval_and_hourly_limit_when_hourly_is_later(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    _accept_five_in_the_first_hour(auth, clock, phone)  # 마지막 수락 240초
    clock.set(AUTH_T0 + 250 * SEC)
    # 간격은 300초에, 시간당은 3600초에 풀린다.
    assert_429(auth.request(phone), 3600 - 250)


def test_retry_after_is_the_later_of_resend_interval_and_hourly_limit_when_interval_is_later(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    for s in (0, 60, 120, 180, 3590):
        clock.set(AUTH_T0 + s * SEC)
        accept(auth, phone)
    clock.set(AUTH_T0 + 3595 * SEC)
    # 시간당은 3600초(5초 뒤)에, 간격은 3650초(55초 뒤)에 풀린다.
    assert_429(auth.request(phone), 55)


def test_retry_after_is_the_later_of_hourly_and_daily_limits(auth: Auth, clock: FakeClock) -> None:
    phone = new_phone()
    _accept_ten_in_a_day(auth, clock, phone)  # 마지막 수락 3840초
    clock.set(AUTH_T0 + 3900 * SEC)
    # 시간당 창 (300, 3900]에 5번: 7200초에 풀림. 하루 창에 10번: 86400초에 풀림.
    assert_429(auth.request(phone), 86400 - 3900)


# ---------------------------------------------------------------- 여러 앱 인스턴스, 동시성


def test_resend_interval_holds_across_app_instances_sharing_the_database(
    auth: Auth, auth_factory: AuthFactory, clock: FakeClock, sender: RecordingSender
) -> None:
    other = auth_factory(sms_sender=RecordingSender())
    phone = new_phone()
    accept(auth, phone)
    clock.advance(30 * SEC)
    assert_429(other.request(phone), 30)
    assert other.sender.sent == []


def test_hourly_limit_holds_across_app_instances_sharing_the_database(
    auth: Auth, auth_factory: AuthFactory, clock: FakeClock
) -> None:
    apps = [auth, auth_factory()]
    phone = new_phone()
    clock.set(AUTH_T0)
    for i in range(5):
        clock.set(AUTH_T0 + 60 * i * SEC)
        accept(apps[i % 2], phone)
    clock.set(AUTH_T0 + 300 * SEC)
    assert_429(apps[1].request(phone), 3300)
    assert_429(auth_factory().request(phone), 3300)  # 새로 띄운 인스턴스(재시작)도 같다


ROUNDS = 5  # 경합은 타이밍에 따라 드러나므로 라운드마다 새 번호로 여러 번 확인한다
CALLS = 16


def test_concurrent_requests_for_one_number_accept_one_and_send_one_sms_per_acceptance(
    auth: Auth, auth_factory: AuthFactory
) -> None:
    other = auth_factory()
    for _ in range(ROUNDS):
        phone = new_phone()
        apps = [auth, other] * (CALLS // 2)
        results = run_concurrently([partial(a.request, phone) for a in apps])
        statuses = Counter(r.status_code for r in results)
        assert set(statuses) <= {202, 429}, statuses
        # 같은 순간의 요청이므로 다시 받기 간격(60초) 안에서 수락은 하나뿐이다.
        assert statuses[202] == 1, statuses
        assert len(auth.sender.texts_to(e164(phone))) == statuses[202]
        for r in results:
            if r.status_code == 429:
                assert_429(r)


def test_concurrent_resends_after_the_interval_accept_one_and_send_one_sms_per_acceptance(
    auth: Auth, auth_factory: AuthFactory, clock: FakeClock
) -> None:
    other = auth_factory()
    for _ in range(ROUNDS):
        phone = new_phone()
        accept(auth, phone)
        clock.advance(60 * SEC)
        apps = [auth, other] * (CALLS // 2)
        results = run_concurrently([partial(a.request, phone) for a in apps])
        statuses = Counter(r.status_code for r in results)
        assert set(statuses) <= {202, 429}, statuses
        assert statuses[202] == 1, statuses
        texts = auth.sender.texts_to(e164(phone))
        assert len(texts) == 1 + statuses[202]
        # 이 순간 수락된 인증번호 하나만 유효하다.
        assert auth.verify(phone, extract_code(texts[-1])).status_code == 200
