"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "절대 일어나면 안 되는 것".

- 작업이 실행한 SQL 문장 어디에도 `answers.body` 열이 나오지 않고, 모든 SELECT를 같은 파라미터로
  다시 실행했을 때 결과 행 어디에도 답 본문과 그 파생값(길이, 해시, 일부분)이 없다.
- 작업이 문자를 보내지 않는다(12-04 Q6-2).
- 작업이 시즌·질문·답·계정 행을 바꾸거나 지우지 않는다(`seasons.roster_fixed_at` 말고).
"""

from __future__ import annotations

import hashlib
import re
import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support_answers import (
    Captured,
    capture_app_sql,
    is_select,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_errors import ConsoleSends
from tests.acceptance.support_reveal import (
    JOB_T0,
    all_rows_but_roster,
    reveal_module,
    roster,
    seed_answer,
    seed_season,
    seed_user,
)

NOW = JOB_T0
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)
# 본문 길이는 작업 데이터에 다른 뜻으로 나올 수 없는 큰 값으로 고른다.
BODY_LENGTHS = (1789, 1931, 1867)
DML = re.compile(r"\b(INSERT|UPDATE|DELETE|MERGE)\b", re.IGNORECASE)


def _body(i: int) -> str:
    head = f"본문앞{i}{uuid.uuid4().hex[:10]}"
    tail = f"{uuid.uuid4().hex[:10]}본문끝{i}"
    n = BODY_LENGTHS[i % len(BODY_LENGTHS)]
    return head + "가" * (n - len(head) - len(tail)) + tail


def _markers(bodies: list[str]) -> set[str]:
    out: set[str] = set()
    for b in bodies:
        raw = b.encode()
        out |= {
            b,
            b[:16],
            b[-16:],
            hashlib.md5(raw).hexdigest(),  # noqa: S324 - 파생값 찾기
            hashlib.sha256(raw).hexdigest(),
            hashlib.sha1(raw).hexdigest(),  # noqa: S324 - 파생값 찾기
        }
    return out


def _ints(value: Any) -> set[int]:
    if isinstance(value, bool) or value is None:
        return set()
    if isinstance(value, int):
        return {value}
    if isinstance(value, list | tuple):
        return set().union(*(_ints(v) for v in value)) if value else set()
    return set()


async def _seed_with_bodies(engine: Any) -> list[str]:
    owner = await seed_user(engine, nickname="본문주인")
    bodies: list[str] = []
    for i in range(3):
        s = await seed_season(engine, reveal_at=NOW - (i + 1) * HOUR, owner=owner)
        for j in range(2):
            u = await seed_user(engine)
            body = _body(i * 2 + j)
            bodies.append(body)
            await seed_answer(engine, s.q_before, u, s.reveal_at - (j + 1) * DAY, body=body)
        late = await seed_user(engine)
        body = _body(10 + i)
        bodies.append(body)
        await seed_answer(engine, s.q_after, late, s.reveal_at + HOUR, body=body)
    return bodies


async def test_job_sql_never_mentions_the_answer_body_column(
    auth_db: Any, sessionmaker: Any
) -> None:
    await _seed_with_bodies(auth_db)
    with capture_app_sql() as captured:
        result = await reveal_module().run_reveal(sessionmaker, lambda: NOW, batch_size=2)
    assert result.seasons_fixed == 3
    statements = [c.statement for c in captured]
    assert statements, "작업은 SQL을 실행한다"
    assert not [s for s in statements if re.search(r"\bbody\b", s, re.IGNORECASE)]


async def test_rerunning_the_job_selects_returns_no_answer_body_or_derived_value(
    auth_db: Any, sessionmaker: Any
) -> None:
    bodies = await _seed_with_bodies(auth_db)
    with capture_app_sql() as captured:
        await reveal_module().run_reveal(sessionmaker, lambda: NOW, batch_size=2)
    selects: list[Captured] = [
        c for c in captured if is_select(c.statement) and not DML.search(c.statement)
    ]
    assert selects, "작업은 적어도 하나의 SELECT를 실행한다"
    rows = await rerun_selects(auth_db, selects)
    assert markers_in_rows(rows, _markers(bodies)) == set()
    lengths = {len(b) for b in bodies} | {len(b.encode()) for b in bodies}
    assert not [row for row in rows if _ints(row) & lengths], "본문 길이가 결과 행에 있다"


async def test_job_changes_no_season_question_answer_or_account_row_but_roster_fixed_at(
    auth_db: Any, sessionmaker: Any
) -> None:
    await _seed_with_bodies(auth_db)
    before = await all_rows_but_roster(auth_db)
    for table in ("users", "seasons", "questions", "answers"):
        assert before[table], table
    await reveal_module().run_reveal(sessionmaker, lambda: NOW)
    assert await roster(auth_db), "명단 행이 생겼다"
    assert await all_rows_but_roster(auth_db) == before


async def test_job_sends_no_text_message(
    auth_db: Any,
    sessionmaker: Any,
    console_sends: ConsoleSends,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SMS_SENDER", "console")
    outbound: list[str] = []

    async def no_network(self: Any, request: httpx.Request, **kw: Any) -> httpx.Response:
        outbound.append(str(request.url))
        raise AssertionError("작업이 HTTP 요청을 보냈다")

    monkeypatch.setattr(httpx.AsyncClient, "send", no_network)
    await _seed_with_bodies(auth_db)
    result = await reveal_module().run_reveal(sessionmaker, lambda: NOW)
    assert result.seasons_fixed == 3
    assert console_sends.sent == []
    assert outbound == []
