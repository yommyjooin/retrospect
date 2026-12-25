"""다이어리 계약(`docs/architecture/contracts/diary.md`, #281) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이다. 계약에 있는 열 이름만 SQL로 읽고 쓴다:
`seasons.reveal_at`·`visibility`·`deleted_at`·`roster_fixed_at`·`owner_user_id`,
`questions.position`·`answer_phase`·`text`, `answers.user_id`·`is_private`·`body`·`created_at`.

계약 밖에서 행을 넣는 이유: 공개 시각이 지난 시즌, 지운 시즌, 고정된 시즌, 주인 없는 시즌, 한 계정이
50개가 넘는 시즌에 답한 상태는 API로 빠르게 만들 수 없다
(시즌 생성 횟수 제한, 지우기 엔드포인트 없음).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx

from tests.acceptance.support import (
    MAX_PAGES,
    SEASON_STAGES,
    Factory,
    _auth_headers,
    assert_page_cursor,
    instant,
    query_string,
)
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi, Person
from tests.acceptance.support_lists import insert_users, marker

__all__ = [
    "DIARY_ANSWER_KEYS",
    "DIARY_RESPONSE_KEYS",
    "DIARY_SEASON_KEYS",
    "QUESTION_STATES",
    "Book",
    "SeasonSpec",
    "add_season",
    "assert_diary_answer",
    "assert_diary_season",
    "delete_all_answers_of",
    "diary",
    "diary_all",
    "diary_ok",
    "diary_pages",
    "expected_answer_ids",
    "expected_season_ids",
    "others",
    "put_answer",
    "set_owner_null",
    "set_roster_fixed",
    "viewer_answer_ids_in_db",
]

DIARY_RESPONSE_KEYS = frozenset({"seasons", "next_cursor"})
# 계약 "`DiarySeason`": 키는 정확히 이것뿐이다. #322: `is_closed`를 더해 여덟 개.
# #544: `invite_code`를 더해 아홉 개. #293: `stage`를 더해 열 개.
DIARY_SEASON_KEYS = frozenset(
    {
        "id",
        "title",
        "reveal_at",
        "revealed",
        "stage",
        "is_solo",
        "is_deleted",
        "is_closed",
        "invite_code",
        "answers",
    }
)
# 계약 "`DiaryAnswer`"(#322): `question_state`의 값은 이 셋뿐이다.
QUESTION_STATES = ("visible", "archived", "deleted")
# 계약 "`DiaryAnswer`": 키는 정확히 이것뿐이다.
DIARY_ANSWER_KEYS = frozenset(
    {
        "id",
        "question_id",
        "question_text",
        "answer_phase",
        "question_state",
        "body",
        "created_at",
        "is_private",
    }
)


# ---------------------------------------------------------------- HTTP


def diary(
    api: AnswerApi,
    token: str | None,
    *,
    limit: str | int | None = None,
    cursor: str | None = None,
    query: str | None = None,
    authorization: str | None = None,
) -> httpx.Response:
    """`GET /me/diary`. `query`를 주면 쿼리 문자열을 그대로 붙인다."""
    url = "/me/diary" + query_string(query, limit=limit, cursor=cursor)
    return api._keep(api.client.get(url, headers=_auth_headers(token, authorization)))


def assert_diary_answer(item: object) -> dict[str, Any]:
    assert isinstance(item, dict), item
    assert set(item) == DIARY_ANSWER_KEYS, sorted(item)
    assert str(uuid.UUID(item["id"])) == item["id"], item
    assert str(uuid.UUID(item["question_id"])) == item["question_id"], item
    assert isinstance(item["question_text"], str), item
    assert item["answer_phase"] in (BEFORE, AFTER), item
    assert item["question_state"] in QUESTION_STATES, item
    assert isinstance(item["body"], str), item
    instant(item["created_at"])
    assert type(item["is_private"]) is bool, item
    return item


def assert_diary_season(season: object) -> dict[str, Any]:
    assert isinstance(season, dict), season
    assert set(season) == DIARY_SEASON_KEYS, sorted(season)
    assert str(uuid.UUID(season["id"])) == season["id"], season
    assert isinstance(season["title"], str), season
    instant(season["reveal_at"])
    for key in ("revealed", "is_solo", "is_deleted", "is_closed"):
        assert type(season[key]) is bool, (key, season)
    assert season["stage"] in SEASON_STAGES, season["stage"]
    assert isinstance(season["answers"], list), season
    assert season["answers"], "묶음의 answers는 빈 배열이 아니다"
    for a in season["answers"]:
        assert_diary_answer(a)
    return season


def diary_ok(
    api: AnswerApi,
    p: Person,
    *,
    limit: str | int | None = None,
    cursor: str | None = None,
) -> dict[str, Any]:
    """다이어리 한 페이지. 200과 모양을 확인한다."""
    r = diary(api, p.token, limit=limit, cursor=cursor)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    assert set(body) == DIARY_RESPONSE_KEYS, sorted(body)
    assert isinstance(body["seasons"], list), body
    for s in body["seasons"]:
        assert_diary_season(s)
    assert_page_cursor(body["next_cursor"], body["seasons"])
    assert len(body["seasons"]) <= (int(limit) if limit is not None else 20)
    ids = [s["id"] for s in body["seasons"]]
    assert len(ids) == len(set(ids)), "한 페이지에 같은 묶음이 두 번"
    return body


def diary_pages(
    api: AnswerApi, p: Person, *, limit: str | int | None = None
) -> list[list[dict[str, Any]]]:
    """`next_cursor`를 따라 끝까지 받은 페이지들."""
    pages: list[list[dict[str, Any]]] = []
    cursor: str | None = None
    for _ in range(MAX_PAGES):
        body = diary_ok(api, p, limit=limit, cursor=cursor)
        pages.append(body["seasons"])
        cursor = body["next_cursor"]
        if cursor is None:
            return pages
    raise AssertionError(f"{MAX_PAGES} 페이지를 넘어도 next_cursor가 끝나지 않는다")


def diary_all(api: AnswerApi, p: Person, *, limit: str | int | None = None) -> list[dict[str, Any]]:
    """끝까지 받은 묶음 전부. 같은 묶음이 두 번 오면 실패한다."""
    out = [s for page in diary_pages(api, p, limit=limit) for s in page]
    ids = [s["id"] for s in out]
    assert len(ids) == len(set(ids)), "이어 받는 중 같은 묶음이 두 번 왔다"
    return out


# ---------------------------------------------------------------- 계약 밖에서 행 만들기


@dataclass
class SeasonSpec:
    """테스트가 기억하는 시즌 하나(기대값 계산용)."""

    id: str
    title: str
    reveal_at: datetime
    visibility: str
    deleted: bool
    questions: list[tuple[str, int, str, str]]  # (question_id, position, phase, text)
    answers: dict[str, tuple[str, str, str, bool, datetime]] = field(default_factory=dict)
    # answer_id -> (user_id, question_id, body, is_private, created_at)

    def question(self, qid: str) -> tuple[str, int, str, str]:
        return next(q for q in self.questions if q[0] == qid)


@dataclass
class Book:
    """여러 시즌의 기대값 모음."""

    seasons: dict[str, SeasonSpec] = field(default_factory=dict)

    def add(self, spec: SeasonSpec) -> SeasonSpec:
        self.seasons[spec.id] = spec
        return spec


def expected_season_ids(book: Book, user_id: str) -> list[str]:
    """계약 "순서": 지운 시즌이 아닌 묶음 먼저, 지운 시즌 묶음은 맨 아래.

    각 무리 안에서 `reveal_at` 내림차순, 같으면 `id` 문자열 오름차순.
    """
    having = [s for s in book.seasons.values() if any(a[0] == user_id for a in s.answers.values())]
    having.sort(key=lambda s: (s.deleted, -s.reveal_at.timestamp(), s.id))
    return [s.id for s in having]


def expected_answer_ids(spec: SeasonSpec, user_id: str) -> list[str]:
    """계약 "순서": 공개 전 질문의 답을 `position` 오름차순, 다음에 공개 뒤 질문의 답을
    `position` 오름차순. 같으면 답 `id` 문자열 오름차순."""

    def key(aid: str) -> tuple[int, int, str]:
        _, pos, phase, _ = spec.question(spec.answers[aid][1])
        return (0 if phase == BEFORE else 1, pos, aid)

    mine = [aid for aid, a in spec.answers.items() if a[0] == user_id]
    return sorted(mine, key=key)


async def add_season(
    make: Factory,
    book: Book,
    owner_id: str,
    *,
    reveal_at: datetime,
    phases: list[str] | None = None,
    visibility: str = "link",
    deleted_at: datetime | None = None,
    title: str | None = None,
    created_at: datetime | None = None,
) -> SeasonSpec:
    """시즌과 질문 행을 넣는다. 질문 `position`은 1부터 `phases` 순서대로."""
    phases = phases if phases is not None else [BEFORE]
    title = title if title is not None else f"다이어리시즌-{uuid.uuid4().hex[:8]}"
    kw: dict[str, Any] = {"visibility": visibility}
    if deleted_at is not None:
        kw["deleted_at"] = deleted_at
    if created_at is not None:
        kw["created_at"] = created_at
    row = await make.season(
        SimpleNamespace(id=uuid.UUID(owner_id)), reveal_at=reveal_at, title=title, **kw
    )
    questions: list[tuple[str, int, str, str]] = []
    for i, phase in enumerate(phases, start=1):
        text_ = f"질문{i}-{uuid.uuid4().hex[:6]}"
        q = await make.question(row, position=i, text=text_, answer_phase=phase)
        questions.append((str(q.id), i, phase, text_))
    return book.add(
        SeasonSpec(
            id=str(row.id),
            title=title,
            reveal_at=reveal_at,
            visibility=visibility,
            deleted=deleted_at is not None,
            questions=questions,
        )
    )


async def put_answer(
    engine: Any,
    spec: SeasonSpec,
    question_index: int,
    user: Person | str,
    *,
    body: str | None = None,
    is_private: bool = False,
    created_at: datetime,
    answer_id: str | None = None,
) -> str:
    """답 행 하나를 넣는다. `question_index`는 `spec.questions`의 위치(0부터)."""
    from sqlalchemy import insert

    # isort: split
    from app.db.models import Answer

    user_id = user.user_id if isinstance(user, Person) else user
    nickname = (user.nickname if isinstance(user, Person) else None) or "벌크"
    qid = spec.questions[question_index][0]
    body = body if body is not None else marker("diary")
    aid = uuid.UUID(answer_id) if answer_id is not None else uuid.uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            insert(Answer).values(
                id=aid,
                question_id=uuid.UUID(qid),
                user_id=uuid.UUID(user_id),
                author_nickname=nickname,
                body=body,
                created_at=created_at,
                is_private=is_private,
            )
        )
    spec.answers[str(aid)] = (user_id, qid, body, is_private, created_at)
    return str(aid)


async def others(engine: Any, n: int, at: datetime) -> list[str]:
    """닉네임·아이콘이 있는 번호 없는 계정 n개."""
    return await insert_users(engine, [f"딴사람{uuid.uuid4().hex[:10]}" for _ in range(n)], at)


async def _exec(engine: Any, sql: str, params: dict[str, Any]) -> int:
    from sqlalchemy import text

    async with engine.begin() as conn:
        result = await conn.execute(text(sql), params)
        return int(result.rowcount)


async def set_owner_null(engine: Any, season_id: str) -> None:
    """주인 없는 시즌으로 만든다(accounts-delete 계약의 결과 상태)."""
    n = await _exec(
        engine,
        "UPDATE seasons SET owner_user_id = NULL WHERE id = :id",
        {"id": uuid.UUID(season_id)},
    )
    assert n == 1


async def set_roster_fixed(engine: Any, season_id: str, when: datetime) -> None:
    """고정된 시즌으로 만든다(#173 `roster_fixed_at`)."""
    n = await _exec(
        engine,
        "UPDATE seasons SET roster_fixed_at = :t WHERE id = :id",
        {"t": when, "id": uuid.UUID(season_id)},
    )
    assert n == 1


async def delete_all_answers_of(engine: Any, spec: SeasonSpec, user_id: str) -> None:
    """그 시즌의 그 계정 답을 모두 API 밖에서 지운다(이어 받는 사이 지우기)."""
    ids = [aid for aid, a in spec.answers.items() if a[0] == user_id]
    n = await _exec(
        engine,
        "DELETE FROM answers WHERE id = ANY(:ids)",
        {"ids": [uuid.UUID(i) for i in ids]},
    )
    assert n == len(ids)
    for aid in ids:
        del spec.answers[aid]


async def viewer_answer_ids_in_db(engine: Any, user_id: str) -> set[str]:
    from sqlalchemy import text

    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT id FROM answers WHERE user_id = :u"), {"u": uuid.UUID(user_id)}
        )
        return {str(r[0]) for r in rows}


Clock = Callable[[], datetime]
ONE_SEC = timedelta(seconds=1)
