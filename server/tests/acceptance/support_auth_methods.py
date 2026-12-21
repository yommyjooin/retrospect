"""#649 인수 테스트 도우미: `GET /auth/methods`(로그인 방법 켜짐 알림).

계약: `docs/architecture/contracts/auth.md` "`GET /auth/methods`", 그 절이 가리키는 "실행 환경"
(`sms_sender`·`SMS_SENDER`·`SOLAPI_*`, `kakao_client`·`KAKAO_*`,
시작할 때의 DB 엔진·번호 암호화 준비),
"웹 세션"(CORS, 캐시 금지).

- `started_app`: 환경 변수와 `create_app` 인자를 정하고 앱을 띄운다(lifespan 포함).
- `methods_of`: 응답이 `200 {"phone": bool, "kakao": bool}`(키 정확히 둘)인지 보고 두 값을 준다.
- `otp_probe`·`kakao_probe`: 같은 앱에서 준비 실패 `503`이 나는지 보는 요청. 문자를 보내지 않고
  카카오를 부르지 않고 DB를 거치지 않는 요청만 쓴다(준비된 앱이면 `400`·`403`으로 끝난다).
- `PoolCheckouts`: SQLAlchemy `Pool` 클래스 이벤트로 모든 엔진의 연결 꺼냄을 센다(공개 API).

실제 솔라피·카카오에는 요청하지 않는다. 솔라피는 `support_solapi.block_real_solapi`로 막고,
카카오 엔드포인트는 CSRF `403`에서 끝나는 요청만 보낸다.
"""

from __future__ import annotations

import secrets
import string
import threading
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any

import httpx
import pytest

from tests.acceptance.support import FakeClock, RecordingSender, create_auth_app
from tests.acceptance.support_kakao import KAKAO_ENV, FakeKakao
from tests.acceptance.support_solapi import block_real_solapi, new_key, new_sender_number
from tests.acceptance.support_web import ORIGIN

METHODS_PATH = "/auth/methods"
METHOD_KEYS = frozenset({"phone", "kakao"})
SOLAPI_VARS = ("SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER_NUMBER")
UNSET: Any = object()
"""`started_app`의 인자 기본값: 그 인자를 `create_app`에 넘기지 않는다."""

KEEP: Any = object()
"""`started_app`의 `database_url` 기본값: 테스트 DB 주소를 그대로 둔다."""

# 준비 실패 `503`이 아닐 때 이 요청들이 받는 상태(계약 "실행 환경", "웹 세션" CSRF).
OTP_PROBE_READY = 400  # 번호 형식이 틀림 → 400 invalid_phone(DB를 거치기 전)
KAKAO_PROBE_READY = 403  # Origin·X-Client 없음 → CSRF 403(카카오를 부르기 전, DB를 거치기 전)


def valid_solapi() -> dict[str, str]:
    """규칙에 맞는 `SOLAPI_*` 세 값(실행마다 다르다)."""
    return {
        "SOLAPI_API_KEY": new_key(24),
        "SOLAPI_API_SECRET": new_key(40),
        "SOLAPI_SENDER_NUMBER": new_sender_number(),
    }


def _alnum(n: int) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(n))


def valid_kakao() -> dict[str, str]:
    """규칙에 맞는 `KAKAO_*` 세 값(실행마다 다르다). 형식은 server-foundation "실행 환경"."""
    return {
        "KAKAO_REST_API_KEY": "Rk" + _alnum(30),
        "KAKAO_CLIENT_SECRET": "Cs" + _alnum(30),
        "KAKAO_REDIRECT_URI": f"https://retro{secrets.randbelow(10**6)}.example.com/auth/kakao",
    }


def set_env(mp: pytest.MonkeyPatch, name: str, value: str | None) -> None:
    if value is None:
        mp.delenv(name, raising=False)
    else:
        mp.setenv(name, value)


@contextmanager
def started_app(
    mp: pytest.MonkeyPatch,
    *,
    sms_sender: Any = UNSET,
    kakao_client: Any = UNSET,
    sms_env: str | None = None,
    solapi: Mapping[str, str | None] | None = None,
    kakao_env: Mapping[str, str | None] | None = None,
    database_url: Any = KEEP,
    origins: str | None = ORIGIN,
) -> Iterator[Any]:
    """환경 변수를 정하고 `create_app(...)`을 띄운 `TestClient`를 준다.

    - `sms_env`: `SMS_SENDER` 값(`None`이면 지움). `solapi`: `SOLAPI_*` 값(없는 이름은 지움).
    - `kakao_env`: `KAKAO_*` 값(없는 이름은 지움).
    - `database_url`: `KEEP`이면 그대로, `None`이면 지움(= 엔진 없음), 문자열이면 그 값.
    - `sms_sender`·`kakao_client`: `UNSET`이면 넘기지 않는다.
    서버 예외는 응답(`500`)으로 받는다(`raise_server_exceptions=False`).
    """
    from fastapi.testclient import TestClient

    set_env(mp, "WEB_ORIGINS", origins)
    mp.delenv("ORIGIN_SECRET", raising=False)
    set_env(mp, "SMS_SENDER", sms_env)
    sol = dict(solapi or {})
    for name in SOLAPI_VARS:
        set_env(mp, name, sol.get(name))
    kak = dict(kakao_env or {})
    for name in KAKAO_ENV:
        set_env(mp, name, kak.get(name))
    if database_url is not KEEP:
        set_env(mp, "DATABASE_URL", database_url)
    kwargs: dict[str, Any] = {"clock": FakeClock()}
    if sms_sender is not UNSET:
        kwargs["sms_sender"] = sms_sender
    if kakao_client is not UNSET:
        kwargs["kakao_client"] = kakao_client
    with block_real_solapi(mp):
        app = create_auth_app(**kwargs)
        with TestClient(app, raise_server_exceptions=False) as client:
            yield client


def get_methods(client: Any, headers: Mapping[str, str] | None = None) -> httpx.Response:
    client.cookies.clear()
    try:
        r: httpx.Response = client.get(METHODS_PATH, headers=dict(headers or {}))
        return r
    finally:
        client.cookies.clear()


def methods_of(r: httpx.Response) -> tuple[bool, bool]:
    """`200 {"phone": bool, "kakao": bool}`(키 정확히 둘, 값은 진짜 bool)이면 `(phone, kakao)`."""
    assert r.status_code == 200, (r.status_code, r.text)
    body = r.json()
    assert isinstance(body, dict), body
    assert set(body) == METHOD_KEYS, body
    for key in METHOD_KEYS:
        assert type(body[key]) is bool, (key, body)
    return body["phone"], body["kakao"]


def otp_probe(client: Any) -> httpx.Response:
    """`POST /auth/otp/request`(웹 요청 아님, 형식이 틀린 번호). 준비됐으면 `400`, 아니면 `503`."""
    client.cookies.clear()
    r: httpx.Response = client.post("/auth/otp/request", json={"phone": "02-1"})
    return r


def kakao_probe(client: Any) -> httpx.Response:
    """`POST /auth/kakao/start`(Origin·X-Client 없음).

    카카오가 준비됐으면 CSRF `403`, 아니면 `503`.
    """
    client.cookies.clear()
    r: httpx.Response = client.post("/auth/kakao/start", json={"purpose": "login"})
    return r


def is_readiness_503(r: httpx.Response) -> bool:
    return r.status_code == 503 and r.json() == {"error": "unavailable"}


def assert_probe(r: httpx.Response, *, on: bool, ready_status: int) -> None:
    """켜짐이면 준비된 앱의 상태(`ready_status`), 꺼짐이면 준비 실패 `503 unavailable`."""
    if on:
        assert r.status_code == ready_status, (r.status_code, r.text)
    else:
        assert is_readiness_503(r), (r.status_code, r.text)


class PoolCheckouts:
    """모든 SQLAlchemy 풀의 `connect`·`checkout` 이벤트 수. `with`로 연 동안만 센다."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.count = 0

    def _hit(self, *_args: Any) -> None:
        with self._lock:
            self.count += 1

    def __enter__(self) -> PoolCheckouts:
        from sqlalchemy import event
        from sqlalchemy.pool import Pool

        event.listen(Pool, "connect", self._hit)
        event.listen(Pool, "checkout", self._hit)
        return self

    def __exit__(self, *exc: object) -> None:
        from sqlalchemy import event
        from sqlalchemy.pool import Pool

        event.remove(Pool, "connect", self._hit)
        event.remove(Pool, "checkout", self._hit)


@dataclass(frozen=True)
class Config:
    """속성 테스트 한 번의 설정. 계약 "실행 환경"의 입력만 고른다."""

    sender: bool  # True면 `sms_sender=RecordingSender()`
    sms_env: str | None
    solapi: str  # "ok", "none", 또는 "missing:<이름>", "bad:<이름>"
    kakao: bool  # True면 `kakao_client=FakeKakao()`
    kakao_env: str  # "ok", "none", 또는 "only:<이름>", "missing:<이름>", "bad:<이름>"
    database: str  # "keep", "none", "broken"

    def solapi_values(self) -> dict[str, str | None]:
        return _variant(valid_solapi(), self.solapi, _BAD_SOLAPI)

    def kakao_values(self) -> dict[str, str | None]:
        return _variant(valid_kakao(), self.kakao_env, _BAD_KAKAO)

    def database_url(self) -> Any:
        return {"keep": KEEP, "none": None, "broken": "not-a-database-url"}[self.database]

    def expected_phone(self) -> bool:
        """계약 "`GET /auth/methods`" `phone` 문장과 "실행 환경"의 발송기 선택으로 기대값을 낸다."""
        if self.database != "keep":
            return False
        if self.sender:
            return True
        value = (self.sms_env or "").strip(" \t\r\n").lower()
        if value == "console":
            return True
        return value == "solapi" and self.solapi == "ok"

    def expected_kakao(self) -> bool:
        if self.database != "keep":
            return False
        return self.kakao or self.kakao_env == "ok"


_BAD_SOLAPI = {
    "SOLAPI_API_KEY": "bad-key",
    "SOLAPI_API_SECRET": "  ",
    "SOLAPI_SENDER_NUMBER": "12",
}
_BAD_KAKAO = {
    "KAKAO_REST_API_KEY": "bad-key",
    "KAKAO_CLIENT_SECRET": "s" * 129,
    "KAKAO_REDIRECT_URI": "http://retro.example.com/back",
}


def _variant(valid: dict[str, str], how: str, bad: Mapping[str, str]) -> dict[str, str | None]:
    if how == "ok":
        return dict(valid)
    if how == "none":
        return {}
    kind, _, name = how.partition(":")
    if kind == "missing":
        return {k: v for k, v in valid.items() if k != name}
    if kind == "bad":
        return {**valid, name: bad[name]}
    if kind == "only":
        return {name: valid[name]}
    raise AssertionError(how)


@contextmanager
def config_app(
    mp: pytest.MonkeyPatch, c: Config
) -> Iterator[tuple[Any, RecordingSender, FakeKakao]]:
    """`Config`대로 앱을 띄운다. 넘기지 않은 흉내도 돌려준다(불리면 안 된다)."""
    sender = RecordingSender()
    kakao = FakeKakao()
    with started_app(
        mp,
        sms_sender=sender if c.sender else UNSET,
        kakao_client=kakao if c.kakao else UNSET,
        sms_env=c.sms_env,
        solapi=c.solapi_values(),
        kakao_env=c.kakao_values(),
        database_url=c.database_url(),
    ) as client:
        yield client, sender, kakao
