"""계약: `docs/architecture/server-foundation.md` "마이그레이션 0008 (#70)", `Answer`.

- head 스키마: `answers.guest_token` 열 없음. `user_id` NOT NULL. `uq_answers_question_id_user_id`는
  `(question_id, user_id)` UNIQUE 제약(부분 인덱스가 아님). `ix_answers_question_id`,
  `ix_answers_guest_token`, CHECK `has_author_identity`·`guest_token_not_empty` 없음.
  `ix_answers_user_id`는 남는다. 시즌 인덱스는 `ix_seasons_owner_user_id_created_at_id
  (owner_user_id, created_at DESC, id)`이고 `ix_seasons_owner_user_id`는 없다.
- 올리기: `user_id IS NULL`이거나 `guest_token IS NOT NULL`인 답이 하나라도 있으면 아무것도 바꾸지
  않고 실패한다. 오류 메시지에는 조건별 행 수만(내용 없음). 아무 값도 지우지 않는다. 사람이 정리한
  뒤 다시 올린다.
- 내리기: 위를 되돌린다. `guest_token`은 NULL로 다시 생긴다.
- 결과 스키마에서 `alembic check`가 비어 있다.

리비전 id는 `"0008"`, `down_revision`은 `"0007"`(같은 번호 규칙, db-reviewer 권고 #70).
#76 2a부터 head는 0008 뒤다. 0007에서 시작하는 테스트는 `0008`까지만 올린다.
0007 스키마(`guest_token` 열과 CHECK가 있음)에 SQL로 행을 넣는다.
"""

from __future__ import annotations

import os
import re
import secrets
import subprocess
import sys
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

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

USERS = User.__table__.name
SEASONS = Season.__table__.name
QUESTIONS = Question.__table__.name
ANSWERS = Answer.__table__.name
BASE = datetime(2031, 1, 1, tzinfo=UTC)

UQ = "uq_answers_question_id_user_id"
SEASON_INDEX = "ix_seasons_owner_user_id_created_at_id"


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


async def alembic_version(url: str) -> list[str]:
    return [r[0] for r in await _rows(url, "SELECT version_num FROM alembic_version")]


async def schema_state(url: str) -> dict[str, Any]:
    """0008이 바꾸는 테이블(answers, seasons)의 열·제약·인덱스."""
    columns = await _rows(
        url,
        "SELECT column_name, is_nullable, data_type, column_default "
        "FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :t",
        {"t": ANSWERS},
    )
    constraints = await _rows(
        url,
        "SELECT r.relname, c.conname, c.contype::text, pg_get_constraintdef(c.oid) "
        "FROM pg_constraint c JOIN pg_class r ON r.oid = c.conrelid "
        "JOIN pg_namespace n ON n.oid = r.relnamespace "
        "WHERE n.nspname = 'public' AND r.relname IN (:a, :s)",
        {"a": ANSWERS, "s": SEASONS},
    )
    indexes = await _rows(
        url,
        "SELECT tablename, indexname, indexdef FROM pg_indexes "
        "WHERE schemaname = 'public' AND tablename IN (:a, :s)",
        {"a": ANSWERS, "s": SEASONS},
    )
    return {
        "columns": {c[0]: c[1:] for c in columns},
        "constraints": {(c[0], c[1]): (c[2], c[3]) for c in constraints},
        "indexes": {(i[0], i[1]): i[2] for i in indexes},
    }


def answer_columns(state: dict[str, Any]) -> dict[str, Any]:
    return dict(state["columns"])


def answer_indexes(state: dict[str, Any]) -> dict[str, str]:
    return {name: d for (t, name), d in state["indexes"].items() if t == ANSWERS}


def season_indexes(state: dict[str, Any]) -> dict[str, str]:
    return {name: d for (t, name), d in state["indexes"].items() if t == SEASONS}


def answer_constraints(state: dict[str, Any]) -> dict[str, tuple[str, str]]:
    return {name: v for (t, name), v in state["constraints"].items() if t == ANSWERS}


def answer_checks(state: dict[str, Any]) -> dict[str, str]:
    return {n: d for n, (kind, d) in answer_constraints(state).items() if kind == "c"}


def key_columns(indexdef: str) -> str:
    """`CREATE ... INDEX name ON public.t USING btree (a, b DESC)` → `a, b DESC`(공백 정리)."""
    m = re.search(r"USING \w+ \((.*?)\)(?: WHERE|$)", indexdef)
    assert m, indexdef
    return re.sub(r"\s+", " ", m.group(1)).strip()


async def table_rows(url: str, table: str) -> list[dict[str, Any]]:
    """행을 JSON 값으로(시각은 ISO 문자열). id 순서."""
    rows = await _rows(
        url,
        f"SELECT row_to_json(t)::jsonb FROM {table} AS t ORDER BY t.id",  # noqa: S608
    )
    return [r[0] for r in rows]


# ---------------------------------------------------------------- 0007 스키마에 넣는 행


@dataclass
class Seeded:
    users: list[uuid.UUID] = field(default_factory=list)
    nicknames: list[str] = field(default_factory=list)
    questions: list[uuid.UUID] = field(default_factory=list)
    account_answers: list[uuid.UUID] = field(default_factory=list)  # user_id 있음, 토큰 NULL
    null_user_answers: list[uuid.UUID] = field(default_factory=list)  # user_id NULL, 토큰 있음
    both_answers: list[uuid.UUID] = field(default_factory=list)  # user_id와 토큰 둘 다
    secrets_: list[str] = field(default_factory=list)  # 출력에 나오면 안 되는 값

    def all_answers(self) -> list[uuid.UUID]:
        return [*self.account_answers, *self.null_user_answers, *self.both_answers]


async def seed_0007(url: str, *, accounts: int = 0, null_user: int = 0, both: int = 0) -> Seeded:
    """0007 스키마에 계정, 시즌 하나, 질문 둘, 답을 SQL로 넣는다.

    계정 답과 둘 다 있는 답은 답마다 새 계정이다(질문당 계정 하나 규칙).
    """
    out = Seeded()
    eng = create_engine(url)
    try:
        async with eng.begin() as conn:

            async def new_user() -> uuid.UUID:
                uid = uuid.uuid4()
                nick = f"닉{secrets.token_hex(5)}"
                await conn.execute(
                    text(
                        f"INSERT INTO {USERS} (id, nickname, nickname_key, created_at) "  # noqa: S608
                        "VALUES (:id, :n, :n, :at)"
                    ),
                    {"id": uid, "n": nick, "at": BASE},
                )
                out.users.append(uid)
                out.nicknames.append(nick)
                out.secrets_ += [nick, str(uid), uid.hex]
                return uid

            owner = await new_user()
            season = uuid.uuid4()
            await conn.execute(
                text(
                    f"INSERT INTO {SEASONS} "  # noqa: S608
                    "(id, owner_user_id, title, theme, object_type, reveal_at, visibility, "
                    "invite_code, created_at) VALUES (:id, :o, '옛 시즌', NULL, 'tree', :r, "
                    "'link', :c, :at)"
                ),
                {
                    "id": season,
                    "o": owner,
                    "r": datetime(2031, 12, 25, tzinfo=UTC),
                    "c": random_invite_code(),
                    "at": BASE,
                },
            )
            for pos in (1, 2):
                qid = uuid.uuid4()
                await conn.execute(
                    text(
                        f"INSERT INTO {QUESTIONS} (id, season_id, text, position) "  # noqa: S608
                        "VALUES (:id, :s, :t, :p)"
                    ),
                    {"id": qid, "s": season, "t": f"옛 질문 {pos}", "p": pos},
                )
                out.questions.append(qid)

            async def add(user: uuid.UUID | None, token: str | None) -> uuid.UUID:
                aid = uuid.uuid4()
                n = len(out.all_answers())
                body = f"SAFEBODY-{secrets.token_hex(8)}"
                nick = f"답닉{secrets.token_hex(4)}"
                await conn.execute(
                    text(
                        f"INSERT INTO {ANSWERS} "  # noqa: S608
                        "(id, question_id, author_nickname, user_id, guest_token, body, "
                        "created_at) VALUES (:id, :q, :n, :u, :g, :b, :at)"
                    ),
                    {
                        "id": aid,
                        "q": out.questions[n % 2],
                        "n": nick,
                        "u": user,
                        "g": token,
                        "b": body,
                        "at": BASE + timedelta(seconds=n),
                    },
                )
                out.secrets_ += [body, body.split("-")[-1], nick, str(aid), aid.hex]
                if token is not None:
                    out.secrets_ += [token, token.split("-")[-1]]
                return aid

            def token() -> str:
                return f"SAFETOKEN-{secrets.token_hex(8)}"

            for _ in range(accounts):
                out.account_answers.append(await add(await new_user(), None))
            for _ in range(null_user):
                out.null_user_answers.append(await add(None, token()))
            for _ in range(both):
                out.both_answers.append(await add(await new_user(), token()))
    finally:
        await eng.dispose()
    return out


@pytest.fixture
async def at_0007(migrated: str, engine: Any) -> Any:
    """빈 DB를 0007로 내린다. 테스트가 끝나면 답을 모두 지우고 head로 올린 뒤 비운다."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    run_alembic(url, "downgrade", "0007")
    try:
        yield url
    finally:
        await _execute(url, f"DELETE FROM {ANSWERS}")  # noqa: S608
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


@pytest.fixture
async def at_head(migrated: str, engine: Any) -> Any:
    """빈 head DB. 테스트가 끝나면 head로 올리고 비운다."""
    url = migrated
    await truncate_public_tables(engine)
    await engine.dispose()
    try:
        yield url
    finally:
        run_alembic(url, "upgrade", "head")
        await engine.dispose()
        await truncate_public_tables(engine)


# ---------------------------------------------------------------- 리비전 id


async def test_revision_0008_comes_right_after_0007_and_there_is_one_head(at_head: str) -> None:
    # #76 2a가 0008 뒤에 마이그레이션을 더한다(리비전 id는 계약에 없음). 0008로 내려 확인한다.
    url = at_head
    heads = alembic_result(url, "heads")
    assert heads.returncode == 0, heads.stderr
    assert len(heads.stdout.strip().splitlines()) == 1, "head는 하나"
    run_alembic(url, "downgrade", "0008")
    assert await alembic_version(url) == ["0008"], '리비전 id는 "0008"'
    run_alembic(url, "downgrade", "-1")
    assert await alembic_version(url) == ["0007"], 'down_revision은 "0007"'
    run_alembic(url, "upgrade", "+1")
    assert await alembic_version(url) == ["0008"]


async def test_alembic_check_finds_no_difference_between_models_and_head(at_head: str) -> None:
    result = alembic_result(at_head, "check")
    assert result.returncode == 0, result.stdout + result.stderr


# ---------------------------------------------------------------- head 스키마


async def test_at_head_answers_have_no_guest_token_column(at_head: str) -> None:
    assert "guest_token" not in answer_columns(await schema_state(at_head))


async def test_at_head_answer_user_id_is_not_null(at_head: str) -> None:
    cols = answer_columns(await schema_state(at_head))
    assert cols["user_id"][0] == "NO"


async def test_at_head_question_and_user_unique_is_a_constraint_without_a_predicate(
    at_head: str,
) -> None:
    state = await schema_state(at_head)
    constraints = answer_constraints(state)
    assert UQ in constraints, sorted(constraints)
    kind, definition = constraints[UQ]
    assert kind == "u", "부분 인덱스가 아닌 UNIQUE 제약"
    assert re.sub(r"\s+", " ", definition) == "UNIQUE (question_id, user_id)"
    indexdef = answer_indexes(state)[UQ]
    assert " WHERE " not in indexdef.upper(), indexdef
    assert key_columns(indexdef) == "question_id, user_id"
    # 같은 열의 다른 UNIQUE 인덱스(부분 인덱스 포함)가 남아 있지 않다.
    others = [
        (n, d)
        for n, d in answer_indexes(state).items()
        if n != UQ and "UNIQUE" in d.upper() and "question_id" in key_columns(d)
    ]
    assert others == []


async def test_at_head_the_question_id_index_and_guest_token_index_are_gone(at_head: str) -> None:
    indexes = answer_indexes(await schema_state(at_head))
    assert "ix_answers_question_id" not in indexes
    assert "ix_answers_guest_token" not in indexes
    # 이름이 달라도 question_id 하나만 쓰는 인덱스는 없다(접두가 UNIQUE 제약과 겹친다).
    assert [n for n, d in indexes.items() if key_columns(d) == "question_id"] == []
    assert [n for n, d in indexes.items() if "guest_token" in d] == []


async def test_at_head_the_user_id_index_stays(at_head: str) -> None:
    indexes = answer_indexes(await schema_state(at_head))
    assert "ix_answers_user_id" in indexes, sorted(indexes)
    assert key_columns(indexes["ix_answers_user_id"]) == "user_id"


async def test_at_head_the_author_identity_and_guest_token_checks_are_gone(at_head: str) -> None:
    checks = answer_checks(await schema_state(at_head))
    assert [n for n in checks if "has_author_identity" in n] == [], checks
    assert [n for n in checks if "guest_token_not_empty" in n] == [], checks
    assert [n for n, d in checks.items() if "guest_token" in d] == [], checks


async def test_at_head_seasons_are_indexed_by_owner_created_at_desc_and_id(at_head: str) -> None:
    indexes = season_indexes(await schema_state(at_head))
    assert SEASON_INDEX in indexes, sorted(indexes)
    assert key_columns(indexes[SEASON_INDEX]) == "owner_user_id, created_at DESC, id"
    assert " WHERE " not in indexes[SEASON_INDEX].upper()
    assert "ix_seasons_owner_user_id" not in indexes
    assert [n for n, d in indexes.items() if key_columns(d) == "owner_user_id"] == []


async def test_at_head_an_answer_without_user_id_cannot_be_stored(at_head: str) -> None:
    url = at_head
    owner = uuid.uuid4()
    season = uuid.uuid4()
    qid = uuid.uuid4()
    await _execute(
        url,
        f"INSERT INTO {USERS} (id, created_at) VALUES (:id, :at)",  # noqa: S608
        {"id": owner, "at": BASE},
    )
    await _execute(
        url,
        f"INSERT INTO {SEASONS} (id, owner_user_id, title, reveal_at, invite_code) "  # noqa: S608
        "VALUES (:id, :o, 't', :r, :c)",
        {"id": season, "o": owner, "r": BASE, "c": random_invite_code()},
    )
    await _execute(
        url,
        f"INSERT INTO {QUESTIONS} (id, season_id, text, position) "  # noqa: S608
        "VALUES (:id, :s, 'q', 1)",
        {"id": qid, "s": season},
    )
    insert = (
        f"INSERT INTO {ANSWERS} (id, question_id, author_nickname, user_id, body) "  # noqa: S608
        "VALUES (:id, :q, 'n', :u, 'b')"
    )
    with pytest.raises(DBAPIError):
        await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": None})
    await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": owner})
    with pytest.raises(DBAPIError):
        await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": owner})


# ---------------------------------------------------------------- 안전 검사


BAD_ROWS = [
    # user_id NULL 행(0007 CHECK 때문에 토큰이 함께 있다): user_id NULL 7, 토큰 7
    pytest.param({"null_user": 7, "both": 0}, {"null_user": 7, "token": 7}, id="null-user"),
    # user_id와 토큰이 둘 다 있는 행: user_id NULL 0, 토큰 13
    pytest.param({"null_user": 0, "both": 13}, {"null_user": 0, "token": 13}, id="user-and-token"),
    # 둘 다: user_id NULL 7, 토큰 20
    pytest.param({"null_user": 7, "both": 13}, {"null_user": 7, "token": 20}, id="both-kinds"),
]


async def snapshot(url: str) -> dict[str, Any]:
    return {
        "version": await alembic_version(url),
        "schema": await schema_state(url),
        "answers": await table_rows(url, ANSWERS),
        "users": await table_rows(url, USERS),
        "seasons": await table_rows(url, SEASONS),
        "questions": await table_rows(url, QUESTIONS),
    }


@pytest.mark.parametrize(("bad", "counts"), BAD_ROWS)
async def test_upgrade_with_leftover_guest_rows_fails_and_changes_nothing(
    at_0007: str, bad: dict[str, int], counts: dict[str, int]
) -> None:
    url = at_0007
    await seed_0007(url, accounts=3, **bad)
    before = await snapshot(url)
    assert before["version"] == ["0007"]
    tokens = [a["guest_token"] for a in before["answers"] if a["guest_token"] is not None]
    assert len(tokens) == counts["token"]

    result = alembic_result(url, "upgrade", "0008")

    assert result.returncode != 0, "남은 게스트 행이 있으면 올리기가 실패한다"
    after = await snapshot(url)
    assert after["version"] == ["0007"]
    assert after["schema"] == before["schema"]
    assert after["answers"] == before["answers"], "토큰 값을 포함해 행이 그대로"
    assert after == before


@pytest.mark.parametrize(("bad", "counts"), BAD_ROWS)
async def test_upgrade_failure_output_has_only_row_counts(
    at_0007: str, bad: dict[str, int], counts: dict[str, int]
) -> None:
    url = at_0007
    seeded = await seed_0007(url, accounts=3, **bad)
    result = alembic_result(url, "upgrade", "0008")
    assert result.returncode != 0
    output = result.stdout + result.stderr
    for value in seeded.secrets_:
        assert value.lower() not in output.lower(), value
    assert "SAFEBODY" not in output and "SAFETOKEN" not in output
    for name, n in counts.items():
        if n:
            assert re.search(rf"(?<!\d){n}(?!\d)", output), (name, n, output[-2000:])


@pytest.mark.parametrize(("bad", "counts"), BAD_ROWS)
async def test_upgrade_succeeds_once_a_person_cleans_up_the_leftover_rows(
    at_0007: str, bad: dict[str, int], counts: dict[str, int]
) -> None:
    url = at_0007
    seeded = await seed_0007(url, accounts=3, **bad)
    assert alembic_result(url, "upgrade", "0008").returncode != 0
    if seeded.null_user_answers and seeded.both_answers:
        # 한 가지만 정리하면 아직 실패한다.
        await _execute(url, f"DELETE FROM {ANSWERS} WHERE user_id IS NULL")  # noqa: S608
        assert alembic_result(url, "upgrade", "0008").returncode != 0
        assert await alembic_version(url) == ["0007"]
    await _execute(url, f"DELETE FROM {ANSWERS} WHERE user_id IS NULL")  # noqa: S608
    await _execute(url, f"UPDATE {ANSWERS} SET guest_token = NULL")  # noqa: S608
    kept = await table_rows(url, ANSWERS)

    run_alembic(url, "upgrade", "0008")

    assert await alembic_version(url) == ["0008"]
    after = await table_rows(url, ANSWERS)
    assert after == [{k: v for k, v in a.items() if k != "guest_token"} for a in kept]
    assert {uuid.UUID(a["id"]) for a in after} == {
        *seeded.account_answers,
        *seeded.both_answers,
    }


# ---------------------------------------------------------------- 계정 답만 있을 때


async def test_upgrade_with_only_account_answers_keeps_every_row_value(at_0007: str) -> None:
    url = at_0007
    seeded = await seed_0007(url, accounts=6)
    before = await snapshot(url)

    run_alembic(url, "upgrade", "0008")

    assert await alembic_version(url) == ["0008"]
    after = await table_rows(url, ANSWERS)
    assert after == [{k: v for k, v in a.items() if k != "guest_token"} for a in before["answers"]]
    assert len(after) == len(seeded.account_answers) == 6
    assert await table_rows(url, USERS) == before["users"]
    assert await table_rows(url, SEASONS) == before["seasons"]
    assert await table_rows(url, QUESTIONS) == before["questions"]


async def test_upgrade_and_downgrade_work_on_empty_tables(at_0007: str) -> None:
    url = at_0007
    run_alembic(url, "upgrade", "0008")
    assert await alembic_version(url) == ["0008"]
    run_alembic(url, "downgrade", "0007")
    assert await alembic_version(url) == ["0007"]
    run_alembic(url, "upgrade", "0008")
    assert await alembic_version(url) == ["0008"]


# ---------------------------------------------------------------- 내리기


async def test_downgrade_restores_the_0007_schema_exactly(at_0007: str) -> None:
    url = at_0007
    # 0007이 만든 그대로의 스키마(0008 내리기를 거치지 않은 것).
    run_alembic(url, "downgrade", "0006")
    run_alembic(url, "upgrade", "0007")
    original = await schema_state(url)
    run_alembic(url, "upgrade", "0008")
    head = await schema_state(url)
    assert head != original
    run_alembic(url, "downgrade", "0007")
    assert await schema_state(url) == original
    run_alembic(url, "upgrade", "0008")
    assert await schema_state(url) == head


async def test_downgrade_brings_back_a_nullable_guest_token_and_the_0007_indexes(
    at_0007: str,
) -> None:
    url = at_0007
    seeded = await seed_0007(url, accounts=4)
    run_alembic(url, "upgrade", "0008")
    at_head = await table_rows(url, ANSWERS)

    run_alembic(url, "downgrade", "0007")

    assert await alembic_version(url) == ["0007"]
    state = await schema_state(url)
    cols = answer_columns(state)
    assert "guest_token" in cols
    assert cols["guest_token"][0] == "YES"
    assert cols["user_id"][0] == "YES"
    rows = await table_rows(url, ANSWERS)
    assert [r["guest_token"] for r in rows] == [None] * len(seeded.account_answers)
    assert [{k: v for k, v in r.items() if k != "guest_token"} for r in rows] == at_head
    indexes = answer_indexes(state)
    assert "ix_answers_question_id" in indexes
    assert "ix_answers_guest_token" in indexes
    assert UQ in indexes and "WHERE" in indexes[UQ].upper() and "user_id IS NOT NULL" in indexes[UQ]
    assert answer_constraints(state).get(UQ, ("", ""))[0] != "u", "부분 UNIQUE 인덱스로 돌아간다"
    checks = answer_checks(state)
    assert any("has_author_identity" in n for n in checks), checks
    assert any("guest_token_not_empty" in n for n in checks), checks
    seasons = season_indexes(state)
    assert "ix_seasons_owner_user_id" in seasons
    assert SEASON_INDEX not in seasons


async def test_after_downgrade_the_0007_answer_rules_hold_again(at_0007: str) -> None:
    url = at_0007
    seeded = await seed_0007(url, accounts=1)
    run_alembic(url, "upgrade", "0008")
    run_alembic(url, "downgrade", "0007")
    qid = seeded.questions[0]
    insert = (
        f"INSERT INTO {ANSWERS} "  # noqa: S608
        "(id, question_id, author_nickname, user_id, guest_token, body) "
        "VALUES (:id, :q, 'n', :u, :g, 'b')"
    )
    # 계정도 토큰도 없으면 CHECK(has_author_identity)로 막힌다.
    with pytest.raises(DBAPIError):
        await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": None, "g": None})
    # 빈 토큰은 CHECK(guest_token_not_empty)로 막힌다.
    with pytest.raises(DBAPIError):
        await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": None, "g": ""})
    # 부분 UNIQUE: user_id가 NULL인 행은 같은 질문에 여럿 들어간다.
    await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": None, "g": "t1"})
    await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": None, "g": "t2"})
    # 같은 계정은 같은 질문에 다시 답할 수 없다.
    with pytest.raises(DBAPIError):
        await _execute(url, insert, {"id": uuid.uuid4(), "q": qid, "u": seeded.users[1], "g": None})
