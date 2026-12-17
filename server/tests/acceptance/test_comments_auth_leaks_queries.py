"""계약: `docs/architecture/contracts/comments.md`(#481) "공통", "경계와 오류", "성능과 동시성".

- 인증은 경로의 다른 검사보다 먼저다: CSRF `403` → 헤더 없음 `401` → naive `clock` `503` →
  세션 조회 DB 오류 `503`, 모르는 토큰 `401` → 엔드포인트별 검사(UUID 아님 `404` 등).
- 오류 본문은 `{"error": "<코드>"}` 하나의 키.
- 오류 메시지·로그에 한마디 본문, 번호가 나오지 않는다.
- `GET` 쿼리 수: 한마디 수와 상관없이 일정하고, 인증 쿼리를 빼고 많아야 4개.
  인증 쿼리 수는 "UUID가 아니면 DB를 보지 않고 `404`"인 요청에서 잰다(그 요청의 쿼리는 모두 인증).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import phone_leak_forms, tables_renamed
from tests.acceptance.support_answers import assert_error, assert_unauthorized
from tests.acceptance.support_comments import (
    MAX_BODY,
    RATE,
    CommentApi,
    CommentWorld,
    as_comment_api,
    build_comment_world,
    comment_count,
    marker,
)
from tests.acceptance.support_errors import spy_logs
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory
from tests.acceptance.test_auth_leaks import record_text

CAP_GET_WITHOUT_AUTH = 4
NOT_UUIDS = ["not-a-uuid", "1234"]

Call = Callable[[CommentApi, str | None, str], httpx.Response]


def _get(a: CommentApi, t: str | None, path: str) -> httpx.Response:
    return a.get_comments(t, path)


def _post(a: CommentApi, t: str | None, path: str) -> httpx.Response:
    return a.post_comment(t, path, {"body": "x"})


def _delete(a: CommentApi, t: str | None, path: str) -> httpx.Response:
    return a.delete_comment(t, path)


def _patch(a: CommentApi, t: str | None, path: str) -> httpx.Response:
    return a.patch_comment(t, path, {"is_hidden": True})


CALLS: dict[str, Call] = {"get": _get, "post": _post, "delete": _delete, "patch": _patch}


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


# ================================================================ 인증 순서


@pytest.mark.parametrize("name", sorted(CALLS))
@pytest.mark.parametrize("path", NOT_UUIDS)
def test_without_a_session_every_endpoint_is_401_even_with_a_bad_path(
    capi: CommentApi, name: str, path: str
) -> None:
    assert_unauthorized(CALLS[name](capi, None, path))
    assert_unauthorized(CALLS[name](capi, "unknownTokenUnknownToken0123", path))


@pytest.mark.parametrize("name", sorted(CALLS))
def test_without_a_session_a_real_answer_or_comment_is_still_401(
    capi: CommentApi, w: CommentWorld, name: str
) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    target = w.a1 if name in ("get", "post") else made["id"]
    assert_unauthorized(CALLS[name](capi, None, target))


@pytest.mark.parametrize("name", sorted(CALLS))
def test_with_a_naive_clock_a_well_formed_token_makes_a_bad_path_503(
    capi: CommentApi, web_app_factory: WebAppFactory, name: str
) -> None:
    me = capi.person(f"나이브{name}")
    naive = as_comment_api(web_app_factory(app_clock=NaiveClock()))
    for path in NOT_UUIDS:
        r = CALLS[name](naive, me.token, path)
        assert_error(r, 503, "unavailable")
        assert_unauthorized(CALLS[name](naive, None, path))


async def test_a_database_error_during_the_session_lookup_makes_bad_paths_503(
    capi: CommentApi, auth_db: Any
) -> None:
    me = capi.person("디비오류한마디")
    async with tables_renamed(auth_db):
        got = {name: call(capi, me.token, "not-a-uuid") for name, call in CALLS.items()}
    for name, r in got.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
    for call in CALLS.values():
        assert_error(call(capi, me.token, "not-a-uuid"), 404, "not_found")


@pytest.mark.parametrize("name", ["post", "delete", "patch"])
@pytest.mark.parametrize("origin", [None, "https://evil.example"], ids=["no-origin", "evil"])
async def test_a_cookie_request_from_a_bad_origin_is_403_before_anything_else(
    capi: CommentApi, w: CommentWorld, auth_db: Any, name: str, origin: str | None
) -> None:
    w.open()
    made = capi.write(w.c, w.a1, "csrf 대상")
    b = capi.web_login(w.b.phone)
    a = capi.web_login(w.a.phone)
    method = {"post": "POST", "delete": "DELETE", "patch": "PATCH"}[name]
    who = {"post": b, "delete": capi.web_login(w.c.phone), "patch": a}[name]
    real = f"/answers/{w.a1}/comments" if name == "post" else f"/comments/{made['id']}"
    bad = "/answers/not-a-uuid/comments" if name == "post" else "/comments/not-a-uuid"
    body = {"body": "csrf"} if name == "post" else {"is_hidden": True}
    for path in (real, bad):
        r = capi.send(method, path, cookie=who.token, origin=origin, json=body)
        assert r.status_code == 403, (path, r.text)
        assert r.json() == {"error": "forbidden"}
    assert await comment_count(auth_db) == 1
    [item] = capi.comments_ok(w.a, w.a1)
    assert item["is_hidden"] is False
    # 대조군: 허용 출처면 통과한다.
    r = capi.send(method, real, cookie=who.token, origin=ORIGIN, json=body)
    assert r.status_code in (200, 201, 204), r.text


def test_a_cookie_get_from_a_bad_origin_is_not_403(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    b = capi.web_login(w.b.phone)
    r = capi.send("GET", f"/answers/{w.a1}/comments", cookie=b.token, origin="https://evil.example")
    assert r.status_code == 200, r.text


# ================================================================ 오류 본문·로그에 본문·번호 없음


def test_every_error_body_has_exactly_one_error_key(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = capi.write(w.b, w.a1, "x")
    responses = [
        capi.get_comments(w.stranger.token, w.a1),
        capi.post_comment(w.stranger.token, w.a1, {"body": "x"}),
        capi.post_comment(w.b.token, str(uuid.uuid4()), {"body": "x"}),
        capi.post_comment(w.b.token, w.a1, {"body": ""}),
        capi.post_comment_raw(w.b.token, w.a1, b"{"),
        capi.delete_comment(w.a.token, made["id"]),
        capi.patch_comment(w.b.token, made["id"], {"is_hidden": True}),
        capi.patch_comment(w.a.token, made["id"], {"is_hidden": "yes"}),
    ]
    for r in responses:
        assert r.status_code >= 400, r.text
        body = r.json()
        assert set(body) == {"error"} and isinstance(body["error"], str), body


def test_no_comment_body_or_phone_number_reaches_errors_or_logs(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    ok_secret = marker("log-ok")
    long_secret = marker("log-too-long")
    too_long = long_secret + "가" * (MAX_BODY + 1 - len(long_secret))
    stranger_secret = marker("log-stranger")
    own_secret = marker("log-own")
    with spy_logs() as spy:
        made = capi.write(w.b, w.a1, ok_secret)
        responses = [
            capi.post_comment(w.b.token, w.a1, {"body": too_long}),
            capi.post_comment(w.stranger.token, w.a1, {"body": stranger_secret}),
            capi.post_comment(w.a.token, w.a1, {"body": own_secret}),
            capi.get_comments(w.stranger.token, w.a1),
            capi.get_comments(w.a.token, w.a1),
            capi.patch_comment(w.a.token, made["id"], {"is_hidden": True}),
            capi.patch_comment(w.c.token, made["id"], {"is_hidden": True}),
            capi.delete_comment(w.c.token, made["id"]),
            capi.delete_comment(w.b.token, made["id"]),
        ]
        for i in range(RATE):
            capi.write(w.c, w.answers["b1"], f"채움 {i}")
        responses.append(capi.post_comment(w.c.token, w.answers["b1"], {"body": own_secret}))
    assert responses[-1].status_code == 429, responses[-1].text
    errors = [r for r in responses if r.status_code >= 400]
    assert len(errors) >= 6
    for r in errors:
        for s in (ok_secret, long_secret, stranger_secret, own_secret):
            assert s not in r.text
    # SQLAlchemy 엔진의 SQL 반향(`sqlalchemy.engine`, DEBUG로 낮췄을 때만 나오는 매개변수 줄)은
    # 뺀다. INSERT의 매개변수에 본문이 있는 것은 저장 자체다. 그 밖의 모든 로거를 본다.
    logs = "\n".join(
        record_text(r) for r in spy.records if not r.name.startswith("sqlalchemy.engine")
    )
    for s in (ok_secret, long_secret, stranger_secret, own_secret):
        assert s not in logs, s
        assert s.split("-")[-1] not in logs, s
    for p in w.people():
        for form in phone_leak_forms(p.phone):
            assert form not in logs, form


def test_the_stranger_403_response_has_no_comment_body_anywhere(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    secrets_ = [marker(f"stranger-{i}") for i in range(3)]
    for s in secrets_:
        capi.write(w.b, w.a1, s)
    for r in (
        capi.get_comments(w.stranger.token, w.a1),
        capi.post_comment(w.stranger.token, w.a1, {"body": "x"}),
    ):
        assert_error(r, 403, "not_participant")
        raw = r.content.decode() + str(sorted(r.headers.items()))
        for s in secrets_:
            assert s not in raw


# ================================================================ 쿼리 수


def _auth_only_queries(capi: CommentApi, token: str) -> int:
    with count_queries() as captured:
        r = capi.get_comments(token, "not-a-uuid")
    assert_error(r, 404, "not_found")
    return len(captured)


def _get_queries(capi: CommentApi, token: str, answer_id: str) -> int:
    with count_queries() as captured:
        r = capi.get_comments(token, answer_id)
    assert r.status_code == 200, r.text
    return len(captured)


def test_get_takes_the_same_small_number_of_queries_whatever_the_comment_count(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    auth = _auth_only_queries(capi, w.owner.token)
    cap = auth + CAP_GET_WITHOUT_AUTH
    empty = _get_queries(capi, w.owner.token, w.a1)
    assert empty <= cap, (empty, cap)
    first = capi.write(w.b, w.a1, "첫")
    one = {p.nickname: _get_queries(capi, p.token, w.a1) for p in (w.owner, w.a, w.b)}
    for i in range(19):
        capi.write_spaced(w.b, w.a1, f"비 {i}")
    for i in range(20):
        capi.write_spaced(w.c, w.a1, f"씨 {i}")
    capi.hide(w.a, first["id"], True)
    many = {p.nickname: _get_queries(capi, p.token, w.a1) for p in (w.owner, w.a, w.b)}
    assert len(capi.comments_ok(w.a, w.a1)) == 40
    for name in one:
        assert one[name] <= cap, (name, one[name], cap)
        assert many[name] == one[name], (name, one[name], many[name])
