"""계약(#47): 기본 문자 발송기 선택.

- `docs/architecture/server-foundation.md` `SMS_SENDER`: 받는 값은 `console` 하나.
  앞뒤 공백을 지우고 대소문자를 구분하지 않는다. 없거나, 비었거나, 모르는 값이면 "발송기 없음".
- `docs/architecture/contracts/auth.md` "실행 환경":
  - `create_app(sms_sender=...)`를 주면 그것을 쓰고 `SMS_SENDER`는 보지 않는다.
  - `sms_sender`가 `None`이면 시작할 때(lifespan) `SMS_SENDER`를 한 번 읽는다. `console`이면
    `ConsoleSender()`. 그 밖이면 발송기 없음이고 `WARNING` 한 줄을 남기며 값의 내용은 남기지 않는다.
  - 발송기 없음이면 `POST /auth/otp/request`는 `503 {"error": "unavailable"}`.

`ConsoleSender`로 보냈는지는 `app.sms.ConsoleSender.send`를 바꿔 끼워 본다(`console_sends`).
지우는 앞뒤 공백류는 U+0020, 탭, `\n`, `\r`뿐이고 대소문자는 ASCII만 본다(605eeba).
그 밖의 글자(전각 글자, U+00A0, 수직 탭, U+017F 등)는 변환하지 않으므로 모르는 값이다.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    FakeClock,
    RecordingSender,
    create_auth_app,
    e164,
    extract_code,
    new_phone,
)
from tests.acceptance.support_errors import UNAVAILABLE, ConsoleSends, marker, spy_logs

CONSOLE_VALUES: dict[str, str] = {
    "lower": "console",
    "upper": "CONSOLE",
    "title": "Console",
    "mixed": "cOnSoLe",
    "leading-space": " console",
    "trailing-space": "console ",
    "padded-mixed": "   CoNSoLE  ",
    "tab-padded": "\tconsole\t",
    "newline-padded": "console\n",
    "crlf-padded": "\r\nCONSOLE\r\n",
    "all-ascii-blanks": " \t\r\n Console \n\r\t ",
}

NO_SENDER_VALUES: dict[str, str | None] = {
    "unset": None,
    "empty": "",
    "spaces-only": "   ",
    "unknown-solapi": "solapi",
    "typo-consol": "consol",
    "longer-consoles": "consoles",
    "inner-space": "con sole",
    "suffix-digit": "console2",
    "quoted": '"console"',
    "list": "console,solapi",
    "none-word": "none",
    "true-word": "true",
    "blanks-only": " \t\r\n",
    "fullwidth": "\uff43\uff4f\uff4e\uff53\uff4f\uff4c\uff45",
    "fullwidth-upper": "\uff23\uff2f\uff2e\uff33\uff2f\uff2c\uff25",
    "nbsp-leading": "\u00a0console",
    "nbsp-trailing": "console\u00a0",
    "vertical-tab": "\x0bconsole",
    "form-feed": "console\x0c",
    "ideographic-space": "\u3000console",
    "next-line-u0085": "console\u0085",
    "long-s": "con\u017fole",
    "inner-tab": "con\tsole",
}


def set_sms_sender(monkeypatch: pytest.MonkeyPatch, value: str | None) -> None:
    if value is None:
        monkeypatch.delenv("SMS_SENDER", raising=False)
    else:
        monkeypatch.setenv("SMS_SENDER", value)


@contextmanager
def started(app: Any) -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


# ---------------------------------------------------------------- console


@pytest.mark.parametrize("value", list(CONSOLE_VALUES.values()), ids=list(CONSOLE_VALUES))
def test_sms_sender_console_in_any_ascii_case_with_surrounding_ascii_blanks_uses_console_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends, value: str
) -> None:
    set_sms_sender(monkeypatch, value)
    phone = new_phone()
    with started(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
        assert r.status_code == 202, r.text
        assert r.json() == {"expires_in": 180, "resend_after": 60}
        assert console_sends.to() == [e164(phone)]
        code = extract_code(console_sends.texts_to(e164(phone))[-1])
        v = client.post("/auth/otp/verify", json={"phone": phone, "code": code})
    assert v.status_code == 200, v.text


# ---------------------------------------------------------------- 발송기 없음


@pytest.mark.parametrize("value", list(NO_SENDER_VALUES.values()), ids=list(NO_SENDER_VALUES))
def test_sms_sender_missing_blank_or_unknown_means_no_sender_and_otp_request_is_503(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends, value: str | None
) -> None:
    set_sms_sender(monkeypatch, value)
    with started(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
        health = client.get("/health")
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    assert console_sends.sent == []
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}


# ---------------------------------------------------------------- 주입한 발송기


@pytest.mark.parametrize(
    "value",
    [None, "", "console", " CONSOLE ", "solapi"],
    ids=["unset", "empty", "console", "padded-console", "unknown"],
)
def test_a_given_sms_sender_is_used_and_the_sms_sender_env_is_ignored(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends, value: str | None
) -> None:
    set_sms_sender(monkeypatch, value)
    given_sender = RecordingSender()
    phone = new_phone()
    with started(create_auth_app(sms_sender=given_sender, clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    assert [to for to, _ in given_sender.sent] == [e164(phone)]
    assert console_sends.sent == []


def test_a_given_sms_sender_logs_no_warning_at_startup_even_without_sms_sender_env(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    set_sms_sender(monkeypatch, None)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    with spy_logs() as spy, started(app):
        pass
    warnings = [r for r in spy.records if r.levelno == logging.WARNING]
    assert warnings == [], [(r.name, r.getMessage()) for r in warnings]


# ---------------------------------------------------------------- 시작할 때 한 번 읽는다


def test_sms_sender_is_read_at_startup_not_when_create_app_is_called_console_then_unset(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    set_sms_sender(monkeypatch, "console")
    app = create_auth_app(clock=FakeClock())
    set_sms_sender(monkeypatch, None)
    with started(app) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    assert console_sends.sent == []


def test_sms_sender_is_read_at_startup_not_when_create_app_is_called_unset_then_console(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    set_sms_sender(monkeypatch, None)
    app = create_auth_app(clock=FakeClock())
    set_sms_sender(monkeypatch, "console")
    phone = new_phone()
    with started(app) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    assert console_sends.to() == [e164(phone)]


def test_changing_sms_sender_after_startup_does_not_remove_the_console_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    clock = FakeClock()
    set_sms_sender(monkeypatch, "console")
    first, second = new_phone(), new_phone()
    with started(create_auth_app(clock=clock)) as client:
        assert client.post("/auth/otp/request", json={"phone": first}).status_code == 202
        set_sms_sender(monkeypatch, None)
        r = client.post("/auth/otp/request", json={"phone": second})
    assert r.status_code == 202, r.text
    assert console_sends.to() == [e164(first), e164(second)]


def test_changing_sms_sender_after_startup_does_not_add_a_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    set_sms_sender(monkeypatch, "solapi")
    with started(create_auth_app(clock=FakeClock())) as client:
        assert client.post("/auth/otp/request", json={"phone": new_phone()}).status_code == 503
        set_sms_sender(monkeypatch, "console")
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503, r.text
    assert r.json() == UNAVAILABLE
    assert console_sends.sent == []


def test_each_startup_of_the_same_app_reads_sms_sender_again(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    app = create_auth_app(clock=FakeClock())
    set_sms_sender(monkeypatch, None)
    with started(app) as client:
        assert client.post("/auth/otp/request", json={"phone": new_phone()}).status_code == 503
    set_sms_sender(monkeypatch, "console")
    phone = new_phone()
    with started(app) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    assert console_sends.to() == [e164(phone)]
    set_sms_sender(monkeypatch, "")
    with started(app) as client:
        assert client.post("/auth/otp/request", json={"phone": new_phone()}).status_code == 503


# ---------------------------------------------------------------- 발송기 없음 WARNING


@pytest.mark.parametrize(
    "kind", ["unset", "empty", "spaces-only", "unknown", "unknown-padded", "near-miss"]
)
def test_no_sender_at_startup_logs_exactly_one_warning_without_the_value(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    capfd: pytest.CaptureFixture[str],
    kind: str,
) -> None:
    secret = marker("smssender-value")
    value: str | None = {
        "unset": None,
        "empty": "",
        "spaces-only": "    ",
        "unknown": secret,
        "unknown-padded": f"  {secret.upper()}  ",
        "near-miss": f"console-{secret}",
    }[kind]
    set_sms_sender(monkeypatch, value)
    app = create_auth_app(clock=FakeClock())
    capfd.readouterr()
    with spy_logs() as spy, started(app):
        pass
    out, err = capfd.readouterr()
    warnings = [r for r in spy.records if r.levelno == logging.WARNING]
    assert len(warnings) == 1, [(r.name, r.getMessage()) for r in warnings]
    logged = spy.text() + "\n" + out + "\n" + err
    for fragment in (secret, secret.upper()):
        assert fragment not in logged, "SMS_SENDER 값의 내용이 로그·출력에 나옴"


# ---------------------------------------------------------------- 성질


_PRINTABLE_ASCII = st.characters(min_codepoint=0x20, max_codepoint=0x7E)
# 계약이 지우는 앞뒤 공백류
_ASCII_BLANKS = " \t\n\r"
# 지우지 않는 공백류·비슷한 글자(모르는 값이 되어야 한다)
_OTHER_BLANKS = "\x0b\x0c\x1c\x1d\x1e\x1f\x85\xa0\u1680\u2000\u2007\u2028\u2029\u202f\u3000\ufeff"
_LOOKALIKES = (
    "\uff43\uff4f\uff4e\uff53\uff4c\uff45\uff23\uff2f\uff2e\uff33\uff2c\uff25\u017f\u0441\u043e"
)
# 환경 변수에 넣을 수 있는 글자(짝 없는 서로게이트와 NUL 제외)
_ANY_ENV_CHAR = st.characters(exclude_categories=["Cs"], exclude_characters="\x00")


def _ascii_lower(value: str) -> str:
    return value.translate(
        str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")
    )


def expect_console(value: str) -> bool:
    """계약: 앞뒤 ASCII 공백류를 지우고 ASCII 대소문자만 무시해 `console`과 같은가."""
    return _ascii_lower(value.strip(_ASCII_BLANKS)) == "console"


def _pad(draw: st.DrawFn, alphabet: str, most: int) -> str:
    return "".join(draw(st.lists(st.sampled_from(alphabet), max_size=most)))


@st.composite
def console_like(draw: st.DrawFn) -> str:
    """ASCII 대소문자를 섞고 앞뒤에 ASCII 공백류를 붙인 `console`."""
    word = "".join(c.upper() if draw(st.booleans()) else c for c in "console")
    return _pad(draw, _ASCII_BLANKS, 4) + word + _pad(draw, _ASCII_BLANKS, 4)


@st.composite
def console_with_other_blank(draw: st.DrawFn) -> str:
    """앞이나 뒤에 지우지 않는 공백류가 하나 이상 붙은 `console`(ASCII 공백류와 섞일 수 있다)."""
    word = "".join(c.upper() if draw(st.booleans()) else c for c in "console")
    other = draw(st.sampled_from(_OTHER_BLANKS))
    inner = _pad(draw, _ASCII_BLANKS, 2)
    if draw(st.booleans()):
        return _pad(draw, _ASCII_BLANKS, 2) + other + inner + word
    return word + inner + other + _pad(draw, _ASCII_BLANKS, 2)


@st.composite
def almost_console(draw: st.DrawFn) -> str:
    """`console` 한 글자를 바꾸거나, 지우거나, 앞·안·뒤에 끼운 값(앞뒤 공백류는 섞어도 된다)."""
    word = list("console")
    i = draw(st.integers(0, len(word)))
    how = draw(st.sampled_from(["replace", "delete", "insert"]))
    ch = draw(
        st.one_of(_PRINTABLE_ASCII, st.sampled_from(_LOOKALIKES + _OTHER_BLANKS)).filter(
            lambda c: c not in _ASCII_BLANKS
        )
    )
    if how == "replace":
        word[min(i, len(word) - 1)] = ch
    elif how == "delete":
        del word[min(i, len(word) - 1)]
    else:
        word.insert(i, ch)
    return _pad(draw, _ASCII_BLANKS, 2) + "".join(word) + _pad(draw, _ASCII_BLANKS, 2)


@settings(
    max_examples=100,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(
    value=st.one_of(
        console_like(),
        console_with_other_blank(),
        almost_console(),
        st.text(alphabet=_PRINTABLE_ASCII, max_size=12),
        st.text(alphabet=_ANY_ENV_CHAR, max_size=12),
    )
)
def test_the_default_sender_is_console_exactly_when_the_ascii_normalized_value_is_console(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends, value: str
) -> None:
    set_sms_sender(monkeypatch, value)
    console = expect_console(value)
    before = len(console_sends.sent)
    phone = new_phone()
    with started(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    if console:
        assert r.status_code == 202, (value, r.text)
        assert console_sends.to()[before:] == [e164(phone)], value
    else:
        assert r.status_code == 503, (value, r.text)
        assert r.json() == UNAVAILABLE
        assert len(console_sends.sent) == before, value
