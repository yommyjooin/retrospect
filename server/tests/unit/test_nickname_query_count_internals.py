"""#76 2b 엔드포인트의 갈래별 정확한 쿼리 수(설계 메모 3·4절). 계약 상한(PUT 8, 제안 5, 처음 짓기 7,
GET 프로필 3)은 인수 테스트가 지키고, 여기서는 구현이 늘어나지 않았는지 정확한 값으로 본다.

셈은 계약과 같다: `sqlalchemy.engine.Engine` 클래스에 건 `before_cursor_execute`가 불린 횟수.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.engine import Engine

from app.main import create_app
from app.security.keys import generate_plaintext_keysets

T0 = datetime(2031, 3, 14, 1, 0, 0, tzinfo=UTC)


class _Sender:
    def __init__(self) -> None:
        self.texts: list[str] = []

    async def send(self, to_e164: str, text: str) -> None:
        self.texts.append(text)


class _Clock:
    def __init__(self) -> None:
        self.now = T0

    def __call__(self) -> datetime:
        return self.now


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
    sender, clock = _Sender(), _Clock()
    with TestClient(create_app(sms_sender=sender, clock=clock)) as c:
        c.sender = sender  # 테스트에서만 쓰는 꼬리표
        c.clock = clock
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


def _icon(client: Any, headers: dict[str, str], i: int) -> Any:
    return client.post("/me/icon-candidates", headers=headers).json()["candidates"][i]


def test_each_branch_of_the_2b_endpoints_takes_the_designed_number_of_queries(
    client: Any,
) -> None:
    me = _login(client, "010-1234-5678")
    other = _login(client, "010-2222-3333")
    put = client.put
    # PUT 본문 400(닉네임 없음 → profile_required 판단에 SELECT 하나): 세션, 잠금, 닉네임.
    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "나"}), 409) == 3
    assert _count(lambda: client.get("/me/profile", headers=me), 200) == 3
    body = {"nickname": "지니", "icon": _icon(client, me, 0)}
    assert _count(lambda: client.post("/me/profile", headers=me, json=body), 201) == 5
    # 다시 보냄: UPDATE 없음
    assert _count(lambda: client.post("/me/profile", headers=me, json=body), 200) == 4
    other_body = {"nickname": "하늘", "icon": _icon(client, other, 1)}
    assert client.post("/me/profile", headers=other, json=other_body).status_code == 201

    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "나"}), 400) == 3
    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "지 니"}), 200) == 6
    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "하늘"}), 409) == 4
    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "보리"}), 200) == 7
    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "구름"}), 409) == 4
    client.clock.now += timedelta(days=1)
    assert _count(lambda: put("/me/nickname", headers=me, json={"nickname": "지니"}), 200) == 7
    assert _count(lambda: client.get("/me/profile", headers=me), 200) == 3

    post = client.post
    url = "/me/nickname-suggestions"
    assert _count(lambda: post(url, headers=me, json={"nickname": "나"}), 400) == 2
    assert _count(lambda: post(url, headers=me, json={"nickname": "Qz별"}), 200) == 5
    for _ in range(9):
        post(url, headers=me, json={"nickname": "Qz별"})
    assert _count(lambda: post(url, headers=me, json={"nickname": "Qz별"}), 429) == 3
