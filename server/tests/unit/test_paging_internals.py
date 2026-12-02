"""#44 구현 세부: 커서 인코딩 바이트, limit 자릿수, uuid 순서와 문자열 순서, keyset 쿼리의 경계,
트리 요약·답 목록·답 작성 검사 문장을 서비스 함수로 직접 부른 결과.

계약 동작(HTTP 검사 순서, 새지 않는 것, 쿼리 수)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import base64
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from hypothesis import given
from hypothesis import strategies as st
from sqlalchemy import event, insert, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker
from starlette.datastructures import QueryParams

from app.api import common
from app.db.models import Answer, Question, Season, User
from app.services import answering, nicknames
from app.services import seasons as seasons_service
from app.services.answers import AnswerView

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
US = timedelta(microseconds=1)
SEC = timedelta(seconds=1)


# ---------------------------------------------------------------- 커서와 limit (DB 없음)


def test_a_cursor_is_microseconds_then_uuid_bytes_in_base64url() -> None:
    item = uuid.UUID("00112233-4455-6677-8899-aabbccddeeff")
    at = datetime(1970, 1, 1, 0, 0, 1, tzinfo=UTC)
    cursor = common.encode_cursor(at, item)
    assert len(cursor) == 32
    raw = base64.urlsafe_b64decode(cursor)
    assert raw[:8] == (1_000_000).to_bytes(8, "big", signed=True)
    assert raw[8:] == item.bytes


def test_a_cursor_before_the_epoch_is_negative_microseconds() -> None:
    at = datetime(1969, 12, 31, 23, 59, 59, 999999, tzinfo=UTC)
    raw = base64.urlsafe_b64decode(common.encode_cursor(at, uuid.UUID(int=0)))
    assert int.from_bytes(raw[:8], "big", signed=True) == -1
    assert common._decode_cursor(common.encode_cursor(at, uuid.UUID(int=0))) == (
        at,
        uuid.UUID(int=0),
    )


def _cursor(micros: int, item: uuid.UUID) -> str:
    data = micros.to_bytes(8, "big", signed=True) + item.bytes
    return base64.urlsafe_b64encode(data).decode()


@pytest.mark.parametrize("micros", [2**63 - 1, -(2**63)], ids=["max-int64", "min-int64"])
def test_a_cursor_outside_the_datetime_range_is_not_a_position(micros: int) -> None:
    assert common._decode_cursor(_cursor(micros, uuid.uuid4())) is None


@pytest.mark.parametrize(
    "raw",
    [
        "A" * 31,
        "A" * 33,
        "A" * 31 + "=",
        "A" * 31 + "+",
        "A" * 31 + "/",
        "A" * 31 + ".",
        "À" * 32,
    ],
)
def test_only_32_base64url_characters_are_a_cursor(raw: str) -> None:
    assert common._decode_cursor(raw) is None


def test_the_datetime_range_ends_are_positions() -> None:
    item = uuid.uuid4()
    first = datetime(1, 1, 1, tzinfo=UTC)
    last = datetime(9999, 12, 31, 23, 59, 59, 999999, tzinfo=UTC)
    assert common._decode_cursor(common.encode_cursor(first, item)) == (first, item)
    assert common._decode_cursor(common.encode_cursor(last, item)) == (last, item)


def test_a_decoded_position_is_utc() -> None:
    got = common._decode_cursor(common.encode_cursor(T0, uuid.uuid4()))
    assert got is not None and got[0].tzinfo is UTC


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ([], 7),
        (["1"], 1),
        (["30"], 30),
        (["31"], None),
        (["0"], None),
        (["000"], None),
        (["0" * 50 + "30"], 30),
        (["1" + "0" * 5000], None),  # int()의 자릿수 제한보다 길어도 예외가 아니다
        (["9" * 3], None),
        (["99"], None),
        (["1", "1"], None),
    ],
)
def test_limit_values(values: list[str], expected: int | None) -> None:
    assert common._limit(values, 7, 30) == expected


def test_read_page_reads_only_its_own_names() -> None:
    assert common.read_page(QueryParams("limits=3&cursors=x"), default=4, maximum=9) == (4, None)


@given(a=st.uuids(), b=st.uuids())
def test_uuid_string_order_is_byte_order(a: uuid.UUID, b: uuid.UUID) -> None:
    # PostgreSQL `uuid` 비교는 16바이트 순서다. 계약의 "id 문자열 오름차순"과 같아야 한다.
    assert (str(a) < str(b)) == (a.bytes < b.bytes)


# ---------------------------------------------------------------- DB 도우미


async def _user(sm: SM, nickname: str | None = None) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(
            nickname=nickname,
            nickname_key=None if nickname is None else nicknames.nickname_key_of(nickname),
        )
        s.add(user)
        await s.flush()
        return user.id


async def _season(
    sm: SM, owner: uuid.UUID | None, *phases: str, created_at: datetime = T0
) -> tuple[Season, list[uuid.UUID]]:
    async with sm.begin() as s:
        season = Season(
            owner_user_id=owner, title="t", reveal_at=T0 + timedelta(days=2), created_at=created_at
        )
        s.add(season)
        await s.flush()
        qs = [
            Question(season_id=season.id, text=f"q{i}", position=i, answer_phase=p)
            for i, p in enumerate(phases or ("before_reveal",), start=1)
        ]
        s.add_all(qs)
        await s.flush()
        return season, [q.id for q in qs]


async def _answer(
    sm: SM,
    question: uuid.UUID,
    user: uuid.UUID | None,
    at: datetime,
    body: str = "본문",
    answer_id: uuid.UUID | None = None,
) -> uuid.UUID:
    """`user`가 None이면 이 답만 쓴 새 계정을 만든다(답은 모두 계정의 것, 0008)."""
    if user is None:
        user = await _user(sm, f"남{uuid.uuid4().hex[:8]}")
    async with sm.begin() as s:
        row = Answer(
            id=answer_id or uuid.uuid4(),
            question_id=question,
            author_nickname="n",
            user_id=user,
            body=body,
            created_at=at,
        )
        s.add(row)
        await s.flush()
        return row.id


@pytest.fixture
def statements(unit_engine: AsyncEngine) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", record)
    yield seen
    event.remove(unit_engine.sync_engine, "before_cursor_execute", record)


async def test_the_database_orders_uuids_like_their_strings(sm: SM) -> None:
    ids = [uuid.uuid4() for _ in range(200)]
    async with sm() as s:
        got = (
            await s.execute(
                text("SELECT x FROM unnest(CAST(:ids AS uuid[])) AS x ORDER BY x"), {"ids": ids}
            )
        ).scalars()
        assert [str(i) for i in got] == sorted(str(i) for i in ids)


# ---------------------------------------------------------------- list_seasons


async def test_list_seasons_pages_by_created_at_desc_then_id_with_an_exact_more_flag(
    sm: SM,
) -> None:
    owner = await _user(sm, "주인")
    other = await _user(sm, "남")
    made = []
    for i in range(7):
        season, _ = await _season(sm, owner, created_at=T0 + (i // 3) * SEC)
        made.append(season)
    await _season(sm, other)
    await _season(sm, None)
    expected = [
        s.id
        for s in sorted(
            sorted(made, key=lambda s: str(s.id)), key=lambda s: -s.created_at.timestamp()
        )
    ]
    got: list[uuid.UUID] = []
    after = None
    async with sm() as s:
        for _ in range(4):
            views, more = await seasons_service.list_seasons(s, owner, limit=2, after=after)
            got += [v.id for v in views]
            if not more:
                break
            after = (views[-1].created_at, views[-1].id)
        assert got == expected
        views, more = await seasons_service.list_seasons(s, owner, limit=7, after=None)
        assert (len(views), more) == (7, False)
        views, more = await seasons_service.list_seasons(s, owner, limit=6, after=None)
        assert (len(views), more) == (6, True)


async def test_list_seasons_after_a_position_skips_ties_up_to_that_id_only(sm: SM) -> None:
    owner = await _user(sm, "주인")
    ids = sorted([uuid.uuid4() for _ in range(3)], key=str)
    async with sm.begin() as s:
        for i in ids:
            s.add(Season(id=i, owner_user_id=owner, title="t", reveal_at=T0, created_at=T0))
        s.add(Season(owner_user_id=owner, title="old", reveal_at=T0, created_at=T0 - US))
        s.add(Season(owner_user_id=owner, title="new", reveal_at=T0, created_at=T0 + US))
    async with sm() as s:
        views, _ = await seasons_service.list_seasons(s, owner, limit=10, after=(T0, ids[0]))
        assert [v.title for v in views] == ["t", "t", "old"]
        assert [v.id for v in views[:2]] == ids[1:]
        # 그 위치의 시즌이 없어도 된다.
        views, _ = await seasons_service.list_seasons(
            s, owner, limit=10, after=(T0, uuid.UUID(int=0))
        )
        assert [v.id for v in views[:3]] == ids


async def test_list_seasons_counts_answers_per_season_in_one_statement(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "주인")
    _, (qa1, qa2) = await _season(sm, owner, "before_reveal", "after_reveal", created_at=T0)
    _, (qb,) = await _season(sm, owner, created_at=T0 - SEC)
    await _season(sm, owner, created_at=T0 - 2 * SEC)
    for q in (qa1, qa1, qa2, qb):
        await _answer(sm, q, None, T0)
    statements.clear()
    async with sm() as s:
        views, _ = await seasons_service.list_seasons(s, owner, limit=10, after=None)
    assert [v.answer_count for v in views] == [3, 1, 0]
    assert [[q.position for q in v.questions] for v in views] == [[1, 2], [1], [1]]
    assert len(statements) == 2
    assert all("answers.body" not in st for st in statements)


async def test_list_seasons_with_no_seasons_sends_one_statement(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "주인")
    statements.clear()
    async with sm() as s:
        assert await seasons_service.list_seasons(s, owner, limit=5, after=None) == ([], False)
    assert len(statements) == 1


# ---------------------------------------------------------------- read_summary


async def test_summary_summary_counts_mine_and_participant_order(sm: SM) -> None:
    owner = await _user(sm, "주인")
    p1 = await _user(sm, "하나")
    p2 = await _user(sm, "둘")
    season, (q1, q2, q3) = await _season(
        sm, owner, "before_reveal", "before_reveal", "after_reveal"
    )
    await _answer(sm, q1, p2, T0 + 1 * SEC)
    await _answer(sm, q2, p2, T0 + 5 * SEC)
    await _answer(sm, q2, p1, T0 + 2 * SEC)
    await _answer(sm, q1, await _user(sm, "셋"), T0)
    async with sm() as s:
        result = await answering.read_summary(s, season, p1, T0)
    assert result.summary is not None
    assert [(q.question_id, q.answer_count, q.has_mine) for q in result.summary.questions] == [
        (q1, 2, False),
        (q2, 2, True),
        (q3, 0, False),
    ]
    assert [(p.nickname, p.is_me) for p in result.summary.participants] == [
        ("셋", False),
        ("둘", False),
        ("하나", True),
    ]
    assert (result.is_owner, result.participant, result.season.answer_count) == (False, True, 4)


async def test_summary_participants_with_the_same_earliest_time_follow_answer_id(sm: SM) -> None:
    owner = await _user(sm, "주인")
    a = await _user(sm, "가")
    b = await _user(sm, "나")
    season, (q,) = await _season(sm, owner)
    low, high = sorted([uuid.uuid4(), uuid.uuid4()], key=str)
    await _answer(sm, q, a, T0, answer_id=high)
    await _answer(sm, q, b, T0, answer_id=low)
    async with sm() as s:
        result = await answering.read_summary(s, season, owner, T0)
    assert result.summary is not None
    assert [p.nickname for p in result.summary.participants] == ["나", "가"]
    assert result.is_owner and not result.participant


async def test_summary_for_a_stranger_reads_no_nickname_and_has_no_summary(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "주인")
    p = await _user(sm, "하나")
    stranger = await _user(sm, "남")
    season, (q,) = await _season(sm, owner)
    await _answer(sm, q, p, T0)
    statements.clear()
    async with sm() as s:
        result = await answering.read_summary(s, season, stranger, T0)
    assert result.summary is None and result.season.answer_count == 1
    assert len(statements) == 1
    assert all("users.nickname" not in st for st in statements)


# ---------------------------------------------------------------- list_answer_page


async def test_answer_page_before_reveal_has_only_my_bodies_and_pages_by_position(sm: SM) -> None:
    owner = await _user(sm, "주인")
    me = await _user(sm, "나")
    season, (q1, q2) = await _season(sm, owner, "before_reveal", "before_reveal")
    mine = await _answer(sm, q1, me, T0 + SEC, body="내 본문")
    theirs = await _answer(sm, q2, None, T0, body="남 본문")
    later = await _answer(sm, q2, owner, T0 + 2 * SEC, body="주인 본문")
    before = season.reveal_at - US
    async with sm() as s:
        page = await answering.list_answer_page(
            s, season, me, before, question_id=None, limit=2, after=None
        )
        assert not isinstance(page, answering.Refused)
        views, more = page
        assert [(v.id, v.body, v.is_mine) for v in views] == [
            (theirs, None, False),
            (mine, "내 본문", True),
        ]
        assert more
        page = await answering.list_answer_page(
            s, season, me, before, question_id=None, limit=2, after=(T0 + SEC, mine)
        )
        assert page == (
            [AnswerView(later, q2, "n", T0 + 2 * SEC, None, False)],
            False,
        )
        # 공개 시각부터는 모든 본문.
        page = await answering.list_answer_page(
            s, season, me, season.reveal_at, question_id=q2, limit=5, after=None
        )
        assert not isinstance(page, answering.Refused)
        assert [v.body for v in page[0]] == ["남 본문", "주인 본문"]
        assert page[1] is False


async def test_answer_page_checks_the_question_before_viewability(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "주인")
    stranger = await _user(sm, "남")
    season, (q,) = await _season(sm, owner)
    _, (other_q,) = await _season(sm, owner)
    await _answer(sm, q, None, T0)
    async with sm() as s:
        for who in (owner, stranger):
            got = await answering.list_answer_page(
                s, season, who, T0, question_id=other_q, limit=5, after=None
            )
            assert got == answering.Refused("invalid_question")
        statements.clear()
        got = await answering.list_answer_page(
            s, season, stranger, T0, question_id=q, limit=5, after=None
        )
        assert got == ([], False)
        assert len(statements) == 1, "볼 수 없는 계정이면 답 행을 읽지 않는다"
        got = await answering.list_answer_page(
            s, season, owner, T0, question_id=q, limit=5, after=None
        )
        assert not isinstance(got, answering.Refused) and len(got[0]) == 1


async def test_answer_page_more_flag_is_exact_at_the_limit(sm: SM) -> None:
    owner = await _user(sm, "주인")
    season, (q,) = await _season(sm, owner)
    for i in range(3):
        await _answer(sm, q, None, T0 + i * SEC)
    async with sm() as s:
        for limit, more in ((2, True), (3, False), (4, False)):
            got = await answering.list_answer_page(
                s, season, owner, T0, question_id=None, limit=limit, after=None
            )
            assert not isinstance(got, answering.Refused)
            assert (len(got[0]), got[1]) == (min(limit, 3), more), limit


# ---------------------------------------------------------------- create_answer 검사 문장


async def test_create_answer_sends_seven_or_fewer_statements_after_login(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "주인")
    season, (q,) = await _season(sm, owner)
    statements.clear()
    async with sm.begin() as s:
        got = await answering.create_answer(
            s, season, owner, {"question_id": str(q), "body": "답"}, T0
        )
    assert isinstance(got, AnswerView)
    # 잠금, 닉네임, 검사 한 문장, INSERT.
    assert len(statements) == 4, statements


async def test_create_answer_sees_the_season_limit_and_my_earlier_answer(sm: SM) -> None:
    owner = await _user(sm, "주인")
    me = await _user(sm, "나")
    season, (q1, q2) = await _season(sm, owner, "before_reveal", "before_reveal")
    others = [uuid.uuid4() for _ in range(answering.SEASON_ANSWER_LIMIT - 1)]
    async with sm.begin() as s:
        await s.execute(insert(User), [{"id": u} for u in others])
        await s.execute(
            insert(Answer),
            [
                {
                    "id": uuid.uuid4(),
                    "question_id": q2,
                    "author_nickname": "n",
                    "user_id": u,
                    "body": "b",
                    "created_at": T0,
                }
                for u in others
            ],
        )
    async with sm.begin() as s:
        got = await answering.create_answer(
            s, season, me, {"question_id": str(q1), "body": "a"}, T0
        )
        assert isinstance(got, AnswerView)
    async with sm.begin() as s:
        got = await answering.create_answer(
            s, season, me, {"question_id": str(q1), "body": "a"}, T0
        )
        assert got == answering.Refused("already_answered")
        got = await answering.create_answer(
            s, season, me, {"question_id": str(q2), "body": "a"}, T0
        )
        assert got == answering.Refused("season_full")


async def test_create_answer_on_a_deleted_season_is_not_found(sm: SM) -> None:
    owner = await _user(sm, "주인")
    season, (q,) = await _season(sm, owner)
    async with sm.begin() as s:
        await s.execute(Season.__table__.delete().where(Season.__table__.c.id == season.id))
    async with sm.begin() as s:
        got = await answering.create_answer(
            s, season, owner, {"question_id": str(q), "body": "a"}, T0
        )
    assert got == answering.Refused("not_found")
    async with sm() as s:
        assert (await s.execute(select(Answer.id))).first() is None


async def test_create_answer_with_a_question_id_that_is_not_a_uuid_is_invalid_question(
    sm: SM,
) -> None:
    owner = await _user(sm, "주인")
    season, _ = await _season(sm, owner)
    async with sm.begin() as s:
        for raw in ("x", None, 3):
            got = await answering.create_answer(
                s, season, owner, {"question_id": raw, "body": "a"}, T0
            )
            assert got == answering.Refused("invalid_question"), raw
