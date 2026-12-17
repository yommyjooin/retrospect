"""한마디 읽기·쓰기·지우기·숨기기 (docs/architecture/contracts/comments.md).

- 시간은 호출자가 넘긴 `now`(앱의 `clock()`)로만 판단한다. DB `now()`를 쓰지 않는다.
- 판정은 `rules`와 answers·seasons의 판정에 묻는다. 여기서는 데이터를 읽어 넘기고, SQL로 옮긴 식
  (`_list_filter`)은 단위 테스트가 `rules`와 모든 조합에서 같은지 DB로 확인한다.
- 한마디 본문은 로그·오류 메시지에 담지 않는다. 결과는 `CommentItem` 모양의 dict(JSON으로 바로
  나갈 수 있는 값) 또는 거절 코드(문자열)다. 키와 값은 계약 `CommentItem`과 같다.
- 공개 전에는 어떤 한마디도 읽지 않는다. 목록은 답을 열 수 있는지와 숨김 판정을 WHERE에도 건다
  (경쟁이 나도 본문 행이 DB 밖으로 나오지 않는다).

잠금 순서(`POST`): 계정 행 `FOR SHARE`(인증) → `RETC`(계정과 답의 짝) → 시즌 행 `FOR KEY SHARE`
(`locked_season_of_answer`) → 잠그지 않는 문장(참여 여부) → 답 행 `FOR SHARE` → INSERT.
`GET`은 시즌 행을 잠그지 않는다(공개 순간 공개일 작업의 `FOR UPDATE`를 굶기지 않으려고).
공개 뒤에는 공개일을 바꿀 수 없어(seasons 계약 `season_revealed`) 한마디가 있는 시즌은 다시 공개
전이 되지 않는다. `PATCH`·`DELETE`는 한 문장이다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, fields
from datetime import datetime, timedelta
from typing import Any, Final

from sqlalchemy import (
    ARRAY,
    ColumnElement,
    Uuid,
    any_,
    case,
    exists,
    false,
    func,
    literal,
    null,
    or_,
    select,
    true,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import require_aware, seconds_until
from app.core.http import iso
from app.core.locks import RETC, advisory_xact_lock, hashed_lock_key
from app.core.text import clean_text
from app.db.models import Answer, Comment, Question, Season, User
from app.features.answers import Icon, locked_season_of_answer
from app.features.answers import rules as answer_rules
from app.features.comments import rules
from app.features.seasons import is_revealed

_COMMENT_BODY_MAX: Final = 200
# 요청 수 제한(Q7-481b A, 12-17): 한 계정이 `now - 60초` 뒤의 창 `(now - 60초, ∞)`에 만든
# 한마디(어느 답이든,
# 숨긴 것 포함, 지금 있는 행만)가 이미 10개면 거절한다. 개수 상한은 없다.
_RATE_LIMIT: Final = 10
_RATE_WINDOW: Final = timedelta(seconds=60)
# 위 경계는 없다: `now`는 `RETC`를 잡기 전에 읽은 값이라, 시계를 먼저 읽고 잠금을 늦게 잡은 요청이
# 나중 시계 요청이 커밋한 행을 놓치면 창이 11개가 된다(db-reviewer #481).


@dataclass(frozen=True)
class _TooManyRequests:
    """`create_comment`의 거절: 요청 수 제한. `retry_after`는 정수 초(올림, 최소 1)."""

    retry_after: int


# 보이는 질문(`Question.state`). 보관한 질문·지운 질문의 답은 열 수 없다.
_VISIBLE: Final = "visible"

# `Icon`의 필드 이름(= 계약 `Icon` 키). 열 이름은 `icon_<이름>`이다.
_ICON_FIELDS: Final = tuple(f.name for f in fields(Icon))


def _icon_columns(table: Any) -> list[ColumnElement[int]]:
    """`table`(users 또는 그 별칭)의 아이콘 9개 열. 이름표는 `Icon` 필드 이름."""
    return [getattr(table, f"icon_{name}").label(name) for name in _ICON_FIELDS]


def _item(
    *,
    row: Any,
    comment_id: uuid.UUID,
    answer_id: uuid.UUID,
    created_at: datetime,
    body: str,
    is_mine: bool,
    is_hidden: bool | None,
) -> dict[str, Any]:
    """계약 `CommentItem`. 키는 정확히 이것뿐이다(계정 id, 번호, 답 주인 정보, 개수 없음).

    `row`는 쓴 계정의 `nickname`과 아이콘 9개 열(`_icon_columns` 이름표)을 가진 행이다.
    """
    return {
        "id": str(comment_id),
        "answer_id": str(answer_id),
        "author_nickname": row.nickname,
        "author_icon": {name: int(getattr(row, name)) for name in _ICON_FIELDS},
        "created_at": iso(created_at),
        "body": body,
        "is_mine": is_mine,
        "is_hidden": is_hidden,
    }


def _parse_comment_body(raw: object) -> str | None:
    """문자열, 금지 글자 없음, 앞뒤 공백 제거 값이 1~200자면 그 값. 아니면 None."""
    return clean_text(raw, _COMMENT_BODY_MAX)


# ---------------------------------------------------------------- GET


def _list_filter(viewer_id: uuid.UUID) -> list[ColumnElement[bool]]:
    """`rules.can_open_answer`·`rules.comment_served`를 한 문장 안으로 옮긴 식(WHERE).

    판정의 기준은 `rules`다. 이 식은 같은 스냅샷 안에서 본문 행이 결과에 나올지 정하려고 SQL로
    옮긴 사본이고, 단위 테스트가 모든 조합에서 `rules`와 같은지 DB로 확인한다. `Answer`·`Question`·
    `Comment`가 FROM에 있어야 한다.
    """
    can_open = (Question.state == _VISIBLE) & (
        (Answer.user_id == viewer_id) | Answer.is_private.is_(false())
    )
    return [
        can_open,
        or_(
            Comment.is_hidden.is_(false()),
            Answer.user_id == viewer_id,
            Comment.user_id == viewer_id,
        ),
    ]


async def list_comments(
    session: AsyncSession, answer_id: uuid.UUID, viewer_id: uuid.UUID, now: datetime
) -> list[dict[str, Any]] | str:
    """한 답의 한마디 목록(최신순: `created_at`, `id` 내림차순) 또는 거절 코드.

    검사 순서(계약 `GET`): 없는 답·지운 시즌 `not_found` → 볼 수 있는 계정이 아님
    `not_participant` → 공개 전 `not_revealed` → 열 수 없는 답 `not_found`.
    문장은 셋이다(인증 뺀, 한마디 수와 상관없이 일정): (1) 사실 읽기(잠금 없음). 답·질문 상태·시즌과
    보는 계정의 참여 여부를 한 스냅샷에서 읽는다. (2) 한마디 목록. (3) 작성자 닉네임·아이콘을 id
    배열로 한꺼번에. 시즌 행은 잠그지 않는다(모듈 설명).
    """
    require_aware(now)
    mine = aliased(Answer)
    mine_question = aliased(Question)
    # 규칙의 사본(`answers.rules.is_participant`): 이 시즌에 보이는 답(나만 보는 답도, 보관·지운
    # 질문의 답도 아님)이 하나라도 있는 계정. 답 쓰기의 `locked_season_of_answer`와 같은 뜻이다.
    participates = (
        exists()
        .where(
            mine.user_id == viewer_id,
            mine.is_private.is_(false()),
            mine.question_id == mine_question.id,
            mine_question.season_id == Season.id,
            mine_question.state == _VISIBLE,
        )
        .correlate(Season)
    )
    facts = (
        await session.execute(
            select(
                Answer.user_id,
                Answer.is_private,
                Question.state.label("question_state"),
                Season.reveal_at,
                Season.roster_fixed_at,
                Season.owner_user_id,
                participates.label("participates"),
            )
            .join(Question, Question.id == Answer.question_id)
            .join(Season, Season.id == Question.season_id)
            .where(Answer.id == answer_id, Season.deleted_at.is_(None))
        )
    ).first()
    if facts is None:
        return "not_found"
    can_view = answer_rules.can_view_season(
        is_owner=facts.owner_user_id == viewer_id,
        is_participant=answer_rules.is_participant(has_visible_answer=bool(facts.participates)),
    )
    if not can_view:
        return "not_participant"
    if not is_revealed(facts.reveal_at, now, roster_fixed_at=facts.roster_fixed_at):
        return "not_revealed"
    if not rules.can_open_answer(
        is_mine=facts.user_id == viewer_id,
        is_private=bool(facts.is_private),
        question_visible=facts.question_state == _VISIBLE,
    ):
        return "not_found"

    rows = (
        await session.execute(
            select(
                Comment.id,
                Comment.answer_id,
                Comment.user_id,
                Comment.body,
                Comment.created_at,
                case((Answer.user_id == viewer_id, Comment.is_hidden), else_=null()).label(
                    "shown_hidden"
                ),
            )
            .join(Answer, Answer.id == Comment.answer_id)
            .join(Question, Question.id == Answer.question_id)
            .where(Comment.answer_id == answer_id, *_list_filter(viewer_id))
            .order_by(Comment.created_at.desc(), Comment.id.desc())
        )
    ).all()
    # 작성자 행(닉네임·아이콘)은 한 문장으로 한꺼번에 읽는다(한마디마다 따로 읽지 않는다). 목록
    # 행과 JOIN하지 않고 id 배열로 `users` PK를 찾는다: JOIN하면 한마디가 수천 개일 때 플래너가
    # `users` 전체를 읽는 해시 조인을 고른다(answers `_together`와 같은 이유). 한마디가 없어도
    # 같은 문장을 보내 쿼리 수가 한마디 수와 상관없이 일정하다.
    author_ids = sorted({r.user_id for r in rows})
    author = aliased(User)
    authors = {
        a.id: a
        for a in (
            await session.execute(
                select(author.id, author.nickname, *_icon_columns(author)).where(
                    author.id == any_(literal(author_ids, ARRAY(Uuid)))
                )
            )
        ).all()
    }
    # 작성자 계정이 그사이 지워졌으면(그 한마디도 FK CASCADE로 지워진다) 건너뛴다.
    return [
        _item(
            row=authors[r.user_id],
            comment_id=r.id,
            answer_id=r.answer_id,
            created_at=r.created_at,
            body=r.body,
            is_mine=r.user_id == viewer_id,
            is_hidden=None if r.shown_hidden is None else bool(r.shown_hidden),
        )
        for r in rows
        if r.user_id in authors
    ]


# ---------------------------------------------------------------- POST


async def create_comment(
    session: AsyncSession,
    answer_id: uuid.UUID,
    viewer_id: uuid.UUID,
    payload: dict[str, Any] | None,
    now: datetime,
) -> dict[str, Any] | str | _TooManyRequests:
    """답에 한마디를 쓴다(남의 답과 내 답, 12-17). 만든 `CommentItem` 또는 거절 코드.

    거절하면 저장하지 않는다.

    `payload`는 요청 본문(JSON 객체, 아니면 None). 검사 순서는 계약 `POST`의 2~11단계다(5단계 없음).
    호출자가
    계정 행을 `FOR SHARE`로 잡았다(인증 기본값).

    잠금 순서(전부 한 트랜잭션, 이 순서를 바꾸지 않는다):
    1. `RETC`(계정): 같은 계정이 동시에 보낸 요청(어느 답이든)만 줄 세운다. 잠근 **뒤** 별도
       문장에서 60초 창 안의 개수를 센다(그래서 창 안 10개를 넘지 않는다).
    2. 시즌 행 `FOR KEY SHARE`(`locked_season_of_answer`): 3·6·7단계의 판정을 나만 보기·질문 보관·
       시즌 닫기·시즌 지우기·답 지우기의 앞이나 뒤에 일어난 것처럼 만든다.
    3. 참여 여부(`locked_season_of_answer` 안의 별도 문장, 잠그지 않는다): 2의 잠금을 기다린 동안
       바뀐 것을 본다. **참여자가 아니면 답 행을 잠그기 전에 `not_participant`로 끝낸다.** 이
       판정을 2와 같은 문장이나 4 뒤로 옮기면 안 된다: 같은 문장에서 읽으면 옛 스냅샷을 보고(질문
       보관과 겹친 POST가 403 대신 201), 4 뒤로 옮기면 계정 삭제(`_erase_account`: 답 행 삭제 →
       지울 시즌 행 삭제)와 교착한다(삭제가 답 행을 쥐고 시즌 행을, 이 요청이 시즌 `KEY SHARE`를
       쥐고 답 행을 기다린다). 참여자가 있는 시즌은 삭제가 지우지 않는다.
    4. 답 행 `FOR SHARE`: 같은 답의 나만 보기·답 지우기(`FOR UPDATE`)와 순서가 선다. 잠근 뒤 같은
       문장에서 `is_private`·`user_id`·질문 상태·보는 계정의 창 안 한마디 개수와
       가장 이른 시각을 읽는다.
       `FOR SHARE`끼리는 서로 막지 않는다.
    5. INSERT.
    답 행을 다시 읽으므로 답 지우기와 겹쳐도 `503`이 아니라 `not_found`다.
    """
    require_aware(now)
    await advisory_xact_lock(session, RETC, hashed_lock_key(viewer_id.bytes))
    season = await locked_season_of_answer(session, answer_id, viewer_id)
    if season is None:
        return "not_found"
    if not answer_rules.can_view_season(
        is_owner=season.is_owner,
        is_participant=answer_rules.is_participant(has_visible_answer=season.is_participant),
    ):
        return "not_participant"
    if not is_revealed(season.reveal_at, now, roster_fixed_at=season.roster_fixed_at):
        return "not_revealed"

    viewer = aliased(User)
    window = (
        select(func.count().label("n"), func.min(Comment.created_at).label("earliest"))
        .where(
            Comment.user_id == viewer_id,
            Comment.created_at > now - _RATE_WINDOW,
        )
        .subquery("w")
    )
    facts = (
        await session.execute(
            select(
                Answer.user_id,
                Answer.is_private,
                Question.state.label("question_state"),
                viewer.nickname,
                *_icon_columns(viewer),
                window.c.n.label("taken"),
                window.c.earliest,
            )
            .join(Question, Question.id == Answer.question_id)
            .join(viewer, viewer.id == viewer_id)
            .join(window, true())
            .where(Answer.id == answer_id)
            .with_for_update(of=Answer, read=True)
        )
    ).first()
    if facts is None:  # 그사이 답이 지워졌다
        return "not_found"
    own = facts.user_id == viewer_id  # 자기 답에도 쓴다(12-17 대표)
    if not rules.can_open_answer(
        is_mine=own,
        is_private=bool(facts.is_private),
        question_visible=facts.question_state == _VISIBLE,
    ):
        return "not_found"
    if facts.nickname is None:
        return "nickname_required"
    if payload is None or "body" not in payload:
        return "invalid_body"
    body = _parse_comment_body(payload["body"])
    if body is None:
        return "invalid_comment_body"
    if int(facts.taken) >= _RATE_LIMIT:
        return _TooManyRequests(seconds_until(facts.earliest + _RATE_WINDOW, now))

    made = (
        await session.execute(
            Comment.__table__.insert()
            .values(answer_id=answer_id, user_id=viewer_id, body=body, created_at=now)
            .returning(Comment.id, Comment.created_at)
        )
    ).one()
    return _item(
        row=facts,
        comment_id=made.id,
        answer_id=answer_id,
        created_at=made.created_at,
        body=body,
        is_mine=True,
        is_hidden=False if own else None,
    )


# ---------------------------------------------------------------- DELETE, PATCH


async def delete_comment(
    session: AsyncSession, comment_id: uuid.UUID, viewer_id: uuid.UUID
) -> bool:
    """보는 계정이 쓴 한마디를 지운다(한 문장). 지웠으면 True, 없거나 남의 한마디면 False(구분하지
    않는다). 답·질문·시즌 상태와 상관없이 받는다."""
    deleted = await session.scalar(
        Comment.__table__.delete()
        .where(Comment.__table__.c.id == comment_id, Comment.__table__.c.user_id == viewer_id)
        .returning(Comment.__table__.c.id)
    )
    return deleted is not None


async def set_comment_hidden(
    session: AsyncSession,
    comment_id: uuid.UUID,
    viewer_id: uuid.UUID,
    payload: dict[str, Any] | None,
) -> dict[str, Any] | str:
    """내 답에 달린 한마디의 숨김을 바꾼다. 바뀐 뒤의 `CommentItem`(답 주인 시점) 또는 거절 코드.

    검사 순서(계약 `PATCH`): 없는 한마디, 보는 계정이 답 주인이 아님 `not_found` → 본문이
    `{"is_hidden": true|false}`가 아님 `invalid_body`. 본문이 맞으면 한 문장으로 바꾼다(이미 같은
    값이어도 `200`). 본문이 틀리면 `not_found`를 먼저 가리려고 답 주인인지만 읽는다. 답 행은 잠그지
    않는다(한 문장, 시즌·답 상태와 상관없이 받는다). `created_at`·`body`는 바꾸지 않는다.
    """
    table = Comment.__table__
    # 답 주인이 자기 답에 쓴 한마디는 숨기지 않는다(`404`, 12-17).
    owns_answer = exists().where(
        Answer.id == table.c.answer_id, Answer.user_id == viewer_id, table.c.user_id != viewer_id
    )
    hidden = payload.get("is_hidden") if payload is not None else None
    if type(hidden) is not bool:  # JSON true/false만(0, 1, "true", null, 키 없음은 아니다)
        found = await session.scalar(
            select(table.c.id).where(table.c.id == comment_id, owns_answer)
        )
        return "not_found" if found is None else "invalid_body"
    row = (
        await session.execute(
            table.update()
            .where(table.c.id == comment_id, owns_answer)
            .values(is_hidden=hidden)
            .returning(
                table.c.id, table.c.answer_id, table.c.user_id, table.c.body, table.c.created_at
            )
        )
    ).first()
    if row is None:
        return "not_found"
    author = aliased(User)
    who = (
        await session.execute(
            select(author.nickname, *_icon_columns(author)).where(author.id == row.user_id)
        )
    ).one()
    return _item(
        row=who,
        comment_id=row.id,
        answer_id=row.answer_id,
        created_at=row.created_at,
        body=row.body,
        is_mine=row.user_id == viewer_id,
        is_hidden=hidden,
    )
