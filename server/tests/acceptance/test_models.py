"""계약: `app.db.models` 와 DB 제약. 제약 위반은 `sqlalchemy.exc.IntegrityError`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError

# isort: split
from app.db.models import Answer, Question, Season, User

# isort: split
from tests.acceptance.support import KST, UTC, Factory, new_guest_token

REVEAL = datetime(2026, 12, 25, 0, 0, tzinfo=KST)


async def assert_flush_fails(session: Any, *objs: Any) -> None:
    session.add_all(objs)
    with pytest.raises(IntegrityError):
        await session.flush()


async def count(sessionmaker: Any, model: Any) -> int:
    async with sessionmaker() as s:
        return int((await s.execute(select(func.count()).select_from(model))).scalar_one())


@pytest.fixture
async def question(make: Factory) -> Any:
    season = await make.season()
    return await make.question(season)


# ---------------------------------------------------------------- column types


async def test_ids_are_uuid_columns(db: Any) -> None:
    async with db() as s:
        for model in (User, Season, Question, Answer):
            row = await s.execute(
                text(
                    "SELECT data_type FROM information_schema.columns "
                    "WHERE table_name = :t AND column_name = 'id'"
                ),
                {"t": model.__table__.name},
            )
            assert row.scalar_one() == "uuid", model.__name__


@pytest.mark.parametrize(
    ("model", "column"),
    [(User, "created_at"), (Season, "created_at"), (Season, "reveal_at"), (Answer, "created_at")],
)
async def test_timestamps_are_timestamptz_columns(db: Any, model: Any, column: str) -> None:
    async with db() as s:
        row = await s.execute(
            text(
                "SELECT data_type FROM information_schema.columns "
                "WHERE table_name = :t AND column_name = :c"
            ),
            {"t": model.__table__.name, "c": column},
        )
        assert row.scalar_one() == "timestamp with time zone"


async def test_created_objects_get_uuid_ids(make: Factory, question: Any) -> None:
    user = await make.user()
    answer = await make.answer(question, user=user)
    assert isinstance(user.id, uuid.UUID)
    assert isinstance(question.id, uuid.UUID)
    assert isinstance(answer.id, uuid.UUID)


async def test_reveal_at_roundtrips_as_same_aware_instant(make: Factory, db: Any) -> None:
    season = await make.season(reveal_at=REVEAL)
    async with db() as s:
        stored = (
            await s.execute(select(Season.reveal_at).where(Season.id == season.id))
        ).scalar_one()
    assert stored.tzinfo is not None
    assert stored == REVEAL
    assert stored.astimezone(UTC) == datetime(2026, 12, 24, 15, 0, tzinfo=UTC)


async def test_created_at_is_timezone_aware(make: Factory, question: Any) -> None:
    user = await make.user()
    answer = await make.answer(question, user=user)
    assert user.created_at.tzinfo is not None
    assert answer.created_at.tzinfo is not None


# ---------------------------------------------------------------- User


async def test_user_phone_hash_is_unique(make: Factory, session: Any) -> None:
    await make.user(phone_hash="a" * 64)
    await assert_flush_fails(session, User(phone_hash="a" * 64))


async def test_user_kakao_id_is_unique(make: Factory, session: Any) -> None:
    await make.user(kakao_id="kakao-1")
    await assert_flush_fails(session, User(kakao_id="kakao-1"))


async def test_many_users_without_phone_hash_or_kakao_id_are_allowed(
    make: Factory, db: Any
) -> None:
    await make.user()
    await make.user()
    await make.user(phone_hash="b" * 64)
    await make.user(kakao_id="kakao-2")
    assert await count(db, User) == 4


async def test_user_stores_phone_enc_bytes(make: Factory, db: Any) -> None:
    user = await make.user(phone_enc=b"\x00\x01ciphertext", phone_hash="c" * 64)
    async with db() as s:
        stored = (await s.execute(select(User.phone_enc).where(User.id == user.id))).scalar_one()
    assert bytes(stored) == b"\x00\x01ciphertext"


# ---------------------------------------------------------------- Season


async def test_season_object_type_defaults_to_tree(make: Factory, db: Any) -> None:
    season = await make.season()
    async with db() as s:
        value = (
            await s.execute(select(Season.object_type).where(Season.id == season.id))
        ).scalar_one()
    assert value == "tree"


async def test_season_visibility_defaults_to_link(make: Factory, db: Any) -> None:
    season = await make.season()
    async with db() as s:
        value = (
            await s.execute(select(Season.visibility).where(Season.id == season.id))
        ).scalar_one()
    assert value == "link"


@pytest.mark.parametrize("visibility", ["private", "link", "public"])
async def test_season_accepts_allowed_visibility(make: Factory, visibility: str) -> None:
    season = await make.season(visibility=visibility)
    assert season.visibility == visibility


@pytest.mark.parametrize("visibility", ["secret", "PUBLIC", "", "links"])
async def test_season_rejects_unknown_visibility(
    make: Factory, session: Any, visibility: str
) -> None:
    owner = await make.user()
    await assert_flush_fails(
        session,
        Season(owner_user_id=owner.id, title="t", reveal_at=REVEAL, visibility=visibility),
    )


async def test_season_may_have_no_owner(make: Factory, db: Any) -> None:
    # 계약 server-foundation `Season.owner_user_id`: NULL 허용 = 주인 없는 시즌(accounts-delete,
    # 8304125).
    async with db() as s:
        season = Season(owner_user_id=None, title="t", reveal_at=REVEAL)
        s.add(season)
        await s.commit()
        await s.refresh(season)
    assert season.owner_user_id is None


async def test_season_owner_must_exist(session: Any, db: Any) -> None:
    await assert_flush_fails(
        session, Season(owner_user_id=uuid.uuid4(), title="t", reveal_at=REVEAL)
    )


async def test_season_requires_title(make: Factory, session: Any) -> None:
    owner = await make.user()
    await assert_flush_fails(session, Season(owner_user_id=owner.id, title=None, reveal_at=REVEAL))


async def test_season_requires_reveal_at(make: Factory, session: Any) -> None:
    owner = await make.user()
    await assert_flush_fails(session, Season(owner_user_id=owner.id, title="t", reveal_at=None))


# ---------------------------------------------------------------- Question


async def test_question_position_is_unique_within_season(make: Factory, session: Any) -> None:
    season = await make.season()
    await make.question(season, position=1)
    await assert_flush_fails(session, Question(season_id=season.id, text="또", position=1))


async def test_same_question_position_is_allowed_in_different_seasons(
    make: Factory, db: Any
) -> None:
    s1 = await make.season()
    s2 = await make.season()
    await make.question(s1, position=1)
    await make.question(s2, position=1)
    await make.question(s1, position=2)
    assert await count(db, Question) == 3


async def test_question_requires_text(make: Factory, session: Any) -> None:
    season = await make.season()
    await assert_flush_fails(session, Question(season_id=season.id, text=None, position=1))


async def test_question_season_must_exist(session: Any, db: Any) -> None:
    await assert_flush_fails(session, Question(season_id=uuid.uuid4(), text="q", position=1))


# ---------------------------------------------------------------- Answer: author


async def test_answer_requires_user_id_or_guest_token(question: Any, session: Any) -> None:
    await assert_flush_fails(
        session,
        Answer(
            question_id=question.id, author_nickname="n", user_id=None, guest_token=None, body="b"
        ),
    )


async def test_answer_with_only_user_id_is_allowed(make: Factory, question: Any) -> None:
    user = await make.user()
    answer = await make.answer(question, user=user, guest_token=None)
    assert answer.user_id == user.id


async def test_answer_with_only_guest_token_is_allowed(make: Factory, question: Any) -> None:
    token = new_guest_token()
    answer = await make.answer(question, guest_token=token)
    assert answer.guest_token == token
    assert answer.user_id is None


async def test_answer_with_both_user_id_and_guest_token_is_allowed(
    make: Factory, question: Any
) -> None:
    user = await make.user()
    answer = await make.answer(question, user=user, guest_token=new_guest_token())
    assert answer.user_id == user.id


async def test_answer_with_empty_guest_token_and_no_user_is_rejected(
    question: Any, session: Any
) -> None:
    await assert_flush_fails(
        session,
        Answer(
            question_id=question.id, author_nickname="n", user_id=None, guest_token="", body="b"
        ),
    )


async def test_answer_with_empty_guest_token_is_rejected_even_with_user_id(
    make: Factory, question: Any, session: Any
) -> None:
    # 빈 문자열은 식별자가 아니다. user_id가 있어 "최소 하나" 조건을 만족해도 CHECK로 막힌다.
    user = await make.user()
    await assert_flush_fails(
        session,
        Answer(
            question_id=question.id, author_nickname="n", user_id=user.id, guest_token="", body="b"
        ),
    )


@pytest.mark.parametrize("with_user", [False, True], ids=["guest_only", "with_user"])
async def test_answer_with_one_char_guest_token_is_allowed(
    make: Factory, question: Any, db: Any, with_user: bool
) -> None:
    user = await make.user() if with_user else None
    answer = await make.answer(question, user=user, guest_token="g")
    async with db() as s:
        stored = (
            await s.execute(select(Answer.guest_token).where(Answer.id == answer.id))
        ).scalar_one()
    assert stored == "g"


async def test_answer_user_must_exist(question: Any, session: Any) -> None:
    await assert_flush_fails(
        session,
        Answer(question_id=question.id, author_nickname="n", user_id=uuid.uuid4(), body="b"),
    )


async def test_answer_question_must_exist(session: Any, db: Any) -> None:
    await assert_flush_fails(
        session,
        Answer(question_id=uuid.uuid4(), author_nickname="n", guest_token="g", body="b"),
    )


# ---------------------------------------------------------------- Answer: lengths


@pytest.mark.parametrize("nickname", ["a", "a" * 20, "가", "가" * 20, "🎄" * 20])
async def test_answer_nickname_of_1_to_20_chars_is_allowed(
    make: Factory, question: Any, nickname: str
) -> None:
    answer = await make.answer(question, nickname=nickname, guest_token=new_guest_token())
    assert answer.author_nickname == nickname


@pytest.mark.parametrize("nickname", ["", "a" * 21, "가" * 21, "a" * 100])
async def test_answer_nickname_outside_1_to_20_chars_is_rejected(
    question: Any, session: Any, nickname: str
) -> None:
    await assert_flush_fails(
        session,
        Answer(question_id=question.id, author_nickname=nickname, guest_token="g", body="b"),
    )


async def test_answer_requires_nickname(question: Any, session: Any) -> None:
    await assert_flush_fails(
        session, Answer(question_id=question.id, author_nickname=None, guest_token="g", body="b")
    )


@pytest.mark.parametrize("body", ["a", "a" * 2000, "가" * 2000])
async def test_answer_body_of_1_to_2000_chars_is_allowed(
    make: Factory, question: Any, body: str
) -> None:
    answer = await make.answer(question, body=body, guest_token=new_guest_token())
    assert answer.body == body


@pytest.mark.parametrize("body", ["", "a" * 2001, "가" * 2001])
async def test_answer_body_outside_1_to_2000_chars_is_rejected(
    question: Any, session: Any, body: str
) -> None:
    await assert_flush_fails(
        session, Answer(question_id=question.id, author_nickname="n", guest_token="g", body=body)
    )


async def test_answer_requires_body(question: Any, session: Any) -> None:
    await assert_flush_fails(
        session, Answer(question_id=question.id, author_nickname="n", guest_token="g", body=None)
    )


# ---------------------------------------------------------------- cascade


async def test_deleting_season_deletes_its_questions_and_answers(make: Factory, db: Any) -> None:
    doomed = await make.season()
    kept = await make.season()
    q1 = await make.question(doomed, position=1)
    q2 = await make.question(doomed, position=2)
    q_kept = await make.question(kept, position=1)
    await make.answer(q1, guest_token="g1")
    await make.answer(q2, guest_token="g2")
    kept_answer = await make.answer(q_kept, guest_token="g3")

    async with db() as s:
        await s.execute(delete(Season).where(Season.id == doomed.id))
        await s.commit()

    async with db() as s:
        questions = (await s.execute(select(Question.id))).scalars().all()
        answers = (await s.execute(select(Answer.id))).scalars().all()
    assert questions == [q_kept.id]
    assert answers == [kept_answer.id]


async def test_deleting_question_deletes_its_answers(make: Factory, db: Any) -> None:
    season = await make.season()
    doomed = await make.question(season, position=1)
    kept = await make.question(season, position=2)
    await make.answer(doomed, guest_token="g1")
    kept_answer = await make.answer(kept, guest_token="g2")

    async with db() as s:
        await s.execute(delete(Question).where(Question.id == doomed.id))
        await s.commit()

    async with db() as s:
        answers = (await s.execute(select(Answer.id))).scalars().all()
    assert answers == [kept_answer.id]
