"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "`python -m app.jobs.reveal`".

- `DATABASE_URL`로 엔진을 만들고 시스템 시각으로 `run_reveal`을 한 번 돌린다.
- 성공: 종료 코드 `0`, 표준 출력의 마지막 줄이 JSON `{"job": "reveal", "seasons_fixed": int,
  "roster_rows": int}`. 그 앞에 `app.logs`의 JSON 한 줄 로그가 있을 수 있다. 어느 줄에도 금지
  값이 없다.
- `DATABASE_URL`이 없거나, DB에 닿지 못하거나, `run_reveal`이 예외를 올리면 종료 코드 `1`.
  출력·로그에 접속 문자열(비밀번호 포함)이 없다.
- 출력·로그 어디에도 계정 id, 번호, 닉네임, 답 본문, 시즌 id가 없다(개수만).

하위 프로세스로 실행한다(`sys.executable -m app.jobs.reveal`, 작업 폴더 `server/`).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.engine import make_url

# isort: split
from tests.acceptance.support import SERVER_DIR, phone_leak_forms
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_reveal import (
    failing_season,
    fixed_at,
    roster,
    seed_answer,
    seed_season,
    seed_user,
)

DAY = timedelta(days=1)


def run_cli(env_overrides: dict[str, str | None]) -> subprocess.CompletedProcess[str]:
    env = dict(os.environ)
    env["SMS_SENDER"] = "console"  # 작업이 문자를 보내려 하면 출력에 드러난다
    for k, v in env_overrides.items():
        if v is None:
            env.pop(k, None)
        else:
            env[k] = v
    return subprocess.run(
        [sys.executable, "-m", "app.jobs.reveal"],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


def result_line(result: subprocess.CompletedProcess[str]) -> dict[str, Any]:
    """표준 출력의 마지막 줄(결과 JSON). 그 앞 줄은 모두 `app.logs`의 JSON 한 줄 로그다."""
    lines = result.stdout.splitlines()
    assert lines, (result.stdout, result.stderr)
    for line in lines[:-1]:
        log = json.loads(line)
        assert isinstance(log, dict), line
        assert log.get("job") != "reveal" or "seasons_fixed" not in log, "결과 줄은 마지막 하나"
    payload = json.loads(lines[-1])
    assert isinstance(payload, dict), lines[-1]
    return payload


def _leaks(result: subprocess.CompletedProcess[str], secrets: dict[str, str]) -> list[str]:
    out = result.stdout + result.stderr
    return [name for name, value in secrets.items() if value and value in out]


async def _seed(dapi: DeleteApi, engine: Any) -> tuple[dict[str, str], list[uuid.UUID], int]:
    """시스템 시각으로 이미 지난 시즌 둘과 아직인 시즌 하나. 비밀로 볼 값들을 돌려준다."""
    tag = uuid.uuid4().hex[:6]
    person = dapi.person(f"줄닉{tag}")
    uid = uuid.UUID(person.user_id)
    other = await seed_user(engine, nickname=f"줄남{tag}")
    real_now = datetime.now(UTC)
    past = [
        await seed_season(engine, reveal_at=real_now - (i + 1) * DAY, owner=other) for i in range(2)
    ]
    future = await seed_season(engine, reveal_at=datetime(2100, 1, 1, tzinfo=UTC), owner=other)
    secrets: dict[str, str] = {
        "계정 id": str(uid),
        "다른 계정 id": str(other),
        "닉네임": person.nickname or "",
        "다른 닉네임": f"줄남{tag}",
    }
    for i, form in enumerate(phone_leak_forms(person.phone)):
        secrets[f"번호 {i}"] = form
    for i, s in enumerate([*past, future]):
        secrets[f"시즌 id {i}"] = str(s.id)
        secrets[f"시즌 id hex {i}"] = s.id.hex
        body = f"줄본문{i}{tag}"
        secrets[f"본문 {i}"] = body
        await seed_answer(engine, s.q_before, uid, s.reveal_at - DAY, body=body)
    return secrets, [s.id for s in past], 2


async def test_cli_fixes_due_seasons_and_prints_the_result_json_as_the_last_line(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    secrets, past, rows = await _seed(dapi, auth_db)
    started = datetime.now(UTC)
    result = run_cli({"DATABASE_URL": migrated})
    ended = datetime.now(UTC)
    assert result.returncode == 0, result.stderr
    payload = result_line(result)
    assert payload == {"job": "reveal", "seasons_fixed": 2, "roster_rows": rows}
    assert all(type(payload[k]) is int for k in ("seasons_fixed", "roster_rows"))
    fixed = await fixed_at(auth_db)
    assert {sid for sid, at in fixed.items() if at is not None} == set(past)
    for sid in past:
        at = fixed[sid]
        assert at is not None and started <= at <= ended, "시스템 시각으로 돈다"
    assert len(await roster(auth_db)) == rows
    assert _leaks(result, secrets) == []


async def test_cli_second_run_prints_zero_counts(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    secrets, _, _ = await _seed(dapi, auth_db)
    assert run_cli({"DATABASE_URL": migrated}).returncode == 0
    result = run_cli({"DATABASE_URL": migrated})
    assert result.returncode == 0, result.stderr
    assert result_line(result) == {"job": "reveal", "seasons_fixed": 0, "roster_rows": 0}
    assert _leaks(result, secrets) == []


def _assert_cli_exists(result: subprocess.CompletedProcess[str]) -> None:
    """종료 코드 1이 진입점이 없어서가 아니라 진입점이 낸 것인지."""
    assert "No module named" not in result.stderr, result.stderr


def test_cli_without_database_url_exits_1() -> None:
    result = run_cli({"DATABASE_URL": None})
    assert result.returncode == 1, (result.stdout, result.stderr)
    _assert_cli_exists(result)
    assert '"seasons_fixed"' not in result.stdout


def test_cli_exits_1_when_the_database_is_unreachable_without_printing_the_url() -> None:
    password = "Pw-" + uuid.uuid4().hex
    url = f"postgresql+asyncpg://reveal_job_user:{password}@127.0.0.1:1/reveal_nowhere"
    result = run_cli({"DATABASE_URL": url})
    assert result.returncode == 1, (result.stdout, result.stderr)
    _assert_cli_exists(result)
    out = result.stdout + result.stderr
    assert password not in out
    assert url not in out
    assert make_url(url).render_as_string(hide_password=False) not in out


async def test_cli_exits_1_when_run_reveal_raises_and_prints_no_ids(
    dapi: DeleteApi, auth_db: Any, migrated: str
) -> None:
    secrets, past, _ = await _seed(dapi, auth_db)
    async with failing_season(auth_db, past[0]):
        result = run_cli({"DATABASE_URL": migrated})
    assert result.returncode == 1, (result.stdout, result.stderr)
    _assert_cli_exists(result)
    assert (await fixed_at(auth_db))[past[0]] is None
    assert _leaks(result, secrets) == []
    url = make_url(migrated)
    assert migrated not in result.stdout + result.stderr
    if url.password:
        assert str(url.password) not in result.stdout + result.stderr
