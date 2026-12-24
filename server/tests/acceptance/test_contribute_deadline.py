"""계약: `docs/architecture/contracts/seasons.md` "보태기 마감 정하기 (#737)"의 시험 문장 1-11,
`POST /seasons`의 `contribute_closes_at`, `PUT /seasons/{season_id}/contribute-closes-at`.

R = `reveal_at`, T = `clock()`, D = 시즌 주인이 정한 마감.

- 실제 마감 = D가 없으면 R, 있으면 `min(D, R)`. 정할 때는 `T < D <= R`.
- `PUT` 검사 순서: 1 인증 `401` → 2 `404` → 3 공개 `409 season_revealed` → 4 닫힌 시즌
  `409 season_closed` → 5 `400 invalid_body` → 6·7 `400 invalid_contribute_closes_at`.
- D = R이면 `NULL`로 저장한다. 공개일 바꾸기와 공개 범위 바꾸기는 저장된 D를 바꾸지 않는다.

테스트 이름 앞 `s01`-`s11`은 시험 문장 번호다. 동시성은 `test_contribute_deadline_races.py`,
마이그레이션은 `test_contribute_deadline_migration.py`, 보는 계정의 `viewer.contribute_closes_at`은
`test_contribute_summary.py`.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    KST,
    UTC,
    Factory,
    FakeClock,
    dump_database,
    instant,
    season_body,
)
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory, assert_unauthorized
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    US,
    Contrib,
    assert_error,
    make_cw,
    question_rows,
)
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_season_manage import Manage, detail_ok
from tests.acceptance.support_settings import stored_season
from tests.acceptance.support_visible import set_deleted_at
from tests.acceptance.support_web import WebApi, assert_forbidden

INVALID = "invalid_contribute_closes_at"
HOUR = timedelta(hours=1)
CAP_PUT = 5


@pytest.fixture
def c(aapi: AnswerApi) -> Contrib:
    return Contrib(aapi)


@pytest.fixture
def unset(aapi: AnswerApi) -> CW:
    """마감을 정하지 않은 시즌(공개 10일 뒤)."""
    return make_cw(aapi, closes_before=None)


@pytest.fixture
def w(aapi: AnswerApi) -> CW:
    """공개 3일 전을 마감으로 정해 만든 시즌."""
    return make_cw(aapi)


def put(
    api: AnswerApi, w: CW, when: datetime | str | None, token: str | None = None
) -> httpx.Response:
    value = when.isoformat() if isinstance(when, datetime) else when
    return api.put_contribute_closes_at(
        token or w.owner.token, w.id, {"contribute_closes_at": value}
    )


def put_reveal(api: AnswerApi, w: CW, when: datetime) -> dict[str, Any]:
    return detail_ok(api.put_reveal_at(w.owner.token, w.id, {"reveal_at": when.isoformat()}))


def closes_of(api: AnswerApi, w: CW) -> datetime:
    season = detail_ok(api.get_season(w.owner.token, w.id))
    return instant(season["contribute_closes_at"])


async def deadline_row(engine: Any, w: CW) -> datetime | None:
    value = (await stored_season(engine, w.id))["contribute_deadline"]
    assert value is None or isinstance(value, datetime)
    return value


def create(api: AnswerApi, **fields: Any) -> httpx.Response:
    owner = api.person(f"주인{uuid.uuid4().hex[:8]}")
    return api.create_season(owner.token, season_body(api.clock, **fields))


# ---------------------------------------------------------------- 1. 정하지 않은 시즌


@pytest.mark.parametrize("extra", [{}, {"contribute_closes_at": None}], ids=["missing", "null"])
def test_s01_a_season_made_without_a_deadline_closes_at_reveal(
    aapi: AnswerApi, extra: dict[str, Any]
) -> None:
    reveal = aapi.clock() + timedelta(days=30, microseconds=123_457)
    season = detail_ok(create(aapi, reveal_at=reveal.isoformat(), **extra), 201)
    assert instant(season["contribute_closes_at"]) == reveal


async def test_s01_an_unset_season_takes_contributions_until_one_microsecond_before_reveal(
    c: Contrib, aapi: AnswerApi, unset: CW, clock: FakeClock, auth_db: Any
) -> None:
    assert await deadline_row(auth_db, unset) is None
    assert closes_of(aapi, unset) == unset.reveal_at
    # 72시간 고정 마감이 있던 자리와 그 뒤도 열려 있다.
    for i, before in enumerate((timedelta(hours=72), timedelta(hours=72) - US, HOUR, US)):
        clock.set(unset.reveal_at - before)
        c.add(unset.a, unset.code, f"공개 앞 {i}")
    clock.set(unset.reveal_at)
    r = c.post(unset.a.token, unset.code, {"text": "공개 정각"})
    assert_error(r, 409, "season_revealed")
    clock.set(unset.reveal_at + US)
    r = c.post(unset.a.token, unset.code, {"text": "공개 뒤"})
    assert_error(r, 409, "season_revealed")


# ---------------------------------------------------------------- 2. D로 만든 시즌


async def test_s02_a_season_made_with_a_deadline_shows_and_stores_it_to_the_microsecond(
    aapi: AnswerApi, auth_db: Any
) -> None:
    reveal = aapi.clock() + timedelta(days=30)
    d = aapi.clock() + timedelta(days=11, microseconds=654_321)
    r = create(aapi, reveal_at=reveal.isoformat(), contribute_closes_at=d.isoformat())
    season = detail_ok(r, 201)
    assert instant(season["contribute_closes_at"]) == d
    assert instant(season["reveal_at"]) == reveal
    assert (await stored_season(auth_db, season["id"]))["contribute_deadline"] == d


def test_s02_contributing_editing_and_deleting_stop_exactly_at_the_deadline(
    c: Contrib, aapi: AnswerApi, clock: FakeClock
) -> None:
    w = make_cw(aapi, closes_before=timedelta(days=4, microseconds=7))
    d = w.closes_at
    assert d == w.reveal_at - timedelta(days=4, microseconds=7)
    clock.set(d - US)
    kept = c.add(w.a, w.code, "남겨 둘 질문")
    gone = c.add(w.a, w.code, "지울 질문")
    c.change_ok(w.a, w.code, kept, {"text": "마감 직전에 고침"})
    c.delete_ok(w.a, w.code, gone)
    for when in (d, d + US, w.reveal_at - US):
        clock.set(when)
        for r in (
            c.post(w.a.token, w.code, {"text": "늦은 질문"}),
            c.patch(w.a.token, w.code, kept, {"text": "늦은 고침"}),
            c.delete(w.a.token, w.code, kept),
        ):
            assert_error(r, 409, "contribute_closed")


# ---------------------------------------------------------------- 3. 범위와 형식


@pytest.mark.parametrize(
    ("base", "delta", "ok"),
    [
        ("now", -US, False),
        ("now", timedelta(0), False),
        ("now", US, True),
        ("reveal", -US, True),
        ("reveal", timedelta(0), True),
        ("reveal", US, False),
        ("reveal", DAY, False),
        ("now", -DAY, False),
    ],
    ids=[
        "now-minus-1us",
        "now",
        "now-plus-1us",
        "reveal-minus-1us",
        "reveal",
        "reveal-plus-1us",
        "after-reveal",
        "yesterday",
    ],
)
@pytest.mark.parametrize("how", ["create", "create-private", "put"])
def test_s03_the_deadline_must_be_after_now_and_not_after_reveal(
    aapi: AnswerApi, w: CW, how: str, base: str, delta: timedelta, ok: bool
) -> None:
    d = (aapi.clock() if base == "now" else w.reveal_at) + delta
    if how == "put":
        r = put(aapi, w, d)
    else:
        extra = {"visibility": "private"} if how == "create-private" else {}
        r = create(
            aapi, reveal_at=w.season["reveal_at"], contribute_closes_at=d.isoformat(), **extra
        )
    if ok:
        season = detail_ok(r, 200 if how == "put" else 201)
        assert instant(season["contribute_closes_at"]) == d
    else:
        assert_error(r, 400, INVALID)
        assert closes_of(aapi, w) == w.closes_at


BAD_VALUES = [
    pytest.param(1_900_000_000, id="number"),
    pytest.param(1.5, id="float"),
    pytest.param(True, id="bool"),
    pytest.param(False, id="false"),
    pytest.param(["2031-03-20T00:00:00Z"], id="list"),
    pytest.param({}, id="object"),
    pytest.param("", id="empty"),
    pytest.param("2031-03-20", id="date-only"),
    pytest.param("2031-03-20T00:00:00", id="no-offset"),
    pytest.param("2031-03-20 00:00:00Z", id="space-separator"),
    pytest.param("2031-03-20T00:00:00z", id="lowercase-z"),
    pytest.param("2031-03-20T00:00:00.1234567Z", id="seven-fraction-digits"),
    pytest.param("2031-02-30T00:00:00Z", id="impossible-date"),
    pytest.param("2031-03-20T00:00:00+24:00", id="offset-hour-24"),
    pytest.param("공개 전날", id="words"),
]


@pytest.mark.parametrize("value", BAD_VALUES)
@pytest.mark.parametrize("how", ["create", "put"])
def test_s03_a_value_outside_the_contract_format_is_invalid(
    aapi: AnswerApi, w: CW, how: str, value: object
) -> None:
    if how == "create":
        r = create(aapi, contribute_closes_at=value)
    else:
        r = aapi.put_contribute_closes_at(w.owner.token, w.id, {"contribute_closes_at": value})
    assert_error(r, 400, INVALID)
    assert closes_of(aapi, w) == w.closes_at


@pytest.mark.parametrize("body", [{}, {"contributeClosesAt": None}], ids=["empty", "other-key"])
def test_s03_put_without_the_key_is_invalid(aapi: AnswerApi, w: CW, body: dict[str, Any]) -> None:
    r = aapi.put_contribute_closes_at(w.owner.token, w.id, body)
    assert_error(r, 400, INVALID)
    assert closes_of(aapi, w) == w.closes_at


def test_s03_the_range_compares_instants_whatever_the_offset(aapi: AnswerApi, w: CW) -> None:
    west = timezone(timedelta(hours=-11))
    now = aapi.clock()
    for zone in (KST, west, UTC):
        season = detail_ok(put(aapi, w, (now + US).astimezone(zone)))
        assert instant(season["contribute_closes_at"]) == now + US
        season = detail_ok(put(aapi, w, w.reveal_at.astimezone(zone)))
        assert instant(season["contribute_closes_at"]) == w.reveal_at
        assert_error(put(aapi, w, now.astimezone(zone)), 400, INVALID)
        assert_error(put(aapi, w, (w.reveal_at + US).astimezone(zone)), 400, INVALID)


# ---------------------------------------------------------------- 4. 만들기의 검사 순서


@pytest.mark.parametrize(
    ("field", "value", "error"),
    [
        ("title", "", "invalid_title"),
        ("questions", [], "invalid_questions"),
        ("reveal_at", "bad", "invalid_reveal_at"),
        ("visibility", "public", "invalid_visibility"),
        ("question_set", "bad", "invalid_question_set"),
    ],
    ids=["title", "questions", "reveal-at", "visibility", "question-set"],
)
def test_s04_earlier_creation_checks_beat_the_deadline(
    aapi: AnswerApi, field: str, value: object, error: str
) -> None:
    assert_error(create(aapi, **{field: value, "contribute_closes_at": "bad"}), 400, error)


def test_s04_the_deadline_is_checked_before_the_creation_limit(aapi: AnswerApi) -> None:
    owner = aapi.person(f"주인{uuid.uuid4().hex[:8]}")
    # 틀린 마감으로 거절된 요청은 만든 횟수에 들지 않는다.
    bad = season_body(aapi.clock, contribute_closes_at="bad")
    assert_error(aapi.create_season(owner.token, bad), 400, INVALID)
    for _ in range(20):
        assert aapi.create_season(owner.token, season_body(aapi.clock)).status_code == 201
    assert aapi.create_season(owner.token, season_body(aapi.clock)).status_code == 429
    assert_error(aapi.create_season(owner.token, bad), 400, INVALID)
    past = season_body(aapi.clock, contribute_closes_at=aapi.clock().isoformat())
    assert_error(aapi.create_season(owner.token, past), 400, INVALID)


# ---------------------------------------------------------------- 5. 마감이 지난 뒤 다시 열기


@pytest.mark.parametrize("to", ["later", "null"])
def test_s05_a_new_deadline_after_the_old_one_passed_reopens_contributing(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock, to: str
) -> None:
    clock.set(w.closes_at + HOUR)
    r = c.post(w.a.token, w.code, {"text": "마감 뒤"})
    assert_error(r, 409, "contribute_closed")
    new = None if to == "null" else clock() + DAY
    expected = w.reveal_at if new is None else new
    season = detail_ok(put(aapi, w, new))
    assert instant(season["contribute_closes_at"]) == expected
    c.add(w.a, w.code, "다시 열린 뒤")
    clock.set(expected - US)
    c.add(w.a, w.code, "새 마감 직전")
    clock.set(expected)
    error = "season_revealed" if new is None else "contribute_closed"
    assert_error(c.post(w.a.token, w.code, {"text": "새 마감 정각"}), 409, error)


def test_s05_sending_a_passed_deadline_again_is_invalid(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    assert detail_ok(put(aapi, w, w.closes_at)) == detail_ok(put(aapi, w, w.closes_at))
    clock.set(w.closes_at - US)
    assert instant(detail_ok(put(aapi, w, w.closes_at))["contribute_closes_at"]) == w.closes_at
    clock.set(w.closes_at)
    assert_error(put(aapi, w, w.closes_at), 400, INVALID)


# ---------------------------------------------------------------- 6-7. 공개일 바꾸기와 마감


async def test_s06_moving_reveal_before_the_deadline_and_back_restores_the_deadline(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    d = w.closes_at
    early = d - DAY
    assert instant(put_reveal(aapi, w, early)["contribute_closes_at"]) == early
    assert await deadline_row(auth_db, w) == d
    late = d + 5 * DAY
    assert instant(put_reveal(aapi, w, late)["contribute_closes_at"]) == d
    assert closes_of(aapi, w) == d
    assert await deadline_row(auth_db, w) == d
    clock.set(d - US)
    c.add(w.a, w.code, "되돌린 마감 직전")
    clock.set(d)
    r = c.post(w.a.token, w.code, {"text": "되돌린 마감 정각"})
    assert_error(r, 409, "contribute_closed")


async def test_s06_a_reveal_moved_exactly_to_the_deadline_keeps_the_stored_deadline(
    aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    d = w.closes_at
    assert instant(put_reveal(aapi, w, d)["contribute_closes_at"]) == d
    assert await deadline_row(auth_db, w) == d
    assert instant(put_reveal(aapi, w, d + DAY)["contribute_closes_at"]) == d


@pytest.mark.parametrize("how", ["unset", "create-with-reveal", "put-reveal", "put-null"])
async def test_s07_until_reveal_follows_a_postponed_reveal(
    aapi: AnswerApi, auth_db: Any, how: str
) -> None:
    before = {"unset": None, "create-with-reveal": timedelta(0)}.get(how, 3 * DAY)
    w = make_cw(aapi, closes_before=before)
    if how == "put-reveal":
        detail_ok(put(aapi, w, w.reveal_at.astimezone(KST)))
    elif how == "put-null":
        detail_ok(put(aapi, w, None))
    assert await deadline_row(auth_db, w) is None
    later = w.reveal_at + timedelta(days=2, microseconds=5)
    assert instant(put_reveal(aapi, w, later)["contribute_closes_at"]) == later
    assert closes_of(aapi, w) == later


# ---------------------------------------------------------------- 8. PUT의 단계


def test_s08_put_null_works_until_one_microsecond_before_reveal(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    clock.set(w.reveal_at - US)
    assert instant(detail_ok(put(aapi, w, None))["contribute_closes_at"]) == w.reveal_at
    for when in (w.reveal_at, w.reveal_at + DAY):
        clock.set(when)
        assert_error(put(aapi, w, None), 409, "season_revealed")
        assert_error(put(aapi, w, clock() + DAY), 409, "season_revealed")


async def test_s08_a_fixed_season_is_revealed(aapi: AnswerApi, w: CW, auth_db: Any) -> None:
    from tests.acceptance.support_reveal import mark_fixed

    await mark_fixed(auth_db, w.id, aapi.clock())
    assert_error(put(aapi, w, None), 409, "season_revealed")


RAW_BAD = [b"{", b"", b"[]", b"null", b"\xff\xfe", b"{}", b'{"contribute_closes_at": 1}']
RAW_BAD_IDS = ["broken", "empty", "array", "null", "not-utf8", "no-key", "number"]


@pytest.mark.parametrize("content", RAW_BAD, ids=RAW_BAD_IDS)
def test_s08_stage_errors_come_before_the_body(
    aapi: AnswerApi, w: CW, clock: FakeClock, content: bytes
) -> None:
    detail_ok(Manage(aapi).close(w.owner.token, w.id))
    r = aapi.put_contribute_closes_at_raw(w.owner.token, w.id, content)
    assert_error(r, 409, "season_closed")
    assert_error(put(aapi, w, None), 409, "season_closed")
    clock.set(w.reveal_at)  # 닫힌 채 공개: 공개가 먼저다
    r = aapi.put_contribute_closes_at_raw(w.owner.token, w.id, content)
    assert_error(r, 409, "season_revealed")


@pytest.mark.parametrize("content", RAW_BAD[:5], ids=RAW_BAD_IDS[:5])
def test_s08_a_body_that_is_not_a_json_object_is_invalid_body(
    aapi: AnswerApi, w: CW, content: bytes
) -> None:
    r = aapi.put_contribute_closes_at_raw(w.owner.token, w.id, content)
    assert_error(r, 400, "invalid_body")


async def test_s08_not_my_deleted_ownerless_or_missing_season_is_404(
    aapi: AnswerApi, make: Factory, w: CW, auth_db: Any, clock: FakeClock
) -> None:
    ownerless = await make.season(SimpleNamespace(id=None), reveal_at=w.reveal_at)
    deleted = make_cw(aapi)
    await set_deleted_at(auth_db, deleted.id, clock())
    body = {"contribute_closes_at": None}
    targets = [
        (w.a.token, w.id),  # 참여자
        (w.loner.token, w.id),
        (deleted.owner.token, deleted.id),
        (w.owner.token, str(ownerless.id)),
        (w.owner.token, str(uuid.uuid4())),
        (w.owner.token, "not-a-uuid"),
    ]
    before = await dump_database(auth_db)
    for token, sid in targets:
        assert_error(aapi.put_contribute_closes_at(token, sid, body), 404, "not_found")
        r = aapi.put_contribute_closes_at_raw(token, sid, b"{")
        assert_error(r, 404, "not_found")
    assert await dump_database(auth_db) == before
    clock.set(w.reveal_at)
    assert_error(put(aapi, w, None, token=w.a.token), 404, "not_found")


def test_s08_without_a_valid_login_it_is_401_before_everything(
    aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    for sid in (w.id, "not-a-uuid"):
        assert_unauthorized(aapi.put_contribute_closes_at_raw(None, sid, b"{"))
        assert_unauthorized(aapi.put_contribute_closes_at_raw("not-a-token", sid, b"{"))
    clock.set(w.reveal_at)
    assert_unauthorized(aapi.put_contribute_closes_at_raw(None, w.id, b"{"))


# ---------------------------------------------------------------- 9. 시즌 주인의 질문 더하기


def test_s09_the_owner_adds_questions_after_the_deadline_until_reveal(
    c: Contrib, aapi: AnswerApi, w: CW, clock: FakeClock
) -> None:
    m = Manage(aapi)
    for i, when in enumerate((w.closes_at, w.closes_at + US, w.reveal_at - US)):
        clock.set(when)
        r = c.post(w.a.token, w.code, {"text": f"참여자 {i}"})
        assert_error(r, 409, "contribute_closed")
        detail_ok(m.add_question(w.owner.token, w.id, {"text": f"주인 {i}"}), 201)
    clock.set(w.reveal_at)
    r = m.add_question(w.owner.token, w.id, {"text": "주인 공개 정각"})
    assert_error(r, 409, "season_revealed")


# ---------------------------------------------------------------- 10. 기존 시즌


@pytest.mark.parametrize(
    "left", [timedelta(hours=72), timedelta(hours=5), US], ids=["72h", "5h", "1us"]
)
async def test_s10_an_existing_season_near_reveal_takes_contributions(
    c: Contrib, aapi: AnswerApi, make: Factory, clock: FakeClock, auth_db: Any, left: timedelta
) -> None:
    # 열이 생기기 전에 만든 시즌처럼 DB에 직접 넣는다(마감 열에 값을 주지 않는다).
    a = aapi.person(f"가람{uuid.uuid4().hex[:8]}")
    reveal = clock() + timedelta(days=5)
    season = await make.season(reveal_at=reveal, created_at=clock() - DAY)
    question = await make.question(season)
    row = await stored_season(auth_db, str(season.id))
    assert row["contribute_deadline"] is None
    code = str(row["invite_code"])
    aapi.answer(a, code, str(question.id), "가람의 답")
    clock.set(reveal - left)
    viewer = aapi.summary_ok(a, code)["viewer"]
    assert viewer["can_contribute"] is True
    assert instant(viewer["contribute_closes_at"]) == reveal
    qid = c.add(a, code, "72시간 안에 보탠다")
    assert qid in {r["id"] for r in await question_rows(auth_db, str(season.id))}


# ---------------------------------------------------------------- 11. 혼자 시즌


async def test_s11_a_solo_season_keeps_its_deadline_when_it_becomes_a_link_season(
    c: Contrib, aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    w = make_cw(aapi, visibility="private", closes_before=None)
    d = w.reveal_at - 2 * DAY
    assert instant(detail_ok(put(aapi, w, d))["contribute_closes_at"]) == d
    r = aapi.put_visibility(w.owner.token, w.id, {"visibility": "link"})
    assert instant(detail_ok(r)["contribute_closes_at"]) == d
    assert await deadline_row(auth_db, w) == d
    aapi.answer(w.a, w.code, w.q("오늘 질문"), "가람의 답")
    clock.set(d - US)
    c.add(w.a, w.code, "링크 시즌이 된 뒤")
    clock.set(d)
    r = c.post(w.a.token, w.code, {"text": "마감 정각"})
    assert_error(r, 409, "contribute_closed")


# ---------------------------------------------------------------- 성공이 바꾸는 것


async def test_a_successful_put_changes_only_the_deadline(
    aapi: AnswerApi, w: CW, auth_db: Any
) -> None:
    before = detail_ok(aapi.get_season(w.owner.token, w.id))
    row = await stored_season(auth_db, w.id)
    d = aapi.clock() + timedelta(days=1, microseconds=3)
    body = {
        "contribute_closes_at": d.isoformat(),
        "reveal_at": (w.reveal_at + DAY).isoformat(),
        "title": "바뀌면 안 됨",
        "visibility": "private",
        "past_season_at": None,
    }
    season = detail_ok(aapi.put_contribute_closes_at(w.owner.token, w.id, body))
    assert instant(season["contribute_closes_at"]) == d
    assert {k for k in season if season[k] != before[k]} == {"contribute_closes_at"}
    assert detail_ok(aapi.get_season(w.owner.token, w.id)) == season
    after = await stored_season(auth_db, w.id)
    assert {k for k in row if row[k] != after[k]} == {"contribute_deadline"}
    assert after["contribute_deadline"] == d
    listed = [s for s in aapi.seasons_all(w.owner.token) if s["id"] == w.id]
    assert [instant(s["contribute_closes_at"]) for s in listed] == [d]


async def test_failed_puts_leave_the_database_unchanged(
    aapi: AnswerApi, w: CW, clock: FakeClock, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    for r in (
        put(aapi, w, clock()),
        put(aapi, w, w.reveal_at + US),
        put(aapi, w, "bad"),
        put(aapi, w, None, token=w.a.token),
        aapi.put_contribute_closes_at_raw(w.owner.token, w.id, b"["),
        aapi.put_contribute_closes_at(w.owner.token, w.id, {}),
    ):
        assert r.status_code in (400, 404), r.text
    clock.set(w.reveal_at)
    assert put(aapi, w, None).status_code == 409
    assert await dump_database(auth_db) == before


# ---------------------------------------------------------------- reveal-at과 같은 공통 규칙


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_a_naive_clock_and_a_database_error_are_503(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, w: CW, auth_db: Any
) -> None:
    from tests.acceptance.support import tables_renamed

    naive = answer_app_factory(app_clock=NaiveClock())
    for sid in (w.id, "not-a-uuid"):
        r = naive.put_contribute_closes_at_raw(w.owner.token, sid, b"{")
        assert_error(r, 503, "unavailable")
        assert_unauthorized(naive.put_contribute_closes_at_raw(None, sid, b"{"))
    async with tables_renamed(auth_db):
        r = put(aapi, w, None)
    assert_error(r, 503, "unavailable")
    assert await deadline_row(auth_db, w) == w.deadline


@pytest.mark.parametrize("n", [1, 29], ids=["1-question", "29-questions"])
def test_a_successful_put_takes_at_most_5_queries(aapi: AnswerApi, n: int) -> None:
    w = make_cw(aapi, [(f"주인 질문 {i}", "present") for i in range(n)])
    for value in (w.closes_at - DAY, None):
        with count_queries() as captured:
            r = put(aapi, w, value)
        assert r.status_code == 200, r.text
        assert len(captured) <= CAP_PUT, "\n---\n".join(x.statement for x in captured)


def test_put_responses_are_not_cached(aapi: AnswerApi, w: CW) -> None:
    rs = [put(aapi, w, None), put(aapi, w, "bad"), put(aapi, w, None, token=w.a.token)]
    assert [r.status_code for r in rs] == [200, 400, 404]
    for r in rs:
        assert r.headers.get("cache-control") == "no-store", (r.status_code, r.headers)


def test_a_cookie_put_is_csrf_checked_first_and_a_bearer_put_is_not(web: WebApi) -> None:
    owner = web.web_login(nickname=f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    path = f"/seasons/{season['id']}/contribute-closes-at"
    d = web.clock() + HOUR
    body = {"contribute_closes_at": d.isoformat()}
    evil = "https://evil.example"
    assert_forbidden(web.send("PUT", path, cookie=owner.token, json=body, origin=evil))
    assert_forbidden(web.send("PUT", path, cookie=owner.token, json=body, x_client=None))
    missing = "/seasons/not-a-uuid/contribute-closes-at"
    assert_forbidden(web.send("PUT", missing, cookie=owner.token, content=b"{", origin=None))
    r = web.send("PUT", path, cookie=owner.token, json=body)
    assert r.status_code == 200, r.text
    assert instant(r.json()["season"]["contribute_closes_at"]) == d
    r = web.send(
        "PUT",
        path,
        bearer=owner.token,
        json={"contribute_closes_at": None},
        origin=evil,
        x_client=None,
    )
    assert r.status_code == 200, r.text


# ---------------------------------------------------------------- 성질: 실제 마감 = min 규칙


# 한 단계: (무엇을, 기준, 기준에서 몇 µs). 기준은 요청하는 때의 clock, 지금 공개일, 정한 마감이다.
# 공개일은 20일 안에 둔다(로그인 세션 30일을 넘기지 않게).
near = st.sampled_from([-1, 0, 1])
anywhere = st.integers(min_value=-2 * DAY // US, max_value=20 * DAY // US)
steps = st.one_of(
    st.tuples(st.just("deadline"), st.sampled_from(["now", "reveal", "deadline"]), near | anywhere),
    st.tuples(st.just("null"), st.just("now"), st.just(0)),
    st.tuples(st.just("reveal"), st.just("now"), near | anywhere),
    st.tuples(st.just("reveal"), st.just("deadline"), near),
)


def test_the_effective_deadline_is_always_the_earlier_of_the_set_one_and_reveal(
    c: Contrib, aapi: AnswerApi, clock: FakeClock
) -> None:
    """마감 정하기·공개일 바꾸기를 어떤 순서로 섞어도, 성공한 요청 뒤마다 `SeasonDetail`과 참여자의
    `viewer`는 모형의 `min` 규칙과 같고, 보태기는 그 마감 1µs 전에 되고 마감에 안 된다."""
    w = make_cw(aapi, closes_before=None)

    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    @given(ops=st.lists(steps, min_size=1, max_size=6))
    @example(ops=[("deadline", "reveal", -1), ("reveal", "deadline", 0), ("reveal", "now", 10**12)])
    @example(ops=[("deadline", "reveal", -1), ("reveal", "deadline", -1)])
    @example(ops=[("deadline", "reveal", 0), ("reveal", "now", 15 * DAY // US)])
    @example(ops=[("deadline", "now", 1), ("null", "now", 0)])
    def run(ops: list[tuple[str, str, int]]) -> None:
        now = clock.set(AUTH_T0)
        reveal, deadline = now + 10 * DAY, None
        put_reveal(aapi, w, reveal)
        detail_ok(put(aapi, w, None))
        for kind, base, delta in ops:
            origin = {"now": now, "reveal": reveal, "deadline": deadline or reveal}[base]
            when = origin + delta * US
            if kind == "null":
                season = detail_ok(put(aapi, w, None))
                deadline = None
            elif kind == "deadline":
                r = put(aapi, w, when)
                if not now < when <= reveal:
                    assert_error(r, 400, INVALID)
                    continue
                season = detail_ok(r)
                deadline = None if when == reveal else when
            else:
                r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": when.isoformat()})
                if when < now + HOUR:
                    assert_error(r, 400, "invalid_reveal_at")
                    continue
                season = detail_ok(r)
                reveal = when
            expected = reveal if deadline is None else min(deadline, reveal)
            assert instant(season["contribute_closes_at"]) == expected, (kind, base, delta)
            assert instant(season["reveal_at"]) == reveal
            shown = aapi.summary_ok(w.a, w.code)["viewer"]["contribute_closes_at"]
            assert instant(shown) == expected
        expected = reveal if deadline is None else min(deadline, reveal)
        clock.set(expected - US)
        qid = c.add(w.a, w.code, "마감 직전 성질")
        c.delete_ok(w.a, w.code, qid)
        clock.set(expected)
        error = "season_revealed" if expected == reveal else "contribute_closed"
        assert_error(c.post(w.a.token, w.code, {"text": "마감 정각 성질"}), 409, error)

    run()
