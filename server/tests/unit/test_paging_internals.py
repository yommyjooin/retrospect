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
from sqlalchemy import event, insert, select, text, true
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker
from starlette.datastructures import QueryParams

from app.core import http as common
from app.db.models import Answer, Question, Season, User
from app.features.accounts import service as nicknames
from app.features.answers import service as answering
from app.features.answers.service import AnswerView, Icon
from app.features.seasons import service as seasons_service
from tests.unit.icons import icon_values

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
            **({} if nickname is None else icon_values()),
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
            views, more = await seasons_service.list_seasons(s, owner, limit=2, after=after, now=T0)
            got += [v.id for v in views]
            if not more:
                break
            after = (views[-1].created_at, views[-1].id)
        assert got == expected
        views, more = await seasons_service.list_seasons(s, owner, limit=7, after=None, now=T0)
        assert (len(views), more) == (7, False)
        views, more = await seasons_service.list_seasons(s, owner, limit=6, after=None, now=T0)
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
        views, _ = await seasons_service.list_seasons(
            s, owner, limit=10, after=(T0, ids[0]), now=T0
        )
        assert [v.title for v in views] == ["t", "t", "old"]
        assert [v.id for v in views[:2]] == ids[1:]
        # 그 위치의 시즌이 없어도 된다.
        views, _ = await seasons_service.list_seasons(
            s, owner, limit=10, after=(T0, uuid.UUID(int=0)), now=T0
        )
        assert [v.id for v in views[:3]] == ids


async def test_list_seasons_reads_questions_in_one_statement_without_answers(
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
        views, _ = await seasons_service.list_seasons(s, owner, limit=10, after=None, now=T0)
    assert [[q.position for q in v.questions] for v in views] == [[1, 2], [1], [1]]
    assert len(statements) == 2
    # 답 행은 `has_answers`·`others_answered` EXISTS로만 본다(#280). 답 본문 열은 읽지 않는다.
    assert all("answers.body" not in st for st in statements), statements
    # 첫 문장이 답한 시즌을 `user_id`로 찾는다(#257). 질문 문장은 `has_answers` EXISTS로만 답을
    # 보고(#280) 답 쓴 사람(`user_id`)은 읽지 않는다. 본문 열은 위 `answers.body` 단언이 막는다.
    assert "answers.user_id" not in statements[1], statements


async def test_list_seasons_adds_answered_seasons_once_and_reads_no_questions_for_them(
    sm: SM, statements: list[str]
) -> None:
    me = await _user(sm, "나")
    boss = await _user(sm, "주인")
    own, (own_q,) = await _season(sm, me, created_at=T0)
    joined, (jq1, jq2) = await _season(
        sm, boss, "before_reveal", "after_reveal", created_at=T0 - SEC
    )
    ownerless, (oq,) = await _season(sm, None, created_at=T0 - 2 * SEC)
    gone, (gq,) = await _season(sm, boss, created_at=T0 - 3 * SEC)
    await _season(sm, boss, created_at=T0 - 4 * SEC)  # 답 없는 남의 시즌
    for q in (own_q, jq1, jq2, oq, gq):
        await _answer(sm, q, me, T0)
    async with sm.begin() as s:
        await s.execute(Season.__table__.update().where(Season.id == gone.id).values(deleted_at=T0))
    statements.clear()
    async with sm() as s:
        items, more = await seasons_service.list_seasons(s, me, limit=10, after=None, now=T0)
    assert more is False
    assert [(i.id, i.is_owner) for i in items] == [
        (own.id, True),
        (joined.id, False),
        (ownerless.id, False),
    ]
    assert [len(i.questions) for i in items] == [1, 0, 0]
    assert len(statements) == 2


async def test_list_seasons_stage_follows_reveal_at_fixed_roster_and_fourteen_days(
    sm: SM,
) -> None:
    me = await _user(sm, "나")
    day = timedelta(days=1)
    rows = {}
    for name, reveal_at, fixed in [
        ("before", T0 + day, None),
        ("at", T0, None),
        ("fixed", T0 + day, T0),
        ("edge", T0 - 14 * day, None),
        ("past", T0 - 14 * day - SEC, None),
        ("late", T0 - 14 * day + SEC, None),
    ]:
        async with sm.begin() as s:
            season = Season(
                owner_user_id=me,
                title=name,
                reveal_at=reveal_at,
                roster_fixed_at=fixed,
                created_at=T0,
            )
            s.add(season)
        rows[name] = season
    async with sm() as s:
        items, _ = await seasons_service.list_seasons(s, me, limit=10, after=None, now=T0)
    assert {i.title: i.stage for i in items} == {
        "before": "before_reveal",
        "at": "revealed",
        "fixed": "revealed",
        "edge": "past",
        "past": "past",
        "late": "revealed",
    }


async def test_list_seasons_with_no_seasons_sends_one_statement(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "주인")
    statements.clear()
    async with sm() as s:
        assert await seasons_service.list_seasons(s, owner, limit=5, after=None, now=T0) == (
            [],
            False,
        )
    assert len(statements) == 1


# ---------------------------------------------------------------- read_summary


async def test_summary_has_mine_and_people_in_nickname_key_order(
    sm: SM, statements: list[str]
) -> None:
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
    statements.clear()
    async with sm() as s:
        result = await answering.read_summary(s, season, p1, T0)
    assert len(statements) == 2, statements
    assert result.summary is not None
    assert [(q.question_id, q.has_mine) for q in result.summary.questions] == [
        (q1, False),
        (q2, True),
        (q3, False),
    ]
    # 가장 이른 답 순서(셋, 둘, 하나)가 아니라 nickname_key 순서(둘, 셋, 주인, 하나).
    assert [(p.nickname, p.is_me) for p in result.summary.participants] == [
        ("둘", False),
        ("셋", False),
        ("주인", False),
        ("하나", True),
    ]
    assert (result.is_owner, result.participant, result.people_count) == (False, True, 4)


async def test_summary_for_an_owner_who_also_answered_lists_the_owner_once(sm: SM) -> None:
    owner = await _user(sm, "주인")
    season, (q,) = await _season(sm, owner)
    await _answer(sm, q, owner, T0)
    async with sm() as s:
        result = await answering.read_summary(s, season, owner, T0)
    assert result.summary is not None
    assert [(p.nickname, p.is_me) for p in result.summary.participants] == [("주인", True)]
    assert (result.is_owner, result.participant, result.people_count) == (True, True, 1)
    assert [q.has_mine for q in result.summary.questions] == [True]


async def test_summary_for_an_owner_without_answers_or_nickname(sm: SM) -> None:
    owner = await _user(sm)
    p = await _user(sm, "하나")
    season, (q,) = await _season(sm, owner)
    async with sm() as s:
        empty = await answering.read_summary(s, season, owner, T0)
    assert empty.summary is not None and empty.summary.participants == ()
    assert (empty.is_owner, empty.participant, empty.people_count) == (True, False, 0)
    await _answer(sm, q, p, T0)
    async with sm() as s:
        result = await answering.read_summary(s, season, owner, T0)
        assert await answering.people_count(s, season, now=T0) == 1
    assert result.summary is not None
    assert [(x.nickname, x.is_me) for x in result.summary.participants] == [("하나", False)]
    # 함께한 사람 행이 있어도 주인은 답이 없으므로 참여자가 아니고 has_mine도 없다.
    assert (result.is_owner, result.participant, result.people_count) == (True, False, 1)
    assert [x.has_mine for x in result.summary.questions] == [False]


async def test_summary_of_an_ownerless_season_counts_participants_only(sm: SM) -> None:
    p = await _user(sm, "하나")
    stranger = await _user(sm, "남")
    season, (q1, q2) = await _season(sm, None, "before_reveal", "before_reveal")
    await _answer(sm, q1, p, T0)
    await _answer(sm, q2, p, T0 + SEC)
    async with sm() as s:
        mine = await answering.read_summary(s, season, p, T0)
        other = await answering.read_summary(s, season, stranger, T0)
        assert await answering.people_count(s, season, now=T0) == 1
    assert mine.summary is not None
    assert [(x.nickname, x.is_me) for x in mine.summary.participants] == [("하나", True)]
    assert (mine.is_owner, mine.participant, mine.people_count) == (False, True, 1)
    assert (other.is_owner, other.participant, other.summary, other.people_count) == (
        False,
        False,
        None,
        1,
    )


async def test_people_count_of_a_season_without_answers_is_the_owner_with_a_nickname(
    sm: SM, statements: list[str]
) -> None:
    named = await _user(sm, "주인")
    season, _ = await _season(sm, named)
    bare, _ = await _season(sm, await _user(sm))
    statements.clear()
    async with sm() as s:
        assert await answering.people_count(s, season, now=T0) == 1
        assert await answering.people_count(s, bare, now=T0) == 0
    assert len(statements) == 2
    assert all("answers.body" not in st for st in statements)


def test_together_finds_users_by_pk_with_any_array(unit_engine: AsyncEngine) -> None:
    # 성능 회귀 방지: 조인으로 되돌아가면 users 전체 읽기 계획이 나온다(#76 db-reviewer 3c).
    for owner in (uuid.uuid4(), None):
        season = Season(id=uuid.uuid4(), owner_user_id=owner)
        stmt = answering._together(season, Answer.user_id.expression, true())
        flat = " ".join(str(stmt.compile(dialect=unit_engine.dialect)).split())
        assert "users.id = ANY (array((SELECT" in flat, flat


async def test_viewer_facts_for_a_stranger_have_no_person_rows_only_the_count(sm: SM) -> None:
    owner = await _user(sm, "주인")
    p = await _user(sm, "하나")
    stranger = await _user(sm, "남")
    season, (q,) = await _season(sm, owner)
    await _answer(sm, q, p, T0)
    async with sm() as s:
        rows = (await s.execute(answering._viewer_facts(season, stranger, False, False))).all()
        owner_rows = (await s.execute(answering._viewer_facts(season, owner, True, False))).all()
    # 볼 수 없는 계정: 닉네임이 결과 행에 없다. 수 한 행뿐.
    assert [(r.kind, r.question_id, r.nickname, r.nickname_key, r.is_me, r.n) for r in rows] == [
        ("count", None, None, None, None, 2)
    ]
    # 볼 수 있는 계정(주인): 수 행이 없고 사람 행만.
    assert sorted((r.kind, r.nickname, r.is_me, r.n) for r in owner_rows) == [
        ("person", "주인", True, None),
        ("person", "하나", False, None),
    ]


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
    assert (result.summary, result.people_count, result.participant) == (None, 2, False)
    assert len(statements) == 2


# 정렬 (DB 없음): `nickname_key` 코드 포인트 오름차순. 닉네임 그대로가 아니라 키로 정렬한다.
_ICON = Icon(0, 0, 0, 0, 0, 0, 0, 0, 0)
_NAMES = ["🎄트리", "하늘", "Zeta", "가나다", "❤b", "alpha", "9lives", "❤\ufe0fa", "Éclair", "éa"]


def test_people_are_sorted_by_nickname_key_code_points() -> None:
    people = [(n, nicknames.nickname_key_of(n), _ICON, n == "하늘") for n in _NAMES]
    got = answering._by_nickname_key(people)
    assert [p.nickname for p in got] == [
        "9lives",
        "alpha",
        "Zeta",
        "éa",
        "Éclair",
        "❤\ufe0fa",
        "❤b",
        "가나다",
        "하늘",
        "🎄트리",
    ]
    assert [p.is_me for p in got] == [p.nickname == "하늘" for p in got]


def test_people_are_sorted_by_the_given_key_not_by_the_nickname() -> None:
    # 닉네임 순서와 키 순서가 반대인 입력: 키를 따른다.
    got = answering._by_nickname_key([("가", "b", _ICON, False), ("나", "a", _ICON, True)])
    assert [(p.nickname, p.is_me) for p in got] == [("나", True), ("가", False)]
    assert answering._by_nickname_key([]) == ()


# ---------------------------------------------------------------- list_answer_page


def _plain(page: Any) -> tuple[list[tuple[Any, ...]], bool]:
    """페이지의 답을 아이콘 없는 튜플로(아이콘 값은 `_user`가 정한다)."""
    assert not isinstance(page, answering.Refused)
    views, more = page
    return [
        (v.id, v.question_id, v.author_nickname, v.created_at, v.body, v.is_mine) for v in views
    ], more


async def test_answer_page_before_reveal_has_only_my_rows_and_pages_among_them(sm: SM) -> None:
    owner = await _user(sm, "주인")
    me = await _user(sm, "나")
    season, (q1, q2, q3) = await _season(sm, owner, *["before_reveal"] * 3)
    theirs = await _answer(sm, q2, None, T0, body="남 본문")
    mine = await _answer(sm, q1, me, T0 + SEC, body="내 본문")
    mine2 = await _answer(sm, q3, me, T0 + 3 * SEC, body="내 둘째")
    later = await _answer(sm, q2, owner, T0 + 2 * SEC, body="주인 본문")
    last = await _answer(sm, q1, None, T0 + 4 * SEC, body="남 마지막")
    before = season.reveal_at - US
    async with sm() as s:
        page = await answering.list_answer_page(
            s, season, me, before, question_id=None, limit=1, after=None
        )
        assert _plain(page) == ([(mine, q1, "n", T0 + SEC, "내 본문", True)], True)
        # 남은 것이 남의 답뿐이면 더 없다.
        page = await answering.list_answer_page(
            s, season, me, before, question_id=None, limit=1, after=(T0 + SEC, mine)
        )
        assert _plain(page) == ([(mine2, q3, "n", T0 + 3 * SEC, "내 둘째", True)], False)
        # 주인도 공개 전에는 자기 답만.
        page = await answering.list_answer_page(
            s, season, owner, before, question_id=None, limit=5, after=None
        )
        assert _plain(page) == ([(later, q2, "n", T0 + 2 * SEC, "주인 본문", True)], False)
        # 공개 시각부터는 모든 답과 본문.
        page = await answering.list_answer_page(
            s, season, me, season.reveal_at, question_id=None, limit=10, after=None
        )
        assert not isinstance(page, answering.Refused)
        assert [(v.id, v.body, v.is_mine) for v in page[0]] == [
            (theirs, "남 본문", False),
            (mine, "내 본문", True),
            (later, "주인 본문", False),
            (mine2, "내 둘째", True),
            (last, "남 마지막", False),
        ]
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
        # #176: 볼 수 없는 계정도 자기 답은 받으므로 답 문장을 읽는다(범위는 내 답뿐이라 0행).
        assert len(statements) == 2
        got = await answering.list_answer_page(
            s, season, owner, season.reveal_at, question_id=q, limit=5, after=None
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
                s, season, owner, season.reveal_at, question_id=None, limit=limit, after=None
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
    assert isinstance(got, tuple) and isinstance(got[0], AnswerView)
    assert got[1] == "before_reveal"  # 검사 문장에서 읽은 질문 종류(answer_written 이벤트 값)
    # 잠금, 닉네임, 시즌 행 잠금, 잠근 뒤의 검사 한 문장(#280), INSERT.
    assert len(statements) == 5, statements


async def test_create_answer_sees_the_season_limit_and_my_earlier_answer(sm: SM) -> None:
    owner = await _user(sm, "주인")
    me = await _user(sm, "나")
    season, (q1, q2) = await _season(sm, owner, "before_reveal", "before_reveal")
    others = [uuid.uuid4() for _ in range(answering._SEASON_ANSWER_LIMIT - 1)]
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
        assert isinstance(got, tuple) and isinstance(got[0], AnswerView)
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
