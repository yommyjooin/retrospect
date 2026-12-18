"""azits 기능 구현 세부 (#501): 볼 수 있는 계정 SQL 조건이 규칙과 같은 것, 기념품 셈의 순서와
`sole_answer_id`, 남의 아지트 셈이 곧 올 기념품을 읽지 않는 것, O가 없어도 문장 글이 같은 것.

계약 동작(검사 순서, 404 구별 불가, 응답 모양, 새지 않는 것)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.models import Answer, Question, Season, User
from app.features.answers import can_view_season_clause, rules
from app.features.azits import api, list_keepsakes
from app.features.azits import service as azits
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
NOW = datetime(2026, 12, 17, 3, 0, tzinfo=UTC)
DAY = timedelta(days=1)


async def _user(sm: SM, nickname: str) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(nickname=nickname, nickname_key=nickname, **icon_values())
        s.add(user)
        await s.flush()
        return user.id


async def _season(
    sm: SM,
    reveal_at: datetime,
    *,
    owner: uuid.UUID | None = None,
    object_type: str = "tree",
    states: tuple[str, ...] = ("visible",),
    **fields: Any,
) -> tuple[uuid.UUID, list[uuid.UUID]]:
    async with sm.begin() as s:
        season = Season(
            owner_user_id=owner,
            title="t",
            reveal_at=reveal_at,
            object_type=object_type,
            invite_code=uuid.uuid4().hex[:8].upper().translate(str.maketrans("0IOUL1", "ABCDEF")),
            **fields,
        )
        s.add(season)
        await s.flush()
        questions = [
            Question(season_id=season.id, text=f"q{i}", position=i + 1, state=state)
            for i, state in enumerate(states)
        ]
        s.add_all(questions)
        await s.flush()
        return season.id, [q.id for q in questions]


async def _answer(
    sm: SM, question_id: uuid.UUID, user_id: uuid.UUID, *, private: bool = False
) -> uuid.UUID:
    async with sm.begin() as s:
        answer = Answer(
            question_id=question_id,
            author_nickname="n",
            user_id=user_id,
            body="본문",
            is_private=private,
        )
        s.add(answer)
        await s.flush()
        return answer.id


# ---------------------------------------------------------------- 볼 수 있는 계정 식 = 규칙

# 계정 모양: (시즌 주인인가, 질문 둘에 단 답: 질문 1은 보이는 질문, 질문 2는 보관한 질문)
SHAPES = {
    "owner-no-answer": (True, ()),
    "owner-and-visible": (True, ("visible",)),
    "visible": (False, ("visible",)),
    "private-only": (False, ("private",)),
    "archived-only": (False, ("archived",)),
    "stranger": (False, ()),
}


@pytest.mark.parametrize("has_owner", [True, False], ids=["owned", "ownerless"])
async def test_can_view_season_clause_matches_the_rules(sm: SM, has_owner: bool) -> None:
    owner = await _user(sm, "owner")
    season_id, (q1, q2) = await _season(
        sm, NOW, owner=owner if has_owner else None, states=("visible", "archived")
    )
    people: dict[str, uuid.UUID] = {}
    kinds: dict[uuid.UUID, list[str]] = {}
    for name, (is_owner, answers) in SHAPES.items():
        uid = owner if is_owner else await _user(sm, name)
        people[name] = uid
        kinds.setdefault(uid, []).extend(answers)
        for kind in answers:
            if kind == "visible":
                await _answer(sm, q1, uid)
            elif kind == "private":
                await _answer(sm, q1, uid, private=True)
            else:
                await _answer(sm, q2, uid)
    # 같은 계정(시즌 주인)이 둘 이상의 모양에 들 수 있어 답을 다 넣은 뒤에 기대값을 계산한다.
    expected = {
        uid: rules.can_view_season(
            is_owner=has_owner and uid == owner,
            is_participant=rules.is_participant(has_visible_answer="visible" in got),
        )
        for uid, got in kinds.items()
    }
    async with sm() as s:
        for name, uid in people.items():
            # 열 식(바깥 문장의 시즌 열)과 값(시즌 id, 주인 id 또는 None)을 모두 본다.
            as_columns = await s.scalar(
                select(
                    can_view_season_clause(
                        season_id=Season.id, owner_user_id=Season.owner_user_id, user_id=uid
                    )
                ).where(Season.id == season_id)
            )
            as_values = await s.scalar(
                select(
                    can_view_season_clause(
                        season_id=season_id, owner_user_id=owner if has_owner else None, user_id=uid
                    )
                )
            )
            assert as_columns is as_values is expected[uid], name


# ---------------------------------------------------------------- 기념품 셈


async def test_keepsakes_are_ordered_upcoming_first_then_received_by_year(sm: SM) -> None:
    u = await _user(sm, "u")
    reveals = [
        ("tree", datetime(2024, 12, 20, tzinfo=UTC)),
        ("wreath", datetime(2025, 12, 20, tzinfo=UTC)),
        ("tree", datetime(2025, 12, 21, tzinfo=UTC)),
        ("tree", NOW + 30 * DAY),
        ("star", NOW + 3 * DAY),
        ("star", NOW + 2 * DAY),  # 같은 (object_type, 해)의 더 이른 공개일이 이긴다
    ]
    for object_type, at in reveals:
        _, (q,) = await _season(sm, at, object_type=object_type)
        await _answer(sm, q, u)
    async with sm() as s:
        got = await list_keepsakes(s, u, now=NOW, include_upcoming=True)
    assert [(k.state, k.object_type, k.year) for k in got] == [
        ("upcoming", "star", 2026),
        ("upcoming", "tree", 2027),
        ("received", "tree", 2025),
        ("received", "wreath", 2025),
        ("received", "tree", 2024),
    ]
    assert got[0].reveal_at == NOW + 2 * DAY
    assert all(k.reveal_at is None for k in got if k.state == "received")
    assert all(k.sole_answer_id is None for k in got if k.state == "upcoming")


async def test_a_received_keepsake_hides_the_upcoming_one_of_the_same_object_and_year(
    sm: SM,
) -> None:
    u = await _user(sm, "u")
    for at in (NOW - DAY, NOW + DAY):
        _, (q,) = await _season(sm, at)
        await _answer(sm, q, u)
    async with sm() as s:
        got = await list_keepsakes(s, u, now=NOW, include_upcoming=True)
    assert [(k.state, k.year) for k in got] == [("received", 2026)]


async def test_sole_answer_id_is_the_answer_only_when_exactly_one_answer_backs_the_keepsake(
    sm: SM,
) -> None:
    u = await _user(sm, "u")
    _, (q1,) = await _season(sm, datetime(2025, 5, 1, tzinfo=UTC))
    only = await _answer(sm, q1, u)
    _, (q2,) = await _season(sm, datetime(2024, 5, 1, tzinfo=UTC))
    _, (q3,) = await _season(sm, datetime(2024, 6, 1, tzinfo=UTC))
    await _answer(sm, q2, u)
    await _answer(sm, q3, u)
    # 나만 보는 답과 공개 전 시즌의 답은 근거 답이 아니다.
    _, (q4, q5) = await _season(sm, datetime(2023, 5, 1, tzinfo=UTC), states=("visible", "visible"))
    kept = await _answer(sm, q4, u)
    await _answer(sm, q5, u, private=True)
    _, (q6,) = await _season(sm, datetime(2023, 12, 1, tzinfo=UTC), states=("archived",))
    await _answer(sm, q6, u)
    _, (q7,) = await _season(sm, NOW + DAY)
    await _answer(sm, q7, u)
    async with sm() as s:
        got = {k.year: k for k in await list_keepsakes(s, u, now=NOW, include_upcoming=True)}
    assert got[2025].sole_answer_id == only
    assert got[2024].sole_answer_id is None
    assert got[2023].sole_answer_id == kept
    assert got[2026].state == "upcoming"


async def test_the_year_is_counted_in_seoul_time(sm: SM) -> None:
    u = await _user(sm, "u")
    for at in (
        datetime(2025, 12, 31, 15, 0, tzinfo=UTC),  # 서울 2026-01-01 00:00
        datetime(2024, 12, 31, 14, 59, 59, 999999, tzinfo=UTC),  # 서울 2024-12-31 23:59:59
    ):
        _, (q,) = await _season(sm, at)
        await _answer(sm, q, u)
    async with sm() as s:
        got = await list_keepsakes(s, u, now=NOW, include_upcoming=False)
    assert [k.year for k in got] == [2026, 2024]


async def test_the_other_persons_count_leaves_unrevealed_seasons_out_of_the_statement(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    u = await _user(sm, "u")
    _, (q,) = await _season(sm, NOW + DAY)
    await _answer(sm, q, u)
    _, (q,) = await _season(sm, NOW - DAY)
    await _answer(sm, q, u)
    seen: list[str] = []

    @event.listens_for(unit_engine.sync_engine, "before_cursor_execute")
    def capture(conn: Any, cursor: Any, statement: str, *rest: Any) -> None:
        seen.append(statement)

    try:
        async with sm() as s:
            got = await list_keepsakes(s, u, now=NOW, include_upcoming=False)
    finally:
        event.remove(unit_engine.sync_engine, "before_cursor_execute", capture)
    assert [(k.state, k.year) for k in got] == [("received", 2026)]
    (statement,) = seen
    # 공개 조건은 WHERE에 있고, 곧 올 기념품의 열은 SELECT에 없다.
    select_list = statement.split("FROM", 1)[0]
    assert "reveal_at" not in select_list
    assert "min(" not in statement
    assert "array_agg" not in statement


async def test_the_statements_of_a_missing_owner_read_the_same_text(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    viewer = await _user(sm, "viewer")
    owner = await _user(sm, "owner")
    seen: list[list[str]] = []

    def capture(conn: Any, cursor: Any, statement: str, *rest: Any) -> None:
        seen[-1].append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", capture)
    try:
        for owner_id in (owner, None):
            seen.append([])
            async with sm() as s:
                await azits._joint_page(s, owner_id, viewer, NOW, limit=5, after=None)
                await list_keepsakes(s, owner_id, now=NOW, include_upcoming=False)
    finally:
        event.remove(unit_engine.sync_engine, "before_cursor_execute", capture)
    assert len(seen[0]) == 2
    assert seen[0] == seen[1]


async def test_the_owner_lookup_statement_does_not_select_the_phone_columns(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    viewer = await _user(sm, "viewer")
    await _user(sm, "someone")
    seen: list[str] = []

    def capture(conn: Any, cursor: Any, statement: str, *rest: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", capture)
    try:
        async with sm() as s:
            await azits._find_owner(s, "someone", viewer, NOW)
    finally:
        event.remove(unit_engine.sync_engine, "before_cursor_execute", capture)
    (statement,) = seen
    head = statement.split("FROM users", 1)[0]
    assert "phone" not in head
    assert "kakao" not in head
    assert not statement.startswith("SELECT *")


def test_the_item_shapes_have_exactly_the_contract_keys() -> None:
    received = azits._Keepsake("tree", 2026, "received", None, uuid.uuid4())
    upcoming = azits._Keepsake("tree", 2027, "upcoming", NOW, None)
    assert set(api._keepsake_item(received, mine=False)) == {
        "object_type",
        "year",
        "state",
        "reveal_at",
    }
    mine = api._keepsake_item(upcoming, mine=True)
    assert set(mine) == {"object_type", "year", "state", "reveal_at", "sole_answer_id"}
    assert mine["reveal_at"] == "2026-12-17T03:00:00+00:00"
    assert mine["sole_answer_id"] is None


def test_the_season_item_shows_the_invite_code_in_display_form() -> None:
    season = azits._JointSeason(uuid.uuid4(), "제목", NOW, "ABCD2345")
    assert api._season_item(season) == {
        "title": "제목",
        "reveal_at": "2026-12-17T03:00:00+00:00",
        "invite_code": "ABCD-2345",
    }


# ---------------------------------------------------------------- 말풍선 (#552)


async def _nickname_less(sm: SM) -> uuid.UUID:
    async with sm.begin() as s:
        user = User()
        s.add(user)
        await s.flush()
        return user.id


async def _bubbles_of(sm: SM, user_id: uuid.UUID) -> list[str]:
    async with sm() as s:
        return list(await s.scalar(select(User.azit_bubbles).where(User.id == user_id)) or [])


async def _replace(
    sm: SM, user_id: uuid.UUID, bubbles: list[str] | None
) -> list[str] | azits._Refused:
    try:
        async with sm.begin() as s:
            return await azits.replace_bubbles(s, user_id, bubbles)
    except azits._Refused as refused:
        return refused


async def test_replace_bubbles_stores_the_cleaned_list_in_order(sm: SM) -> None:
    u = await _user(sm, "u")
    assert await _replace(sm, u, ["  b  ", "\uff21\uff22", "b"]) == ["b", "AB", "b"]
    assert await _bubbles_of(sm, u) == ["b", "AB", "b"]
    assert await _replace(sm, u, []) == []
    assert await _bubbles_of(sm, u) == []


async def test_replace_bubbles_refuses_in_contract_order_and_keeps_the_list(sm: SM) -> None:
    u = await _user(sm, "u")
    await _replace(sm, u, ["keep"])
    cases: list[tuple[list[str] | None, str]] = [
        (None, "invalid_body"),
        (["Zq1", "Zq2", "Zq3", "Zq4"], "invalid_body"),
        (["Zq5", "시발"], "invalid_bubble"),
        (["a" * 21], "invalid_bubble"),
    ]
    for bubbles, code in cases:
        refused = await _replace(sm, u, bubbles)
        assert isinstance(refused, azits._Refused)
        assert refused.code == code
        # 오류 값(코드·예외 문자열)에 보낸 글이 없다.
        for text_ in bubbles or []:
            assert text_ not in refused.code
            assert text_ not in str(refused)
    assert await _bubbles_of(sm, u) == ["keep"]
    # 닉네임이 없으면 본문과 상관없이 409가 먼저, 계정이 없으면 unauthorized.
    nobody = await _nickname_less(sm)
    for bubbles in (None, ["시발"], ["ok"], ["a"] * 4):
        refused = await _replace(sm, nobody, bubbles)
        assert isinstance(refused, azits._Refused)
        assert refused.code == "nickname_required"
    refused = await _replace(sm, uuid.uuid4(), ["ok"])
    assert isinstance(refused, azits._Refused)
    assert refused.code == "unauthorized"
    assert str(refused) == "unauthorized"


async def test_replace_bubbles_success_is_one_statement_and_refusal_reads_the_nickname_once(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    u = await _user(sm, "u")
    seen: list[str] = []

    def capture(conn: Any, cursor: Any, statement: str, *rest: Any) -> None:
        seen.append(statement.split(" ", 1)[0])

    event.listen(unit_engine.sync_engine, "before_cursor_execute", capture)
    try:
        await _replace(sm, u, ["a"])
        ok = list(seen)
        seen.clear()
        await _replace(sm, u, ["시발"])
    finally:
        event.remove(unit_engine.sync_engine, "before_cursor_execute", capture)
    assert ok == ["UPDATE"]
    assert seen == ["SELECT"]


async def test_the_database_refuses_a_malformed_bubble_list(sm: SM) -> None:
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    u = await _user(sm, "u")
    bad = [
        "ARRAY['a','b','c','d']",
        "ARRAY['']",
        f"ARRAY['{'x' * 21}']",
        "ARRAY['a', NULL]",
        "ARRAY[NULL]::text[]",
        "ARRAY[ARRAY['a'],ARRAY['b']]",
        "'[0:0]={a}'::text[]",
        "NULL",
    ]
    for value in bad:
        with pytest.raises(IntegrityError):
            async with sm.begin() as s:
                await s.execute(
                    text(f"UPDATE users SET azit_bubbles = {value} WHERE id = :i"),  # noqa: S608
                    {"i": u},
                )
    async with sm.begin() as s:
        await s.execute(
            text("UPDATE users SET azit_bubbles = ARRAY['a','b','c'] WHERE id = :i"), {"i": u}
        )
    assert await _bubbles_of(sm, u) == ["a", "b", "c"]


async def test_a_missing_owner_runs_the_bubble_statement_with_the_same_text_and_no_rows(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    viewer = await _user(sm, "viewer")
    owner = await _user(sm, "owner")
    await _replace(sm, owner, ["secret-marker"])
    seen: list[list[str]] = []

    def capture(conn: Any, cursor: Any, statement: str, *rest: Any) -> None:
        seen[-1].append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", capture)
    try:
        for key in ("owner", "nobody"):  # 함께한 시즌이 없어 둘 다 방문 불가
            seen.append([])
            async with sm() as s:
                assert await azits.visit_azit(s, key, viewer, NOW, limit=5, after=None) is None
    finally:
        event.remove(unit_engine.sync_engine, "before_cursor_execute", capture)
    assert len(seen[0]) == 4
    assert seen[0][-1] == seen[1][-1]
    assert "azit_bubbles" in seen[0][-1]
    assert not any("azit_bubbles" in st for st in seen[0][:-1])
