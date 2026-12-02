"""자기 검증: 정수로 남긴 인증번호 검사(`support_log_leaks`) (#55).

앞자리 0이어도 항상 잡고, 무관한 숫자는 잡지 않는다.

계약: `docs/architecture/contracts/auth.md` "공통", `docs/architecture/contracts/accounts-delete.md`
"공통" — 로그(모든 로거, 모든 레벨)에 인증번호가 나오지 않는다. 인증번호를 정수로 바꿔 남겨도
인증번호가 나온 것이다.

진짜 `logging` 호출로 기록을 만든다(앱도 DB도 쓰지 않는다).
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from hypothesis import example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_log_leaks import (
    STANDARD_RECORD_ATTRS,
    assert_no_int_codes,
    int_code_leaks,
    message_code_leaks,
)


class _Collect(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.DEBUG)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


@contextmanager
def _logger() -> Iterator[tuple[logging.Logger, _Collect]]:
    lg = logging.getLogger("acceptance.leak_check")
    handler = _Collect()
    saved = (lg.level, lg.propagate)
    lg.setLevel(logging.DEBUG)
    lg.propagate = False
    lg.addHandler(handler)
    try:
        yield lg, handler
    finally:
        lg.removeHandler(handler)
        lg.setLevel(saved[0])
        lg.propagate = saved[1]


def _records(emit: Callable[[logging.Logger], None]) -> list[logging.LogRecord]:
    with _logger() as (lg, handler):
        emit(lg)
    assert handler.records, "기록이 하나는 있어야 한다"
    return handler.records


def _caught(records: list[logging.LogRecord], code: str) -> bool:
    try:
        assert_no_int_codes(records, [code])
    except AssertionError:
        return True
    return False


codes = st.integers(min_value=0, max_value=999_999).map(lambda n: f"{n:06d}")
leading_zero_codes = st.integers(min_value=0, max_value=99_999).map(lambda n: f"{n:06d}")
five_digit_int_codes = st.integers(min_value=10_000, max_value=99_999).map(lambda n: f"{n:06d}")
short_int_codes = st.integers(min_value=0, max_value=9_999).map(lambda n: f"{n:06d}")
levels = st.sampled_from([logging.DEBUG, logging.INFO, logging.WARNING, logging.ERROR])

EDGE_CODES = ["012345", "000123", "000000", "000001", "099999", "010000", "123456", "999999"]


def _edge_examples(**others: Any) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """경계 코드(`EDGE_CODES`)를 늘 돌리는 예시로 붙인다. `others`는 나머지 인자의 값."""

    def deco(f: Callable[..., Any]) -> Callable[..., Any]:
        for c in EDGE_CODES:
            f = example(code=c, **others)(f)
        return f

    return deco


# 정수로 남기는 모양들: (이름, 기록을 남기는 함수(logger, level, n))
STRUCT_SHAPES: dict[str, Callable[[logging.Logger, int, int], None]] = {
    "args-percent-d": lambda lg, lv, n: lg.log(lv, "code %d", n),
    "args-percent-s": lambda lg, lv, n: lg.log(lv, "code %s", n),
    "args-second-of-many": lambda lg, lv, n: lg.log(lv, "%s %s %s", "x", n, 7.5),
    "args-nested-list": lambda lg, lv, n: lg.log(lv, "%r", [1.5, ("a", [n])]),
    "args-dict-value": lambda lg, lv, n: lg.log(lv, "%(otp)d", {"otp": n}),
    "args-dict-nested": lambda lg, lv, n: lg.log(lv, "%(ctx)r", {"ctx": {"inner": [n]}}),
    "args-dict-key": lambda lg, lv, n: lg.log(lv, "%r", {n: "v"}),
    "extra-int": lambda lg, lv, n: lg.log(lv, "sent", extra={"otp": n}),
    "extra-list": lambda lg, lv, n: lg.log(lv, "sent", extra={"otps": [n]}),
    "extra-tuple": lambda lg, lv, n: lg.log(lv, "sent", extra={"otps": (0.5, n)}),
    "extra-set": lambda lg, lv, n: lg.log(lv, "sent", extra={"otps": {n}}),
    "extra-frozenset": lambda lg, lv, n: lg.log(lv, "sent", extra={"otps": frozenset({n})}),
    "extra-dict-value": lambda lg, lv, n: lg.log(lv, "sent", extra={"ctx": {"otp": n}}),
    "extra-dict-key": lambda lg, lv, n: lg.log(lv, "sent", extra={"ctx": {n: True}}),
    "extra-deep": lambda lg, lv, n: lg.log(lv, "sent", extra={"a": [{"b": ({"c": [n]},)}]}),
    "msg-int": lambda lg, lv, n: lg.log(lv, n),
    "msg-list": lambda lg, lv, n: lg.log(lv, ["otp", n]),
    "exc-args": lambda lg, lv, n: lg.log(lv, "failed", exc_info=ValueError("bad code", n)),
    "exc-args-nested": lambda lg, lv, n: lg.log(lv, "failed", exc_info=RuntimeError({"otp": [n]})),
}


@pytest.mark.parametrize("shape", list(STRUCT_SHAPES))
@settings(max_examples=60, deadline=None)
@given(code=codes, level=levels)
@_edge_examples(level=logging.DEBUG)
def test_a_code_logged_as_an_int_in_args_or_extra_is_always_caught(
    shape: str, code: str, level: int
) -> None:
    records = _records(lambda lg: STRUCT_SHAPES[shape](lg, level, int(code)))
    assert int_code_leaks(records, [code]), (shape, code)
    assert _caught(records, code), (shape, code)


@pytest.mark.parametrize("shape", list(STRUCT_SHAPES))
@settings(max_examples=60, deadline=None)
@given(code=leading_zero_codes)
@_edge_examples()
def test_a_leading_zero_code_logged_as_an_int_is_caught_though_its_text_is_not_in_the_record(
    shape: str, code: str
) -> None:
    # 기존 문자열 검사가 놓치는 바로 그 경우: 기록 어디에도 "012345" 같은 6자리 문자열이 없다.
    records = _records(lambda lg: STRUCT_SHAPES[shape](lg, logging.DEBUG, int(code)))
    if code.startswith("0"):
        assert all(code not in r.getMessage() for r in records)
    assert _caught(records, code), (shape, code)


@pytest.mark.parametrize("shape", ["fstring", "percent-preformatted", "format-method"])
@settings(max_examples=200, deadline=None)
@given(code=five_digit_int_codes, level=levels)
@example(code="012345", level=logging.DEBUG)
@example(code="010000", level=logging.DEBUG)
@example(code="099999", level=logging.DEBUG)
def test_a_five_digit_int_code_formatted_into_the_message_is_caught(
    shape: str, code: str, level: int
) -> None:
    n = int(code)
    msg = {
        "fstring": f"otp={n} sent",
        "percent-preformatted": "otp=%d" % n,  # noqa: UP031 -- 미리 포맷한 경우를 만든다
        "format-method": "otp {}.".format(n),  # noqa: UP032 -- 미리 포맷한 경우를 만든다
    }[shape]
    records = _records(lambda lg: lg.log(level, msg))
    assert message_code_leaks(records, [code]), (shape, code)
    assert _caught(records, code), (shape, code)


@settings(max_examples=200, deadline=None)
@given(code=codes, k=st.integers(min_value=1, max_value=999_999))
@_edge_examples(k=1)
def test_other_ints_in_args_and_extra_are_not_taken_for_the_code(code: str, k: int) -> None:
    n = int(code)
    others = [(n + k) % 1_000_000, (n - k) % 1_000_000, n + 1_000_000, -n - 1 if n else -1]
    others = [o for o in others if o != n]

    def emit(lg: logging.Logger) -> None:
        for o in others:
            lg.debug("n %d", o)
            lg.info("sent", extra={"count": o, "nested": [{"v": (o,)}], "keys": {o: o}})
            lg.debug("%(o)s", {"o": o})
            lg.debug(o)
            lg.warning("failed", exc_info=ValueError("x", o, [o]))

    records = _records(emit)
    assert int_code_leaks(records, [code]) == []
    assert not _caught(records, code)


@settings(max_examples=200, deadline=None)
@given(code=codes)
@_edge_examples()
def test_the_code_as_a_string_or_float_inside_args_or_extra_is_not_an_int_leak(code: str) -> None:
    # 문자열·실수로 남긴 것은 이 검사의 몫이 아니다(문자열 검사가 본다).
    # 정수 검사는 그것을 정수로 오탐하지 않는다.
    n = int(code)

    def emit(lg: logging.Logger) -> None:
        lg.debug("x %s", str(n), extra={"s": str(n), "f": float(n) + 0.5, "b": str(n).encode()})
        lg.debug("x %r", [str(n), {str(n): f"{n}"}])

    records = _records(emit)
    assert int_code_leaks(records, [code]) == []


@settings(max_examples=200, deadline=None)
@given(code=st.sampled_from(["000000", "000001"]), flag=st.booleans())
def test_bools_are_not_taken_for_the_codes_zero_and_one(code: str, flag: bool) -> None:
    records = _records(lambda lg: lg.debug("flag %s", flag, extra={"ok": flag, "l": [flag]}))
    assert int_code_leaks(records, [code]) == []
    assert not _caught(records, code)


@settings(max_examples=200, deadline=None)
@given(code=codes)
@_edge_examples()
def test_numeric_standard_record_fields_equal_to_the_code_are_not_a_leak(code: str) -> None:
    # 시각·줄 번호·프로세스 같은 표준 속성은 앱이 넣은 값이 아니다. 정수로 같아도 누출이 아니다.
    n = int(code)
    record = logging.LogRecord("acceptance.leak_check", logging.INFO, "p.py", n, "m", None, None)
    record.created = float(n)
    record.msecs = float(n)
    record.relativeCreated = float(n)
    record.process = n
    record.thread = n
    record.levelno = n
    assert {"created", "msecs", "relativeCreated", "process", "thread", "lineno"} <= (
        STANDARD_RECORD_ATTRS
    )
    assert int_code_leaks([record], [code]) == []
    assert not _caught([record], code)


@settings(max_examples=300, deadline=None)
@given(
    code=codes,
    left=st.integers(min_value=0, max_value=9),
    right=st.integers(min_value=0, max_value=9),
    k=st.integers(min_value=1, max_value=99_999),
)
@_edge_examples(left=0, right=0, k=1)
def test_unrelated_message_numbers_are_not_taken_for_the_code(
    code: str, left: int, right: int, k: int
) -> None:
    # 숫자 경계가 없는 일치(더 긴 숫자열의 일부), 다른 숫자, 시각처럼 생긴 숫자는
    # 메시지 검사에 걸리지 않는다.
    n = int(code)
    other = (n + k) % 100_000 if n < 100_000 else n - k  # n과 다르다(1 <= k < 100000)
    messages = [
        f"id {left}{n}",
        f"id {n}{right}",
        f"t={left}{n}{right}s",
        f"other {other}",
        f"cached since 0.{n:05d}0s ago" if n < 100_000 else f"t {n}{right}",
    ]

    def emit(lg: logging.Logger) -> None:
        for m in messages:
            lg.debug(m)

    records = _records(emit)
    assert message_code_leaks(records, [code]) == []
    assert not _caught(records, code)


@settings(max_examples=200, deadline=None)
@given(code=short_int_codes, status=st.sampled_from([0, 1, 3, 10, 200, 202, 400, 429, 503]))
@example(code="000000", status=0)
@example(code="000429", status=429)
def test_short_numbers_in_messages_are_not_checked_so_status_codes_are_not_false_leaks(
    code: str, status: int
) -> None:
    # 정해 둔 한계: 정수로 4자리 이하(코드 000000-009999)는 메시지에서 찾지 않는다.
    # 상태 코드·횟수 같은 무관한 숫자와 구분할 수 없어서다(구조 검사는 여전히 본다).
    records = _records(
        lambda lg: lg.info(f'HTTP Request: POST /x "HTTP/1.1 {status} OK" n={int(code)}')
    )
    assert message_code_leaks(records, [code]) == []


def test_records_whose_args_do_not_fit_the_message_are_still_scanned() -> None:
    record = logging.LogRecord(
        "acceptance.leak_check", logging.INFO, "p.py", 1, "%d %d", (12345,), None
    )
    assert int_code_leaks([record], ["012345"]) == ["acceptance.leak_check: args[0]"]
    bad = logging.LogRecord(
        "acceptance.leak_check", logging.INFO, "p.py", 1, "otp 12345 %d", (), None
    )
    assert message_code_leaks([bad], ["012345"]) == ["acceptance.leak_check: message"]


def test_a_self_referencing_container_does_not_loop_and_is_still_scanned() -> None:
    loop: list[Any] = [12345]
    loop.append(loop)
    records = _records(lambda lg: lg.debug("x", extra={"loop": loop}))
    assert int_code_leaks(records, ["012345"]) == ["acceptance.leak_check: extra['loop'][0]"]


def test_an_empty_code_list_is_a_broken_check_not_a_pass() -> None:
    with pytest.raises(AssertionError, match="검사할 인증번호"):
        assert_no_int_codes([], [])


@pytest.mark.parametrize("template", ["otp={}", "otp {}", "otp:{}", "({})", "{}", "[{}] sent"])
@settings(max_examples=100, deadline=None)
@given(code=five_digit_int_codes)
@example(code="012345")
@example(code="024969")
@example(code="080140")
def test_a_five_digit_int_code_next_to_punctuation_or_space_is_caught(
    template: str, code: str
) -> None:
    records = _records(lambda lg: lg.info(template.format(int(code))))
    assert message_code_leaks(records, [code]), (template, code)


@pytest.mark.parametrize(
    ("message", "code"),
    [
        ("digest a69c24969dad", "024969"),
        ("at 0x7ff1fdf80140>", "080140"),
        ("at 0x7ff1fdf80140>", "017999"),
    ],
    ids=["hex-digest", "hex-address-tail", "hex-address-other"],
)
def test_five_digits_inside_hex_words_are_not_taken_for_the_code(message: str, code: str) -> None:
    records = _records(lambda lg: lg.debug(message))
    assert message_code_leaks(records, [code]) == []


@settings(max_examples=300, deadline=None)
@given(
    code=five_digit_int_codes,
    left=st.sampled_from("abcdefxABCDEFX"),
    right=st.sampled_from("abcdefxABCDEFX"),
    side=st.sampled_from(["left", "right", "both"]),
)
@example(code="012345", left="x", right="f", side="both")
def test_a_five_digit_number_glued_to_letters_is_not_taken_for_the_code(
    code: str, left: str, right: str, side: str
) -> None:
    n = int(code)
    word = {"left": f"{left}{n}", "right": f"{n}{right}", "both": f"0{left}{n}{right}"}[side]
    records = _records(lambda lg: lg.debug(f"<Connection object at {word}>"))
    assert message_code_leaks(records, [code]) == []
    assert not _caught(records, code)
