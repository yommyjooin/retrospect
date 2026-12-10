"""#30 카카오 로그인 인수 테스트 도우미.

계약: `docs/architecture/contracts/auth.md` "카카오 로그인"(state 쿠키, 테스트 이음새, 데이터),
`contracts/accounts-delete.md` `POST /me/delete/kakao`, `server-foundation.md` "`app.kakao`",
`PhoneCrypto.kakao_hash`.
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.

- 서버는 카카오를 `create_app(kakao_client=...)`로 받은 `KakaoClient`로만 부른다(테스트 이음새).
  `FakeKakao`가 그 가짜다. 받은 인자(`state`, `code`, 토큰)와 부른 횟수를 남긴다.
- `app.kakao`의 이름(`KakaoLogin`, `KakaoCodeRejected`, `KakaoError`)은 구현 전에는 없으므로
  `importlib`로 부를 때마다 가져온다(수집 단계에서 다른 파일까지 막지 않게).
- `kakao_hash` 기대값은 구현을 거치지 않고 tink로 직접 계산한다(server-foundation 문장 그대로:
  MAC 키셋 primary 키로 `b"retrospect:users.kakao_hash:" + 10진수`의 MAC, 소문자 hex 74자).
"""

from __future__ import annotations

import importlib
import os
import secrets
import threading
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx
from tink import mac

from tests.acceptance.support import parse_keyset
from tests.acceptance.support_answers import Person
from tests.acceptance.support_web import (
    ORIGIN,
    SetCookie,
    WebApi,
    _assert_common_attrs,
    assert_issued_cookie,
    parse_set_cookie,
)

__all__ = [
    "KAKAO_ENV",
    "KAKAO_HASH_DOMAIN",
    "MAX_KAKAO_ID",
    "STATE_COOKIE",
    "FakeKakao",
    "KakaoAppFactory",
    "KakaoPerson",
    "KakaoWeb",
    "Started",
    "assert_no_state_cookie",
    "assert_state_cleared",
    "assert_state_issued",
    "expected_kakao_hash",
    "kakao_module",
    "new_kakao_id",
    "state_set_cookies",
    "user_ids_with_kakao_hash",
]

STATE_COOKIE = "__Host-kakao_state"
STATE_MAX_AGE = "600"
KAKAO_HASH_DOMAIN = b"retrospect:users.kakao_hash:"
MAX_KAKAO_ID = 2**63 - 1
KAKAO_ENV = ("KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_REDIRECT_URI")

_used_ids: set[int] = set()
_ids_lock = threading.Lock()
_DEFAULT = object()


def kakao_module() -> Any:
    """계약 모듈 `app.kakao`. 구현 전에는 없으므로 mypy가 막지 않도록 `importlib`로 가져온다."""
    return importlib.import_module("app.kakao")


def new_kakao_id() -> int:
    """이 테스트 세션에서 처음 쓰는 무작위 카카오 회원번호(10자리 이상, 64비트 안)."""
    with _ids_lock:
        while True:
            value = 10**9 + secrets.randbelow(2**62)
            if value not in _used_ids:
                _used_ids.add(value)
                return value


def expected_kakao_hash(kakao_id: int, mac_keyset: str | None = None) -> str:
    """server-foundation `PhoneCrypto.kakao_hash`의 기대값(tink로 직접 계산)."""
    keyset = mac_keyset if mac_keyset is not None else os.environ["PHONE_MAC_KEYSET"]
    primitive = parse_keyset(keyset).primitive(mac.Mac)
    return primitive.compute_mac(KAKAO_HASH_DOMAIN + str(kakao_id).encode("ascii")).hex()


async def user_ids_with_kakao_hash(engine: Any, kakao_hash: str) -> list[str]:
    from sqlalchemy import text

    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT id FROM users WHERE kakao_hash = :h"), {"h": kakao_hash}
        )
        return [str(r[0]) for r in rows]


# ---------------------------------------------------------------- 가짜 카카오


class FakeKakao:
    """`app.kakao.KakaoClient` 가짜. 여러 스레드에서 불려도 안전하다.

    - `grant(kakao_id)`: 그 회원번호로 로그인되는 새 인가 코드를 만든다(토큰도 새로).
    - `grant_error(exc)`: `login`이 그 예외를 올리는 코드.
    - 모르는 코드, 이미 쓴 코드면 `KakaoCodeRejected`(카카오가 거절하는 것과 같다).
    - `unlink_error`가 있으면 `unlink`가 그 예외를 올린다(부른 기록은 남긴다).
    - `before_login`이 있으면 `login`이 결과를 내기 전에 부른다(동시성 테스트용).
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.states: list[str] = []
        self.urls: list[str] = []
        self.codes: list[str] = []
        self.unlinked: list[str] = []
        self._grants: dict[str, tuple[int, str] | BaseException] = {}
        self._tokens: dict[str, str] = {}
        self.unlink_error: BaseException | None = None
        self.before_login: Callable[[str], None] | None = None

    # -- KakaoClient

    def authorize_url(self, state: str) -> str:
        with self._lock:
            self.states.append(state)
            url = f"https://kauth.fake.example/oauth/authorize?n={len(self.states)}&state={state}"
            self.urls.append(url)
            return url

    async def login(self, code: str) -> Any:
        with self._lock:
            self.codes.append(code)
            # 카카오처럼 인가 코드는 한 번만 쓰인다(다시 쓰면 거절, auth 계약 "근거" KOE320).
            outcome = self._grants.pop(code, None)
        hook = self.before_login
        if hook is not None:
            hook(code)
        k = kakao_module()
        if outcome is None:
            raise k.KakaoCodeRejected()
        if isinstance(outcome, BaseException):
            raise outcome
        user_id, token = outcome
        return k.KakaoLogin(user_id=user_id, access_token=token)

    async def unlink(self, access_token: str) -> None:
        with self._lock:
            self.unlinked.append(access_token)
            error = self.unlink_error
        if error is not None:
            raise error

    # -- 테스트 쪽

    def grant(self, kakao_id: int, token: str | None = None) -> str:
        code = "kc" + secrets.token_urlsafe(24)
        access = token or ("kt" + secrets.token_urlsafe(24))
        with self._lock:
            self._grants[code] = (kakao_id, access)
            self._tokens[code] = access
        return code

    def grant_error(self, exc: BaseException) -> str:
        code = "kc" + secrets.token_urlsafe(24)
        with self._lock:
            self._grants[code] = exc
        return code

    def token_of(self, code: str) -> str:
        """`grant`로 만든 코드의 액세스 토큰(코드를 쓴 뒤에도)."""
        with self._lock:
            return self._tokens[code]

    def forget(self) -> None:
        """지금까지 부른 기록을 지운다(준비 단계의 로그인 등). 만들어 둔 코드는 그대로다."""
        with self._lock:
            self.states.clear()
            self.urls.clear()
            self.codes.clear()
            self.unlinked.clear()

    def calls(self) -> tuple[int, int, int]:
        """(authorize_url, login, unlink) 부른 횟수."""
        with self._lock:
            return len(self.states), len(self.codes), len(self.unlinked)


# ---------------------------------------------------------------- 쿠키


def state_set_cookies(r: httpx.Response) -> list[SetCookie]:
    """응답의 `Set-Cookie` 중 이름이 정확히 `__Host-kakao_state`인 것."""
    parsed = [parse_set_cookie(v) for v in r.headers.get_list("set-cookie")]
    return [c for c in parsed if c.name == STATE_COOKIE]


def assert_state_issued(r: httpx.Response) -> str:
    """state 쿠키 발급이 정확히 하나: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`,
    `Max-Age=600`, `Domain` 없음, 값이 비어 있지 않다. 쿠키 값을 돌려준다."""
    found = state_set_cookies(r)
    assert len(found) == 1, f"state 쿠키 발급은 정확히 하나: {[c.raw for c in found]}"
    c = found[0]
    _assert_common_attrs(c)
    assert c.attrs.get("max-age") == STATE_MAX_AGE, c.raw
    assert c.value not in ("", '""'), "state 쿠키 값이 비어 있으면 안 된다"
    return c.value


def assert_state_cleared(r: httpx.Response) -> None:
    """state 쿠키 지우기가 정확히 하나: 빈 값, `Max-Age=0`, 공통 속성, `Domain` 없음."""
    found = state_set_cookies(r)
    assert len(found) == 1, f"state 쿠키 지우기는 정확히 하나: {[c.raw for c in found]}"
    c = found[0]
    assert c.value in ("", '""'), f"지우는 state 쿠키 값은 비어야 한다: {c.raw}"
    _assert_common_attrs(c)
    assert c.attrs.get("max-age") == "0", c.raw


def assert_no_state_cookie(r: httpx.Response) -> None:
    found = state_set_cookies(r)
    assert found == [], f"state 쿠키 Set-Cookie가 있으면 안 된다: {[c.raw for c in found]}"


# ---------------------------------------------------------------- HTTP 도우미


@dataclass
class KakaoPerson(Person):
    """카카오로 로그인한 계정. `phone`은 빈 문자열(번호 없음), `token`은 세션 토큰(쿠키 값)."""

    kakao_id: int = 0


@dataclass
class Started:
    """`POST /auth/kakao/start` 성공 하나: 서버가 가짜에 넘긴 state와 발급한 쿠키 값."""

    state: str
    cookie: str
    purpose: str
    response: httpx.Response


def _cookie_line(pairs: list[tuple[str, str]]) -> str:
    return "; ".join(f"{n}={v}" for n, v in pairs)


class KakaoWeb(WebApi):
    """카카오 엔드포인트 도우미. 기본은 웹 요청(`X-Client: web`, `Origin: ORIGIN`)."""

    kakao: FakeKakao

    def __init__(self, client: Any, clock: Any, sender: Any, kakao: FakeKakao) -> None:
        super().__init__(client, clock, sender)
        self.kakao = kakao

    def start(
        self,
        purpose: object = "login",
        *,
        origin: str | None = ORIGIN,
        x_client: str | None = "web",
        body: object = _DEFAULT,
        content: bytes | None = None,
        bearer: str | None = None,
        cookie: str | None = None,
    ) -> httpx.Response:
        payload = {"purpose": purpose} if body is _DEFAULT else body
        if content is not None:
            return self.send(
                "POST",
                "/auth/kakao/start",
                content=content,
                origin=origin,
                x_client=x_client,
                bearer=bearer,
                cookie=cookie,
            )
        return self.send(
            "POST",
            "/auth/kakao/start",
            json=payload,
            origin=origin,
            x_client=x_client,
            bearer=bearer,
            cookie=cookie,
        )

    def begin(self, purpose: str = "login") -> Started:
        """`start` 성공(200, state 쿠키 발급, `authorize_url`은 가짜가 준 값 그대로)."""
        before = len(self.kakao.states)
        r = self.start(purpose)
        assert r.status_code == 200, r.text
        assert len(self.kakao.states) == before + 1, "start는 authorize_url을 정확히 한 번 부른다"
        body = r.json()
        assert body == {"authorize_url": self.kakao.urls[-1]}, body
        cookie = assert_state_issued(r)
        return Started(self.kakao.states[-1], cookie, purpose, r)

    def callback(
        self,
        path: str,
        code: object,
        state: object,
        state_cookie: str | None,
        *,
        session: str | None = None,
        bearer: str | None = None,
        authorization: str | None = None,
        origin: str | None = ORIGIN,
        x_client: str | None = "web",
        body: object = _DEFAULT,
        content: bytes | None = None,
    ) -> httpx.Response:
        """`code`·`state`를 본문으로, state 쿠키(와 세션 쿠키)를 `Cookie`로 보낸다."""
        pairs: list[tuple[str, str]] = []
        if state_cookie is not None:
            pairs.append((STATE_COOKIE, state_cookie))
        if session is not None:
            pairs.append(("__Host-session", session))
        headers = {"Cookie": _cookie_line(pairs)} if pairs else None
        payload = {"code": code, "state": state} if body is _DEFAULT else body
        if content is not None:
            return self.send(
                "POST",
                path,
                content=content,
                headers=headers,
                bearer=bearer,
                authorization=authorization,
                origin=origin,
                x_client=x_client,
            )
        return self.send(
            "POST",
            path,
            json=payload,
            headers=headers,
            bearer=bearer,
            authorization=authorization,
            origin=origin,
            x_client=x_client,
        )

    def kakao_login(
        self, code: object, state: object, state_cookie: str | None, **kw: Any
    ) -> httpx.Response:
        return self.callback("/auth/kakao/login", code, state, state_cookie, **kw)

    def delete_kakao(
        self, code: object, state: object, state_cookie: str | None, **kw: Any
    ) -> httpx.Response:
        return self.callback("/me/delete/kakao", code, state, state_cookie, **kw)

    def login_with(self, kakao_id: int) -> httpx.Response:
        """그 회원번호로 처음부터 끝까지 로그인한 응답(상태는 확인하지 않는다)."""
        code = self.kakao.grant(kakao_id)
        s = self.begin("login")
        return self.kakao_login(code, s.state, s.cookie)

    def sign_in(self, kakao_id: int | None = None, nickname: str | None = None) -> KakaoPerson:
        """카카오로 로그인한다(200, 세션 쿠키 발급 확인). `nickname`이 있으면 처음 짓는다."""
        from tests.acceptance.support_icons import fresh_icon

        kid = kakao_id if kakao_id is not None else new_kakao_id()
        r = self.login_with(kid)
        assert r.status_code == 200, r.text
        token = session_value(r)
        user_id = r.json()["user"]["id"]
        uuid.UUID(user_id)
        p = KakaoPerson(phone="", token=token, user_id=user_id, kakao_id=kid)
        if nickname is not None:
            made = self.post_profile(token, {"nickname": nickname, "icon": fresh_icon()})
            assert made.status_code == 201, made.text
            p.nickname = made.json()["nickname"]
            p.icon = made.json()["icon"]
        return p

    def confirm_delete(
        self, p: Person, *, kakao_id: int | None = None, via: str = "cookie"
    ) -> tuple[httpx.Response, str]:
        """`start(account_delete)` → `POST /me/delete/kakao`. (응답, 그 요청의 액세스 토큰)."""
        kid = kakao_id if kakao_id is not None else getattr(p, "kakao_id", new_kakao_id())
        code = self.kakao.grant(kid)
        s = self.begin("account_delete")
        if via == "cookie":
            r = self.delete_kakao(code, s.state, s.cookie, session=p.token)
        else:
            r = self.delete_kakao(code, s.state, s.cookie, bearer=p.token)
        return r, self.kakao.token_of(code)


def session_value(r: httpx.Response) -> str:
    """카카오 로그인 성공 응답: `Set-Cookie`가 둘(세션 쿠키 발급, state 쿠키 지우기). 세션 값."""
    lines = r.headers.get_list("set-cookie")
    assert len(lines) == 2, f"Set-Cookie는 세션 발급과 state 지우기 둘: {lines}"
    assert_state_cleared(r)
    session_lines = [ln for ln in lines if parse_set_cookie(ln).name != STATE_COOKIE]
    only_session = httpx.Response(200, headers=[("set-cookie", ln) for ln in session_lines])
    return assert_issued_cookie(only_session)


KakaoAppFactory = Callable[..., KakaoWeb]
"""`kakao_app_factory` 픽스처의 타입. conftest 설명을 본다."""
