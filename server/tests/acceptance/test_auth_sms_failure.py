"""계약: `docs/architecture/contracts/auth.md` `POST /auth/otp/request` — 문자 발송 실패 (212b1ee).

`sms_sender.send`가 예외를 올리면 `503 unavailable`. 이 요청은 수락으로 센다.
새 인증번호는 발급된 것으로 보고(이전 인증번호는 무효),
다시 받기 간격과 시간당·하루 횟수에 들어간다.
응답과 로그에 번호 원문, 인증번호, 문자 본문, 예외 메시지를 넣지 않는다.

흉내 sender는 예외를 올리기 전에 받은 `(to_e164, text)`를 기록한다. 그래서 "발급된 것으로 본다"를
그 text 안의 인증번호로 확인할 수 있다.
"""

from __future__ import annotations

import logging
import secrets
from datetime import timedelta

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
    extract_code,
    new_phone,
    phone_leak_forms,
)
from tests.acceptance.support_log_leaks import assert_no_int_codes, mask_random_log_values
from tests.acceptance.test_auth_leaks import capture_every_logger, record_text

SEC = timedelta(seconds=1)
UNAVAILABLE = {"error": "unavailable"}


class FlakySender(RecordingSender):
    """`fail`이 참이면 받은 내용을 기록한 뒤 예외를 올린다.

    예외 메시지에 번호·본문·표식을 담아, 그 메시지가 새는지 확인할 수 있게 한다.
    """

    def __init__(self) -> None:
        super().__init__()
        self.fail = True
        self.marker = f"smsgw-secret-{secrets.token_hex(8)}"

    async def send(self, to_e164: str, text: str) -> None:
        await super().send(to_e164, text)
        if self.fail:
            raise RuntimeError(f"{self.marker}: gateway rejected {to_e164} body={text!r}")


@pytest.fixture
def flaky() -> FlakySender:
    return FlakySender()


@pytest.fixture
def app(auth_factory: AuthFactory, flaky: FlakySender) -> Auth:
    return auth_factory(sms_sender=flaky)


def assert_unavailable(r: httpx.Response) -> None:
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE


def assert_429(r: httpx.Response, retry_after: int) -> None:
    assert r.status_code == 429, r.text
    assert r.json() == {"error": "too_many_requests"}
    assert r.headers.get("retry-after") == str(retry_after)


def failed_request(app: Auth, flaky: FlakySender, phone: str) -> str:
    """발송이 실패하는 요청을 보내 503을 확인하고, sender가 받은 인증번호를 돌려준다."""
    before = len(flaky.texts_to(e164(phone)))
    flaky.fail = True
    assert_unavailable(app.request(phone))
    texts = flaky.texts_to(e164(phone))
    assert len(texts) == before + 1, "발송은 한 번 시도된다"
    return extract_code(texts[-1])


def test_sms_send_failure_returns_503_unavailable(app: Auth, flaky: FlakySender) -> None:
    failed_request(app, flaky, new_phone())


def test_the_code_of_a_failed_send_counts_as_issued_and_verifies(
    app: Auth, flaky: FlakySender
) -> None:
    phone = new_phone()
    code = failed_request(app, flaky, phone)
    r = app.verify(phone, code)
    assert r.status_code == 200, r.text


def test_a_failed_send_invalidates_the_previous_code(
    app: Auth, flaky: FlakySender, clock: FakeClock
) -> None:
    phone = new_phone()
    flaky.fail = False
    first = app.issue(phone)
    clock.advance(60 * SEC)
    second = failed_request(app, flaky, phone)
    if first != second:
        r = app.verify(phone, first)
        assert r.status_code == 400
        assert r.json() == {"error": "invalid_code"}
    assert app.verify(phone, second).status_code == 200


@pytest.mark.parametrize(("elapsed", "retry_after"), [(0, 60), (1, 59), (59, 1)])
def test_a_request_within_60_seconds_after_a_failed_send_is_429_and_sends_nothing(
    app: Auth, flaky: FlakySender, clock: FakeClock, elapsed: int, retry_after: int
) -> None:
    phone = new_phone()
    failed_request(app, flaky, phone)
    clock.advance(elapsed * SEC)
    flaky.fail = False
    assert_429(app.request(phone), retry_after)
    assert len(flaky.texts_to(e164(phone))) == 1


def test_a_request_60_seconds_after_a_failed_send_is_accepted(
    app: Auth, flaky: FlakySender, clock: FakeClock
) -> None:
    phone = new_phone()
    failed_request(app, flaky, phone)
    clock.advance(60 * SEC)
    flaky.fail = False
    assert app.request(phone).status_code == 202


def test_failed_sends_count_toward_the_hourly_limit(
    app: Auth, flaky: FlakySender, clock: FakeClock
) -> None:
    phone = new_phone()
    for i in range(10):  # 계약 f75e36d(#76): 시간당 10번
        clock.set(AUTH_T0 + 60 * i * SEC)
        failed_request(app, flaky, phone)
    clock.set(AUTH_T0 + 600 * SEC)
    flaky.fail = False
    assert_429(app.request(phone), 3000)
    assert len(flaky.texts_to(e164(phone))) == 10


def test_failed_sends_count_toward_the_daily_limit(
    app: Auth, flaky: FlakySender, clock: FakeClock
) -> None:
    phone = new_phone()
    # 계약 f75e36d(#76): 하루 20번. 첫 시간 10번(0-540초), 둘째 시간 10번(3600-4140초).
    times = [60 * i for i in range(10)] + [3600 + 60 * i for i in range(10)]
    for i, s in enumerate(times):
        clock.set(AUTH_T0 + s * SEC)
        if i % 2:  # 성공과 실패를 섞는다
            flaky.fail = False
            assert app.request(phone).status_code == 202
        else:
            failed_request(app, flaky, phone)
    clock.set(AUTH_T0 + 7200 * SEC)
    flaky.fail = False
    assert_429(app.request(phone), 86400 - 7200)
    assert len(flaky.texts_to(e164(phone))) == 20


def test_a_failed_send_leaks_no_number_code_text_or_exception_message(
    app: Auth,
    flaky: FlakySender,
    clock: FakeClock,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
) -> None:
    caplog.set_level(logging.DEBUG)
    phone = new_phone()
    with capture_every_logger() as spy:
        failed_request(app, flaky, phone)
        clock.advance(60 * SEC)
        failed_request(app, flaky, phone)
    out, err = capfd.readouterr()
    forbidden = {form: "번호 원문" for form in phone_leak_forms(phone)}
    for _, t in flaky.sent:
        forbidden[t] = "문자 본문"
        forbidden[extract_code(t)] = "인증번호"
    forbidden[flaky.marker] = "예외 메시지"
    forbidden["gateway rejected"] = "예외 메시지"

    # 응답 헤더·표준 출력 줄의 요청 id·시각(무작위 숫자)은 가린다(#80).
    exposed_responses = mask_random_log_values(
        "\n".join(
            f"{r.status_code}\n{sorted(r.headers.multi_items())}\n{r.text}" for r in app.history
        )
    )
    logs = "\n".join(
        [record_text(r) for r in [*caplog.records, *spy.records]]
        + [mask_random_log_values(out), mask_random_log_values(err)]
    )
    for secret, kind in forbidden.items():
        assert secret not in exposed_responses, f"{kind}가 응답에 나옴"
        assert secret not in logs, f"{kind}가 로그/출력에 나옴"
    # 정수로 남긴 인증번호(앞자리 0이 사라진 `12345`)는 문자열 검색에 걸리지 않는다(#55).
    assert_no_int_codes([*caplog.records, *spy.records], [extract_code(t) for _, t in flaky.sent])
