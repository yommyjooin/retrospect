"""시즌 구현 세부: 넓은 Bearer 문법, 공개일 파서, 생성 횟수의 Retry-After, 정렬, advisory lock 키,
ORM `init` 이벤트, 초대 코드 충돌 재시도, 시즌 조회가 답 본문 열을 읽지 않는 것, 세션 계정 조회.

계약 동작(검사 순서, 경계, 동시성, 응답 모양)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core import locks, text
from app.core.limits import Limited
from app.db.models import Answer, AuthSession, Season, User
from app.features.auth.api import _TOKEN68_BEARER as AUTH_BEARER
from app.features.auth.api import _session_token as bearer_token
from app.features.auth.service import session_user_id
from app.features.seasons import service
from app.features.seasons.api import _season_detail as season_detail
from app.features.seasons.api import invite_season
from app.invite_codes import is_normal_form
from app.security.tokens import token_digest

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
    parsed = service._parse_reveal_at(raw)
    assert parsed == expected
    assert parsed is not None and parsed.utcoffset() == expected.utcoffset()


@pytest.mark.parametrize(
    "raw",
    ["0000-01-01T00:00:00Z", "2031-04-01T00:00:00+24:00", "2031-04-01T00:00:60Z", None, 1],
)
def test_parse_reveal_at_rejects_impossible_values(raw: object) -> None:
    assert service._parse_reveal_at(raw) is None


def test_parse_theme_distinguishes_missing_from_invalid() -> None:
    assert service._parse_theme(None) == (True, None)
    assert service._parse_theme(" \t ") == (True, None)
    assert service._parse_theme(" 나 ") == (True, "나")
    assert service._parse_theme(0) == (False, None)
    assert service._parse_theme("\x00") == (False, None)


# ---------------------------------------------------------------- 생성 횟수, 정렬, 잠금 키


def test_creation_limit_waits_for_the_earliest_creation_in_the_window() -> None:
    now = T0 + timedelta(hours=5)
    times = [T0 + i * SEC for i in range(25)]  # 한도보다 많아도(직접 넣은 행) 가장 이른 것 기준
    assert service._creation_limit(times, now) == Limited(19 * 3600)
    assert service._creation_limit(times[:19], now) is None


def test_lock_key_is_a_stable_int4() -> None:
    uid = uuid.uuid4()
    key = service._lock_key(uid)
    assert key == service._lock_key(uid)
    assert -(2**31) <= key < 2**31
    # 인증의 번호 잠금과 다른 네임스페이스(둘 다 Final 상수라 값으로 비교한다)
    assert int(locks.RETS) != int(locks.RETR)


# ---------------------------------------------------------------- 응답 모양


def test_invite_season_has_no_id_owner_visibility_or_created_at() -> None:
    unfilled = service.SeasonView(
        uuid.uuid4(), "t", None, "tree", "private", T0, T0, "K7MQXP2R", ()
    )
    with pytest.raises(
        ValueError
    ):  # #293: 단계를 채우지 않은 뷰는 조용히 틀린 값을 내보내지 않는다
        invite_season(unfilled, 3, "주인")
    v = replace(unfilled, stage="revealed")
    shown = invite_season(v, 3, "주인")
    assert shown["stage"] == "revealed"
    assert shown["invite_code"] == "K7MQ-XP2R"
    assert shown["people_count"] == 3
    assert shown["owner_nickname"] == "주인"
    assert invite_season(v, 0, None)["owner_nickname"] is None
    assert {"id", "visibility", "created_at"} & set(shown) == set()
    assert season_detail(v)["visibility"] == "private"
    assert "people_count" not in season_detail(v)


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


def _new(**kw: Any) -> service._NewSeason:
    base: dict[str, Any] = {
        "title": "t",
        "theme": None,
        "questions": (service._NewQuestion("q1"), service._NewQuestion("q2")),
        "reveal_at": T0 + timedelta(days=1),
    }
    return service._NewSeason(**{**base, **kw})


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
        assert len(calls) == service._INVITE_CODE_ATTEMPTS
        views, more = await service.list_seasons(s, owner, limit=50, after=None, now=T0)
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
        views, more = await service.list_seasons(s, owner, limit=50, after=None, now=T0)
        assert (len(views), more) == (1, False)
        got = await service.get_season(s, owner, view.id)
        assert got is not None
        assert [q.id for q in got.questions] == [q.id for q in view.questions]
        assert got.questions[0].has_answers is True  # 답이 달린 질문(#280)
        season = await service.find_by_invite_code(s, "DDDDDDDD")
        assert season is not None
        opened = await service.view_of(s, season, T0)
        assert opened.questions == view.questions  # `InviteSeason`은 `has_answers`를 읽지 않는다
    selects = [st for st in statements if st.lstrip().upper().startswith("SELECT")]
    assert selects
    for st in selects:
        assert "answers.body" not in st, st  # 답 본문 열은 읽지 않는다(`EXISTS`만, #280)
        # 답한 시즌 찾기(#257)는 `answers.user_id`·`question_id`만 쓴다. 본문 열은 읽지 않는다.
        assert "answers.body" not in st, st
        assert "answers.id" not in st, st
        assert "answers.author_nickname" not in st, st


async def test_question_rows_read_only_questions(unit_engine: AsyncEngine) -> None:
    stmt = service._question_rows([uuid.uuid4(), uuid.uuid4()], states=("visible",))
    flat = " ".join(str(stmt.compile(dialect=unit_engine.dialect)).split())
    assert "answers" not in flat, flat
    assert "JOIN" not in flat.upper(), flat
    assert flat.endswith("ORDER BY questions.season_id, questions.position"), flat


@pytest.mark.parametrize(
    ("offset", "hidden"),
    [
        (timedelta(days=-1), True),
        (timedelta(microseconds=-1), True),
        (timedelta(0), False),
        (timedelta(microseconds=1), False),
    ],
)
def test_hides_reveal_question_text_only_before_reveal(offset: timedelta, hidden: bool) -> None:
    """#137: 공개 = `now >= reveal_at`. 그 전에만 숨긴다. 시간대 표기가 달라도 결과는 같다."""
    reveal_at = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
    now = reveal_at + offset
    assert service._hides_reveal_question_text(reveal_at, now, roster_fixed_at=None) is hidden
    kst = now.astimezone(timezone(timedelta(hours=9)))
    assert service._hides_reveal_question_text(reveal_at, kst, roster_fixed_at=None) is hidden


@pytest.mark.parametrize(
    "offset",
    [timedelta(days=-1), timedelta(microseconds=-1), timedelta(0), timedelta(microseconds=1)],
)
def test_hides_reveal_question_text_matches_answers_is_revealed(offset: timedelta) -> None:
    """#137 숨기기의 공개 경계는 answers 판정 규칙(`rules.is_revealed`)과 같다.

    seasons는 answers를 import할 수 없어(기능 방향) 같은 경계를 따로 두므로 여기서 묶는다.
    """
    from app.features.answers import rules

    reveal_at = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
    now = reveal_at + offset
    hidden = service._hides_reveal_question_text(reveal_at, now, roster_fixed_at=None)
    assert hidden is (not rules.is_revealed(reveal_at=reveal_at, now=now))


def test_a_fixed_season_never_hides_the_reveal_question_text() -> None:
    """#173: 고정된 시즌은 `clock()`과 상관없이 공개라 공개일 질문 문장을 숨기지 않는다."""
    reveal_at = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
    early = reveal_at - timedelta(days=1)
    assert service._hides_reveal_question_text(reveal_at, early, roster_fixed_at=None) is True
    assert service._hides_reveal_question_text(reveal_at, early, roster_fixed_at=early) is False


def test_question_rows_hiding_changes_only_the_text_column(unit_engine: AsyncEngine) -> None:
    """#137: 숨길 때는 SELECT 목록의 글 자리만 CASE로 바뀐다. 조건·조인·순서는 같다."""
    ids = [uuid.uuid4(), uuid.uuid4()]

    def sql(hide: bool) -> str:
        stmt = service._question_rows(ids, states=("visible",), hide_reveal_text=hide)
        return " ".join(str(stmt.compile(dialect=unit_engine.dialect)).split())

    shown, hidden = sql(False), sql(True)
    assert "CASE" not in shown.upper(), shown
    assert "CASE WHEN (questions.answer_phase = " in hidden, hidden
    assert "THEN NULL ELSE questions.text END AS text" in hidden, hidden
    case = re.search(r"CASE WHEN .*? END AS text", hidden)
    assert case is not None, hidden
    assert hidden.replace(case.group(0), "questions.text AS text") == shown


async def test_views_keep_questions_per_season_and_empty_ones(sm: SM) -> None:
    owner = await _user(sm)
    three = (service._NewQuestion("a"), service._NewQuestion("b"), service._NewQuestion("c"))
    async with sm.begin() as s:
        busy = await service.create_season(s, owner, _new(questions=three), T0, lambda: "FFFFFFFF")
        quiet = await service.create_season(s, owner, _new(), T0 + SEC, lambda: "GGGGGGGG")
        bare = Season(owner_user_id=owner, title="t", reveal_at=T0, invite_code="HHHHHHHH")
        s.add(bare)
    assert isinstance(busy, service.SeasonView) and isinstance(quiet, service.SeasonView)
    async with sm.begin() as s:
        rows = [await s.get(Season, i) for i in (busy.id, quiet.id, bare.id)]
        views = {
            v.id: v for v in await service._views(s, [(r, False) for r in rows if r is not None])
        }
    assert [q.text for q in views[busy.id].questions] == ["a", "b", "c"]
    assert views[quiet.id].questions == quiet.questions
    assert views[bare.id].questions == ()


async def test_find_by_invite_code_skips_private_seasons(sm: SM) -> None:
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
        assert await service.find_by_invite_code(s, "EEEEEEEE") is None


async def test_invite_with_owner_nickname_reads_only_the_nickname_column_of_users(
    unit_engine: AsyncEngine,
) -> None:
    stmt = service._invite_with_owner_nickname("K7MQXP2R", None)
    flat = " ".join(str(stmt.compile(dialect=unit_engine.dialect)).split())
    assert "LEFT OUTER JOIN users ON users.id = seasons.owner_user_id" in flat, flat
    head = flat.split(" FROM ")[0]
    assert [c for c in head.split(", ") if c.startswith("users.")] == ["users.nickname"], flat
    assert "nickname_key" not in flat and "icon_" not in flat, flat
    assert "answers" not in flat, flat


_ICON_COLUMNS = (
    "icon_skin",
    "icon_hair_style",
    "icon_hair_color",
    "icon_headwear",
    "icon_headwear_color",
    "icon_accessory",
    "icon_accessory_color",
    "icon_outfit_color",
    "icon_scarf_color",
)


async def _owned_season(sm: SM, owner: uuid.UUID | None, code: str, **kw: Any) -> uuid.UUID:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0, invite_code=code, **kw)
        s.add(season)
        await s.flush()
        return season.id


async def test_find_invite_with_owner_nickname_gives_the_owners_current_nickname(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm)
    sid = await _owned_season(sm, owner, "JJJJJJJJ")
    async with sm.begin() as s:
        found = await service.find_invite_with_owner_nickname(s, "JJJJJJJJ")
    assert found is not None and found[0].id == sid and found[1] is None  # 닉네임 NULL
    async with sm.begin() as s:
        user = await s.get(User, owner)
        assert user is not None
        user.nickname, user.nickname_key = "Ab", "ab"
        for column in _ICON_COLUMNS:
            setattr(user, column, 0)
    statements.clear()
    async with sm.begin() as s:
        found = await service.find_invite_with_owner_nickname(s, "JJJJJJJJ")
    assert found is not None and found[0].id == sid and found[1] == "Ab"
    selects = [st for st in statements if st.lstrip().upper().startswith("SELECT")]
    assert len(selects) == 1, selects


async def test_find_invite_with_owner_nickname_handles_ownerless_and_private(sm: SM) -> None:
    owner = await _user(sm)
    ownerless = await _owned_season(sm, None, "KKKKKKKK")
    await _owned_season(sm, owner, "MMMMMMMM", visibility="private")
    async with sm.begin() as s:
        found = await service.find_invite_with_owner_nickname(s, "KKKKKKKK")
        assert found is not None and found[0].id == ownerless and found[1] is None
        assert await service.find_invite_with_owner_nickname(s, "MMMMMMMM") is None
        assert await service.find_invite_with_owner_nickname(s, "NNNNNNNN") is None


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
            _new(questions=tuple(service._NewQuestion(t) for t in ("다", "가", "나"))),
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
    assert text.has_forbidden_chars(value) is bad
    assert (service._parse_title(value) is None) is bad
