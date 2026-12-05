"""계약(#64): `app.sms.SolapiSender.send`와 `SmsSendError`.

`docs/architecture/server-foundation.md` "`app.sms`":
- 시도마다 HTTP 요청 정확히 하나: `POST {base_url}/messages/v4/send-many/detail`,
  `Content-Type: application/json`, 본문 `{"messages": [{"to", "from", "text", "type": "SMS"}]}`만.
- 인증 헤더 `HMAC-SHA256 apiKey=, date=, salt=, signature=`. 서명은 HMAC-SHA256(secret, date+salt).
- 성공 판정(200, JSON 객체, `failedMessageList` 없음/null/빈 배열)과 실패 `reason` 표.
- 시도 하나는 `timeout_seconds` 안에 끝난다. 연결을 못 맺은 경우만 한 번 더(최대 두 번).
- 실패하면 `app.sms` WARNING 한 줄(reason, 상태 코드, 안전한 오류 이름만).
- 로그·예외·stdout/stderr 어디에도 번호, 본문, 인증번호, 키, 시크릿, 서명, 응답 본문이 없다.

실제 솔라피에는 요청하지 않는다(`support_solapi` 머리말). 모든 테스트가 `no_real_solapi`를 쓴다.
"""

from __future__ import annotations

import asyncio
import logging
import secrets
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import new_phone, phone_leak_forms
from tests.acceptance.support_errors import LogSpy, spy_logs
from tests.acceptance.support_log_leaks import assert_no_int_codes
from tests.acceptance.support_solapi import (
    OK_BODY,
    PATH,
    SAFE_BASE_URL,
    FakeSolapi,
    Reply,
    Script,
    block_real_solapi,
    closed_port_url,
    exception_text,
    make_sender,
    new_key,
    new_sender_number,
    outcome,
    raises,
    raises_any,
    respond,
    sms_module,
    stall,
    verify_attempt,
)

# ---------------------------------------------------------------- 공용 준비


@pytest.fixture(autouse=True)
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


class Creds:
    """실행마다 다른 키·시크릿·발신번호."""

    def __init__(self) -> None:
        self.key = new_key(32)
        self.secret = new_key(40)
        self.number = new_sender_number()


@pytest.fixture
def creds() -> Creds:
    return Creds()


def new_code() -> str:
    return f"{secrets.randbelow(900000) + 100000:06d}"


def otp_text(code: str) -> str:
    return f"[Retrospect] 인증번호 {code}를 입력해 주세요."


def via_script(creds: Creds, script: Script, **kw: Any) -> Any:
    return make_sender(
        creds.key,
        creds.secret,
        creds.number,
        base_url=SAFE_BASE_URL,
        transport=script.transport,
        **kw,
    )


def via_fake(creds: Creds, fake: FakeSolapi, **kw: Any) -> Any:
    return make_sender(creds.key, creds.secret, creds.number, base_url=fake.url, **kw)


def assert_send_error(err: BaseException | None, reason: str) -> None:
    error_type = sms_module().SmsSendError
    assert isinstance(err, error_type), f"SmsSendError여야 한다: {type(err).__name__}"
    assert isinstance(err, Exception)
    got: Any = getattr(err, "reason", None)
    assert got == reason, got
    assert str(err) == reason
    assert err.__cause__ is None, "HTTP 라이브러리 예외를 __cause__로 연결하지 않는다"
    assert err.__context__ is None, "HTTP 라이브러리 예외를 __context__로 연결하지 않는다"


def sms_warnings(spy: LogSpy) -> list[logging.LogRecord]:
    return spy.app_at_least_warning()


def assert_one_sms_warning(spy: LogSpy, reason: str) -> str:
    lines = sms_warnings(spy)
    shown = [(r.name, r.levelname, r.getMessage()) for r in lines]
    assert len(lines) == 1, f"`app` 아래 WARNING 이상은 정확히 한 줄: {shown}"
    rec = lines[0]
    assert rec.name == "app.sms", shown
    assert rec.levelno == logging.WARNING, shown
    assert rec.exc_info is None and rec.exc_text is None and rec.stack_info is None, shown
    msg = rec.getMessage()
    assert reason in msg, shown
    return msg


VALID_TO = "+821012345678"


# ---------------------------------------------------------------- 요청 모양


def test_send_posts_exactly_one_json_request_of_the_contract_shape_to_base_url(
    fake: FakeSolapi, creds: Creds
) -> None:
    national = new_phone()
    text = otp_text(new_code())
    sender = via_fake(creds, fake)
    assert outcome(sender, "+82" + national[1:], text) is None
    seen = fake.seen()
    assert len(seen) == 1
    a = seen[0]
    assert a.method == "POST"
    assert a.target == PATH, "경로는 정확히 /messages/v4/send-many/detail(질의 없음)"
    content_types = a.header("Content-Type")
    assert len(content_types) == 1
    assert content_types[0].split(";")[0].strip().lower() == "application/json", content_types
    assert a.json() == {
        "messages": [{"to": national, "from": creds.number, "text": text, "type": "SMS"}]
    }


def test_the_default_base_url_is_api_solapi_com_and_a_given_transport_carries_every_request(
    creds: Creds, no_real_solapi: list[str]
) -> None:
    script = Script()
    sender = make_sender(creds.key, creds.secret, creds.number, transport=script.transport)
    assert outcome(sender, VALID_TO, "x") is None
    assert [a.target for a in script.attempts] == ["https://api.solapi.com" + PATH]
    assert no_real_solapi == [], "transport를 주면 실제 이름 풀이도 하지 않는다"


def test_the_sender_number_is_sent_without_hyphens_and_credentials_without_blanks(
    fake: FakeSolapi, creds: Creds
) -> None:
    number = "010-" + creds.number[3:7] + "-" + creds.number[7:]
    sender = make_sender(
        f" \t{creds.key}\n", f"\r\n{creds.secret} ", f" {number}\t", base_url=fake.url
    )
    assert outcome(sender, VALID_TO, "x") is None
    (a,) = fake.seen()
    assert a.json()["messages"][0]["from"] == "010" + creds.number[3:]
    verify_attempt(a, api_key=creds.key, api_secret=creds.secret)


@pytest.mark.parametrize(
    "text",
    [
        "[Retrospect] 인증번호 012345",
        "",
        "  앞뒤 공백 \n줄바꿈\t탭  ",
        '따옴표 " \\ 역슬래시 </script> & %s {0}',
        "이모지 \U0001f384 결합 e\u0301 전각 \uff21\uff22\uff23",
        "가" * 200,
    ],
    ids=["otp", "empty", "blanks", "json-special", "unicode", "long"],
)
def test_text_is_sent_unchanged(creds: Creds, text: str) -> None:
    script = Script()
    assert outcome(via_script(creds, script), VALID_TO, text) is None
    (a,) = script.attempts
    assert a.json()["messages"][0]["text"] == text


@pytest.mark.parametrize(
    ("suffix", "prefix"),
    [("/", ""), ("//", ""), ("/pre", "/pre"), ("/pre/", "/pre"), ("/pre/fix//", "/pre/fix")],
    ids=["slash", "two-slashes", "prefix", "prefix-slash", "nested-prefix-slashes"],
)
def test_trailing_slashes_of_base_url_are_dropped_and_its_path_prefix_is_kept(
    fake: FakeSolapi, creds: Creds, suffix: str, prefix: str
) -> None:
    sender = make_sender(creds.key, creds.secret, creds.number, base_url=fake.url + suffix)
    assert outcome(sender, VALID_TO, "x") is None
    assert [a.target for a in fake.seen()] == [prefix + PATH]


# ---------------------------------------------------------------- 인증 헤더


def test_authorization_header_has_the_contract_form_and_a_verifiable_signature(
    fake: FakeSolapi, creds: Creds, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 로컬 시간대를 KST로 바꿔, 구현이 UTC가 아닌 로컬 시각을 쓰면 date가 9시간 어긋나게 한다.
    monkeypatch.setenv("TZ", "Asia/Seoul")
    time.tzset()
    try:
        before = datetime.now(UTC).replace(microsecond=0)
        assert outcome(via_fake(creds, fake), VALID_TO, "x") is None
        after = datetime.now(UTC)
    finally:
        monkeypatch.undo()
        time.tzset()
    (a,) = fake.seen()
    auth = verify_attempt(a, api_key=creds.key, api_secret=creds.secret)
    sent_at = datetime.strptime(auth["date"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
    assert before - timedelta(seconds=1) <= sent_at <= after + timedelta(seconds=1), (
        "date는 보내는 순간의 UTC 시각(초 단위)",
        auth["date"],
    )


def test_each_send_uses_a_fresh_salt_and_signature(creds: Creds) -> None:
    script = Script()
    sender = via_script(creds, script)

    async def go() -> None:
        for _ in range(3):
            await sender.send(VALID_TO, "x")

    asyncio.run(go())
    auths = [verify_attempt(a, api_key=creds.key, api_secret=creds.secret) for a in script.attempts]
    assert len({x["salt"] for x in auths}) == 3, "salt는 시도마다 새로 뽑는다"
    assert len({x["signature"] for x in auths}) == 3


def test_the_api_secret_appears_nowhere_in_the_request(fake: FakeSolapi, creds: Creds) -> None:
    assert outcome(via_fake(creds, fake), VALID_TO, otp_text(new_code())) is None
    (a,) = fake.seen()
    assert creds.secret not in a.raw(), "시크릿이 요청(경로·헤더·본문)에 들어 있다"


# ---------------------------------------------------------------- 성공 판정


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        ({}, "application/json"),
        ({"failedMessageList": None}, "application/json"),
        ({"failedMessageList": []}, "application/json"),
        (OK_BODY, "application/json"),
        (OK_BODY, "text/plain"),
    ],
    ids=["no-key", "null", "empty-list", "solapi-like", "not-json-content-type"],
)
def test_status_200_with_a_json_object_and_no_failed_messages_is_success(
    fake: FakeSolapi, creds: Creds, body: dict[str, Any], content_type: str
) -> None:
    fake.default = Reply.of_json(body, content_type=content_type)
    with spy_logs() as spy:
        result = outcome(via_fake(creds, fake), VALID_TO, "x")
    assert result is None
    assert sms_warnings(spy) == []
    assert len(fake.seen()) == 1


@pytest.mark.parametrize(
    "failed",
    [
        [{"to": "01000000000", "statusCode": "3059"}],
        [None],
        [{}],
        {},
        {"0": {"statusCode": "3059"}},
        "",
        "none",
        0,
        False,
        True,
    ],
    ids=["one-failed", "null-item", "empty-item", "object", "keyed-object", "empty-str", "str",
         "zero", "false", "true"],
)  # fmt: skip
def test_200_json_object_with_a_non_empty_or_non_list_failed_message_list_is_rejected(
    creds: Creds, failed: object
) -> None:
    script = Script(respond(200, json_body={**OK_BODY, "failedMessageList": failed}))
    err = outcome(via_script(creds, script), VALID_TO, "x")
    assert_send_error(err, "rejected")
    assert len(script.attempts) == 1


@pytest.mark.parametrize(
    "content",
    [b"", b"ok", b"<html>bad gateway</html>", b"[]", b"[{}]", b'"ok"', b"1", b"null", b"true",
     b'{"failedMessageList": [', b"\xff\xfe{}"],
    ids=["empty", "plain", "html", "array", "array-of-object", "string", "number", "null", "true",
         "truncated", "not-utf8"],
)  # fmt: skip
def test_200_whose_body_is_not_a_json_object_is_bad_response(creds: Creds, content: bytes) -> None:
    script = Script(respond(200, content=content))
    err = outcome(via_script(creds, script), VALID_TO, "x")
    assert_send_error(err, "bad_response")
    assert len(script.attempts) == 1


@pytest.mark.parametrize(
    "status", [201, 202, 204, 301, 302, 400, 401, 403, 404, 429, 500, 502, 503]
)
def test_any_status_other_than_200_is_http_status_and_is_not_retried_or_followed(
    fake: FakeSolapi, creds: Creds, status: int
) -> None:
    fake.default = Reply.of_json(OK_BODY, status=status, headers={"Location": PATH})
    err = outcome(via_fake(creds, fake), VALID_TO, "x")
    assert_send_error(err, "http_status")
    time.sleep(0.2)
    assert len(fake.seen()) == 1, "응답을 받았으면 다시 보내지 않는다(리다이렉트도 따라가지 않는다)"


# ---------------------------------------------------------------- 받는 번호


@pytest.mark.parametrize(
    "to",
    [
        "", "+82", "+8210123456", "+82101234567890", "+821012345678 ", " +821012345678",
        "+821012345678\n", "01012345678", "821012345678", "+8201012345678x", "+1 2025550123",
        "+12025550123", "+82 10 1234 5678", "+82-10-1234-5678",
        "+82\uff11\uff10\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18",
        "+82\u0661\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668",
        "\uff0b821012345678", "+83101234567",
    ],
    ids=["empty", "prefix-only", "8-digits", "12-digits", "trailing-space", "leading-space",
         "trailing-newline", "domestic", "no-plus", "letter", "us-spaced", "us", "spaced",
         "dashed", "fullwidth-digits", "arabic-indic-digits", "fullwidth-plus", "other-country"],
)  # fmt: skip
def test_a_recipient_that_is_not_plus82_and_9_to_10_ascii_digits_is_invalid_recipient_without_any_request(  # noqa: E501
    creds: Creds, to: str
) -> None:
    script = Script()
    err = outcome(via_script(creds, script), to, "x")
    assert_send_error(err, "invalid_recipient")
    assert script.attempts == [], "HTTP 요청을 보내지 않는다"


@pytest.mark.parametrize(
    ("to", "domestic"),
    [("+82212345678", "0212345678"), ("+821012345678", "01012345678")],
    ids=["9-digits", "10-digits"],
)
def test_plus82_is_replaced_by_0_for_9_and_10_digit_numbers(
    creds: Creds, to: str, domestic: str
) -> None:
    script = Script()
    assert outcome(via_script(creds, script), to, "x") is None
    assert script.attempts[0].json()["messages"][0]["to"] == domestic


# ---------------------------------------------------------------- 시간 제한


def test_a_server_that_does_not_answer_within_timeout_seconds_is_timeout_after_one_attempt(
    fake: FakeSolapi, creds: Creds
) -> None:
    fake.default = Reply(delay=10.0)
    started = time.monotonic()
    err = outcome(via_fake(creds, fake, timeout_seconds=0.5), VALID_TO, "x")
    elapsed = time.monotonic() - started
    assert_send_error(err, "timeout")
    assert elapsed < 0.5 + 1.5, f"시도는 timeout_seconds 안에 끝나야 한다: {elapsed:.2f}s"
    time.sleep(0.3)
    assert len(fake.seen()) == 1, "연결 뒤 시간 초과는 다시 시도하지 않는다"


def test_a_response_that_trickles_past_timeout_seconds_is_timeout(
    fake: FakeSolapi, creds: Creds
) -> None:
    # 바이트가 계속 오므로 "읽기 한 번당" 시간 제한으로는 끝나지 않는다.
    # 시도 전체가 제한 안이어야 한다.
    fake.default = Reply(trickle=0.1)
    started = time.monotonic()
    err = outcome(via_fake(creds, fake, timeout_seconds=0.8), VALID_TO, "x")
    elapsed = time.monotonic() - started
    assert_send_error(err, "timeout")
    assert elapsed < 0.8 + 1.5, f"시도 전체(응답 받기 포함)가 timeout_seconds 안: {elapsed:.2f}s"
    time.sleep(0.3)
    assert len(fake.seen()) == 1


def test_a_response_within_timeout_seconds_is_not_a_timeout(fake: FakeSolapi, creds: Creds) -> None:
    fake.default = Reply(delay=0.3)
    assert outcome(via_fake(creds, fake, timeout_seconds=2.0), VALID_TO, "x") is None


@pytest.mark.parametrize("exc", [httpx.ReadTimeout, httpx.WriteTimeout], ids=["read", "write"])
def test_a_timeout_after_connecting_is_timeout_and_not_retried(
    creds: Creds, exc: type[httpx.RequestError]
) -> None:
    script = Script(raises(exc, "slow"), respond())
    err = outcome(via_script(creds, script), VALID_TO, "x")
    assert_send_error(err, "timeout")
    assert len(script.attempts) == 1


# ---------------------------------------------------------------- 재시도


@pytest.mark.parametrize(
    "first", [httpx.ConnectError, httpx.ConnectTimeout], ids=["refused", "connect-timeout"]
)
def test_a_first_attempt_that_could_not_connect_is_retried_once_with_a_new_signature(
    creds: Creds, first: type[httpx.RequestError]
) -> None:
    script = Script(raises(first, "no route"), respond())
    assert outcome(via_script(creds, script), VALID_TO, "x") is None
    assert len(script.attempts) == 2
    one, two = (
        verify_attempt(a, api_key=creds.key, api_secret=creds.secret) for a in script.attempts
    )
    assert one["salt"] != two["salt"], "두 번째 시도는 새 salt"
    assert one["signature"] != two["signature"], "두 번째 시도는 새 signature"
    assert script.attempts[0].json() == script.attempts[1].json()


@pytest.mark.parametrize(
    ("first", "second"),
    [
        (httpx.ConnectError, httpx.ConnectError),
        (httpx.ConnectError, httpx.ConnectTimeout),
        (httpx.ConnectTimeout, httpx.ConnectError),
        (httpx.ConnectTimeout, httpx.ConnectTimeout),
    ],
    ids=["refused-refused", "refused-timeout", "timeout-refused", "timeout-timeout"],
)
def test_two_attempts_that_could_not_connect_are_connect_and_there_is_no_third(
    creds: Creds, first: type[httpx.RequestError], second: type[httpx.RequestError]
) -> None:
    script = Script(raises(first, "a"), raises(second, "b"), respond())
    err = outcome(via_script(creds, script), VALID_TO, "x")
    assert_send_error(err, "connect")
    assert len(script.attempts) == 2


@pytest.mark.parametrize(
    ("second", "reason"),
    [
        (respond(500), "http_status"),
        (respond(200, content=b"nope"), "bad_response"),
        (respond(200, json_body={"failedMessageList": [{"statusCode": "3059"}]}), "rejected"),
        (raises(httpx.ReadTimeout, "slow"), "timeout"),
        (raises(httpx.ReadError, "reset"), "transport"),
    ],
    ids=["http-status", "bad-response", "rejected", "timeout", "transport"],
)
def test_after_one_connect_failure_the_second_attempt_decides_the_reason(
    creds: Creds, second: Any, reason: str
) -> None:
    script = Script(raises(httpx.ConnectError, "refused"), second, respond())
    err = outcome(via_script(creds, script), VALID_TO, "x")
    assert_send_error(err, reason)
    assert len(script.attempts) == 2


@pytest.mark.parametrize(
    "first",
    [
        respond(500),
        respond(503),
        respond(429),
        respond(200, content=b"<html>"),
        respond(200, json_body={"failedMessageList": [{"statusCode": "3059"}]}),
        raises(httpx.ReadTimeout, "slow"),
        raises(httpx.WriteTimeout, "slow"),
        raises(httpx.ReadError, "reset"),
        raises(httpx.WriteError, "broken pipe"),
        raises(httpx.RemoteProtocolError, "server disconnected"),
        raises(httpx.LocalProtocolError, "bad request"),
    ],
    ids=["500", "503", "429", "bad-response", "rejected", "read-timeout", "write-timeout",
         "read-error", "write-error", "remote-protocol", "local-protocol"],
)  # fmt: skip
def test_failures_that_may_have_reached_solapi_are_not_retried(creds: Creds, first: Any) -> None:
    script = Script(first, respond())
    err = outcome(via_script(creds, script), VALID_TO, "x")
    assert isinstance(err, sms_module().SmsSendError), "두 번째 시도(성공)로 넘어가면 안 된다"
    assert getattr(err, "reason", None) != "connect"
    assert len(script.attempts) == 1


TRANSPORT_FAILURES: dict[str, Any] = {
    "read-error": raises(httpx.ReadError, "boom"),
    "write-error": raises(httpx.WriteError, "boom"),
    "remote-protocol": raises(httpx.RemoteProtocolError, "boom"),
    "local-protocol": raises(httpx.LocalProtocolError, "boom"),
    "pool-timeout": raises(httpx.PoolTimeout, "boom"),
    "proxy-error": raises(httpx.ProxyError, "boom"),
    "not-httpx-runtime": raises_any(RuntimeError("boom")),
    "not-httpx-connection-refused": raises_any(ConnectionRefusedError("boom")),
    "not-httpx-value": raises_any(ValueError("boom")),
}


@pytest.mark.parametrize("failure", list(TRANSPORT_FAILURES.values()), ids=list(TRANSPORT_FAILURES))
def test_any_other_exception_from_the_transport_is_transport_and_not_retried(
    creds: Creds, failure: Any
) -> None:
    # 계약(de14598): PoolTimeout, ProxyError, httpx 예외가 아닌 예외(OSError 포함)도 `transport`.
    # 재시도는 httpx.ConnectError·ConnectTimeout일 때만이다.
    script = Script(failure, respond())
    assert_send_error(outcome(via_script(creds, script), VALID_TO, "x"), "transport")
    assert len(script.attempts) == 1


def test_an_attempt_held_past_timeout_seconds_at_any_stage_is_timeout_and_not_retried(
    creds: Creds,
) -> None:
    # transport가 응답도 예외도 없이 붙잡는다: httpx의 단계별 시간 제한이 닿지 않는다.
    # 계약(de14598): 시도 전체 제한으로 끊긴 시도는 어느 단계든 `timeout`, 재시도 없음.
    script = Script(stall(10.0), respond())
    started = time.monotonic()
    err = outcome(via_script(creds, script, timeout_seconds=0.5), VALID_TO, "x")
    elapsed = time.monotonic() - started
    assert_send_error(err, "timeout")
    assert len(script.attempts) == 1
    assert elapsed < 0.5 + 1.5, f"시도는 timeout_seconds 안에 끝나야 한다: {elapsed:.2f}s"


def test_a_server_that_closes_the_connection_without_answering_is_transport_and_not_resent(
    fake: FakeSolapi, creds: Creds
) -> None:
    fake.default = Reply(drop=True)
    err = outcome(via_fake(creds, fake), VALID_TO, "x")
    assert_send_error(err, "transport")
    time.sleep(0.3)
    assert len(fake.seen()) == 1, "솔라피에 닿았을 수 있는 요청은 다시 보내지 않는다"


def test_a_refused_connection_on_a_real_socket_is_connect(creds: Creds) -> None:
    sender = make_sender(creds.key, creds.secret, creds.number, base_url=closed_port_url())
    started = time.monotonic()
    err = outcome(sender, VALID_TO, "x")
    assert_send_error(err, "connect")
    assert time.monotonic() - started < 2 * 5.0 + 1.0


# ---------------------------------------------------------------- 기록(WARNING 한 줄)


def _scenario(name: str, to: str, phone_domestic: str, mark: str) -> tuple[Script, str, int]:
    """reason별 실패 상황: (MockTransport, 보낼 번호, 기대 요청 수)."""
    body_echo = {"errorMessage": mark, "to": phone_domestic, "failedMessageList": None}
    table: dict[str, tuple[Script, str, int]] = {
        "invalid_recipient": (Script(), to + "0", 0),
        "connect": (
            Script(raises(httpx.ConnectError, mark), raises(httpx.ConnectTimeout, mark)),
            to,
            2,
        ),
        "timeout": (Script(raises(httpx.ReadTimeout, mark)), to, 1),
        "http_status": (Script(respond(500, json_body=body_echo)), to, 1),
        "bad_response": (Script(respond(200, content=f"<p>{mark} {to}</p>".encode())), to, 1),
        "rejected": (
            Script(
                respond(
                    200,
                    json_body={
                        "failedMessageList": [
                            {"to": phone_domestic, "statusMessage": mark, "text": mark}
                        ]
                    },
                )
            ),
            to,
            1,
        ),
        "transport": (Script(raises(httpx.ReadError, mark)), to, 1),
    }
    return table[name]


@pytest.mark.parametrize(
    "reason",
    ["invalid_recipient", "connect", "timeout", "http_status", "bad_response", "rejected",
     "transport"],
)  # fmt: skip
def test_each_failure_logs_one_app_sms_warning_with_the_reason_and_leaks_nothing(
    creds: Creds, capfd: pytest.CaptureFixture[str], reason: str
) -> None:
    national = new_phone()
    to = "+82" + national[1:]
    code = new_code()
    text = otp_text(code)
    mark = f"solapi-body-{secrets.token_hex(8)}"
    script, send_to, attempts = _scenario(reason, to, national, mark)
    capfd.readouterr()
    with spy_logs() as spy:
        err = outcome(via_script(creds, script), send_to, text)
    out, errout = capfd.readouterr()
    assert_send_error(err, reason)
    assert len(script.attempts) == attempts
    assert_one_sms_warning(spy, reason)
    assert err is not None
    exposed = exception_text(err) + "\n" + spy.text() + "\n" + out + "\n" + errout
    forbidden = {
        **{form: "번호" for form in phone_leak_forms(national)},
        send_to: "번호",
        text: "본문",
        code: "인증번호",
        creds.key: "api_key",
        creds.secret: "api_secret",
        mark: "응답 본문·HTTP 예외 메시지",
    }
    for a in script.attempts:
        forbidden[a.auth()["signature"]] = "signature"
    for secret, kind in forbidden.items():
        assert secret not in exposed, f"{kind}가 로그·예외·출력에 나옴"
    assert_no_int_codes(spy.records, [code])


def test_a_successful_send_leaks_nothing_and_logs_no_warning(
    fake: FakeSolapi, creds: Creds, capfd: pytest.CaptureFixture[str]
) -> None:
    national = new_phone()
    code = new_code()
    text = otp_text(code)
    mark = f"solapi-body-{secrets.token_hex(8)}"
    fake.default = Reply.of_json({**OK_BODY, "messageList": [{"messageId": mark, "to": national}]})
    capfd.readouterr()
    with spy_logs() as spy:
        assert outcome(via_fake(creds, fake), "+82" + national[1:], text) is None
    out, errout = capfd.readouterr()
    assert sms_warnings(spy) == []
    exposed = spy.text() + "\n" + out + "\n" + errout
    (a,) = fake.seen()
    for secret in [*phone_leak_forms(national), text, code, creds.key, creds.secret, mark,
                   a.auth()["signature"]]:  # fmt: skip
        assert secret not in exposed, "성공한 발송이 번호·본문·키·서명·응답 본문을 남김"
    assert_no_int_codes(spy.records, [code])


@pytest.mark.parametrize("status", [400, 401, 500, 503])
def test_an_http_status_warning_includes_the_status_code(creds: Creds, status: int) -> None:
    script = Script(respond(status, json_body={}))
    with spy_logs() as spy:
        assert_send_error(outcome(via_script(creds, script), VALID_TO, "x"), "http_status")
    msg = assert_one_sms_warning(spy, "http_status")
    assert str(status) in msg


SAFE_CODES = {
    "word": "ValidationError",
    "digits": "3059",
    "underscore": "Too_Many_Requests_1",
    "one-char": "E",
    "64-chars": "E" * 63 + "9",
}


@pytest.mark.parametrize("error_name", list(SAFE_CODES.values()), ids=list(SAFE_CODES))
def test_a_safe_error_code_from_an_http_error_body_is_logged(creds: Creds, error_name: str) -> None:
    mark = f"msg-{secrets.token_hex(8)}"
    script = Script(respond(400, json_body={"errorCode": error_name, "errorMessage": mark}))
    with spy_logs() as spy:
        assert_send_error(outcome(via_script(creds, script), VALID_TO, "x"), "http_status")
    msg = assert_one_sms_warning(spy, "http_status")
    assert error_name in msg
    assert mark not in spy.text(), "errorMessage(응답 본문)를 남기지 않는다"


@pytest.mark.parametrize("error_name", list(SAFE_CODES.values()), ids=list(SAFE_CODES))
def test_a_safe_status_code_of_the_first_failed_message_is_logged(
    creds: Creds, error_name: str
) -> None:
    mark = f"msg-{secrets.token_hex(8)}"
    failed = [{"statusCode": error_name, "statusMessage": mark}]
    script = Script(respond(200, json_body={"failedMessageList": failed}))
    with spy_logs() as spy:
        assert_send_error(outcome(via_script(creds, script), VALID_TO, "x"), "rejected")
    msg = assert_one_sms_warning(spy, "rejected")
    assert error_name in msg
    assert mark not in spy.text()


def _only_warning_text(creds: Creds, step: Any, reason: str) -> tuple[str, str]:
    with spy_logs() as spy:
        assert_send_error(outcome(via_script(creds, Script(step)), VALID_TO, "x"), reason)
    return assert_one_sms_warning(spy, reason), spy.text()


def test_http_status_logs_only_error_code_and_rejected_only_the_first_status_code(
    creds: Creds,
) -> None:
    # 계약(de14598): http_status → `errorCode`, rejected → `failedMessageList[0].statusCode`.
    # 맞는 자리에 값이 없거나 안전하지 않을 때도 다른 자리 값으로 바꿔 남기지 않는다.
    a, b, c = (f"Z{secrets.token_hex(6)}" for _ in range(3))
    msg, _ = _only_warning_text(
        creds,
        respond(400, json_body={"errorCode": a, "failedMessageList": [{"statusCode": b}]}),
        "http_status",
    )
    assert a in msg and b not in msg
    body: dict[str, Any]
    for body in (
        {"failedMessageList": [{"statusCode": b}]},
        {"errorCode": "bad name", "failedMessageList": [{"statusCode": b}]},
    ):
        _, logged = _only_warning_text(creds, respond(400, json_body=body), "http_status")
        assert b not in logged, "http_status에서 failedMessageList의 statusCode를 남김"
    msg, _ = _only_warning_text(
        creds,
        respond(200, json_body={"errorCode": b, "failedMessageList": [{"statusCode": a}]}),
        "rejected",
    )
    assert a in msg and b not in msg
    for body in (
        {"errorCode": b, "failedMessageList": [{"other": 1}]},
        {"errorCode": b, "failedMessageList": [{"statusCode": "bad name"}]},
        {"errorCode": b, "failedMessageList": [None, {"statusCode": c}]},
        {"errorCode": b, "failedMessageList": {"statusCode": c}},
    ):
        _, logged = _only_warning_text(creds, respond(200, json_body=body), "rejected")
        assert b not in logged, "rejected에서 errorCode를 남김"
        assert c not in logged, "rejected에서 첫 항목이 아닌 statusCode를 남김"


@pytest.mark.parametrize("where", ["errorCode", "statusCode"])
@pytest.mark.parametrize("kind", ["int", "float", "list", "object", "bool"])
def test_a_non_string_solapi_error_name_is_not_logged(creds: Creds, where: str, kind: str) -> None:
    number = 700000 + secrets.randbelow(99999)
    value: Any = {
        "int": number,
        "float": number + 0.5,
        "list": [str(number)],
        "object": {"code": str(number)},
        "bool": True,
    }[kind]
    if where == "errorCode":
        script = Script(respond(400, json_body={"errorCode": value}))
        reason = "http_status"
    else:
        script = Script(respond(200, json_body={"failedMessageList": [{"statusCode": value}]}))
        reason = "rejected"
    with spy_logs() as spy:
        assert_send_error(outcome(via_script(creds, script), VALID_TO, "x"), reason)
    msg = assert_one_sms_warning(spy, reason)
    assert str(number) not in spy.text(), "문자열이 아닌 오류 이름(숫자 등)을 남김"
    assert "True" not in msg


def _unsafe_codes(tag: str) -> dict[str, tuple[str, list[str]]]:
    """(값, 로그에 나오면 안 되는 조각들). `tag`는 실행마다 다른 영숫자 표식."""
    long_value = ("E" + tag + "X" * 64)[:65]
    return {
        "hyphen": (f"E-{tag}", [tag]),
        "space": (f"E {tag}", [tag]),
        "trailing-newline": (f"E{tag}\n", [tag]),
        "korean": (f"E{tag}코드", [tag]),
        "arabic-indic-digit": (f"E{tag}\u0663", [tag]),
        "fullwidth": (f"E{tag}\uff21", [tag]),
        "65-chars": (long_value, [long_value[:64], tag]),
        "quote": (f'E{tag}"', [tag]),
    }


UNSAFE_IDS = list(_unsafe_codes("x"))


@pytest.mark.parametrize("kind", UNSAFE_IDS)
@pytest.mark.parametrize("where", ["errorCode", "statusCode"])
def test_an_unsafe_solapi_error_name_is_not_logged(creds: Creds, kind: str, where: str) -> None:
    value, fragments = _unsafe_codes(f"Z{secrets.token_hex(6)}")[kind]
    if where == "errorCode":
        script = Script(respond(400, json_body={"errorCode": value}))
        reason = "http_status"
    else:
        script = Script(respond(200, json_body={"failedMessageList": [{"statusCode": value}]}))
        reason = "rejected"
    with spy_logs() as spy:
        err = outcome(via_script(creds, script), VALID_TO, "x")
    assert_send_error(err, reason)
    assert_one_sms_warning(spy, reason)
    assert err is not None
    exposed = spy.text() + "\n" + exception_text(err)
    for fragment in fragments:
        assert fragment not in exposed, "규칙에 맞지 않는 오류 이름(의 일부)이 남음"


# ---------------------------------------------------------------- 성질


_RECIPIENT_CHARS = st.sampled_from("0123456789+82 -\n\t\u0661\u0662\uff10\uff11\uff0ba")


@st.composite
def recipients(draw: st.DrawFn) -> str:
    """유효한 번호, 그 근처 값, 아무 글자열을 섞는다."""
    kind = draw(st.sampled_from(["valid", "near", "any"]))
    digits = draw(st.text(alphabet="0123456789", min_size=8, max_size=11))
    if kind == "valid":
        return "+82" + digits
    if kind == "near":
        head = draw(st.sampled_from(["+82", "82", "+8", "+820", "", "+83", " +82", "\uff10"]))
        tail = draw(st.text(alphabet=_RECIPIENT_CHARS, max_size=3))
        return head + digits + tail
    return draw(st.text(max_size=16))


def _valid_recipient(to: str) -> bool:
    rest = to.removeprefix("+82") if to.startswith("+82") else None
    return rest is not None and 9 <= len(rest) <= 10 and all(c in "0123456789" for c in rest)


_SETTINGS = settings(
    max_examples=150, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)


@_SETTINGS
@given(to=recipients())
@example(to="+821012345678\n")
@example(to="+82101234567\u0663")
@example(to="+82212345678")
def test_any_recipient_is_sent_as_0_plus_digits_exactly_when_it_is_plus82_and_9_to_10_ascii_digits(
    to: str,
) -> None:
    script = Script()
    sender = make_sender(
        "k", "s", "01012345678", base_url=SAFE_BASE_URL, transport=script.transport
    )
    err = outcome(sender, to, "x")
    if _valid_recipient(to):
        assert err is None, (to, err)
        assert [a.json()["messages"][0]["to"] for a in script.attempts] == ["0" + to[3:]]
    else:
        assert_send_error(err, "invalid_recipient")
        assert script.attempts == []


_ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
_BLANKS = st.text(alphabet=" \t\n\r", max_size=3)


@st.composite
def sender_numbers(draw: st.DrawFn) -> tuple[str, str]:
    """(생성자에 줄 발신번호, 하이픈·앞뒤 공백을 지운 값)."""
    digits = draw(st.text(alphabet="0123456789", min_size=8, max_size=12))
    out = []
    for c in digits:
        out.append(c)
        if draw(st.integers(0, 4)) == 0:
            out.append("-" * draw(st.integers(1, 2)))
    return draw(_BLANKS) + "".join(out) + draw(_BLANKS), digits


@_SETTINGS
@given(
    key=st.text(alphabet=_ALNUM, min_size=1, max_size=128),
    secret=st.text(alphabet=_ALNUM, min_size=1, max_size=128),
    pads=st.tuples(_BLANKS, _BLANKS, _BLANKS, _BLANKS),
    number=sender_numbers(),
    digits=st.text(alphabet="0123456789", min_size=9, max_size=10),
    text=st.text(alphabet=st.characters(exclude_categories=["Cs"]), max_size=100),
)
def test_any_valid_input_gives_the_exact_body_and_a_signature_that_verifies_with_the_secret(
    key: str,
    secret: str,
    pads: tuple[str, str, str, str],
    number: tuple[str, str],
    digits: str,
    text: str,
) -> None:
    script = Script()
    sender = make_sender(
        pads[0] + key + pads[1],
        pads[2] + secret + pads[3],
        number[0],
        base_url=SAFE_BASE_URL,
        transport=script.transport,
    )
    assert outcome(sender, "+82" + digits, text) is None
    (a,) = script.attempts
    assert a.method == "POST"
    assert a.target == SAFE_BASE_URL + PATH
    assert a.json() == {
        "messages": [{"to": "0" + digits, "from": number[1], "text": text, "type": "SMS"}]
    }
    verify_attempt(a, api_key=key, api_secret=secret)
