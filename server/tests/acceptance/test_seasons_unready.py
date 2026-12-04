"""계약: `docs/architecture/contracts/seasons.md` "실행 환경" — 준비 실패와 DB 오류.

- 시작할 때 DB 엔진이나 `PhoneCrypto`가 준비되지 않으면 `/seasons`, `/seasons/{id}`,
  `/invites/{code}`는 모두 `503 {"error": "unavailable"}`이고 이 503이 400/401/404보다 먼저다.
- 처리 중 DB 오류는 503이다. (DB를 거치기 전에 401로 끝나는 요청은 auth 계약과 같이 그대로 401.)

준비 실패는 환경 변수를 바꾼 **새 프로세스**에서 앱을 띄워 확인한다(`test_auth_app.py`와 같은 방식).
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

_CHILD_SCRIPT = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app

out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    bearer = {"Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789"}
    json_hdr = {"Content-Type": "application/json", **bearer}
    valid = {
        "title": "t",
        "questions": ["q"],
        "reveal_at": "2099-01-01T00:00:00Z",
    }
    calls = {
        "health": lambda: client.get("/health"),
        "create": lambda: client.post("/seasons", json=valid, headers=bearer),
        "list": lambda: client.get("/seasons", headers=bearer),
        "detail": lambda: client.get(
            "/seasons/00000000-0000-4000-8000-000000000000", headers=bearer
        ),
        "invite": lambda: client.get("/invites/K7MQXP2R"),
        # 400·401·404가 될 요청들: 준비 실패면 503이 먼저다
        "create_no_header": lambda: client.post("/seasons", json=valid),
        "create_basic": lambda: client.post(
            "/seasons", json=valid, headers={"Authorization": "Basic eDp5"}
        ),
        "create_broken_json": lambda: client.post("/seasons", content=b"{", headers=json_hdr),
        "create_bad_title": lambda: client.post(
            "/seasons", json={**valid, "title": ""}, headers=bearer
        ),
        "list_no_header": lambda: client.get("/seasons"),
        "detail_no_header": lambda: client.get("/seasons/not-a-uuid"),
        "detail_not_uuid": lambda: client.get("/seasons/not-a-uuid", headers=bearer),
        "invite_malformed": lambda: client.get("/invites/K7MQXP2U"),
        "invite_short": lambda: client.get("/invites/K7MQ"),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {
            "status": r.status_code,
            "text": r.text,
            "www_authenticate": r.headers.get("www-authenticate"),
        }
print("RESULT:" + json.dumps(out))
"""

ALL_CALLS = [
    "create",
    "list",
    "detail",
    "invite",
    "create_no_header",
    "create_basic",
    "create_broken_json",
    "create_bad_title",
    "list_no_header",
    "detail_no_header",
    "detail_not_uuid",
    "invite_malformed",
    "invite_short",
]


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
def test_season_and_invite_endpoints_are_503_first_when_startup_could_not_prepare(
    migrated: str, changes: dict[str, str | None]
) -> None:
    result = _run_app_with_env(changes)
    assert result["health"]["status"] == 200
    for name in ALL_CALLS:
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name


UNREACHABLE_DATABASE_URL = "postgresql+asyncpg://nobody:pw@127.0.0.1:1/nodb"  # 포트 1: 연결 거부


def test_season_and_invite_requests_that_reach_the_database_are_503_when_it_is_unreachable(
    migrated: str,
) -> None:
    result = _run_app_with_env({"DATABASE_URL": UNREACHABLE_DATABASE_URL})
    assert result["health"]["status"] == 200
    for name in ("create", "list", "detail", "invite"):
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name


def test_requests_without_a_bearer_token_stay_401_when_the_database_is_unreachable(
    migrated: str,
) -> None:
    result = _run_app_with_env({"DATABASE_URL": UNREACHABLE_DATABASE_URL})
    for name in ("create_no_header", "create_basic", "list_no_header", "detail_no_header"):
        assert result[name]["status"] == 401, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unauthorized"}, name
        assert result[name]["www_authenticate"] == "Bearer", name
