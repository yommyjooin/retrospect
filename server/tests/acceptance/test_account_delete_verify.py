"""계약: `docs/architecture/contracts/accounts-delete.md` `POST /me/delete` 검사 순서와 인증번호
경계.

검사 순서(앞에서 걸리면 뒤는 보지 않는다):
  1. 인증 `401`  2. 본문이 JSON 객체가 아님 `400 invalid_body`
  3. `code`가 ASCII 숫자 6자리 문자열이 아님 `400 invalid_code`(시도 횟수에 세지 않음)
  4. 번호 잠금 중 `429`(`code`가 맞아도, 세지 않음)
  5. 유효한 `"account_delete"` 인증번호와 다름 `400 invalid_code`(틀림, 만료 180초, 5번 틀림, 없음,
     가장 최근이 `"login"` 모두 같은 응답). 틀린 시도 수·연속 실패 수는 auth 계약 verify와 같은
     규칙.
경계: 179초 → 204, 180초 → 400. 4번 틀린 뒤 맞는 code → 204, 5번 → 400. 잠금 10번.
실패한 요청은 아무것도 바꾸지 않는다(계정은 그대로).
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import FakeClock, wrong_code
from tests.acceptance.support_answers import (
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
)
from tests.acceptance.support_delete import (
    SEC,
    DeleteApi,
    DeleteAppFactory,
    assert_429,
    assert_invalid_code,
    user_row,
)

US = timedelta(microseconds=1)


async def still_there(dapi: DeleteApi, auth_db: Any, p: Person) -> None:
    assert await user_row(auth_db, p.user_id) is not None, "실패한 삭제는 계정을 지우지 않는다"
    assert dapi.me(p.token).status_code == 200, "실패한 삭제는 세션을 지우지 않는다"


def ok(r: httpx.Response) -> None:
    assert r.status_code == 204, r.text
    assert r.content == b""


# ---------------------------------------------------------------- 성공


async def test_the_correct_delete_code_deletes_the_account_with_204_and_no_body(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person("지울사람")
    code = dapi.delete_code(me)
    ok(dapi.delete_account(me.token, {"code": code}))
    assert await user_row(auth_db, me.user_id) is None


async def test_other_keys_in_the_body_are_ignored(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person()
    other = dapi.person()
    code = dapi.delete_code(me)
    body = {"code": code, "user_id": other.user_id, "phone": other.phone, "id": other.user_id}
    ok(dapi.delete_account(me.token, body))
    assert await user_row(auth_db, me.user_id) is None
    assert await user_row(auth_db, other.user_id) is not None


# ---------------------------------------------------------------- 1. 인증


async def test_deleting_without_a_valid_login_is_401_before_the_body_is_read(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for r in (
        dapi.delete_account(None, {"code": code}),
        dapi.delete_raw(None, b"{"),
        dapi.delete_account(None, {"code": "12"}),
        dapi.delete_account(None, {"code": code}, authorization=f"Basic {me.token}"),
        dapi.delete_account("unknownTokenUnknownToken0123", {"code": code}),
        dapi.delete_raw("unknownTokenUnknownToken0123", b"[]"),
    ):
        assert_unauthorized(r)
    await still_there(dapi, auth_db, me)
    ok(dapi.delete_account(me.token, {"code": code}))


async def test_a_logged_out_session_cannot_delete_the_account(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    first_token = me.token
    dapi.clock.advance(60 * SEC)
    dapi.relogin(me)  # 같은 계정의 두 번째 세션
    code = dapi.delete_code(me)
    assert dapi.logout(first_token).status_code == 204
    assert_unauthorized(dapi.delete_account(first_token, {"code": code}))
    await still_there(dapi, auth_db, me)


async def test_a_session_exactly_30_days_old_cannot_delete_but_one_microsecond_younger_can(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    issued = clock.now
    old = dapi.person()
    young = dapi.person()  # 같은 시각에 로그인
    clock.set(issued + timedelta(days=30) - 100 * SEC)
    code_old = dapi.delete_code(old, wait=False)
    code_young = dapi.delete_code(young, wait=False)
    clock.set(issued + timedelta(days=30) - US)
    ok(dapi.delete_account(young.token, {"code": code_young}))
    clock.set(issued + timedelta(days=30))
    assert_unauthorized(dapi.delete_account(old.token, {"code": code_old}))
    assert await user_row(auth_db, old.user_id) is not None


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


@pytest.mark.parametrize("endpoint", ["preview", "otp", "delete"])
def test_with_a_naive_clock_a_bearer_token_makes_every_delete_endpoint_503_and_no_token_401(
    dapi: DeleteApi, delete_app_factory: DeleteAppFactory, endpoint: str
) -> None:
    me = dapi.person()
    naive = delete_app_factory(app_clock=NaiveClock())

    def call(token: str | None) -> httpx.Response:
        if endpoint == "preview":
            return naive.preview(token)
        if endpoint == "otp":
            return naive.delete_otp(token)
        return naive.delete_raw(token, b"{")

    for token in (me.token, "unknownTokenUnknownToken0123"):
        assert_error(call(token), 503, "unavailable")
    assert_unauthorized(call(None))


# ---------------------------------------------------------------- 2. 본문


@pytest.mark.parametrize(
    "content",
    [b"{", b"", b"[]", b'["123456"]', b'"123456"', b"123456", b"null", b"\xff"],
    ids=["broken", "empty", "array", "array-code", "string", "number", "null", "bad-utf8"],
)
async def test_a_body_that_is_not_a_json_object_is_400_invalid_body(
    dapi: DeleteApi, auth_db: Any, content: bytes
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    assert_error(dapi.delete_raw(me.token, content), 400, "invalid_body")
    await still_there(dapi, auth_db, me)
    ok(dapi.delete_account(me.token, {"code": code}))


# ---------------------------------------------------------------- 3. code 형식


BAD_FORMATS: list[Any] = [
    "12345",
    "1234567",
    "",
    " 123456",
    "123456 ",
    "12 456",
    "12345a",
    "".join(chr(0xFF11 + i) for i in range(6)),  # 전각 숫자
    "".join(chr(0x0661 + i) for i in range(6)),  # 아라비아-인도 숫자
    "+12345",
    "-12345",
    "1e5000",
    123456,
    12345.6,
    None,
    True,
    ["123456"],
    {"code": "123456"},
]


# 사람이 읽을 수 있는 ASCII id(백슬래시·비ASCII 없음): mutmut이 같은 프로세스에서 노드 id로 다시
# 찾을 수 있어야 한다.
BAD_FORMAT_IDS = [
    "five-digits",
    "seven-digits",
    "empty-string",
    "leading-space",
    "trailing-space",
    "inner-space",
    "letter",
    "fullwidth-digits",
    "arabic-indic-digits",
    "plus-sign",
    "minus-sign",
    "exponent",
    "json-integer",
    "json-float",
    "json-null",
    "json-true",
    "json-array",
    "json-object",
]
assert len(BAD_FORMAT_IDS) == len(BAD_FORMATS)


@pytest.mark.parametrize("bad", BAD_FORMATS, ids=BAD_FORMAT_IDS)
async def test_a_code_that_is_not_exactly_six_ascii_digits_is_400_invalid_code(
    dapi: DeleteApi, auth_db: Any, bad: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    assert_invalid_code(dapi.delete_account(me.token, {"code": bad}))
    await still_there(dapi, auth_db, me)
    ok(dapi.delete_account(me.token, {"code": code}))


def test_a_missing_code_is_400_invalid_code(dapi: DeleteApi) -> None:
    me = dapi.person()
    assert_invalid_code(dapi.delete_account(me.token, {}))
    assert_invalid_code(dapi.delete_account(me.token, {"Code": "123456"}))


def test_malformed_codes_do_not_count_as_attempts(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for _ in range(12):  # 세었다면 틀림 5번(인증번호 무효)과 연속 실패 10번(잠금)을 넘는다
        assert_invalid_code(dapi.delete_account(me.token, {"code": "12345"}))
        assert_invalid_code(dapi.delete_account(me.token, {"code": 123456}))
    ok(dapi.delete_account(me.token, {"code": code}))


# ---------------------------------------------------------------- 5. 맞지 않는 code


async def test_a_wrong_code_is_400_and_changes_nothing(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code)}))
    await still_there(dapi, auth_db, me)


async def test_without_any_delete_code_issued_a_well_formed_code_is_400(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    assert_invalid_code(dapi.delete_account(me.token, {"code": "123456"}))
    await still_there(dapi, auth_db, me)


async def test_the_correct_code_of_a_login_otp_is_400_invalid_code(
    dapi: DeleteApi, auth_db: Any
) -> None:
    me = dapi.person()
    login = dapi.login_code(me.phone)  # 가장 최근 인증번호의 목적이 "login"
    assert_invalid_code(dapi.delete_account(me.token, {"code": login}))
    await still_there(dapi, auth_db, me)
    # 그 로그인 인증번호는 그대로 로그인에 쓸 수 있다(삭제에 쓰였다고 무효가 되지 않았다).
    assert dapi.verify(me.phone, login).status_code == 200


async def test_my_delete_code_cannot_delete_another_account(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person()
    other = dapi.person()
    code = dapi.delete_code(me)
    r = dapi.delete_account(other.token, {"code": code})
    assert_invalid_code(r)
    await still_there(dapi, auth_db, other)
    await still_there(dapi, auth_db, me)
    ok(dapi.delete_account(me.token, {"code": code}))


async def test_all_failure_kinds_give_the_same_response(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    a, b, c, d = (dapi.person() for _ in range(4))
    responses = []
    code_a = dapi.delete_code(a)
    responses.append(dapi.delete_account(a.token, {"code": wrong_code(code_a)}))  # 틀림
    responses.append(dapi.delete_account(b.token, {"code": "123456"}))  # 없음
    login_c = dapi.login_code(c.phone)
    responses.append(dapi.delete_account(c.token, {"code": login_c}))  # 로그인용
    code_d = dapi.delete_code(d)
    clock.advance(180 * SEC)
    responses.append(dapi.delete_account(d.token, {"code": code_d}))  # 만료
    assert len({comparable(r) for r in responses}) == 1, [r.text for r in responses]
    assert_invalid_code(responses[0])


# ---------------------------------------------------------------- 만료 경계


def test_a_delete_code_179_seconds_after_issue_deletes(dapi: DeleteApi, clock: FakeClock) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    clock.advance(179 * SEC)
    ok(dapi.delete_account(me.token, {"code": code}))


async def test_a_delete_code_180_seconds_after_issue_is_400(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    clock.advance(180 * SEC)
    assert_invalid_code(dapi.delete_account(me.token, {"code": code}))
    await still_there(dapi, auth_db, me)


def test_a_delete_code_one_microsecond_before_180_seconds_deletes(
    dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    clock.advance(180 * SEC - US)
    ok(dapi.delete_account(me.token, {"code": code}))


def test_the_delete_code_is_valid_exactly_before_180_seconds_at_any_elapsed_time(
    delete_app_factory: DeleteAppFactory, clock: FakeClock
) -> None:
    dapi = delete_app_factory()
    limit_us = 180 * 1_000_000

    @given(elapsed_us=st.integers(min_value=0, max_value=2 * limit_us))
    @example(elapsed_us=limit_us - 1)
    @example(elapsed_us=limit_us)
    @example(elapsed_us=0)
    @settings(
        max_examples=25,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(elapsed_us: int) -> None:
        me = dapi.person()
        code = dapi.delete_code(me)
        clock.advance(timedelta(microseconds=elapsed_us))
        r = dapi.delete_account(me.token, {"code": code})
        if elapsed_us < limit_us:
            ok(r)
        else:
            assert_invalid_code(r)

    check()


# ---------------------------------------------------------------- 인증번호당 틀림 5번


def test_four_wrong_codes_then_the_correct_one_deletes(dapi: DeleteApi) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for k in range(1, 5):
        assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, k)}))
    ok(dapi.delete_account(me.token, {"code": code}))


async def test_five_wrong_codes_then_the_correct_one_is_400(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for k in range(1, 6):
        assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, k)}))
    assert_invalid_code(dapi.delete_account(me.token, {"code": code}))
    await still_there(dapi, auth_db, me)
    # 새 삭제용 인증번호를 받으면 다시 된다(무효는 그 인증번호 하나)
    ok(dapi.delete_account(me.token, {"code": dapi.delete_code(me)}))


def test_wrong_delete_attempts_do_not_count_against_a_later_login_code(dapi: DeleteApi) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for k in range(1, 5):
        assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, k)}))
    login = dapi.login_code(me.phone)
    assert dapi.verify(me.phone, login).status_code == 200


# ---------------------------------------------------------------- 4. 잠금 (연속 실패 10번)


def _fail_deletes(dapi: DeleteApi, me: Person, n: int) -> None:
    """형식이 맞는 틀린 code로 n번 실패. 인증번호당 틀림이 5번이 되지 않게 4번마다 새로 받는다."""
    done = 0
    while done < n:
        code = dapi.delete_code(me)
        for k in range(1, min(4, n - done) + 1):
            assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, k)}))
            done += 1


def test_nine_consecutive_delete_failures_then_the_correct_code_deletes(
    dapi: DeleteApi,
) -> None:
    me = dapi.person()
    _fail_deletes(dapi, me, 9)
    code = dapi.delete_code(me)
    ok(dapi.delete_account(me.token, {"code": code}))


async def test_the_tenth_consecutive_delete_failure_is_400_and_then_even_the_correct_code_is_429(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    me = dapi.person()
    _fail_deletes(dapi, me, 8)
    code = dapi.delete_code(me)
    assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, 1)}))  # 9
    assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, 2)}))  # 10
    assert_429(dapi.delete_account(me.token, {"code": code}), retry_after=3600)
    await still_there(dapi, auth_db, me)


def test_delete_failures_lock_login_too(dapi: DeleteApi, clock: FakeClock) -> None:
    me = dapi.person()
    _fail_deletes(dapi, me, 10)
    assert_429(dapi.request(me.phone))
    assert_429(dapi.verify(me.phone, "123456"))
    assert_429(dapi.delete_otp(me.token))


def test_failures_mixed_across_verify_and_delete_count_together(
    dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person()
    code = dapi.delete_code(me)
    for k in range(1, 5):  # 삭제 실패 4번
        assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, k)}))
    for k in range(1, 6):  # 로그인 확인 실패 5번 (가장 최근이 삭제용이라 모두 실패)
        assert_invalid_code(dapi.verify(me.phone, wrong_code(code, 10 + k)))
    assert_invalid_code(dapi.delete_account(me.token, {"code": wrong_code(code, 99)}))  # 10번째
    assert_429(dapi.delete_account(me.token, {"code": code}))


async def test_a_locked_number_is_429_even_with_the_correct_code_and_that_is_not_an_attempt(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    me = dapi.person()
    clock.advance(60 * SEC)
    code = dapi.delete_code(me)
    locked_at = clock.now
    for k in range(1, 11):  # 연속 실패 10번(로그인 확인으로)
        assert_invalid_code(dapi.verify(me.phone, wrong_code(code, k)))
    clock.set(locked_at + 100 * SEC)
    for _ in range(5):  # 잠금 중 시도는 세지 않는다(세었다면 인증번호가 무효가 된다)
        assert_429(dapi.delete_account(me.token, {"code": code}), retry_after=3500)
    await still_there(dapi, auth_db, me)
    clock.set(locked_at + timedelta(hours=1))
    ok(dapi.delete_account(me.token, {"code": dapi.delete_code(me, wait=False)}))


def test_a_malformed_code_is_400_even_while_locked(dapi: DeleteApi) -> None:
    me = dapi.person()
    _fail_deletes(dapi, me, 10)
    assert_invalid_code(dapi.delete_account(me.token, {"code": "12345"}))
    assert_error(dapi.delete_raw(me.token, b"{"), 400, "invalid_body")


def test_a_delete_code_of_another_number_does_not_delete_my_account(dapi: DeleteApi) -> None:
    # 인증번호는 번호 단위다: 두 계정이 서로의 삭제용 인증번호로 지울 수 없다.
    a = dapi.person()
    b = dapi.person()
    code_a = dapi.delete_code(a)
    code_b = dapi.delete_code(b, wait=False)
    if code_a != code_b:
        assert_invalid_code(dapi.delete_account(a.token, {"code": code_b}))
        assert_invalid_code(dapi.delete_account(b.token, {"code": code_a}))
    ok(dapi.delete_account(a.token, {"code": code_a}))
    ok(dapi.delete_account(b.token, {"code": code_b}))


# ---------------------------------------------------------------- 준비 실패, 처리 중 DB 오류

_UNREADY_SCRIPT = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    bearer = {"Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789"}
    calls = {
        "health": lambda: client.get("/health"),
        "preview": lambda: client.get("/me/delete/preview", headers=bearer),
        "otp": lambda: client.post("/me/delete/otp", headers=bearer),
        "delete": lambda: client.post("/me/delete", json={"code": "123456"}, headers=bearer),
        "preview_no_header": lambda: client.get("/me/delete/preview"),
        "otp_no_header": lambda: client.post("/me/delete/otp"),
        "delete_no_header": lambda: client.post("/me/delete", content=b"{"),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""


@pytest.mark.parametrize(
    "changes",
    [{"PHONE_AEAD_KEYSET": "{not json"}, {"DATABASE_URL": None}],
    ids=["broken-keyset", "no-database-url"],
)
def test_every_delete_endpoint_is_503_first_when_startup_could_not_prepare(
    migrated: str, changes: dict[str, str | None]
) -> None:
    import json
    import os
    import subprocess
    import sys

    from tests.acceptance.support import SERVER_DIR

    env = dict(os.environ)
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _UNREADY_SCRIPT],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result = json.loads(line.removeprefix("RESULT:"))
    assert result["health"]["status"] == 200
    for name, r in result.items():
        if name == "health":
            continue
        assert r["status"] == 503, (name, r)
        assert json.loads(r["text"]) == {"error": "unavailable"}, name


async def test_a_database_error_while_handling_a_delete_request_is_503_and_without_token_401(
    dapi: DeleteApi, auth_db: Any
) -> None:
    from tests.acceptance.support import tables_renamed

    me = dapi.person()
    code = dapi.delete_code(me)
    async with tables_renamed(auth_db):
        with_token = [
            dapi.preview(me.token),
            dapi.delete_otp(me.token),
            dapi.delete_account(me.token, {"code": code}),
        ]
        without = [dapi.preview(None), dapi.delete_otp(None), dapi.delete_raw(None, b"{")]
    for r in with_token:
        assert_error(r, 503, "unavailable")
    for r in without:
        assert_unauthorized(r)
    await still_there(dapi, auth_db, me)
