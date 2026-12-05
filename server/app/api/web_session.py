"""웹 세션: 인증 출처, CSRF 검사, 세션 쿠키 발급·지우기 (contracts/auth.md "웹 세션", #80).

공개 이름(계약 "인증 출처" 끝 문단): `is_web_request`, `csrf_ok`, `Credential`, `session_gate`,
`set_session_cookie`, `clear_session_cookie`. API 모듈(common, auth, account_delete)이 같이 쓴다.

- 웹 요청: `X-Client` 값이 정확히 `web`.
- 인증 출처: `Authorization` 헤더가 있으면 Bearer(쿠키는 보지 않는다). 없고 `__Host-session`
  쿠키가 있으면 쿠키. 둘 다 없으면 출처 없음(401, 쿠키 지우기 없음).
- CSRF 통과: 웹 요청이고 `Origin`이 허용 출처(`app.state.web_origins`, `create_app`이
  `WEB_ORIGINS`에서 한 번 읽는다) 중 하나와 정확히 같다. 허용 출처가 없으면 모두 실패.
- 쿠키 헤더는 직접 만든다. Starlette `set_cookie`/`delete_cookie`는 `SameSite=strict`(소문자),
  지우기 값 `""`(따옴표), 벽시계 `expires=`를 붙여 계약·주입 시계 규칙과 다르다.

이 모듈은 요청 헤더·쿠키·`Origin` 값을 로그에 남기지 않는다. 오류 응답에도 넣지 않는다.
`app.api.common`이 이 모듈을 import하므로 여기서는 common을 import하지 않는다.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Final, Literal

from fastapi import Request, Response
from fastapi.responses import JSONResponse

from app.services.auth import SESSION_TTL

_COOKIE: Final = "__Host-session"
_ATTRS: Final = "Path=/; Secure; HttpOnly; SameSite=Strict"
_MAX_AGE: Final = int(SESSION_TTL.total_seconds())
_STATE_CHANGING: Final = frozenset({"POST", "PUT", "PATCH", "DELETE"})


@dataclass(frozen=True)
class Credential:
    """인증 출처와 그 세션 토큰(비어 있지 않음)."""

    source: Literal["bearer", "cookie"]
    token: str

    def unauthorized(self) -> JSONResponse:
        """이 출처의 `401`. 쿠키 출처면 쿠키 지우기를 붙인다."""
        return _unauthorized(clear=self.source == "cookie")


def is_web_request(request: Request) -> bool:
    return request.headers.get("x-client") == "web"


def csrf_ok(request: Request) -> bool:
    """웹 요청이고 `Origin`이 허용 출처 중 하나와 정확히 같으면 True."""
    origins: frozenset[str] = getattr(request.app.state, "web_origins", frozenset())
    return is_web_request(request) and request.headers.get("origin") in origins


def session_gate(
    request: Request, parse_bearer: Callable[[str], str | None]
) -> Credential | Response:
    """준비 확인 뒤, 세션 조회 전의 관문: 출처 판단 → (쿠키 + 상태 변경) CSRF `403` → `401`.

    `parse_bearer`는 `Authorization` 값에서 토큰을 꺼낸다(형식이 틀리면 None). DB에 가지 않는다.
    """
    header = request.headers.get("authorization")
    if header is not None:
        token = parse_bearer(header)
        if token is None:
            return _unauthorized(clear=False)
        return Credential("bearer", token)
    raw = request.cookies.get(_COOKIE)
    if raw is None:
        return _unauthorized(clear=False)
    if request.method in _STATE_CHANGING and not csrf_ok(request):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    if not raw:
        return _unauthorized(clear=True)
    return Credential("cookie", raw)


def set_session_cookie(response: Response, token: str) -> None:
    """세션 쿠키 발급. 토큰은 URL-safe base64라 쿠키 값 문법(cookie-octet) 안이다."""
    response.headers.append("set-cookie", f"{_COOKIE}={token}; Max-Age={_MAX_AGE}; {_ATTRS}")


def clear_session_cookie(response: Response) -> None:
    """쿠키 지우기: 빈 값, `Max-Age=0`. `expires`는 붙이지 않는다(벽시계를 쓰지 않는다)."""
    response.headers.append("set-cookie", f"{_COOKIE}=; Max-Age=0; {_ATTRS}")


def _unauthorized(*, clear: bool) -> JSONResponse:
    response = JSONResponse(
        {"error": "unauthorized"}, status_code=401, headers={"WWW-Authenticate": "Bearer"}
    )
    if clear:
        clear_session_cookie(response)
    return response
