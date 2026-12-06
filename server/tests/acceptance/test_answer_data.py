"""계약: `docs/architecture/contracts/answers.md` "데이터 (server-foundation에 추가)".

- `User.nickname`: 1~20자 CHECK(`char_length`), 처음에는 `NULL`.
- `User.nickname_key`: UNIQUE. `nickname`이 `NULL`이면 `NULL`. 둘 다 NULL이거나 둘 다 아니다.
- `Question.answer_phase`: `"before_reveal"` | `"after_reveal"`. NOT NULL, ORM 기본값과 DB
  `server_default` 모두 `"before_reveal"`, CHECK 제약.
- `Answer`: `user_id` NOT NULL, `(question_id, user_id)`에 UNIQUE 제약(#70).
- 마이그레이션 `0005`: 기존 질문은 `"before_reveal"`. 같은 `(question_id, user_id)` 답이 둘 이상이면
  업그레이드가 실패한다. `downgrade`는 추가한 것만 지운다.

0005 테스트는 0004 스키마(`guest_token` 열이 있음)에 행을 넣는다. 정리할 때 답을 모두 지운 뒤
head로 올린다(0008 안전 검사).
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.models import Answer, Question, Season, User
from app.db.session import create_engine

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    UTC,
    Factory,
    random_invite_code,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_icons import fresh_icon, icon_columns, writable_icon_columns

USERS = User.__table__.name
SEASONS = Season.__table__.name
QUESTIONS = Question.__table__.name
ANSWERS = Answer.__table__.name
COMBINING_ACUTE = "́"


async def expect_integrity_error(session: Any, obj: Any) -> None:
    session.add(obj)
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()


async def sql_fails(engine: Any, sql: str, params: dict[str, Any]) -> None:
    async with engine.connect() as conn:
        with pytest.raises(IntegrityError):
            await conn.execute(text(sql), params)
        await conn.rollback()


# ---------------------------------------------------------------- User.nickname / nickname_key


async def test_a_new_user_has_null_nickname_and_null_nickname_key(make: Factory, db: Any) -> None:
    user = await make.user()
    async with db() as s:
        row = (
            await s.execute(select(User.nickname, User.nickname_key).where(User.id == user.id))
        ).one()
    assert tuple(row) == (None, None)


@pytest.mark.parametrize(
    "nickname",
    [
        pytest.param("가", id="1-char"),
        pytest.param("가" * 20, id="20-chars"),
        pytest.param(("e" + COMBINING_ACUTE) * 10, id="20-code-points"),
    ],
)
async def test_a_nickname_of_1_to_20_code_points_is_allowed_by_the_database(
    make: Factory, nickname: str
) -> None:
    user = await make.user(nickname=nickname, nickname_key=nickname, **icon_columns(fresh_icon()))
    assert user.nickname == nickname


@pytest.mark.parametrize(
    "nickname",
    [
        pytest.param("", id="empty"),
        pytest.param("가" * 21, id="21-chars"),
        pytest.param(("e" + COMBINING_ACUTE) * 10 + "e", id="21-code-points"),
    ],
)
async def test_a_nickname_outside_1_to_20_code_points_is_rejected_by_a_check(
    session: Any, nickname: str
) -> None:
    await expect_integrity_error(
        session,
        User(nickname=nickname, nickname_key=f"k{uuid.uuid4()}", **icon_columns(fresh_icon())),
    )


async def test_nickname_key_is_unique(make: Factory, session: Any) -> None:
    await make.user(nickname="Gini", nickname_key="gini", **icon_columns(fresh_icon()))
    await expect_integrity_error(
        session, User(nickname="gini", nickname_key="gini", **icon_columns(fresh_icon()))
    )


async def test_many_users_with_null_nickname_key_are_allowed(make: Factory) -> None:
    for _ in range(3):
        await make.user()


@pytest.mark.parametrize(
    ("nickname", "key"),
    [
        pytest.param("Gini", None, id="nickname-without-key"),
        pytest.param(None, "gini", id="key-only"),
    ],
)
async def test_nickname_and_nickname_key_are_both_null_or_both_set(
    session: Any, nickname: str | None, key: str | None
) -> None:
    # 계약 f54ffe5: 둘 다 NULL이거나 둘 다 NULL이 아니다(DB CHECK).
    # #76 2a: 닉네임이 있으면 아이콘도 있어야 하므로 그 경우에만 아이콘을 넣어 원인을 하나로 둔다.
    icon_kw = icon_columns(fresh_icon()) if nickname is not None else {}
    await expect_integrity_error(session, User(nickname=nickname, nickname_key=key, **icon_kw))


async def test_clearing_only_one_of_nickname_and_nickname_key_is_rejected(
    make: Factory, engine: Any
) -> None:
    user = await make.user(nickname="Gini", nickname_key="gini", **icon_columns(fresh_icon()))
    for column in ("nickname", "nickname_key"):
        await sql_fails(
            engine,
            f"UPDATE {USERS} SET {column} = NULL WHERE id = :id",  # noqa: S608
            {"id": user.id},
        )
    async with engine.begin() as conn:
        await conn.execute(
            # #76 2a: 닉네임이 없으면 아이콘도 없다. 함께 지운다.
            text(
                f"UPDATE {USERS} SET nickname = NULL, nickname_key = NULL, "  # noqa: S608
                + ", ".join(f"{c} = NULL" for c in writable_icon_columns())
                + " WHERE id = :id"
            ),
            {"id": user.id},
        )


# ---------------------------------------------------------------- Question.answer_phase


async def test_answer_phase_defaults_to_before_reveal_in_the_orm(make: Factory, db: Any) -> None:
    season = await make.season()
    q = await make.question(season)
    async with db() as s:
        phase = (await s.execute(select(Question.answer_phase).where(Question.id == q.id))).scalar()
    assert phase == "before_reveal"


async def test_answer_phase_defaults_to_before_reveal_in_the_database(
    make: Factory, engine: Any
) -> None:
    season = await make.season()
    qid = uuid.uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            text(
                f"INSERT INTO {QUESTIONS} (id, season_id, text, position) "  # noqa: S608
                "VALUES (:id, :s, '질문', 1)"
            ),
            {"id": qid, "s": season.id},
        )
    async with engine.connect() as conn:
        phase = (
            await conn.execute(
                text(f"SELECT answer_phase FROM {QUESTIONS} WHERE id = :id"),  # noqa: S608
                {"id": qid},
            )
        ).scalar_one()
    assert phase == "before_reveal"


@pytest.mark.parametrize("phase", ["before_reveal", "after_reveal"])
async def test_both_answer_phases_are_allowed(make: Factory, db: Any, phase: str) -> None:
    season = await make.season()
    q = await make.question(season, answer_phase=phase)
    async with db() as s:
        stored = (
            await s.execute(select(Question.answer_phase).where(Question.id == q.id))
        ).scalar()
    assert stored == phase


@pytest.mark.parametrize("phase", ["", "BEFORE_REVEAL", "after", "during_reveal", None])
async def test_other_answer_phases_are_rejected_by_the_database(
    make: Factory, engine: Any, phase: str | None
) -> None:
    season = await make.season()
    await sql_fails(
        engine,
        f"INSERT INTO {QUESTIONS} (id, season_id, text, position, answer_phase) "  # noqa: S608
        "VALUES (:id, :s, '질문', 1, :p)",
        {"id": uuid.uuid4(), "s": season.id, "p": phase},
    )


# ---------------------------------------------------------------- Answer (question_id, user_id)


async def test_one_account_cannot_have_two_answers_to_one_question(
    make: Factory, session: Any
) -> None:
    user = await make.user()
    q = await make.question(await make.season())
    await make.answer(q, user=user, body="첫 답")
    await expect_integrity_error(
        session, Answer(question_id=q.id, author_nickname="n", user_id=user.id, body="둘째 답")
    )


async def test_one_account_can_answer_different_questions(make: Factory) -> None:
    user = await make.user()
    season = await make.season()
    q1 = await make.question(season, position=1)
    q2 = await make.question(season, position=2)
    await make.answer(q1, user=user)
    await make.answer(q2, user=user)


async def test_different_accounts_can_answer_the_same_question(make: Factory) -> None:
    q = await make.question(await make.season())
    await make.answer(q, user=await make.user())
    await make.answer(q, user=await make.user())


# ---------------------------------------------------------------- 마이그레이션 0005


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


async def _columns(url: str, table: str) -> set[str]:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            rows = await conn.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = :t"
                ),
                {"t": table},
            )
            return {r[0] for r in rows}
    finally:
        await eng.dispose()


async def _scalar(url: str, sql: str, params: dict[str, Any] | None = None) -> Any:
    eng = create_engine(url)
    try:
        async with eng.connect() as conn:
            return (await conn.execute(text(sql), params or {})).scalar()
    finally:
        await eng.dispose()


async def _execute(url: str, sql: str, params: dict[str, Any] | None = None) -> None:
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text(sql), params or {})
    finally:
        await eng.dispose()


REVEAL = datetime(2031, 12, 25, tzinfo=UTC)


def _old_guest_token() -> str:
    """0004~0007 스키마의 `answers.guest_token` 값(#70 전 게스트 답)."""
    return f"guest-{uuid.uuid4().hex}"


async def _seed_at_0004(
    url: str, *, duplicate_user_answer: bool = False, duplicate_guest_answer: bool = False
) -> dict[str, Any]:
    """0004 스키마에 계정 2개, 시즌 1개, 질문 3개, 답 몇 개를 SQL로 넣는다."""
    eng = create_engine(url)
    owner, other = uuid.uuid4(), uuid.uuid4()
    season = uuid.uuid4()
    questions = [uuid.uuid4() for _ in range(3)]
    answers: list[uuid.UUID] = []
    base = datetime(2031, 1, 1, tzinfo=UTC)
    try:
        async with eng.begin() as conn:
            for uid in (owner, other):
                await conn.execute(
                    text(f"INSERT INTO {USERS} (id, created_at) VALUES (:id, :at)"),  # noqa: S608
                    {"id": uid, "at": base},
                )
            await conn.execute(
                text(
                    f"INSERT INTO {SEASONS} "  # noqa: S608
                    "(id, owner_user_id, title, theme, object_type, reveal_at, visibility, "
                    "invite_code, created_at) VALUES (:id, :o, '옛 시즌', NULL, 'tree', :r, "
                    "'link', :c, :at)"
                ),
                {"id": season, "o": owner, "r": REVEAL, "c": random_invite_code(), "at": base},
            )
            for i, qid in enumerate(questions):
                await conn.execute(
                    text(
                        f"INSERT INTO {QUESTIONS} (id, season_id, text, position) "  # noqa: S608
                        "VALUES (:id, :s, :t, :p)"
                    ),
                    {"id": qid, "s": season, "t": f"옛 질문 {i}", "p": i + 1},
                )

            async def add(qid: uuid.UUID, user: uuid.UUID | None, token: str | None) -> None:
                aid = uuid.uuid4()
                answers.append(aid)
                await conn.execute(
                    text(
                        f"INSERT INTO {ANSWERS} "  # noqa: S608
                        "(id, question_id, author_nickname, user_id, guest_token, body, "
                        "created_at) VALUES (:id, :q, '옛닉', :u, :g, '옛 답', :at)"
                    ),
                    {
                        "id": aid,
                        "q": qid,
                        "u": user,
                        "g": token,
                        "at": base + timedelta(seconds=len(answers)),
                    },
                )

            await add(questions[0], owner, None)
            await add(questions[1], owner, None)
            await add(questions[0], other, None)
            await add(questions[0], None, _old_guest_token())
            if duplicate_user_answer:
                await add(questions[0], owner, None)
            if duplicate_guest_answer:
                await add(questions[1], None, _old_guest_token())
                await add(questions[1], None, _old_guest_token())
    finally:
        await eng.dispose()
    return {"owner": owner, "other": other, "questions": questions, "answers": answers}


@pytest.fixture
async def at_0004(migrated: str, engine: Any) -> Any:
    """빈 DB를 0004로 내렸다가, 테스트가 끝나면 비우고 head로 올린다."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0004")
    try:
        yield url
    finally:
        await _execute(url, f"DELETE FROM {ANSWERS}")  # noqa: S608
        await _execute(url, f"DELETE FROM {QUESTIONS}")  # noqa: S608
        await _execute(url, f"DELETE FROM {SEASONS}")  # noqa: S608
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


async def test_migration_0005_gives_existing_questions_before_reveal_and_users_null_nickname(
    at_0004: str,
) -> None:
    url = at_0004
    assert "answer_phase" not in await _columns(url, QUESTIONS)
    assert "nickname" not in await _columns(url, USERS)
    seeded = await _seed_at_0004(url)

    run_alembic(url, "upgrade", "0005")

    assert {"nickname", "nickname_key"} <= await _columns(url, USERS)
    assert "answer_phase" in await _columns(url, QUESTIONS)
    phases = await _scalar(
        url,
        f"SELECT array_agg(DISTINCT answer_phase) FROM {QUESTIONS}",  # noqa: S608
    )
    assert phases == ["before_reveal"]
    assert await _scalar(url, f"SELECT count(*) FROM {QUESTIONS}") == 3  # noqa: S608
    assert (
        await _scalar(
            url,
            f"SELECT count(*) FROM {USERS} "  # noqa: S608
            "WHERE nickname IS NULL AND nickname_key IS NULL",
        )
        == 2
    )
    assert await _scalar(url, f"SELECT count(*) FROM {ANSWERS}") == len(seeded["answers"])  # noqa: S608


async def test_migration_0005_adds_the_constraints(at_0004: str) -> None:
    url = at_0004
    seeded = await _seed_at_0004(url)
    run_alembic(url, "upgrade", "0005")
    eng = create_engine(url)
    try:
        q0 = seeded["questions"][0]
        await sql_fails(
            eng,
            f"UPDATE {QUESTIONS} SET answer_phase = 'later' WHERE id = :id",  # noqa: S608
            {"id": q0},
        )
        await sql_fails(
            eng,
            f"UPDATE {QUESTIONS} SET answer_phase = NULL WHERE id = :id",  # noqa: S608
            {"id": q0},
        )
        await sql_fails(
            eng,
            f"UPDATE {USERS} SET nickname = :n, nickname_key = 'x' WHERE id = :id",  # noqa: S608
            {"n": "가" * 21, "id": seeded["owner"]},
        )
        await sql_fails(
            eng,
            f"UPDATE {USERS} SET nickname_key = 'same'",  # noqa: S608
            {},
        )
        # 한 계정이 이미 답한 질문에 또 답할 수 없다.
        await sql_fails(
            eng,
            f"INSERT INTO {ANSWERS} (id, question_id, author_nickname, user_id, body) "  # noqa: S608
            "VALUES (:id, :q, 'n', :u, 'b')",
            {"id": uuid.uuid4(), "q": q0, "u": seeded["owner"]},
        )
    finally:
        await eng.dispose()


async def test_migration_0005_fails_when_an_account_has_two_answers_to_one_question(
    at_0004: str,
) -> None:
    url = at_0004
    await _seed_at_0004(url, duplicate_user_answer=True)
    result = alembic_result(url, "upgrade", "0005")
    assert result.returncode != 0, "같은 (question_id, user_id) 답이 둘이면 업그레이드가 실패한다"
    # 정리하지 않는다: 답은 그대로 남는다.
    assert await _scalar(url, f"SELECT count(*) FROM {ANSWERS}") == 5  # noqa: S608
    # 중복을 사람이 정리하면 올라간다(실패 원인이 중복이었다).
    await _execute(url, f"DELETE FROM {ANSWERS}")  # noqa: S608
    run_alembic(url, "downgrade", "0004")  # 실패한 업그레이드가 남긴 것이 있어도 0004로 맞춘다
    run_alembic(url, "upgrade", "0005")
    assert "answer_phase" in await _columns(url, QUESTIONS)


async def test_migration_0005_allows_existing_guest_answers_to_the_same_question(
    at_0004: str,
) -> None:
    url = at_0004
    seeded = await _seed_at_0004(url, duplicate_guest_answer=True)
    run_alembic(url, "upgrade", "0005")
    assert await _scalar(url, f"SELECT count(*) FROM {ANSWERS}") == len(seeded["answers"])  # noqa: S608


async def test_migration_0005_downgrade_drops_only_what_it_added_and_keeps_rows(
    at_0004: str,
) -> None:
    url = at_0004
    before_users = await _columns(url, USERS)
    before_questions = await _columns(url, QUESTIONS)
    before_answers = await _columns(url, ANSWERS)
    seeded = await _seed_at_0004(url)
    run_alembic(url, "upgrade", "0005")
    await _execute(
        url,
        f"UPDATE {QUESTIONS} SET answer_phase = 'after_reveal' WHERE id = :id",  # noqa: S608
        {"id": seeded["questions"][2]},
    )
    await _execute(
        url,
        f"UPDATE {USERS} SET nickname = 'Gini', nickname_key = 'gini' WHERE id = :id",  # noqa: S608
        {"id": seeded["owner"]},
    )

    run_alembic(url, "downgrade", "0004")

    assert await _columns(url, USERS) == before_users
    assert await _columns(url, QUESTIONS) == before_questions
    assert await _columns(url, ANSWERS) == before_answers
    assert await _scalar(url, f"SELECT count(*) FROM {USERS}") == 2  # noqa: S608
    assert await _scalar(url, f"SELECT count(*) FROM {QUESTIONS}") == 3  # noqa: S608
    assert await _scalar(url, f"SELECT count(*) FROM {ANSWERS}") == len(seeded["answers"])  # noqa: S608
    # 부분 UNIQUE 인덱스도 지워졌다: 0004에서는 같은 계정이 같은 질문에 또 답할 수 있다.
    await _execute(
        url,
        f"INSERT INTO {ANSWERS} (id, question_id, author_nickname, user_id, body, created_at) "  # noqa: S608
        "VALUES (:id, :q, 'n', :u, 'b', :at)",
        {"id": uuid.uuid4(), "q": seeded["questions"][0], "u": seeded["owner"], "at": REVEAL},
    )
    # 0004의 제약은 남아 있다: 초대 코드 NOT NULL.
    eng = create_engine(url)
    try:
        await sql_fails(eng, f"UPDATE {SEASONS} SET invite_code = NULL", {})  # noqa: S608
    finally:
        await eng.dispose()
    # 지운 중복 답은 다시 올리기 전에 정리한다(정리는 마이그레이션 몫이 아니다).
    await _execute(
        url,
        f"DELETE FROM {ANSWERS} WHERE created_at = :at",  # noqa: S608
        {"at": REVEAL},
    )
    run_alembic(url, "upgrade", "0005")
    phases = await _scalar(
        url,
        f"SELECT array_agg(DISTINCT answer_phase) FROM {QUESTIONS}",  # noqa: S608
    )
    assert phases == ["before_reveal"], "다시 올리면 기존 질문은 다시 before_reveal"


async def test_migration_0005_upgrades_empty_tables(at_0004: str) -> None:
    run_alembic(at_0004, "upgrade", "0005")
    assert "answer_phase" in await _columns(at_0004, QUESTIONS)
