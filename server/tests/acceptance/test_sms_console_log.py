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
"""

from __future__ import annotations

import asyncio
import logging
import re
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
from app.security.phone import mask_phone
from app.sms import ConsoleSender
from tests.acceptance.support import (
    FakeClock,
    create_auth_app,
    dashed,
    e164,
    extract_code,
    intl,
    new_phone,
)
from tests.acceptance.support_errors import LogSpy, spy_logs
from tests.acceptance.support_log_leaks import (
    STANDARD_RECORD_ATTRS,
    assert_no_int_codes,
    mask_random_log_values,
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


def number_runs(to_e164: str) -> set[str]:
    """계약이 막는 것: `to_e164`의 숫자 4자 이상 연속 부분. 4자짜리만 찾으면 더 긴 것도 걸린다."""
    digits = "".join(c for c in to_e164 if c.isdigit())
    assert len(digits) >= 4
    return {digits[i : i + 4] for i in range(len(digits) - 3)}


def named_forms(to_e164: str) -> dict[str, str]:
    """계약 문장에 이름이 나온 형식. 실패 메시지에서 어느 형식인지 보이게 한다."""
    national = "0" + to_e164.removeprefix("+82")
    return {
        "e164": to_e164,
        "e164-no-plus": to_e164.removeprefix("+"),
        "national": national,
        "national-dashed": dashed(national),
        "intl-spaced": intl(national),
        "mask_phone": mask_phone(to_e164),
        "last-4": to_e164[-4:],
    }


# 다른 로거(예: DB 드라이버의 DEBUG)가 남기는 해시(16진수 수십 자). 무작위 글자라 번호 끝 4자리가
# 우연히 들어갈 수 있다. 32자 이상 16진수 덩어리만 표식으로 바꾼다. 번호(12자리 이하 숫자)는
# 이 모양이 아니므로 가려지지 않는다.
_LONG_HEX = re.compile(r"[0-9a-fA-F]{32,}")


def mask_random_blobs(text: str) -> str:
    return _LONG_HEX.sub("<hex>", mask_random_log_values(text))


def record_search_text(record: logging.LogRecord) -> str:
    """기록에서 검색할 글: 포맷한 메시지(예외·스택 포함), `msg`, `args`, `extra=` 필드.

    표준 `LogRecord` 속성(경로, 줄 번호, 시각, 스레드·태스크 이름)은 빼고, `msg`·`args`·예외 글은
    다시 넣는다. 계약이 정한 무작위 값(요청 id, 시각, 지속 시간)은 가린다.
    """
    formatted = logging.Formatter("%(name)s %(levelname)s %(message)s").format(record)
    extras = {k: v for k, v in record.__dict__.items() if k not in STANDARD_RECORD_ATTRS}
    parts = [
        formatted,
        repr(record.msg),
        repr(record.args),
        record.exc_text or "",
        record.stack_info or "",
        repr(extras),
    ]
    return mask_random_blobs("\n".join(parts))


def output_text(out: str, err: str) -> str:
    return mask_random_blobs(out + "\n" + err)


def find_number_parts(text: str, to_e164: str) -> list[str]:
    found = [f"{name}={form!r}" for name, form in named_forms(to_e164).items() if form in text]
    found += [f"run={run!r}" for run in sorted(number_runs(to_e164)) if run in text]
    return found


def assert_no_number_part(where: str, text: str, to_e164: str) -> None:
    found = find_number_parts(text, to_e164)
    assert found == [], f"{where}에 번호의 부분이 남음: {found}"


def assert_no_text_or_code(where: str, text: str, body: str, code: str) -> None:
    assert body not in text, f"{where}에 본문이 남음"
    assert code not in text, f"{where}에 인증번호가 남음"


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


def all_log_text(spy: LogSpy, caplog_records: Iterable[logging.LogRecord]) -> str:
    records = list(spy.records) + list(caplog_records)
    return "\n".join(record_search_text(r) for r in records)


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
    assert_no_number_part("로그", all_log_text(spy, caplog.records), to)
    assert_no_number_part("stdout/stderr", output_text(out, err), to)


def test_console_sender_send_does_not_log_the_masked_number_or_its_last_four_digits(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    to = e164(new_phone())
    capfd.readouterr()
    with spy_logs() as spy, debug_caplog(caplog):
        send_console(ConsoleSender(), to, otp_text(new_code()))
    out, err = capfd.readouterr()
    exposed = all_log_text(spy, caplog.records) + "\n" + output_text(out, err)
    assert mask_phone(to) not in exposed, "mask_phone 결과가 로그·출력에 남음"
    assert to[-4:] not in exposed, "끝 4자리가 로그·출력에 남음"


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
    assert_no_text_or_code("로그", all_log_text(spy, caplog.records), text, code)
    assert_no_text_or_code("stdout/stderr", output_text(out, err), text, code)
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
    exposed = all_log_text(spy, caplog.records) + "\n" + output_text(out, err)
    assert_no_number_part("로그·출력(첫 번호)", exposed, first)
    assert_no_number_part("로그·출력(둘째 번호)", exposed, second)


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
    exposed = all_log_text(spy, caplog.records) + "\n" + output_text(out, err)
    assert_no_number_part("로그·출력", exposed, to)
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
    text = "\n".join(record_search_text(r) for r in records)
    assert_no_number_part("app.sms 기록", text, to)
    (_, body) = sent_of(console_spy)[0]
    assert_no_text_or_code("app.sms 기록", text, body, extract_code(body))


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
    exposed = all_log_text(spy, caplog.records) + "\n" + output_text(out, err)
    assert mask_phone(to) not in exposed, "mask_phone 결과가 로그·출력에 남음"
    assert to[-4:] not in exposed, "번호 끝 4자리가 로그·출력에 남음"
    (_, body) = sent_of(console_spy)[0]
    assert_no_text_or_code("로그·출력", exposed, body, extract_code(body))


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
    exposed = all_log_text(spy, []) + "\n" + output_text(out, err)
    assert mask_phone(to) not in exposed, "mask_phone 결과가 로그·출력에 남음"
    assert to[-4:] not in exposed, "끝 4자리가 로그·출력에 남음"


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
    exposed = all_log_text(spy, []) + "\n" + output_text(out, errout)
    assert mask_phone(to) not in exposed, "mask_phone 결과가 로그·출력에 남음"
    assert to[-4:] not in exposed, "끝 4자리가 로그·출력에 남음"
