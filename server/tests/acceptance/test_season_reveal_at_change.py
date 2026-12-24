"""계약: `docs/architecture/contracts/seasons.md` "`PUT /seasons/{season_id}/reveal-at` (#172,
공개일 바꾸기)", "경계와 오류"(공개일 바꾸기, 계산 시각).

검사 순서(앞 단계에서 걸리면 뒤는 보지 않는다):
1 인증 401 → 2 UUID 아님·없음·주인 아님·주인 없음 404 not_found → 3 공개(`clock() >= reveal_at`)
409 season_revealed → 4 본문 JSON 객체 아님 400 invalid_body → 5 reveal_at 형식·범위
(`clock() + 1시간 <= reveal_at <= clock() + 365일`) 400 invalid_reveal_at.

- 성공: `200 {"season": SeasonDetail}`. `reveal_at`만 바뀌고 두 계산 시각은 새 값에서 다시 계산.
  여기 시즌은 보태기 마감을 정하지 않아 마감이 새 `reveal_at`이다(#737). 마감을 정한 시즌은
  `test_contribute_deadline.py`.
  다른 필드·질문은 그대로. 같은 값도 범위 안이면 200.
- 실패한 요청은 아무것도 바꾸지 않는다. 성공 요청 쿼리 수 5 이하(#280에서 4 → 5).
- naive clock의 503 순서는 `POST /seasons`와 같다. 세션 쿠키 CSRF는 auth "웹 세션".
- 바꾼 공개일이 공개 판단을 옮긴다: 공개 신호는 #76 3덩어리 계약의 것(공개 뒤 질문
  `question_not_open`↔201, 연출 본 기록 `not_revealed`↔201, 답 목록의 남의 답 본문).
동시성은 `test_season_settings_races.py`.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    KST,
    UTC,
    Factory,
    FakeClock,
    dump_database,
    instant,
)
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory, Person
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_settings import (
    COMPUTED_KEYS,
    HOUR,
    PAST,
    YEAR,
    SettingsWorld,
    assert_error,
    assert_unauthorized,
    make_world,
    season_ok,
    stored_season,
    without,
)
from tests.acceptance.support_web import WebApi, assert_forbidden

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
CAP_REVEAL_AT = 5  # #280: 4 → 5


@pytest.fixture
def sw(aapi: AnswerApi) -> SettingsWorld:
    return make_world(aapi)


def put(aapi: AnswerApi, sw: SettingsWorld, when: datetime | str, token: str | None = None) -> Any:
    value = when if isinstance(when, str) else when.isoformat()
    return aapi.put_reveal_at(token or sw.owner.token, sw.id, {"reveal_at": value})


def detail(aapi: AnswerApi, sw: SettingsWorld) -> dict[str, Any]:
    r = aapi.get_season(sw.owner.token, sw.id)
    return season_ok(r)


# ---------------------------------------------------------------- 성공


async def test_the_owner_changes_reveal_at_and_gets_the_season_detail(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    new = aapi.clock() + timedelta(days=10, microseconds=654_321)
    season = season_ok(put(aapi, sw, new))
    assert instant(season["reveal_at"]) == new
    row = await stored_season(auth_db, sw.id)
    assert row["reveal_at"] == new
    assert detail(aapi, sw) == season


def test_the_computed_times_are_recalculated_from_the_new_reveal_at(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    new = aapi.clock() + timedelta(days=50, microseconds=1)
    season = season_ok(put(aapi, sw, new))
    assert instant(season["contribute_closes_at"]) == new
    assert instant(season["past_season_at"]) == new + PAST
    assert instant(season["contribute_closes_at"]) != instant(sw.season["contribute_closes_at"])
    again = detail(aapi, sw)
    assert instant(again["contribute_closes_at"]) == new
    assert instant(again["past_season_at"]) == new + PAST


def test_moving_reveal_at_earlier_also_recalculates_the_computed_times(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    new = aapi.clock() + HOUR + timedelta(minutes=5)
    assert new < sw.reveal_at
    season = season_ok(put(aapi, sw, new))
    assert instant(season["contribute_closes_at"]) == new
    assert instant(season["past_season_at"]) == new + PAST


async def test_only_reveal_at_changes_and_every_other_field_stays_the_same(
    aapi: AnswerApi, auth_db: Any
) -> None:
    sw = make_world(aapi, visibility="private")
    before_row = await stored_season(auth_db, sw.id)
    season = season_ok(put(aapi, sw, aapi.clock() + timedelta(days=9)))
    assert without(season, COMPUTED_KEYS) == without(sw.season, COMPUTED_KEYS)
    after_row = await stored_season(auth_db, sw.id)
    changed = {k for k in before_row if before_row[k] != after_row[k]}
    assert changed == {"reveal_at"}, changed


def test_reveal_at_is_stored_as_the_given_instant_whatever_the_offset(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    new = aapi.clock() + timedelta(days=3, microseconds=7)
    for shown in (
        new.astimezone(KST).isoformat(),
        new.astimezone(timezone(timedelta(hours=-5, minutes=-30))).isoformat(),
        new.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
    ):
        season = season_ok(put(aapi, sw, shown))
        assert instant(season["reveal_at"]) == new


def test_sending_the_current_reveal_at_again_is_200_and_changes_nothing(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    season = season_ok(put(aapi, sw, sw.season["reveal_at"]))
    assert season == detail(aapi, sw)
    assert instant(season["reveal_at"]) == sw.reveal_at
    assert without(season, COMPUTED_KEYS) == without(sw.season, COMPUTED_KEYS)


def test_the_current_reveal_at_less_than_one_hour_away_is_invalid_when_sent_again(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    sw = make_world(aapi, reveal_in=timedelta(minutes=30))
    assert_error(put(aapi, sw, sw.reveal_at), 400, "invalid_reveal_at")
    assert instant(detail(aapi, sw)["reveal_at"]) == sw.reveal_at


def test_reveal_at_can_be_changed_many_times(aapi: AnswerApi, sw: SettingsWorld) -> None:
    for days in (3, 30, 2, 200):
        new = aapi.clock() + timedelta(days=days)
        assert instant(season_ok(put(aapi, sw, new))["reveal_at"]) == new
    assert instant(detail(aapi, sw)["reveal_at"]) == aapi.clock() + timedelta(days=200)


def test_other_keys_in_the_body_are_ignored(aapi: AnswerApi, sw: SettingsWorld) -> None:
    new = aapi.clock() + timedelta(days=4)
    body = {
        "reveal_at": new.isoformat(),
        "visibility": "private",
        "title": "바꾼 제목",
        "theme": "바꾼 테마",
        "question_set": "year_end",
        "invite_code": "ZZZZ-ZZZZ",
        "id": str(uuid.uuid4()),
        "contribute_closes_at": aapi.clock().isoformat(),
        "past_season_at": aapi.clock().isoformat(),
        "questions": ["새 질문"],
    }
    season = season_ok(aapi.put_reveal_at(sw.owner.token, sw.id, body))
    assert instant(season["reveal_at"]) == new
    assert without(season, COMPUTED_KEYS) == without(sw.season, COMPUTED_KEYS)


def test_the_invite_shows_the_new_reveal_at(aapi: AnswerApi, sw: SettingsWorld) -> None:
    new = aapi.clock() + timedelta(days=6)
    season_ok(put(aapi, sw, new))
    r = aapi.invite(sw.code)
    assert r.status_code == 200, r.text
    assert instant(r.json()["season"]["reveal_at"]) == new


# ---------------------------------------------------------------- 바꾼 공개일로 공개 전·공개를 판단


def _bodies_seen_by(aapi: AnswerApi, p: Person, code: str) -> set[str]:
    return {a["body"] for a in aapi.answers_all(p, code) if not a["is_mine"]}


def assert_before_reveal(aapi: AnswerApi, sw: SettingsWorld, reader: Person, others: str) -> None:
    """공개 전 신호(`contracts/answers.md` #76 3덩어리): 공개 뒤 질문은 `question_not_open`,
    연출 본 기록은 `not_revealed`, 답 목록에 남의 답 본문이 없다."""
    r = aapi.post_answer(sw.owner.token, sw.code, {"question_id": sw.q_after, "body": "x"})
    assert_error(r, 409, "question_not_open")
    assert_error(aapi.reveal_seen(reader.token, sw.code), 409, "not_revealed")
    assert others not in _bodies_seen_by(aapi, reader, sw.code)


def assert_revealed(aapi: AnswerApi, sw: SettingsWorld, reader: Person, others: str) -> None:
    """공개 신호: 답 목록에 남의 남긴 답 본문, 연출 본 기록 201, 공개 뒤 질문 201."""
    assert others in _bodies_seen_by(aapi, reader, sw.code)
    r = aapi.reveal_seen(reader.token, sw.code)
    assert r.status_code == 201, r.text
    aapi.answer(sw.owner, sw.code, sw.q_after, "공개 뒤 답")


def test_after_moving_reveal_at_later_the_old_time_is_still_before_reveal(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    old = sw.reveal_at
    new = old + timedelta(days=3)
    owners = f"주인 본문 {uuid.uuid4().hex}"
    aapi.answer(sw.owner, sw.code, sw.q_before, owners)
    season_ok(put(aapi, sw, new))
    clock.set(old)
    guest = aapi.person(f"손님{uuid.uuid4().hex[:6]}")
    aapi.answer(guest, sw.code, sw.q_before, "아직 공개 전")
    assert_before_reveal(aapi, sw, guest, owners)
    clock.set(new - US)
    late = aapi.person(f"늦게{uuid.uuid4().hex[:6]}")
    aapi.answer(late, sw.code, sw.q_before, "새 공개일 1µs 전")
    assert_before_reveal(aapi, sw, late, owners)
    clock.set(new)
    assert_revealed(aapi, sw, late, owners)
    assert_error(put(aapi, sw, new + DAY), 409, "season_revealed")


def test_after_moving_reveal_at_earlier_the_season_is_revealed_at_the_new_time(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    new = clock.now + HOUR
    assert new < sw.reveal_at
    owners = f"주인 본문 {uuid.uuid4().hex}"
    aapi.answer(sw.owner, sw.code, sw.q_before, owners)
    guest = aapi.person(f"손님{uuid.uuid4().hex[:6]}")
    aapi.answer(guest, sw.code, sw.q_before, "손님 답")
    season_ok(put(aapi, sw, new))
    clock.set(new - US)
    assert_before_reveal(aapi, sw, guest, owners)
    clock.set(new)
    assert_revealed(aapi, sw, guest, owners)
    assert_error(put(aapi, sw, new + DAY), 409, "season_revealed")


# ---------------------------------------------------------------- 5 reveal_at 범위와 경계


def test_one_hour_from_now_is_accepted(aapi: AnswerApi, sw: SettingsWorld) -> None:
    new = aapi.clock() + HOUR
    assert instant(season_ok(put(aapi, sw, new))["reveal_at"]) == new


def test_one_microsecond_less_than_one_hour_from_now_is_invalid_reveal_at(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    assert_error(put(aapi, sw, aapi.clock() + HOUR - US), 400, "invalid_reveal_at")


def test_365_days_from_now_is_accepted(aapi: AnswerApi, sw: SettingsWorld) -> None:
    new = aapi.clock() + YEAR
    assert instant(season_ok(put(aapi, sw, new))["reveal_at"]) == new


def test_one_microsecond_past_365_days_is_invalid_reveal_at(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    assert_error(put(aapi, sw, aapi.clock() + YEAR + US), 400, "invalid_reveal_at")


@pytest.mark.parametrize(
    "delta",
    [
        pytest.param(timedelta(0), id="now"),
        pytest.param(US, id="now-plus-1us"),
        pytest.param(timedelta(minutes=59, seconds=59), id="59m59s"),
        pytest.param(-DAY, id="yesterday"),
        pytest.param(YEAR + DAY, id="366-days"),
    ],
)
def test_reveal_at_outside_one_hour_to_365_days_from_now_is_invalid(
    aapi: AnswerApi, sw: SettingsWorld, delta: timedelta
) -> None:
    assert_error(put(aapi, sw, aapi.clock() + delta), 400, "invalid_reveal_at")
    assert instant(detail(aapi, sw)["reveal_at"]) == sw.reveal_at


def test_the_range_compares_instants_whatever_the_offsets(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    edge = aapi.clock() + HOUR
    minus = timezone(timedelta(hours=-11))
    assert season_ok(put(aapi, sw, edge.astimezone(KST).isoformat()))
    assert_error(put(aapi, sw, (edge - US).astimezone(minus).isoformat()), 400, "invalid_reveal_at")


BAD_FORMATS = [
    pytest.param("2031-04-01T00:00:00", id="no-offset"),
    pytest.param("2031-04-01", id="date-only"),
    pytest.param("2031-04-01t00:00:00Z", id="lowercase-t"),
    pytest.param("2031-04-01T00:00:00z", id="lowercase-z"),
    pytest.param("2031-04-01 00:00:00Z", id="space-separator"),
    pytest.param("2031-04-01T00:00:60Z", id="leap-second"),
    pytest.param("2031-02-30T00:00:00Z", id="impossible-date"),
    pytest.param("2031-04-01T00:00:00+24:00", id="offset-hour-24"),
    pytest.param("2031-04-01T00:00:00+12:60", id="offset-minute-60"),
    pytest.param("2031-04-01T00:00:00.1234567Z", id="seven-fraction-digits"),
    pytest.param("2031-04-01T00:00:00.Z", id="empty-fraction"),
    pytest.param("", id="empty"),
    pytest.param("내일 저녁", id="words"),
]


@pytest.mark.parametrize("value", BAD_FORMATS)
def test_reveal_at_outside_the_contract_format_is_invalid_reveal_at(
    aapi: AnswerApi, sw: SettingsWorld, value: str
) -> None:
    assert_error(put(aapi, sw, value), 400, "invalid_reveal_at")


@pytest.mark.parametrize(
    "body",
    [
        pytest.param({}, id="missing"),
        pytest.param({"reveal_at": None}, id="null"),
        pytest.param({"reveal_at": 1_900_000_000}, id="number"),
        pytest.param({"reveal_at": True}, id="bool"),
        pytest.param({"reveal_at": ["2031-04-01T00:00:00Z"]}, id="list"),
        pytest.param({"revealAt": "2031-04-01T00:00:00Z"}, id="other-key"),
    ],
)
def test_a_missing_or_non_string_reveal_at_is_invalid_reveal_at(
    aapi: AnswerApi, sw: SettingsWorld, body: dict[str, Any]
) -> None:
    assert_error(aapi.put_reveal_at(sw.owner.token, sw.id, body), 400, "invalid_reveal_at")


def test_valid_formats_with_fractions_and_offsets_are_accepted(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    base = (aapi.clock() + timedelta(days=20)).replace(microsecond=0)
    for shown, expected in (
        (base.strftime("%Y-%m-%dT%H:%M:%SZ"), base),
        (base.strftime("%Y-%m-%dT%H:%M:%S.5Z"), base + timedelta(microseconds=500_000)),
        (base.strftime("%Y-%m-%dT%H:%M:%S.000001Z"), base + US),
        (base.astimezone(timezone(timedelta(hours=-23, minutes=-59))).isoformat(), base),
    ):
        assert instant(season_ok(put(aapi, sw, shown))["reveal_at"]) == expected, shown


def test_reveal_at_change_is_accepted_if_and_only_if_within_one_hour_to_365_days(
    answer_app_factory: AnswerAppFactory,
) -> None:
    clock = FakeClock(datetime(2031, 3, 14, 1, 0, 0, 424_242, tzinfo=UTC))
    aapi = answer_app_factory(app_clock=clock)
    sw = make_world(aapi, reveal_in=timedelta(days=400) - YEAR)  # 35일 뒤
    hour_us = HOUR // US
    year_us = YEAR // US

    @given(
        delta_us=st.integers(min_value=-DAY // US, max_value=year_us + DAY // US),
        offset_min=st.sampled_from([0, 9 * 60, -5 * 60 - 30, 14 * 60, -12 * 60]),
    )
    @example(delta_us=hour_us, offset_min=0)
    @example(delta_us=hour_us - 1, offset_min=9 * 60)
    @example(delta_us=year_us, offset_min=-12 * 60)
    @example(delta_us=year_us + 1, offset_min=0)
    @example(delta_us=0, offset_min=0)
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(delta_us: int, offset_min: int) -> None:
        current = instant(detail(aapi, sw)["reveal_at"])
        new = clock.now + delta_us * US
        shown = new.astimezone(timezone(timedelta(minutes=offset_min))).isoformat()
        r = put(aapi, sw, shown)
        if hour_us <= delta_us <= year_us:
            season = season_ok(r)
            assert instant(season["reveal_at"]) == new
            assert instant(season["contribute_closes_at"]) == new
            assert instant(season["past_season_at"]) == new + PAST
        else:
            assert_error(r, 400, "invalid_reveal_at")
            assert instant(detail(aapi, sw)["reveal_at"]) == current

    check()


# ---------------------------------------------------------------- 3 공개 → 409


def test_one_microsecond_before_reveal_the_change_succeeds(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    clock.set(sw.reveal_at - US)
    new = clock.now + HOUR
    assert instant(season_ok(put(aapi, sw, new))["reveal_at"]) == new


def test_at_reveal_at_the_change_is_409_season_revealed(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    clock.set(sw.reveal_at)
    assert_error(put(aapi, sw, clock.now + DAY), 409, "season_revealed")
    clock.set(sw.reveal_at)
    assert instant(detail(aapi, sw)["reveal_at"]) == sw.reveal_at


def test_after_reveal_the_change_stays_409_and_the_season_never_goes_back_before_reveal(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    clock.set(sw.reveal_at + timedelta(days=5))
    for new in (clock.now + HOUR, clock.now + DAY, sw.reveal_at, clock.now + YEAR):
        assert_error(put(aapi, sw, new), 409, "season_revealed")
    assert instant(detail(aapi, sw)["reveal_at"]) == sw.reveal_at


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{", id="broken-json"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'{"reveal_at": 1}', id="number"),
        pytest.param(b'{"reveal_at": "2031-04-01"}', id="date-only"),
        pytest.param(b"{}", id="empty-object"),
    ],
)
def test_season_revealed_is_checked_before_the_body(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld, content: bytes
) -> None:
    clock.set(sw.reveal_at)
    assert_error(aapi.put_reveal_at_raw(sw.owner.token, sw.id, content), 409, "season_revealed")


# ---------------------------------------------------------------- 4 본문


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{", id="broken-json"),
        pytest.param(b"", id="empty"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'"2031-04-01T00:00:00Z"', id="string"),
        pytest.param(b"1", id="number"),
        pytest.param(b"null", id="null"),
        pytest.param(b"\xff\xfe", id="not-utf8"),
    ],
)
def test_a_body_that_is_not_a_json_object_is_invalid_body(
    aapi: AnswerApi, sw: SettingsWorld, content: bytes
) -> None:
    assert_error(aapi.put_reveal_at_raw(sw.owner.token, sw.id, content), 400, "invalid_body")


# ---------------------------------------------------------------- 2 404


def _missing_uuid() -> str:
    return str(uuid.uuid4())


@pytest.mark.parametrize(
    "target",
    [
        pytest.param("not-a-uuid", id="not-uuid"),
        pytest.param("123", id="digits"),
        pytest.param("00000000-0000-0000-0000-00000000000g", id="bad-hex"),
        pytest.param("missing", id="missing"),
    ],
)
def test_a_non_uuid_or_missing_season_is_404(
    aapi: AnswerApi, sw: SettingsWorld, target: str
) -> None:
    sid = _missing_uuid() if target == "missing" else target
    r = aapi.put_reveal_at(sw.owner.token, sid, {"reveal_at": (aapi.clock() + DAY).isoformat()})
    assert_error(r, 404, "not_found")


async def test_another_accounts_season_is_404_and_unchanged(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    aapi.answer(other, sw.code, sw.q_before, "참여자여도 주인은 아니다")
    before = await stored_season(auth_db, sw.id)
    assert_error(put(aapi, sw, aapi.clock() + DAY, token=other.token), 404, "not_found")
    assert await stored_season(auth_db, sw.id) == before


async def test_an_ownerless_season_is_404(aapi: AnswerApi, make: Factory, auth_db: Any) -> None:
    me = aapi.person(f"나{uuid.uuid4().hex[:6]}")
    season = await make.season(SimpleNamespace(id=None), reveal_at=aapi.clock() + timedelta(days=3))
    before = await stored_season(auth_db, str(season.id))
    r = aapi.put_reveal_at(
        me.token, str(season.id), {"reveal_at": (aapi.clock() + DAY).isoformat()}
    )
    assert_error(r, 404, "not_found")
    assert await stored_season(auth_db, str(season.id)) == before


def test_all_404_cases_look_the_same(aapi: AnswerApi, sw: SettingsWorld) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    body = {"reveal_at": (aapi.clock() + DAY).isoformat()}
    rs = [
        aapi.put_reveal_at(other.token, sw.id, body),
        aapi.put_reveal_at(other.token, _missing_uuid(), body),
        aapi.put_reveal_at(other.token, "not-a-uuid", body),
    ]
    assert {(r.status_code, r.content) for r in rs} == {(404, rs[0].content)}
    assert rs[0].json() == {"error": "not_found"}


def test_404_comes_before_409_and_400(aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    assert_error(aapi.put_reveal_at_raw(other.token, sw.id, b"{"), 404, "not_found")
    assert_error(aapi.put_reveal_at_raw(other.token, "not-a-uuid", b"[]"), 404, "not_found")
    assert_error(put(aapi, sw, "bad", token=other.token), 404, "not_found")
    clock.set(sw.reveal_at)
    other = aapi.relogin(other)
    assert_error(put(aapi, sw, clock.now + DAY, token=other.token), 404, "not_found")


# ---------------------------------------------------------------- 1 인증


def test_without_a_valid_login_the_change_is_401(aapi: AnswerApi, sw: SettingsWorld) -> None:
    body = {"reveal_at": (aapi.clock() + DAY).isoformat()}
    assert_unauthorized(aapi.put_reveal_at(None, sw.id, body))
    assert_unauthorized(aapi.put_reveal_at(None, sw.id, body, authorization="Basic eDp5"))
    assert_unauthorized(aapi.put_reveal_at("unknownTokenUnknownToken0123", sw.id, body))
    assert instant(detail(aapi, sw)["reveal_at"]) == sw.reveal_at


def test_a_logged_out_or_expired_session_cannot_change_reveal_at(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    body = {"reveal_at": (aapi.clock() + DAY).isoformat()}
    clock.advance(timedelta(seconds=61))  # 같은 번호로 인증번호를 다시 받는 간격
    second, _ = aapi.login_user(sw.owner.phone)
    assert aapi.logout(second).status_code == 204
    assert_unauthorized(aapi.put_reveal_at(second, sw.id, body))
    far = make_world(aapi, reveal_in=timedelta(days=60))
    clock.advance(timedelta(days=31))
    body = {"reveal_at": (clock.now + DAY).isoformat()}
    assert_unauthorized(aapi.put_reveal_at(far.owner.token, far.id, body))


@pytest.mark.parametrize(
    "content",
    [pytest.param(b"{", id="broken"), pytest.param(b"[]", id="array")],
)
def test_authentication_is_checked_before_404_409_and_the_body(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld, content: bytes
) -> None:
    for sid in (sw.id, "not-a-uuid", _missing_uuid()):
        assert_unauthorized(aapi.put_reveal_at_raw(None, sid, content))
    clock.set(sw.reveal_at)
    assert_unauthorized(aapi.put_reveal_at_raw(None, sw.id, content))


# ---------------------------------------------------------------- naive clock


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer", id="bearer-without-token"),
        pytest.param("Bearer    ", id="bearer-spaces-only"),
    ],
)
def test_with_a_naive_clock_a_missing_or_malformed_authorization_is_401(
    answer_app_factory: AnswerAppFactory, sw: SettingsWorld, authorization: str | None
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    body = {"reveal_at": "2031-04-01T00:00:00Z"}
    for sid in (sw.id, "not-a-uuid"):
        assert_unauthorized(naive.put_reveal_at(None, sid, body, authorization=authorization))
        assert_unauthorized(naive.put_reveal_at_raw(None, sid, b"{", authorization=authorization))


async def test_with_a_naive_clock_any_well_formed_token_is_503_before_404_409_and_400(
    answer_app_factory: AnswerAppFactory, sw: SettingsWorld, auth_db: Any
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    before = await stored_season(auth_db, sw.id)
    body = {"reveal_at": "2031-04-01T00:00:00Z"}
    for token in (sw.owner.token, "unknownTokenUnknownToken0123"):
        for r in (
            naive.put_reveal_at(token, sw.id, body),
            naive.put_reveal_at(token, "not-a-uuid", body),
            naive.put_reveal_at(token, _missing_uuid(), body),
            naive.put_reveal_at_raw(token, sw.id, b"{"),
            naive.put_reveal_at(token, sw.id, {"reveal_at": "bad"}),
        ):
            assert_error(r, 503, "unavailable")
    r = naive.put_reveal_at(None, sw.id, body, authorization="bEaReR    x")
    assert_error(r, 503, "unavailable")
    assert await stored_season(auth_db, sw.id) == before


# ---------------------------------------------------------------- 실패는 아무것도 바꾸지 않는다


async def test_failed_changes_leave_the_database_unchanged(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld, auth_db: Any
) -> None:
    other = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    before = await dump_database(auth_db)
    for r in (
        put(aapi, sw, clock.now + HOUR - US),
        put(aapi, sw, clock.now + YEAR + US),
        put(aapi, sw, "2031-04-01T00:00:00"),
        aapi.put_reveal_at_raw(sw.owner.token, sw.id, b"[]"),
        put(aapi, sw, clock.now + DAY, token=other.token),
    ):
        assert r.status_code in (400, 404), r.text
    assert await dump_database(auth_db) == before


async def test_a_database_error_during_the_change_is_503(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    from tests.acceptance.support import tables_renamed

    async with tables_renamed(auth_db):
        r = put(aapi, sw, aapi.clock() + DAY)
    assert_error(r, 503, "unavailable")
    assert instant(detail(aapi, sw)["reveal_at"]) == sw.reveal_at


# ---------------------------------------------------------------- 쿼리 수


@pytest.mark.parametrize("n_questions", [1, 10], ids=["1-question", "10-questions"])
def test_a_successful_change_takes_at_most_5_queries(aapi: AnswerApi, n_questions: int) -> None:
    owner = aapi.person(f"주인{uuid.uuid4().hex[:6]}")
    season = aapi.new_season(owner, [f"질문 {i}" for i in range(n_questions)])
    for _ in range(3):
        guest = aapi.person(f"손님{uuid.uuid4().hex[:6]}")
        aapi.answer(guest, season["invite_code"], season["questions"][0]["id"], "답")
    new = aapi.clock() + timedelta(days=8)
    with count_queries() as captured:
        r = aapi.put_reveal_at(owner.token, season["id"], {"reveal_at": new.isoformat()})
    assert r.status_code == 200, r.text
    assert len(captured) <= CAP_REVEAL_AT, "\n---\n".join(c.statement for c in captured)


# ---------------------------------------------------------------- 웹 세션


def test_a_cookie_change_with_a_foreign_origin_is_403_and_changes_nothing(web: WebApi) -> None:
    owner = web.web_login(nickname=f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    new = (web.clock() + timedelta(days=9)).isoformat()
    path = f"/seasons/{season['id']}/reveal-at"
    assert_forbidden(
        web.send("PUT", path, cookie=owner.token, json={"reveal_at": new}, origin="https://evil.x")
    )
    assert_forbidden(
        web.send("PUT", path, cookie=owner.token, json={"reveal_at": new}, x_client=None)
    )
    # CSRF 403은 404·400보다 먼저다.
    assert_forbidden(
        web.send(
            "PUT", "/seasons/not-a-uuid/reveal-at", cookie=owner.token, content=b"{", origin=None
        )
    )
    r = web.send("PUT", path, cookie=owner.token, json={"reveal_at": new})
    assert r.status_code == 200, r.text
    assert instant(r.json()["season"]["reveal_at"]) == instant(new)


def test_a_bearer_change_is_not_csrf_checked(web: WebApi) -> None:
    owner = web.person(f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    new = (web.clock() + timedelta(days=9)).isoformat()
    r = web.send(
        "PUT",
        f"/seasons/{season['id']}/reveal-at",
        bearer=owner.token,
        json={"reveal_at": new},
        origin="https://evil.example",
        x_client=None,
    )
    assert r.status_code == 200, r.text


def test_the_change_response_is_not_cached(aapi: AnswerApi, sw: SettingsWorld) -> None:
    r = put(aapi, sw, aapi.clock() + DAY)
    assert r.status_code == 200, r.text
    assert r.headers.get("cache-control") == "no-store", r.headers
