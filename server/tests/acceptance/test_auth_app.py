"""계약: `docs/architecture/contracts/auth.md` "실행 환경".

`create_app`, `app.main.app`, lifespan, 준비 실패 시 503.
준비 실패(키셋이 틀림, DB 엔진을 만들 수 없음)는 계약의 유일한 입력인 환경 변수를 바꾼
**새 프로세스**에서 앱을 띄워 확인한다(`test_health.py`와 같은 방식).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

# isort: split
from app.sms import ConsoleSender

# isort: split
from tests.acceptance.support import (
    KST,
    SERVER_DIR,
    Auth,
    AuthFactory,
    FakeClock,
    RecordingSender,
    create_auth_app,
    e164,
    new_mac_keyset,
    new_phone,
)

SEC = timedelta(seconds=1)


def test_create_app_still_serves_health(auth: Auth) -> None:
    r = auth.client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
    r = auth.client.get("/health/db")
    assert r.status_code == 200
    assert r.json() == {"database": "ok"}


def test_create_app_without_sms_sender_uses_console_sender_when_sms_sender_is_console(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    # #47: sms_sender가 None이면 SMS_SENDER=console일 때만 ConsoleSender(예전엔 언제나).
    sent: list[tuple[str, str]] = []

    async def record(self: ConsoleSender, to_e164: str, text: str) -> None:
        sent.append((to_e164, text))

    monkeypatch.setattr(ConsoleSender, "send", record)
    monkeypatch.setenv("SMS_SENDER", "console")
    phone = new_phone()
    with TestClient(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202
    assert [to for to, _ in sent] == [e164(phone)]


def test_default_app_is_a_create_app_app_serving_health_and_auth(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    # #47: 기본 앱도 create_app()이므로 발송기는 SMS_SENDER로 정한다. console을 준다.
    sent: list[tuple[str, str]] = []

    async def record(self: ConsoleSender, to_e164: str, text: str) -> None:
        sent.append((to_e164, text))

    monkeypatch.setattr(ConsoleSender, "send", record)
    monkeypatch.setenv("SMS_SENDER", "console")
    from app.main import app

    phone = new_phone()
    with TestClient(app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202
    assert r.json() == {"expires_in": 180, "resend_after": 60}
    assert [to for to, _ in sent] == [e164(phone)]


def test_default_app_without_sms_sender_serves_health_and_refuses_otp_request_with_503(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[tuple[str, str]] = []

    async def record(self: ConsoleSender, to_e164: str, text: str) -> None:
        sent.append((to_e164, text))

    monkeypatch.setattr(ConsoleSender, "send", record)
    monkeypatch.delenv("SMS_SENDER", raising=False)
    from app.main import app

    with TestClient(app) as client:
        health = client.get("/health")
        db = client.get("/health/db")
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert db.status_code == 200
    assert db.json() == {"database": "ok"}
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    assert sent == []


def test_create_app_without_clock_uses_the_current_utc_time(auth_db: Any) -> None:
    sender = RecordingSender()
    phone = new_phone()
    with TestClient(create_auth_app(sms_sender=sender)) as client:
        before = datetime.now(UTC)
        assert client.post("/auth/otp/request", json={"phone": phone}).status_code == 202
        code = sender.codes()[-1]
        r = client.post("/auth/otp/verify", json={"phone": phone, "code": code})
        after = datetime.now(UTC)
    assert r.status_code == 200
    expires_at = datetime.fromisoformat(r.json()["expires_at"])
    # 정밀도(초 미만 절삭 여부)는 계약에 없으므로 1초 여유를 둔다.
    assert before + timedelta(days=30) - SEC <= expires_at <= after + timedelta(days=30) + SEC


def test_time_rules_follow_the_injected_clock_not_the_wall_clock(
    auth_factory: AuthFactory,
) -> None:
    past = FakeClock(datetime(2020, 1, 1, 0, 0, tzinfo=UTC))
    auth = auth_factory(app_clock=past)
    token = auth.login(new_phone())["token"]
    past.advance(timedelta(days=29))  # 벽시계로는 이미 몇 년 지난 세션
    assert auth.me(token).status_code == 200
    past.advance(timedelta(days=1))
    assert auth.me(token).status_code == 401


def test_a_clock_in_a_non_utc_timezone_gives_the_same_instants(
    auth_factory: AuthFactory,
) -> None:
    kst = FakeClock(datetime(2031, 3, 14, 10, 0, tzinfo=KST))
    auth = auth_factory(app_clock=kst)
    phone = new_phone()
    code = auth.issue(phone)
    kst.advance(179 * SEC)  # 정수 초: expires_at 정밀도는 계약에 없다
    r = auth.verify(phone, code)
    assert r.status_code == 200
    expires_at = datetime.fromisoformat(r.json()["expires_at"])
    assert expires_at.utcoffset() is not None
    assert expires_at == kst.now + timedelta(days=30)
    kst.advance(timedelta(days=30))
    assert auth.me(r.json()["token"]).status_code == 401


# ---------------------------------------------------------------- 준비 실패 → 503

_CHILD_SCRIPT = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app


class Recorder:
    def __init__(self):
        self.sent = []

    async def send(self, to_e164, text):
        self.sent.append(to_e164)


sender = Recorder()
out = {}
with TestClient(create_app(sms_sender=sender), raise_server_exceptions=False) as client:
    bearer = {"Authorization": "Bearer abcdefgh"}
    json_hdr = {"Content-Type": "application/json"}
    calls = {
        "health": lambda: client.get("/health"),
        "request": lambda: client.post("/auth/otp/request", json={"phone": "010-2345-6789"}),
        "verify": lambda: client.post(
            "/auth/otp/verify", json={"phone": "010-2345-6789", "code": "123456"}
        ),
        "me": lambda: client.get("/auth/me", headers=bearer),
        "logout": lambda: client.post("/auth/logout", headers=bearer),
        # 400·401이 될 요청들: 503이 먼저다
        "request_broken_json": lambda: client.post(
            "/auth/otp/request", content=b"{", headers=json_hdr
        ),
        "request_bad_phone": lambda: client.post("/auth/otp/request", json={"phone": "02-1"}),
        "verify_bad_phone": lambda: client.post(
            "/auth/otp/verify", json={"phone": "02-1", "code": "1"}
        ),
        "verify_bad_code": lambda: client.post(
            "/auth/otp/verify", json={"phone": "010-2345-6789", "code": "1"}
        ),
        "me_no_header": lambda: client.get("/auth/me"),
        "logout_no_header": lambda: client.post("/auth/logout"),
        "me_basic": lambda: client.get("/auth/me", headers={"Authorization": "Basic eDp5"}),
        "logout_basic": lambda: client.post(
            "/auth/logout", headers={"Authorization": "Basic eDp5"}
        ),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {
            "status": r.status_code,
            "text": r.text,
            "www_authenticate": r.headers.get("www-authenticate"),
        }
out["sent"] = len(sender.sent)
print("RESULT:" + json.dumps(out))
"""

ALL_AUTH_CALLS = [
    "request",
    "verify",
    "me",
    "logout",
    "request_broken_json",
    "request_bad_phone",
    "verify_bad_phone",
    "verify_bad_code",
    "me_no_header",
    "logout_no_header",
    "me_basic",
    "logout_basic",
]

# DB를 거치기 전에 400/401로 끝나는 요청과 그 응답 (계약 525faf2).
PRE_DB_CALLS: dict[str, tuple[int, str]] = {
    "request_broken_json": (400, "invalid_phone"),
    "request_bad_phone": (400, "invalid_phone"),
    "verify_bad_phone": (400, "invalid_phone"),
    "verify_bad_code": (400, "invalid_code"),
    "me_no_header": (401, "unauthorized"),
    "logout_no_header": (401, "unauthorized"),
    "me_basic": (401, "unauthorized"),
    "logout_basic": (401, "unauthorized"),
}


def _run_app_with_env(changes: dict[str, str | None]) -> dict[str, Any]:
    env = dict(os.environ)
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _CHILD_SCRIPT],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, f"앱 프로세스 실패\nstdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result: dict[str, Any] = json.loads(line.removeprefix("RESULT:"))
    return result


UNREADY_ENVS: dict[str, dict[str, str | None]] = {
    "broken AEAD keyset JSON": {"PHONE_AEAD_KEYSET": "{not json"},
    "MAC keyset in the AEAD slot": {"PHONE_AEAD_KEYSET": new_mac_keyset()},
    "blank MAC keyset": {"PHONE_MAC_KEYSET": "   "},
    "no keysets": {"PHONE_AEAD_KEYSET": None, "PHONE_MAC_KEYSET": None},
    "DATABASE_URL that cannot make an engine": {"DATABASE_URL": "not-a-database-url"},
    "no DATABASE_URL": {"DATABASE_URL": None},
}


@pytest.mark.parametrize("changes", list(UNREADY_ENVS.values()), ids=list(UNREADY_ENVS))
def test_auth_endpoints_return_503_unavailable_when_startup_could_not_prepare_db_or_crypto(
    migrated: str, changes: dict[str, str | None]
) -> None:
    result = _run_app_with_env(changes)
    assert result["health"]["status"] == 200
    assert json.loads(result["health"]["text"]) == {"status": "ok"}
    for name in ("request", "verify", "me", "logout"):
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name


@pytest.mark.parametrize("changes", list(UNREADY_ENVS.values()), ids=list(UNREADY_ENVS))
def test_503_comes_before_request_validation_and_authentication_when_not_ready(
    migrated: str, changes: dict[str, str | None]
) -> None:
    result = _run_app_with_env(changes)
    for name in ALL_AUTH_CALLS:
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name
    assert result["sent"] == 0


UNREACHABLE_DATABASE_URL = "postgresql+asyncpg://nobody:pw@127.0.0.1:1/nodb"  # 포트 1: 연결 거부


def test_auth_endpoints_return_503_and_send_no_sms_when_the_database_is_unreachable(
    migrated: str,
) -> None:
    result = _run_app_with_env({"DATABASE_URL": UNREACHABLE_DATABASE_URL})
    assert result["health"]["status"] == 200
    # DB를 거치는 정상 형식 요청. DB 전에 400/401로 끝나는 요청은 아래 테스트가 본다.
    for name in ("request", "verify", "me", "logout"):
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name
    assert result["sent"] == 0, "DB에 닿지 못한 요청은 문자를 보내지 않는다"


def test_requests_ending_in_400_or_401_before_the_database_keep_their_status_when_unreachable(
    migrated: str,
) -> None:
    result = _run_app_with_env({"DATABASE_URL": UNREACHABLE_DATABASE_URL})
    for name, (status, error) in PRE_DB_CALLS.items():
        assert result[name]["status"] == status, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": error}, name
        if status == 401:
            assert result[name]["www_authenticate"] == "Bearer", name
    assert result["sent"] == 0


@asynccontextmanager
async def public_tables_renamed(engine: Any) -> AsyncIterator[None]:
    """`public`의 모든 테이블(alembic_version 제외) 이름을 잠시 바꿔, 요청 중 DB 오류를 일으킨다."""
    from sqlalchemy import text

    preparer = engine.sync_engine.dialect.identifier_preparer
    async with engine.begin() as conn:
        names = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables "
                        "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                    )
                )
            ).scalars()
        )
        for n in names:
            await conn.execute(
                text(f"ALTER TABLE {preparer.quote(n)} RENAME TO {preparer.quote(n + '__off')}")
            )
    try:
        yield
    finally:
        async with engine.begin() as conn:
            for n in names:
                await conn.execute(
                    text(f"ALTER TABLE {preparer.quote(n + '__off')} RENAME TO {preparer.quote(n)}")
                )


async def test_a_database_error_during_a_request_is_503_unavailable_and_sends_no_sms(
    auth: Auth, auth_db: Any, sender: RecordingSender, clock: FakeClock
) -> None:
    phone = new_phone()
    code = auth.issue(phone)
    token = auth.login(new_phone())["token"]
    clock.advance(60 * SEC)
    sent_before = len(sender.sent)
    async with public_tables_renamed(auth_db):
        responses = {
            "request (new number)": auth.request(new_phone()),
            "request (known number)": auth.request(phone),
            "verify": auth.verify(phone, code),
            "me": auth.me(token),
            "logout": auth.logout(token),
        }
    for name, r in responses.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
    assert len(sender.sent) == sent_before


def test_expires_at_is_exact_or_floored_to_the_second_and_expiry_uses_the_exact_instant(
    auth_factory: AuthFactory,
) -> None:
    clock = FakeClock(datetime(2031, 3, 14, 1, 0, 0, 123456, tzinfo=UTC))
    auth = auth_factory(app_clock=clock)
    body = auth.login(new_phone())
    exact = clock.now + timedelta(days=30)
    shown = datetime.fromisoformat(body["expires_at"])
    assert shown.utcoffset() is not None
    assert shown in (exact, exact.replace(microsecond=0)), (shown, exact)
    if shown.microsecond:
        assert shown == exact
    clock.set(exact - timedelta(microseconds=1))
    assert auth.me(body["token"]).status_code == 200
    clock.set(exact)
    assert auth.me(body["token"]).status_code == 401


async def test_requests_ending_in_400_or_401_before_the_database_keep_their_status_on_db_error(
    auth: Auth, auth_db: Any, sender: RecordingSender
) -> None:
    async with public_tables_renamed(auth_db):
        responses = {
            "request broken json": auth.post_raw("/auth/otp/request", b"{"),
            "request bad phone": auth.request("02-123-4567"),
            "verify broken json": auth.post_raw("/auth/otp/verify", b"[]"),
            "verify bad phone": auth.verify("02-123-4567", "1"),
            "verify bad code": auth.verify(new_phone(), "12345"),
            "me no header": auth.me(),
            "me basic": auth.me(authorization="Basic eDp5"),
            "logout no header": auth.logout(),
            "logout basic": auth.logout(authorization="Basic eDp5"),
        }
    expected = {
        "request broken json": (400, "invalid_phone"),
        "request bad phone": (400, "invalid_phone"),
        "verify broken json": (400, "invalid_phone"),
        "verify bad phone": (400, "invalid_phone"),
        "verify bad code": (400, "invalid_code"),
    }
    for name, r in responses.items():
        status, error = expected.get(name, (401, "unauthorized"))
        assert r.status_code == status, (name, r.text)
        assert r.json() == {"error": error}, name
        if status == 401:
            assert r.headers.get("www-authenticate") == "Bearer", name
    assert sender.sent == []


# ---------------------------------------------------------------- naive clock


class NaiveClock:
    """시간대가 없는(naive) 시각을 돌려주는 잘못된 시계."""

    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


@pytest.mark.parametrize("call", ["request", "verify", "me", "logout"])
def test_a_clock_returning_a_naive_datetime_makes_the_request_503_unavailable(
    auth: Auth, auth_factory: AuthFactory, call: str
) -> None:
    # 시간 규칙에 닿는 정상 형식 요청만 본다. 토큰은 정상 시계 앱에서 발급한다.
    phone = new_phone()
    code = auth.issue(phone)
    token = auth.login(new_phone())["token"]
    naive = auth_factory(app_clock=NaiveClock())
    if call == "request":
        r = naive.request(new_phone())
    elif call == "verify":
        r = naive.verify(phone, code)
    elif call == "me":
        r = naive.me(token)
    else:
        r = naive.logout(token)
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}


def test_with_a_naive_clock_requests_ending_in_400_or_401_keep_their_status(
    auth_factory: AuthFactory,
) -> None:
    naive = auth_factory(app_clock=NaiveClock())
    responses = {
        "request broken json": naive.post_raw("/auth/otp/request", b"{"),
        "request bad phone": naive.request("02-123-4567"),
        "verify broken json": naive.post_raw("/auth/otp/verify", b"[]"),
        "verify bad phone": naive.verify("02-123-4567", "1"),
        "verify bad code": naive.verify(new_phone(), "12345"),
        "me no header": naive.me(),
        "me basic": naive.me(authorization="Basic eDp5"),
        "logout no header": naive.logout(),
        "logout basic": naive.logout(authorization="Basic eDp5"),
    }
    expected = {
        "request broken json": (400, "invalid_phone"),
        "request bad phone": (400, "invalid_phone"),
        "verify broken json": (400, "invalid_phone"),
        "verify bad phone": (400, "invalid_phone"),
        "verify bad code": (400, "invalid_code"),
    }
    for name, r in responses.items():
        status, error = expected.get(name, (401, "unauthorized"))
        assert r.status_code == status, (name, r.text)
        assert r.json() == {"error": error}, name
        if status == 401:
            assert r.headers.get("www-authenticate") == "Bearer", name
