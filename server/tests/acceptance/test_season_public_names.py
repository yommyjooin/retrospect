"""계약: `docs/architecture/contracts/seasons.md` "공개 이름 (#172)".

- `app.features.seasons.rules`(순수 함수):
  `is_revealed(reveal_at, now, *, roster_fixed_at) -> bool`(#173 `reveal-job.md`:
  `roster_fixed_at`은 필수 키워드 인자 `datetime | None`. 있으면 `True`, 없으면 `now >= reveal_at`),
  `reveal_at_change_ok(new, now) -> bool`(`now + 1시간 <= new <= now + 365일`),
  `contribute_closes_at(reveal_at, contribute_deadline)`(#737: 정하지 않았으면 `reveal_at`, 정했으면
  둘 중 이른 것. 두 인자 모두 기본값이 없다), `past_season_at(reveal_at)`(공개 14일 뒤,
  seasons 계약 "계산 시각").
- `find_by_invite_code(session, code, *, viewer_id=None)`,
  `find_invite_with_owner_nickname(session, code, *, viewer_id=None)`: `viewer_id`가 그 시즌
  주인이면 `private` 시즌도 찾는다. `None`이면 `link`·`public`만.

아직 없는 모듈이라 `importlib`로 읽는다(타입 검사가 구현 전에도 통과하게).
"""

from __future__ import annotations

import importlib
import inspect
import uuid
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from hypothesis import given
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_settings import HOUR, PAST, YEAR, make_world

US = timedelta(microseconds=1)
KST = timezone(timedelta(hours=9))


def rules() -> Any:
    return importlib.import_module("app.features.seasons.rules")


def seasons() -> Any:
    return importlib.import_module("app.features.seasons")


aware = st.datetimes(
    min_value=datetime(2001, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    max_value=datetime(2098, 1, 1),  # noqa: DTZ001 - hypothesis 경계는 naive
    timezones=st.sampled_from([UTC, KST, timezone(timedelta(hours=-5, minutes=-30))]),
)
offsets = st.timedeltas(min_value=-2 * YEAR, max_value=2 * YEAR)


# ---------------------------------------------------------------- is_revealed


@pytest.mark.parametrize(
    ("delta", "expected"),
    [(-US, False), (timedelta(0), True), (US, True), (-YEAR, False), (YEAR, True)],
    ids=["one_us_before", "exactly_at", "one_us_after", "year_before", "year_after"],
)
def test_is_revealed_is_true_from_exactly_reveal_at(delta: timedelta, expected: bool) -> None:
    reveal = AUTH_T0 + timedelta(days=2)
    assert rules().is_revealed(reveal, reveal + delta, roster_fixed_at=None) is expected


def test_is_revealed_compares_instants_not_wall_clock_offsets() -> None:
    reveal = datetime(2026, 12, 24, 19, 0, tzinfo=KST)
    utc_at = datetime(2026, 12, 24, 10, 0, tzinfo=UTC)
    assert rules().is_revealed(reveal, utc_at, roster_fixed_at=None) is True
    assert rules().is_revealed(reveal, utc_at - US, roster_fixed_at=None) is False


@given(reveal=aware, delta=offsets)
def test_is_revealed_is_now_at_or_after_reveal_at(reveal: datetime, delta: timedelta) -> None:
    now = reveal + delta
    assert rules().is_revealed(reveal, now, roster_fixed_at=None) is (now >= reveal)


@pytest.mark.parametrize(
    "delta",
    [-YEAR, -US, timedelta(0), US, YEAR],
    ids=["year_before", "one_us_before", "exactly_at", "one_us_after", "year_after"],
)
@pytest.mark.parametrize(
    "fixed_offset",
    [-HOUR, timedelta(0), HOUR],
    ids=["fixed_before_reveal", "fixed_at_reveal", "fixed_after_reveal"],
)
def test_a_fixed_season_is_revealed_whatever_now_is(
    delta: timedelta, fixed_offset: timedelta
) -> None:
    # 고정은 되돌릴 수 없는 공개 표시: 작업의 시계가 API 서버보다 앞서도 공개로 본다.
    reveal = AUTH_T0 + timedelta(days=2)
    fixed = reveal + fixed_offset
    assert rules().is_revealed(reveal, reveal + delta, roster_fixed_at=fixed) is True


@given(reveal=aware, delta=offsets, fixed=st.one_of(st.none(), aware))
def test_is_revealed_is_fixed_or_now_at_or_after_reveal_at(
    reveal: datetime, delta: timedelta, fixed: datetime | None
) -> None:
    now = reveal + delta
    expected = fixed is not None or now >= reveal
    assert rules().is_revealed(reveal, now, roster_fixed_at=fixed) is expected


@pytest.mark.parametrize("how", ["missing", "positional"], ids=["missing", "positional"])
def test_is_revealed_requires_roster_fixed_at_as_a_keyword(how: str) -> None:
    reveal = AUTH_T0 + timedelta(days=2)
    with pytest.raises(TypeError):
        if how == "missing":
            rules().is_revealed(reveal, reveal)
        else:
            rules().is_revealed(reveal, reveal, None)


def test_the_package_exports_the_same_is_revealed() -> None:
    assert seasons().is_revealed is rules().is_revealed


def test_ornament_roster_is_the_orm_class_of_the_ornament_rosters_table() -> None:
    models = importlib.import_module("app.db.models")
    cls = models.OrnamentRoster
    assert cls.__table__.name == "ornament_rosters"
    assert {"season_id", "user_id", "first_answered_at"} <= set(cls.__table__.columns.keys())
    assert {c.name for c in cls.__table__.primary_key.columns} == {"season_id", "user_id"}


# ---------------------------------------------------------------- reveal_at_change_ok


@pytest.mark.parametrize(
    ("delta", "expected"),
    [
        (HOUR - US, False),
        (HOUR, True),
        (HOUR + US, True),
        (YEAR - US, True),
        (YEAR, True),
        (YEAR + US, False),
        (timedelta(0), False),
        (-HOUR, False),
    ],
    ids=[
        "hour_minus_us",
        "exactly_hour",
        "hour_plus_us",
        "year_minus_us",
        "exactly_year",
        "year_plus_us",
        "now",
        "past",
    ],
)
def test_reveal_at_change_ok_accepts_one_hour_to_365_days_inclusive(
    delta: timedelta, expected: bool
) -> None:
    now = AUTH_T0 + timedelta(days=3, microseconds=17)
    assert rules().reveal_at_change_ok(now + delta, now) is expected


def test_reveal_at_change_ok_compares_instants_across_offsets() -> None:
    now = datetime(2026, 12, 1, 0, 0, tzinfo=UTC)
    assert rules().reveal_at_change_ok(datetime(2026, 12, 1, 10, 0, tzinfo=KST), now) is True
    assert (
        rules().reveal_at_change_ok(datetime(2026, 12, 1, 9, 59, 59, 999999, tzinfo=KST), now)
        is False
    )


@given(now=aware, delta=offsets)
def test_reveal_at_change_ok_is_exactly_the_contract_range(now: datetime, delta: timedelta) -> None:
    new = (now + delta).astimezone(KST)
    assert rules().reveal_at_change_ok(new, now) is (now + HOUR <= new <= now + YEAR)


# ---------------------------------------------------------------- 계산 시각


@pytest.mark.parametrize(
    "reveal",
    [
        datetime(2026, 12, 24, 19, 0, tzinfo=KST),
        datetime(2026, 12, 24, 10, 0, 0, 1, tzinfo=UTC),
        datetime(2027, 3, 1, 0, 0, tzinfo=UTC),
    ],
    ids=["kst_evening", "utc_one_us", "after_february"],
)
def test_unset_contribute_closes_at_is_reveal_and_past_season_at_is_14_days_after(
    reveal: datetime,
) -> None:
    closes = rules().contribute_closes_at(reveal, None)
    past = rules().past_season_at(reveal)
    assert isinstance(closes, datetime)
    assert isinstance(past, datetime)
    assert closes.tzinfo is not None
    assert past.tzinfo is not None
    assert closes == reveal
    assert past == reveal + timedelta(days=14)


@given(reveal=aware)
def test_past_season_at_is_a_fixed_offset_from_reveal_at(reveal: datetime) -> None:
    assert rules().past_season_at(reveal) == reveal + PAST


@given(reveal=aware, delta=st.one_of(st.none(), st.sampled_from([-US, timedelta(0), US]), offsets))
def test_contribute_closes_at_is_the_earlier_of_the_deadline_and_reveal_at(
    reveal: datetime, delta: timedelta | None
) -> None:
    deadline = None if delta is None else (reveal + delta).astimezone(KST)
    closes = rules().contribute_closes_at(reveal, deadline)
    assert closes.tzinfo is not None
    assert closes == (reveal if deadline is None else min(deadline, reveal))
    assert closes <= reveal


def test_the_seasons_package_exports_contribute_closes_at() -> None:
    # answers는 이 이름을 쓰고 사본을 두지 않는다(PM 12-24).
    assert seasons().contribute_closes_at is rules().contribute_closes_at


def test_rules_functions_are_plain_functions_of_exactly_the_contract_arguments() -> None:
    # 순수 함수: 같은 입력이면 같은 결과, 인자 말고 아무것도 받지 않는다.
    r = rules()
    kw_only = inspect.Parameter.KEYWORD_ONLY
    for name, arity, keywords in (
        ("is_revealed", 2, {"roster_fixed_at"}),
        ("reveal_at_change_ok", 2, set()),
        ("contribute_closes_at", 2, set()),
        ("past_season_at", 1, set()),
    ):
        fn = getattr(r, name)
        assert not inspect.iscoroutinefunction(fn), name
        required = [
            p
            for p in inspect.signature(fn).parameters.values()
            if p.default is inspect.Parameter.empty
        ]
        positional = [p for p in required if p.kind is not kw_only]
        assert len(positional) == arity, (name, required)
        assert {p.name for p in required if p.kind is kw_only} == keywords, (name, required)


# ---------------------------------------------------------------- find_*의 viewer_id


async def _call(fn: Any, *args: Any, **kwargs: Any) -> Any:
    out = fn(*args, **kwargs)
    if inspect.isawaitable(out):
        out = await out
    return out


async def _find(engine: Any, name: str, code: str, **kwargs: Any) -> Any:
    from sqlalchemy.ext.asyncio import AsyncSession

    async with AsyncSession(engine) as session:
        return await _call(getattr(seasons(), name), session, code, **kwargs)


FINDERS = ["find_by_invite_code", "find_invite_with_owner_nickname"]


def _season_id_of(name: str, found: Any) -> uuid.UUID:
    season = found[0] if name == "find_invite_with_owner_nickname" else found
    return uuid.UUID(str(season.id))


@pytest.mark.parametrize("name", FINDERS, ids=FINDERS)
async def test_finders_find_a_private_season_only_for_its_owner(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, name: str
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi, visibility="private")
    stranger = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    owner_id = uuid.UUID(w.owner.user_id)

    found = await _find(auth_db, name, w.code, viewer_id=owner_id)
    assert found is not None
    assert _season_id_of(name, found) == uuid.UUID(w.id)
    if name == "find_invite_with_owner_nickname":
        assert found[1] == w.owner.nickname

    assert await _find(auth_db, name, w.code, viewer_id=uuid.UUID(stranger.user_id)) is None
    assert await _find(auth_db, name, w.code, viewer_id=None) is None
    assert await _find(auth_db, name, w.code) is None
    assert await _find(auth_db, name, w.code, viewer_id=uuid.uuid4()) is None


@pytest.mark.parametrize("name", FINDERS, ids=FINDERS)
async def test_finders_find_a_link_season_for_any_viewer_or_none(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, name: str
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi)
    stranger = aapi.person(f"남{uuid.uuid4().hex[:6]}")
    for kwargs in (
        {},
        {"viewer_id": None},
        {"viewer_id": uuid.UUID(w.owner.user_id)},
        {"viewer_id": uuid.UUID(stranger.user_id)},
    ):
        found = await _find(auth_db, name, w.code, **kwargs)
        assert found is not None, kwargs
        assert _season_id_of(name, found) == uuid.UUID(w.id)


@pytest.mark.parametrize("name", FINDERS, ids=FINDERS)
async def test_finders_with_the_owners_viewer_id_do_not_find_another_owners_private_season(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, name: str
) -> None:
    clock.set(AUTH_T0)
    mine = make_world(aapi, visibility="private")
    theirs = make_world(aapi, visibility="private")
    found = await _find(auth_db, name, theirs.code, viewer_id=uuid.UUID(mine.owner.user_id))
    assert found is None
    found = await _find(auth_db, name, mine.code, viewer_id=uuid.UUID(mine.owner.user_id))
    assert found is not None


@pytest.mark.parametrize("name", FINDERS, ids=FINDERS)
@pytest.mark.parametrize("code", ["", "nope", "A" * 200], ids=["empty", "short", "long"])
async def test_finders_with_the_owners_viewer_id_still_return_none_for_unknown_codes(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, name: str, code: str
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi, visibility="private")
    assert await _find(auth_db, name, code, viewer_id=uuid.UUID(w.owner.user_id)) is None


@pytest.mark.parametrize("name", FINDERS, ids=FINDERS)
async def test_a_private_season_turned_back_to_link_is_found_without_viewer_id(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, name: str
) -> None:
    clock.set(AUTH_T0)
    w = make_world(aapi, visibility="private")
    assert await _find(auth_db, name, w.code) is None
    r = aapi.put_visibility(w.owner.token, w.id, {"visibility": "link"})
    assert r.status_code == 200, r.text
    assert await _find(auth_db, name, w.code) is not None
