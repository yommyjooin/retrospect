"""계약: `docs/architecture/contracts/auth.md` "웹 세션" — 웹 요청, 세션 쿠키, 인증 출처 (#80).

- `X-Client`가 정확히 `web`이면 웹 요청이다. 웹 verify 성공은 본문에 `token`이 없고
  `__Host-session` 쿠키 `Set-Cookie` 하나(HttpOnly, Secure, SameSite=Strict, Path=/,
  Max-Age=2592000, Domain 없음, 값 = 세션 토큰)를 준다.
  웹 요청이 아니면 지금 그대로이고 Set-Cookie가 없다.
- 인증 출처: `Authorization`이 있으면 Bearer(쿠키는 보지 않음). 없고 쿠키가 있으면 쿠키.
  쿠키 출처 401은 쿠키 지우기를 함께 준다. 둘 다 없으면 401이고 쿠키 지우기가 없다.
- 쿠키 지우기: `POST /auth/logout` 204, `POST /me/delete` 204(인증 출처와 상관없이).
- 쿠키 값과 Bearer 토큰은 같은 세션이다. 쿠키 세션도 30일 절대 만료.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from app.security.phone import mask_phone, normalize_phone

# isort: split
from tests.acceptance.support import (
    FakeClock,
    e164,
    extract_code,
    instant,
    new_phone,
    wrong_code,
)
from tests.acceptance.support_answers import Person
from tests.acceptance.support_icons import assert_icon, fresh_icon
from tests.acceptance.support_web import (
    SESSION_COOKIE,
    WebApi,
    WebAppFactory,
    assert_cleared_cookie,
    assert_issued_cookie,
    assert_no_session_cookie,
)

SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)
DAYS_30 = timedelta(days=30)
UNAUTHORIZED = {"error": "unauthorized"}
NAIVE_NOW = FakeClock().now.replace(tzinfo=None)


def assert_unauthorized_core(r: Any) -> None:
    assert r.status_code == 401, (r.status_code, r.text)
    assert r.json() == UNAUTHORIZED, r.text
    assert r.headers.get("www-authenticate") == "Bearer", r.headers


def assert_cookie_401(r: Any) -> None:
    """쿠키 출처 401: Bearer와 같은 본문·`WWW-Authenticate`, 그리고 쿠키 지우기."""
    assert_unauthorized_core(r)
    assert_cleared_cookie(r)


def assert_plain_401(r: Any) -> None:
    """쿠키 출처가 아닌 401: 쿠키 지우기가 없다."""
    assert_unauthorized_core(r)
    assert_no_session_cookie(r)


def me(web: WebApi, **kw: Any) -> Any:
    return web.send("GET", "/auth/me", **kw)


# ================================================================ 웹 verify


def test_web_verify_returns_no_token_in_the_body_and_sets_exactly_one_session_cookie(
    web: WebApi,
) -> None:
    phone = new_phone()
    code = web.issue(phone)
    issued_at = web.clock.now
    r = web.web_verify(phone, code)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"expires_at", "user", "is_new_user"}, sorted(body)
    assert "token" not in body
    assert body["is_new_user"] is True
    assert set(body["user"]) == {"id", "phone", "login_method"}  # #30 계정 모양
    assert body["user"]["phone"] == mask_phone(e164(phone))
    assert body["user"]["login_method"] == "phone"
    assert instant(body["expires_at"]) - issued_at <= DAYS_30
    assert issued_at + DAYS_30 - instant(body["expires_at"]) < SEC
    token = assert_issued_cookie(r)
    assert token not in r.text, "세션 토큰이 본문에 나오면 안 된다"


def test_the_web_session_cookie_value_is_the_session_token_of_the_logged_in_user(
    web: WebApi,
) -> None:
    phone = new_phone()
    code = web.issue(phone)
    r = web.web_verify(phone, code)
    token = assert_issued_cookie(r)
    user = r.json()["user"]
    by_cookie = me(web, cookie=token)
    assert by_cookie.status_code == 200, by_cookie.text
    assert by_cookie.json() == {"user": user}
    by_bearer = web.me(token)
    assert by_bearer.status_code == 200, by_bearer.text
    assert by_bearer.json() == {"user": user}


def test_each_web_login_sets_a_different_cookie_value(web: WebApi) -> None:
    phone = new_phone()
    a = web.web_login(phone)
    web.clock.advance(60 * SEC)
    b = web.web_login(phone)
    assert a.user_id == b.user_id
    assert a.token != b.token


def test_a_returning_user_web_login_says_is_new_user_false(web: WebApi) -> None:
    phone = new_phone()
    first = web.login(phone)
    web.clock.advance(60 * SEC)
    code = web.issue(phone)
    r = web.web_verify(phone, code)
    assert r.status_code == 200, r.text
    assert r.json()["is_new_user"] is False
    assert r.json()["user"] == first["user"]
    assert_issued_cookie(r)


def test_non_web_verify_still_returns_the_token_in_the_body_and_sets_no_cookie(
    web: WebApi,
) -> None:
    phone = new_phone()
    code = web.issue(phone)
    r = web.web_verify(phone, code, origin=None, x_client=None)
    assert r.status_code == 200, r.text
    assert set(r.json()) == {"token", "expires_at", "user", "is_new_user"}
    assert r.headers.get_list("set-cookie") == []


NOT_WEB_X_CLIENT = {
    "capital-Web": "Web",
    "upper-WEB": "WEB",
    "leading-space": " web",
    "trailing-space": "web ",
    "web2": "web2",
    "empty": "",
    "app": "app",
    "web-list": "web,web",
}


@pytest.mark.parametrize("x_client", list(NOT_WEB_X_CLIENT.values()), ids=list(NOT_WEB_X_CLIENT))
def test_x_client_other_than_exactly_web_is_not_a_web_request_for_verify(
    web: WebApi, x_client: str
) -> None:
    phone = new_phone()
    code = web.issue(phone)
    r = web.web_verify(phone, code, x_client=x_client)
    assert r.status_code == 200, r.text
    assert isinstance(r.json().get("token"), str), "웹 요청이 아니면 본문에 token이 있다"
    assert r.headers.get_list("set-cookie") == []


def test_failed_web_verify_sets_no_session_cookie(web: WebApi) -> None:
    phone = new_phone()
    code = web.issue(phone)
    r = web.web_verify(phone, wrong_code(code))
    assert r.status_code == 400, r.text
    assert_no_session_cookie(r)
    r = web.web_verify("not a phone", code)
    assert r.status_code == 400, r.text
    assert_no_session_cookie(r)


# ================================================================ 인증 출처


def test_a_session_cookie_alone_authenticates_auth_me(web: WebApi) -> None:
    p = web.web_login()
    r = me(web, cookie=p.token)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] == p.user_id
    assert_no_session_cookie(r)


def test_a_non_web_bearer_token_sent_as_the_session_cookie_is_the_same_session(
    web: WebApi,
) -> None:
    body = web.login(new_phone())
    r = me(web, cookie=body["token"])
    assert r.status_code == 200, r.text
    assert r.json() == {"user": body["user"]}


def test_bearer_header_wins_over_a_cookie_of_another_user(web: WebApi) -> None:
    a = web.web_login()
    b = web.web_login()
    r = me(web, bearer=a.token, cookie=b.token)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] == a.user_id


def test_a_valid_bearer_with_an_unknown_cookie_is_200_without_clearing_the_cookie(
    web: WebApi,
) -> None:
    a = web.web_login()
    r = me(web, bearer=a.token, cookie="not-a-session-token")
    assert r.status_code == 200, r.text
    assert_no_session_cookie(r)


MALFORMED_AUTHORIZATION = {
    "basic": "Basic eDp5",
    "bearer-without-token": "Bearer",
    "token-only": "abcdefghijklmnop",
    "empty": "",
}


@pytest.mark.parametrize(
    "authorization", list(MALFORMED_AUTHORIZATION.values()), ids=list(MALFORMED_AUTHORIZATION)
)
def test_a_malformed_authorization_header_is_401_even_with_a_valid_cookie(
    web: WebApi, authorization: str
) -> None:
    p = web.web_login()
    r = me(web, authorization=authorization, cookie=p.token)
    assert_plain_401(r)


def test_an_unknown_bearer_with_a_valid_cookie_is_401_without_clearing_the_cookie(
    web: WebApi,
) -> None:
    p = web.web_login()
    r = me(web, bearer="unknown-token-abcdefghijklmnopqrstuvwxyz", cookie=p.token)
    assert_plain_401(r)


def test_no_authorization_and_no_cookie_is_401_without_clearing_the_cookie(web: WebApi) -> None:
    assert_plain_401(me(web))
    assert_plain_401(me(web, origin=None, x_client=None))


OTHER_COOKIE_NAMES = {
    "lowercase-host": "__host-session",
    "no-prefix": "session",
    "capital-session": "__Host-Session",
    "secure-prefix": "__Secure-session",
}


@pytest.mark.parametrize("name", list(OTHER_COOKIE_NAMES.values()), ids=list(OTHER_COOKIE_NAMES))
def test_a_valid_token_in_a_cookie_with_another_name_is_not_a_session(
    web: WebApi, name: str
) -> None:
    p = web.web_login()
    r = web.send("GET", "/auth/me", headers={"Cookie": f"{name}={p.token}"})
    assert_plain_401(r)


def test_the_session_cookie_is_found_among_other_cookies(web: WebApi) -> None:
    p = web.web_login()
    r = web.send(
        "GET", "/auth/me", headers={"Cookie": f"theme=dark; {SESSION_COOKIE}={p.token}; lang=ko"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] == p.user_id


BAD_COOKIE_VALUES = {
    "empty": "",
    "unknown": "unknown-session-token-abcdefghijklmnopqrstuvwxyz012345",
    "short": "x",
}


@pytest.mark.parametrize("value", list(BAD_COOKIE_VALUES.values()), ids=list(BAD_COOKIE_VALUES))
def test_an_empty_or_unknown_session_cookie_is_401_with_cookie_clearing(
    web: WebApi, value: str
) -> None:
    r = me(web, cookie=value)
    assert_cookie_401(r)


def test_a_tampered_session_cookie_is_401_with_cookie_clearing(web: WebApi) -> None:
    p = web.web_login()
    last = p.token[-1]
    tampered = p.token[:-1] + ("A" if last != "A" else "B")
    assert_cookie_401(me(web, cookie=tampered))
    assert_cookie_401(me(web, cookie=p.token + "x"))


def test_cookie_401_is_the_same_on_seasons_answers_and_account_delete_endpoints(
    web: WebApi,
) -> None:
    bogus = "unknown-session-token-abcdefghijklmnopqrstuvwxyz012345"
    for method, path in [
        ("GET", "/seasons"),
        ("GET", "/me/nickname"),
        ("GET", "/me/profile"),
        ("GET", "/me/delete/preview"),
        ("GET", "/invites/K7MQXP2R/summary"),
    ]:
        r = web.send(method, path, cookie=bogus)
        assert_cookie_401(r)
    for method, path, body in [
        ("POST", "/seasons", {"title": "t", "questions": ["q"]}),
        ("PUT", "/me/nickname", {"nickname": "지니"}),
        ("POST", "/me/profile", {"nickname": "지니", "icon": fresh_icon()}),
        ("POST", "/me/icon-candidates", None),
        ("POST", "/me/delete/otp", None),
        ("POST", "/me/delete", {"code": "123456"}),
        ("POST", "/auth/logout", None),
    ]:
        r = web.send(method, path, cookie=bogus, json=body)
        assert_cookie_401(r)


# ================================================================ 만료


def test_a_cookie_session_is_valid_one_microsecond_before_30_days(web: WebApi) -> None:
    start = web.clock.now
    p = web.web_login()
    web.clock.set(start + DAYS_30 - US)
    r = me(web, cookie=p.token)
    assert r.status_code == 200, r.text
    assert_no_session_cookie(r)


def test_a_cookie_session_is_401_with_cookie_clearing_exactly_at_30_days(web: WebApi) -> None:
    start = web.clock.now
    p = web.web_login()
    web.clock.set(start + DAYS_30)
    assert_cookie_401(me(web, cookie=p.token))
    assert_plain_401(web.me(p.token))


def test_using_a_cookie_session_does_not_extend_it(web: WebApi) -> None:
    start = web.clock.now
    p = web.web_login()
    for days in (1, 10, 29):
        web.clock.set(start + timedelta(days=days))
        assert me(web, cookie=p.token).status_code == 200
    web.clock.set(start + DAYS_30)
    assert_cookie_401(me(web, cookie=p.token))


# ================================================================ 로그아웃


def test_cookie_logout_is_204_clears_the_cookie_and_ends_the_session_for_cookie_and_bearer(
    web: WebApi,
) -> None:
    p = web.web_login()
    r = web.send("POST", "/auth/logout", cookie=p.token)
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert_cleared_cookie(r)
    assert_cookie_401(me(web, cookie=p.token))
    assert_plain_401(web.me(p.token))


def test_bearer_logout_also_clears_the_cookie(web: WebApi) -> None:
    body = web.login(new_phone())
    r = web.logout(body["token"])
    assert r.status_code == 204, r.text
    assert_cleared_cookie(r)
    assert_cookie_401(me(web, cookie=body["token"]))


def test_bearer_logout_of_a_web_session_token_ends_the_cookie_session(web: WebApi) -> None:
    p = web.web_login()
    r = web.logout(p.token)
    assert r.status_code == 204, r.text
    assert_cookie_401(me(web, cookie=p.token))


def test_cookie_logout_keeps_other_sessions_of_the_same_account(web: WebApi) -> None:
    phone = new_phone()
    a = web.web_login(phone)
    web.clock.advance(60 * SEC)
    b = web.web_login(phone)
    assert web.send("POST", "/auth/logout", cookie=a.token).status_code == 204
    assert me(web, cookie=b.token).status_code == 200


def test_bearer_logout_with_a_cookie_of_another_user_logs_out_only_the_bearer_session(
    web: WebApi,
) -> None:
    a = web.web_login()
    b = web.web_login()
    r = web.send("POST", "/auth/logout", bearer=a.token, cookie=b.token)
    assert r.status_code == 204, r.text
    assert_plain_401(web.me(a.token))
    assert me(web, cookie=b.token).status_code == 200


def test_logging_out_twice_with_the_cookie_is_401_with_cookie_clearing(web: WebApi) -> None:
    p = web.web_login()
    assert web.send("POST", "/auth/logout", cookie=p.token).status_code == 204
    assert_cookie_401(web.send("POST", "/auth/logout", cookie=p.token))


# ================================================================ 다른 엔드포인트도 쿠키로


def test_cookie_session_works_for_seasons_nickname_and_answers(web: WebApi) -> None:
    owner = web.web_login(nickname="주인")
    r = web.send(
        "POST",
        "/seasons",
        cookie=owner.token,
        json={
            "title": "쿠키 시즌",
            "theme": None,
            "questions": ["올해 고마웠던 순간은?", "오늘 웃게 한 것은?"],
            "reveal_at": (web.clock() + timedelta(days=2)).isoformat(),
        },
    )
    assert r.status_code == 201, r.text
    assert_no_session_cookie(r)
    season = r.json()["season"]
    code = season["invite_code"]
    question_id = season["questions"][0]["id"]

    listed = web.send("GET", "/seasons", cookie=owner.token)
    assert listed.status_code == 200, listed.text
    assert [s["id"] for s in listed.json()["seasons"]] == [season["id"]]
    detail = web.send("GET", f"/seasons/{season['id']}", cookie=owner.token)
    assert detail.status_code == 200, detail.text

    guest = web.web_login(nickname="손님")
    summary = web.send("GET", f"/invites/{code}/summary", cookie=guest.token)
    assert summary.status_code == 200, summary.text
    posted = web.send(
        "POST",
        f"/invites/{code}/answers",
        cookie=guest.token,
        json={"question_id": question_id, "body": "쿠키로 쓴 답"},
    )
    assert posted.status_code == 201, posted.text
    answer_id = posted.json()["answer"]["id"]
    listed_answers = web.send("GET", f"/invites/{code}/answers", cookie=guest.token)
    assert listed_answers.status_code == 200, listed_answers.text
    patched = web.send(
        "PATCH", f"/answers/{answer_id}", cookie=guest.token, json={"body": "고친 답"}
    )
    assert patched.status_code == 200, patched.text
    # 지울 답 말고 보이는 답 하나를 더 둔다(12-15 #420: 마지막 보이는 답 `DELETE`는 `409`).
    web.answer(guest, code, season["questions"][1]["id"], "남겨 둘 답")
    deleted = web.send("DELETE", f"/answers/{answer_id}", cookie=guest.token)
    assert deleted.status_code == 204, deleted.text
    for resp in (listed, detail, summary, posted, listed_answers, patched, deleted):
        assert_no_session_cookie(resp)


def test_a_cookie_session_reads_and_changes_its_own_nickname(web: WebApi) -> None:
    # 준비 단계: 바꾸기(PUT)는 처음 짓기(POST /me/profile) 뒤에만 된다(#76 2a).
    p = web.web_login(nickname="처음이름")
    put = web.send("PUT", "/me/nickname", cookie=p.token, json={"nickname": "지니"})
    assert put.status_code == 200, put.text
    got = web.send("GET", "/me/nickname", cookie=p.token)
    assert got.status_code == 200, got.text
    assert got.json()["nickname"] == "지니"
    assert web.get_nickname(p.token).json()["nickname"] == "지니"


def test_a_cookie_session_reads_its_profile_gets_icon_candidates_and_makes_its_profile(
    web: WebApi,
) -> None:
    p = web.web_login()
    before = web.send("GET", "/me/profile", cookie=p.token)
    assert before.status_code == 200, before.text
    assert before.json() == {
        "nickname": None,
        "icon": None,
        "nickname_changeable_at": None,
        "icon_changeable": False,
    }
    cands = web.send("POST", "/me/icon-candidates", cookie=p.token)
    assert cands.status_code == 200, cands.text
    candidates = cands.json()["candidates"]
    assert len(candidates) == 8
    chosen = assert_icon(candidates[0])
    made = web.send(
        "POST", "/me/profile", cookie=p.token, json={"nickname": "지니", "icon": chosen}
    )
    assert made.status_code == 201, made.text
    assert made.json() == {"nickname": "지니", "icon": chosen}
    after = web.send("GET", "/me/profile", cookie=p.token)
    assert after.status_code == 200, after.text
    # 처음 짓기는 센 바꾸기가 아니다: 지은 바로 뒤 `nickname_changeable_at`은 null(#76 2b).
    profile = {
        "nickname": "지니",
        "icon": chosen,
        "nickname_changeable_at": None,
        "icon_changeable": True,
    }
    assert after.json() == profile
    assert web.get_profile(p.token).json() == profile
    for resp in (before, cands, made, after):
        assert_no_session_cookie(resp)


def test_endpoints_without_login_ignore_an_unknown_session_cookie(web: WebApi) -> None:
    owner = web.person()
    season = web.new_season(owner)
    r = web.send("GET", f"/invites/{season['invite_code']}", cookie="unknown-token-value")
    assert r.status_code == 200, r.text
    assert_no_session_cookie(r)


# ================================================================ 계정 삭제


def _delete_code_by_cookie(web: WebApi, p: Person) -> str:
    web.clock.advance(60 * SEC)
    to = normalize_phone(p.phone)
    before = len(web.sender.texts_to(to))
    r = web.send("POST", "/me/delete/otp", cookie=p.token)
    assert r.status_code == 202, r.text
    assert_no_session_cookie(r)
    texts = web.sender.texts_to(to)
    assert len(texts) == before + 1
    return extract_code(texts[-1])


def test_cookie_account_delete_preview_otp_and_delete_work_and_delete_clears_the_cookie(
    web: WebApi,
) -> None:
    p = web.web_login()
    preview = web.send("GET", "/me/delete/preview", cookie=p.token)
    assert preview.status_code == 200, preview.text
    assert_no_session_cookie(preview)
    code = _delete_code_by_cookie(web, p)
    r = web.send("POST", "/me/delete", cookie=p.token, json={"code": code})
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert_cleared_cookie(r)
    assert_cookie_401(me(web, cookie=p.token))


def test_bearer_account_delete_also_clears_the_cookie(web: WebApi) -> None:
    p = web.person()
    code = web.delete_code(p)
    r = web.delete_account(p.token, {"code": code})
    assert r.status_code == 204, r.text
    assert_cleared_cookie(r)


def test_a_failed_account_delete_does_not_clear_the_cookie(web: WebApi) -> None:
    p = web.web_login()
    code = _delete_code_by_cookie(web, p)
    r = web.send("POST", "/me/delete", cookie=p.token, json={"code": wrong_code(code)})
    assert r.status_code == 400, r.text
    assert_no_session_cookie(r)
    assert me(web, cookie=p.token).status_code == 200


# ================================================================ naive 시계 순서


def test_a_naive_clock_makes_a_cookie_request_503_without_clearing_the_cookie(
    web: WebApi, web_app_factory: WebAppFactory
) -> None:
    p = web.web_login()

    class NaiveClock(FakeClock):
        def __call__(self) -> Any:
            return NAIVE_NOW

    naive = web_app_factory(app_clock=NaiveClock())
    r = naive.send("GET", "/auth/me", cookie=p.token)
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    assert_no_session_cookie(r)
    # 헤더도 쿠키도 없으면 시계보다 401이 먼저다(헤더·쿠키 401 → naive 시계 503).
    assert_plain_401(naive.send("GET", "/auth/me"))
