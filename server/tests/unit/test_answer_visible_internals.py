"""#176 구현 세부: 고치기·지우기의 사실 읽기(`find_my_answer`), 계정 잠금 아래의 다시 읽기, 잠금
순서, 쿼리 수, 지운 시즌 거르기, 0015 내리기 오류 문구.

계약 동작(검사 순서, 409 응답, 경합 결과, 404 구분 불가)은 인수 테스트가 지킨다. 여기서는 그 동작을
받치는 구현 선택을 결정적으로 본다.
"""

from __future__ import annotations

import asyncio
import importlib.util
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import event, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.models import Answer, Question, Season, User
from app.features.answers import service as answering
from app.features.auth.service import lock_account
from app.features.seasons import service as seasons
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
US = timedelta(microseconds=1)
WAIT = 0.3


@pytest.fixture
def statements(unit_engine: AsyncEngine) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", record)
    yield seen
    event.remove(unit_engine.sync_engine, "before_cursor_execute", record)


async def _user(sm: SM, nickname: str) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(nickname=nickname, nickname_key=nickname, **icon_values())
        s.add(user)
        await s.flush()
        return user.id


async def _season(
    sm: SM, owner: uuid.UUID | None, n: int = 3, *, visibility: str = "link"
) -> tuple[Season, list[uuid.UUID]]:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0, visibility=visibility)
        s.add(season)
        await s.flush()
        qs = [Question(season_id=season.id, text=f"q{i}", position=i) for i in range(1, n + 1)]
        s.add_all(qs)
        await s.flush()
        return season, [q.id for q in qs]


async def _answer(sm: SM, q: uuid.UUID, user: uuid.UUID, *, private: bool = False) -> uuid.UUID:
    async with sm.begin() as s:
        a = Answer(question_id=q, author_nickname="n", user_id=user, body="b", is_private=private)
        s.add(a)
        await s.flush()
        return a.id


async def _mine(sm: SM, answer_id: uuid.UUID, user: uuid.UUID) -> answering.MyAnswer:
    async with sm() as s:
        mine = await answering.find_my_answer(s, answer_id, user)
    assert mine is not None
    return mine


# ---------------------------------------------------------------- find_my_answer 사실


async def test_other_visible_count_excludes_this_answer_private_answers_and_other_seasons(
    sm: SM,
) -> None:
    owner = await _user(sm, "owner")
    me = await _user(sm, "me")
    other = await _user(sm, "other")
    season, (q1, q2, q3) = await _season(sm, owner)
    _, (e1, _, _) = await _season(sm, owner)
    target = await _answer(sm, q1, me)
    await _answer(sm, q2, me, private=True)
    await _answer(sm, e1, me)  # 다른 시즌의 보이는 답은 세지 않는다
    await _answer(sm, q1, other)  # 남의 보이는 답은 세지 않는다
    await _answer(sm, q2, other)
    mine = await _mine(sm, target, me)
    assert mine.other_visible_count == 0
    assert (mine.is_private, mine.is_owner, mine.is_solo_season, mine.is_deleted_season) == (
        False,
        False,
        False,
        False,
    )
    assert (mine.season_id, mine.reveal_at) == (season.id, T0)
    await _answer(sm, q3, me)
    assert (await _mine(sm, target, me)).other_visible_count == 1


async def test_find_my_answer_reads_owner_solo_and_deleted_facts(sm: SM) -> None:
    me = await _user(sm, "me")
    season, (q1, q2, _) = await _season(sm, me, visibility="private")
    a = await _answer(sm, q1, me, private=True)
    await _answer(sm, q2, me)
    async with sm.begin() as s:
        await s.execute(update(Season).where(Season.id == season.id).values(deleted_at=T0))
    mine = await _mine(sm, a, me)
    assert (mine.is_private, mine.is_owner, mine.is_solo_season, mine.is_deleted_season) == (
        True,
        True,
        True,
        True,
    )
    assert mine.other_visible_count == 1


async def test_find_my_answer_of_someone_else_is_none(sm: SM) -> None:
    me = await _user(sm, "me")
    other = await _user(sm, "other")
    _, (q1, _, _) = await _season(sm, None)
    theirs = await _answer(sm, q1, other)
    async with sm() as s:
        assert await answering.find_my_answer(s, theirs, me) is None


# ---------------------------------------------------------------- 판정과 쿼리 수


async def test_hide_and_delete_are_refused_without_writing_and_keep_the_statement_count(
    sm: SM, statements: list[str]
) -> None:
    me = await _user(sm, "me")
    _, (q1, _, _) = await _season(sm, None)
    a = await _answer(sm, q1, me)
    after = T0 + timedelta(days=1)
    for how in ("private", "delete"):
        statements.clear()
        async with sm.begin() as s:
            assert await lock_account(s, me, "exclusive")
            mine = await answering.find_my_answer(s, a, me)
            assert mine is not None
            if how == "private":
                got: object = await answering.update_answer(
                    s, mine, body="x", is_private=True, now=after
                )
            else:
                got = await answering.delete_answer(s, mine, now=after)
        assert got == answering.Refused("last_visible_answer"), how
        # 계정 잠금, 시즌 잠금(#173), 확인 — 쓰기 문장이 없다.
        assert len(statements) == 3, statements
    async with sm() as s:
        row = (await s.execute(select(Answer).where(Answer.id == a))).scalar_one()
    assert (row.body, row.is_private) == ("b", False)
    # 12-15 #420: 공개 1µs 전에도 같은 판정이다. 쓰기 문장 없이 거절한다.
    statements.clear()
    async with sm.begin() as s:
        assert await lock_account(s, me, "exclusive")
        mine = await answering.find_my_answer(s, a, me)
        assert mine is not None
        got = await answering.update_answer(s, mine, body=None, is_private=True, now=T0 - US)
    assert got == answering.Refused("last_visible_answer")
    assert len(statements) == 3, statements


async def test_solo_season_is_checked_before_last_visible_answer(sm: SM) -> None:
    me = await _user(sm, "me")
    _, (q1, _, _) = await _season(sm, None, visibility="private")
    a = await _answer(sm, q1, me)
    async with sm.begin() as s:
        mine = await answering.find_my_answer(s, a, me)
        assert mine is not None
        got = await answering.update_answer(
            s, mine, body=None, is_private=True, now=T0 + timedelta(days=1)
        )
    assert got == answering.Refused("solo_season")


# ---------------------------------------------------------------- 계정 잠금 뒤의 다시 읽기


async def test_a_waiting_hide_sees_the_hide_committed_by_the_lock_holder(sm: SM) -> None:
    """두 번째 요청의 확인 문장은 계정 잠금을 얻은 뒤의 새 스냅샷이라 앞 요청이 숨긴 답을 본다."""
    me = await _user(sm, "me")
    _, (q1, q2, _) = await _season(sm, None)
    first = await _answer(sm, q1, me)
    second = await _answer(sm, q2, me)
    after = T0 + timedelta(days=1)

    async def hide(answer_id: uuid.UUID) -> object:
        async with sm.begin() as s:
            assert await lock_account(s, me, "exclusive")
            mine = await answering.find_my_answer(s, answer_id, me)
            assert mine is not None
            return await answering.delete_answer(s, mine, now=after)

    async with sm.begin() as holder:
        assert await lock_account(holder, me, "exclusive")
        mine = await answering.find_my_answer(holder, first, me)
        assert mine is not None and mine.other_visible_count == 1
        task = asyncio.create_task(hide(second))
        await asyncio.sleep(WAIT)
        assert not task.done(), "둘째 요청은 계정 행 FOR UPDATE에서 기다린다"
        assert await answering.update_answer(holder, mine, body=None, is_private=True, now=after)
    assert await task == answering.Refused("last_visible_answer")
    async with sm() as s:
        visible = (
            (
                await s.execute(
                    select(Answer.id).where(Answer.user_id == me, Answer.is_private.is_(False))
                )
            )
            .scalars()
            .all()
        )
    assert visible == [second]


async def test_answering_while_a_patch_waits_on_the_account_does_not_deadlock(sm: SM) -> None:
    """답 작성(계정 행 FOR KEY SHARE → RETA → FOR SHARE)이 먼저 잡은 뒤 PATCH(FOR UPDATE)가 기다려도
    답 작성이 끝나고 PATCH가 이어진다(닉네임 바꾸기와 같은 모양)."""
    me = await _user(sm, "me")
    season, (q1, q2, _) = await _season(sm, None)
    a = await _answer(sm, q1, me)

    async def patch() -> object:
        async with sm.begin() as s:
            await s.execute(text("SET LOCAL lock_timeout = '5s'"))
            assert await lock_account(s, me, "exclusive")
            mine = await answering.find_my_answer(s, a, me)
            assert mine is not None
            return await answering.update_answer(s, mine, body="고침", is_private=None, now=T0)

    async with sm.begin() as writer:
        await writer.execute(text("SET LOCAL lock_timeout = '5s'"))
        assert await lock_account(writer, me, "share")
        task = asyncio.create_task(patch())
        await asyncio.sleep(WAIT)
        assert not task.done()
        made = await answering.create_answer(
            writer, season, me, {"question_id": str(q2), "body": "새 답"}, T0 - US
        )
        assert isinstance(made, tuple)
    got = await task
    assert isinstance(got, answering.AnswerView) and got.body == "고침"


# ---------------------------------------------------------------- 지운 시즌 거르기


async def test_season_reads_skip_deleted_seasons(sm: SM) -> None:
    owner = await _user(sm, "owner")
    kept, _ = await _season(sm, owner)
    gone, _ = await _season(sm, owner)
    async with sm.begin() as s:
        await s.execute(update(Season).where(Season.id == gone.id).values(deleted_at=T0))
    async with sm() as s:
        assert await seasons.find_by_invite_code(s, gone.invite_code) is None
        assert await seasons.find_invite_with_owner_nickname(s, gone.invite_code) is None
        assert await seasons.get_season(s, owner, gone.id) is None
        page, more = await seasons.list_seasons(s, owner, limit=1, after=None, now=T0)
        assert [v.id for v in page] == [kept.id] and more is False
        assert await seasons.find_by_invite_code(s, kept.invite_code) is not None
        assert await seasons.get_season(s, owner, kept.id) is not None


async def test_reveal_seen_on_a_season_deleted_meanwhile_is_not_found(sm: SM) -> None:
    owner = await _user(sm, "owner")
    season, _ = await _season(sm, owner)
    async with sm.begin() as s:
        await s.execute(update(Season).where(Season.id == season.id).values(deleted_at=T0))
    async with sm.begin() as s:
        got = await answering.record_reveal_seen(s, season, owner, T0)
    assert got == answering.Refused("not_found")


async def test_answering_a_season_deleted_meanwhile_is_not_found(sm: SM) -> None:
    owner = await _user(sm, "owner")
    season, (q1, _, _) = await _season(sm, owner)
    async with sm.begin() as s:
        await s.execute(update(Season).where(Season.id == season.id).values(deleted_at=T0))
    async with sm.begin() as s:
        got = await answering.create_answer(
            s, season, owner, {"question_id": str(q1), "body": "답"}, T0 - US
        )
    assert got == answering.Refused("not_found")


# ---------------------------------------------------------------- 0015 내리기 오류 문구


def _migration_0015() -> Any:
    path = (
        Path(__file__).resolve().parents[2]
        / "migrations/versions/0015_deleted_seasons_restrict_answers.py"
    )
    spec = importlib.util.spec_from_file_location("m0015", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0015_downgrade_locks_all_three_tables_first_and_names_only_the_count() -> None:
    module = _migration_0015()
    assert module.revision == "0015" and module.down_revision == "0014"
    executed: list[str] = []

    class _Bind:
        def scalar(self, _stmt: object) -> int:
            return 3

    class _Context:
        as_sql = False

    class _Op:
        def get_context(self) -> _Context:
            return _Context()

        def get_bind(self) -> _Bind:
            return _Bind()

        def execute(self, sql: str) -> None:
            executed.append(sql)

    module.op = _Op()
    with pytest.raises(RuntimeError) as info:
        module.downgrade()
    assert str(info.value).startswith("0015: 3 deleted season(s) exist")
    assert executed == [
        "SET LOCAL lock_timeout = '5s'",
        "LOCK TABLE seasons, questions, answers IN ACCESS EXCLUSIVE MODE",
    ]


def test_0015_upgrade_locks_all_three_tables_before_changing_anything() -> None:
    module = _migration_0015()
    calls: list[str] = []

    class _Op:
        def execute(self, sql: str) -> None:
            calls.append(sql)

        def drop_constraint(self, name: str, *_: object, **__: object) -> None:
            calls.append(f"drop {name}")

        def create_foreign_key(self, name: str, *_: object, ondelete: str) -> None:
            calls.append(f"fk {name} {ondelete}")

        def add_column(self, table: str, column: Any) -> None:
            calls.append(f"add {table}.{column.name}")

    module.op = _Op()
    module.upgrade()
    assert calls == [
        "SET LOCAL lock_timeout = '5s'",
        "LOCK TABLE seasons, questions, answers IN ACCESS EXCLUSIVE MODE",
        "drop fk_answers_question_id_questions",
        "fk fk_answers_question_id_questions RESTRICT",
        "add seasons.deleted_at",
    ]
