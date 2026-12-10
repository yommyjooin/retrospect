"""계약: `docs/architecture/contracts/auth.md` "실행 환경"(`kakao_client`, `KAKAO_*`, 카카오 꺼짐),
`server-foundation.md` "실행 환경" `KAKAO_*` 형식 (#30).

- `kakao_client`를 주면 그것을 쓰고 `KAKAO_*`는 보지 않는다.
- 주지 않으면 시작할 때 세 값을 읽고 앞뒤 ASCII 공백류를 지운다.
  - 셋 다 맞으면 `KakaoApi(<키>, <시크릿>, <주소>)`,
    `app` 아래 `INFO` 한 줄 `Kakao login: on`(값 없음).
  - 셋 다 없으면(없음·빈 값·공백류뿐) 카카오 꺼짐, `WARNING` 이상 기록 없음.
  - 하나라도 있는데 하나라도 없거나 틀리면 카카오 꺼짐, `WARNING` 한 줄: 문제 있는 변수 이름은 모두,
    문제없는 변수 이름과 어느 값도 없다.
- 카카오 꺼짐이면 카카오 엔드포인트 셋은 `503 unavailable`이고 이것이 CSRF `403`, `400`, `401`보다
  먼저다. DB에 쓰지 않고 카카오를 부르지 않는다. 다른 엔드포인트는 그대로다.
- 준비 실패(키셋·DB)면 카카오 엔드포인트도 `503`이 모든 검사보다 먼저다(새 프로세스로 확인).
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from typing import Any
from urllib.parse import urlencode

import pytest

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    FakeClock,
    RecordingSender,
    create_auth_app,
    dump_database,
    new_phone,
)
from tests.acceptance.support_answers import assert_error
from tests.acceptance.support_errors import LogSpy, spy_logs
from tests.acceptance.support_kakao import (
    KAKAO_ENV,
    FakeKakao,
    KakaoAppFactory,
    KakaoWeb,
    assert_no_state_cookie,
)
from tests.acceptance.support_web import ORIGIN

KEY = "RestKey0123456789abcdef"
SECRET = "ClientSecret9876543210xyz"
REDIRECT = "https://retro.example.com/auth/kakao/back"
VALID = {"KAKAO_REST_API_KEY": KEY, "KAKAO_CLIENT_SECRET": SECRET, "KAKAO_REDIRECT_URI": REDIRECT}


@contextmanager
def started_app(
    monkeypatch: pytest.MonkeyPatch, env: Mapping[str, str | None], **app_kwargs: Any
) -> Iterator[tuple[KakaoWeb, LogSpy]]:
    """`KAKAO_*`를 `env`대로 두고 `create_app`을 띄운다. 시작(lifespan) 동안의 기록을 모은다."""
    from fastapi.testclient import TestClient

    monkeypatch.setenv("WEB_ORIGINS", ORIGIN)
    for name in KAKAO_ENV:
        value = env.get(name)
        if value is None:
            monkeypatch.delenv(name, raising=False)
        else:
            monkeypatch.setenv(name, value)
    clock, sender = FakeClock(), RecordingSender()
    with spy_logs() as spy:
        app = create_auth_app(sms_sender=sender, clock=clock, **app_kwargs)
        client = TestClient(app, raise_server_exceptions=False)
        client.__enter__()
    try:
        yield KakaoWeb(client, clock, sender, app_kwargs.get("kakao_client") or FakeKakao()), spy
    finally:
        client.__exit__(None, None, None)


def startup_warnings(spy: LogSpy) -> list[logging.LogRecord]:
    return spy.app_at_least_warning()


def kakao_off_responses(w: KakaoWeb) -> dict[str, Any]:
    """카카오 꺼짐이면 모두 503이어야 하는 요청들(CSRF·본문·인증이 틀린 것 포함)."""
    return {
        "start": w.start("login"),
        "start_no_origin": w.start("login", origin=None),
        "start_bad_body": w.start(body=["x"]),
        "login": w.kakao_login("code", "state", "cookie"),
        "login_no_origin": w.kakao_login("code", "state", None, origin=None),
        "login_bad_body": w.kakao_login(None, None, None, content=b"{"),
        "delete_no_auth": w.delete_kakao("code", "state", "cookie"),
        "delete_no_origin": w.delete_kakao("c", "s", None, origin=None, bearer="x" * 43),
    }


# ---------------------------------------------------------------- 셋 다 없음 = 꺼짐, 경고 없음


@pytest.mark.parametrize(
    "value", [None, "", "   ", " \t\r\n "], ids=["unset", "empty", "spaces", "whitespace"]
)
async def test_no_kakao_env_means_kakao_off_with_503_before_every_check_and_no_warning(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, value: str | None
) -> None:
    before = await dump_database(auth_db)
    env = dict.fromkeys(KAKAO_ENV, value)
    with started_app(monkeypatch, env) as (w, spy):
        assert startup_warnings(spy) == [], [r.getMessage() for r in startup_warnings(spy)]
        for name, r in kakao_off_responses(w).items():
            assert_error(r, 503, "unavailable")
            assert_no_state_cookie(r)
            assert name and r.headers.get_list("set-cookie") == [], name
        assert await dump_database(auth_db) == before


def test_kakao_off_leaves_the_other_endpoints_working(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch, {}) as (w, _):
        assert w.request(new_phone()).status_code == 202
        assert w.client.get("/health").status_code == 200


def test_the_kakao_off_fixture_gives_503_on_all_three_endpoints(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    w = kakao_app_factory(kakao_off=True)
    p = w.person()
    assert_error(w.start("account_delete"), 503, "unavailable")
    assert_error(w.kakao_login("c", "s", "k"), 503, "unavailable")
    assert_error(w.delete_kakao("c", "s", "k", bearer=p.token), 503, "unavailable")
    assert w.kakao.calls() == (0, 0, 0)


# ---------------------------------------------------------------- 셋 다 맞음 = 켜짐


def _on_lines(spy: LogSpy) -> list[logging.LogRecord]:
    return [r for r in spy.app() if r.getMessage() == "Kakao login: on"]


def test_three_valid_kakao_env_values_turn_kakao_on_with_one_info_line_and_kakao_api_urls(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    with started_app(monkeypatch, VALID) as (w, spy):
        lines = _on_lines(spy)
        assert len(lines) == 1 and lines[0].levelno == logging.INFO
        assert startup_warnings(spy) == []
        assert KEY not in spy.text() and SECRET not in spy.text() and REDIRECT not in spy.text()
        r = w.start("login")
    assert r.status_code == 200, r.text
    url = r.json()["authorize_url"]
    prefix = "https://kauth.kakao.com/oauth/authorize?"
    assert url.startswith(prefix), url
    query = url.removeprefix(prefix)
    expected_head = urlencode(
        [("response_type", "code"), ("client_id", KEY), ("redirect_uri", REDIRECT)]
    )
    assert query.startswith(expected_head + "&state="), query
    assert SECRET not in r.text


def test_kakao_env_values_are_trimmed_of_ascii_whitespace(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = {name: f" \t{value}\r\n " for name, value in VALID.items()}
    with started_app(monkeypatch, env) as (w, spy):
        assert len(_on_lines(spy)) == 1
        r = w.start("login")
    assert r.status_code == 200, r.text
    assert urlencode([("client_id", KEY), ("redirect_uri", REDIRECT)]) in r.json()["authorize_url"]


# ---------------------------------------------------------------- 일부만 = 꺼짐 + 경고 한 줄

PARTIAL: dict[str, tuple[dict[str, str | None], set[str]]] = {
    "only_key": ({"KAKAO_REST_API_KEY": KEY}, {"KAKAO_CLIENT_SECRET", "KAKAO_REDIRECT_URI"}),
    "only_redirect": (
        {"KAKAO_REDIRECT_URI": REDIRECT},
        {"KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET"},
    ),
    "secret_blank": ({**VALID, "KAKAO_CLIENT_SECRET": "  "}, {"KAKAO_CLIENT_SECRET"}),
    "key_with_dash": ({**VALID, "KAKAO_REST_API_KEY": "bad-key"}, {"KAKAO_REST_API_KEY"}),
    "redirect_http_host": (
        {**VALID, "KAKAO_REDIRECT_URI": "http://retro.example.com/back"},
        {"KAKAO_REDIRECT_URI"},
    ),
    "redirect_query": (
        {**VALID, "KAKAO_REDIRECT_URI": REDIRECT + "?a=1"},
        {"KAKAO_REDIRECT_URI"},
    ),
    "secret_too_long": ({**VALID, "KAKAO_CLIENT_SECRET": "s" * 129}, {"KAKAO_CLIENT_SECRET"}),
    "two_bad": (
        {**VALID, "KAKAO_REST_API_KEY": "키", "KAKAO_REDIRECT_URI": "nope"},
        {"KAKAO_REST_API_KEY", "KAKAO_REDIRECT_URI"},
    ),
}


@pytest.mark.parametrize("case", list(PARTIAL), ids=list(PARTIAL))
async def test_partial_or_invalid_kakao_env_is_kakao_off_with_one_warning_naming_only_bad_vars(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch, case: str
) -> None:
    env, bad = PARTIAL[case]
    with started_app(monkeypatch, env) as (w, spy):
        warnings = startup_warnings(spy)
        assert len(warnings) == 1, [r.getMessage() for r in warnings]
        rec = warnings[0]
        assert rec.levelno == logging.WARNING
        msg = rec.getMessage()
        for name in KAKAO_ENV:
            if name in bad:
                assert name in msg, (name, msg)
            else:
                assert name not in msg, (name, msg)
        for value in env.values():
            if value is not None and value.strip() and len(value.strip()) >= 3:
                assert value.strip() not in spy.text(), "값이 기록에 나오면 안 된다"
        assert _on_lines(spy) == []
        for r in kakao_off_responses(w).values():
            assert_error(r, 503, "unavailable")


def test_a_given_kakao_client_is_used_and_kakao_env_is_not_read(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeKakao()
    env: dict[str, str | None] = {"KAKAO_REST_API_KEY": "bad-key"}
    with started_app(monkeypatch, env, kakao_client=fake) as (w, spy):
        assert startup_warnings(spy) == []
        assert _on_lines(spy) == []
        r = w.start("login")
    assert r.status_code == 200, r.text
    assert r.json() == {"authorize_url": fake.urls[0]}


# ---------------------------------------------------------------- 준비 실패 (새 프로세스)

_CHILD = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    web = {"Origin": "https://retro.example.com", "X-Client": "web"}
    cs = {"code": "c", "state": "s"}
    post = client.post
    calls = {
        "start": lambda: post("/auth/kakao/start", json={"purpose": "login"}, headers=web),
        "start_no_origin": lambda: post("/auth/kakao/start", json={"purpose": "x"}),
        "login": lambda: post("/auth/kakao/login", json=cs, headers=web),
        "login_no_origin": lambda: post("/auth/kakao/login", content=b"{"),
        "delete": lambda: post("/me/delete/kakao", json=cs, headers=web),
        "delete_no_origin": lambda: post("/me/delete/kakao", json={}),
        "health": lambda: client.get("/health"),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""


@pytest.mark.parametrize(
    "changes",
    [{"PHONE_AEAD_KEYSET": "{not json"}, {"DATABASE_URL": None}],
    ids=["broken_keyset", "no_database_url"],
)
def test_kakao_endpoints_are_503_before_every_check_when_startup_was_not_ready(
    migrated: str, changes: dict[str, str | None]
) -> None:
    env = dict(os.environ)
    env.update({k: v for k, v in VALID.items()})
    env["WEB_ORIGINS"] = ORIGIN
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _CHILD],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, f"앱 프로세스 실패\nstdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result: dict[str, Any] = json.loads(line.removeprefix("RESULT:"))
    assert result["health"]["status"] == 200
    for name in (
        "start",
        "start_no_origin",
        "login",
        "login_no_origin",
        "delete",
        "delete_no_origin",
    ):
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name
