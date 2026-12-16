"""계약: `contracts/events-and-logs.md` "행동 이벤트": `otp_requested`, `login_succeeded`,
`nickname_set`(12-07 변경: `POST /me/profile` `201`이면 `first_time: true`,
`PUT /me/nickname` `200`이면 `false`), `account_deleted`.
`contracts/accounts-delete.md`(#80 변경: `204`면 커밋 뒤 `account_deleted` 하나, 계정 id 없음).

- 표의 성공 응답에서 정확히 한 번, 그 밖의 응답(4xx, 5xx, CSRF 403, 429, 준비 안 됨 503)에서는 없다.
- 이벤트 줄의 키는 공통 키(`event`, `platform`, `server_build`)와 그 행의 키뿐(`check_line`).
- 같은 계정이 두 번 성공하면 두 번.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import new_phone, wrong_code
from tests.acceptance.support_answers import Person
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_icons import COUNTS, fresh_icon
from tests.acceptance.support_lines import (
    EVENT_BASE_KEYS,
    LogsAppFactory,
    assert_no_events,
    assert_one_event,
    capture_lines,
)
from tests.acceptance.support_web import WebApi

MINUTE = timedelta(seconds=61)
EVIL_ORIGIN = "https://evil.example.com"


class FailingSender:
    """`SmsSender` 흉내. 보낼 때마다 실패한다."""

    async def send(self, to_e164: str, text: str) -> None:
        raise ConnectionError("sms provider down")


# ---------------------------------------------------------------- otp_requested


@pytest.mark.parametrize(("x_client", "platform"), [(None, "other"), ("web", "web")])
def test_otp_request_202_leaves_exactly_one_otp_requested_event(
    logs_app_factory: LogsAppFactory, x_client: str | None, platform: str
) -> None:
    w = logs_app_factory(k_revision="rev-otp")
    with capture_lines() as cap:
        r = w.web_request(new_phone(), x_client=x_client)
    assert r.status_code == 202, r.text
    e = assert_one_event(cap, "otp_requested")
    assert set(e) == EVENT_BASE_KEYS
    assert (e["platform"], e["server_build"]) == (platform, "rev-otp")


def test_each_accepted_otp_request_leaves_its_own_event(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    phone = new_phone()
    with capture_lines() as cap:
        assert w.request(phone).status_code == 202
        w.clock.advance(MINUTE)
        assert w.request(phone).status_code == 202
    assert [e["event"] for e in cap.events()] == ["otp_requested", "otp_requested"]


@pytest.mark.parametrize("case", ["invalid_phone", "resend_too_soon", "csrf_bad_origin"])
def test_otp_request_that_is_not_202_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w = logs_app_factory()
    phone = new_phone()
    if case == "resend_too_soon":
        w.issue(phone)
    with capture_lines() as cap:
        if case == "invalid_phone":
            r = w.request("010-12")
            expected = 400
        elif case == "resend_too_soon":
            r = w.request(phone)
            expected = 429
        else:
            r = w.web_request(phone, origin=EVIL_ORIGIN)
            expected = 403
    assert r.status_code == expected, r.text
    assert_no_events(cap)


def test_otp_request_whose_sms_fails_with_503_leaves_no_event(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory(sms_sender=FailingSender(), raise_server_exceptions=False)
    with capture_lines() as cap:
        r = w.request(new_phone())
    assert r.status_code == 503, r.text
    assert_no_events(cap)


def test_otp_request_without_a_sender_503_leaves_no_event(bare: DeleteApi) -> None:
    with capture_lines() as cap:
        r = bare.request(new_phone())
    assert r.status_code == 503, r.text
    assert_no_events(cap)


# ---------------------------------------------------------------- login_succeeded


def test_login_200_leaves_one_login_succeeded_whose_is_new_user_matches_the_body(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory(k_revision="rev-login")
    phone = new_phone()
    seen = []
    for _ in range(2):
        code = w.issue(phone)
        with capture_lines() as cap:
            r = w.verify(phone, code)
        assert r.status_code == 200, r.text
        e = assert_one_event(cap, "login_succeeded")
        assert set(e) == EVENT_BASE_KEYS | {"is_new_user", "method"}  # `method`는 #30
        assert e["is_new_user"] is r.json()["is_new_user"]
        assert e["method"] == r.json()["user"]["login_method"] == "phone"
        assert (e["platform"], e["server_build"]) == ("other", "rev-login")
        seen.append(e["is_new_user"])
        w.clock.advance(MINUTE)
    assert seen == [True, False]


def test_web_login_200_leaves_login_succeeded_with_platform_web(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    phone = new_phone()
    code = w.issue(phone)
    with capture_lines() as cap:
        r = w.web_verify(phone, code)
    assert r.status_code == 200, r.text
    e = assert_one_event(cap, "login_succeeded")
    assert e["platform"] == "web"
    assert e["is_new_user"] is r.json()["is_new_user"] is True
    assert e["method"] == "phone"


@pytest.mark.parametrize("case", ["wrong_code", "malformed_code", "csrf_bad_origin"])
def test_login_that_is_not_200_leaves_no_event(logs_app_factory: LogsAppFactory, case: str) -> None:
    w = logs_app_factory()
    phone = new_phone()
    code = w.issue(phone)
    with capture_lines() as cap:
        if case == "wrong_code":
            r = w.verify(phone, wrong_code(code))
            expected = 400
        elif case == "malformed_code":
            r = w.verify(phone, "12a456")
            expected = 400
        else:
            r = w.web_verify(phone, code, origin=EVIL_ORIGIN)
            expected = 403
    assert r.status_code == expected, r.text
    assert_no_events(cap)


# ---------------------------------------------------------------- nickname_set


@pytest.mark.parametrize("change", ["Gini", "보리"], ids=["case-only", "new-key"])
def test_nickname_set_first_time_is_true_on_profile_201_and_false_on_a_real_change(
    logs_app_factory: LogsAppFactory, change: str
) -> None:
    """처음 짓기(`POST /me/profile` 201)는 `true`, 실제로 바뀐 `PUT /me/nickname` 200은 `false`
    (대소문자만 바꾸기도 실제로 바뀐 것이다, #487). 같은 글자 다시 보냄의 200은 남기지 않는다."""
    w = logs_app_factory(k_revision="rev-nick")
    p = w.person()
    with capture_lines() as cap:
        r = w.post_profile(p.token, {"nickname": "gini", "icon": fresh_icon()})
    assert r.status_code == 201, r.text
    e = assert_one_event(cap, "nickname_set")
    assert set(e) == EVENT_BASE_KEYS | {"first_time"}
    assert (e["first_time"], e["platform"], e["server_build"]) == (True, "other", "rev-nick")

    with capture_lines() as cap:
        r = w.put_nickname(p.token, {"nickname": change})
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": change, "nickname_changeable": False}
    e = assert_one_event(cap, "nickname_set")
    assert set(e) == EVENT_BASE_KEYS | {"first_time"}
    assert (e["first_time"], e["platform"], e["server_build"]) == (False, "other", "rev-nick")


@pytest.mark.parametrize("before_retry", ["after-change", "right-after-profile"])
def test_sending_the_same_nickname_again_is_200_and_leaves_no_nickname_set_event(
    logs_app_factory: LogsAppFactory, before_retry: str
) -> None:
    """#487: `nickname_set`은 실제로 바뀐 `PUT /me/nickname` 200에서만 남는다."""
    w = logs_app_factory()
    p = w.person("다시닉")
    name = "다시닉"
    if before_retry == "after-change":
        name = "바꾼다시닉"
        first = w.put_nickname(p.token, {"nickname": name})
        assert first.status_code == 200, first.text
    with capture_lines() as cap:
        for _ in range(2):
            r = w.put_nickname(p.token, {"nickname": f" {name} "})
            assert r.status_code == 200, r.text
            assert r.json()["nickname"] == name
    assert [e["event"] for e in cap.events()] == []


def test_nickname_set_by_cookie_has_platform_web(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    p = w.web_login()
    with capture_lines() as cap:
        r = w.send(
            "POST", "/me/profile", cookie=p.token, json={"nickname": "웹닉", "icon": fresh_icon()}
        )
    assert r.status_code == 201, r.text
    e = assert_one_event(cap, "nickname_set")
    assert (e["platform"], e["first_time"]) == ("web", True)

    with capture_lines() as cap:
        r = w.send("PUT", "/me/nickname", cookie=p.token, json={"nickname": "바꾼웹닉"})
    assert r.status_code == 200, r.text
    e = assert_one_event(cap, "nickname_set")
    assert (e["platform"], e["first_time"]) == ("web", False)


def test_same_profile_sent_again_is_200_and_leaves_no_second_event(
    logs_app_factory: LogsAppFactory,
) -> None:
    """`POST /me/profile` ④: 같은 닉네임 키와 같은 아이콘이면 `200`(바뀌는 것 없음). 표의 상태는
    `201`뿐이므로 `200`에서는 이벤트가 없다."""
    w = logs_app_factory()
    p = w.person()
    body = {"nickname": "다시닉", "icon": fresh_icon()}
    with capture_lines() as cap:
        first = w.post_profile(p.token, body)
        again = w.post_profile(p.token, body)
    assert (first.status_code, again.status_code) == (201, 200), (first.text, again.text)
    assert [e["event"] for e in cap.events()] == ["nickname_set"]
    assert cap.events()[0]["first_time"] is True


@pytest.mark.parametrize(
    "case",
    [
        "taken_409",
        "unavailable_409",
        "profile_required_409",
        "invalid_400",
        "no_token_401",
        "csrf_403",
    ],
)
def test_nickname_that_is_not_200_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w = logs_app_factory()
    w.person("가진닉")
    p: Person = w.web_login(nickname="내닉")
    nameless = w.person()
    if case == "unavailable_409":
        first = w.send("PUT", "/me/nickname", cookie=p.token, json={"nickname": "한번바꾼닉"})
        assert first.status_code == 200, first.text
    with capture_lines() as cap:
        if case == "taken_409":
            r = w.put_nickname(p.token, {"nickname": "가진닉"})
            expected, error = 409, "nickname_taken"
        elif case == "unavailable_409":
            r = w.put_nickname(p.token, {"nickname": "또바꾼닉"})
            expected, error = 409, "nickname_change_unavailable"
        elif case == "profile_required_409":
            r = w.put_nickname(nameless.token, {"nickname": "새닉"})
            expected, error = 409, "profile_required"
        elif case == "invalid_400":
            r = w.put_nickname(p.token, {"nickname": "   "})
            expected, error = 400, "invalid_nickname"
        elif case == "no_token_401":
            r = w.put_nickname(None, {"nickname": "새닉"})
            expected, error = 401, None
        else:
            r = w.send(
                "PUT", "/me/nickname", cookie=p.token, origin=None, json={"nickname": "새닉"}
            )
            expected, error = 403, None
    assert r.status_code == expected, r.text
    if error is not None:
        assert r.json() == {"error": error}, r.text
    assert_no_events(cap)


@pytest.mark.parametrize(
    "case",
    [
        "invalid_body_400",
        "invalid_nickname_400",
        "invalid_icon_400",
        "profile_exists_409",
        "nickname_taken_409",
        "icon_taken_409",
        "no_token_401",
        "csrf_403",
    ],
)
def test_profile_that_is_not_201_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w = logs_app_factory()
    other = w.person("남의닉")
    named = w.person("지은닉")
    p: Person = w.web_login()
    assert other.icon is not None
    with capture_lines() as cap:
        if case == "invalid_body_400":
            r = w.post_profile_raw(p.token, b"{not json")
            expected, error = 400, "invalid_body"
        elif case == "invalid_nickname_400":
            r = w.post_profile(p.token, {"nickname": "   ", "icon": fresh_icon()})
            expected, error = 400, "invalid_nickname"
        elif case == "invalid_icon_400":
            bad = {**fresh_icon(), "skin": COUNTS["skin"]}
            r = w.post_profile(p.token, {"nickname": "새닉", "icon": bad})
            expected, error = 400, "invalid_icon"
        elif case == "profile_exists_409":
            r = w.post_profile(named.token, {"nickname": "다른닉", "icon": fresh_icon()})
            expected, error = 409, "profile_exists"
        elif case == "nickname_taken_409":
            r = w.post_profile(p.token, {"nickname": "남의닉", "icon": fresh_icon()})
            expected, error = 409, "nickname_taken"
        elif case == "icon_taken_409":
            r = w.post_profile(p.token, {"nickname": "새닉", "icon": other.icon})
            expected, error = 409, "icon_taken"
        elif case == "no_token_401":
            r = w.post_profile(None, {"nickname": "새닉", "icon": fresh_icon()})
            expected, error = 401, None
        else:
            r = w.send(
                "POST",
                "/me/profile",
                cookie=p.token,
                origin=None,
                json={"nickname": "새닉", "icon": fresh_icon()},
            )
            expected, error = 403, None
    assert r.status_code == expected, r.text
    if error is not None:
        assert r.json() == {"error": error}, r.text
    assert_no_events(cap)


# ---------------------------------------------------------------- account_deleted


def test_account_delete_204_leaves_one_account_deleted_without_the_account_id(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory(k_revision="rev-del")
    p = w.person("지울닉")
    code = w.delete_code(p)
    with capture_lines() as cap:
        r = w.delete_account(p.token, {"code": code})
    assert r.status_code == 204, r.text
    e = assert_one_event(cap, "account_deleted")
    assert set(e) == EVENT_BASE_KEYS
    assert (e["platform"], e["server_build"]) == ("other", "rev-del")
    assert all(p.user_id not in ln.text for ln in cap.lines())


@pytest.mark.parametrize("case", ["wrong_code_400", "no_token_401", "csrf_403"])
def test_account_delete_that_is_not_204_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w: WebApi = logs_app_factory()
    p = w.web_login(nickname="남을닉")
    code = w.delete_code(p)
    body: dict[str, Any] = {"code": code}
    with capture_lines() as cap:
        if case == "wrong_code_400":
            r = w.delete_account(p.token, {"code": wrong_code(code)})
            expected = 400
        elif case == "no_token_401":
            r = w.delete_account(None, body)
            expected = 401
        else:
            r = w.send("POST", "/me/delete", cookie=p.token, origin=None, json=body)
            expected = 403
    assert r.status_code == expected, r.text
    assert_no_events(cap)
