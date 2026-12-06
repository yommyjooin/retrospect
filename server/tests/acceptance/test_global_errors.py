"""계약(#47): 전역 오류 처리와 예외 로그.

`docs/architecture/server-foundation.md`:
- 전역 오류 처리: 어느 엔드포인트든 처리 중 잡히지 않은 예외가 나오면
  `503 {"error": "unavailable"}`.
  `500`이나 평문 본문이 나가지 않는다. 응답 본문·헤더에 예외 메시지가 없다.
- 예외 로그: 예외 때문에 `503`이 되는 모든 경우(엔드포인트가 스스로 잡는 트랜잭션 실패 포함)에
  `app` 로거 아래로 기록 한 줄. 메시지에는 예외 종류 이름만, 예외 메시지·트레이스백(`exc_info`)·SQL·
  파라미터가 없다. DB 오류(`SQLAlchemyError` 또는 `OSError` 인스턴스) → `WARNING`, 그 밖 → `ERROR`.
  문자 발송 실패(`SmsSender.send`가 올린 예외)는 종류와 상관없이 `WARNING`.

예외를 일으키는 방법(구현을 몰라도 되는 공개 입력만):
- 테스트 전용 라우트(`app.add_api_route`, FastAPI 공개 API): 엔드포인트 코드를 거치지 않는 예외.
- `create_app(clock=...)`: 불릴 때 예외를 올리는 시계 → 엔드포인트 처리 중 예외.
- `create_app(invite_code_factory=...)`: `POST /seasons` 처리 중 예외.
- `create_app(sms_sender=...)`: 문자 발송 실패.
- DB 상태: 테이블 이름을 잠시 바꿔 요청 중 DB 오류(엔드포인트가 스스로 잡는 트랜잭션 실패).

"기록 한 줄"은 그 요청 동안 `app` 아래 `WARNING` 이상 기록이 정확히 하나라는 뜻으로 확인한다.
예외 메시지는 어느 로거에도 없고, 트레이스백(`exc_info`가 있는 기록)도 어느 로거에도 없다.
예외는 앱 밖(ASGI 서버)으로 다시 올라가지 않는다(605eeba): 기본 `TestClient`
(`raise_server_exceptions=True`)로도 예외가 클라이언트까지 오지 않고 503 JSON이다.
등급·모양 테스트는 실패가 503 확인으로 드러나도록 `raise_server_exceptions=False`로 띄우고,
다시 올리지 않는지는 아래 "앱 밖으로 올라가지 않는다" 테스트가 따로 본다.
"""

from __future__ import annotations

import logging
import socket
from collections.abc import Callable, Iterator
from contextlib import ExitStack
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import asyncpg  # type: ignore[import-untyped]
import pytest
import sqlalchemy.exc as sa_exc
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    RecordingSender,
    create_auth_app,
    e164,
    extract_code,
    new_phone,
    phone_leak_forms,
    tables_renamed,
)
from tests.acceptance.support_answers import Person
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_errors import (
    BOOM_PATH,
    BoomSwitch,
    RaisingClock,
    assert_one_app_line,
    assert_unavailable_without,
    attach_boom_route,
    is_db_error,
    marker,
    spy_logs,
)

SEC = timedelta(seconds=1)
WARNING = logging.WARNING
ERROR = logging.ERROR


# ---------------------------------------------------------------- 예외 목록


class SlipError(Exception):
    """프로그래밍 오류 흉내(테스트가 만든 종류)."""


class NetHiccup(ConnectionResetError):
    """`OSError` 하위 클래스(테스트가 만든 종류)."""


class StoreTrouble(sa_exc.SQLAlchemyError):
    """`SQLAlchemyError` 하위 클래스(테스트가 만든 종류)."""


class NotQuiteRuntime(RuntimeError):
    """`RuntimeError` 하위 클래스: DB 오류가 아니다."""


SQL_MARKER = "sqlmarker_col"
PARAM_MARKER = "param-marker-value"


def _operational(msg: str) -> BaseException:
    return sa_exc.OperationalError(
        f"SELECT {SQL_MARKER} FROM t WHERE a = %s",  # noqa: S608 - 실행하지 않는 표식 문자열
        {"p": PARAM_MARKER},
        Exception(msg),
    )


def _integrity(msg: str) -> BaseException:
    return sa_exc.IntegrityError(
        f"INSERT INTO t ({SQL_MARKER}) VALUES (%s)",  # noqa: S608 - 실행하지 않는 표식 문자열
        (PARAM_MARKER,),
        Exception(msg),
    )


# 이름 -> (메시지로 예외를 만드는 함수). 이름은 parametrize id(ASCII).
DB_ERRORS: dict[str, Callable[[str], BaseException]] = {
    "OSError": OSError,
    "TimeoutError": TimeoutError,
    "ConnectionError": ConnectionError,
    "ConnectionRefusedError": ConnectionRefusedError,
    "BrokenPipeError": BrokenPipeError,
    "FileNotFoundError": FileNotFoundError,
    "socket_gaierror": socket.gaierror,
    "custom_OSError_subclass": NetHiccup,
    "SQLAlchemyError": sa_exc.SQLAlchemyError,
    "sa_TimeoutError": sa_exc.TimeoutError,
    "sa_NoResultFound": sa_exc.NoResultFound,
    "sa_InvalidRequestError": sa_exc.InvalidRequestError,
    "sa_OperationalError": _operational,
    "sa_IntegrityError": _integrity,
    "custom_SQLAlchemyError_subclass": StoreTrouble,
}

PROGRAMMING_ERRORS: dict[str, Callable[[str], BaseException]] = {
    "Exception": Exception,
    "RuntimeError": RuntimeError,
    "ValueError": ValueError,
    "KeyError": KeyError,
    "TypeError": TypeError,
    "AttributeError": AttributeError,
    "IndexError": IndexError,
    "ZeroDivisionError": ZeroDivisionError,
    "AssertionError": AssertionError,
    "NotImplementedError": NotImplementedError,
    "UnicodeError": UnicodeError,
    "custom_Exception_subclass": SlipError,
    "custom_RuntimeError_subclass": NotQuiteRuntime,
    # 계약의 DB 오류 = "SQLAlchemyError 또는 OSError의 인스턴스". asyncpg 원래 예외는 둘 다 아니다.
    "asyncpg_PostgresError": asyncpg.exceptions.PostgresError,
}

ALL_ERRORS = {**DB_ERRORS, **PROGRAMMING_ERRORS}


def make_exc(name: str) -> tuple[BaseException, str]:
    secret = marker("exc-message")
    exc = ALL_ERRORS[name](secret)
    return exc, secret


def forbidden_for(secret: str) -> list[str]:
    """응답 본문·헤더와 모든 로그 기록에 없어야 하는 것.

    "Traceback"은 응답에서만 본다(`assert_unavailable_without`에 따로 넣는다). 로그 기록에는
    메시지 없는 스택이 `stack` 줄 값으로 실릴 수 있고(#80 events-and-logs.md "서버 오류 로그"),
    트레이스백 객체(`exc_info`)가 없는지는 `assert_one_app_line`이 본다.
    """
    return [secret, SQL_MARKER, PARAM_MARKER, "[SQL", "[parameters"]


def response_forbidden_for(secret: str) -> list[str]:
    return [*forbidden_for(secret), "Traceback"]


def level_for(exc: BaseException) -> int:
    return WARNING if is_db_error(exc) else ERROR


def test_the_exception_lists_are_classified_as_the_contract_says() -> None:
    # 테스트 자체 확인: 목록 이름과 계약의 분류가 맞는다.
    for name in DB_ERRORS:
        assert is_db_error(make_exc(name)[0]), name
    for name in PROGRAMMING_ERRORS:
        assert not is_db_error(make_exc(name)[0]), name


# ---------------------------------------------------------------- 앱


@dataclass
class ErrApp:
    api: DeleteApi
    clock: RaisingClock
    switch: BoomSwitch
    sender: RecordingSender


@pytest.fixture
def err_factory(auth_db: Any) -> Iterator[Callable[..., ErrApp]]:
    """예외를 일으킬 수 있는 앱(시계·초대 코드 생성기·발송기 주입, 테스트 전용 라우트)."""
    with ExitStack() as stack:

        def make(
            *,
            sms_sender: RecordingSender | None = None,
            invite_code_factory: Any = None,
            raise_server_exceptions: bool = False,
        ) -> ErrApp:
            clock = RaisingClock()
            sender = sms_sender if sms_sender is not None else RecordingSender()
            kwargs: dict[str, Any] = {"sms_sender": sender, "clock": clock}
            if invite_code_factory is not None:
                kwargs["invite_code_factory"] = invite_code_factory
            app = create_auth_app(**kwargs)
            switch = BoomSwitch()
            attach_boom_route(app, switch)
            client = stack.enter_context(
                TestClient(app, raise_server_exceptions=raise_server_exceptions)
            )
            return ErrApp(DeleteApi(client, clock, sender), clock, switch, sender)

        yield make


@pytest.fixture
def err(err_factory: Callable[..., ErrApp]) -> ErrApp:
    return err_factory()


def boom(err: ErrApp, exc: BaseException) -> Any:
    err.switch.exc = exc
    try:
        return err.api.client.get(BOOM_PATH)
    finally:
        err.switch.exc = None


# ================================================================ 잡히지 않은 예외 → 503


def test_the_test_route_answers_normally_when_it_does_not_raise(err: ErrApp) -> None:
    r = err.api.client.get(BOOM_PATH)
    assert r.status_code == 200, r.text
    assert r.json() == {"boom": "off"}


@pytest.mark.parametrize("name", list(ALL_ERRORS))
def test_an_uncaught_exception_is_503_unavailable_json_not_500_or_plain_text(
    err: ErrApp, name: str
) -> None:
    exc, secret = make_exc(name)
    r = boom(err, exc)
    assert r.status_code != 500
    assert_unavailable_without(r, response_forbidden_for(secret))
    assert type(exc).__name__ not in r.text


def test_the_app_keeps_serving_after_an_uncaught_exception(err: ErrApp) -> None:
    for _ in range(3):
        assert boom(err, RuntimeError(marker("x"))).status_code == 503
    assert err.api.client.get(BOOM_PATH).status_code == 200
    assert err.api.client.get("/health").json() == {"status": "ok"}


# ================================================================ 예외 로그: 등급과 모양


@pytest.mark.parametrize("name", list(DB_ERRORS))
def test_an_uncaught_db_error_is_logged_once_under_app_as_warning_with_only_its_type_name(
    err: ErrApp, capfd: pytest.CaptureFixture[str], name: str
) -> None:
    exc, secret = make_exc(name)
    capfd.readouterr()
    with spy_logs() as spy:
        assert boom(err, exc).status_code == 503
    assert_one_app_line(
        spy, level=WARNING, type_names={type(exc).__name__}, forbidden=forbidden_for(secret)
    )
    out, errout = capfd.readouterr()
    assert secret not in out + errout


@pytest.mark.parametrize("name", list(PROGRAMMING_ERRORS))
def test_an_uncaught_programming_error_is_logged_once_under_app_as_error_with_only_its_type_name(
    err: ErrApp, capfd: pytest.CaptureFixture[str], name: str
) -> None:
    exc, secret = make_exc(name)
    capfd.readouterr()
    with spy_logs() as spy:
        assert boom(err, exc).status_code == 503
    assert_one_app_line(
        spy, level=ERROR, type_names={type(exc).__name__}, forbidden=forbidden_for(secret)
    )
    out, errout = capfd.readouterr()
    assert secret not in out + errout


@settings(
    max_examples=150,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(name=st.sampled_from(sorted(ALL_ERRORS)), extra=st.text(max_size=40))
def test_an_uncaught_exception_is_503_and_logged_as_warning_exactly_when_it_is_a_db_error(
    err: ErrApp, name: str, extra: str
) -> None:
    secret = marker("exc-message")
    exc = ALL_ERRORS[name](secret + extra)
    with spy_logs() as spy:
        r = boom(err, exc)
    assert_unavailable_without(r, [secret])
    assert_one_app_line(
        spy, level=level_for(exc), type_names={type(exc).__name__}, forbidden=[secret]
    )


# ================================================================ 엔드포인트 처리 중 예외 (시계)


CLOCK_ERRORS = ["RuntimeError", "custom_Exception_subclass", "ConnectionError", "sa_TimeoutError"]


def _clock_call(err: ErrApp, endpoint: str) -> Any:
    """시계를 망가뜨리기 전에 준비하고, 망가뜨린 뒤 부를 요청을 돌려준다."""
    api = err.api
    if endpoint == "otp-request":
        phone = new_phone()
        return lambda: api.request(phone)
    if endpoint == "otp-verify":
        phone = new_phone()
        code = api.issue(phone)
        return lambda: api.verify(phone, code)
    p = api.person()
    if endpoint == "auth-me":
        return lambda: api.me(p.token)
    if endpoint == "auth-logout":
        return lambda: api.logout(p.token)
    if endpoint == "seasons-list":
        return lambda: api.list_seasons(p.token)
    if endpoint == "delete-preview":
        return lambda: api.preview(p.token)
    raise AssertionError(endpoint)


@pytest.mark.parametrize("name", CLOCK_ERRORS)
@pytest.mark.parametrize(
    "endpoint",
    ["otp-request", "otp-verify", "auth-me", "auth-logout", "seasons-list", "delete-preview"],
)
def test_an_exception_from_the_clock_inside_an_endpoint_is_503_and_logged_by_its_type(
    err: ErrApp, endpoint: str, name: str
) -> None:
    call = _clock_call(err, endpoint)
    exc, secret = make_exc(name)
    err.clock.exc = exc
    try:
        with spy_logs() as spy:
            r = call()
    finally:
        err.clock.exc = None
    assert_unavailable_without(r, response_forbidden_for(secret))
    assert_one_app_line(
        spy, level=level_for(exc), type_names={type(exc).__name__}, forbidden=forbidden_for(secret)
    )


# ======================================================== 엔드포인트 처리 중 예외 (초대 코드)


class RaisingCodeFactory:
    def __init__(self, exc: BaseException) -> None:
        self.exc = exc
        self.calls = 0

    def __call__(self) -> str:
        self.calls += 1
        raise self.exc


@pytest.mark.parametrize("name", ["ValueError", "custom_Exception_subclass", "OSError"])
def test_an_exception_from_the_invite_code_factory_is_503_and_logged_by_its_type(
    err_factory: Callable[..., ErrApp], name: str
) -> None:
    exc, secret = make_exc(name)
    factory = RaisingCodeFactory(exc)
    err = err_factory(invite_code_factory=factory)
    owner = err.api.person()
    body = {
        "title": "예외 시즌",
        "questions": ["오늘 고마웠던 것은?"],
        "reveal_at": (err.clock() + timedelta(days=3)).isoformat(),
    }
    with spy_logs() as spy:
        r = err.api.create_season(owner.token, body)
    assert factory.calls >= 1, "검사를 통과한 요청에서 생성기를 부른다"
    assert_unavailable_without(r, response_forbidden_for(secret))
    assert_one_app_line(
        spy, level=level_for(exc), type_names={type(exc).__name__}, forbidden=forbidden_for(secret)
    )


# ================================================================ 문자 발송 실패 → 언제나 WARNING


class FailingSender(RecordingSender):
    """`exc`가 있으면 받은 것을 기록한 뒤 그 예외를 올린다."""

    def __init__(self) -> None:
        super().__init__()
        self.exc: BaseException | None = None

    async def send(self, to_e164: str, text: str) -> None:
        await super().send(to_e164, text)
        if self.exc is not None:
            raise self.exc


SMS_ERRORS = [
    "RuntimeError",
    "ValueError",
    "KeyError",
    "custom_Exception_subclass",
    "asyncpg_PostgresError",
    "ConnectionError",
    "TimeoutError",
    "SQLAlchemyError",
]


@pytest.mark.parametrize("name", SMS_ERRORS)
@pytest.mark.parametrize("endpoint", ["otp-request", "delete-otp"])
def test_a_failed_sms_send_is_503_and_logged_once_as_warning_whatever_the_exception(
    err_factory: Callable[..., ErrApp], endpoint: str, name: str
) -> None:
    sender = FailingSender()
    err = err_factory(sms_sender=sender)
    exc, secret = make_exc(name)
    call: Callable[[], Any]
    if endpoint == "otp-request":
        phone = new_phone()
        call = lambda: err.api.request(phone)  # noqa: E731
    else:
        p = err.api.person()
        phone = p.phone
        err.clock.advance(60 * SEC)
        call = lambda: err.api.delete_otp(p.token)  # noqa: E731
    sent_before = len(sender.sent)
    sender.exc = exc
    with spy_logs() as spy:
        r = call()
    sender.exc = None
    assert len(sender.sent) == sent_before + 1, "발송은 한 번 시도된다"
    text = sender.sent[-1][1]
    forbidden = [*forbidden_for(secret), text, *phone_leak_forms(phone)]
    assert_unavailable_without(r, [*forbidden, "Traceback"])
    assert_one_app_line(
        spy,
        level=WARNING,
        type_names={type(exc).__name__},
        forbidden=forbidden,
        codes=[extract_code(text)],
    )


# ================================================================ 엔드포인트가 스스로 잡는 DB 오류


def _db_error_type_names() -> set[str]:
    """요청 중 DB 오류의 종류 이름 후보: SQLAlchemy 예외와 asyncpg 예외의 클래스 이름 전부."""
    names = {
        n for n, obj in vars(sa_exc).items() if isinstance(obj, type) and issubclass(obj, Exception)
    }
    names |= {
        n
        for n, obj in vars(asyncpg.exceptions).items()
        if isinstance(obj, type) and issubclass(obj, Exception)
    }
    names |= {"OSError", "ConnectionError", "TimeoutError"}
    names.discard("Exception")
    return names


DB_ENDPOINTS = [
    "otp-request",
    "otp-verify",
    "auth-me",
    "auth-logout",
    "seasons-create",
    "seasons-list",
    "invite",
    "summary",
    "nickname-put",
    "answer-post",
    "delete-preview",
    "delete-otp",
    "delete-confirm",
]


def _db_calls(api: DeleteApi) -> tuple[dict[str, Callable[[], Any]], list[str], list[str]]:
    """테이블을 바꾸기 전에 상태를 만든다.

    돌려주는 것: 엔드포인트별 요청, 어디에도 새면 안 되는 값(번호·인증번호·토큰),
    `app` 로그에 나오면 안 되는 SQL 파라미터 값(번호 조회 해시).
    """
    owner = api.person("주인")
    guest = api.person("손님")
    season = api.new_season(owner, ["오늘 고마웠던 것은?"])
    code = season["invite_code"]
    qid = season["questions"][0]["id"]
    phone = new_phone()
    otp = api.issue(phone)
    leaver: Person = api.person()
    delete_code = api.delete_code(leaver)
    api.clock.advance(61 * SEC)
    calls: dict[str, Callable[[], Any]] = {
        "otp-request": lambda: api.request(phone),
        "otp-verify": lambda: api.verify(phone, otp),
        "auth-me": lambda: api.me(owner.token),
        "auth-logout": lambda: api.logout(owner.token),
        "seasons-create": lambda: api.create_season(
            owner.token,
            {
                "title": "새 시즌",
                "questions": ["무엇이 좋았나요?"],
                "reveal_at": (api.clock() + timedelta(days=3)).isoformat(),
            },
        ),
        "seasons-list": lambda: api.list_seasons(owner.token),
        "invite": lambda: api.invite(code),
        "summary": lambda: api.summary(guest.token, code),
        "nickname-put": lambda: api.put_nickname(guest.token, {"nickname": "새손님"}),
        "answer-post": lambda: api.post_answer(
            guest.token, code, {"question_id": qid, "body": "따뜻한 저녁"}
        ),
        "delete-preview": lambda: api.preview(leaver.token),
        "delete-otp": lambda: api.delete_otp(leaver.token),
        "delete-confirm": lambda: api.delete_account(leaver.token, {"code": delete_code}),
    }
    from app.config import Settings
    from app.security.keys import load_phone_crypto

    crypto = load_phone_crypto(Settings())
    secrets: list[str] = [otp, delete_code, owner.token, guest.token, leaver.token]
    hashes: list[str] = []
    for p in (owner.phone, guest.phone, phone, leaver.phone):
        secrets += phone_leak_forms(p)
        hashes.append(crypto.hash(e164(p)))
    return calls, secrets, hashes


SQL_WORDS = ["SELECT ", "INSERT ", "UPDATE ", "DELETE FROM", "[SQL", "[parameters", "__off"]
PG_WORDS = ["does not exist", "relation "]


@pytest.mark.parametrize("endpoint", DB_ENDPOINTS)
async def test_a_database_error_inside_an_endpoint_is_logged_once_as_warning_without_sql_or_params(
    err: ErrApp, auth_db: Any, endpoint: str
) -> None:
    calls, secrets, hashes = _db_calls(err.api)
    async with tables_renamed(auth_db):
        with spy_logs() as spy:
            r = calls[endpoint]()
    app_only = [*hashes, *SQL_WORDS, *PG_WORDS]
    assert_unavailable_without(r, [*secrets, *app_only, "Traceback"])
    assert_one_app_line(
        spy,
        level=WARNING,
        type_names=_db_error_type_names(),
        forbidden=list(secrets),
        app_only=app_only,
    )


# ================================================================ 앱 밖으로 올라가지 않는다


@pytest.fixture
def strict(err_factory: Callable[..., ErrApp]) -> ErrApp:
    """기본 `TestClient`(`raise_server_exceptions=True`): 앱 밖으로 올라간 예외는 여기서 터진다."""
    return err_factory(raise_server_exceptions=True)


@pytest.mark.parametrize(
    "name",
    [
        "RuntimeError",
        "KeyError",
        "custom_Exception_subclass",
        "asyncpg_PostgresError",
        "OSError",
        "sa_OperationalError",
        "custom_SQLAlchemyError_subclass",
    ],
)
def test_an_uncaught_exception_does_not_escape_the_app_even_with_raise_server_exceptions(
    strict: ErrApp, name: str
) -> None:
    exc, secret = make_exc(name)
    with spy_logs() as spy:
        r = boom(strict, exc)  # 앱 밖으로 다시 올리면 여기서 그 예외가 터진다
    assert_unavailable_without(r, response_forbidden_for(secret))
    tracebacks = [rec for rec in spy.records if rec.exc_info]
    assert tracebacks == [], [(rec.name, rec.getMessage()) for rec in tracebacks]
    assert_one_app_line(
        spy, level=level_for(exc), type_names={type(exc).__name__}, forbidden=forbidden_for(secret)
    )


@pytest.mark.parametrize("name", ["RuntimeError", "ConnectionError"])
@pytest.mark.parametrize("endpoint", ["otp-request", "auth-me", "seasons-list", "delete-preview"])
def test_an_exception_inside_an_endpoint_does_not_escape_the_app_even_with_raise_server_exceptions(
    strict: ErrApp, endpoint: str, name: str
) -> None:
    call = _clock_call(strict, endpoint)
    exc, secret = make_exc(name)
    strict.clock.exc = exc
    try:
        with spy_logs() as spy:
            r = call()
    finally:
        strict.clock.exc = None
    assert_unavailable_without(r, response_forbidden_for(secret))
    tracebacks = [rec for rec in spy.records if rec.exc_info]
    assert tracebacks == [], [(rec.name, rec.getMessage()) for rec in tracebacks]


def test_the_app_keeps_serving_after_exceptions_with_raise_server_exceptions(
    strict: ErrApp,
) -> None:
    for name in ("RuntimeError", "OSError", "SQLAlchemyError"):
        assert boom(strict, make_exc(name)[0]).status_code == 503
    assert strict.api.client.get(BOOM_PATH).json() == {"boom": "off"}
    assert strict.api.client.get("/health").json() == {"status": "ok"}
