"""계약: `app.sms` — `SmsSender` 프로토콜과 `ConsoleSender`."""

from __future__ import annotations

import inspect
import logging
from collections.abc import Awaitable, Callable
from typing import Protocol

import pytest

# isort: split
from app.sms import ConsoleSender, SmsSender

TO = "+821012345678"
TEXT = "[Retrospect] 인증번호 482913 비밀본문-xyzzy"
NUMBER_FORMS = ["+821012345678", "821012345678", "01012345678", "1012345678", "010-1234-5678"]
BODY_FRAGMENTS = [TEXT, "482913", "비밀본문-xyzzy"]


def test_sms_sender_is_a_typing_protocol() -> None:
    # typing.Protocol을 직접 상속해 정의한 클래스만 `_is_protocol`이 True다.
    # (Protocol을 구현한 일반 클래스나 ABC는 False — 메타클래스 검사보다 강하다.)
    assert getattr(SmsSender, "_is_protocol", False) is True
    assert Protocol in SmsSender.__mro__
    assert getattr(ConsoleSender, "_is_protocol", False) is False
    assert inspect.iscoroutinefunction(SmsSender.send)
    assert list(inspect.signature(SmsSender.send).parameters) == ["self", "to_e164", "text"]


def test_console_sender_satisfies_sms_sender_protocol() -> None:
    sender: SmsSender = ConsoleSender()
    assert inspect.iscoroutinefunction(ConsoleSender.send)
    params = list(inspect.signature(ConsoleSender.send).parameters)
    assert params == ["self", "to_e164", "text"]
    assert callable(sender.send)


def test_console_sender_starts_with_nothing_sent() -> None:
    assert ConsoleSender().sent == []


async def test_console_sender_records_sent_messages_in_order() -> None:
    sender = ConsoleSender()
    # 반환값을 object로 받아 "None을 돌려준다"를 타입 검사기 경고 없이 확인한다.
    send: Callable[[str, str], Awaitable[object]] = sender.send
    returned = await send(TO, TEXT)
    await sender.send("+821098765432", "두 번째")
    assert returned is None
    assert sender.sent == [(TO, TEXT), ("+821098765432", "두 번째")]


async def test_console_sender_does_not_log_full_number_or_body(
    caplog: pytest.LogCaptureFixture, capsys: pytest.CaptureFixture[str]
) -> None:
    caplog.set_level(logging.DEBUG)
    await ConsoleSender().send(TO, TEXT)

    captured = capsys.readouterr()
    outputs = [r.getMessage() for r in caplog.records]
    outputs += [str(r.args) for r in caplog.records]
    outputs += [captured.out, captured.err]
    joined = "\n".join(outputs)
    for form in NUMBER_FORMS:
        assert form not in joined, f"전체 번호 {form!r}가 로그에 남음"
    for fragment in BODY_FRAGMENTS:
        assert fragment not in joined, f"본문 {fragment!r}가 로그에 남음"


async def test_console_sender_logs_only_masked_number_if_it_logs(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)
    await ConsoleSender().send(TO, TEXT)
    for record in caplog.records:
        msg = record.getMessage()
        if "5678" in msg:
            assert "+8210****5678" in msg
