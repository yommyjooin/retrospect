"""알림 모아보기 계약(`docs/architecture/contracts/notifications.md`, #872) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
계약에 있는 이름만 쓴다: 엔드포인트 일곱, 표 `comment_seen`·`notice_answer_dismissals`·
`notice_season_dismissals`, `users.notices_opened_at`·`users.notices_cleared_through`, 그리고 다른
계약의 열. 구현(`server/app/`)의 내부 구조를 가정하지 않는다.
"""

from __future__ import annotations

import asyncio
import secrets
import time
import uuid
from collections.abc import AsyncIterator, Callable
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import text

from tests.acceptance.support import DISPLAY_INVITE_CODE, instant, random_invite_code
from tests.acceptance.support_answers import AnswerApi, Person
from tests.acceptance.support_comments import CommentApi, CommentWorld, marker
from tests.acceptance.support_icons import assert_icon

__all__ = [
    "COMMENT_KEYS",
    "KEEP",
    "NOT_AWARE_TIMES",
    "NOT_OBJECTS",
    "REVEALED_KEYS",
    "WRITES",
    "NoticeApi",
    "add_comment",
    "as_notice_api",
    "comment_row",
    "dismissals",
    "execute",
    "fetch",
    "hold",
    "iso",
    "newcomer",
    "notice_state",
    "release_after_blocked",
    "revealed_row",
    "season_comment_rows",
    "seed_seasons",
    "seen_at",
]

KEEP = timedelta(days=90)

# 계약 "`Notice`의 키는 종류마다 정확히 아래뿐이다".
REVEALED_KEYS = frozenset({"kind", "at", "is_new", "season_id", "season_title", "invite_code"})
COMMENT_KEYS = frozenset(
    {
        "kind",
        "at",
        "is_new",
        "season_id",
        "season_title",
        "answer_id",
        "question_text",
        "author_nickname",
        "author_icon",
        "has_other_authors",
    }
)

# JSON 객체가 아닌 본문.
NOT_OBJECTS: dict[str, bytes] = {
    "empty": b"",
    "broken": b"{",
    "list": b"[]",
    "null": b"null",
    "string": b'"x"',
    "number": b"1",
    "bad-utf8": b'{"at": "\xff"}',
}

# "시간대 있는 ISO 8601 문자열"이 아닌 값.
NOT_AWARE_TIMES: dict[str, object] = {
    "null": None,
    "number": 1931216400,
    "bool": True,
    "list": ["2031-03-14T01:00:00+00:00"],
    "object": {},
    "empty": "",
    "word": "yesterday",
    "digits": "1931216400",
    "date-only": "2031-03-14",
    "no-timezone": "2031-03-14T01:00:00",
    "no-timezone-us": "2031-03-14T01:00:00.000001",
    "month-13": "2031-13-14T01:00:00+00:00",
    "nul": "2031-03-14T01:00:00+00:00\u0000",
}


def _uid() -> str:
    return str(uuid.uuid4())


def iso(when: datetime) -> str:
    """마이크로초까지 적은 UTC ISO 8601."""
    return when.astimezone(UTC).isoformat(timespec="microseconds")


def _assert_row(row: object) -> dict[str, Any]:
    assert isinstance(row, dict), row
    assert row.get("kind") in ("revealed", "comment"), row
    assert set(row) == (REVEALED_KEYS if row["kind"] == "revealed" else COMMENT_KEYS), sorted(row)
    instant(row["at"])
    assert type(row["is_new"]) is bool, row
    assert str(uuid.UUID(row["season_id"])) == row["season_id"], row
    assert isinstance(row["season_title"], str), row
    if row["kind"] == "revealed":
        assert DISPLAY_INVITE_CODE.fullmatch(row["invite_code"]), row
        return row
    assert str(uuid.UUID(row["answer_id"])) == row["answer_id"], row
    assert isinstance(row["question_text"], str), row
    assert isinstance(row["author_nickname"], str), row
    assert_icon(row["author_icon"])
    assert type(row["has_other_authors"]) is bool, row
    return row


def _order(row: dict[str, Any]) -> tuple[timedelta, int, str]:
    """`at` 내림차순, `revealed` 먼저, 대상 id 문자열 오름차순."""
    revealed = row["kind"] == "revealed"
    target = row["season_id"] if revealed else row["answer_id"]
    return datetime.max.replace(tzinfo=UTC) - instant(row["at"]), 0 if revealed else 1, target


class NoticeApi(CommentApi):
    """`/me/notices*` 여섯과 `POST /answers/{answer_id}/comments/seen`."""

    def notices(self, token: str | None, query: str = "") -> httpx.Response:
        return self._req("GET", f"/me/notices{query}", token)

    def dot(self, token: str | None) -> httpx.Response:
        return self._req("GET", "/me/notices/dot", token)

    def post_notice(self, token: str | None, name: str, body: object) -> httpx.Response:
        """`opened`, `dismiss`, `restore`, `clear`. `body`가 bytes면 그대로 보낸다."""
        path = f"/me/notices/{name}"
        if isinstance(body, bytes):
            return self._req("POST", path, token, content=body)
        return self._req("POST", path, token, json=body)

    def post_seen(self, token: str | None, answer_id: str, body: object) -> httpx.Response:
        path = f"/answers/{answer_id}/comments/seen"
        if isinstance(body, bytes):
            return self._req("POST", path, token, content=body)
        return self._req("POST", path, token, json=body)

    # ------------------------------------------------------------ 확인 도우미

    def page(self, p: Person) -> dict[str, Any]:
        """목록 `200`. 키, 줄 모양, 차례, 100줄 상한, `generated_at`을 늘 확인한다."""
        r = self.notices(p.token)
        assert r.status_code == 200, r.text
        body = r.json()
        assert isinstance(body, dict) and set(body) == {"items", "generated_at"}, body
        generated = instant(body["generated_at"])
        assert generated == self.clock(), body["generated_at"]
        assert generated.utcoffset() == timedelta(0), body["generated_at"]
        assert isinstance(body["items"], list), body
        rows = [_assert_row(i) for i in body["items"]]
        assert len(rows) <= 100, len(rows)
        assert rows == sorted(rows, key=_order), rows
        targets = [(i["kind"], i.get("answer_id", i["season_id"])) for i in rows]
        assert len(set(targets)) == len(targets), "줄의 대상마다 줄은 하나다"
        return body

    def rows(self, p: Person) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = self.page(p)["items"]
        return items

    def has_new(self, p: Person) -> bool:
        r = self.dot(p.token)
        assert r.status_code == 200, r.text
        body = r.json()
        assert isinstance(body, dict) and set(body) == {"has_new"}, body
        assert type(body["has_new"]) is bool, body
        value: bool = body["has_new"]
        return value

    def _done(self, r: httpx.Response) -> None:
        assert r.status_code == 204, (r.request.url.path, r.status_code, r.text)
        assert r.content == b"", r.content

    def open_list(self, p: Person, at: str | datetime | None = None) -> None:
        """`opened`. `at`이 없으면 목록을 받아 그 `generated_at`을 그대로 보낸다."""
        value = self.page(p)["generated_at"] if at is None else at
        value = iso(value) if isinstance(value, datetime) else value
        self._done(self.post_notice(p.token, "opened", {"opened_at": value}))

    def dismiss(self, p: Person, kind: str, target: str, at: str | datetime) -> None:
        at = iso(at) if isinstance(at, datetime) else at
        self._done(self.post_notice(p.token, "dismiss", {"kind": kind, "id": target, "at": at}))

    def dismiss_row(self, p: Person, row: dict[str, Any]) -> None:
        """화면처럼 줄의 `at` 글자를 그대로 보낸다."""
        target = row["season_id"] if row["kind"] == "revealed" else row["answer_id"]
        self.dismiss(p, row["kind"], target, row["at"])

    def restore(self, p: Person, kind: str, target: str) -> None:
        self._done(self.post_notice(p.token, "restore", {"kind": kind, "id": target}))

    def clear(self, p: Person, through: str | datetime | None = None) -> None:
        """모두 지우기. `through`가 없으면 목록을 받아 그 `generated_at`을 그대로 보낸다."""
        value = self.page(p)["generated_at"] if through is None else through
        value = iso(value) if isinstance(value, datetime) else value
        self._done(self.post_notice(p.token, "clear", {"through": value}))

    def see(self, p: Person, answer_id: str, comment_id: str) -> None:
        self._done(self.post_seen(p.token, answer_id, {"comment_id": comment_id}))


def as_notice_api(api: AnswerApi) -> NoticeApi:
    """다른 도우미 앱(같은 클라이언트·시계·문자 흉내)을 `NoticeApi`로 감싼다."""
    return NoticeApi(api.client, api.clock, api.sender)


# 쓰기 다섯을 이름으로 부른다. `seen`의 답 id는 없는 UUID다(인증과 본문 검사를 볼 때).
WRITES: dict[str, Callable[[NoticeApi, str | None, object], httpx.Response]] = {
    "opened": lambda a, t, b: a.post_notice(t, "opened", b),
    "dismiss": lambda a, t, b: a.post_notice(t, "dismiss", b),
    "restore": lambda a, t, b: a.post_notice(t, "restore", b),
    "clear": lambda a, t, b: a.post_notice(t, "clear", b),
    "seen": lambda a, t, b: a.post_seen(t, _uid(), b),
}


def comment_row(rows: list[dict[str, Any]], answer_id: str) -> dict[str, Any] | None:
    found = [r for r in rows if r["kind"] == "comment" and r["answer_id"] == answer_id]
    assert len(found) <= 1, found
    return found[0] if found else None


def revealed_row(rows: list[dict[str, Any]], season_id: str) -> dict[str, Any] | None:
    found = [r for r in rows if r["kind"] == "revealed" and r["season_id"] == season_id]
    assert len(found) <= 1, found
    return found[0] if found else None


def season_comment_rows(rows: list[dict[str, Any]], season_id: str) -> list[str]:
    return [r["answer_id"] for r in rows if r["kind"] == "comment" and r["season_id"] == season_id]


# ---------------------------------------------------------------- DB 읽기·쓰기 (계약 열만)


async def execute(engine: Any, sql: str, **params: Any) -> int:
    async with engine.begin() as conn:
        return int((await conn.execute(text(sql), params)).rowcount)


async def fetch(engine: Any, sql: str, **params: Any) -> list[dict[str, Any]]:
    async with engine.connect() as conn:
        return [dict(r) for r in (await conn.execute(text(sql), params)).mappings().all()]


async def add_comment(
    engine: Any,
    answer_id: str,
    author: Person,
    at: datetime,
    *,
    hidden: bool = False,
    comment_id: str | None = None,
    body: str | None = None,
) -> str:
    """한마디 행을 시각까지 정해서 넣는다(경계 시각, 같은 시각을 만들 때)."""
    cid = comment_id or _uid()
    await execute(
        engine,
        "INSERT INTO comments (id, answer_id, user_id, body, is_hidden, created_at) "
        "VALUES (:id, :a, :u, :b, :h, :t)",
        id=uuid.UUID(cid),
        a=uuid.UUID(answer_id),
        u=uuid.UUID(author.user_id),
        b=body or marker("notice"),
        h=hidden,
        t=at,
    )
    return cid


async def seen_at(engine: Any, p: Person, answer_id: str) -> datetime | None:
    rows = await fetch(
        engine,
        "SELECT seen_at FROM comment_seen WHERE user_id = :u AND answer_id = :a",
        u=uuid.UUID(p.user_id),
        a=uuid.UUID(answer_id),
    )
    value: datetime | None = rows[0]["seen_at"] if rows else None
    return value


async def dismissals(engine: Any, p: Person | None = None) -> dict[tuple[str, str], datetime]:
    """지운 기록 전부(또는 한 계정의 것): (종류, 대상 id) → `through`."""
    out: dict[tuple[str, str], datetime] = {}
    for sql in (
        "SELECT user_id, 'comment' AS kind, answer_id AS target, through "
        "FROM notice_answer_dismissals",
        "SELECT user_id, kind, season_id AS target, through FROM notice_season_dismissals",
    ):
        for r in await fetch(engine, sql):
            if p is None or str(r["user_id"]) == p.user_id:
                out[(r["kind"], str(r["target"]))] = r["through"]
    return out


async def notice_state(engine: Any, p: Person) -> dict[str, Any]:
    """그 계정에 저장된 것 모두: 연 시각, 모두 지운 시각, 본 시각, 지운 기록."""
    [user] = await fetch(
        engine,
        "SELECT notices_opened_at, notices_cleared_through FROM users WHERE id = :u",
        u=uuid.UUID(p.user_id),
    )
    seen = await fetch(
        engine,
        "SELECT answer_id, seen_at FROM comment_seen WHERE user_id = :u",
        u=uuid.UUID(p.user_id),
    )
    return {
        "opened": user["notices_opened_at"],
        "cleared": user["notices_cleared_through"],
        "seen": {str(r["answer_id"]): r["seen_at"] for r in seen},
        "dismissed": await dismissals(engine, p),
    }


async def seed_seasons(
    sessionmaker: Any, owner: Person, author: Person, reveals: list[datetime], *, comments: bool
) -> tuple[list[str], list[str]]:
    """`owner`가 주인인 시즌을 `reveals`마다 하나. 질문 하나, 주인의 답 하나(공개 1시간 전).

    `comments`이면 답마다 `author`의 한마디 하나(공개 1시간 뒤). (시즌 id, 답 id) 목록을 준다.
    """
    from app.db.models import Answer, Question, Season

    seasons: list[str] = []
    answers: list[str] = []
    rows: list[dict[str, Any]] = []
    async with sessionmaker() as s:
        for i, reveal in enumerate(reveals):
            season = Season(
                owner_user_id=uuid.UUID(owner.user_id),
                title=f"많은 시즌 {i}",
                theme=None,
                reveal_at=reveal,
                invite_code=random_invite_code(),
                created_at=reveal - timedelta(days=30),
            )
            s.add(season)
            await s.flush()
            question = Question(
                season_id=season.id, text=f"많은 질문 {i}", position=1, zone="present"
            )
            s.add(question)
            await s.flush()
            answer = Answer(
                question_id=question.id,
                author_nickname=owner.nickname or "",
                user_id=uuid.UUID(owner.user_id),
                body=marker("many"),
                created_at=reveal - timedelta(hours=1),
            )
            s.add(answer)
            await s.flush()
            seasons.append(str(season.id))
            answers.append(str(answer.id))
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "a": answer.id,
                    "u": uuid.UUID(author.user_id),
                    "b": marker("many"),
                    "t": reveal + timedelta(hours=1),
                }
            )
        if comments and rows:
            await s.execute(
                text(
                    "INSERT INTO comments (id, answer_id, user_id, body, is_hidden, created_at) "
                    "VALUES (:id, :a, :u, :b, false, :t)"
                ),
                rows,
            )
        await s.commit()
    return seasons, answers


def newcomer(w: CommentWorld) -> tuple[Person, str]:
    """새 참여자 하나와 그 답(q3). 부르는 쪽이 그 답의 상태를 바꾼다."""
    p = w.api.person(f"하나{secrets.token_hex(3)}")
    return p, w.api.answer(p, w.code, w.q3, "하나뿐인 답")["id"]


# ---------------------------------------------------------------- 겹침: 잠금으로 차례 만들기

WAIT_LIMIT = 20.0
POLL = 0.01


async def _blocked(engine: Any) -> int:
    """이 DB에서 잠금을 기다리는 연결 수. 테스트마다 DB를 혼자 쓴다."""
    [row] = await fetch(
        engine,
        "SELECT count(*) AS n FROM pg_stat_activity "
        "WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0",
    )
    return int(row["n"])


@asynccontextmanager
async def hold(engine: Any, sql: str, **params: Any) -> AsyncIterator[Any]:
    """테스트 연결 하나가 `sql`을 실행한 채(커밋 전) 있다. 블록이 끝나면 커밋한다."""
    async with engine.connect() as conn:
        trans = await conn.begin()
        result = await conn.execute(text(sql), params)
        assert result.rowcount >= 1, "테스트 데이터 오류: 잠글 행이 없다"
        try:
            yield conn
        except BaseException:
            await trans.rollback()
            raise
        await trans.commit()


async def release_after_blocked(
    engine: Any,
    sql: str,
    params: dict[str, Any],
    sends: list[Callable[[], httpx.Response]],
) -> list[httpx.Response]:
    """`sql`의 잠금을 쥔 채 `sends`를 차례로 보내고, 모두 멈춘 것을 본 뒤 잠금을 푼다.

    요청 하나를 보낼 때마다 그 요청이 잠금을 기다리거나 끝날 때까지 기다린 뒤 다음을 보낸다.
    첫 요청은 반드시 기다려야 한다. 그래서 겹침이 실제로 일어났음을 안다.
    """
    pool = ThreadPoolExecutor(max_workers=len(sends))
    futures: list[Future[httpx.Response]] = []
    try:
        async with hold(engine, sql, **params):
            for send in sends:
                futures.append(pool.submit(send))
                limit = time.monotonic() + WAIT_LIMIT
                while True:
                    running = sum(1 for f in futures if not f.done())
                    if await _blocked(engine) >= running:
                        break
                    assert time.monotonic() < limit, "요청이 잠금을 기다리지도, 끝나지도 않았다"
                    await asyncio.sleep(POLL)
                assert not futures[0].done(), "첫 요청이 잠금을 기다리지 않았다: 겹치지 않는다"
        return [await asyncio.wrap_future(f) for f in futures]
    finally:
        pool.shutdown(wait=True)
