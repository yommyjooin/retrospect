"""로그·출력에서 번호의 부분(4자리 연속)을 찾는 검사와, 우연히 겹치는 값 가리기 (#760).

네 자리는 짧아서 번호와 무관한 숫자와 겹친다. 숫자를 넓게 가리면 진짜 누출도 놓친다. 그래서:

1. 긴 형식(E.164, 국내 형식, 가린 번호, 가입자 번호 8자리)은 **가리기 전** 글에서 찾는다.
2. 네 자리 조각은 아래 "나온 자리가 증명된 값"만 가린 글에서 찾는다. 로거와 모양이 모두 맞을 때만
   가린다. `app.*` 로거의 메시지·인자와 JSON이 아닌 출력에는 새로 가리는 것이 없다.
3. 실패하면 로거·등급·자리와 그 줄을 말한다. 줄 안의 번호 조각은 `####`로 바꾼다.

가리는 값(모두 실제 기록에서 확인했다):

- `extra=` 값의 객체 주소. 앱을 한 번 만들면 그 뒤 모든 기록에 `<... object at 0x10b5213f0>`가
  붙는다. 모양이 아니라 그 객체의 `hex(id(값))`과 같은 글자만 가린다. 그래서 `app.*`에도 쓴다.
- `sqlalchemy.*`: 기본 repr의 객체 주소(` at 0x...`).
- `sqlalchemy.engine.*`: 걸린 시간(`generated in ...s`, `cached since ...s ago`), UTC `datetime`
  repr(시험 시계의 연도 2031), `select version()`의 PostgreSQL 버전 글, 번호 잠금의 키 두 개.
  - 바이트 repr은 가리지 않고 푼다. `b'\\x0112'`는 글자로 `0112`를 만들지만 바이트에는 없다.
    바이트 안에 진짜로 든 번호는 푼 글에서 그대로 걸린다.
  - 잠금 키는 SQL 인자가 정확히 정수 둘이고, 첫째가 `RETR`(server-foundation "`app.core.locks`")
    이며, 둘째의 네 바이트가 같은 기록들에 나온 해시(16진수) 안에 있을 때만 가린다
    (overview "phone_hash에서 뽑은 int4"). 번호나 그 끝자리를 키로 넣은 틀린 구현은 이 조건에
    맞지 않아 그대로 검색된다. 앞자리 0이 사라진 키(`0012` → `12`)는 글로 찾을 수 없으므로
    `phone_lock_keys`로 키가 모두 해시에서 나왔는지 따로 본다.
- `httpx`·`httpcore.*`: 시험이 띄운 가짜 서버의 주소(부르는 쪽이 준 그 포트만), 객체 주소, 응답의
  `Date` 헤더.
- 전부터 가리던 것: 요청 id·시각·지속 시간(`mask_random_log_values`), 32자 이상 16진수.

표준 출력의 로그 줄은 JSON이다. 그 줄의 `logger`로 `message`를 위와 같이 다룬다. 나머지 키는 JSON 글
그대로 찾는다.
"""

from __future__ import annotations

import ast
import json
import logging
import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from typing import Any

# isort: split
from app.security.phone import mask_phone
from tests.acceptance.support import dashed, intl
from tests.acceptance.support_log_leaks import STANDARD_RECORD_ATTRS, mask_random_log_values

__all__ = [
    "LOCK_NAMESPACE_PHONE",
    "Piece",
    "assert_no_last_four",
    "assert_no_number_part",
    "masked_text",
    "number_problems",
    "output_pieces",
    "phone_lock_keys",
    "record_pieces",
]

# server-foundation "`app.core.locks`": `RETR = 0x52455452`(인증: 번호)
LOCK_NAMESPACE_PHONE = 0x52455452

_LONG_HEX = re.compile(r"[0-9a-fA-F]{32,}")
_ADDRESS = re.compile(r"(?<= at )0x[0-9a-f]+\b")
_SQL_TIMING = re.compile(r"\b(generated in |cached since )\d[\d.e+-]*(?=s\b)")
_UTC_DATETIME = re.compile(
    r"datetime\.datetime\(\d{4}(?:, \d{1,2}){2,5}(?:, \d{1,6})?, tzinfo=datetime\.timezone\.utc\)"
)
_PG_VERSION = re.compile(
    r"(?<=\(')PostgreSQL \d+\.\d+[^']* on [^']*, compiled by [^']*, 64-bit(?=')"
)
_BYTES = re.compile(r"""\bb(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")""")
# SQL 인자가 정확히 정수 둘: 메시지 `[...] (1, 2)`의 끝, 인자 repr `('...', (1, 2))`의 끝
_INT_PAIR = re.compile(r"(?<=[\]',] )\((\d+), (-?\d+)\)(?=\)?$)")
_PARAMS_PAIR = re.compile(r"^\[[^\]]*\] \((\d+), (-?\d+)\)$")
_DATE_HEADER = re.compile(
    r"(?<=\(b'Date', b')[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} [\d:]{8} GMT"
)


@dataclass(frozen=True)
class Piece:
    """검색 단위. `raw`는 가리기 전, `masked`는 증명된 값만 가린 뒤."""

    where: str
    raw: str
    masked: str


def _under(name: str, parent: str) -> bool:
    return name == parent or name.startswith(parent + ".")


def _unescape_bytes(m: re.Match[str]) -> str:
    try:
        value = ast.literal_eval(m.group(0))
    except (SyntaxError, ValueError):
        return m.group(0)
    return f"<bytes {value.decode('latin-1')}>"


def _derived(key: int, hashes: str) -> bool:
    """키의 네 바이트가 로그에 나온 해시 안에 있나."""
    return -(2**31) <= key < 2**31 and key.to_bytes(4, "big", signed=True).hex() in hashes


def _hashes(messages: Iterable[str]) -> str:
    return " ".join(h.lower() for m in messages for h in _LONG_HEX.findall(m))


def phone_lock_keys(records: Iterable[logging.LogRecord]) -> dict[int, bool]:
    """SQL 기록에 나온 번호 잠금(`RETR`)의 키 → 그 키가 같은 기록의 해시에서 나왔나."""
    sql = [r.getMessage() for r in records if _under(r.name, "sqlalchemy.engine")]
    hashes = _hashes(sql)
    pairs = [(int(m[1]), int(m[2])) for m in map(_PARAMS_PAIR.match, sql) if m]
    return {key: _derived(key, hashes) for ns, key in pairs if ns == LOCK_NAMESPACE_PHONE}


def _mask(logger: str, text: str, hashes: str, ports: frozenset[int]) -> str:
    if _under(logger, "sqlalchemy.engine"):

        def lock(m: re.Match[str]) -> str:
            namespace, key = int(m.group(1)), int(m.group(2))
            if namespace == LOCK_NAMESPACE_PHONE and _derived(key, hashes):
                return "(<lock-namespace>, <lock-key>)"
            return m.group(0)

        text = _INT_PAIR.sub(lock, text)
        text = _SQL_TIMING.sub(r"\1<seconds>", text)
        text = _UTC_DATETIME.sub("<datetime>", text)
        text = _PG_VERSION.sub("<pg-version>", text)
        text = _BYTES.sub(_unescape_bytes, text)
    if _under(logger, "sqlalchemy"):
        text = _ADDRESS.sub("<address>", text)
    if _under(logger, "httpx") or _under(logger, "httpcore"):
        for port in ports:
            text = re.sub(rf"(?<=127\.0\.0\.1:){port}\b", "<port>", text)
            text = re.sub(rf"(?<=host='127\.0\.0\.1' port=){port}\b", "<port>", text)
        text = _DATE_HEADER.sub("<date>", text)
        text = _ADDRESS.sub("<address>", text)
    return _LONG_HEX.sub("<hex>", mask_random_log_values(text))


def _extra_addresses(extras: dict[str, Any]) -> list[str]:
    return [hex(id(v)) for v in extras.values()]


def record_pieces(
    records: Iterable[logging.LogRecord], *, ports: Iterable[int] = ()
) -> list[Piece]:
    """기록마다 포맷한 메시지, `msg`, `args`, 예외·스택 글, `extra=` 필드.

    표준 `LogRecord` 속성(경로, 줄 번호, 시각, 스레드·태스크 이름)은 번호와 무관한 숫자라 뺀다.
    """
    known = frozenset(ports)
    rows: list[tuple[str, str, str, list[str]]] = []
    for r in records:
        formatted = logging.Formatter("%(message)s").format(r)  # 예외 글은 `exc_text`에 남는다
        extras = {k: v for k, v in r.__dict__.items() if k not in STANDARD_RECORD_ATTRS}
        fields = {
            "message": formatted,
            "msg": repr(r.msg),
            "args": repr(r.args),
            "exc_text": r.exc_text or "",
            "stack_info": r.stack_info or "",
        }
        where = f"로거 {r.name} {r.levelname}"
        rows += [(r.name, f"{where} {k}", v, []) for k, v in fields.items() if v]
        rows.append((r.name, f"{where} name", r.name, []))
        if extras:
            rows.append((r.name, f"{where} extra", repr(extras), _extra_addresses(extras)))
    hashes = _hashes(raw for name, _, raw, _ in rows if _under(name, "sqlalchemy.engine"))
    out: list[Piece] = []
    for name, where, raw, addresses in rows:
        text = raw
        for address in addresses:
            text = re.sub(rf"{address}\b", "<address>", text)
        out.append(Piece(where, raw, _mask(name, text, hashes, known)))
    return out


def _json_line(line: str) -> dict[str, Any] | None:
    try:
        data = json.loads(line)
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    ok = isinstance(data.get("logger"), str) and isinstance(data.get("message"), str)
    return data if ok else None


def output_pieces(out: str, err: str, *, ports: Iterable[int] = ()) -> list[Piece]:
    """표준 출력·오류의 줄마다."""
    known = frozenset(ports)
    lines = [(s, line) for s, text in (("stdout", out), ("stderr", err)) for line in _lines(text)]
    parsed = [(s, line, _json_line(line)) for s, line in lines]
    hashes = _hashes(
        d["message"] for _, _, d in parsed if d and _under(d["logger"], "sqlalchemy.engine")
    )
    pieces: list[Piece] = []
    for stream, line, data in parsed:
        if data is None:
            pieces.append(Piece(stream, line, _mask("", line, "", frozenset())))
            continue
        name = data["logger"]
        where = f"{stream} 로거 {name}"
        message = data["message"]
        pieces.append(Piece(f"{where} message", message, _mask(name, message, hashes, known)))
        rest = json.dumps({k: v for k, v in data.items() if k != "message"}, ensure_ascii=False)
        pieces.append(Piece(f"{where} 나머지 키", line, _mask("", rest, "", frozenset())))
    return pieces


def _lines(text: str) -> Iterator[str]:
    return (line for line in text.splitlines() if line.strip())


def masked_text(pieces: Iterable[Piece]) -> str:
    return "\n".join(p.masked for p in pieces)


# ---------------------------------------------------------------- 찾기


def _long_forms(to_e164: str) -> dict[str, str]:
    national = "0" + to_e164.removeprefix("+82")
    return {
        "e164": to_e164,
        "e164-no-plus": to_e164.removeprefix("+"),
        "national": national,
        "national-no-zero": national[1:],
        "national-dashed": dashed(national),
        "intl-spaced": intl(national),
        "mask_phone": mask_phone(to_e164),
        "subscriber": national[3:],
    }


def _runs(to_e164: str) -> dict[str, str]:
    digits = to_e164.removeprefix("+")
    assert digits.isdigit() and len(digits) >= 4
    n = len(digits)
    runs = {f"{i + 1}~{i + 4}번째 숫자": digits[i : i + 4] for i in range(n - 4)}
    return {**runs, "last-4": digits[-4:]}


def _redacted(text: str, secrets: Iterable[str]) -> str:
    """번호 조각을 `####`로 바꾸고 첫 조각 둘레만 남긴다(없으면 앞부분). 겹친 조각도 모두 지운다."""
    chars = list(text)
    first = len(text)
    for secret in secrets:
        start = text.find(secret)
        while start != -1:
            first = min(first, start)
            for i in range(start, start + len(secret)):
                chars[i] = "#"
            start = text.find(secret, start + 1)
    first = 0 if first == len(text) else first
    return "".join(chars[max(0, first - 120) : first + 120]).replace("\n", "\\n")


def number_problems(
    pieces: Iterable[Piece], to_e164: str, *, last_four_only: bool = False
) -> list[str]:
    """번호의 부분이 남은 자리. 없으면 빈 목록. 돌려주는 글에 번호 조각이 없다."""
    longs, runs = _long_forms(to_e164), _runs(to_e164)
    everything = [*longs.values(), *runs.values()]
    wanted = {"last-4": runs["last-4"]} if last_four_only else runs
    found: dict[str, None] = {}  # 같은 기록이 두 수집기에 들어오므로 한 번만
    for p in pieces:
        names = [k for k, form in longs.items() if form in p.raw]
        shown = p.raw if names else p.masked
        names += [k for k, form in wanted.items() if form in p.masked]
        if names:
            where = _redacted(p.where, everything)  # 로거 이름에 번호가 들 수도 있다
            found[f"{where}: {', '.join(names)}: {_redacted(shown, everything)}"] = None
    return list(found)


def assert_no_number_part(pieces: Iterable[Piece], to_e164: str) -> None:
    """번호의 숫자 4자 이상 연속 부분이 어디에도 없다."""
    __tracebackhide__ = True  # 실패 화면에 이 함수의 인자(번호, 가리기 전 글)를 펴지 않는다
    problems = number_problems(pieces, to_e164)
    assert not problems, "번호의 부분이 남음:\n" + "\n".join(problems)


def assert_no_last_four(pieces: Iterable[Piece], to_e164: str) -> None:
    """번호 전체의 여러 형식, 가린 번호, 끝 4자리가 어디에도 없다."""
    __tracebackhide__ = True  # 실패 화면에 이 함수의 인자(번호, 가리기 전 글)를 펴지 않는다
    problems = number_problems(pieces, to_e164, last_four_only=True)
    assert not problems, "번호나 끝 4자리가 남음:\n" + "\n".join(problems)
