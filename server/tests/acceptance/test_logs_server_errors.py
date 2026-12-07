"""계약: `contracts/events-and-logs.md` "서버 오류 로그", "넣지 않는 값" 7, "등급 규칙",
`docs/architecture/server-foundation.md` "예외 로그"(#80 변경), `app.api.common.log_failure`.

- `log_failure(what, exc)`의 레코드는 `server_error` 줄: `failure`,
  `exception`(qualname, 모듈 없음), `stack`, `server_build`, 요청 처리 중이면 `request_id`.
  `ERROR`면 `message == stack`과 Error Reporting 키(`@type`, `serviceContext`),
  `WARNING`이면 `"<what> request failed (<종류 이름>)"`.
- 스택: 첫 줄 `Traceback (most recent call last):`, 프레임 줄, 마지막 줄은 예외 종류 이름 하나.
  예외 메시지·노트·연결된 예외·지역 변수 값이 없다. 프레임이 없는 예외는 첫 줄과 마지막 줄만.
- 레코드의 `exc_info`, `stack_info`는 여전히 없다.
"""

from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

# isort: split
from tests.acceptance.support import CodeFactory, e164, new_phone, tables_renamed
from tests.acceptance.support_lines import (
    COMMON_KEYS,
    ER_TYPE,
    SERVER_ERROR_KEYS,
    STACK_HEAD,
    Line,
    LineCapture,
    LogsAppFactory,
    capture_lines,
    log_failure,
    request_id_of,
    request_line_for,
    stack_lines,
    token,
)
from tests.acceptance.support_web import WebApi

MARKED_PATH = "/__acceptance__/marked-error"


class Shelf:
    class Slip(Exception):
        """qualname(`Shelf.Slip`)이 `__name__`(`Slip`)과 다른 예외."""


def _cause_frame(mark: str) -> None:
    raise ValueError(f"cause {mark}")


def raise_marked_slip(mark: str) -> None:
    """표식이 메시지·노트·원인·지역 변수에 있는 예외를 올린다. 소스 줄에는 표식 값이 없다."""
    hidden = mark
    try:
        _cause_frame(hidden)
    except ValueError as cause:
        exc = Shelf.Slip(f"message {hidden}")
        exc.add_note(f"note {hidden}")
        raise exc from cause


def marked_app(logs_app_factory: LogsAppFactory, mark: str, **kw: Any) -> WebApi:
    def setup(app: Any) -> None:
        async def raise_marked_route() -> dict[str, str]:
            raise_marked_slip(mark)
            return {}

        app.add_api_route(MARKED_PATH, raise_marked_route, methods=["GET"])

    w: WebApi = logs_app_factory(setup=setup, raise_server_exceptions=False, **kw)
    return w


def only_server_error(cap: LineCapture) -> Line:
    found = cap.server_errors()
    assert len(found) == 1, [ln.text for ln in found]
    return found[0]


def assert_frames_shape(stack: list[str]) -> None:
    """첫 줄과 마지막 줄 사이는 프레임 줄(`  File "..."`)과 그 소스 줄(들여쓴 줄)뿐."""
    middle = stack[1:-1]
    assert middle, "올린 예외의 스택에는 프레임이 있다"
    assert middle[0].startswith('  File "'), middle[0]
    for row in middle:
        assert row.startswith(('  File "', "    ")), row


# ---------------------------------------------------------------- 요청 중 잡히지 않은 예외


def test_unhandled_error_leaves_one_error_line_with_error_reporting_keys_and_request_id(
    logs_app_factory: LogsAppFactory,
) -> None:
    mark = token("mk")
    w = marked_app(logs_app_factory, mark, k_revision="rev-7")
    with capture_lines() as cap:
        r = w.client.get(MARKED_PATH)
    assert r.status_code == 503, r.text
    ln = only_server_error(cap)
    d = ln.data
    assert set(d) == SERVER_ERROR_KEYS | {"request_id", "@type", "serviceContext"}, sorted(d)
    assert d["severity"] == "ERROR"
    assert d["exception"] == "Shelf.Slip"
    assert d["@type"] == ER_TYPE
    assert d["serviceContext"] == {"service": "retrospect-api", "version": "rev-7"}
    assert d["server_build"] == "rev-7"
    assert d["request_id"] == request_id_of(r)
    assert d["message"] == d["stack"]
    stack = stack_lines(d["stack"])
    assert stack[0] == STACK_HEAD
    assert stack[-1] == "Shelf.Slip"
    assert any(row.endswith("in raise_marked_slip") for row in stack), stack
    assert_frames_shape(stack)
    assert request_line_for(cap, r)["severity"] == "WARNING"


def test_unhandled_error_lines_have_no_message_notes_chained_exception_or_local_values(
    logs_app_factory: LogsAppFactory,
) -> None:
    mark = token("mk")
    w = marked_app(logs_app_factory, mark)
    with capture_lines() as cap:
        r = w.client.get(MARKED_PATH)
    assert r.status_code == 503
    stack = only_server_error(cap).data["stack"]
    assert "_cause_frame" not in stack, "연결된 예외(__cause__)의 프레임은 넣지 않는다"
    assert "ValueError" not in stack
    assert "During handling" not in stack and "direct cause" not in stack
    assert "Shelf.Slip:" not in stack
    leaked = [ln.text for ln in cap.lines() if mark in ln.text or mark in ln.message]
    assert leaked == []


def test_server_error_record_keeps_no_exc_info_or_stack_info(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = marked_app(logs_app_factory, token("mk"))
    with capture_lines() as cap:
        assert w.client.get(MARKED_PATH).status_code == 503
    rec = only_server_error(cap).record
    assert rec.exc_info is None
    assert rec.exc_text is None
    assert rec.stack_info is None
    assert rec.name == "app.api.common"


async def test_db_error_leaves_a_warning_line_without_error_reporting_keys(
    logs_app_factory: LogsAppFactory, auth_db: Any
) -> None:
    w = logs_app_factory(k_revision="rev-db")
    owner = w.person("주인")
    code = w.new_season(owner)["invite_code"]
    async with tables_renamed(auth_db):
        with capture_lines() as cap:
            r = w.client.get(f"/invites/{code}")
    assert r.status_code == 503, r.text
    d = only_server_error(cap).data
    assert d["severity"] == "WARNING"
    assert set(d) == SERVER_ERROR_KEYS | {"request_id"}, sorted(d)
    assert d["request_id"] == request_id_of(r)
    assert d["server_build"] == "rev-db"
    assert d["message"] == f"{d['failure']} request failed ({d['exception']})"


def test_injected_error_with_marked_message_leaves_no_marker_and_ends_with_its_type(
    logs_app_factory: LogsAppFactory,
) -> None:
    """계약 "경계와 오류" 예: `invite_code_factory`가 `RuntimeError("<표식>")`."""
    phone = new_phone()
    body_mark = token("body")

    def explode() -> str:
        raise RuntimeError(f"{e164(phone)} {phone} {body_mark}")

    w = logs_app_factory(
        invite_code_factory=CodeFactory(then=explode), raise_server_exceptions=False
    )
    owner = w.person("주인")
    with capture_lines() as cap:
        r = w.create_season(
            owner.token,
            {
                "title": "제목",
                "theme": None,
                "questions": ["질문?"],
                "reveal_at": (w.clock() + timedelta(days=3)).isoformat(),
            },
        )
    assert r.status_code == 503, r.text
    d = only_server_error(cap).data
    assert stack_lines(d["stack"])[-1] == "RuntimeError"
    assert d["exception"] == "RuntimeError"
    for secret in (e164(phone), phone, body_mark):
        assert all(secret not in ln.text and secret not in ln.message for ln in cap.lines())


# ---------------------------------------------------------------- log_failure 직접 (요청 밖)


def test_log_failure_outside_a_request_has_no_request_id() -> None:
    mark = token("os")
    with capture_lines() as cap:
        log_failure("probe", OSError(f"disk {mark}"))
    d = only_server_error(cap).data
    assert set(d) == SERVER_ERROR_KEYS, sorted(d)
    assert d["severity"] == "WARNING"
    assert d["failure"] == "probe"
    assert d["exception"] == "OSError"
    assert d["message"] == "probe request failed (OSError)"
    assert mark not in only_server_error(cap).text


def test_log_failure_for_an_exception_never_raised_has_only_the_first_and_last_stack_lines() -> (
    None
):
    mark = token("nr")
    with capture_lines() as cap:
        log_failure("probe", Shelf.Slip(mark))
    ln = only_server_error(cap)
    d = ln.data
    assert d["severity"] == "ERROR"
    assert stack_lines(d["stack"]) == [STACK_HEAD, "Shelf.Slip"]
    assert d["message"] == d["stack"]
    assert set(d) == SERVER_ERROR_KEYS | {"@type", "serviceContext"}, sorted(d)
    assert mark not in ln.text and mark not in ln.message
    assert ln.record.exc_info is None and ln.record.stack_info is None


def test_log_failure_stack_has_only_the_exceptions_own_frames() -> None:
    mark = token("own")
    try:
        raise_marked_slip(mark)
    except Shelf.Slip as exc:
        caught = exc
    with capture_lines() as cap:
        log_failure("probe", caught)
    ln = only_server_error(cap)
    stack = stack_lines(ln.data["stack"])
    assert stack[0] == STACK_HEAD and stack[-1] == "Shelf.Slip"
    assert any(row.endswith("in raise_marked_slip") for row in stack), stack
    assert not any("_cause_frame" in row for row in stack), stack
    assert_frames_shape(stack)
    assert mark not in ln.text and mark not in ln.message
    assert ln.data["logger"] == "app.api.common"


def test_lines_that_are_not_error_server_errors_never_carry_error_reporting_keys(
    logs_app_factory: LogsAppFactory,
) -> None:
    """`check_line`이 모든 줄에서 보는 규칙을 여러 종류의 줄이 함께 나오는 요청으로 다시 본다."""
    w = marked_app(logs_app_factory, token("mk"))
    with capture_lines() as cap:
        w.client.get(MARKED_PATH)
        w.client.get("/auth/me")
        log_failure("probe", OSError("x"))
        logging.getLogger("acceptance.probe").error("plain error line")
    kinds = {(ln.kind, ln.data["severity"]) for ln in cap.lines()}
    assert ("server_error", "ERROR") in kinds and ("app", "ERROR") in kinds, kinds
    for ln in cap.lines():
        has_keys = "@type" in ln.data or "serviceContext" in ln.data
        assert has_keys == (ln.kind == "server_error" and ln.data["severity"] == "ERROR"), ln.text
    assert all(set(ln.data) >= COMMON_KEYS for ln in cap.lines())
