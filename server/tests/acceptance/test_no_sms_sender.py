"""계약(#47): 발송기 없음일 때의 엔드포인트.

`docs/architecture/contracts/auth.md` "실행 환경":
- 발송기 없음이면 문자를 보내는 엔드포인트(`POST /auth/otp/request`, `POST /me/delete/otp`)는
  `503 {"error": "unavailable"}`. 이 `503`은 준비 실패와 같아서 요청 검사(400)·인증 검사(401)보다
  먼저이고, DB에 아무것도 쓰지 않는다(인증번호 발급·횟수에 들어가지 않는다).
- 문자를 보내지 않는 엔드포인트(`/auth/otp/verify`, `/auth/me`, `/auth/logout`, 시즌·답·미리 보기·
  계정 삭제 확인 등)는 발송기와 상관없이 그대로 동작한다.

두 앱을 같은 DB·같은 시계로 띄운다: `dapi`(흉내 발송기를 준 앱)와 `bare`(`SMS_SENDER` 없음,
`sms_sender` 안 줌 = 발송기 없음). 인증번호는 `dapi`로 받고, `bare`에서 쓴다.
발송기 없음 `503`은 그 엔드포인트의 모든 검사(400, 401, 429 간격·횟수·잠금)보다 먼저다(605eeba).
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    FakeClock,
    dump_database,
    new_phone,
    wrong_code,
)
from tests.acceptance.support_answers import assert_error, assert_unauthorized
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_errors import UNAVAILABLE, ConsoleSends
from tests.acceptance.support_icons import fresh_icon

SEC = timedelta(seconds=1)


def assert_no_sender_503(r: httpx.Response) -> None:
    assert r.status_code == 503, (r.status_code, r.text)
    assert r.json() == UNAVAILABLE


def nothing_sent(bare: DeleteApi, console_sends: ConsoleSends) -> None:
    assert bare.sender.sent == []
    assert console_sends.sent == []


# ================================================================ POST /auth/otp/request


def test_otp_request_without_a_sender_is_503_unavailable(
    bare: DeleteApi, console_sends: ConsoleSends
) -> None:
    assert_no_sender_503(bare.request(new_phone()))
    nothing_sent(bare, console_sends)


OTP_REQUEST_400_BODIES: dict[str, bytes] = {
    "broken-json": b"{",
    "empty-body": b"",
    "array": b"[]",
    "string": b'"01012345678"',
    "no-phone": b"{}",
    "phone-null": b'{"phone": null}',
    "phone-number": b'{"phone": 1012345678}',
    "landline": b'{"phone": "02-123-4567"}',
    "garbage-phone": b'{"phone": "not a phone"}',
}


@pytest.mark.parametrize(
    "content", list(OTP_REQUEST_400_BODIES.values()), ids=list(OTP_REQUEST_400_BODIES)
)
def test_otp_request_without_a_sender_is_503_before_request_validation(
    bare: DeleteApi, dapi: DeleteApi, console_sends: ConsoleSends, content: bytes
) -> None:
    assert_no_sender_503(bare.post_raw("/auth/otp/request", content))
    # 같은 요청이 발송기가 있는 앱에서는 400이다(반례).
    assert_error(dapi.post_raw("/auth/otp/request", content), 400, "invalid_phone")
    nothing_sent(bare, console_sends)


def test_otp_request_without_a_sender_is_503_even_inside_the_resend_interval(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    phone = new_phone()
    dapi.issue(phone)
    clock.advance(SEC)
    assert dapi.request(phone).status_code == 429
    assert_no_sender_503(bare.request(phone))


def test_otp_request_without_a_sender_is_503_even_for_a_locked_number(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    phone = new_phone()
    code = dapi.issue(phone)
    for k in range(1, 11):
        assert dapi.verify(phone, wrong_code(code, k)).status_code == 400
    assert dapi.verify(phone, code).status_code == 429
    assert_no_sender_503(bare.request(phone))


def test_otp_request_without_a_sender_is_503_even_when_the_hourly_limit_is_reached(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    phone = new_phone()
    for i in range(10):  # 시간당 10번(계약 f75e36d, #76)
        clock.set(AUTH_T0 + 60 * i * SEC)
        assert dapi.request(phone).status_code == 202
    clock.set(AUTH_T0 + 600 * SEC)
    assert dapi.request(phone).status_code == 429
    assert_no_sender_503(bare.request(phone))


async def test_otp_request_without_a_sender_writes_nothing_to_the_database(
    bare: DeleteApi, dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    known = dapi.person()  # 계정, 세션, 인증번호 행이 있는 상태
    pending = new_phone()
    dapi.issue(pending)
    clock.advance(61 * SEC)
    before = await dump_database(auth_db)
    for phone in (known.phone, pending, new_phone(), "02-123-4567"):
        assert_no_sender_503(bare.request(phone))
    assert_no_sender_503(bare.post_raw("/auth/otp/request", b"{"))
    assert await dump_database(auth_db) == before


def test_a_refused_otp_request_without_a_sender_does_not_start_the_resend_interval(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    phone = new_phone()
    assert_no_sender_503(bare.request(phone))
    assert dapi.request(phone).status_code == 202


def test_a_refused_otp_request_without_a_sender_is_not_an_accepted_request_for_the_interval(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    phone = new_phone()
    dapi.issue(phone)
    clock.advance(60 * SEC)
    assert_no_sender_503(bare.request(phone))
    clock.advance(SEC)  # 거절된 요청이 수락으로 셌다면 여기서 429(59초 남음)
    assert dapi.request(phone).status_code == 202


def test_refused_otp_requests_without_a_sender_do_not_count_toward_the_hourly_limit(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    phone = new_phone()
    for i in range(9):
        clock.set(AUTH_T0 + 60 * i * SEC)
        assert dapi.request(phone).status_code == 202
        for _ in range(3):
            assert_no_sender_503(bare.request(phone))
    clock.set(AUTH_T0 + 540 * SEC)
    assert dapi.request(phone).status_code == 202  # 열 번째 수락(시간당 10번, 계약 f75e36d)
    clock.set(AUTH_T0 + 600 * SEC)
    assert dapi.request(phone).status_code == 429


def test_a_refused_otp_request_without_a_sender_does_not_invalidate_the_previous_code(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    phone = new_phone()
    code = dapi.issue(phone)
    clock.advance(60 * SEC)
    assert_no_sender_503(bare.request(phone))
    r = dapi.verify(phone, code)
    assert r.status_code == 200, r.text


# ================================================================ POST /me/delete/otp


def test_delete_otp_without_a_sender_is_503_unavailable_for_a_logged_in_account(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock, console_sends: ConsoleSends
) -> None:
    me = dapi.person()
    clock.advance(60 * SEC)
    assert_no_sender_503(bare.delete_otp(me.token))
    nothing_sent(bare, console_sends)


DELETE_OTP_401_HEADERS: dict[str, str | None] = {
    "no-header": None,
    "basic": "Basic eDp5",
    "bearer-without-token": "Bearer",
    "unknown-token": "Bearer abcdefghijklmnopqrstuvwxyz0123456789",
}


@pytest.mark.parametrize(
    "authorization", list(DELETE_OTP_401_HEADERS.values()), ids=list(DELETE_OTP_401_HEADERS)
)
def test_delete_otp_without_a_sender_is_503_before_authentication(
    bare: DeleteApi, dapi: DeleteApi, console_sends: ConsoleSends, authorization: str | None
) -> None:
    assert_no_sender_503(bare.delete_otp(None, authorization=authorization))
    assert_unauthorized(dapi.delete_otp(None, authorization=authorization))  # 반례
    nothing_sent(bare, console_sends)


def test_delete_otp_without_a_sender_is_503_for_an_expired_or_logged_out_token(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    gone = dapi.person()
    assert dapi.logout(gone.token).status_code == 204
    old = dapi.person()
    clock.advance(timedelta(days=30))
    assert_unauthorized(dapi.delete_otp(old.token))
    assert_no_sender_503(bare.delete_otp(gone.token))
    assert_no_sender_503(bare.delete_otp(old.token))


def test_delete_otp_without_a_sender_ignores_a_broken_body_and_is_503(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    clock.advance(60 * SEC)
    assert_no_sender_503(bare.delete_otp(me.token, content=b"{"))
    assert_no_sender_503(bare.delete_otp(None, content=b"{"))


def test_delete_otp_without_a_sender_is_503_even_inside_the_resend_interval(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    me = dapi.person()  # 방금 로그인 인증번호를 받았다
    assert dapi.delete_otp(me.token).status_code == 429
    assert_no_sender_503(bare.delete_otp(me.token))


def test_delete_otp_without_a_sender_is_503_even_when_the_hourly_limit_is_reached(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()  # 로그인 인증번호 1번
    for _ in range(9):
        dapi.delete_code(me)  # 60초씩 지나 9번 더 = 시간당 10번(계약 f75e36d, #76)
    clock.advance(60 * SEC)
    assert dapi.delete_otp(me.token).status_code == 429
    assert_no_sender_503(bare.delete_otp(me.token))


def test_delete_otp_without_a_sender_is_503_even_for_a_locked_number(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for k in range(1, 11):
        assert_error(
            dapi.delete_account(me.token, {"code": wrong_code(code, k)}), 400, "invalid_code"
        )
    clock.advance(60 * SEC)
    assert dapi.delete_otp(me.token).status_code == 429
    assert_no_sender_503(bare.delete_otp(me.token))


async def test_delete_otp_without_a_sender_writes_nothing_to_the_database(
    bare: DeleteApi, dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    me = dapi.person()
    other = dapi.person()
    dapi.delete_code(other)
    clock.advance(61 * SEC)
    before = await dump_database(auth_db)
    for token in (me.token, other.token):
        assert_no_sender_503(bare.delete_otp(token))
    assert_no_sender_503(bare.delete_otp(None))
    assert await dump_database(auth_db) == before


def test_a_refused_delete_otp_without_a_sender_does_not_count_toward_the_resend_interval(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    clock.advance(60 * SEC)
    assert_no_sender_503(bare.delete_otp(me.token))
    clock.advance(SEC)
    r = dapi.delete_otp(me.token)
    assert r.status_code == 202, r.text


def test_a_refused_delete_otp_without_a_sender_does_not_invalidate_the_previous_delete_code(
    bare: DeleteApi, dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    clock.advance(60 * SEC)
    assert_no_sender_503(bare.delete_otp(me.token))
    r = dapi.delete_account(me.token, {"code": code})
    assert r.status_code == 204, r.text


# ================================================================ 문자를 보내지 않는 엔드포인트


def test_without_a_sender_verify_logs_in_with_a_code_from_another_app(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    phone = new_phone()
    code = dapi.issue(phone)
    r = bare.verify(phone, code)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"token", "expires_at", "user", "is_new_user"}
    assert body["is_new_user"] is True
    me = bare.me(body["token"])
    assert me.status_code == 200, me.text
    assert me.json()["user"]["id"] == body["user"]["id"]


def test_without_a_sender_verify_rules_still_apply(bare: DeleteApi, dapi: DeleteApi) -> None:
    phone = new_phone()
    code = dapi.issue(phone)
    assert_error(bare.post_raw("/auth/otp/verify", b"{"), 400, "invalid_phone")
    assert_error(bare.verify("02-123-4567", code), 400, "invalid_phone")
    assert_error(bare.verify(phone, "12345"), 400, "invalid_code")
    assert_error(bare.verify(phone, wrong_code(code)), 400, "invalid_code")
    assert_error(bare.verify(new_phone(), code), 400, "invalid_code")
    assert bare.verify(phone, code).status_code == 200
    assert_error(bare.verify(phone, code), 400, "invalid_code")  # 이미 사용


def test_without_a_sender_me_and_logout_work(bare: DeleteApi, dapi: DeleteApi) -> None:
    p = dapi.person()
    r = bare.me(p.token)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] == p.user_id
    out = bare.logout(p.token)
    assert out.status_code == 204, out.text
    assert_unauthorized(bare.me(p.token))
    assert_unauthorized(dapi.me(p.token))


@pytest.mark.parametrize(
    "call",
    ["me-no-header", "me-basic", "me-unknown", "logout-no-header", "logout-basic"],
)
def test_without_a_sender_auth_me_and_logout_keep_their_401(bare: DeleteApi, call: str) -> None:
    unknown = "abcdefghijklmnopqrstuvwxyz0123456789"
    r = {
        "me-no-header": lambda: bare.me(),
        "me-basic": lambda: bare.me(authorization="Basic eDp5"),
        "me-unknown": lambda: bare.me(unknown),
        "logout-no-header": lambda: bare.logout(),
        "logout-basic": lambda: bare.logout(authorization="Basic eDp5"),
    }[call]()
    assert_unauthorized(r)


def test_without_a_sender_seasons_invites_nickname_summary_and_answers_work(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    owner = dapi.person()
    guest = dapi.person()
    # 아래는 모두 발송기 없음 앱에서
    owner_icon, guest_icon = fresh_icon(), fresh_icon()
    r = bare.post_profile(owner.token, {"nickname": "주인", "icon": owner_icon})
    assert r.status_code == 201, r.text
    r = bare.post_profile(guest.token, {"nickname": "손님", "icon": guest_icon})
    assert r.status_code == 201, r.text
    season = bare.new_season(owner, ["올해 고마웠던 순간은?"])
    code = season["invite_code"]
    assert bare.list_seasons(owner.token).status_code == 200
    assert bare.get_season(owner.token, season["id"]).status_code == 200
    assert bare.invite(code).status_code == 200
    assert bare.get_nickname(guest.token).json() == {"nickname": "손님"}
    item = bare.answer(guest, code, season["questions"][0]["id"], "따뜻한 저녁")
    resp = bare.summary_ok(guest, code)
    assert resp["summary"] == {
        "questions": [
            {
                "question_id": season["questions"][0]["id"],
                "has_mine": True,
                # #737: 주인 질문은 보탠 사람이 없다.
                "added_by_nickname": None,
                "added_by_me": False,
                "locked": None,
            }
        ],
        "participants": [
            {"nickname": "손님", "icon": guest_icon, "is_me": True},
            {"nickname": "주인", "icon": owner_icon, "is_me": False},
        ],
    }
    listed = bare.answers_ok(guest, code)
    assert [a["id"] for a in listed["answers"]] == [item["id"]]
    assert listed["next_cursor"] is None
    r = bare.patch_answer(guest.token, item["id"], {"body": "더 따뜻한 저녁"})
    assert r.status_code == 200, r.text
    # 하나뿐인 보이는 답은 지울 수 없다(12-15 #420). 거절도 발송기 없이 된다.
    r = bare.delete_answer(guest.token, item["id"])
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text
    r = bare.patch_answer(guest.token, item["id"], {"is_private": True})
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text


def test_without_a_sender_delete_preview_works(bare: DeleteApi, dapi: DeleteApi) -> None:
    me = dapi.person()
    r = bare.preview(me.token)
    assert r.status_code == 200, r.text
    assert r.json() == {"answer_count": 0, "seasons_to_delete": [], "seasons_to_keep": []}
    assert_unauthorized(bare.preview(None))


def test_without_a_sender_account_delete_confirm_works(bare: DeleteApi, dapi: DeleteApi) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    r = bare.delete_account(me.token, {"code": code})
    assert r.status_code == 204, r.text
    assert_unauthorized(bare.me(me.token))
    assert_unauthorized(dapi.me(me.token))


def test_without_a_sender_account_delete_confirm_keeps_its_checks(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    assert_unauthorized(bare.delete_account(None, {"code": code}))
    assert_error(bare.delete_raw(me.token, b"{"), 400, "invalid_body")
    assert_error(bare.delete_account(me.token, {"code": "12345"}), 400, "invalid_code")
    assert_error(bare.delete_account(me.token, {"code": wrong_code(code)}), 400, "invalid_code")
    assert bare.me(me.token).status_code == 200


def test_without_a_sender_a_failed_verify_still_counts_toward_the_lock(
    bare: DeleteApi, dapi: DeleteApi
) -> None:
    # verify는 그대로 동작한다: 발송기 없음 앱에서 틀린 시도도 잠금에 센다(DB에 쓴다).
    phone = new_phone()
    code = dapi.issue(phone)
    for k in range(1, 11):
        assert_error(bare.verify(phone, wrong_code(code, k)), 400, "invalid_code")
    r = dapi.verify(phone, code)
    assert r.status_code == 429, r.text
