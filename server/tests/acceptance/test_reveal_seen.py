"""계약: `docs/architecture/contracts/answers.md` "`POST /invites/{code}/reveal-seen`"(#76 3덩어리),
"데이터"의 `reveal_seen` 표, 시즌 요약 `viewer.reveal_seen`, "경계와 오류"의 "연출 본 기록".
`contracts/accounts-delete.md`(계정·지울 시즌과 함께 지워짐), `contracts/auth.md` "웹 세션".

- 검사 순서: 인증 `401` → `code` `404` → 공개 전 `409 not_revealed`(볼 수 없는 계정도) →
  볼 수 있는 계정이 아니면 `403 not_participant`.
- 처음: `201 {"reveal_seen_at": clock()}`. 이미 있으면 바꾸지 않고 `200`(처음 값). 키는 정확히 하나.
- 실패한 요청은 기록을 남기지 않는다. 동시에 와도 `201`은 하나, 나머지 `200` 같은 값, `503` 없음.
- 볼 수 있는 계정 = 참여자(공개 후는 보이는 답이 있는 계정, #176) 또는 시즌 주인(답 없어도).
  주인 없는 시즌은 참여자만.
- 요약 `viewer.reveal_seen`: 행이 있으면 `true`(지금 볼 수 있는 계정인지와 상관없이).
- 행은 이 엔드포인트만 만들고 다른 엔드포인트는 고치거나 지우지 않는다(답을 모두 지워도 남는다).
"""

from __future__ import annotations

import asyncio
import contextlib
import uuid
from collections.abc import AsyncIterator
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import text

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
from tests.acceptance.support_holds import LOCK_K1, LOCK_K2, Hold
from tests.acceptance.support_private import (
    PrivateWorld,
    build_private_world,
    build_private_world_kit,
    reveal_seen_rows,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import force_private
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


async def test_a_participant_with_a_private_and_a_shared_answer_can_record(
    aapi: AnswerApi, pw: PrivateWorld, clock: FakeClock
) -> None:
    aapi.set_private(pw.a, pw.ids["a1"], True)
    clock.set(pw.reveal)
    seen_at(aapi.reveal_seen(pw.a.token, pw.code), 201)


async def test_an_account_whose_answers_were_all_made_private_before_reveal_is_403(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 보이는 답이 없으면 참여자가 아니다(12-15 #420). 나만 보는 답만 있는 계정은 DB로 준비한다.
    await force_private(auth_db, pw.ids["c2"])
    clock.set(pw.reveal)
    assert_error(aapi.reveal_seen(pw.c.token, pw.code), 403, "not_participant")
    assert await rows_of(auth_db) == []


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
    # 12-15 #420: 마지막 보이는 답은 공개 전에도 지울 수 없다. 나만 보는 답(DB로 준비)을 지운다.
    clock.set(pw.reveal - ONE_US)
    await force_private(auth_db, pw.ids["c2"])
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    clock.set(pw.reveal)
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
    # #176: 공개 후 API로는 마지막 보이는 답을 숨기거나 지울 수 없다. 계약 밖에서 나만 보는 답으로
    # 바꾼 뒤 지운다(나만 보는 답은 언제든 지운다).
    await force_private(auth_db, pw.ids["c2"])
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    s = aapi.summary_ok(pw.c, pw.code)
    assert s["viewer"] == {
        "is_owner": False,
        "is_participant": False,
        "reveal_seen": True,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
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
    # #176: 공개 후 마지막 보이는 답은 API로 지울 수 없어 계약 밖에서 나만 보는 답으로 바꾼다.
    await force_private(auth_db, guest_answer["id"])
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


# ================================================================ 계정과 시즌


def _season_with(aapi: AnswerApi, owner: Person, answerers: list[Person], reveal: datetime) -> str:
    """`owner`가 만든 시즌에 `answerers`가 답을 하나씩 남긴다. 초대 코드를 돌려준다."""
    return _season_ids_with(aapi, owner, answerers, reveal)[1]


def _season_ids_with(
    aapi: AnswerApi, owner: Person, answerers: list[Person], reveal: datetime
) -> tuple[str, str]:
    """`_season_with`와 같고 `(시즌 id, 초대 코드)`를 돌려준다."""
    season = aapi.new_season(owner, ["앞"], reveal_at=reveal)
    code: str = season["invite_code"]
    qid = season["questions"][0]["id"]
    for p in answerers:
        aapi.answer(p, code, qid, f"{p.nickname}의 답")
    return season["id"], code


async def test_one_accounts_records_are_kept_per_season(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    reveal = clock() + timedelta(days=2)
    tag = uuid.uuid4().hex[:6]
    a = aapi.person(f"여럿{tag}")
    codes = [_season_with(aapi, aapi.person(f"주{i}{tag}"), [a], reveal) for i in range(1, 4)]
    s1, s2, s3 = codes

    t1 = clock.set(reveal + timedelta(seconds=5, microseconds=3))
    aapi.relogin(a)
    assert seen_at(aapi.reveal_seen(a.token, s1), 201) == t1
    t2 = clock.set(t1 + timedelta(minutes=2, microseconds=11))
    assert t2 != t1
    # S1에 기록이 있어도 S2는 처음이다.
    assert seen_at(aapi.reveal_seen(a.token, s2), 201) == t2
    clock.advance(timedelta(minutes=1))
    assert seen_at(aapi.reveal_seen(a.token, s2), 200) == t2
    assert seen_at(aapi.reveal_seen(a.token, s1), 200) == t1

    assert aapi.summary_ok(a, s1)["viewer"]["reveal_seen"] is True
    assert aapi.summary_ok(a, s2)["viewer"]["reveal_seen"] is True
    assert aapi.summary_ok(a, s3)["viewer"]["reveal_seen"] is False

    rows = await rows_of(auth_db, a.user_id)
    assert sorted(r["seen_at"] for r in rows) == [t1, t2]
    assert len({r["season_id"] for r in rows}) == 2


async def test_concurrent_records_in_one_season_ignore_other_accounts_and_other_seasons(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    reveal = clock() + timedelta(days=2)
    tag = uuid.uuid4().hex[:6]
    a = aapi.person(f"동시{tag}")
    b = aapi.person(f"주인둘{tag}")
    s1 = _season_with(aapi, aapi.person(f"주인하나{tag}"), [a], reveal)
    s2 = _season_with(aapi, b, [a], reveal)

    t_b = clock.set(reveal + timedelta(seconds=1))
    aapi.relogin(a)
    aapi.relogin(b)
    # S2에는 다른 계정 B의 기록, A에게는 S1 기록이 이미 있다.
    assert seen_at(aapi.reveal_seen(b.token, s2), 201) == t_b
    t1 = clock.set(reveal + timedelta(seconds=7, microseconds=5))
    assert seen_at(aapi.reveal_seen(a.token, s1), 201) == t1

    t2 = clock.set(reveal + timedelta(seconds=40, microseconds=9))
    rs = run_concurrently([partial(aapi.reveal_seen, a.token, s2) for _ in range(8)])
    statuses = sorted(r.status_code for r in rs)
    assert statuses == [200] * 7 + [201], [r.text for r in rs]
    assert {seen_at(r, r.status_code) for r in rs} == {t2}

    rows = await rows_of(auth_db)
    assert sorted((str(r["user_id"]), r["seen_at"]) for r in rows) == sorted(
        [(b.user_id, t_b), (a.user_id, t1), (a.user_id, t2)]
    )
    assert aapi.summary_ok(a, s2)["viewer"]["reveal_seen"] is True


# 경쟁을 결정적으로 만든다(`support_holds`와 같은 방법, 표만 계약의 `reveal_seen`):
# 먼저 보낸 요청이 (시즌, 계정) 행을 넣은 뒤 커밋 전에 붙잡혀 있는 동안 같은 계정·같은 시즌의
# 나중 요청을 보낸다. 나중 요청은 먼저 요청의 행을 아직 볼 수 없다.
HOLD_TRIGGER = "zz_test76_hold_reveal_seen_insert"
HOLD_FUNCTION = "zz_test76_hold_reveal_seen_insert_fn"


async def _drop_reveal_hold(engine: Any) -> None:
    async with engine.begin() as conn:
        await conn.execute(text("SET LOCAL lock_timeout = '15s'"))
        await conn.execute(text(f"DROP TRIGGER IF EXISTS {HOLD_TRIGGER} ON reveal_seen"))
        await conn.execute(text(f"DROP FUNCTION IF EXISTS {HOLD_FUNCTION}()"))


@asynccontextmanager
async def hold_reveal_seen_insert(engine: Any, season_id: str, user_id: str) -> AsyncIterator[Hold]:
    """`(season_id, user_id)` 행을 넣는 트랜잭션을 커밋 전에 붙잡는다."""
    sid, uid = str(uuid.UUID(season_id)), str(uuid.UUID(user_id))  # DDL 리터럴, 형식 확인
    await _drop_reveal_hold(engine)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                f"CREATE FUNCTION {HOLD_FUNCTION}() RETURNS trigger LANGUAGE plpgsql AS $$ "
                f"BEGIN PERFORM pg_advisory_xact_lock({LOCK_K1}, {LOCK_K2}); RETURN NEW; END $$"
            )
        )
        await conn.execute(
            text(
                f"CREATE TRIGGER {HOLD_TRIGGER} AFTER INSERT ON reveal_seen FOR EACH ROW "
                f"WHEN (NEW.season_id = '{sid}'::uuid AND NEW.user_id = '{uid}'::uuid) "
                f"EXECUTE FUNCTION {HOLD_FUNCTION}()"
            )
        )
    holder = await engine.connect()
    hold: Hold | None = None
    try:
        await holder.execute(
            text("SELECT pg_advisory_lock(:k1, :k2)"), {"k1": LOCK_K1, "k2": LOCK_K2}
        )
        pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())
        hold = Hold(engine, holder, pid)
        yield hold
    finally:
        if hold is None or not hold.released:
            await holder.execute(text("SELECT pg_advisory_unlock_all()"))
        await holder.close()
        await _drop_reveal_hold(engine)


async def test_a_record_that_loses_the_race_gets_200_with_the_winners_time_for_that_season(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, auth_db: Any, clock: FakeClock
) -> None:
    reveal = clock() + timedelta(days=2)
    tag = uuid.uuid4().hex[:6]
    a = aapi.person(f"경쟁{tag}")
    b = aapi.person(f"경주인{tag}")
    s1 = _season_with(aapi, aapi.person(f"경하나{tag}"), [a], reveal)
    s2_id, s2 = _season_ids_with(aapi, b, [a], reveal)

    clock.set(reveal + timedelta(seconds=1))
    aapi.relogin(a)
    aapi.relogin(b)
    # 나중 요청이 재조회할 때 헷갈릴 수 있는 행: S2의 다른 계정 B, 같은 계정 A의 S1.
    t_b = seen_at(aapi.reveal_seen(b.token, s2), 201)
    t1 = clock.set(reveal + timedelta(seconds=7, microseconds=5))
    assert seen_at(aapi.reveal_seen(a.token, s1), 201) == t1
    t2 = clock.set(reveal + timedelta(seconds=40, microseconds=9))

    other = answer_app_factory()  # 앱마다 이벤트 루프가 따로 돈다
    pool = ThreadPoolExecutor(max_workers=2)
    futures: list[Future[httpx.Response]] = []
    try:
        async with hold_reveal_seen_insert(auth_db, s2_id, a.user_id) as hold:
            first_f = pool.submit(aapi.reveal_seen, a.token, s2)
            futures.append(first_f)
            first_pid = await hold.wait_until_held(first_f)
            second_f = pool.submit(other.reveal_seen, a.token, s2)
            futures.append(second_f)
            await hold.wait_until_overlapped(first_pid, second_f)
            assert not first_f.done(), "먼저 요청은 잠금을 놓기 전에 끝나면 안 된다"
            await hold.release()
            first_r = await asyncio.wrap_future(first_f)
            second_r = await asyncio.wrap_future(second_f)
    finally:
        for f in futures:
            with contextlib.suppress(Exception):  # 정리 단계: 원래 실패를 가리지 않는다
                f.result(timeout=60)
        pool.shutdown(wait=True)

    assert seen_at(first_r, 201) == t2
    assert seen_at(second_r, 200) == t2
    rows = await rows_of(auth_db)
    assert sorted((str(r["user_id"]), r["seen_at"]) for r in rows) == sorted(
        [(b.user_id, t_b), (a.user_id, t1), (a.user_id, t2)]
    )
