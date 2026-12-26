"""#281 구현 세부: 다이어리 커서의 바이트, 잘못된 커서를 거르는 방법, 한 문장의 모양과 순서 비교.

계약 동작(HTTP 검사 순서, 새지 않는 것, 쿼리 수)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import base64
import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st
from sqlalchemy import event, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core import http as common
from app.db.models import Answer, Question, Season, User
from app.features.answers import service

T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
ID = uuid.UUID("00112233-4455-6677-8899-aabbccddeeff")


def _raw(flag: int, micros: int, item: uuid.UUID = ID) -> str:
    data = bytes([flag]) + micros.to_bytes(8, "big", signed=True) + item.bytes
    return base64.urlsafe_b64encode(data).decode()


def test_a_diary_cursor_is_flag_microseconds_uuid_in_base64url() -> None:
    cursor = service._encode_diary_cursor(True, datetime(1970, 1, 1, 0, 0, 1, tzinfo=UTC), ID)
    assert len(cursor) == 36
    raw = base64.urlsafe_b64decode(cursor)
    assert raw[0] == 1
    assert raw[1:9] == (1_000_000).to_bytes(8, "big", signed=True)
    assert raw[9:] == ID.bytes


@given(
    deleted=st.booleans(),
    at=st.datetimes(
        min_value=datetime(1900, 1, 1),  # noqa: DTZ001 (hypothesis wants naive bounds)
        max_value=datetime(2200, 1, 1),  # noqa: DTZ001
        timezones=st.just(UTC),
    ),
    item=st.uuids(),
)
def test_a_diary_cursor_round_trips(deleted: bool, at: datetime, item: uuid.UUID) -> None:
    cursor = service._encode_diary_cursor(deleted, at, item)
    assert service._decode_diary_cursor(cursor) == (deleted, at, item)


@pytest.mark.parametrize(
    "raw",
    [
        _raw(2, 0),
        _raw(255, 0),
        _raw(0, 2**63 - 1),
        _raw(1, -(2**63)),
        common.encode_cursor(T0, ID),  # 다른 엔드포인트의 커서
        base64.urlsafe_b64encode(bytes(24)).decode(),
        base64.urlsafe_b64encode(bytes(26)).decode(),
        "!" * 36,
        "A" * 34 + "==" + "A",
        "",
    ],
    ids=[
        "flag-2",
        "flag-255",
        "max-int64",
        "min-int64",
        "other-endpoint",
        "24-bytes",
        "26-bytes",
        "not-base64url",
        "too-long",
        "empty",
    ],
)
def test_a_cursor_that_is_not_a_diary_position_is_refused(raw: str) -> None:
    assert service._decode_diary_cursor(raw) is None


@given(st.text(max_size=60))
def test_decoding_never_raises(raw: str) -> None:
    service._decode_diary_cursor(raw)


SM = async_sessionmaker[AsyncSession]


async def _seed(sm: SM) -> tuple[uuid.UUID, uuid.UUID]:
    me, other = uuid.uuid4(), uuid.uuid4()
    async with sm.begin() as s:
        s.add_all([User(id=me), User(id=other)])
        await s.flush()
        for n, owner in enumerate((me, other)):
            season = Season(owner_user_id=owner, title=f"s{n}", reveal_at=T0 + timedelta(days=n))
            s.add(season)
            await s.flush()
            question = Question(season_id=season.id, text="q", position=1)
            s.add(question)
            await s.flush()
            for uid, nick in ((me, "me"), (other, "ot")):
                s.add(
                    Answer(question_id=question.id, user_id=uid, author_nickname=nick, body=uid.hex)
                )
    return me, other


async def test_read_diary_runs_one_statement_that_never_reads_users_or_other_answers(
    sm: SM,
) -> None:
    me, other = await _seed(sm)
    seen: list[str] = []
    async with sm.begin() as s:
        engine = s.bind.sync_engine  # type: ignore[union-attr]

        def record(conn, cursor, statement, *rest):  # type: ignore[no-untyped-def]
            seen.append(statement)

        event.listen(engine, "before_cursor_execute", record)
        try:
            body = await service.read_diary(s, me, T0, limit=5, cursor=None)
        finally:
            event.remove(engine, "before_cursor_execute", record)
    assert isinstance(body, dict)
    assert len(seen) == 1
    sql = seen[0].lower()
    assert "users" not in sql
    assert "owner_user_id" not in sql
    assert sql.count("seasons.invite_code") == 1  # #544: mine 조건이 걸린 page CTE 안에서만 읽는다
    # #293: `stage`를 위해 roster_fixed_at을 page CTE에서 읽는다. 다른 금지는 그대로.
    assert sql.count("seasons.roster_fixed_at") == 1
    assert other.hex not in str(body)
    assert [a["body"] for x in body["seasons"] for a in x["answers"]] == [me.hex, me.hex]


async def test_read_diary_gives_the_display_form_of_the_invite_code_and_null_for_a_deleted_season(
    sm: SM,
) -> None:
    me, _ = await _seed(sm)
    async with sm.begin() as s:
        codes = dict(
            (await s.execute(select(Season.title, Season.invite_code).order_by(Season.title))).all()
        )
        await s.execute(update(Season).where(Season.title == "s0").values(deleted_at=T0))
    async with sm.begin() as s:
        body = await service.read_diary(s, me, T0, limit=5, cursor=None)
    assert isinstance(body, dict)
    by_title = {x["title"]: x["invite_code"] for x in body["seasons"]}
    assert by_title["s1"] == f"{codes['s1'][:4]}-{codes['s1'][4:]}"
    assert re.fullmatch(r"[A-Z0-9]{4}-[A-Z0-9]{4}", by_title["s1"])
    assert by_title["s0"] is None
    assert codes["s0"] not in str(body)


async def test_read_diary_stays_within_four_statements_with_the_invite_code(sm: SM) -> None:
    me, _ = await _seed(sm)
    seen: list[str] = []
    async with sm.begin() as s:
        engine = s.bind.sync_engine  # type: ignore[union-attr]

        def record(conn, cursor, statement, *rest):  # type: ignore[no-untyped-def]
            seen.append(statement)

        event.listen(engine, "before_cursor_execute", record)
        try:
            await service.read_diary(s, me, T0, limit=5, cursor=None)
        finally:
            event.remove(engine, "before_cursor_execute", record)
    assert len(seen) <= 4


async def test_read_diary_orders_by_reveal_at_descending_and_continues_after_the_cursor(
    sm: SM,
) -> None:
    me, _ = await _seed(sm)
    async with sm.begin() as s:
        first = await service.read_diary(s, me, T0, limit=1, cursor=None)
    assert isinstance(first, dict)
    assert [x["title"] for x in first["seasons"]] == ["s1"]
    assert isinstance(first["next_cursor"], str)
    async with sm.begin() as s:
        second = await service.read_diary(s, me, T0, limit=1, cursor=first["next_cursor"])
    assert isinstance(second, dict)
    assert [x["title"] for x in second["seasons"]] == ["s0"]
    assert second["next_cursor"] is None


async def test_read_diary_refuses_a_cursor_of_another_shape(sm: SM) -> None:
    me, _ = await _seed(sm)
    async with sm.begin() as s:
        assert (
            await service.read_diary(s, me, T0, limit=1, cursor=common.encode_cursor(T0, ID))
            == "invalid_cursor"
        )
