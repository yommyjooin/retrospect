"""시즌 관리(#280, `contracts/seasons.md` "시즌 관리", `contracts/answers.md` "닫힌 시즌·보관한
질문")
인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
계약에 있는 이름(엔드포인트, `questions.state`, `seasons.closed_at`, `seasons.deleted_at`,
`answers.is_private`)만 쓴다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support import _auth_headers, assert_season_detail, instant
from tests.acceptance.support_answers import AFTER, AnswerApi, Person

__all__ = [
    "ARCHIVE",
    "DELETE",
    "ENDPOINT_IDS",
    "HOLDS",
    "MW",
    "PAST",
    "US",
    "Manage",
    "answer_rows_full",
    "assert_error",
    "detail_of",
    "detail_ok",
    "make_mw",
    "missing_uuid",
    "question_row",
    "question_states",
    "season_row",
    "set_visibility_sql",
    "visible_answers_of",
]

US = timedelta(microseconds=1)
PAST = timedelta(days=14)
HOLDS = "question_holds_last_visible_answer"
ARCHIVE = "archive"
DELETE = "delete"

_NO_BODY = object()


def assert_error(r: httpx.Response, status: int, code: str) -> None:
    """오류 본문은 `{"error": code}` 하나의 키만 갖는다."""
    assert r.status_code == status, (r.status_code, r.text)
    assert r.json() == {"error": code}, r.text


def detail_ok(r: httpx.Response, status: int = 200) -> dict[str, Any]:
    """`{"season": SeasonDetail}`(키 하나)를 확인하고 시즌을 돌려준다."""
    assert r.status_code == status, (r.status_code, r.text)
    body = r.json()
    assert set(body) == {"season"}, body
    return assert_season_detail(body["season"])


def missing_uuid() -> str:
    return str(uuid.uuid4())


class Manage:
    """시즌 관리 일곱 엔드포인트 호출 도우미. 앱 하나(`AnswerApi`)를 감싼다."""

    def __init__(self, api: AnswerApi) -> None:
        self.api = api

    def _send(
        self,
        method: str,
        path: str,
        token: str | None,
        *,
        json: object = _NO_BODY,
        content: bytes | None = None,
        authorization: str | None = None,
    ) -> httpx.Response:
        headers = dict(_auth_headers(token, authorization))
        kwargs: dict[str, Any] = {"headers": headers}
        if content is not None:
            headers["Content-Type"] = "application/json"
            kwargs["content"] = content
        elif json is not _NO_BODY:
            kwargs["json"] = json
        return self.api._keep(self.api.client.request(method, path, **kwargs))

    # ------------------------------------------------------------ 이름

    def rename(self, token: str | None, sid: str, body: object, **kw: Any) -> httpx.Response:
        return self._send("PATCH", f"/seasons/{sid}", token, json=body, **kw)

    def rename_raw(self, token: str | None, sid: str, content: bytes) -> httpx.Response:
        return self._send("PATCH", f"/seasons/{sid}", token, content=content)

    # ------------------------------------------------------------ 질문

    def add_question(self, token: str | None, sid: str, body: object, **kw: Any) -> httpx.Response:
        return self._send("POST", f"/seasons/{sid}/questions", token, json=body, **kw)

    def add_question_raw(self, token: str | None, sid: str, content: bytes) -> httpx.Response:
        return self._send("POST", f"/seasons/{sid}/questions", token, content=content)

    def add_ok(self, token: str, sid: str, text_: str) -> dict[str, Any]:
        return detail_ok(self.add_question(token, sid, {"text": text_}), 201)

    def patch_question(
        self, token: str | None, sid: str, qid: str, body: object, **kw: Any
    ) -> httpx.Response:
        return self._send("PATCH", f"/seasons/{sid}/questions/{qid}", token, json=body, **kw)

    def patch_question_raw(
        self, token: str | None, sid: str, qid: str, content: bytes
    ) -> httpx.Response:
        return self._send("PATCH", f"/seasons/{sid}/questions/{qid}", token, content=content)

    def archive(self, token: str | None, sid: str, qid: str) -> httpx.Response:
        return self.patch_question(token, sid, qid, {"archived": True})

    def unarchive(self, token: str | None, sid: str, qid: str) -> httpx.Response:
        return self.patch_question(token, sid, qid, {"archived": False})

    def edit_text(self, token: str | None, sid: str, qid: str, text_: object) -> httpx.Response:
        return self.patch_question(token, sid, qid, {"text": text_})

    def delete_question(
        self, token: str | None, sid: str, qid: str, *, content: bytes | None = None, **kw: Any
    ) -> httpx.Response:
        return self._send("DELETE", f"/seasons/{sid}/questions/{qid}", token, content=content, **kw)

    def hide_question(self, action: str, token: str, sid: str, qid: str) -> httpx.Response:
        """보관(`archive`) 또는 지우기(`delete`)."""
        if action == ARCHIVE:
            return self.archive(token, sid, qid)
        assert action == DELETE, action
        return self.delete_question(token, sid, qid)

    # ------------------------------------------------------------ 닫기·다시 열기·지우기

    def close(self, token: str | None, sid: str, **kw: Any) -> httpx.Response:
        return self._send("POST", f"/seasons/{sid}/close", token, **kw)

    def reopen(self, token: str | None, sid: str, **kw: Any) -> httpx.Response:
        return self._send("POST", f"/seasons/{sid}/reopen", token, **kw)

    def delete_season(self, token: str | None, sid: str, **kw: Any) -> httpx.Response:
        return self._send("DELETE", f"/seasons/{sid}", token, **kw)

    def all_endpoints(self, token: str | None, sid: str, qid: str) -> list[httpx.Response]:
        """일곱 엔드포인트를 정상 본문으로 하나씩 부른다(404·401 확인용). 순서는 계약 목록 순."""
        return [
            self.rename(token, sid, {"title": "새 이름"}),
            self.add_question(token, sid, {"text": "더한 질문"}),
            self.patch_question(token, sid, qid, {"archived": True}),
            self.delete_question(token, sid, qid),
            self.close(token, sid),
            self.reopen(token, sid),
            self.delete_season(token, sid),
        ]


ENDPOINT_IDS = ["rename", "add", "patch-question", "delete-question", "close", "reopen", "delete"]


@dataclass
class MW:
    """시즌 주인 하나와 그 시즌 하나."""

    api: AnswerApi
    owner: Person
    season: dict[str, Any]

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
    def past_at(self) -> datetime:
        return self.reveal_at + PAST

    def q(self, i: int) -> str:
        """만들 때의 i번째 질문 id."""
        return str(self.season["questions"][i]["id"])


def make_mw(
    api: AnswerApi,
    questions: list[Any] | None = None,
    *,
    visibility: str | None = None,
    reveal_in: timedelta = timedelta(days=2),
    owner: Person | None = None,
) -> MW:
    """주인(닉네임 있음)과 시즌 하나. 기본 질문은 공개 전 질문 셋 + 공개 뒤 질문 하나."""
    owner = owner or api.person(f"주인{uuid.uuid4().hex[:8]}")
    qs = (
        questions
        if questions is not None
        else ["질문 가", "질문 나", "질문 다", {"text": "공개일 질문", "answer_phase": AFTER}]
    )
    extra: dict[str, Any] = {}
    if visibility is not None:
        extra["visibility"] = visibility
    season = api.new_season(owner, qs, reveal_at=api.clock() + reveal_in, **extra)
    return MW(api, owner, season)


def detail_of(api: AnswerApi, w: MW) -> dict[str, Any]:
    return detail_ok(api.get_season(w.owner.token, w.id))


# ---------------------------------------------------------------- DB 읽기


async def _rows(engine: Any, sql: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    async with engine.connect() as conn:
        return [dict(r) for r in (await conn.execute(text(sql), params)).mappings().all()]


async def question_states(engine: Any, season_id: str) -> dict[str, str]:
    rows = await _rows(
        engine,
        "SELECT id, state FROM questions WHERE season_id = :s",
        {"s": uuid.UUID(season_id)},
    )
    return {str(r["id"]): str(r["state"]) for r in rows}


async def question_row(engine: Any, question_id: str) -> dict[str, Any]:
    rows = await _rows(
        engine, "SELECT * FROM questions WHERE id = :q", {"q": uuid.UUID(question_id)}
    )
    assert len(rows) == 1, rows
    return rows[0]


async def season_row(engine: Any, season_id: str) -> dict[str, Any]:
    rows = await _rows(engine, "SELECT * FROM seasons WHERE id = :s", {"s": uuid.UUID(season_id)})
    assert len(rows) == 1, rows
    return rows[0]


async def answer_rows_full(engine: Any, season_id: str) -> list[dict[str, Any]]:
    """그 시즌의 모든 답 행(질문 상태와 상관없이)."""
    return await _rows(
        engine,
        "SELECT a.* FROM answers a JOIN questions q ON q.id = a.question_id "
        "WHERE q.season_id = :s ORDER BY a.id",
        {"s": uuid.UUID(season_id)},
    )


async def visible_answers_of(engine: Any, user_id: str, season_id: str) -> int:
    """answers 계약 "보이는 답": 보이는 질문에 달린 `is_private = false` 답 수."""
    rows = await _rows(
        engine,
        "SELECT count(*) AS n FROM answers a JOIN questions q ON q.id = a.question_id "
        "WHERE a.user_id = :u AND q.season_id = :s AND a.is_private = false "
        "AND q.state = 'visible'",
        {"u": uuid.UUID(user_id), "s": uuid.UUID(season_id)},
    )
    return int(rows[0]["n"])


async def set_visibility_sql(engine: Any, season_id: str, value: str) -> None:
    """열람 범위를 DB로 바꾼다. 남의 답이 있는 링크 시즌을 혼자 시즌으로 만드는 길은 API에 없다
    (`PUT .../visibility`는 `409 others_answered`).
    "링크 때 남긴 남의 답" 상태를 준비할 때만 쓴다."""
    async with engine.begin() as conn:
        n = (
            await conn.execute(
                text("UPDATE seasons SET visibility = :v WHERE id = :id"),
                {"v": value, "id": uuid.UUID(season_id)},
            )
        ).rowcount
    assert n == 1
