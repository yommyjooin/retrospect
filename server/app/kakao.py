"""카카오 로그인 HTTP 호출 (server-foundation "`app.kakao`", #30, ADR 0011).

- `KakaoClient`: 앱이 의존하는 프로토콜. 엔드포인트는 이것으로만 카카오를 부른다(테스트 이음새).
- `KakaoApi`: 운영 구현. 인가 주소 만들기, 인가 코드 → 토큰 → 회원번호, 연결 끊기.
- 실패: 인가 코드 거절은 `KakaoCodeRejected`, 그 밖은 `KakaoError(reason)`. 둘 다 원인 예외를
  연결하지 않는다(`__cause__`, `__context__` 모두 None). 실패마다 `app.kakao` WARNING 한 줄.

시간 제한과 재시도는 `app.sms.SolapiSender`와 같은 규칙이다(같은 모양을 이 모듈 안에 따로 둔다. 두
기반
모듈이 서로 import하지 않게). 기능 모듈을 import하지 않는다.

로그·예외에는 인가 코드, state, 토큰(액세스·리프레시·ID), 회원번호, REST API 키, 클라이언트 시크릿,
응답 본문(형식이 맞는 오류 이름 제외)을 남기지 않는다.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from dataclasses import dataclass, field
from typing import Any, Final, Protocol
from urllib.parse import urlencode

import httpx

logger = logging.getLogger(__name__)

# 앞뒤에서 지우는 ASCII 공백류(server-foundation "실행 환경"). `str.strip()`은 U+00A0 등도 지운다.
_BLANKS: Final = " \t\n\r"
# `\d`는 유니코드 숫자를, `$`는 끝 줄바꿈을 받으므로 글자를 직접 적고 fullmatch만 쓴다.
_CREDENTIAL: Final = re.compile(r"[A-Za-z0-9]{1,128}")
# 경로: `/`로 시작, ASCII 0x21-0x7E 중 `?`, `#`이 아닌 글자 1-200자(`/` 포함).
_REDIRECT_URI: Final = re.compile(
    r"(?:https://[a-z0-9.\-]+|http://(?:localhost|127\.0\.0\.1))(?::[0-9]{1,5})?"
    r"(/[\x21-\x22\x24-\x3e\x40-\x7e]{0,199})"
)
_ERROR_NAME: Final = re.compile(r"[A-Za-z0-9_]{1,64}")
_FORM: Final = "application/x-www-form-urlencoded;charset=utf-8"
_MAX_USER_ID: Final = 2**63 - 1


@dataclass(frozen=True)
class KakaoLogin:
    """카카오 로그인 결과. `repr`·`str`에 회원번호와 토큰이 나오지 않는다."""

    user_id: int = field(repr=False)
    access_token: str = field(repr=False)

    def __str__(self) -> str:
        return "KakaoLogin(...)"


class KakaoClient(Protocol):
    def authorize_url(self, state: str) -> str: ...

    async def login(self, code: str) -> KakaoLogin: ...

    async def unlink(self, access_token: str) -> None: ...


class KakaoCodeRejected(Exception):
    """카카오가 인가 코드를 받지 않았다(만료, 이미 씀, 없음, `redirect_uri` 불일치). 인자 없음."""

    def __init__(self) -> None:
        super().__init__()


class KakaoError(Exception):
    """그 밖의 실패. `reason`은 `connect`, `timeout`, `http_status`, `bad_response`, `transport`."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def _clean_credential(value: str) -> str | None:
    core = value.strip(_BLANKS)
    return core if _CREDENTIAL.fullmatch(core) else None


def _clean_redirect_uri(value: str) -> str | None:
    core = value.strip(_BLANKS)
    return core if _REDIRECT_URI.fullmatch(core) else None


def _error_name(body: dict[str, Any] | None) -> str | None:
    """카카오 오류 이름(`error`)은 ASCII 영문자·숫자·`_` 1-64자일 때만 기록한다."""
    value = None if body is None else body.get("error")
    if isinstance(value, str) and _ERROR_NAME.fullmatch(value):
        return value
    return None


def _parse_object(content: bytes) -> dict[str, Any] | None:
    try:
        value = json.loads(content)
    except (ValueError, RecursionError):  # JSON 아님, UTF 아님, 너무 깊음
        return None
    return value if isinstance(value, dict) else None


@dataclass(frozen=True)
class _Failure:
    reason: str  # KakaoError.reason, 또는 "rejected"(KakaoCodeRejected)
    status: int | None = None
    error: str | None = None


@dataclass(frozen=True)
class _Request:
    method: str
    url: str
    headers: dict[str, str]
    content: bytes | None = None


class KakaoApi:
    """카카오 REST API 구현(`KakaoClient`).

    시도마다 `httpx.AsyncClient`를 새로 만든다(`SolapiSender`와 같은 이유: 닫는 길이 없고, 여러
    이벤트
    루프에서 쓰일 수 있고, 끊긴 keep-alive 연결을 다시 쓰다 난 오류는 다시 시도하지 않는다).
    """

    def __init__(
        self,
        rest_api_key: str,
        client_secret: str,
        redirect_uri: str,
        *,
        auth_base_url: str = "https://kauth.kakao.com",
        api_base_url: str = "https://kapi.kakao.com",
        timeout_seconds: float = 5.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        key = _clean_credential(rest_api_key)
        secret = _clean_credential(client_secret)
        redirect = _clean_redirect_uri(redirect_uri)
        if key is None or secret is None or redirect is None:
            checked = (("rest_api_key", key), ("client_secret", secret), ("redirect_uri", redirect))
            bad = [name for name, ok in checked if ok is None]
            raise ValueError(f"invalid KakaoApi argument: {', '.join(bad)}")
        self._key = key
        self._secret = secret
        self._redirect_uri = redirect
        self._auth = auth_base_url.rstrip("/")
        self._api = api_base_url.rstrip("/")
        self._timeout_seconds = timeout_seconds
        self._transport = transport

    def __repr__(self) -> str:
        return (
            f"KakaoApi(auth_base_url={self._auth!r}, api_base_url={self._api!r}, "
            f"timeout_seconds={self._timeout_seconds!r})"
        )

    def authorize_url(self, state: str) -> str:
        query = urlencode(
            [
                ("response_type", "code"),
                ("client_id", self._key),
                ("redirect_uri", self._redirect_uri),
                ("state", state),
            ]
        )
        return f"{self._auth}/oauth/authorize?{query}"

    async def login(self, code: str) -> KakaoLogin:
        form = urlencode(
            [
                ("grant_type", "authorization_code"),
                ("client_id", self._key),
                ("redirect_uri", self._redirect_uri),
                ("code", code),
                ("client_secret", self._secret),
            ]
        ).encode("ascii")
        token = _Request("POST", f"{self._auth}/oauth/token", {"Content-Type": _FORM}, form)
        result = await self._call(token)
        failure: _Failure
        if isinstance(result, _Failure):
            failure = result
        else:
            access = self._access_token(*result)
            if isinstance(access, _Failure):
                failure = access
            else:
                me = _Request(
                    "GET", f"{self._api}/v2/user/me", {"Authorization": f"Bearer {access}"}
                )
                answer = await self._call(me)
                if isinstance(answer, _Failure):
                    _log("user_me", answer)
                    raise KakaoError(answer.reason)
                user_id = self._user_id(*answer)
                if isinstance(user_id, _Failure):
                    _log("user_me", user_id)
                    raise KakaoError(user_id.reason)
                return KakaoLogin(user_id=user_id, access_token=access)
        _log("token", failure)
        # except 밖에서 올려 __cause__·__context__가 None이다.
        if failure.reason == "rejected":
            raise KakaoCodeRejected()
        raise KakaoError(failure.reason)

    async def unlink(self, access_token: str) -> None:
        request = _Request(
            "POST",
            f"{self._api}/v1/user/unlink",
            {"Authorization": f"Bearer {access_token}", "Content-Type": _FORM},
            b"",
        )
        result = await self._call(request)
        if isinstance(result, _Failure):
            failure = result
        else:
            status, content = result
            if status == 200:
                return
            failure = _Failure("http_status", status, _error_name(_parse_object(content)))
        _log("unlink", failure)
        raise KakaoError(failure.reason)

    # ------------------------------------------------------------ 응답 판정

    @staticmethod
    def _access_token(status: int, content: bytes) -> str | _Failure:
        body = _parse_object(content)
        if status != 200:
            name = _error_name(body)
            # 가정(contracts/auth.md "근거"): 오류 JSON 객체의 `error`가 `invalid_grant`면 코드
            # 거절.
            reason = "rejected" if name == "invalid_grant" else "http_status"
            return _Failure(reason, status, name)
        access = None if body is None else body.get("access_token")
        if isinstance(access, str) and access:
            return access
        return _Failure("bad_response")

    @staticmethod
    def _user_id(status: int, content: bytes) -> int | _Failure:
        body = _parse_object(content)
        if status != 200:
            return _Failure("http_status", status, _error_name(body))
        user_id = None if body is None else body.get("id")
        if type(user_id) is int and 1 <= user_id <= _MAX_USER_ID:
            return user_id
        return _Failure("bad_response")

    # ------------------------------------------------------------ HTTP

    async def _call(self, request: _Request) -> tuple[int, bytes] | _Failure:
        """요청 하나. 연결을 맺지 못한 경우만 한 번 더 시도한다(카카오에 닿았을 수 있으면 다시 안
        보냄)."""
        result = await self._attempt(request)
        if isinstance(result, _Failure) and result.reason == "connect":
            result = await self._attempt(request)
        return result

    async def _send(self, request: _Request) -> tuple[int, bytes]:
        client = httpx.AsyncClient(
            transport=self._transport,
            timeout=httpx.Timeout(self._timeout_seconds),
            trust_env=False,  # 프록시 환경 변수·.netrc를 읽지 않는다
            follow_redirects=False,
        )
        try:
            response = await client.request(
                request.method, request.url, headers=request.headers, content=request.content
            )
            return response.status_code, response.content
        finally:
            # 주입한 transport는 닫지 않는다(aclose가 transport까지 닫아 다음 호출이 깨진다).
            if self._transport is None:
                await client.aclose()

    async def _attempt(self, request: _Request) -> tuple[int, bytes] | _Failure:
        """한 번의 시도. 예외는 이유만 정하고 돌려준다(원래 예외를 연결하지 않기 위해)."""
        reason: str
        try:
            async with asyncio.timeout(self._timeout_seconds) as deadline:
                return await self._send(request)
        except TimeoutError:
            # 시도 전체 제한이 끝난 것만 timeout. transport가 직접 올린 TimeoutError는 transport.
            reason = "timeout" if deadline.expired() else "transport"
        except (httpx.ConnectError, httpx.ConnectTimeout):
            reason = "connect"
        except (httpx.ReadTimeout, httpx.WriteTimeout):
            reason = "timeout"
        except Exception:  # PoolTimeout, ProxyError, 끊김, httpx가 아닌 예외 모두
            reason = "transport"
        return _Failure(reason)


def _log(call: str, failure: _Failure) -> None:
    parts = [f"reason={failure.reason}"]
    if failure.status is not None:
        parts.append(f"status={failure.status}")
    if failure.error is not None:
        parts.append(f"error={failure.error}")
    logger.warning("kakao %s failed: %s", call, " ".join(parts))
