"""계약: `docs/architecture/contracts/auth.md` `POST /auth/kakao/login`, "state 쿠키",
"공통 (카카오 엔드포인트)", "계정 모양", "경계와 오류 (카카오)", "웹 세션" (#30).

- 검사 순서: 준비 안 됨·카카오 꺼짐 `503` → CSRF `403` → JSON 객체가 아님 `400 invalid_state` →
  state가 맞지 않음 `400 invalid_state` → `code` 형식(문자열, 1-512자, ASCII 0x21-0x7E) `400
  invalid_code` → naive 시계 `503` → `kakao_client.login(code)` 정확히 한 번 → 트랜잭션.
  3-5(그리고 6)에서 끝나면 카카오를 부르지 않는다.
- `KakaoCodeRejected` → `400 invalid_code`. `KakaoError`·그 밖의 예외 → `503` + `app` 아래 `WARNING`
  한 줄(예외 종류 이름과 reason만). 둘 다 DB에 아무것도 쓰지 않는다.
- 성공 `200 {"expires_at", "user": {"id", "phone": null, "login_method": "kakao"}, "is_new_user"}`,
  `token` 키 없음. `Set-Cookie` 둘: 세션 쿠키 발급과 state 쿠키 지우기.
- 같은 회원번호는 항상 같은 계정. 계정은 `kakao_hash`만 저장한다(번호·닉네임 NULL).
  번호 계정과 카카오 계정은 따로다(합치기 없음, 12-09 A).
- 준비 안 됨 `503`과 CSRF `403`을 뺀 모든 응답에 state 쿠키 지우기가 있다.
- 요청의 세션 쿠키·`Authorization`은 보지 않고, 그 세션은 그대로 둔다.
- 동시에 같은 회원번호로 여러 번 → 모두 `200`, 계정 하나, `is_new_user: true`는 정확히 하나.
"""

from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from app.db.models import User

# isort: split
from tests.acceptance.support import count_rows, dump_database, instant, run_concurrently
from tests.acceptance.support_answers import assert_error, assert_unauthorized
from tests.acceptance.support_delete import SEC, user_row
from tests.acceptance.support_errors import assert_one_app_line, spy_logs
from tests.acceptance.support_kakao import (
    KakaoAppFactory,
    KakaoWeb,
    assert_no_state_cookie,
    assert_state_cleared,
    expected_kakao_hash,
    kakao_module,
    new_kakao_id,
    session_value,
    user_ids_with_kakao_hash,
)
from tests.acceptance.support_lines import commit_fails
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_web import ORIGIN, assert_forbidden, assert_no_session_cookie

DAYS_30 = timedelta(days=30)
KAKAO_USER_KEYS = {"id", "phone", "login_method"}


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 계약의 naive 시계


def me_by_cookie(w: KakaoWeb, token: str) -> Any:
    return w.send("GET", "/auth/me", cookie=token)


# ---------------------------------------------------------------- 성공


def test_first_kakao_login_is_200_with_expiry_a_kakao_user_and_is_new_user_true(
    kweb: KakaoWeb,
) -> None:
    kid = new_kakao_id()
    code = kweb.kakao.grant(kid)
    s = kweb.begin("login")
    issued_at = kweb.clock.now
    r = kweb.kakao_login(code, s.state, s.cookie)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"expires_at", "user", "is_new_user"}, sorted(body)
    assert "token" not in body
    assert body["is_new_user"] is True
    assert set(body["user"]) == KAKAO_USER_KEYS
    assert body["user"]["phone"] is None
    assert body["user"]["login_method"] == "kakao"
    expires = instant(body["expires_at"])
    assert expires <= issued_at + DAYS_30 and issued_at + DAYS_30 - expires < SEC
    token = session_value(r)
    assert token not in r.text


def test_kakao_login_calls_the_kakao_client_exactly_once_with_the_code(kweb: KakaoWeb) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    assert kweb.kakao_login(code, s.state, s.cookie).status_code == 200
    assert kweb.kakao.codes == [code]
    assert kweb.kakao.unlinked == [], "로그인은 연결 끊기를 부르지 않는다"


async def test_a_new_kakao_account_stores_only_the_keyed_hash_of_the_member_id(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    kid = new_kakao_id()
    r = kweb.login_with(kid)
    assert r.status_code == 200, r.text
    row = await user_row(auth_db, r.json()["user"]["id"])
    assert row is not None
    assert row["kakao_hash"] == expected_kakao_hash(kid)
    assert (row["phone_enc"], row["phone_hash"], row["nickname"]) == (None, None, None)


def test_the_same_member_id_logs_into_the_same_account_with_is_new_user_false(
    kweb: KakaoWeb,
) -> None:
    kid = new_kakao_id()
    first = kweb.login_with(kid)
    kweb.clock.advance(60 * SEC)
    second = kweb.login_with(kid)
    assert (first.status_code, second.status_code) == (200, 200)
    assert second.json()["is_new_user"] is False
    assert second.json()["user"] == first.json()["user"]
    assert session_value(first) != session_value(second)


def test_different_member_ids_are_different_accounts(kweb: KakaoWeb) -> None:
    a = kweb.login_with(new_kakao_id()).json()
    b = kweb.login_with(new_kakao_id()).json()
    assert a["user"]["id"] != b["user"]["id"]
    assert a["is_new_user"] is b["is_new_user"] is True


@settings(
    max_examples=15,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(st.lists(st.integers(min_value=0, max_value=3), min_size=1, max_size=6))
def test_any_login_sequence_maps_each_member_id_to_one_account_and_is_new_only_first(
    kweb: KakaoWeb, picks: list[int]
) -> None:
    ids = [new_kakao_id() for _ in range(4)]
    accounts: dict[int, str] = {}
    for i in picks:
        r = kweb.login_with(ids[i])
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["is_new_user"] is (ids[i] not in accounts)
        assert accounts.setdefault(ids[i], body["user"]["id"]) == body["user"]["id"]
    assert len(set(accounts.values())) == len(accounts)


# ---------------------------------------------------------------- 세션


def test_the_kakao_session_works_by_cookie_and_by_bearer_on_auth_me(kweb: KakaoWeb) -> None:
    r = kweb.login_with(new_kakao_id())
    token = session_value(r)
    user = r.json()["user"]
    by_cookie = me_by_cookie(kweb, token)
    by_bearer = kweb.me(token)
    assert by_cookie.status_code == by_bearer.status_code == 200, (by_cookie.text, by_bearer.text)
    assert by_cookie.json() == by_bearer.json() == {"user": user}
    assert user["phone"] is None and user["login_method"] == "kakao"


def test_logging_out_a_kakao_session_makes_it_401_by_cookie_and_bearer(kweb: KakaoWeb) -> None:
    token = kweb.sign_in().token
    out = kweb.send("POST", "/auth/logout", cookie=token)
    assert out.status_code == 204, out.text
    assert_unauthorized(kweb.me(token))
    assert_unauthorized(me_by_cookie(kweb, token))


def test_a_kakao_session_expires_exactly_30_days_after_login(kweb: KakaoWeb) -> None:
    start = kweb.clock.now
    token = kweb.sign_in().token
    kweb.clock.set(start + DAYS_30 - SEC)
    assert kweb.me(token).status_code == 200
    kweb.clock.set(start + DAYS_30)
    assert_unauthorized(kweb.me(token))


def test_a_kakao_login_ignores_and_keeps_the_session_already_in_the_request(
    kweb: KakaoWeb,
) -> None:
    phone_user = kweb.web_login()
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    r = kweb.kakao_login(code, s.state, s.cookie, session=phone_user.token)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] != phone_user.user_id
    assert r.json()["is_new_user"] is True
    still = kweb.me(phone_user.token)
    assert still.status_code == 200 and still.json()["user"]["id"] == phone_user.user_id


@pytest.mark.parametrize(
    "authorization",
    ["Bearer not-a-token", "Basic eDp5", "Bearer"],
    ids=["unknown_bearer", "basic", "bare_bearer"],
)
def test_a_kakao_login_ignores_any_authorization_header(kweb: KakaoWeb, authorization: str) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    r = kweb.kakao_login(code, s.state, s.cookie, authorization=authorization)
    assert r.status_code == 200, r.text


# ---------------------------------------------------------------- 번호 계정과 따로 (12-09 A)


async def test_a_phone_account_and_a_kakao_account_of_one_person_stay_separate(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    phone_user = kweb.person("번호닉")
    kakao = kweb.login_with(new_kakao_id())
    assert kakao.status_code == 200, kakao.text
    assert kakao.json()["user"]["id"] != phone_user.user_id
    assert kakao.json()["is_new_user"] is True
    phone_me = kweb.me(phone_user.token).json()["user"]
    assert phone_me["login_method"] == "phone" and phone_me["phone"] is not None
    row = await user_row(auth_db, phone_user.user_id)
    assert row is not None and row["kakao_hash"] is None, "번호 계정에 kakao_hash를 채우지 않는다"


async def test_a_kakao_account_logging_in_by_phone_makes_a_separate_phone_account(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    k = kweb.sign_in()
    p = kweb.person()
    assert p.user_id != k.user_id
    row = await user_row(auth_db, k.user_id)
    assert row is not None and row["phone_hash"] is None and row["phone_enc"] is None


# ---------------------------------------------------------------- CSRF 403

CSRF_CASES: dict[str, dict[str, Any]] = {
    "no_origin": {"origin": None},
    "other_origin": {"origin": "https://evil.example.com"},
    "origin_port_differs": {"origin": ORIGIN + ":8443"},
    "no_x_client": {"x_client": None},
    "x_client_not_web": {"x_client": "app"},
}


@pytest.mark.parametrize("kw", list(CSRF_CASES.values()), ids=list(CSRF_CASES))
async def test_kakao_login_failing_csrf_is_403_without_calling_kakao_or_clearing_state(
    kweb: KakaoWeb, auth_db: Any, kw: dict[str, Any]
) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    before = await dump_database(auth_db)
    r = kweb.kakao_login(code, s.state, s.cookie, **kw)
    assert_forbidden(r)
    assert_no_state_cookie(r)
    assert kweb.kakao.codes == []
    assert await dump_database(auth_db) == before


def test_csrf_403_comes_before_the_body_and_state_checks(kweb: KakaoWeb) -> None:
    r = kweb.kakao_login("c", "s", None, origin=None, body=["not", "object"])
    assert_forbidden(r)
    assert_no_state_cookie(r)


# ---------------------------------------------------------------- state 400


@pytest.mark.parametrize(
    "body", [["code", "state"], "text", None, 5], ids=["list", "string", "null", "number"]
)
def test_a_body_that_is_not_a_json_object_is_400_invalid_state(kweb: KakaoWeb, body: Any) -> None:
    s = kweb.begin("login")
    r = kweb.kakao_login(None, None, s.cookie, body=body)
    assert_error(r, 400, "invalid_state")
    assert_state_cleared(r)
    assert kweb.kakao.codes == []


def test_a_broken_json_body_is_400_invalid_state(kweb: KakaoWeb) -> None:
    s = kweb.begin("login")
    r = kweb.kakao_login(None, None, s.cookie, content=b'{"code": ')
    assert_error(r, 400, "invalid_state")
    assert_state_cleared(r)


def _state_case(kweb: KakaoWeb, case: str) -> Any:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    if case == "no_cookie":
        return kweb.kakao_login(code, s.state, None)
    if case == "empty_cookie":
        return kweb.kakao_login(code, s.state, "")
    if case == "garbage_cookie":
        return kweb.kakao_login(code, s.state, "x" + secrets.token_urlsafe(30))
    if case == "other_state":
        return kweb.kakao_login(code, "A" * 43, s.cookie)
    if case == "one_char_changed":
        changed = s.state[:-1] + ("A" if s.state[-1] != "A" else "B")
        return kweb.kakao_login(code, changed, s.cookie)
    if case == "state_missing":
        return kweb.kakao_login(None, None, s.cookie, body={"code": code})
    if case == "state_number":
        return kweb.kakao_login(code, 12345, s.cookie)
    if case == "state_null":
        return kweb.kakao_login(code, None, s.cookie)
    if case == "state_empty":
        return kweb.kakao_login(code, "", s.cookie)
    if case == "cookie_of_another_start":
        other = kweb.begin("login")
        return kweb.kakao_login(code, s.state, other.cookie)
    if case == "state_of_another_start":
        other = kweb.begin("login")
        return kweb.kakao_login(code, other.state, s.cookie)
    if case == "purpose_account_delete":
        d = kweb.begin("account_delete")
        return kweb.kakao_login(code, d.state, d.cookie)
    raise AssertionError(case)


STATE_CASES = [
    "no_cookie",
    "empty_cookie",
    "garbage_cookie",
    "other_state",
    "one_char_changed",
    "state_missing",
    "state_number",
    "state_null",
    "state_empty",
    "cookie_of_another_start",
    "state_of_another_start",
    "purpose_account_delete",
]


@pytest.mark.parametrize("case", STATE_CASES)
async def test_a_state_that_does_not_match_is_400_invalid_state_without_calling_kakao(
    kweb: KakaoWeb, auth_db: Any, case: str
) -> None:
    users = await count_rows(auth_db, User)
    r = _state_case(kweb, case)
    assert_error(r, 400, "invalid_state")
    assert_state_cleared(r)
    assert_no_session_cookie(r)
    assert kweb.kakao.codes == []
    assert await count_rows(auth_db, User) == users


def test_a_second_start_makes_the_first_tabs_state_fail(kweb: KakaoWeb) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    first = kweb.begin("login")
    second = kweb.begin("login")  # 같은 브라우저: 쿠키가 두 번째 것으로 바뀐다
    r = kweb.kakao_login(code, first.state, second.cookie)
    assert_error(r, 400, "invalid_state")
    assert kweb.kakao.codes == []


def test_state_is_checked_before_the_code_format(kweb: KakaoWeb) -> None:
    r = kweb.kakao_login("", "wrong", None)
    assert_error(r, 400, "invalid_state")


# ---------------------------------------------------------------- code 400

BAD_CODES: dict[str, Any] = {
    "number": 123456,
    "null": None,
    "list": ["abc"],
    "empty": "",
    "len_513": "a" * 513,
    "space_inside": "ab cd",
    "leading_space": " abc",
    "tab": "ab\tcd",
    "newline": "abc\n",
    "del_char": "abc\x7f",
    "non_ascii": "코드abc",
    "fullwidth": "\uff41\uff42\uff43",
}


@pytest.mark.parametrize("code", list(BAD_CODES.values()), ids=list(BAD_CODES))
def test_a_code_outside_1_to_512_printable_ascii_is_400_invalid_code_without_calling_kakao(
    kweb: KakaoWeb, code: Any
) -> None:
    s = kweb.begin("login")
    r = kweb.kakao_login(code, s.state, s.cookie)
    assert_error(r, 400, "invalid_code")
    assert_state_cleared(r)
    assert kweb.kakao.codes == []


def test_a_missing_code_is_400_invalid_code(kweb: KakaoWeb) -> None:
    s = kweb.begin("login")
    r = kweb.kakao_login(None, None, s.cookie, body={"state": s.state})
    assert_error(r, 400, "invalid_code")
    assert kweb.kakao.codes == []


@pytest.mark.parametrize(
    "code", ["!", "~" * 512, "".join(chr(c) for c in range(0x21, 0x7F))], ids=["one", "512", "all"]
)
def test_codes_at_the_format_bounds_reach_kakao(kweb: KakaoWeb, code: str) -> None:
    s = kweb.begin("login")
    r = kweb.kakao_login(code, s.state, s.cookie)
    assert kweb.kakao.codes == [code]
    assert_error(r, 400, "invalid_code")  # 가짜가 모르는 코드라 카카오가 거절한 것
    assert_state_cleared(r)


def test_other_keys_in_the_body_are_ignored(kweb: KakaoWeb) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    r = kweb.kakao_login(
        None, None, s.cookie, body={"code": code, "state": s.state, "purpose": "x", "id": 1}
    )
    assert r.status_code == 200, r.text


# ---------------------------------------------------------------- 시계·카카오 실패·DB 오류


def test_a_naive_clock_is_503_after_the_code_check_without_calling_kakao(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    w = kakao_app_factory(app_clock=NaiveClock(), raise_server_exceptions=False)
    code = w.kakao.grant(new_kakao_id())
    s = w.begin("login")
    r = w.kakao_login(code, s.state, s.cookie)
    assert_error(r, 503, "unavailable")
    assert_state_cleared(r)
    assert w.kakao.codes == []
    s2 = w.begin("login")
    assert_error(w.kakao_login("", s2.state, s2.cookie), 400, "invalid_code")


async def test_a_code_rejected_by_kakao_is_400_invalid_code_writes_nothing_and_warns_nothing(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    code = kweb.kakao.grant_error(kakao_module().KakaoCodeRejected())
    s = kweb.begin("login")
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        r = kweb.kakao_login(code, s.state, s.cookie)
    assert_error(r, 400, "invalid_code")
    assert_state_cleared(r)
    assert_no_session_cookie(r)
    assert kweb.kakao.codes == [code]
    assert await dump_database(auth_db) == before
    assert [x for x in (code, s.state, s.cookie) if x in spy.text()] == []
    # 명확화(66399fb): 코드 거절은 장애가 아니다. 엔드포인트는 `app` 아래 WARNING을 남기지 않는다.
    assert spy.app_at_least_warning() == [], [r.getMessage() for r in spy.app_at_least_warning()]


@pytest.mark.parametrize("reason", ["timeout", "connect", "http_status", "bad_response"])
async def test_a_kakao_error_is_503_with_one_warning_of_its_type_and_reason_only(
    kakao_app_factory: KakaoAppFactory, auth_db: Any, reason: str
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    code = w.kakao.grant_error(kakao_module().KakaoError(reason))
    s = w.begin("login")
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        r = w.kakao_login(code, s.state, s.cookie)
    assert_error(r, 503, "unavailable")
    assert_state_cleared(r)
    assert_no_session_cookie(r)
    rec = assert_one_app_line(
        spy, level=logging.WARNING, type_names={"KakaoError"}, forbidden=[code, s.state, s.cookie]
    )
    assert reason in rec.getMessage()
    assert await dump_database(auth_db) == before


async def test_any_other_exception_from_kakao_is_503_without_its_message_in_logs(
    kakao_app_factory: KakaoAppFactory, auth_db: Any
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    secret = "boom-" + secrets.token_hex(8)
    code = w.kakao.grant_error(RuntimeError(secret))
    s = w.begin("login")
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        r = w.kakao_login(code, s.state, s.cookie)
    assert_error(r, 503, "unavailable")
    assert secret not in r.text
    assert_one_app_line(
        spy, level=logging.WARNING, type_names={"RuntimeError"}, forbidden=[secret, code]
    )
    assert await dump_database(auth_db) == before


async def test_a_database_error_in_the_login_transaction_is_503_and_keeps_no_account(
    kakao_app_factory: KakaoAppFactory, auth_db: Any
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    kid = new_kakao_id()
    code = w.kakao.grant(kid)
    s = w.begin("login")
    async with commit_fails(auth_db):
        r = w.kakao_login(code, s.state, s.cookie)
    assert_error(r, 503, "unavailable")
    assert_state_cleared(r)
    assert_no_session_cookie(r)
    assert await user_ids_with_kakao_hash(auth_db, expected_kakao_hash(kid)) == []


# ---------------------------------------------------------------- 다시 보내기


def test_resending_the_same_code_and_state_without_the_cookie_is_invalid_state(
    kweb: KakaoWeb,
) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    assert kweb.kakao_login(code, s.state, s.cookie).status_code == 200
    r = kweb.kakao_login(code, s.state, None)
    assert_error(r, 400, "invalid_state")
    assert kweb.kakao.codes == [code], "두 번째는 카카오를 부르지 않는다"


def test_resending_with_the_same_cookie_reaches_kakao_which_rejects_the_used_code(
    kweb: KakaoWeb,
) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("login")
    assert kweb.kakao_login(code, s.state, s.cookie).status_code == 200
    r = kweb.kakao_login(code, s.state, s.cookie)
    assert kweb.kakao.codes == [code, code]
    assert_error(r, 400, "invalid_code")
    assert_state_cleared(r)


# ---------------------------------------------------------------- 쿼리 수


def test_kakao_login_runs_at_most_3_statements_for_a_new_account_and_2_for_an_existing(
    kweb: KakaoWeb,
) -> None:
    kid = new_kakao_id()
    code = kweb.kakao.grant(kid)
    s = kweb.begin("login")
    with count_queries() as new_sql:
        r = kweb.kakao_login(code, s.state, s.cookie)
    assert r.status_code == 200 and r.json()["is_new_user"] is True, r.text
    assert len(new_sql) <= 3, [c.statement for c in new_sql]
    code = kweb.kakao.grant(kid)
    s = kweb.begin("login")
    with count_queries() as old_sql:
        r = kweb.kakao_login(code, s.state, s.cookie)
    assert r.status_code == 200 and r.json()["is_new_user"] is False, r.text
    assert len(old_sql) <= 2, [c.statement for c in old_sql]


# ---------------------------------------------------------------- 동시성


async def test_concurrent_logins_of_one_member_id_are_all_200_with_one_account_and_one_new(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    kid = new_kakao_id()
    prepared = []
    for _ in range(6):
        code = kweb.kakao.grant(kid)
        prepared.append((code, kweb.begin("login")))
    responses = run_concurrently(
        [partial(kweb.kakao_login, c, s.state, s.cookie) for c, s in prepared]
    )
    assert [r.status_code for r in responses] == [200] * 6, [r.text for r in responses]
    bodies = [r.json() for r in responses]
    assert len({b["user"]["id"] for b in bodies}) == 1
    assert sum(b["is_new_user"] is True for b in bodies) == 1
    assert len(await user_ids_with_kakao_hash(auth_db, expected_kakao_hash(kid))) == 1
