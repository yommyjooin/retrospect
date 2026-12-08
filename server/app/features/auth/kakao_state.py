"""카카오 state 쿠키 (contracts/auth.md "카카오 로그인" "state 쿠키", #30).

auth 기능의 내부 모듈이다(`import-linter`: auth 안에서만 import). 기능 밖(accounts의
`POST /me/delete/kakao`)은 `app.features.auth`가 내보내는 `kakao_state_ok`,
`clear_kakao_state_cookie`, `KAKAO_PURPOSE_ACCOUNT_DELETE`만 쓴다.

- `POST /auth/kakao/start`가 state(`secrets.token_urlsafe(32)`)를 새로 만들고, 목적과 묶어
  `__Host-kakao_state` 쿠키(HttpOnly, Secure, SameSite=Strict, Path=/, Max-Age=600)로 그 브라우저에
  준다.
- 쿠키 값은 `<목적 글자>.<state>`다(`l` = login, `d` = account_delete). state는 URL-safe base64라
  `.`이
  없다. 서명도 DB 행도 없다: `__Host-` + HttpOnly 쿠키는 다른 사이트가 심거나 읽을 수 없다(계약
  "이유").
- 판정(`kakao_state_ok`): 요청 `Cookie` 헤더에 그 이름이 정확히 하나이고 비어 있지 않다 → 본문
  state가
  쿠키의 state와 같다(`hmac.compare_digest`) → 목적이 같다. Starlette `request.cookies`는 같은
  이름을
  하나로 합치므로 헤더를 직접 푼다.
- 쿠키 헤더는 직접 만든다(`web_session`과 같은 이유: Starlette `set_cookie`는 `SameSite=strict`,
  지우기
  값 `""`, 벽시계 `expires=`를 붙인다).

state·쿠키 값은 로그에 남기지 않고, 오류 응답에도 넣지 않는다.
"""

from __future__ import annotations

import hmac
import secrets
from typing import Final

from fastapi import Request, Response

KAKAO_PURPOSE_LOGIN: Final = "login"
KAKAO_PURPOSE_ACCOUNT_DELETE: Final = "account_delete"

_COOKIE: Final = "__Host-kakao_state"
_ATTRS: Final = "Path=/; Secure; HttpOnly; SameSite=Strict"
_MAX_AGE: Final = 600
_STATE_BYTES: Final = 32  # token_urlsafe(32): 43자, 무작위성 256비트
_TAGS: Final = {KAKAO_PURPOSE_LOGIN: "l", KAKAO_PURPOSE_ACCOUNT_DELETE: "d"}


def new_kakao_state() -> str:
    """새 state: `secrets.token_urlsafe(32)`(43자, URL-safe, 무작위성 256비트). 매번 다르다."""
    return secrets.token_urlsafe(_STATE_BYTES)


def set_kakao_state_cookie(response: Response, state: str, purpose: str) -> None:
    """state를 목적과 묶은 쿠키를 붙인다. `purpose`는 두 목적 중 하나(호출자가 검사했다)."""
    response.headers.append(
        "set-cookie", f"{_COOKIE}={_TAGS[purpose]}.{state}; Max-Age={_MAX_AGE}; {_ATTRS}"
    )


def clear_kakao_state_cookie(response: Response) -> None:
    """state 쿠키 지우기: 빈 값, `Max-Age=0`. `expires`는 붙이지 않는다(벽시계를 쓰지 않는다)."""
    response.headers.append("set-cookie", f"{_COOKIE}=; Max-Age=0; {_ATTRS}")


def _cookie_values(request: Request) -> list[str]:
    """요청 `Cookie` 헤더(여러 줄이어도)에서 이름이 정확히 `__Host-kakao_state`인 값 모두."""
    found: list[str] = []
    for line in request.headers.getlist("cookie"):
        for pair in line.split(";"):
            name, sep, value = pair.strip(" \t").partition("=")
            if sep and name == _COOKIE:
                found.append(value)
    return found


def _ascii_bytes(value: str) -> bytes | None:
    try:
        return value.encode("ascii")
    except UnicodeEncodeError:  # 비 ASCII·짝 없는 서로게이트: 우리가 만든 state일 수 없다
        return None


def kakao_state_ok(request: Request, state: object, purpose: str) -> bool:
    """state가 맞다(계약 "state 쿠키" 1-3). `state`는 본문의 값 그대로(문자열이 아닐 수 있다)."""
    values = _cookie_values(request)
    if len(values) != 1 or not values[0]:
        return False
    tag, sep, issued = values[0].partition(".")
    if not sep or not issued or not isinstance(state, str):
        return False
    given = _ascii_bytes(state)
    expected = _ascii_bytes(issued)
    if given is None or expected is None:
        return False
    # 값에 따라 시간이 달라지지 않는 비교. 목적은 비밀이 아니라 그다음에 본다.
    same = hmac.compare_digest(given, expected)
    return same and tag == _TAGS.get(purpose)
