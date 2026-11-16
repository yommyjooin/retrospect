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


def test_create_app_without_sms_sender_sends_through_console_sender(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[tuple[str, str]] = []

    async def record(self: ConsoleSender, to_e164: str, text: str) -> None:
        sent.append((to_e164, text))

    monkeypatch.setattr(ConsoleSender, "send", record)
    phone = new_phone()
    with TestClient(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202
    assert [to for to, _ in sent] == [e164(phone)]


def test_default_app_is_a_create_app_app_serving_health_and_auth(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[tuple[str, str]] = []

    async def record(self: ConsoleSender, to_e164: str, text: str) -> None:
        sent.append((to_e164, text))

    monkeypatch.setattr(ConsoleSender, "send", record)
    from app.main import app

    phone = new_phone()
    with TestClient(app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        r = client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202
    assert r.json() == {"expires_in": 180, "resend_after": 60}
    assert [to for to, _ in sent] == [e164(phone)]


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
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    calls = {
        "health": lambda: client.get("/health"),
        "request": lambda: client.post("/auth/otp/request", json={"phone": "010-2345-6789"}),
        "verify": lambda: client.post(
            "/auth/otp/verify", json={"phone": "010-2345-6789", "code": "123456"}
        ),
        "me": lambda: client.get("/auth/me", headers={"Authorization": "Bearer abcdefgh"}),
        "logout": lambda: client.post("/auth/logout", headers={"Authorization": "Bearer abcdefgh"}),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""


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
