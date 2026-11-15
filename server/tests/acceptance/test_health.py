"""계약: `app.main` — `GET /health`, `GET /health/db`.

DB 연결 실패는 계약에 의존성 주입 방법이 없으므로, 계약에 있는 유일한 입력인
`DATABASE_URL` 환경 변수를 닿을 수 없는 주소로 둔 **새 프로세스**에서 앱을 띄워 확인한다.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from typing import Any

from fastapi.testclient import TestClient

from tests.acceptance.support import SERVER_DIR

UNREACHABLE_DB_URL = (
    "postgresql+asyncpg://leakuser:leak-secret-pw@127.0.0.1:1/leakdbname"  # 포트 1: 연결 거부
)
LEAK_MARKERS = [
    "leakuser",
    "leak-secret-pw",
    "127.0.0.1",
    "leakdbname",
    "postgresql",
    "asyncpg",
    "refused",
    "Errno",
    "Traceback",
    "Error",
]

_CHILD_SCRIPT = """
import json
from fastapi.testclient import TestClient
# isort: split
from app.main import app

out = {}
with TestClient(app, raise_server_exceptions=False) as client:
    for path in ("/health", "/health/db"):
        r = client.get(path)
        out[path] = {"status": r.status_code, "text": r.text, "headers": dict(r.headers)}
print("RESULT:" + json.dumps(out))
"""


def _run_app_with_unreachable_db() -> dict[str, Any]:
    env = {**os.environ, "DATABASE_URL": UNREACHABLE_DB_URL}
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


def test_health_returns_ok(database_url: str) -> None:
    from app.main import app

    with TestClient(app) as client:
        r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_health_db_returns_ok_when_database_is_reachable(migrated: str) -> None:
    from app.main import app

    with TestClient(app) as client:
        r = client.get("/health/db")
    assert r.status_code == 200
    assert r.json() == {"database": "ok"}


def test_health_responds_without_database() -> None:
    result = _run_app_with_unreachable_db()
    assert result["/health"]["status"] == 200
    assert json.loads(result["/health"]["text"]) == {"status": "ok"}


def test_health_db_returns_503_unavailable_when_database_is_unreachable() -> None:
    result = _run_app_with_unreachable_db()
    assert result["/health/db"]["status"] == 503
    assert json.loads(result["/health/db"]["text"]) == {"database": "unavailable"}


def test_health_db_failure_response_leaks_no_connection_string_or_exception() -> None:
    res = _run_app_with_unreachable_db()["/health/db"]
    exposed = res["text"] + json.dumps(res["headers"])
    for marker in LEAK_MARKERS:
        assert marker not in exposed, f"응답에 {marker!r}가 노출됨: {exposed}"
