"""웹 세션(#80) 인수 테스트 도우미: 세션 쿠키, CSRF, CORS, 캐시 금지.

계약: `docs/architecture/contracts/auth.md` "웹 세션",
`contracts/accounts-delete.md` `POST /me/delete`,
`docs/architecture/server-foundation.md` `WEB_ORIGINS`.
conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.

- 요청 쿠키는 `Cookie` 헤더로 직접 보낸다. 테스트 클라이언트의 쿠키 저장소는 요청마다 비운다
  (`Secure` 쿠키를 `http://testserver`로 다시 보낼지는 저장소 규칙이라 테스트가 기대지 않는다).
- 응답 `Set-Cookie`는 RFC 6265 문법대로 직접 나눈다. 속성 이름은 대소문자를 가리지 않는다
  (RFC 6265 5.2). `SameSite` 값도 대소문자를 가리지 않고 비교한다(RFC 6265bis, 브라우저 동작).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import httpx

from tests.acceptance.support import _auth_headers, new_phone
from tests.acceptance.support_answers import Person
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_icons import fresh_icon

__all__ = [
    "FORBIDDEN",
    "ORIGIN",
    "SESSION_COOKIE",
    "SetCookie",
    "WebApi",
    "WebAppFactory",
    "assert_cleared_cookie",
    "assert_forbidden",
    "assert_issued_cookie",
    "assert_no_session_cookie",
    "cookie_header",
    "header_tokens",
    "parse_set_cookie",
    "session_set_cookies",
]

SESSION_COOKIE = "__Host-session"
# 테스트가 허용 출처로 두는 값(계약 형식 `https://<호스트>`).
ORIGIN = "https://retro.example.com"
FORBIDDEN = {"error": "forbidden"}
COOKIE_MAX_AGE = "2592000"


@dataclass
class SetCookie:
    """`Set-Cookie` 한 줄. `attrs`의 키는 소문자 속성 이름, 값은 속성 값(값 없는 속성은 `None`)."""

    name: str
    value: str
    attrs: dict[str, str | None] = field(default_factory=dict)
    raw: str = ""


def parse_set_cookie(line: str) -> SetCookie:
    """RFC 6265 5.2 순서대로 `name=value; Attr; Attr=v`를 나눈다. 같은 속성이 둘이면 실패한다."""
    first, *rest = line.split(";")
    assert "=" in first, f"Set-Cookie에 이름=값이 없다: {line!r}"
    name, value = first.split("=", 1)
    cookie = SetCookie(name=name.strip(), value=value.strip(), raw=line)
    for part in rest:
        part = part.strip()
        if not part:
            continue
        if "=" in part:
            key, v = part.split("=", 1)
            key, val = key.strip().lower(), v.strip()
        else:
            key, val = part.lower(), None
        assert key not in cookie.attrs, f"Set-Cookie에 {key} 속성이 두 번 있다: {line!r}"
        cookie.attrs[key] = val
    return cookie


def session_set_cookies(r: httpx.Response) -> list[SetCookie]:
    """응답의 `Set-Cookie` 중 이름이 정확히 `__Host-session`인 것."""
    parsed = [parse_set_cookie(v) for v in r.headers.get_list("set-cookie")]
    return [c for c in parsed if c.name == SESSION_COOKIE]


def _assert_common_attrs(c: SetCookie) -> None:
    assert "httponly" in c.attrs and c.attrs["httponly"] is None, c.raw
    assert "secure" in c.attrs and c.attrs["secure"] is None, c.raw
    samesite = c.attrs.get("samesite")
    assert samesite is not None and samesite.lower() == "strict", c.raw
    assert c.attrs.get("path") == "/", c.raw
    assert "domain" not in c.attrs, f"Domain 속성이 있으면 안 된다: {c.raw}"


def assert_issued_cookie(r: httpx.Response) -> str:
    """웹 로그인 응답: `Set-Cookie`가 정확히 하나이고 발급 쿠키 모양이다.

    쿠키 값(토큰)을 돌려준다.
    """
    lines = r.headers.get_list("set-cookie")
    assert len(lines) == 1, f"Set-Cookie는 정확히 하나여야 한다: {lines}"
    c = parse_set_cookie(lines[0])
    assert c.name == SESSION_COOKIE, c.raw
    _assert_common_attrs(c)
    assert c.attrs.get("max-age") == COOKIE_MAX_AGE, c.raw
    assert c.value, "발급 쿠키 값은 세션 토큰이다(비어 있으면 안 된다)"
    return c.value


def assert_cleared_cookie(r: httpx.Response) -> None:
    """응답에 "쿠키 지우기"가 정확히 하나 있다: 빈 값, `Max-Age=0`, 공통 속성, `Domain` 없음.

    빈 값은 `` 또는 따옴표로 감싼 빈 값 `""`을 받는다(모호점으로 보고).
    """
    found = session_set_cookies(r)
    assert len(found) == 1, f"세션 쿠키 지우기는 정확히 하나여야 한다: {[c.raw for c in found]}"
    c = found[0]
    assert c.value in ("", '""'), f"지우는 쿠키 값은 비어야 한다: {c.raw}"
    _assert_common_attrs(c)
    assert c.attrs.get("max-age") == "0", c.raw


def assert_no_session_cookie(r: httpx.Response) -> None:
    """응답에 세션 쿠키 `Set-Cookie`가 없다(발급도 지우기도)."""
    found = session_set_cookies(r)
    assert found == [], f"세션 쿠키 Set-Cookie가 있으면 안 된다: {[c.raw for c in found]}"


def assert_forbidden(r: httpx.Response) -> None:
    assert r.status_code == 403, (r.status_code, r.text)
    assert r.json() == FORBIDDEN, r.text
    assert_no_session_cookie(r)


def header_tokens(r: httpx.Response, name: str) -> list[str]:
    """쉼표로 나뉜 헤더 값(여러 줄 포함)을 소문자 토큰 목록으로."""
    out: list[str] = []
    for line in r.headers.get_list(name):
        out.extend(t.strip().lower() for t in line.split(",") if t.strip())
    return out


def cookie_header(value: str, name: str = SESSION_COOKIE) -> dict[str, str]:
    return {"Cookie": f"{name}={value}"}


_DEFAULT = object()


class WebApi(DeleteApi):
    """웹 요청 도우미. `send`는 쿠키·`Origin`·`X-Client`를 마음대로 조합해 보낸다."""

    def send(
        self,
        method: str,
        path: str,
        *,
        cookie: str | None = None,
        bearer: str | None = None,
        authorization: str | None = None,
        origin: str | None = ORIGIN,
        x_client: str | None = "web",
        json: object = _DEFAULT,
        content: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        """요청 하나. 기본은 웹 요청(`X-Client: web`, `Origin: ORIGIN`).

        `origin`, `x_client`가 `None`이면 그 헤더를 뺀다.
        """
        h: dict[str, str] = dict(_auth_headers(bearer, authorization))
        if cookie is not None:
            h.update(cookie_header(cookie))
        if origin is not None:
            h["Origin"] = origin
        if x_client is not None:
            h["X-Client"] = x_client
        if headers:
            h.update(headers)
        kwargs: dict[str, Any] = {"headers": h}
        if content is not None:
            kwargs["content"] = content
            h.setdefault("Content-Type", "application/json")
        elif json is not _DEFAULT:
            kwargs["json"] = json
        self.client.cookies.clear()
        try:
            return self._keep(self.client.request(method, path, **kwargs))
        finally:
            self.client.cookies.clear()

    # ------------------------------------------------------------ 로그인

    def web_verify(
        self,
        phone: object,
        code: object,
        *,
        origin: str | None = ORIGIN,
        x_client: str | None = "web",
    ) -> httpx.Response:
        return self.send(
            "POST",
            "/auth/otp/verify",
            json={"phone": phone, "code": code},
            origin=origin,
            x_client=x_client,
        )

    def web_request(
        self, phone: object, *, origin: str | None = ORIGIN, x_client: str | None = "web"
    ) -> httpx.Response:
        return self.send(
            "POST", "/auth/otp/request", json={"phone": phone}, origin=origin, x_client=x_client
        )

    def web_login(self, phone: str | None = None, nickname: str | None = None) -> Person:
        """웹 요청으로 로그인한다(200·쿠키 발급 확인). `Person.token`은 쿠키 값이다.

        `nickname`이 있으면 준비 단계로 쿠키 세션의 `POST /me/profile`로 처음 짓는다(201 확인,
        아이콘은 `fresh_icon`). `PUT /me/nickname`은 처음 짓기 전이면 `409 profile_required`다
        (`contracts/answers.md`, #76 2a).
        """
        phone = phone or new_phone()
        code = self.issue(phone)
        r = self.web_verify(phone, code)
        assert r.status_code == 200, r.text
        token = assert_issued_cookie(r)
        p = Person(phone=phone, token=token, user_id=r.json()["user"]["id"])
        if nickname is not None:
            made = self.send(
                "POST",
                "/me/profile",
                cookie=token,
                json={"nickname": nickname, "icon": fresh_icon()},
            )
            assert made.status_code == 201, made.text
            p.nickname = made.json()["nickname"]
            p.icon = made.json()["icon"]
        return p


WebAppFactory = Callable[..., WebApi]
"""`web_app_factory` 픽스처의 타입.

`(*, origins=ORIGIN, app_clock=None, sms_sender=None, raise_server_exceptions=True,
origin_secret=None) -> WebApi`.

`origins`가 `None`이면 `WEB_ORIGINS`를 지운 채로 `create_app()`을 부른다. `origin_secret`도 같다
(`None`이면 `ORIGIN_SECRET`을 지운다).
"""
