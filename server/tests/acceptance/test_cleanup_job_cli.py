"""계약: `docs/architecture/contracts/cleanup-job.md` (#284) "`python -m app.jobs.cleanup`"·"기록".

- `DATABASE_URL`로 엔진을 만들고 시스템 시각으로 `run_cleanup`을 한 번 돌린다.
- 성공: 종료 코드 `0`, 표준 출력의 마지막 줄이 JSON
  `{"job": "cleanup", "sessions_deleted": int, "otps_deleted": int}`(키는 정확히 이 셋).
  그 앞에는 `app.logs`의 JSON 한 줄 로그만 있을 수 있다.
- `DATABASE_URL`이 없거나, DB에 닿지 못하거나, `run_cleanup`이 예외를 올리면 종료 코드 `1`.
  `app.logs` 형식의 `ERROR` 한 줄을 남긴다. 결과 JSON 줄은 없다. 접속 문자열(비밀번호 포함)과
  예외 메시지는 남기지 않는다.
- 출력·로그 어디에도 계정 id, `phone_hash`, `token_hash`, `code_tag`, 세션 id, 접속 문자열이 없다.

하위 프로세스로 실행한다(`sys.executable -m app.jobs.cleanup`, 작업 폴더 `server/`).
"""

from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import make_url

# isort: split
from tests.acceptance.support import SERVER_DIR
from tests.acceptance.support_cleanup import (
    DAY,
    delete_probe,
    otp_rows,
    seed_otp,
    seed_session,
    session_rows,
)
from tests.acceptance.support_reveal import seed_user

MINUTE = timedelta(minutes=1)
RESULT_KEYS = {"job", "sessions_deleted", "otps_deleted"}


def run_cli(env_overrides: dict[str, str | None]) -> subprocess.CompletedProcess[str]:
    env = dict(os.environ)
    env["SMS_SENDER"] = "console"  # 작업이 문자를 보내려 하면 출력에 드러난다
    for k, v in env_overrides.items():
        if v is None:
            env.pop(k, None)
        else:
            env[k] = v
    return subprocess.run(
        [sys.executable, "-m", "app.jobs.cleanup"],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


def _json_lines(stdout: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for line in stdout.splitlines():
        value = json.loads(line)
        assert isinstance(value, dict), line
        out.append(value)
    return out


def result_line(result: subprocess.CompletedProcess[str]) -> dict[str, Any]:
    """표준 출력의 마지막 줄(결과 JSON). 그 앞 줄은 모두 `app.logs`의 JSON 한 줄 로그다."""
    lines = _json_lines(result.stdout)
    assert lines, (result.stdout, result.stderr)
    for log in lines[:-1]:
        assert "severity" in log and "message" in log, log
        assert "sessions_deleted" not in log, "결과 줄은 마지막 하나"
    return lines[-1]


def _assert_failure(result: subprocess.CompletedProcess[str]) -> None:
    """종료 코드 1, 진입점이 낸 실패, `ERROR` 한 줄, 결과 줄 없음."""
    assert result.returncode == 1, (result.stdout, result.stderr)
    assert "No module named" not in result.stderr, result.stderr
    assert '"sessions_deleted"' not in result.stdout
    assert '"otps_deleted"' not in result.stdout
    errors = [log for log in _json_lines(result.stdout) if log.get("severity") == "ERROR"]
    assert len(errors) == 1, (result.stdout, result.stderr)
    assert isinstance(errors[0].get("message"), str)


def _leaks(result: subprocess.CompletedProcess[str], secrets: dict[str, str]) -> list[str]:
    out = result.stdout + result.stderr
    return [name for name, value in secrets.items() if value and value in out]


async def _seed(engine: Any) -> dict[str, str]:
    """시스템 시각 기준으로 지울 세션 둘·인증번호 둘과 남을 행. 비밀로 볼 값들을 돌려준다."""
    real_now = datetime.now(UTC)
    user = await seed_user(engine)
    other = await seed_user(engine)
    tag = uuid.uuid4().hex
    await seed_session(engine, user, real_now - DAY - 10 * MINUTE)
    await seed_session(engine, other, real_now - 30 * DAY)
    await seed_session(engine, user, real_now - DAY + 30 * MINUTE)  # 만료됐지만 1일이 안 됨
    await seed_session(engine, other, real_now + 29 * DAY)
    await seed_otp(engine, real_now - 2 * DAY - 10 * MINUTE, phone_hash=f"ph-del-a-{tag}")
    await seed_otp(
        engine, real_now - 9 * DAY, phone_hash=f"ph-del-b-{tag}", purpose="account_delete"
    )
    await seed_otp(engine, real_now - 2 * DAY + 30 * MINUTE, phone_hash=f"ph-keep-{tag}")
    secrets: dict[str, str] = {"계정 id": str(user), "다른 계정 id": str(other)}
    secrets["계정 id hex"] = user.hex
    secrets["다른 계정 id hex"] = other.hex
    async with engine.connect() as conn:
        for i, (sid, token_hash) in enumerate(
            await conn.execute(text("SELECT id, token_hash FROM auth_sessions"))
        ):
            raw = bytes(token_hash)
            secrets[f"세션 id {i}"] = str(sid)
            secrets[f"세션 id hex {i}"] = sid.hex
            secrets[f"token_hash hex {i}"] = raw.hex()
            secrets[f"token_hash b64 {i}"] = base64.b64encode(raw).decode()
        for i, (phone_hash, code_tag) in enumerate(
            await conn.execute(text("SELECT phone_hash, code_tag FROM otps"))
        ):
            raw = bytes(code_tag)
            secrets[f"phone_hash {i}"] = phone_hash
            secrets[f"code_tag hex {i}"] = raw.hex()
            secrets[f"code_tag b64 {i}"] = base64.b64encode(raw).decode()
    return secrets


async def test_cli_deletes_due_rows_and_prints_the_result_json_as_the_last_line(
    auth_db: Any, migrated: str
) -> None:
    secrets = await _seed(auth_db)
    result = run_cli({"DATABASE_URL": migrated})
    assert result.returncode == 0, result.stderr
    payload = result_line(result)
    assert set(payload) == RESULT_KEYS
    assert payload == {"job": "cleanup", "sessions_deleted": 2, "otps_deleted": 2}
    assert type(payload["sessions_deleted"]) is int
    assert type(payload["otps_deleted"]) is int
    assert len(await session_rows(auth_db)) == 2
    assert len(await otp_rows(auth_db)) == 1
    assert _leaks(result, secrets) == []


async def test_cli_second_run_prints_zero_counts(auth_db: Any, migrated: str) -> None:
    secrets = await _seed(auth_db)
    assert run_cli({"DATABASE_URL": migrated}).returncode == 0
    result = run_cli({"DATABASE_URL": migrated})
    assert result.returncode == 0, result.stderr
    assert result_line(result) == {"job": "cleanup", "sessions_deleted": 0, "otps_deleted": 0}
    assert _leaks(result, secrets) == []


async def test_cli_on_an_empty_database_prints_zero_counts(auth_db: Any, migrated: str) -> None:
    result = run_cli({"DATABASE_URL": migrated})
    assert result.returncode == 0, result.stderr
    assert result_line(result) == {"job": "cleanup", "sessions_deleted": 0, "otps_deleted": 0}


def test_cli_without_database_url_exits_1_with_one_error_line() -> None:
    result = run_cli({"DATABASE_URL": None})
    _assert_failure(result)


def test_cli_exits_1_when_the_database_is_unreachable_without_printing_the_url() -> None:
    password = "Pw-" + uuid.uuid4().hex
    url = f"postgresql+asyncpg://cleanup_job_user:{password}@127.0.0.1:1/cleanup_nowhere"
    result = run_cli({"DATABASE_URL": url})
    _assert_failure(result)
    out = result.stdout + result.stderr
    assert password not in out
    assert url not in out
    assert make_url(url).render_as_string(hide_password=False) not in out
    assert "cleanup_job_user" not in out
    assert "cleanup_nowhere" not in out


async def test_cli_exits_1_when_run_cleanup_raises_and_prints_no_ids_or_hashes(
    auth_db: Any, migrated: str
) -> None:
    secrets = await _seed(auth_db)
    rows = await session_rows(auth_db)
    real_now = datetime.now(UTC)
    async with auth_db.connect() as conn:
        due = [
            r[0]
            for r in await conn.execute(
                text("SELECT id FROM auth_sessions WHERE expires_at <= :c"),
                {"c": real_now - DAY},
            )
        ]
    assert len(due) == 2
    async with delete_probe(auth_db, fail_table="auth_sessions", fail_id=due[0]):
        result = run_cli({"DATABASE_URL": migrated})
    _assert_failure(result)
    assert due[0] in await session_rows(auth_db)
    assert rows[due[0]] == (await session_rows(auth_db))[due[0]]
    assert _leaks(result, secrets) == []
    # 예외 메시지(트리거가 올린 글)도 남기지 않는다.
    assert "cleanup test failure" not in result.stdout + result.stderr
    url = make_url(migrated)
    assert migrated not in result.stdout + result.stderr
    if url.password:
        assert str(url.password) not in result.stdout + result.stderr
