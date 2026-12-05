"""계약: `docs/architecture/contracts/answers.md` "데이터"의 사람 아이콘 열과 마이그레이션(#76 2a).

- 9개 정수 열 `icon_skin` ... `icon_scarf_color`(각각 "사람 아이콘" 표의 범위 CHECK)와
  `icon_key`(UNIQUE). 9개 열과 `icon_key`는 모두 `NULL`이거나 모두 `NULL`이 아니다. `nickname`이
  `NULL`이면 아이콘도 `NULL`이고, `nickname`이 있으면 아이콘도 있다(DB CHECK).
- 마이그레이션(2a): 이미 `nickname`이 있는 계정마다 아직 아무도 안 쓰는 `icon_key`의 아이콘을 하나씩
  넣는다. `downgrade`는 추가한 열·제약만 지운다.

2a 마이그레이션의 리비전 id는 계약에 없다. 지금 head인 `0008` 바로 다음이라고 보고, `0008`로 내려
행을 넣은 뒤 `head`로 올린다.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.models import User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import UTC, run_alembic, truncate_public_tables
from tests.acceptance.support_icons import (
    ICON_COLUMNS,
    ICON_KEYS,
    ICON_PARTS,
    icon,
    icon_columns,
    icon_key_of,
)

USERS = User.__table__.name
BASE = datetime(2031, 1, 1, tzinfo=UTC)
BEFORE_2A = "0008"
SAMPLE = icon(skin=1, hair_style=1, hair_color=1, headwear=1, headwear_color=1, accessory=1,
              accessory_color=1, outfit_color=1, scarf_color=1)  # fmt: skip


async def _execute(url: str, sql: str, params: dict[str, Any] | None = None) -> None:
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text(sql), params or {})
    finally:
        await eng.dispose()


async def _rows(url: str, sql: str, params: dict[str, Any] | None = None) -> list[tuple[Any, ...]]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return [tuple(r) for r in await conn.execute(text(sql), params or {})]
    finally:
        await eng.dispose()


async def _fails(url: str, sql: str, params: dict[str, Any]) -> None:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            with pytest.raises(IntegrityError):
                await conn.execute(text(sql), params)
            await conn.rollback()
    finally:
        await eng.dispose()


def insert_sql(columns: list[str]) -> str:
    names = ", ".join(["id", "created_at", *columns])
    values = ", ".join([":id", ":at", *(f":{c}" for c in columns)])
    return f"INSERT INTO {USERS} ({names}) VALUES ({values})"  # noqa: S608


def user_values(nickname: str | None, value: dict[str, int] | None) -> dict[str, Any]:
    out: dict[str, Any] = {"id": uuid.uuid4(), "at": BASE}
    if nickname is not None:
        out.update(nickname=nickname, nickname_key=nickname.lower())
    if value is not None:
        out.update(icon_columns(value))
    return out


@pytest.fixture
async def clean(migrated: str, engine: Any) -> Any:
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        yield url
    finally:
        await truncate_public_tables(engine)


# ---------------------------------------------------------------- head 제약


async def test_every_icon_column_has_a_range_check_in_the_database(clean: str) -> None:
    row = user_values("범위", SAMPLE)
    await _execute(clean, insert_sql([k for k in row if k not in {"id", "at"}]), row)
    for key, n in ICON_PARTS:
        for bad in (-1, n):
            value = {**SAMPLE, key: bad}
            await _fails(
                clean,
                f"UPDATE {USERS} SET icon_{key} = :v, icon_key = :k WHERE id = :id",  # noqa: S608
                {"v": bad, "k": icon_key_of(value), "id": row["id"]},
            )
        top = {**SAMPLE, key: n - 1}
        await _execute(
            clean,
            f"UPDATE {USERS} SET icon_{key} = :v, icon_key = :k WHERE id = :id",  # noqa: S608
            {"v": n - 1, "k": icon_key_of(top), "id": row["id"]},
        )
        await _execute(
            clean,
            f"UPDATE {USERS} SET icon_{key} = :v, icon_key = :k WHERE id = :id",  # noqa: S608
            {"v": SAMPLE[key], "k": icon_key_of(SAMPLE), "id": row["id"]},
        )


def _partial(drop: str) -> dict[str, Any]:
    row = user_values("부분", SAMPLE)
    del row[drop]
    return row


@pytest.mark.parametrize(
    "row",
    [
        pytest.param(user_values("아이콘없음", None), id="nickname-without-icon"),
        pytest.param(user_values(None, SAMPLE), id="icon-without-nickname"),
        pytest.param(_partial("icon_scarf_color"), id="eight-columns-and-key"),
        pytest.param(_partial("icon_key"), id="nine-columns-without-key"),
        pytest.param(
            {
                "id": uuid.uuid4(),
                "at": BASE,
                "nickname": "키만",
                "nickname_key": "키만",
                "icon_key": icon_key_of(SAMPLE),
            },
            id="key-without-columns",
        ),
    ],
)
async def test_nickname_and_the_whole_icon_are_both_null_or_both_set_in_the_database(
    clean: str, row: dict[str, Any]
) -> None:
    await _fails(clean, insert_sql([k for k in row if k not in {"id", "at"}]), row)


async def test_icon_key_is_unique_in_the_database(clean: str) -> None:
    first = user_values("하나", SAMPLE)
    cols = [k for k in first if k not in {"id", "at"}]
    await _execute(clean, insert_sql(cols), first)
    # 목도리 색만 다른 아이콘: 비교 키가 같다.
    second = user_values("둘", {**SAMPLE, "scarf_color": 6})
    assert second["icon_key"] == first["icon_key"]
    await _fails(clean, insert_sql(cols), second)


# ---------------------------------------------------------------- 마이그레이션


async def user_columns(url: str) -> set[str]:
    rows = await _rows(
        url,
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t",
        {"t": USERS},
    )
    return {r[0] for r in rows}


@pytest.fixture
async def before_2a(migrated: str, engine: Any) -> Any:
    """빈 DB를 2a 이전(0008)으로 내렸다가, 테스트가 끝나면 비우고 head로 올린다."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", BEFORE_2A)
    try:
        yield url
    finally:
        eng = create_engine(url)
        try:
            await truncate_public_tables(eng)
        finally:
            await eng.dispose()
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_migration_gives_every_named_account_a_unique_icon_and_leaves_others_null(
    before_2a: str,
) -> None:
    url = before_2a
    assert "icon_key" not in await user_columns(url)
    before_cols = await user_columns(url)
    named = [uuid.uuid4() for _ in range(40)]
    unnamed = [uuid.uuid4() for _ in range(3)]
    for i, uid in enumerate(named):
        await _execute(
            url,
            f"INSERT INTO {USERS} (id, created_at, nickname, nickname_key) "  # noqa: S608
            "VALUES (:id, :at, :n, :k)",
            {"id": uid, "at": BASE, "n": f"옛계정{i}", "k": f"옛계정{i}"},
        )
    for uid in unnamed:
        await _execute(
            url,
            f"INSERT INTO {USERS} (id, created_at) VALUES (:id, :at)",  # noqa: S608
            {"id": uid, "at": BASE},
        )

    run_alembic(url, "upgrade", "head")

    cols = ", ".join(["id", "nickname", *ICON_COLUMNS, "icon_key"])
    rows = {r[0]: r[1:] for r in await _rows(url, f"SELECT {cols} FROM {USERS}")}  # noqa: S608
    assert set(rows) == set(named) | set(unnamed)
    keys: list[str] = []
    for i, uid in enumerate(named):
        nickname, *values, key = rows[uid]
        assert nickname == f"옛계정{i}"
        value = dict(zip(ICON_KEYS, values, strict=True))
        assert all(
            type(v) is int and 0 <= v < n for v, (_, n) in zip(values, ICON_PARTS, strict=True)
        )
        assert key == icon_key_of(value), (value, key)
        keys.append(key)
    assert len(set(keys)) == len(keys), "마이그레이션이 같은 비교 키를 두 계정에 넣었다"
    for uid in unnamed:
        assert rows[uid] == (None,) * (1 + len(ICON_COLUMNS) + 1)

    run_alembic(url, "downgrade", BEFORE_2A)
    assert await user_columns(url) == before_cols
    names = await _rows(url, f"SELECT id, nickname FROM {USERS}")  # noqa: S608
    assert {r[0]: r[1] for r in names if r[0] in named} == {
        uid: f"옛계정{i}" for i, uid in enumerate(named)
    }
    run_alembic(url, "upgrade", "head")
    assert {"icon_key", *ICON_COLUMNS} <= await user_columns(url)
