"""계약: `docs/architecture/contracts/seasons.md` "데이터"와 server-foundation `Season.invite_code`.

- `Season.invite_code`: NOT NULL, UNIQUE, CHECK로 정규형(정확히 8글자, 글자 집합 안)만 허용.
  위반은 `sqlalchemy.exc.IntegrityError`.
- ORM으로 `Season`을 만들 때 `invite_code`를 생략하면 `generate_invite_code()` 값으로 채워진다.
- 마이그레이션 `0004`는 이미 있는 시즌 행마다 서로 다른 정규형 코드를 채운 뒤 제약을 건다.
  `downgrade`는 열과 제약을 지운다.

마이그레이션 리비전 id는 `server/README.md`의 규칙(`--rev-id 0004`)대로 `0003`, `0004`라고 본다.
"""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.models import Season, User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    INVITE_ALPHABET,
    KST,
    Factory,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)

REVEAL = datetime(2026, 12, 25, 0, 0, tzinfo=KST)
CANONICAL = re.compile(f"^[{INVITE_ALPHABET}]{{8}}$")
SEASONS = Season.__table__.name
USERS = User.__table__.name


def code_of(obj: Any) -> str:
    value: str = obj.invite_code
    return value


async def assert_flush_fails(session: Any, *objs: Any) -> None:
    session.add_all(objs)
    with pytest.raises(IntegrityError):
        await session.flush()


# ---------------------------------------------------------------- ORM 기본값


async def test_a_season_created_without_invite_code_gets_a_normal_form_code(
    make: Factory, db: Any
) -> None:
    season = await make.season()
    assert CANONICAL.fullmatch(code_of(season)), code_of(season)
    async with db() as s:
        stored = (
            await s.execute(
                text(f"SELECT invite_code FROM {SEASONS} WHERE id = :id"),  # noqa: S608
                {"id": season.id},
            )
        ).scalar_one()
    assert stored == code_of(season)


async def test_seasons_created_without_invite_code_get_different_codes(make: Factory) -> None:
    owner = await make.user()
    codes = [code_of(await make.season(owner)) for _ in range(30)]
    assert len(set(codes)) == len(codes)


async def test_an_explicit_normal_form_invite_code_is_stored_as_given(
    make: Factory, db: Any
) -> None:
    code = random_invite_code()
    season = await make.season(invite_code=code)
    async with db() as s:
        stored = (
            await s.execute(
                text(f"SELECT invite_code FROM {SEASONS} WHERE id = :id"),  # noqa: S608
                {"id": season.id},
            )
        ).scalar_one()
    assert stored == code


# ---------------------------------------------------------------- 제약


async def test_invite_code_is_unique(make: Factory, session: Any) -> None:
    code = random_invite_code()
    first = await make.season(invite_code=code)
    await assert_flush_fails(
        session,
        Season(owner_user_id=first.owner_user_id, title="t", reveal_at=REVEAL, invite_code=code),
    )


async def test_invite_code_cannot_be_set_to_null(make: Factory, session: Any) -> None:
    season = await make.season()
    with pytest.raises(IntegrityError):
        await session.execute(
            text(f"UPDATE {SEASONS} SET invite_code = NULL WHERE id = :id"),  # noqa: S608
            {"id": season.id},
        )


async def test_explicit_invite_code_none_is_not_filled_and_violates_not_null(
    make: Factory, session: Any
) -> None:
    # 계약(223b907): `invite_code=None`을 명시하면 채우지 않는다 → IntegrityError.
    owner = await make.user()
    await assert_flush_fails(
        session, Season(owner_user_id=owner.id, title="t", reveal_at=REVEAL, invite_code=None)
    )


NOT_NORMAL_FORM = [
    pytest.param("k7mqxp2r", id="lowercase"),
    pytest.param("K7MQ-XP2R", id="display-form"),
    pytest.param("K7MQXP2", id="7-chars"),
    pytest.param("K7MQXP2RA", id="9-chars"),
    pytest.param("", id="empty"),
    pytest.param("K7MQXP2I", id="has-I"),
    pytest.param("K7MQXP2L", id="has-L"),
    pytest.param("K7MQXP2O", id="has-O"),
    pytest.param("K7MQXP2U", id="has-U"),
    pytest.param("K7MQ XP2", id="has-space"),
    pytest.param("".join(chr(ord(c) + 0xFEE0) for c in "K7MQXP2R"), id="fullwidth"),
    pytest.param("K7MQXP2" + chr(0x0663), id="arabic-indic-digit"),
    pytest.param("K7MQXP2" + chr(0x00C9), id="accented-letter"),
]


@pytest.mark.parametrize("code", NOT_NORMAL_FORM)
async def test_invite_code_check_rejects_values_that_are_not_normal_form_via_orm(
    make: Factory, session: Any, code: str
) -> None:
    owner = await make.user()
    await assert_flush_fails(
        session, Season(owner_user_id=owner.id, title="t", reveal_at=REVEAL, invite_code=code)
    )


@pytest.mark.parametrize("code", NOT_NORMAL_FORM)
async def test_invite_code_check_rejects_values_that_are_not_normal_form_via_sql(
    make: Factory, session: Any, code: str
) -> None:
    season = await make.season()
    with pytest.raises(IntegrityError):
        await session.execute(
            text(f"UPDATE {SEASONS} SET invite_code = :c WHERE id = :id"),  # noqa: S608
            {"c": code, "id": season.id},
        )


@pytest.mark.parametrize("code", ["00000000", "ZZZZZZZZ", "0123ABYZ", "HJKMNPQR", "STVWXYZ9"])
async def test_invite_code_check_accepts_every_letter_of_the_alphabet(
    make: Factory, code: str
) -> None:
    season = await make.season(invite_code=code)
    assert code_of(season) == code


# ---------------------------------------------------------------- 마이그레이션 0004


async def _scalar(url: str, sql: str, params: dict[str, Any] | None = None) -> Any:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return (await conn.execute(text(sql), params or {})).scalar()
    finally:
        await eng.dispose()


async def _column_exists(url: str) -> bool:
    found = await _scalar(
        url,
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t AND column_name = 'invite_code'",
        {"t": SEASONS},
    )
    return bool(found)


async def _seed_seasons_at_0003(url: str, n: int) -> list[uuid.UUID]:
    """0003 스키마(초대 코드 열 없음)에 계정 하나와 시즌 n개를 SQL로 넣는다."""
    eng = create_engine(url)
    owner = uuid.uuid4()
    ids = [uuid.uuid4() for _ in range(n)]
    base = datetime(2031, 1, 1, tzinfo=UTC)
    try:
        async with eng.begin() as conn:
            await conn.execute(
                text(f"INSERT INTO {USERS} (id, created_at) VALUES (:id, :at)"),  # noqa: S608
                {"id": owner, "at": base},
            )
            for i, sid in enumerate(ids):
                await conn.execute(
                    text(
                        f"INSERT INTO {SEASONS} "  # noqa: S608
                        "(id, owner_user_id, title, theme, object_type, reveal_at, visibility, "
                        "created_at) VALUES (:id, :owner, :title, NULL, 'tree', :reveal, 'link', "
                        ":at)"
                    ),
                    {
                        "id": sid,
                        "owner": owner,
                        "title": f"옛 시즌 {i}",
                        "reveal": REVEAL,
                        "at": base + timedelta(seconds=i),
                    },
                )
    finally:
        await eng.dispose()
    return ids


async def test_migration_0004_fills_distinct_normal_form_codes_for_existing_seasons_and_adds_constraints(  # noqa: E501
    migrated: str, engine: Any
) -> None:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        run_alembic(url, "downgrade", "0003")
        assert not await _column_exists(url)
        ids = await _seed_seasons_at_0003(url, 50)

        run_alembic(url, "upgrade", "0004")
        assert await _column_exists(url)

        eng = create_engine(url)
        try:
            async with eng.connect() as conn:
                rows = (
                    await conn.execute(text(f"SELECT id, invite_code FROM {SEASONS}"))  # noqa: S608
                ).all()
            assert {r[0] for r in rows} == set(ids), "기존 행은 그대로 남는다"
            codes = [r[1] for r in rows]
            assert all(isinstance(c, str) and CANONICAL.fullmatch(c) for c in codes), codes
            assert len(set(codes)) == len(codes), "행마다 서로 다른 코드"

            # 제약이 걸렸다: NULL, 중복, 정규형이 아닌 값은 거절된다.
            for sql, params in [
                (f"UPDATE {SEASONS} SET invite_code = NULL WHERE id = :a", {"a": ids[0]}),  # noqa: S608
                (
                    f"UPDATE {SEASONS} SET invite_code = :c WHERE id = :a",  # noqa: S608
                    {"c": codes[1], "a": rows[0][0]},
                ),
                (
                    f"UPDATE {SEASONS} SET invite_code = 'k7mqxp2r' WHERE id = :a",  # noqa: S608
                    {"a": ids[0]},
                ),
            ]:
                async with eng.connect() as conn:
                    with pytest.raises(IntegrityError):
                        await conn.execute(text(sql), params)
                    await conn.rollback()
        finally:
            await eng.dispose()
    finally:
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_migration_0004_downgrade_drops_the_column_and_keeps_the_rows(
    migrated: str, engine: Any
) -> None:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        run_alembic(url, "downgrade", "0003")
        ids = await _seed_seasons_at_0003(url, 5)
        run_alembic(url, "upgrade", "0004")
        assert await _column_exists(url)

        run_alembic(url, "downgrade", "0003")
        assert not await _column_exists(url)
        assert await _scalar(url, f"SELECT count(*) FROM {SEASONS}") == len(ids)  # noqa: S608
        # 제약도 지워졌다: 0004에서 생긴 제약 이름이 남아 있지 않다(열과 함께 사라진다).
        leftover = await _scalar(
            url,
            "SELECT count(*) FROM information_schema.constraint_column_usage "
            "WHERE table_schema = 'public' AND table_name = :t AND column_name = 'invite_code'",
            {"t": SEASONS},
        )
        assert leftover == 0

        # 다시 올려도 된다(채움이 다시 동작한다).
        run_alembic(url, "upgrade", "0004")
        codes = await _scalar(
            url,
            f"SELECT count(DISTINCT invite_code) FROM {SEASONS} "  # noqa: S608
            "WHERE invite_code IS NOT NULL",
        )
        assert codes == len(ids)
    finally:
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_migration_0004_upgrades_an_empty_seasons_table(migrated: str, engine: Any) -> None:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        run_alembic(url, "downgrade", "0003")
        run_alembic(url, "upgrade", "0004")
        assert await _column_exists(url)
    finally:
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
