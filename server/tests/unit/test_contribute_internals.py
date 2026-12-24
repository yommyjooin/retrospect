"""질문 보태기(#737) 구현 세부. 계약 동작(검사 순서, 응답, 동시성, 쿼리 수)은 인수 테스트가 지킨다.

- seasons 안 참여자 판정 SQL(`_is_participant`) = `answers.rules.is_participant`(규칙의 사본).
- 계정 삭제 3a의 지울 질문 판정 표(`_contributed_to_delete`).
- 욕설 거르기(`profanity_problem`): 띄어쓰기로 나뉜 낱말마다 비교 키로 본다.
- 모델 제약: 보탠 질문은 공개 전 질문뿐(CHECK), 계정을 지우면 NULL(FK `SET NULL`).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Answer, Question, Season, User
from app.features.accounts import profanity_problem
from app.features.accounts.service import _contributed_to_delete
from app.features.answers import rules as answer_rules
from app.features.seasons import rules as season_rules
from app.features.seasons import service as seasoning
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)


async def _user(sm: SM, nickname: str) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(nickname=nickname, nickname_key=nickname, **icon_values())
        s.add(user)
        await s.flush()
        return user.id


# ---------------------------------------------------------------- 규칙의 사본


@pytest.mark.parametrize(
    ("answer", "question_state", "expected"),
    [
        ("public", "visible", True),
        ("private", "visible", False),
        ("public", "archived", False),
        ("public", "deleted", False),
        (None, "visible", False),
    ],
)
async def test_participant_sql_is_the_answers_rule(
    sm: SM, answer: str | None, question_state: str, expected: bool
) -> None:
    owner, viewer = await _user(sm, "owner"), await _user(sm, "viewer")
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        q = Question(season_id=season.id, text="q", position=1, state=question_state)
        s.add(q)
        await s.flush()
        if answer is not None:
            s.add(
                Answer(
                    question_id=q.id,
                    author_nickname="viewer",
                    user_id=viewer,
                    body="b",
                    is_private=answer == "private",
                )
            )
        season_id = season.id
    async with sm() as s:
        got = await seasoning._is_participant(s, season_id, viewer)
    assert got is answer_rules.is_participant(has_visible_answer=expected)


# ---------------------------------------------------------------- 계정 삭제 3a 판정 표


@dataclass(frozen=True)
class _Row:
    id: int
    season_id: str
    state: str
    position: int
    has_answers: bool
    visible_before: int


def _ids(rows: list[_Row]) -> set[int]:
    return {r.id for r in _contributed_to_delete(rows)}


def test_a_question_with_other_answers_stays() -> None:
    assert _ids([_Row(1, "s", "visible", 3, True, 3)]) == set()


def test_an_unanswered_question_is_deleted_when_others_remain_visible() -> None:
    assert _ids([_Row(1, "s", "visible", 3, False, 3)]) == {1}


def test_the_only_visible_question_stays() -> None:
    assert _ids([_Row(1, "s", "visible", 1, False, 1)]) == set()


def test_when_all_visible_questions_are_candidates_the_last_position_stays() -> None:
    rows = [_Row(1, "s", "visible", 2, False, 2), _Row(2, "s", "visible", 5, False, 2)]
    assert _ids(rows) == {1}


def test_an_answered_question_keeps_the_season_non_empty_so_candidates_go() -> None:
    rows = [_Row(1, "s", "visible", 2, False, 2), _Row(2, "s", "visible", 5, True, 2)]
    assert _ids(rows) == {1}


def test_an_archived_candidate_is_deleted_even_if_it_is_the_only_row() -> None:
    assert _ids([_Row(1, "s", "archived", 1, False, 0)]) == {1}


def test_seasons_are_judged_apart() -> None:
    rows = [_Row(1, "a", "visible", 1, False, 1), _Row(2, "b", "visible", 1, False, 4)]
    assert _ids(rows) == {2}


# ---------------------------------------------------------------- 욕설 거르기


@pytest.mark.parametrize(
    "text",
    ["시발", "이게 시발 뭐야", "FUCK this", "시‍발", "씨 발점 그리고 시발", "ㅅㅂ"],
)
def test_profanity_in_a_word_is_blocked(text: str) -> None:
    assert profanity_problem(text) is True


@pytest.mark.parametrize(
    "text",
    ["올해 고마웠던 순간은?", "시 발", "시발점에서 만나요", "grape juice", "Essex 여행", " "],
)
def test_clean_text_spaced_out_words_and_allowed_words_pass(text: str) -> None:
    assert profanity_problem(text) is False


# ---------------------------------------------------------------- 모델 제약


async def test_a_contributed_question_must_be_before_reveal(sm: SM) -> None:
    owner, adder = await _user(sm, "owner"), await _user(sm, "adder")
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        season_id = season.id
    with pytest.raises(IntegrityError, match="added_by_before_reveal"):
        async with sm.begin() as s:
            s.add(
                Question(
                    season_id=season_id,
                    text="q",
                    position=1,
                    answer_phase="after_reveal",
                    zone=None,
                    added_by_user_id=adder,
                )
            )


async def test_deleting_the_account_clears_who_added_the_question(sm: SM) -> None:
    owner, adder = await _user(sm, "owner"), await _user(sm, "adder")
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        q = Question(season_id=season.id, text="q", position=1, added_by_user_id=adder)
        s.add(q)
        await s.flush()
        qid = q.id
    async with sm.begin() as s:
        await s.execute(delete(User).where(User.id == adder))
    async with sm() as s:
        assert await s.scalar(select(Question.added_by_user_id).where(Question.id == qid)) is None
        assert await s.scalar(select(Question.id).where(Question.id == qid)) == qid


def test_the_deadline_is_the_reveal_when_the_owner_did_not_choose_one() -> None:
    assert season_rules.contribute_closes_at(T0, None) == T0


def test_the_deadline_is_the_earlier_of_the_chosen_time_and_the_reveal() -> None:
    chosen = T0 - timedelta(hours=5)
    assert season_rules.contribute_closes_at(T0, chosen) == chosen
    # 공개일을 앞당겨 정한 값이 더 늦어져도 마감은 공개 뒤로 가지 않는다.
    assert season_rules.contribute_closes_at(chosen, T0) == chosen
    assert season_rules.contribute_closes_at(T0, T0) == T0
