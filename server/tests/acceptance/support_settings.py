"""시즌 설정(#172, `contracts/seasons.md` "`PUT /seasons/{season_id}/reveal-at`",
"`PUT /seasons/{season_id}/visibility`", "혼자 시즌의 초대 코드 경로") 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support import (
    PAST_INTERVALS,
    assert_season_detail,
    distinct_hex,
    instant,
)
from tests.acceptance.support_answers import AFTER, AnswerApi, Person

__all__ = [
    "CLOSES",
    "COMPUTED_KEYS",
    "HOUR",
    "PAST",
    "YEAR",
    "SettingsWorld",
    "answer_rows",
    "assert_error",
    "assert_unauthorized",
    "make_world",
    "season_ok",
    "stored_season",
    "without",
]

HOUR = timedelta(hours=1)
YEAR = timedelta(days=365)
CLOSES = timedelta(seconds=259_200)
PAST = timedelta(seconds=1_209_600)
COMPUTED_KEYS = frozenset({"reveal_at", "contribute_closes_at", "past_season_at"})


def assert_error(r: httpx.Response, status: int, code: str) -> None:
    assert r.status_code == status, (r.status_code, r.text)
    assert r.json() == {"error": code}, r.text


def assert_unauthorized(r: httpx.Response) -> None:
    assert_error(r, 401, "unauthorized")
    assert r.headers.get("www-authenticate") == "Bearer"


def season_ok(r: httpx.Response) -> dict[str, Any]:
    """`200 {"season": SeasonDetail}`을 확인하고 시즌을 돌려준다(계산 시각도 확인)."""
    assert r.status_code == 200, (r.status_code, r.text)
    body = r.json()
    assert set(body) == {"season"}, body
    season = assert_season_detail(body["season"])
    reveal = instant(season["reveal_at"])
    assert instant(season["contribute_closes_at"]) == reveal - CLOSES
    assert instant(season["past_season_at"]) == reveal + PAST_INTERVALS.get(season["id"], PAST)
    return season


def without(season: dict[str, Any], keys: frozenset[str] | set[str]) -> dict[str, Any]:
    return {k: v for k, v in season.items() if k not in keys}


@dataclass
class SettingsWorld:
    """주인 하나(닉네임 있음)와 그 링크 시즌 하나(공개 전 질문 + 공개 뒤 질문)."""

    owner: Person
    season: dict[str, Any]
    q_before: str
    q_after: str

    @property
    def id(self) -> str:
        return str(self.season["id"])

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])

    @property
    def reveal_at(self) -> datetime:
        return instant(self.season["reveal_at"])


def make_world(
    aapi: AnswerApi,
    *,
    owner: Person | None = None,
    reveal_in: timedelta = timedelta(days=2),
    visibility: str | None = None,
    nickname: str = "주인",
) -> SettingsWorld:
    owner = owner or aapi.person(f"{nickname}{distinct_hex(6)}")
    extra: dict[str, Any] = {}
    if visibility is not None:
        extra["visibility"] = visibility
    season = aapi.new_season(
        owner,
        ["공개 전 질문", {"text": "공개 뒤 질문", "answer_phase": AFTER}],
        reveal_at=aapi.clock() + reveal_in,
        **extra,
    )
    assert_season_detail(season)
    assert season["visibility"] == (visibility or "link"), season["visibility"]
    q_before = season["questions"][0]["id"]
    q_after = season["questions"][1]["id"]
    return SettingsWorld(owner=owner, season=season, q_before=q_before, q_after=q_after)


async def stored_season(engine: Any, season_id: str) -> dict[str, Any]:
    from app.db.models import Season

    table = engine.sync_engine.dialect.identifier_preparer.quote(Season.__table__.name)
    async with engine.connect() as conn:
        row = (
            (
                await conn.execute(
                    text(f"SELECT * FROM {table} WHERE id = :id"),  # noqa: S608
                    {"id": uuid.UUID(season_id)},
                )
            )
            .mappings()
            .one()
        )
    return dict(row)


async def answer_rows(engine: Any, season_id: str) -> list[dict[str, Any]]:
    """그 시즌의 답 행: `user_id`, `created_at`, 질문의 `answer_phase`."""
    from app.db.models import Answer, Question

    prep = engine.sync_engine.dialect.identifier_preparer
    answers = prep.quote(Answer.__table__.name)
    questions = prep.quote(Question.__table__.name)
    async with engine.connect() as conn:
        rows = (
            (
                await conn.execute(
                    text(
                        f"SELECT a.user_id, a.created_at, q.answer_phase "  # noqa: S608
                        f"FROM {answers} a JOIN {questions} q ON q.id = a.question_id "
                        "WHERE q.season_id = :id"
                    ),
                    {"id": uuid.UUID(season_id)},
                )
            )
            .mappings()
            .all()
        )
    return [dict(r) for r in rows]
