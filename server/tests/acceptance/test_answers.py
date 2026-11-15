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
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import event

# isort: split
from app.db.models import Answer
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
