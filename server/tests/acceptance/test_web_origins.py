"""계약: `docs/architecture/contracts/auth.md` "웹 세션" "허용 출처" (#80).

server-foundation `WEB_ORIGINS`.

- `create_app()`이 불릴 때 `WEB_ORIGINS`를 한 번 읽는다. 쉼표로 나누고 각 항목의 앞뒤 ASCII
  공백류(U+0020, 탭, U+000A, U+000D)만 지운다. 다른 공백류가 붙은 항목은 틀린 항목이다.
- 항목 형식(전부 소문자): `https://<호스트>[:<포트>]`(호스트는 `a-z0-9-.`만),
  `http://localhost[:<포트>]`, `http://127.0.0.1[:<포트>]`. 포트는 ASCII 숫자 1-5자리.
- 하나라도 틀린 항목이 있으면 목록 전체가 빈 목록이고 `WARNING` 한 줄(값 없음). 앱은 뜬다.
- 없음·빈 값·공백류뿐 → 빈 목록, 경고 없음.

확인 수단: 웹 `POST /auth/otp/request`에 형식이 틀린 번호를 보낸다. CSRF를 통과하면 `400
invalid_phone`, 아니면 `403 forbidden`이다(둘 다 DB와 문자를 건드리지 않는다). 같은 응답의
`Access-Control-Allow-Origin`도 본다(CORS는 같은 허용 목록을 쓴다).
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import FakeClock, RecordingSender, create_auth_app
from tests.acceptance.support_errors import marker, spy_logs
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory

LOCAL = "http://localhost:5173"


def probe(api: WebApi, origin: str) -> httpx.Response:
    """CSRF만 보는 요청: 통과하면 400 invalid_phone, 아니면 403 forbidden."""
    return api.send("POST", "/auth/otp/request", json={"phone": "x"}, origin=origin)


def allowed(api: WebApi, origin: str) -> bool:
    r = probe(api, origin)
    assert r.status_code in (400, 403), (origin, r.status_code, r.text)
    if r.status_code == 400:
        assert r.json() == {"error": "invalid_phone"}, r.text
        assert r.headers.get("access-control-allow-origin") == origin, r.headers
        return True
    assert r.json() == {"error": "forbidden"}, r.text
    assert "access-control-allow-origin" not in r.headers, r.headers
    return False


def warnings_in(records: list[logging.LogRecord]) -> list[logging.LogRecord]:
    return [r for r in records if r.levelno >= logging.WARNING]


# ================================================================ 여러 항목·공백


def test_several_origins_separated_by_commas_with_blanks_are_all_allowed(
    web_app_factory: WebAppFactory,
) -> None:
    api = web_app_factory(origins=f"  {ORIGIN} ,\t{LOCAL}\t, http://127.0.0.1:8080 ")
    assert allowed(api, ORIGIN)
    assert allowed(api, LOCAL)
    assert allowed(api, "http://127.0.0.1:8080")
    assert not allowed(api, "http://localhost")
    assert not allowed(api, "http://127.0.0.1")


def test_entries_are_trimmed_of_space_tab_cr_and_lf(web_app_factory: WebAppFactory) -> None:
    api = web_app_factory(origins=f"\r\n {ORIGIN}\t\r\n,\n{LOCAL} \r")
    assert allowed(api, ORIGIN)
    assert allowed(api, LOCAL)


OTHER_BLANKS = {
    "vertical-tab": "\x0b",
    "form-feed": "\x0c",
    "nbsp": "\u00a0",
    "ideographic-space": "\u3000",
    "next-line": "\u0085",
}


@pytest.mark.parametrize("blank", list(OTHER_BLANKS.values()), ids=list(OTHER_BLANKS))
@pytest.mark.parametrize("side", ["leading", "trailing"])
def test_an_entry_padded_with_another_blank_is_bad_and_empties_the_list(
    web_app_factory: WebAppFactory, blank: str, side: str
) -> None:
    padded = blank + ORIGIN if side == "leading" else ORIGIN + blank
    with spy_logs() as spy:
        api = web_app_factory(origins=f"{padded},{LOCAL}")
    assert len(warnings_in(spy.records)) == 1
    assert not allowed(api, ORIGIN)
    assert not allowed(api, LOCAL)


VALID_SINGLE = {
    "https-host": "https://retro.example.com",
    "https-host-port": "https://retro.example.com:8443",
    "https-hyphen-digits": "https://api-2.retro-dogu.im",
    "https-ip-like": "https://10.0.0.1",
    "localhost": "http://localhost",
    "localhost-port": "http://localhost:5173",
    "localhost-port-5-digits": "http://localhost:65535",
    "localhost-port-1-digit": "http://localhost:8",
    "loopback-ip": "http://127.0.0.1",
    "loopback-ip-port": "http://127.0.0.1:4173",
}


@pytest.mark.parametrize("value", list(VALID_SINGLE.values()), ids=list(VALID_SINGLE))
def test_each_valid_origin_form_is_allowed_exactly(
    web_app_factory: WebAppFactory, value: str
) -> None:
    with spy_logs() as spy:
        api = web_app_factory(origins=value)
    assert warnings_in(spy.records) == [], [r.getMessage() for r in warnings_in(spy.records)]
    assert allowed(api, value)
    assert not allowed(api, value + "/")
    assert not allowed(api, value.upper())


# ================================================================ 틀린 항목 → 전부 빈 목록

BAD_ENTRIES = {
    "star": "*",
    "trailing-slash": "https://retro.example.com/",
    "path": "https://retro.example.com/app",
    "upper-host": "https://Retro.example.com",
    "upper-scheme": "HTTPS://retro.example.com",
    "http-non-local": "http://example.com",
    "http-localhost-subdomain": "http://localhost.example.com",
    "https-underscore": "https://retro_site.example.com",
    "ftp": "ftp://retro.example.com",
    "no-scheme": "retro.example.com",
    "port-6-digits": "http://localhost:123456",
    "port-empty": "http://localhost:",
    "port-letters": "http://localhost:80a",
    "query": "https://retro.example.com?x=1",
    "userinfo": "https://user@retro.example.com",
    "inner-space": "https://retro .example.com",
    "null-word": "null",
}


@pytest.mark.parametrize("bad", list(BAD_ENTRIES.values()), ids=list(BAD_ENTRIES))
def test_one_bad_entry_empties_the_whole_list_and_logs_one_warning(
    web_app_factory: WebAppFactory, bad: str
) -> None:
    with spy_logs() as spy:
        api = web_app_factory(origins=f"{ORIGIN}, {bad}, {LOCAL}")
    found = warnings_in(spy.records)
    assert len(found) == 1, [(r.name, r.getMessage()) for r in found]
    assert found[0].levelno == logging.WARNING
    assert not allowed(api, ORIGIN)
    assert not allowed(api, LOCAL)
    # 앱은 뜬다: 검사를 받지 않는 요청은 그대로 된다.
    assert api.client.get("/health").status_code == 200


@pytest.mark.parametrize(
    "value",
    [f"{ORIGIN},", f",{ORIGIN}", f"{ORIGIN},,{LOCAL}", f"{ORIGIN}, ,{LOCAL}", ","],
    ids=["trailing-comma", "leading-comma", "double-comma", "blank-item", "only-comma"],
)
def test_an_empty_entry_empties_the_whole_list_and_logs_one_warning(
    web_app_factory: WebAppFactory, value: str
) -> None:
    with spy_logs() as spy:
        api = web_app_factory(origins=value)
    assert len(warnings_in(spy.records)) == 1
    assert not allowed(api, ORIGIN)


def test_the_warning_does_not_contain_the_web_origins_value(
    web_app_factory: WebAppFactory, capfd: pytest.CaptureFixture[str]
) -> None:
    secret = marker("origin").lower()
    value = f"{ORIGIN},https://{secret}.example.com/"
    capfd.readouterr()
    with spy_logs() as spy:
        web_app_factory(origins=value)
    out, err = capfd.readouterr()
    assert len(warnings_in(spy.records)) == 1
    logged = spy.text() + "\n" + out + "\n" + err
    assert secret not in logged, "WEB_ORIGINS 값이 로그에 나옴"
    assert "retro.example.com" not in logged, "WEB_ORIGINS 값이 로그에 나옴"


@pytest.mark.parametrize(
    "value", [None, "", "   ", " \t "], ids=["unset", "empty", "spaces", "space-tab"]
)
def test_missing_or_blank_web_origins_is_an_empty_list_without_a_warning(
    web_app_factory: WebAppFactory, value: str | None
) -> None:
    with spy_logs() as spy:
        api = web_app_factory(origins=value)
    assert warnings_in(spy.records) == [], [r.getMessage() for r in warnings_in(spy.records)]
    assert not allowed(api, ORIGIN)
    assert not allowed(api, LOCAL)
    assert not allowed(api, "null")


# ================================================================ 읽는 때


def test_web_origins_is_read_when_create_app_is_called(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("WEB_ORIGINS", ORIGIN)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    monkeypatch.setenv("WEB_ORIGINS", LOCAL)
    other = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    monkeypatch.delenv("WEB_ORIGINS")
    with TestClient(app) as c1, TestClient(other) as c2:
        a = WebApi(c1, FakeClock(), RecordingSender())
        b = WebApi(c2, FakeClock(), RecordingSender())
        assert allowed(a, ORIGIN)
        assert not allowed(a, LOCAL)
        assert allowed(b, LOCAL)
        assert not allowed(b, ORIGIN)


def test_restarting_the_same_app_keeps_the_origins_read_at_create_app(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("WEB_ORIGINS", ORIGIN)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    monkeypatch.setenv("WEB_ORIGINS", LOCAL)
    for _ in range(2):
        with TestClient(app) as c:
            api = WebApi(c, FakeClock(), RecordingSender())
            assert allowed(api, ORIGIN)
            assert not allowed(api, LOCAL)


# ================================================================ 성질

_LABEL = st.from_regex(r"[a-z][a-z0-9]{0,6}(-[a-z0-9]{1,4})?", fullmatch=True)
_HOST = st.lists(_LABEL, min_size=1, max_size=3).map(".".join)
_PORT = st.from_regex(r"[0-9]{1,5}", fullmatch=True)
_OPT_PORT = st.one_of(st.just(""), _PORT.map(lambda p: ":" + p))
_HTTPS = st.builds(lambda h, p: f"https://{h}{p}", _HOST, _OPT_PORT).filter(
    lambda o: o.split("//")[1].split(":")[0] not in ("localhost", "127.0.0.1")
)
_LOCAL = st.builds(
    lambda h, p: f"http://{h}{p}", st.sampled_from(["localhost", "127.0.0.1"]), _OPT_PORT
)
VALID_ORIGIN = st.one_of(_HTTPS, _LOCAL)


def _break(origin: str, how: str, pos: int) -> str:
    if how == "upper":
        letters = [i for i, c in enumerate(origin) if c.isalpha()]
        i = letters[pos % len(letters)]
        return origin[:i] + origin[i].upper() + origin[i + 1 :]
    if how == "slash":
        return origin + "/"
    if how == "path":
        return origin + "/x"
    if how == "http":
        return origin.replace("https://", "http://", 1) if origin.startswith("https") else "*"
    if how == "underscore":
        return origin.replace("://", "://_", 1)
    if how == "long-port":
        return origin.split("://")[0] + "://localhost:123456"
    if how == "empty":
        return ""
    return "*"


INVALID_ORIGIN = st.builds(
    _break,
    VALID_ORIGIN,
    st.sampled_from(["upper", "slash", "path", "http", "underscore", "long-port", "empty", "star"]),
    st.integers(min_value=0, max_value=50),
)

# 계약의 항목 형식(테스트가 직접 쓴 판정)
_CONTRACT_FORM = re.compile(
    r"https://[a-z0-9.-]+(:[0-9]{1,5})?|http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?"
)
_PAD = st.sampled_from(["", " ", "  ", "\t", " \t ", "\n", "\r\n"])


@contextmanager
def app_with(monkeypatch: pytest.MonkeyPatch, value: str) -> Iterator[tuple[WebApi, list[Any]]]:
    monkeypatch.setenv("WEB_ORIGINS", value)
    with spy_logs() as spy:
        app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
        client = TestClient(app)
        client.__enter__()
    try:
        yield WebApi(client, FakeClock(), RecordingSender()), list(spy.records)
    finally:
        client.__exit__(None, None, None)


@settings(
    max_examples=40,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(
    entries=st.lists(
        st.tuples(st.one_of(VALID_ORIGIN, INVALID_ORIGIN), _PAD, _PAD), min_size=1, max_size=4
    ),
    stranger=VALID_ORIGIN,
)
@example(entries=[(ORIGIN, "", "")], stranger=LOCAL)
@example(entries=[(ORIGIN, " ", "\t"), ("https://retro.example.com/", "", "")], stranger=LOCAL)
@example(entries=[(LOCAL, "", ""), ("http://example.com", "", "")], stranger=ORIGIN)
@example(entries=[("", " ", "\t")], stranger=ORIGIN)
@example(entries=[("", "", ""), (ORIGIN, "", "")], stranger=LOCAL)
def test_an_origin_is_allowed_exactly_when_every_entry_is_valid_and_it_is_listed(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    entries: list[tuple[str, str, str]],
    stranger: str,
) -> None:
    names = [e for e, _, _ in entries]
    value = ",".join(f"{a}{e}{b}" for e, a, b in entries)
    blank = value.strip(" \t\n\r") == ""  # 비었거나 공백류뿐: 빈 목록, 경고 없음
    all_valid = not blank and all(_CONTRACT_FORM.fullmatch(e) for e in names)
    with app_with(monkeypatch, value) as (api, records):
        assert len(warnings_in(records)) == (0 if all_valid or blank else 1), (value, all_valid)
        for e in names:
            if e and _CONTRACT_FORM.fullmatch(e):
                assert allowed(api, e) is all_valid, (value, e)
            elif e:
                assert not allowed(api, e), (value, e)
        if stranger not in names:
            assert not allowed(api, stranger), (value, stranger)
