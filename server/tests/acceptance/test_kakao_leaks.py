"""계약: `docs/architecture/contracts/auth.md` "공통" 카카오 값(#30),
`contracts/accounts-delete.md` "공통"(카카오 값), `contracts/events-and-logs.md` "넣지 않는 값" 8,
`login_succeeded`의 `method`, `account_deleted`(`POST /me/delete/kakao` `204`).

카카오 값 = 인가 코드, state, 카카오 토큰, 회원번호(10진수), `kakao_hash` 값, `KAKAO_CLIENT_SECRET`.
- 로그(모든 로거, 모든 레벨)에 없다(`KAKAO_REST_API_KEY`도).
- 응답 본문·헤더에 없다. 예외: `start` 응답의 `authorize_url` 안 state와 그 응답의 state 쿠키
  `Set-Cookie`, 카카오 엔드포인트의 state 쿠키 지우기.
- DB 어느 열에도 없다. 예외는 `users.kakao_hash` 하나.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import dump_database
from tests.acceptance.support_errors import LogSpy, spy_logs
from tests.acceptance.support_kakao import (
    KakaoAppFactory,
    KakaoWeb,
    Started,
    expected_kakao_hash,
    kakao_module,
    new_kakao_id,
    session_value,
)
from tests.acceptance.support_lines import (
    EVENT_BASE_KEYS,
    LineCapture,
    assert_no_events,
    assert_one_event,
    capture_lines,
)
from tests.acceptance.test_auth_leaks import record_text


@dataclass
class Seen:
    """흐름에서 쓴 카카오 값과 받은 응답."""

    codes: list[str] = field(default_factory=list)
    tokens: list[str] = field(default_factory=list)
    kakao_ids: list[int] = field(default_factory=list)
    starts: list[Started] = field(default_factory=list)
    start_responses: list[httpx.Response] = field(default_factory=list)
    other_responses: list[httpx.Response] = field(default_factory=list)

    def hashes(self) -> list[str]:
        return [expected_kakao_hash(k) for k in self.kakao_ids]

    def states(self) -> list[str]:
        return [s.state for s in self.starts]

    def never_shown(self) -> list[str]:
        """어느 응답에도 나오면 안 되는 값."""
        return [*self.codes, *self.tokens, *(str(k) for k in self.kakao_ids), *self.hashes()]

    def state_cookies(self) -> list[str]:
        return [s.cookie for s in self.starts]

    def never_logged(self) -> list[str]:
        # state 쿠키 값(요청·응답 모두)도 로그에 없다(명확화 66399fb).
        return [*self.never_shown(), *self.states(), *self.state_cookies()]


def run_flow(w: KakaoWeb) -> Seen:
    """성공·실패·삭제를 모두 지나는 카카오 흐름. 쓴 값과 응답을 모은다."""
    seen = Seen()
    k = kakao_module()

    def begin(purpose: str) -> Started:
        s = w.begin(purpose)
        seen.starts.append(s)
        seen.start_responses.append(s.response)
        return s

    def grant(kid: int) -> str:
        code = w.kakao.grant(kid)
        seen.codes.append(code)
        seen.tokens.append(w.kakao.token_of(code))
        return code

    def keep(r: httpx.Response) -> httpx.Response:
        seen.other_responses.append(r)
        return r

    a, b = new_kakao_id(), new_kakao_id()
    seen.kakao_ids += [a, b]
    # 새 계정, 있는 계정
    s = begin("login")
    first = keep(w.kakao_login(grant(a), s.state, s.cookie))
    assert first.status_code == 200, first.text
    session = session_value(first)
    s = begin("login")
    assert keep(w.kakao_login(grant(a), s.state, s.cookie)).status_code == 200
    s = begin("login")
    assert keep(w.kakao_login(grant(b), s.state, s.cookie)).status_code == 200
    # state·code 실패
    s = begin("login")
    keep(w.kakao_login(grant(a), s.state + "x", s.cookie))
    keep(w.kakao_login(grant(a), s.state, None))
    keep(w.kakao_login("bad code", s.state, s.cookie))
    # 카카오 거절과 장애
    rejected = w.kakao.grant_error(k.KakaoCodeRejected())
    failing = w.kakao.grant_error(k.KakaoError("timeout"))
    seen.codes += [rejected, failing]
    s = begin("login")
    keep(w.kakao_login(rejected, s.state, s.cookie))
    s = begin("login")
    keep(w.kakao_login(failing, s.state, s.cookie))
    # 삭제: 다른 카카오(불일치), 그리고 성공(연결 끊기 실패)
    s = begin("account_delete")
    keep(w.delete_kakao(grant(b), s.state, s.cookie, session=session))
    w.kakao.unlink_error = k.KakaoError("http_status")
    s = begin("account_delete")
    done = keep(w.delete_kakao(grant(a), s.state, s.cookie, session=session))
    assert done.status_code == 204, done.text
    return seen


def exposed(r: httpx.Response) -> str:
    return r.text + "\n" + repr(sorted(r.headers.multi_items()))


def exposed_without_set_cookie(r: httpx.Response) -> str:
    headers = [(k, v) for k, v in r.headers.multi_items() if k.lower() != "set-cookie"]
    return r.text + "\n" + repr(sorted(headers))


def assert_no_values(text: str, values: list[str], where: str) -> None:
    leaked = [i for i, v in enumerate(values) if v and v in text]
    assert leaked == [], f"{where}에 카카오 값이 나왔다(목록 위치 {leaked})"


@pytest.fixture
def flow(kakao_app_factory: KakaoAppFactory) -> tuple[Seen, LogSpy, LineCapture]:
    w = kakao_app_factory(raise_server_exceptions=False)
    with spy_logs() as spy, capture_lines() as cap:
        seen = run_flow(w)
    return seen, spy, cap


def test_logs_of_every_logger_and_level_contain_no_kakao_value(
    flow: tuple[Seen, LogSpy, LineCapture],
) -> None:
    seen, spy, cap = flow
    hashes = set(seen.hashes())
    others = [v for v in seen.never_logged() if v not in hashes]
    assert_no_values(spy.text(), others, "로그 기록")
    # `spy_logs`는 모든 로거를 DEBUG로 낮춘다(테스트가 켠 것). 그러면 SQLAlchemy 엔진 로거가
    # 쿼리 파라미터를 남기고, `kakao_hash`로 찾는 쿼리의 파라미터는 그 값이다. 앱이 정한 등급으로
    # 만든 줄(`capture_lines`)은 아래에서 모든 값을 본다(계약 모호점으로 보고).
    not_engine = "\n".join(
        record_text(r) for r in spy.records if not r.name.startswith("sqlalchemy")
    )
    assert_no_values(not_engine, list(hashes), "SQLAlchemy 밖의 로그 기록")
    lines = cap.all_lines()
    every = "\n".join(ln.text + "\n" + ln.message for ln in lines)
    assert_no_values(every, others, "로그 줄")
    app_lines = "\n".join(
        ln.text + "\n" + ln.message for ln in lines if not ln.record.name.startswith("sqlalchemy")
    )
    assert_no_values(app_lines, list(hashes), "SQLAlchemy 밖의 로그 줄")


def test_responses_contain_no_code_token_member_id_or_kakao_hash(
    flow: tuple[Seen, LogSpy, LineCapture],
) -> None:
    seen, _, _ = flow
    for r in [*seen.start_responses, *seen.other_responses]:
        assert_no_values(exposed(r), seen.never_shown(), f"응답 {r.status_code}")


def test_states_appear_only_in_start_responses(flow: tuple[Seen, LogSpy, LineCapture]) -> None:
    seen, _, _ = flow
    for r in seen.other_responses:
        assert_no_values(exposed_without_set_cookie(r), seen.states(), f"응답 {r.status_code}")
    for r in seen.start_responses:
        body = r.json()
        assert set(body) == {"authorize_url"}
        assert_no_values(
            exposed_without_set_cookie(r).replace(body["authorize_url"], ""),
            seen.states(),
            "start 응답의 authorize_url 밖",
        )


async def test_the_database_stores_no_kakao_value_except_users_kakao_hash(
    kakao_app_factory: KakaoAppFactory, auth_db: Any
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    kid = new_kakao_id()
    code = w.kakao.grant(kid)
    access = w.kakao.token_of(code)
    s = w.begin("login")
    r = w.kakao_login(code, s.state, s.cookie)
    assert r.status_code == 200, r.text
    rows, raw = await dump_database(auth_db)
    for value in (code, access, s.state, str(kid)):
        assert value not in rows, "DB에 카카오 값이 저장됐다"
        assert all(value.encode() not in b for b in raw)
    hashed = expected_kakao_hash(kid)
    holders = [ln for ln in rows.splitlines() if hashed in ln]
    assert len(holders) == 1 and holders[0].startswith("users: "), "kakao_hash는 users 행 하나에만"


# ---------------------------------------------------------------- 이벤트


def test_kakao_login_200_leaves_one_login_succeeded_with_method_kakao(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    w = kakao_app_factory(k_revision="rev-kakao")
    kid = new_kakao_id()
    seen = []
    for _ in range(2):
        code = w.kakao.grant(kid)
        s = w.begin("login")
        with capture_lines() as cap:
            r = w.kakao_login(code, s.state, s.cookie)
        assert r.status_code == 200, r.text
        e = assert_one_event(cap, "login_succeeded")
        assert set(e) == EVENT_BASE_KEYS | {"is_new_user", "method"}
        assert e["method"] == r.json()["user"]["login_method"] == "kakao"
        assert e["is_new_user"] is r.json()["is_new_user"]
        assert (e["platform"], e["server_build"]) == ("web", "rev-kakao")
        seen.append(e["is_new_user"])
    assert seen == [True, False]


@pytest.mark.parametrize("case", ["bad_state", "bad_code", "rejected", "kakao_error", "csrf"])
def test_kakao_login_that_is_not_200_leaves_no_event(
    kakao_app_factory: KakaoAppFactory, case: str
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    k = kakao_module()
    code = {
        "rejected": w.kakao.grant_error(k.KakaoCodeRejected()),
        "kakao_error": w.kakao.grant_error(k.KakaoError("timeout")),
    }.get(case, w.kakao.grant(new_kakao_id()))
    s = w.begin("login")
    with capture_lines() as cap:
        if case == "bad_state":
            r = w.kakao_login(code, "nope", s.cookie)
        elif case == "bad_code":
            r = w.kakao_login("", s.state, s.cookie)
        elif case == "csrf":
            r = w.kakao_login(code, s.state, s.cookie, origin="https://evil.example.com")
        else:
            r = w.kakao_login(code, s.state, s.cookie)
    assert r.status_code in (400, 403, 503), r.text
    assert_no_events(cap)


def test_kakao_start_leaves_no_event(kakao_app_factory: KakaoAppFactory) -> None:
    w = kakao_app_factory()
    with capture_lines() as cap:
        assert w.start("login").status_code == 200
        assert w.start("login", origin=None).status_code == 403
    assert_no_events(cap)


def test_kakao_delete_204_is_web_account_deleted_and_409_leaves_none(
    kakao_app_factory: KakaoAppFactory,
) -> None:
    w = kakao_app_factory()
    phone_user = w.web_login()
    code = w.kakao.grant(new_kakao_id())
    s = w.begin("account_delete")
    with capture_lines() as cap:
        r = w.delete_kakao(code, s.state, s.cookie, session=phone_user.token)
    assert r.status_code == 409, r.text
    assert_no_events(cap)
    p = w.sign_in()
    with capture_lines() as cap:
        r, _ = w.confirm_delete(p, via="bearer")
    assert r.status_code == 204, r.text
    e = assert_one_event(cap, "account_deleted")
    assert set(e) == EVENT_BASE_KEYS and e["platform"] == "web"
