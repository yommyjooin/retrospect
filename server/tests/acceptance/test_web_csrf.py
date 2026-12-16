"""계약: `docs/architecture/contracts/auth.md` "웹 세션" "CSRF" (#80).

- CSRF 검사를 받는 요청: 인증 출처가 쿠키인 `POST`/`PUT`/`PATCH`/`DELETE`(로그인이 필요한 모든
  엔드포인트), 웹 요청인 `POST /auth/otp/request`·`POST /auth/otp/verify`.
- 통과: `Origin`이 허용 출처 중 하나와 정확히 같고(대소문자 구분) `X-Client: web`. 아니면
  `403 {"error": "forbidden"}`. 403이면 DB·문자·횟수·연속 실패·세션 아무것도 바뀌지 않는다.
- 순서: 준비 안 됨 503(발송기 없음 포함) → CSRF 403 → 그 엔드포인트의 400·401·naive 503·429 ….
- Bearer 출처 요청과 웹 요청이 아닌 `/auth/otp/*`는 검사하지 않는다. `GET`은 403이 되지 않는다.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from app.security.phone import normalize_phone

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    FakeClock,
    dump_database,
    extract_code,
    new_phone,
    season_body,
    wrong_code,
)
from tests.acceptance.support_answers import Person
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_web import (
    FORBIDDEN,
    ORIGIN,
    WebApi,
    WebAppFactory,
    assert_forbidden,
    assert_issued_cookie,
    assert_no_session_cookie,
)

SEC = timedelta(seconds=1)
LOCAL = "http://localhost:5173"
TWO_ORIGINS = f"{ORIGIN},{LOCAL}"

# 허용 출처 `ORIGIN`, `LOCAL`과 정확히 같지 않은 `Origin` 값. `None`은 `Origin` 헤더 없음.
BAD_ORIGINS: dict[str, str | None] = {
    "missing": None,
    "null": "null",
    "empty": "",
    "upper-host": "https://RETRO.example.com",
    "upper-scheme": "HTTPS://retro.example.com",
    "trailing-slash": "https://retro.example.com/",
    "with-path": "https://retro.example.com/app",
    "other-port": "https://retro.example.com:8443",
    "default-port-written": "https://retro.example.com:443",
    "http-scheme": "http://retro.example.com",
    "subdomain": "https://evil.retro.example.com",
    "suffix-host": "https://retro.example.com.evil.test",
    "other-site": "https://evil.example",
    "local-other-port": "http://localhost:5174",
    "local-no-port": "http://localhost",
    "local-https": "https://localhost:5173",
    "local-ip": "http://127.0.0.1:5173",
    "padded": " https://retro.example.com",
    "two-origins": "https://retro.example.com https://evil.example",
}


@pytest.fixture
def two(web_app_factory: WebAppFactory) -> WebApi:
    """허용 출처가 `ORIGIN`, `LOCAL` 둘인 앱."""
    return web_app_factory(origins=TWO_ORIGINS)


def create_by_cookie(api: WebApi, p: Person, **kw: Any) -> Any:
    return api.send("POST", "/seasons", cookie=p.token, json=season_body(api.clock), **kw)


def seasons_of(api: WebApi, p: Person) -> list[Any]:
    r = api.list_seasons(p.token)
    assert r.status_code == 200, r.text
    seasons: list[Any] = r.json()["seasons"]
    return seasons


# ================================================================ 통과 조건


@pytest.mark.parametrize("origin", [ORIGIN, LOCAL], ids=["https-origin", "localhost-origin"])
def test_a_cookie_post_with_an_allowed_origin_and_x_client_web_passes(
    two: WebApi, origin: str
) -> None:
    p = two.web_login()
    r = create_by_cookie(two, p, origin=origin)
    assert r.status_code == 201, r.text


@pytest.mark.parametrize("origin", list(BAD_ORIGINS.values()), ids=list(BAD_ORIGINS))
async def test_a_cookie_post_with_an_origin_not_exactly_allowed_is_403_and_creates_nothing(
    two: WebApi, auth_db: Any, origin: str | None
) -> None:
    p = two.web_login()
    before = await dump_database(auth_db)
    r = create_by_cookie(two, p, origin=origin)
    assert_forbidden(r)
    assert await dump_database(auth_db) == before
    assert seasons_of(two, p) == []


NOT_WEB_X_CLIENT: dict[str, str | None] = {
    "missing": None,
    "capital-Web": "Web",
    "padded": " web",
    "web2": "web2",
    "empty": "",
}


@pytest.mark.parametrize("x_client", list(NOT_WEB_X_CLIENT.values()), ids=list(NOT_WEB_X_CLIENT))
def test_a_cookie_post_with_an_allowed_origin_but_without_x_client_web_is_403(
    web: WebApi, x_client: str | None
) -> None:
    p = web.web_login()
    r = create_by_cookie(web, p, x_client=x_client)
    assert_forbidden(r)
    assert seasons_of(web, p) == []


def test_every_state_changing_method_from_a_cookie_is_csrf_checked(web: WebApi) -> None:
    owner = web.web_login(nickname="주인")
    season = web.new_season(owner)
    code = season["invite_code"]
    qid = season["questions"][0]["id"]
    guest = web.web_login(nickname="손님")
    answer = web.answer(guest, code, qid, "처음 답")
    calls: list[tuple[str, str, object]] = [
        ("PUT", "/me/nickname", {"nickname": "바뀐이름"}),
        ("POST", "/me/profile", {"nickname": "바뀐이름", "icon": fresh_icon()}),
        ("POST", "/me/icon-candidates", None),
        ("POST", f"/invites/{code}/answers", {"question_id": qid, "body": "또"}),
        ("PATCH", f"/answers/{answer['id']}", {"body": "고친 답"}),
        ("DELETE", f"/answers/{answer['id']}", None),
        ("POST", "/me/delete/otp", None),
        ("POST", "/me/delete", {"code": "123456"}),
        ("POST", "/auth/logout", None),
    ]
    sent_before = len(web.sender.sent)
    for method, path, body in calls:
        kw: dict[str, Any] = {"json": body} if body is not None else {}
        r = web.send(method, path, cookie=guest.token, origin="https://evil.example", **kw)
        assert r.status_code == 403, (method, path, r.status_code, r.text)
        assert r.json() == FORBIDDEN
        r = web.send(method, path, cookie=guest.token, x_client=None, **kw)
        assert r.status_code == 403, (method, path, "no X-Client", r.status_code, r.text)
    assert len(web.sender.sent) == sent_before, "403 요청은 문자를 보내지 않는다"
    assert web.get_nickname(guest.token).json()["nickname"] == "손님"
    # 처음 짓기만 했고 403인 PUT은 센 바꾸기가 아니므로 `nickname_changeable_at`은 null이다
    # (`contracts/answers.md` `GET /me/profile`, #76 2b).
    assert web.get_profile(guest.token).json() == {
        "nickname": "손님",
        "icon": guest.icon,
        "nickname_changeable_at": None,
        "icon_changeable": True,
    }
    items = web.answers_all(guest, code)
    assert [(a["id"], a["body"]) for a in items] == [(answer["id"], "처음 답")]
    assert web.me(guest.token).status_code == 200


def test_a_cookie_first_profile_without_csrf_pass_is_403_and_saves_nothing(web: WebApi) -> None:
    p = web.web_login()
    body = {"nickname": "처음", "icon": fresh_icon()}
    assert_forbidden(
        web.send("POST", "/me/profile", cookie=p.token, json=body, origin="https://evil.example")
    )
    assert_forbidden(web.send("POST", "/me/profile", cookie=p.token, json=body, origin=None))
    assert_forbidden(web.send("POST", "/me/profile", cookie=p.token, json=body, x_client=None))
    assert web.get_profile(p.token).json() == {
        "nickname": None,
        "icon": None,
        "nickname_changeable_at": None,
        "icon_changeable": False,
    }
    ok = web.send("POST", "/me/profile", cookie=p.token, json=body)
    assert ok.status_code == 201, ok.text


def test_get_requests_with_a_cookie_and_a_bad_origin_are_not_403(web: WebApi) -> None:
    owner = web.web_login(nickname="주인")
    season = web.new_season(owner)
    code = season["invite_code"]
    for path in (
        "/auth/me",
        "/seasons",
        f"/seasons/{season['id']}",
        "/me/nickname",
        "/me/profile",
        "/me/delete/preview",
        f"/invites/{code}/summary",
        f"/invites/{code}/answers",
    ):
        for origin, x_client in (("https://evil.example", "web"), (None, None)):
            r = web.send("GET", path, cookie=owner.token, origin=origin, x_client=x_client)
            assert r.status_code == 200, (path, origin, r.status_code, r.text)


# ================================================================ 검사하지 않는 것


def test_bearer_requests_are_not_csrf_checked_even_with_a_cookie_and_a_bad_origin(
    web: WebApi,
) -> None:
    a = web.web_login()
    other = web.web_login()
    r = web.send(
        "POST",
        "/seasons",
        bearer=a.token,
        json=season_body(web.clock),
        origin="https://evil.example",
        x_client=None,
    )
    assert r.status_code == 201, r.text
    r = web.send(
        "POST",
        "/seasons",
        bearer=a.token,
        cookie=other.token,
        json=season_body(web.clock),
        origin=None,
        x_client=None,
    )
    assert r.status_code == 201, r.text
    assert len(seasons_of(web, a)) == 2
    assert seasons_of(web, other) == []
    r = web.send("POST", "/auth/logout", bearer=a.token, origin="null", x_client=None)
    assert r.status_code == 204, r.text


@pytest.mark.parametrize(
    "origin", [None, "https://evil.example", "null"], ids=["no-origin", "evil", "null"]
)
def test_non_web_otp_requests_are_not_csrf_checked(web: WebApi, origin: str | None) -> None:
    phone = new_phone()
    r = web.web_request(phone, origin=origin, x_client=None)
    assert r.status_code == 202, r.text
    code = extract_code(web.sender.texts_to(normalize_phone(phone))[-1])
    r = web.web_verify(phone, code, origin=origin, x_client=None)
    assert r.status_code == 200, r.text
    assert "token" in r.json()


def test_otp_requests_with_x_client_other_than_web_are_not_csrf_checked(web: WebApi) -> None:
    phone = new_phone()
    r = web.web_request(phone, origin="https://evil.example", x_client="Web")
    assert r.status_code == 202, r.text


# ================================================================ 웹 /auth/otp/*


@pytest.mark.parametrize("origin", list(BAD_ORIGINS.values()), ids=list(BAD_ORIGINS))
async def test_web_otp_request_with_a_bad_origin_is_403_sends_nothing_and_writes_nothing(
    two: WebApi, auth_db: Any, origin: str | None
) -> None:
    phone = new_phone()
    before = await dump_database(auth_db)
    r = two.web_request(phone, origin=origin)
    assert_forbidden(r)
    assert two.sender.sent == []
    assert await dump_database(auth_db) == before


def test_a_403_web_otp_request_does_not_start_the_60_second_resend_interval(web: WebApi) -> None:
    phone = new_phone()
    for _ in range(3):
        assert_forbidden(web.web_request(phone, origin=None))
    r = web.web_request(phone)
    assert r.status_code == 202, r.text
    assert len(web.sender.texts_to(normalize_phone(phone))) == 1


def test_many_403_web_otp_requests_do_not_use_up_the_request_limits(web: WebApi) -> None:
    phone = new_phone()
    for _ in range(12):
        assert_forbidden(web.web_request(phone, origin="https://evil.example"))
    accepted = 0
    for _ in range(3):
        r = web.web_request(phone)
        assert r.status_code == 202, r.text
        accepted += 1
        web.clock.advance(60 * SEC)
    assert len(web.sender.texts_to(normalize_phone(phone))) == accepted


def test_web_otp_request_with_an_allowed_origin_is_accepted(two: WebApi) -> None:
    for origin in (ORIGIN, LOCAL):
        r = two.web_request(new_phone(), origin=origin)
        assert r.status_code == 202, r.text
        assert_no_session_cookie(r)


async def test_a_403_web_verify_with_the_right_code_does_not_log_in_or_use_the_code(
    web: WebApi, auth_db: Any
) -> None:
    phone = new_phone()
    code = web.issue(phone)
    before = await dump_database(auth_db)
    r = web.web_verify(phone, code, origin=None)
    assert_forbidden(r)
    assert "token" not in r.text
    assert await dump_database(auth_db) == before
    ok = web.web_verify(phone, code)
    assert ok.status_code == 200, ok.text
    assert_issued_cookie(ok)


def test_403_web_verifies_with_wrong_codes_do_not_count_as_attempts(web: WebApi) -> None:
    phone = new_phone()
    code = web.issue(phone)
    # 맞는 출처로 5번 틀리면 그 인증번호는 무효다. 403은 세지 않으므로 여전히 유효해야 한다.
    for k in range(1, 11):
        assert_forbidden(web.web_verify(phone, wrong_code(code, k), origin="https://evil.example"))
    for k in range(1, 5):
        r = web.web_verify(phone, wrong_code(code, k))
        assert r.status_code == 400, r.text
    ok = web.web_verify(phone, code)
    assert ok.status_code == 200, ok.text


def test_403_web_verifies_do_not_count_as_consecutive_failures_for_the_lock(web: WebApi) -> None:
    phone = new_phone()
    for _ in range(3):
        code = web.issue(phone)
        for k in range(1, 6):
            r = web.web_verify(phone, wrong_code(code, k), x_client="web", origin=None)
            assert_forbidden(r)
        web.clock.advance(60 * SEC)
    code = web.issue(phone)
    ok = web.web_verify(phone, code)
    assert ok.status_code == 200, ok.text


# ================================================================ 세션·계정은 그대로


def test_a_403_cookie_logout_keeps_the_session(web: WebApi) -> None:
    p = web.web_login()
    assert_forbidden(web.send("POST", "/auth/logout", cookie=p.token, origin=None))
    assert_forbidden(web.send("POST", "/auth/logout", cookie=p.token, x_client=None))
    r = web.send("GET", "/auth/me", cookie=p.token)
    assert r.status_code == 200, r.text


async def test_a_403_account_delete_with_the_right_code_keeps_the_account_and_the_code(
    web: WebApi, auth_db: Any
) -> None:
    p = web.web_login()
    code = web.delete_code(p)
    before = await dump_database(auth_db)
    r = web.send("POST", "/me/delete", cookie=p.token, json={"code": code}, origin=None)
    assert_forbidden(r)
    assert await dump_database(auth_db) == before
    assert web.me(p.token).status_code == 200
    ok = web.send("POST", "/me/delete", cookie=p.token, json={"code": code})
    assert ok.status_code == 204, ok.text


async def test_a_403_delete_otp_request_sends_nothing_and_writes_nothing(
    web: WebApi, auth_db: Any
) -> None:
    p = web.web_login()
    web.clock.advance(60 * SEC)
    sent = len(web.sender.sent)
    before = await dump_database(auth_db)
    assert_forbidden(web.send("POST", "/me/delete/otp", cookie=p.token, origin="null"))
    assert len(web.sender.sent) == sent
    assert await dump_database(auth_db) == before


# ================================================================ 순서


def test_csrf_403_comes_before_body_errors(web: WebApi) -> None:
    p = web.web_login()
    bad = "https://evil.example"
    assert_forbidden(web.send("POST", "/seasons", cookie=p.token, content=b"{", origin=bad))
    assert_forbidden(web.send("POST", "/seasons", cookie=p.token, json={"title": ""}, origin=bad))
    assert_forbidden(web.send("PUT", "/me/nickname", cookie=p.token, content=b"[", origin=bad))
    assert_forbidden(web.web_request("not-a-phone", origin=bad))
    assert_forbidden(web.send("POST", "/auth/otp/request", content=b"{", origin=bad))
    assert_forbidden(web.web_verify(new_phone(), "12", origin=bad))


def test_csrf_403_comes_before_the_401_of_an_unknown_cookie(web: WebApi) -> None:
    r = web.send("POST", "/seasons", cookie="unknown-token", json={}, origin=None)
    assert_forbidden(r)
    r = web.send("POST", "/auth/logout", cookie="", x_client=None)
    assert_forbidden(r)
    r = web.send("POST", "/seasons", cookie="", json={}, x_client=None)
    assert_forbidden(r)
    r = web.send("PUT", "/me/nickname", cookie="", json={"nickname": "a"}, origin="null")
    assert_forbidden(r)


def test_csrf_403_comes_before_404_of_a_missing_answer(web: WebApi) -> None:
    p = web.web_login()
    missing = "00000000-0000-4000-8000-000000000000"
    assert_forbidden(
        web.send("PATCH", f"/answers/{missing}", cookie=p.token, json={"body": "x"}, origin=None)
    )
    assert_forbidden(web.send("DELETE", "/answers/not-a-uuid", cookie=p.token, origin=None))


def test_csrf_403_comes_before_the_429_of_the_resend_interval(web: WebApi) -> None:
    phone = new_phone()
    assert web.web_request(phone).status_code == 202
    assert web.web_request(phone).status_code == 429
    r = web.web_request(phone, origin="https://evil.example")
    assert_forbidden(r)
    assert "retry-after" not in r.headers


def test_csrf_403_comes_before_the_503_of_a_naive_clock(
    web: WebApi, web_app_factory: WebAppFactory
) -> None:
    p = web.web_login()

    class NaiveClock(FakeClock):
        def __call__(self) -> Any:
            return self.now.replace(tzinfo=None)

    naive = web_app_factory(app_clock=NaiveClock())
    assert_forbidden(naive.send("POST", "/seasons", cookie=p.token, json={}, origin=None))
    r = naive.send("POST", "/auth/logout", cookie=p.token)
    assert r.status_code == 503, r.text


def test_no_sender_503_comes_before_csrf_403(bare: DeleteApi, web: WebApi) -> None:
    p = web.web_login()
    nosend = WebApi(bare.client, bare.clock, bare.sender)
    r = nosend.web_request(new_phone(), origin=None)
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    bare.clock.advance(60 * SEC)
    r = nosend.send("POST", "/me/delete/otp", cookie=p.token, origin="https://evil.example")
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}


_UNREADY_CHILD = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    cookie = {"Cookie": "__Host-session=abcdefghijklmnopqrstuvwxyz0123456789"}
    calls = {
        "create": lambda: client.post("/seasons", json={}, headers=cookie),
        "logout": lambda: client.post("/auth/logout", headers=cookie),
        "otp": lambda: client.post(
            "/auth/otp/request", json={"phone": "01012345678"}, headers={"X-Client": "web"}
        ),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""


def test_not_ready_503_comes_before_csrf_403(migrated: str) -> None:
    env = {**os.environ, "PHONE_AEAD_KEYSET": "{not json", "SMS_SENDER": "console"}
    env.pop("WEB_ORIGINS", None)
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _UNREADY_CHILD],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result = json.loads(line.removeprefix("RESULT:"))
    for name, got in result.items():
        assert got["status"] == 503, (name, got)
        assert json.loads(got["text"]) == {"error": "unavailable"}, (name, got)


# ================================================================ 빈 허용 목록


@pytest.mark.parametrize("origins", [None, "", "  \t "], ids=["unset", "empty", "blanks"])
def test_with_no_allowed_origins_every_csrf_checked_request_is_403(
    web: WebApi, web_app_factory: WebAppFactory, origins: str | None
) -> None:
    p = web.web_login()
    phone = new_phone()
    code = web.issue(phone)
    empty = web_app_factory(origins=origins)
    assert_forbidden(empty.web_request(new_phone()))
    assert_forbidden(empty.web_verify(phone, code))
    assert_forbidden(empty.send("POST", "/auth/logout", cookie=p.token))
    assert_forbidden(empty.send("POST", "/seasons", cookie=p.token, json=season_body(web.clock)))
    # 검사를 받지 않는 요청은 그대로다.
    assert empty.send("GET", "/auth/me", cookie=p.token).status_code == 200
    assert empty.web_verify(phone, code, x_client=None).status_code == 200
