"""#487 얼굴 바꾸기 구현 세부: 갈래별 정확한 쿼리 수, 마이그레이션 0018의 고정 이름, 상수 대조.

계약의 쿼리 상한은 인수 테스트가 지키고, 여기서는 구현이 늘어나지 않았는지 정확한 값으로 본다.
셈은 `sqlalchemy.engine.Engine`의 `before_cursor_execute`가 불린 횟수다.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.engine import Engine

from app.core.locks import RETI
from app.db.models import IconHold, User
from app.features.accounts import service
from app.main import create_app
from app.security.keys import generate_plaintext_keysets

T0 = datetime(2031, 3, 14, 1, 0, 0, tzinfo=UTC)
_MIGRATION = Path(__file__).resolve().parents[2] / "migrations/versions/0018_icon_change.py"


class _Sender:
    def __init__(self) -> None:
        self.texts: list[str] = []

    async def send(self, to_e164: str, text: str) -> None:
        self.texts.append(text)


@contextmanager
def _counting() -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(Engine, "before_cursor_execute", record)
    try:
        yield seen
    finally:
        event.remove(Engine, "before_cursor_execute", record)


@pytest.fixture
def client(unit_db_url: str, sm: Any, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    keys = generate_plaintext_keysets()
    monkeypatch.setenv("DATABASE_URL", unit_db_url)
    monkeypatch.setenv("PHONE_AEAD_KEYSET", keys["phone_aead_keyset"])
    monkeypatch.setenv("PHONE_MAC_KEYSET", keys["phone_mac_keyset"])
    monkeypatch.delenv("KMS_KEK_URI", raising=False)
    sender = _Sender()
    with TestClient(create_app(sms_sender=sender, clock=lambda: T0)) as c:
        c.sender = sender  # 테스트에서만 쓰는 꼬리표
        yield c


def _login(client: Any, phone: str) -> dict[str, str]:
    assert client.post("/auth/otp/request", json={"phone": phone}).status_code == 202
    code = re.search(r"\d{6}", client.sender.texts[-1])
    assert code is not None
    r = client.post("/auth/otp/verify", json={"phone": phone, "code": code.group(0)})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _count(call: Callable[[], httpx.Response], status: int) -> int:
    with _counting() as seen:
        r = call()
    assert r.status_code == status, r.text
    return len(seen)


def _candidates(client: Any, headers: dict[str, str]) -> list[dict[str, int]]:
    out: list[dict[str, int]] = client.post("/me/icon-candidates", headers=headers).json()[
        "candidates"
    ]
    return out


def test_each_branch_of_put_me_icon_takes_the_designed_number_of_queries(client: Any) -> None:
    me = _login(client, "010-1234-5678")
    other = _login(client, "010-2222-3333")
    put = client.put
    # 닉네임 짓기 전: 세션, 계정 행 잠금, 내 값 읽기.
    assert _count(lambda: put("/me/icon", headers=me, json={}), 409) == 3
    mine, theirs = _candidates(client, me), _candidates(client, other)
    first = {"nickname": "지니", "icon": mine[0]}
    assert client.post("/me/profile", headers=me, json=first).status_code == 201
    second = {"nickname": "하늘", "icon": theirs[1]}
    assert client.post("/me/profile", headers=other, json=second).status_code == 201
    free = _candidates(client, me)
    # 본문·아이콘 오류, 같은 키 200은 내 값 읽기에서 끝난다(RETI 없음).
    assert _count(lambda: put("/me/icon", headers=me, json={"icon": {}}), 400) == 3
    assert _count(lambda: put("/me/icon", headers=me, json={"icon": mine[0]}), 200) == 3
    # 남이 쓰는 키: + RETI + 확인 문장.
    assert _count(lambda: put("/me/icon", headers=me, json={"icon": theirs[1]}), 409) == 5
    # 바뀌는 200: + RETI + 확인 + UPDATE + 잡아 둔 행.
    assert _count(lambda: put("/me/icon", headers=me, json={"icon": free[0]}), 200) == 7
    # 같은 키 200(변경권 0장이어도), 변경권 0 409는 내 값 읽기에서 끝난다.
    assert _count(lambda: put("/me/icon", headers=me, json={"icon": free[0]}), 200) == 3
    assert _count(lambda: put("/me/icon", headers=me, json={"icon": free[1]}), 409) == 3
    assert _count(lambda: client.get("/me/profile", headers=me), 200) == 3


def test_migration_0018_uses_the_names_the_models_declare() -> None:
    text = _MIGRATION.read_text(encoding="utf-8")
    assert "SET LOCAL lock_timeout = '2s'" in text
    assert "LOCK TABLE users IN ACCESS EXCLUSIVE MODE" in text
    assert "DEFAULT 1" in text
    user_checks = {str(c.name) for c in User.__table__.constraints if "tickets" in str(c.name)}
    assert user_checks == {
        "ck_users_icon_change_tickets_nonneg",
        "ck_users_nickname_change_tickets_nonneg",
    }
    assert "nickname_changed_at" not in User.__table__.c
    assert "ck_users_nickname_changed_at_requires_nickname" in text
    names = {str(c.name) for c in IconHold.__table__.constraints}
    assert {
        "pk_icon_holds",
        "ck_icon_holds_icon_key_nonempty",
        "fk_icon_holds_user_id_users",
    } <= names
    for name in names | {"ix_icon_holds_user_id"}:
        assert name in text


def test_the_icon_hold_period_is_the_nickname_hold_period_and_the_lock_is_reti() -> None:
    assert timedelta(seconds=30 * 86400) == service._HOLD_DAYS
    assert RETI == 0x52455449
