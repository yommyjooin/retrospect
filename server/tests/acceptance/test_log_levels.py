"""계약(#47, 4818b2e): `app.api.common.log_failure`와 예외 로그 등급의 경계.

`docs/architecture/server-foundation.md` "예외 로그":
- `app.api.common.log_failure(what: str, exc: BaseException) -> None`(공개 이름): 기록 한 줄.
  로거 `app.api.common`. 등급은 `exc` 종류로(DB 오류 = `SQLAlchemyError` 또는 `OSError` 인스턴스 →
  `WARNING`, 그 밖 → `ERROR`, SQLAlchemy가 감싸지 않은 드라이버 예외는 그 밖). 메시지에는 `what`과
  `type(exc).__name__`만, 예외 메시지·`exc_info`·`stack_info`가 없다. 예외를 올리지 않는다.
- `clock()`이 naive 값을 돌려줘 `503`이 되는 경우는 `ERROR`(주입한 시계의 버그).
- `GET /health/db` 실패도 이 규칙(응답은 그대로 503 `{"database": "unavailable"}`).
- 시작할 때의 준비 실패와 예외가 아닌 503(초대 코드 소진 등)은 이 규칙 밖이고 `WARNING`.

`log_failure`는 구현 전에는 없으므로 `importlib`로 가져온다(없으면 AttributeError로 실패).
"""

from __future__ import annotations

import importlib
import logging
import sys
from collections.abc import Callable, Iterator
from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    CodeFactory,
    FakeClock,
    RecordingSender,
    create_auth_app,
    new_mac_keyset,
    new_phone,
)
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_errors import marker, spy_logs
from tests.acceptance.test_auth_leaks import record_text
from tests.acceptance.test_global_errors import (
    ALL_ERRORS,
    DB_ERRORS,
    PROGRAMMING_ERRORS,
    make_exc,
)

LOGGER = "app.api.common"
WARNING = logging.WARNING
ERROR = logging.ERROR


def log_failure() -> Callable[[str, BaseException], None]:
    fn: Callable[[str, BaseException], None] = importlib.import_module(LOGGER).log_failure
    return fn


def raised(exc: BaseException) -> BaseException:
    """한 번 올렸다 잡아 트레이스백·문맥이 붙은 예외(실제 경로와 같게)."""
    try:
        try:
            raise ValueError(marker("context-message"))
        except ValueError:
            raise exc  # noqa: B904 - __context__를 일부러 붙인다
    except BaseException as caught:
        return caught


def assert_single_line(
    records: list[logging.LogRecord], *, what: str, exc: BaseException, level: int, secret: str
) -> None:
    shown = [(r.name, r.levelname, r.getMessage()) for r in records]
    assert len(records) == 1, f"기록은 정확히 한 줄: {shown}"
    rec = records[0]
    assert rec.name == LOGGER, shown
    assert rec.levelno == level, (logging.getLevelName(level), shown)
    msg = rec.getMessage()
    assert what in msg, msg
    assert type(exc).__name__ in msg, msg
    assert rec.exc_info is None, "exc_info 없음"
    assert rec.exc_text is None, "exc_text 없음"
    assert rec.stack_info is None, "stack_info 없음"
    text = record_text(rec)
    assert secret not in text, "예외 메시지가 기록에 나옴"
    assert "context-message" not in text, "문맥 예외의 메시지가 기록에 나옴"
    # 트레이스백은 레코드 메시지에 없다. 메시지 없는 스택은 줄의 `stack` 키로만 나간다(#80).
    assert "Traceback" not in msg


# ================================================================ log_failure


def test_log_failure_is_a_public_callable_in_app_api_common() -> None:
    assert callable(log_failure())


@pytest.mark.parametrize("name", list(DB_ERRORS))
def test_log_failure_logs_one_warning_line_for_a_db_error(name: str) -> None:
    exc, secret = make_exc(name)
    with spy_logs() as spy:
        returned: object = log_failure()("db_probe", exc)
    assert returned is None
    assert_single_line(spy.records, what="db_probe", exc=exc, level=WARNING, secret=secret)


@pytest.mark.parametrize("name", list(PROGRAMMING_ERRORS))
def test_log_failure_logs_one_error_line_for_any_other_exception(name: str) -> None:
    exc, secret = make_exc(name)
    with spy_logs() as spy:
        log_failure()("slip_probe", exc)
    assert_single_line(spy.records, what="slip_probe", exc=exc, level=ERROR, secret=secret)


def test_log_failure_treats_a_raw_asyncpg_error_as_error() -> None:
    exc, secret = make_exc("asyncpg_PostgresError")
    with spy_logs() as spy:
        log_failure()("driver_probe", exc)
    assert_single_line(spy.records, what="driver_probe", exc=exc, level=ERROR, secret=secret)


@pytest.mark.parametrize("name", ["RuntimeError", "OSError", "sa_OperationalError"])
def test_log_failure_adds_no_traceback_even_inside_an_except_block(name: str) -> None:
    exc, secret = make_exc(name)
    caught = raised(exc)
    with spy_logs() as spy:
        try:
            raise caught
        except BaseException as inside:
            assert sys.exc_info()[1] is inside
            log_failure()("in_except", inside)
    level = WARNING if name != "RuntimeError" else ERROR
    assert_single_line(spy.records, what="in_except", exc=exc, level=level, secret=secret)


def test_log_failure_leaves_out_sql_and_parameters_of_a_wrapped_db_error() -> None:
    from tests.acceptance.test_global_errors import PARAM_MARKER, SQL_MARKER

    exc, secret = make_exc("sa_OperationalError")
    with spy_logs() as spy:
        log_failure()("sql_probe", exc)
    assert_single_line(spy.records, what="sql_probe", exc=exc, level=WARNING, secret=secret)
    text = record_text(spy.records[0])
    for fragment in (SQL_MARKER, PARAM_MARKER, "[SQL", "[parameters", "SELECT"):
        assert fragment not in text, fragment


def test_log_failure_called_twice_logs_two_lines() -> None:
    with spy_logs() as spy:
        log_failure()("twice", RuntimeError(marker("a")))
        log_failure()("twice", OSError(marker("b")))
    assert [(r.name, r.levelno) for r in spy.records] == [(LOGGER, ERROR), (LOGGER, WARNING)]


class ExplodingStr(Exception):
    """`str()`·`repr()`가 터지는 예외. 메시지를 쓰지 않으면 문제가 없다."""

    def __str__(self) -> str:
        raise AssertionError("예외 메시지를 읽었다")

    def __repr__(self) -> str:
        raise AssertionError("예외 repr을 읽었다")


def test_log_failure_does_not_raise_and_never_reads_the_exception_message() -> None:
    with spy_logs() as spy:
        log_failure()("exploding", ExplodingStr())
    assert len(spy.records) == 1
    rec = spy.records[0]
    assert rec.levelno == ERROR
    assert "ExplodingStr" in rec.getMessage()


_WHAT = st.text(alphabet="abcdefghijklmnopqrstuvwxyz_", min_size=3, max_size=20)


@settings(max_examples=200, deadline=None)
@given(name=st.sampled_from(sorted(ALL_ERRORS)), extra=st.text(max_size=40), what=_WHAT)
def test_log_failure_level_is_warning_exactly_for_db_errors_and_message_is_only_what_and_type(
    name: str, extra: str, what: str
) -> None:
    from tests.acceptance.support_errors import is_db_error

    secret = marker("exc-message")
    exc = ALL_ERRORS[name](secret + extra)
    with spy_logs() as spy:
        log_failure()(what, exc)
    level = WARNING if is_db_error(exc) else ERROR
    assert_single_line(spy.records, what=what, exc=exc, level=level, secret=secret)


# ================================================================ naive clock → ERROR


class NaiveClock:
    def __init__(self) -> None:
        self.naive = False

    def __call__(self) -> datetime:
        if self.naive:
            return datetime(2031, 3, 14, 1, 2, 3)  # noqa: DTZ001 - 일부러 naive
        from tests.acceptance.support import AUTH_T0

        return AUTH_T0


@pytest.fixture
def naive_api(auth_db: Any) -> Iterator[tuple[AnswerApi, NaiveClock]]:
    clock = NaiveClock()
    sender = RecordingSender()
    with TestClient(create_auth_app(sms_sender=sender, clock=clock)) as client:
        yield AnswerApi(client, FakeClock(), sender), clock


NAIVE_CALLS = ["otp-request", "otp-verify", "auth-me", "auth-logout", "seasons-list", "nickname"]


@pytest.mark.parametrize("endpoint", NAIVE_CALLS)
def test_a_naive_clock_503_is_logged_once_under_app_as_error(
    naive_api: tuple[AnswerApi, NaiveClock], endpoint: str
) -> None:
    api, clock = naive_api
    phone = new_phone()
    code = api.issue(phone)
    token = api.login(new_phone())["token"]
    call: Callable[[], Any] = {
        "otp-request": lambda: api.request(new_phone()),
        "otp-verify": lambda: api.verify(phone, code),
        "auth-me": lambda: api.me(token),
        "auth-logout": lambda: api.logout(token),
        "seasons-list": lambda: api.list_seasons(token),
        "nickname": lambda: api.get_nickname(token),
    }[endpoint]
    clock.naive = True
    with spy_logs() as spy:
        r = call()
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    lines = spy.app_at_least_warning()
    shown = [(x.name, x.levelname, x.getMessage()) for x in lines]
    assert len(lines) == 1, shown
    assert lines[0].levelno == ERROR, shown
    assert lines[0].exc_info is None and lines[0].stack_info is None
    text = spy.text()
    for secret in (phone, code, token, "2031-03-14"):
        assert secret not in text, secret
    assert [x for x in spy.records if x.exc_info is not None] == []
    assert all("Traceback" not in x.getMessage() for x in spy.records)


# ================================================================ GET /health/db


UNREACHABLE = "postgresql+asyncpg://leakuser:leak-secret-pw@127.0.0.1:1/leakdbname"


def test_health_db_failure_is_503_and_logged_once_as_a_db_error_warning(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("DATABASE_URL", UNREACHABLE)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    with TestClient(app) as client, spy_logs() as spy:  # 시작한 뒤부터 모은다
        r = client.get("/health/db")
    assert r.status_code == 503
    assert r.json() == {"database": "unavailable"}
    lines = spy.app_at_least_warning()
    shown = [(x.name, x.levelname, x.getMessage()) for x in lines]
    assert len(lines) == 1, shown
    rec = lines[0]
    assert rec.levelno == WARNING, shown
    assert rec.exc_info is None and rec.stack_info is None
    text = record_text(rec)
    for secret in ("leakuser", "leak-secret-pw", "leakdbname", "127.0.0.1", "refused", "Errno"):
        assert secret not in text, secret
    tracebacks = [x for x in spy.records if x.exc_info]
    assert tracebacks == [], [(x.name, x.getMessage()) for x in tracebacks]


def test_health_db_success_logs_nothing_at_warning_or_above(migrated: str) -> None:
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    with TestClient(app) as client, spy_logs() as spy:  # 시작한 뒤부터 모은다
        r = client.get("/health/db")
    assert r.status_code == 200
    assert spy.app_at_least_warning() == []


# ================================================================ 규칙 밖: WARNING


STARTUP_FAILURES: dict[str, dict[str, str | None]] = {
    "broken-aead-keyset": {"PHONE_AEAD_KEYSET": "{not json"},
    "mac-keyset-in-aead-slot": {"PHONE_AEAD_KEYSET": new_mac_keyset()},
    "blank-mac-keyset": {"PHONE_MAC_KEYSET": "   "},
    "no-database-url": {"DATABASE_URL": None},
    "bad-database-url": {"DATABASE_URL": "not-a-database-url"},
}


@pytest.mark.parametrize("changes", list(STARTUP_FAILURES.values()), ids=list(STARTUP_FAILURES))
def test_startup_preparation_failures_are_logged_as_warning_not_error(
    migrated: str, monkeypatch: pytest.MonkeyPatch, changes: dict[str, str | None]
) -> None:
    for key, value in changes.items():
        if value is None:
            monkeypatch.delenv(key, raising=False)
        else:
            monkeypatch.setenv(key, value)
    app = create_auth_app(sms_sender=RecordingSender(), clock=FakeClock())
    with spy_logs() as spy, TestClient(app) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503
    lines = spy.app_at_least_warning()
    shown = [(x.name, x.levelname, x.getMessage()) for x in lines]
    assert lines, "준비 실패는 WARNING으로 남긴다"
    assert all(x.levelno == WARNING for x in lines), shown
    assert all(x.exc_info is None for x in lines), shown


def test_no_sms_sender_at_startup_is_a_warning_not_an_error(
    auth_db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SMS_SENDER", "solapi")
    with spy_logs() as spy, TestClient(create_auth_app(clock=FakeClock())) as client:
        r = client.post("/auth/otp/request", json={"phone": new_phone()})
    assert r.status_code == 503
    levels = [x.levelno for x in spy.app_at_least_warning()]
    assert ERROR not in levels and logging.CRITICAL not in levels, levels


def test_an_exhausted_invite_code_503_is_not_logged_as_error(auth_db: Any) -> None:
    factory = CodeFactory(["K7MQXP2R"] * 6)
    clock = FakeClock()
    sender = RecordingSender()
    app = create_auth_app(sms_sender=sender, clock=clock, invite_code_factory=factory)
    with TestClient(app) as client:
        api = AnswerApi(client, clock, sender)
        owner = api.person()
        api.new_season(owner)
        with spy_logs() as spy:
            r = api.create_season(
                owner.token,
                {
                    "title": "두 번째",
                    "questions": ["무엇이 좋았나요?"],
                    "reveal_at": "2031-04-20T00:00:00+00:00",
                },
            )
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    assert factory.calls == 6, "첫 시즌 1번 + 소진 5번"
    lines = spy.app_at_least_warning()
    shown = [(x.name, x.levelname, x.getMessage()) for x in lines]
    assert all(x.levelno == WARNING for x in lines), shown
    assert all(x.exc_info is None for x in lines), shown
