"""알림 모아보기(`app.features.notices`) 구현 세부 (#872). 계약 동작은 인수 테스트가 지킨다.

SQL로 옮긴 판정(공개, 참여자, 볼 수 있는 계정)이 `seasons.is_revealed`·`answers.rules`와 모든
조합에서 같은지 진짜 DB로 확인한다. 시각 읽기와 자르기.
"""

from __future__ import annotations

import itertools
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import CheckConstraint, delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import (
    Answer,
    Comment,
    NoticeAnswerDismissal,
    NoticeSeasonDismissal,
    Question,
    Season,
    User,
)
from app.features.answers import rules as answer_rules
from app.features.notices import api, service
from app.features.seasons import is_revealed
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
US = timedelta(microseconds=1)
BOOLS = (False, True)
# 내 답: 없음, 보이는 답, 나만 보는 답, 보관한 질문의 답
MINE = ("none", "visible", "private", "archived")


async def _user(sm: SM, nickname: str) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(nickname=nickname, nickname_key=nickname, **icon_values())
        s.add(user)
        await s.flush()
        return user.id


@pytest.mark.parametrize(
    ("now_offset", "fixed", "deleted"),
    [(-US, False, False), (timedelta(0), False, False), (-US, True, False), (US, False, True)],
    ids=["before", "at-reveal", "fixed-before", "deleted"],
)
async def test_the_sql_copies_agree_with_the_rules_in_every_combination(
    sm: SM, now_offset: timedelta, fixed: bool, deleted: bool
) -> None:
    now = T0 + now_offset
    me, other = await _user(sm, "me"), await _user(sm, "other")
    cases: dict[uuid.UUID, tuple[bool, str, bool]] = {}
    answered: dict[uuid.UUID, uuid.UUID] = {}
    for owns, mine, late in itertools.product(BOOLS, MINE, BOOLS):
        async with sm.begin() as s:
            season = Season(
                owner_user_id=me if owns else other,
                title="t",
                reveal_at=T0,
                roster_fixed_at=now if fixed else None,
                deleted_at=now if deleted else None,
            )
            s.add(season)
            await s.flush()
            question = Question(
                season_id=season.id,
                text="q",
                position=1,
                state="archived" if mine == "archived" else "visible",
            )
            s.add(question)
            await s.flush()
            if mine != "none":
                answer = Answer(
                    question_id=question.id,
                    user_id=me,
                    author_nickname="me",
                    body="b",
                    is_private=mine == "private",
                    created_at=T0 if late else T0 - US,
                )
                s.add(answer)
                await s.flush()
                answered[season.id] = answer.id
                s.add(Comment(answer_id=answer.id, user_id=other, body="c", created_at=now))
            cases[season.id] = (owns, mine, late)

    revealed = is_revealed(T0, now, roster_fixed_at=now if fixed else None)
    want_revealed, want_comment = set(), set()
    for season_id, (owns, mine, late) in cases.items():
        participant = answer_rules.is_participant(has_visible_answer=mine == "visible")
        if deleted or not revealed:
            continue
        if owns or (participant and not late):
            want_revealed.add(str(season_id))
        can_view = answer_rules.can_view_season(is_owner=owns, is_participant=participant)
        if can_view and mine in ("visible", "private"):
            want_comment.add(str(season_id))

    async with sm() as s:
        rows = (await service.list_notices(s, me, now))["items"]
        assert await service.has_new_notice(s, me, now) is bool(want_revealed or want_comment)
    assert {r["season_id"] for r in rows if r["kind"] == "revealed"} == want_revealed
    assert {r["season_id"] for r in rows if r["kind"] == "comment"} == want_comment

    # 시즌 줄의 지운 기록: 지운 시즌이 아닌 공개된 시즌이고, 주인이거나 내 답(어느 상태든)이 있다.
    async with sm.begin() as s:
        for season_id in cases:
            await service.dismiss_row(s, me, "revealed", season_id, now, now)
    async with sm() as s:
        kept = set(await s.scalars(select(NoticeSeasonDismissal.season_id)))
    assert kept == {
        season_id
        for season_id, (owns, mine, _) in cases.items()
        if revealed and not deleted and (owns or mine != "none")
    }


async def test_a_dismissal_of_another_accounts_answer_writes_nothing(sm: SM) -> None:
    me, other = await _user(sm, "me"), await _user(sm, "other")
    async with sm.begin() as s:
        season = Season(owner_user_id=me, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        question = Question(season_id=season.id, text="q", position=1)
        s.add(question)
        await s.flush()
        answer = Answer(question_id=question.id, user_id=me, author_nickname="me", body="b")
        s.add(answer)
        await s.flush()
    async with sm.begin() as s:
        await service.dismiss_row(s, other, "comment", answer.id, T0, T0)
        assert await s.scalar(select(func.count()).select_from(NoticeAnswerDismissal)) == 0


@pytest.mark.parametrize(
    "raw",
    [
        "0001-01-01T00:00:00+14:00",
        "9999-12-31T23:59:59.999999-14:00",
    ],
)
async def test_the_edge_years_are_stored_without_an_error(sm: SM, raw: str) -> None:
    me = await _user(sm, "me")
    value = api._aware_time(raw)
    assert value is not None
    async with sm.begin() as s:
        assert await service.mark_opened(s, me, value, T0)
        assert await service.clear_rows(s, me, value, T0)


def test_a_value_is_cut_to_the_clock_and_to_the_floor() -> None:
    assert service._past(T0 + US, T0) == T0
    assert service._past(T0 - US, T0) == T0 - US
    assert service._past(datetime(1, 1, 1, tzinfo=UTC), T0) == service._FLOOR


@pytest.mark.parametrize(
    "raw",
    [
        None,
        1,
        "",
        "2031-03-14",
        "2031-03-14T01:00:00",
        "2031-03-14 01:00:00+00:00",
        "2031-03-14T01:00:00+00:00\x00",
        "2031-03-14T01:00:00+00:00 ",
    ],
)
def test_a_time_without_a_timezone_or_with_extra_characters_is_refused(raw: object) -> None:
    assert api._aware_time(raw) is None


@pytest.mark.parametrize("suffix", ["Z", "+00:00", "+09:00"])
def test_an_aware_time_is_read(suffix: str) -> None:
    parsed = api._aware_time(f"2031-03-14T01:00:00.000001{suffix}")
    assert parsed is not None and parsed.microsecond == 1


async def test_the_check_names_in_the_database_are_the_model_names(sm: SM) -> None:
    """`alembic check`는 CHECK를 견주지 않는다. 이름이 다르면 뒤에 CHECK를 지우지 못한다."""
    table = NoticeSeasonDismissal.__table__
    want = {str(c.name) for c in table.constraints if isinstance(c, CheckConstraint)}
    async with sm() as s:
        got = set(
            await s.scalars(
                text(
                    "SELECT conname::text FROM pg_constraint WHERE contype = 'c' "
                    "AND conrelid = 'notice_season_dismissals'::regclass"
                )
            )
        )
    assert got == want == {"ck_notice_season_dismissals_kind"}


async def test_an_author_deleted_between_the_reads_drops_only_that_row(
    sm: SM, monkeypatch: pytest.MonkeyPatch
) -> None:
    me, gone, stays = await _user(sm, "me"), await _user(sm, "gone"), await _user(sm, "stays")
    async with sm.begin() as s:
        season = Season(owner_user_id=me, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        for position, (author, at) in enumerate(((gone, T0 + 2 * US), (stays, T0 + US)), 1):
            question = Question(season_id=season.id, text="q", position=position)
            s.add(question)
            await s.flush()
            answer = Answer(question_id=question.id, user_id=me, author_nickname="me", body="b")
            s.add(answer)
            await s.flush()
            s.add(Comment(answer_id=answer.id, user_id=author, body="c", created_at=at))

    async with sm() as s:
        execute, calls = s.execute, 0

        async def delete_before_the_authors_are_read(*args: object, **kwargs: object) -> object:
            nonlocal calls
            calls += 1
            if calls == 3:  # 시즌 줄, 한마디 줄 다음이 쓴 사람 읽기다
                async with sm.begin() as other:
                    await other.execute(delete(User).where(User.id == gone))
            return await execute(*args, **kwargs)  # type: ignore[call-overload]

        monkeypatch.setattr(s, "execute", delete_before_the_authors_are_read)
        items = (await service.list_notices(s, me, T0 + timedelta(days=1)))["items"]

    assert [r["author_nickname"] for r in items if r["kind"] == "comment"] == ["stays"]


@pytest.mark.parametrize(
    "now",
    [datetime(2031, 4, 1, tzinfo=UTC), datetime(2031, 12, 1, tzinfo=UTC)],
    ids=["across-spring-forward", "across-fall-back"],
)
async def test_90_days_are_2160_hours_in_a_time_zone_with_summer_time(
    sm: SM, now: datetime
) -> None:
    me = await _user(sm, "me")
    edge = now - timedelta(hours=2160)
    async with sm.begin() as s:
        inside = Season(owner_user_id=me, title="in", reveal_at=edge + US)
        s.add_all([inside, Season(owner_user_id=me, title="out", reveal_at=edge)])

    async with sm.begin() as s:
        await s.execute(text("SET LOCAL timezone = 'America/New_York'"))
        items = (await service.list_notices(s, me, now))["items"]
        assert [r["season_title"] for r in items] == ["in"]
        assert await service.has_new_notice(s, me, now) is True
        await s.delete(await s.get_one(Season, inside.id))
        await s.flush()
        assert await service.has_new_notice(s, me, now) is False
