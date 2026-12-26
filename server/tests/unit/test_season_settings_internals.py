"""시즌 설정(#172) 구현 세부: 선택지 데이터와 다른 값 목록의 일치, 선택 값 파서, `question_set` ORM
기본값, 잠그는 문장의 모양(FOR UPDATE / FOR KEY SHARE, 본문 열 없음), 혼자 시즌 판정, 코드 정규화.

계약 동작(검사 순서, 경계, 동시성, 응답 모양)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import Uuid, literal, select
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db import models
from app.db.models import Answer, Question, Season, User
from app.features.answers import service as answering
from app.features.seasons import api as seasons_api
from app.features.seasons import rules, service

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
SID = uuid.UUID("01900000-0000-7000-8000-000000000001")
UID = uuid.UUID("01900000-0000-7000-8000-000000000002")


def _sql(stmt: Any) -> str:
    dialect = postgresql.dialect()  # type: ignore[no-untyped-call]
    return " ".join(str(stmt.compile(dialect=dialect)).split())


# ---------------------------------------------------------------- 선택지 데이터


def test_option_keys_are_exactly_the_question_sets_the_database_allows() -> None:
    keys = [o["key"] for o in seasons_api._SEASON_OPTIONS["question_sets"]]
    assert keys == list(models._QUESTION_SETS)


def test_available_options_are_exactly_the_question_sets_a_new_season_accepts() -> None:
    available = [o["key"] for o in seasons_api._SEASON_OPTIONS["question_sets"] if o["available"]]
    assert available == list(service._CHOOSABLE_QUESTION_SETS)
    assert set(service._CHOOSABLE_QUESTION_SETS) <= set(models._QUESTION_SETS)


def test_every_option_sentence_passes_the_new_season_question_parser() -> None:
    for option in seasons_api._SEASON_OPTIONS["question_sets"]:
        assert len(option["questions"]) <= seasons_api._SET_QUESTIONS_MAX
        for item in option["questions"]:
            parsed = service._parse_question(item)  # `{"text", "zone"}` 객체 항목(#295)
            assert parsed is not None and parsed.text == item["text"], item
            assert parsed.zone == item["zone"], item
        reveal = option["reveal_question"]
        if reveal is not None:
            parsed = service._parse_question({"text": reveal, "answer_phase": "after_reveal"})
            assert parsed is not None and parsed.text == reveal, reveal


def test_unavailable_options_have_no_sentences() -> None:
    for option in seasons_api._SEASON_OPTIONS["question_sets"]:
        if not option["available"]:
            assert option["questions"] == [] and option["reveal_question"] is None


def test_the_options_body_is_built_once_from_the_table() -> None:
    import json

    assert json.loads(seasons_api._SEASON_OPTIONS_BODY) == seasons_api._SEASON_OPTIONS


def test_choosable_visibilities_are_allowed_by_the_database() -> None:
    assert set(service._CHOOSABLE_VISIBILITIES) == {"link", "private"}
    assert set(service._CHOOSABLE_VISIBILITIES) <= set(models.VISIBILITIES)


# ---------------------------------------------------------------- 선택 값 파서


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, "d"),
        ("a", "a"),
        ("b", "b"),
        ("c", None),
        ("A", None),
        (" a", None),
        ("", None),
        (1, None),
        (True, None),
        (["a"], None),
        ({"a": 1}, None),
    ],
)
def test_parse_choice(raw: object, expected: str | None) -> None:
    assert service._parse_choice(raw, ("a", "b"), "d") == expected


def _body(**kw: Any) -> dict[str, Any]:
    return {
        "title": "t",
        "questions": ["q"],
        "reveal_at": (T0 + timedelta(days=1)).isoformat(),
        **kw,
    }


def test_new_season_defaults_are_link_and_custom() -> None:
    new = service.parse_new_season(_body(), T0)
    assert isinstance(new, service._NewSeason)
    assert (new.visibility, new.question_set) == ("link", "custom")


def test_new_season_checks_visibility_before_question_set() -> None:
    got = service.parse_new_season(_body(visibility="public", question_set="x"), T0)
    assert got == service.Invalid("invalid_visibility")
    got = service.parse_new_season(_body(visibility="private", question_set="x"), T0)
    assert got == service.Invalid("invalid_question_set")


def test_new_season_checks_reveal_at_before_visibility() -> None:
    got = service.parse_new_season(_body(reveal_at="x", visibility="public"), T0)
    assert got == service.Invalid("invalid_reveal_at")


# ---------------------------------------------------------------- ORM 기본값


def test_orm_season_without_question_set_is_custom_before_flush() -> None:
    season = Season(owner_user_id=UID, title="t", reveal_at=T0)
    assert season.question_set == "custom"


def test_orm_season_keeps_an_explicit_none_and_value() -> None:
    assert Season(title="t", reveal_at=T0, question_set=None).question_set is None
    assert Season(title="t", reveal_at=T0, question_set="year_end").question_set == "year_end"


def test_question_set_type_passes_none_through_as_null() -> None:
    column = Season.__table__.c.question_set
    assert column.type.should_evaluate_none is True
    assert column.nullable is False
    assert column.server_default is not None


async def test_orm_none_question_set_is_an_insert_with_null(sm: SM) -> None:
    from sqlalchemy import event
    from sqlalchemy.exc import IntegrityError

    statements: list[tuple[str, Any]] = []
    engine = sm.kw["bind"]

    def capture(conn: Any, cursor: Any, statement: str, params: Any, *_: Any) -> None:
        statements.append((statement, params))

    event.listen(engine.sync_engine, "before_cursor_execute", capture)
    try:
        async with sm() as session:
            session.add(Season(title="t", reveal_at=T0, question_set=None))
            with pytest.raises(IntegrityError):
                await session.flush()
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", capture)
    inserts = [s for s, _ in statements if s.startswith("INSERT INTO seasons")]
    assert inserts and "question_set" in inserts[0]


# ---------------------------------------------------------------- 잠그는 문장의 모양


def test_settings_lock_statement_locks_only_the_season_row_for_update() -> None:
    sql = _sql(service._locked_season(SID, UID))
    assert sql.endswith("FOR UPDATE OF seasons"), sql
    assert "JOIN" not in sql  # 질문·답은 잠근 뒤의 별도 문장으로 읽는다(#280)
    assert "seasons.owner_user_id" in sql.split(" WHERE ")[1]
    assert "answers" not in sql


def test_others_answered_reads_no_answer_body() -> None:
    sql = _sql(select(service._others_in(literal(SID, Uuid), literal(UID, Uuid))))
    assert "EXISTS" in sql
    assert "answers.user_id != " in sql
    assert "answers.body" not in sql


async def _season_with_question(sm: SM, owner: uuid.UUID, code: str) -> tuple[uuid.UUID, uuid.UUID]:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0, invite_code=code)
        s.add(season)
        await s.flush()
        question = Question(season_id=season.id, text="q", position=1)
        s.add(question)
        await s.flush()
        return season.id, question.id


async def _user(sm: SM) -> uuid.UUID:
    async with sm.begin() as s:
        user = User()
        s.add(user)
        await s.flush()
        return user.id


async def _answer(sm: SM, question_id: uuid.UUID, user_id: uuid.UUID) -> None:
    async with sm.begin() as s:
        s.add(Answer(question_id=question_id, user_id=user_id, author_nickname="n", body="b"))


async def test_others_answered_counts_only_this_seasons_answers_by_other_accounts(sm: SM) -> None:
    # 다른 시즌의 남의 답, 이 시즌의 주인 답은 세지 않는다(시즌 조건·조인 조건, 뮤턴트 #172).
    owner, other = await _user(sm), await _user(sm)
    mine, q_mine = await _season_with_question(sm, owner, "AAAAAAAA")
    theirs, q_theirs = await _season_with_question(sm, other, "BBBBBBBB")
    await _answer(sm, q_mine, owner)
    await _answer(sm, q_theirs, other)

    async def others(season_id: uuid.UUID, owner_id: uuid.UUID) -> bool:
        async with sm() as s:
            return bool(
                await s.scalar(
                    select(service._others_in(literal(season_id, Uuid), literal(owner_id, Uuid)))
                )
            )

    assert await others(mine, owner) is False
    assert await others(theirs, other) is False
    await _answer(sm, q_mine, other)
    assert await others(mine, owner) is True
    assert await others(theirs, other) is False


def test_answer_lock_statement_is_for_key_share_of_the_season_row() -> None:
    sql = _sql(answering._locked_season(SID))
    assert sql.startswith(
        "SELECT seasons.reveal_at, seasons.visibility, seasons.owner_user_id, "
        "seasons.roster_fixed_at, seasons.closed_at, seasons.past_season_interval FROM seasons"
    ), sql
    assert sql.endswith("FOR KEY SHARE OF seasons"), sql


@pytest.mark.parametrize(
    ("visibility", "owner", "hidden"),
    [
        ("link", None, False),
        ("link", UID, False),
        ("public", uuid.uuid4(), False),
        ("private", UID, False),
        ("private", uuid.uuid4(), True),
        ("private", None, True),
    ],
)
def test_hidden_from(visibility: str, owner: uuid.UUID | None, hidden: bool) -> None:
    row = SimpleNamespace(visibility=visibility, owner_user_id=owner)
    assert answering._hidden_from(row, UID) is hidden


def test_open_to_without_viewer_is_only_link_and_public() -> None:
    # 지운 시즌(#176)은 두 경우 모두 거른다.
    assert _sql(service._open_to(None)) == (
        "seasons.visibility IN (__[POSTCOMPILE_visibility_1]) AND seasons.deleted_at IS NULL"
    )
    with_viewer = _sql(service._open_to(UID))
    assert " OR seasons.owner_user_id = " in with_viewer
    assert with_viewer.endswith(" AND seasons.deleted_at IS NULL")


@pytest.mark.parametrize(
    ("code", "normal"),
    [("K7MQXP2R", "K7MQXP2R"), ("k7mq-xp2r", "K7MQXP2R"), ("", None), ("nope", None)],
)
def test_finder_code_normalization(code: str, normal: str | None) -> None:
    assert service._normal(code) == normal


# ---------------------------------------------------------------- 계산 시각


def test_season_detail_uses_the_rules_for_computed_times() -> None:
    view = service.SeasonView(
        id=SID,
        title="t",
        theme=None,
        object_type="tree",
        visibility="private",
        reveal_at=T0,
        created_at=T0 - timedelta(days=1),
        invite_code="K7MQXP2R",
        questions=(),
        question_set="relationship",
    )
    body = seasons_api._season_detail(view)
    assert body["question_set"] == "relationship"
    assert body["visibility"] == "private"
    assert datetime.fromisoformat(body["contribute_closes_at"]) == rules.contribute_closes_at(
        T0, None
    )
    assert datetime.fromisoformat(body["past_season_at"]) == rules.past_season_at(T0)
    assert list(body) == [
        "id",
        "title",
        "theme",
        "object_type",
        "visibility",
        "question_set",
        "reveal_at",
        "contribute_closes_at",
        "past_season_at",
        "created_at",
        "invite_code",
        "questions",
        "closed",
        "others_answered",
    ]


# ---------------------------------------------------------------- 혼자 시즌과 연출 본 기록


async def test_reveal_seen_in_a_private_season_is_only_for_its_owner(sm: SM) -> None:
    # 연출 본 기록도 잠금 아래 다시 읽은 열람 범위로 혼자 시즌을 판단한다(`_hidden_from`).
    owner, other = await _user(sm), await _user(sm)
    season_id, _ = await _season_with_question(sm, owner, "CCCCCCCC")
    async with sm.begin() as s:
        season = await s.get(Season, season_id)
        assert season is not None
        season.visibility = "private"
    after = T0 + timedelta(seconds=1)

    async with sm.begin() as s:
        season = await s.get(Season, season_id)
        assert season is not None
        refused = await answering.record_reveal_seen(s, season, other, after)
    assert refused == answering.Refused("not_found")

    async with sm.begin() as s:
        season = await s.get(Season, season_id)
        assert season is not None
        recorded = await answering.record_reveal_seen(s, season, owner, after)
    assert recorded == (after, True)
