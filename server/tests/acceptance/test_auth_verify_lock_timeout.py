"""계약: `server-foundation.md` 시간 제한과 동시성 문장의 예외(#45, #39 명확화 6e19676).

- 요청 처리 중 잠금 대기 시간 초과(`lock_timeout`)는 DB 오류다: `503 {"error": "unavailable"}`이고
  그 트랜잭션은 아무것도 남기지 않는다(롤백).
- 동시성 문장의 "`503`이 아니다"는 교착·잠금 순서 때문에 `503`이 나지 않는다는 뜻이다.
  앞선 트랜잭션이 `DB_LOCK_TIMEOUT_MS`보다 오래 잠금을 쥐면 `503`이고, 동시성 문장의 예외다.

대상 경로는 계정이 있는 번호의 로그인 확인(`POST /auth/otp/verify`)이다. 확인은 번호 잠금 전에
그 번호의 계정 행(`users`)을 `FOR KEY SHARE`로 잡는다(overview "인증", #39). 그래서 앞선
트랜잭션이 그 행을 `FOR UPDATE`로 쥐고 있으면 확인은 기다린다.

앞선 잠금은 앱과 무관한 별도 연결에서 `SELECT ... FROM users WHERE id = ... FOR UPDATE`로 쥔다.
"아무것도 남기지 않는다"는 밖에서 이렇게 본다: 그 계정의 세션 행 수가 그대로이고, 같은
인증번호가 그대로 유효하다(쓰이지 않았고, 틀린 시도·연속 실패 수에도 들어가지 않았다).
"""

from __future__ import annotations

import time
import uuid
from datetime import timedelta
from typing import Any

import asyncpg  # type: ignore[import-untyped]  # 스텁 없음
import httpx
import pytest

# isort: split
from tests.acceptance.support import Auth, AuthFactory, new_phone, wrong_code
from tests.acceptance.support_db_settings import (
    DB_ENV,
    LockHolder,
    clear_db_env,
    raw_dsn,
    run_async,
    table_name,
)

UNAVAILABLE = {"error": "unavailable"}
# auth 계약: 인증번호당 틀린 시도 5번째에 그 인증번호는 무효가 된다.
WRONG_LIMIT = 5


@pytest.fixture(autouse=True)
def no_db_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_db_env(monkeypatch)


def set_db_env(monkeypatch: pytest.MonkeyPatch, **values: int) -> None:
    for field, value in values.items():
        monkeypatch.setenv(DB_ENV[field], str(value))


def lock_account_row_sql(user_id: str) -> list[str]:
    quoted = '"' + table_name("User").replace('"', '""') + '"'
    uid = str(uuid.UUID(user_id))
    return [f"SELECT 1 FROM {quoted} WHERE id = '{uid}' FOR UPDATE"]  # noqa: S608


def session_rows(database_url: str, user_id: str) -> int:
    async def go() -> int:
        conn = await asyncpg.connect(raw_dsn(database_url))
        try:
            value = await conn.fetchval(
                "SELECT count(*) FROM auth_sessions WHERE user_id = $1", uuid.UUID(user_id)
            )
            return int(value)
        finally:
            await conn.close()

    return run_async(go)


def timed(call: Any) -> tuple[httpx.Response, float]:
    started = time.monotonic()
    r = call()
    return r, time.monotonic() - started


def assert_unavailable(r: httpx.Response) -> None:
    assert r.status_code == 503, (r.status_code, r.text)
    assert r.json() == UNAVAILABLE


def existing_account_with_fresh_code(auth: Auth) -> tuple[str, str, str]:
    """계정이 있는 번호와 그 계정 id, 지금 유효한 로그인 인증번호를 돌려준다."""
    phone = new_phone()
    body = auth.login(phone)
    assert body["is_new_user"] is True, body
    auth.clock.advance(timedelta(seconds=60))  # 다시 받기 간격
    code = auth.issue(phone)
    return phone, str(body["user"]["id"]), code


@pytest.mark.parametrize("code_kind", ["right", "wrong"])
def test_login_verify_waiting_past_lock_timeout_on_account_row_is_503_and_leaves_nothing(
    migrated: str,
    monkeypatch: pytest.MonkeyPatch,
    auth_factory: AuthFactory,
    code_kind: str,
) -> None:
    set_db_env(monkeypatch, lock_timeout_ms=200, statement_timeout_ms=60000)
    auth = auth_factory()
    phone, user_id, code = existing_account_with_fresh_code(auth)
    sent = wrong_code(code) if code_kind == "wrong" else code
    sessions_before = session_rows(migrated, user_id)

    # 잠금은 30초 뒤 스스로 풀린다. 확인이 기다리기만 하면(시간 제한 없음) 그때 200/400이 된다.
    # 틀린 시도가 세어졌다면 5번째에 인증번호가 무효가 되므로 5번 보낸다.
    with LockHolder(migrated, lock_account_row_sql(user_id), release_after=30):
        for i in range(WRONG_LIMIT):
            r, elapsed = timed(lambda: auth.verify(phone, sent))
            assert_unavailable(r)
            assert elapsed < 3.0, (i, elapsed)
            assert "token" not in r.text

    # 세션이 생기지 않았다.
    assert session_rows(migrated, user_id) == sessions_before

    # 인증번호는 쓰이지 않았고 틀린 시도에도 들어가지 않았다: 같은 code가 그대로 성공한다.
    r = auth.verify(phone, code)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user"]["id"] == user_id, body
    assert body["is_new_user"] is False, body
    assert session_rows(migrated, user_id) == sessions_before + 1
    me = auth.me(body["token"])
    assert me.status_code == 200, me.text
    assert me.json()["user"]["id"] == user_id


def test_login_verify_waits_for_account_row_lock_released_within_lock_timeout(
    migrated: str, monkeypatch: pytest.MonkeyPatch, auth_factory: AuthFactory
) -> None:
    # 시간 제한 안에 풀리는 잠금은 기다린 뒤 규칙대로 성공한다(503이 아니다).
    set_db_env(monkeypatch, lock_timeout_ms=4000, statement_timeout_ms=60000)
    auth = auth_factory()
    phone, user_id, code = existing_account_with_fresh_code(auth)
    with LockHolder(migrated, lock_account_row_sql(user_id), release_after=0.4) as holder:
        r, elapsed = timed(lambda: auth.verify(phone, code))
        released = holder.released_at
    assert r.status_code == 200, r.text
    assert released is not None
    # 확인이 정말 그 계정 행에서 기다렸다(잠금이 이 경로에 걸린다).
    assert elapsed >= 0.3, elapsed
    assert r.json()["user"]["id"] == user_id
    assert r.json()["is_new_user"] is False
