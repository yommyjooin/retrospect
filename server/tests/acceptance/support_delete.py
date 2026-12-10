"""계정 삭제 계약(`docs/architecture/contracts/accounts-delete.md`) 인수 테스트 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
구현 내부를 가정하지 않는다. 계약에 이름이 나온 것(`users`의 열, `otps`, `auth_phone_states`,
`Season.owner_user_id`, `Answer.user_id`)과 DB 카탈로그만 쓴다.
"""

from __future__ import annotations

import json
import secrets
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import httpx

from tests.acceptance.support import _auth_headers, extract_code
from tests.acceptance.support_answers import AnswerApi, Person, assert_error
from tests.acceptance.support_icons import fresh_icon, icon_columns

__all__ = [
    "DELETE_SMS_WORDS",
    "PREVIEW_KEYS",
    "SEC",
    "AccountFootprint",
    "DeleteApi",
    "DeleteAppFactory",
    "account_footprint",
    "all_rows",
    "assert_429",
    "assert_invalid_code",
    "footprint_left",
    "insert_answer",
    "season_row",
    "user_row",
    "uuid_rows",
]

SEC = timedelta(seconds=1)

# 계약 `POST /me/delete/otp`: 문자 본문에 이 글자가 그대로 들어간다.
DELETE_SMS_WORDS = "계정 삭제"

# 계약 `GET /me/delete/preview`: 키는 정확히 이것뿐이다.
PREVIEW_KEYS = frozenset({"answer_count", "seasons_to_delete", "seasons_to_keep"})


def assert_invalid_code(r: httpx.Response) -> None:
    assert_error(r, 400, "invalid_code")


def assert_429(r: httpx.Response, retry_after: int | None = None) -> None:
    assert_error(r, 429, "too_many_requests")
    value = r.headers.get("retry-after")
    assert value is not None and value.isascii() and value.isdigit() and int(value) >= 1, value
    if retry_after is not None:
        assert int(value) == retry_after, (value, retry_after)


class DeleteApi(AnswerApi):
    """`/me/delete/preview`, `/me/delete/otp`, `/me/delete` 도우미."""

    def preview(self, token: str | None, *, authorization: str | None = None) -> httpx.Response:
        return self._keep(
            self.client.get("/me/delete/preview", headers=_auth_headers(token, authorization))
        )

    def preview_ok(self, p: Person) -> dict[str, Any]:
        r = self.preview(p.token)
        assert r.status_code == 200, r.text
        body: dict[str, Any] = r.json()
        assert set(body) == PREVIEW_KEYS, sorted(body)
        assert type(body["answer_count"]) is int, body
        for key in ("seasons_to_delete", "seasons_to_keep"):
            assert isinstance(body[key], list), body
            for item in body[key]:
                assert isinstance(item, dict) and set(item) == {"id", "title"}, item
                assert str(uuid.UUID(item["id"])) == item["id"], item
                assert isinstance(item["title"], str), item
        return body

    def delete_otp(
        self,
        token: str | None,
        *,
        authorization: str | None = None,
        content: bytes | None = None,
    ) -> httpx.Response:
        headers = _auth_headers(token, authorization)
        if content is not None:
            headers = {"Content-Type": "application/json", **headers}
            return self._keep(self.client.post("/me/delete/otp", content=content, headers=headers))
        return self._keep(self.client.post("/me/delete/otp", headers=headers))

    def delete_account(
        self, token: str | None, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.post("/me/delete", json=body, headers=_auth_headers(token, authorization))
        )

    def delete_raw(
        self, token: str | None, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(self.client.post("/me/delete", content=content, headers=headers))

    def delete_code(self, p: Person, *, wait: bool = True) -> str:
        """`POST /me/delete/otp`로 삭제용 인증번호를 받아(202 확인) 새로 온 문자에서 꺼낸다.

        `wait`이면 먼저 시계를 60초 움직인다(직전 인증번호 요청과의 다시 받기 간격).
        """
        from app.security.phone import normalize_phone

        if wait:
            self.clock.advance(60 * SEC)
        to = normalize_phone(p.phone)
        before = len(self.sender.texts_to(to))
        r = self.delete_otp(p.token)
        assert r.status_code == 202, r.text
        assert r.json() == {"expires_in": 180, "resend_after": 60}, r.text
        texts = self.sender.texts_to(to)
        assert len(texts) == before + 1, "수락된 요청마다 문자는 정확히 한 번"
        assert DELETE_SMS_WORDS in texts[-1]
        return extract_code(texts[-1])

    def delete_me(self, p: Person) -> None:
        """삭제용 인증번호를 받아 계정을 지운다(204 확인)."""
        code = self.delete_code(p)
        r = self.delete_account(p.token, {"code": code})
        assert r.status_code == 204, r.text
        assert r.content == b"", r.content

    def login_code(self, phone: str, *, wait: bool = True) -> str:
        """`POST /auth/otp/request`로 로그인용 인증번호를 받는다(202 확인)."""
        if wait:
            self.clock.advance(60 * SEC)
        return self.issue(phone)


DeleteAppFactory = Callable[..., DeleteApi]
"""`delete_app_factory` 픽스처의 타입: `(*, app_clock=None, sms_sender=None) -> DeleteApi`."""


# ---------------------------------------------------------------- DB 읽기·쓰기


async def user_row(engine: Any, user_id: str) -> dict[str, Any] | None:
    from sqlalchemy import select

    # isort: split
    from app.db.models import User

    async with engine.connect() as conn:
        row = (
            (await conn.execute(select(User.__table__).where(User.id == uuid.UUID(user_id))))
            .mappings()
            .first()
        )
    return dict(row) if row is not None else None


async def season_row(engine: Any, season_id: str) -> dict[str, Any] | None:
    from sqlalchemy import select

    # isort: split
    from app.db.models import Season

    async with engine.connect() as conn:
        row = (
            (await conn.execute(select(Season.__table__).where(Season.id == uuid.UUID(season_id))))
            .mappings()
            .first()
        )
    return dict(row) if row is not None else None


async def uuid_rows(engine: Any, model: Any) -> dict[uuid.UUID, dict[str, Any]]:
    """모델 테이블의 모든 행을 id로."""
    from sqlalchemy import select

    async with engine.connect() as conn:
        rows = (await conn.execute(select(model.__table__))).mappings().all()
    return {r["id"]: dict(r) for r in rows}


async def insert_answer(
    engine: Any,
    question_id: str,
    body: str,
    *,
    user_id: str | None = None,
    nickname: str = "손님",
    created_at: datetime | None = None,
) -> str:
    """계약 밖에서 다른 계정의 답 행을 넣는다.

    `user_id`가 없으면 이 답만을 위한 새 계정(번호 없음, 고유한 닉네임)을 만들어 그 계정의
    답으로 넣는다. 답의 `author_nickname`은 `nickname`이다(계약 밖 행이라 정하지 않는다).
    `Answer.user_id`는 NOT NULL이다(#70).
    """
    from sqlalchemy import insert

    # isort: split
    from app.db.models import Answer, User

    if user_id is None:
        nick = f"남{secrets.token_hex(6)}"
        uid = uuid.uuid4()
        async with engine.begin() as conn:
            await conn.execute(
                insert(User).values(
                    id=uid, nickname=nick, nickname_key=nick, **icon_columns(fresh_icon())
                )
            )
        user_id = str(uid)
    aid = uuid.uuid4()
    values: dict[str, Any] = {
        "id": aid,
        "question_id": uuid.UUID(question_id),
        "author_nickname": nickname,
        "user_id": uuid.UUID(user_id),
        "body": body,
    }
    if created_at is not None:
        values["created_at"] = created_at
    async with engine.begin() as conn:
        await conn.execute(insert(Answer).values(**values))
    return str(aid)


async def all_rows(engine: Any) -> dict[str, list[dict[str, Any]]]:
    """`public` 스키마 모든 테이블(alembic_version 제외)의 모든 행을 JSON 값으로.

    bytea는 `\\x...` 16진 문자열, 시각은 ISO 문자열이 된다(`row_to_json`).
    """
    from sqlalchemy import text

    preparer = engine.sync_engine.dialect.identifier_preparer
    out: dict[str, list[dict[str, Any]]] = {}
    async with engine.connect() as conn:
        tables = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables "
                        "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                    )
                )
            ).scalars()
        )
        for table in tables:
            q = preparer.quote(table)
            result = await conn.execute(
                text(f"SELECT row_to_json(t)::text FROM {q} AS t")  # noqa: S608
            )
            out[table] = [json.loads(v) for v in result.scalars()]
    return out


def _flat(value: Any) -> Iterable[str]:
    if value is None or isinstance(value, bool):
        return
    if isinstance(value, dict):
        for v in value.values():
            yield from _flat(v)
    elif isinstance(value, list):
        for v in value:
            yield from _flat(v)
    else:
        yield str(value)


def _looks_like_timestamp(value: str) -> bool:
    try:
        datetime.fromisoformat(value)
    except ValueError:
        return False
    return True


@dataclass
class AccountFootprint:
    """삭제하기 전에 모아 둔, 삭제 뒤 DB 어디에도 남으면 안 되는 값들.

    - `named`: 계약이 이름으로 든 값(계정 id, `phone_hash`, `kakao_hash`(#30), 번호 암호문 16진,
      닉네임, 닉네임 키, 아이콘 비교 키 `icon_key`, 내 답 본문). 이름 -> 값.
    - `derived`: 계정 id나 `phone_hash`·`kakao_hash`를 가진 행(시즌 행 제외)에만 있던
      16자 이상의 값.
      세션 토큰 해시, 인증번호 해시, 세션 행 id처럼 계약이 모양을 정하지 않은 값을 여기서 잡는다.
      다른 행에도 있는 값(예: 내 답의 `question_id`)과 시각 문자열은 뺀다.
    - `phone_enc`: 번호 암호문 원래 바이트.
    """

    named: dict[str, str] = field(default_factory=dict)
    derived: set[str] = field(default_factory=set)
    phone_enc: bytes | None = None


async def account_footprint(
    engine: Any, user_id: str, *, my_answer_bodies: Iterable[str] = ()
) -> AccountFootprint:
    from app.db.models import Season

    user = await user_row(engine, user_id)
    assert user is not None, "삭제 전에는 계정 행이 있다"
    fp = AccountFootprint()
    fp.named["계정 id"] = user_id
    for column, label in (
        ("phone_hash", "phone_hash"),
        ("kakao_hash", "kakao_hash"),  # #30
        ("nickname", "닉네임"),
        ("nickname_key", "닉네임 키"),
        ("icon_key", "아이콘 비교 키"),  # e1d3912
    ):
        if user.get(column) is not None:
            fp.named[label] = str(user[column])
    if user.get("phone_enc") is not None:
        fp.phone_enc = bytes(user["phone_enc"])
        fp.named["번호 암호문(16진)"] = fp.phone_enc.hex()
    for i, body in enumerate(my_answer_bodies):
        fp.named[f"내 답 본문 {i}"] = body

    anchors = {user_id}
    if user.get("phone_hash") is not None:
        anchors.add(str(user["phone_hash"]))
    if user.get("kakao_hash") is not None:
        anchors.add(str(user["kakao_hash"]))
    rows = await all_rows(engine)
    seasons = Season.__table__.name
    mine: list[list[str]] = []
    others: set[str] = set()
    for table, table_rows in rows.items():
        for row in table_rows:
            values = list(_flat(row))
            if table != seasons and any(a in v for v in values for a in anchors):
                mine.append(values)
            else:
                others.update(values)
    for values in mine:
        for v in values:
            if len(v) >= 16 and v not in others and not _looks_like_timestamp(v):
                fp.derived.add(v)
    return fp


async def footprint_left(engine: Any, fp: AccountFootprint) -> list[str]:
    """DB 어디에든 남은 흔적의 이름 목록(값은 넣지 않는다)."""
    from tests.acceptance.support import dump_database

    rows_text, raw = await dump_database(engine)
    rows_json = json.dumps(await all_rows(engine), ensure_ascii=False)
    left: list[str] = []
    for label, value in fp.named.items():
        if value in rows_text or value in rows_json:
            left.append(label)
    for i, value in enumerate(sorted(fp.derived)):
        if value in rows_text or value in rows_json:
            left.append(f"계정 행에만 있던 값 #{i}")
    if fp.phone_enc is not None and any(fp.phone_enc in v for v in raw):
        left.append("번호 암호문(bytea)")
    return left
