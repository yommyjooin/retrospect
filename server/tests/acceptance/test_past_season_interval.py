"""계약: `docs/architecture/contracts/seasons.md` "지난 시즌 전환 간격 (#330)" → "`PUT
/seasons/{season_id}/past-season-at` (전환 시각 바꾸기)", "지난 시즌 전환 간격의 경계".

검사 순서(앞 단계에서 걸리면 뒤는 보지 않는다): 1 인증 401 → 2 404 not_found(UUID 아님, 없는
시즌, 남의 시즌, 주인 없는 시즌, 지운 시즌) → 3 지난 시즌(`clock() >=` 지금 값으로 계산한
`past_season_at`) 409 season_past → 4 본문 JSON 객체 아님 400 invalid_body → 5 형식(`reveal_at`과
같음, 오프셋 필수. 키 없음·null·틀린 형식) 400 invalid_past_season_at → 6 범위 `reveal_at + 1일 <=
값 <= reveal_at + 90일` 아니면 400 invalid_past_season_at → 7 `값 < clock() + 1시간`이면 400
invalid_past_season_at(Q-330a).

- 공개 전·공개 후(고정된 시즌 포함)·닫힌 시즌 모두 받는다.
- 성공 `200 {"season": SeasonDetail}`. 간격은 `값 - reveal_at`(마이크로초까지). 응답의
  `past_season_at`은 보낸 시각. 그 밖의 키는 그대로. 같은 값도 범위 안이면 200.
- 실패는 아무것도 바꾸지 않는다. 쿼리 수 8 이하. CSRF·CORS·캐시 금지·503 순서는 `reveal-at`과 같다.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import (
    KST,
    UTC,
    Factory,
    FakeClock,
    dump_database,
    instant,
    tables_renamed,
)
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_season_manage import (
    MW,
    Manage,
    assert_error,
    detail_of,
    make_mw,
    missing_uuid,
    season_row,
)
from tests.acceptance.support_web import WebApi, assert_forbidden
from tests.acceptance.support_zones import (
    DAY,
    HOUR,
    US,
    clock_to,
    expect_interval,
    past_ok,
    put_past,
    put_past_raw,
)

CAP_MANAGE = 8
COMPUTED = {"past_season_at"}


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def put(aapi: AnswerApi, w: MW, value: object, token: str | None = None) -> Any:
    return put_past(aapi, token or w.owner.token, w.id, value)


def invalid(r: Any) -> None:
    assert_error(r, 400, "invalid_past_season_at")


def set_interval(aapi: AnswerApi, w: MW, interval: timedelta) -> dict[str, Any]:
    return past_ok(put(aapi, w, w.reveal_at + interval), w.reveal_at, w.reveal_at + interval)


def at(aapi: AnswerApi, clock: FakeClock, w: MW, when: datetime) -> None:
    clock_to(aapi, clock, when, w.owner)


# ---------------------------------------------------------------- 성공


async def test_the_owner_sets_past_season_at_and_the_interval_is_stored_to_the_microsecond(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    sent = w.reveal_at + timedelta(days=30, microseconds=123_457)
    season = past_ok(put(aapi, w, sent), w.reveal_at, sent)
    assert instant(season["past_season_at"]) == sent
    assert detail_of(aapi, w) == season
    row = await season_row(auth_db, w.id)
    assert row["past_season_interval"] == timedelta(days=30, microseconds=123_457)


async def test_only_the_interval_changes_and_every_other_field_stays_the_same(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    before_row = await season_row(auth_db, w.id)
    season = set_interval(aapi, w, timedelta(days=45))
    after_row = await season_row(auth_db, w.id)
    assert {k for k in before_row if before_row[k] != after_row[k]} == {"past_season_interval"}
    assert {k: v for k, v in season.items() if k not in COMPUTED} == {
        k: v for k, v in w.season.items() if k not in COMPUTED
    }
    assert instant(season["reveal_at"]) == w.reveal_at
    assert season["contribute_closes_at"] == w.season["contribute_closes_at"]


def test_the_offset_of_the_sent_time_does_not_matter(aapi: AnswerApi, w: MW) -> None:
    sent = w.reveal_at + timedelta(days=21, microseconds=7)
    for shown in (
        sent.astimezone(KST).isoformat(),
        sent.astimezone(timezone(timedelta(hours=-5, minutes=-30))).isoformat(),
        sent.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
    ):
        past_ok(put(aapi, w, shown), w.reveal_at, sent)


def test_other_keys_in_the_body_are_ignored(aapi: AnswerApi, w: MW) -> None:
    sent = w.reveal_at + timedelta(days=30)
    body = {
        "past_season_at": sent.isoformat(),
        "reveal_at": (w.reveal_at + timedelta(days=5)).isoformat(),
        "past_season_interval": 1,
        "title": "바뀌면 안 됨",
        "closed": True,
    }
    season = past_ok(put_past(aapi, w.owner.token, w.id, body=body), w.reveal_at, sent)
    assert instant(season["reveal_at"]) == w.reveal_at
    assert season["title"] == w.season["title"]
    assert season["closed"] is False


async def test_sending_the_current_value_again_is_200_and_changes_nothing(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    before = await dump_database(auth_db)
    past_ok(put(aapi, w, w.reveal_at + timedelta(days=14)), w.reveal_at, w.reveal_at + 14 * DAY)
    assert await dump_database(auth_db) == before


def test_the_time_can_be_changed_many_times(aapi: AnswerApi, w: MW) -> None:
    for days in (30, 2, 90, 1, 14):
        set_interval(aapi, w, timedelta(days=days))


# ---------------------------------------------------------------- 범위 (6단계)


@pytest.mark.parametrize(
    ("offset", "accepted"),
    [
        (DAY - US, False),
        (DAY, True),
        (90 * DAY, True),
        (90 * DAY + US, False),
        (timedelta(0), False),
        (91 * DAY, False),
        (-DAY, False),
        (HOUR, False),
    ],
    ids=["1d-minus-1us", "1d", "90d", "90d-plus-1us", "zero", "91d", "minus-1d", "1h"],
)
async def test_past_season_at_must_be_between_reveal_plus_1_day_and_plus_90_days(
    aapi: AnswerApi, w: MW, auth_db: Any, offset: timedelta, accepted: bool
) -> None:
    sent = w.reveal_at + offset
    if accepted:
        past_ok(put(aapi, w, sent), w.reveal_at, sent)
        return
    before = await dump_database(auth_db)
    invalid(put(aapi, w, sent))
    assert await dump_database(auth_db) == before


def test_the_range_compares_instants_whatever_the_offsets(aapi: AnswerApi, w: MW) -> None:
    edge = w.reveal_at + 90 * DAY
    invalid(put(aapi, w, (edge + US).astimezone(KST).isoformat()))
    past_ok(
        put(aapi, w, edge.astimezone(timezone(timedelta(hours=-11))).isoformat()), w.reveal_at, edge
    )


# ---------------------------------------------------------------- 형식 (5단계)


@pytest.mark.parametrize(
    "value",
    [
        "2031-04-01",
        "2031-04-01T19:00:00",
        1767088800,
        None,
        True,
        "",
        "내일",
        ["2031-04-01T19:00:00Z"],
        {"at": "2031-04-01T19:00:00Z"},
    ],
    ids=["date-only", "no-offset", "number", "null", "bool", "empty", "words", "list", "object"],
)
def test_a_value_outside_the_reveal_at_format_is_invalid_past_season_at(
    aapi: AnswerApi, w: MW, value: object
) -> None:
    invalid(put(aapi, w, value))


def test_a_missing_key_is_invalid_past_season_at(aapi: AnswerApi, w: MW) -> None:
    invalid(put_past(aapi, w.owner.token, w.id, body={}))
    invalid(put_past(aapi, w.owner.token, w.id, body={"pastSeasonAt": "2031-05-01T00:00:00Z"}))


@pytest.mark.parametrize(
    "content", [b"[]", b"{", b'"x"', b"null", b"1"], ids=["list", "broken", "string", "null", "num"]
)
def test_a_body_that_is_not_a_json_object_is_invalid_body(
    aapi: AnswerApi, w: MW, content: bytes
) -> None:
    assert_error(put_past_raw(aapi, w.owner.token, w.id, content), 400, "invalid_body")


# ---------------------------------------------------------------- 공개 뒤 (7단계, Q-330a)


def test_after_reveal_one_hour_from_now_is_accepted_and_one_microsecond_less_is_not(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    set_interval(aapi, w, 30 * DAY)
    now = w.reveal_at + 20 * DAY
    at(aapi, clock, w, now)
    invalid(put(aapi, w, now + HOUR - US))
    invalid(put(aapi, w, w.reveal_at + 10 * DAY))
    season = past_ok(put(aapi, w, now + HOUR), w.reveal_at, now + HOUR)
    assert instant(season["past_season_at"]) - w.reveal_at == 20 * DAY + HOUR


def test_after_reveal_the_time_can_be_moved_later(aapi: AnswerApi, clock: FakeClock, w: MW) -> None:
    at(aapi, clock, w, w.reveal_at + 13 * DAY)
    set_interval(aapi, w, 60 * DAY)
    at(aapi, clock, w, w.reveal_at + 40 * DAY)
    set_interval(aapi, w, 90 * DAY)


def test_before_reveal_the_range_check_alone_decides(aapi: AnswerApi, clock: FakeClock) -> None:
    w = make_mw(aapi, reveal_in=HOUR + US)
    # 공개 전이면 reveal_at + 1일은 늘 clock() + 1시간보다 뒤다.
    past_ok(put(aapi, w, w.reveal_at + DAY), w.reveal_at, w.reveal_at + DAY)


async def test_a_fixed_roster_season_before_its_reveal_at_is_accepted(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    from sqlalchemy import text

    async with auth_db.begin() as conn:
        await conn.execute(
            text("UPDATE seasons SET roster_fixed_at = :t WHERE id = :s"),
            {"t": aapi.clock(), "s": uuid.UUID(w.id)},
        )
    set_interval(aapi, w, 30 * DAY)


# ---------------------------------------------------------------- 지난 시즌 (3단계)


def test_one_microsecond_before_past_season_at_the_change_is_200(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    at(aapi, clock, w, w.reveal_at + 14 * DAY - US)
    set_interval(aapi, w, 20 * DAY)


async def test_at_past_season_at_the_change_is_409_season_past_even_for_a_value_in_range(
    aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    at(aapi, clock, w, w.reveal_at + 14 * DAY)
    before = await dump_database(auth_db)
    assert_error(put(aapi, w, w.reveal_at + 30 * DAY), 409, "season_past")
    assert_error(put(aapi, w, w.reveal_at + 90 * DAY), 409, "season_past")
    assert await dump_database(auth_db) == before


def test_season_past_comes_before_invalid_body_and_invalid_past_season_at(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    at(aapi, clock, w, w.reveal_at + 14 * DAY)
    assert_error(put_past_raw(aapi, w.owner.token, w.id, b"{"), 409, "season_past")
    assert_error(put(aapi, w, "bad"), 409, "season_past")
    assert_error(put(aapi, w, w.reveal_at), 409, "season_past")


def test_season_past_uses_the_changed_interval(aapi: AnswerApi, clock: FakeClock, w: MW) -> None:
    set_interval(aapi, w, 20 * DAY)
    at(aapi, clock, w, w.reveal_at + 20 * DAY - US)
    set_interval(aapi, w, 25 * DAY)
    at(aapi, clock, w, w.reveal_at + 25 * DAY)
    assert_error(put(aapi, w, w.reveal_at + 30 * DAY), 409, "season_past")


def test_a_longer_interval_keeps_the_change_open_after_14_days(
    aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    set_interval(aapi, w, 60 * DAY)
    at(aapi, clock, w, w.reveal_at + 14 * DAY)
    set_interval(aapi, w, 50 * DAY)


# ---------------------------------------------------------------- 닫힌 시즌


def test_a_closed_season_accepts_the_change_before_and_after_reveal(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    assert m.close(w.owner.token, w.id).status_code == 200
    set_interval(aapi, w, 30 * DAY)
    at(aapi, clock, w, w.reveal_at + DAY)
    season = set_interval(aapi, w, 40 * DAY)
    assert season["closed"] is True


# ---------------------------------------------------------------- 인증·404


def test_without_a_valid_login_the_change_is_401(aapi: AnswerApi, w: MW) -> None:
    for r in (
        put_past(aapi, None, w.id, w.reveal_at + 30 * DAY),
        put_past(aapi, None, w.id, w.reveal_at + 30 * DAY, authorization="Bearer nope"),
        put_past(aapi, None, "not-a-uuid", "bad", authorization="Basic eDp5"),
    ):
        assert_error(r, 401, "unauthorized")
        assert r.headers.get("www-authenticate") == "Bearer"


@pytest.mark.parametrize("target", ["not-a-uuid", "missing"])
def test_a_non_uuid_or_missing_season_is_404(aapi: AnswerApi, w: MW, target: str) -> None:
    sid = missing_uuid() if target == "missing" else target
    r = put_past(aapi, w.owner.token, sid, w.reveal_at + 30 * DAY)
    assert_error(r, 404, "not_found")


async def test_another_accounts_season_is_404_and_unchanged(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    aapi.answer(other, w.code, w.q(0), "참여자여도 주인은 아니다")
    before = await season_row(auth_db, w.id)
    assert_error(put(aapi, w, w.reveal_at + 30 * DAY, token=other.token), 404, "not_found")
    assert await season_row(auth_db, w.id) == before


async def test_an_ownerless_season_is_404(aapi: AnswerApi, make: Factory, auth_db: Any) -> None:
    me = aapi.person(f"나{uuid.uuid4().hex[:6]}")
    reveal = aapi.clock() + timedelta(days=3)
    season = await make.season(SimpleNamespace(id=None), reveal_at=reveal)
    before = await season_row(auth_db, str(season.id))
    r = put_past(aapi, me.token, str(season.id), reveal + 30 * DAY)
    assert_error(r, 404, "not_found")
    assert await season_row(auth_db, str(season.id)) == before


def test_a_deleted_season_is_404(m: Manage, aapi: AnswerApi, w: MW) -> None:
    assert m.delete_season(w.owner.token, w.id).status_code == 204
    assert_error(put(aapi, w, w.reveal_at + 30 * DAY), 404, "not_found")


def test_404_comes_before_409_and_400(aapi: AnswerApi, clock: FakeClock, w: MW) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    assert_error(put_past_raw(aapi, other.token, w.id, b"{"), 404, "not_found")
    assert_error(put(aapi, w, "bad", token=other.token), 404, "not_found")
    clock.set(w.reveal_at + 14 * DAY)
    aapi.relogin(other)
    assert_error(put(aapi, w, w.reveal_at + 30 * DAY, token=other.token), 404, "not_found")


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_any_well_formed_token_is_503_before_404_409_and_400(
    answer_app_factory: AnswerAppFactory, w: MW, auth_db: Any
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    before = await season_row(auth_db, w.id)
    value = (w.reveal_at + 30 * DAY).isoformat()
    for token in (w.owner.token, "unknownTokenUnknownToken0123"):
        for r in (
            put_past(naive, token, w.id, value),
            put_past(naive, token, "not-a-uuid", value),
            put_past(naive, token, missing_uuid(), value),
            put_past_raw(naive, token, w.id, b"{"),
            put_past(naive, token, w.id, "bad"),
        ):
            assert_error(r, 503, "unavailable")
    assert await season_row(auth_db, w.id) == before


# ---------------------------------------------------------------- 실패는 아무것도 바꾸지 않는다


async def test_failed_changes_leave_the_database_unchanged(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    before = await dump_database(auth_db)
    invalid(put(aapi, w, w.reveal_at + DAY - US))
    invalid(put(aapi, w, w.reveal_at + 90 * DAY + US))
    invalid(put(aapi, w, "2031-04-01T00:00:00"))
    assert_error(put_past_raw(aapi, w.owner.token, w.id, b"[]"), 400, "invalid_body")
    assert_error(put(aapi, w, w.reveal_at + 30 * DAY, token=other.token), 404, "not_found")
    assert await dump_database(auth_db) == before


async def test_a_database_error_during_the_change_is_503(
    aapi: AnswerApi, w: MW, auth_db: Any
) -> None:
    async with tables_renamed(auth_db):
        r = put(aapi, w, w.reveal_at + 30 * DAY)
    assert_error(r, 503, "unavailable")
    assert instant(detail_of(aapi, w)["past_season_at"]) == w.reveal_at + 14 * DAY


# ---------------------------------------------------------------- 쿼리 수·웹


@pytest.mark.parametrize("n_questions", [1, 10], ids=["1-question", "10-questions"])
def test_a_successful_change_takes_at_most_8_queries(aapi: AnswerApi, n_questions: int) -> None:
    w = make_mw(aapi, [f"질문 {i}" for i in range(n_questions)])
    for _ in range(3):
        g = aapi.person(f"손님{uuid.uuid4().hex[:6]}")
        aapi.answer(g, w.code, w.q(0), "답")
    sent = w.reveal_at + 30 * DAY
    with count_queries() as captured:
        r = put(aapi, w, sent)
    assert r.status_code == 200, r.text
    expect_interval(w.id, 30 * DAY)
    assert len(captured) <= CAP_MANAGE, "\n---\n".join(c.statement for c in captured)


def test_a_cookie_change_with_a_foreign_origin_is_403_and_changes_nothing(web: WebApi) -> None:
    owner = web.web_login(nickname=f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    sent = (instant(season["reveal_at"]) + 30 * DAY).isoformat()
    path = f"/seasons/{season['id']}/past-season-at"
    body = {"past_season_at": sent}
    assert_forbidden(web.send("PUT", path, cookie=owner.token, json=body, origin="https://evil.x"))
    assert_forbidden(web.send("PUT", path, cookie=owner.token, json=body, x_client=None))
    assert_forbidden(
        web.send(
            "PUT",
            "/seasons/not-a-uuid/past-season-at",
            cookie=owner.token,
            content=b"{",
            origin=None,
        )
    )
    r = web.send("PUT", path, cookie=owner.token, json=body)
    assert r.status_code == 200, r.text
    expect_interval(season["id"], 30 * DAY)
    assert instant(r.json()["season"]["past_season_at"]) == instant(sent)


def test_a_bearer_change_is_not_csrf_checked(web: WebApi) -> None:
    owner = web.person(f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    sent = (instant(season["reveal_at"]) + 30 * DAY).isoformat()
    r = web.send(
        "PUT",
        f"/seasons/{season['id']}/past-season-at",
        bearer=owner.token,
        json={"past_season_at": sent},
        origin="https://evil.example",
        x_client=None,
    )
    assert r.status_code == 200, r.text
    expect_interval(season["id"], 30 * DAY)


def test_the_change_response_is_not_cached(aapi: AnswerApi, w: MW) -> None:
    r = put(aapi, w, w.reveal_at + 30 * DAY)
    assert r.status_code == 200, r.text
    expect_interval(w.id, 30 * DAY)
    assert r.headers.get("cache-control") == "no-store", r.headers
