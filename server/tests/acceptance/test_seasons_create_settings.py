"""계약: `docs/architecture/contracts/seasons.md` (#172 시즌 설정 보강)
"`POST /seasons`"의 `visibility`·`question_set`, "시즌 상세 (`SeasonDetail`)"의 `question_set`·
`contribute_closes_at`·`past_season_at`, "데이터"의 `Season.question_set`, "경계와 오류".

- `visibility`: 없음·`null` → `"link"`. `"link"`·`"private"`은 그 값. 그 밖(`"public"`, 다른 문자열,
  대소문자 다름, 문자열 아닌 타입)은 `400 invalid_visibility`.
- `question_set`: 없음·`null` → `"custom"`. `"year_end"`·`"relationship"`·`"custom"`은 그 값.
  그 밖(`"n_day_challenge"` 포함)은 `400 invalid_question_set`. 기록일 뿐 질문을 바꾸지 않는다.
- 검사 순서: ... ⑤ reveal_at ⑥ visibility ⑦ question_set ⑧ 생성 횟수.
- 무시하는 키: `object_type`, `owner_user_id`, `invite_code`, `id`, `contribute_closes_at`,
  `past_season_at` 등. 저장 결과에 영향이 없다.
- `contribute_closes_at` = reveal_at - 259,200초, `past_season_at` = reveal_at + 1,209,600초
  (마이크로초까지 같은 시각). 저장하지 않고 응답 시점의 reveal_at에서 계산한다.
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
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.models import Question, Season

# isort: split
from tests.acceptance.support import (
    KST,
    UTC,
    CodeFactory,
    Factory,
    FakeClock,
    SeasonApi,
    SeasonAppFactory,
    assert_season_detail,
    count_rows,
    instant,
    random_invite_code,
    season_body,
)

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
YEAR = timedelta(days=365)
CLOSES = timedelta(seconds=259_200)
PAST = timedelta(seconds=1_209_600)
SEASONS = Season.__table__.name

MISSING = object()


def assert_error(r: httpx.Response, status: int, code: str) -> None:
    assert r.status_code == status, r.text
    assert r.json() == {"error": code}


def created(r: httpx.Response) -> dict[str, Any]:
    assert r.status_code == 201, r.text
    body = r.json()
    assert set(body) == {"season"}, body
    return assert_season_detail(body["season"])


def body_with(clock: Any, **fields: Any) -> dict[str, Any]:
    """`season_body`에서 값이 `MISSING`인 키는 뺀다."""
    body = season_body(clock, **{k: v for k, v in fields.items() if v is not MISSING})
    return body


async def stored(engine: Any, season_id: str) -> dict[str, Any]:
    async with engine.connect() as conn:
        row = (
            (
                await conn.execute(
                    text(f"SELECT * FROM {SEASONS} WHERE id = :id"),  # noqa: S608
                    {"id": uuid.UUID(season_id)},
                )
            )
            .mappings()
            .one()
        )
    return dict(row)


async def counts(engine: Any) -> tuple[int, int]:
    return await count_rows(engine, Season), await count_rows(engine, Question)


# ---------------------------------------------------------------- SeasonDetail 키


def test_season_detail_has_exactly_the_keys_including_question_set_and_the_two_computed_times(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    r = api.create_season(token, season_body(api.clock))
    assert r.status_code == 201, r.text
    assert set(r.json()["season"]) == {
        "id",
        "title",
        "theme",
        "object_type",
        "visibility",
        "question_set",
        "reveal_at",
        "contribute_closes_at",
        "past_season_at",
        "created_at",
        "invite_code",
        "questions",
        "closed",  # #280
        "others_answered",  # #280
    }


def test_contribute_closes_at_is_exactly_259200_seconds_before_reveal_at(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    reveal = clock.now + timedelta(days=100, microseconds=123_457)
    season = created(api.create_season(token, season_body(clock, reveal_at=reveal.isoformat())))
    assert instant(season["contribute_closes_at"]) == reveal - CLOSES
    assert instant(season["contribute_closes_at"]) == reveal - timedelta(hours=72)


def test_past_season_at_is_exactly_1209600_seconds_after_reveal_at(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    reveal = (clock.now + timedelta(days=40, microseconds=999_999)).astimezone(KST)
    season = created(api.create_season(token, season_body(clock, reveal_at=reveal.isoformat())))
    assert instant(season["past_season_at"]) == reveal + PAST
    assert instant(season["past_season_at"]) == reveal + timedelta(days=14)


def test_computed_times_are_iso_strings_with_an_offset(api: SeasonApi) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, season_body(api.clock)))
    for key in ("contribute_closes_at", "past_season_at"):
        value = season[key]
        assert isinstance(value, str), (key, value)
        assert datetime.fromisoformat(value).utcoffset() is not None, (key, value)


def test_a_reveal_at_within_72_hours_gives_a_contribute_close_already_in_the_past(
    api: SeasonApi, clock: FakeClock
) -> None:
    # 계산 규칙은 공개일까지 남은 시간과 상관없다(마감이 지금보다 앞이어도 그대로 계산한다).
    token, _ = api.login_user()
    reveal = clock.now + timedelta(hours=1)
    season = created(api.create_season(token, season_body(clock, reveal_at=reveal.isoformat())))
    assert instant(season["contribute_closes_at"]) == reveal - CLOSES
    assert instant(season["contribute_closes_at"]) < clock.now


async def test_computed_times_are_not_stored_as_season_columns(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, season_body(api.clock)))
    row = await stored(auth_db, season["id"])
    assert "contribute_closes_at" not in row
    assert "past_season_at" not in row


async def test_detail_and_list_show_the_same_question_set_and_computed_times(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    made = created(api.create_season(token, season_body(api.clock, question_set="relationship")))
    r = api.get_season(token, made["id"])
    assert r.status_code == 200, r.text
    got = assert_season_detail(r.json()["season"])
    listed = [s for s in api.seasons_all(token) if s["id"] == made["id"]]
    assert len(listed) == 1
    for s in (got, listed[0]):
        assert s["question_set"] == "relationship"
        assert instant(s["contribute_closes_at"]) == instant(made["reveal_at"]) - CLOSES
        assert instant(s["past_season_at"]) == instant(made["reveal_at"]) + PAST


async def test_seasons_written_directly_show_the_computed_times_from_their_reveal_at(
    api: SeasonApi, make: Factory
) -> None:
    token, user_id = api.login_user()
    reveal = datetime(2031, 12, 25, 10, 0, 0, 1, tzinfo=UTC)
    season = await make.season(SimpleNamespace(id=uuid.UUID(user_id)), reveal_at=reveal)
    r = api.get_season(token, str(season.id))
    assert r.status_code == 200, r.text
    got = assert_season_detail(r.json()["season"])
    assert got["question_set"] == "custom"
    assert instant(got["contribute_closes_at"]) == reveal - CLOSES
    assert instant(got["past_season_at"]) == reveal + PAST


def test_computed_times_follow_any_reveal_at_in_the_allowed_range(
    season_app_factory: SeasonAppFactory,
) -> None:
    clock = FakeClock(datetime(2031, 3, 14, 1, 0, 0, 345_678, tzinfo=UTC))
    api = season_app_factory(app_clock=clock)
    year_us = YEAR // US

    @given(
        delta_us=st.integers(min_value=1, max_value=year_us),
        offset_min=st.sampled_from([0, 9 * 60, -5 * 60 - 30, 14 * 60, -12 * 60]),
    )
    @example(delta_us=1, offset_min=0)
    @example(delta_us=year_us, offset_min=9 * 60)
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(delta_us: int, offset_min: int) -> None:
        token, _ = api.login_user()
        reveal = clock.now + delta_us * US
        shown = reveal.astimezone(timezone(timedelta(minutes=offset_min))).isoformat()
        season = created(api.create_season(token, season_body(clock, reveal_at=shown)))
        assert instant(season["reveal_at"]) == reveal
        assert instant(season["contribute_closes_at"]) == reveal - CLOSES
        assert instant(season["past_season_at"]) == reveal + PAST

    check()


# ---------------------------------------------------------------- ⑥ visibility


@pytest.mark.parametrize(
    "value", [pytest.param(MISSING, id="missing"), pytest.param(None, id="null")]
)
async def test_a_missing_or_null_visibility_makes_a_link_season(
    api: SeasonApi, auth_db: Any, value: object
) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, body_with(api.clock, visibility=value)))
    assert season["visibility"] == "link"
    assert (await stored(auth_db, season["id"]))["visibility"] == "link"
    assert api.invite(season["invite_code"]).status_code == 200


async def test_visibility_link_makes_a_link_season_that_opens_by_invite_code(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, season_body(api.clock, visibility="link")))
    assert season["visibility"] == "link"
    assert (await stored(auth_db, season["id"]))["visibility"] == "link"
    assert api.invite(season["invite_code"]).status_code == 200


async def test_visibility_private_makes_a_private_season_whose_invite_is_404(
    api: SeasonApi, auth_db: Any
) -> None:
    token, user_id = api.login_user()
    season = created(api.create_season(token, season_body(api.clock, visibility="private")))
    assert season["visibility"] == "private"
    row = await stored(auth_db, season["id"])
    assert row["visibility"] == "private"
    assert row["owner_user_id"] == uuid.UUID(user_id)
    for code in (season["invite_code"], season["invite_code"].replace("-", "").lower()):
        r = api.invite(code)
        assert_error(r, 404, "not_found")


def test_a_private_season_is_shown_to_its_owner_in_detail_and_list(api: SeasonApi) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, season_body(api.clock, visibility="private")))
    r = api.get_season(token, season["id"])
    assert r.status_code == 200, r.text
    assert r.json()["season"] == season
    assert [s["id"] for s in api.seasons_all(token)] == [season["id"]]
    assert api.seasons_all(token)[0]["visibility"] == "private"


BAD_VISIBILITY = [
    pytest.param("public", id="public"),
    pytest.param("PRIVATE", id="upper-private"),
    pytest.param("Link", id="capital-link"),
    pytest.param(" link", id="padded-link"),
    pytest.param("private ", id="private-trailing-space"),
    pytest.param("", id="empty"),
    pytest.param("secret", id="secret"),
    pytest.param(1, id="int"),
    pytest.param(0, id="zero"),
    pytest.param(True, id="true"),
    pytest.param(False, id="false"),
    pytest.param(["link"], id="list"),
    pytest.param({"value": "link"}, id="object"),
]


@pytest.mark.parametrize("value", BAD_VISIBILITY)
async def test_any_other_visibility_is_invalid_visibility_and_stores_nothing(
    season_app_factory: SeasonAppFactory, auth_db: Any, value: object
) -> None:
    factory = CodeFactory()
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert_error(
        api.create_season(token, season_body(api.clock, visibility=value)),
        400,
        "invalid_visibility",
    )
    assert await counts(auth_db) == (0, 0)
    assert factory.calls == 0


# ---------------------------------------------------------------- ⑦ question_set


@pytest.mark.parametrize(
    "value", [pytest.param(MISSING, id="missing"), pytest.param(None, id="null")]
)
async def test_a_missing_or_null_question_set_is_custom(
    api: SeasonApi, auth_db: Any, value: object
) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, body_with(api.clock, question_set=value)))
    assert season["question_set"] == "custom"
    assert (await stored(auth_db, season["id"]))["question_set"] == "custom"


@pytest.mark.parametrize("value", ["year_end", "relationship", "custom"])
async def test_an_allowed_question_set_is_stored_and_returned(
    api: SeasonApi, auth_db: Any, value: str
) -> None:
    token, _ = api.login_user()
    season = created(api.create_season(token, season_body(api.clock, question_set=value)))
    assert season["question_set"] == value
    assert (await stored(auth_db, season["id"]))["question_set"] == value
    r = api.get_season(token, season["id"])
    assert r.json()["season"]["question_set"] == value


def test_the_question_set_is_only_a_record_and_does_not_change_the_questions(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    for value in ("year_end", "relationship"):
        season = created(
            api.create_season(
                token,
                season_body(api.clock, question_set=value, questions=["내가 쓴 질문 하나"]),
            )
        )
        assert [(q["position"], q["text"]) for q in season["questions"]] == [
            (1, "내가 쓴 질문 하나")
        ]


BAD_QUESTION_SET = [
    pytest.param("n_day_challenge", id="n-day-challenge"),
    pytest.param("YEAR_END", id="upper-year-end"),
    pytest.param("Custom", id="capital-custom"),
    pytest.param(" custom", id="padded-custom"),
    pytest.param("", id="empty"),
    pytest.param("christmas", id="unknown"),
    pytest.param("year-end", id="dash-year-end"),
    pytest.param(1, id="int"),
    pytest.param(True, id="true"),
    pytest.param(["custom"], id="list"),
    pytest.param({"key": "custom"}, id="object"),
]


@pytest.mark.parametrize("value", BAD_QUESTION_SET)
async def test_any_other_question_set_is_invalid_question_set_and_stores_nothing(
    season_app_factory: SeasonAppFactory, auth_db: Any, value: object
) -> None:
    factory = CodeFactory()
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert_error(
        api.create_season(token, season_body(api.clock, question_set=value)),
        400,
        "invalid_question_set",
    )
    assert await counts(auth_db) == (0, 0)
    assert factory.calls == 0


def test_visibility_and_question_set_together_are_both_stored(api: SeasonApi) -> None:
    token, _ = api.login_user()
    season = created(
        api.create_season(
            token, season_body(api.clock, visibility="private", question_set="year_end")
        )
    )
    assert (season["visibility"], season["question_set"]) == ("private", "year_end")


# ---------------------------------------------------------------- 검사 순서 ⑤ → ⑥ → ⑦ → ⑧

BAD_REVEAL: dict[str, Any] = {"reveal_at": "2031-04-01T00:00:00"}
BAD_VIS: dict[str, Any] = {"visibility": "public"}
BAD_SET: dict[str, Any] = {"question_set": "n_day_challenge"}


@pytest.mark.parametrize(
    ("broken", "expected"),
    [
        pytest.param({**BAD_REVEAL, **BAD_VIS, **BAD_SET}, "invalid_reveal_at", id="reveal-first"),
        pytest.param({**BAD_REVEAL, **BAD_VIS}, "invalid_reveal_at", id="reveal-before-vis"),
        pytest.param({**BAD_REVEAL, **BAD_SET}, "invalid_reveal_at", id="reveal-before-set"),
        pytest.param({"reveal_at": 1, **BAD_VIS}, "invalid_reveal_at", id="reveal-type"),
        pytest.param({**BAD_VIS, **BAD_SET}, "invalid_visibility", id="vis-before-set"),
        pytest.param({"visibility": 1, "question_set": 1}, "invalid_visibility", id="vis-type"),
        pytest.param({"questions": [], **BAD_VIS, **BAD_SET}, "invalid_questions", id="questions"),
        pytest.param({"theme": 1, **BAD_VIS}, "invalid_theme", id="theme"),
        pytest.param({"title": "", **BAD_SET}, "invalid_title", id="title"),
    ],
)
def test_visibility_is_checked_after_reveal_at_and_before_question_set(
    api: SeasonApi, broken: dict[str, Any], expected: str
) -> None:
    token, _ = api.login_user()
    assert_error(api.create_season(token, season_body(api.clock, **broken)), 400, expected)


def test_a_reveal_at_in_the_past_is_reported_before_invalid_visibility(api: SeasonApi) -> None:
    token, _ = api.login_user()
    past = (api.clock.now - US).isoformat()
    assert_error(
        api.create_season(token, season_body(api.clock, reveal_at=past, visibility="public")),
        400,
        "invalid_reveal_at",
    )
    now = api.clock.now.isoformat()
    assert_error(
        api.create_season(token, season_body(api.clock, reveal_at=now, question_set=7)),
        400,
        "invalid_reveal_at",
    )


def test_invalid_visibility_and_question_set_are_reported_before_the_creation_limit(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    for _ in range(20):
        created(api.create_season(token, season_body(api.clock)))
    r = api.create_season(token, season_body(api.clock))
    assert r.status_code == 429, r.text
    assert_error(
        api.create_season(token, season_body(api.clock, visibility="public")),
        400,
        "invalid_visibility",
    )
    assert_error(
        api.create_season(token, season_body(api.clock, question_set="n_day_challenge")),
        400,
        "invalid_question_set",
    )
    r = api.create_season(
        token, season_body(api.clock, visibility="private", question_set="custom")
    )
    assert r.status_code == 429, r.text


def test_rejected_visibility_or_question_set_requests_do_not_count_toward_the_limit(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    for _ in range(5):
        assert api.create_season(token, season_body(api.clock, visibility="x")).status_code == 400
        assert api.create_season(token, season_body(api.clock, question_set="x")).status_code == 400
    for _ in range(20):
        created(api.create_season(token, season_body(api.clock)))


def test_private_seasons_count_toward_the_creation_limit(api: SeasonApi) -> None:
    token, _ = api.login_user()
    for i in range(20):
        vis = "private" if i % 2 else "link"
        created(api.create_season(token, season_body(api.clock, visibility=vis)))
    r = api.create_season(token, season_body(api.clock, visibility="private"))
    assert r.status_code == 429, r.text


# ---------------------------------------------------------------- 무시하는 키


async def test_ignored_keys_including_the_computed_times_do_not_affect_the_stored_season(
    season_app_factory: SeasonAppFactory, auth_db: Any, clock: FakeClock
) -> None:
    api = season_app_factory(invite_code_factory=CodeFactory(["K7MQXP2R"]))
    token, user_id = api.login_user()
    _, other_id = api.login_user()
    given_id = str(uuid.uuid4())
    reveal = clock.now + timedelta(days=30)
    body = season_body(
        clock,
        reveal_at=reveal.isoformat(),
        visibility="private",
        question_set="year_end",
        object_type="star",
        owner_user_id=other_id,
        invite_code="ZZZZ-ZZZZ",
        id=given_id,
        contribute_closes_at=(clock.now + DAY).isoformat(),
        past_season_at=(clock.now + 2 * DAY).isoformat(),
        created_at=(clock.now - DAY).isoformat(),
    )
    season = created(api.create_season(token, body))
    assert season["visibility"] == "private"
    assert season["question_set"] == "year_end"
    assert season["object_type"] == "tree"
    assert season["invite_code"] == "K7MQ-XP2R"
    assert season["id"] != given_id
    assert instant(season["created_at"]) == clock.now
    assert instant(season["contribute_closes_at"]) == reveal - CLOSES
    assert instant(season["past_season_at"]) == reveal + PAST
    row = await stored(auth_db, season["id"])
    assert row["owner_user_id"] == uuid.UUID(user_id)
    assert row["object_type"] == "tree"
    assert row["invite_code"] == "K7MQXP2R"


@pytest.mark.parametrize(
    "junk",
    [
        pytest.param({"contribute_closes_at": "not a time"}, id="closes-garbage"),
        pytest.param({"past_season_at": 12}, id="past-int"),
        pytest.param({"object_type": None, "id": 3}, id="object-type-null-id-int"),
    ],
)
def test_ignored_keys_with_invalid_values_do_not_cause_errors(
    api: SeasonApi, junk: dict[str, Any]
) -> None:
    token, _ = api.login_user()
    created(api.create_season(token, season_body(api.clock, **junk)))


# ---------------------------------------------------------------- 데이터: Season.question_set

# 구현 전에는 모델에 속성이 없으므로(mypy) 열 이름으로 읽는다.
QUESTION_SET_OF = text(f"SELECT question_set FROM {SEASONS} WHERE id = :id")  # noqa: S608


async def test_season_question_set_defaults_to_custom(make: Factory, db: Any) -> None:
    season = await make.season()
    async with db() as s:
        value = (await s.execute(QUESTION_SET_OF, {"id": season.id})).scalar_one()
    assert value == "custom"


async def test_season_question_set_has_a_server_default_of_custom(make: Factory, db: Any) -> None:
    owner = await make.user()
    sid = uuid.uuid4()
    async with db() as s:
        # question_set만 뺀다(다른 열은 server_default가 계약에 없으므로 직접 준다).
        await s.execute(
            text(
                f"INSERT INTO {SEASONS} "  # noqa: S608
                "(id, owner_user_id, title, reveal_at, created_at, invite_code, object_type,"
                " visibility) "
                "VALUES (:id, :owner, 't', :reveal, :created, :code, 'tree', 'link')"
            ),
            {
                "id": sid,
                "owner": owner.id,
                "reveal": datetime(2031, 12, 25, tzinfo=KST),
                "created": datetime(2031, 1, 1, tzinfo=UTC),
                "code": random_invite_code(),
            },
        )
        await s.commit()
        value = (await s.execute(QUESTION_SET_OF, {"id": sid})).scalar_one()
    assert value == "custom"


@pytest.mark.parametrize("value", ["year_end", "n_day_challenge", "relationship", "custom"])
async def test_season_accepts_the_four_question_sets(make: Factory, value: str) -> None:
    season = await make.season(question_set=value)
    assert season.question_set == value


@pytest.mark.parametrize("value", ["", "YEAR_END", "n-day", "christmas", "custom "])
async def test_season_rejects_an_unknown_question_set(
    make: Factory, session: Any, value: str
) -> None:
    owner = await make.user()
    session.add(
        Season(
            owner_user_id=owner.id,
            title="t",
            reveal_at=datetime(2031, 12, 25, tzinfo=KST),
            question_set=value,
        )
    )
    with pytest.raises(IntegrityError):
        await session.flush()


async def test_season_question_set_is_not_null(make: Factory, db: Any) -> None:
    # ORM 기본값이 None 명시도 채울 수 있으므로 DB 제약은 SQL로 직접 확인한다.
    owner = await make.user()
    async with db() as s:
        with pytest.raises(IntegrityError):
            await s.execute(
                text(
                    f"INSERT INTO {SEASONS} "  # noqa: S608
                    "(id, owner_user_id, title, reveal_at, created_at, invite_code, object_type,"
                    " visibility, question_set) "
                    "VALUES (:id, :owner, 't', :reveal, :created, :code, 'tree', 'link', NULL)"
                ),
                {
                    "id": uuid.uuid4(),
                    "owner": owner.id,
                    "reveal": datetime(2031, 12, 25, tzinfo=KST),
                    "created": datetime(2031, 1, 1, tzinfo=UTC),
                    "code": random_invite_code(),
                },
            )
        await s.rollback()


async def test_an_orm_season_without_question_set_is_custom(make: Factory) -> None:
    owner = await make.user()
    season = await make.season(owner)
    assert season.question_set == "custom"


async def test_an_orm_season_with_question_set_none_is_an_integrity_error(
    make: Factory, session: Any
) -> None:
    # 계약: `question_set=None`을 명시하면 채우지 않는다(NOT NULL 위반, invite_code와 같다).
    owner = await make.user()
    session.add(
        Season(
            owner_user_id=owner.id,
            title="t",
            reveal_at=datetime(2031, 12, 25, tzinfo=KST),
            question_set=None,
        )
    )
    with pytest.raises(IntegrityError):
        await session.flush()
