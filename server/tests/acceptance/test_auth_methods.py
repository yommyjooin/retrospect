"""계약(#649): `docs/architecture/contracts/auth.md` "`GET /auth/methods`".

- 인증 없음. 세션 쿠키·`Authorization`이 있어도, 틀려도, 만료됐어도 결과가 같다(`401`이 없다).
  `GET`이라 CSRF 검사가 없다. CORS·`Cache-Control: no-store`는 "웹 세션"을 따른다.
- 성공: 언제나 `200 {"phone": bool, "kakao": bool}`. 키는 정확히 이 둘이다.
  - `phone`: 발송기가 있고(`sms_sender`를 줌, 또는 `SMS_SENDER`에서 만듦) 시작할 때 DB 엔진과
    번호 암호화 준비가 끝났을 때만 `true`.
  - `kakao`: 카카오 켜짐(`kakao_client`를 줌, 또는 `KAKAO_*` 세 값이 맞음)이고 시작할 때 DB 엔진과
    번호 암호화 준비가 끝났을 때만 `true`.
  - 값은 시작할 때(lifespan) 정해지고 앱이 도는 동안 바뀌지 않는다. 요청 처리 중 DB 오류,
    문자 발송 실패, 카카오 `5xx`는 이 값을 바꾸지 않는다.
- DB에 접속하지 않고, 문자를 보내지 않고, 카카오를 부르지 않는다. DB에 접속할 수 없어도 `200`.
- 이 요청의 응답과 이 요청을 처리하며 남기는 로그에 설정 값과 꺼진 이유가 나오지 않는다
  (시작할 때의 기록은 "실행 환경"을 따른다, 5f2c944). 행동 이벤트를 남기지 않는다.
- `ORIGIN_SECRET` 검사의 `404`는 "기본 주소 직접 접근 막기" 그대로다(5f2c944).

시작할 때 준비 실패(키셋, DB 엔진)는 `test_auth_methods_unready.py`(새 프로세스),
`phone`·`kakao`와 각 엔드포인트의 준비 실패 `503`이 맞는 성질은 `test_auth_methods_property.py`.
"""

from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

# isort: split
from tests.acceptance.support import (
    FakeClock,
    RecordingSender,
    create_auth_app,
    new_phone,
    tables_renamed,
)
from tests.acceptance.support_auth_methods import (
    KAKAO_PROBE_READY,
    METHODS_PATH,
    OTP_PROBE_READY,
    SOLAPI_VARS,
    UNSET,
    PoolCheckouts,
    assert_probe,
    get_methods,
    kakao_probe,
    methods_of,
    otp_probe,
    started_app,
    valid_kakao,
    valid_solapi,
)
from tests.acceptance.support_errors import ConsoleSends, spy_logs
from tests.acceptance.support_kakao import (
    KAKAO_ENV,
    FakeKakao,
    KakaoAppFactory,
    KakaoWeb,
    kakao_module,
)
from tests.acceptance.support_lines import assert_no_events, capture_lines
from tests.acceptance.support_web import ORIGIN, SESSION_COOKIE, cookie_header, header_tokens

SEC = timedelta(seconds=1)


class RaisingSender:
    """보낼 때마다 예외를 올리는 발송기(문자 발송 실패)."""

    def __init__(self) -> None:
        self.calls = 0

    async def send(self, to_e164: str, text: str) -> None:
        self.calls += 1
        raise RuntimeError("send failed")


# ================================================================ 모양


def test_methods_is_200_with_exactly_phone_and_kakao_booleans(kweb: KakaoWeb) -> None:
    r = get_methods(kweb.client)
    assert methods_of(r) == (True, True)
    assert r.headers.get("content-type", "").startswith("application/json")


def test_methods_with_both_off_is_still_200_with_both_false(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch) as client:
        assert methods_of(get_methods(client)) == (False, False)


def test_methods_needs_no_login_and_never_answers_401(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch) as client:
        r = get_methods(client)
    assert r.status_code == 200, r.text
    assert "www-authenticate" not in r.headers


# ================================================================ phone: 발송기


def test_phone_is_true_when_an_sms_sender_is_given(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch, sms_sender=RecordingSender()) as client:
        assert methods_of(get_methods(client))[0] is True


@pytest.mark.parametrize(
    "sms_env",
    [None, "", "nope", "solapi"],
    ids=["unset", "empty", "unknown", "solapi-without-values"],
)
def test_a_given_sms_sender_wins_over_sms_sender_env(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, sms_env: str | None
) -> None:
    # `sms_sender`를 주면 `SMS_SENDER`는 보지 않는다(실행 환경).
    with started_app(monkeypatch, sms_sender=RecordingSender(), sms_env=sms_env) as client:
        assert methods_of(get_methods(client))[0] is True


@pytest.mark.parametrize(
    "sms_env",
    ["console", " CONSOLE\t", "Console"],
    ids=["console", "padded-upper", "title"],
)
def test_phone_is_true_with_sms_sender_console(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends, sms_env: str
) -> None:
    with started_app(monkeypatch, sms_env=sms_env) as client:
        assert methods_of(get_methods(client))[0] is True
    assert console_sends.sent == []


def test_phone_is_true_with_sms_sender_solapi_and_three_valid_values(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch, sms_env="solapi", solapi=valid_solapi()) as client:
        assert methods_of(get_methods(client))[0] is True


@pytest.mark.parametrize("missing", SOLAPI_VARS, ids=["no-key", "no-secret", "no-number"])
def test_phone_is_false_with_sms_sender_solapi_and_one_value_missing(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, missing: str
) -> None:
    values = {k: v for k, v in valid_solapi().items() if k != missing}
    with started_app(monkeypatch, sms_env="solapi", solapi=values) as client:
        assert methods_of(get_methods(client))[0] is False


@pytest.mark.parametrize(
    ("name", "bad"),
    [("SOLAPI_API_KEY", "bad-key"), ("SOLAPI_API_SECRET", "   "), ("SOLAPI_SENDER_NUMBER", "12")],
    ids=["key-with-dash", "blank-secret", "short-number"],
)
def test_phone_is_false_with_sms_sender_solapi_and_one_value_invalid(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, name: str, bad: str
) -> None:
    values = {**valid_solapi(), name: bad}
    with started_app(monkeypatch, sms_env="solapi", solapi=values) as client:
        assert methods_of(get_methods(client))[0] is False


@pytest.mark.parametrize(
    "sms_env",
    [None, "", "   ", "nope", "consoles", "sms"],
    ids=["unset", "empty", "spaces", "unknown", "consoles", "sms"],
)
def test_phone_is_false_without_a_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, sms_env: str | None
) -> None:
    with started_app(monkeypatch, sms_env=sms_env) as client:
        assert methods_of(get_methods(client))[0] is False


def test_phone_is_false_when_solapi_values_are_set_but_sms_sender_is_unset(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    # `SOLAPI_*`는 `SMS_SENDER`가 `solapi`일 때만 읽는다. 값이 있다는 것만으로 켜지지 않는다.
    with started_app(monkeypatch, sms_env=None, solapi=valid_solapi()) as client:
        assert methods_of(get_methods(client))[0] is False


# ================================================================ kakao


def test_kakao_is_true_when_a_kakao_client_is_given(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch, kakao_client=FakeKakao()) as client:
        assert methods_of(get_methods(client))[1] is True


def test_a_given_kakao_client_wins_over_broken_kakao_env(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = {"KAKAO_REST_API_KEY": "bad-key"}
    with started_app(monkeypatch, kakao_client=FakeKakao(), kakao_env=env) as client:
        assert methods_of(get_methods(client))[1] is True


def test_kakao_is_true_with_three_valid_kakao_env_values(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch, kakao_env=valid_kakao()) as client:
        assert methods_of(get_methods(client))[1] is True


def test_kakao_is_false_without_kakao_env(auth_db: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    with started_app(monkeypatch) as client:
        assert methods_of(get_methods(client))[1] is False


@pytest.mark.parametrize("only", KAKAO_ENV, ids=["only-key", "only-secret", "only-redirect"])
def test_kakao_is_false_with_only_one_kakao_env_value(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, only: str
) -> None:
    env = {only: valid_kakao()[only]}
    with started_app(monkeypatch, kakao_env=env) as client:
        assert methods_of(get_methods(client))[1] is False


@pytest.mark.parametrize("missing", KAKAO_ENV, ids=["no-key", "no-secret", "no-redirect"])
def test_kakao_is_false_with_one_kakao_env_value_missing(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, missing: str
) -> None:
    env = {k: v for k, v in valid_kakao().items() if k != missing}
    with started_app(monkeypatch, kakao_env=env) as client:
        assert methods_of(get_methods(client))[1] is False


def test_kakao_is_false_with_one_kakao_env_value_invalid(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = {**valid_kakao(), "KAKAO_REDIRECT_URI": "http://retro.example.com/back"}
    with started_app(monkeypatch, kakao_env=env) as client:
        assert methods_of(get_methods(client))[1] is False


@pytest.mark.parametrize(
    ("give_sender", "give_kakao", "expected"),
    [(True, False, (True, False)), (False, True, (False, True))],
    ids=["phone-only", "kakao-only"],
)
def test_phone_and_kakao_are_decided_separately(
    auth_db: Any,
    monkeypatch: pytest.MonkeyPatch,
    give_sender: bool,
    give_kakao: bool,
    expected: tuple[bool, bool],
) -> None:
    with started_app(
        monkeypatch,
        sms_sender=RecordingSender() if give_sender else UNSET,
        kakao_client=FakeKakao() if give_kakao else UNSET,
    ) as client:
        assert methods_of(get_methods(client)) == expected


# ================================================================ 시작할 때의 준비


@pytest.mark.parametrize(
    "bad_url", [None, "not-a-database-url"], ids=["no-database-url", "unusable-database-url"]
)
def test_both_are_false_when_startup_has_no_database_engine(
    migrated: str, monkeypatch: pytest.MonkeyPatch, bad_url: str | None
) -> None:
    with started_app(
        monkeypatch,
        sms_sender=RecordingSender(),
        kakao_client=FakeKakao(),
        kakao_env=valid_kakao(),
        sms_env="console",
        database_url=bad_url,
    ) as client:
        r = get_methods(client)
        assert methods_of(r) == (False, False)
        # 같은 앱에서 두 엔드포인트는 준비 실패 503이다(반례 확인).
        assert_probe(otp_probe(client), on=False, ready_status=OTP_PROBE_READY)
        assert_probe(kakao_probe(client), on=False, ready_status=KAKAO_PROBE_READY)


UNREACHABLE_DATABASE_URL = "postgresql+asyncpg://nobody:pw@127.0.0.1:1/nodb"


def test_both_stay_true_when_the_database_is_unreachable_but_the_engine_was_made(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    sender, kakao = RecordingSender(), FakeKakao()
    with started_app(
        monkeypatch, sms_sender=sender, kakao_client=kakao, database_url=UNREACHABLE_DATABASE_URL
    ) as client:
        for _ in range(3):
            assert methods_of(get_methods(client)) == (True, True)
        assert_probe(otp_probe(client), on=True, ready_status=OTP_PROBE_READY)
    assert sender.sent == []
    assert kakao.calls() == (0, 0, 0)


def test_the_value_is_read_again_at_each_startup_of_the_same_app(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    monkeypatch.delenv("SMS_SENDER", raising=False)
    for name in KAKAO_ENV:
        monkeypatch.delenv(name, raising=False)
    app = create_auth_app(clock=FakeClock())
    with TestClient(app) as client:
        assert methods_of(get_methods(client)) == (False, False)
    monkeypatch.setenv("SMS_SENDER", "console")
    for name, value in valid_kakao().items():
        monkeypatch.setenv(name, value)
    with TestClient(app) as client:
        assert methods_of(get_methods(client)) == (True, True)


def test_the_value_does_not_change_while_the_app_runs_when_env_changes(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    with started_app(monkeypatch) as client:
        assert methods_of(get_methods(client)) == (False, False)
        monkeypatch.setenv("SMS_SENDER", "console")
        for name, value in valid_kakao().items():
            monkeypatch.setenv(name, value)
        assert methods_of(get_methods(client)) == (False, False)
    with started_app(monkeypatch, sms_env="console", kakao_env=valid_kakao()) as client:
        assert methods_of(get_methods(client)) == (True, True)
        monkeypatch.delenv("SMS_SENDER")
        for name in KAKAO_ENV:
            monkeypatch.delenv(name)
        assert methods_of(get_methods(client)) == (True, True)


# ======================================================== 요청 처리 중 실패는 값을 바꾸지 않음


async def test_a_database_error_during_requests_does_not_change_the_value_and_methods_stays_200(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    phone = new_phone()
    async with tables_renamed(auth_db):
        failed = kweb.request(phone)
        r = get_methods(kweb.client)
        assert methods_of(r) == (True, True)
    assert failed.status_code == 503, failed.text
    assert methods_of(get_methods(kweb.client)) == (True, True)


def test_an_sms_send_failure_does_not_change_phone(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    sender = RaisingSender()
    w = kakao_app_factory(sms_sender=sender, raise_server_exceptions=False)
    r = w.request(new_phone())
    assert r.status_code == 503, r.text
    assert sender.calls == 1
    assert methods_of(get_methods(w.client)) == (True, True)


def test_a_kakao_failure_does_not_change_kakao(
    kakao_app_factory: KakaoAppFactory, fake_kakao: FakeKakao
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    code = fake_kakao.grant_error(kakao_module().KakaoError("http_status"))
    s = w.begin("login")
    r = w.kakao_login(code, s.state, s.cookie)
    assert r.status_code == 503, r.text
    assert methods_of(get_methods(w.client)) == (True, True)


# ================================================================ 인증·CSRF 상관없음


def _variants(w: KakaoWeb) -> dict[str, dict[str, str]]:
    """같은 결과를 내야 하는 요청 헤더들."""
    live = w.web_login()
    bearer = w.login(new_phone())["token"]
    gone = w.web_login()
    assert w.send("POST", "/auth/logout", cookie=gone.token).status_code == 204
    return {
        "none": {},
        "bearer-live": {"Authorization": f"Bearer {bearer}"},
        "bearer-unknown": {"Authorization": "Bearer " + "x" * 43},
        "bearer-empty": {"Authorization": "Bearer"},
        "basic": {"Authorization": "Basic eDp5"},
        "cookie-live": cookie_header(live.token),
        "cookie-unknown": cookie_header("y" * 43),
        "cookie-empty": cookie_header(""),
        "cookie-logged-out": cookie_header(gone.token),
        "cookie-and-bad-bearer": {**cookie_header(live.token), "Authorization": "Basic eDp5"},
        "web-request": {"Origin": ORIGIN, "X-Client": "web"},
        "web-cookie-bad-origin": {
            **cookie_header(live.token),
            "Origin": "https://evil.example.com",
            "X-Client": "web",
        },
        "cookie-null-origin": {**cookie_header(live.token), "Origin": "null"},
        "x-client-app": {"X-Client": "app", "Authorization": f"Bearer {bearer}"},
    }


@pytest.mark.parametrize(
    ("phone_on", "kakao_on"),
    [(True, True), (True, False), (False, True)],
    ids=["both-on", "phone-only", "kakao-only"],
)
def test_any_auth_header_or_cookie_gives_the_same_200_body(
    kakao_app_factory: KakaoAppFactory, phone_on: bool, kakao_on: bool
) -> None:
    w = kakao_app_factory(without_sender=not phone_on, kakao_off=not kakao_on)
    # 준비 단계 로그인에는 발송기가 필요하다: 발송기 없음 앱은 같은 DB의 다른 앱으로 로그인한다.
    helper = w if phone_on else kakao_app_factory()
    variants = _variants(helper)
    expected = (phone_on, kakao_on)
    for name, headers in variants.items():
        r = get_methods(w.client, headers)
        assert methods_of(r) == expected, name
        assert r.headers.get_list("set-cookie") == [], name
        assert "www-authenticate" not in r.headers, name


def test_expired_session_cookie_and_bearer_still_get_200_without_clearing_cookie(
    kweb: KakaoWeb,
) -> None:
    p = kweb.web_login()
    bearer = kweb.login(new_phone())["token"]
    kweb.clock.advance(timedelta(days=30))
    assert kweb.send("GET", "/auth/me", cookie=p.token).status_code == 401  # 반례: 만료됨
    for headers in (cookie_header(p.token), {"Authorization": f"Bearer {bearer}"}):
        r = get_methods(kweb.client, headers)
        assert methods_of(r) == (True, True)
        assert r.headers.get_list("set-cookie") == []


def test_methods_does_not_touch_the_session(kweb: KakaoWeb) -> None:
    p = kweb.web_login()
    for _ in range(3):
        assert methods_of(get_methods(kweb.client, cookie_header(p.token))) == (True, True)
    me = kweb.send("GET", "/auth/me", cookie=p.token)
    assert me.status_code == 200, me.text


# ================================================================ 웹 세션: 캐시 금지, CORS


@pytest.mark.parametrize(
    "headers",
    [{}, {"Origin": ORIGIN, "X-Client": "web"}, {"Authorization": "Basic eDp5"}],
    ids=["plain", "web", "bad-auth"],
)
def test_methods_response_has_cache_control_no_store(
    kweb: KakaoWeb, headers: dict[str, str]
) -> None:
    r = get_methods(kweb.client, headers)
    assert r.status_code == 200
    assert "no-store" in header_tokens(r, "cache-control"), r.headers.get("cache-control")


def test_methods_from_an_allowed_origin_has_cors_headers(kweb: KakaoWeb) -> None:
    r = get_methods(kweb.client, {"Origin": ORIGIN, "X-Client": "web"})
    assert methods_of(r) == (True, True)
    assert r.headers.get("access-control-allow-origin") == ORIGIN
    assert r.headers.get("access-control-allow-credentials") == "true"
    assert "origin" in [t.lower() for t in header_tokens(r, "vary")]
    exposed = [t.lower() for t in header_tokens(r, "access-control-expose-headers")]
    assert "x-request-id" in exposed and "retry-after" in exposed


def test_methods_from_another_origin_has_no_cors_headers_but_the_same_body(
    kweb: KakaoWeb,
) -> None:
    r = get_methods(kweb.client, {"Origin": "https://evil.example.com", "X-Client": "web"})
    assert methods_of(r) == (True, True)
    assert "access-control-allow-origin" not in r.headers
    assert "access-control-allow-credentials" not in r.headers


def test_methods_preflight_from_an_allowed_origin_is_allowed(kweb: KakaoWeb) -> None:
    kweb.client.cookies.clear()
    r = kweb.client.options(
        METHODS_PATH,
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "x-client",
        },
    )
    assert r.status_code == 200, r.text
    assert r.headers.get("access-control-allow-origin") == ORIGIN


# ================================================================ DB·문자·카카오를 부르지 않음


def test_methods_checks_out_no_database_connection(
    kweb: KakaoWeb, fake_kakao: FakeKakao, sender: RecordingSender
) -> None:
    p = kweb.web_login()
    fake_kakao.forget()
    sent_before = list(sender.sent)
    with PoolCheckouts() as pool:
        for headers in ({}, cookie_header(p.token), {"Authorization": f"Bearer {p.token}"}):
            assert methods_of(get_methods(kweb.client, headers)) == (True, True)
    assert pool.count == 0
    assert sender.sent == sent_before
    assert fake_kakao.calls() == (0, 0, 0)


def test_the_pool_counter_sees_a_request_that_uses_the_database(kweb: KakaoWeb) -> None:
    # 위 테스트의 셈이 실제로 세는지 보는 반례: `/auth/me`는 세션을 DB에서 찾는다.
    p = kweb.web_login()
    with PoolCheckouts() as pool:
        assert kweb.send("GET", "/auth/me", cookie=p.token).status_code == 200
    assert pool.count > 0


def test_methods_sends_no_sms_with_the_default_console_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, console_sends: ConsoleSends
) -> None:
    with started_app(monkeypatch, sms_env="console") as client:
        for _ in range(3):
            assert methods_of(get_methods(client)) == (True, False)
    assert console_sends.sent == []


# ============================================ 설정 값·꺼진 이유가 나오지 않음, 이벤트 없음

_REASON_WORDS = (
    "SMS_SENDER",
    "SOLAPI",
    "KAKAO_",
    "KEYSET",
    "DATABASE_URL",
    "SENDER",
    "UNAVAILABLE",
    "REASON",
)


def _leak_check(text: str, values: list[str]) -> None:
    upper = text.upper()
    for v in values:
        assert v not in text, f"설정 값이 나옴: {v!r}"
    for word in _REASON_WORDS:
        assert word not in upper, f"꺼진 이유가 나옴: {word}"


@pytest.mark.parametrize(
    "case",
    ["phone-on-solapi", "phone-off-solapi-missing", "kakao-on-env", "kakao-off-partial"],
    ids=["phone-on-solapi", "phone-off-solapi-missing", "kakao-on-env", "kakao-off-partial"],
)
def test_methods_response_and_request_logs_carry_no_setting_values_or_reasons(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, case: str
) -> None:
    solapi = valid_solapi()
    kakao = valid_kakao()
    sms_env = "SoLaPi"
    if case == "phone-off-solapi-missing":
        solapi.pop("SOLAPI_API_SECRET")
    kakao_env: dict[str, str | None] = dict(kakao)
    if case == "kakao-off-partial":
        kakao_env = {"KAKAO_CLIENT_SECRET": kakao["KAKAO_CLIENT_SECRET"]}
    values = [*solapi.values(), *kakao.values(), sms_env, "solapi", "SOLAPI"]
    with (
        started_app(
            monkeypatch, sms_env=sms_env, solapi=dict(solapi), kakao_env=kakao_env
        ) as client,
        spy_logs() as spy,
    ):
        responses = [
            get_methods(client),
            get_methods(client, {"Origin": ORIGIN, "X-Client": "web"}),
            get_methods(client, {"Authorization": "Basic eDp5"}),
        ]
    for r in responses:
        assert r.status_code == 200
        header_text = "\n".join(f"{k}: {v}" for k, v in r.headers.multi_items())
        _leak_check(r.text, values)
        _leak_check(header_text, values)
    _leak_check(spy.text(), values)
    loud = [x for x in spy.app() if x.levelno >= logging.WARNING]
    assert loud == [], [x.getMessage() for x in loud]


def test_methods_records_no_behavior_event(kakao_app_factory: KakaoAppFactory) -> None:
    w = kakao_app_factory()
    p = w.web_login()
    with capture_lines() as cap:
        for headers in ({}, cookie_header(p.token), {"Origin": ORIGIN, "X-Client": "web"}):
            assert get_methods(w.client, headers).status_code == 200
    assert_no_events(cap)


def test_methods_records_no_behavior_event_when_both_are_off(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    w = kakao_app_factory(without_sender=True, kakao_off=True)
    with capture_lines() as cap:
        assert methods_of(get_methods(w.client)) == (False, False)
    assert_no_events(cap)


def test_the_session_cookie_name_is_not_set_by_methods(kweb: KakaoWeb) -> None:
    r = get_methods(kweb.client, {"Origin": ORIGIN, "X-Client": "web"})
    assert methods_of(r) == (True, True)
    assert SESSION_COOKIE not in "\n".join(r.headers.get_list("set-cookie"))


# ======================================== ORIGIN_SECRET 404는 그대로(#649 모호점 7, 5f2c944)

ORIGIN_SECRET_VALUE = "Abcdefghijklmnopqrstuvwxyz0123456789_-"


@pytest.mark.parametrize(
    "secret",
    [None, "", "wrong-" + "x" * 40, ORIGIN_SECRET_VALUE + "x"],
    ids=["no-header", "empty", "wrong", "longer"],
)
def test_methods_is_404_without_the_right_origin_secret(
    kakao_app_factory: KakaoAppFactory, secret: str | None
) -> None:
    w = kakao_app_factory(origin_secret=ORIGIN_SECRET_VALUE)
    headers = {} if secret is None else {"X-Origin-Secret": secret}
    r = get_methods(w.client, headers)
    assert r.status_code == 404, r.text
    assert r.json() == {"error": "not_found"}
    assert "access-control-allow-origin" not in r.headers


def test_methods_is_200_with_the_right_origin_secret(kakao_app_factory: KakaoAppFactory) -> None:
    w = kakao_app_factory(origin_secret=ORIGIN_SECRET_VALUE)
    r = get_methods(w.client, {"X-Origin-Secret": ORIGIN_SECRET_VALUE})
    assert methods_of(r) == (True, True)
