"""계약: `docs/architecture/contracts/answers.md` "데이터"의 사람 아이콘 열과 마이그레이션(#76 2a).

- 9개 정수 열 `icon_skin` ... `icon_scarf_color`(각각 "사람 아이콘" 표의 범위 CHECK)와
  `icon_key`(UNIQUE). 9개 열과 `icon_key`는 모두 `NULL`이거나 모두 `NULL`이 아니다. `nickname`이
  `NULL`이면 아이콘도 `NULL`이고, `nickname`이 있으면 아이콘도 있다(DB CHECK).
- `icon_key`는 늘 `icon_key_of(그 계정의 9개 값)`이고 이것을 DB가 보장한다(생성 열 또는 CHECK.
  앱이 따로 계산해 넣지 않는다).
- 마이그레이션 `0009`(리비전 id `"0009"`, `down_revision` `"0008"`): 이미 `nickname`이 있는 계정마다
  아직 아무도 안 쓰는 `icon_key`의 아이콘을 하나씩 넣는다. `downgrade`는 추가한 열·제약만 지운다.

생성 열이면 `icon_key`를 직접 쓰는 문장은 거절된다(SQLSTATE `428C9`). CHECK면 어긋난 행이
거절된다(`23xxx`). 어느 쪽이든 "어긋난 상태가 저장되지 않음"을 본다: 쓰기가 이 두 종류로 거절되거나,
저장된 행이 계약의 불변식을 지킨다. 다른 이유(없는 열 등)의 오류는 거절로 치지 않는다.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

# isort: split
from app.db.models import User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import UTC, run_alembic, truncate_public_tables
from tests.acceptance.support_icons import (
    COUNTS,
    ICON_COLUMNS,
    ICON_KEYS,
    ICON_PARTS,
    icon,
    icon_columns,
    icon_key_is_generated,
    icon_key_of,
)

USERS = User.__table__.name
BASE = datetime(2031, 1, 1, tzinfo=UTC)
BEFORE_2A = "0008"
REVISION_2A = "0009"
# 모자·장신구가 있어 9개 중 `scarf_color` 말고 8개가 모두 비교 키에 든다.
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


async def _stored_or_rejected(url: str, sql: str, params: dict[str, Any]) -> bool:
    """쓰기를 해 보고 저장됐으면 True. 거절은 무결성 위반(23xxx)이나 생성 열 쓰기(428C9)만 친다."""
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            try:
                await conn.execute(text(sql), params)
            except DBAPIError as e:
                state = str(getattr(e.orig, "sqlstate", None) or "")
                assert state.startswith("23") or state == "428C9", (state, str(e.orig))
                await conn.rollback()
                return False
            await conn.commit()
            return True
    finally:
        await eng.dispose()


async def assert_every_icon_row_is_consistent(url: str) -> None:
    """모든 `users` 행: 닉네임·9개 열·`icon_key`가 모두 있거나 모두 없고, 키는 9개 값의 비교 키."""
    cols = ", ".join(["id", "nickname", *ICON_COLUMNS, "icon_key"])
    for uid, nickname, *values, key in await _rows(url, f"SELECT {cols} FROM {USERS}"):  # noqa: S608
        present = [nickname is not None, *(v is not None for v in values), key is not None]
        assert all(present) or not any(present), (uid, nickname, values, key)
        if key is not None:
            value = dict(zip(ICON_KEYS, values, strict=True))
            assert key == icon_key_of(value), f"9개 값과 어긋난 icon_key가 저장됐다: {value} {key}"


def set_icon_sql(column: str) -> str:
    """`column` 하나를 바꾸는 UPDATE. CHECK 방식이면 `icon_key`도 계약대로 맞춰 함께 쓴다."""
    key = "" if icon_key_is_generated() else ", icon_key = :k"
    return f"UPDATE {USERS} SET {column} = :v{key} WHERE id = :id"  # noqa: S608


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
                set_icon_sql(f"icon_{key}"),
                {"v": bad, "k": icon_key_of(value), "id": row["id"]},
            )
        top = {**SAMPLE, key: n - 1}
        await _execute(
            clean,
            set_icon_sql(f"icon_{key}"),
            {"v": n - 1, "k": icon_key_of(top), "id": row["id"]},
        )
        await _execute(
            clean,
            set_icon_sql(f"icon_{key}"),
            {"v": SAMPLE[key], "k": icon_key_of(SAMPLE), "id": row["id"]},
        )


def _row(nickname: str | None, value: dict[str, int] | None, drop: str = "") -> dict[str, Any]:
    row = user_values(nickname, value)
    row.pop(drop, None)
    return row


def _key_without_columns() -> dict[str, Any]:
    return {"id": uuid.uuid4(), "at": BASE, "nickname": "키만", "nickname_key": "키만",
            "icon_key": icon_key_of(SAMPLE)}  # fmt: skip


# 행은 테스트 안에서 만든다: 생성 열인지(`icon_columns`)는 engine 픽스처가 정한 뒤에 안다.
PARTIAL_ROWS = {
    "nickname-without-icon": lambda: _row("아이콘없음", None),
    "icon-without-nickname": lambda: _row(None, SAMPLE),
    "eight-columns": lambda: _row("부분", SAMPLE, drop="icon_scarf_color"),
    "nine-columns-without-key": lambda: _row("부분", SAMPLE, drop="icon_key"),
    "key-without-columns": _key_without_columns,
}


@pytest.mark.parametrize("case", list(PARTIAL_ROWS))
async def test_nickname_and_the_whole_icon_are_both_null_or_both_set_in_the_database(
    clean: str, case: str
) -> None:
    # 생성 열이면 `nine-columns-without-key`는 DB가 키를 채워 온전한 행이 된다(저장돼도 된다).
    row = PARTIAL_ROWS[case]()
    await _stored_or_rejected(clean, insert_sql([k for k in row if k not in {"id", "at"}]), row)
    await assert_every_icon_row_is_consistent(clean)


# ---------------------------------------------------------------- icon_key는 DB가 보장


async def test_inserting_an_icon_key_that_disagrees_with_the_nine_values_is_never_stored(
    clean: str,
) -> None:
    row = {**user_values("어긋남", SAMPLE), "icon_key": icon_key_of({**SAMPLE, "skin": 2})}
    await _stored_or_rejected(clean, insert_sql([k for k in row if k not in {"id", "at"}]), row)
    await assert_every_icon_row_is_consistent(clean)


@pytest.mark.parametrize("part", [k for k in ICON_KEYS if k != "scarf_color"])
async def test_updating_one_icon_column_alone_never_leaves_a_stale_icon_key(
    clean: str, part: str
) -> None:
    # 앱이 키를 따로 계산해 넣는 구현이나, 비교 키의 한 자리를 빠뜨린 CHECK·생성 식을 잡는다.
    row = user_values("한열만", SAMPLE)
    await _execute(clean, insert_sql([k for k in row if k not in {"id", "at"}]), row)
    await _stored_or_rejected(
        clean,
        f"UPDATE {USERS} SET icon_{part} = :v WHERE id = :id",  # noqa: S608
        {"v": (SAMPLE[part] + 1) % COUNTS[part], "id": row["id"]},  # 범위 안의 다른 값
    )
    await assert_every_icon_row_is_consistent(clean)


async def test_updating_only_the_icon_key_never_stores_a_key_that_disagrees(clean: str) -> None:
    row = user_values("키만바꿈", SAMPLE)
    await _execute(clean, insert_sql([k for k in row if k not in {"id", "at"}]), row)
    await _stored_or_rejected(
        clean,
        f"UPDATE {USERS} SET icon_key = :k WHERE id = :id",  # noqa: S608
        {"k": icon_key_of({**SAMPLE, "outfit_color": 2}), "id": row["id"]},
    )
    await assert_every_icon_row_is_consistent(clean)


async def test_icon_key_is_unique_in_the_database(clean: str) -> None:
    first = user_values("하나", SAMPLE)
    cols = [k for k in first if k not in {"id", "at"}]
    await _execute(clean, insert_sql(cols), first)
    # 목도리 색만 다른 아이콘: 비교 키가 같다.
    other = {**SAMPLE, "scarf_color": 6}
    second = user_values("둘", other)
    assert icon_key_of(other) == icon_key_of(SAMPLE)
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
    """빈 DB를 2a 이전(0008)으로 내렸다가, 테스트가 끝나면 비우고 head로 올린다.

    마이그레이션 테스트는 head가 아니라 `0009`로 올린다(뒤에 리비전이 더 생겨도 같은 것을 본다)."""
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

    run_alembic(url, "upgrade", REVISION_2A)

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
    run_alembic(url, "upgrade", REVISION_2A)
    assert {"icon_key", *ICON_COLUMNS} <= await user_columns(url)


async def alembic_version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def test_revision_0009_comes_right_after_0008(before_2a: str) -> None:
    url = before_2a
    assert await alembic_version(url) == [BEFORE_2A]
    run_alembic(url, "upgrade", "+1")
    assert await alembic_version(url) == [REVISION_2A], '0008 다음 리비전 id는 "0009"'
    assert "icon_key" in await user_columns(url), "사람 아이콘 열은 0009가 더한다"
    run_alembic(url, "downgrade", "-1")
    assert await alembic_version(url) == [BEFORE_2A], 'down_revision은 "0008"'
