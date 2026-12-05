"""계약(#64): 기본 앱이 `SMS_SENDER=solapi`와 `SOLAPI_*`로 솔라피 발송기를 고르는 길, 그리고
`create_app(sms_sender=SolapiSender(...))`로 문자를 보내는 엔드포인트.

- `docs/architecture/server-foundation.md` "실행 환경": `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`,
  `SOLAPI_SENDER_NUMBER`는 `SMS_SENDER`가 `solapi`일 때만 읽는다. 앞뒤 ASCII 공백류를 지운 뒤
  판단한다. 하나라도 없거나 틀리면 발송기 없음, 시작할 때 `WARNING` 한 줄(변수 이름만, 값 없음).
- `docs/architecture/contracts/auth.md` "실행 환경": `solapi`이고 세 값이 맞으면
  `SolapiSender(<키>, <시크릿>, <발신번호>)`(나머지 인자는 기본값)을 쓰고,
  시작할 때 `app` 로거 아래로 `INFO` 한 줄 `SMS sender: solapi`(값 없음).
  발송기가 `SmsSendError`를 포함해 어떤 예외를 올려도 문자를 보내는 엔드포인트는
  `503 {"error": "unavailable"}`이고 발급한 인증번호는 남는다.

실제 솔라피에는 요청하지 않는다. 기본 앱이 만드는 `SolapiSender`는 `__init__`을 감싸 `base_url`을
가짜 솔라피로 바꾼다(`redirect`). 넘겨받은 인자는 기록해 "나머지 인자는 기본값"을 확인한다.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest
from fastapi.testclient import TestClient

# isort: split
from tests.acceptance.support import (
    FakeClock,
    create_auth_app,
    e164,
    extract_code,
    new_phone,
)
from tests.acceptance.support_delete import DELETE_SMS_WORDS, SEC, DeleteApi
from tests.acceptance.support_errors import UNAVAILABLE, ConsoleSends, spy_logs
from tests.acceptance.support_solapi import (
    FakeSolapi as _FakeSolapi,
)
from tests.acceptance.support_solapi import (
    Reply,
    SolapiOutbox,
    block_real_solapi,
    closed_port_url,
    make_sender,
    new_key,
    new_sender_number,
    sms_module,
    verify_attempt,
)

SOLAPI_VARS = ("SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER_NUMBER")
INFO_LINE = "SMS sender: solapi"
DEFAULTS = {"base_url": "https://api.solapi.com", "timeout_seconds": 5.0, "transport": None}


@pytest.fixture(autouse=True)
def no_real_solapi(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    for name in SOLAPI_VARS:
        monkeypatch.delenv(name, raising=False)
    with block_real_solapi(monkeypatch) as blocked:
        yield blocked


@pytest.fixture
def fake() -> Iterator[_FakeSolapi]:
    server = _FakeSolapi()
    try:
        yield server
    finally:
        server.close()


@dataclass
class Redirect:
    """기본 앱이 만든 `SolapiSender`의 생성 인자 기록."""

    calls: list[tuple[tuple[Any, ...], dict[str, Any]]] = field(default_factory=list)


@pytest.fixture
def redirect(monkeypatch: pytest.MonkeyPatch, fake: _FakeSolapi) -> Redirect:
    """`app.sms.SolapiSender.__init__`을 감싸 받은 인자를 기록하고 `base_url`만 가짜로 바꾼다."""
    cls = sms_module().SolapiSender
    original = cls.__init__
    seen = Redirect()

    def init(self: Any, *args: Any, **kwargs: Any) -> None:
        seen.calls.append((args, dict(kwargs)))
        kwargs["base_url"] = fake.url
        kwargs.pop("transport", None)
        original(self, *args, **kwargs)

    monkeypatch.setattr(cls, "__init__", init)
    return seen


@dataclass
class Env:
    key: str
    secret: str
    number: str  # 하이픈 없는 값

    def dashed_number(self) -> str:
        n = self.number
        return f"{n[:3]}-{n[3:7]}-{n[7:]}"

    def values(self) -> list[str]:
        return [self.key, self.secret, self.number, self.dashed_number()]


def new_env() -> Env:
    return Env(new_key(32), new_key(40), new_sender_number())


def set_env(monkeypatch: pytest.MonkeyPatch, values: dict[str, str | None]) -> None:
    for name, value in values.items():
        if value is None:
            monkeypatch.delenv(name, raising=False)
        else:
            monkeypatch.setenv(name, value)


# ---------------------------------------------------------------- 세 값이 맞을 때


VALID_SETUPS: dict[str, tuple[str, str, str, str]] = {
    # (SMS_SENDER, 키 모양, 시크릿 모양, 발신번호 모양). `{}`에 값이 들어간다.
    "plain": ("solapi", "{}", "{}", "{n}"),
    "upper-sms-sender": ("SOLAPI", "{}", "{}", "{n}"),
    "padded-sms-sender": (" \tSoLaPi\r\n", "{}", "{}", "{n}"),
    "padded-values": ("solapi", " \t{}\n", "\r\n{} ", "  {n}\t"),
    "dashed-number": ("solapi", "{}", "{}", "{d}"),
}


@pytest.mark.parametrize("setup", list(VALID_SETUPS.values()), ids=list(VALID_SETUPS))
def test_sms_sender_solapi_with_valid_values_logs_one_info_line_and_sends_through_solapi(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    capfd: pytest.CaptureFixture[str],
    fake: _FakeSolapi,
    redirect: Redirect,
    setup: tuple[str, str, str, str],
) -> None:
    env = new_env()
    sms, key_t, secret_t, number_t = setup
    set_env(
        monkeypatch,
        {
            "SMS_SENDER": sms,
            "SOLAPI_API_KEY": key_t.format(env.key),
            "SOLAPI_API_SECRET": secret_t.format(env.secret),
            "SOLAPI_SENDER_NUMBER": number_t.format(n=env.number, d=env.dashed_number()),
        },
    )
    app = create_auth_app(clock=FakeClock())
    capfd.readouterr()
    phone = new_phone()
    with spy_logs() as startup, TestClient(app) as client:
        startup_records = list(startup.records)
        r = client.post("/auth/otp/request", json={"phone": phone})
        attempts = fake.seen()
        code = extract_code(attempts[-1].text()) if attempts else ""
        v = client.post("/auth/otp/verify", json={"phone": phone, "code": code})
    out, err = capfd.readouterr()

    info = [
        x
        for x in startup_records
        if (x.name == "app" or x.name.startswith("app.")) and x.getMessage() == INFO_LINE
    ]
    assert len(info) == 1, [(x.name, x.levelname, x.getMessage()) for x in startup_records]
    assert info[0].levelno == logging.INFO
    warnings = [x for x in startup_records if x.levelno >= logging.WARNING]
    assert warnings == [], [(x.name, x.levelname, x.getMessage()) for x in warnings]
    logged = startup.text() + "\n" + out + "\n" + err
    for value in env.values():
        assert value not in logged, "SOLAPI_* 값이 로그·출력에 나옴"

    assert r.status_code == 202, r.text
    assert len(attempts) == 1
    a = attempts[0]
    assert a.json()["messages"][0] == {
        "to": "0" + e164(phone)[3:],
        "from": env.number,
        "text": a.text(),
        "type": "SMS",
    }
    verify_attempt(a, api_key=env.key, api_secret=env.secret)
    assert v.status_code == 200, v.text

    assert len(redirect.calls) == 1, "시작할 때 SolapiSender를 하나 만든다"
    args, kwargs = redirect.calls[0]
    for name, default in DEFAULTS.items():
        if name in kwargs:
            assert kwargs[name] == default, f"{name}는 기본값이어야 한다"
    assert len(args) + len([k for k in kwargs if k not in DEFAULTS]) == 3


# ---------------------------------------------------------------- 하나라도 없거나 틀릴 때


def _bad_values(env: Env, tag: str) -> dict[str, list[tuple[str, str | None]]]:
    return {
        "SOLAPI_API_KEY": [
            ("missing", None),
            ("empty", ""),
            ("blanks", " \t\r\n"),
            ("129-chars", (tag * 20)[:129]),
            ("hyphen", f"{tag}-{tag}"),
            ("nbsp-padded", f"\u00a0{tag}"),
            ("fullwidth", f"{tag}\uff41"),
        ],
        "SOLAPI_API_SECRET": [
            ("missing", None),
            ("empty", ""),
            ("129-chars", (tag * 20)[:129]),
            ("underscore", f"{tag}_x"),
            ("korean", f"{tag}한"),
        ],
        "SOLAPI_SENDER_NUMBER": [
            ("missing", None),
            ("empty", ""),
            ("7-digits", env.number[:7]),
            ("13-digits", env.number + "12"),
            ("plus", "+82" + env.number[1:]),
            ("inner-space", f"{env.number[:3]} {env.number[3:]}"),
            ("fullwidth-digit", env.number[:10] + "\uff11"),
            ("hyphen-then-tab", "-\t" + env.number),
        ],
    }


BAD_CASES = [
    (var, kind)
    for var, cases in _bad_values(Env("k", "s", "01012345678"), "t").items()
    for kind, _ in cases
]


@pytest.mark.parametrize(("var", "kind"), BAD_CASES, ids=[f"{v}-{k}" for v, k in BAD_CASES])
def test_sms_sender_solapi_with_a_missing_or_invalid_value_means_no_sender_and_one_warning_naming_it(  # noqa: E501
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    capfd: pytest.CaptureFixture[str],
    fake: _FakeSolapi,
    redirect: Redirect,
    var: str,
    kind: str,
) -> None:
    env = new_env()
    tag = new_key(12)
    bad = dict(_bad_values(env, tag)[var])[kind]
    values: dict[str, str | None] = {
        "SMS_SENDER": "solapi",
        "SOLAPI_API_KEY": env.key,
        "SOLAPI_API_SECRET": env.secret,
        "SOLAPI_SENDER_NUMBER": env.dashed_number(),
        var: bad,
    }
    set_env(monkeypatch, values)
    app = create_auth_app(clock=FakeClock())
    capfd.readouterr()
    with spy_logs() as spy, TestClient(app) as client:
        startup_records = list(spy.records)
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    out, err = capfd.readouterr()

    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    assert fake.seen() == [], "발송기 없음이면 솔라피로 아무것도 보내지 않는다"

    warnings = [x for x in startup_records if x.levelno >= logging.WARNING]
    shown = [(x.name, x.levelname, x.getMessage()) for x in warnings]
    assert len(warnings) == 1, f"시작할 때 WARNING 한 줄: {shown}"
    assert warnings[0].levelno == logging.WARNING, shown
    assert var in warnings[0].getMessage(), f"WARNING에 문제 있는 변수 이름이 있어야 한다: {shown}"
    for other in SOLAPI_VARS:
        if other != var:
            assert other not in warnings[0].getMessage(), f"문제없는 {other}의 이름이 나옴: {shown}"
    assert not any(x.getMessage() == INFO_LINE for x in startup_records)
    logged = spy.text() + "\n" + out + "\n" + err
    leaks = [*env.values(), tag]
    if bad:
        leaks.append(bad)
        leaks.append(bad.strip(" \t\r\n"))
    for value in leaks:
        if value:
            assert value not in logged, "SOLAPI_* 값(어느 변수든)이 로그·출력에 나옴"


def test_sms_sender_solapi_without_any_solapi_value_is_no_sender_with_one_warning(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, fake: _FakeSolapi, redirect: Redirect
) -> None:
    set_env(monkeypatch, {"SMS_SENDER": "solapi"})
    with spy_logs() as spy, TestClient(create_auth_app(clock=FakeClock())) as client:
        startup_records = list(spy.records)
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    warnings = [x for x in startup_records if x.levelno >= logging.WARNING]
    assert len(warnings) == 1, [(x.name, x.getMessage()) for x in warnings]
    for name in SOLAPI_VARS:
        assert name in warnings[0].getMessage(), "문제 있는 변수 이름이 모두 있어야 한다"
    assert fake.seen() == []


MULTI_BAD: dict[str, dict[str, str | None]] = {
    "key-and-secret": {"SOLAPI_API_KEY": None, "SOLAPI_API_SECRET": "bad-secret"},
    "secret-and-number": {"SOLAPI_API_SECRET": "", "SOLAPI_SENDER_NUMBER": "123"},
    "key-and-number": {"SOLAPI_API_KEY": "k k", "SOLAPI_SENDER_NUMBER": None},
    "all-three-invalid": {
        "SOLAPI_API_KEY": "k-k",
        "SOLAPI_API_SECRET": "s s",
        "SOLAPI_SENDER_NUMBER": "+8210",
    },
}


@pytest.mark.parametrize("bad", list(MULTI_BAD.values()), ids=list(MULTI_BAD))
def test_the_warning_names_every_problem_variable_and_no_valid_one(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    fake: _FakeSolapi,
    redirect: Redirect,
    bad: dict[str, str | None],
) -> None:
    env = new_env()
    values: dict[str, str | None] = {
        "SMS_SENDER": "solapi",
        "SOLAPI_API_KEY": env.key,
        "SOLAPI_API_SECRET": env.secret,
        "SOLAPI_SENDER_NUMBER": env.number,
        **bad,
    }
    set_env(monkeypatch, values)
    with spy_logs() as spy, TestClient(create_auth_app(clock=FakeClock())) as client:
        startup_records = list(spy.records)
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    warnings = [x for x in startup_records if x.levelno >= logging.WARNING]
    shown = [(x.name, x.getMessage()) for x in warnings]
    assert len(warnings) == 1, shown
    msg = warnings[0].getMessage()
    for name in SOLAPI_VARS:
        if name in bad:
            assert name in msg, f"문제 있는 {name}의 이름이 없다: {shown}"
        else:
            assert name not in msg, f"문제없는 {name}의 이름이 나옴: {shown}"
    for value in [*env.values(), *(v for v in bad.values() if v and len(v) >= 6)]:
        assert value not in spy.text(), "SOLAPI_* 값이 로그에 나옴"
    assert fake.seen() == []


# ---------------------------------------------------------------- solapi가 아닐 때는 읽지 않는다


def test_solapi_values_are_not_read_when_sms_sender_is_console(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    console_sends: ConsoleSends,
    fake: _FakeSolapi,
    redirect: Redirect,
) -> None:
    set_env(
        monkeypatch,
        {
            "SMS_SENDER": "console",
            "SOLAPI_API_KEY": "not valid!",
            "SOLAPI_API_SECRET": "",
            "SOLAPI_SENDER_NUMBER": "123",
        },
    )
    phone = new_phone()
    with spy_logs() as spy, TestClient(create_auth_app(clock=FakeClock())) as client:
        startup_records = list(spy.records)
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    assert console_sends.to() == [e164(phone)]
    assert fake.seen() == []
    assert redirect.calls == []
    warnings = [x for x in startup_records if x.levelno >= logging.WARNING]
    assert warnings == [], [(x.name, x.getMessage()) for x in warnings]


def test_valid_solapi_values_without_sms_sender_mean_no_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, fake: _FakeSolapi, redirect: Redirect
) -> None:
    env = new_env()
    set_env(
        monkeypatch,
        {
            "SMS_SENDER": None,
            "SOLAPI_API_KEY": env.key,
            "SOLAPI_API_SECRET": env.secret,
            "SOLAPI_SENDER_NUMBER": env.number,
        },
    )
    with TestClient(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    assert fake.seen() == []
    assert redirect.calls == []


@pytest.mark.parametrize(
    "value",
    ["solapi2", "sol api", "\u00a0solapi", "\uff53\uff4f\uff4c\uff41\uff50\uff49", "solap\u0131"],
    ids=["suffix", "inner-space", "nbsp", "fullwidth", "dotless-i"],
)
def test_near_solapi_sms_sender_values_are_unknown_even_with_valid_solapi_values(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    fake: _FakeSolapi,
    redirect: Redirect,
    value: str,
) -> None:
    env = new_env()
    set_env(
        monkeypatch,
        {
            "SMS_SENDER": value,
            "SOLAPI_API_KEY": env.key,
            "SOLAPI_API_SECRET": env.secret,
            "SOLAPI_SENDER_NUMBER": env.number,
        },
    )
    with TestClient(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    assert fake.seen() == []


# ---------------------------------------------------------------- 주입한 SolapiSender로 보내기


@pytest.fixture
def solapi_app(
    auth_db: Any, fake: _FakeSolapi, monkeypatch: pytest.MonkeyPatch
) -> Iterator[DeleteApi]:
    """`create_app(sms_sender=SolapiSender(..., base_url=가짜), clock=...)` 앱(lifespan 포함)."""
    monkeypatch.delenv("SMS_SENDER", raising=False)
    env = new_env()
    sender = make_sender(env.key, env.secret, env.number, base_url=fake.url, timeout_seconds=2.0)
    clock = FakeClock()
    with TestClient(create_auth_app(sms_sender=sender, clock=clock)) as client:
        yield DeleteApi(client, clock, SolapiOutbox(fake))


def test_otp_request_and_delete_otp_with_solapi_sender_go_through_solapi_and_return_202(
    solapi_app: DeleteApi, fake: _FakeSolapi
) -> None:
    person = solapi_app.person()  # 로그인 인증번호는 가짜 솔라피가 받은 문자에서 꺼낸다
    code = solapi_app.delete_code(person)
    assert len(code) == 6
    texts = fake.texts_to(e164(person.phone))
    assert len(texts) == 2
    assert DELETE_SMS_WORDS in texts[1]


@pytest.mark.parametrize(
    "reply",
    [
        Reply.of_json({"errorCode": "Unknown"}, status=500),
        Reply.of_json({"failedMessageList": [{"statusCode": "3059"}]}),
        Reply(body=b"<html>"),
        Reply(drop=True),
    ],
    ids=["http-status", "rejected", "bad-response", "transport"],
)
def test_a_solapi_failure_on_otp_request_is_503_and_the_code_still_counts_as_issued(
    solapi_app: DeleteApi, fake: _FakeSolapi, reply: Reply
) -> None:
    fake.default = reply
    phone = new_phone()
    r = solapi_app.request(phone)
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    (attempt,) = fake.seen()
    assert solapi_app.verify(phone, extract_code(attempt.text())).status_code == 200


def test_a_solapi_failure_on_delete_otp_is_503(solapi_app: DeleteApi, fake: _FakeSolapi) -> None:
    person = solapi_app.person()
    fake.default = Reply.of_json({}, status=503)
    solapi_app.clock.advance(60 * SEC)
    r = solapi_app.delete_otp(person.token)
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    assert len(fake.seen()) == 2


def test_an_unreachable_solapi_on_otp_request_is_503(auth_db: Any) -> None:
    env = new_env()
    sender = make_sender(env.key, env.secret, env.number, base_url=closed_port_url())
    with TestClient(create_auth_app(sms_sender=sender, clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
