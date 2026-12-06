"""계약: `contracts/events-and-logs.md` "행동 이벤트": `otp_requested`, `login_succeeded`,
`nickname_set`, `account_deleted`. `contracts/accounts-delete.md`(#80 변경: `204`면 커밋 뒤
`account_deleted` 하나, 계정 id 없음).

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
        assert set(e) == EVENT_BASE_KEYS | {"is_new_user"}
        assert e["is_new_user"] is r.json()["is_new_user"]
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


def test_nickname_set_first_time_is_true_only_when_the_nickname_was_null(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    p = w.person()
    got = []
    for name in ("처음닉", "바꾼닉", "바꾼닉"):
        with capture_lines() as cap:
            r = w.put_nickname(p.token, {"nickname": name})
        assert r.status_code == 200, r.text
        e = assert_one_event(cap, "nickname_set")
        assert set(e) == EVENT_BASE_KEYS | {"first_time"}
        got.append(e["first_time"])
    assert got == [True, False, False], "같은 값으로 다시 저장한 200도 이벤트가 남고 false"


def test_nickname_set_by_cookie_has_platform_web(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    p = w.web_login()
    with capture_lines() as cap:
        r = w.send("PUT", "/me/nickname", cookie=p.token, json={"nickname": "웹닉"})
    assert r.status_code == 200, r.text
    e = assert_one_event(cap, "nickname_set")
    assert (e["platform"], e["first_time"]) == ("web", True)


@pytest.mark.parametrize("case", ["taken_409", "invalid_400", "no_token_401", "csrf_403"])
def test_nickname_that_is_not_200_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w = logs_app_factory()
    w.person("가진닉")
    p: Person = w.web_login()
    with capture_lines() as cap:
        if case == "taken_409":
            r = w.put_nickname(p.token, {"nickname": "가진닉"})
            expected = 409
        elif case == "invalid_400":
            r = w.put_nickname(p.token, {"nickname": "   "})
            expected = 400
        elif case == "no_token_401":
            r = w.put_nickname(None, {"nickname": "새닉"})
            expected = 401
        else:
            r = w.send(
                "PUT", "/me/nickname", cookie=p.token, origin=None, json={"nickname": "새닉"}
            )
            expected = 403
    assert r.status_code == expected, r.text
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
