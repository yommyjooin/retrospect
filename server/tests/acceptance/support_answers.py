"""답 계약(`docs/architecture/contracts/answers.md`) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import asyncio
import itertools
import json
import re
import threading
import unicodedata
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import httpx

from tests.acceptance.support import (
    MAX_PAGES,
    SeasonApi,
    _auth_headers,
    assert_invite_season,
    assert_page_cursor,
    instant,
    new_phone,
    query_string,
)
from tests.acceptance.support_icons import assert_icon, fresh_icon

__all__ = [
    "AFTER",
    "ANSWER_ITEM_KEYS",
    "BEFORE",
    "ONE_US",
    "PARTICIPANT_KEYS",
    "SUMMARY_KEYS",
    "SUMMARY_QUESTION_KEYS",
    "SUMMARY_RESPONSE_KEYS",
    "VIEWER_KEYS",
    "AnswerApi",
    "AnswerAppFactory",
    "Captured",
    "Person",
    "ascii_lower",
    "assert_answer_item",
    "assert_error",
    "assert_season_summary",
    "assert_unauthorized",
    "capture_app_sql",
    "comparable",
    "fetch_rows",
    "is_select",
    "json_bytes",
    "markers_in_rows",
    "nickname_char_is_forbidden",
    "nickname_has_forbidden",
    "nickname_has_visible",
    "nickname_key_0006",
    "nickname_key_of",
    "nickname_precis",
    "nickname_result",
    "replace_bodies",
    "replacement_body",
    "rerun_selects",
    "rerun_selects_per_statement",
    "run_sql",
    "temp_nickname",
]

ONE_US = timedelta(microseconds=1)
BEFORE = "before_reveal"
AFTER = "after_reveal"

# 계약 "답 (`AnswerItem`)": 키는 정확히 이것뿐이다.
# `author_icon`은 #76 2a, `is_private`는 #76 3덩어리.
ANSWER_ITEM_KEYS = frozenset(
    {
        "id",
        "question_id",
        "author_nickname",
        "author_icon",
        "created_at",
        "body",
        "is_mine",
        "is_private",
    }
)


# 계약 #44 "`GET /invites/{code}/summary`": 응답 키와 `SeasonSummary` 키는 정확히 이것뿐이다.
SUMMARY_RESPONSE_KEYS = frozenset({"season", "viewer", "summary"})
SUMMARY_KEYS = frozenset({"questions", "participants"})
# #737(answers 계약 "질문 보태기"): 질문 항목은 정확히 다섯 키다.
SUMMARY_QUESTION_KEYS = frozenset(
    {"question_id", "has_mine", "added_by_nickname", "added_by_me", "locked"}
)
PARTICIPANT_KEYS = frozenset({"nickname", "icon", "is_me"})  # `icon`은 #76 2a
# 시즌 요약 `viewer`: 키는 정확히 이 다섯이다(`reveal_seen`은 #76 3덩어리, `can_contribute`와
# `contribute_closes_at`은 #737). `contribute_closes_at`만 시각 문자열 또는 `null`이다.
# 나머지는 bool이다.
VIEWER_FLAGS = frozenset({"is_owner", "is_participant", "reveal_seen", "can_contribute"})
VIEWER_KEYS = VIEWER_FLAGS | {"contribute_closes_at"}


def assert_season_summary(summary: object) -> dict[str, Any] | None:
    """`SeasonSummary | null` 모양(키 집합과 타입)을 확인하고 돌려준다."""
    if summary is None:
        return None
    assert isinstance(summary, dict), summary
    assert set(summary) == SUMMARY_KEYS, sorted(summary)
    assert isinstance(summary["questions"], list)
    for q in summary["questions"]:
        assert isinstance(q, dict) and set(q) == SUMMARY_QUESTION_KEYS, q
        assert str(uuid.UUID(q["question_id"])) == q["question_id"], q
        assert type(q["has_mine"]) is bool, q
        # #737: 보탠 사람의 지금 닉네임 또는 null. `locked`는 내가 보탠 질문에만 bool이다.
        by = q["added_by_nickname"]
        assert by is None or (isinstance(by, str) and by), q
        assert type(q["added_by_me"]) is bool, q
        if q["added_by_me"]:
            assert type(q["locked"]) is bool, q
            assert isinstance(by, str), q
        else:
            assert q["locked"] is None, q
    assert isinstance(summary["participants"], list)
    for p in summary["participants"]:
        assert isinstance(p, dict) and set(p) == PARTICIPANT_KEYS, p
        assert isinstance(p["nickname"], str), p
        assert_icon(p["icon"])
        assert type(p["is_me"]) is bool, p
    return summary


def assert_error(r: httpx.Response, status: int, code: str) -> None:
    assert r.status_code == status, (status, code, r.status_code, r.text)
    assert r.json() == {"error": code}, r.text


def assert_unauthorized(r: httpx.Response) -> None:
    assert_error(r, 401, "unauthorized")
    assert r.headers.get("www-authenticate") == "Bearer"


def comparable(r: httpx.Response) -> tuple[int, bytes, tuple[tuple[str, str], ...]]:
    """응답을 구분할 수 있는지 비교하기 위한 값(상태, 본문, 헤더).

    `date`와 `x-request-id`(응답마다 새로 만드는 무작위 값, events-and-logs.md "요청 id")는 뺀다.
    `x-request-id`도 정확히 하나 있어야 한다(없는 쪽만 다르게 보이지 않게, 이름은 비교에 남긴다).
    """
    headers = tuple(
        sorted(
            (k.lower(), "<request-id>" if k.lower() == "x-request-id" else v)
            for k, v in r.headers.items()
            if k.lower() != "date"
        )
    )
    return r.status_code, r.content, headers


def assert_answer_item(item: object) -> dict[str, Any]:
    assert isinstance(item, dict), item
    assert set(item) == ANSWER_ITEM_KEYS, sorted(item)
    assert str(uuid.UUID(item["id"])) == item["id"], item["id"]
    assert str(uuid.UUID(item["question_id"])) == item["question_id"], item["question_id"]
    assert isinstance(item["author_nickname"], str), item
    assert_icon(item["author_icon"])
    instant(item["created_at"])
    assert item["body"] is None or isinstance(item["body"], str), item
    assert type(item["is_mine"]) is bool, item
    # #76 3덩어리: `is_private`는 JSON bool.
    # 남의 나만 보는 답은 나오지 않으므로 남의 항목은 늘 false.
    assert type(item["is_private"]) is bool, item
    if not item["is_mine"]:
        assert item["is_private"] is False, item
    return item


# ---------------------------------------------------------------- 닉네임 규칙
#
# 계약 "닉네임 규칙 (RFC 8266 Nickname 프로필을 따른다)"을 문장 그대로 옮긴 것.
# 테스트의 기대값은 이 함수로 계산한다(구현을 보지 않았다).

_SPACES = re.compile(" {2,}")
HANGUL_FILLERS = frozenset({"\u115f", "\u1160", "\u3164", "\uffa0"})
ZWJ = "\u200d"
VS15 = "\ufe0e"
VS16 = "\ufe0f"
# 계약 f54ffe5 "키에서 지우는 글자": 저장은 되고 금지도 아니지만 비교 키에서 지운다.
KEY_REMOVED = frozenset({ZWJ, VS15, VS16})
_FORBIDDEN_CATEGORIES = frozenset({"Cc", "Cf", "Co", "Zl", "Zp", "Cs", "Cn"})
# 계약 f54ffe5의 Default_Ignorable_Code_Point 고정 목록(양 끝 포함).
DEFAULT_IGNORABLE_RANGES: tuple[tuple[int, int], ...] = (
    (0x00AD, 0x00AD),
    (0x034F, 0x034F),
    (0x061C, 0x061C),
    (0x115F, 0x1160),
    (0x17B4, 0x17B5),
    (0x180B, 0x180F),
    (0x200B, 0x200F),
    (0x202A, 0x202E),
    (0x2060, 0x206F),
    (0x3164, 0x3164),
    (0xFE00, 0xFE0F),
    (0xFEFF, 0xFEFF),
    (0xFFA0, 0xFFA0),
    (0xFFF0, 0xFFF8),
    (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A),
    (0xE0000, 0xE0FFF),
)
BRAILLE_BLANK = "\u2800"


def is_default_ignorable(c: str) -> bool:
    o = ord(c)
    return any(a <= o <= b for a, b in DEFAULT_IGNORABLE_RANGES)


def is_noncharacter(c: str) -> bool:
    o = ord(c)
    return 0xFDD0 <= o <= 0xFDEF or (o & 0xFFFE) == 0xFFFE


def nickname_precis(value: str) -> str:
    """정리: (1) NFKC (2) `Zs`를 U+0020으로 (3) 앞뒤 U+0020 제거 (4) 연속 U+0020을 하나로."""
    v = unicodedata.normalize("NFKC", value)
    v = "".join(" " if unicodedata.category(c) == "Zs" else c for c in v)
    v = v.strip(" ")
    return _SPACES.sub(" ", v)


def nickname_char_is_forbidden(c: str) -> bool:
    """계약 "금지 글자" 한 글자 판정. "키에서 지우는 글자" 3개는 허용."""
    if c in KEY_REMOVED:
        return False
    return (
        unicodedata.category(c) in _FORBIDDEN_CATEGORIES
        or c in HANGUL_FILLERS
        or is_default_ignorable(c)
        or is_noncharacter(c)
        or c == BRAILLE_BLANK
    )


def nickname_has_forbidden(cleaned: str) -> bool:
    return any(nickname_char_is_forbidden(c) for c in cleaned)


def nickname_has_visible(cleaned: str) -> bool:
    """계약 "보이는 글자": 일반 범주 `L*`, `N*`, `P*`, `S*`인 글자가 하나 이상."""
    return any(unicodedata.category(c)[0] in "LNPS" for c in cleaned)


def nickname_result(value: str) -> str | None:
    """`PUT /me/nickname`에 보낸 문자열의 저장 값. `400 invalid_nickname`이면 `None`."""
    cleaned = nickname_precis(value)
    if not 1 <= len(cleaned) <= 20 or nickname_has_forbidden(cleaned):
        return None
    if not nickname_has_visible(cleaned) or nickname_key_of(cleaned) == "":
        return None
    return cleaned


def nickname_key_of(nickname: str) -> str:
    """계약 `nickname_key_of`(#76 2b, 0f09585): 정리한 값에 `str.lower()`, 그다음 "키에서 지우는
    글자"와 U+0020을 지운 값."""
    return "".join(c for c in nickname.lower() if c not in KEY_REMOVED and c != " ")


def nickname_key_0006(nickname: str) -> str:
    """마이그레이션 0006·0009 규칙의 `nickname_key`: `str.lower()`, "키에서 지우는 글자"만 지운 값.

    U+0020은 지우지 않는다. 0010 `downgrade`가 키를 이 규칙으로 되돌린다.
    """
    return "".join(c for c in nickname.lower() if c not in KEY_REMOVED)


_ASCII_UPPER = str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")


def ascii_lower(value: str) -> str:
    """마이그레이션 0005 규칙의 `nickname_key`: ASCII 대문자 `A`~`Z`만 소문자로 바꾼 값.

    0006 `downgrade`가 키를 이 규칙으로 되돌린다.
    """
    return value.translate(_ASCII_UPPER)


_temp_names = itertools.count()


def temp_nickname() -> str:
    """처음 짓기용 임시 닉네임. 테스트가 쓰는 다른 이름과 겹치지 않는다(`임시` + 번호)."""
    return f"임시{next(_temp_names)}"


@dataclass
class Person:
    """로그인한 계정 하나. 같은 번호로 다시 로그인하면 같은 계정이다."""

    phone: str
    token: str
    user_id: str
    nickname: str | None = None
    extra_tokens: list[str] = field(default_factory=list)
    icon: dict[str, int] | None = None


class AnswerApi(SeasonApi):
    """`/me/nickname`, `/me/profile`, `/me/icon-candidates`, `/invites/{code}/summary`,
    `/invites/{code}/answers`, `/answers/{id}`."""

    # ---------------------------------------------------------------- 계정

    def person(
        self,
        nickname: str | None = None,
        *,
        phone: str | None = None,
        icon: dict[str, int] | None = None,
    ) -> Person:
        """새 번호로 로그인하고, `nickname`이 있으면 `POST /me/profile`로 처음 짓는다(201 확인).

        아이콘을 주지 않으면 아직 아무도 안 쓰는 아이콘(`fresh_icon`)을 쓴다(#76 2a).
        """
        phone = phone or new_phone()
        token, user_id = self.login_user(phone)
        p = Person(phone=phone, token=token, user_id=user_id)
        if nickname is not None:
            chosen = icon if icon is not None else fresh_icon()
            r = self.post_profile(token, {"nickname": nickname, "icon": chosen})
            assert r.status_code == 201, r.text
            p.nickname = r.json()["nickname"]
            p.icon = r.json()["icon"]
        return p

    def relogin(self, p: Person) -> Person:
        """같은 번호로 다시 로그인해 지금 시계 기준 새 세션을 받는다."""
        token, user_id = self.login_user(p.phone)
        assert user_id == p.user_id, "같은 번호는 같은 계정"
        p.token = token
        return p

    # ---------------------------------------------------------------- /me/nickname

    def get_nickname(
        self, token: str | None, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.get("/me/nickname", headers=_auth_headers(token, authorization))
        )

    def put_nickname(
        self, token: str | None, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.put("/me/nickname", json=body, headers=_auth_headers(token, authorization))
        )

    def put_nickname_raw(
        self, token: str | None, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(self.client.put("/me/nickname", content=content, headers=headers))

    # ---------------------------------------------------------------- /me/profile (#76 2a)

    def get_profile(self, token: str | None, *, authorization: str | None = None) -> httpx.Response:
        return self._keep(
            self.client.get("/me/profile", headers=_auth_headers(token, authorization))
        )

    def post_profile(
        self, token: str | None, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.post("/me/profile", json=body, headers=_auth_headers(token, authorization))
        )

    def post_profile_raw(
        self, token: str | None, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(self.client.post("/me/profile", content=content, headers=headers))

    def icon_candidates(
        self, token: str | None, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.post("/me/icon-candidates", headers=_auth_headers(token, authorization))
        )

    def nickname_suggestions(
        self, token: str | None, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        """`POST /me/nickname-suggestions`(#76 2b)."""
        return self._keep(
            self.client.post(
                "/me/nickname-suggestions", json=body, headers=_auth_headers(token, authorization)
            )
        )

    def nickname_suggestions_raw(
        self, token: str | None, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(
            self.client.post("/me/nickname-suggestions", content=content, headers=headers)
        )

    # ---------------------------------------------------------------- 시즌

    def new_season(
        self,
        owner: Person,
        questions: list[Any] | None = None,
        *,
        reveal_at: datetime | None = None,
        **overrides: Any,
    ) -> dict[str, Any]:
        """`POST /seasons`로 시즌을 만들고 `SeasonDetail`을 돌려준다(201 확인)."""
        body: dict[str, Any] = {
            "title": "답 테스트 시즌",
            "theme": None,
            "questions": questions if questions is not None else ["올해 고마웠던 순간은?"],
            "reveal_at": (reveal_at or (self.clock() + timedelta(days=2))).isoformat(),
        }
        body.update(overrides)
        r = self.create_season(owner.token, body)
        assert r.status_code == 201, r.text
        season: dict[str, Any] = r.json()["season"]
        return season

    # ---------------------------------------------------------------- 트리

    def summary(
        self, token: str | None, code: str, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.get(f"/invites/{code}/summary", headers=_auth_headers(token, authorization))
        )

    def summary_ok(self, p: Person, code: str) -> dict[str, Any]:
        """`GET /invites/{code}/summary` 200과 모양(`season`, `viewer`, `summary`)을 확인한다."""
        r = self.summary(p.token, code)
        assert r.status_code == 200, r.text
        body: dict[str, Any] = r.json()
        assert set(body) == SUMMARY_RESPONSE_KEYS, sorted(body)
        assert_invite_season(body["season"])
        assert set(body["viewer"]) == VIEWER_KEYS, body["viewer"]
        for key in VIEWER_FLAGS:
            assert type(body["viewer"][key]) is bool, body["viewer"]
        if body["viewer"]["can_contribute"]:
            # #737: 보탤 수 있는 계정은 시즌 주인이 아닌 참여자다(그래서 요약을 받는다).
            assert body["viewer"]["is_participant"] is True, body["viewer"]
            assert body["viewer"]["is_owner"] is False, body["viewer"]
            assert body["summary"] is not None, body
            # 마감은 공개일보다 늦지 않다. 보탤 수 없으면 `null`이다.
            closes = instant(body["viewer"]["contribute_closes_at"])
            assert closes <= instant(body["season"]["reveal_at"]), body
        else:
            assert body["viewer"]["contribute_closes_at"] is None, body["viewer"]
        assert_season_summary(body["summary"])
        if body["summary"] is not None:
            # 계약: `len(participants)`는 `season.people_count`와 같다.
            assert len(body["summary"]["participants"]) == body["season"]["people_count"], body
        return body

    # ---------------------------------------------------------------- 답 목록 (#44)

    def answers_page(
        self,
        token: str | None,
        code: str,
        *,
        limit: str | int | None = None,
        cursor: str | None = None,
        question_id: str | None = None,
        query: str | None = None,
        authorization: str | None = None,
    ) -> httpx.Response:
        """`GET /invites/{code}/answers`. `query`를 주면 쿼리 문자열을 그대로 붙인다."""
        url = f"/invites/{code}/answers" + query_string(
            query, question_id=question_id, limit=limit, cursor=cursor
        )
        return self._keep(self.client.get(url, headers=_auth_headers(token, authorization)))

    def answers_ok(
        self,
        p: Person,
        code: str,
        *,
        limit: str | int | None = None,
        cursor: str | None = None,
        question_id: str | None = None,
    ) -> dict[str, Any]:
        """답 목록 한 페이지. 200과 모양(`answers`, `next_cursor`)을 확인한다."""
        r = self.answers_page(p.token, code, limit=limit, cursor=cursor, question_id=question_id)
        assert r.status_code == 200, r.text
        body: dict[str, Any] = r.json()
        assert set(body) == {"answers", "next_cursor"}, sorted(body)
        assert isinstance(body["answers"], list)
        for item in body["answers"]:
            assert_answer_item(item)
        assert_page_cursor(body["next_cursor"], body["answers"])
        assert len(body["answers"]) <= (int(limit) if limit is not None else 50)
        return body

    def answers_all(
        self,
        p: Person,
        code: str,
        *,
        question_id: str | None = None,
        limit: str | int | None = None,
    ) -> list[dict[str, Any]]:
        """`next_cursor`를 따라 끝까지 받은 답 전부. 같은 답이 두 번 오면 실패한다."""
        out: list[dict[str, Any]] = []
        cursor: str | None = None
        for _ in range(MAX_PAGES):
            body = self.answers_ok(p, code, limit=limit, cursor=cursor, question_id=question_id)
            out.extend(body["answers"])
            cursor = body["next_cursor"]
            if cursor is None:
                ids = [a["id"] for a in out]
                assert len(ids) == len(set(ids)), "이어 받는 중 같은 답이 두 번 왔다"
                return out
        raise AssertionError(f"{MAX_PAGES} 페이지를 넘어도 next_cursor가 끝나지 않는다")

    # ---------------------------------------------------------------- 답

    def post_answer(
        self, token: str | None, code: str, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.post(
                f"/invites/{code}/answers", json=body, headers=_auth_headers(token, authorization)
            )
        )

    def post_answer_raw(
        self, token: str | None, code: str, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(
            self.client.post(f"/invites/{code}/answers", content=content, headers=headers)
        )

    def answer(self, p: Person, code: str, question_id: str, body: str) -> dict[str, Any]:
        """답을 걸고 `AnswerItem`을 돌려준다(201 확인)."""
        r = self.post_answer(p.token, code, {"question_id": question_id, "body": body})
        assert r.status_code == 201, r.text
        payload = r.json()
        assert set(payload) == {"answer"}, payload
        return assert_answer_item(payload["answer"])

    def patch_answer(
        self,
        token: str | None,
        answer_id: str,
        body: object,
        *,
        authorization: str | None = None,
    ) -> httpx.Response:
        return self._keep(
            self.client.patch(
                f"/answers/{answer_id}", json=body, headers=_auth_headers(token, authorization)
            )
        )

    def patch_answer_raw(
        self, token: str | None, answer_id: str, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(
            self.client.patch(f"/answers/{answer_id}", content=content, headers=headers)
        )

    def delete_answer(
        self, token: str | None, answer_id: str, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.delete(f"/answers/{answer_id}", headers=_auth_headers(token, authorization))
        )

    def set_private(self, p: Person, answer_id: str, value: bool) -> dict[str, Any]:
        """`PATCH /answers/{id}` `{"is_private": value}`(#76 3덩어리).

        200을 확인하고 항목을 준다.
        """
        r = self.patch_answer(p.token, answer_id, {"is_private": value})
        assert r.status_code == 200, r.text
        payload = r.json()
        assert set(payload) == {"answer"}, payload
        item = assert_answer_item(payload["answer"])
        assert item["is_private"] is value, item
        return item

    # ---------------------------------------------------------------- 연출 본 기록 (#76 3덩어리)

    def reveal_seen(
        self,
        token: str | None,
        code: str,
        *,
        authorization: str | None = None,
        content: bytes | None = None,
    ) -> httpx.Response:
        """`POST /invites/{code}/reveal-seen`. 요청 본문은 서버가 보지 않는다."""
        headers = _auth_headers(token, authorization)
        if content is not None:
            headers = {"Content-Type": "application/json", **headers}
        return self._keep(
            self.client.post(f"/invites/{code}/reveal-seen", content=content, headers=headers)
        )


AnswerAppFactory = Callable[..., AnswerApi]
"""`answer_app_factory` 픽스처의 타입: `(*, app_clock=None, sms_sender=None) -> AnswerApi`."""


# ---------------------------------------------------------------- 앱이 실행한 SQL 잡기
#
# 앱은 `create_app` 안에서 자기 엔진을 만든다. 계약에 그 엔진을 꺼내는 이름이 없으므로
# SQLAlchemy `Engine` 클래스 전체에 `before_cursor_execute`를 건다(모든 엔진 인스턴스에 적용).
# 잡는 동안에는 테스트가 다른 SQL을 실행하지 않는다.


@dataclass(frozen=True)
class Captured:
    statement: str
    parameters: Any
    executemany: bool


@contextmanager
def capture_app_sql() -> Iterator[list[Captured]]:
    from sqlalchemy import event
    from sqlalchemy.engine import Engine

    captured: list[Captured] = []
    lock = threading.Lock()

    def before(
        conn: Any, cursor: Any, statement: str, parameters: Any, context: Any, executemany: bool
    ) -> None:
        with lock:
            captured.append(Captured(statement, parameters, executemany))

    event.listen(Engine, "before_cursor_execute", before)
    try:
        yield captured
    finally:
        event.remove(Engine, "before_cursor_execute", before)


def is_select(statement: str) -> bool:
    head = statement.lstrip().lstrip("(").lstrip().upper()
    return head.startswith(("SELECT", "WITH"))


def _param_sets(c: Captured) -> list[tuple[Any, ...]]:
    params = c.parameters
    if params is None:
        return [()]
    if isinstance(params, dict):
        raise AssertionError(f"이름 있는 파라미터는 asyncpg 드라이버 문장으로 볼 수 없음: {c}")
    if c.executemany:
        return [tuple(p) for p in params]
    return [tuple(params)]


async def rerun_selects(engine: Any, captured: list[Captured]) -> list[list[Any]]:
    """잡은 SELECT를 같은 파라미터로 **별도 연결**에서 asyncpg로 다시 실행해 결과 행을 돌려준다."""
    rows: list[list[Any]] = []
    async with engine.connect() as conn:
        raw = await conn.get_raw_connection()
        driver = raw.driver_connection
        for c in captured:
            if not is_select(c.statement):
                continue
            for params in _param_sets(c):
                for record in await driver.fetch(c.statement, *params):
                    rows.append(list(record.values()))
        await conn.rollback()
    return rows


def _strings_in(value: Any) -> Iterator[str]:
    if value is None:
        return
    if isinstance(value, str):
        yield value
    elif isinstance(value, bytes | bytearray | memoryview):
        yield bytes(value).decode("utf-8", errors="replace")
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from _strings_in(k)
            yield from _strings_in(v)
    elif isinstance(value, list | tuple | set | frozenset):
        for v in value:
            yield from _strings_in(v)
    elif hasattr(value, "values") and callable(value.values):  # asyncpg Record (복합 타입)
        for v in value.values():
            yield from _strings_in(v)
    else:
        yield str(value)


def markers_in_rows(rows: list[list[Any]], markers: set[str]) -> set[str]:
    found: set[str] = set()
    for row in rows:
        for s in _strings_in(row):
            found |= {m for m in markers if m in s}
    return found


def _freeze(value: Any) -> Any:
    if isinstance(value, dict):
        return tuple(sorted((repr(k), _freeze(v)) for k, v in value.items()))
    if isinstance(value, list | tuple | set | frozenset):
        return tuple(_freeze(v) for v in value)
    if isinstance(value, bytearray | memoryview):
        return bytes(value)
    if hasattr(value, "values") and callable(value.values):
        return tuple(_freeze(v) for v in value.values())
    return value


async def rerun_selects_per_statement(engine: Any, captured: list[Captured]) -> list[list[str]]:
    """잡은 SELECT를 별도 연결에서 다시 실행한다. 문장마다 결과 행을 정렬된 목록으로 돌려준다.

    UPDATE 뒤에는 ORDER BY 없는 SELECT의 행 순서가 바뀔 수 있어 행 순서는 비교에서 뺀다.
    """
    per_statement: list[list[str]] = []
    async with engine.connect() as conn:
        raw = await conn.get_raw_connection()
        driver = raw.driver_connection
        for c in captured:
            if not is_select(c.statement):
                continue
            for params in _param_sets(c):
                records = await driver.fetch(c.statement, *params)
                per_statement.append(sorted(repr(_freeze(list(r.values()))) for r in records))
        await conn.rollback()
    return per_statement


def replacement_body(old: str) -> str:
    """첫 글자, 끝 글자, 길이, 해시가 모두 old와 다른 본문. 1~2000자 안."""
    target = len(old) + 1 if len(old) < 2000 else len(old) - 1
    base = (f"~바뀐본문-{uuid.uuid4().hex}-" + "q" * target)[: target - 1]
    new = base + "!"
    assert new[0] != old[0] and new[-1] != old[-1] and len(new) != len(old)
    assert new[:3] != old[:3] and new[-3:] != old[-3:]
    assert 1 <= len(new) <= 2000
    return new


async def replace_bodies(engine: Any, bodies: dict[str, str], names: set[str]) -> None:
    """이름으로 고른 답의 본문을 별도 연결에서 바꾸고 커밋한다. `bodies`도 새 값으로 갱신."""
    from sqlalchemy import update

    # isort: split
    from app.db.models import Answer

    async with engine.begin() as conn:
        for name in sorted(names):
            old = bodies[name]
            new = replacement_body(old)
            result = await conn.execute(update(Answer).where(Answer.body == old).values(body=new))
            assert result.rowcount == 1, f"테스트 데이터 오류: {name} 답을 찾지 못함"
            bodies[name] = new


def json_bytes(obj: object) -> bytes:
    """JSON 바이트. 짝 없는 서로게이트를 `\\ud800` 이스케이프로 그대로 보낼 때 쓴다."""
    return json.dumps(obj, ensure_ascii=True).encode("ascii")


def run_sql(url: str, statement: str, params: dict[str, Any] | None = None) -> None:
    """동기 테스트(hypothesis 예시 안)에서 SQL 한 문장을 새 엔진으로 실행하고 커밋한다.

    이벤트 루프가 돌지 않는 스레드(동기 테스트)에서만 부른다.
    """
    from sqlalchemy import text

    # isort: split
    from app.db.session import create_engine

    async def go() -> None:
        eng = create_engine(url)
        try:
            async with eng.begin() as conn:
                await conn.execute(text(statement), params or {})
        finally:
            await eng.dispose()

    asyncio.run(go())


def fetch_rows(url: str, statement: str, params: dict[str, Any] | None = None) -> list[Any]:
    """동기 테스트(hypothesis 예시 안)에서 SELECT 한 문장을 새 엔진으로 실행해 행을 돌려준다."""
    from sqlalchemy import text

    # isort: split
    from app.db.session import create_engine

    async def go() -> list[Any]:
        eng = create_engine(url)
        try:
            async with eng.connect() as conn:
                return [tuple(r) for r in await conn.execute(text(statement), params or {})]
        finally:
            await eng.dispose()

    return asyncio.run(go())
