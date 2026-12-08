"""판정 규칙(`app.features.answers.rules`)을 SQL로 옮긴 곳이 규칙과 같은지 DB로 묶는다(#76 3덩어리).

- 시즌 요약 `_viewer_facts`의 볼 수 있는 계정 식(`_can_view_sql`) = `rules.can_view_season`.
- 답 목록 범위 WHERE(`_scope_where`)에 드는 답 = `rules.can_read_answer`가 참인 답.
- PATCH 본문 검사(`_patch_fields`)의 표, `update_answer`가 준 키만 바꾸는 것.
- 연출 본 기록: 확인 문장이 시즌 행을 `FOR KEY SHARE OF seasons`로 읽는 것, 그사이 지워진 시즌은
  `not_found`(FK 위반 503이 아님), 요약의 `reveal_seen`.

계약 동작(검사 순서, 경계, 동시성, 응답 모양, 새지 않는 것)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import itertools
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import Boolean, delete, event, literal, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.models import Answer, Question, RevealSeen, Season, User
from app.features.answers import rules
from app.features.answers import service as answering
from app.features.answers.api import _patch_fields
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
US = timedelta(microseconds=1)
BOOLS = (False, True)


async def _user(sm: SM, nickname: str) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(nickname=nickname, nickname_key=nickname, **icon_values())
        s.add(user)
        await s.flush()
        return user.id


async def _season(sm: SM, owner: uuid.UUID | None) -> tuple[Season, uuid.UUID, uuid.UUID]:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        q1 = Question(season_id=season.id, text="q1", position=1)
        q2 = Question(season_id=season.id, text="q2", position=2)
        s.add_all([q1, q2])
        await s.flush()
        return season, q1.id, q2.id


# ---------------------------------------------------------------- 요약: 볼 수 있는 계정 식


@pytest.mark.parametrize(("is_owner", "is_participant"), list(itertools.product(BOOLS, BOOLS)))
async def test_the_summary_viewable_sql_is_can_view_season(
    sm: SM, is_owner: bool, is_participant: bool
) -> None:
    expr = answering._can_view_sql(is_owner, literal(is_participant, Boolean))
    async with sm() as s:
        got = await s.scalar(select(expr))
    assert got is rules.can_view_season(is_owner=is_owner, is_participant=is_participant)


@pytest.mark.parametrize("who", ["owner", "private-only", "shared", "stranger", "deleted-all"])
async def test_summary_gives_people_exactly_when_can_view_season(sm: SM, who: str) -> None:
    owner = await _user(sm, "owner")
    viewer = owner if who == "owner" else await _user(sm, "viewer")
    season, q1, _ = await _season(sm, owner)
    if who in ("private-only", "shared", "deleted-all"):
        async with sm.begin() as s:
            s.add(
                Answer(
                    question_id=q1,
                    author_nickname="viewer",
                    user_id=viewer,
                    body="b",
                    is_private=who == "private-only",
                )
            )
    if who == "deleted-all":
        async with sm.begin() as s:
            await s.execute(delete(Answer).where(Answer.user_id == viewer))
    async with sm() as s:
        result = await answering.read_summary(s, season, viewer, T0)
    expected = rules.can_view_season(is_owner=result.is_owner, is_participant=result.participant)
    assert (result.summary is not None) is expected
    assert result.participant is (who in ("private-only", "shared"))


# ---------------------------------------------------------------- 답 목록 범위 = can_read_answer


@pytest.mark.parametrize(("can_view", "revealed"), list(itertools.product(BOOLS, BOOLS)))
async def test_the_list_where_selects_exactly_the_readable_answers(
    sm: SM, can_view: bool, revealed: bool
) -> None:
    me = await _user(sm, "me")
    other = await _user(sm, "other")
    _, q1, q2 = await _season(sm, None)
    rows: dict[uuid.UUID, tuple[bool, bool]] = {}  # 답 id → (내 답인지, 나만 보는 답인지)
    async with sm.begin() as s:
        for user_id, name in ((me, "me"), (other, "other")):
            for q, private in ((q1, False), (q2, True)):
                a = Answer(
                    question_id=q,
                    author_nickname=name,
                    user_id=user_id,
                    body="b",
                    is_private=private,
                )
                s.add(a)
                await s.flush()
                rows[a.id] = (user_id == me, private)
    scope = rules.answer_list_scope(can_view=can_view, revealed=revealed)
    where = answering._scope_where(scope, me)
    if where is None:
        # 범위 "none": 볼 수 있는 계정이 아니다. 계약상 그 계정의 답은 없으므로 남의 답만 본다.
        assert not can_view
        selected: set[uuid.UUID] = set()
        candidates = {i for i, (mine, _) in rows.items() if not mine}
    else:
        async with sm() as s:
            selected = set((await s.execute(select(Answer.id).where(where))).scalars())
        candidates = set(rows)
    readable = {
        i
        for i in candidates
        if rules.can_read_answer(
            is_mine=rows[i][0], is_private=rows[i][1], can_view=can_view, revealed=revealed
        )
    }
    assert selected & candidates == readable


# ---------------------------------------------------------------- PATCH 본문


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        (None, answering.Refused("invalid_body")),
        ({}, answering.Refused("invalid_body")),
        ({"Body": "x"}, answering.Refused("invalid_body")),
        ({"is_private": 1}, answering.Refused("invalid_body")),
        ({"is_private": 0}, answering.Refused("invalid_body")),
        ({"is_private": "true"}, answering.Refused("invalid_body")),
        ({"is_private": None}, answering.Refused("invalid_body")),
        ({"is_private": 1, "body": ""}, answering.Refused("invalid_body")),
        ({"body": ""}, answering.Refused("invalid_answer_body")),
        ({"body": None}, answering.Refused("invalid_answer_body")),
        ({"body": "", "is_private": True}, answering.Refused("invalid_answer_body")),
        ({"body": "  새 글 "}, ("새 글", None)),
        ({"is_private": True}, (None, True)),
        ({"is_private": False}, (None, False)),
        ({"body": "글", "is_private": False, "id": "x"}, ("글", False)),
    ],
)
def test_patch_fields(body: dict[str, Any] | None, expected: object) -> None:
    assert _patch_fields(body) == expected


async def _my_answer(sm: SM) -> tuple[uuid.UUID, uuid.UUID]:
    me = await _user(sm, "me")
    _, q1, _ = await _season(sm, me)
    async with sm.begin() as s:
        a = Answer(question_id=q1, author_nickname="me", user_id=me, body="처음")
        s.add(a)
        await s.flush()
        return me, a.id


@pytest.mark.parametrize(
    ("body", "is_private", "after"),
    [
        ("새 글", None, ("새 글", False)),
        (None, True, ("처음", True)),
        ("새 글", True, ("새 글", True)),
    ],
)
async def test_update_answer_changes_only_the_given_keys(
    sm: SM, body: str | None, is_private: bool | None, after: tuple[str, bool]
) -> None:
    me, answer_id = await _my_answer(sm)
    async with sm.begin() as s:
        before = (await s.execute(select(Answer).where(Answer.id == answer_id))).scalar_one()
        created_at = before.created_at
        mine = await answering.find_my_answer(s, answer_id, me)
        assert mine is not None
        view = await answering.update_answer(s, mine, body=body, is_private=is_private)
    assert (view.body, view.is_private) == after
    async with sm() as s:
        row = (await s.execute(select(Answer).where(Answer.id == answer_id))).scalar_one()
    assert (row.body, row.is_private) == after
    assert row.created_at == created_at


# ---------------------------------------------------------------- 연출 본 기록


@pytest.fixture
def statements(unit_engine: AsyncEngine) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", record)
    yield seen
    event.remove(unit_engine.sync_engine, "before_cursor_execute", record)


async def test_reveal_seen_check_locks_the_season_row_for_key_share(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "owner")
    season, _, _ = await _season(sm, owner)
    statements.clear()
    async with sm.begin() as s:
        assert await answering.record_reveal_seen(s, season, owner, T0) == (T0, True)
    check = statements[0]
    assert "FOR KEY SHARE OF seasons" in check, check
    assert "NO KEY UPDATE" not in check
    async with sm.begin() as s:
        assert await answering.record_reveal_seen(s, season, owner, T0 + US) == (T0, False)


async def test_reveal_seen_on_a_season_deleted_meanwhile_is_not_found(sm: SM) -> None:
    owner = await _user(sm, "owner")
    season, _, _ = await _season(sm, owner)
    async with sm.begin() as s:
        await s.execute(delete(Season).where(Season.id == season.id))
    async with sm.begin() as s:
        assert await answering.record_reveal_seen(s, season, owner, T0) == answering.Refused(
            "not_found"
        )
    async with sm() as s:
        assert (await s.execute(select(RevealSeen))).first() is None


async def test_reveal_seen_refuses_by_the_rules_even_with_a_record(sm: SM) -> None:
    owner = await _user(sm, "owner")
    p = await _user(sm, "p")
    season, _, _ = await _season(sm, owner)
    async with sm.begin() as s:
        s.add(RevealSeen(season_id=season.id, user_id=p, seen_at=T0))
    async with sm.begin() as s:
        got = await answering.record_reveal_seen(s, season, p, T0 + US)
    assert got == answering.Refused("not_participant")
    async with sm.begin() as s:
        got = await answering.record_reveal_seen(s, season, owner, T0 - US)
    assert got == answering.Refused("not_revealed")


async def test_summary_reveal_seen_is_only_the_viewers_record(sm: SM) -> None:
    owner = await _user(sm, "owner")
    stranger = await _user(sm, "stranger")
    season, _, _ = await _season(sm, owner)
    async with sm.begin() as s:
        s.add(RevealSeen(season_id=season.id, user_id=stranger, seen_at=T0))
    async with sm() as s:
        assert (await answering.read_summary(s, season, stranger, T0)).reveal_seen is True
        assert (await answering.read_summary(s, season, owner, T0)).reveal_seen is False
