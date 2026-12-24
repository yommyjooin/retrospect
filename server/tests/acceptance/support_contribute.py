"""질문 보태기(#737) 인수 테스트 도우미.

계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)", `contracts/answers.md`
"질문 보태기 (#737)", `contracts/accounts-delete.md` "보탠 질문 (#737)".

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
계약에 있는 이름(엔드포인트 셋, 열 `questions.added_by_user_id`·`state`·`position`·`zone`·
`answer_phase`·`text`, `seasons.closed_at`·`deleted_at`·`roster_fixed_at`, `answers.is_private`)만
쓴다.

계약 밖에서 바꾸는 것(테스트 준비용, API로 만들 수 없는 상태):
- `answers.is_private`: 나만 보는 답만 있는 계정은 12-15 #420 뒤 API로 생기지 않는다.
- `questions.state`: 누군가의 마지막 보이는 답이 달린 질문은 API로 보관할 수 없다(Q0-170e).
- 질문 행 200개: 계약 "행 상한" 경계를 만들 때 지운 질문 행을 SQL로 넣는다.
"""

from __future__ import annotations

import asyncio
import secrets
import time
import uuid
from collections.abc import AsyncIterator, Callable, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support import ZONE_RANK, _auth_headers, instant
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi, Person, assert_error
from tests.acceptance.support_delete import insert_answer
from tests.acceptance.support_visible import force_private

__all__ = [
    "BEFORE",
    "CLOSE_BEFORE",
    "CW",
    "DAY",
    "MISSING",
    "US",
    "Contrib",
    "added_by_of",
    "assert_error",
    "assert_positions",
    "detail_questions",
    "hold_season_row",
    "in_thread",
    "insert_deleted_rows",
    "insert_private_answer",
    "make_cw",
    "question_exists",
    "question_rows",
    "set_state",
    "summary_items",
    "unique_nick",
    "visible_before_count",
    "wait_for_lock",
]

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
# `make_cw`가 정하는 보태기 마감: 공개 3일 전. 계약의 값이 아니다(마감은 시즌 주인이 정한다).
# 마감과 공개 사이가 떨어져 있어야 `contribute_closed`와 `season_revealed`를 가를 수 있다.
CLOSE_BEFORE = timedelta(days=3)
MISSING = object()


def unique_nick(prefix: str) -> str:
    """겹치지 않는 닉네임(20자 이하). 욕설·사칭 낱말이 없는 글자만 쓴다."""
    nick = f"{prefix}{secrets.token_hex(4)}"
    assert len(nick) <= 20
    return nick


class Contrib:
    """보태기 세 엔드포인트 호출 도우미. 앱 하나(`AnswerApi`)를 감싼다."""

    def __init__(self, api: AnswerApi) -> None:
        self.api = api

    def _send(
        self,
        method: str,
        path: str,
        token: str | None,
        *,
        json: object = MISSING,
        content: bytes | None = None,
        authorization: str | None = None,
    ) -> httpx.Response:
        headers = dict(_auth_headers(token, authorization))
        kwargs: dict[str, Any] = {"headers": headers}
        if content is not None:
            headers["Content-Type"] = "application/json"
            kwargs["content"] = content
        elif json is not MISSING:
            kwargs["json"] = json
        return self.api._keep(self.api.client.request(method, path, **kwargs))

    def post(
        self,
        token: str | None,
        code: str,
        body: object = MISSING,
        *,
        content: bytes | None = None,
        authorization: str | None = None,
    ) -> httpx.Response:
        return self._send(
            "POST",
            f"/invites/{code}/questions",
            token,
            json=body,
            content=content,
            authorization=authorization,
        )

    def patch(
        self,
        token: str | None,
        code: str,
        qid: str,
        body: object = MISSING,
        *,
        content: bytes | None = None,
        authorization: str | None = None,
    ) -> httpx.Response:
        return self._send(
            "PATCH",
            f"/invites/{code}/questions/{qid}",
            token,
            json=body,
            content=content,
            authorization=authorization,
        )

    def delete(
        self,
        token: str | None,
        code: str,
        qid: str,
        *,
        content: bytes | None = None,
        authorization: str | None = None,
    ) -> httpx.Response:
        return self._send(
            "DELETE",
            f"/invites/{code}/questions/{qid}",
            token,
            content=content,
            authorization=authorization,
        )

    def add(self, p: Person, code: str, text_: str, zone: object = MISSING) -> str:
        """보태고(`201 {"question_id"}` 확인) 새 질문 id를 돌려준다."""
        body: dict[str, Any] = {"text": text_}
        if zone is not MISSING:
            body["zone"] = zone
        r = self.post(p.token, code, body)
        assert r.status_code == 201, (r.status_code, r.text)
        payload = r.json()
        assert set(payload) == {"question_id"}, payload
        qid = payload["question_id"]
        assert isinstance(qid, str) and str(uuid.UUID(qid)) == qid, payload
        return qid

    def change_ok(self, p: Person, code: str, qid: str, body: object) -> None:
        r = self.patch(p.token, code, qid, body)
        assert r.status_code == 204, (r.status_code, r.text)
        assert r.content == b"", r.content

    def delete_ok(self, p: Person, code: str, qid: str) -> None:
        r = self.delete(p.token, code, qid)
        assert r.status_code == 204, (r.status_code, r.text)
        assert r.content == b"", r.content


# ---------------------------------------------------------------- 시즌 준비


DEFAULT_SPEC: list[tuple[str, str | None]] = [
    ("지난 질문", "past"),
    ("오늘 질문", "present"),
    ("다가올 질문", "future"),
    ("공개일 질문", None),
]


@dataclass
class CW:
    """링크 시즌 하나와 사람들.

    - `owner`: 시즌 주인(닉네임 있음, 답 없음).
    - `a`, `b`: 참여자. `a`는 `ids["오늘 질문"]`, `b`는 `ids["지난 질문"]`에 보이는 답이 하나씩.
    - `loner`: 로그인하고 닉네임이 있지만 이 시즌에 답이 없다.
    - 질문: `spec` 순서(기본: 구역 past·present·future 하나씩 + 공개일 질문 하나).
    - 공개일은 만든 시각 + `reveal_in`(기본 10일).
    - `deadline`: 시즌 주인이 만들 때 정한 보태기 마감(기본: 공개 `CLOSE_BEFORE` 전).
      `None`이면 정하지 않은 시즌이다(공개 때까지. #737 앞에 만든 시즌이 모두 이렇다).
    """

    api: AnswerApi
    owner: Person
    a: Person
    b: Person
    loner: Person
    season: dict[str, Any]
    ids: dict[str, str]
    deadline: datetime | None

    @property
    def id(self) -> str:
        return str(self.season["id"])

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])

    @property
    def reveal_at(self) -> datetime:
        return instant(self.season["reveal_at"])

    @property
    def closes_at(self) -> datetime:
        """만든 직후의 보태기 마감(계약: 정한 시각과 공개일 중 이른 것)."""
        return self.reveal_at if self.deadline is None else min(self.deadline, self.reveal_at)

    def q(self, label: str) -> str:
        return self.ids[label]


def make_cw(
    api: AnswerApi,
    spec: Sequence[tuple[str, str | None]] | None = None,
    *,
    reveal_in: timedelta = timedelta(days=10),
    visibility: str | None = None,
    owner: Person | None = None,
    closes_before: timedelta | None = CLOSE_BEFORE,
) -> CW:
    """`closes_before`: 공개보다 얼마 앞을 보태기 마감으로 정할지. `None`이면 정하지 않는다."""
    spec = spec if spec is not None else DEFAULT_SPEC
    owner = owner or api.person(unique_nick("주인"))
    a = api.person(unique_nick("가람"))
    b = api.person(unique_nick("나래"))
    loner = api.person(unique_nick("혼자"))
    questions: list[Any] = []
    for label, zone in spec:
        if zone is None:
            questions.append({"text": label, "answer_phase": AFTER})
        else:
            questions.append({"text": label, "zone": zone})
    extra: dict[str, Any] = {}
    if visibility is not None:
        extra["visibility"] = visibility
    reveal = api.clock() + reveal_in
    deadline = None if closes_before is None else reveal - closes_before
    if deadline is not None:
        extra["contribute_closes_at"] = deadline.isoformat()
    season = api.new_season(owner, questions, reveal_at=reveal, **extra)
    ids = {q["text"]: q["id"] for q in season["questions"]}
    befores = [label for label, zone in spec if zone is not None]
    w = CW(api, owner, a, b, loner, season, ids, deadline)
    if visibility != "private":
        api.answer(a, w.code, ids[befores[min(1, len(befores) - 1)]], "가람의 답")
        api.answer(b, w.code, ids[befores[0]], "나래의 답")
    return w


# ---------------------------------------------------------------- 응답 읽기


def detail_questions(api: AnswerApi, w: CW) -> list[dict[str, Any]]:
    """시즌 주인의 `GET /seasons/{id}` 질문 목록(모양은 `assert_season_detail`이 본다)."""
    from tests.acceptance.support_season_manage import detail_ok

    return list(detail_ok(api.get_season(w.owner.token, w.id))["questions"])


def summary_items(api: AnswerApi, p: Person, code: str) -> dict[str, dict[str, Any]]:
    """보는 계정의 `summary.questions`를 질문 id → 항목으로. `summary`가 null이면 실패."""
    body = api.summary_ok(p, code)
    assert body["summary"] is not None, body
    return {q["question_id"]: q for q in body["summary"]["questions"]}


# ---------------------------------------------------------------- DB 읽기·쓰기


async def _rows(engine: Any, sql: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    async with engine.connect() as conn:
        return [dict(r) for r in (await conn.execute(text(sql), params)).mappings().all()]


async def _exec(engine: Any, sql: str, params: dict[str, Any]) -> int:
    async with engine.begin() as conn:
        return int((await conn.execute(text(sql), params)).rowcount)


async def question_rows(engine: Any, season_id: str) -> list[dict[str, Any]]:
    """그 시즌의 질문 행 전부(어느 상태든), `position` 오름차순. id·보탠 사람은 문자열."""
    rows = await _rows(
        engine,
        "SELECT id, text, position, answer_phase, zone, state, added_by_user_id "
        "FROM questions WHERE season_id = :s ORDER BY position",
        {"s": uuid.UUID(season_id)},
    )
    for r in rows:
        r["id"] = str(r["id"])
        r["added_by_user_id"] = (
            None if r["added_by_user_id"] is None else str(r["added_by_user_id"])
        )
    return rows


async def added_by_of(engine: Any, question_id: str) -> str | None:
    rows = await _rows(
        engine,
        "SELECT added_by_user_id FROM questions WHERE id = :q",
        {"q": uuid.UUID(question_id)},
    )
    assert len(rows) == 1, rows
    value = rows[0]["added_by_user_id"]
    return None if value is None else str(value)


async def question_exists(engine: Any, question_id: str) -> bool:
    rows = await _rows(
        engine, "SELECT 1 AS x FROM questions WHERE id = :q", {"q": uuid.UUID(question_id)}
    )
    return bool(rows)


def visible_before_count(rows: list[dict[str, Any]]) -> int:
    return sum(1 for r in rows if r["state"] == "visible" and r["answer_phase"] == BEFORE)


def assert_positions(rows: list[dict[str, Any]]) -> None:
    """계약 "position 불변식" 1·2: 1..N, 공개 전 질문 행은 구역 순위가 줄지 않는다."""
    assert [r["position"] for r in rows] == list(range(1, len(rows) + 1)), rows
    ranks = [ZONE_RANK[r["zone"]] for r in rows if r["answer_phase"] == BEFORE]
    assert ranks == sorted(ranks), rows


async def insert_private_answer(
    engine: Any, question_id: str, *, user_id: str | None = None, body: str = "나만 보는 답"
) -> str:
    """나만 보는 답 행 하나(계약 밖 준비). `user_id`가 없으면 새 계정의 답이다."""
    aid = await insert_answer(engine, question_id, body, user_id=user_id)
    await force_private(engine, aid)
    return aid


async def set_state(engine: Any, question_id: str, state: str) -> None:
    n = await _exec(
        engine,
        "UPDATE questions SET state = :s WHERE id = :q",
        {"s": state, "q": uuid.UUID(question_id)},
    )
    assert n == 1


async def insert_deleted_rows(engine: Any, season_id: str, upto: int) -> None:
    """지운 공개 전 질문 행을 시즌의 가장 큰 `position` 뒤에 넣어 가장 큰 값을 `upto`로 만든다.

    구역은 `"future"`(가장 뒤 구역)라 불변식 2를 지킨다. 공개일 질문 행이 끝에 있으면 쓰지 않는다.
    """
    rows = await question_rows(engine, season_id)
    top = max(r["position"] for r in rows)
    assert rows[-1]["answer_phase"] == BEFORE, "끝 행이 공개일 질문이면 이 도우미를 쓰지 않는다"
    assert rows[-1]["zone"] == "future" or all(
        r["zone"] != "future" for r in rows if r["answer_phase"] == BEFORE
    )
    values = [
        {
            "id": uuid.uuid4(),
            "s": uuid.UUID(season_id),
            "t": f"지운 행 {p}",
            "p": p,
        }
        for p in range(top + 1, upto + 1)
    ]
    if not values:
        return
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO questions (id, season_id, text, position, answer_phase, zone, state) "
                "VALUES (:id, :s, :t, :p, 'before_reveal', 'future', 'deleted')"
            ),
            values,
        )


# ---------------------------------------------------------------- 잠금 순서


def _seasons_table(engine: Any) -> str:
    from app.db.models import Season

    return str(engine.sync_engine.dialect.identifier_preparer.quote(Season.__table__.name))


@asynccontextmanager
async def hold_season_row(engine: Any, season_id: str) -> AsyncIterator[Any]:
    """테스트 연결이 시즌 행을 `FOR UPDATE`로 쥔다. 블록 안에서 그 연결로 바꾼 것은 블록을
    나올 때 함께 커밋되고 잠금이 풀린다."""
    table = _seasons_table(engine)
    conn = await engine.connect()
    try:
        await conn.begin()
        await conn.execute(
            text(f"SELECT id FROM {table} WHERE id = :id FOR UPDATE"),  # noqa: S608
            {"id": uuid.UUID(season_id)},
        )
        yield conn
        await conn.commit()
    finally:
        await conn.close()


async def wait_for_lock(engine: Any, call: asyncio.Future[Any], within: float = 5.0) -> bool:
    """다른 백엔드가 잠금(`wait_event_type = 'Lock'`)을 기다리면 `True`.

    요청이 잠금을 기다리지 않고 먼저 끝나면 `False`(그 요청은 잠금 전 상태로 판단했다).
    """
    deadline = time.monotonic() + within
    while time.monotonic() < deadline:
        if call.done():
            return False
        async with engine.connect() as conn:
            n = (
                await conn.execute(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND pid <> pg_backend_pid() "
                        "AND wait_event_type = 'Lock'"
                    )
                )
            ).scalar_one()
        if n:
            return True
        await asyncio.sleep(0.01)
    return False


def in_thread(call: Callable[[], httpx.Response]) -> asyncio.Future[httpx.Response]:
    return asyncio.ensure_future(asyncio.to_thread(call))
