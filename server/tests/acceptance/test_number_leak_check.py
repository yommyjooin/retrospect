"""자기 검증: 로그·출력에서 번호 조각을 찾는 검사(`support_number_leaks`) (#760).

- 번호와 무관한 값(잠금 키, 객체 주소, 걸린 시간, 시각, 바이트 repr, 포트)이 끝 네 자리와 겹쳐도
  누출이 아니다. 겹치는 번호를 일부러 고른다.
- 진짜 누출은 바로 그 자리에 있어도 잡는다(SQL 인자, 잠금 키, 바이트, `app.*`, 출력).
- 실패 글은 로거와 자리를 말하고 번호 조각을 담지 않는다.

앱도 DB도 쓰지 않는다. 기록은 SQLAlchemy가 남기는 모양 그대로 만든다.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime
from typing import Any

import pytest
from hypothesis import example, given
from hypothesis import strategies as st

# isort: split
from app.security.phone import mask_phone
from tests.acceptance.support_number_leaks import (
    LOCK_NAMESPACE_PHONE,
    assert_no_last_four,
    assert_no_number_part,
    number_problems,
    output_pieces,
    phone_lock_keys,
    record_pieces,
)

ENGINE = "sqlalchemy.engine.Engine"
# 키 `-1390533668`(#760의 CI 기록)의 네 바이트 `ad1e33dc`가 든 `phone_hash` 모양의 해시
KEY = -1390533668
HASH = "016395b7f6" + KEY.to_bytes(4, "big", signed=True).hex() + "c4" * 28


def record(name: str, msg: str, *args: Any, **extra: Any) -> logging.LogRecord:
    return logging.getLogger(name).makeRecord(
        name, logging.INFO, "f.py", 1, msg, args, None, extra=extra or None
    )


def sql(params: object, timing: str = "generated in 0.00022s") -> logging.LogRecord:
    return record(ENGINE, "[%s] %r", timing, params)


def stdout_line(logger: str, message: str, **rest: Any) -> str:
    data = {"severity": "INFO", "message": message, "log_kind": "app", "logger": logger, **rest}
    return json.dumps(data, ensure_ascii=False) + "\n"


def number(tail: str) -> str:
    return "+8210" + tail.rjust(8, "5")


class Context:
    """기본 repr에 메모리 주소가 나오는 객체."""


def context_with_digits() -> tuple[Context, str]:
    """주소 안에 숫자 네 개가 이어진 객체와 그 네 자리."""
    kept: list[Context] = []
    for _ in range(100_000):
        kept.append(Context())
        m = re.search(r"\d{4}", hex(id(kept[-1]))[2:])
        if m:
            return kept[-1], m.group(0)
    raise AssertionError("주소에 네 자리 숫자가 이어진 객체를 만들지 못함")


# ---------------------------------------------------------------- 겹쳐도 누출이 아니다

NOISE: dict[str, tuple[logging.LogRecord, str]] = {
    "lock-namespace": (sql((LOCK_NAMESPACE_PHONE, KEY)), "1380"),
    "lock-key-head": (sql((LOCK_NAMESPACE_PHONE, KEY)), "1390"),
    "lock-key-tail": (sql((LOCK_NAMESPACE_PHONE, KEY)), "3668"),
    "generated-in": (sql((1,), "generated in 0.00048200s"), "4820"),
    "cached-since": (sql((1,), "cached since 0.0006471s ago"), "6471"),
    "datetime-year": (sql((datetime(2031, 3, 14, 1, tzinfo=UTC),)), "2031"),
    "datetime-micros": (sql((datetime(2031, 3, 14, 1, 2, 3, 704821, tzinfo=UTC),)), "0482"),
    "bytes-escape": (sql((b"\x95\x01" + b"12",)), "0112"),
    "mapper-address": (
        record("sqlalchemy.orm.mapper.Mapper", "<Mapper at 0x10a384860; Otp>"),
        "3848",
    ),
    "pg-version": (
        record(ENGINE, "Row %r", ("PostgreSQL 18.0 on x, compiled by clang-1700.0.13, 64-bit",)),
        "1700",
    ),
}


@pytest.mark.parametrize("case", list(NOISE))
def test_a_proven_unrelated_value_is_not_a_leak_even_when_it_equals_the_last_four(
    case: str,
) -> None:
    noisy, tail = NOISE[case]
    pieces = record_pieces([sql((HASH,)), noisy])
    assert any(tail in p.raw for p in pieces), "겹치는 값이 기록에 있어야 뜻이 있다"
    assert_no_number_part(pieces, number(tail))
    # 같은 메시지가 JSON 줄로 표준 출력에 나와도 같다
    out = stdout_line(ENGINE, sql((HASH,)).getMessage())
    out += stdout_line(noisy.name, noisy.getMessage())
    assert_no_number_part(output_pieces(out, ""), number(tail))


def test_the_address_of_an_extra_object_is_not_a_leak_even_in_an_app_record() -> None:
    context, tail = context_with_digits()
    pieces = record_pieces([record("app.sms", "sms not sent", probe=context)])
    assert any(tail in p.raw for p in pieces)
    assert_no_number_part(pieces, number(tail))


def test_only_the_given_port_of_the_fake_server_is_hidden() -> None:
    client = record("httpx", "HTTP Request: POST http://127.0.0.1:58773/messages")
    assert_no_number_part(record_pieces([client], ports=[58773]), number("8773"))
    assert number_problems(record_pieces([client], ports=[50001]), number("8773"))
    app = record("app.sms", "http://127.0.0.1:58773/")
    assert number_problems(record_pieces([app], ports=[58773]), number("8773"))


# ---------------------------------------------------------------- 진짜 누출은 잡는다

TO = "+821070421380"  # 끝 네 자리가 잠금 네임스페이스의 앞 네 자리와 같다
LEAKS: dict[str, logging.LogRecord] = {
    "sql-e164": sql((TO,)),
    "sql-national": sql((HASH, "01070421380")),
    "sql-last-four": sql((HASH, "1380")),
    "sql-masked": sql((mask_phone(TO),)),
    "sql-bytes": sql((b"\x01\x02" + TO.encode(),)),
    "sql-bytes-last-four": sql((b"\x011380",)),
    "lock-key-subscriber": sql((LOCK_NAMESPACE_PHONE, 70421380)),
    "lock-key-last-four": sql((LOCK_NAMESPACE_PHONE, 1380)),
    "lock-key-negative": sql((LOCK_NAMESPACE_PHONE, -70421380)),
    "lock-namespace-is-the-number": sql((70421380, KEY)),
    "lock-pair-of-another-namespace": sql((LOCK_NAMESPACE_PHONE + 1, KEY)),
    "app-e164": record("app.sms", "to=%s", TO),
    "app-last-four": record("app.sms", "to=%s", "1380"),
    "app-lock-shape": record("app.sms", "[generated in 0.1s] (%d, %d)", LOCK_NAMESPACE_PHONE, KEY),
    "app-address-shape": record("app.sms", "<x at 0x1380>"),
    "app-extra": record("app.sms", "x", to=TO),
    "app-extra-int": record("app.sms", "x", tail=1380),
    "other-logger": record("asyncpg", "Row (1380,)"),
}


@pytest.mark.parametrize("case", list(LEAKS))
def test_a_real_leak_is_found_even_where_unrelated_values_are_hidden(case: str) -> None:
    pieces = record_pieces([sql((HASH,)), sql((LOCK_NAMESPACE_PHONE, KEY)), LEAKS[case]])
    with pytest.raises(AssertionError):
        assert_no_number_part(pieces, TO)
    with pytest.raises(AssertionError):
        assert_no_last_four(pieces, TO)
    line = stdout_line(LEAKS[case].name, LEAKS[case].getMessage())
    if "extra" not in case:
        assert number_problems(output_pieces(line, ""), TO, last_four_only=True)


def test_plain_output_and_other_json_keys_are_searched_without_new_masks() -> None:
    for text in ("[generated in 0.1s] (1380275282, 1)\n", stdout_line("app.x", "x", to="1380")):
        assert number_problems(output_pieces(text, ""), TO, last_four_only=True)
        assert number_problems(output_pieces("", text), TO, last_four_only=True)


def test_a_lock_key_is_hidden_only_when_its_bytes_come_from_a_logged_hash() -> None:
    lock = sql((LOCK_NAMESPACE_PHONE, KEY))
    assert number_problems(record_pieces([lock]), number("3668"))
    assert number_problems(record_pieces([sql(("ab" * 37,)), lock]), number("3668"))
    assert not number_problems(record_pieces([sql((HASH,)), lock]), number("3668"))


@pytest.mark.parametrize("check", [assert_no_number_part, assert_no_last_four])
def test_a_number_in_a_logger_name_is_found_and_the_message_hides_it(check: Any) -> None:
    with pytest.raises(AssertionError) as failure:
        check(record_pieces([record(f"app.{TO}", "x")]), TO)
    message = str(failure.value)
    assert "로거 app." in message
    assert not any(TO[1:][i : i + 4] in message for i in range(len(TO) - 4))


def test_a_number_used_as_a_lock_key_is_told_apart_even_when_leading_zeros_vanish() -> None:
    good = [sql((HASH,)), sql((LOCK_NAMESPACE_PHONE, KEY))]
    assert phone_lock_keys(good) == {KEY: True}
    assert phone_lock_keys([*good, sql((LOCK_NAMESPACE_PHONE, int("0012")))]) == {
        KEY: True,
        12: False,
    }


@given(subscriber=st.text(alphabet="0123456789", min_size=8, max_size=8))
@example(subscriber="00048200")
@example(subscriber="70100000")
def test_for_any_number_a_leak_is_found_and_the_message_names_the_place_without_digits(
    subscriber: str,
) -> None:
    to = "+8210" + subscriber
    problems = number_problems(record_pieces([sql((HASH, to))]), to)
    assert problems
    assert any(ENGINE in p and "args" in p for p in problems)
    digits = to[1:]
    for p in problems:
        shown = p.rsplit(": ", 1)[-1]
        assert not any(digits[i : i + 4] in shown for i in range(len(digits) - 3))
