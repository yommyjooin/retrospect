"""한마디(`app.features.comments`) 구현 세부 (#481). 계약 동작은 인수 테스트가 지킨다.

- 목록 WHERE(`_list_filter`)에 드는 한마디 = `rules.comment_served`와 `rules.can_open_answer`가 참인
  한마디(모든 조합).
- 목록의 참여 여부 사본(GET의 EXISTS) = `locked_season_of_answer`(답 쓰기) = `rules.is_participant`.
- 잠금 순서: 참여자가 아니면 답 행을 잠그기 전에 거절한다(계정 삭제와의 교착을 막는 순서). 참여자는
  답 행 `FOR SHARE`로 줄 선다.
- 본문 규칙(`_parse_comment_body`), 숨기기 본문 검사.
"""

from __future__ import annotations

import asyncio
import itertools
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.models import Answer, Comment, Question, Season, User
from app.features.answers import locked_season_of_answer
from app.features.comments import rules, service
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
BOOLS = (False, True)


async def _user(sm: SM, nickname: str) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(nickname=nickname, nickname_key=nickname, **icon_values())
        s.add(user)
        await s.flush()
        return user.id


async def _users(sm: SM, *names: str) -> list[uuid.UUID]:
    return [await _user(sm, n) for n in names]


async def _season(
    sm: SM, owner: uuid.UUID | None, questions: int
) -> tuple[uuid.UUID, list[uuid.UUID]]:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        qs = [Question(season_id=season.id, text=f"q{i}", position=i + 1) for i in range(questions)]
        s.add_all(qs)
        await s.flush()
        return season.id, [q.id for q in qs]


async def _answer(
    sm: SM, question_id: uuid.UUID, user_id: uuid.UUID, *, private: bool = False
) -> uuid.UUID:
    async with sm.begin() as s:
        answer = Answer(
            question_id=question_id,
            user_id=user_id,
            author_nickname="n",
            body="b",
            is_private=private,
            created_at=T0,
        )
        s.add(answer)
        await s.flush()
        return answer.id


async def _comment(
    sm: SM, answer_id: uuid.UUID, user_id: uuid.UUID, *, hidden: bool = False
) -> uuid.UUID:
    async with sm.begin() as s:
        row = Comment(
            answer_id=answer_id, user_id=user_id, body="c", is_hidden=hidden, created_at=T0
        )
        s.add(row)
        await s.flush()
        return row.id


# ---------------------------------------------------------------- 목록 WHERE = 규칙


async def test_the_list_filter_is_can_open_answer_and_comment_served(sm: SM) -> None:
    a, b, c = await _users(sm, *("aa", "bb", "cc"))
    _, qs = await _season(sm, a, 4)
    answers: dict[tuple[bool, bool], uuid.UUID] = {}
    for q, (private, visible) in zip(qs, itertools.product(BOOLS, BOOLS), strict=True):
        answers[private, visible] = await _answer(sm, q, a, private=private)
        if not visible:
            async with sm.begin() as s:
                await s.execute(
                    text("UPDATE questions SET state = 'archived' WHERE id = :q"), {"q": q}
                )
    wrote: dict[uuid.UUID, tuple[bool, bool, uuid.UUID, bool]] = {}
    for (private, visible), answer_id in answers.items():
        for author, hidden in itertools.product((a, b), BOOLS):
            wrote[await _comment(sm, answer_id, author, hidden=hidden)] = (
                private,
                visible,
                author,
                hidden,
            )
    for viewer in (a, b, c):
        expected = {
            cid
            for cid, (private, visible, author, hidden) in wrote.items()
            if rules.comment_served(
                can_open=rules.can_open_answer(
                    is_mine=viewer == a, is_private=private, question_visible=visible
                ),
                is_hidden=hidden,
                viewer_is_answer_owner=viewer == a,
                viewer_is_author=viewer == author,
            )
        }
        async with sm() as s:
            got = set(
                await s.scalars(
                    select(Comment.id)
                    .join(Answer, Answer.id == Comment.answer_id)
                    .join(Question, Question.id == Answer.question_id)
                    .where(*service._list_filter(viewer))
                )
            )
        assert got == expected, viewer


# ---------------------------------------------------------------- 참여 여부 사본


@pytest.mark.parametrize(("private", "visible"), list(itertools.product(BOOLS, BOOLS)))
async def test_the_participation_copies_agree_with_is_participant(
    sm: SM, private: bool, visible: bool
) -> None:
    owner, author, viewer = await _users(sm, *("ow", "au", "vi"))
    _, (q1, q2) = await _season(sm, owner, 2)
    target = await _answer(sm, q1, author)
    await _answer(sm, q2, viewer, private=private)
    if not visible:
        async with sm.begin() as s:
            await s.execute(
                text("UPDATE questions SET state = 'archived' WHERE id = :q"), {"q": q2}
            )
    participant = not private and visible
    async with sm.begin() as s:
        locked = await locked_season_of_answer(s, target, viewer)
    assert locked is not None
    assert locked.is_participant is participant
    async with sm() as s:
        got = await service.list_comments(s, target, viewer, T0)
    assert (got == "not_participant") is (not participant)


async def test_a_visible_answer_in_another_season_does_not_make_a_participant(sm: SM) -> None:
    """참여 여부는 그 답의 시즌 안의 보이는 답만 본다(다른 시즌의 답은 상관없다)."""
    owner, author, viewer = await _users(sm, "ow", "au", "vi")
    _, (q1,) = await _season(sm, owner, 1)
    _, (other_q,) = await _season(sm, owner, 1)
    target = await _answer(sm, q1, author)
    await _answer(sm, other_q, viewer)
    async with sm() as s:
        assert await service.list_comments(s, target, viewer, T0) == "not_participant"
    async with sm.begin() as s:
        locked = await locked_season_of_answer(s, target, viewer)
    assert locked is not None
    assert locked.is_participant is False


async def test_the_answer_of_a_deleted_season_has_no_locked_season(sm: SM) -> None:
    author, viewer = await _user(sm, "au"), await _user(sm, "vi")
    season, (q,) = await _season(sm, None, 1)
    target = await _answer(sm, q, author)
    async with sm.begin() as s:
        await s.execute(
            text("UPDATE seasons SET deleted_at = :t WHERE id = :s"), {"t": T0, "s": season}
        )
    async with sm.begin() as s:
        assert await locked_season_of_answer(s, target, viewer) is None
        assert await locked_season_of_answer(s, uuid.uuid4(), viewer) is None


# ---------------------------------------------------------------- 잠금 순서


async def _hold_answer_row(engine: AsyncEngine, answer_id: uuid.UUID) -> AsyncSession:
    holder = AsyncSession(engine)
    await holder.execute(select(Answer.id).where(Answer.id == answer_id).with_for_update())
    return holder


async def _short_lock_timeout(s: AsyncSession) -> None:
    await s.execute(text("SET LOCAL lock_timeout = '300ms'"))


async def test_a_non_participant_is_refused_before_the_answer_row_is_locked(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    """참여 판정이 답 행 잠금보다 앞이다. 답 행을 `FOR UPDATE`로 쥐고 있어도 기다리지 않는다
    (참여 판정을 답 행 잠금 뒤로 옮기면 계정 삭제와 교착한다. service.create_comment 설명)."""
    owner, author, stranger = await _users(sm, *("ow", "au", "st"))
    _, (q1,) = await _season(sm, owner, 1)
    target = await _answer(sm, q1, author)
    holder = await _hold_answer_row(unit_engine, target)
    try:
        async with sm.begin() as s:
            await _short_lock_timeout(s)
            got = await service.create_comment(s, target, stranger, {"body": "x"}, T0)
        assert got == "not_participant"
    finally:
        await holder.rollback()
        await holder.close()


async def test_a_participant_waits_on_the_answer_row_lock(sm: SM, unit_engine: AsyncEngine) -> None:
    owner, author, viewer = await _users(sm, *("ow", "au", "vi"))
    _, (q1, q2) = await _season(sm, owner, 2)
    target = await _answer(sm, q1, author)
    await _answer(sm, q2, viewer)
    holder = await _hold_answer_row(unit_engine, target)
    try:
        with pytest.raises(DBAPIError):  # lock_timeout: 답 행 `FOR SHARE`가 기다린다
            async with sm.begin() as s:
                await _short_lock_timeout(s)
                await service.create_comment(s, target, viewer, {"body": "x"}, T0)
    finally:
        await holder.rollback()
        await holder.close()


async def _wait_until_blocked(engine: AsyncEngine, holder_pid: int) -> None:
    async with engine.connect() as conn:
        for _ in range(500):
            blocked = (
                await conn.execute(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE :h = ANY(pg_blocking_pids(pid)) AND datname = current_database()"
                    ),
                    {"h": holder_pid},
                )
            ).scalar_one()
            if blocked:
                return
            await asyncio.sleep(0.02)
    pytest.fail("POST가 답 행 잠금을 기다리지 않았다")


async def test_a_post_waiting_on_the_answer_row_while_the_answer_is_deleted_is_not_found(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    """답 행 `FOR SHARE`를 기다리는 사이 그 답이 지워지면 잠금 뒤 다시 읽어 `not_found`다
    (한마디 행 없음, `503`이 아니다)."""
    owner, author, viewer = await _users(sm, "ow", "au", "vi")
    _, (q1, q2) = await _season(sm, owner, 2)
    target = await _answer(sm, q1, author)
    await _answer(sm, q2, viewer)

    async def post() -> object:
        async with sm.begin() as s:
            return await service.create_comment(s, target, viewer, {"body": "x"}, T0)

    holder = AsyncSession(unit_engine)
    try:
        await holder.execute(select(Answer.id).where(Answer.id == target).with_for_update())
        pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())
        task = asyncio.create_task(post())
        await _wait_until_blocked(unit_engine, pid)
        await holder.execute(text("DELETE FROM answers WHERE id = :a"), {"a": target})
        await holder.commit()
        assert await task == "not_found"
    finally:
        await holder.close()
    async with sm() as s:
        assert await s.scalar(select(func.count()).select_from(Comment)) == 0


async def test_locked_season_of_answer_returns_the_season_of_that_answer(sm: SM) -> None:
    """시즌이 여럿이어도 그 답의 시즌 값(id, 공개일, 주인 여부, 혼자 시즌)을 돌려준다."""
    first_owner, owner, author, viewer = await _users(sm, "f1", "ow", "au", "vi")
    first, _ = await _season(sm, first_owner, 1)
    second, (q,) = await _season(sm, owner, 1)
    later = T0 + timedelta(days=30)
    async with sm.begin() as s:
        await s.execute(
            text("UPDATE seasons SET reveal_at = :t, visibility = 'private' WHERE id = :s"),
            {"t": later, "s": second},
        )
    target = await _answer(sm, q, author)
    async with sm.begin() as s:
        got = await locked_season_of_answer(s, target, viewer)
        mine = await locked_season_of_answer(s, target, owner)
    assert got is not None and mine is not None
    assert got.season_id == second != first
    assert got.reveal_at == later
    assert got.is_solo is True
    assert got.is_owner is False and mine.is_owner is True


async def test_locked_season_of_answer_takes_a_key_share_lock(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    """시즌 행 `FOR KEY SHARE`: 질문 관리 같은 `FOR NO KEY UPDATE`는 막지 않고, 공개일 바꾸기·
    작업의 `FOR UPDATE`는 막는다."""
    owner, author, viewer = await _users(sm, "ow", "au", "vi")
    season, (q,) = await _season(sm, owner, 1)
    target = await _answer(sm, q, author)
    async with sm.begin() as s:
        assert await locked_season_of_answer(s, target, viewer) is not None
        async with unit_engine.connect() as other:
            await other.execute(text("SET lock_timeout = '300ms'"))
            await other.execute(
                text("SELECT id FROM seasons WHERE id = :s FOR NO KEY UPDATE"), {"s": season}
            )
            await other.rollback()
            await other.execute(text("SET lock_timeout = '300ms'"))
            with pytest.raises(DBAPIError):
                await other.execute(
                    text("SELECT id FROM seasons WHERE id = :s FOR UPDATE"), {"s": season}
                )
            await other.rollback()


async def test_posting_locks_only_the_answer_row(sm: SM, unit_engine: AsyncEngine) -> None:
    """`FOR SHARE OF answers`만 건다. 질문 행까지 `FOR SHARE`로 잠그면 질문 관리(`UPDATE questions`,
    `FOR NO KEY UPDATE`)와 서로 막는다."""
    owner, author, viewer = await _users(sm, "ow", "au", "vi")
    _, (q1, q2) = await _season(sm, owner, 2)
    target = await _answer(sm, q1, author)
    await _answer(sm, q2, viewer)
    holder = AsyncSession(unit_engine)
    try:
        await holder.execute(
            text("SELECT id FROM questions WHERE id = :q FOR NO KEY UPDATE"), {"q": q1}
        )
        async with sm.begin() as s:
            await _short_lock_timeout(s)
            got = await service.create_comment(s, target, viewer, {"body": "x"}, T0)
        assert isinstance(got, dict)
    finally:
        await holder.rollback()
        await holder.close()


async def test_posting_does_not_wait_on_other_comments_row_locks_of_the_answer(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    """`FOR SHARE`끼리는 서로 막지 않는다: 다른 계정이 같은 답에 쓰는 중이어도 줄 서지 않는다."""
    owner, author, v1, v2 = await _users(sm, *("ow", "au", "v1", "v2"))
    _, (q1, q2, q3) = await _season(sm, owner, 3)
    target = await _answer(sm, q1, author)
    await _answer(sm, q2, v1)
    await _answer(sm, q3, v2)
    async with sm.begin() as first, sm.begin() as second:
        assert isinstance(await service.create_comment(first, target, v1, {"body": "a"}, T0), dict)
        await _short_lock_timeout(second)
        assert isinstance(await service.create_comment(second, target, v2, {"body": "b"}, T0), dict)


# ---------------------------------------------------------------- 본문


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("가", "가"),
        ("  가  ", "가"),
        ("가" * 200, "가" * 200),
        (" " + "가" * 200 + " ", "가" * 200),
        ("가" * 201, None),
        ("", None),
        ("   ", None),
        ("a\x00b", None),
        (None, None),
        (3, None),
    ],
)
def test_parse_comment_body(raw: object, expected: str | None) -> None:
    assert service._parse_comment_body(raw) == expected


async def test_hiding_checks_ownership_before_the_body(sm: SM) -> None:
    owner, author, other = await _users(sm, *("ow", "au", "ot"))
    _, (q1,) = await _season(sm, owner, 1)
    answer = await _answer(sm, q1, owner)
    cid = await _comment(sm, answer, author)
    async with sm.begin() as s:
        assert await service.set_comment_hidden(s, cid, other, {"is_hidden": "yes"}) == "not_found"
        assert await service.set_comment_hidden(s, cid, author, None) == "not_found"
        assert await service.set_comment_hidden(s, cid, owner, None) == "invalid_body"
        for bad in ({}, {"is_hidden": 1}, {"is_hidden": None}, {"is_hidden": "true"}):
            assert await service.set_comment_hidden(s, cid, owner, bad) == "invalid_body"
        done = await service.set_comment_hidden(s, cid, owner, {"is_hidden": True})
    assert isinstance(done, dict) and done["is_hidden"] is True


async def test_the_answer_owner_cannot_hide_a_comment_the_owner_wrote(sm: SM) -> None:
    """답 주인이 자기 답에 쓴 한마디는 숨기기(`PATCH`)가 `not_found`다(12-17)."""
    owner, other = await _users(sm, "ow", "ot")
    _, (q1,) = await _season(sm, owner, 1)
    answer = await _answer(sm, q1, owner)
    own = await _comment(sm, answer, owner)
    theirs = await _comment(sm, answer, other)
    async with sm.begin() as s:
        assert await service.set_comment_hidden(s, own, owner, {"is_hidden": True}) == "not_found"
        assert await service.set_comment_hidden(s, own, owner, None) == "not_found"
        done = await service.set_comment_hidden(s, theirs, owner, {"is_hidden": True})
    assert isinstance(done, dict) and done["is_hidden"] is True


async def test_the_list_is_newest_first_with_ties_by_id_descending(sm: SM) -> None:
    owner, author = await _users(sm, "ow", "au")
    _, (q1,) = await _season(sm, owner, 1)
    answer = await _answer(sm, q1, owner)
    async with sm.begin() as s:
        rows = [
            Comment(answer_id=answer, user_id=author, body=b, created_at=T0 + timedelta(seconds=d))
            for b, d in (("old", 0), ("new", 2), ("mid", 1))
        ]
        s.add_all(rows)
    async with sm() as s:
        got = await service.list_comments(s, answer, owner, T0 + timedelta(days=1))
    assert isinstance(got, list)
    assert [c["body"] for c in got] == ["new", "mid", "old"]


async def _post_n(sm: SM, answer: uuid.UUID, viewer: uuid.UUID, n: int, at: datetime) -> None:
    async with sm.begin() as s:
        s.add_all(
            Comment(
                answer_id=answer, user_id=viewer, body="c", created_at=at + timedelta(seconds=i)
            )
            for i in range(n)
        )


async def test_the_rate_window_counts_all_answers_and_is_open_at_now_minus_60_seconds(
    sm: SM,
) -> None:
    owner, author, viewer = await _users(sm, "ow", "au", "vi")
    _, (q1, q2, q3) = await _season(sm, owner, 3)
    target = await _answer(sm, q1, author)
    other = await _answer(sm, q2, author)
    await _answer(sm, q3, viewer)
    now = T0 + timedelta(days=1)
    # 10개: 하나는 정확히 now-60초(창 밖), 아홉은 창 안(다른 답에 섞어서).
    async with sm.begin() as s:
        s.add(
            Comment(
                answer_id=other, user_id=viewer, body="c", created_at=now - timedelta(seconds=60)
            )
        )
    await _post_n(sm, other, viewer, 5, now - timedelta(seconds=30))
    await _post_n(sm, target, viewer, 4, now - timedelta(seconds=20))
    async with sm.begin() as s:
        made = await service.create_comment(s, target, viewer, {"body": "x"}, now)
    assert isinstance(made, dict)  # 창 안 9개 → 10번째는 받는다
    async with sm.begin() as s:
        refused = await service.create_comment(s, target, viewer, {"body": "y"}, now)
    # 창 안 10개. 가장 이른 것은 now-30초 → 30초 뒤(올림 30).
    assert refused == service._TooManyRequests(30)
    async with sm() as s:
        assert await s.scalar(select(func.count()).select_from(Comment)) == 11


async def test_a_solo_season_owner_can_comment_on_their_own_answer(sm: SM) -> None:
    owner = (await _users(sm, "ow"))[0]
    season, (q,) = await _season(sm, owner, 1)
    async with sm.begin() as s:
        await s.execute(
            text("UPDATE seasons SET visibility = 'private' WHERE id = :s"), {"s": season}
        )
    own = await _answer(sm, q, owner)
    async with sm.begin() as s:
        made = await service.create_comment(s, own, owner, {"body": "x"}, T0)
    assert isinstance(made, dict) and made["is_hidden"] is False


async def test_the_rate_lock_is_per_account_not_per_answer(
    sm: SM, unit_engine: AsyncEngine
) -> None:
    """같은 계정의 다른 답 POST도 `RETC`에서 줄 선다(창은 답이 아니라 계정 단위)."""
    owner, author, viewer = await _users(sm, "ow", "au", "vi")
    _, (q1, q2, q3) = await _season(sm, owner, 3)
    a1 = await _answer(sm, q1, author)
    a2 = await _answer(sm, q2, author)
    await _answer(sm, q3, viewer)
    async with sm.begin() as first, sm.begin() as second:
        assert isinstance(await service.create_comment(first, a1, viewer, {"body": "a"}, T0), dict)
        await _short_lock_timeout(second)
        with pytest.raises(DBAPIError):
            await service.create_comment(second, a2, viewer, {"body": "b"}, T0)
