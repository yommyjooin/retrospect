"""계약: `docs/architecture/contracts/auth.md` "공통" — 번호 원문·인증번호·세션 토큰이 새지 않는다.

- 응답 본문·헤더, 모든 로거의 모든 레벨 로그(그리고 프로세스 stdout/stderr)에
  번호 원문(모든 입력 형식), 인증번호, 세션 토큰이 없다.
  단 세션 토큰은 그것을 발급하는 verify 성공 응답의 `token` 필드에만 있다.
- DB 어느 테이블의 어느 열에도 인증번호 원문, 세션 토큰 원문, 번호 원문이 없다.

번호·인증번호·토큰은 실행마다 새로 만들어진다(무작위 번호, 서버가 만든 무작위 값).
그래서 우연히 겹칠 일이 없다.
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import sys
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

import httpx
import pytest
from hypothesis import example, given
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    Auth,
    FakeClock,
    RecordingSender,
    dashed,
    dump_database,
    e164,
    intl,
    new_phone,
    phone_leak_forms,
    wrong_code,
)
from tests.acceptance.support_log_leaks import assert_no_int_codes, mask_random_log_values

SEC = timedelta(seconds=1)


class _ListHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.DEBUG)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


@contextmanager
def capture_every_logger() -> Iterator[_ListHandler]:
    """모든 로거를 DEBUG로 낮추고, 루트와 전파하지 않는(propagate=False) 로거에 수집기를 단다."""
    handler = _ListHandler()
    root = logging.getLogger()
    loggers = [
        lg for lg in logging.Logger.manager.loggerDict.values() if isinstance(lg, logging.Logger)
    ]
    saved = [(lg, lg.level) for lg in [root, *loggers]]
    attached = [root, *(lg for lg in loggers if not lg.propagate)]
    for lg, _ in saved:
        lg.setLevel(logging.DEBUG)
    for lg in attached:
        lg.addHandler(handler)
    try:
        yield handler
    finally:
        for lg in attached:
            lg.removeHandler(handler)
        for lg, level in saved:
            lg.setLevel(level)


# 로깅 모듈이 레코드마다 채우는 숫자 시각·식별 메타. 무작위 인증번호(6자리)가 이 숫자 안에
# 우연히 들어가 검사가 가끔 실패했다(#48). 이 표준 속성만 검색에서 뺀다. `extra=`는 표준
# 속성 이름을 쓸 수 없으므로(makeRecord가 KeyError) 추가 필드는 이 목록에 걸리지 않는다.
LOGGING_NUMERIC_METADATA = frozenset(
    {"created", "msecs", "relativeCreated", "thread", "process", "lineno"}
)


def record_text(record: logging.LogRecord) -> str:
    """레코드에서 검색할 텍스트: 포맷한 메시지(예외·스택 포함)와 숫자 시각·식별 메타를 뺀 모든 속성.

    `msg`, `args`, `exc_info`, `exc_text`, `stack_info`, `extra=`로 붙은 필드(문자열·숫자·중첩
    객체 모두)는 그대로 남는다. 계약이 정한 무작위 값(요청 id, 시각, `duration_ms`)만 가린다
    (`support_log_leaks.mask_random_log_values`, #80).
    """
    formatted = logging.Formatter("%(name)s %(levelname)s %(message)s").format(record)
    fields = {k: v for k, v in record.__dict__.items() if k not in LOGGING_NUMERIC_METADATA}
    return mask_random_log_values(formatted + "\n" + repr(fields))


@dataclass
class Flow:
    phones: list[str] = field(default_factory=list)
    tokens: list[str] = field(default_factory=list)


def run_flow(auth: Auth, clock: FakeClock) -> Flow:
    """성공·실패·제한·잠금·로그아웃을 모두 지나는 흐름."""
    flow = Flow()
    a, b = new_phone(), new_phone()
    flow.phones += [a, b]

    # 요청: 성공, 간격 429, 형식 오류
    code = auth.issue(dashed(a))
    assert auth.request(intl(a)).status_code == 429
    auth.post_raw("/auth/otp/request", b'{"phone": ')
    # 확인: 틀림, 형식 오류, 필드 없음, 성공, 재사용
    assert auth.verify(a, wrong_code(code)).status_code == 400
    assert auth.verify(e164(a), "12").status_code == 400
    assert auth.post_json("/auth/otp/verify", {"phone": dashed(a)}).status_code == 400
    ok = auth.verify(intl(a), code)
    assert ok.status_code == 200
    flow.tokens.append(ok.json()["token"])
    assert auth.verify(a, code).status_code == 400
    # 같은 번호 재로그인(기존 계정), 세션 조회, 로그아웃, 로그아웃 뒤 조회
    clock.advance(60 * SEC)
    again = auth.login(e164(a))
    flow.tokens.append(again["token"])
    assert auth.me(flow.tokens[0]).status_code == 200
    assert auth.logout(flow.tokens[0]).status_code == 204
    assert auth.me(flow.tokens[0]).status_code == 401
    assert auth.me(authorization=f"Basic {flow.tokens[1]}").status_code == 401
    # 다른 번호: 만료, 연속 실패 잠금, 잠금 중 요청·확인
    code_b = auth.issue(intl(b))
    clock.advance(180 * SEC)
    for _ in range(10):
        assert auth.verify(dashed(b), code_b).status_code == 400
    assert auth.verify(b, code_b).status_code == 429
    assert auth.request(e164(b)).status_code == 429
    # 세션 만료
    clock.advance(timedelta(days=31))
    assert auth.me(flow.tokens[1]).status_code == 401
    return flow


def secrets_of(flow: Flow, sender: RecordingSender) -> dict[str, str]:
    found: dict[str, str] = {}
    for phone in flow.phones:
        for form in phone_leak_forms(phone):
            found[form] = "번호 원문"
    for code in sender.codes():
        found[code] = "인증번호"
    for token in flow.tokens:
        found[token] = "세션 토큰"
    return found


def response_text(r: httpx.Response) -> str:
    headers = json.dumps(sorted(r.headers.multi_items()))
    body = r.text
    if r.status_code == 200 and r.request.url.path == "/auth/otp/verify":
        data = r.json()
        data.pop("token", None)  # 발급 응답의 token 필드만 예외
        body = json.dumps(data, ensure_ascii=False)
    # 응답 헤더의 `X-Request-Id`(무작위 16진수)는 가린다(#80, 6자리 인증번호와 우연히 겹친다).
    return mask_random_log_values(f"{r.status_code} {r.request.url.path}\n{headers}\n{body}")


def token_raw_bytes(token: str) -> list[bytes]:
    """토큰을 base64url이나 hex로 풀어 본 바이트(풀리면).

    DB bytea 열에 이 바이트가 그대로 있으면 원문 저장이다.
    """
    out: list[bytes] = []
    with suppress(binascii.Error, ValueError):
        out.append(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
    with suppress(ValueError):
        out.append(bytes.fromhex(token))
    return [b for b in out if len(b) >= 16]


def test_responses_contain_no_phone_number_code_or_token_except_the_issued_token_field(
    auth: Auth, clock: FakeClock, sender: RecordingSender
) -> None:
    flow = run_flow(auth, clock)
    assert len(auth.history) > 20
    forbidden = secrets_of(flow, sender)
    for r in auth.history:
        exposed = response_text(r)
        for secret, kind in forbidden.items():
            assert secret not in exposed, (
                f"{kind}가 응답에 나옴: {r.request.url.path} {r.status_code}"
            )


def test_logs_of_every_logger_and_level_contain_no_phone_number_code_or_token(
    auth: Auth,
    clock: FakeClock,
    sender: RecordingSender,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
) -> None:
    caplog.set_level(logging.DEBUG)
    with capture_every_logger() as spy:
        flow = run_flow(auth, clock)
    out, err = capfd.readouterr()
    # 표준 출력 줄의 요청 id·시각(무작위 숫자)은 가린다(#80). 다른 글은 그대로 검색한다.
    texts = [record_text(r) for r in [*caplog.records, *spy.records]]
    texts += [mask_random_log_values(out), mask_random_log_values(err)]
    joined = "\n".join(texts)
    forbidden = secrets_of(flow, sender)
    for secret, kind in forbidden.items():
        assert secret not in joined, f"{kind}가 로그/출력에 나옴"
    # 정수로 남긴 인증번호(앞자리 0이 사라진 `12345`)는 문자열 검색에 걸리지 않는다(#55).
    assert_no_int_codes([*caplog.records, *spy.records], sender.codes())


async def test_database_holds_no_raw_phone_number_code_or_token_in_any_table_or_column(
    auth: Auth, clock: FakeClock, sender: RecordingSender, auth_db: Any
) -> None:
    flow = run_flow(auth, clock)
    rows_text, raw_values = await dump_database(auth_db)
    assert rows_text, "흐름 뒤에 DB가 비어 있을 수 없다(계정이 생겼다)"
    forbidden = secrets_of(flow, sender)
    for secret, kind in forbidden.items():
        assert secret not in rows_text, f"{kind}가 DB 행에 저장됨"
        needle = secret.encode()
        assert not any(needle in v for v in raw_values), f"{kind}가 DB bytea 열에 저장됨"
    for token in flow.tokens:
        for raw in token_raw_bytes(token):
            assert not any(raw in v for v in raw_values), "세션 토큰 원문 바이트가 DB에 저장됨"
            assert raw.hex() not in rows_text, "세션 토큰 원문 바이트가 DB에 저장됨"


# --- 검사 도구 자체 확인: record_text가 새는 곳은 다 보고, 숫자 시각 메타의 우연만 무시한다 ---

_codes = st.integers(min_value=0, max_value=999_999).map(lambda n: f"{n:06d}")
# 정수로 로그에 남긴 인증번호는 앞자리 0이 사라지므로 0으로 시작하지 않는 번호로 확인한다.
_codes_without_leading_zero = st.integers(min_value=100_000, max_value=999_999).map(str)


def _make_record(
    msg: str,
    args: tuple[object, ...] = (),
    *,
    exc_info: Any = None,
    extra: dict[str, object] | None = None,
    stack_info: str | None = None,
) -> logging.LogRecord:
    return logging.getLogger("leak.selfcheck").makeRecord(
        "leak.selfcheck",
        logging.INFO,
        "selfcheck.py",
        1,
        msg,
        args,
        exc_info,
        func="selfcheck",
        extra=extra,
        sinfo=stack_info,
    )


def _exc_info_with(message: str) -> Any:
    try:
        raise RuntimeError(message)
    except RuntimeError:
        return sys.exc_info()


@given(code=_codes)
@example(code="000000")
def test_leak_check_sees_code_in_message(code: str) -> None:
    assert code in record_text(_make_record(f"sent {code}"))


@given(code=_codes)
def test_leak_check_sees_code_in_args(code: str) -> None:
    assert code in record_text(_make_record("sent %s", (code,)))
    # 포맷되지 않는 args(자리표시자 없음)도 레코드에 남아 있으면 본다.
    assert code in record_text(_make_record("sent", ({"code": code},)))


@given(code=_codes)
def test_leak_check_sees_code_in_extra_string_and_nested_field(code: str) -> None:
    assert code in record_text(_make_record("sent", extra={"x": code}))
    assert code in record_text(_make_record("sent", extra={"x": {"y": [f"c={code}"]}}))


@given(code=_codes_without_leading_zero)
def test_leak_check_sees_code_in_extra_integer_field(code: str) -> None:
    assert code in record_text(_make_record("sent", extra={"x": int(code)}))
    assert code in record_text(_make_record("sent", extra={"x": {"y": (int(code),)}}))
    assert code in record_text(_make_record("sent", extra={"x": float(code)}))


@given(code=_codes)
def test_leak_check_sees_code_in_exception_message_and_stack_info(code: str) -> None:
    assert code in record_text(_make_record("failed", exc_info=_exc_info_with(f"bad {code}")))
    assert code in record_text(_make_record("failed", stack_info=f"Stack (most recent): {code}"))
    # 이미 포맷된 예외 텍스트만 붙은 레코드도 본다.
    record = _make_record("failed")
    record.exc_text = f"RuntimeError: bad {code}"
    assert code in record_text(record)


@given(code=_codes)
@example(code="000000")
def test_leak_check_ignores_code_digits_only_inside_numeric_time_and_id_metadata(
    code: str,
) -> None:
    record = _make_record("sent")
    record.created = float(f"1{code}{code}.{code}")
    record.msecs = float(f"{code}.0")
    record.relativeCreated = float(f"{code}{code}.{code}")
    record.thread = int(f"1{code}{code}")
    record.process = int(f"1{code}")
    record.lineno = int(f"1{code}")
    assert code not in record_text(record)
