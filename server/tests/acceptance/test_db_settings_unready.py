"""계약: `app.main` (#45) — `DatabaseSettings()`가 실패한 앱.

`DatabaseSettings()`가 실패하면(정수 아님, 범위 밖) 엔진이 없는 것과 같다:
`/health/db`는 `503`, DB를 쓰는 엔드포인트는 모두 `503 unavailable`이고 `/health`는 200.
이때 `WARNING` 한 줄을 남기고 값의 내용은 남기지 않는다.

환경 변수를 바꾼 **새 프로세스**에서 앱을 띄워 확인한다(`test_seasons_unready.py`와 같은 방식).
로그는 모든 로거의 레코드를 `logging.Logger.handle`에서 가로채 모은다(전파 설정과 무관).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import SERVER_DIR
from tests.acceptance.support_db_settings import DB_ENV, RANGES

_CHILD_SCRIPT = """
import importlib, json, logging, sys, traceback

records = []
_orig_handle = logging.Logger.handle

def _handle(self, record):
    try:
        text = logging.Formatter("%(levelname)s %(name)s %(message)s").format(record)
    except Exception:
        text = repr(record.__dict__)
    records.append({"levelno": record.levelno, "text": text})
    return _orig_handle(self, record)

logging.Logger.handle = _handle
logging.basicConfig(level=logging.DEBUG, stream=sys.stderr)

from fastapi.testclient import TestClient

class Sender:
    def __init__(self):
        self.sent = []
    async def send(self, to_e164, text):
        self.sent.append(to_e164)

create_app = importlib.import_module("app.main").create_app
sender = Sender()
out = {"calls": {}}
with TestClient(create_app(sms_sender=sender), raise_server_exceptions=False) as client:
    out["startup_warnings"] = sum(1 for r in records if r["levelno"] >= logging.WARNING)
    bearer = {"Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789"}
    q = "00000000-0000-4000-8000-000000000000"
    calls = {
        "health": lambda: client.get("/health"),
        "health_db": lambda: client.get("/health/db"),
    }
    if sys.argv[1] == "all":
        calls.update({
            "otp_request": lambda: client.post(
                "/auth/otp/request", json={"phone": "010-1234-5678"}
            ),
            "otp_verify": lambda: client.post(
                "/auth/otp/verify", json={"phone": "010-1234-5678", "code": "123456"}
            ),
            "me": lambda: client.get("/auth/me", headers=bearer),
            "logout": lambda: client.post("/auth/logout", headers=bearer),
            "season_create": lambda: client.post(
                "/seasons",
                json={"title": "t", "questions": ["q"], "reveal_at": "2099-01-01T00:00:00Z"},
                headers=bearer,
            ),
            "season_create_no_header": lambda: client.post("/seasons", json={}),
            "season_list": lambda: client.get("/seasons", headers=bearer),
            "season_detail": lambda: client.get(f"/seasons/{q}", headers=bearer),
            "invite": lambda: client.get("/invites/K7MQXP2R"),
            "summary": lambda: client.get("/invites/K7MQXP2R/summary", headers=bearer),
            "answer_create": lambda: client.post(
                "/invites/K7MQXP2R/answers", json={"question_id": q, "body": "b"}, headers=bearer
            ),
            "answer_edit": lambda: client.patch(
                f"/answers/{q}", json={"body": "b"}, headers=bearer
            ),
            "answer_delete": lambda: client.delete(f"/answers/{q}", headers=bearer),
            "nickname_get": lambda: client.get("/me/nickname", headers=bearer),
            "nickname_put": lambda: client.put(
                "/me/nickname", json={"nickname": "n"}, headers=bearer
            ),
            "delete_preview": lambda: client.get("/me/delete/preview", headers=bearer),
            "delete_otp": lambda: client.post("/me/delete/otp", headers=bearer),
            "delete": lambda: client.post("/me/delete", json={"code": "123456"}, headers=bearer),
        })
    for name, call in calls.items():
        r = call()
        out["calls"][name] = {"status": r.status_code, "text": r.text}
out["sent"] = len(sender.sent)
out["log"] = [r["text"] for r in records]
print("RESULT:" + json.dumps(out))
"""

DB_ENDPOINTS = [
    "otp_request",
    "otp_verify",
    "me",
    "logout",
    "season_create",
    "season_create_no_header",
    "season_list",
    "season_detail",
    "invite",
    "summary",
    "answer_create",
    "answer_edit",
    "answer_delete",
    "nickname_get",
    "nickname_put",
    "delete_preview",
    "delete_otp",
    "delete",
]


def _clean_env() -> dict[str, str]:
    names = {n.upper() for n in DB_ENV.values()}
    return {k: v for k, v in os.environ.items() if k.upper() not in names}


def run_app(changes: dict[str, str], *, calls: str = "all") -> tuple[dict[str, Any], str]:
    env = {**_clean_env(), **changes}
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _CHILD_SCRIPT, calls],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert proc.returncode == 0, f"앱 프로세스 실패\nstdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result: dict[str, Any] = json.loads(line.removeprefix("RESULT:"))
    return result, proc.stdout + "\n" + proc.stderr


def _bad_cases() -> dict[str, dict[str, str]]:
    cases: dict[str, dict[str, str]] = {}
    for field, (lo, hi) in RANGES.items():
        name = DB_ENV[field]
        cases[f"{field}-below-min"] = {name: str(lo - 1)}
        cases[f"{field}-above-max"] = {name: str(hi + 1)}
        cases[f"{field}-not-integer"] = {name: "abc"}
    cases["lowercase-name-out-of-range"] = {"db_pool_size": "0"}
    cases["two-fields-bad"] = {DB_ENV["pool_size"]: "0", DB_ENV["lock_timeout_ms"]: "x"}
    # 계약(7bec7ff): 정수 형식은 앞뒤 ASCII 공백류를 지운 뒤 ASCII 숫자만.
    cases["plus-sign"] = {DB_ENV["pool_size"]: "+5"}
    cases["underscore"] = {DB_ENV["pool_timeout_ms"]: "1_000"}
    cases["point-zero"] = {DB_ENV["lock_timeout_ms"]: "3000.0"}
    cases["exponent"] = {DB_ENV["statement_timeout_ms"]: "1e4"}
    cases["fullwidth-digit"] = {DB_ENV["pool_size"]: "\uff17"}
    cases["nbsp-padded"] = {DB_ENV["max_overflow"]: "\u00a03"}
    return cases


BAD_CASES = _bad_cases()


@pytest.mark.parametrize("changes", list(BAD_CASES.values()), ids=list(BAD_CASES))
def test_invalid_database_settings_make_db_endpoints_503_and_keep_health_200(
    migrated: str, changes: dict[str, str]
) -> None:
    result, _ = run_app(changes)
    calls = result["calls"]
    assert calls["health"]["status"] == 200
    assert json.loads(calls["health"]["text"]) == {"status": "ok"}
    assert calls["health_db"]["status"] == 503, calls["health_db"]
    assert json.loads(calls["health_db"]["text"]) == {"database": "unavailable"}
    for name in DB_ENDPOINTS:
        assert calls[name]["status"] == 503, (name, calls[name])
        assert json.loads(calls[name]["text"]) == {"error": "unavailable"}, name
    assert result["sent"] == 0


def test_valid_database_settings_keep_health_db_200_in_a_fresh_process(migrated: str) -> None:
    # 위 테스트의 대조군: 같은 방식으로 띄운 앱이 범위 안 값이면 DB가 준비된다.
    changes = {DB_ENV[f]: str(lo) for f, (lo, _) in RANGES.items()}
    result, _ = run_app(changes, calls="health")
    assert result["calls"]["health_db"]["status"] == 200
    assert json.loads(result["calls"]["health_db"]["text"]) == {"database": "ok"}


@pytest.fixture(scope="module")
def baseline_startup_warnings(migrated: str) -> int:
    """정상 설정으로 띄운 앱이 시작할 때 남기는 WARNING 이상 레코드 수."""
    result, _ = run_app({}, calls="health")
    assert result["calls"]["health_db"]["status"] == 200, result
    count: int = result["startup_warnings"]
    return count


# 로그에서 찾기 쉬운 값. 범위 밖 정수, 음수, 정수 아닌 글자.
DISTINCT_VALUES = {
    "out-of-range": "7382915",
    "negative": "-7382915",
    "not-integer": "zq7382915xv",
}


@pytest.mark.parametrize("value", list(DISTINCT_VALUES.values()), ids=list(DISTINCT_VALUES))
@pytest.mark.parametrize("field", list(DB_ENV))
def test_invalid_database_settings_log_one_warning_without_the_value(
    baseline_startup_warnings: int, field: str, value: str
) -> None:
    result, output = run_app({DB_ENV[field]: value}, calls="health")
    # 시작할 때 남는 WARNING 이상 레코드가 정상 시작보다 정확히 하나 많다.
    assert result["startup_warnings"] == baseline_startup_warnings + 1, result["log"]
    logged = "\n".join(result["log"]) + "\n" + output
    assert "7382915" not in logged, logged


# 계약(7bec7ff): 틀린 값이 몇 개든 WARNING은 한 줄이다.
MULTI_BAD = {
    "two-out-of-range": {DB_ENV["pool_size"]: "7382915", DB_ENV["max_overflow"]: "7382916"},
    "range-and-not-integer": {
        DB_ENV["pool_timeout_ms"]: "-7382915",
        DB_ENV["lock_timeout_ms"]: "zq7382915xv",
    },
    "all-five": {
        DB_ENV["pool_size"]: "7382915",
        DB_ENV["max_overflow"]: "+7382915",
        DB_ENV["pool_timeout_ms"]: "7382915.0",
        DB_ENV["lock_timeout_ms"]: "7_382_915",
        DB_ENV["statement_timeout_ms"]: "zq7382915xv",
    },
}


@pytest.mark.parametrize("changes", list(MULTI_BAD.values()), ids=list(MULTI_BAD))
def test_several_invalid_database_settings_still_log_exactly_one_warning_without_values(
    baseline_startup_warnings: int, changes: dict[str, str]
) -> None:
    result, output = run_app(changes, calls="health")
    assert result["calls"]["health_db"]["status"] == 503
    assert result["startup_warnings"] == baseline_startup_warnings + 1, result["log"]
    logged = "\n".join(result["log"]) + "\n" + output
    assert "7382915" not in logged, logged
    assert "7_382_915" not in logged, logged
