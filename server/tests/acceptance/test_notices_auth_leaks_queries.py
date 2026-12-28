"""계약: `docs/architecture/contracts/notifications.md`(#872) "공통", "절대 일어나면 안 되는 것",
"성능과 동시성"(쿼리 수), "공개 이름".

인증 쿼리는 comments 계약의 방식으로 센다: 같은 세션의, 인증 뒤 DB를 보지 않고 끝나는 요청의
쿼리 수다. 쓰기는 같은 경로의 `400 invalid_body`, 목록과 점은 UUID가 아닌 `GET` 한마디 요청을 쓴다.
목록과 점은 계정 행을 잠그지 않으므로(계약) 그 요청의 계정 잠금 문장은 빼고 센다.
`X-Account`는 `test_x_account.py`가 다섯 쓰기 모두를 본다.
"""

from __future__ import annotations

import importlib
import re
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import dump_database, phone_leak_forms, tables_renamed
from tests.acceptance.support_answers import (
    assert_error,
    assert_unauthorized,
    capture_app_sql,
    markers_in_rows,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_comments import CommentWorld, build_comment_world, marker
from tests.acceptance.support_errors import spy_logs
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_notices import (
    WRITES,
    NoticeApi,
    add_comment,
    as_notice_api,
    execute,
    hold,
    iso,
    seed_seasons,
)
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory
from tests.acceptance.test_auth_leaks import record_text

HOUR = timedelta(hours=1)
CAP_LIST = 3
READS: dict[str, Callable[[NoticeApi, str | None], httpx.Response]] = {
    "list": lambda a, t: a.notices(t),
    "dot": lambda a, t: a.dot(t),
}
PATHS = {
    "opened": "/me/notices/opened",
    "dismiss": "/me/notices/dismiss",
    "restore": "/me/notices/restore",
    "clear": "/me/notices/clear",
}


@pytest.fixture
def napi(web: WebApi) -> NoticeApi:
    return as_notice_api(web)


@pytest.fixture
def w(napi: NoticeApi) -> CommentWorld:
    w = build_comment_world(napi)
    w.open(w.reveal + HOUR)
    return w


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def _calls(napi: NoticeApi, token: str | None, body: object) -> dict[str, httpx.Response]:
    out = {name: call(napi, token) for name, call in READS.items()}
    out |= {name: call(napi, token, body) for name, call in WRITES.items()}
    out["seen-bad-path"] = napi.post_seen(token, "not-a-uuid", body)
    return out


def _valid(w: CommentWorld, comment_id: str) -> dict[str, tuple[str, dict[str, str]]]:
    """쓰기 다섯의 경로와, `a`의 기록을 바꾸는 본문."""
    now = iso(w.api.clock())
    return {
        "opened": (PATHS["opened"], {"opened_at": now}),
        "dismiss": (PATHS["dismiss"], {"kind": "comment", "id": w.a1, "at": now}),
        "restore": (PATHS["restore"], {"kind": "comment", "id": w.a1}),
        "clear": (PATHS["clear"], {"through": now}),
        "seen": (f"/answers/{w.a1}/comments/seen", {"comment_id": comment_id}),
    }


# ================================================================ 인증 순서


def test_without_a_session_every_endpoint_is_401_before_the_body_and_path(
    napi: NoticeApi, w: CommentWorld
) -> None:
    made = napi.write(w.b, w.a1, "한마디")
    for token in (None, "unknownTokenUnknownToken0123"):
        bodies: list[object] = [b"{", {}]
        for body in bodies:
            for r in _calls(napi, token, body).values():
                assert_unauthorized(r)
        assert_unauthorized(napi.post_seen(token, w.a1, {"comment_id": made["id"]}))


async def test_a_naive_clock_or_a_database_error_is_503_on_every_endpoint(
    napi: NoticeApi, web_app_factory: WebAppFactory, auth_db: Any
) -> None:
    me = napi.person("알림오류")
    naive = as_notice_api(web_app_factory(app_clock=NaiveClock()))
    for r in _calls(naive, me.token, {}).values():
        assert_error(r, 503, "unavailable")
    async with tables_renamed(auth_db):
        got = _calls(napi, me.token, {})
    for name, r in got.items():
        assert (r.status_code, r.json()) == (503, {"error": "unavailable"}), name


@pytest.mark.parametrize("origin", [None, "https://evil.example"], ids=["no-origin", "evil"])
async def test_a_cookie_write_from_a_bad_origin_is_403_and_writes_nothing(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, origin: str | None
) -> None:
    made = napi.write(w.b, w.a1, "한마디")
    cookie = napi.web_login(w.a.phone).token
    before = await dump_database(auth_db)
    for name, (path, body) in _valid(w, made["id"]).items():
        r = napi.send("POST", path, cookie=cookie, origin=origin, json=body)
        assert (r.status_code, r.json()) == (403, {"error": "forbidden"}), name
    assert await dump_database(auth_db) == before
    for path in ("/me/notices", "/me/notices/dot"):
        assert napi.send("GET", path, cookie=cookie, origin=origin).status_code == 200
    for name, (path, body) in _valid(w, made["id"]).items():
        r = napi.send("POST", path, cookie=cookie, origin=ORIGIN, json=body)
        assert r.status_code == 204, (name, r.text)


# ================================================================ 새는 것


async def test_no_answer_or_comment_body_is_read_or_returned_not_even_a_derived_value(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    visible, hidden = marker("notice-visible"), marker("notice-hidden")
    napi.write_spaced(w.b, w.a1, visible)
    made = napi.write_spaced(w.c, w.a1, hidden)
    napi.hide(w.a, made["id"], True)
    answer = marker("notice-answer")
    assert napi.patch_answer(w.a.token, w.a1, {"body": answer}).is_success
    with capture_app_sql() as captured:
        responses = [napi.notices(w.a.token), napi.dot(w.a.token)]
    secrets = {visible, hidden, answer}
    for r in responses:
        assert r.status_code == 200, r.text
        assert not [s for s in secrets if s in r.text]
        for p in w.people():
            assert p.user_id not in r.text
            assert not [f for f in phone_leak_forms(p.phone) if f in r.text]
        assert str(w.c.nickname) not in r.text, "숨긴 한마디를 쓴 사람"
        assert "seen_at" not in r.text
    assert markers_in_rows(await rerun_selects(auth_db, captured), secrets) == set()
    # 본문만 바꾸면 SELECT 결과가 하나도 바뀌지 않는다(길이, 해시, 일부분도 읽지 않는다)
    before = await rerun_selects_per_statement(auth_db, captured)
    assert before, "잡은 SELECT가 없다"
    await execute(auth_db, "UPDATE comments SET body = '~' || body || '!'")
    await execute(auth_db, "UPDATE answers SET body = '~' || body || '!'")
    assert await rerun_selects_per_statement(auth_db, captured) == before


def test_logs_have_no_account_id_nickname_body_invite_code_or_phone(
    napi: NoticeApi, w: CommentWorld
) -> None:
    body = marker("notice-log")
    made = napi.write(w.b, w.a1, body)
    valid = _valid(w, made["id"])
    with spy_logs() as spy:
        for p in (w.a, w.b):
            assert napi.notices(p.token).status_code == 200
            assert napi.dot(p.token).status_code == 200
            for name, (path, payload) in valid.items():
                want = 404 if name == "seen" and p is w.b else 204
                assert napi.send("POST", path, bearer=p.token, json=payload).status_code == want
        odd = {"kind": "comment", "id": w.b.nickname, "at": w.code}
        assert napi.post_notice(w.a.token, "dismiss", odd).status_code == 400
    # SQL 반향(엔진 DEBUG의 매개변수 줄)은 뺀다. 운영 로그에 나가지 않는다(server/README.md)
    logs = "\n".join(
        record_text(r) for r in spy.records if not r.name.startswith("sqlalchemy.engine")
    )
    assert logs, "잡은 로그가 없다"
    secrets = [body, w.code, w.code.replace("-", "")]
    for p in w.people():
        assert p.nickname is not None
        secrets += [p.user_id, p.user_id.replace("-", ""), p.nickname, *phone_leak_forms(p.phone)]
    assert not [s for s in secrets if s in logs]


# ================================================================ 쿼리 수


_LOCK = re.compile(r"\bFOR\s+(NO\s+KEY\s+)?(KEY\s+)?(UPDATE|SHARE)\b", re.IGNORECASE)


def _statements(call: Callable[[], httpx.Response], status: int) -> list[str]:
    with count_queries() as captured:
        r = call()
    assert r.status_code == status, (r.status_code, r.text)
    return [c.statement for c in captured]


@pytest.mark.parametrize("many", [False, True], ids=["one-row", "many-rows"])
async def test_the_list_takes_3_queries_and_everything_else_1_besides_auth(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, sessionmaker: Any, many: bool
) -> None:
    me, author = w.a, w.b
    if many:
        reveals = [w.reveal + i * timedelta(minutes=1) for i in range(70)]
        _, answers = await seed_seasons(sessionmaker, me, author, reveals, comments=True)
        w.open(w.reveal + timedelta(days=2))
        for i, answer in enumerate(answers[:20]):
            for j, writer in enumerate((w.b, w.c, w.owner)):
                at = napi.clock() - timedelta(minutes=3 * i + j)
                await add_comment(auth_db, answer, writer, at)
    cid = await add_comment(auth_db, w.a1, author, napi.clock())
    auth = _statements(lambda: napi.get_comments(me.token, "not-a-uuid"), 404)
    lock_free = [s for s in auth if not _LOCK.search(s)]
    assert lock_free, "세션 조회는 있어야 한다"
    found = _statements(lambda: napi.notices(me.token), 200)
    assert len(found) - len(lock_free) <= CAP_LIST, "\n---\n".join(found)
    found = _statements(lambda: napi.dot(me.token), 200)
    assert len(found) - len(lock_free) <= 1, "\n---\n".join(found)
    assert len(napi.rows(me)) == (100 if many else 2)
    for name, (path, body) in _valid(w, cid).items():

        def send(payload: object, to: str = path) -> httpx.Response:
            return napi.send("POST", to, bearer=me.token, json=payload)

        only_auth = _statements(lambda send=send: send([]), 400)  # type: ignore[misc]
        assert len(only_auth) <= len(lock_free) + 1, (name, only_auth)
        for _ in range(2):
            found = _statements(lambda send=send, body=body: send(body), 204)  # type: ignore[misc]
            assert len(found) - len(only_auth) <= 1, (name, "\n---\n".join(found))


async def test_the_list_and_the_dot_do_not_wait_for_a_lock_on_my_account_row(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    lock = "SELECT id FROM users WHERE id = :u FOR UPDATE"
    async with hold(auth_db, lock, u=uuid.UUID(w.a.user_id)):
        assert napi.notices(w.a.token).status_code == 200
        assert napi.dot(w.a.token).status_code == 200


# ================================================================ 공개 이름


def test_the_feature_package_and_models_have_the_contract_names() -> None:
    notices = importlib.import_module("app.features.notices")
    paths = {getattr(r, "path", "") for r in notices.notices_router.routes}
    assert {"/me/notices", "/me/notices/dot", *PATHS.values()} <= paths
    assert "/answers/{answer_id}/comments/seen" in paths
    service = importlib.import_module("app.features.notices.service")
    for name in (
        "list_notices",
        "has_new_notice",
        "mark_opened",
        "mark_comments_seen",
        "dismiss_row",
        "restore_row",
        "clear_rows",
    ):
        assert callable(getattr(service, name)), name
    models = importlib.import_module("app.db.models")
    assert models.CommentSeen.__tablename__ == "comment_seen"
    assert models.NoticeAnswerDismissal.__tablename__ == "notice_answer_dismissals"
    assert models.NoticeSeasonDismissal.__tablename__ == "notice_season_dismissals"
    assert hasattr(models.User, "notices_opened_at")
    assert hasattr(models.User, "notices_cleared_through")
