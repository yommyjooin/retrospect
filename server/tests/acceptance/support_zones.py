"""질문 구역과 순서(#295), 지난 시즌 전환 간격(#330) 인수 테스트 도우미.

계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)", "지난 시즌 전환 간격
(#330)". 계약에 있는 이름(엔드포인트, 요청 키 `zone`·`zone_index`·`past_season_at`, 열
`questions.zone`·`questions.position`·`questions.state`·`seasons.past_season_interval`)만 쓴다.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support import PAST_INTERVALS, ZONE_RANK, _auth_headers, instant
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi, Person
from tests.acceptance.support_season_manage import MW, Manage, detail_ok

__all__ = [
    "DAY",
    "HOUR",
    "MISSING",
    "US",
    "ZW",
    "add_in",
    "assert_invariants",
    "clock_to",
    "expect_interval",
    "make_zw",
    "move",
    "ok",
    "order",
    "past_ok",
    "put_past",
    "put_past_raw",
    "season_rows",
    "set_zone",
    "zones_of",
]

US = timedelta(microseconds=1)
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)
MISSING = object()


# ---------------------------------------------------------------- 시즌 준비


@dataclass
class ZW(MW):
    """구역을 정해 만든 시즌. `ids`는 만들 때의 글 → 질문 id."""

    ids: dict[str, str] = field(default_factory=dict)

    def id_of(self, label: str) -> str:
        return self.ids[label]


def make_zw(
    api: AnswerApi,
    spec: list[tuple[str, str | None]],
    *,
    reveal_in: timedelta = timedelta(days=2),
    owner: Person | None = None,
    visibility: str | None = None,
) -> ZW:
    """`spec`은 (글, 구역) 목록. 구역이 `None`이면 공개일 질문(`after_reveal`)이다.

    `POST /seasons`의 객체 항목 `{"text", "zone"}`로 보낸다(배열 순서 = position 순서).
    """
    owner = owner or api.person(f"주인{uuid.uuid4().hex[:8]}")
    questions: list[Any] = []
    for label, zone in spec:
        if zone is None:
            questions.append({"text": label, "answer_phase": AFTER})
        else:
            questions.append({"text": label, "zone": zone})
    extra: dict[str, Any] = {}
    if visibility is not None:
        extra["visibility"] = visibility
    season = api.new_season(owner, questions, reveal_at=api.clock() + reveal_in, **extra)
    ids = {q["text"]: q["id"] for q in season["questions"]}
    assert len(ids) == len(spec), season["questions"]
    return ZW(api, owner, season, ids)


# ---------------------------------------------------------------- 응답 읽기


def order(season: dict[str, Any], w: ZW | None = None) -> list[str]:
    """응답 질문 목록의 글 순서(`w`를 주면 만들 때의 글로, 아니면 응답의 글로)."""
    if w is None:
        return [str(q["text"]) for q in season["questions"]]
    back = {v: k for k, v in w.ids.items()}
    return [back.get(q["id"], q["text"]) for q in season["questions"]]


def zones_of(season: dict[str, Any]) -> dict[str, str | None]:
    """질문 글 → 구역."""
    return {str(q["text"]): q["zone"] for q in season["questions"]}


# ---------------------------------------------------------------- 관리 요청


def set_zone(m: Manage, w: MW, qid: str, zone: object, token: str | None = None) -> httpx.Response:
    return m.patch_question(token or w.owner.token, w.id, qid, {"zone": zone})


def move(m: Manage, w: MW, qid: str, index: object, token: str | None = None) -> httpx.Response:
    return m.patch_question(token or w.owner.token, w.id, qid, {"zone_index": index})


def add_in(m: Manage, w: MW, text_: str, zone: object = MISSING) -> httpx.Response:
    body: dict[str, Any] = {"text": text_}
    if zone is not MISSING:
        body["zone"] = zone
    return m.add_question(w.owner.token, w.id, body)


def ok(r: httpx.Response, status: int = 200) -> dict[str, Any]:
    return detail_ok(r, status)


# ---------------------------------------------------------------- 전환 시각 바꾸기 (#330)


def put_past(
    api: AnswerApi,
    token: str | None,
    season_id: str,
    value: object = MISSING,
    *,
    body: object = MISSING,
    authorization: str | None = None,
) -> httpx.Response:
    """`PUT /seasons/{season_id}/past-season-at`. `value`가 시각이면 ISO 문자열로 보낸다."""
    if body is MISSING:
        if isinstance(value, datetime):
            body = {"past_season_at": value.isoformat()}
        else:
            body = {"past_season_at": value}
    return api._keep(
        api.client.put(
            f"/seasons/{season_id}/past-season-at",
            json=body,
            headers=_auth_headers(token, authorization),
        )
    )


def put_past_raw(
    api: AnswerApi, token: str | None, season_id: str, content: bytes
) -> httpx.Response:
    headers = {"Content-Type": "application/json", **_auth_headers(token, None)}
    return api._keep(
        api.client.put(f"/seasons/{season_id}/past-season-at", content=content, headers=headers)
    )


_LAST_LOGIN: dict[str, datetime] = {}


def clock_to(api: AnswerApi, clock: Any, when: datetime, *people: Person) -> None:
    """시계를 `when`으로 옮기고, 세션이 끝났을 수 있는 사람만 다시 로그인한다.

    auth 계약: 같은 번호의 인증번호 요청은 60초 간격이 있어야 하고 세션은 30일이다. 그래서 이
    번호로 마지막 로그인한 시각에서 60초 이상 지났을 때만 다시 로그인한다(1µs 경계 두 번 같은 일이
    생겨도 429가 나지 않게).
    """
    clock.set(when)
    for p in people:
        last = _LAST_LOGIN.get(p.phone)
        if last is None or when - last >= timedelta(seconds=60):
            api.relogin(p)
            _LAST_LOGIN[p.phone] = when


def expect_interval(season_id: str, interval: timedelta) -> None:
    """이 시즌의 전환 간격을 `interval`로 바꿨다고 적는다(`assert_season_detail`이 본다)."""
    PAST_INTERVALS[season_id] = interval


def past_ok(r: httpx.Response, reveal_at: datetime, sent: datetime) -> dict[str, Any]:
    """`200 {"season": SeasonDetail}`이고 `past_season_at`이 보낸 시각과 같은지 본다."""
    assert r.status_code == 200, (r.status_code, r.text)
    body = r.json()
    assert set(body) == {"season"}, body
    season: dict[str, Any] = body["season"]
    expect_interval(season["id"], sent - reveal_at)
    detail_ok(r)
    assert instant(season["past_season_at"]) == sent, season
    return season


# ---------------------------------------------------------------- DB 읽기


async def season_rows(engine: Any, season_id: str) -> list[dict[str, Any]]:
    """그 시즌의 질문 행 전부(어느 상태든), `position` 오름차순."""
    async with engine.connect() as conn:
        rows = (
            (
                await conn.execute(
                    text(
                        "SELECT id, text, position, answer_phase, zone, state FROM questions "
                        "WHERE season_id = :s ORDER BY position"
                    ),
                    {"s": uuid.UUID(season_id)},
                )
            )
            .mappings()
            .all()
        )
    return [{**dict(r), "id": str(r["id"])} for r in rows]


def assert_invariants(rows: list[dict[str, Any]]) -> None:
    """계약 "position 불변식" 1·2."""
    assert [r["position"] for r in rows] == list(range(1, len(rows) + 1)), rows
    ranks = [ZONE_RANK[r["zone"]] for r in rows if r["answer_phase"] == BEFORE]
    assert ranks == sorted(ranks), rows
