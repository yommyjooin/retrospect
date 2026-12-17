"""한마디 계약(`docs/architecture/contracts/comments.md`, #481) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
계약에 있는 이름만 쓴다: 엔드포인트 네 개, 표 `comments`와 그 열(`id`, `answer_id`, `user_id`,
`body`, `is_hidden`, `created_at`), 그리고 다른 계약의 열(`answers.is_private`, `questions.state`,
`seasons.deleted_at`, `seasons.visibility`, `seasons.roster_fixed_at`, `seasons.closed_at`).
구현(`server/app/`)의 내부 구조를 가정하지 않는다.
"""

from __future__ import annotations

import asyncio
import secrets
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support import _auth_headers, instant
from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_icons import assert_icon
from tests.acceptance.support_lists import marker
from tests.acceptance.support_web import WebApi

__all__ = [
    "COMMENT_ITEM_KEYS",
    "MAX_BODY",
    "ONE_US",
    "RATE",
    "SPACING",
    "WINDOW",
    "CommentApi",
    "CommentWorld",
    "as_comment_api",
    "assert_comment_item",
    "assert_too_many",
    "build_comment_world",
    "clear_comments_sync",
    "comment_count",
    "comment_rows",
    "comment_rows_sync",
    "fetch_sync",
    "marker",
    "retry_after",
    "run_sync",
    "set_column",
]

ONE_US = timedelta(microseconds=1)
MAX_BODY = 200
# 계약 `POST` 11단계(12-17 Q7-481b A, 5fdb6c6): 한 계정이 만든 한마디 중 `created_at`이
# `now - 60초`보다 뒤인 것(`now`보다 뒤 시각인 행도 센다)이 10개면 `429`.
RATE = 10
WINDOW = timedelta(seconds=60)
# 이 간격으로 쓰면 어느 창에도 9개까지만 든다(60 / 7 < 9). 요청 수 제한과 상관없는 테스트가
# 한마디를 많이 쓸 때 쓴다.
SPACING = timedelta(seconds=7)

# 계약 "한마디 (`CommentItem`)": 키는 정확히 이것뿐이다.
COMMENT_ITEM_KEYS = frozenset(
    {
        "id",
        "answer_id",
        "author_nickname",
        "author_icon",
        "created_at",
        "body",
        "is_mine",
        "is_hidden",
    }
)

_NO_BODY = object()


def retry_after(created: list[datetime], now: datetime) -> int | None:
    """모형. 이 계정이 만든(지금 남아 있는) 한마디의 `created_at` 목록으로 정한 판정.

    수락이면 `None`, 아니면 `Retry-After`(창 안 가장 이른 `created_at` + 60초까지 남은 초를
    올림, 1 이상). 창은 `now - 60초`보다 뒤인 모든 행이다. 위 경계는 없다: `now`보다 뒤 시각인
    행(시계를 늦게 읽고 먼저 커밋한 요청의 행)도 센다(5fdb6c6, db-reviewer #481).
    """
    inside = [t for t in created if t > now - WINDOW]
    if len(inside) < RATE:
        return None
    left_us = (min(inside) + WINDOW - now) // ONE_US
    return max(1, -(-left_us // 1_000_000))


def assert_too_many(r: httpx.Response, seconds: int | None = None) -> None:
    """`429 {"error": "too_many_requests"}`와 `Retry-After`(정수 초, 1 이상)."""
    assert r.status_code == 429, (r.status_code, r.text)
    assert r.json() == {"error": "too_many_requests"}, r.text
    value = r.headers.get("retry-after")
    assert value is not None, "429에는 Retry-After 헤더가 있어야 한다"
    assert value.isdigit() and int(value) >= 1, value
    if seconds is not None:
        assert int(value) == seconds, (value, seconds)


def assert_comment_item(item: object) -> dict[str, Any]:
    """`CommentItem` 모양(키 집합과 타입)을 확인하고 돌려준다."""
    assert isinstance(item, dict), item
    assert set(item) == COMMENT_ITEM_KEYS, sorted(item)
    assert str(uuid.UUID(item["id"])) == item["id"], item["id"]
    assert str(uuid.UUID(item["answer_id"])) == item["answer_id"], item["answer_id"]
    assert isinstance(item["author_nickname"], str), item
    assert_icon(item["author_icon"])
    instant(item["created_at"])
    assert isinstance(item["body"], str), item
    assert type(item["is_mine"]) is bool, item
    assert item["is_hidden"] is None or type(item["is_hidden"]) is bool, item
    return item


class CommentApi(WebApi):
    """`GET`·`POST /answers/{answer_id}/comments`, `DELETE`·`PATCH /comments/{comment_id}`."""

    def _req(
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
        return self._keep(self.client.request(method, path, **kwargs))

    # ------------------------------------------------------------ 엔드포인트

    def get_comments(
        self, token: str | None, answer_id: str, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._req(
            "GET", f"/answers/{answer_id}/comments", token, authorization=authorization
        )

    def post_comment(
        self,
        token: str | None,
        answer_id: str,
        body: object,
        *,
        authorization: str | None = None,
    ) -> httpx.Response:
        return self._req(
            "POST",
            f"/answers/{answer_id}/comments",
            token,
            json=body,
            authorization=authorization,
        )

    def post_comment_raw(self, token: str | None, answer_id: str, content: bytes) -> httpx.Response:
        return self._req("POST", f"/answers/{answer_id}/comments", token, content=content)

    def delete_comment(
        self, token: str | None, comment_id: str, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._req("DELETE", f"/comments/{comment_id}", token, authorization=authorization)

    def patch_comment(
        self,
        token: str | None,
        comment_id: str,
        body: object,
        *,
        authorization: str | None = None,
    ) -> httpx.Response:
        return self._req(
            "PATCH", f"/comments/{comment_id}", token, json=body, authorization=authorization
        )

    def patch_comment_raw(
        self, token: str | None, comment_id: str, content: bytes
    ) -> httpx.Response:
        return self._req("PATCH", f"/comments/{comment_id}", token, content=content)

    # ------------------------------------------------------------ 확인 도우미

    def comments_ok(self, p: Person, answer_id: str) -> list[dict[str, Any]]:
        """`GET` 200, 응답 키는 `items` 하나, 항목마다 `CommentItem` 모양."""
        r = self.get_comments(p.token, answer_id)
        assert r.status_code == 200, r.text
        body = r.json()
        assert isinstance(body, dict) and set(body) == {"items"}, body
        assert isinstance(body["items"], list), body
        return [assert_comment_item(i) for i in body["items"]]

    def write(self, p: Person, answer_id: str, body: str) -> dict[str, Any]:
        """`POST` 201을 확인하고 만든 `CommentItem`을 돌려준다."""
        r = self.post_comment(p.token, answer_id, {"body": body})
        assert r.status_code == 201, r.text
        return assert_comment_item(r.json())

    def write_spaced(self, p: Person, answer_id: str, body: str) -> dict[str, Any]:
        """시계를 `SPACING`만큼 옮긴 뒤 `write`. 요청 수 제한에 걸리지 않게 많이 쓸 때 쓴다."""
        self.clock.advance(SPACING)
        return self.write(p, answer_id, body)

    def hide(self, owner: Person, comment_id: str, value: bool) -> dict[str, Any]:
        """`PATCH` 200을 확인하고 바뀐 뒤의 `CommentItem`을 돌려준다."""
        r = self.patch_comment(owner.token, comment_id, {"is_hidden": value})
        assert r.status_code == 200, r.text
        item = assert_comment_item(r.json())
        assert item["is_hidden"] is value, item
        return item


def as_comment_api(api: AnswerApi) -> CommentApi:
    """다른 도우미 앱(같은 클라이언트·시계·문자 흉내)을 `CommentApi`로 감싼다."""
    return CommentApi(api.client, api.clock, api.sender)


# ---------------------------------------------------------------- 세계


@dataclass
class CommentWorld:
    """링크 시즌 하나. 공개 전 질문 셋 `q1`, `q2`, `q3`, 공개일 `reveal`(만든 뒤 2일).

    - `owner`: 시즌 주인, 닉네임 있음, 답 없음.
    - `a`: 답 주인. `a1`(q1, 대상 답)과 `a2`(q2). 하나를 나만 보기로 바꿔도 보이는 답이 남는다.
    - `b`, `c`: 참여자. 각자 q1·q2에 답(`b1`, `b2`, `c1`, `c2`).
    - `stranger`: 로그인함, 닉네임 있음, 이 시즌에 답 없음.
    시계는 만든 뒤 그대로다(공개 전). 테스트가 `reveal` 이후로 옮긴다.
    """

    api: CommentApi
    owner: Person
    a: Person
    b: Person
    c: Person
    stranger: Person
    season: dict[str, Any]
    reveal: datetime
    q1: str
    q2: str
    q3: str
    answers: dict[str, str] = field(default_factory=dict)

    @property
    def season_id(self) -> str:
        return str(self.season["id"])

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])

    @property
    def a1(self) -> str:
        return self.answers["a1"]

    @property
    def past_at(self) -> datetime:
        return instant(self.season["past_season_at"])

    def people(self) -> list[Person]:
        return [self.owner, self.a, self.b, self.c, self.stranger]

    def open(self, at: datetime | None = None) -> None:
        """시계를 공개 시각(또는 `at`)으로 옮긴다."""
        self.api.clock.set(at if at is not None else self.reveal)


def build_comment_world(api: CommentApi, *, visibility: str | None = None) -> CommentWorld:
    tag = secrets.token_hex(3)
    owner = api.person(f"주{tag}")
    a = api.person(f"가{tag}")
    b = api.person(f"나{tag}")
    c = api.person(f"다{tag}")
    stranger = api.person(f"남{tag}")
    reveal = api.clock() + timedelta(days=2)
    extra: dict[str, Any] = {}
    if visibility is not None:
        extra["visibility"] = visibility
    season = api.new_season(owner, ["질문 하나", "질문 둘", "질문 셋"], reveal_at=reveal, **extra)
    q1, q2, q3 = (str(q["id"]) for q in season["questions"])
    w = CommentWorld(api, owner, a, b, c, stranger, season, reveal, q1, q2, q3)
    for name, p, q in (
        ("a1", a, q1),
        ("a2", a, q2),
        ("b1", b, q1),
        ("b2", b, q2),
        ("c1", c, q1),
        ("c2", c, q2),
    ):
        w.answers[name] = api.answer(p, w.code, q, f"답 {name} {tag}")["id"]
    return w


# ---------------------------------------------------------------- DB 읽기·쓰기 (계약 열만)


async def comment_rows(engine: Any, answer_id: str | None = None) -> list[dict[str, Any]]:
    """`comments` 행 전체. `answer_id`를 주면 그 답의 행만. `created_at`, `id` 순."""
    sql = "SELECT * FROM comments"
    params: dict[str, Any] = {}
    if answer_id is not None:
        sql += " WHERE answer_id = :a"
        params["a"] = uuid.UUID(answer_id)
    sql += " ORDER BY created_at, id"
    async with engine.connect() as conn:
        return [dict(r) for r in (await conn.execute(text(sql), params)).mappings().all()]


async def comment_count(engine: Any) -> int:
    async with engine.connect() as conn:
        return int((await conn.execute(text("SELECT count(*) FROM comments"))).scalar_one())


async def set_column(engine: Any, table: str, column: str, row_id: str, value: Any) -> None:
    """계약에 있는 열 하나를 API 밖에서 바꾼다(테스트 준비용). 행이 정확히 하나여야 한다."""
    assert table in {"seasons", "questions", "answers", "comments", "users"}, table
    assert column.isidentifier(), column
    async with engine.begin() as conn:
        result = await conn.execute(
            text(f"UPDATE {table} SET {column} = :v WHERE id = :id"),  # noqa: S608 - 이름은 위에서 거른다
            {"v": value, "id": uuid.UUID(row_id)},
        )
    assert result.rowcount == 1, f"테스트 데이터 오류: {table} {row_id}"


def run_sync(url: str, statements: list[tuple[str, dict[str, Any]]]) -> None:
    """동기 테스트(hypothesis 예시 안)에서 SQL 여러 문장을 한 트랜잭션으로 실행한다."""
    from app.db.session import create_engine

    async def go() -> None:
        eng = create_engine(url)
        try:
            async with eng.begin() as conn:
                for sql, params in statements:
                    await conn.execute(text(sql), params)
        finally:
            await eng.dispose()

    asyncio.run(go())


def fetch_sync(url: str, sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """동기 테스트에서 SELECT 한 문장의 행들."""
    from app.db.session import create_engine

    async def go() -> list[dict[str, Any]]:
        eng = create_engine(url)
        try:
            async with eng.connect() as conn:
                result = await conn.execute(text(sql), params or {})
                return [dict(r) for r in result.mappings().all()]
        finally:
            await eng.dispose()

    return asyncio.run(go())


def clear_comments_sync(url: str) -> None:
    run_sync(url, [("DELETE FROM comments", {})])


def comment_rows_sync(url: str, answer_id: str) -> list[dict[str, Any]]:
    return fetch_sync(
        url,
        "SELECT * FROM comments WHERE answer_id = :a ORDER BY created_at, id",
        {"a": uuid.UUID(answer_id)},
    )
