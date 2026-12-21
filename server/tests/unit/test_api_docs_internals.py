"""`API_DOCS` 읽기 규칙(#670): 앞뒤 U+0020·탭·LF·CR만 지우고 정확히 `on`일 때만 연다."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import _api_docs_open_from_env, create_app


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("on", True),
        (" on\t\r\n", True),
        ("ON", False),
        ("true", False),
        ("1", False),
        ("", False),
        ("\x0bon", False),  # 세로 탭은 지우지 않는다(파이썬 기본 strip과 다름)
        ("\x0con", False),
        ("\N{NO-BREAK SPACE}on", False),
        ("o n", False),
    ],
)
def test_api_docs_value_rule(monkeypatch: pytest.MonkeyPatch, value: str, expected: bool) -> None:
    monkeypatch.setenv("API_DOCS", value)
    assert _api_docs_open_from_env() is expected


def test_api_docs_unset_is_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("API_DOCS", raising=False)
    assert _api_docs_open_from_env() is False


def test_openapi_function_same_when_closed_and_open(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("API_DOCS", raising=False)
    closed = create_app().openapi()
    monkeypatch.setenv("API_DOCS", "on")
    opened = create_app().openapi()
    assert closed == opened


def test_closed_routes_are_absent(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("API_DOCS", raising=False)
    with TestClient(create_app()) as client:
        for path in ("/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"):
            response = client.get(path)
            assert response.status_code == 404
            assert response.json() == {"error": "not_found"}
