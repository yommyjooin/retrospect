"""#649 `GET /auth/methods`의 판정(`_phone_on`, `_kakao_on`)과 DB 비접속."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.features.auth import api as auth
from app.main import create_app


def _deps(sender: object | None, kakao: object | None) -> Any:
    return SimpleNamespace(sms_sender=sender, kakao=kakao)


@pytest.mark.parametrize(
    ("deps", "phone", "kakao"),
    [
        (None, False, False),
        (_deps(None, None), False, False),
        (_deps(object(), None), True, False),
        (_deps(None, object()), False, True),
        (_deps(object(), object()), True, True),
    ],
)
def test_truth_table(deps: Any, phone: bool, kakao: bool) -> None:
    assert auth._phone_on(deps) is phone
    assert auth._kakao_on(deps) is kakao


class _Boom:
    def __getattr__(self, name: str) -> Any:
        raise AssertionError("methods must not touch the database")


def test_handler_reads_only_deps_and_never_touches_sessionmaker() -> None:
    app = create_app()
    with TestClient(app) as client:
        deps = _deps(object(), object())
        deps.sessionmaker = _Boom()
        deps.crypto = _Boom()
        app.state.auth = deps
        r = client.get("/auth/methods")
    assert r.status_code == 200
    assert r.json() == {"phone": True, "kakao": True}
