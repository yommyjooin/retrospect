"""계약: `docs/architecture/contracts/answers.md` "데이터" 마이그레이션 `0006` (b294d39).

- 이미 있는 행의 `nickname_key`를 0006 규칙(`nickname_key_0006`, #76 2b 전의 `nickname_key_of`)으로
  다시 계산한다.
- 다시 계산한 키가 겹치거나, 이미 있는 `nickname`이 정리 결과와 다르면 업그레이드가 실패한다.
- `downgrade`는 0005 규칙(ASCII `A`-`Z`만 소문자)으로 키를 되돌린다.
- `nickname`이 `NULL`이면 `nickname_key`도 `NULL`.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from app.db.models import Answer, Question, Season, User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    UTC,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_answers import (
    AnswerAppFactory,
    ascii_lower,
    assert_error,
    nickname_key_0006,
    nickname_precis,
    nickname_result,
)
from tests.acceptance.support_icons import fresh_icon

USERS = User.__table__.name
SEASONS = Season.__table__.name
QUESTIONS = Question.__table__.name
ANSWERS = Answer.__table__.name
ZWJ = "\u200d"
BASE = datetime(2031, 1, 1, tzinfo=UTC)


def alembic_result(url: str, *args: str) -> subprocess.CompletedProcess[str]:
    """실패해도 테스트를 멈추지 않는 `alembic <args>`."""
    env = {**os.environ, "DATABASE_URL": url}
    return subprocess.run(  # noqa: S603
        [sys.executable, "-m", "alembic", *args],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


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


async def users_by_id(url: str) -> dict[uuid.UUID, tuple[str | None, str | None]]:
    rows = await _rows(url, f"SELECT id, nickname, nickname_key FROM {USERS}")  # noqa: S608
    return {r[0]: (r[1], r[2]) for r in rows}


async def alembic_version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def assert_nothing_from_0006_remains(
    url: str, before: dict[uuid.UUID, tuple[str | None, str | None]]
) -> None:
    """계약 172ed5c: 실패하면 0006이 바꾼 것은 하나도 남지 않는다(행은 0005 상태 그대로)."""
    assert await users_by_id(url) == before
    assert await alembic_version(url) == ["0005"]


async def seed_users(url: str, users: Sequence[tuple[str | None, str | None]]) -> list[uuid.UUID]:
    """`(nickname, nickname_key)` 목록대로 계정을 SQL로 넣는다. 0005 이상 스키마."""
    ids = [uuid.uuid4() for _ in users]
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            for uid, (nick, key) in zip(ids, users, strict=True):
                await conn.execute(
                    text(
                        f"INSERT INTO {USERS} (id, created_at, nickname, nickname_key) "  # noqa: S608
                        "VALUES (:id, :at, :n, :k)"
                    ),
                    {"id": uid, "at": BASE, "n": nick, "k": key},
                )
    finally:
        await eng.dispose()
    return ids


async def seed_answer(url: str, user_id: uuid.UUID, author_nickname: str) -> uuid.UUID:
    """시즌 하나, 질문 하나, 그 계정의 답 하나를 SQL로 넣는다. 0005 이상 스키마."""
    season, question, answer = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(
                text(
                    f"INSERT INTO {SEASONS} "  # noqa: S608
                    "(id, owner_user_id, title, theme, object_type, reveal_at, visibility, "
                    "invite_code, created_at) VALUES (:id, :o, '옛 시즌', NULL, 'tree', :r, "
                    "'link', :c, :at)"
                ),
                {
                    "id": season,
                    "o": user_id,
                    "r": datetime(2031, 12, 25, tzinfo=UTC),
                    "c": random_invite_code(),
                    "at": BASE,
                },
            )
            await conn.execute(
                text(
                    f"INSERT INTO {QUESTIONS} (id, season_id, text, position) "  # noqa: S608
                    "VALUES (:id, :s, '옛 질문', 1)"
                ),
                {"id": question, "s": season},
            )
            await conn.execute(
                text(
                    f"INSERT INTO {ANSWERS} "  # noqa: S608
                    "(id, question_id, author_nickname, user_id, guest_token, body, created_at) "
                    "VALUES (:id, :q, :n, :u, NULL, '옛 답', :at)"
                ),
                {"id": answer, "q": question, "n": author_nickname, "u": user_id, "at": BASE},
            )
    finally:
        await eng.dispose()
    return answer


async def _clear(url: str) -> None:
    for table in (ANSWERS, QUESTIONS, SEASONS):
        await _execute(url, f"DELETE FROM {table}")  # noqa: S608
    eng = create_engine(url)
    try:
        await truncate_public_tables(eng)
    finally:
        await eng.dispose()


@pytest.fixture
async def at_0005(migrated: str, engine: Any) -> Any:
    """빈 DB를 0005로 내렸다가, 테스트가 끝나면 비우고 head로 올린다."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0005")
    try:
        yield url
    finally:
        await _clear(url)
        run_alembic(url, "downgrade", "0005")  # 실패한 업그레이드가 남긴 것이 있어도 맞춘다
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


# 0005 규칙(ASCII만 소문자)으로 저장돼 있던 값. 모두 정리 결과와 같고 새 키도 겹치지 않는다.
OLD_ROWS: list[tuple[str, str]] = [
    ("Gini", "gini"),
    ("ÄRGER", "Ärger"),
    ("ÉCOLE", "École"),
    ("İz", "İz"),
    ("\u03a3\u0391\u03a3", "\u03a3\u0391\u03a3"),
    ("Ab" + ZWJ + "c", "ab" + ZWJ + "c"),
    ("지 니", "지 니"),
    ("지니", "지니"),
    ("Straße", "straße"),
    ("STRASSE", "strasse"),
    ("Hi\ufe0f", "hi\ufe0f"),  # f54ffe5: U+FE0F는 새 키에서 지운다
    ("\u2764\ufe0f", "\u2764\ufe0f"),
]


def test_the_seed_rows_follow_the_old_rule_and_are_already_clean() -> None:
    for nick, key in OLD_ROWS:
        assert ascii_lower(nick) == key
        assert nickname_precis(nick) == nick
    assert len({nickname_key_0006(n) for n, _ in OLD_ROWS}) == len(OLD_ROWS)


async def test_migration_0006_recomputes_existing_nickname_keys_with_the_new_rule(
    at_0005: str,
) -> None:
    url = at_0005
    ids = await seed_users(url, [*OLD_ROWS, (None, None)])
    answer = await seed_answer(url, ids[0], "Gini")

    run_alembic(url, "upgrade", "0006")

    users = await users_by_id(url)
    assert len(users) == len(OLD_ROWS) + 1
    for uid, (nick, _old_key) in zip(ids, OLD_ROWS, strict=False):
        assert users[uid] == (nick, nickname_key_0006(nick)), nick
    assert users[ids[-1]] == (None, None)
    author = await _rows(
        url,
        f"SELECT author_nickname FROM {ANSWERS} WHERE id = :id",  # noqa: S608
        {"id": answer},
    )
    assert author == [("Gini",)]


@pytest.mark.parametrize(
    "rows",
    [
        pytest.param([("Ä", "Ä"), ("ä", "ä")], id="non-ascii-case"),
        pytest.param([("Gini", "gini"), ("Gini" + ZWJ, "gini" + ZWJ)], id="zwj"),
        pytest.param([("ÉCOLE", "École"), ("école", "école")], id="non-ascii-capital"),
        pytest.param(
            [
                ("\u03c3\u03b1\u03c2", "\u03c3\u03b1\u03c2"),
                ("\u03a3\u0391\u03a3", "\u03a3\u0391\u03a3"),
            ],
            id="greek",
        ),
    ],
)
async def test_migration_0006_fails_when_recomputed_keys_collide(
    at_0005: str, rows: list[tuple[str, str]]
) -> None:
    url = at_0005
    ids = await seed_users(url, rows)
    before = await users_by_id(url)
    result = alembic_result(url, "upgrade", "0006")
    assert result.returncode != 0, "다시 계산한 키가 겹치면 업그레이드가 실패한다"
    assert set(before) == set(ids)
    await assert_nothing_from_0006_remains(url, before)

    # 겹치는 계정 하나를 사람이 정리하면 올라간다(실패 원인이 겹침이었다).
    await _execute(url, f"DELETE FROM {USERS} WHERE id = :id", {"id": ids[1]})  # noqa: S608
    run_alembic(url, "downgrade", "0005")
    run_alembic(url, "upgrade", "0006")
    users = await users_by_id(url)
    assert users[ids[0]] == (rows[0][0], nickname_key_0006(rows[0][0]))


@pytest.mark.parametrize(
    "nickname",
    [
        pytest.param("\uff27\uff49\uff4e\uff49", id="fullwidth"),
        pytest.param("지  니", id="double-space"),
        pytest.param("지\u3000니", id="ideographic-space"),
        pytest.param("지\u00a0니", id="no-break-space"),
        pytest.param("지\u1680니", id="ogham-space"),
        pytest.param(" 지니", id="leading-space"),
        pytest.param("지니 ", id="trailing-space"),
        pytest.param("\u1100\u1161", id="conjoining-jamo-compose"),
        pytest.param("\ufb01", id="ligature"),
        pytest.param("\u212a", id="kelvin-sign"),
    ],
)
async def test_migration_0006_fails_when_an_existing_nickname_is_not_in_cleaned_form(
    at_0005: str, nickname: str
) -> None:
    url = at_0005
    assert nickname_precis(nickname) != nickname
    ids = await seed_users(url, [(nickname, ascii_lower(nickname)), ("Tree", "tree")])
    before = await users_by_id(url)
    result = alembic_result(url, "upgrade", "0006")
    assert result.returncode != 0, "정리 결과와 다른 nickname이 있으면 업그레이드가 실패한다"
    assert set(before) == set(ids)
    await assert_nothing_from_0006_remains(url, before)

    # 그 닉네임을 정리한 값으로 사람이 고치면 올라간다(실패 원인이 그 값이었다).
    cleaned = nickname_precis(nickname)
    await _execute(
        url,
        f"UPDATE {USERS} SET nickname = :n, nickname_key = :k WHERE id = :id",  # noqa: S608
        {"n": cleaned, "k": ascii_lower(cleaned), "id": ids[0]},
    )
    run_alembic(url, "downgrade", "0005")
    run_alembic(url, "upgrade", "0006")
    users = await users_by_id(url)
    assert users[ids[0]] == (cleaned, nickname_key_0006(cleaned))


@pytest.mark.parametrize(
    "nickname",
    [
        pytest.param("Gini\u200b", id="zero-width-space"),
        pytest.param("Gi\u202eni", id="bidi-override"),
        pytest.param("지\t니", id="tab"),
        pytest.param("\u1160", id="hangul-filler"),
        pytest.param("a\ue000", id="private-use"),
        pytest.param("a\u2028b", id="line-separator"),
        pytest.param(ZWJ, id="zwj-only-empty-key"),
        pytest.param(ZWJ * 2, id="zwj-x2-empty-key"),
        # 계약 f54ffe5에서 더한 금지 글자와 키에서 지우는 글자
        pytest.param("Gini\u034f", id="default-ignorable-Mn"),
        pytest.param("Gini\ufe00", id="variation-selector-1"),
        pytest.param("Gini\ufdd0", id="noncharacter"),
        pytest.param("Gini\U0010ffff", id="plane-16-noncharacter"),
        pytest.param("Gini\u0378", id="unassigned"),
        pytest.param("\u2800", id="braille-blank"),
        pytest.param("\ufe0f", id="vs16-only-empty-key"),
        pytest.param(ZWJ + "\ufe0e", id="zwj-vs15-empty-key"),
        # 계약 358ae7d: PUT에서 400이 될 값(보이는 글자 없음)도 실패한다.
        pytest.param("\u0301", id="combining-acute-only-no-visible"),
        pytest.param("\u0301\u0302", id="two-Mn-no-visible"),
        pytest.param("\u20dd", id="Me-only-no-visible"),
        pytest.param("\u0903", id="Mc-only-no-visible"),
    ],
)
async def test_migration_0006_fails_on_an_existing_nickname_with_a_forbidden_char_or_empty_key(
    at_0005: str, nickname: str
) -> None:
    url = at_0005
    # 정리 결과와는 같다: 실패 원인은 PUT에서 400이 될 값이라는 것뿐이다.
    assert nickname_precis(nickname) == nickname
    assert nickname_result(nickname) is None
    ids = await seed_users(url, [(nickname, ascii_lower(nickname)), ("Tree", "tree"), (None, None)])
    before = await users_by_id(url)
    result = alembic_result(url, "upgrade", "0006")
    assert result.returncode != 0, "금지 글자가 있거나 키가 빈 문자열이면 업그레이드가 실패한다"
    await assert_nothing_from_0006_remains(url, before)

    # 그 계정을 사람이 정리하면 올라간다(실패 원인이 그 값이었다).
    await _execute(url, f"DELETE FROM {USERS} WHERE id = :id", {"id": ids[0]})  # noqa: S608
    run_alembic(url, "downgrade", "0005")
    run_alembic(url, "upgrade", "0006")
    users = await users_by_id(url)
    assert users[ids[1]] == ("Tree", "tree")
    assert users[ids[2]] == (None, None)


async def test_migration_0006_downgrade_restores_ascii_only_lowercase_keys(at_0005: str) -> None:
    url = at_0005
    ids = await seed_users(url, [*OLD_ROWS, (None, None)])
    run_alembic(url, "upgrade", "0006")
    # 0006에서 새 규칙으로 들어온 계정도 0005 규칙으로 되돌린다.
    [late] = await seed_users(url, [("ÖL" + ZWJ, nickname_key_0006("ÖL" + ZWJ))])

    run_alembic(url, "downgrade", "0005")

    users = await users_by_id(url)
    assert len(users) == len(OLD_ROWS) + 2
    for uid, (nick, old_key) in zip(ids, OLD_ROWS, strict=False):
        assert users[uid] == (nick, old_key), nick
    assert users[ids[-1]] == (None, None)
    assert users[late] == ("ÖL" + ZWJ, ascii_lower("ÖL" + ZWJ))
    assert users[late][1] == "Öl" + ZWJ


async def test_migration_0006_round_trip_keeps_rows_and_ends_with_new_keys(at_0005: str) -> None:
    # `지 니`와 `지니`가 함께 있어 0010(#76 2b)은 실패한다: 0006 왕복은 0009까지만 올린다.
    url = at_0005
    ids = await seed_users(url, [*OLD_ROWS, (None, None)])
    run_alembic(url, "upgrade", "0009")
    run_alembic(url, "downgrade", "0005")
    run_alembic(url, "upgrade", "0009")
    users = await users_by_id(url)
    assert set(users) == set(ids)
    for uid, (nick, _old_key) in zip(ids, OLD_ROWS, strict=False):
        assert users[uid] == (nick, nickname_key_0006(nick)), nick
    assert users[ids[-1]] == (None, None)


async def test_migration_0006_upgrades_empty_tables(at_0005: str) -> None:
    run_alembic(at_0005, "upgrade", "0006")
    run_alembic(at_0005, "downgrade", "0005")
    run_alembic(at_0005, "upgrade", "0006")


async def test_after_migration_0006_an_existing_capital_a_umlaut_blocks_a_new_small_one(
    at_0005: str, engine: Any, answer_app_factory: AnswerAppFactory
) -> None:
    url = at_0005
    await seed_users(url, [("Ä", "Ä"), ("Gini", "gini")])
    run_alembic(url, "upgrade", "head")
    await engine.dispose()
    api = answer_app_factory()
    p = api.person()
    for value in ("ä", "\uff47\uff49\uff4e\uff49"):
        r = api.post_profile(p.token, {"nickname": value, "icon": fresh_icon()})
        assert_error(r, 409, "nickname_taken")


# ---------------------------------------------------------------- 실패 메시지 (f54ffe5)


@pytest.mark.parametrize(
    ("rows", "fragments"),
    [
        pytest.param(
            [("\u00c4rgqzx", "\u00c4rgqzx"), ("\u00e4rgqzx", "\u00e4rgqzx")],
            ["rgqzx", "RGQZX"],
            id="collision",
        ),
        pytest.param([("Qzx  wvk", "qzx  wvk")], ["Qzx", "qzx", "wvk"], id="not-cleaned"),
        pytest.param([("Zxwvk\u200b", "zxwvk\u200b")], ["xwvk", "XWVK"], id="forbidden"),
        pytest.param(
            [(ZWJ + "\ufe0f", ZWJ + "\ufe0f")],
            [ZWJ, "\ufe0f", "\\u200d", "\\ufe0f", "\\xe2\\x80\\x8d", "\\xef\\xb8\\x8f"],
            id="empty-key",
        ),
    ],
)
async def test_migration_0006_failure_output_contains_no_nickname_or_key_characters(
    at_0005: str, rows: list[tuple[str, str]], fragments: list[str]
) -> None:
    url = at_0005
    await seed_users(url, rows)
    result = alembic_result(url, "upgrade", "0006")
    assert result.returncode != 0
    output = result.stdout + result.stderr
    for fragment in fragments:
        assert fragment.lower() not in output.lower(), fragment
