"""아지트 계약(`docs/architecture/contracts/azits.md`, #501) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이다. 구현을 보지 않고 계약 문장만으로 기대값을 계산한다.

계약 밖에서 행을 넣는 이유: 지난 해 공개일의 시즌, 지운 시즌, 닫힌 시즌, 고정된 시즌, 주인 없는
시즌,
보관한 질문의 답, 나만 보는 답만 있는 계정, 혼자 시즌의 남의 답은 API로 빠르게(또는 아예) 만들 수
없다. 계약에 있는 열 이름만 쓴다: `seasons.reveal_at`·`object_type`·`visibility`·`deleted_at`·
`closed_at`·`roster_fixed_at`·`owner_user_id`·`title`·`invite_code`, `questions.state`·`position`,
`answers.user_id`·`question_id`·`author_nickname`·`body`·`is_private`·`created_at`.

기대값 계산(계약 "용어", "기념품 셈", "순서"를 그대로 옮김):

- 근거 답: 보이는 질문에 달린 `is_private = false` 답. 시즌 종류(지운·닫힌·혼자·주인 없는)는
  보지 않는다.
- 공개: `clock() >= reveal_at`이거나 고정된 시즌.
- 기념품 해: `reveal_at`을 Asia/Seoul로 바꾼 날짜의 해.
- 함께한 시즌: 혼자 시즌 아님, 지운 시즌 아님, 공개됨, V와 O가 둘 다 볼 수 있는 계정(주인이거나
  참여자).
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx

from tests.acceptance.support import (
    DISPLAY_INVITE_CODE,
    INVITE_ALPHABET,
    MAX_PAGES,
    Factory,
    _auth_headers,
    assert_page_cursor,
    instant,
    query_string,
)
from tests.acceptance.support_answers import (
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    nickname_key_of,
    nickname_result,
)
from tests.acceptance.support_icons import assert_icon

__all__ = [
    "AZIT_KEYS",
    "JOINT_SEASON_KEYS",
    "KEEPSAKE_KEYS",
    "MY_AZIT_KEYS",
    "MY_KEEPSAKE_KEYS",
    "SEOUL",
    "AnswerM",
    "AzWorld",
    "Markers",
    "SeasonM",
    "assert_azit_body",
    "assert_my_azit_body",
    "azit",
    "azit_all",
    "azit_ok",
    "capture_texts",
    "display_code",
    "expected_joint",
    "expected_my_keepsakes",
    "expected_received",
    "fullwidth",
    "is_revealed",
    "joint_view",
    "keepsake_pairs",
    "lookup_key",
    "marked_invite_code",
    "my_azit",
    "my_azit_ok",
    "normalize_my",
    "seasons_view",
    "seoul_year",
    "sql_texts",
    "user_secret_values",
]

SEOUL = ZoneInfo("Asia/Seoul")

# 계약 "`GET /me/azit`": 응답 키는 정확히 이것뿐이다(`bubbles`는 #552).
MY_AZIT_KEYS = frozenset({"nickname", "icon", "keepsakes", "bubbles"})
# 계약 "`MyKeepsake`": 키는 정확히 이것뿐이다.
MY_KEEPSAKE_KEYS = frozenset({"object_type", "year", "state", "reveal_at", "sole_answer_id"})
# 계약 "`Keepsake` (남의 아지트)": 키는 정확히 이것뿐이다.
KEEPSAKE_KEYS = frozenset({"object_type", "year", "state", "reveal_at"})
# 계약 "`GET /azits/{nickname}`" 성공: 응답 키는 정확히 이것뿐이다(`bubbles`는 #552).
AZIT_KEYS = frozenset({"nickname", "icon", "keepsakes", "seasons", "next_cursor", "bubbles"})
# 계약 "`JointSeason`": 키는 정확히 이것뿐이다.
JOINT_SEASON_KEYS = frozenset({"title", "reveal_at", "invite_code"})


# ---------------------------------------------------------------- 계약 규칙(테스트 쪽 사본)


def seoul_year(when: datetime) -> int:
    """기념품 해: `reveal_at`을 Asia/Seoul로 바꾼 날짜의 해."""
    return when.astimezone(SEOUL).year


def lookup_key(raw: str) -> str | None:
    """계약 `nickname_lookup_key`: 닉네임 규칙(막는 이름 제외)을 통과하면 비교 키, 아니면 `None`."""
    cleaned = nickname_result(raw)
    return None if cleaned is None else nickname_key_of(cleaned)


def display_code(canonical: str) -> str:
    return f"{canonical[:4]}-{canonical[4:]}"


def marked_invite_code() -> str:
    """16진수 글자가 아닌 글자가 둘 이상 든 정규형 초대 코드(SELECT 결과에서 우연히 겹치지 않게)."""
    while True:
        code = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
        if sum(c not in "0123456789ABCDEF" for c in code) >= 2:
            return code


def fullwidth(value: str) -> str:
    """ASCII 글자(공백 제외)를 전각으로 바꾼다. NFKC가 되돌린다."""
    return "".join(chr(ord(c) + 0xFEE0) if "!" <= c <= "~" else c for c in value)


# ---------------------------------------------------------------- 테스트가 기억하는 세계


@dataclass
class SeasonM:
    name: str
    id: str
    title: str
    code: str  # 정규형
    reveal_at: datetime
    object_type: str
    visibility: str
    owner_id: str | None
    deleted: bool
    closed: bool
    fixed: bool
    question_ids: list[str]
    question_states: dict[str, str]

    @property
    def display(self) -> str:
        return display_code(self.code)


@dataclass
class AnswerM:
    name: str
    id: str
    season: str  # SeasonM.name
    question_id: str
    user_id: str
    private: bool
    body: str
    created_at: datetime


def is_revealed(s: SeasonM, now: datetime) -> bool:
    return s.fixed or now >= s.reveal_at


def _grounds(seasons: dict[str, SeasonM], answers: list[AnswerM], user_id: str) -> list[AnswerM]:
    """근거 답: 보이는 질문의 `is_private = false` 답."""
    return [
        a
        for a in answers
        if a.user_id == user_id
        and not a.private
        and seasons[a.season].question_states[a.question_id] == "visible"
    ]


def expected_my_keepsakes(
    seasons: dict[str, SeasonM], answers: list[AnswerM], user_id: str, now: datetime
) -> list[dict[str, Any]]:
    """계약 "기념품 셈"·"`MyKeepsake`"·"순서". `reveal_at`은 datetime으로 둔다."""
    received: dict[tuple[str, int], list[str]] = {}
    upcoming: dict[tuple[str, int], datetime] = {}
    for a in _grounds(seasons, answers, user_id):
        s = seasons[a.season]
        key = (s.object_type, seoul_year(s.reveal_at))
        if is_revealed(s, now):
            received.setdefault(key, []).append(a.id)
        elif key not in upcoming or s.reveal_at < upcoming[key]:
            upcoming[key] = s.reveal_at
    up: list[dict[str, Any]] = [
        {
            "object_type": k[0],
            "year": k[1],
            "state": "upcoming",
            "reveal_at": at,
            "sole_answer_id": None,
        }
        for k, at in upcoming.items()
        if k not in received
    ]
    up.sort(key=lambda d: (d["reveal_at"], d["object_type"]))
    rec: list[dict[str, Any]] = [
        {
            "object_type": k[0],
            "year": k[1],
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": ids[0] if len(ids) == 1 else None,
        }
        for k, ids in received.items()
    ]
    rec.sort(key=lambda d: (-d["year"], d["object_type"]))
    return up + rec


def expected_received(
    seasons: dict[str, SeasonM], answers: list[AnswerM], user_id: str, now: datetime
) -> list[dict[str, Any]]:
    """남의 아지트 `keepsakes`의 기대값(받은 기념품만, `reveal_at` null)."""
    return [
        {"object_type": d["object_type"], "year": d["year"], "state": "received", "reveal_at": None}
        for d in expected_my_keepsakes(seasons, answers, user_id, now)
        if d["state"] == "received"
    ]


def _can_view(s: SeasonM, answers: list[AnswerM], seasons: dict[str, SeasonM], uid: str) -> bool:
    if s.owner_id is not None and s.owner_id == uid:
        return True
    return any(a.season == s.name for a in _grounds(seasons, answers, uid))


def expected_joint(
    seasons: dict[str, SeasonM], answers: list[AnswerM], v: str, o: str, now: datetime
) -> list[SeasonM]:
    """계약 "함께한 시즌"과 순서(`reveal_at` 내림차순, 같으면 id 내림차순)."""
    joint = [
        s
        for s in seasons.values()
        if s.visibility != "private"
        and not s.deleted
        and is_revealed(s, now)
        and _can_view(s, answers, seasons, v)
        and _can_view(s, answers, seasons, o)
    ]
    return sorted(joint, key=lambda s: (s.reveal_at, s.id), reverse=True)


def normalize_my(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """응답 `MyKeepsake` 목록의 `reveal_at` 문자열을 datetime으로 바꾼다(비교용)."""
    return [
        {**d, "reveal_at": instant(d["reveal_at"]) if d["reveal_at"] is not None else None}
        for d in items
    ]


def keepsake_pairs(items: list[dict[str, Any]], state: str | None = None) -> list[tuple[str, int]]:
    return [(d["object_type"], d["year"]) for d in items if state is None or d["state"] == state]


class AzWorld:
    """시즌·질문·답을 계약 밖(SQL)에서 넣고 기대값 계산용으로 기억한다."""

    def __init__(self, api: AnswerApi, make: Factory, engine: Any) -> None:
        self.api = api
        self.make = make
        self.engine = engine
        self.seasons: dict[str, SeasonM] = {}
        self.answers: list[AnswerM] = []
        self._tick = 0

    @property
    def now(self) -> datetime:
        return self.api.clock()

    def person(self, prefix: str) -> Person:
        return self.api.person(f"{prefix}{secrets.token_hex(3)}")

    async def season(
        self,
        name: str,
        owner: Person | str | None,
        reveal_at: datetime,
        *,
        object_type: str = "tree",
        visibility: str = "link",
        deleted: bool = False,
        closed: bool = False,
        fixed: bool = False,
        ownerless: bool = False,
        states: list[str] | None = None,
    ) -> SeasonM:
        """시즌 하나. `states`는 질문마다의 상태(기본 보이는 질문 둘)."""
        states = states if states is not None else ["visible", "visible"]
        if owner is None:
            owner_id = str((await self.make.user()).id)
        else:
            owner_id = owner.user_id if isinstance(owner, Person) else owner
        title = f"아지트시즌-{name}-{uuid.uuid4().hex[:10]}"
        code = marked_invite_code()
        kw: dict[str, Any] = {
            "object_type": object_type,
            "visibility": visibility,
            "invite_code": code,
        }
        at = self.now - timedelta(days=400)
        if deleted:
            kw["deleted_at"] = at
        if closed:
            kw["closed_at"] = at
        if fixed:
            kw["roster_fixed_at"] = at
        row = await self.make.season(
            SimpleNamespace(id=uuid.UUID(owner_id)), reveal_at=reveal_at, title=title, **kw
        )
        qids: list[str] = []
        qstates: dict[str, str] = {}
        for i, st in enumerate(states, start=1):
            q = await self.make.question(row, position=i, text=f"질문{i}-{name}", state=st)
            qids.append(str(q.id))
            qstates[str(q.id)] = st
        if ownerless:
            from sqlalchemy import text

            async with self.engine.begin() as conn:
                await conn.execute(
                    text("UPDATE seasons SET owner_user_id = NULL WHERE id = :id"), {"id": row.id}
                )
        spec = SeasonM(
            name=name,
            id=str(row.id),
            title=title,
            code=code,
            reveal_at=reveal_at,
            object_type=object_type,
            visibility=visibility,
            owner_id=None if ownerless else owner_id,
            deleted=deleted,
            closed=closed,
            fixed=fixed,
            question_ids=qids,
            question_states=qstates,
        )
        self.seasons[name] = spec
        return spec

    async def answer(
        self,
        season: str,
        question_index: int,
        p: Person,
        *,
        private: bool = False,
        name: str | None = None,
    ) -> AnswerM:
        from sqlalchemy import insert

        # isort: split
        from app.db.models import Answer

        s = self.seasons[season]
        qid = s.question_ids[question_index]
        self._tick += 1
        created = datetime(2020, 1, 1, tzinfo=SEOUL) + timedelta(seconds=self._tick)
        body = f"AZITBODY-{uuid.uuid4().hex}"
        aid = uuid.uuid4()
        async with self.engine.begin() as conn:
            await conn.execute(
                insert(Answer).values(
                    id=aid,
                    question_id=uuid.UUID(qid),
                    user_id=uuid.UUID(p.user_id),
                    author_nickname=p.nickname or "벌크",
                    body=body,
                    created_at=created,
                    is_private=private,
                )
            )
        a = AnswerM(
            name=name or f"{season}-{question_index}-{p.user_id[:6]}",
            id=str(aid),
            season=season,
            question_id=qid,
            user_id=p.user_id,
            private=private,
            body=body,
            created_at=created,
        )
        self.answers.append(a)
        return a

    async def set_private(self, a: AnswerM, value: bool) -> None:
        from sqlalchemy import text

        async with self.engine.begin() as conn:
            await conn.execute(
                text("UPDATE answers SET is_private = :v WHERE id = :id"),
                {"v": value, "id": uuid.UUID(a.id)},
            )
        a.private = value

    async def set_deleted(self, s: SeasonM) -> None:
        from sqlalchemy import text

        async with self.engine.begin() as conn:
            await conn.execute(
                text("UPDATE seasons SET deleted_at = :t WHERE id = :id"),
                {"t": self.now, "id": uuid.UUID(s.id)},
            )
        s.deleted = True

    def forget_answer(self, answer_id: str) -> None:
        self.answers = [a for a in self.answers if a.id != answer_id]

    def forget_answers_of(self, user_id: str) -> None:
        self.answers = [a for a in self.answers if a.user_id != user_id]

    # 기대값
    def my(self, p: Person) -> list[dict[str, Any]]:
        return expected_my_keepsakes(self.seasons, self.answers, p.user_id, self.now)

    def received(self, p: Person) -> list[dict[str, Any]]:
        return expected_received(self.seasons, self.answers, p.user_id, self.now)

    def joint(self, v: Person, o: Person) -> list[SeasonM]:
        return expected_joint(self.seasons, self.answers, v.user_id, o.user_id, self.now)


# ---------------------------------------------------------------- HTTP


def my_azit(
    api: AnswerApi, token: str | None, *, query: str | None = None, authorization: str | None = None
) -> httpx.Response:
    url = "/me/azit" + (("?" + query) if query else "")
    return api._keep(api.client.get(url, headers=_auth_headers(token, authorization)))


def assert_my_azit_body(body: object) -> dict[str, Any]:
    assert isinstance(body, dict), body
    assert set(body) == MY_AZIT_KEYS, sorted(body)
    assert isinstance(body["bubbles"], list), body
    assert all(isinstance(b, str) for b in body["bubbles"]), body
    if body["nickname"] is None:
        assert body["icon"] is None, body
        assert body["bubbles"] == [], body
    else:
        assert isinstance(body["nickname"], str), body
        assert_icon(body["icon"])
    assert isinstance(body["keepsakes"], list), body
    for k in body["keepsakes"]:
        assert isinstance(k, dict) and set(k) == MY_KEEPSAKE_KEYS, k
        assert isinstance(k["object_type"], str), k
        assert type(k["year"]) is int, k
        assert k["state"] in ("received", "upcoming"), k
        if k["state"] == "received":
            assert k["reveal_at"] is None, k
            if k["sole_answer_id"] is not None:
                assert str(uuid.UUID(k["sole_answer_id"])) == k["sole_answer_id"], k
        else:
            assert isinstance(k["reveal_at"], str), k
            instant(k["reveal_at"])
            assert k["sole_answer_id"] is None, k
    pairs = keepsake_pairs(body["keepsakes"])
    assert len(pairs) == len(set(pairs)), "(object_type, year)가 같은 항목이 둘"
    return body


def my_azit_ok(api: AnswerApi, p: Person) -> dict[str, Any]:
    r = my_azit(api, p.token)
    assert r.status_code == 200, r.text
    return assert_my_azit_body(r.json())


def azit(
    api: AnswerApi,
    token: str | None,
    nickname: str,
    *,
    limit: str | int | None = None,
    cursor: str | None = None,
    query: str | None = None,
    authorization: str | None = None,
) -> httpx.Response:
    """`GET /azits/{nickname}`. 닉네임은 퍼센트 인코딩해 경로 조각 하나로 보낸다."""
    url = f"/azits/{quote(nickname, safe='')}" + query_string(query, limit=limit, cursor=cursor)
    return api._keep(api.client.get(url, headers=_auth_headers(token, authorization)))


def assert_azit_body(body: object, *, limit: int = 50) -> dict[str, Any]:
    assert isinstance(body, dict), body
    assert set(body) == AZIT_KEYS, sorted(body)
    assert isinstance(body["nickname"], str), body
    assert_icon(body["icon"])
    assert isinstance(body["bubbles"], list), body
    assert all(isinstance(b, str) for b in body["bubbles"]), body
    assert isinstance(body["keepsakes"], list), body
    for k in body["keepsakes"]:
        assert isinstance(k, dict) and set(k) == KEEPSAKE_KEYS, k
        assert isinstance(k["object_type"], str), k
        assert type(k["year"]) is int, k
        assert k["state"] == "received", k
        assert k["reveal_at"] is None, k
    pairs = keepsake_pairs(body["keepsakes"])
    assert len(pairs) == len(set(pairs)), "(object_type, year)가 같은 항목이 둘"
    assert isinstance(body["seasons"], list), body
    assert len(body["seasons"]) <= limit
    for s in body["seasons"]:
        assert isinstance(s, dict) and set(s) == JOINT_SEASON_KEYS, s
        assert isinstance(s["title"], str), s
        instant(s["reveal_at"])
        assert DISPLAY_INVITE_CODE.match(s["invite_code"]), s
    assert_page_cursor(body["next_cursor"], body["seasons"])
    return body


def azit_ok(
    api: AnswerApi,
    p: Person,
    nickname: str,
    *,
    limit: str | int | None = None,
    cursor: str | None = None,
) -> dict[str, Any]:
    r = azit(api, p.token, nickname, limit=limit, cursor=cursor)
    assert r.status_code == 200, r.text
    return assert_azit_body(r.json(), limit=int(limit) if limit is not None else 50)


def azit_all(
    api: AnswerApi, p: Person, nickname: str, *, limit: str | int | None = None
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """`next_cursor`를 따라 끝까지. (모든 페이지의 seasons, 첫 페이지 본문)을 돌려준다.

    페이지마다 `keepsakes`·`nickname`·`icon`·`bubbles`(#552)가 같은지(페이지와 상관없이 전부)
    확인한다.
    """
    out: list[dict[str, Any]] = []
    first: dict[str, Any] | None = None
    cursor: str | None = None
    for _ in range(MAX_PAGES):
        body = azit_ok(api, p, nickname, limit=limit, cursor=cursor)
        if first is None:
            first = body
        else:
            for key in ("nickname", "icon", "keepsakes", "bubbles"):
                assert body[key] == first[key], (key, body[key], first[key])
        out.extend(body["seasons"])
        cursor = body["next_cursor"]
        if cursor is None:
            codes = [s["invite_code"] for s in out]
            assert len(codes) == len(set(codes)), "이어 받는 중 같은 시즌이 두 번 왔다"
            assert first is not None
            return out, first
    raise AssertionError(f"{MAX_PAGES} 페이지를 넘어도 next_cursor가 끝나지 않는다")


def joint_view(s: SeasonM) -> dict[str, Any]:
    """기대하는 `JointSeason`(reveal_at은 datetime)."""
    return {"title": s.title, "reveal_at": s.reveal_at, "invite_code": s.display}


def seasons_view(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{**s, "reveal_at": instant(s["reveal_at"])} for s in items]


# ---------------------------------------------------------------- SQL


def sql_texts(captured: list[Captured]) -> list[str]:
    """실행한 SQL 문장 글 목록(순서 포함, 바인드 값 뺌)."""
    return [c.statement for c in captured]


def capture_texts(call: Callable[[], httpx.Response]) -> tuple[httpx.Response, list[Captured]]:
    with capture_app_sql() as captured:
        r = call()
    return r, list(captured)


async def user_secret_values(engine: Any, user_id: str) -> set[str]:
    """그 계정 행의 번호 관련 열 값(암호문·해시)을 문자열로. 열 이름에 `phone`이 든 열."""
    from sqlalchemy import text

    async with engine.connect() as conn:
        rows = (
            (
                await conn.execute(
                    text("SELECT * FROM users WHERE id = :id"), {"id": uuid.UUID(user_id)}
                )
            )
            .mappings()
            .all()
        )
    out: set[str] = set()
    for row in rows:
        for key, value in row.items():
            if "phone" not in key or value is None:
                continue
            if isinstance(value, bytes | bytearray | memoryview):
                raw = bytes(value)
                out.add(raw.decode("utf-8", errors="replace"))
                out.add(raw.hex())
            else:
                out.add(str(value))
    return {v for v in out if len(v) >= 8}


@dataclass
class Markers:
    """찾을 표지와 그 이유."""

    items: dict[str, str] = field(default_factory=dict)

    def add(self, value: str, why: str) -> None:
        if value:
            self.items[value] = why

    def add_time(self, when: datetime, why: str) -> None:
        for form in {str(when), when.isoformat(), str(when.astimezone(SEOUL))}:
            self.items[form] = why
