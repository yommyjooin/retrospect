"""계약(#649): `GET /auth/methods`와 시작할 때의 준비(DB 엔진, 번호 암호화).

`docs/architecture/contracts/auth.md` "`GET /auth/methods`":
- `phone`·`kakao`는 시작할 때 DB 엔진과 번호 암호화 준비가 끝났을 때만 `true`다. 그 밖은 `false`.
- 언제나 `200`. DB에 접속할 수 없어도 위 규칙대로 `200`이다.
"실행 환경": 준비 실패면 `/auth/*`(카카오 포함)는 `503`이지만 앱은 뜨고 `/health`는 `200`.

준비 실패는 환경 변수를 바꾼 **새 프로세스**에서 확인한다(`test_auth_app.py`와 같은 방식).
새 프로세스에서 앱을 두 가지로 띄운다.
- `given`: `create_app(sms_sender=<흉내>, kakao_client=<가짜>)`.
- `env`: `create_app()`. 발송기·카카오는 환경 변수에서 만든다
  (`SMS_SENDER=console`, `KAKAO_*` 세 값).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import SERVER_DIR, new_mac_keyset
from tests.acceptance.support_auth_methods import SOLAPI_VARS, valid_kakao
from tests.acceptance.support_web import ORIGIN

_CHILD = """
import importlib, json, logging
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
ConsoleSender = importlib.import_module("app.sms").ConsoleSender

console = []


async def _console_send(self, to_e164, text):
    console.append(to_e164)


ConsoleSender.send = _console_send


class Recorder:
    def __init__(self):
        self.sent = []

    async def send(self, to_e164, text):
        self.sent.append(to_e164)


class Kakao:
    def __init__(self):
        self.calls = 0

    def authorize_url(self, state):
        self.calls += 1
        return "https://kauth.fake.example/oauth/authorize?state=" + state

    async def login(self, code):
        self.calls += 1
        raise RuntimeError("no")

    async def unlink(self, access_token):
        self.calls += 1


def run(app):
    out = {}
    with TestClient(app, raise_server_exceptions=False) as client:
        variants = {
            "none": {},
            "bearer": {"Authorization": "Bearer " + "x" * 43},
            "cookie": {"Cookie": "__Host-session=" + "y" * 43},
            "web": {"Origin": "https://retro.example.com", "X-Client": "web"},
        }
        for name, headers in variants.items():
            r = client.get("/auth/methods", headers=headers)
            out["methods_" + name] = {
                "status": r.status_code,
                "text": r.text,
                "cache_control": r.headers.get("cache-control"),
            }
        r = client.post("/auth/otp/request", json={"phone": "02-1"})
        out["otp_probe"] = {"status": r.status_code, "text": r.text}
        r = client.post("/auth/kakao/start", json={"purpose": "login"})
        out["kakao_probe"] = {"status": r.status_code, "text": r.text}
        r = client.get("/health")
        out["health"] = {"status": r.status_code}
    return out


sender = Recorder()
kakao = Kakao()
result = {
    "given": run(create_app(sms_sender=sender, kakao_client=kakao)),
    "env": run(create_app()),
}
result["sent"] = len(sender.sent) + len(console)
result["kakao_calls"] = kakao.calls
print("RESULT:" + json.dumps(result))
"""


def _run(changes: dict[str, str | None]) -> dict[str, Any]:
    env = dict(os.environ)
    env.update(valid_kakao())
    env["SMS_SENDER"] = "console"
    env["WEB_ORIGINS"] = ORIGIN
    env.pop("ORIGIN_SECRET", None)
    for name in SOLAPI_VARS:
        env.pop(name, None)
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _CHILD],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    assert proc.returncode == 0, f"앱 프로세스 실패\nstdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result: dict[str, Any] = json.loads(line.removeprefix("RESULT:"))
    return result


def _assert_methods(out: dict[str, Any], expected: dict[str, bool]) -> None:
    for name in ("none", "bearer", "cookie", "web"):
        got = out["methods_" + name]
        assert got["status"] == 200, (name, got)
        body = json.loads(got["text"])
        assert body == expected, (name, body)
        assert all(type(v) is bool for v in body.values()), body
        assert "no-store" in (got["cache_control"] or ""), (name, got)


UNREADY_ENVS: dict[str, dict[str, str | None]] = {
    "broken-aead-keyset-json": {"PHONE_AEAD_KEYSET": "{not json"},
    "mac-keyset-in-aead-slot": {"PHONE_AEAD_KEYSET": new_mac_keyset()},
    "blank-mac-keyset": {"PHONE_MAC_KEYSET": "   "},
    "no-keysets": {"PHONE_AEAD_KEYSET": None, "PHONE_MAC_KEYSET": None},
    "database-url-that-cannot-make-an-engine": {"DATABASE_URL": "not-a-database-url"},
    "no-database-url": {"DATABASE_URL": None},
}


@pytest.mark.parametrize("changes", list(UNREADY_ENVS.values()), ids=list(UNREADY_ENVS))
def test_both_are_false_with_200_when_startup_could_not_prepare_db_or_crypto(
    migrated: str, changes: dict[str, str | None]
) -> None:
    result = _run(changes)
    for kind in ("given", "env"):
        out = result[kind]
        assert out["health"]["status"] == 200, kind
        _assert_methods(out, {"phone": False, "kakao": False})
        # 같은 앱의 두 엔드포인트는 준비 실패 503이다
        # (phone=false ⇔ otp 503, kakao=false ⇔ 카카오 503).
        assert out["otp_probe"]["status"] == 503, (kind, out["otp_probe"])
        assert json.loads(out["otp_probe"]["text"]) == {"error": "unavailable"}
        assert out["kakao_probe"]["status"] == 503, (kind, out["kakao_probe"])
        assert json.loads(out["kakao_probe"]["text"]) == {"error": "unavailable"}
    assert result["sent"] == 0
    assert result["kakao_calls"] == 0


UNREACHABLE_DATABASE_URL = "postgresql+asyncpg://nobody:pw@127.0.0.1:1/nodb"  # 포트 1: 연결 거부


def test_both_are_true_with_200_when_the_engine_was_made_but_the_database_is_unreachable(
    migrated: str,
) -> None:
    result = _run({"DATABASE_URL": UNREACHABLE_DATABASE_URL})
    for kind in ("given", "env"):
        out = result[kind]
        _assert_methods(out, {"phone": True, "kakao": True})
        assert out["otp_probe"]["status"] == 400, (kind, out["otp_probe"])
        assert out["kakao_probe"]["status"] == 403, (kind, out["kakao_probe"])
    assert result["sent"] == 0
    assert result["kakao_calls"] == 0


def test_both_are_true_in_a_ready_process_for_comparison(migrated: str) -> None:
    # 위 두 테스트의 반례: 같은 스크립트가 준비된 환경에서는 둘 다 true를 본다.
    result = _run({})
    for kind in ("given", "env"):
        _assert_methods(result[kind], {"phone": True, "kakao": True})
