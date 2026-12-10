"""계약: `docs/architecture/contracts/accounts-delete.md` `POST /me/delete/kakao`,
"다른 로그인 방법", "삭제 뒤의 동작", "경계와 오류", "대표 결정 (#30)" (연결 끊기 A).

- 검사 순서: 준비 안 됨·카카오 꺼짐 `503` → CSRF `403`(Bearer여도) → 인증 `401` → 번호 계정이면
  `409 wrong_login_method` → 본문 `400 invalid_body` →
  state(목적 `account_delete`) `400 invalid_state`
  → `code` 형식 `400 invalid_code` → `kakao_client.login(code)` 한 번(`KakaoCodeRejected` → `400
  invalid_code`, 그 밖 → `503`) → 삭제 트랜잭션.
- 삭제 트랜잭션: 받은 회원번호의 `kakao_hash`가 세션 계정의 것과 다르면 `400 kakao_mismatch`이고
  아무것도 바꾸지 않는다(세션 그대로, 세션 쿠키 `Set-Cookie` 없음, 그 회원번호의 계정을 찾거나
  만들지 않음, 그 계정이 있든 없든 같은 응답). 같으면 `POST /me/delete` 성공 1-6과 같다.
- 성공 `204`(본문 없음) + 세션 쿠키 지우기 + state 쿠키 지우기. 커밋 뒤 응답 전에
  `kakao_client.unlink(<그 요청의 access_token>)`을 정확히 한 번. 실패해도 `204`, 다시 시도 없음,
  `app` 아래 `WARNING` 한 줄(예외 종류 이름과 reason만). `204`가 아니면 `unlink`를 부르지 않는다.
- `204`이면 `account_deleted` 이벤트 하나. 이 엔드포인트에는 `429`가 없다.
"""

from __future__ import annotations

import logging
import secrets
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from functools import partial
from typing import Any

import pytest

# isort: split
from app.db.models import Season, User

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    RecordingSender,
    count_rows,
    dump_database,
    run_concurrently,
)
from tests.acceptance.support_answers import (
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
)
from tests.acceptance.support_delete import (
    SEC,
    account_footprint,
    footprint_left,
    season_row,
    user_row,
)
from tests.acceptance.support_errors import assert_one_app_line, spy_logs
from tests.acceptance.support_kakao import (
    FakeKakao,
    KakaoAppFactory,
    KakaoPerson,
    KakaoWeb,
    assert_no_state_cookie,
    assert_state_cleared,
    expected_kakao_hash,
    kakao_module,
    new_kakao_id,
    session_value,
    user_ids_with_kakao_hash,
)
from tests.acceptance.support_lines import (
    EVENT_BASE_KEYS,
    assert_no_events,
    assert_one_event,
    capture_lines,
    commit_fails,
)
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_web import (
    ORIGIN,
    assert_cleared_cookie,
    assert_forbidden,
    assert_no_session_cookie,
)


def mark(name: str) -> str:
    return f"KD-{name}-{secrets.token_hex(6)}"


# ---------------------------------------------------------------- 세계


@dataclass
class World:
    me: KakaoPerson
    me_second_token: str
    other: Person  # 번호 계정
    other_kakao: KakaoPerson
    s_del: dict[str, Any]  # 내 시즌, 내 답만 → 지울 시즌
    s_keep: dict[str, Any]  # 내 시즌, 남의 답 있음 → 남길 시즌
    s_theirs: dict[str, Any]  # 남의 시즌, 내 답
    my_bodies: list[str] = field(default_factory=list)
    other_bodies: list[str] = field(default_factory=list)


async def build(w: KakaoWeb) -> World:
    me = w.sign_in(nickname=f"카{secrets.token_hex(3)}")
    w.clock.advance(60 * SEC)
    second = w.sign_in(me.kakao_id).token  # 같은 카카오 계정의 다른 기기 세션
    other = w.person(f"번{secrets.token_hex(3)}")
    other_kakao = w.sign_in(nickname=f"딴{secrets.token_hex(3)}")
    qs: list[Any] = ["앞 하나", "앞 둘"]
    world = World(
        me=me,
        me_second_token=second,
        other=other,
        other_kakao=other_kakao,
        s_del=w.new_season(me, qs, title="카카오 지울 시즌"),
        s_keep=w.new_season(me, qs, title="카카오 남길 시즌"),
        s_theirs=w.new_season(other, qs, title="남의 시즌"),
    )
    for season in (world.s_del, world.s_keep, world.s_theirs):
        body = mark("mine")
        w.answer(me, season["invite_code"], season["questions"][0]["id"], body)
        world.my_bodies.append(body)
    for season, who in ((world.s_keep, other), (world.s_theirs, other_kakao)):
        body = mark("theirs")
        w.answer(who, season["invite_code"], season["questions"][1]["id"], body)
        world.other_bodies.append(body)
    return world


@pytest.fixture(scope="module")
async def kw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[World]]:
    fake = FakeKakao()

    def api(client: Any, clock: FakeClock, sender: RecordingSender) -> KakaoWeb:
        return KakaoWeb(client, clock, sender, fake)

    async def make_world(kit: WorldKit) -> World:
        return await build(kit.api)

    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("WEB_ORIGINS", ORIGIN)
        async with save_world(
            engine, sessionmaker, api, make_world, app_kwargs={"kakao_client": fake}
        ) as saved:
            yield saved


@pytest.fixture
async def kw(
    kw_saved: SavedWorld[World],
    kweb: KakaoWeb,
    make: Factory,
    auth_db: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> World:
    return await kw_saved.load(WorldKit(kweb, make, auth_db, clock, sender))


# ---------------------------------------------------------------- 성공


@pytest.mark.parametrize("via", ["cookie", "bearer"])
def test_confirmed_kakao_delete_is_204_with_no_body_clearing_session_and_state_cookies(
    kweb: KakaoWeb, kw: World, via: str
) -> None:
    r, _ = kweb.confirm_delete(kw.me, via=via)
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert_cleared_cookie(r)
    assert_state_cleared(r)
    assert len(r.headers.get_list("set-cookie")) == 2


async def test_kakao_delete_removes_the_account_row_my_answers_and_seasons_like_me_delete(
    kweb: KakaoWeb, kw: World, auth_db: Any
) -> None:
    r, _ = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    assert await user_row(auth_db, kw.me.user_id) is None
    assert await season_row(auth_db, kw.s_del["id"]) is None
    kept = await season_row(auth_db, kw.s_keep["id"])
    assert kept is not None and kept["owner_user_id"] is None
    assert kept["title"] == "카카오 남길 시즌"
    theirs = await season_row(auth_db, kw.s_theirs["id"])
    assert theirs is not None and str(theirs["owner_user_id"]) == kw.other.user_id
    dump, _ = await dump_database(auth_db)
    for body in kw.my_bodies:
        assert body not in dump
    for body in kw.other_bodies:
        assert body in dump
    for p in (kw.other, kw.other_kakao):
        assert await user_row(auth_db, p.user_id) is not None


async def test_after_kakao_delete_no_trace_of_the_account_including_kakao_hash_remains(
    kweb: KakaoWeb, kw: World, auth_db: Any
) -> None:
    fp = await account_footprint(auth_db, kw.me.user_id, my_answer_bodies=kw.my_bodies)
    assert fp.named.get("kakao_hash") == expected_kakao_hash(kw.me.kakao_id)
    r, _ = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    assert await footprint_left(auth_db, fp) == []


def test_after_kakao_delete_every_session_of_the_account_is_401(kweb: KakaoWeb, kw: World) -> None:
    r, _ = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    for token in (kw.me.token, kw.me_second_token):
        assert_unauthorized(kweb.me(token))
        assert_unauthorized(kweb.list_seasons(token))
    assert kweb.me(kw.other.token).status_code == 200
    assert kweb.me(kw.other_kakao.token).status_code == 200


async def test_logging_in_again_with_the_same_kakao_after_delete_makes_a_new_empty_account(
    kweb: KakaoWeb, kw: World, auth_db: Any
) -> None:
    r, _ = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    again = kweb.login_with(kw.me.kakao_id)
    assert again.status_code == 200, again.text
    body = again.json()
    assert body["is_new_user"] is True
    assert body["user"]["id"] != kw.me.user_id
    row = await user_row(auth_db, body["user"]["id"])
    assert row is not None and row["nickname"] is None
    assert row["kakao_hash"] == expected_kakao_hash(kw.me.kakao_id)
    assert kweb.seasons_all(session_value(again)) == []


# ---------------------------------------------------------------- 연결 끊기 (대표 결정 A)


def test_kakao_delete_unlinks_once_with_the_access_token_of_this_request(
    kweb: KakaoWeb, kw: World
) -> None:
    r, access = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    assert kweb.kakao.unlinked == [access]


@pytest.mark.parametrize(
    ("make_error", "type_name", "reason"),
    [
        (lambda k: k.KakaoError("http_status"), "KakaoError", "http_status"),
        (lambda k: k.KakaoError("timeout"), "KakaoError", "timeout"),
        (lambda k: RuntimeError("unlink-secret-message"), "RuntimeError", None),
    ],
    ids=["http_status", "timeout", "runtime_error"],
)
async def test_a_failed_unlink_still_answers_204_keeps_the_deletion_and_warns_once(
    kweb: KakaoWeb, kw: World, auth_db: Any, make_error: Any, type_name: str, reason: str | None
) -> None:
    kweb.kakao.unlink_error = make_error(kakao_module())
    with spy_logs() as spy:
        r, access = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    assert_cleared_cookie(r)
    assert kweb.kakao.unlinked == [access], "다시 시도하지 않는다"
    assert await user_row(auth_db, kw.me.user_id) is None
    rec = assert_one_app_line(
        spy,
        level=logging.WARNING,
        type_names={type_name},
        forbidden=["unlink-secret-message", access, str(kw.me.kakao_id)],
    )
    if reason is not None:
        assert reason in rec.getMessage()


# ---------------------------------------------------------------- 다른 카카오 계정 (kakao_mismatch)


async def test_confirming_with_another_kakao_account_is_400_kakao_mismatch_and_changes_nothing(
    kweb: KakaoWeb, kw: World, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    r, _ = kweb.confirm_delete(kw.me, kakao_id=new_kakao_id())
    assert_error(r, 400, "kakao_mismatch")
    assert_no_session_cookie(r)
    assert_state_cleared(r)
    assert await dump_database(auth_db) == before
    assert kweb.kakao.unlinked == []
    assert kweb.me(kw.me.token).status_code == 200, "로그아웃되지 않는다"


async def test_kakao_mismatch_with_a_member_id_that_has_our_account_leaves_that_account_alone(
    kweb: KakaoWeb, kw: World, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    r, _ = kweb.confirm_delete(kw.me, kakao_id=kw.other_kakao.kakao_id)
    assert_error(r, 400, "kakao_mismatch")
    assert_no_session_cookie(r)
    assert await dump_database(auth_db) == before
    assert kweb.me(kw.other_kakao.token).status_code == 200
    assert kweb.me(kw.me.token).json()["user"]["id"] == kw.me.user_id
    assert kweb.kakao.unlinked == []


def test_kakao_mismatch_response_is_the_same_whether_or_not_we_have_that_member_id(
    kweb: KakaoWeb, kw: World
) -> None:
    known, _ = kweb.confirm_delete(kw.me, kakao_id=kw.other_kakao.kakao_id)
    unknown, _ = kweb.confirm_delete(kw.me, kakao_id=new_kakao_id())
    assert comparable(known) == comparable(unknown)


async def test_kakao_mismatch_does_not_create_an_account_for_the_member_id(
    kweb: KakaoWeb, kw: World, auth_db: Any
) -> None:
    stranger = new_kakao_id()
    users = await count_rows(auth_db, User)
    r, _ = kweb.confirm_delete(kw.me, kakao_id=stranger)
    assert_error(r, 400, "kakao_mismatch")
    assert await user_ids_with_kakao_hash(auth_db, expected_kakao_hash(stranger)) == []
    assert await count_rows(auth_db, User) == users


# ---------------------------------------------------------------- 이벤트


def test_kakao_delete_204_leaves_one_account_deleted_event_without_the_account_id(
    kweb: KakaoWeb, kw: World
) -> None:
    with capture_lines() as cap:
        r, _ = kweb.confirm_delete(kw.me)
    assert r.status_code == 204, r.text
    e = assert_one_event(cap, "account_deleted")
    assert set(e) == EVENT_BASE_KEYS
    assert e["platform"] == "web"
    assert all(kw.me.user_id not in ln.text for ln in cap.lines())


def test_kakao_mismatch_leaves_no_event(kweb: KakaoWeb, kw: World) -> None:
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("account_delete")
    with capture_lines() as cap:
        r = kweb.delete_kakao(code, s.state, s.cookie, session=kw.me.token)
    assert_error(r, 400, "kakao_mismatch")
    assert_no_events(cap)


# ---------------------------------------------------------------- 검사 순서


def _delete_request(w: KakaoWeb, p: Person, **kw: Any) -> Any:
    code = w.kakao.grant(getattr(p, "kakao_id", new_kakao_id()))
    s = w.begin("account_delete")
    return w.delete_kakao(code, s.state, s.cookie, **kw)


CSRF_CASES: dict[str, dict[str, Any]] = {
    "bearer_no_origin": {"origin": None, "use": "bearer"},
    "bearer_no_x_client": {"x_client": None, "use": "bearer"},
    "cookie_other_origin": {"origin": "https://evil.example.com", "use": "cookie"},
    "cookie_no_x_client": {"x_client": None, "use": "cookie"},
}


@pytest.mark.parametrize("case", list(CSRF_CASES.values()), ids=list(CSRF_CASES))
async def test_kakao_delete_failing_csrf_is_403_even_for_bearer_and_changes_nothing(
    kweb: KakaoWeb, auth_db: Any, case: dict[str, Any]
) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    kw_ = {k: v for k, v in case.items() if k != "use"}
    auth = {"bearer": p.token} if case["use"] == "bearer" else {"session": p.token}
    before = await dump_database(auth_db)
    r = _delete_request(kweb, p, **auth, **kw_)
    assert_forbidden(r)
    assert_no_state_cookie(r)
    assert kweb.kakao.codes == [] and kweb.kakao.unlinked == []
    assert await dump_database(auth_db) == before


def test_csrf_403_comes_before_401(kweb: KakaoWeb) -> None:
    s = kweb.begin("account_delete")
    r = kweb.delete_kakao("c", s.state, s.cookie, origin=None)
    assert_forbidden(r)


@pytest.mark.parametrize("how", ["none", "unknown_bearer", "unknown_cookie", "basic"])
def test_kakao_delete_without_a_valid_session_is_401_and_clears_the_state_cookie(
    kweb: KakaoWeb, how: str
) -> None:
    extra: dict[str, Any] = {
        "none": {},
        "unknown_bearer": {"bearer": "x" * 43},
        "unknown_cookie": {"session": "x" * 43},
        "basic": {"authorization": "Basic eDp5"},
    }[how]
    r = _delete_request(kweb, Person("", "", ""), **extra)
    assert_unauthorized(r)
    assert_state_cleared(r)
    assert kweb.kakao.codes == []
    if how == "unknown_cookie":
        assert_cleared_cookie(r)


def test_401_comes_before_the_body_check(kweb: KakaoWeb) -> None:
    s = kweb.begin("account_delete")
    r = kweb.delete_kakao(None, None, s.cookie, content=b"{")
    assert_unauthorized(r)


@pytest.mark.parametrize("variant", ["valid", "broken_body", "bad_state"])
async def test_a_phone_account_is_409_wrong_login_method_without_calling_kakao(
    kweb: KakaoWeb, auth_db: Any, variant: str
) -> None:
    p = kweb.web_login(nickname=f"번{secrets.token_hex(3)}")
    code = kweb.kakao.grant(new_kakao_id())
    s = kweb.begin("account_delete")
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        if variant == "valid":
            r = kweb.delete_kakao(code, s.state, s.cookie, session=p.token)
        elif variant == "broken_body":
            r = kweb.delete_kakao(None, None, s.cookie, session=p.token, content=b"{")
        else:
            r = kweb.delete_kakao(code, "wrong", None, session=p.token)
    assert_error(r, 409, "wrong_login_method")
    assert_state_cleared(r)
    assert_no_session_cookie(r)
    assert kweb.kakao.codes == [] and kweb.kakao.unlinked == []
    assert await dump_database(auth_db) == before
    assert spy.app_at_least_warning() == []
    assert kweb.me(p.token).status_code == 200


@pytest.mark.parametrize(
    "raw", [b"{", b"[]", b'"code"', b"null"], ids=["broken", "list", "string", "null"]
)
def test_a_body_that_is_not_a_json_object_is_400_invalid_body(kweb: KakaoWeb, raw: bytes) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    s = kweb.begin("account_delete")
    r = kweb.delete_kakao(None, None, s.cookie, session=p.token, content=raw)
    assert_error(r, 400, "invalid_body")
    assert_state_cleared(r)
    assert kweb.kakao.codes == []


@pytest.mark.parametrize(
    "case", ["no_cookie", "other_state", "purpose_login", "state_number", "state_missing"]
)
async def test_a_state_that_does_not_match_is_400_invalid_state_without_calling_kakao(
    kweb: KakaoWeb, auth_db: Any, case: str
) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    code = kweb.kakao.grant(p.kakao_id)
    s = kweb.begin("login" if case == "purpose_login" else "account_delete")
    before = await dump_database(auth_db)
    if case == "no_cookie":
        r = kweb.delete_kakao(code, s.state, None, bearer=p.token)
    elif case == "other_state":
        r = kweb.delete_kakao(code, "B" * 43, s.cookie, bearer=p.token)
    elif case == "state_number":
        r = kweb.delete_kakao(code, 7, s.cookie, bearer=p.token)
    elif case == "state_missing":
        r = kweb.delete_kakao(None, None, s.cookie, bearer=p.token, body={"code": code})
    else:
        r = kweb.delete_kakao(code, s.state, s.cookie, bearer=p.token)
    assert_error(r, 400, "invalid_state")
    assert_state_cleared(r)
    assert kweb.kakao.codes == []
    assert await dump_database(auth_db) == before


@pytest.mark.parametrize(
    "code",
    ["", "a" * 513, "a b", "코드", 12, None],
    ids=["empty", "513", "space", "hangul", "int", "null"],
)
def test_a_code_with_the_wrong_format_is_400_invalid_code_without_calling_kakao(
    kweb: KakaoWeb, code: Any
) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    s = kweb.begin("account_delete")
    r = kweb.delete_kakao(code, s.state, s.cookie, session=p.token)
    assert_error(r, 400, "invalid_code")
    assert_state_cleared(r)
    assert kweb.kakao.codes == []


def test_the_checks_before_kakao_take_at_most_2_sql_statements(kweb: KakaoWeb) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    s = kweb.begin("account_delete")
    with count_queries() as sql:
        r = kweb.delete_kakao("", s.state, s.cookie, session=p.token)
    assert_error(r, 400, "invalid_code")
    assert len(sql) <= 2, [c.statement for c in sql]


async def test_a_code_rejected_by_kakao_is_400_invalid_code_deletes_nothing_and_warns_nothing(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    code = kweb.kakao.grant_error(kakao_module().KakaoCodeRejected())
    s = kweb.begin("account_delete")
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        r = kweb.delete_kakao(code, s.state, s.cookie, session=p.token)
    assert_error(r, 400, "invalid_code")
    assert_state_cleared(r)
    assert kweb.kakao.codes == [code] and kweb.kakao.unlinked == []
    assert await dump_database(auth_db) == before
    # 명확화(66399fb): 코드 거절에는 `app` 아래 WARNING이 없다.
    assert spy.app_at_least_warning() == [], [r.getMessage() for r in spy.app_at_least_warning()]


async def test_a_kakao_error_is_503_deletes_nothing_and_does_not_unlink(
    kakao_app_factory: KakaoAppFactory, auth_db: Any
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    p = w.sign_in()
    code = w.kakao.grant_error(kakao_module().KakaoError("connect"))
    s = w.begin("account_delete")
    before = await dump_database(auth_db)
    with spy_logs() as spy:
        r = w.delete_kakao(code, s.state, s.cookie, session=p.token)
    assert_error(r, 503, "unavailable")
    assert_state_cleared(r)
    assert w.kakao.unlinked == []
    assert await dump_database(auth_db) == before
    rec = assert_one_app_line(
        spy, level=logging.WARNING, type_names={"KakaoError"}, forbidden=[code, s.state]
    )
    assert "connect" in rec.getMessage()


async def test_a_failure_in_the_delete_transaction_is_503_changes_nothing_and_does_not_unlink(
    kakao_app_factory: KakaoAppFactory, auth_db: Any
) -> None:
    w = kakao_app_factory(raise_server_exceptions=False)
    p = w.sign_in(nickname=f"실{secrets.token_hex(3)}")
    w.new_season(p, ["질문"], title="남아야 할 시즌")
    before = await dump_database(auth_db)
    async with commit_fails(auth_db):
        with capture_lines() as cap:
            r, _ = w.confirm_delete(p)
    assert_error(r, 503, "unavailable")
    assert_no_session_cookie(r)
    assert w.kakao.unlinked == []
    assert_no_events(cap)
    assert await dump_database(auth_db) == before
    assert w.me(p.token).status_code == 200


def test_kakao_delete_has_no_rate_limit(kweb: KakaoWeb) -> None:
    p = kweb.sign_in()
    kweb.kakao.forget()
    for _ in range(25):
        r, _ = kweb.confirm_delete(p, kakao_id=new_kakao_id())
        assert_error(r, 400, "kakao_mismatch")
    r, _ = kweb.confirm_delete(p)
    assert r.status_code == 204, r.text


# ---------------------------------------------------------------- 동시성


async def test_concurrent_kakao_deletes_of_one_account_give_exactly_one_204_and_the_rest_401(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    p = kweb.sign_in(nickname=f"동{secrets.token_hex(3)}")
    prepared = []
    for _ in range(5):
        code = kweb.kakao.grant(p.kakao_id)
        prepared.append((code, kweb.begin("account_delete")))
    responses = run_concurrently(
        [partial(kweb.delete_kakao, c, s.state, s.cookie, session=p.token) for c, s in prepared]
    )
    statuses = sorted(r.status_code for r in responses)
    assert statuses == [204, 401, 401, 401, 401], [r.text for r in responses]
    winner = next(i for i, r in enumerate(responses) if r.status_code == 204)
    assert kweb.kakao.unlinked == [kweb.kakao.token_of(prepared[winner][0])]
    assert await user_row(auth_db, p.user_id) is None


async def test_concurrent_kakao_login_and_kakao_delete_of_one_member_id_never_503(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    for _ in range(3):
        p = kweb.sign_in()
        login_code = kweb.kakao.grant(p.kakao_id)
        ls = kweb.begin("login")
        del_code = kweb.kakao.grant(p.kakao_id)
        ds = kweb.begin("account_delete")
        login, delete = run_concurrently(
            [
                partial(kweb.kakao_login, login_code, ls.state, ls.cookie),
                partial(kweb.delete_kakao, del_code, ds.state, ds.cookie, session=p.token),
            ]
        )
        assert login.status_code == 200, login.text
        assert delete.status_code in (204, 401), delete.text
        body = login.json()
        if body["is_new_user"]:
            assert body["user"]["id"] != p.user_id
            assert delete.status_code == 204
        else:
            assert body["user"]["id"] == p.user_id
        found = await user_ids_with_kakao_hash(auth_db, expected_kakao_hash(p.kakao_id))
        assert len(found) <= 1, found


async def test_kakao_delete_racing_season_create_and_nickname_change_leaves_nothing_of_mine(
    kweb: KakaoWeb, auth_db: Any
) -> None:
    p = kweb.sign_in(nickname=f"경{secrets.token_hex(3)}")
    code = kweb.kakao.grant(p.kakao_id)
    s = kweb.begin("account_delete")
    body = {
        "title": "경주 시즌",
        "theme": None,
        "questions": ["q"],
        "reveal_at": (kweb.clock() + 3 * 86400 * SEC).isoformat(),
    }
    delete, season, nick = run_concurrently(
        [
            lambda: kweb.delete_kakao(code, s.state, s.cookie, session=p.token),
            lambda: kweb.create_season(p.token, body),
            lambda: kweb.put_nickname(p.token, {"nickname": f"바{secrets.token_hex(3)}"}),
        ]
    )
    assert delete.status_code == 204, delete.text
    assert season.status_code in (201, 401), season.text
    assert nick.status_code in (200, 401), nick.text
    assert await user_row(auth_db, p.user_id) is None
    from sqlalchemy import select

    async with auth_db.connect() as conn:
        owned = (
            await conn.execute(
                select(Season.__table__.c.id).where(Season.owner_user_id == uuid.UUID(p.user_id))
            )
        ).all()
    assert owned == []
