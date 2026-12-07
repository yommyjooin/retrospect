"""계약: `docs/architecture/contracts/auth.md` "웹 세션" "캐시 금지" (#80).

`/health`, `/health/db`와 사전 요청을 뺀 모든 응답(성공, 4xx, 5xx, 없는 경로의 404 포함)에
`Cache-Control: no-store`가 있다. 뺀 것은 이 테스트가 검사하지 않는다(계약이 정하지 않음).
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

# isort: split
from tests.acceptance.support import (
    FakeClock,
    RecordingSender,
    create_auth_app,
    new_phone,
    season_body,
    wrong_code,
)
from tests.acceptance.support_errors import BOOM_PATH, BoomSwitch, attach_boom_route
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory, header_tokens

SEC = timedelta(seconds=1)
MISSING_UUID = "00000000-0000-4000-8000-000000000000"


def assert_no_store(r: httpx.Response) -> None:
    assert "no-store" in header_tokens(r, "cache-control"), (
        r.status_code,
        r.headers.get_list("cache-control"),
    )


def _verify_web(w: WebApi) -> httpx.Response:
    phone = new_phone()
    return w.web_verify(phone, w.issue(phone))


def _verify_bearer(w: WebApi) -> httpx.Response:
    phone = new_phone()
    return w.web_verify(phone, w.issue(phone), x_client=None, origin=None)


def _verify_wrong(w: WebApi) -> httpx.Response:
    phone = new_phone()
    return w.web_verify(phone, wrong_code(w.issue(phone)))


def _rate_limited(w: WebApi) -> httpx.Response:
    phone = new_phone()
    w.issue(phone)
    return w.web_request(phone)


def _create(w: WebApi) -> httpx.Response:
    p = w.web_login()
    return w.send("POST", "/seasons", cookie=p.token, json=season_body(w.clock))


def _logout(w: WebApi) -> httpx.Response:
    p = w.web_login()
    return w.send("POST", "/auth/logout", cookie=p.token)


def _me(w: WebApi) -> httpx.Response:
    p = w.web_login()
    return w.send("GET", "/auth/me", cookie=p.token)


def _bearer_me(w: WebApi) -> httpx.Response:
    body = w.login(new_phone())
    return w.send("GET", "/auth/me", bearer=body["token"], origin=None, x_client=None)


def _invite(w: WebApi) -> httpx.Response:
    p = w.person()
    season = w.new_season(p)
    return w.send("GET", f"/invites/{season['invite_code']}", origin=None, x_client=None)


def _preview(w: WebApi) -> httpx.Response:
    p = w.web_login()
    return w.send("GET", "/me/delete/preview", cookie=p.token)


def _season_404(w: WebApi) -> httpx.Response:
    p = w.web_login()
    return w.send("GET", f"/seasons/{MISSING_UUID}", cookie=p.token)


CASES: dict[str, Callable[[WebApi], httpx.Response]] = {
    "me-200-cookie": _me,
    "me-200-bearer-no-origin": _bearer_me,
    "me-401": lambda w: w.send("GET", "/auth/me", origin=None, x_client=None),
    "me-401-cookie": lambda w: w.send("GET", "/auth/me", cookie="unknown"),
    "otp-request-202": lambda w: w.web_request(new_phone()),
    "otp-request-400": lambda w: w.web_request("not-a-phone"),
    "otp-request-429": _rate_limited,
    "verify-200-web": _verify_web,
    "verify-200-bearer": _verify_bearer,
    "verify-400": _verify_wrong,
    "csrf-403": lambda w: w.web_request(new_phone(), origin="https://evil.example"),
    "logout-204": _logout,
    "seasons-create-201": _create,
    "season-404": _season_404,
    "invite-200": _invite,
    "invite-404": lambda w: w.send("GET", "/invites/K7MQ", origin=None, x_client=None),
    "delete-preview-200": _preview,
    "unknown-path-404": lambda w: w.send("GET", "/no/such/path", origin=None, x_client=None),
    "method-not-allowed": lambda w: w.send("GET", "/auth/logout", origin=None, x_client=None),
}


@pytest.mark.parametrize("case", list(CASES), ids=list(CASES))
def test_every_api_response_has_cache_control_no_store(web: WebApi, case: str) -> None:
    r = CASES[case](web)
    assert_no_store(r)


def test_a_503_from_a_naive_clock_has_cache_control_no_store(
    web: WebApi, web_app_factory: WebAppFactory
) -> None:
    p = web.web_login()

    class NaiveClock(FakeClock):
        def __call__(self) -> Any:
            return self.now.replace(tzinfo=None)

    naive = web_app_factory(app_clock=NaiveClock())
    r = naive.send("GET", "/auth/me", cookie=p.token)
    assert r.status_code == 503, r.text
    assert_no_store(r)


def test_a_503_from_an_uncaught_exception_has_cache_control_no_store(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("WEB_ORIGINS", ORIGIN)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    switch = BoomSwitch(exc=RuntimeError("boom"))
    attach_boom_route(app, switch)
    with TestClient(app, raise_server_exceptions=False) as client:
        r = client.get(BOOM_PATH, headers={"Origin": ORIGIN})
    assert r.status_code >= 500, r.text
    assert_no_store(r)
