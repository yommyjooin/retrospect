"""#551 `PUT /me/nickname`: 정리하면 지금 닉네임과 같은 값을 보낼 때(계약 3단계)의 서버 동작.

웹이 "정리한 값끼리 비교"로 [저장] 버튼을 켜고 끌 때 서버와 어긋나지 않는지 본다. 같은 값이면
200, 변경권 그대로, `nickname_holds` 행 없음, 답의 `author_nickname` 그대로여야 한다.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app.db.models import Answer, Question, Season, User
from app.db.session import create_engine, create_sessionmaker
from app.main import create_app
from app.security.keys import generate_plaintext_keysets

T0 = datetime(2031, 3, 14, 1, 0, 0, tzinfo=UTC)
_FULLWIDTH_GINI = chr(0xFF27) + chr(0xFF49) + chr(0xFF4E) + chr(0xFF49)
_IDEOGRAPHIC_SPACE = chr(0x3000)
_NBSP = chr(0xA0)


class _Sender:
    def __init__(self) -> None:
        self.texts: list[str] = []

    async def send(self, to_e164: str, text: str) -> None:
        self.texts.append(text)


@pytest.fixture
def client(unit_db_url: str, sm: Any, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    keys = generate_plaintext_keysets()
    monkeypatch.setenv("DATABASE_URL", unit_db_url)
    monkeypatch.setenv("PHONE_AEAD_KEYSET", keys["phone_aead_keyset"])
    monkeypatch.setenv("PHONE_MAC_KEYSET", keys["phone_mac_keyset"])
    monkeypatch.delenv("KMS_KEK_URI", raising=False)
    sender = _Sender()
    with TestClient(create_app(sms_sender=sender, clock=lambda: T0)) as c:
        c.sender = sender
        yield c


def _login(client: Any, phone: str) -> dict[str, str]:
    assert client.post("/auth/otp/request", json={"phone": phone}).status_code == 202
    code = re.search(r"\d{6}", client.sender.texts[-1])
    assert code is not None
    r = client.post("/auth/otp/verify", json={"phone": phone, "code": code.group(0)})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _db(url: str, work: Any) -> Any:
    async def run() -> Any:
        engine = create_engine(url)
        try:
            return await work(engine)
        finally:
            await engine.dispose()

    return asyncio.run(run())


class _Account:
    def __init__(self, client: Any, url: str, nickname: str) -> None:
        self.client, self.url = client, url
        self.headers = _login(client, "010-1234-5678")
        icon = client.post("/me/icon-candidates", headers=self.headers).json()["candidates"][0]
        r = client.post(
            "/me/profile", headers=self.headers, json={"nickname": nickname, "icon": icon}
        )
        assert r.status_code == 201, r.text
        self.stored: str = r.json()["nickname"]

        async def seed(engine: Any) -> None:
            sm = create_sessionmaker(engine)
            async with sm.begin() as s:
                user_id = await s.scalar(select(User.id))
                season = Season(owner_user_id=user_id, title="t", reveal_at=T0)
                s.add(season)
                await s.flush()
                q = Question(season_id=season.id, text="q", position=1)
                s.add(q)
                await s.flush()
                s.add(
                    Answer(question_id=q.id, author_nickname=self.stored, user_id=user_id, body="b")
                )

        _db(url, seed)

    def put(self, nickname: str) -> Any:
        return self.client.put("/me/nickname", headers=self.headers, json={"nickname": nickname})

    def state(self) -> tuple[int, list[str], list[str], str]:
        async def read(engine: Any) -> tuple[int, list[str], list[str], str]:
            async with engine.connect() as c:
                tickets = (
                    await c.execute(text("SELECT nickname_change_tickets FROM users"))
                ).scalar_one()
                holds = [
                    r[0] for r in await c.execute(text("SELECT nickname_key FROM nickname_holds"))
                ]
                answers = [
                    r[0] for r in await c.execute(text("SELECT author_nickname FROM answers"))
                ]
                nick = (await c.execute(text("SELECT nickname FROM users"))).scalar_one()
            return tickets, holds, answers, nick

        state: tuple[int, list[str], list[str], str] = _db(self.url, read)
        return state

    def set_tickets(self, n: int) -> None:
        async def go(engine: Any) -> None:
            async with engine.begin() as c:
                await c.execute(text("UPDATE users SET nickname_change_tickets = :n"), {"n": n})

        _db(self.url, go)


# (저장된 이름, 보내는 값). 보내는 값을 정리하면 저장된 이름과 같다.
SAME_AFTER_CLEAN = [
    pytest.param("털실", "털실 ", id="trailing-space"),
    pytest.param("털실", " 털실", id="leading-space"),
    pytest.param("털실", "  털실  ", id="both-ends"),
    pytest.param("지 니", "지  니", id="inner-double-space"),
    pytest.param("Gini", _FULLWIDTH_GINI, id="fullwidth"),
    pytest.param("지 니", "지" + _IDEOGRAPHIC_SPACE + "니", id="zs-ideographic-space"),
    pytest.param("털실", "털실" + _IDEOGRAPHIC_SPACE, id="trailing-zs"),
    pytest.param("지 니", "지" + _NBSP + "니", id="zs-nbsp"),
]


@pytest.mark.parametrize(("stored", "sent"), SAME_AFTER_CLEAN)
@pytest.mark.parametrize("tickets", [1, 0], ids=["ticket-1", "ticket-0"])
def test_clean_same_value_is_200_and_changes_nothing(
    client: Any, unit_db_url: str, stored: str, sent: str, tickets: int
) -> None:
    me = _Account(client, unit_db_url, stored)
    assert me.stored == stored
    me.set_tickets(tickets)
    r = me.put(sent)
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": stored, "nickname_changeable": tickets >= 1}
    assert me.state() == (tickets, [], [stored], stored)


def test_clean_different_value_with_same_key_still_costs_a_ticket(
    client: Any, unit_db_url: str
) -> None:
    """대조: 정리한 값이 다르면(대소문자만) 키가 같아도 1장을 쓴다(계약 "12-16 확정")."""
    me = _Account(client, unit_db_url, "gini")
    r = me.put(_FULLWIDTH_GINI)
    assert r.status_code == 200 and r.json()["nickname"] == "Gini"
    assert me.state() == (0, [], ["Gini"], "Gini")


def test_clean_different_value_with_zero_tickets_is_409(client: Any, unit_db_url: str) -> None:
    me = _Account(client, unit_db_url, "털실")
    me.set_tickets(0)
    r = me.put("털실2")
    assert r.status_code == 409 and r.json() == {"error": "nickname_change_unavailable"}
    assert me.state() == (0, [], ["털실"], "털실")
