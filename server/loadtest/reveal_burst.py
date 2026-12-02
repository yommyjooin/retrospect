"""공개 시각 동시 접속 부하 테스트 (docs/ops/loadtest.md).

`loadtest.seed`가 만든 파일을 읽고, 참여자 N명이 공개 시각에 **동시에** 같은 시즌을 연다:
초대 코드로 열기(`GET /invites/{code}`) → 시즌 요약(`GET /invites/{code}/summary`)
→ 답 목록(`GET /invites/{code}/answers`, `next_cursor` 끝까지).
그 뒤 `--duration`초 동안 `--think`초 간격(±50% 흔들림)으로 다시 연다(새로고침).

확인하는 것:
- 지연 시간(p50/p95/p99/최대)과 상태 코드 분포, 첫 동시 열기와 그 뒤를 나눠서
- 공개 뒤 답 보기 응답에 모든 답(참여자 수 x 질문 수)의 본문이 있는지(모든 요청은 공개 뒤에 나간다)

토큰·답 본문은 출력하지 않는다. 결과 요약은 JSON으로 `--report`에 쓴다.

실행 (server/ 에서, API가 떠 있는 상태):
    uv run python -m loadtest.reveal_burst --base-url http://127.0.0.1:8080
"""

from __future__ import annotations

import argparse
import asyncio
import json
import random
import statistics
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

_RUN_DIR = Path(__file__).parent / ".run"


@dataclass
class _Stats:
    latencies: dict[str, list[float]] = field(default_factory=dict)
    statuses: Counter[str] = field(default_factory=Counter)
    wrong: Counter[str] = field(default_factory=Counter)

    def add(self, name: str, seconds: float, status: int | str) -> None:
        self.latencies.setdefault(name, []).append(seconds)
        self.statuses[f"{name} {status}"] += 1


def _parse() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--base-url", default="http://127.0.0.1:8080")
    p.add_argument("--seed-file", type=Path, default=_RUN_DIR / "seed.json")
    p.add_argument("--duration", type=float, default=30.0, help="공개 뒤 계속 여는 시간(초)")
    p.add_argument("--think", type=float, default=2.0, help="다시 열기 간격(초)")
    p.add_argument("--timeout", type=float, default=30.0, help="요청 하나의 제한 시간(초)")
    p.add_argument("--report", type=Path, default=_RUN_DIR / "report.json")
    return p.parse_args()


async def _get(
    client: httpx.AsyncClient, stats: _Stats, name: str, url: str, token: str
) -> dict[str, Any] | None:
    started = time.perf_counter()
    try:
        r = await client.get(url, headers={"Authorization": f"Bearer {token}"})
    except httpx.HTTPError as exc:
        stats.add(name, time.perf_counter() - started, type(exc).__name__)
        return None
    stats.add(name, time.perf_counter() - started, r.status_code)
    if r.status_code != 200:
        return None
    data: dict[str, Any] = r.json()
    return data


async def _user(
    client: httpx.AsyncClient,
    token: str,
    code: str,
    reveal_at: datetime,
    expected_answers: int,
    end: float,
    args: argparse.Namespace,
    first: _Stats,
    rest: _Stats,
) -> None:
    # 공개 시각까지 기다렸다가 모두 같은 순간에 연다.
    await asyncio.sleep(max(0.0, (reveal_at - datetime.now(UTC)).total_seconds()))
    stats = first
    while True:
        await _get(client, stats, "invite", f"/invites/{code}", token)
        await _get(client, stats, "summary", f"/invites/{code}/summary", token)
        # 답은 목록 API로 끝까지 이어 받는다(#44: 트리 조회는 본문 없는 요약만 준다).
        answers: list[dict[str, Any]] = []
        cursor: str | None = None
        complete = True
        while True:
            path = f"/invites/{code}/answers?limit=100" + (f"&cursor={cursor}" if cursor else "")
            page = await _get(client, stats, "answers", path, token)
            if page is None:
                complete = False
                break
            answers.extend(page.get("answers", []))
            cursor = page.get("next_cursor")
            if not cursor:
                break
        if complete:
            revealed = datetime.now(UTC) >= reveal_at
            with_body = sum(1 for a in answers if a.get("body"))
            if revealed and (len(answers) != expected_answers or with_body != expected_answers):
                stats.wrong["revealed_but_missing_answers"] += 1
        stats = rest
        if time.perf_counter() >= end:
            return
        await asyncio.sleep(args.think * random.uniform(0.5, 1.5))  # noqa: S311 (부하 흔들림, 보안 무관)


def _summary(stats: _Stats, wall: float) -> dict[str, Any]:
    out: dict[str, Any] = {"statuses": dict(stats.statuses), "wrong": dict(stats.wrong)}
    total = 0
    for name, values in stats.latencies.items():
        total += len(values)
        qs = statistics.quantiles(values, n=100) if len(values) > 1 else values * 99
        out[name] = {
            "count": len(values),
            "p50_ms": round(qs[49] * 1000, 1),
            "p95_ms": round(qs[94] * 1000, 1),
            "p99_ms": round(qs[98] * 1000, 1),
            "max_ms": round(max(values) * 1000, 1),
        }
    out["requests"] = total
    out["wall_s"] = round(wall, 2)
    out["rps"] = round(total / wall, 1) if wall > 0 else None
    return out


async def _run(args: argparse.Namespace) -> dict[str, Any]:
    seed = json.loads(args.seed_file.read_text(encoding="utf-8"))
    code: str = seed["invite_code"]
    reveal_at = datetime.fromisoformat(seed["reveal_at"])
    tokens: list[str] = seed["tokens"]
    expected = int(seed["answers"])
    wait = (reveal_at - datetime.now(UTC)).total_seconds()
    if wait < 1:
        print("공개 시각이 이미 지났거나 너무 가깝습니다. seed를 다시 실행하세요", file=sys.stderr)
        raise SystemExit(2)
    print(f"users={len(tokens)} reveal in {wait:.1f}s, duration={args.duration}s")

    first, rest = _Stats(), _Stats()
    limits = httpx.Limits(max_connections=len(tokens), max_keepalive_connections=len(tokens))
    async with httpx.AsyncClient(
        base_url=args.base_url, timeout=args.timeout, limits=limits
    ) as client:
        start_wall = time.perf_counter() + wait
        end = start_wall + args.duration
        await asyncio.gather(
            *(_user(client, t, code, reveal_at, expected, end, args, first, rest) for t in tokens)
        )
        wall = time.perf_counter() - start_wall
    return {
        "users": len(tokens),
        "expected_answers": expected,
        "first_open": _summary(first, 0.0),
        "after": _summary(rest, wall),
    }


def main() -> int:
    args = _parse()
    report = asyncio.run(_run(args))
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
