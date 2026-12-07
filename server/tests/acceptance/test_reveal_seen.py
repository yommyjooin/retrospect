"""계약: `docs/architecture/contracts/answers.md` "`POST /invites/{code}/reveal-seen`"(#76 3덩어리),
"데이터"의 `reveal_seen` 표, 시즌 요약 `viewer.reveal_seen`, "경계와 오류"의 "연출 본 기록".
`contracts/accounts-delete.md`(계정·지울 시즌과 함께 지워짐), `contracts/auth.md` "웹 세션".

- 검사 순서: 인증 `401` → `code` `404` → 공개 전 `409 not_revealed`(볼 수 없는 계정도) →
  볼 수 있는 계정이 아니면 `403 not_participant`.
- 처음: `201 {"reveal_seen_at": clock()}`. 이미 있으면 바꾸지 않고 `200`(처음 값). 키는 정확히 하나.
- 실패한 요청은 기록을 남기지 않는다. 동시에 와도 `201`은 하나, 나머지 `200` 같은 값, `503` 없음.
- 볼 수 있는 계정 = 참여자(나만 보는 답만이어도) 또는 시즌 주인(답 없어도).
  주인 없는 시즌은 참여자만.
- 요약 `viewer.reveal_seen`: 행이 있으면 `true`(지금 볼 수 있는 계정인지와 상관없이).
- 행은 이 엔드포인트만 만들고 다른 엔드포인트는 고치거나 지우지 않는다(답을 모두 지워도 남는다).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    RecordingSender,
    instant,
    run_concurrently,
)
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
)
from tests.acceptance.support_delete import DeleteApi
from tests.acceptance.support_private import (
    PrivateWorld,
    build_private_world,
    build_private_world_kit,
    reveal_seen_rows,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_web import FORBIDDEN, WebApi

KEYS = {"reveal_seen_at"}


@pytest.fixture(scope="module")
async def pw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[PrivateWorld]]:
    async with save_world(engine, sessionmaker, AnswerApi, build_private_world_kit) as saved:
        yield saved


@pytest.fixture
async def pw(
    pw_saved: SavedWorld[PrivateWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> PrivateWorld:
    return await pw_saved.load(WorldKit(aapi, make, engine, clock, sender))


def seen_at(r: Any, status: int) -> datetime:
    assert r.status_code == status, r.text
    body = r.json()
    assert set(body) == KEYS, body
    assert isinstance(body["reveal_seen_at"], str)
    return instant(body["reveal_seen_at"])


async def rows_of(engine: Any, user_id: str | None = None) -> list[dict[str, Any]]:
    rows = await reveal_seen_rows(engine)
    if user_id is None:
        return rows
    return [r for r in rows if r["user_id"] == uuid.UUID(user_id)]


# ================================================================ 성공


@pytest.mark.parametrize("who", ["a", "owner"], ids=["participant", "owner-without-answers"])
async def test_the_first_record_at_reveal_is_201_with_the_clock_time(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, who: str
) -> None:
    now = clock.set(pw.reveal)
    p = pw.people()[who]
    assert seen_at(aapi.reveal_seen(p.token, pw.code), 201) == now
    rows = await rows_of(auth_db)
    assert len(rows) == 1
    row = rows[0]
    assert row["season_id"] == uuid.UUID(pw.season_id)
    assert row["user_id"] == uuid.UUID(p.user_id)
    assert row["seen_at"] == now


async def test_a_second_record_is_200_with_the_first_time_even_after_the_clock_moves(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    first = clock.set(pw.reveal + timedelta(minutes=3, microseconds=7))
    assert seen_at(aapi.reveal_seen(pw.a.token, pw.code), 201) == first
    for later in (timedelta(seconds=1), timedelta(days=40), timedelta(days=365)):
        clock.set(first + later)
        aapi.relogin(pw.a)
        assert seen_at(aapi.reveal_seen(pw.a.token, pw.code), 200) == first
    rows = await rows_of(auth_db)
    assert [r["seen_at"] for r in rows] == [first]


async def test_each_account_has_its_own_record(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    t1 = clock.set(pw.reveal + timedelta(seconds=1))
    assert seen_at(aapi.reveal_seen(pw.a.token, pw.code), 201) == t1
    t2 = clock.set(pw.reveal + timedelta(seconds=9))
    assert seen_at(aapi.reveal_seen(pw.b.token, pw.code), 201) == t2
    assert seen_at(aapi.reveal_seen(pw.a.token, pw.code), 200) == t1
    assert {(str(r["user_id"]), r["seen_at"]) for r in await rows_of(auth_db)} == {
        (pw.a.user_id, t1),
        (pw.b.user_id, t2),
    }


async def test_a_participant_with_only_private_answers_can_record(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.c, pw.ids["c2"], True)
    clock.set(pw.reveal)
    seen_at(aapi.reveal_seen(pw.c.token, pw.code), 201)


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(None, id="no-body"),
        pytest.param(b"{", id="broken-json"),
        pytest.param(b'{"reveal_seen_at": "2000-01-01T00:00:00+00:00"}', id="time-in-body"),
        pytest.param(b"[]", id="array"),
    ],
)
def test_the_request_body_is_ignored(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock, content: bytes | None
) -> None:
    now = clock.set(pw.reveal + timedelta(hours=1))
    assert seen_at(aapi.reveal_seen(pw.a.token, pw.code, content=content), 201) == now


def test_any_spelling_of_the_code_records_the_same_season(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    now = clock.set(pw.reveal)
    assert seen_at(aapi.reveal_seen(pw.a.token, pw.code.lower()), 201) == now
    assert seen_at(aapi.reveal_seen(pw.a.token, pw.code.replace("-", "")), 200) == now


def test_the_response_has_no_account_id_or_other_accounts_information(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    r = aapi.reveal_seen(pw.a.token, pw.code)
    seen_at(r, 201)
    for p in pw.people().values():
        assert p.user_id not in r.text
        assert p.phone not in r.text
        assert p.nickname is None or p.nickname not in r.text


# ================================================================ 검사 순서와 실패


NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
async def test_without_a_valid_login_it_is_401_even_for_a_bad_code(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, authorization: str | None
) -> None:
    clock.set(pw.reveal)
    for code in (pw.code, "ZZZZ-ZZZU", "x"):
        assert_unauthorized(aapi.reveal_seen(None, code, authorization=authorization))
    assert await rows_of(auth_db) == []


def test_a_logged_out_session_is_401(aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock) -> None:
    clock.set(pw.reveal)
    assert aapi.logout(pw.a.token).status_code == 204
    assert_unauthorized(aapi.reveal_seen(pw.a.token, pw.code))


async def test_a_missing_or_malformed_code_is_the_same_404_before_reveal_checks(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    for when in (pw.reveal - ONE_US, pw.reveal):
        clock.set(when)
        responses = [
            aapi.reveal_seen(pw.a.token, "ZZZZZZZZ" if pw.code != "ZZZZ-ZZZZ" else "YYYYYYYY"),
            aapi.reveal_seen(pw.a.token, "ZZZZ-ZZZU"),
            aapi.reveal_seen(pw.a.token, "ZZZ"),
            aapi.reveal_seen(pw.a.token, pw.season_id),
            aapi.reveal_seen(pw.stranger.token, "ZZZZ-ZZZU"),
        ]
        for r in responses:
            assert_error(r, 404, "not_found")
        assert len({comparable(r) for r in responses}) == 1
    assert await rows_of(auth_db) == []


@pytest.mark.parametrize("who", ["a", "owner", "stranger"])
@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
        pytest.param(lambda w: w.reveal - timedelta(days=1), id="1-day-before"),
    ],
)
async def test_before_reveal_it_is_409_not_revealed_even_for_an_account_that_cannot_view(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, who: str, when: Any
) -> None:
    clock.set(when(pw))
    assert_error(aapi.reveal_seen(pw.people()[who].token, pw.code), 409, "not_revealed")
    assert await rows_of(auth_db) == []
    s = aapi.summary_ok(pw.people()[who], pw.code)
    assert s["viewer"]["reveal_seen"] is False


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(timedelta(0), id="at-reveal"),
        pytest.param(timedelta(days=20), id="after"),
    ],
)
async def test_after_reveal_an_account_that_cannot_view_is_403_not_participant(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock, when: timedelta
) -> None:
    clock.set(pw.reveal + when)
    assert_error(aapi.reveal_seen(pw.stranger.token, pw.code), 403, "not_participant")
    assert await rows_of(auth_db) == []


async def test_a_former_participant_who_deleted_every_answer_is_403(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    assert_error(aapi.reveal_seen(pw.c.token, pw.code), 403, "not_participant")
    assert await rows_of(auth_db) == []


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_it_is_401_without_bearer_and_503_with_a_token(
    answer_app_factory: AnswerAppFactory, auth_db: Any, pw: PrivateWorld
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.reveal_seen(None, pw.code))
    assert_error(naive.reveal_seen(pw.a.token, pw.code), 503, "unavailable")
    assert_error(naive.reveal_seen(pw.a.token, "ZZZ"), 503, "unavailable")
    assert await rows_of(auth_db) == []


# ================================================================ 동시성


async def test_concurrent_records_give_exactly_one_201_and_the_same_time_to_all(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal + timedelta(seconds=30))
    rs = run_concurrently([partial(aapi.reveal_seen, pw.a.token, pw.code) for _ in range(8)])
    statuses = sorted(r.status_code for r in rs)
    assert statuses == [200] * 7 + [201], [r.text for r in rs]
    values = {seen_at(r, r.status_code) for r in rs}
    assert len(values) == 1
    rows = await rows_of(auth_db)
    assert len(rows) == 1 and rows[0]["seen_at"] in values


# ================================================================ 요약 viewer.reveal_seen


def test_summary_reveal_seen_is_false_until_recorded_and_only_for_that_account(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    clock.set(pw.reveal)
    for p in pw.people().values():
        assert aapi.summary_ok(p, pw.code)["viewer"]["reveal_seen"] is False
    seen_at(aapi.reveal_seen(pw.a.token, pw.code), 201)
    for name, p in pw.people().items():
        assert aapi.summary_ok(p, pw.code)["viewer"]["reveal_seen"] is (name == "a"), name


async def test_reveal_seen_stays_after_deleting_every_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    t = clock.set(pw.reveal)
    seen_at(aapi.reveal_seen(pw.c.token, pw.code), 201)
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["viewer"] == {"is_owner": False, "is_participant": False, "reveal_seen": True}
    assert s["summary"] is None
    assert [r["seen_at"] for r in await rows_of(auth_db, pw.c.user_id)] == [t]
    # 볼 수 있는 계정이 아니므로 다시 보내면 403이고, 기록은 그대로다.
    assert_error(aapi.reveal_seen(pw.c.token, pw.code), 403, "not_participant")
    assert [r["seen_at"] for r in await rows_of(auth_db, pw.c.user_id)] == [t]


async def test_other_endpoints_do_not_change_the_record(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    t = clock.set(pw.reveal)
    seen_at(aapi.reveal_seen(pw.a.token, pw.code), 201)
    clock.advance(timedelta(hours=1))
    aapi.answer(pw.a, pw.code, pw.q_after, "뒤 답")
    aapi.set_private(pw.a, pw.ids["a1"], True)
    aapi.patch_answer(pw.a.token, pw.ids["a2"], {"body": "고침"})
    aapi.summary_ok(pw.a, pw.code)
    aapi.answers_all(pw.a, pw.code)
    assert [r["seen_at"] for r in await rows_of(auth_db)] == [t]


# ================================================================ 주인 없는 시즌, 계정 삭제


async def test_in_an_ownerless_season_only_participants_can_record(
    dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    w = build_private_world(dapi)
    stranger = w.stranger
    dapi.delete_me(w.owner)  # 남의 답이 있으므로 남길 시즌(주인 없음)
    clock.set(w.reveal)
    assert_error(dapi.reveal_seen(stranger.token, w.code), 403, "not_participant")
    seen_at(dapi.reveal_seen(w.a.token, w.code), 201)


async def test_deleting_the_account_deletes_its_records(
    dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    w = build_private_world(dapi)
    clock.set(w.reveal)
    seen_at(dapi.reveal_seen(w.a.token, w.code), 201)
    seen_at(dapi.reveal_seen(w.b.token, w.code), 201)
    dapi.delete_me(w.a)
    rows = await rows_of(auth_db)
    assert [str(r["user_id"]) for r in rows] == [w.b.user_id]


async def test_deleting_a_season_with_the_owners_account_deletes_its_records(
    dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    reveal = clock() + timedelta(days=2)
    owner = dapi.person("지울주인")
    guest = dapi.person("지운손님")
    season = dapi.new_season(owner, ["앞"], reveal_at=reveal)
    code, qid = season["invite_code"], season["questions"][0]["id"]
    mine = dapi.answer(owner, code, qid, "주인 답")
    guest_answer = dapi.answer(guest, code, qid, "손님 답")
    clock.set(reveal)
    seen_at(dapi.reveal_seen(owner.token, code), 201)
    seen_at(dapi.reveal_seen(guest.token, code), 201)
    # 손님이 답을 모두 지우면 남의 답이 없으므로 주인 계정 삭제 때 지울 시즌이 된다.
    assert dapi.delete_answer(guest.token, guest_answer["id"]).status_code == 204
    assert mine["id"]
    assert len(await rows_of(auth_db)) == 2
    dapi.delete_me(owner)
    assert await rows_of(auth_db) == []
    assert dapi.invite(code).status_code == 404


# ================================================================ 웹 세션 (auth 계약 "웹 세션")


def _web_world(web: WebApi) -> tuple[Person, str]:
    owner = web.web_login(nickname="웹주인")
    season = web.new_season(owner)
    code = season["invite_code"]
    guest = web.web_login(nickname="웹손님")
    web.answer(guest, code, season["questions"][0]["id"], "웹 답")
    web.clock.set(instant(season["reveal_at"]))
    return guest, code


async def test_a_cookie_record_with_an_allowed_origin_and_x_client_web_is_201(
    web: WebApi, auth_db: Any
) -> None:
    guest, code = _web_world(web)
    r = web.send("POST", f"/invites/{code}/reveal-seen", cookie=guest.token)
    seen_at(r, 201)
    assert len(await rows_of(auth_db, guest.user_id)) == 1


@pytest.mark.parametrize(
    "kw",
    [
        pytest.param({"origin": "https://evil.example"}, id="bad-origin"),
        pytest.param({"origin": None}, id="no-origin"),
        pytest.param({"x_client": None}, id="no-x-client"),
        pytest.param({"x_client": "Web"}, id="x-client-capital"),
    ],
)
async def test_a_cookie_record_without_csrf_pass_is_403_and_records_nothing(
    web: WebApi, auth_db: Any, kw: dict[str, Any]
) -> None:
    guest, code = _web_world(web)
    r = web.send("POST", f"/invites/{code}/reveal-seen", cookie=guest.token, **kw)
    assert r.status_code == 403, r.text
    assert r.json() == FORBIDDEN
    assert await rows_of(auth_db) == []
    # CSRF 403은 404(모르는 코드)와 401(모르는 쿠키)보다 먼저다.
    r = web.send("POST", "/invites/ZZZZ-ZZZU/reveal-seen", cookie=guest.token, **kw)
    assert r.status_code == 403, r.text
    r = web.send("POST", f"/invites/{code}/reveal-seen", cookie="unknown-cookie-value", **kw)
    assert r.status_code == 403, r.text


def test_a_bearer_record_is_not_csrf_checked(web: WebApi) -> None:
    guest, code = _web_world(web)
    r = web.send(
        "POST",
        f"/invites/{code}/reveal-seen",
        bearer=guest.token,
        cookie="anything",
        origin="https://evil.example",
        x_client=None,
    )
    seen_at(r, 201)
