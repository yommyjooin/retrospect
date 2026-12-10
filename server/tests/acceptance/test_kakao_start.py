"""계약: `docs/architecture/contracts/auth.md` `POST /auth/kakao/start`, "state 쿠키",
"공통 (카카오 엔드포인트)" (#30).

- 요청 `{"purpose": "login" | "account_delete"}`(다른 키 무시).
  인증 필요 없음(세션이 있어도 보지 않음).
- 검사 순서: 준비 안 됨·카카오 꺼짐 `503` → CSRF `403`(웹 요청이 아니어도, Bearer여도) →
  JSON 객체가 아니거나 `purpose`가 두 값이 아니면 `400 invalid_body`.
- 성공 `200 {"authorize_url": <kakao_client.authorize_url(state) 그대로>}` + state 쿠키 발급.
  state는 `secrets.token_urlsafe(32)`(43자, URL-safe), 매번 다르다.
- DB를 읽거나 쓰지 않는다. 카카오에 HTTP 요청을 보내지 않는다.
"""

from __future__ import annotations

import re
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import dump_database
from tests.acceptance.support_answers import assert_error, capture_app_sql
from tests.acceptance.support_kakao import (
    STATE_COOKIE,
    KakaoWeb,
    assert_no_state_cookie,
    assert_state_issued,
)
from tests.acceptance.support_web import ORIGIN, assert_forbidden

URLSAFE_43 = re.compile(r"[A-Za-z0-9_-]{43}")


@pytest.mark.parametrize("purpose", ["login", "account_delete"])
def test_start_returns_the_kakao_client_url_for_a_new_state_and_sets_the_state_cookie(
    kweb: KakaoWeb, purpose: str
) -> None:
    r = kweb.start(purpose)
    assert r.status_code == 200, r.text
    assert kweb.kakao.calls() == (1, 0, 0), (
        "authorize_url을 정확히 한 번, 카카오 로그인은 부르지 않음"
    )
    assert r.json() == {"authorize_url": kweb.kakao.urls[0]}
    assert URLSAFE_43.fullmatch(kweb.kakao.states[0]), "state는 token_urlsafe(32): 43자 URL-safe"
    assert_state_issued(r)
    assert len(r.headers.get_list("set-cookie")) == 1, "Set-Cookie는 state 쿠키 하나뿐"


def test_each_start_makes_a_different_state_and_a_different_cookie(kweb: KakaoWeb) -> None:
    cookies = {kweb.begin("login").cookie for _ in range(20)}
    assert len(set(kweb.kakao.states)) == 20
    assert len(cookies) == 20


def test_the_state_cookie_value_does_not_reveal_the_state_verbatim_only_if_sent_back(
    kweb: KakaoWeb,
) -> None:
    # 쿠키 값은 정하지 않는다(서버만 읽는다). 응답 본문에는 authorize_url 말고 state가 없다.
    s = kweb.begin("login")
    body = s.response.json()
    assert set(body) == {"authorize_url"}
    assert s.state in body["authorize_url"]


def test_start_ignores_other_keys_in_the_body(kweb: KakaoWeb) -> None:
    r = kweb.start(body={"purpose": "login", "extra": 1, "state": "mine"})
    assert r.status_code == 200, r.text
    assert kweb.kakao.states[0] != "mine"


def test_start_ignores_an_invalid_bearer_or_session_cookie(kweb: KakaoWeb) -> None:
    r1 = kweb.start("login", bearer="not-a-real-token")
    r2 = kweb.start("login", cookie="not-a-real-token")
    assert (r1.status_code, r2.status_code) == (200, 200), (r1.text, r2.text)


BAD_BODIES: dict[str, Any] = {
    "no_purpose": {},
    "upper_login": {"purpose": "LOGIN"},
    "empty": {"purpose": ""},
    "null": {"purpose": None},
    "number": {"purpose": 1},
    "list_value": {"purpose": ["login"]},
    "padded": {"purpose": " login"},
    "other_purpose": {"purpose": "signup"},
    "list_body": ["login"],
    "string_body": "login",
    "null_body": None,
}


@pytest.mark.parametrize("body", list(BAD_BODIES.values()), ids=list(BAD_BODIES))
def test_start_without_a_valid_purpose_is_400_invalid_body_and_issues_no_state(
    kweb: KakaoWeb, body: Any
) -> None:
    r = kweb.start(body=body)
    assert_error(r, 400, "invalid_body")
    assert_no_state_cookie(r)
    assert kweb.kakao.calls() == (0, 0, 0)


@pytest.mark.parametrize("raw", [b"{", b"", b"\xff\xfe"], ids=["broken", "empty", "not_utf8"])
def test_start_with_a_broken_json_body_is_400_invalid_body(kweb: KakaoWeb, raw: bytes) -> None:
    r = kweb.start(content=raw)
    assert_error(r, 400, "invalid_body")
    assert_no_state_cookie(r)
    assert kweb.kakao.calls() == (0, 0, 0)


CSRF_CASES: dict[str, dict[str, Any]] = {
    "no_origin": {"origin": None},
    "null_origin": {"origin": "null"},
    "other_origin": {"origin": "https://evil.example.com"},
    "origin_trailing_slash": {"origin": ORIGIN + "/"},
    "origin_upper": {"origin": ORIGIN.upper()},
    "no_x_client": {"x_client": None},
    "x_client_upper": {"x_client": "WEB"},
    "bearer_without_origin": {"origin": None, "bearer": "anything"},
}


@pytest.mark.parametrize("kw", list(CSRF_CASES.values()), ids=list(CSRF_CASES))
def test_start_that_fails_the_csrf_check_is_403_and_calls_nothing(
    kweb: KakaoWeb, kw: dict[str, Any]
) -> None:
    r = kweb.start("login", **kw)
    assert_forbidden(r)
    assert_no_state_cookie(r)
    assert kweb.kakao.calls() == (0, 0, 0)


@pytest.mark.parametrize("body", [{"purpose": "nope"}, ["x"]], ids=["bad_purpose", "list"])
def test_csrf_403_comes_before_400_on_start(kweb: KakaoWeb, body: Any) -> None:
    assert_forbidden(kweb.start(body=body, origin=None))


def test_start_with_an_empty_web_origins_list_is_403(kakao_app_factory: Any) -> None:
    w: KakaoWeb = kakao_app_factory(origins=None)
    assert_forbidden(w.start("login"))


def test_start_runs_no_sql(kweb: KakaoWeb) -> None:
    with capture_app_sql() as sql:
        r1 = kweb.start("login")
        r2 = kweb.start("account_delete")
    assert (r1.status_code, r2.status_code) == (200, 200), (r1.text, r2.text)
    assert sql == [], [c.statement for c in sql]


async def test_start_leaves_the_database_as_it_was(kweb: KakaoWeb, auth_db: Any) -> None:
    kweb.sign_in()
    before = await dump_database(auth_db)
    assert kweb.start("login").status_code == 200
    assert kweb.start("account_delete").status_code == 200
    assert await dump_database(auth_db) == before


def test_start_response_is_not_cacheable_and_allows_the_web_origin(kweb: KakaoWeb) -> None:
    r = kweb.start("login")
    assert r.headers.get("cache-control") == "no-store"
    assert r.headers.get("access-control-allow-origin") == ORIGIN
    assert r.headers.get("access-control-allow-credentials") == "true"


def test_state_cookie_name_is_the_host_prefixed_name(kweb: KakaoWeb) -> None:
    r = kweb.start("login")
    names = [line.split("=", 1)[0].strip() for line in r.headers.get_list("set-cookie")]
    assert names == [STATE_COOKIE]
