"""닉네임 보강(#76 2b) 인수 테스트 도우미.

계약: `docs/architecture/contracts/answers.md` "닉네임 규칙"(비교 키에서 U+0020을 뺌), "막는 이름",
"데이터"(`nickname_change_tickets`(#487), `nickname_holds`, 0010), "`PUT /me/nickname`",
"`POST /me/nickname-suggestions`" (0f09585, 12-06 대표 승인).

기대값은 계약 문장을 그대로 옮긴 이 모듈의 함수로 계산한다(구현을 보지 않았다).
목록 파일(`server/app/nickname_words.toml`)은 계약이 정한 목록이다. 테스트는 계약이 "반드시 있는
것"으로 든 낱말만 이름으로 쓰고, 나머지 낱말은 파일에서 읽은 값으로만 다룬다.
"""

from __future__ import annotations

import tomllib
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import httpx

from tests.acceptance.support import SERVER_DIR
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    nickname_key_of,
    nickname_precis,
    nickname_result,
)
from tests.acceptance.support_icons import fresh_icon, icon_columns

__all__ = [
    "DAYS_30",
    "REQUIRED_WORDS",
    "WORDS_FILE",
    "WORD_LISTS",
    "Words",
    "active_holds",
    "assert_suggestions",
    "hold_rows",
    "insert_holds",
    "insert_named_users",
    "is_blocked",
    "key_owners",
    "load_words",
    "nickname_tickets",
    "profile_now",
    "put_ok",
    "set_nickname_tickets",
    "word_key",
]

# 계약 "PUT /me/nickname": 잡아 두는 "30일"은 정확히 30 x 86400초다.
DAYS_30 = timedelta(seconds=30 * 86400)

WORDS_FILE = SERVER_DIR / "app" / "nickname_words.toml"
WORD_LISTS = (
    "impersonation_exact",
    "impersonation_contains",
    "profanity",
    "profanity_allow",
    "modifiers",
    "nouns",
)
# 계약 "막는 이름": 목록에 반드시 있는 것.
REQUIRED_WORDS: dict[str, tuple[str, ...]] = {
    "impersonation_exact": ("나",),
    "impersonation_contains": ("운영자", "관리자", "Retrospect", "탈퇴한 사용자"),
    "profanity": ("시발", "rape"),
    "profanity_allow": ("시발점", "grape"),
}


def word_key(word: str) -> str:
    """계약: 각 낱말은 그 낱말의 `nickname_key_of` 값으로 맞춘다."""
    return nickname_key_of(nickname_precis(word))


@dataclass(frozen=True)
class Words:
    """목록 파일 6개 배열(파일에 쓴 그대로)."""

    lists: Mapping[str, tuple[str, ...]]

    def keys(self, name: str) -> set[str]:
        return {word_key(w) for w in self.lists[name]}

    @property
    def modifiers(self) -> tuple[str, ...]:
        return self.lists["modifiers"]

    @property
    def nouns(self) -> tuple[str, ...]:
        return self.lists["nouns"]


def load_words() -> Words:
    with WORDS_FILE.open("rb") as f:
        data = tomllib.load(f)
    lists: dict[str, tuple[str, ...]] = {}
    for name in WORD_LISTS:
        value = data[name]
        assert isinstance(value, list), name
        assert all(isinstance(w, str) for w in value), name
        lists[name] = tuple(value)
    return Words(lists)


def _occurrences(text: str, word: str) -> Iterable[tuple[int, int]]:
    """`word`가 `text`에 나타나는 모든 자리(겹치는 자리 포함). (시작, 끝)."""
    if not word:
        return
    start = text.find(word)
    while start != -1:
        yield start, start + len(word)
        start = text.find(word, start + 1)


def blocked_key(k: str, words: Words) -> bool:
    """계약 "막는 이름" 1-3. `k`는 정리한 닉네임의 비교 키."""
    if k in words.keys("impersonation_exact"):
        return True
    if any(w and w in k for w in words.keys("impersonation_contains")):
        return True
    allowed = [span for w in words.keys("profanity_allow") for span in _occurrences(k, w)]
    for p in words.keys("profanity"):
        for s, e in _occurrences(k, p):
            if not any(a <= s and e <= b for a, b in allowed):
                return True
    return False


def is_blocked(nickname: str, words: Words) -> bool:
    return blocked_key(nickname_key_of(nickname_precis(nickname)), words)


def acceptable(nickname: str, words: Words) -> bool:
    """닉네임 규칙을 통과하고 막는 이름이 아니다."""
    return nickname_result(nickname) is not None and not is_blocked(nickname, words)


# ---------------------------------------------------------------- API


def put_ok(
    api: AnswerApi, p: Person, nickname: str, *, changeable_after: bool | None = None
) -> str:
    """`PUT /me/nickname` 200. 응답은 `{"nickname", "nickname_changeable"}`(#487).

    `changeable_after`를 주면 `nickname_changeable`이 그 값인지도 본다.
    """
    r = api.put_nickname(p.token, {"nickname": nickname})
    assert r.status_code == 200, (nickname, r.status_code, r.text)
    body = r.json()
    assert set(body) == {"nickname", "nickname_changeable"}, body
    assert body["nickname"] == nickname_result(nickname), r.text
    assert type(body["nickname_changeable"]) is bool, body
    if changeable_after is not None:
        assert body["nickname_changeable"] is changeable_after, body
    p.nickname = r.json()["nickname"]
    saved: str = r.json()["nickname"]
    return saved


def profile_now(api: AnswerApi, p: Person) -> dict[str, Any]:
    """`GET /me/profile` 200. 키가 정확히 넷인지 본다(`icon_changeable`은 #487)."""
    r = api.get_profile(p.token)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    assert set(body) == {"nickname", "icon", "nickname_changeable", "icon_changeable"}, body
    return body


def assert_suggestions(r: httpx.Response) -> list[str]:
    """`200 {"suggestions": [str, ...]}`, 0-3개."""
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"suggestions"}, body
    out = body["suggestions"]
    assert isinstance(out, list) and len(out) <= 3, out
    assert all(isinstance(s, str) for s in out), out
    return list(out)


def assert_invalid_nickname(r: httpx.Response) -> None:
    assert_error(r, 400, "invalid_nickname")


# ---------------------------------------------------------------- DB (계약 이름만)


async def nickname_tickets(engine: Any, user_id: str) -> int:
    """`users.nickname_change_tickets`(#487)."""
    from sqlalchemy import text

    async with engine.connect() as conn:
        value = (
            await conn.execute(
                text("SELECT nickname_change_tickets FROM users WHERE id = :id"),
                {"id": uuid.UUID(user_id)},
            )
        ).scalar_one()
    assert type(value) is int, value
    return value


async def set_nickname_tickets(engine: Any, user_id: str, n: int) -> None:
    """닉네임 변경권 장수를 계약 밖에서 정한다(계약: 어느 엔드포인트도 늘리지 않는다)."""
    from sqlalchemy import text

    async with engine.begin() as conn:
        result = await conn.execute(
            text("UPDATE users SET nickname_change_tickets = :n WHERE id = :id"),
            {"n": n, "id": uuid.UUID(user_id)},
        )
        assert result.rowcount == 1


async def hold_rows(engine: Any, user_id: str | None = None) -> dict[str, tuple[str, datetime]]:
    """`nickname_holds`의 행 전부(풀린 행 포함). 비교 키 -> (user_id, release_at)."""
    from sqlalchemy import text

    sql = "SELECT nickname_key, user_id, release_at FROM nickname_holds"
    params: dict[str, Any] = {}
    if user_id is not None:
        sql += " WHERE user_id = :id"
        params["id"] = uuid.UUID(user_id)
    async with engine.connect() as conn:
        rows = (await conn.execute(text(sql), params)).all()
    return {r[0]: (str(r[1]), r[2]) for r in rows}


async def active_holds(
    engine: Any, now: datetime, user_id: str | None = None
) -> dict[str, tuple[str, datetime]]:
    """계약: `clock() < release_at`인 행만 잡아 둔 이름이다."""
    return {k: v for k, v in (await hold_rows(engine, user_id)).items() if now < v[1]}


async def key_owners(engine: Any, now: datetime) -> dict[str, set[str]]:
    """비교 키 -> 그 키를 지금 키나 잡아 둔 키로 가진 계정들."""
    from sqlalchemy import text

    out: dict[str, set[str]] = {}
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text("SELECT nickname_key, id FROM users WHERE nickname_key IS NOT NULL")
            )
        ).all()
    for key, uid in rows:
        out.setdefault(key, set()).add(str(uid))
    for key, (uid, _) in (await active_holds(engine, now)).items():
        out.setdefault(key, set()).add(uid)
    return out


async def insert_named_users(engine: Any, nicknames: list[str], at: datetime) -> list[str]:
    """번호 없는 계정(닉네임·새 규칙 키·아이콘)을 계약 밖에서 한 번에 넣는다. id 목록."""
    from sqlalchemy import text

    ids = [uuid.uuid4() for _ in nicknames]
    rows = []
    for uid, n in zip(ids, nicknames, strict=True):
        rows.append(
            {
                "id": uid,
                "nickname": n,
                "nickname_key": nickname_key_of(n),
                "created_at": at,
                **icon_columns(fresh_icon()),
            }
        )
    if rows:
        cols = list(rows[0])
        sql = f"INSERT INTO users ({', '.join(cols)}) VALUES ({', '.join(':' + c for c in cols)})"  # noqa: S608
        async with engine.begin() as conn:
            await conn.execute(text(sql), rows)
    return [str(i) for i in ids]


async def insert_holds(
    engine: Any, user_id: str, keys: Iterable[str], release_at: datetime
) -> None:
    """`user_id`가 `keys`를 `release_at`까지 잡아 둔 행을 계약 밖에서 넣는다."""
    from sqlalchemy import text

    rows = [{"u": uuid.UUID(user_id), "k": k, "r": release_at} for k in keys]
    if rows:
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO nickname_holds (user_id, nickname_key, release_at) "
                    "VALUES (:u, :k, :r)"
                ),
                rows,
            )
