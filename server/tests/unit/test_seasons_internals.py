"""시즌 구현 세부: 넓은 Bearer 문법, 공개일 파서, 생성 횟수의 Retry-After, 정렬, advisory lock 키,
ORM `init` 이벤트, 초대 코드 충돌 재시도, 시즌 조회가 답 본문 열을 읽지 않는 것, 세션 계정 조회.

계약 동작(검사 순서, 경계, 동시성, 응답 모양)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.api.auth import _BEARER as AUTH_BEARER
from app.api.common import bearer_token
from app.api.seasons import invite_season, season_detail
from app.db.models import Answer, AuthSession, Season, User
from app.invite_codes import is_normal_form
from app.security.tokens import token_digest
from app.services import auth as auth_service
from app.services import seasons as service
from app.services.auth import Limited, session_user_id

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
SEC = timedelta(seconds=1)


# ---------------------------------------------------------------- Bearer 문법


@pytest.mark.parametrize(
    ("header", "token"),
    [
        ("Bearer abc", "abc"),
        ("bEaReR    x", "x"),
        ("Bearer !!!", "!!!"),
        ("Bearer a b", "a b"),
        ("Bearer", None),
        ("Bearer ", None),
        ("Bearerabc", None),
        ("Basic eDp5", None),
        ("Token abc", None),
        (" Bearer abc", None),
    ],
)
def test_seasons_bearer_grammar_accepts_any_non_space_token(header: str, token: str | None) -> None:
    assert bearer_token(header) == token


def test_seasons_bearer_grammar_is_wider_than_the_auth_router_without_changing_it() -> None:
    # auth 라우터는 token68만 받는다(그대로 둔다). seasons는 공백 아닌 글자면 형식이 맞다.
    assert AUTH_BEARER.fullmatch("Bearer !!!") is None
    assert bearer_token("Bearer !!!") == "!!!"
    assert bearer_token(None) is None


# ---------------------------------------------------------------- 공개일 파서


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2031-04-01T00:00:00.5Z", datetime(2031, 4, 1, 0, 0, 0, 500000, tzinfo=UTC)),
        ("2031-04-01T00:00:00.000050Z", datetime(2031, 4, 1, 0, 0, 0, 50, tzinfo=UTC)),
        ("2031-04-01T00:00:00-00:00", datetime(2031, 4, 1, tzinfo=UTC)),
        (
            "2031-04-01T00:00:00+05:45",
            datetime(2031, 4, 1, tzinfo=timezone(timedelta(hours=5, minutes=45))),
        ),
        ("0001-01-01T00:00:00Z", datetime(1, 1, 1, tzinfo=UTC)),
    ],
)
def test_parse_reveal_at_reads_fraction_and_offsets(raw: str, expected: datetime) -> None:
    parsed = service.parse_reveal_at(raw)
    assert parsed == expected
    assert parsed is not None and parsed.utcoffset() == expected.utcoffset()


@pytest.mark.parametrize(
    "raw",
    ["0000-01-01T00:00:00Z", "2031-04-01T00:00:00+24:00", "2031-04-01T00:00:60Z", None, 1],
)
def test_parse_reveal_at_rejects_impossible_values(raw: object) -> None:
    assert service.parse_reveal_at(raw) is None


def test_parse_theme_distinguishes_missing_from_invalid() -> None:
    assert service.parse_theme(None) == (True, None)
    assert service.parse_theme(" \t ") == (True, None)
    assert service.parse_theme(" 나 ") == (True, "나")
    assert service.parse_theme(0) == (False, None)
    assert service.parse_theme("\x00") == (False, None)


# ---------------------------------------------------------------- 생성 횟수, 정렬, 잠금 키


def test_creation_limit_waits_for_the_earliest_creation_in_the_window() -> None:
    now = T0 + timedelta(hours=5)
    times = [T0 + i * SEC for i in range(25)]  # 한도보다 많아도(직접 넣은 행) 가장 이른 것 기준
    assert service.creation_limit(times, now) == Limited(19 * 3600)
    assert service.creation_limit(times[:19], now) is None


def test_newest_first_breaks_ties_by_id_string() -> None:
    def view(created: datetime, sid: uuid.UUID) -> service.SeasonView:
        return service.SeasonView(sid, "t", None, "tree", "link", T0, created, "AAAAAAAA", (), 0)

    ids = sorted((uuid.uuid4() for _ in range(5)), key=str)
    views = [view(T0, ids[3]), view(T0 + SEC, ids[4]), view(T0, ids[0]), view(T0, ids[2])]
    assert [v.id for v in service.newest_first(views)] == [ids[4], ids[0], ids[2], ids[3]]


def test_lock_key_is_a_stable_int4() -> None:
    uid = uuid.uuid4()
    key = service.lock_key(uid)
    assert key == service.lock_key(uid)
    assert -(2**31) <= key < 2**31
    # 인증의 번호 잠금과 다른 네임스페이스(둘 다 Final 상수라 값으로 비교한다)
    assert int(service.SEASON_LOCK_NAMESPACE) != int(auth_service.ADVISORY_LOCK_NAMESPACE)


# ---------------------------------------------------------------- 응답 모양


def test_invite_season_has_no_id_owner_visibility_or_created_at() -> None:
    v = service.SeasonView(uuid.uuid4(), "t", None, "tree", "private", T0, T0, "K7MQXP2R", (), 3)
    shown = invite_season(v)
    assert shown["invite_code"] == "K7MQ-XP2R"
    assert {"id", "visibility", "created_at"} & set(shown) == set()
    assert season_detail(v)["visibility"] == "private"


# ---------------------------------------------------------------- ORM init 이벤트


def test_init_event_fills_only_a_missing_invite_code() -> None:
    owner = uuid.uuid4()
    filled = Season(owner_user_id=owner, title="t", reveal_at=T0)
    assert is_normal_form(filled.invite_code)
    explicit_none = Season(owner_user_id=owner, title="t", reveal_at=T0, invite_code=None)
    assert explicit_none.invite_code is None
    given = Season(owner_user_id=owner, title="t", reveal_at=T0, invite_code="K7MQXP2R")
    assert given.invite_code == "K7MQXP2R"


# ---------------------------------------------------------------- DB


async def _user(sm: SM) -> uuid.UUID:
    async with sm.begin() as s:
        user = User()
        s.add(user)
        await s.flush()
        return user.id


def _new(**kw: Any) -> service.NewSeason:
    base: dict[str, Any] = {
        "title": "t",
        "theme": None,
        "questions": (service.NewQuestion("q1"), service.NewQuestion("q2")),
        "reveal_at": T0 + timedelta(days=1),
    }
    return service.NewSeason(**{**base, **kw})


async def test_a_code_taken_earlier_in_the_same_transaction_is_retried(sm: SM) -> None:
    owner = await _user(sm)
    codes = iter(["AAAAAAAA", "AAAAAAAA", "BBBBBBBB"])
    async with sm.begin() as s:
        first = await service.create_season(s, owner, _new(), T0, lambda: next(codes))
        second = await service.create_season(s, owner, _new(), T0, lambda: next(codes))
    assert isinstance(first, service.SeasonView) and first.invite_code == "AAAAAAAA"
    assert isinstance(second, service.SeasonView) and second.invite_code == "BBBBBBBB"


async def test_exhausted_codes_insert_nothing_and_stop_after_five_calls(sm: SM) -> None:
    owner = await _user(sm)
    async with sm.begin() as s:
        taken = await service.create_season(s, owner, _new(), T0, lambda: "CCCCCCCC")
    assert isinstance(taken, service.SeasonView)
    calls: list[str] = []

    def same() -> str:
        calls.append("CCCCCCCC")
        return "CCCCCCCC"

    async with sm.begin() as s:
        result = await service.create_season(s, owner, _new(), T0, same)
        assert isinstance(result, service.CodesExhausted)
        assert len(calls) == service.INVITE_CODE_ATTEMPTS
        views, more = await service.list_seasons(s, owner, limit=50, after=None)
        assert (len(views), more) == (1, False)


@pytest.fixture
def statements(unit_engine: AsyncEngine) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", record)
    yield seen
    event.remove(unit_engine.sync_engine, "before_cursor_execute", record)


async def test_season_reads_never_select_the_answer_body_column(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm)
    async with sm.begin() as s:
        view = await service.create_season(s, owner, _new(), T0, lambda: "DDDDDDDD")
    assert isinstance(view, service.SeasonView)
    async with sm.begin() as s:
        s.add(
            Answer(
                question_id=view.questions[0].id,
                author_nickname="n",
                user_id=owner,
                body="비밀",
            )
        )
    statements.clear()
    async with sm.begin() as s:
        views, more = await service.list_seasons(s, owner, limit=50, after=None)
        assert (len(views), more) == (1, False)
        got = await service.get_season(s, owner, view.id)
        assert got is not None and got.answer_count == 1
        opened = await service.open_by_invite_code(s, "DDDDDDDD")
        assert opened is not None and opened.answer_count == 1
    selects = [st for st in statements if st.lstrip().upper().startswith("SELECT")]
    assert selects
    for st in selects:
        assert "answers.body" not in st, st


async def test_tally_rows_counts_answers_per_question_with_a_correlated_subquery(
    unit_engine: AsyncEngine,
) -> None:
    # LEFT JOIN + GROUP BY는 시즌이 많을 때 answers 전체 Seq Scan으로 간다(#44 db-reviewer F1).
    stmt = service._tally_rows([uuid.uuid4(), uuid.uuid4()])
    sql = str(stmt.compile(dialect=unit_engine.dialect))
    flat = " ".join(sql.split())
    assert "JOIN" not in flat.upper(), flat
    assert "GROUP BY" not in flat.upper(), flat
    assert flat.count("FROM answers") == 1, flat
    assert "(SELECT count(*) AS count_1 FROM answers WHERE answers.question_id = questions.id)" in (
        flat
    ), flat
    assert flat.endswith("ORDER BY questions.season_id, questions.position"), flat
    assert "answers.body" not in flat, flat


async def test_views_sum_question_counts_per_season_and_keep_empty_ones(sm: SM) -> None:
    owner = await _user(sm)
    three = (service.NewQuestion("a"), service.NewQuestion("b"), service.NewQuestion("c"))
    async with sm.begin() as s:
        busy = await service.create_season(s, owner, _new(questions=three), T0, lambda: "FFFFFFFF")
        quiet = await service.create_season(s, owner, _new(), T0 + SEC, lambda: "GGGGGGGG")
        bare = Season(owner_user_id=owner, title="t", reveal_at=T0, invite_code="HHHHHHHH")
        s.add(bare)
    assert isinstance(busy, service.SeasonView) and isinstance(quiet, service.SeasonView)
    per_question = {busy.questions[0].id: 3, busy.questions[2].id: 1, quiet.questions[1].id: 2}
    writers = [await _user(sm) for _ in range(max(per_question.values()))]
    async with sm.begin() as s:
        for qid, n in per_question.items():
            for writer in writers[:n]:
                s.add(Answer(question_id=qid, author_nickname="n", user_id=writer, body="b"))
    async with sm.begin() as s:
        got = await service.get_season(s, owner, busy.id)
        rows = [await s.get(Season, i) for i in (busy.id, quiet.id, bare.id)]
        views = {v.id: v for v in await service._views(s, [r for r in rows if r is not None])}
    assert got is not None and got.answer_count == 4
    assert [v.answer_count for v in (views[busy.id], views[quiet.id], views[bare.id])] == [4, 2, 0]
    assert [q.text for q in views[busy.id].questions] == ["a", "b", "c"]
    assert views[bare.id].questions == ()


async def test_open_by_invite_code_skips_private_seasons(sm: SM) -> None:
    owner = await _user(sm)
    async with sm.begin() as s:
        s.add(
            Season(
                owner_user_id=owner,
                title="t",
                reveal_at=T0,
                visibility="private",
                invite_code="EEEEEEEE",
            )
        )
    async with sm.begin() as s:
        assert await service.open_by_invite_code(s, "EEEEEEEE") is None


async def test_session_user_id_honours_expiry(sm: SM) -> None:
    owner = await _user(sm)
    async with sm.begin() as s:
        s.add(
            AuthSession(
                user_id=owner,
                token_hash=token_digest("tok"),
                created_at=T0,
                expires_at=T0 + SEC,
            )
        )
    async with sm.begin() as s:
        assert await session_user_id(s, "tok", T0) == owner
        assert await session_user_id(s, "tok", T0 + SEC) is None
        assert await session_user_id(s, "other", T0) is None


async def test_questions_get_positions_in_array_order(sm: SM) -> None:
    owner = await _user(sm)
    async with sm.begin() as s:
        view = await service.create_season(
            s,
            owner,
            _new(questions=tuple(service.NewQuestion(t) for t in ("다", "가", "나"))),
            T0,
            lambda: "FFFFFFFF",
        )
    assert isinstance(view, service.SeasonView)
    async with sm.begin() as s:
        got = await service.get_season(s, owner, view.id)
    assert got is not None
    assert [(q.position, q.text) for q in got.questions] == [(1, "다"), (2, "가"), (3, "나")]
    assert {q.id for q in got.questions} == {q.id for q in view.questions}


@pytest.mark.parametrize(
    ("value", "bad"),
    [
        ("가나", False),
        (chr(0x1F384), False),  # 정상 쌍은 json.loads 뒤 코드 포인트 하나
        (chr(0xD7FF) + chr(0xE000), False),  # 서로게이트 범위 바로 밖
        ("\x00", True),
        (chr(0xD800), True),
        (chr(0xDFFF), True),
        ("가" + chr(0xDC00) + "나", True),
    ],
)
def test_forbidden_chars_are_nul_and_lone_surrogates(value: str, bad: bool) -> None:
    assert service.has_forbidden_chars(value) is bad
    assert (service.parse_title(value) is None) is bad
