"""계약: `app.services.answers` — `list_answers`, `count_answers`, `Viewer`, `AnswerView`.

features.json `reveal-hidden`: 공개일 전에는 API가 다른 사람의 답 본문을 내려주지 않는다.
"""

from __future__ import annotations

import dataclasses
import re
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone, tzinfo
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import event, select

# isort: split
from app.db.models import Answer, Question
from app.services.answers import AnswerView, Viewer, count_answers, list_answers

# isort: split
from tests.acceptance.support import KST, UTC, Factory

REVEAL = datetime(2026, 12, 25, 0, 0, tzinfo=KST)
ONE_US = timedelta(microseconds=1)
BEFORE = REVEAL - timedelta(days=10)
AFTER = REVEAL + timedelta(days=1)
T0 = datetime(2026, 12, 1, 9, 0, tzinfo=KST)

ALICE_TOKEN = "guest-alice-device"
GUEST_TOKEN = "guest-g1"


@dataclass
class World:
    season: Any
    other_season: Any
    alice: Any  # 로그인 사용자, 답 1개 (user_id만)
    bob: Any  # 로그인 사용자, 답 1개 (user_id + guest_token)
    carol: Any  # 로그인 사용자, 이 시즌에 답 없음
    a_alice: Any
    a_guest: Any
    a_bob: Any
    a_guest_2: Any
    a_other_season: Any
    bodies: dict[uuid.UUID, str]

    @property
    def season_answer_ids_in_order(self) -> list[uuid.UUID]:
        return [self.a_guest.id, self.a_alice.id, self.a_bob.id, self.a_guest_2.id]


@pytest.fixture
async def world(make: Factory) -> World:
    alice = await make.user(phone_hash="a" * 64)
    bob = await make.user(phone_hash="b" * 64)
    carol = await make.user(phone_hash="c" * 64)
    season = await make.season(alice, reveal_at=REVEAL)
    other_season = await make.season(carol, reveal_at=REVEAL)
    q1 = await make.question(season, position=1, text="올해 고마웠던 사람은?")
    q2 = await make.question(season, position=2, text="내년의 나에게")
    oq = await make.question(other_season, position=1)

    # 삽입 순서와 created_at 순서를 일부러 다르게 둔다.
    a_bob = await make.answer(
        q1,
        nickname="밥",
        user=bob,
        guest_token="guest-bob-device",
        body="bob의 비밀 답",
        created_at=T0 + timedelta(minutes=3),
    )
    a_alice = await make.answer(
        q2,
        nickname="앨리스",
        user=alice,
        body="alice의 비밀 답",
        created_at=T0 + timedelta(minutes=2),
    )
    a_guest_2 = await make.answer(
        q2,
        nickname="손님",
        guest_token=GUEST_TOKEN,
        body="게스트의 두 번째 답",
        created_at=T0 + timedelta(minutes=4),
    )
    a_guest = await make.answer(
        q1,
        nickname="손님",
        guest_token=GUEST_TOKEN,
        body="게스트의 첫 답",
        created_at=T0 + timedelta(minutes=1),
    )
    a_other = await make.answer(
        oq, nickname="캐롤", user=carol, body="다른 시즌의 답", created_at=T0
    )
    bodies = {a.id: a.body for a in (a_bob, a_alice, a_guest_2, a_guest, a_other)}
    return World(
        season=season,
        other_season=other_season,
        alice=alice,
        bob=bob,
        carol=carol,
        a_alice=a_alice,
        a_guest=a_guest,
        a_bob=a_bob,
        a_guest_2=a_guest_2,
        a_other_season=a_other,
        bodies=bodies,
    )


async def listed(db: Any, world: World, viewer: Any, now: datetime) -> list[Any]:
    async with db() as s:
        return list(await list_answers(s, world.season.id, viewer, now))


def by_id(views: list[Any]) -> dict[uuid.UUID, Any]:
    return {v.id: v for v in views}


# ---------------------------------------------------------------- dataclasses


def test_viewer_is_dataclass_defaulting_to_anonymous() -> None:
    assert dataclasses.is_dataclass(Viewer)
    v = Viewer()
    assert v.user_id is None
    assert v.guest_token is None


def test_answer_view_has_contract_fields() -> None:
    assert dataclasses.is_dataclass(AnswerView)
    names = {f.name for f in dataclasses.fields(AnswerView)}
    assert names == {"id", "question_id", "author_nickname", "created_at", "body", "is_mine"}


# ---------------------------------------------------------------- before reveal


async def test_others_answer_body_is_hidden_before_reveal(db: Any, world: World) -> None:
    views = await listed(db, world, Viewer(), BEFORE)
    assert [v.id for v in views] == world.season_answer_ids_in_order
    assert all(v.body is None for v in views)
    assert all(v.is_mine is False for v in views)


async def test_hidden_answers_still_show_nickname_question_and_created_at(
    db: Any, world: World
) -> None:
    v = by_id(await listed(db, world, Viewer(), BEFORE))[world.a_bob.id]
    assert v.author_nickname == "밥"
    assert v.question_id == world.a_bob.question_id
    assert v.created_at == world.a_bob.created_at
    assert v.body is None


async def test_my_answer_body_is_visible_before_reveal_by_user_id(db: Any, world: World) -> None:
    views = by_id(await listed(db, world, Viewer(user_id=world.alice.id), BEFORE))
    assert views[world.a_alice.id].body == "alice의 비밀 답"
    assert views[world.a_alice.id].is_mine is True
    for other in (world.a_bob, world.a_guest, world.a_guest_2):
        assert views[other.id].body is None
        assert views[other.id].is_mine is False


async def test_my_answer_body_is_visible_before_reveal_by_guest_token(
    db: Any, world: World
) -> None:
    views = by_id(await listed(db, world, Viewer(guest_token=GUEST_TOKEN), BEFORE))
    for mine in (world.a_guest, world.a_guest_2):
        assert views[mine.id].body == world.bodies[mine.id]
        assert views[mine.id].is_mine is True
    for other in (world.a_alice, world.a_bob):
        assert views[other.id].body is None
        assert views[other.id].is_mine is False


async def test_answer_with_user_id_and_guest_token_is_mine_by_either(db: Any, world: World) -> None:
    for viewer in (Viewer(user_id=world.bob.id), Viewer(guest_token="guest-bob-device")):
        v = by_id(await listed(db, world, viewer, BEFORE))[world.a_bob.id]
        assert v.is_mine is True
        assert v.body == "bob의 비밀 답"


async def test_viewer_with_user_id_and_guest_token_sees_both_kinds_of_own_answers(
    db: Any, world: World
) -> None:
    viewer = Viewer(user_id=world.alice.id, guest_token=GUEST_TOKEN)
    views = by_id(await listed(db, world, viewer, BEFORE))
    mine = {world.a_alice.id, world.a_guest.id, world.a_guest_2.id}
    for aid, v in views.items():
        assert v.is_mine is (aid in mine)
        assert v.body == (world.bodies[aid] if aid in mine else None)


async def test_logged_in_viewer_without_guest_token_does_not_match_answers_without_guest_token(
    db: Any, world: World
) -> None:
    # carol은 이 시즌에 답이 없다. alice의 답은 guest_token이 NULL이다.
    # None == None 으로 새면 안 된다.
    views = by_id(await listed(db, world, Viewer(user_id=world.carol.id), BEFORE))
    assert views[world.a_alice.id].body is None
    assert views[world.a_alice.id].is_mine is False
    assert all(v.body is None and v.is_mine is False for v in views.values())


async def test_guest_viewer_without_user_id_does_not_match_answers_without_user_id(
    db: Any, world: World
) -> None:
    # 게스트 답은 user_id가 NULL이다. 다른 게스트(user_id=None)에게 None == None 으로 새면 안 된다.
    views = by_id(await listed(db, world, Viewer(guest_token="guest-stranger"), BEFORE))
    assert views[world.a_guest.id].body is None
    assert all(v.body is None and v.is_mine is False for v in views.values())


async def test_unknown_user_id_viewer_sees_no_bodies_before_reveal(db: Any, world: World) -> None:
    views = await listed(db, world, Viewer(user_id=uuid.uuid4(), guest_token="nobody"), BEFORE)
    assert all(v.body is None and v.is_mine is False for v in views)


async def test_body_is_hidden_one_microsecond_before_reveal(db: Any, world: World) -> None:
    views = await listed(db, world, Viewer(user_id=world.carol.id), REVEAL - ONE_US)
    assert all(v.body is None for v in views)


async def test_body_is_hidden_one_microsecond_before_reveal_in_other_timezone(
    db: Any, world: World
) -> None:
    now = (REVEAL - ONE_US).astimezone(UTC)
    views = await listed(db, world, Viewer(), now)
    assert all(v.body is None for v in views)


# ---------------------------------------------------------------- at / after reveal


async def test_all_bodies_are_visible_exactly_at_reveal(db: Any, world: World) -> None:
    views = await listed(db, world, Viewer(), REVEAL)
    assert [v.id for v in views] == world.season_answer_ids_in_order
    assert all(v.body == world.bodies[v.id] for v in views)


async def test_all_bodies_are_visible_at_reveal_given_in_other_timezone(
    db: Any, world: World
) -> None:
    now = REVEAL.astimezone(UTC)  # 2026-12-24T15:00Z
    views = await listed(db, world, Viewer(), now)
    assert all(v.body == world.bodies[v.id] for v in views)


async def test_all_bodies_are_visible_after_reveal(db: Any, world: World) -> None:
    views = await listed(db, world, Viewer(user_id=world.carol.id), AFTER)
    assert len(views) == 4
    assert all(v.body == world.bodies[v.id] for v in views)


async def test_is_mine_is_correct_after_reveal(db: Any, world: World) -> None:
    views = by_id(await listed(db, world, Viewer(user_id=world.alice.id), AFTER))
    assert views[world.a_alice.id].is_mine is True
    for other in (world.a_bob, world.a_guest, world.a_guest_2):
        assert views[other.id].is_mine is False


# ---------------------------------------------------------------- order, scope, input


async def test_answers_are_ordered_by_created_at_ascending(db: Any, world: World) -> None:
    for now in (BEFORE, AFTER):
        views = await listed(db, world, Viewer(), now)
        times = [v.created_at for v in views]
        assert times == sorted(times)
        assert [v.id for v in views] == world.season_answer_ids_in_order


async def test_answers_from_other_seasons_are_not_listed(db: Any, world: World) -> None:
    for now in (BEFORE, AFTER):
        views = await listed(db, world, Viewer(user_id=world.carol.id), now)
        assert world.a_other_season.id not in {v.id for v in views}
        assert "다른 시즌의 답" not in {v.body for v in views}


async def test_season_without_answers_lists_nothing(db: Any, make: Factory) -> None:
    season = await make.season(reveal_at=REVEAL)
    await make.question(season)
    async with db() as s:
        assert list(await list_answers(s, season.id, Viewer(), AFTER)) == []


@pytest.mark.parametrize(
    "naive",
    [
        datetime(2026, 12, 1, 0, 0),  # noqa: DTZ001
        datetime(2026, 12, 25, 0, 0),  # noqa: DTZ001
        datetime(2027, 1, 1, 0, 0),  # noqa: DTZ001
    ],
)
async def test_list_answers_rejects_naive_now(db: Any, world: World, naive: datetime) -> None:
    async with db() as s:
        with pytest.raises(ValueError):
            await list_answers(s, world.season.id, Viewer(), naive)


# ---------------------------------------------------------------- properties

OFFSETS = st.sampled_from(
    [UTC, KST, timezone(timedelta(hours=-10)), timezone(timedelta(hours=14)), timezone.min]
)


def _viewers(world: World) -> st.SearchStrategy[Any]:
    return st.sampled_from(
        [
            Viewer(),
            Viewer(user_id=world.carol.id),
            Viewer(guest_token="guest-stranger"),
            Viewer(user_id=uuid.uuid4(), guest_token="nobody"),
        ]
    )


@settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(data=st.data())
async def test_others_body_is_always_none_at_any_time_before_reveal(
    db: Any, world: World, data: st.DataObject
) -> None:
    reveal_utc = REVEAL.astimezone(UTC).replace(tzinfo=None)
    instant = data.draw(
        st.datetimes(min_value=datetime(2000, 1, 1), max_value=reveal_utc - ONE_US)  # noqa: DTZ001
    )
    now = instant.replace(tzinfo=UTC).astimezone(data.draw(OFFSETS))
    viewer = data.draw(_viewers(world))
    views = await listed(db, world, viewer, now)
    assert len(views) == 4
    assert all(v.body is None for v in views)
    assert all(v.is_mine is False for v in views)


@settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(data=st.data())
async def test_every_body_is_visible_at_any_time_from_reveal(
    db: Any, world: World, data: st.DataObject
) -> None:
    reveal_utc = REVEAL.astimezone(UTC).replace(tzinfo=None)
    instant = data.draw(
        st.datetimes(min_value=reveal_utc, max_value=datetime(2100, 1, 1))  # noqa: DTZ001
    )
    now = instant.replace(tzinfo=UTC).astimezone(data.draw(OFFSETS))
    viewer = data.draw(_viewers(world))
    views = await listed(db, world, viewer, now)
    assert [v.body for v in views] == [world.bodies[i] for i in world.season_answer_ids_in_order]


# ---------------------------------------------------------------- not even read from DB


@contextmanager
def capture_sql(engine: Any) -> Iterator[list[str]]:
    statements: list[str] = []

    def before(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", before)
    try:
        yield statements
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", before)


def selects_body_column_directly(statement: str) -> bool:
    """SELECT 목록에 answers.body 가 그대로 출력 컬럼으로 들어 있는가.

    `answers.body` / `answers_1.body` 뒤에 (AS 별칭) 그리고 `,` 또는 `FROM`이 오면 출력 컬럼이다.
    CASE WHEN ... THEN answers.body ... 처럼 조건부로 감싼 것은 여기서 잡지 않는다.
    """
    table = re.escape(Answer.__table__.name)
    pattern = rf'"?\b{table}(?:_\d+)?"?\."?body"?(?:\s+AS\s+"?\w+"?)?\s*(?:,|\bFROM\b)'
    return re.search(pattern, statement, flags=re.IGNORECASE) is not None


def test_body_column_detector_recognises_direct_selection() -> None:
    table = Answer.__table__.name
    assert selects_body_column_directly(f"SELECT {table}.id, {table}.body \nFROM {table}")
    assert selects_body_column_directly(f"SELECT {table}.body AS {table}_body, x FROM {table}")  # noqa: S608
    assert not selects_body_column_directly(f"SELECT {table}.id, {table}.created_at FROM {table}")  # noqa: S608


async def test_others_answer_body_is_not_selected_from_db_before_reveal(
    db: Any, engine: Any, world: World
) -> None:
    async with db() as s:
        with capture_sql(engine) as statements:
            views = await list_answers(s, world.season.id, Viewer(), BEFORE)
    assert len(views) == 4
    selects = [st_ for st_ in statements if st_.lstrip().upper().startswith(("SELECT", "WITH"))]
    assert selects, "list_answers가 SQL을 실행하지 않았다"
    leaking = [st_ for st_ in selects if selects_body_column_directly(st_)]
    assert leaking == [], f"공개 전 익명 조회에서 answers.body를 그대로 SELECT 함: {leaking}"


# ---------------------------------------------------------------- count_answers


async def test_count_answers_counts_all_answers_in_season(db: Any, world: World) -> None:
    async with db() as s:
        assert await count_answers(s, world.season.id) == 4
        assert await count_answers(s, world.other_season.id) == 1


async def test_count_answers_is_zero_for_season_without_answers(db: Any, make: Factory) -> None:
    season = await make.season()
    await make.question(season)
    async with db() as s:
        assert await count_answers(s, season.id) == 0


async def test_count_answers_grows_by_one_per_new_answer(
    db: Any, make: Factory, world: World
) -> None:
    q = await make.question(world.season, position=3)
    await make.answer(q, guest_token="guest-new")
    async with db() as s:
        result = await count_answers(s, world.season.id)
    assert isinstance(result, int)
    assert result == 5


# ---------------------------------------------------------------- unknown season


@pytest.mark.parametrize("now", [BEFORE, REVEAL, AFTER], ids=["before", "at", "after"])
async def test_unknown_season_id_lists_nothing(db: Any, world: World, now: datetime) -> None:
    viewers = [
        Viewer(),
        Viewer(user_id=world.alice.id),
        Viewer(guest_token=GUEST_TOKEN),
        Viewer(user_id=world.alice.id, guest_token=GUEST_TOKEN),
    ]
    for viewer in viewers:
        async with db() as s:
            assert list(await list_answers(s, uuid.uuid4(), viewer, now)) == []


# ---------------------------------------------------------------- fields equal stored values


@dataclass(frozen=True)
class StoredAnswer:
    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    user_id: uuid.UUID | None
    guest_token: str | None
    body: str
    created_at: datetime


async def stored_answers(db: Any, season: Any) -> list[StoredAnswer]:
    """같은 시즌의 답을 새 세션에서 DB 값 그대로 읽는다 (created_at 오름차순)."""
    async with db() as s:
        rows = (
            await s.execute(
                select(
                    Answer.id,
                    Answer.question_id,
                    Answer.author_nickname,
                    Answer.user_id,
                    Answer.guest_token,
                    Answer.body,
                    Answer.created_at,
                )
                .join(Question, Question.id == Answer.question_id)
                .where(Question.season_id == season.id)
                .order_by(Answer.created_at)
            )
        ).all()
    return [StoredAnswer(*r) for r in rows]


def owned_by(a: StoredAnswer, viewer: Any) -> bool:
    by_user = viewer.user_id is not None and a.user_id == viewer.user_id
    by_token = viewer.guest_token is not None and a.guest_token == viewer.guest_token
    return by_user or by_token


def expected_view(a: StoredAnswer, viewer: Any, revealed: bool) -> Any:
    mine = owned_by(a, viewer)
    return AnswerView(
        id=a.id,
        question_id=a.question_id,
        author_nickname=a.author_nickname,
        created_at=a.created_at,
        body=a.body if (revealed or mine) else None,
        is_mine=mine,
    )


def _all_viewers(world: World) -> list[Any]:
    return [
        Viewer(),
        Viewer(user_id=world.alice.id),
        Viewer(guest_token=GUEST_TOKEN),
        Viewer(user_id=world.alice.id, guest_token=GUEST_TOKEN),
        Viewer(user_id=world.bob.id),
        Viewer(guest_token="guest-bob-device"),
        Viewer(user_id=world.carol.id),
        Viewer(guest_token="guest-stranger"),
    ]


def assert_view_equals(view: Any, exp: Any) -> None:
    assert view.id == exp.id
    assert view.question_id == exp.question_id
    assert view.author_nickname == exp.author_nickname
    assert view.created_at == exp.created_at
    assert view.created_at.utcoffset() is not None
    assert view.is_mine is exp.is_mine
    assert view.body == exp.body


@pytest.mark.parametrize("now", [REVEAL, AFTER], ids=["at", "after"])
async def test_answer_view_fields_equal_stored_values_after_reveal(
    db: Any, world: World, now: datetime
) -> None:
    stored = await stored_answers(db, world.season)
    assert len(stored) == 4
    for viewer in _all_viewers(world):
        views = await listed(db, world, viewer, now)
        assert len(views) == len(stored)
        for view, a in zip(views, stored, strict=True):
            assert_view_equals(view, expected_view(a, viewer, revealed=True))
            assert view.body == a.body


@pytest.mark.parametrize("now", [BEFORE, REVEAL - ONE_US], ids=["before", "1us_before"])
async def test_answer_view_fields_other_than_body_equal_stored_values_before_reveal(
    db: Any, world: World, now: datetime
) -> None:
    stored = await stored_answers(db, world.season)
    for viewer in _all_viewers(world):
        views = await listed(db, world, viewer, now)
        assert len(views) == len(stored)
        for view, a in zip(views, stored, strict=True):
            assert_view_equals(view, expected_view(a, viewer, revealed=False))


@settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(data=st.data())
async def test_answer_view_matches_stored_row_for_any_viewer_and_time(
    db: Any, world: World, data: st.DataObject
) -> None:
    reveal_utc = REVEAL.astimezone(UTC).replace(tzinfo=None)
    instant = data.draw(
        st.one_of(
            st.sampled_from([reveal_utc, reveal_utc - ONE_US, reveal_utc + ONE_US]),
            st.datetimes(min_value=datetime(2000, 1, 1), max_value=datetime(2100, 1, 1)),  # noqa: DTZ001
        )
    )
    now = instant.replace(tzinfo=UTC).astimezone(data.draw(OFFSETS))
    viewer = data.draw(st.sampled_from(_all_viewers(world)))
    stored = await stored_answers(db, world.season)
    views = await listed(db, world, viewer, now)
    revealed = now >= REVEAL
    assert len(views) == len(stored)
    for view, a in zip(views, stored, strict=True):
        assert_view_equals(view, expected_view(a, viewer, revealed=revealed))


# ---------------------------------------------------------------- re-run captured SELECTs
#
# 판정 기준(계약): 공개 전 조회에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때,
# 결과 행 어디에도 남의 답 본문이 없다. 내 답이 있는 viewer에게도 똑같이 적용된다.
# SQL 문자열 패턴이 아니라, 별도 연결에서 다시 실행한 결과 행으로 판정한다.


@dataclass(frozen=True)
class Captured:
    statement: str
    parameters: Any
    executemany: bool


@contextmanager
def capture_sql_with_params(engine: Any) -> Iterator[list[Captured]]:
    captured: list[Captured] = []

    def before(
        conn: Any, cursor: Any, statement: str, parameters: Any, context: Any, executemany: bool
    ) -> None:
        captured.append(Captured(statement, parameters, executemany))

    event.listen(engine.sync_engine, "before_cursor_execute", before)
    try:
        yield captured
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", before)


def is_select(statement: str) -> bool:
    head = statement.lstrip().lstrip("(").lstrip().upper()
    return head.startswith(("SELECT", "WITH"))


def _param_sets(c: Captured) -> list[tuple[Any, ...]]:
    params = c.parameters
    if params is None:
        return [()]
    if isinstance(params, dict):
        raise AssertionError(f"이름 있는 파라미터는 asyncpg 드라이버 문장으로 볼 수 없음: {c}")
    if c.executemany:
        return [tuple(p) for p in params]
    return [tuple(params)]


async def rerun_selects(engine: Any, captured: list[Captured]) -> list[list[Any]]:
    """잡은 SELECT를 같은 파라미터로 **별도 연결**에서 asyncpg로 다시 실행해 결과 행을 돌려준다."""
    rows: list[list[Any]] = []
    async with engine.connect() as conn:
        raw = await conn.get_raw_connection()
        driver = raw.driver_connection
        for c in captured:
            if not is_select(c.statement):
                continue
            for params in _param_sets(c):
                for record in await driver.fetch(c.statement, *params):
                    rows.append(list(record.values()))
        await conn.rollback()
    return rows


def _strings_in(value: Any) -> Iterator[str]:
    if value is None:
        return
    if isinstance(value, str):
        yield value
    elif isinstance(value, bytes | bytearray | memoryview):
        yield bytes(value).decode("utf-8", errors="replace")
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from _strings_in(k)
            yield from _strings_in(v)
    elif isinstance(value, list | tuple | set | frozenset):
        for v in value:
            yield from _strings_in(v)
    elif hasattr(value, "values") and callable(value.values):  # asyncpg Record (복합 타입)
        for v in value.values():
            yield from _strings_in(v)
    else:
        yield str(value)


def markers_in_rows(rows: list[list[Any]], markers: set[str]) -> set[str]:
    found: set[str] = set()
    for row in rows:
        for s in _strings_in(row):
            found |= {m for m in markers if m in s}
    return found


def test_marker_scanner_finds_markers_inside_nested_values() -> None:
    rows: list[list[Any]] = [
        [uuid.uuid4(), None, "앞-M1-뒤"],
        [["x", "M2"], {"k": "M3"}, b"M4"],
        [42, datetime(2026, 1, 1, tzinfo=UTC)],
    ]
    assert markers_in_rows(rows, {"M1", "M2", "M3", "M4", "M5"}) == {"M1", "M2", "M3", "M4"}


@dataclass
class LeakWorld:
    season: Any
    alice: Any  # user_id만으로 쓴 답 1개
    bob: Any  # user_id + guest_token으로 쓴 답 1개
    carol: Any  # 이 시즌에 답 없음
    marker: dict[str, str]  # 답 이름 -> 고유 표지(본문)
    owner: dict[str, tuple[Any, str | None]]  # 답 이름 -> (user, guest_token)


LEAK_GUEST = "guest-leak-device"
LEAK_BOB_DEVICE = "guest-leak-bob-device"


@pytest.fixture
async def leak_world(make: Factory) -> LeakWorld:
    alice = await make.user(phone_hash="1" * 64)
    bob = await make.user(phone_hash="2" * 64)
    carol = await make.user(phone_hash="3" * 64)
    dave = await make.user(phone_hash="4" * 64)
    season = await make.season(alice, reveal_at=REVEAL)
    other_season = await make.season(dave, reveal_at=REVEAL)
    q1 = await make.question(season, position=1)
    q2 = await make.question(season, position=2)
    oq = await make.question(other_season, position=1)

    owner: dict[str, tuple[Any, str | None]] = {
        "alice": (alice, None),
        "guest": (None, LEAK_GUEST),
        "guest_2": (None, LEAK_GUEST),
        "bob": (bob, LEAK_BOB_DEVICE),
        "dave": (dave, None),
        "stranger": (None, "guest-leak-stranger"),
    }
    marker = {name: f"LEAKMARK-{name}-{uuid.uuid4().hex}" for name in owner}
    questions = {"alice": q2, "guest": q1, "guest_2": q2, "bob": q1, "dave": q1, "stranger": q2}
    for i, (name, (user, token)) in enumerate(owner.items()):
        await make.answer(
            questions[name],
            nickname=name[:20],
            user=user,
            guest_token=token,
            body=marker[name],
            created_at=T0 + timedelta(minutes=i),
        )
    # 다른 시즌에 있는 남의 답. 이것도 새면 안 된다.
    owner["other_season"] = (dave, None)
    marker["other_season"] = f"LEAKMARK-other-season-{uuid.uuid4().hex}"
    await make.answer(oq, nickname="데이브", user=dave, body=marker["other_season"])
    return LeakWorld(season=season, alice=alice, bob=bob, carol=carol, marker=marker, owner=owner)


def _leak_viewer(w: LeakWorld, kind: str) -> Any:
    return {
        "user_id_only": Viewer(user_id=w.alice.id),
        "guest_token_only": Viewer(guest_token=LEAK_GUEST),
        "user_id_and_guest_token": Viewer(user_id=w.alice.id, guest_token=LEAK_GUEST),
        "dual_answer_by_user_id": Viewer(user_id=w.bob.id),
        "dual_answer_by_guest_token": Viewer(guest_token=LEAK_BOB_DEVICE),
        "anonymous": Viewer(),
        "user_without_answers": Viewer(user_id=w.carol.id),
        "guest_without_answers": Viewer(guest_token="guest-leak-nobody"),
    }[kind]


def _mine(w: LeakWorld, viewer: Any) -> set[str]:
    mine: set[str] = set()
    for name, (user, token) in w.owner.items():
        if name == "other_season":
            continue
        if viewer.user_id is not None and user is not None and user.id == viewer.user_id:
            mine.add(name)
        if viewer.guest_token is not None and token == viewer.guest_token:
            mine.add(name)
    return mine


@pytest.mark.parametrize(
    "kind",
    [
        "user_id_only",
        "guest_token_only",
        "user_id_and_guest_token",
        "dual_answer_by_user_id",
        "dual_answer_by_guest_token",
        "anonymous",
        "user_without_answers",
        "guest_without_answers",
    ],
)
@pytest.mark.parametrize("now", [BEFORE, REVEAL - ONE_US], ids=["before", "1us_before"])
async def test_rerun_of_every_select_before_reveal_returns_no_others_answer_body(
    db: Any, engine: Any, leak_world: LeakWorld, kind: str, now: datetime
) -> None:
    w = leak_world
    viewer = _leak_viewer(w, kind)
    mine = _mine(w, viewer)
    others = set(w.marker) - mine
    assert others, "테스트 데이터 오류: 남의 답이 있어야 한다"

    async with db() as s:
        with capture_sql_with_params(engine) as captured:
            views = await list_answers(s, w.season.id, viewer, now)

    # 반환값 자체도 계약대로인지 (대조)
    assert len(views) == 6
    visible = {v.body for v in views if v.body is not None}
    assert visible == {w.marker[n] for n in mine}

    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "list_answers가 SELECT를 실행하지 않았다"

    rows = await rerun_selects(engine, captured)
    leaked = markers_in_rows(rows, {w.marker[n] for n in others})
    assert leaked == set(), (
        f"공개 전 {kind} viewer 조회의 SELECT 결과 행에 남의 답 본문이 실려 옴: "
        f"{sorted(n for n in others if w.marker[n] in leaked)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )

    # 대조군: 내 답 본문은 다시 실행한 결과 행에 나타나야 한다(판정 방법이 실제로 동작함).
    assert markers_in_rows(rows, {w.marker[n] for n in mine}) == {w.marker[n] for n in mine}


async def test_rerun_of_selects_after_reveal_does_return_bodies(
    db: Any, engine: Any, leak_world: LeakWorld
) -> None:
    # 판정 방법의 대조군: 공개 후에는 같은 방법으로 남의 답 본문이 결과 행에서 보여야 한다.
    w = leak_world
    async with db() as s:
        with capture_sql_with_params(engine) as captured:
            views = await list_answers(s, w.season.id, Viewer(), AFTER)
    assert len(views) == 6
    rows = await rerun_selects(engine, captured)
    in_season = {m for n, m in w.marker.items() if n != "other_season"}
    assert markers_in_rows(rows, in_season) == in_season


async def test_rerun_detector_catches_a_leaky_parameterised_select(
    db: Any, engine: Any, leak_world: LeakWorld
) -> None:
    # 판정 도구 자체의 대조군: 파라미터가 있는 SELECT로 본문을 읽으면 다시 실행한 결과에서 잡힌다.
    w = leak_world
    async with db() as s:
        with capture_sql_with_params(engine) as captured:
            await s.execute(
                select(Answer.id, Answer.body)
                .join(Question, Question.id == Answer.question_id)
                .where(Question.season_id == w.season.id, Answer.created_at >= T0)
            )
    assert any(c.parameters for c in captured if is_select(c.statement))
    rows = await rerun_selects(engine, captured)
    assert w.marker["bob"] in markers_in_rows(rows, {w.marker["bob"]})
    assert w.marker["other_season"] not in markers_in_rows(rows, {w.marker["other_season"]})


# ---------------------------------------------------------------- differential re-run
#
# 계약: "본문에서 파생된 값(길이, 해시, 일부분)도 내려주지 않는다."
# 표지 문자열을 찾는 방식은 md5(body), char_length(body), left(body, 3) 같은 파생 값을 못 잡는다.
# 그래서 차분으로 판정한다: 공개 전 조회의 SELECT를 다시 실행한 결과(R1)를 얻고,
# **남의 답 본문만** 길이·내용이 모두 다른 값으로 바꿔 커밋한 뒤
# 같은 SELECT를 다시 실행한 결과(R2)가 R1과 같아야 한다.
# 결과가 남의 본문에 조금이라도 의존하면 R1 != R2 가 된다.

DIFF_VIEWER_KINDS = [
    "user_id_only",
    "guest_token_only",
    "user_id_and_guest_token",
    "dual_answer_by_user_id",
    "dual_answer_by_guest_token",
    "anonymous",
    "user_without_answers",
    "guest_without_answers",
    "empty_guest_token",
    "user_id_with_empty_guest_token",
]


def _diff_viewer(w: LeakWorld, kind: str) -> Any:
    if kind == "empty_guest_token":
        return Viewer(guest_token="")
    if kind == "user_id_with_empty_guest_token":
        return Viewer(user_id=w.alice.id, guest_token="")
    return _leak_viewer(w, kind)


def _replacement_body(old: str) -> str:
    # 첫 글자, 끝 글자, 길이, 해시가 모두 old와 다르다. 본문 CHECK(1~2000자) 안에 든다.
    target = len(old) + 1 if len(old) < 2000 else len(old) - 1
    base = (f"~바뀐본문-{uuid.uuid4().hex}-" + "q" * target)[: target - 1]
    new = base + "!"
    assert new[0] != old[0] and new[-1] != old[-1] and len(new) != len(old)
    assert new[:3] != old[:3] and new[-3:] != old[-3:]
    assert 1 <= len(new) <= 2000
    return new


async def replace_bodies(engine: Any, w: LeakWorld, names: set[str]) -> None:
    """이름으로 고른 답의 본문을 별도 연결에서 바꾸고 커밋한다. w.marker도 새 값으로 갱신."""
    from sqlalchemy import update

    async with engine.begin() as conn:
        for name in sorted(names):
            old = w.marker[name]
            new = _replacement_body(old)
            result = await conn.execute(update(Answer).where(Answer.body == old).values(body=new))
            assert result.rowcount == 1, f"테스트 데이터 오류: {name} 답을 찾지 못함"
            w.marker[name] = new


def _freeze(value: Any) -> Any:
    if isinstance(value, dict):
        return tuple(sorted((repr(k), _freeze(v)) for k, v in value.items()))
    if isinstance(value, list | tuple | set | frozenset):
        return tuple(_freeze(v) for v in value)
    if isinstance(value, bytearray | memoryview):
        return bytes(value)
    if hasattr(value, "values") and callable(value.values):  # asyncpg Record (복합 타입)
        return tuple(_freeze(v) for v in value.values())
    return value


async def rerun_selects_per_statement(engine: Any, captured: list[Captured]) -> list[list[str]]:
    """잡은 SELECT를 별도 연결에서 다시 실행한다. 문장마다 결과 행을 정렬된 목록으로 돌려준다.

    UPDATE 뒤에는 행의 물리적 순서가 바뀔 수 있으므로(ORDER BY 없는 SELECT),
    행 순서는 비교에서 뺀다.
    """
    per_statement: list[list[str]] = []
    async with engine.connect() as conn:
        raw = await conn.get_raw_connection()
        driver = raw.driver_connection
        for c in captured:
            if not is_select(c.statement):
                continue
            for params in _param_sets(c):
                records = await driver.fetch(c.statement, *params)
                per_statement.append(sorted(repr(_freeze(list(r.values()))) for r in records))
        await conn.rollback()
    return per_statement


async def capture_list_answers(
    db: Any, engine: Any, season_id: uuid.UUID, viewer: Any, now: datetime
) -> tuple[list[Any], list[Captured]]:
    async with db() as s:
        with capture_sql_with_params(engine) as captured:
            views = list(await list_answers(s, season_id, viewer, now))
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "list_answers가 SELECT를 실행하지 않았다"
    return views, selects


def test_replacement_body_differs_in_length_prefix_suffix_and_content() -> None:
    for old in ("a", "LEAKMARK-x-" + "0" * 32, "가" * 2000):
        new = _replacement_body(old)
        assert new != old
        assert len(new) != len(old)


@pytest.mark.parametrize("kind", DIFF_VIEWER_KINDS)
@pytest.mark.parametrize("now", [BEFORE, REVEAL - ONE_US], ids=["before", "1us_before"])
async def test_rerun_before_reveal_does_not_depend_on_others_answer_bodies(
    db: Any, engine: Any, leak_world: LeakWorld, kind: str, now: datetime
) -> None:
    w = leak_world
    viewer = _diff_viewer(w, kind)
    others = set(w.marker) - _mine(w, viewer)
    assert others

    _, selects = await capture_list_answers(db, engine, w.season.id, viewer, now)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, w, others)
    r2 = await rerun_selects_per_statement(engine, selects)

    assert r1 == r2, (
        f"공개 전 {kind} viewer 조회의 SELECT 결과가 남의 답 본문에 따라 달라짐 "
        f"(본문 또는 길이·해시·일부분 같은 파생 값이 실려 옴)\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


@pytest.mark.parametrize(
    "kind",
    [
        "user_id_only",
        "guest_token_only",
        "user_id_and_guest_token",
        "dual_answer_by_user_id",
        "dual_answer_by_guest_token",
        "user_id_with_empty_guest_token",
    ],
)
async def test_rerun_before_reveal_does_depend_on_my_own_answer_bodies(
    db: Any, engine: Any, leak_world: LeakWorld, kind: str
) -> None:
    # 대조군: 내 답 본문을 바꾸면 결과가 달라져야 한다(차분 판정이 실제로 동작함).
    w = leak_world
    viewer = _diff_viewer(w, kind)
    mine = _mine(w, viewer)
    assert mine

    _, selects = await capture_list_answers(db, engine, w.season.id, viewer, BEFORE)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, w, mine)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2

    views, _ = await capture_list_answers(db, engine, w.season.id, viewer, BEFORE)
    assert {v.body for v in views if v.body is not None} == {w.marker[n] for n in mine}


@pytest.mark.parametrize("kind", ["anonymous", "user_without_answers", "empty_guest_token"])
async def test_rerun_after_reveal_does_depend_on_others_answer_bodies(
    db: Any, engine: Any, leak_world: LeakWorld, kind: str
) -> None:
    # 대조군: 공개 후에는 같은 절차에서 남의 본문을 바꾸면 결과가 달라져야 한다.
    w = leak_world
    viewer = _diff_viewer(w, kind)
    others = set(w.marker) - _mine(w, viewer)

    _, selects = await capture_list_answers(db, engine, w.season.id, viewer, AFTER)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, w, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2


# ---------------------------------------------------------------- empty guest_token viewer


@pytest.mark.parametrize("now", [BEFORE, REVEAL - ONE_US], ids=["before", "1us_before"])
async def test_empty_guest_token_viewer_owns_nothing_and_sees_no_body_before_reveal(
    db: Any, world: World, now: datetime
) -> None:
    views = await listed(db, world, Viewer(guest_token=""), now)
    assert [v.id for v in views] == world.season_answer_ids_in_order
    for v in views:
        assert v.is_mine is False
        assert v.body is None


async def test_empty_guest_token_viewer_owns_nothing_after_reveal(db: Any, world: World) -> None:
    views = await listed(db, world, Viewer(guest_token=""), AFTER)
    assert all(v.is_mine is False for v in views)
    assert all(v.body == world.bodies[v.id] for v in views)


@pytest.mark.parametrize("now", [BEFORE, REVEAL - ONE_US], ids=["before", "1us_before"])
async def test_user_viewer_with_empty_guest_token_owns_only_own_user_answers(
    db: Any, world: World, now: datetime
) -> None:
    views = by_id(await listed(db, world, Viewer(user_id=world.alice.id, guest_token=""), now))
    assert views[world.a_alice.id].is_mine is True
    assert views[world.a_alice.id].body == world.bodies[world.a_alice.id]
    # 게스트 답(user_id 없음)과 남의 guest_token이 있는 답은 빈 토큰과 맞지 않는다.
    for other in (world.a_guest, world.a_guest_2, world.a_bob):
        assert views[other.id].is_mine is False
        assert views[other.id].body is None


@pytest.mark.parametrize(
    "kind",
    ["anonymous", "user_without_answers", "guest_without_answers", "empty_guest_token"],
)
async def test_body_column_is_not_selected_for_viewer_without_own_answers_before_reveal(
    db: Any, engine: Any, leak_world: LeakWorld, kind: str
) -> None:
    w = leak_world
    viewer = _diff_viewer(w, kind)
    assert _mine(w, viewer) == set()
    _, selects = await capture_list_answers(db, engine, w.season.id, viewer, BEFORE)
    leaking = [c.statement for c in selects if selects_body_column_directly(c.statement)]
    assert leaking == [], f"공개 전 {kind} viewer 조회에서 answers.body를 SELECT 함: {leaking}"


# ---------------------------------------------------------------- naive: utcoffset() is None


class _OffsetlessTZ(tzinfo):
    """tzinfo는 붙어 있지만 utcoffset()이 None이다. 파이썬 정의상 이런 datetime은 naive다."""

    def utcoffset(self, dt: datetime | None) -> timedelta | None:
        return None

    def dst(self, dt: datetime | None) -> timedelta | None:
        return None

    def tzname(self, dt: datetime | None) -> str | None:
        return "OFFSETLESS"


@pytest.mark.parametrize(
    "now",
    [
        datetime(2026, 12, 1, 0, 0, tzinfo=_OffsetlessTZ()),
        datetime(2026, 12, 25, 0, 0, tzinfo=_OffsetlessTZ()),
        datetime(2027, 1, 1, 0, 0, tzinfo=_OffsetlessTZ()),
    ],
    ids=["before", "at", "after"],
)
async def test_list_answers_rejects_now_whose_tzinfo_has_no_utcoffset(
    db: Any, world: World, now: datetime
) -> None:
    assert now.tzinfo is not None
    assert now.utcoffset() is None
    async with db() as s:
        with pytest.raises(ValueError):
            await list_answers(s, world.season.id, Viewer(), now)
