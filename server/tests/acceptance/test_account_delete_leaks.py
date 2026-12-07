"""계약: `docs/architecture/contracts/accounts-delete.md` "공통".

"이 계약의 엔드포인트를 처리하는 동안의 응답 본문·헤더·로그(모든 로거, 모든 레벨)에 번호 원문,
인증번호, 세션 토큰, 답 본문이 나오지 않는다. 번호는 `mask_phone` 결과만. (다른 계약의 엔드포인트
로그는 그 계약을 따른다.)" (6ffd912) 그래서 로그는 `/me/delete*` 흐름 동안만 잡는다(준비 단계의 답
작성 로그는 answers 계약을 따른다). 문자 발송 실패는 auth 계약과 같은 규칙(응답·로그에
문자 본문·예외 메시지 없음).

`test_auth_leaks.py`와 같은 방식: 성공·실패·제한·잠금·발송 실패·삭제 뒤 요청을 모두 지나는 흐름을
돌리고, 그동안 받은 응답과 남은 로그·표준 출력을 훑는다.
"""

from __future__ import annotations

import json
import logging
import secrets
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager, nullcontext
from dataclasses import dataclass, field
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import FakeClock, RecordingSender, phone_leak_forms, wrong_code
from tests.acceptance.support_answers import AFTER, Person
from tests.acceptance.support_delete import SEC, DeleteApi, DeleteAppFactory
from tests.acceptance.support_log_leaks import assert_no_int_codes, mask_random_log_values
from tests.acceptance.test_auth_leaks import capture_every_logger, record_text
from tests.acceptance.test_auth_sms_failure import FlakySender


@dataclass
class Flow:
    phones: list[str] = field(default_factory=list)
    tokens: list[str] = field(default_factory=list)
    bodies: list[str] = field(default_factory=list)
    codes: list[str] = field(default_factory=list)
    marker: str = ""
    responses: list[httpx.Response] = field(default_factory=list)


def run_flow(
    factory: DeleteAppFactory,
    clock: FakeClock,
    sender: RecordingSender,
    phase: Callable[[], AbstractContextManager[Any]] = nullcontext,
) -> Flow:
    """준비(로그인, 시즌, 답)를 한 뒤 `phase()` 안에서 삭제 흐름을 돌린다."""
    flow = Flow()
    api = factory()
    flaky = FlakySender()
    flaky.fail = True
    flaky_api = factory(sms_sender=flaky)
    flow.marker = flaky.marker

    me = api.person(f"새는지{secrets.token_hex(3)}")
    other = api.person(f"남{secrets.token_hex(3)}")
    flow.phones += [me.phone, other.phone]
    flow.tokens += [me.token, other.token]
    mine = api.new_season(me, ["앞", {"text": "뒤", "answer_phase": AFTER}], title="새는 시즌")
    theirs = api.new_season(other, ["남의 앞"], title="남의 시즌")
    for p, s, i in ((me, mine, 0), (other, mine, 0), (me, theirs, 0), (other, theirs, 0)):
        body = f"LEAK-BODY-{secrets.token_hex(8)}"
        flow.bodies.append(body)
        api.answer(p, s["invite_code"], s["questions"][i]["id"], body)

    with phase():
        _delete_phase(api, flaky_api, flaky, flow, clock, me, other)
    flow.codes += sender.codes()
    return flow


def _delete_phase(
    api: DeleteApi,
    flaky_api: DeleteApi,
    flaky: FlakySender,
    flow: Flow,
    clock: FakeClock,
    me: Person,
    other: Person,
) -> None:
    start = len(api.history)
    # 미리 보기, 인증 없음
    assert api.preview(me.token).status_code == 200
    assert api.preview(None).status_code == 401
    # 삭제용 인증번호: 성공, 간격 429, 본문 있음
    clock.advance(60 * SEC)
    assert api.delete_otp(me.token).status_code == 202
    assert api.delete_otp(me.token, content=b'{"phone": "x"}').status_code == 429
    # 문자 발송 실패(503)
    clock.advance(60 * SEC)
    r = flaky_api.delete_otp(me.token)
    assert r.status_code == 503
    flow.responses.append(r)
    flow.codes += flaky.codes()
    # 삭제 실패들: 틀림, 형식, 깨진 본문, 로그인용 인증번호
    code = flow.codes[-1]
    assert api.delete_account(me.token, {"code": wrong_code(code)}).status_code == 400
    assert api.delete_account(me.token, {"code": "12"}).status_code == 400
    assert api.delete_raw(me.token, b"{").status_code == 400
    assert api.verify(me.phone, code).status_code == 400  # 삭제용 인증번호로 로그인 시도
    # 다른 계정: 잠금까지
    clock.advance(60 * SEC)
    other_code = api.delete_code(other, wait=False)
    for k in range(1, 11):
        api.delete_account(other.token, {"code": wrong_code(other_code, k)})
    assert api.delete_account(other.token, {"code": other_code}).status_code == 429
    assert api.delete_otp(other.token).status_code == 429
    # 성공
    clock.advance(30 * SEC)
    assert api.delete_account(me.token, {"code": code}).status_code == 204
    # 삭제 뒤
    assert api.preview(me.token).status_code == 401
    assert api.delete_account(me.token, {"code": code}).status_code == 401
    assert api.delete_otp(me.token).status_code == 401
    flow.responses += api.history[start:]
    flow.responses += flaky_api.history


def secrets_of(flow: Flow) -> dict[str, str]:
    found: dict[str, str] = {}
    for phone in flow.phones:
        for form in phone_leak_forms(phone):
            found[form] = "번호 원문"
    for code in flow.codes:
        found[code] = "인증번호"
    for token in flow.tokens:
        found[token] = "세션 토큰"
    for body in flow.bodies:
        found[body] = "답 본문"
    found[flow.marker] = "문자 발송 예외 메시지"
    return found


def response_text(r: httpx.Response) -> str:
    headers = json.dumps(sorted(r.headers.multi_items()))
    # 응답 헤더의 `X-Request-Id`(무작위 16진수)는 가린다(#80, 6자리 인증번호와 우연히 겹친다).
    return mask_random_log_values(f"{r.status_code} {r.request.url.path}\n{headers}\n{r.text}")


def test_delete_responses_contain_no_phone_number_code_token_or_answer_body(
    delete_app_factory: DeleteAppFactory, clock: FakeClock, sender: RecordingSender
) -> None:
    flow = run_flow(delete_app_factory, clock, sender)
    assert len(flow.responses) > 15
    forbidden = secrets_of(flow)
    for r in flow.responses:
        exposed = response_text(r)
        for secret, kind in forbidden.items():
            assert secret not in exposed, (
                f"{kind}가 응답에 나옴: {r.request.url.path} {r.status_code}"
            )


def test_delete_flow_logs_of_every_logger_and_level_contain_none_of_them(
    delete_app_factory: DeleteAppFactory,
    clock: FakeClock,
    sender: RecordingSender,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
) -> None:
    caplog.set_level(logging.DEBUG)
    capfd.readouterr()  # 준비 단계 출력은 버린다

    @contextmanager
    def phase() -> Iterator[None]:
        caplog.clear()
        capfd.readouterr()
        with capture_every_logger() as spy:
            yield
        records.extend(spy.records)
        records.extend(caplog.records)
        outputs.extend(capfd.readouterr())

    records: list[logging.LogRecord] = []
    outputs: list[str] = []
    flow = run_flow(delete_app_factory, clock, sender, phase)
    assert records, "삭제 단계의 로그를 잡았어야 한다(DEBUG)"
    # 표준 출력 줄의 요청 id·시각(무작위 숫자)은 가린다(#80, 6자리 인증번호와 우연히 겹친다).
    texts = [record_text(r) for r in records] + [mask_random_log_values(o) for o in outputs]
    joined = "\n".join(texts)
    for secret, kind in secrets_of(flow).items():
        assert secret not in joined, f"{kind}가 로그/출력에 나옴"
    # 정수로 남긴 인증번호(앞자리 0이 사라진 `12345`)는 문자열 검색에 걸리지 않는다(#55).
    assert_no_int_codes(records, flow.codes)
