"""계약: `docs/architecture/contracts/accounts-delete.md` "공통" 다른 로그인 방법(#30),
`POST /me/delete/otp`, `POST /me/delete` 1a.

- 카카오 계정은 `POST /me/delete/kakao`로만 다시 확인한다. 카카오 계정의 `POST /me/delete/otp`와
  `POST /me/delete`는 인증(`401`) 바로 뒤에 `409 {"error": "wrong_login_method"}`다(#31 임시 동작
  `503`+`WARNING`, `400 invalid_code`를 바꾼다).
- 이때 DB에 아무것도 쓰지 않고, 문자를 보내지 않고, 카카오를 부르지 않고, `WARNING` 이상의 기록을
  남기지 않는다. `POST /me/delete`는 본문이 깨져 있어도 `409`.
- `POST /me/delete/otp`의 발송기 없음 `503`이 `409`보다 먼저다. 쿠키 출처면 CSRF `403`이 먼저다.
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import dump_database
from tests.acceptance.support_answers import assert_error, assert_unauthorized
from tests.acceptance.support_errors import spy_logs
from tests.acceptance.support_kakao import KakaoAppFactory, KakaoWeb, assert_no_state_cookie
from tests.acceptance.support_web import assert_forbidden

WRONG = "wrong_login_method"


async def otp_rows(engine: Any) -> int:
    from sqlalchemy import text

    async with engine.connect() as conn:
        return int((await conn.execute(text("SELECT count(*) FROM otps"))).scalar_one())


async def test_a_kakao_account_asking_for_a_delete_code_is_409_and_gets_no_sms_or_otp(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    p = kweb.sign_in(nickname="카카오닉")
    kweb.kakao.forget()
    sent = len(kweb.sender.sent)
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        r = kweb.delete_otp(p.token)
    assert_error(r, 409, WRONG)
    assert len(kweb.sender.sent) == sent, "문자를 보내지 않는다"
    assert await otp_rows(auth_db) == 0
    assert await dump_database(auth_db) == before
    assert spy.app_at_least_warning() == []
    assert kweb.kakao.calls() == (0, 0, 0)
    assert_no_state_cookie(r)


@pytest.mark.parametrize(
    "send",
    [
        ("json", {"code": "123456"}),
        ("json", {"code": "12"}),
        ("json", {}),
        ("json", ["123456"]),
        ("raw", b"{"),
        ("raw", b""),
    ],
    ids=["six_digits", "short_code", "no_code", "list_body", "broken_json", "empty_body"],
)
async def test_a_kakao_account_confirming_delete_by_code_is_409_whatever_the_body(
    kweb: KakaoWeb, auth_db: Any, send: tuple[str, Any]
) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        kind, body = send
        r = kweb.delete_raw(p.token, body) if kind == "raw" else kweb.delete_account(p.token, body)
    assert_error(r, 409, WRONG)
    assert await dump_database(auth_db) == before
    assert spy.app_at_least_warning() == []
    assert kweb.kakao.calls() == (0, 0, 0)
    assert kweb.me(p.token).status_code == 200


def test_401_comes_before_409_on_both_phone_delete_endpoints(kweb: KakaoWeb) -> None:
    assert_unauthorized(kweb.delete_otp(None))
    assert_unauthorized(kweb.delete_raw(None, b"{"))
    assert_unauthorized(kweb.delete_otp("x" * 43))


def test_no_sms_sender_503_comes_before_409_on_delete_otp(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    w = kakao_app_factory(without_sender=True)
    p = w.sign_in()
    r = w.delete_otp(p.token)
    assert_error(r, 503, "unavailable")
    r2 = w.delete_account(p.token, {"code": "123456"})
    assert_error(r2, 409, WRONG)


@pytest.mark.parametrize("path", ["/me/delete/otp", "/me/delete"], ids=["otp", "confirm"])
def test_csrf_403_comes_before_409_for_a_kakao_cookie_session(kweb: KakaoWeb, path: str) -> None:
    p = kweb.sign_in()
    r = kweb.send("POST", path, cookie=p.token, origin=None, json={"code": "123456"})
    assert_forbidden(r)


@pytest.mark.parametrize("path", ["/me/delete/otp", "/me/delete"], ids=["otp", "confirm"])
def test_a_kakao_cookie_session_with_csrf_passing_is_409(kweb: KakaoWeb, path: str) -> None:
    p = kweb.sign_in()
    r = kweb.send("POST", path, cookie=p.token, json={"code": "123456"})
    assert_error(r, 409, WRONG)


def test_after_409_the_kakao_account_can_still_be_deleted_with_kakao(kweb: KakaoWeb) -> None:
    p = kweb.sign_in()
    assert_error(kweb.delete_otp(p.token), 409, WRONG)
    assert_error(kweb.delete_account(p.token, {"code": "000000"}), 409, WRONG)
    r, _ = kweb.confirm_delete(p)
    assert r.status_code == 204, r.text


def test_a_phone_account_still_deletes_by_code_as_before(kweb: KakaoWeb) -> None:
    p = kweb.person("번호지움")
    kweb.delete_me(p)
    assert_unauthorized(kweb.me(p.token))
