"""답·닉네임 구현 세부: 입력 정리 함수, 답 받는 기간·잠김 판단, advisory lock 키, 질문 객체 파서,
닉네임 정리·키 함수, 마이그레이션 0006의 행 검사, 닉네임 키 CHECK가 없는 것, 닉네임 맞바꾸기 경쟁,
볼 수 없는 계정의 트리가 답 행을 읽지 않는 것,
`ON CONFLICT` 뒷받침.

계약 동작(검사 순서, 경계, 동시성, 응답 모양, 새지 않는 것)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import asyncio
import importlib.util
import subprocess
import sys
import unicodedata
import uuid
from collections.abc import Iterator
from dataclasses import fields
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core import locks
from app.core import text as core_text
from app.db.models import Answer, Question, Season, User
from app.features.accounts import service as nicknames
from app.features.accounts.api import _NICKNAME_STATUS as NICKNAME_STATUS
from app.features.answers import service as answering
from app.features.answers.api import _STATUS
from app.features.answers.api import _answer_item as answer_item
from app.features.answers.service import AnswerView, Icon
from app.features.seasons import service as seasons_service
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
US = timedelta(microseconds=1)


# ---------------------------------------------------------------- 입력 정리 (DB 없음)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  지니 ", "지니"),
        ("가" * 20, "가" * 20),
        ("가" * 21, None),
        ("", None),
        ("\u3000", None),
        ("지\x00니", None),
        ("\ud800", None),
        ("a\udfffb", None),
        (None, None),
        (1, None),
        ("e\u0301", "\u00e9"),  # NFKC로 합쳐 한 글자
        ("\uff27\uff49\uff4e\uff49", "Gini"),
        ("\u3000지\u3000\u3000니 ", "지 니"),
        ("\u200d", None),  # 키가 빈 문자열
        ("지\u200d니", "지\u200d니"),
        ("\u3164", None),
        ("\t지니", None),  # U+0020만 지운다
        ("Gini\u034f", None),  # Default_Ignorable(Mn)
        ("Gini\ufe00", None),
        ("Gini\ufdd0", None),  # noncharacter
        ("Gini\U0010ffff", None),
        ("Gini\u0378", None),  # 미할당
        ("\u2800", None),
        ("\u0301", None),  # 보이는 글자 없음
        ("\u2764\ufe0f", "\u2764\ufe0f"),
        ("\ufe0f", None),
    ],
)
def test_parse_nickname(raw: object, expected: str | None) -> None:
    assert nicknames.parse_nickname(raw) == expected


def test_nfkc_comes_before_the_length_check() -> None:
    # NFD 40 코드 포인트 = NFKC 20자
    decomposed = "가" * 20
    assert nicknames.parse_nickname(decomposed) == "가" * 20


def test_spaces_are_collapsed_before_the_length_check() -> None:
    assert nicknames.parse_nickname("가" * 10 + "   " + "가" * 9) == "가" * 10 + " " + "가" * 9


@pytest.mark.parametrize(
    ("value", "cleaned"),
    [
        ("  a  b  ", "a b"),
        ("\u1680a\u00a0\u2003b\u3000", "a b"),
        ("a\tb", "a\tb"),
        ("\n", "\n"),
        ("\ufb01", "fi"),
        ("", ""),
    ],
)
def test_clean_nickname(value: str, cleaned: str) -> None:
    assert nicknames._clean_nickname(value) == cleaned
    assert nicknames._clean_nickname(cleaned) == cleaned


@pytest.mark.parametrize(
    ("nickname", "problem"),
    [
        ("가", None),
        ("가" * 20, None),
        ("\u2764\ufe0f", None),
        ("e\u0301", None),
        ("", "length"),
        ("가" * 21, "length"),
        ("a\u200b", "forbidden_char"),
        ("a\ue000", "forbidden_char"),
        ("a\u2028", "forbidden_char"),
        ("a\u2029", "forbidden_char"),
        ("a\ud800", "forbidden_char"),
        ("a\uffa0", "forbidden_char"),
        ("a\u115f", "forbidden_char"),
        ("a\u1160", "forbidden_char"),
        ("a\x7f", "forbidden_char"),
        ("a\u034f", "forbidden_char"),
        ("a\u17b4", "forbidden_char"),
        ("a\u180b", "forbidden_char"),
        ("a\ufff0", "forbidden_char"),
        ("a\U0001bca0", "forbidden_char"),
        ("a\U0001d173", "forbidden_char"),
        ("a\U000e0fff", "forbidden_char"),
        ("a\ufdef", "forbidden_char"),
        ("a\U0001fffe", "forbidden_char"),
        ("a\u0378", "forbidden_char"),
        ("a\u2800", "forbidden_char"),
        ("\u0301", "no_visible_char"),
        ("\u20dd", "no_visible_char"),
        ("\u0903", "no_visible_char"),
        ("\u200d", "no_visible_char"),
        ("\u200d" * 20, "no_visible_char"),
        ("\u200d" * 21, "length"),
    ],
)
def test_nickname_problem(nickname: str, problem: str | None) -> None:
    assert nicknames._nickname_problem(nickname) == problem


def test_the_rules_follow_unicode_15_0_0() -> None:
    # 계약: 미할당(`Cn`)·NFKC·lower()의 기준은 파이썬 3.12의 unicodedata(Unicode 15.0.0).
    # 파이썬을 올리면 이 테스트가 먼저 알려준다(키가 달라질 수 있어 계약 확인이 필요하다).
    assert unicodedata.unidata_version == "15.0.0"


@pytest.mark.parametrize(
    ("nickname", "key"),
    [
        ("Gini", "gini"),
        ("AZaz@[`{", "azaz@[`{"),
        ("Ärger", "ärger"),
        ("\u03a3\u0391\u03a3", "\u03c3\u03b1\u03c2"),  # 끝 시그마
        ("Gi\u200dni\u200d", "gini"),
        ("Gini\ufe0f", "gini"),
        ("Gini\ufe0e", "gini"),
        ("\u2764\ufe0f", "\u2764"),
        ("지 니", "지니"),  # #76 2b: U+0020도 뺀다
        ("A b C", "abc"),
    ],
)
def test_nickname_key_of_is_python_lower_without_key_removed_chars(nickname: str, key: str) -> None:
    assert nicknames.nickname_key_of(nickname) == key


# ---------------------------------------------------------------- 마이그레이션 0006 (DB 없음)

_MIGRATION_0006 = (
    Path(__file__).resolve().parents[2] / "migrations/versions/0006_nickname_rfc8266_keys.py"
)


def _migration_0006() -> Any:
    spec = importlib.util.spec_from_file_location("_migration_0006", _MIGRATION_0006)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_loading_migration_0006_imports_no_app_module() -> None:
    # 0006은 규칙을 리비전 안에 고정한다. 새 프로세스에서 불러 app.* 모듈이 생기지 않는지 본다.
    code = (
        "import importlib.util, sys\n"
        f"spec = importlib.util.spec_from_file_location('m0006', {str(_MIGRATION_0006)!r})\n"
        "m = importlib.util.module_from_spec(spec)\n"
        "spec.loader.exec_module(m)\n"
        "print(sorted(n for n in sys.modules if n == 'app' or n.startswith('app.')))\n"
    )
    out = subprocess.run(  # noqa: S603 - 고정된 인자로 이 파이썬 실행
        [sys.executable, "-c", code], capture_output=True, text=True, check=True, timeout=60
    )
    assert out.stdout.strip() == "[]"


def _all_code_points() -> Iterator[str]:
    return (chr(o) for o in range(0x110000))


def test_migration_0006_fixed_char_rules_match_the_service_for_every_code_point() -> None:
    m = _migration_0006()
    for c in _all_code_points():
        assert m._forbidden(c) == nicknames._is_forbidden_nickname_char(c), hex(ord(c))


NICKNAME_SAMPLES = [
    "Gini",
    "\uff27\uff49\uff4e\uff49",
    "  지  니 ",
    "\u3000a\u1680b\u00a0",
    "\u2764\ufe0f",
    "Gi\u200dni",
    "\u200d\ufe0e",
    "\u0301",
    "e\u0301",
    "\u1100\u1161",
    "\ufb01",
    "\u212a",
    "\u03a3\u0391\u03a3",
    "İz",
    "Straße",
    "가" * 21,
    "",
    "a\u200b",
    "a\u0378",
    "\u2800",
    "a\tb",
    "\ufdfa",
]


@pytest.mark.parametrize("value", NICKNAME_SAMPLES)
def test_migration_0006_fixed_rules_match_the_service(value: str) -> None:
    m = _migration_0006()
    assert m._clean(value) == nicknames._clean_nickname(value)
    cleaned = nicknames._clean_nickname(value)
    # 0006 키는 띄어쓰기를 남긴다. 지금 키(#76 2b)는 그것에서 U+0020만 더 뺀 값이다.
    assert m._key(cleaned).replace(" ", "") == nicknames.nickname_key_of(cleaned)
    assert (m._problem(cleaned) is None) == (nicknames.parse_nickname(cleaned) is not None)
    if cleaned != value:
        assert m._problem(value) == "not_cleaned"
    m10 = _migration_0010()
    assert m10._key(cleaned) == nicknames.nickname_key_of(cleaned)
    assert m10._key_0006(cleaned) == m._key(cleaned)


# ---------------------------------------------------------------- 마이그레이션 0010 (DB 없음)

_MIGRATION_0010 = Path(__file__).resolve().parents[2] / "migrations/versions/0010_nickname_holds.py"


def _migration_0010() -> Any:
    spec = importlib.util.spec_from_file_location("_migration_0010", _MIGRATION_0010)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_loading_migration_0010_imports_no_app_module() -> None:
    code = (
        "import importlib.util, sys\n"
        f"spec = importlib.util.spec_from_file_location('m0010', {str(_MIGRATION_0010)!r})\n"
        "m = importlib.util.module_from_spec(spec)\n"
        "spec.loader.exec_module(m)\n"
        "print(sorted(n for n in sys.modules if n == 'app' or n.startswith('app.')))\n"
    )
    out = subprocess.run(  # noqa: S603 - 고정된 인자로 이 파이썬 실행
        [sys.executable, "-c", code], capture_output=True, text=True, check=True, timeout=60
    )
    assert out.stdout.strip() == "[]"


def test_migration_0010_changes_only_keys_that_differ_and_refuses_collisions_by_id() -> None:
    m = _migration_0010()
    a, b, c = (uuid.UUID(int=i) for i in (1, 2, 3))
    rows = [(a, "지 니", "지 니"), (b, "Gini", "gini"), (c, "A b", "a b")]
    assert m._changed_keys(rows) == {a: "지니", c: "ab"}
    assert m._old_keys([(a, "지 니", "지니"), (b, "Gini", "gini")]) == {a: "지 니"}
    with pytest.raises(RuntimeError) as info:
        m._changed_keys([(a, "뷁 쀍", "뷁 쀍"), (b, "뷁쀍", "뷁쀍")])
    message = str(info.value)
    assert f"{b}: key_collides_with {a}" in message
    assert "뷁" not in message and "쀍" not in message


def test_migration_0006_computes_keys() -> None:
    m = _migration_0006()
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    rows = [(a, "ÄRGER"), (b, "Gi\u200dni"), (c, "\u2764\ufe0f")]
    assert m._new_keys(rows) == {a: "ärger", b: "gini", c: "\u2764"}
    assert m._new_keys([]) == {}


@pytest.mark.parametrize(
    ("rows", "reason"),
    [
        ([("Äqzx", "x"), ("äqzx", "y")], "key_collides_with"),
        ([("Qzhw\ufe0f", "x"), ("qzhw", "y")], "key_collides_with"),
        ([("\uff27qzx", "x")], "not_cleaned"),
        ([(" 지니", "x")], "not_cleaned"),
        ([("qzx\u200b", "x")], "forbidden_char"),
        ([("qzx\u034f", "x")], "forbidden_char"),
        ([("\u0301", "x")], "no_visible_char"),
        ([("\u200d", "x")], "no_visible_char"),
        # 0005 CHECK가 21자를 막아 인수 테스트로는 넣을 수 없는 경우
        ([("가" * 21, "x")], "length"),
        ([("가" * 20 + "\u200d", "x")], "length"),
    ],
)
def test_migration_0006_refuses_rows_and_names_only_ids_and_reasons(
    rows: list[tuple[str, str]], reason: str
) -> None:
    m = _migration_0006()
    ids = [uuid.uuid4() for _ in rows]
    with pytest.raises(RuntimeError) as info:
        m._new_keys([(uid, nick) for uid, (nick, _) in zip(ids, rows, strict=True)])
    message = str(info.value)
    assert reason in message
    assert str(ids[-1]) in message
    for nick, _ in rows:
        for text in (nick.strip(), nicknames.nickname_key_of(nick.strip())):
            assert not text or text not in message, text


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (" 답 ", "답"),
        ("가" * 2000, "가" * 2000),
        ("가" * 2001, None),
        ("\n\t", None),
        ("답\x00", None),
        ("답\udfff", None),
        (["답"], None),
    ],
)
def test_parse_body(raw: object, expected: str | None) -> None:
    assert answering.parse_body(raw) == expected


def test_parse_uuid_accepts_what_python_accepts_and_nothing_else() -> None:
    u = uuid.uuid4()
    assert core_text.parse_uuid(str(u).upper()) == u
    assert core_text.parse_uuid("{" + str(u) + "}") == u
    assert core_text.parse_uuid(str(u) + "0") is None
    assert core_text.parse_uuid(u.int) is None
    assert core_text.parse_uuid(None) is None


def test_phase_refusal_switches_exactly_at_reveal() -> None:
    before, after = seasons_service._BEFORE_REVEAL, seasons_service.AFTER_REVEAL
    assert answering._phase_refusal(before, T0, T0 - US, None) is None
    assert answering._phase_refusal(before, T0, T0, None) == answering.Refused("question_closed")
    assert answering._phase_refusal(after, T0, T0 - US, None) == answering.Refused(
        "question_not_open"
    )
    assert answering._phase_refusal(after, T0, T0, None) is None
    assert answering._phase_refusal(after, T0, T0 + timedelta(days=3650), None) is None


_ICON = Icon(1, 2, 3, 0, 4, 1, 5, 6, 7)


def _mine(phase: str, fixed: datetime | None = None) -> answering.MyAnswer:
    return answering.MyAnswer(
        uuid.uuid4(), uuid.uuid4(), "n", _ICON, T0 - US, phase, T0, uuid.uuid4(), fixed
    )


def test_is_locked() -> None:
    assert not answering._is_locked(_mine(seasons_service._BEFORE_REVEAL), T0 - US)
    assert answering._is_locked(_mine(seasons_service._BEFORE_REVEAL), T0)
    assert answering._is_locked(_mine(seasons_service.AFTER_REVEAL), T0 - timedelta(days=1))


def test_an_answer_of_a_fixed_season_is_locked_before_reveal_at() -> None:
    # #173: 고정된 시즌은 clock()과 상관없이 공개다(작업의 시계가 앞선 경우).
    before = seasons_service._BEFORE_REVEAL
    assert answering._is_locked(_mine(before, fixed=T0), T0 - timedelta(days=1))
    assert answering._is_locked(_mine(before, fixed=T0 + US), T0 - US)


def test_phase_refusal_treats_a_fixed_season_as_revealed() -> None:
    before, after = seasons_service._BEFORE_REVEAL, seasons_service.AFTER_REVEAL
    closed = answering.Refused("question_closed")
    assert answering._phase_refusal(before, T0, T0 - US, T0) == closed
    assert answering._phase_refusal(after, T0, T0 - timedelta(days=1), T0) is None


def test_lock_keys_are_int4_and_namespaces_differ() -> None:
    sid = uuid.uuid4()
    key = answering.season_lock_key(sid)
    assert key == answering.season_lock_key(sid)
    assert -(2**31) <= key < 2**31
    namespaces = {
        int(locks.RETA),
        int(locks.RETN),
        int(locks.RETS),
        int(locks.RETR),
    }
    assert len(namespaces) == 4


@pytest.mark.parametrize(
    ("item", "expected"),
    [
        ("  질문 ", seasons_service._NewQuestion("질문")),
        ({"text": "질문"}, seasons_service._NewQuestion("질문")),
        (
            {"text": "질문", "answer_phase": "after_reveal", "x": 1},
            seasons_service._NewQuestion("질문", "after_reveal"),
        ),
        ({"text": "질문", "answer_phase": None}, None),
        ({"text": "질문", "answer_phase": True}, None),
        ({"answer_phase": "before_reveal"}, None),
        (["질문"], None),
        (1, None),
    ],
)
def test_parse_question(item: object, expected: seasons_service._NewQuestion | None) -> None:
    assert seasons_service._parse_question(item) == expected


def test_parse_questions_needs_a_before_reveal_question() -> None:
    after = {"text": "뒤", "answer_phase": "after_reveal"}
    assert seasons_service._parse_questions([after]) is None
    parsed = seasons_service._parse_questions([after, "앞"])
    assert parsed is not None
    assert [q.answer_phase for q in parsed] == ["after_reveal", "before_reveal"]


def test_every_refusal_code_has_a_status() -> None:
    # 닉네임·처음 짓기 코드는 accounts 기능의 표에 있다(#46). 두 표를 합치면 옮기기 전 표와 같다.
    nickname_codes = {
        "invalid_body": 400,
        "invalid_nickname": 400,
        "invalid_icon": 400,
        "nickname_taken": 409,
        "nickname_change_too_soon": 409,
        "icon_taken": 409,
        "profile_exists": 409,
        "profile_required": 409,
    }
    assert dict(NICKNAME_STATUS) == nickname_codes
    codes = {
        "invalid_body",
        "nickname_required",
        "invalid_question",
        "invalid_answer_body",
        "question_closed",
        "question_not_open",
        "not_participant",
        "already_answered",
        "season_full",
        "answer_locked",
        "not_found",
    }
    assert set(_STATUS) == codes
    assert _STATUS["not_participant"] == 403
    assert {_STATUS[c] for c in codes if c.startswith("invalid_")} == {400}


def test_answer_item_has_exactly_the_contract_keys_and_utc_time() -> None:
    from datetime import timezone

    at = T0.astimezone(timezone(timedelta(hours=9)))
    view = AnswerView(uuid.uuid4(), uuid.uuid4(), "n", _ICON, at, None, False)
    item = answer_item(view)
    assert set(item) == {
        "id",
        "question_id",
        "author_nickname",
        "author_icon",
        "created_at",
        "body",
        "is_mine",
    }
    assert item["created_at"] == "2031-03-14T01:00:00+00:00"


# ---------------------------------------------------------------- DB


async def _user(sm: SM, nickname: str | None = None) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(
            nickname=nickname,
            nickname_key=None if nickname is None else nicknames.nickname_key_of(nickname),
            **({} if nickname is None else icon_values()),
        )
        s.add(user)
        await s.flush()
        return user.id


async def _season(sm: SM, owner: uuid.UUID, *phases: str) -> tuple[Season, list[uuid.UUID]]:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        qs = [
            Question(season_id=season.id, text="q", position=i, answer_phase=p)
            for i, p in enumerate(phases or ("before_reveal",), start=1)
        ]
        s.add_all(qs)
        await s.flush()
        return season, [q.id for q in qs]


async def test_the_database_has_no_check_tying_the_key_to_the_nickname(sm: SM) -> None:
    # 0006이 0005의 ASCII 키 CHECK를 지웠다. 키는 파이썬에서만 계산한다.
    async with sm.begin() as s:
        s.add(User(nickname="Ä", nickname_key=nicknames.nickname_key_of("Ä"), **icon_values()))
        s.add(User(nickname="Gi\u200dni", nickname_key="gini", **icon_values()))
    async with sm() as s:
        keys = set((await s.execute(select(User.nickname_key))).scalars())
    assert {"ä", "gini"} <= keys


async def test_swapping_nicknames_concurrently_never_errors(sm: SM) -> None:
    a = await _user(sm, "gini")
    b = await _user(sm, "tree")

    async def change(user_id: uuid.UUID, value: str) -> object:
        async with sm.begin() as s:
            result = await nicknames.set_nickname(s, user_id, value, T0)
            await asyncio.sleep(0.05)  # 다른 쪽이 잠금을 기다리게 잡고 있는다
            return result

    results = await asyncio.gather(change(a, "tree"), change(b, "gini"))
    assert list(results) == [nicknames.NicknameTaken(), nicknames.NicknameTaken()]
    async with sm() as s:
        rows = {r.id: r.nickname for r in await s.execute(select(User.id, User.nickname))}
    assert rows == {a: "gini", b: "tree"}


async def test_set_nickname_rewrites_only_my_answers(sm: SM) -> None:
    me = await _user(sm, "old")
    other = await _user(sm, "other")
    _, (q,) = await _season(sm, other)
    async with sm.begin() as s:
        s.add(Answer(question_id=q, author_nickname="old", user_id=me, body="b"))
        s.add(Answer(question_id=q, author_nickname="other", user_id=other, body="b"))
    async with sm.begin() as s:
        assert await nicknames.set_nickname(s, me, "New", T0) == "New"
    async with sm() as s:
        names = sorted((await s.execute(select(Answer.author_nickname))).scalars())
        assert await nicknames.get_nickname(s, me) == "New"
    assert names == ["New", "other"]


@pytest.fixture
def statements(unit_engine: AsyncEngine) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        seen.append(statement)

    event.listen(unit_engine.sync_engine, "before_cursor_execute", record)
    yield seen
    event.remove(unit_engine.sync_engine, "before_cursor_execute", record)


async def test_a_summary_for_an_account_that_cannot_view_reads_no_answer_columns(
    sm: SM, statements: list[str]
) -> None:
    owner = await _user(sm, "owner")
    p = await _user(sm, "p")
    stranger = await _user(sm, "stranger")
    season, (q,) = await _season(sm, owner)
    async with sm.begin() as s:
        s.add(Answer(question_id=q, author_nickname="p", user_id=p, body="비밀"))
    statements.clear()
    async with sm.begin() as s:
        result = await answering.read_summary(s, season, stranger, T0 + timedelta(days=1))
    assert (result.is_owner, result.participant, result.summary) == (False, False, None)
    assert result.people_count == 2
    for st in statements:
        assert "answers.body" not in st, st
        assert "answers.author_nickname" not in st, st


async def test_a_conflicting_insert_is_already_answered_not_an_error(sm: SM) -> None:
    # 시즌 잠금을 거치지 않은 쓰기(이 계약 밖)와 겹친 경우: "이미 답함" 확인은 아직 커밋되지 않은
    # 행을 보지 못하고 지나가고, INSERT가 그 트랜잭션을 기다린 뒤 ON CONFLICT DO NOTHING으로 받는다.
    owner = await _user(sm, "owner")
    season, (q,) = await _season(sm, owner)
    async with sm() as outside:
        outside.add(Answer(question_id=q, author_nickname="owner", user_id=owner, body="밖"))
        await outside.flush()

        async def create() -> tuple[AnswerView, str] | answering.Refused:
            async with sm.begin() as s:
                return await answering.create_answer(
                    s, season, owner, {"question_id": str(q), "body": "안"}, T0 - US
                )

        task = asyncio.create_task(create())
        await asyncio.sleep(0.3)
        assert not task.done(), "INSERT가 겹치는 행의 트랜잭션을 기다려야 한다"
        await outside.commit()
    assert await task == answering.Refused("already_answered")
    async with sm() as s:
        assert list((await s.execute(select(Answer.body))).scalars()) == ["밖"]


async def test_after_reveal_questions_need_owner_or_participant(sm: SM) -> None:
    owner = await _user(sm, "owner")
    stranger = await _user(sm, "stranger")
    season, (q_before, q_after) = await _season(sm, owner, "before_reveal", "after_reveal")
    payload = {"question_id": str(q_after), "body": "뒤"}
    async with sm.begin() as s:
        refused = await answering.create_answer(s, season, stranger, payload, T0)
        assert refused == answering.Refused("not_participant")
        made = await answering.create_answer(s, season, owner, payload, T0)
        assert isinstance(made, tuple) and made[1] == "after_reveal"
    assert q_before != q_after


async def test_my_answer_and_its_edit_carry_my_icon_not_another_accounts(sm: SM) -> None:
    # 답 수정 응답의 `author_icon`은 쓴 계정(나)의 아이콘이다. 다른 계정이 여럿 있어도 그렇다.
    owner = await _user(sm, "주인")
    me = await _user(sm, "나")
    await _user(sm, "남")
    _, (q,) = await _season(sm, owner)
    async with sm.begin() as s:
        answer = Answer(question_id=q, author_nickname="나", user_id=me, body="b")
        s.add(answer)
        await s.flush()
        answer_id = answer.id
    async with sm() as s:
        row = (await s.execute(select(User).where(User.id == me))).scalar_one()
        expected = Icon(*(getattr(row, f"icon_{f.name}") for f in fields(Icon)))
        mine = await answering.find_my_answer(s, answer_id, me)
        assert mine is not None
        assert mine.author_icon == expected
        edited = await answering.edit_answer(s, mine, "고친 본문", T0 - timedelta(days=1))
        assert isinstance(edited, AnswerView)
        assert edited.author_icon == expected
