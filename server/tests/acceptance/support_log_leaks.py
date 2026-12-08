"""로그 기록에 정수로 남은 인증번호 찾기 (#55).

계약: `docs/architecture/contracts/auth.md` "공통", `docs/architecture/contracts/accounts-delete.md`
"공통" — 로그(모든 로거, 모든 레벨)에 인증번호가 나오지 않는다.

`test_auth_leaks.record_text()` + 문자열 검색은 인증번호를 문자열(`"012345"`)로 찾는다.
앱이 인증번호를 정수로 남기면(`extra={"otp": int(code)}`, `logger.debug("%d", int(code))`)
앞자리 0이 사라져 `12345`로 찍히므로 문자열 검색에 걸리지 않는다. 여기 검사는 그것을 잡는다.

- 구조 검사(`int_code_leaks`): 각 기록의 `args`, 문자열이 아닌 `msg`(`logger.info(1234)`),
  예외의 `args`(`exc_info`), 표준 `LogRecord` 속성이 아닌 필드(`extra=`)를 재귀로 훑어
  (list/tuple/set/frozenset/dict 값, dict 키 포함) `int`(bool 제외) 값이 `int(code)`와 같으면
  누출이다. 정수끼리 비교하므로 시각 필드(`relativeCreated` 등. 표준 속성이라 보지도 않는다)의
  숫자와 우연히 겹치지 않는다.
- 메시지 검사(`message_code_leaks`): 포맷된 메시지(`getMessage()`) 안에 영숫자 경계가 있는
  정확한 일치로 `str(int(code))`가 있으면 누출이다(f-string으로 미리 포맷한 경우). 경계를 숫자가
  아니라 영숫자로 두는 것은 hex 다이제스트·`0x...` 주소 속의 우연한 5자리를 빼기 위해서다
  (`otp=12345`, `otp:12345`, `(12345)`는 잡고 `a69c24969dad` 속은 잡지 않는다).
  앞자리 0이 없는 코드는 문자열 검색이 이미 잡고, 짧은 숫자(4자리 이하)는 상태 코드·횟수 같은
  무관한 숫자와 겹치므로, `int(code)`가 정확히 5자리일 때(코드 `010000`-`099999`)만 본다.
  `__dict__` repr 전체가 아니라 메시지에만 본다.

남는 한계: 코드 `000000`-`009999`(정수로 4자리 이하)를 f-string 등으로 메시지 안에 미리 포맷해
남기면 잡지 못한다. 그런 숫자는 무관한 숫자와 구분할 수 없다. 이 범위도 `args`/`extra=`의
정수로 남기면 구조 검사가 잡는다.

계약이 정한 정수는 구조 검사에서 뺀다(#80, 우연한 일치로 생기던 불안정성):

- 요청 로그 레코드(로거 `app.requests`, `contracts/events-and-logs.md` "등급 규칙")의 `status`·
  `duration_ms`. 계약상 이 두 키는 응답 상태 코드와 지속 시간(정수)뿐이다. 뺄 때는 그 레코드의
  `format_record` 줄이 `log_kind: "request"`이고 그 줄의 같은 키 값과 같은 정수만 뺀다(키 이름이
  `status`라도 줄 값과 다르면 여전히 누출이다). 다른 로거·다른 키는 그대로 본다.
- 테스트 클라이언트(`httpx`, `httpcore`) 로거 기록의 HTTP 상태 범위(100-599) 정수. 테스트 쪽이
  받은 응답 상태다(앱 프로세스의 로그가 아니다, `support_lines.CLIENT_LOGGERS`). 그 범위 밖의 정수와
  다른 로거는 그대로 본다. 전에는 코드 `000200` 같은 값이 우연히 걸렸다.

문자열 검색의 무작위 값(`mask_random_log_values`): 표준 출력 JSON 줄과 응답 헤더에는 요청 id(16진수
32자)와 시각(`time`)이 들어간다. 6자리 인증번호가 이 무작위 숫자 속에 우연히 들어가면 문자열 검색이
오탐한다. 그래서 검색 전에 계약이 정한 자리(`request_id`/`X-Request-Id` 값, RFC 3339 시각,
`duration_ms` 값)만 표식으로 바꾼다. 16진수 32자·RFC 3339 시각 전체를 지우지 않고
그 키(`request_id`, `x-request-id`, `time`, `duration_ms`) 바로 뒤의 값만 바꾼다.
세션 토큰처럼 비슷한 모양의 다른 값, 다른 키나 글 속의 시각은 그대로 검색된다.
"""

from __future__ import annotations

import importlib
import json
import logging
import re
from collections.abc import Iterable, Iterator
from typing import Any

__all__ = [
    "STANDARD_RECORD_ATTRS",
    "assert_no_int_codes",
    "int_code_leaks",
    "mask_random_log_values",
    "message_code_leaks",
]

# 표준 LogRecord 속성. 손으로 쓰지 않고 빈 기록에서 계산한다.
# `message`/`asctime`은 Formatter가 붙인다. `taskName`은 3.12부터 생성자가 넣는다.
STANDARD_RECORD_ATTRS: frozenset[str] = frozenset(
    logging.LogRecord("n", logging.DEBUG, "p", 0, "m", None, None).__dict__
) | {"message", "asctime", "taskName"}

# 메시지 검사를 하는 `int(code)`의 자릿수
_MESSAGE_DIGITS = 5


def _ints_in(value: Any, path: str, seen: set[int]) -> Iterator[tuple[str, int]]:
    """`value` 안의 모든 `int`(bool 제외)와 그 위치. 컨테이너는 재귀로, 순환은 한 번만."""
    if isinstance(value, bool):
        return
    if isinstance(value, int):
        yield path, int(value)
        return
    if isinstance(value, dict | list | tuple | set | frozenset):
        if id(value) in seen:
            return
        seen.add(id(value))
        if isinstance(value, dict):
            for k, v in value.items():
                yield from _ints_in(k, f"{path}{{key}}", seen)
                yield from _ints_in(v, f"{path}[{k!r}]", seen)
        else:
            for i, v in enumerate(value):
                yield from _ints_in(v, f"{path}[{i}]", seen)


def _record_ints(record: logging.LogRecord) -> Iterator[tuple[str, int]]:
    seen: set[int] = set()
    yield from _ints_in(record.args, "args", seen)
    if not isinstance(record.msg, str):
        yield from _ints_in(record.msg, "msg", seen)
    if record.exc_info and record.exc_info[1] is not None:
        yield from _ints_in(record.exc_info[1].args, "exc_info.args", seen)
    for key, value in record.__dict__.items():
        if key in STANDARD_RECORD_ATTRS:
            continue
        yield from _ints_in(key, "extra{key}", seen)
        yield from _ints_in(value, f"extra[{key!r}]", seen)


# 계약이 정수로 정한 키(로거 이름 → 줄의 `log_kind`와 키). `contracts/events-and-logs.md`.
_CONTRACT_INT_KEYS: dict[str, tuple[str, tuple[str, ...]]] = {
    "app.requests": ("request", ("status", "duration_ms")),
}
# 테스트 클라이언트 로거(`support_lines.CLIENT_LOGGERS`와 같다)와 그 기록에서 빼는 HTTP 상태 범위.
_CLIENT_LOGGERS = ("httpx", "httpcore")
_HTTP_STATUS = range(100, 600)


def _contract_ints(record: logging.LogRecord) -> dict[str, int]:
    """이 레코드의 줄이 계약상 정수로 가진 키와 값(요청 로그의 `status`·`duration_ms`).

    줄을 만들 수 없거나 종류가 다르면 빈 dict(아무것도 빼지 않는다).
    """
    spec = _CONTRACT_INT_KEYS.get(record.name)
    if spec is None:
        return {}
    kind, keys = spec
    try:
        data = json.loads(importlib.import_module("app.logs").format_record(record))
    except Exception:
        return {}
    if not isinstance(data, dict) or data.get("log_kind") != kind:
        return {}
    return {k: data[k] for k in keys if type(data.get(k)) is int}


def _is_client_logger(name: str) -> bool:
    return any(name == n or name.startswith(n + ".") for n in _CLIENT_LOGGERS)


def _allowed(record: logging.LogRecord, path: str, number: int, known: dict[str, int]) -> bool:
    """계약이 정한 정수 자리인가(위 모듈 설명)."""
    if any(path.endswith(f"[{k!r}]") and number == v for k, v in known.items()):
        return True
    return _is_client_logger(record.name) and number in _HTTP_STATUS


def _code_ints(codes: Iterable[str]) -> set[int]:
    return {int(c) for c in codes}


def int_code_leaks(records: Iterable[logging.LogRecord], codes: Iterable[str]) -> list[str]:
    """`args`·`msg`·예외 `args`·`extra=` 필드에 정수로 남은 인증번호의 위치(`로거 이름: 경로`).

    없으면 빈 목록.
    """
    wanted = _code_ints(codes)
    found: list[str] = []
    for record in records:
        known: dict[str, int] | None = None
        for path, number in _record_ints(record):
            if number not in wanted:
                continue
            if known is None:
                known = _contract_ints(record)
            if not _allowed(record, path, number, known):
                found.append(f"{record.name}: {path}")
    return found


def _message(record: logging.LogRecord) -> str:
    try:
        return record.getMessage()
    except (TypeError, ValueError):
        # 인자 수가 맞지 않는 기록. 포맷 전 메시지와 인자는 구조 검사·문자열 검사가 본다.
        return str(record.msg)


def message_code_leaks(records: Iterable[logging.LogRecord], codes: Iterable[str]) -> list[str]:
    """포맷된 메시지에 정수로(앞자리 0 없이) 찍힌 5자리 인증번호가 있는 기록의 로거 이름."""
    patterns = [
        re.compile(rf"(?<![0-9A-Za-z]){n}(?![0-9A-Za-z])")
        for n in sorted(_code_ints(codes))
        if len(str(n)) == _MESSAGE_DIGITS
    ]
    if not patterns:
        return []
    found: list[str] = []
    for record in records:
        message = _message(record)
        if any(p.search(message) for p in patterns):
            found.append(f"{record.name}: message")
    return found


def assert_no_int_codes(records: Iterable[logging.LogRecord], codes: Iterable[str]) -> None:
    """인증번호가 정수로 로그에 남지 않았다(구조 검사 + 메시지 검사)."""
    records = list(records)
    codes = list(codes)
    assert codes, "검사할 인증번호가 있어야 한다"
    leaks = int_code_leaks(records, codes) + message_code_leaks(records, codes)
    assert leaks == [], f"인증번호가 정수로 로그에 나옴: {leaks}"


# ---------------------------------------------------------------- 문자열 검색 전 무작위 값 가리기

# `request_id`(줄·레코드)와 `x-request-id`(응답 헤더) 바로 뒤의 16진수 32자 값.
# JSON(`"request_id": "…"`), repr(`'request_id': '…'`), 헤더 목록(`('x-request-id', '…')`) 모양.
_REQUEST_ID_VALUE = re.compile(
    r"""((?i:x-request-id|request_id)['"]?\s*[:,]\s*['"])[0-9a-f]{32}(?=['"])"""
)
# `time` 키(줄의 `time`, JSON·repr 모양) 바로 뒤의 RFC 3339 시각 값. 다른 키의 시각이나 글 속의
# 시각은 가리지 않는다(그 안의 인증번호는 그대로 검색된다).
_TIME_VALUE = re.compile(
    r"""(['"]time['"]\s*:\s*['"])"""
    r"""\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})(?=['"])"""
)
# 요청 로그의 `duration_ms` 값.
_DURATION_VALUE = re.compile(r"""(duration_ms['"]?\s*:\s*)\d+""")


def mask_random_log_values(text: str) -> str:
    """요청 id·시각·지속 시간 값만 표식으로 바꾼 글(위 모듈 설명). 다른 글은 그대로다."""
    text = _REQUEST_ID_VALUE.sub(r"\1<request-id>", text)
    text = _TIME_VALUE.sub(r"\1<time>", text)
    return _DURATION_VALUE.sub(r"\1<ms>", text)
