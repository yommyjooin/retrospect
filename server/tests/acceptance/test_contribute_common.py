"""계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" → "보태기 공통".

세 엔드포인트(`POST /invites/{code}/questions`, `PATCH`·`DELETE /invites/{code}/questions/{id}`):
- 인증, 세션 쿠키 CSRF `403`, CORS, 캐시 금지, 준비 실패 `503`, naive `clock`의 `503`은 answers
  계약 `POST /invites/{code}/answers`와 같다.
- 서버는 질문 글과 걸린 낱말을 로그(모든 로거·모든 레벨)·오류 본문·행동 이벤트에 남기지 않는다.
  오류 본문은 `{"error": "<코드>"}` 하나다.
- 쿼리 수: 성공 요청 하나에 8개 이하(인증 포함). 질문·답 수와 상관없다.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import dump_database
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory, assert_unauthorized
from tests.acceptance.support_contribute import (
    CW,
    Contrib,
    assert_error,
    make_cw,
)
from tests.acceptance.support_errors import spy_logs
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_web import WebApi, assert_forbidden
from tests.acceptance.test_auth_leaks import record_text

CAP = 8
_DAY = timedelta(days=1)


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    return make_cw(aapi)


# ---------------------------------------------------------------- 인증·시계·DB


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_a_well_formed_token_is_503_and_nothing_changes(
    answer_app_factory: AnswerAppFactory, c: Contrib, w: CW, auth_db: Any
) -> None:
    mine = c.add(w.a, w.code, "시계가 틀린 날")
    naive = Contrib(answer_app_factory(app_clock=NaiveClock()))
    before = await dump_database(auth_db)
    for code in (w.code, "not-a-code"):
        assert_error(naive.post(w.a.token, code, {"text": "x"}), 503, "unavailable")
        assert_error(naive.patch(w.a.token, code, mine, {"text": "x"}), 503, "unavailable")
        assert_error(naive.delete(w.a.token, code, mine), 503, "unavailable")
    assert await dump_database(auth_db) == before
    assert_unauthorized(naive.post(None, w.code, {"text": "x"}))


async def test_a_database_error_is_503(c: Contrib, w: CW, auth_db: Any) -> None:
    from tests.acceptance.support import tables_renamed

    async with tables_renamed(auth_db):
        r = c.post(w.a.token, w.code, {"text": "DB가 없는 날"})
    assert_error(r, 503, "unavailable")


async def test_a_logged_out_session_is_401_for_all_three(
    c: Contrib, aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    mine = c.add(w.a, w.code, "로그아웃 전에 보탠 질문")
    assert aapi.logout(w.a.token).status_code == 204
    before = await dump_database(auth_db)
    assert_unauthorized(c.post(w.a.token, w.code, {"text": "로그아웃 뒤"}))
    assert_unauthorized(c.patch(w.a.token, w.code, mine, {"text": "로그아웃 뒤"}))
    assert_unauthorized(c.delete(w.a.token, w.code, mine))
    assert await dump_database(auth_db) == before


# ---------------------------------------------------------------- 웹 세션


def _web_world(web: WebApi) -> tuple[Any, Any, str, str]:
    owner = web.web_login(nickname=f"주인{secrets.token_hex(4)}")
    a = web.web_login(nickname=f"가람{secrets.token_hex(4)}")
    season = web.new_season(owner, ["하나", "둘"], reveal_at=web.clock() + 10 * _DAY)
    code = season["invite_code"]
    web.answer(a, code, season["questions"][0]["id"], "가람 답")
    return owner, a, code, season["questions"][1]["id"]


def test_a_cookie_request_with_a_foreign_origin_is_403_before_404_and_400(web: WebApi) -> None:
    _, a, code, _ = _web_world(web)
    made = web.send("POST", f"/invites/{code}/questions", cookie=a.token, json={"text": "웹 보탬"})
    assert made.status_code == 201, made.text
    qid = made.json()["question_id"]
    cases: list[tuple[str, str, object]] = [
        ("POST", f"/invites/{code}/questions", {"text": "x"}),
        ("PATCH", f"/invites/{code}/questions/{qid}", {"text": "x"}),
        ("DELETE", f"/invites/{code}/questions/{qid}", None),
        ("POST", "/invites/not-a-code/questions", {"text": "x"}),
        ("PATCH", f"/invites/{code}/questions/not-a-uuid", {"text": "x"}),
    ]
    for method, path, body in cases:
        kw: dict[str, Any] = {} if body is None else {"json": body}
        assert_forbidden(web.send(method, path, cookie=a.token, origin="https://evil.x", **kw))
        assert_forbidden(web.send(method, path, cookie=a.token, x_client=None, **kw))
    assert_forbidden(
        web.send("POST", f"/invites/{code}/questions", cookie=a.token, content=b"{", origin=None)
    )
    r = web.send(
        "PATCH", f"/invites/{code}/questions/{qid}", cookie=a.token, json={"text": "웹 고침"}
    )
    assert r.status_code == 204, r.text
    r = web.send("DELETE", f"/invites/{code}/questions/{qid}", cookie=a.token)
    assert r.status_code == 204, r.text


def test_a_bearer_request_is_not_csrf_checked(web: WebApi) -> None:
    _, a, code, _ = _web_world(web)
    r = web.send(
        "POST",
        f"/invites/{code}/questions",
        bearer=a.token,
        origin="https://evil.example",
        x_client=None,
        json={"text": "베어러 보탬"},
    )
    assert r.status_code == 201, r.text


def test_all_three_responses_are_not_cached(c: Contrib, w: CW) -> None:
    made = c.post(w.a.token, w.code, {"text": "캐시 금지"})
    qid = made.json()["question_id"]
    rs = [
        made,
        c.patch(w.a.token, w.code, qid, {"text": "캐시 금지 고침"}),
        c.patch(w.b.token, w.code, qid, {"text": "남의 것"}),
        c.delete(w.a.token, w.code, qid),
        c.delete(None, w.code, qid),
    ]
    assert [r.status_code for r in rs] == [201, 204, 404, 204, 401]
    for r in rs:
        assert r.headers.get("cache-control") == "no-store", (r.status_code, r.headers)


# ---------------------------------------------------------------- 로그·오류 본문


async def test_question_text_and_blocked_words_never_reach_logs_or_error_bodies(
    c: Contrib, aapi: AnswerApi, w: CW
) -> None:
    tag = secrets.token_hex(5)
    ok_text = f"표지글{tag}하나"
    edit_text = f"표지글{tag}둘"
    long_text = f"표지글{tag}길다" + "가" * 200
    dup_text = "오늘 질문"
    blocked = f"표지글{tag}셋 시발"
    blocked_edit = f"표지글{tag}넷 rape"
    with spy_logs() as spy:
        qid = c.add(w.a, w.code, ok_text)
        responses = [
            c.post(w.a.token, w.code, {"text": blocked}),
            c.post(w.a.token, w.code, {"text": long_text}),
            c.post(w.a.token, w.code, {"text": dup_text}),
            c.post(w.loner.token, w.code, {"text": ok_text + "남"}),
            c.patch(w.a.token, w.code, qid, {"text": blocked_edit}),
            c.patch(w.b.token, w.code, qid, {"text": edit_text}),
        ]
        c.change_ok(w.a, w.code, qid, {"text": edit_text})
        c.delete_ok(w.a, w.code, qid)
    for r in responses:
        assert r.status_code >= 400, r.text
        assert set(r.json()) == {"error"}, r.text
        for s in (tag, "시발", "rape", dup_text):
            assert s not in r.text, (s, r.text)
    logs = "\n".join(
        record_text(r) for r in spy.records if not r.name.startswith("sqlalchemy.engine")
    )
    for s in (tag, "시발", "rape", "표지글"):
        assert s not in logs, s


# ---------------------------------------------------------------- 쿼리 수


def _counted(call: Callable[[], httpx.Response]) -> tuple[httpx.Response, int, list[str]]:
    with count_queries() as captured:
        r = call()
    return r, len(captured), [x.statement for x in captured]


def _world(aapi: AnswerApi, extra: int, answers: int) -> CW:
    """구역 셋에 주인 질문 하나씩 + 오늘 구역에 주인 질문 `extra`개 + 공개일 질문 하나."""
    spec: list[tuple[str, str | None]] = [("지난 질문", "past"), ("오늘 질문", "present")]
    spec += [(f"오늘 더 {i}", "present") for i in range(extra)]
    spec += [("다가올 질문", "future"), ("공개일 질문", None)]
    w = make_cw(aapi, spec)
    for i in range(answers):
        p = aapi.person(f"손님{i}{uuid.uuid4().hex[:6]}")
        aapi.answer(p, w.code, w.q("지난 질문"), f"손님 답 {i}")
        aapi.answer(p, w.code, w.q("오늘 질문"), f"손님 둘째 답 {i}")
    return w


def _measure(c: Contrib, aapi: AnswerApi, w: CW) -> dict[str, int]:
    """같은 모양의 성공 요청들의 쿼리 수."""
    counts: dict[str, int] = {}

    def run(label: str, call: Callable[[], httpx.Response], status: int) -> httpx.Response:
        r, n, statements = _counted(call)
        assert r.status_code == status, (label, r.status_code, r.text)
        assert n <= CAP, f"{label}: 쿼리 {n}개 > {CAP}\n" + "\n---\n".join(statements)
        counts[label] = n
        return r

    made = run("post", lambda: c.post(w.a.token, w.code, {"text": "잴 질문"}), 201)
    qid = made.json()["question_id"]
    run("post-zone", lambda: c.post(w.b.token, w.code, {"text": "잴 질문 둘", "zone": "past"}), 201)
    run("patch-text", lambda: c.patch(w.a.token, w.code, qid, {"text": "잰 질문"}), 204)
    run("patch-zone", lambda: c.patch(w.a.token, w.code, qid, {"zone": "future"}), 204)
    run(
        "patch-both",
        lambda: c.patch(w.a.token, w.code, qid, {"text": "다시 잰 질문", "zone": "past"}),
        204,
    )
    run("patch-same", lambda: c.patch(w.a.token, w.code, qid, {"zone": "past"}), 204)
    run("delete", lambda: c.delete(w.a.token, w.code, qid), 204)
    return counts


def test_every_successful_contributor_request_takes_at_most_8_queries_regardless_of_size(
    c: Contrib, aapi: AnswerApi
) -> None:
    small = _measure(c, aapi, _world(aapi, extra=0, answers=1))
    # 보이는 공개 전 질문 26개 + 보태기 둘 = 28(30 안), 답 40개 넘게.
    large = _measure(c, aapi, _world(aapi, extra=23, answers=20))
    assert small == large, (small, large)
