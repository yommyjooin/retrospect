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

일부러 두는 오탐: 테스트 클라이언트(httpx) 로그 `args`의 응답 상태 코드 정수(200, 429 등) 때문에
코드 `000200` 같은 몇 개 값은 우연히 걸릴 수 있다(코드당 약 6e-6). httpx 로거를 빼면 그 로거의
다른 위치도 못 보게 되고, 상태 코드 위치만 빼려면 httpx 내부 로그 형식에 기대야 해서 두었다.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterable, Iterator
from typing import Any

__all__ = [
    "STANDARD_RECORD_ATTRS",
    "assert_no_int_codes",
    "int_code_leaks",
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


def _code_ints(codes: Iterable[str]) -> set[int]:
    return {int(c) for c in codes}


def int_code_leaks(records: Iterable[logging.LogRecord], codes: Iterable[str]) -> list[str]:
    """`args`·`msg`·예외 `args`·`extra=` 필드에 정수로 남은 인증번호의 위치(`로거 이름: 경로`).

    없으면 빈 목록.
    """
    wanted = _code_ints(codes)
    found: list[str] = []
    for record in records:
        for path, number in _record_ints(record):
            if number in wanted:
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
