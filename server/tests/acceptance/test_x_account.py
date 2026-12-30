"""요청한 계정 확인(`X-Account`, #755). 계약: `contracts/auth.md` "요청한 계정 확인".

화면이 아는 계정 id를 헤더로 보내면, 세션의 계정과 다를 때 서버가 아무것도 하지 않고
`409 account_changed`를 준다. 대상 목록과 요청은 `support_x_account.py`.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

from tests.acceptance.support import dump_database, run_concurrently, wrong_code
from tests.acceptance.support_answers import comparable
from tests.acceptance.support_contribute import in_thread, wait_for_lock
from tests.acceptance.support_icon_change import tickets
from tests.acceptance.support_kakao import KakaoWeb, assert_state_cleared
from tests.acceptance.support_lines import capture_lines
from tests.acceptance.support_web import (
    ORIGIN,
    assert_cleared_cookie,
    assert_forbidden,
    assert_no_session_cookie,
    header_tokens,
)
from tests.acceptance.support_x_account import (
    ACCOUNT_CHANGED,
    CASES,
    HEADER,
    NOT_TARGETS,
    SOURCES,
    AccountWorld,
    all_operations,
    build_account_world,
    call,
    write_operations,
    wrong_values,
)

OPS = sorted(CASES)


def op_id(op: str) -> str:
    out = "".join(c if c.isalnum() else "-" for c in op)
    return "-".join(part for part in out.split("-") if part)


OP_IDS = [op_id(op) for op in OPS]
every_op = pytest.mark.parametrize("op", OPS, ids=OP_IDS)
every_source = pytest.mark.parametrize("source", SOURCES)


@pytest.fixture
def w(kweb: KakaoWeb) -> AccountWorld:
    return build_account_world(kweb)


def assert_account_changed(r: httpx.Response, why: object = "") -> None:
    assert r.status_code == 409, (why, r.status_code, r.text)
    assert r.json() == ACCOUNT_CHANGED, (why, r.text)
    assert_no_session_cookie(r)
    # 카카오 엔드포인트는 409에도 state 쿠키를 지운다("state 쿠키" 절). 그 밖은 `Set-Cookie`가 없다
    if r.request.url.path == "/me/delete/kakao":
        assert_state_cleared(r)
        assert len(r.headers.get_list("set-cookie")) == 1, (why, r.headers)
    else:
        assert "set-cookie" not in r.headers, (why, r.headers)


def outside_calls(w: AccountWorld) -> tuple[int, tuple[int, int, int]]:
    """보낸 문자 수와 카카오를 부른 수."""
    return len(w.api.sender.sent), w.api.kakao.calls()


# ================================================================ 대상 목록


def test_every_write_endpoint_of_the_app_is_a_target_or_a_named_exception(kweb: KakaoWeb) -> None:
    """새 쓰기 엔드포인트가 생기면 실패한다: `CASES`에 요청을 더하거나 예외로 적는다."""
    assert write_operations(kweb.client.app) == set(CASES) | NOT_TARGETS


# ================================================================ 다르면 409, 같거나 없으면 그대로


@every_source
@every_op
async def test_a_different_account_is_409_and_writes_nothing_then_the_same_account_passes(
    w: AccountWorld, auth_db: Any, op: str, source: str
) -> None:
    req = CASES[op](w)
    before, called = await dump_database(auth_db), outside_calls(w)
    for name, value in wrong_values(req.who.user_id, w.other.user_id).items():
        r = call(w.api, op, req, source, value)
        assert_account_changed(r, name)
        assert r.headers.get_list("access-control-allow-origin") == [ORIGIN], (name, r.headers)
    assert await dump_database(auth_db) == before, "거절은 DB에 아무것도 쓰지 않는다"
    assert outside_calls(w) == called, "거절은 문자를 보내지 않고 카카오를 부르지 않는다"
    assert w.api.me(req.who.token).status_code == 200, "세션은 그대로다"
    # 거절한 요청이 인증번호·인가 코드·횟수·변경권을 쓰지 않았으므로 같은 요청이 성공한다
    r = call(w.api, op, req, source, req.who.user_id)
    assert r.is_success, (r.status_code, r.text)
    if req.changes_db:
        assert await dump_database(auth_db) != before, "성공하면 DB가 바뀌는 요청이다"


@every_op
async def test_without_the_header_the_request_works_as_before(
    w: AccountWorld, auth_db: Any, op: str
) -> None:
    req = CASES[op](w)
    before = await dump_database(auth_db)
    r = call(w.api, op, req, "cookie", None)
    assert r.is_success, (r.status_code, r.text)
    if req.changes_db:
        assert await dump_database(auth_db) != before


@settings(
    max_examples=150, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(data=st.data())
def test_only_the_exact_account_id_passes(kweb: KakaoWeb, data: st.DataObject) -> None:
    p = kweb.person()
    own = p.user_id
    chars = st.characters(min_codepoint=0x20, max_codepoint=0xFF, exclude_characters="\x7f")
    near = st.tuples(st.integers(0, len(own) - 1), chars).map(
        lambda t: own[: t[0]] + t[1] + own[t[0] + 1 :]
    )
    value = data.draw(st.one_of(st.text(chars, max_size=60), near, st.just(own)))
    r = kweb.send(
        "POST",
        "/me/icon-candidates",
        bearer=p.token,
        headers={HEADER: value.encode("latin-1")},  # type: ignore[dict-item]
    )
    if value == own:
        assert r.status_code == 200, r.text
    else:
        assert_account_changed(r, repr(value))


# ================================================================ 계정 삭제


@every_source
async def test_a_delete_from_another_accounts_screen_keeps_the_account_and_its_code(
    w: AccountWorld, auth_db: Any, source: str
) -> None:
    op = "POST /me/delete"
    req = CASES[op](w)
    before = await dump_database(auth_db)
    # 맞는 인증번호든 틀린 인증번호든 확인하지 않는다. 틀린 횟수도 쌓이지 않는다
    for code in [w.leaver_code] + [wrong_code(w.leaver_code)] * 12:
        r = call(w.api, op, req, source, w.other.user_id, body={"code": code})
        assert_account_changed(r)
    assert await dump_database(auth_db) == before
    assert w.api.me(w.leaver.token).json()["user"]["id"] == w.leaver.user_id
    assert w.api.me(w.other.token).status_code == 200
    r = call(w.api, op, req, source, w.leaver.user_id)
    assert r.status_code == 204, r.text
    assert w.api.me(w.leaver.token).status_code == 401
    assert w.api.me(w.other.token).status_code == 200


@every_source
async def test_a_delete_code_request_from_another_accounts_screen_sends_no_sms(
    w: AccountWorld, auth_db: Any, source: str
) -> None:
    op = "POST /me/delete/otp"
    req = CASES[op](w)
    before, sent = await dump_database(auth_db), len(w.api.sender.sent)
    for _ in range(12):
        assert_account_changed(call(w.api, op, req, source, w.other.user_id))
    assert len(w.api.sender.sent) == sent
    assert await dump_database(auth_db) == before
    # 다시 받기 간격과 하루 횟수가 쓰이지 않아 바로 받는다
    assert call(w.api, op, req, source, w.me.user_id).is_success
    assert len(w.api.sender.sent) == sent + 1


@every_source
async def test_a_kakao_delete_from_another_accounts_screen_never_calls_kakao(
    w: AccountWorld, auth_db: Any, source: str
) -> None:
    op = "POST /me/delete/kakao"
    req = CASES[op](w)
    before, called = await dump_database(auth_db), w.api.kakao.calls()
    r = call(w.api, op, req, source, w.other.user_id)
    assert_account_changed(r)
    assert w.api.kakao.calls() == called
    assert await dump_database(auth_db) == before
    assert w.api.me(w.kakao.token).status_code == 200


# ================================================================ 순서


@every_source
@every_op
def test_401_comes_first_when_the_session_is_missing_unknown_or_expired(
    w: AccountWorld, op: str, source: str
) -> None:
    req = CASES[op](w)
    for value in (w.other.user_id, req.who.user_id, ""):
        for token in (None, "unknown-token"):
            r = call(w.api, op, req, source, value, token=token)
            assert r.status_code == 401, (token, r.status_code, r.text)
            plain = call(w.api, op, req, source, None, token=token)
            assert r.json() == plain.json()
    w.api.clock.advance(timedelta(days=31))
    r = call(w.api, op, req, source, w.other.user_id)
    assert r.status_code == 401, r.text
    if source == "cookie":
        assert_cleared_cookie(r)


@every_op
def test_403_csrf_comes_before_the_account_check(w: AccountWorld, op: str) -> None:
    r = call(w.api, op, CASES[op](w), "cookie", w.other.user_id, origin="https://evil.example")
    assert_forbidden(r)


@every_source
@every_op
async def test_a_broken_body_keeps_its_400_only_where_400_already_comes_before_401(
    w: AccountWorld, auth_db: Any, op: str, source: str
) -> None:
    """본문 `400`이 세션 `401`보다 앞인 엔드포인트는 `400`, 뒤인 엔드포인트는 `409`다.

    지금 자리는 세션 없이 같은 본문을 보내 안다(`401`이면 본문을 아직 보지 않은 것).
    """
    req = CASES[op](w)
    before, called = await dump_database(auth_db), outside_calls(w)
    for content in (b"{", b"[]", b"{}", b""):
        place = call(w.api, op, req, source, None, token=None, content=content)
        assert place.status_code in (400, 401), (content, place.status_code, place.text)
        r = call(w.api, op, req, source, w.other.user_id, content=content)
        if place.status_code == 401:
            assert_account_changed(r, content)
        else:
            assert (r.status_code, r.json()) == (400, place.json()), (content, r.text)
    assert await dump_database(auth_db) == before
    assert outside_calls(w) == called


@pytest.mark.parametrize(
    "op", [op for op in OPS if "{" in op], ids=[op_id(op) for op in OPS if "{" in op]
)
def test_the_account_check_comes_before_404(w: AccountWorld, op: str) -> None:
    req = CASES[op](w)
    for missing in (str(uuid.uuid4()), "not-an-id"):
        params = dict.fromkeys(req.params, missing)
        if "code" in params:
            params["code"] = "ZZZZ-ZZZZ"
        assert call(w.api, op, req, "cookie", None, params=params).status_code == 404
        assert_account_changed(call(w.api, op, req, "cookie", w.other.user_id, params=params))


def test_the_account_check_comes_before_other_409s(w: AccountWorld) -> None:
    for op, who, params, error in (
        ("PUT /me/nickname", w.blank, {}, "profile_required"),
        ("PUT /me/icon", w.blank, {}, "profile_required"),
        (
            "PUT /seasons/{season_id}/reveal-at",
            w.me,
            {"season_id": w.closed["id"]},
            "season_closed",
        ),
    ):
        req = CASES[op](w)
        now = call(w.api, op, req, "cookie", None, token=who.token, params=params)
        assert (now.status_code, now.json()) == (409, {"error": error}), (op, now.text)
        r = call(w.api, op, req, "cookie", w.other.user_id, token=who.token, params=params)
        assert_account_changed(r, op)


def test_the_account_check_comes_before_429(w: AccountWorld) -> None:
    op = "POST /me/delete/otp"
    req = CASES[op](w)
    assert call(w.api, op, req, "cookie", w.me.user_id).is_success
    limited = call(w.api, op, req, "cookie", w.me.user_id)
    assert limited.status_code == 429, limited.text
    r = call(w.api, op, req, "cookie", w.other.user_id)
    assert_account_changed(r)
    assert "retry-after" not in r.headers


@pytest.mark.parametrize(
    "op", ["PUT /me/nickname", "POST /seasons"], ids=["put-nickname", "post-seasons"]
)
async def test_a_different_account_is_refused_without_waiting_for_the_account_row_lock(
    w: AccountWorld, auth_db: Any, op: str
) -> None:
    """다른 트랜잭션이 세션 계정의 행을 쥔 동안 틀린 요청은 바로 409, 맞는 요청은 기다린다."""
    req = CASES[op](w)
    async with auth_db.connect() as holder:
        await holder.execute(
            text("SELECT id FROM users WHERE id = :id FOR UPDATE"),
            {"id": uuid.UUID(req.who.user_id)},
        )
        wrong = in_thread(lambda: call(w.api, op, req, "cookie", w.other.user_id))
        waited = await wait_for_lock(auth_db, wrong)
        if waited:
            await holder.rollback()
        refused = await wrong
        assert not waited, "틀린 계정의 요청이 계정 행 잠금을 기다렸다"
        assert_account_changed(refused)

        right = in_thread(lambda: call(w.api, op, req, "cookie", req.who.user_id))
        waited = await wait_for_lock(auth_db, right)
        await holder.rollback()
        done = await right
        assert waited, "맞는 계정의 요청은 계정 행 잠금을 기다린다"
        assert done.is_success, (done.status_code, done.text)


# ================================================================ 변경권


async def test_a_refused_change_keeps_the_nickname_and_face_tickets(
    w: AccountWorld, auth_db: Any
) -> None:
    had = await tickets(auth_db, w.me.user_id)
    profile = w.api.get_profile(w.me.token).json()
    assert profile["nickname_changeable"] is True and profile["icon_changeable"] is True
    for op in ("PUT /me/nickname", "PUT /me/icon"):
        assert_account_changed(call(w.api, op, CASES[op](w), "cookie", w.other.user_id))
    assert await tickets(auth_db, w.me.user_id) == had
    assert w.api.get_profile(w.me.token).json() == profile


# ================================================================ 알림 모아보기 (#872)


@every_source
async def test_a_refused_restore_keeps_the_dismissed_notice(
    w: AccountWorld, auth_db: Any, source: str
) -> None:
    dismiss, restore = "POST /me/notices/dismiss", "POST /me/notices/restore"
    assert call(w.api, dismiss, CASES[dismiss](w), source, w.me.user_id).status_code == 204
    before = await dump_database(auth_db)
    req = CASES[restore](w)
    assert_account_changed(call(w.api, restore, req, source, w.other.user_id))
    assert await dump_database(auth_db) == before
    assert call(w.api, restore, req, source, w.me.user_id).status_code == 204
    assert await dump_database(auth_db) != before


# ================================================================ 로그와 본문


@every_source
def test_no_log_line_or_response_of_a_refusal_has_an_account_id(
    w: AccountWorld, source: str
) -> None:
    people = [p.user_id for p in w.people()]
    marker = f"screen-{uuid.uuid4().hex}"
    secret = [marker, *people, *(i.replace("-", "") for i in people)]
    with capture_lines() as cap:
        for op in OPS:
            req = CASES[op](w)
            for value in (w.other.user_id, w.other.user_id.upper(), marker):
                r = call(w.api, op, req, source, value)
                assert_account_changed(r, op)
                shown = (r.text + repr(r.headers.multi_items())).lower()
                assert not [s for s in secret if s in shown], op
        lines = cap.lines()
        assert len(cap.requests()) == len(OPS) * 3, "거절도 요청 줄은 남는다"
        assert cap.events() == [], "거절은 행동 이벤트를 남기지 않는다"
    for ln in lines:
        assert not [s for s in secret if s in (ln.text + ln.message).lower()], ln.text


# ================================================================ 보지 않는 곳


def test_get_endpoints_ignore_the_header(w: AccountWorld) -> None:
    fill = {
        "season_id": w.mine["id"],
        "code": w.theirs["invite_code"],
        "answer_id": w.other_open_answer,
        "nickname": w.me.nickname or "",
    }
    # 문서 주소는 `API_DOCS`가 정하고(기본 닫힘) 이 계약과 상관없다
    ops = {op for op in all_operations(w.api.client.app) if op.startswith("GET ")}
    paths = sorted(op.split(" ", 1)[1] for op in ops)
    assert "/auth/me" in paths and "/me/diary" in paths and "/seasons/{season_id}" in paths
    for template in paths:
        path = template.replace(":path}", "}").format(**fill)
        plain = w.api.send("GET", path, cookie=w.me.token)
        for value in (w.other.user_id, "", "me"):
            r = w.api.send("GET", path, cookie=w.me.token, headers={HEADER: value})
            assert (r.status_code, r.content) == (plain.status_code, plain.content), (path, value)


def test_auth_endpoints_ignore_the_header(kweb: KakaoWeb) -> None:
    other = kweb.person()
    wrong = {HEADER: other.user_id}
    p = kweb.web_login()
    kweb.clock.advance(timedelta(minutes=2))
    r = kweb.send("POST", "/auth/otp/request", json={"phone": p.phone}, headers=wrong)
    assert r.is_success, r.text
    code = kweb.sender.codes()[-1]
    body = {"phone": p.phone, "code": code}
    r = kweb.send("POST", "/auth/otp/verify", cookie=p.token, json=body, headers=wrong)
    assert r.status_code == 200, r.text
    r = kweb.send("POST", "/auth/kakao/start", json={"purpose": "login"}, headers=wrong)
    assert r.status_code == 200, r.text
    # 카카오 로그인: 준비한 코드·state로. 틀린 state의 답도 헤더와 상관없이 같다
    bad = {"code": "kc", "state": "no"}
    plain = kweb.send("POST", "/auth/kakao/login", json=bad)
    r = kweb.send("POST", "/auth/kakao/login", json=bad, headers=wrong)
    assert (r.status_code, r.json()) == (plain.status_code, plain.json()) and r.status_code == 400
    r = kweb.send("POST", "/auth/logout", cookie=p.token, headers=wrong)
    assert r.status_code == 204, r.text
    assert kweb.me(p.token).status_code == 401


def test_client_reports_ignore_the_header(kweb: KakaoWeb) -> None:
    plain = kweb.send("POST", "/client-reports", content=b"{")
    r = kweb.send("POST", "/client-reports", content=b"{", headers={HEADER: str(uuid.uuid4())})
    assert comparable(r)[:2] == comparable(plain)[:2]


# ================================================================ 사전 요청


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_a_preflight_allows_the_x_account_header(kweb: KakaoWeb, method: str) -> None:
    r = kweb.client.options(
        "/seasons",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "content-type, x-account, x-client",
        },
    )
    assert r.status_code == 200, r.text
    assert r.headers.get_list("access-control-allow-origin") == [ORIGIN]
    allowed = header_tokens(r, "access-control-allow-headers")
    assert {"x-account", "x-client", "content-type", "authorization"} <= set(allowed), allowed


# ================================================================ 세션이 바뀌는 순간과 겹침


async def test_answers_sent_while_the_browser_switches_accounts_are_never_saved_to_the_other(
    w: AccountWorld, auth_db: Any
) -> None:
    """A의 화면이 보낸 요청은 쿠키가 A면 A의 답, B면 거절이다. 로그아웃과 겹쳐도 B에 남지 않는다."""
    a, b = w.other, w.me
    code, op = w.theirs["invite_code"], "POST /invites/{code}/answers"
    question = w.theirs["questions"][2]["id"]
    before = [x["id"] for x in w.api.answers_all(b, code)]

    def screen_of_a(token: str, n: int) -> httpx.Response:
        body = {"question_id": question, "body": f"A의 화면에서 쓴 글 {n}"}
        return call(w.api, op, CASES[op](w), "cookie", a.user_id, token=token, body=body)

    def leave() -> httpx.Response:
        return w.api.send("POST", "/auth/logout", cookie=a.token)

    tokens = [a.token, b.token] * 5
    calls = [lambda t=t, n=n: screen_of_a(t, n) for n, t in enumerate(tokens)]
    got = run_concurrently([*calls, leave])
    assert got[-1].status_code == 204
    for token, r in zip(tokens, got[:-1], strict=True):
        if token == b.token:
            assert_account_changed(r)
        else:  # 먼저 온 하나만 남고 나머지는 이미 답함, 로그아웃 뒤면 401
            assert r.status_code in (201, 401, 409), r.text
            assert r.status_code != 409 or r.json() != ACCOUNT_CHANGED, r.text
    a = w.api.relogin(a)
    assert [x["id"] for x in w.api.answers_all(b, code)] == before
    rows, _raw = await dump_database(auth_db)
    saved = [ln for ln in rows.splitlines() if "A의 화면에서 쓴 글" in ln]
    assert len(saved) <= 1, saved
    assert all(a.user_id in ln and b.user_id not in ln for ln in saved), saved
