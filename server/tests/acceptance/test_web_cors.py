"""계약: `docs/architecture/contracts/auth.md` "웹 세션" "CORS" (#80).

- `Origin`이 허용 출처면 `Access-Control-Allow-Origin: <그 값>`, `Access-Control-Allow-Credentials:
  true`. 사전 요청이 아닌 응답의 `Access-Control-Expose-Headers`에 `Retry-After`.
- 허용 출처의 사전 요청(`OPTIONS` + `Access-Control-Request-Method`, 목록 안의 메서드·헤더): `200`,
  Allow-Methods에 GET·POST·PUT·PATCH·DELETE, Allow-Headers에 Authorization·Content-Type·X-Client
  (대소문자 무시), `Access-Control-Max-Age: 600`.
- 허용 출처가 아니면(사전 요청 포함) Allow-Origin·Allow-Credentials가 없다. 사전 요청이 아닌 요청은
  그 엔드포인트 규칙대로 처리된다.
- Allow-Origin 값이 `*`인 응답은 없다. `Origin`이 있는 요청의 응답은 `Vary`에 `Origin`이 있다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import new_phone, season_body
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory, header_tokens

SEC = timedelta(seconds=1)
LOCAL = "http://localhost:5173"
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
HEADERS = ("authorization", "content-type", "x-client")


@pytest.fixture
def two(web_app_factory: WebAppFactory) -> WebApi:
    return web_app_factory(origins=f"{ORIGIN},{LOCAL}")


def assert_cors_allowed(r: httpx.Response, origin: str, *, preflight: bool = False) -> None:
    assert r.headers.get_list("access-control-allow-origin") == [origin], r.headers
    assert r.headers.get("access-control-allow-credentials") == "true", r.headers
    assert "origin" in header_tokens(r, "vary"), r.headers.get_list("vary")
    if not preflight:
        assert "retry-after" in header_tokens(r, "access-control-expose-headers"), r.headers


def assert_cors_absent(r: httpx.Response) -> None:
    assert "access-control-allow-origin" not in r.headers, r.headers
    assert "access-control-allow-credentials" not in r.headers, r.headers


def preflight(
    api: WebApi,
    path: str,
    origin: str,
    method: str = "POST",
    request_headers: str = "authorization, content-type, x-client",
) -> httpx.Response:
    api.client.cookies.clear()
    r: httpx.Response = api.client.options(
        path,
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": request_headers,
        },
    )
    return r


# ================================================================ 허용 출처, 사전 요청 아님


@pytest.mark.parametrize("origin", [ORIGIN, LOCAL], ids=["https-origin", "localhost-origin"])
def test_an_allowed_origin_gets_its_own_value_credentials_and_retry_after_exposed(
    two: WebApi, origin: str
) -> None:
    p = two.web_login()
    r = two.send("GET", "/auth/me", cookie=p.token, origin=origin)
    assert r.status_code == 200, r.text
    assert_cors_allowed(r, origin)


def test_cors_headers_are_on_error_responses_for_an_allowed_origin(web: WebApi) -> None:
    phone = new_phone()
    assert web.web_request(phone).status_code == 202
    limited = web.web_request(phone)
    assert limited.status_code == 429, limited.text
    assert_cors_allowed(limited, ORIGIN)
    unauthorized = web.send("GET", "/auth/me")
    assert unauthorized.status_code == 401
    assert_cors_allowed(unauthorized, ORIGIN)
    forbidden = web.send("POST", "/seasons", cookie="x", json={}, x_client=None)
    assert forbidden.status_code == 403
    assert_cors_allowed(forbidden, ORIGIN)
    missing = web.send("GET", "/no/such/path")
    assert missing.status_code == 404
    assert_cors_allowed(missing, ORIGIN)


def test_a_bearer_request_from_an_allowed_origin_also_gets_cors_headers(web: WebApi) -> None:
    body = web.login(new_phone())
    r = web.send(
        "POST", "/seasons", bearer=body["token"], json=season_body(web.clock), x_client=None
    )
    assert r.status_code == 201, r.text
    assert_cors_allowed(r, ORIGIN)


# ================================================================ 사전 요청


@pytest.mark.parametrize(
    ("path", "method"),
    [
        ("/seasons", "POST"),
        ("/me/nickname", "PUT"),
        ("/answers/00000000-0000-4000-8000-000000000000", "PATCH"),
        ("/answers/00000000-0000-4000-8000-000000000000", "DELETE"),
        ("/auth/me", "GET"),
        ("/auth/otp/verify", "POST"),
    ],
    ids=["post-seasons", "put-nickname", "patch-answer", "delete-answer", "get-me", "post-verify"],
)
def test_an_allowed_preflight_is_200_with_methods_headers_and_max_age(
    web: WebApi, path: str, method: str
) -> None:
    r = preflight(web, path, ORIGIN, method)
    assert r.status_code == 200, r.text
    assert_cors_allowed(r, ORIGIN, preflight=True)
    methods = [m.upper() for m in header_tokens(r, "access-control-allow-methods")]
    for m in METHODS:
        assert m in methods, (m, methods)
    allowed_headers = header_tokens(r, "access-control-allow-headers")
    for h in HEADERS:
        assert h in allowed_headers, (h, allowed_headers)
    assert r.headers.get("access-control-max-age") == "600", r.headers


def test_an_allowed_preflight_accepts_request_headers_in_any_case(web: WebApi) -> None:
    r = preflight(web, "/seasons", ORIGIN, "POST", "X-Client, Content-Type, AUTHORIZATION")
    assert r.status_code == 200, r.text
    assert_cors_allowed(r, ORIGIN, preflight=True)


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil.example",
        "null",
        "https://RETRO.example.com",
        "https://retro.example.com/",
        "https://retro.example.com:8443",
        "http://localhost:5173",
    ],
    ids=["other-site", "null", "upper-host", "trailing-slash", "other-port", "unlisted-local"],
)
def test_a_preflight_from_an_origin_not_allowed_gets_no_allow_origin(
    web: WebApi, origin: str
) -> None:
    r = preflight(web, "/seasons", origin)
    assert_cors_absent(r)
    assert "origin" in header_tokens(r, "vary"), r.headers.get_list("vary")


# ======================================================== 허용되지 않은 출처, 사전 요청 아님


def test_a_request_from_an_origin_not_allowed_is_still_handled_without_cors_headers(
    web: WebApi,
) -> None:
    body = web.login(new_phone())
    evil = "https://evil.example"
    r = web.send("GET", "/auth/me", bearer=body["token"], origin=evil)
    assert r.status_code == 200, r.text
    assert r.json() == {"user": body["user"]}
    assert_cors_absent(r)
    assert "origin" in header_tokens(r, "vary")
    r = web.send(
        "POST",
        "/seasons",
        bearer=body["token"],
        json=season_body(web.clock),
        origin=evil,
        x_client=None,
    )
    assert r.status_code == 201, r.text
    assert_cors_absent(r)


def test_a_request_without_origin_gets_no_allow_origin(web: WebApi) -> None:
    body = web.login(new_phone())
    r = web.send("GET", "/auth/me", bearer=body["token"], origin=None)
    assert r.status_code == 200
    assert_cors_absent(r)


@pytest.mark.parametrize("origins", [None, ""], ids=["unset", "empty"])
def test_with_no_allowed_origins_no_response_allows_any_origin(
    web_app_factory: WebAppFactory, origins: str | None
) -> None:
    api = web_app_factory(origins=origins)
    body = api.login(new_phone())
    assert_cors_absent(api.send("GET", "/auth/me", bearer=body["token"]))
    assert_cors_absent(preflight(api, "/seasons", ORIGIN))


def test_no_response_ever_allows_the_wildcard_origin(two: WebApi) -> None:
    p = two.web_login()
    responses: list[Any] = []
    for origin in (ORIGIN, LOCAL, "https://evil.example", "null", None):
        responses.append(two.send("GET", "/auth/me", cookie=p.token, origin=origin))
        responses.append(two.send("GET", "/auth/me", origin=origin))
        responses.append(two.send("POST", "/seasons", cookie=p.token, json={}, origin=origin))
        responses.append(two.send("GET", "/health", origin=origin))
        if origin is not None:
            responses.append(preflight(two, "/seasons", origin))
    for r in responses:
        assert "*" not in r.headers.get_list("access-control-allow-origin"), r.headers
