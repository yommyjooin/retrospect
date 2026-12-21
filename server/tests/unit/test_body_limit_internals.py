"""`app.main._BodyLimit`의 내부 (#573): 헤더 판정 표, 메시지 재생 순서, disconnect 처리."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from starlette.types import Message, Scope

from app.main import _BodyLimit, _declared_over_limit


def _scope(*lengths: bytes, path: str = "/x", method: str = "POST") -> Scope:
    return {
        "type": "http",
        "method": method,
        "path": path,
        "headers": [(b"content-length", v) for v in lengths],
    }


@pytest.mark.parametrize(
    ("lengths", "over"),
    [
        ([b"131072"], False),
        ([b"131073"], True),
        ([b" \t131073\t "], True),
        ([b"0000131072"], False),
        ([b"000131073"], True),
        ([b"9" * 30], True),
        ([b"131073", b"131073"], False),
        ([], False),
        ([b"+131073"], False),
        ([b"131 073"], False),
        ([b""], False),
        ([b"\xd9\xa1\xd9\xa3"], False),
    ],
)
def test_declared_over_limit_table(lengths: list[bytes], over: bool) -> None:
    assert _declared_over_limit(_scope(*lengths)) is over


def _run(
    messages: list[Message],
    scope: Scope | None = None,
    reads: int | None = None,
    queue_after: list[Message] | None = None,
) -> tuple[list[Message], list[Message], int]:
    queue = list(messages) + (queue_after or [])
    calls = 0
    sent: list[Message] = []
    seen: list[Message] = []

    async def receive() -> Message:
        nonlocal calls
        calls += 1
        return queue.pop(0) if queue else {"type": "http.disconnect"}

    async def send(message: Message) -> None:
        sent.append(message)

    async def inner(scope: Scope, recv: Any, snd: Any) -> None:
        for _ in range(len(messages) if reads is None else reads):
            seen.append(await recv())

    asyncio.run(_BodyLimit(inner)(scope or _scope(), receive, send))
    return seen, sent, calls


def test_messages_are_replayed_in_order_unchanged() -> None:
    msgs: list[Message] = [
        {"type": "http.request", "body": b"ab", "more_body": True},
        {"type": "http.request", "body": b"", "more_body": True},
        {"type": "http.request", "body": b"cd", "more_body": False},
    ]
    seen, sent, _ = _run(msgs)
    assert seen == msgs
    assert sent == []


def test_disconnect_while_reading_is_passed_on_after_the_collected_messages() -> None:
    msgs: list[Message] = [
        {"type": "http.request", "body": b"ab", "more_body": True},
        {"type": "http.disconnect"},
    ]
    seen, _, _ = _run(msgs)
    assert seen == msgs


def test_the_chunk_crossing_the_limit_stops_reading_and_is_413() -> None:
    msgs: list[Message] = [
        {"type": "http.request", "body": b"a" * 131072, "more_body": True},
        {"type": "http.request", "body": b"b", "more_body": True},
        {"type": "http.request", "body": b"c", "more_body": False},
    ]
    _, sent, calls = _run(msgs)
    assert sent[0]["status"] == 413
    assert calls == 2


def test_client_reports_post_is_not_read() -> None:
    msgs: list[Message] = [{"type": "http.request", "body": b"a", "more_body": False}]
    _, _, calls = _run(msgs, _scope(path="/client-reports"))
    assert calls == 1  # 안쪽 앱이 직접 한 번 읽을 뿐이다


def test_a_request_message_without_more_body_ends_the_body() -> None:
    msgs: list[Message] = [{"type": "http.request", "body": b"ab"}]
    seen, _, calls = _run(msgs)
    assert seen == msgs
    assert calls == 1


def test_disconnect_is_replayed_not_read_again() -> None:
    msgs: list[Message] = [{"type": "http.disconnect"}]
    later: list[Message] = [{"type": "http.request", "body": b"zz"}]
    seen, _, calls = _run(msgs, queue_after=later)
    assert seen == msgs
    assert calls == 1


def test_after_the_replay_the_inner_app_reads_live() -> None:
    msgs: list[Message] = [{"type": "http.request", "body": b"ab", "more_body": False}]
    later: list[Message] = [{"type": "http.disconnect"}]
    seen, _, calls = _run(msgs, reads=2, queue_after=later)
    assert seen == [*msgs, *later]
    assert calls == 2
