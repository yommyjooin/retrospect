"""계약: `docs/architecture/server-foundation.md` "`app.kakao`" (#30).

`KakaoApi`가 카카오에 보내는 HTTP 문장을 `httpx.MockTransport`로 확인한다
(auth 계약 "테스트 이음새").

- `authorize_url(state)`:
  `{auth}/oauth/authorize?response_type=code&client_id=..&redirect_uri=..&state=..`
  (이 순서, `urlencode` 규칙, 다른 쿼리 없음, 네트워크 없음). base URL 끝의 `/`는 모두 지운다.
- `login(code)`: ① `POST {auth}/oauth/token`(form, 다섯 키만) ② `GET {api}/v2/user/me`(Bearer).
  `invalid_grant` → `KakaoCodeRejected`. 그 밖의 비200 → `KakaoError("http_status")`,
  200인데 모양이 다름 → `KakaoError("bad_response")`. `id`는 1..2^63-1 정수(bool 아님).
- `unlink(token)`: `POST {api}/v1/user/unlink`, Bearer, form Content-Type, 본문 없음.
  200이면 `None`.
- 재시도는 연결을 맺지 못했을 때(`ConnectError`, `ConnectTimeout`)만 한 번. 두 번 다 → `connect`.
  그 밖의 httpx 예외 → `transport`(다시 시도 없음). 시도는 `timeout_seconds` 안에 끝난다(`timeout`).
- 실패하면 `app.kakao` 로거에 `WARNING` 한 줄(호출 이름, reason, 상태 코드,
  형식이 맞는 오류 이름만).
- 로그·예외에 인가 코드, state, 토큰, 회원번호, 키, 시크릿, 응답 본문이 없다.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any
from urllib.parse import parse_qs, urlencode

import httpx
import pytest

# isort: split
from tests.acceptance.support_errors import spy_logs
from tests.acceptance.support_kakao import MAX_KAKAO_ID, kakao_module
from tests.acceptance.support_lines import token
from tests.acceptance.support_solapi import exception_text

AUTH = "https://kauth.kakao.test"
API = "https://kapi.kakao.test"
FORM = "application/x-www-form-urlencoded;charset=utf-8"

Step = Callable[[httpx.Request], Awaitable[httpx.Response]]


class Script:
    """요청마다 정해 둔 단계를 순서대로 쓴다. 받은 요청을 모두 남긴다."""

    def __init__(self, *steps: Step) -> None:
        self.steps = list(steps)
        self.requests: list[httpx.Request] = []

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        assert self.steps, f"정해 둔 것보다 요청이 많다: {request.method} {request.url}"
        return await self.steps.pop(0)(request)

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)


def respond(status: int = 200, *, json_body: Any = None, content: bytes | None = None) -> Step:
    async def step(request: httpx.Request) -> httpx.Response:
        if content is not None:
            return httpx.Response(status, content=content)
        return httpx.Response(status, json=json_body)

    return step


def raises(exc_type: type[httpx.RequestError]) -> Step:
    async def step(request: httpx.Request) -> httpx.Response:
        raise exc_type("boom", request=request)

    return step


def stall(seconds: float) -> Step:
    async def step(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(seconds)
        return httpx.Response(200, json={"access_token": "late"})

    return step


class Secrets:
    """한 테스트의 표식 값. 로그·예외에 나오면 샌 것이다."""

    def __init__(self) -> None:
        self.key = "K" + token("rk").replace("-", "")
        self.secret = "S" + token("cs").replace("-", "")
        self.redirect = "https://retro.example.com/kakao/back"
        self.code = token("code")
        self.state = token("state")
        self.access = token("at")
        self.refresh = token("rt")
        self.id_token = token("it")
        self.user_id = 9_123_456_789_012

    def all(self) -> list[str]:
        return [
            self.key,
            self.secret,
            self.code,
            self.state,
            self.access,
            self.refresh,
            self.id_token,
            str(self.user_id),
        ]

    def token_ok(self) -> Step:
        return respond(
            200,
            json_body={
                "access_token": self.access,
                "refresh_token": self.refresh,
                "id_token": self.id_token,
                "token_type": "bearer",
                "expires_in": 21599,
            },
        )

    def me_ok(self, user_id: Any = None) -> Step:
        return respond(200, json_body={"id": self.user_id if user_id is None else user_id})


def make_api(s: Secrets, script: Script, **kw: Any) -> Any:
    kw.setdefault("auth_base_url", AUTH)
    kw.setdefault("api_base_url", API)
    return kakao_module().KakaoApi(s.key, s.secret, s.redirect, transport=script.transport(), **kw)


async def failure(call: Awaitable[Any]) -> BaseException:
    try:
        await call
    except Exception as exc:
        return exc
    raise AssertionError("예외가 올라와야 한다")


def assert_kakao_error(exc: BaseException, reason: str) -> None:
    k = kakao_module()
    assert type(exc) is k.KakaoError, repr(exc)
    assert exc.reason == reason, exc.reason  # type: ignore[attr-defined]
    assert str(exc) == reason
    assert exc.__cause__ is None and exc.__context__ is None


# ---------------------------------------------------------------- 공개 이름


def test_kakao_login_is_frozen_and_its_repr_and_str_hide_the_id_and_token() -> None:
    k = kakao_module()
    login = k.KakaoLogin(user_id=8_765_432_109, access_token="at-secret-value-123")
    assert (login.user_id, login.access_token) == (8_765_432_109, "at-secret-value-123")
    for text in (repr(login), str(login)):
        assert "8765432109" not in text and "at-secret-value-123" not in text, text
    with pytest.raises(AttributeError):
        login.user_id = 1


def test_kakao_error_str_is_its_reason_and_code_rejected_takes_no_args() -> None:
    k = kakao_module()
    err = k.KakaoError("timeout")
    assert err.reason == "timeout" and str(err) == "timeout"
    assert isinstance(err, Exception)
    rejected = k.KakaoCodeRejected()
    assert isinstance(rejected, Exception) and rejected.args == ()


# ---------------------------------------------------------------- 생성자

GOOD = ("abcDEF0123", "Zz9", "https://retro.example.com/auth/kakao")
BAD_CTOR = {
    "empty_key": ("", GOOD[1], GOOD[2]),
    "key_with_dash": ("abc-def", GOOD[1], GOOD[2]),
    "key_129_chars": ("a" * 129, GOOD[1], GOOD[2]),
    "key_non_ascii": ("키abc", GOOD[1], GOOD[2]),
    "empty_secret": (GOOD[0], "", GOOD[2]),
    "secret_with_space": (GOOD[0], "ab cd", GOOD[2]),
    "redirect_http_other_host": (GOOD[0], GOOD[1], "http://retro.example.com/back"),
    "redirect_with_query": (GOOD[0], GOOD[1], "https://retro.example.com/back?x=1"),
    "redirect_with_fragment": (GOOD[0], GOOD[1], "https://retro.example.com/back#x"),
    "redirect_no_path": (GOOD[0], GOOD[1], "https://retro.example.com"),
    "redirect_upper_host": (GOOD[0], GOOD[1], "https://Retro.example.com/back"),
    "redirect_ftp": (GOOD[0], GOOD[1], "ftp://retro.example.com/back"),
    "redirect_path_201": (GOOD[0], GOOD[1], "https://retro.example.com/" + "a" * 200),
}


@pytest.mark.parametrize("args", list(BAD_CTOR.values()), ids=list(BAD_CTOR))
def test_kakao_api_rejects_values_outside_the_env_rules_with_a_value_error_without_values(
    args: tuple[str, str, str],
) -> None:
    with pytest.raises(ValueError) as info:
        kakao_module().KakaoApi(*args)
    text = exception_text(info.value)
    for value in args:
        if len(value) >= 3:
            assert value not in text, "오류 메시지에 값이 나오면 안 된다"


GOOD_CTOR = {
    "key_128": ("a" * 128, "b" * 128, GOOD[2]),
    "key_1": ("a", "b", GOOD[2]),
    "localhost_port": (GOOD[0], GOOD[1], "http://localhost:5173/auth/kakao"),
    "loopback": (GOOD[0], GOOD[1], "http://127.0.0.1/k"),
    "https_port": (GOOD[0], GOOD[1], "https://retro.dogu.im:8443/a/b-c_d~e"),
    "path_200": (GOOD[0], GOOD[1], "https://retro.example.com/" + "a" * 199),
}


@pytest.mark.parametrize("args", list(GOOD_CTOR.values()), ids=list(GOOD_CTOR))
def test_kakao_api_accepts_values_inside_the_env_rules(args: tuple[str, str, str]) -> None:
    kakao_module().KakaoApi(*args)


def test_kakao_api_repr_hides_the_rest_api_key_and_client_secret() -> None:
    s = Secrets()
    api = make_api(s, Script())
    assert s.key not in repr(api) and s.secret not in repr(api)


# ---------------------------------------------------------------- authorize_url


def test_authorize_url_is_the_contract_url_in_order_without_network() -> None:
    s = Secrets()
    script = Script()
    url = make_api(s, script).authorize_url(s.state)
    query = urlencode(
        [
            ("response_type", "code"),
            ("client_id", s.key),
            ("redirect_uri", s.redirect),
            ("state", s.state),
        ]
    )
    assert url == f"{AUTH}/oauth/authorize?{query}"
    assert script.requests == []


def test_authorize_url_strips_every_trailing_slash_of_the_base_url() -> None:
    s = Secrets()
    url = make_api(s, Script(), auth_base_url=AUTH + "///").authorize_url(s.state)
    assert url.startswith(f"{AUTH}/oauth/authorize?"), url


def test_authorize_url_has_no_prompt_or_scope() -> None:
    s = Secrets()
    url = make_api(s, Script()).authorize_url(s.state)
    assert "prompt" not in url and "scope" not in url


def test_kakao_api_defaults_to_the_kakao_hosts() -> None:
    s = Secrets()
    url = kakao_module().KakaoApi(s.key, s.secret, s.redirect).authorize_url(s.state)
    assert url.startswith("https://kauth.kakao.com/oauth/authorize?"), url


# ---------------------------------------------------------------- login: 요청 모양


async def test_login_posts_the_code_form_to_the_token_endpoint_then_gets_user_me() -> None:
    s = Secrets()
    script = Script(s.token_ok(), s.me_ok())
    result = await make_api(s, script).login(s.code)
    assert (result.user_id, result.access_token) == (s.user_id, s.access)
    assert len(script.requests) == 2
    tok, me = script.requests
    assert (tok.method, str(tok.url)) == ("POST", f"{AUTH}/oauth/token")
    assert tok.headers["content-type"] == FORM
    form = parse_qs(tok.content.decode("ascii"), keep_blank_values=True, strict_parsing=True)
    assert form == {
        "grant_type": ["authorization_code"],
        "client_id": [s.key],
        "redirect_uri": [s.redirect],
        "code": [s.code],
        "client_secret": [s.secret],
    }
    assert (me.method, str(me.url)) == ("GET", f"{API}/v2/user/me")
    assert me.headers["authorization"] == f"Bearer {s.access}"
    assert me.url.query == b""


async def test_login_strips_trailing_slashes_of_both_base_urls() -> None:
    s = Secrets()
    script = Script(s.token_ok(), s.me_ok())
    api = make_api(s, script, auth_base_url=AUTH + "//", api_base_url=API + "/")
    await api.login(s.code)
    assert [str(r.url) for r in script.requests] == [f"{AUTH}/oauth/token", f"{API}/v2/user/me"]


@pytest.mark.parametrize("user_id", [1, MAX_KAKAO_ID], ids=["one", "int64_max"])
async def test_login_accepts_member_ids_at_the_64_bit_bounds(user_id: int) -> None:
    s = Secrets()
    result = await make_api(s, Script(s.token_ok(), s.me_ok(user_id))).login(s.code)
    assert result.user_id == user_id


async def test_login_ignores_extra_keys_of_user_me() -> None:
    s = Secrets()
    me = respond(200, json_body={"id": s.user_id, "kakao_account": {"x": 1}, "connected_at": "t"})
    result = await make_api(s, Script(s.token_ok(), me)).login(s.code)
    assert result.user_id == s.user_id


# ---------------------------------------------------------------- login: 실패

TOKEN_FAILS: dict[str, tuple[Step, str]] = {
    "invalid_client_401": (respond(401, json_body={"error": "invalid_client"}), "http_status"),
    "server_500": (respond(500, content=b"oops"), "http_status"),
    "invalid_request_400": (respond(400, json_body={"error": "invalid_request"}), "http_status"),
    "grant_not_object_400": (respond(400, json_body=["invalid_grant"]), "http_status"),
    "no_access_token": (respond(200, json_body={"token_type": "bearer"}), "bad_response"),
    "empty_access_token": (respond(200, json_body={"access_token": ""}), "bad_response"),
    "number_access_token": (respond(200, json_body={"access_token": 12}), "bad_response"),
    "list_body": (respond(200, json_body=[]), "bad_response"),
    "not_json": (respond(200, content=b"<html>"), "bad_response"),
}


@pytest.mark.parametrize("case", list(TOKEN_FAILS), ids=list(TOKEN_FAILS))
async def test_token_endpoint_failures_raise_kakao_error_and_skip_user_me(case: str) -> None:
    s = Secrets()
    step, reason = TOKEN_FAILS[case]
    script = Script(step)
    exc = await failure(make_api(s, script).login(s.code))
    assert_kakao_error(exc, reason)
    assert len(script.requests) == 1


@pytest.mark.parametrize("status", [400, 401])
async def test_invalid_grant_raises_kakao_code_rejected_without_cause(status: int) -> None:
    s = Secrets()
    script = Script(respond(status, json_body={"error": "invalid_grant", "error_code": "KOE320"}))
    exc = await failure(make_api(s, script).login(s.code))
    assert type(exc) is kakao_module().KakaoCodeRejected
    assert exc.args == ()
    assert exc.__cause__ is None and exc.__context__ is None
    assert len(script.requests) == 1


ME_FAILS: dict[str, tuple[Step, str]] = {
    "status_401": (
        respond(401, json_body={"msg": "this access token does not exist"}),
        "http_status",
    ),
    "status_500": (respond(500, content=b"x"), "http_status"),
    "no_id": (respond(200, json_body={"kakao_account": {}}), "bad_response"),
    "zero": (respond(200, json_body={"id": 0}), "bad_response"),
    "negative": (respond(200, json_body={"id": -5}), "bad_response"),
    "over_int64": (respond(200, json_body={"id": MAX_KAKAO_ID + 1}), "bad_response"),
    "bool": (respond(200, json_body={"id": True}), "bad_response"),
    "string": (respond(200, json_body={"id": "1234567890"}), "bad_response"),
    "float": (respond(200, json_body={"id": 1234567890.5}), "bad_response"),
    "not_object": (respond(200, json_body=[1]), "bad_response"),
    "not_json": (respond(200, content=b"nope"), "bad_response"),
}


@pytest.mark.parametrize("case", list(ME_FAILS), ids=list(ME_FAILS))
async def test_user_me_failures_raise_kakao_error(case: str) -> None:
    s = Secrets()
    step, reason = ME_FAILS[case]
    script = Script(s.token_ok(), step)
    assert_kakao_error(await failure(make_api(s, script).login(s.code)), reason)
    assert len(script.requests) == 2


# ---------------------------------------------------------------- 재시도·시간 제한


@pytest.mark.parametrize(
    "exc_type", [httpx.ConnectError, httpx.ConnectTimeout], ids=["connect_error", "connect_timeout"]
)
async def test_a_connect_failure_is_retried_once_and_then_succeeds(
    exc_type: type[httpx.RequestError],
) -> None:
    s = Secrets()
    script = Script(raises(exc_type), s.token_ok(), s.me_ok())
    result = await make_api(s, script).login(s.code)
    assert result.user_id == s.user_id
    assert [str(r.url) for r in script.requests] == [
        f"{AUTH}/oauth/token",
        f"{AUTH}/oauth/token",
        f"{API}/v2/user/me",
    ]


@pytest.mark.parametrize(
    "exc_type", [httpx.ConnectError, httpx.ConnectTimeout], ids=["connect_error", "connect_timeout"]
)
async def test_two_connect_failures_raise_connect_after_exactly_two_attempts(
    exc_type: type[httpx.RequestError],
) -> None:
    s = Secrets()
    script = Script(raises(exc_type), raises(exc_type))
    assert_kakao_error(await failure(make_api(s, script).login(s.code)), "connect")
    assert len(script.requests) == 2


async def test_a_connect_failure_on_user_me_is_also_retried_once() -> None:
    s = Secrets()
    script = Script(s.token_ok(), raises(httpx.ConnectError), s.me_ok())
    assert (await make_api(s, script).login(s.code)).user_id == s.user_id
    assert len(script.requests) == 3


@pytest.mark.parametrize(
    "exc_type",
    [httpx.RemoteProtocolError, httpx.ReadError, httpx.WriteError],
    ids=["remote_protocol", "read_error", "write_error"],
)
async def test_other_transport_errors_raise_transport_without_retry(
    exc_type: type[httpx.RequestError],
) -> None:
    s = Secrets()
    script = Script(raises(exc_type))
    assert_kakao_error(await failure(make_api(s, script).login(s.code)), "transport")
    assert len(script.requests) == 1


@pytest.mark.parametrize(
    "exc_type", [httpx.ReadTimeout, httpx.WriteTimeout], ids=["read_timeout", "write_timeout"]
)
async def test_a_read_or_write_timeout_after_connecting_raises_timeout_without_retry(
    exc_type: type[httpx.RequestError],
) -> None:
    # 명확화(66399fb): 연결을 맺은 뒤의 ReadTimeout·WriteTimeout은 `timeout`, 다시 시도 없음.
    s = Secrets()
    script = Script(raises(exc_type))
    assert_kakao_error(await failure(make_api(s, script).login(s.code)), "timeout")
    assert len(script.requests) == 1


async def test_a_pool_timeout_raises_transport_without_retry() -> None:
    # 명확화(66399fb): PoolTimeout은 SolapiSender처럼 `transport`.
    s = Secrets()
    script = Script(raises(httpx.PoolTimeout))
    assert_kakao_error(await failure(make_api(s, script).login(s.code)), "transport")
    assert len(script.requests) == 1


async def test_an_unlink_read_timeout_raises_timeout_without_retry() -> None:
    s = Secrets()
    script = Script(raises(httpx.ReadTimeout))
    assert_kakao_error(await failure(make_api(s, script).unlink(s.access)), "timeout")
    assert len(script.requests) == 1


async def test_an_attempt_longer_than_timeout_seconds_raises_timeout_without_retry() -> None:
    s = Secrets()
    script = Script(stall(5.0))
    started = time.monotonic()
    exc = await failure(make_api(s, script, timeout_seconds=0.2).login(s.code))
    assert time.monotonic() - started < 3.0
    assert_kakao_error(exc, "timeout")
    assert len(script.requests) == 1


# ---------------------------------------------------------------- unlink


async def test_unlink_posts_to_the_unlink_endpoint_with_the_bearer_token_and_no_body() -> None:
    s = Secrets()
    script = Script(respond(200, json_body={"id": s.user_id}))
    assert await make_api(s, script).unlink(s.access) is None
    (req,) = script.requests
    assert (req.method, str(req.url)) == ("POST", f"{API}/v1/user/unlink")
    assert req.headers["authorization"] == f"Bearer {s.access}"
    assert req.headers["content-type"] == FORM
    assert req.content == b""


@pytest.mark.parametrize("status", [400, 401, 500])
async def test_unlink_that_is_not_200_raises_http_status(status: int) -> None:
    s = Secrets()
    script = Script(respond(status, json_body={"msg": "no"}))
    assert_kakao_error(await failure(make_api(s, script).unlink(s.access)), "http_status")
    assert len(script.requests) == 1


# ---------------------------------------------------------------- 기록과 누출


def kakao_warnings(records: list[logging.LogRecord]) -> list[logging.LogRecord]:
    return [r for r in records if r.name == "app.kakao" and r.levelno >= logging.WARNING]


FAIL_CASES: dict[str, tuple[str, list[Step], str]] = {
    "token_http_status": (
        "token",
        [respond(401, json_body={"error": "invalid_client"})],
        "http_status",
    ),
    "token_rejected": ("token", [respond(400, json_body={"error": "invalid_grant"})], "rejected"),
    "token_connect": ("token", [raises(httpx.ConnectError), raises(httpx.ConnectError)], "connect"),
    "me_bad_response": ("user_me", [], "bad_response"),
    "unlink_http_status": ("unlink", [respond(401, json_body={"msg": "x"})], "http_status"),
}


@pytest.mark.parametrize("case", list(FAIL_CASES), ids=list(FAIL_CASES))
async def test_each_failure_leaves_one_app_kakao_warning_naming_the_call_and_reason(
    case: str,
) -> None:
    s = Secrets()
    call, steps, reason = FAIL_CASES[case]
    if call == "user_me":
        steps = [s.token_ok(), respond(200, json_body={"id": "x"})]
    script = Script(*steps)
    api = make_api(s, script)
    with spy_logs() as spy:
        exc = await failure(api.unlink(s.access) if call == "unlink" else api.login(s.code))
    lines = kakao_warnings(spy.records)
    assert len(lines) == 1, [r.getMessage() for r in lines]
    assert lines[0].levelno == logging.WARNING
    msg = lines[0].getMessage()
    assert call in msg, msg
    if reason == "rejected":
        assert "invalid_grant" in msg, msg
    else:
        assert reason in msg, msg
        if reason == "http_status":
            assert "401" in msg, msg
    leaked = [x for x in s.all() if x in spy.text() or x in exception_text(exc)]
    assert leaked == [], "로그·예외에 카카오 값이 나왔다"


async def test_the_kakao_error_name_is_logged_only_when_it_is_a_short_ascii_word() -> None:
    s = Secrets()
    weird = token("err") + " !"
    script = Script(respond(400, json_body={"error": weird}))
    with spy_logs() as spy:
        exc = await failure(make_api(s, script).login(s.code))
    assert_kakao_error(exc, "http_status")
    assert weird.strip(" !") not in spy.text()


async def test_response_bodies_never_reach_logs_or_exceptions() -> None:
    s = Secrets()
    body_marker = token("body")
    script = Script(respond(500, json_body={"error": "server_error", "detail": body_marker}))
    with spy_logs() as spy:
        exc = await failure(make_api(s, script).login(s.code))
    assert body_marker not in spy.text() and body_marker not in exception_text(exc)


async def test_a_successful_login_logs_no_kakao_value() -> None:
    s = Secrets()
    with spy_logs() as spy:
        await make_api(s, Script(s.token_ok(), s.me_ok())).login(s.code)
        await make_api(s, Script(respond(200, json_body={"id": s.user_id}))).unlink(s.access)
    text = spy.text()
    assert [x for x in s.all() if x in text] == []
