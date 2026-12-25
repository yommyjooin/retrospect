"""`POST /client-reports`: 화면 보기, Web Vitals, 클라이언트 오류 보고(contracts/client-reports.md).

공개 이름(계약): `router`, `WEB_ROUTES`. 그 밖은 모두 `_`로 시작한다(backend.md 2절).

- 응답은 언제나 `204`(본문 없음)다. 받은 항목마다 로그 줄 하나를 `204`를 돌려주기 전에 쓴다.
  DB·키셋·문자 발송기를 쓰지 않으므로 준비 안 됨이어도 그대로 동작한다.
- 인증·쿠키·CSRF를 보지 않는다(`logged_in` 의존성을 쓰지 않는다). 그래서 `401`·`403`·`503`과
  쿠키 지우기 `Set-Cookie`가 없다.
- 상태(IP 키별 횟수 창, 이유별 버린 수)는 앱마다 메모리에 둔다(`app.state.client_reports`,
  결정 4-3). 라우터 lifespan(앱 lifespan 안쪽에 합쳐진다)이 시작할 때 만들고, 끝날 때 남은 버린
  수를 한 줄 남긴다.
- 요청 하나의 순서: 시계 → 분 넘김(지난 분의 `report_drop` 줄) → IP 키 창 검사·기록 → 본문 읽기 →
  JSON → 항목 검사·거르기 → 줄. 본문 읽기 전에는 `await`가 없으므로 한 이벤트 루프 안에서 같은
  IP 키로 동시에 와도 창마다 받는 수는 30을 넘지 않는다.
- 시계가 naive이거나 예외를 올리면 `server_error` 줄 하나와 `204`(세지 않음, 분 넘김 없음, C-80i).
  그 밖의 예상 못 한 예외도 `server_error` 줄 하나와 `204`이고, 그 요청의 보고 줄은 쓰지 않는다
  (줄은 모두 만든 뒤에 한꺼번에 쓴다, C-80j).
- 거르기 정규식은 모두 입력 길이에 선형이다(소유 수량자와 뒤보기로 덩어리 시작에서만 시도한다).
- 로그에 IP, IP 키, User-Agent 원문, 받은 본문의 다른 키를 남기지 않는다.
"""

from __future__ import annotations

import ipaddress
import json
import logging
import math
import re
from collections import OrderedDict, deque
from collections.abc import AsyncIterator, Callable
from contextlib import aclosing, asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final

from fastapi import APIRouter, Request
from starlette.requests import ClientDisconnect
from starlette.responses import Response
from starlette.types import Scope

from app.core.clock import require_aware
from app.core.http import log_failure

# `app.logs.format_record`가 읽는 레코드 속성 이름(그 모듈의 `_LINE_ATTR`와 같다). 새 공개 이름을
# 만들지 않으려고 import하지 않고 같은 값을 둔다. 같은지는 단위 테스트가 본다.
_LINE_ATTR: Final = "_retro_line"
_logger = logging.getLogger("app.client_reports")

# 웹 경로 틀: SvelteKit 라우트 id(`web/src/routes`의 `+page.svelte`가 있는 폴더, 그룹 폴더 뺌).
# 같은지는 단위 테스트(`tests/unit/test_client_reports_internals.py`)가 본다.
WEB_ROUTES: Final[frozenset[str]] = frozenset(
    {
        "/",
        "/auth/kakao",
        "/azit",
        "/azit/[nickname]",
        "/azit/[nickname]/[code]",
        "/diary",
        "/diary/[seasonId]",
        "/i/[code]",
        "/i/[code]/manage",
        "/more",
        "/more/delete",
        "/more/profile",
        "/privacy",
        "/seasons",
        "/seasons/new",
        "/dev/scene",
        "/dev/kakao",
        "/demo/sheet",
    }
)

# ---------------------------------------------------------------- 상한 (결정 4-3)

_MAX_BODY: Final = 16384
_MAX_ITEMS: Final = 20
_MAX_MESSAGE: Final = 500
_MAX_STACK: Final = 4096
_WINDOW_US: Final = 60_000_000
_LIMIT: Final = 30
_MAX_KEYS: Final = 10_000
# 시계가 거꾸로 간 뒤에 남는 "미래" 기록까지 셀 때도 키 하나의 기록 수가 끝없이 늘지 않게.
_MAX_HITS: Final = 2 * _LIMIT
_MAX_USER_AGENT: Final = 512
_MAX_VITAL: Final = 3_600_000

_REASONS: Final = (
    "rate_limited",
    "too_large",
    "too_many_items",
    "malformed",
    "invalid_item",
    "extension",
)

# ---------------------------------------------------------------- 요청 본문 규칙

_PLATFORMS: Final = frozenset({"web", "ios", "android"})
# build: 계약 "build 모양" 하나와 전체가 같을 때만(fullmatch라 끝 줄바꿈도 안 된다).
_BUILD_PATTERN: Final = r"(?=[0-9]*[a-f])[0-9a-f]{7}"
_BUILD: Final = re.compile(_BUILD_PATTERN, re.ASCII)
_VITALS: Final = frozenset({"LCP", "INP", "CLS", "FCP", "TTFB"})
_SOURCES: Final = frozenset({"onerror", "unhandledrejection", "handle_error", "api"})
_REQUEST_ID: Final = re.compile(r"[0-9a-f]{32}")
_UNKNOWN: Final = "unknown"

# ---------------------------------------------------------------- 거르기 (결정 4-4)

# 1. 확장 프로그램(ASCII 대소문자 무시).
_EXTENSION: Final = re.compile(
    r"(?:chrome|moz|safari|safari-web)-extension://", re.IGNORECASE | re.ASCII
)
# 2. 주소: 계약의 `[A-Za-z][A-Za-z0-9+.-]*://` + 구분 글자 앞까지. 그대로 쓰면 긴 영문 덩어리에서
#    시작 위치마다 다시 훑어 제곱 시간이 된다. 같은 범위를 덩어리 시작에서만 시도한다: 덩어리 앞의
#    영문 아닌 글자(`[0-9+.-]`)를 건너뛰고 첫 영문부터 그룹 1이 주소다(단위 테스트가 같은지 본다).
_ADDRESS: Final = re.compile(
    r"(?<![A-Za-z0-9+.-])[0-9+.-]*+([A-Za-z][A-Za-z0-9+.-]*+://[^\s()\"'<>]*+)"
)
# 남기는 /_app/ 경로: 이름 조각은 20글자까지라 21글자 이상 토큰 모양(거르기 4)이 남지 않는다.
_APP_PATH: Final = re.compile(
    r"/_app/immutable/(?:entry|chunks|nodes|assets)/"
    r"[A-Za-z0-9_-]{1,20}(?:\.[A-Za-z0-9_-]{1,20}){0,2}\.(?:js|mjs|css)"
    r"|/_app/(?:version\.json|env\.js)",
    re.ASCII,
)
_DIGIT_RUN: Final = re.compile(r"[0-9]{4}")
_SELF: Final = "<self>"
_OTHER: Final = "<other>"
# 3. 초대 코드 경로.
_INVITE_PATH: Final = re.compile(r"(/(?:i|invites)/)[^/?#\s]++")
# 4. 토큰.
_BEARER: Final = re.compile(r"([Bb][Ee][Aa][Rr][Ee][Rr]\s++)\S++")
_TOKEN_RUN: Final = re.compile(r"(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{21,}+")
# 5. 초대 코드 모양.
_DASHED_CODE: Final = re.compile(r"(?<![0-9A-Za-z])[0-9A-Za-z]{4}-[0-9A-Za-z]{4}(?![0-9A-Za-z])")
_CODE8: Final = re.compile(r"(?<![0-9A-Za-z])[0-9A-Za-z]{8}(?![0-9A-Za-z])")
# 6. 숫자(파이썬 `str`의 `\d`는 유니코드 Nd).
_NUMBER: Final = re.compile(r"\d{4,}+")

# ---------------------------------------------------------------- User-Agent (결정 4-1)

_KAKAO: Final = re.compile(r"[Kk][Aa][Kk][Aa][Oo][Tt][Aa][Ll][Kk](?:[ /]([0-9]+))?")
_SAMSUNG: Final = re.compile(r"SamsungBrowser/([0-9]+)")
_OTHER_BROWSERS: Final = ("Edg/", "OPR/", "Whale/", "NAVER(")
_CHROME: Final = re.compile(r"(?:CriOS|Chrome)/([0-9]+)")
_SAFARI_VERSION: Final = re.compile(r"Version/([0-9]+)")
_IOS: Final = ("iPhone", "iPad", "iPod")
_MAX_MAJOR: Final = 9999

_EPOCH: Final = datetime(1970, 1, 1, tzinfo=UTC)
_US: Final = timedelta(microseconds=1)
_ASCII_BLANKS: Final = b" \t"


# ---------------------------------------------------------------- 상태


class _Window:
    """IP 키별 받은 요청 시각(UTC epoch 마이크로초). 가장 오래 쓰지 않은 키가 앞이다."""

    def __init__(self) -> None:
        self.keys: OrderedDict[str, deque[int]] = OrderedDict()

    def admit(self, key: str, now_us: int) -> bool:
        """`(now - 60초, now]` 안의 기록이 30개 미만이면 기록하고 True. 아니면 False(기록 안 함)."""
        cutoff = now_us - _WINDOW_US
        self._forget_idle(cutoff, key)
        hits = self.keys.get(key)
        if hits is None:
            if len(self.keys) >= _MAX_KEYS:
                self.keys.popitem(last=False)
            hits = deque(maxlen=_MAX_HITS)
            self.keys[key] = hits
        else:
            self.keys.move_to_end(key)
            if any(t <= cutoff for t in hits):
                hits = deque((t for t in hits if t > cutoff), maxlen=_MAX_HITS)
                self.keys[key] = hits
        if sum(1 for t in hits if t <= now_us) >= _LIMIT:
            return False
        hits.append(now_us)
        return True

    def _forget_idle(self, cutoff: int, keep: str) -> None:
        """앞(가장 오래 쓰지 않은 키)에서부터 모든 기록이 창 밖인 키를 지운다. 키마다 한 번이다."""
        while self.keys:
            key, hits = next(iter(self.keys.items()))
            if key == keep or (hits and max(hits) > cutoff):
                return
            del self.keys[key]


class _Drops:
    """이유별 버린 수와 세고 있는 분."""

    def __init__(self) -> None:
        self.minute: datetime | None = None
        self.counts: dict[str, int] = dict.fromkeys(_REASONS, 0)

    def add(self, reason: str, n: int = 1) -> None:
        self.counts[reason] += n

    def roll(self, minute: datetime) -> None:
        """다른 분이 오면 지난 분의 줄을 (수가 있으면) 남기고 그 분으로 바꾼다."""
        if minute != self.minute:
            self.flush()
            self.minute = minute

    def flush(self) -> None:
        total = sum(self.counts.values())
        if total == 0 or self.minute is None:
            return
        spec = {
            "log_kind": "report_drop",
            "minute": f"{self.minute:%Y-%m-%dT%H:%M}:00Z",
            "dropped": total,
            "reasons": dict(self.counts),
        }
        self.counts = dict.fromkeys(_REASONS, 0)
        _logger.info("report_drop", extra={_LINE_ATTR: spec})


@dataclass
class _State:
    clock: Callable[[], datetime]
    origins: frozenset[str]
    api_routes: frozenset[str]
    window: _Window
    drops: _Drops


_STATE_KEY: Final = "client_reports"


def _new_state(app: Any) -> _State:
    paths: dict[str, Any] = app.openapi()["paths"]
    return _State(
        clock=app.state.clock,
        origins=frozenset(getattr(app.state, "web_origins", frozenset())),
        api_routes=frozenset(paths),
        window=_Window(),
        drops=_Drops(),
    )


def _state_of(app: Any) -> _State:
    state = getattr(app.state, _STATE_KEY, None)
    if not isinstance(state, _State):  # lifespan 없이 띄운 앱
        state = _new_state(app)
        setattr(app.state, _STATE_KEY, state)
    return state


@asynccontextmanager
async def _lifespan(app: Any) -> AsyncIterator[None]:
    state = _new_state(app)  # 라우트가 모두 들어간 뒤라 OpenAPI 경로 목록이 다 있다
    setattr(app.state, _STATE_KEY, state)
    try:
        yield
    finally:
        state.drops.flush()


router = APIRouter(lifespan=_lifespan)


# ---------------------------------------------------------------- 시각


def _instant(now: datetime) -> tuple[int, datetime]:
    """(UTC epoch 마이크로초, UTC 분)."""
    aware = require_aware(now)
    utc = aware.astimezone(UTC)
    return (utc - _EPOCH) // _US, utc.replace(second=0, microsecond=0)


# ---------------------------------------------------------------- IP 키


def _address_key(text: str) -> str | None:
    """IP 주소의 키. IPv4는 그대로, IPv6는 앞 64비트, IPv4가 든 IPv6는 그 IPv4. 못 읽으면 None."""
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address):
        mapped = address.ipv4_mapped
        if mapped is None:
            return f"6:{int(address) >> 64:x}"
        address = mapped
    return f"4:{address}"


def _ip_key(scope: Scope) -> str:
    """`X-Forwarded-For` 첫 줄의 첫 값 → 연결 주소 → `"unknown"`(contracts "IP 키")."""
    for name, value in scope.get("headers") or ():
        if name.lower() == b"x-forwarded-for":
            first = value.split(b",", 1)[0].strip(_ASCII_BLANKS)
            key = _address_key(first.decode("latin-1"))
            if key is not None:
                return key
            break
    client = scope.get("client")
    host = client[0] if client else None
    if not isinstance(host, str):
        return _UNKNOWN
    key = _address_key(host)
    return key if key is not None else f"h:{host}"


# ---------------------------------------------------------------- User-Agent


def _major(digits: str | None) -> int | None:
    if digits is None:
        return None
    significant = digits.lstrip("0") or "0"
    return int(significant) if len(significant) <= len(str(_MAX_MAJOR)) else None


def _browser(ua: str) -> tuple[str, int | None]:
    kakao = _KAKAO.search(ua)
    if kakao:
        return "kakaotalk", _major(kakao.group(1))
    samsung = _SAMSUNG.search(ua)
    if samsung:
        return "samsung", _major(samsung.group(1))
    if any(piece in ua for piece in _OTHER_BROWSERS):
        return "other", None
    chrome = _CHROME.search(ua)
    if chrome:
        return "chrome", _major(chrome.group(1))
    if "Safari/" in ua:
        version = _SAFARI_VERSION.search(ua)
        if version:
            return "safari", _major(version.group(1))
    return "other", None


def _user_agent(scope: Scope) -> tuple[str, int | None, str]:
    """(`browser`, `browser_major`, `os`). 원문은 돌려주지 않는다."""
    raw = next((v for k, v in scope.get("headers") or () if k.lower() == b"user-agent"), None)
    if raw is None or len(raw) > _MAX_USER_AGENT:
        return "other", None, "other"
    ua = raw.decode("latin-1")
    browser, major = _browser(ua)
    if any(piece in ua for piece in _IOS):
        os_name = "ios"
    elif "Android" in ua:
        os_name = "android"
    else:
        os_name = "other"
    return browser, major, os_name


# ---------------------------------------------------------------- 거르기


def _has_extension(*texts: str) -> bool:
    return any(_EXTENSION.search(t) for t in texts)


def _split_location(address: str) -> tuple[str, str]:
    """주소 끝의 `:<숫자>` 또는 `:<숫자>:<숫자>`를 뗀다. (주소, 위치)."""
    location = ""
    for _ in range(2):
        head, sep, tail = address.rpartition(":")
        if not sep or not tail or not (tail.isascii() and tail.isdigit()):
            break
        address, location = head, f":{tail}{location}"
    return address, location


def _first_of(text: str, chars: str) -> int:
    found = [i for i in (text.find(c) for c in chars) if i >= 0]
    return min(found) if found else len(text)


def _rewrite_address(address: str, origins: frozenset[str]) -> str:
    """남길 주소(쿼리·해시를 지운 `/_app/` 주소), `<self>`, `<other>` 가운데 하나."""
    after_scheme = address.index("://") + 3
    rest = address[after_scheme:]
    cut = _first_of(rest, "/?#")
    origin, path = address[: after_scheme + cut], rest[cut:]
    if origin not in origins:
        return _OTHER
    # 쿼리·해시는 판단 전에 뗀다. 4자리 숫자 검사도 뗀 경로에만 한다.
    kept = path[: _first_of(path, "?#")]
    if _APP_PATH.fullmatch(kept) and not _DIGIT_RUN.search(kept):
        return origin + kept
    return _SELF


def _mixed(run: str) -> bool:
    """ASCII 숫자와 ASCII 영문자가 하나 이상씩 있다."""
    has_digit = any(c.isascii() and c.isdigit() for c in run)
    has_letter = any(c.isascii() and c.isalpha() for c in run)
    return has_digit and has_letter


def _token(match: re.Match[str]) -> str:
    return "<t>" if _mixed(match.group(0)) else match.group(0)


def _code8(match: re.Match[str]) -> str:
    return "<code>" if _mixed(match.group(0)) else match.group(0)


def _filter_plain(text: str) -> str:
    """3-6단계(보호 조각이 아닌 조각 하나에)."""
    text = _INVITE_PATH.sub(r"\1<code>", text)
    text = _BEARER.sub(r"\1<t>", text)
    text = _TOKEN_RUN.sub(_token, text)
    text = _DASHED_CODE.sub("<code>", text)
    text = _CODE8.sub(_code8, text)
    return _NUMBER.sub("<n>", text)


def _filter(text: str, origins: frozenset[str]) -> str:
    """2-6단계. 주소(바꾼 표시나 남긴 주소)와 위치는 보호 조각이고, 3-6은 그 사이 조각마다 한다."""
    out: list[str] = []
    last = 0
    for match in _ADDRESS.finditer(text):
        out.append(_filter_plain(text[last : match.start(1)]))
        address, location = _split_location(match.group(1))
        out.append(_rewrite_address(address, origins) + location)
        last = match.end()
    out.append(_filter_plain(text[last:]))
    return "".join(out)


# ---------------------------------------------------------------- 본문과 항목


class _Dropped(Exception):
    """요청 전체를 버린다(요청 단위 이유)."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


async def _read_body(request: Request) -> bytes:
    """본문 바이트. 16384바이트를 넘으면 더 읽지 않고 `_Dropped("too_large")`."""
    lengths = [v for k, v in request.scope.get("headers") or () if k.lower() == b"content-length"]
    if len(lengths) == 1:
        declared = lengths[0].strip(_ASCII_BLANKS)
        if declared.isdigit() and (
            len(declared.lstrip(b"0")) > len(str(_MAX_BODY)) or int(declared) > _MAX_BODY
        ):
            raise _Dropped("too_large")
    chunks: list[bytes] = []
    size = 0
    async with aclosing(request.stream()) as stream:
        async for chunk in stream:
            size += len(chunk)
            if size > _MAX_BODY:
                raise _Dropped("too_large")
            chunks.append(chunk)
    return b"".join(chunks)


def _parse(raw: bytes) -> tuple[dict[str, Any], list[Any]]:
    """(최상위 객체, 항목 목록). 형식이 틀리면 `_Dropped`."""
    try:
        # bytes를 그대로 주면 UTF-16·32도 읽으므로 UTF-8로 먼저 바꾼다.
        data = json.loads(raw.decode("utf-8"))
    except (ValueError, RecursionError):
        raise _Dropped("malformed") from None
    if not isinstance(data, dict):
        raise _Dropped("malformed")
    items = data.get("items")
    if not isinstance(items, list) or not items:
        raise _Dropped("malformed")
    if len(items) > _MAX_ITEMS:
        raise _Dropped("too_many_items")
    return data, items


def _top(data: dict[str, Any]) -> dict[str, Any]:
    platform = data.get("platform")
    build = data.get("build")
    signed_in = data.get("signed_in")
    return {
        "platform": platform if isinstance(platform, str) and platform in _PLATFORMS else "other",
        "build": build if isinstance(build, str) and _BUILD.fullmatch(build) else _UNKNOWN,
        "signed_in": signed_in if type(signed_in) is bool else None,
    }


def _vital_value(value: object) -> bool:
    if type(value) is int:
        return 0 <= value <= _MAX_VITAL
    if type(value) is float:
        return math.isfinite(value) and 0 <= value <= _MAX_VITAL
    return False


def _text_or_none(item: dict[str, Any], key: str) -> str | None:
    """선택 문자열 키: 없으면 `""`, 문자열이면 그 값, 그 밖(`null` 포함)은 None(항목을 버림)."""
    if key not in item:
        return ""
    value = item[key]
    return value if isinstance(value, str) else None


def _error_fields(item: dict[str, Any], state: _State) -> dict[str, Any] | str:
    """`error` 항목의 더하는 키, 또는 버린 이유."""
    source = item.get("source")
    if not (isinstance(source, str) and source in _SOURCES):
        return "invalid_item"
    message = _text_or_none(item, "message")
    stack = _text_or_none(item, "stack")
    if message is None or stack is None:
        return "invalid_item"
    if _has_extension(message, stack):
        return "extension"
    fields: dict[str, Any] = {
        "source": source,
        "error_message": _filter(message, state.origins)[:_MAX_MESSAGE],
        "stack": _filter(stack, state.origins)[:_MAX_STACK],
    }
    if source == "api":
        api_route = item.get("api_route")
        status = item.get("status")
        request_id = item.get("request_id")
        fields["api_route"] = (
            api_route if isinstance(api_route, str) and api_route in state.api_routes else _UNKNOWN
        )
        fields["status"] = status if type(status) is int and 0 <= status <= 599 else None
        if isinstance(request_id, str) and _REQUEST_ID.fullmatch(request_id):
            fields["api_request_id"] = request_id
    return fields


def _item_line(item: object, state: _State) -> tuple[str, dict[str, Any]] | str:
    """(종류, 더하는 키) 또는 버린 이유."""
    if not isinstance(item, dict):
        return "invalid_item"
    kind = item.get("type")
    route = item.get("route")
    if not isinstance(kind, str) or not isinstance(route, str):
        return "invalid_item"
    shown = route if route in WEB_ROUTES else _UNKNOWN
    if kind == "page_view":
        return "page_view", {"route": shown}
    if kind == "web_vital":
        name = item.get("name")
        if "value" not in item or not (isinstance(name, str) and name in _VITALS):
            return "invalid_item"
        value = item["value"]
        if not _vital_value(value):
            return "invalid_item"
        return "web_vital", {"route": shown, "name": name, "value": value}
    if kind == "error":
        fields = _error_fields(item, state)
        if isinstance(fields, str):
            return fields
        return "client_error", {"route": shown, **fields}
    return "invalid_item"


def _lines(
    scope: Scope, data: dict[str, Any], items: list[Any], state: _State
) -> tuple[list[tuple[str, dict[str, Any]]], dict[str, int]]:
    """(줄 목록, 항목 단위 버린 수)."""
    top = _top(data)
    browser, major, os_name = _user_agent(scope)
    common = {**top, "browser": browser, "browser_major": major, "os": os_name}
    lines: list[tuple[str, dict[str, Any]]] = []
    dropped: dict[str, int] = {}
    for item in items:
        result = _item_line(item, state)
        if isinstance(result, str):
            dropped[result] = dropped.get(result, 0) + 1
            continue
        kind, fields = result
        route = fields.pop("route")
        lines.append((kind, {"log_kind": kind, "route": route, **common, **fields}))
    return lines, dropped


def _write(lines: list[tuple[str, dict[str, Any]]]) -> None:
    for kind, spec in lines:
        level = logging.ERROR if kind == "client_error" else logging.INFO
        _logger.log(level, kind, extra={_LINE_ATTR: spec})


# ---------------------------------------------------------------- 엔드포인트


async def _take(request: Request, state: _State, now_us: int) -> None:
    """창 검사 → 본문 → 줄. 요청 단위로 버리면 그 이유 하나를 센다."""
    try:
        if not state.window.admit(_ip_key(request.scope), now_us):
            raise _Dropped("rate_limited")
        raw = await _read_body(request)
        data, items = _parse(raw)
    except _Dropped as dropped:
        state.drops.add(dropped.reason)
        return
    lines, item_drops = _lines(request.scope, data, items, state)
    _write(lines)
    for reason, n in item_drops.items():
        state.drops.add(reason, n)


_VALUE_SCHEMA: Final[dict[str, Any]] = {"type": "number", "minimum": 0, "maximum": _MAX_VITAL}
_REPORT_SCHEMA: Final[dict[str, Any]] = {
    "type": "object",
    "required": ["items"],
    "properties": {
        "platform": {"type": "string", "enum": sorted(_PLATFORMS)},
        "build": {"type": "string", "pattern": f"^(?:{_BUILD_PATTERN})$"},
        "signed_in": {"type": "boolean"},
        "items": {
            "type": "array",
            "minItems": 1,
            "maxItems": _MAX_ITEMS,
            "items": {
                "oneOf": [
                    {
                        "type": "object",
                        "required": ["type", "route"],
                        "properties": {
                            "type": {"type": "string", "const": "page_view"},
                            "route": {"type": "string"},
                        },
                    },
                    {
                        "type": "object",
                        "required": ["type", "route", "name", "value"],
                        "properties": {
                            "type": {"type": "string", "const": "web_vital"},
                            "route": {"type": "string"},
                            "name": {"type": "string", "enum": sorted(_VITALS)},
                            "value": _VALUE_SCHEMA,
                        },
                    },
                    {
                        "type": "object",
                        "required": ["type", "route", "source"],
                        "properties": {
                            "type": {"type": "string", "const": "error"},
                            "route": {"type": "string"},
                            "source": {"type": "string", "enum": sorted(_SOURCES)},
                            "message": {"type": "string"},
                            "stack": {"type": "string"},
                            "api_route": {"type": "string"},
                            "status": {"type": "integer", "minimum": 0, "maximum": 599},
                            "request_id": {"type": "string", "pattern": "^[0-9a-f]{32}$"},
                        },
                    },
                ]
            },
        },
    },
}
# 본문은 직접 읽는다(`Content-Type`을 보지 않는다). 웹은 `text/plain`으로 보내 사전 요청을 피한다.
_REQUEST_BODY: Final[dict[str, Any]] = {
    "requestBody": {
        "required": True,
        "content": {
            "application/json": {"schema": _REPORT_SCHEMA},
            "text/plain": {"schema": _REPORT_SCHEMA},
        },
    }
}


@router.post(
    "/client-reports",
    status_code=204,
    response_class=Response,
    responses={204: {"description": "언제나. 무엇을 버렸는지 알려 주지 않는다."}},
    openapi_extra=_REQUEST_BODY,
)
async def send_client_reports(request: Request) -> Response:
    try:
        state = _state_of(request.app)
        now_us, minute = _instant(state.clock())
    except Exception as exc:  # naive·실패하는 시계: 세지 않고 분도 넘기지 않는다(C-80i)
        log_failure("client report clock", exc)
        return Response(status_code=204)
    try:
        state.drops.roll(minute)
        await _take(request, state, now_us)
    except ClientDisconnect:  # 보낼 곳이 없다. 버린 수로도 세지 않는다
        pass
    except Exception as exc:  # 버그여도 204(C-80j). 아직 안 쓴 보고 줄은 쓰지 않는다
        log_failure("client report", exc)
    return Response(status_code=204)
