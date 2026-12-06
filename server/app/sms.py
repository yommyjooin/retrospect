"""문자 발송 인터페이스와 구현 (ADR 0005).

- `SmsSender`: 앱이 의존하는 프로토콜.
- `ConsoleSender`: 로컬·테스트용. 실제로 보내지 않는다.
- `SolapiSender`: 운영 발송기(#64). 솔라피 `POST /messages/v4/send-many/detail`로 단문을 보낸다.
  실패하면 `SmsSendError(reason)`를 올리고 `app.sms` WARNING 한 줄을 남긴다.

로그·예외에는 번호(마스킹 제외), 본문, 인증번호, 키, 시크릿, 서명, 응답 본문을 남기지 않는다.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final, Protocol

import httpx

from app.security.phone import mask_phone

logger = logging.getLogger(__name__)


class SmsSender(Protocol):
    async def send(self, to_e164: str, text: str) -> None: ...


class ConsoleSender:
    """실제로 보내지 않는 로컬·테스트용 구현. 본문은 로그에 남기지 않는다."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    async def send(self, to_e164: str, text: str) -> None:
        self.sent.append((to_e164, text))
        logger.info("sms not sent (console) to=%s chars=%d", mask_phone(to_e164), len(text))


class SmsSendError(Exception):
    """발송 실패. `reason`은 server-foundation "`app.sms`" 표의 값이고 `str(err) == reason`이다."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


# 앞뒤에서 지우는 ASCII 공백류(server-foundation). `str.strip()`은 U+00A0 등도 지우므로 쓰지 않는다.
_BLANKS: Final = " \t\n\r"
# `\d`는 유니코드 숫자를, `$`는 끝 줄바꿈을 받으므로 글자를 직접 적고 fullmatch만 쓴다.
_CREDENTIAL: Final = re.compile(r"[A-Za-z0-9]{1,128}")
_SENDER_NUMBER: Final = re.compile(r"[0-9]{8,12}")
_RECIPIENT: Final = re.compile(r"\+82([0-9]{9,10})")
_ERROR_NAME: Final = re.compile(r"[A-Za-z0-9_]{1,64}")

_PATH: Final = "/messages/v4/send-many/detail"
_DATE_FORMAT: Final = "%Y-%m-%dT%H:%M:%SZ"


def _clean_credential(value: str) -> str | None:
    """키·시크릿: 앞뒤 공백류를 지운 ASCII 영문자·숫자 1~128자. 아니면 None."""
    core = value.strip(_BLANKS)
    return core if _CREDENTIAL.fullmatch(core) else None


def _clean_sender_number(value: str) -> str | None:
    """발신번호: 공백류를 지운 **다음** 하이픈을 지우고 ASCII 숫자 8~12자. 아니면 None."""
    core = value.strip(_BLANKS).replace("-", "")
    return core if _SENDER_NUMBER.fullmatch(core) else None


def _domestic(to_e164: str) -> str | None:
    """`+82` 뒤 ASCII 숫자 9~10자이면 `0` + 숫자(국내 형식). 아니면 None."""
    m = _RECIPIENT.fullmatch(to_e164)
    return "0" + m.group(1) if m else None


def _error_name(value: object) -> str | None:
    """솔라피 오류 이름은 문자열이고 ASCII 영문자·숫자·`_` 1~64자일 때만 기록한다."""
    if isinstance(value, str) and _ERROR_NAME.fullmatch(value):
        return value
    return None


@dataclass(frozen=True)
class _Failure:
    reason: str
    status: int | None = None
    error: str | None = None


def _parse_object(content: bytes) -> dict[str, Any] | None:
    """본문이 JSON 객체이면 그 dict, 아니면 None."""
    try:
        value = json.loads(content)
    except (ValueError, RecursionError):  # JSON 아님, UTF 아님, 너무 깊음
        return None
    return value if isinstance(value, dict) else None


def _judge(status: int, content: bytes) -> _Failure | None:
    """받은 응답의 성공 판정. 성공이면 None."""
    if status != 200:
        body = _parse_object(content)
        return _Failure(
            "http_status", status=status, error=_error_name(body.get("errorCode")) if body else None
        )
    body = _parse_object(content)
    if body is None:
        return _Failure("bad_response")
    failed = body.get("failedMessageList")
    if failed is None or failed == []:
        return None
    first = failed[0] if isinstance(failed, list) else None
    name = _error_name(first.get("statusCode")) if isinstance(first, dict) else None
    return _Failure("rejected", error=name)


class SolapiSender:
    """솔라피 문자 발송기(server-foundation "`app.sms`", ADR 0005).

    시도마다 `httpx.AsyncClient`를 새로 만든다. `SmsSender`에는 닫는 길이 없고, 발송기는 여러
    이벤트 루프에서 쓰일 수 있으며(연결 풀은 루프에 묶인다), 끊긴 keep-alive 연결을 다시 쓰다 난
    오류는 다시 시도하지 않는 `transport`가 되기 때문이다. 문자 양이 적어 연결 비용은 작다.
    """

    def __init__(
        self,
        api_key: str,
        api_secret: str,
        sender_number: str,
        *,
        base_url: str = "https://api.solapi.com",
        timeout_seconds: float = 5.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        key = _clean_credential(api_key)
        secret = _clean_credential(api_secret)
        number = _clean_sender_number(sender_number)
        if key is None or secret is None or number is None:
            checked = (("api_key", key), ("api_secret", secret), ("sender_number", number))
            bad = [name for name, ok in checked if ok is None]
            raise ValueError(f"invalid SolapiSender argument: {', '.join(bad)}")
        self._api_key = key
        self._api_secret = secret
        self._sender_number = number
        self._url = base_url.rstrip("/") + _PATH
        self._timeout_seconds = timeout_seconds
        self._transport = transport

    def __repr__(self) -> str:
        return f"SolapiSender(url={self._url!r}, timeout_seconds={self._timeout_seconds!r})"

    def _authorization(self) -> str:
        # 서명 date는 업무 규칙 판단이 아니라 솔라피 프로토콜 값이다.
        # 솔라피가 실제 시각과 비교하므로 주입된 clock(테스트에서는 가짜 시각)이 아니라
        # 보내는 순간의 UTC 벽시계를 쓴다(backend.md "벽시계"는 규칙 판단에 대한 것).
        date = datetime.now(UTC).strftime(_DATE_FORMAT)
        salt = secrets.token_hex(16)
        signature = hmac.new(
            self._api_secret.encode(), (date + salt).encode(), hashlib.sha256
        ).hexdigest()
        return (
            f"HMAC-SHA256 apiKey={self._api_key}, date={date}, salt={salt}, signature={signature}"
        )

    async def _post(self, body: bytes) -> tuple[int, bytes]:
        client = httpx.AsyncClient(
            transport=self._transport,
            timeout=httpx.Timeout(self._timeout_seconds),
            trust_env=False,  # 프록시 환경 변수·.netrc를 읽지 않는다
            follow_redirects=False,
        )
        try:
            response = await client.post(
                self._url,
                content=body,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": self._authorization(),
                },
            )
            return response.status_code, response.content
        finally:
            # 주입한 transport는 닫지 않는다(aclose가 transport까지 닫아 다음 발송이 깨진다).
            if self._transport is None:
                await client.aclose()

    async def _attempt(self, body: bytes) -> _Failure | None:
        """한 번의 시도. 예외는 이유만 정하고 돌려준다(원래 예외를 연결하지 않기 위해)."""
        reason: str
        try:
            async with asyncio.timeout(self._timeout_seconds) as deadline:
                status, content = await self._post(body)
        except TimeoutError:
            # 시도 전체 제한이 끝난 것만 timeout. transport가 직접 올린 TimeoutError는 transport.
            reason = "timeout" if deadline.expired() else "transport"
        except (httpx.ConnectError, httpx.ConnectTimeout):
            reason = "connect"
        except (httpx.ReadTimeout, httpx.WriteTimeout):
            reason = "timeout"
        except Exception:  # PoolTimeout, ProxyError, 끊김, httpx가 아닌 예외 모두
            reason = "transport"
        else:
            return _judge(status, content)
        return _Failure(reason)

    async def send(self, to_e164: str, text: str) -> None:
        domestic = _domestic(to_e164)
        failure: _Failure | None
        if domestic is None:
            failure = _Failure("invalid_recipient")
        else:
            message = {"to": domestic, "from": self._sender_number, "text": text, "type": "SMS"}
            # ensure_ascii(기본값): 짝 없는 서로게이트도 인코딩 오류 없이 그대로 전한다.
            body = json.dumps({"messages": [message]}).encode()
            failure = await self._attempt(body)
            # 연결을 맺지 못한 경우만 한 번 더(대표 결정 12-06). 새 date·salt·서명으로.
            if failure is not None and failure.reason == "connect":
                failure = await self._attempt(body)
        if failure is None:
            return
        parts = [f"reason={failure.reason}"]
        if failure.status is not None:
            parts.append(f"status={failure.status}")
        if failure.error is not None:
            parts.append(f"error={failure.error}")
        logger.warning("solapi send failed: %s", " ".join(parts))
        # except 밖에서 올려 __cause__·__context__가 None이다.
        # (HTTP 라이브러리 예외를 연결하지 않는다.)
        raise SmsSendError(failure.reason)
