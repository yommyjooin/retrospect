"""계약: `docs/architecture/contracts/auth.md` "공통" — 웹 세션의 토큰·쿠키 값이 새지 않는다 (#80).

- 세션 토큰은 웹 verify 성공 응답의 세션 쿠키 `Set-Cookie`에만 나온다(본문에는 없다).
- 로그(모든 로거, 모든 레벨)와 프로세스 출력에는 어느 경우에도 없다(요청 쿠키 값 포함).
"""

from __future__ import annotations

from datetime import timedelta

import pytest

# isort: split
from tests.acceptance.support import new_phone, phone_leak_forms, season_body, wrong_code
from tests.acceptance.support_errors import marker
from tests.acceptance.support_log_leaks import assert_no_int_codes, mask_random_log_values
from tests.acceptance.support_web import SESSION_COOKIE, WebApi, assert_issued_cookie
from tests.acceptance.test_auth_leaks import capture_every_logger, record_text

SEC = timedelta(seconds=1)


def test_web_session_tokens_and_request_cookie_values_never_appear_in_logs(
    web: WebApi, capfd: pytest.CaptureFixture[str]
) -> None:
    capfd.readouterr()
    bogus = marker("cookie")
    phone = new_phone()
    with capture_every_logger() as handler:
        code = web.issue(phone)
        assert web.web_verify(phone, wrong_code(code)).status_code == 400
        verify = web.web_verify(phone, code)
        token = assert_issued_cookie(verify)
        web.send("GET", "/auth/me", cookie=token)
        web.send("POST", "/seasons", cookie=token, json=season_body(web.clock))
        web.send("POST", "/seasons", cookie=token, json={}, origin=None)  # 403
        web.send("GET", "/seasons", cookie=token, origin="https://evil.example")
        web.send("GET", "/auth/me", cookie=bogus)  # 401
        web.send("POST", "/auth/logout", cookie=bogus)  # 401
        web.send("GET", "/auth/me", bearer=token, cookie=bogus)
        web.send("POST", "/auth/logout", cookie=token)
        web.send("GET", "/auth/me", cookie=token)  # 401(로그아웃 뒤)
    out, err = capfd.readouterr()
    # 표준 출력 줄의 요청 id·시각(무작위 숫자)은 가린다(#80, 6자리 인증번호와 우연히 겹친다).
    output = mask_random_log_values(out + "\n" + err)
    logged = "\n".join(record_text(r) for r in handler.records) + "\n" + output
    for secret in (token, bogus, code, *phone_leak_forms(phone)):
        assert secret not in logged, "세션 토큰·쿠키 값·인증번호·번호가 로그에 나옴"
    assert_no_int_codes(handler.records, [code])


def test_the_session_token_appears_only_in_the_set_cookie_of_the_web_verify_response(
    web: WebApi,
) -> None:
    phone = new_phone()
    code = web.issue(phone)
    verify = web.web_verify(phone, code)
    token = assert_issued_cookie(verify)
    assert token not in verify.text
    others = [
        web.send("GET", "/auth/me", cookie=token),
        web.send("POST", "/seasons", cookie=token, json={}, x_client=None),
        web.send("GET", "/auth/me", cookie=token + "x"),
        web.send("POST", "/auth/logout", cookie=token),
        web.send("GET", "/auth/me", cookie=token),
    ]
    for r in others:
        exposed = r.text + "\n" + repr(sorted(r.headers.multi_items()))
        assert token not in exposed, (r.status_code, "세션 토큰이 응답에 나옴")
    verify_headers = [(k, v) for k, v in verify.headers.multi_items() if k.lower() != "set-cookie"]
    assert token not in repr(verify_headers)
    set_cookie = verify.headers.get_list("set-cookie")
    assert len(set_cookie) == 1 and set_cookie[0].startswith(f"{SESSION_COOKIE}={token}")
