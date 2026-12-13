"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "관리 엔드포인트 공통".

일곱 엔드포인트(`PATCH /seasons/{id}`, `POST /seasons/{id}/questions`,
`PATCH /seasons/{id}/questions/{qid}`, `DELETE /seasons/{id}/questions/{qid}`,
`POST /seasons/{id}/close`, `POST /seasons/{id}/reopen`, `DELETE /seasons/{id}`)에 같은 규칙:

- 인증 `401`(+ `WWW-Authenticate: Bearer`)이 맨 앞. naive `clock`이면 형식이 맞는 토큰에 `503`.
- 시즌 `404 not_found`: UUID 아님, 없음, 주인 아님, 주인 없는 시즌, 지운 시즌. 구분할 수 없다.
  인증 다음, 다른 모든 검사보다 먼저.
- 질문 `404 not_found`(질문 경로 둘): UUID 아님, 없음, 이 시즌의 질문 아님, 지운 질문. 시즌 `404`
  다음.
- 본문을 받는 엔드포인트: JSON 객체가 아니면 `400 invalid_body`. 다른 키는 무시한다.
- 실패한 요청은 아무것도 바꾸지 않는다.
- 성공: 질문 더하기 `201`, 시즌 지우기 `204`, 나머지 `200 {"season": SeasonDetail}`.
- 쿼리 수: 성공 요청 하나에 8개 이하. 질문·답 수와 상관없다.
- 세션 쿠키 CSRF `403`, 캐시 금지는 auth 계약 "웹 세션".
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory, assert_unauthorized
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_season_manage import (
    MW,
    Manage,
    assert_error,
    detail_ok,
    make_mw,
    missing_uuid,
)
from tests.acceptance.support_web import WebApi, assert_forbidden

CAP_MANAGE = 8


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def call_each(m: Manage, token: str | None, sid: str, qid: str) -> list[httpx.Response]:
    return m.all_endpoints(token, sid, qid)


# ---------------------------------------------------------------- 401


def test_every_manage_endpoint_without_login_is_401_even_for_a_bad_season_id(
    m: Manage, w: MW
) -> None:
    for sid, qid in ((w.id, w.q(0)), ("not-a-uuid", "nope"), (missing_uuid(), missing_uuid())):
        for r in call_each(m, None, sid, qid):
            assert_unauthorized(r)


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer", id="bearer-without-token"),
        pytest.param("Bearer unknown-token", id="unknown-token"),
    ],
)
def test_every_manage_endpoint_with_a_bad_authorization_is_401(
    m: Manage, w: MW, authorization: str
) -> None:
    rs = [
        m.rename(None, w.id, {"title": "x"}, authorization=authorization),
        m.add_question(None, w.id, {"text": "x"}, authorization=authorization),
        m.patch_question(None, w.id, w.q(0), {"archived": True}, authorization=authorization),
        m.delete_question(None, w.id, w.q(0), authorization=authorization),
        m.close(None, w.id, authorization=authorization),
        m.reopen(None, w.id, authorization=authorization),
        m.delete_season(None, w.id, authorization=authorization),
    ]
    for r in rs:
        assert_unauthorized(r)


async def test_a_logged_out_session_cannot_manage_and_nothing_changes(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    r = aapi.logout(w.owner.token)
    assert r.status_code == 204, r.text
    before = await dump_database(auth_db)
    for r in call_each(m, w.owner.token, w.id, w.q(0)):
        assert_unauthorized(r)
    assert await dump_database(auth_db) == before


# ---------------------------------------------------------------- naive clock 503


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_a_well_formed_token_is_503_before_404_and_400(
    answer_app_factory: AnswerAppFactory, w: MW, auth_db: Any
) -> None:
    naive = Manage(answer_app_factory(app_clock=NaiveClock()))
    before = await dump_database(auth_db)
    for sid in (w.id, "not-a-uuid"):
        for r in call_each(naive, w.owner.token, sid, w.q(0)):
            assert_error(r, 503, "unavailable")
        assert_error(naive.rename_raw(w.owner.token, sid, b"{"), 503, "unavailable")
    assert await dump_database(auth_db) == before


def test_with_a_naive_clock_a_missing_authorization_is_still_401(
    answer_app_factory: AnswerAppFactory, w: MW
) -> None:
    naive = Manage(answer_app_factory(app_clock=NaiveClock()))
    for r in call_each(naive, None, w.id, w.q(0)):
        assert_unauthorized(r)


# ---------------------------------------------------------------- 시즌 404


@pytest.mark.parametrize("target", ["not-a-uuid", "missing", "12345"], ids=["text", "missing", "n"])
def test_a_non_uuid_or_missing_season_is_404_for_every_endpoint(
    m: Manage, w: MW, target: str
) -> None:
    sid = missing_uuid() if target == "missing" else target
    for r in call_each(m, w.owner.token, sid, w.q(0)):
        assert_error(r, 404, "not_found")


async def test_another_accounts_season_is_404_for_every_endpoint_even_for_a_participant(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:8]}")
    aapi.answer(other, w.code, w.q(0), "참여자여도 주인은 아니다")
    before = await dump_database(auth_db)
    for r in call_each(m, other.token, w.id, w.q(1)):
        assert_error(r, 404, "not_found")
    assert await dump_database(auth_db) == before


async def test_an_ownerless_season_is_404_for_every_endpoint(
    m: Manage, aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    me = aapi.person(f"나{uuid.uuid4().hex[:8]}")
    season = await make.season(SimpleNamespace(id=None), reveal_at=aapi.clock() + timedelta(days=3))
    q1 = await make.question(season, position=1, text="하나")
    await make.question(season, position=2, text="둘")
    before = await dump_database(auth_db)
    for r in call_each(m, me.token, str(season.id), str(q1.id)):
        assert_error(r, 404, "not_found")
    assert await dump_database(auth_db) == before


def test_a_season_uuid_in_another_spelling_still_finds_the_season(m: Manage, w: MW) -> None:
    # seasons 계약 `GET /seasons/{season_id}`: uuid.UUID()가 받는 형식이면 찾는다
    # (대문자, 하이픈 없음).
    for sid in (w.id.upper(), w.id.replace("-", "")):
        detail_ok(m.rename(w.owner.token, sid, {"title": "철자 다른 id"}))


def test_all_season_404_cases_look_the_same(m: Manage, aapi: AnswerApi, w: MW) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:8]}")
    rs = [
        m.close(other.token, w.id),
        m.close(other.token, missing_uuid()),
        m.close(other.token, "not-a-uuid"),
    ]
    assert {(r.status_code, r.content) for r in rs} == {(404, rs[0].content)}
    assert rs[0].json() == {"error": "not_found"}
    detail_ok(m.close(w.owner.token, w.id))  # 같은 요청이 주인에게는 된다


def test_season_404_comes_before_every_409_and_400(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:8]}")
    assert_error(m.rename_raw(other.token, w.id, b"{"), 404, "not_found")
    assert_error(m.add_question_raw(other.token, w.id, b"[]"), 404, "not_found")
    assert_error(m.patch_question_raw(other.token, w.id, w.q(0), b"{"), 404, "not_found")
    # 지난 시즌·공개 뒤 질문 같은 409 사유가 있어도 404다.
    clock.set(w.past_at)
    other = aapi.relogin(other)
    assert_error(m.rename(other.token, w.id, {"title": "x"}), 404, "not_found")
    assert_error(m.add_question(other.token, w.id, {"text": "x"}), 404, "not_found")
    assert_error(m.delete_question(other.token, w.id, w.q(3)), 404, "not_found")
    assert_error(m.close(other.token, w.id), 404, "not_found")
    assert_error(m.reopen(other.token, w.id), 404, "not_found")


# ---------------------------------------------------------------- 질문 404


def _question_targets(aapi: AnswerApi, m: Manage, w: MW) -> dict[str, str]:
    other = make_mw(aapi)
    return {
        "not-a-uuid": "not-a-uuid",
        "missing": missing_uuid(),
        "other-season": other.q(0),
    }


@pytest.mark.parametrize("kind", ["not-a-uuid", "missing", "other-season"])
async def test_a_question_that_is_not_this_seasons_is_404_on_both_question_paths(
    m: Manage, aapi: AnswerApi, w: MW, auth_db: Any, kind: str
) -> None:
    qid = _question_targets(aapi, m, w)[kind]
    before = await dump_database(auth_db)
    assert_error(m.patch_question(w.owner.token, w.id, qid, {"archived": True}), 404, "not_found")
    assert_error(m.patch_question(w.owner.token, w.id, qid, {"text": "새 글"}), 404, "not_found")
    assert_error(m.delete_question(w.owner.token, w.id, qid), 404, "not_found")
    assert await dump_database(auth_db) == before


def test_a_deleted_question_is_404_on_both_question_paths(m: Manage, w: MW) -> None:
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    assert_error(m.delete_question(w.owner.token, w.id, w.q(1)), 404, "not_found")
    assert_error(
        m.patch_question(w.owner.token, w.id, w.q(1), {"archived": False}), 404, "not_found"
    )
    assert_error(
        m.patch_question(w.owner.token, w.id, w.q(1), {"text": "되살림"}), 404, "not_found"
    )


def test_question_404_comes_before_invalid_body_and_every_409(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    missing = missing_uuid()
    assert_error(m.patch_question_raw(w.owner.token, w.id, missing, b"{"), 404, "not_found")
    assert_error(
        m.patch_question(w.owner.token, w.id, missing, {"text": "a", "archived": True}),
        404,
        "not_found",
    )
    clock.set(w.reveal_at)
    assert_error(m.patch_question(w.owner.token, w.id, missing, {"text": "a"}), 404, "not_found")
    assert_error(m.delete_question(w.owner.token, w.id, missing), 404, "not_found")


def test_all_question_404_cases_look_the_same(m: Manage, aapi: AnswerApi, w: MW) -> None:
    targets = _question_targets(aapi, m, w)
    rs = [m.delete_question(w.owner.token, w.id, q) for q in targets.values()]
    rs.append(m.delete_question(w.owner.token, missing_uuid(), w.q(0)))
    assert {(r.status_code, r.content) for r in rs} == {(404, rs[0].content)}
    assert rs[0].json() == {"error": "not_found"}
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))  # 이 시즌의 질문이면 된다


# ---------------------------------------------------------------- 본문


@pytest.mark.parametrize(
    "content",
    [b"{", b"[]", b'"title"', b"null", b"1", b""],
    ids=["broken", "array", "string", "null", "number", "empty"],
)
async def test_a_body_that_is_not_a_json_object_is_invalid_body_for_body_endpoints(
    m: Manage, w: MW, auth_db: Any, content: bytes
) -> None:
    before = await dump_database(auth_db)
    assert_error(m.rename_raw(w.owner.token, w.id, content), 400, "invalid_body")
    assert_error(m.add_question_raw(w.owner.token, w.id, content), 400, "invalid_body")
    assert_error(m.patch_question_raw(w.owner.token, w.id, w.q(0), content), 400, "invalid_body")
    assert await dump_database(auth_db) == before


def test_bodyless_endpoints_do_not_look_at_the_body(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    junk = b"{not json"
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1), content=junk))
    detail_ok(m._send("POST", f"/seasons/{w.id}/close", w.owner.token, content=junk))
    detail_ok(m._send("POST", f"/seasons/{w.id}/reopen", w.owner.token, content=junk))
    r = m._send("DELETE", f"/seasons/{w.id}", w.owner.token, content=junk)
    assert r.status_code == 204, r.text


def test_other_keys_in_the_body_are_ignored_and_do_not_change_the_result(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi)
    # #295: 질문 요청의 `zone`·`zone_index`는 무시하지 않으므로 여기에 넣지 않는다.
    extra = {
        "position": 99,
        "past_season_at": "2040-01-01T00:00:00Z",
        "id": missing_uuid(),
        "closed": True,
        "answer_phase": "after_reveal",
        "state": "deleted",
    }
    plain = make_mw(aapi)
    got = detail_ok(m.add_question(w.owner.token, w.id, {"text": "새 질문", **extra}), 201)
    want = detail_ok(m.add_question(plain.owner.token, plain.id, {"text": "새 질문"}), 201)
    [new_got] = [q for q in got["questions"] if q["text"] == "새 질문"]
    [new_want] = [q for q in want["questions"] if q["text"] == "새 질문"]
    assert {k: v for k, v in new_got.items() if k != "id"} == {
        k: v for k, v in new_want.items() if k != "id"
    }
    assert got["past_season_at"] == w.season["past_season_at"]
    assert got["closed"] is False
    renamed = detail_ok(m.rename(w.owner.token, w.id, {"title": "이름만", **extra}))
    assert renamed["title"] == "이름만"
    assert renamed["closed"] is False
    assert renamed["past_season_at"] == w.season["past_season_at"]
    edited = detail_ok(
        m.patch_question(
            w.owner.token, w.id, w.q(0), {"text": "고친 글", "position": 9, "closed": True}
        )
    )
    assert edited["questions"][0]["position"] == w.season["questions"][0]["position"]
    assert edited["questions"][0]["text"] == "고친 글"


# ---------------------------------------------------------------- 성공 응답 모양


def test_success_statuses_and_bodies_follow_the_contract(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    detail_ok(m.rename(w.owner.token, w.id, {"title": "새 이름"}))
    detail_ok(m.add_question(w.owner.token, w.id, {"text": "새 질문"}), 201)
    detail_ok(m.patch_question(w.owner.token, w.id, w.q(1), {"archived": True}))
    detail_ok(m.patch_question(w.owner.token, w.id, w.q(1), {"archived": False}))
    detail_ok(m.patch_question(w.owner.token, w.id, w.q(1), {"text": "고친 글"}))
    detail_ok(m.delete_question(w.owner.token, w.id, w.q(1)))
    detail_ok(m.close(w.owner.token, w.id))
    detail_ok(m.reopen(w.owner.token, w.id))
    r = m.delete_season(w.owner.token, w.id)
    assert r.status_code == 204, r.text
    assert r.content == b""


def test_every_success_response_is_the_same_as_reading_the_season_afterwards(
    m: Manage, aapi: AnswerApi
) -> None:
    w = make_mw(aapi)
    calls: list[Callable[[], httpx.Response]] = [
        lambda: m.rename(w.owner.token, w.id, {"title": "새 이름"}),
        lambda: m.add_question(w.owner.token, w.id, {"text": "새 질문"}),
        lambda: m.patch_question(w.owner.token, w.id, w.q(1), {"archived": True}),
        lambda: m.patch_question(w.owner.token, w.id, w.q(2), {"text": "고친 글"}),
        lambda: m.delete_question(w.owner.token, w.id, w.q(1)),
        lambda: m.close(w.owner.token, w.id),
        lambda: m.reopen(w.owner.token, w.id),
    ]
    for call in calls:
        r = call()
        assert r.status_code in (200, 201), r.text
        assert r.json()["season"] == detail_ok(aapi.get_season(w.owner.token, w.id))


# ---------------------------------------------------------------- 실패는 아무것도 바꾸지 않는다


async def test_failed_manage_requests_leave_the_database_unchanged(
    m: Manage, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    w = make_mw(aapi, ["하나", {"text": "공개일", "answer_phase": "after_reveal"}])
    guest = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    aapi.answer(guest, w.code, w.q(0), "손님 답")
    before = await dump_database(auth_db)
    for r in (
        m.rename(w.owner.token, w.id, {"title": ""}),
        m.add_question(w.owner.token, w.id, {"text": "하나"}),
        m.add_question(w.owner.token, w.id, {"text": "x" * 201}),
        m.edit_text(w.owner.token, w.id, w.q(0), "답 있는 질문"),
        m.archive(w.owner.token, w.id, w.q(0)),
        m.archive(w.owner.token, w.id, w.q(1)),
        m.delete_question(w.owner.token, w.id, w.q(0)),
        m.delete_question(w.owner.token, w.id, w.q(1)),
        m.delete_season(w.owner.token, w.id),
    ):
        assert r.status_code in (400, 409), r.text
    assert await dump_database(auth_db) == before
    clock.set(w.past_at)
    for r in (
        m.rename(w.owner.token, w.id, {"title": "늦은 이름"}),
        m.close(w.owner.token, w.id),
        m.reopen(w.owner.token, w.id),  # 열린 시즌이면 200(바뀌는 것 없음)
    ):
        assert r.status_code in (200, 409), r.text
    assert await dump_database(auth_db) == before


async def test_a_database_error_during_a_manage_request_is_503(
    m: Manage, w: MW, auth_db: Any
) -> None:
    from tests.acceptance.support import tables_renamed

    async with tables_renamed(auth_db):
        r = m.close(w.owner.token, w.id)
    assert_error(r, 503, "unavailable")


# ---------------------------------------------------------------- 쿼리 수 (8 이하)


def _counted(call: Callable[[], httpx.Response]) -> tuple[httpx.Response, int, list[str]]:
    with count_queries() as captured:
        r = call()
    return r, len(captured), [c.statement for c in captured]


def _assert_cap(call: Callable[[], httpx.Response], label: str, status: int) -> None:
    r, n, statements = _counted(call)
    assert r.status_code == status, (label, r.status_code, r.text)
    assert n <= CAP_MANAGE, f"{label}: 쿼리 {n}개 > {CAP_MANAGE}\n" + "\n---\n".join(statements)


@pytest.mark.parametrize("size", [1, 10], ids=["small", "large"])
def test_every_successful_manage_request_takes_at_most_8_queries(
    m: Manage, aapi: AnswerApi, clock: FakeClock, size: int
) -> None:
    # 만들기는 질문 1~10개(seasons 계약). large는 10개로 만들고 관리 API로 5개를 더해
    # 질문 행 15개로 키운다.
    w = make_mw(aapi, [f"질문 {i}" for i in range(min(size + 1, 10))])
    if size > 1:
        for i in range(5):
            r = m.add_question(w.owner.token, w.id, {"text": f"더한 질문 {i}"})
            assert r.status_code == 201, r.text
    for i in range(size * 3):
        guest = aapi.person(f"손님{i}{uuid.uuid4().hex[:6]}")
        aapi.answer(guest, w.code, w.q(0), f"답 {i}")
        if size > 1:
            aapi.answer(guest, w.code, w.q(1), f"둘째 답 {i}")
    aapi.answer(w.owner, w.code, w.q(0), "주인 답")
    if size > 1:
        aapi.answer(w.owner, w.code, w.q(1), "주인 둘째 답")
    last = len(w.season["questions"]) - 1  # 답이 없는 질문
    tok = w.owner.token
    _assert_cap(lambda: m.rename(tok, w.id, {"title": "이름"}), "rename", 200)
    _assert_cap(lambda: m.add_question(tok, w.id, {"text": "새 질문"}), "add", 201)
    _assert_cap(lambda: m.edit_text(tok, w.id, w.q(last), "고친 글"), "edit", 200)
    clock.set(w.reveal_at)  # 보이는 답 0 검사가 실제로 도는 때(공개 후)
    owner = aapi.relogin(w.owner)
    tok = owner.token
    if size > 1:
        _assert_cap(lambda: m.archive(tok, w.id, w.q(1)), "archive", 200)
        _assert_cap(lambda: m.unarchive(tok, w.id, w.q(1)), "unarchive", 200)
        _assert_cap(lambda: m.delete_question(tok, w.id, w.q(1)), "delete-question", 200)
    else:
        _assert_cap(lambda: m.delete_question(tok, w.id, w.q(1)), "delete-question", 200)
    _assert_cap(lambda: m.close(tok, w.id), "close", 200)
    other = make_mw(aapi)
    _assert_cap(lambda: m.close(other.owner.token, other.id), "close-2", 200)
    _assert_cap(lambda: m.reopen(other.owner.token, other.id), "reopen", 200)
    _assert_cap(lambda: m.delete_season(other.owner.token, other.id), "delete", 204)


# ---------------------------------------------------------------- 웹 세션


def test_a_cookie_manage_request_with_a_foreign_origin_is_403_before_404_and_400(
    web: WebApi,
) -> None:
    owner = web.web_login(nickname=f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner, ["하나", "둘"])
    sid, qid = season["id"], season["questions"][1]["id"]
    cases: list[tuple[str, str, object]] = [
        ("PATCH", f"/seasons/{sid}", {"title": "x"}),
        ("POST", f"/seasons/{sid}/questions", {"text": "x"}),
        ("PATCH", f"/seasons/{sid}/questions/{qid}", {"archived": True}),
        ("DELETE", f"/seasons/{sid}/questions/{qid}", None),
        ("POST", f"/seasons/{sid}/close", None),
        ("POST", f"/seasons/{sid}/reopen", None),
        ("DELETE", f"/seasons/{sid}", None),
    ]
    for method, path, body in cases:
        kw: dict[str, Any] = {} if body is None else {"json": body}
        assert_forbidden(web.send(method, path, cookie=owner.token, origin="https://evil.x", **kw))
        assert_forbidden(web.send(method, path, cookie=owner.token, x_client=None, **kw))
    assert_forbidden(
        web.send("PATCH", "/seasons/not-a-uuid", cookie=owner.token, content=b"{", origin=None)
    )
    r = web.send("PATCH", f"/seasons/{sid}", cookie=owner.token, json={"title": "웹 이름"})
    assert r.status_code == 200, r.text
    assert r.json()["season"]["title"] == "웹 이름"


def test_a_bearer_manage_request_is_not_csrf_checked(web: WebApi) -> None:
    owner = web.person(f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    r = web.send(
        "POST",
        f"/seasons/{season['id']}/close",
        bearer=owner.token,
        origin="https://evil.example",
        x_client=None,
    )
    assert r.status_code == 200, r.text


def test_manage_responses_are_not_cached(m: Manage, aapi: AnswerApi) -> None:
    w = make_mw(aapi)
    rs = [
        m.rename(w.owner.token, w.id, {"title": "x"}),
        m.add_question(w.owner.token, w.id, {"text": "y"}),
        m.archive(w.owner.token, w.id, w.q(1)),
        m.delete_question(w.owner.token, w.id, w.q(1)),
        m.close(w.owner.token, w.id),
        m.reopen(w.owner.token, w.id),
        m.close(None, w.id),
        m.delete_season(w.owner.token, w.id),
    ]
    assert [r.status_code for r in rs] == [200, 201, 200, 200, 200, 200, 401, 204]
    for r in rs:
        assert r.headers.get("cache-control") == "no-store", (r.status_code, r.headers)
