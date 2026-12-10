"""계약: `docs/architecture/contracts/auth.md` — `GET /auth/me`, `POST /auth/logout`, 세션 만료.

features.json `session`. 세션은 발급(로그인) 후 30일 절대 만료. `clock() >= expires_at`이면 만료.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    Auth,
    AuthFactory,
    FakeClock,
    RecordingSender,
    e164,
    new_phone,
)

SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)
DAYS_30 = timedelta(days=30)
UNAUTHORIZED = {"error": "unauthorized"}


def assert_unauthorized(r: httpx.Response) -> None:
    assert r.status_code == 401, r.text
    assert r.json() == UNAUTHORIZED
    challenge = r.headers.get("www-authenticate")
    assert challenge is not None, "401에는 WWW-Authenticate 헤더가 있어야 한다"
    assert challenge == "Bearer", challenge


def _masked(name: str, value: str) -> str:
    """`X-Request-Id`는 응답마다 새로 만드는 무작위 값이라 비교에서 값만 가린다(#80)."""
    return "<request-id>" if name.lower() == "x-request-id" else value


def comparable(r: httpx.Response) -> tuple[int, bytes, list[tuple[str, str]]]:
    headers = sorted(
        (k.lower(), _masked(k, v)) for k, v in r.headers.items() if k.lower() != "date"
    )
    return r.status_code, r.content, headers


def login(auth: Auth, phone: str | None = None) -> tuple[str, dict[str, object], datetime]:
    """로그인해서 (token, user, 로그인 시각)을 돌려준다."""
    body = auth.login(phone or new_phone())
    return body["token"], body["user"], auth.clock.now


# ---------------------------------------------------------------- /auth/me


def test_me_with_a_valid_token_returns_the_user_with_the_masked_phone(auth: Auth) -> None:
    phone = new_phone()
    body = auth.login(phone)
    r = auth.me(body["token"])
    assert r.status_code == 200
    assert r.json() == {
        "user": {
            "id": body["user"]["id"],
            "phone": mask_phone(e164(phone)),
            "login_method": "phone",
        }
    }


def test_me_returns_the_owner_of_each_token(auth: Auth) -> None:
    a_token, a_user, _ = login(auth)
    b_token, b_user, _ = login(auth)
    assert auth.me(a_token).json()["user"] == a_user
    assert auth.me(b_token).json()["user"] == b_user


def test_me_accepts_a_token_issued_by_another_app_instance(
    auth: Auth, auth_factory: AuthFactory
) -> None:
    token, user, _ = login(auth)
    r = auth_factory(sms_sender=RecordingSender()).me(token)
    assert r.status_code == 200
    assert r.json()["user"] == user


def test_me_without_an_authorization_header_is_401(auth: Auth) -> None:
    assert_unauthorized(auth.me())


@pytest.mark.parametrize(
    "authorization",
    [
        "",
        "Bearer",
        "Bearer ",
        "Basic dXNlcjpwYXNz",
        "Token {token}",
        "{token}",
        "Bearer {token} extra",
        "Bearer{token}",
    ],
)
def test_me_with_a_malformed_authorization_header_is_401(auth: Auth, authorization: str) -> None:
    token, _, _ = login(auth)
    assert_unauthorized(auth.me(authorization=authorization.format(token=token)))


@pytest.mark.parametrize("scheme", ["Bearer", "bearer", "BEARER", "BeArEr"])
@pytest.mark.parametrize("gap", [" ", "  ", "     "], ids=["1 space", "2 spaces", "5 spaces"])
def test_me_accepts_the_bearer_scheme_in_any_case_with_one_or_more_spaces(
    auth: Auth, scheme: str, gap: str
) -> None:
    token, user, _ = login(auth)
    r = auth.me(authorization=f"{scheme}{gap}{token}")
    assert r.status_code == 200
    assert r.json()["user"] == user


@pytest.mark.parametrize("authorization", ["bearer {token}", "BEARER   {token}"])
def test_logout_accepts_the_bearer_scheme_in_any_case_with_one_or_more_spaces(
    auth: Auth, authorization: str
) -> None:
    token, _, _ = login(auth)
    assert auth.logout(authorization=authorization.format(token=token)).status_code == 204
    assert_unauthorized(auth.me(token))


def test_me_with_an_unknown_token_is_401(auth: Auth) -> None:
    login(auth)
    assert_unauthorized(auth.me(secrets.token_urlsafe(32)))


def test_me_with_a_tampered_token_is_401(auth: Auth) -> None:
    token, _, _ = login(auth)
    last = "A" if token[-1] != "A" else "B"
    assert_unauthorized(auth.me(token[:-1] + last))
    assert_unauthorized(auth.me(token[:-1]))
    assert_unauthorized(auth.me(token + "A"))


@pytest.mark.parametrize("elapsed", [DAYS_30 - SEC, DAYS_30 - US], ids=str)
def test_session_is_valid_until_just_before_30_days_after_login(
    auth: Auth, clock: FakeClock, elapsed: timedelta
) -> None:
    token, _, logged_in_at = login(auth)
    clock.set(logged_in_at + elapsed)
    assert auth.me(token).status_code == 200


@pytest.mark.parametrize("elapsed", [DAYS_30, DAYS_30 + US, DAYS_30 + SEC, 2 * DAYS_30], ids=str)
def test_session_expires_exactly_30_days_after_login(
    auth: Auth, clock: FakeClock, elapsed: timedelta
) -> None:
    token, _, logged_in_at = login(auth)
    clock.set(logged_in_at + elapsed)
    assert_unauthorized(auth.me(token))


def test_session_expiry_is_absolute_and_using_the_session_does_not_extend_it(
    auth: Auth, clock: FakeClock
) -> None:
    token, _, logged_in_at = login(auth)
    for day in (1, 15, 29):
        clock.set(logged_in_at + timedelta(days=day))
        assert auth.me(token).status_code == 200
    clock.set(logged_in_at + DAYS_30 - SEC)
    assert auth.me(token).status_code == 200
    clock.set(logged_in_at + DAYS_30)
    assert_unauthorized(auth.me(token))


def test_session_is_valid_if_and_only_if_less_than_30_days_have_passed(
    auth: Auth, clock: FakeClock
) -> None:
    token, _, logged_in_at = login(auth)
    limit_us = int(DAYS_30 / US)

    @given(elapsed_us=st.integers(min_value=0, max_value=2 * limit_us))
    @example(elapsed_us=limit_us - 1)
    @example(elapsed_us=limit_us)
    @settings(max_examples=100, deadline=None, suppress_health_check=[HealthCheck.too_slow])
    def check(elapsed_us: int) -> None:
        clock.set(logged_in_at + timedelta(microseconds=elapsed_us))
        r = auth.me(token)
        if elapsed_us < limit_us:
            assert r.status_code == 200
        else:
            assert_unauthorized(r)

    check()


# ---------------------------------------------------------------- /auth/logout


def test_logout_returns_204_with_an_empty_body(auth: Auth) -> None:
    token, _, _ = login(auth)
    r = auth.logout(token)
    assert r.status_code == 204
    assert r.content == b""


def test_a_logged_out_token_is_rejected_immediately(auth: Auth) -> None:
    token, _, _ = login(auth)
    assert auth.logout(token).status_code == 204
    assert_unauthorized(auth.me(token))


def test_logout_leaves_other_sessions_of_the_same_account_valid(
    auth: Auth, clock: FakeClock
) -> None:
    phone = new_phone()
    first, user, _ = login(auth, phone)
    clock.advance(60 * SEC)
    second, same_user, _ = login(auth, phone)
    other_token, _, _ = login(auth)
    assert same_user == user
    assert auth.logout(first).status_code == 204
    assert_unauthorized(auth.me(first))
    assert auth.me(second).status_code == 200
    assert auth.me(second).json()["user"] == user
    assert auth.me(other_token).status_code == 200


def test_logging_out_twice_is_401_the_second_time(auth: Auth) -> None:
    token, _, _ = login(auth)
    assert auth.logout(token).status_code == 204
    assert_unauthorized(auth.logout(token))


def test_logout_without_a_valid_token_is_401(auth: Auth, clock: FakeClock) -> None:
    token, _, logged_in_at = login(auth)
    assert_unauthorized(auth.logout())
    assert_unauthorized(auth.logout(authorization="Basic dXNlcjpwYXNz"))
    assert_unauthorized(auth.logout(secrets.token_urlsafe(32)))
    clock.set(logged_in_at + DAYS_30)
    assert_unauthorized(auth.logout(token))


def test_logout_on_one_app_instance_takes_effect_on_another(
    auth: Auth, auth_factory: AuthFactory
) -> None:
    other = auth_factory(sms_sender=RecordingSender())
    token, _, _ = login(auth)
    assert other.logout(token).status_code == 204
    assert_unauthorized(auth.me(token))


# ---------------------------------------------------------------- 401이 서로 구분되지 않음


@pytest.mark.parametrize("endpoint", ["me", "logout"])
def test_every_unauthorized_case_gets_an_identical_401_response(
    auth: Auth, clock: FakeClock, endpoint: str
) -> None:
    def call(token: str | None = None, authorization: str | None = None) -> httpx.Response:
        if endpoint == "me":
            return auth.me(token, authorization=authorization)
        return auth.logout(token, authorization=authorization)

    logged_out, _, _ = login(auth)
    assert auth.logout(logged_out).status_code == 204
    expired, _, logged_in_at = login(auth)

    cases: dict[str, httpx.Response] = {
        "missing header": call(),
        "malformed header": call(authorization="Basic dXNlcjpwYXNz"),
        "unknown token": call(secrets.token_urlsafe(32)),
        "logged out": call(logged_out),
    }
    clock.set(logged_in_at + DAYS_30)
    cases["expired"] = call(expired)

    for name, r in cases.items():
        assert_unauthorized(r)
        assert comparable(r) == comparable(cases["missing header"]), f"{name!r}가 구분된다"
