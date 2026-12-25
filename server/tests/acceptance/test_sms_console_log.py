"""계약(#618): `app.sms` 기록에 번호의 어떤 부분도 없다.

`docs/architecture/server-foundation.md` "`app.sms`":

- `ConsoleSender.send`는 `app.sms` 로거에 줄을 남길 수 있다. 그 줄과 stdout/stderr에는 번호의
  어떤 부분도 없다: E.164, 국내 형식, `mask_phone` 결과, 끝 4자리를 포함해 `to_e164`의 숫자
  4자 이상 연속 부분이 없다. 본문(`text`)과 그 안의 인증번호도 없다.
- `SMS_SENDER=console`이 운영에 잘못 설정되어도 같은 규칙이다(기록 규칙 하나로 막는다).
- 로컬에서 인증번호를 받는 방법은 그대로다: `ConsoleSender.sent`에 `(to_e164, text)`가 쌓인다.
- `SolapiSender`: 성공하면 남기지 않거나, 남긴다면 번호의 어떤 부분도(`mask_phone` 결과,
  끝 4자리 포함) 쓰지 않는다. 실패 기록에도 마스킹한 번호와 끝 4자리가 없다.

검색하는 곳: 모든 로거의 모든 레벨(DEBUG 포함) 기록과 stdout/stderr(fd 수준). 기록에서는 포맷한
메시지, `msg`, `args`, 예외·스택 글, `extra=`로 붙은 필드를 본다. 로깅 모듈이 채우는 표준 속성
(파일 경로, 줄 번호, 스레드·태스크 이름 등)은 번호와 무관한 숫자라서 4자리 검색에서 뺀다.
번호와 우연히 겹치는 값(잠금 키, 객체 주소 등)은 `support_number_leaks`가 가린다(#760).
"""

from __future__ import annotations

import asyncio
import logging
import secrets
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from app.sms import ConsoleSender
from tests.acceptance.support import (
    FakeClock,
    create_auth_app,
    e164,
    extract_code,
    new_phone,
)
from tests.acceptance.support_errors import LogSpy, spy_logs
from tests.acceptance.support_log_leaks import assert_no_int_codes
from tests.acceptance.support_number_leaks import (
    LOCK_NAMESPACE_PHONE,
    Piece,
    assert_no_last_four,
    assert_no_number_part,
    masked_text,
    output_pieces,
    phone_lock_keys,
    record_pieces,
)
from tests.acceptance.support_solapi import (
    OK_BODY,
    SAFE_BASE_URL,
    FakeSolapi,
    Reply,
    Script,
    block_real_solapi,
    make_sender,
    new_key,
    new_sender_number,
    outcome,
    raises,
    respond,
)

# ---------------------------------------------------------------- 검사 도구


def assert_no_text_or_code(where: str, pieces: Iterable[Piece], body: str, code: str) -> None:
    pieces = list(pieces)
    assert all(body not in p.raw for p in pieces), f"{where}에 본문이 남음"
    assert code not in masked_text(pieces), f"{where}에 인증번호가 남음"


def otp_text(code: str) -> str:
    return f"[Retrospect] 인증번호 {code}를 입력해 주세요."


def new_code() -> str:
    return f"{secrets.randbelow(900000) + 100000:06d}"


@contextmanager
def debug_caplog(caplog: pytest.LogCaptureFixture) -> Iterator[None]:
    """`caplog`도 DEBUG부터 모든 로거를 받게 한다(`spy_logs`와 함께 쓴다)."""
    caplog.clear()
    with caplog.at_level(logging.DEBUG), caplog.at_level(logging.DEBUG, logger="app.sms"):
        yield


def exposed_pieces(
    spy: LogSpy,
    out: str,
    err: str,
    caplog_records: Iterable[logging.LogRecord] = (),
    *,
    ports: Iterable[int] = (),
) -> list[Piece]:
    """모든 로거의 기록과 stdout/stderr. 우연히 겹치는 값은 `support_number_leaks`가 가린다."""
    ports = list(ports)
    records = [*spy.records, *caplog_records]
    return record_pieces(records, ports=ports) + output_pieces(out, err, ports=ports)


def send_console(sender: ConsoleSender, to: str, text: str) -> None:
    asyncio.run(sender.send(to, text))


# ---------------------------------------------------------------- ConsoleSender: 단위

FIXED_NUMBERS: dict[str, str] = {
    "example": "+821012345678",
    "zeros-tail": "+821020000000",
    "repeated": "+821099999999",
    "tail-equals-head": "+821082108210",
    "random": e164(new_phone()),
}


@pytest.mark.parametrize("to", list(FIXED_NUMBERS.values()), ids=list(FIXED_NUMBERS))
def test_console_sender_send_leaves_no_four_digit_run_of_the_number_in_logs_or_output(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str], to: str
) -> None:
    code = new_code()
    text = otp_text(code)
    capfd.readouterr()
    with spy_logs() as spy, debug_caplog(caplog):
        send_console(ConsoleSender(), to, text)
    out, err = capfd.readouterr()
    assert_no_number_part(exposed_pieces(spy, out, err, caplog.records), to)


def test_console_sender_send_does_not_log_the_masked_number_or_its_last_four_digits(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    to = e164(new_phone())
    capfd.readouterr()
    with spy_logs() as spy, debug_caplog(caplog):
        send_console(ConsoleSender(), to, otp_text(new_code()))
    out, err = capfd.readouterr()
    exposed = exposed_pieces(spy, out, err, caplog.records)
    assert_no_last_four(exposed, to)


def test_console_sender_send_logs_neither_the_text_nor_the_code_in_it(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    to = e164(new_phone())
    code = new_code()
    text = otp_text(code)
    capfd.readouterr()
    with spy_logs() as spy, debug_caplog(caplog):
        send_console(ConsoleSender(), to, text)
    out, err = capfd.readouterr()
    assert_no_text_or_code("로그·출력", exposed_pieces(spy, out, err, caplog.records), text, code)
    assert_no_int_codes(spy.records, [code])


def test_console_sender_sending_twice_logs_no_part_of_either_number(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    first, second = e164(new_phone()), e164(new_phone())
    sender = ConsoleSender()
    capfd.readouterr()
    with spy_logs() as spy, debug_caplog(caplog):
        send_console(sender, first, otp_text(new_code()))
        send_console(sender, second, otp_text(new_code()))
    out, err = capfd.readouterr()
    exposed = exposed_pieces(spy, out, err, caplog.records)
    assert_no_number_part(exposed, first)
    assert_no_number_part(exposed, second)


def test_console_sender_still_keeps_the_number_and_text_unchanged_in_sent() -> None:
    to = e164(new_phone())
    code = new_code()
    text = otp_text(code)
    sender = ConsoleSender()
    send_console(sender, to, text)
    assert sender.sent == [(to, text)]
    assert extract_code(sender.sent[0][1]) == code


_SUBSCRIBER = st.text(alphabet="0123456789", min_size=8, max_size=8)
_CODE = st.integers(min_value=0, max_value=999_999).map(lambda n: f"{n:06d}")


@settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(subscriber=_SUBSCRIBER, code=_CODE)
@example(subscriber="12345678", code="482913")
@example(subscriber="00000000", code="000000")
@example(subscriber="82108210", code="821082")
@example(subscriber="00048200", code="000000")  # #760: CI에서 객체 주소와 겹친 두 번호
@example(subscriber="70100000", code="000000")
def test_for_any_plus8210_number_console_sender_logs_no_part_of_the_number_nor_the_code(
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
    subscriber: str,
    code: str,
) -> None:
    to = "+8210" + subscriber
    text = otp_text(code)
    sender = ConsoleSender()
    capfd.readouterr()
    with spy_logs() as spy, debug_caplog(caplog):
        send_console(sender, to, text)
    out, err = capfd.readouterr()
    exposed = exposed_pieces(spy, out, err, caplog.records)
    assert_no_number_part(exposed, to)
    assert_no_text_or_code("로그·출력", exposed, text, code)
    assert sender.sent == [(to, text)]


# ---------------------------------------------------------------- 기본 앱: SMS_SENDER=console

CONSOLE_VALUES: dict[str, str] = {
    "lower": "console",
    "upper": "CONSOLE",
    "mixed": "cOnSoLe",
    "padded": "  Console\t",
    "crlf-padded": "\r\nCONSOLE\r\n",
}


class ConsoleSpy:
    """진짜 `ConsoleSender.send`를 그대로 부르고, 불린 인스턴스만 모은다(동작은 바꾸지 않는다)."""

    def __init__(self) -> None:
        self.instances: list[ConsoleSender] = []


@pytest.fixture
def console_spy(monkeypatch: pytest.MonkeyPatch) -> ConsoleSpy:
    spy = ConsoleSpy()
    original = ConsoleSender.send

    async def send(self: ConsoleSender, to_e164: str, text: str) -> None:
        if all(i is not self for i in spy.instances):
            spy.instances.append(self)
        await original(self, to_e164, text)

    monkeypatch.setattr(ConsoleSender, "send", send)
    return spy


def sent_of(spy: ConsoleSpy) -> list[tuple[str, str]]:
    return [item for sender in spy.instances for item in sender.sent]


@pytest.mark.parametrize("value", list(CONSOLE_VALUES.values()), ids=list(CONSOLE_VALUES))
def test_console_default_app_otp_request_leaves_no_part_of_the_number_in_app_sms_logs(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    console_spy: ConsoleSpy,
    value: str,
) -> None:
    monkeypatch.setenv("SMS_SENDER", value)
    phone = new_phone()
    to = e164(phone)
    app = create_auth_app(clock=FakeClock())
    with spy_logs() as spy, debug_caplog(caplog), TestClient(app) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    assert [t for t, _ in sent_of(console_spy)] == [to], "진짜 ConsoleSender로 보내야 한다"
    records = [r for r in [*spy.records, *caplog.records] if r.name == "app.sms"]
    pieces = record_pieces(records)
    assert_no_number_part(pieces, to)
    (_, body) = sent_of(console_spy)[0]
    assert_no_text_or_code("app.sms 기록", pieces, body, extract_code(body))


@pytest.mark.parametrize("value", list(CONSOLE_VALUES.values()), ids=list(CONSOLE_VALUES))
def test_console_default_app_otp_request_leaves_no_last_four_digits_in_any_log_or_output(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
    console_spy: ConsoleSpy,
    value: str,
) -> None:
    monkeypatch.setenv("SMS_SENDER", value)
    phone = new_phone()
    to = e164(phone)
    capfd.readouterr()
    app = create_auth_app(clock=FakeClock())
    with spy_logs() as spy, debug_caplog(caplog), TestClient(app) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    out, err = capfd.readouterr()
    assert r.status_code == 202, r.text
    assert [t for t, _ in sent_of(console_spy)] == [to]
    exposed = exposed_pieces(spy, out, err, caplog.records)
    assert_no_last_four(exposed, to)
    # 번호 잠금의 키는 phone_hash에서 나온다(overview). 비었으면 기록 모양이 바뀐 것이다
    keys = phone_lock_keys(spy.records)
    assert keys and all(keys.values()), "번호 잠금의 키가 phone_hash에서 나오지 않음"
    (_, body) = sent_of(console_spy)[0]
    assert_no_text_or_code("로그·출력", exposed, body, extract_code(body))


# 끝 네 자리가 로그의 무관한 값과 반드시 겹치는 번호(#760). 고치기 전에는 늘 실패했다.
COLLIDING_TAILS: dict[str, str] = {
    "lock-namespace-head": str(LOCK_NAMESPACE_PHONE)[:4],
    "lock-namespace-tail": str(LOCK_NAMESPACE_PHONE)[-4:],
    "clock-year": f"{FakeClock().now.year:04d}",
}


@pytest.mark.parametrize("tail", list(COLLIDING_TAILS.values()), ids=list(COLLIDING_TAILS))
def test_a_number_that_collides_with_a_lock_key_or_the_clock_year_is_not_a_leak(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
    tail: str,
) -> None:
    monkeypatch.setenv("SMS_SENDER", "console")
    phone = "0105555" + tail
    capfd.readouterr()
    app = create_auth_app(clock=FakeClock())
    with spy_logs() as spy, debug_caplog(caplog), TestClient(app) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    out, err = capfd.readouterr()
    assert r.status_code == 202, r.text
    exposed = exposed_pieces(spy, out, err, caplog.records)
    # 헛되이 통과하지 않는다: 가리기 전 글에는 그 네 자리가 정말 있다
    assert any(tail in p.raw for p in exposed)
    assert_no_last_four(exposed, e164(phone))


def test_console_default_app_still_lets_a_local_developer_read_the_code_from_sent(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_spy: ConsoleSpy
) -> None:
    monkeypatch.setenv("SMS_SENDER", "console")
    phone = new_phone()
    with TestClient(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
        assert r.status_code == 202, r.text
        sent = sent_of(console_spy)
        assert len(sent) == 1
        to, body = sent[0]
        assert to == e164(phone)
        v = client.post("/auth/otp/verify", json={"phone": phone, "code": extract_code(body)})
    assert v.status_code == 200, v.text


# ---------------------------------------------------------------- SolapiSender


@pytest.fixture
def no_real_solapi(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    with block_real_solapi(monkeypatch) as blocked:
        yield blocked


@pytest.fixture
def fake() -> Iterator[FakeSolapi]:
    server = FakeSolapi()
    try:
        yield server
    finally:
        server.close()


def port_of(server: FakeSolapi) -> int:
    port = httpx.URL(server.url).port
    assert port is not None
    return port


def _solapi(**kw: Any) -> Any:
    return make_sender(new_key(32), new_key(40), new_sender_number(), **kw)


def test_a_successful_solapi_send_logs_no_masked_number_and_no_last_four_digits(
    no_real_solapi: list[str], fake: FakeSolapi, capfd: pytest.CaptureFixture[str]
) -> None:
    to = e164(new_phone())
    fake.default = Reply.of_json(OK_BODY)
    capfd.readouterr()
    with spy_logs() as spy:
        assert outcome(_solapi(base_url=fake.url), to, otp_text(new_code())) is None
    out, err = capfd.readouterr()
    exposed = exposed_pieces(spy, out, err, ports=[port_of(fake)])
    assert_no_last_four(exposed, to)


@pytest.mark.parametrize("reason", ["connect", "timeout", "http_status", "rejected", "transport"])
def test_a_failed_solapi_send_logs_no_masked_number_and_no_last_four_digits(
    no_real_solapi: list[str], capfd: pytest.CaptureFixture[str], reason: str
) -> None:
    to = e164(new_phone())
    mark = f"solapi-body-{secrets.token_hex(8)}"
    step = {
        "connect": [raises(httpx.ConnectError, mark)] * 2,
        "timeout": [raises(httpx.ReadTimeout, mark)],
        "http_status": [respond(500, json_body={"errorCode": "Bad"})],
        "rejected": [respond(200, json_body={"failedMessageList": [{"statusCode": "Bad"}]})],
        "transport": [raises(httpx.ReadError, mark)],
    }[reason]
    script = Script(*step)
    capfd.readouterr()
    with spy_logs() as spy:
        err = outcome(_solapi(base_url=SAFE_BASE_URL, transport=script.transport), to, "본문")
    out, errout = capfd.readouterr()
    assert err is not None
    assert getattr(err, "reason", None) == reason
    exposed = exposed_pieces(spy, out, errout)
    assert_no_last_four(exposed, to)
