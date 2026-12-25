"""답 작성·수정·삭제, 시즌 요약, 답 목록 (docs/architecture/contracts/answers.md).

- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 판정(공개인지, 볼 수 있는 계정인지, 답을 내려줄 수 있는지, 쓸 수 있는지)은 `rules`에 묻는다.
  여기서는 데이터를 읽고 그 답을 쿼리 모양으로 옮길 뿐 같은 판정을 다시 쓰지 않는다.
- 공개일 전 남의 답, 볼 수 있는 계정(참여자·시즌 주인)이 아닌 요청의 답, 남의 나만 보는 답은 SQL
  조회 단계에서부터 읽지 않는다. 시즌 요약은 본문 열을 어떤 SELECT에도 넣지 않는다. 답 목록
  (`list_answer_page`)은 `rules.answer_list_scope`의 범위를 WHERE(`_scope_where`)로 옮겨 남의 답
  행이 결과에 나오지 않는다. 수정·삭제는 내 답 행만 찾고 본문 열은 읽지 않는다.
- 함께한 사람(참여자 + 닉네임 있는 시즌 주인)의 정의는 `_together` 한 곳에 있다. 참여자는 공개
  전후로 같다(`rules.is_participant`, #176, 12-15 #420): 보이는 답이 하나라도 있는 계정.
  SQL 안의 사본은 `_participation_row` 하나다.
- 목록은 keyset 페이지다(`created_at`, `id` 오름차순, `after` 위치 다음). OFFSET을 쓰지 않으므로
  이어 받는 사이에 답이 생기거나 지워져도 받은 답이 다시 오거나 남은 답을 건너뛰지 않는다.
- 답 작성은 시즌마다 advisory lock(`app.core.locks`)으로 줄 세운다(검사보다 먼저 잡는다). 그래서
  같은 계정이 같은 질문에 동시에 보내도, 한 시즌에 동시에 많이 와도 "이미 답함"과 "시즌 1000개"가
  경쟁 없이 판단된다(201/409만). 계정 삭제와도 이 잠금으로 줄 선다.
  `(question_id, user_id)` 부분 UNIQUE는 `ON CONFLICT DO NOTHING`으로 받아 경쟁이 남아도 409다.
- 공개 전·공개 판단과 혼자 시즌 판단(#172)은 시즌 행을 `FOR KEY SHARE`로 잠그고 다시 읽은
  `reveal_at`·`visibility`·`owner_user_id`로 한다(`_locked_season`). 공개일·"누가" 바꾸기(seasons
  기능)는 같은 행을 `FOR UPDATE`로 잠그므로, 바꾸기가 커밋 전이면 기다렸다가 바뀐 값을 읽는다.
  답 작성과 연출 본 기록은 늘 이렇게 읽는다. 답 목록은 잠금 없이 읽은 값으로 공개로 보일 때만
  다시 읽는다(바꾼 공개일은 늘 지금 + 1시간 뒤라 공개 전 판단은 뒤집히지 않는다. 공개 직전 목록이
  바꾸기를 막지 않게). 잠금 순서: 계정 행 → RETA(답 작성만) → 계정 행 FOR SHARE(답 작성만) →
  시즌 행.
- 고정된 시즌(#173, contracts/reveal-job.md): `roster_fixed_at`이 있으면 `clock()`과 상관없이
  공개다. 공개 판단 값(`revealed`)은 `_revealed`(seasons의 `is_revealed(...,
  roster_fixed_at=)`)로 만들어 `rules`에 넘긴다(`rules.is_revealed`는 시각만 보는 계약 함수라
  고정 여부를 받지 않는다). 답 작성과
  연출 본 기록은 시즌 행 `FOR KEY SHARE` 아래에서 읽은 값으로 판단한다. 수정·삭제는 공개 전후와
  상관없이 받지만(#76 3덩어리) 시즌 행 `FOR KEY SHARE`를 먼저 잡아, 같은 행을 `FOR UPDATE`로
  잡고 명단을 고정하는 공개일 예약 작업과 서로의 앞이나 뒤에 일어난 것처럼 끝난다. 수정·삭제의 잠금
  순서: 계정 행 → 시즌 행(KEY SHARE) → 답 행(FOR UPDATE).
- 답 작성은 계정 행을 `FOR SHARE`로 읽는다. 닉네임 바꾸기(accounts 기능)는 그 행을
  바꾸므로 둘이 겹치면 한쪽이 기다리고, 새 답의 `author_nickname`은 항상 계정의 지금 닉네임이다.
- 답 고치기·지우기(#176)는 호출자가 계정 행을 `FOR UPDATE`로 잠근 뒤 부른다
  (`logged_in(..., account_lock="exclusive")`). 내 답 행을 바꾸는 모든 쓰기(고치기, 지우기, 닉네임
  바꾸기, 계정 삭제)가 이 잠금을 쥐고, 답 작성은 같은 행을 `FOR KEY SHARE`로 잡아 줄 선다. 그래서
  "다른 보이는 답 수"를 읽고 판단하는 동안 그 수가 바뀌지 않는다(마지막 보이는 답 지키기).
- 커밋은 호출자가 한다(`async with sessionmaker.begin()`). 답 본문과 닉네임은 로그에 남기지 않는다.
"""

from __future__ import annotations

import base64
import binascii
import re
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, fields
from datetime import UTC, datetime, timedelta
from typing import Any, Final, Literal

from sqlalchemy import (
    Boolean,
    ColumnElement,
    CompoundSelect,
    Integer,
    Select,
    Text,
    Uuid,
    and_,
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
    tuple_,
    union,
    union_all,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ClauseElement

from app.core.clock import require_aware
from app.core.http import iso
from app.core.locks import RETA, advisory_xact_lock, hashed_lock_key
from app.core.text import clean_text, parse_uuid
from app.db.models import Answer, Question, RevealSeen, Season, User
from app.features.answers import rules
from app.features.seasons import (
    SeasonView,
    contribute_closes_at,
    is_past_season,
    is_revealed,
    season_stage,
    view_of,
)
from app.invite_codes import format_invite_code

_BODY_MAX: Final = 2000
_SEASON_ANSWER_LIMIT: Final = 1000
# 혼자 시즌의 `Season.visibility`(seasons 계약 #172, `app.db.models.VISIBILITIES`).
_SOLO_VISIBILITY: Final = "private"
# 보이는 질문(`Question.state`, #280). 보관한 질문·지운 질문에 달린 답은 보이는 답이 아니다.
_VISIBLE: Final = "visible"
_ARCHIVED: Final = "archived"
_DELETED: Final = "deleted"


@dataclass(frozen=True)
class Icon:
    """사람 아이콘 9개 값. 필드 이름은 계약 `Icon`의 키와 같다.

    값 규칙(부위 표, `parse_icon`)과 처음 짓기·후보는 accounts 기능이다. 이 기능은 답·참여자에
    아이콘을 싣기만 하므로 모양만 여기 둔다(기능 방향 accounts → answers).
    """

    skin: int
    hair_style: int
    hair_color: int
    headwear: int
    headwear_color: int
    accessory: int
    accessory_color: int
    outfit_color: int
    scarf_color: int


@dataclass(frozen=True)
class AnswerView:
    """답 하나의 보기 모양(server-foundation `app.services.answers`). `body`는 볼 수 없으면 None."""

    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    author_icon: Icon  # 쓴 계정의 지금 아이콘(#76 2a)
    created_at: datetime
    body: str | None
    is_mine: bool
    # `Answer.is_private`(#76 3덩어리). 남의 답은 늘 거짓(남의 나만 보는 답은 내려주지 않는다).
    is_private: bool


@dataclass(frozen=True)
class Refused:
    """계약의 오류 코드 하나(`invalid_question`, `not_participant` 등). 상태 코드는 API가 정한다."""

    code: str


@dataclass(frozen=True)
class _QuestionTally:
    """시즌 요약의 질문 하나. 본문에서 나온 값은 없다."""

    question_id: uuid.UUID
    has_mine: bool
    # #737. 보탠 사람의 지금 닉네임(보탠 질문이 아니거나 계정을 지웠으면 None), 내가 보탠 질문인지,
    # 내가 보탠 질문의 답 있음(남이 보탠 질문이면 None, 개수는 어디에도 없다).
    added_by_nickname: str | None = None
    added_by_me: bool = False
    locked: bool | None = None


@dataclass(frozen=True)
class _Participant:
    nickname: str
    icon: Icon
    is_me: bool


@dataclass(frozen=True)
class _SeasonSummary:
    questions: tuple[_QuestionTally, ...]
    participants: tuple[_Participant, ...]


@dataclass(frozen=True)
class SummaryResult:
    """`read_summary` 결과. `summary`는 볼 수 있는 계정이 아니면 None이다.

    `people_count`는 함께한 사람 수다. `summary`가 있으면 `len(summary.participants)`와 같다.
    """

    season: SeasonView
    people_count: int
    is_owner: bool
    participant: bool
    summary: _SeasonSummary | None
    reveal_seen: bool  # 이 시즌과 보는 계정의 연출 본 기록이 있는지(#76 3덩어리)
    can_contribute: bool = False  # #737: 이미 읽은 값으로 계산한다(새 문장 없음)
    # #737: `can_contribute`가 true일 때만 그 시즌의 보태기 마감, 아니면 None(같은 시즌 값).
    contribute_closes_at: datetime | None = None


@dataclass(frozen=True)
class MyAnswer:
    """보는 계정의 답 하나(본문 없이, 행 잠금). `season_id`는 이벤트 값이다.

    #176: 고치기·지우기의 판정(`rules.private_change_problem`, `rules.hide_problem`)에 쓰는 사실을
    같은 문장에서 읽어 둔다. `other_visible_count`는 같은 계정·같은 시즌에서 이 답을 뺀 보이는
    답 수.
    """

    id: uuid.UUID
    question_id: uuid.UUID
    author_nickname: str
    author_icon: Icon
    created_at: datetime
    season_id: uuid.UUID
    is_private: bool
    is_owner: bool
    reveal_at: datetime
    past_season_interval: timedelta  # #293: 전환 간격(PATCH ⑤a-2)
    is_solo_season: bool
    is_deleted_season: bool
    is_closed_season: bool  # #280: 닫힌 시즌
    question_visible: bool  # #280: 보이는 질문의 답(보관·지운 질문의 답은 보이는 답이 아니다)
    question_state: str  # #353: 질문 상태 `visible`·`archived`·`deleted`(PATCH ⑤a)
    other_visible_count: int


# ---------------------------------------------------------------- 요청 검사 (DB 없음)


def parse_body(raw: object) -> str | None:
    """문자열, 금지 글자 없음, 앞뒤 공백 제거 값이 1~2000자면 그 값. 아니면 None."""
    return clean_text(raw, _BODY_MAX)


def _revealed(reveal_at: datetime, now: datetime, roster_fixed_at: datetime | None) -> bool:
    """공개인가: 고정된 시즌(#173)이거나 `now >= reveal_at`. 정의는 seasons의 `is_revealed`다."""
    return is_revealed(reveal_at, now, roster_fixed_at=roster_fixed_at)


def _can_contribute(
    season: SeasonView,
    now: datetime,
    *,
    roster_fixed_at: datetime | None,
    is_owner: bool,
    participant: bool,
) -> bool:
    """`viewer.can_contribute`(#737): 주인이 아닌 참여자, 공개 전, 열린 시즌, 보태기 마감 전."""
    return (
        participant
        and not is_owner
        and not season.closed
        and not _revealed(season.reveal_at, now, roster_fixed_at)
        and now < contribute_closes_at(season.reveal_at, season.contribute_deadline)
    )


def season_lock_key(season_id: uuid.UUID) -> int:
    """시즌 id의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐 규칙은 틀리지 않는다.

    id 앞 4바이트를 쓰지 않는다. UUIDv7은 앞부분이 시각이라 같은 시간대의 시즌이 한 키로 묶인다.
    """
    return hashed_lock_key(season_id.bytes)


# ---------------------------------------------------------------- DB

# `User`의 아이콘 9개 열 이름(`Icon` 필드 순서). 결과 행에서 같은 이름으로 읽는다.
_ICON_FIELDS: Final = tuple(f.name for f in fields(Icon))


def _icon_columns(table: Any = User) -> list[ColumnElement[int]]:
    """`table`(users 또는 그 별칭·서브쿼리 열 모음)의 아이콘 9개 열. 이름표는 `Icon` 필드 이름."""
    return [getattr(table, f"icon_{name}").label(name) for name in _ICON_FIELDS]


def _icon_of(row: Any) -> Icon:
    """결과 행의 아이콘 9개 열(`_icon_columns` 이름표) → `Icon`."""
    return Icon(**{name: int(getattr(row, name)) for name in _ICON_FIELDS})


def _in_season(season_id: uuid.UUID) -> Select[uuid.UUID]:
    return select(Question.id).where(Question.season_id == season_id)


def _visible_in_season(season_id: uuid.UUID) -> Select[uuid.UUID]:
    """이 시즌의 보이는 질문(`state = "visible"`, #280)의 id. 보이는 답은 여기에 달린 답이다.

    `_in_season`에는 상태 조건을 넣지 않는다: 시즌 답 1000개 제한과 공개 전 참여자는 질문 상태와
    상관없이 모든 행을 센다.
    """
    return select(Question.id).where(Question.season_id == season_id, Question.state == _VISIBLE)


def _visible_mine_in_season(season_id: Any, user_id: Any) -> ColumnElement[bool]:
    """이 시즌에 이 계정의 보이는 답이 있으면 참(`rules.is_participant`의 `has_visible_answer`).

    `season_id`·`user_id`는 값이나 바깥 문장의 열 식이다(`can_view_season_clause`가 열 식을 넘긴다).
    참여자 조건은 이 식 하나다. 시즌 요약·답 목록·아지트의 함께한 시즌이 모두 이것을 쓴다.
    """
    # 바깥 문장의 열(`season_id`, `user_id`)은 바깥 FROM에 맞추고 답·질문 표는 늘 이 문장 안에 둔다.
    return (
        exists()
        .where(
            Answer.user_id == user_id,
            Answer.is_private.is_(false()),
            Answer.question_id == Question.id,
            Question.season_id == season_id,
            Question.state == _VISIBLE,
        )
        .correlate_except(Answer, Question)
    )


def _uuid_expr(value: Any) -> Any:
    """열 식(ORM 속성 포함)은 그대로, 값은 UUID 바인드로. `None`은 NULL 바인드."""
    if isinstance(value, ClauseElement) or hasattr(value, "__clause_element__"):
        return value
    return literal(value, Uuid)


def can_view_season_clause(
    *, season_id: Any, owner_user_id: Any, user_id: Any
) -> ColumnElement[bool]:
    """볼 수 있는 계정(시즌 주인 또는 참여자)의 SQL 조건(`rules.can_view_season` +
    `rules.is_participant`의 SQL 사본).

    인자는 열 식이나 값이다. 주인 없는 시즌(`owner_user_id`가 NULL)은 주인 쪽이 늘 거짓이다.
    참여자 쪽은 `_visible_mine_in_season` 하나를 쓴다(판정을 두 곳에 다시 쓰지 않는다).
    """
    owner = _uuid_expr(owner_user_id)
    viewer = _uuid_expr(user_id)
    return or_(
        and_(owner.is_not(None), owner == viewer),
        _visible_mine_in_season(_uuid_expr(season_id), viewer),
    )


_PRIVATE: Final = "private"


def _locked_season(season_id: uuid.UUID, *columns: Any) -> Select[*tuple[Any, ...]]:
    """시즌 행을 `FOR KEY SHARE`로 잠그고 `reveal_at`·`visibility`·`owner_user_id`·
    `roster_fixed_at`(#173)과 `columns`를 한 문장으로 읽는다. 시즌이 없거나 지운 시즌(#176)이면
    행이 없다.

    공개일 예약 작업은 같은 행을 `FOR UPDATE`로 잠그고 명단을 고정하므로, 고정이 커밋 전이면
    기다렸다가 고정된 값을 읽는다(contracts/reveal-job.md).

    `columns`(하위 질의)는 이 문장의 스냅샷을 본다. 잠금을 기다린 동안 바뀐 것은 잠근 시즌 행뿐이고
    (READ COMMITTED의 재확인으로 최신 값), 답·질문은 바꾸기가 고치지 않는다.
    """
    return (
        select(
            Season.reveal_at,
            Season.visibility,
            Season.owner_user_id,
            Season.roster_fixed_at,
            Season.closed_at,
            Season.past_season_interval,
            *columns,
        )
        .where(Season.id == season_id, Season.deleted_at.is_(None))
        .with_for_update(of=Season, read=True, key_share=True)
    )


@dataclass(frozen=True)
class _AnswerSeason:
    """`locked_season_of_answer`의 결과: 그 답의 시즌 사실(시즌 행 잠금 아래에서 읽은 값)과 보는
    계정이 참여자인지."""

    season_id: uuid.UUID
    reveal_at: datetime
    roster_fixed_at: datetime | None
    is_solo: bool
    is_owner: bool
    is_participant: bool


async def locked_season_of_answer(
    session: AsyncSession, answer_id: uuid.UUID, viewer_id: uuid.UUID
) -> _AnswerSeason | None:
    """그 답의 시즌 행을 `FOR KEY SHARE`로 잠그고(시즌 열만), 잠근 **뒤 다음 문장에서** 보는
    계정의 참여 여부를 읽는다. 답이 없거나 그 시즌이 지운 시즌이면 None.

    문장 둘이다. 시즌 잠금 문장은 시즌 열만 읽는다(답은 위치를 찾는 하위 질의뿐). 참여 여부를 같은
    문장에서 읽으면 잠금을 기다리는 동안 바뀐 것(질문 보관, 나만 보기)을 옛 스냅샷으로 보고(READ
    COMMITTED는 잠근 행만 다시 확인한다), 참여자가 아닌데 참여자로 판정한다(db-reviewer #481: 질문
    보관과 겹친 POST가 `403` 대신 `201`). 그래서 참여 여부는 잠그지 않는 별도 문장이다. 이 문장은
    답 행을 잠그지 않는다: 호출자가 참여자임을 확인한 **뒤에야** 답 행을 잠근다. 참여 판정을 이
    문장이나 답 행 잠금 뒤로 옮기면 계정 삭제(답 지우기 → 지울 시즌 지우기)와 교착이 생긴다.

    시즌 잠금은 `PATCH /answers/{id}`와 같다. 공개일·열람 범위 바꾸기(`FOR UPDATE`), 공개일 예약
    작업의 명단 고정과 서로의 앞이나 뒤에 일어난 것처럼 끝난다.
    """
    of_answer = (
        select(Question.season_id)
        .join(Answer, Answer.question_id == Question.id)
        .where(Answer.id == answer_id)
        .scalar_subquery()
    )
    season = (
        await session.execute(
            select(
                Season.id,
                Season.reveal_at,
                Season.roster_fixed_at,
                Season.visibility,
                Season.owner_user_id,
            )
            .where(Season.id == of_answer, Season.deleted_at.is_(None))
            .with_for_update(of=Season, read=True, key_share=True)
        )
    ).first()
    if season is None:
        return None
    participant = await session.scalar(select(_visible_mine_in_season(season.id, viewer_id)))
    return _AnswerSeason(
        season_id=season.id,
        reveal_at=season.reveal_at,
        roster_fixed_at=season.roster_fixed_at,
        is_solo=season.visibility == _SOLO_VISIBILITY,
        is_owner=season.owner_user_id == viewer_id,
        is_participant=bool(participant),
    )


def _hidden_from(locked: Any, user_id: uuid.UUID) -> bool:
    """잠금 아래 다시 읽은 시즌 행이 이 계정에게 없는 것과 같은지: 혼자 시즌인데 주인이 아니다
    (#172 "혼자 시즌의 초대 코드 경로"). 행이 없으면(지워짐) 호출자가 따로 본다."""
    return bool(locked.visibility == _PRIVATE and locked.owner_user_id != user_id)


def _season_answers(season_id: uuid.UUID) -> Select[uuid.UUID, uuid.UUID, bool]:
    """시즌의 답 (`question_id`, `user_id`, `hidden`). 본문 열은 없다.

    `hidden`: 보이는 답이 아니다 = 나만 보는 답이거나 보관한 질문·지운 질문에 달린 답(#280).
    """
    return (
        select(
            Answer.question_id,
            Answer.user_id,
            (Answer.is_private | (Question.state != _VISIBLE)).label("hidden"),
        )
        .join(Question, Question.id == Answer.question_id)
        .where(Question.season_id == season_id)
    )


def _participation_row(hidden: ColumnElement[bool]) -> ColumnElement[bool]:
    """규칙의 사본: 시즌 답 한 행이 그 계정을 참여자로 만드는가(`rules.is_participant`).

    계정의 행 가운데 하나라도 참이면 참여자다. 공개 전후 같이 보이는 답(`hidden`이 아닌 답: 나만
    보는 답도, 보관·지운 질문의 답도 아님, #280, #420)만. 함께한 사람·시즌 요약의 참여자를 한
    스냅샷 안에서 고르려고 SQL로 옮겼다. 단위 테스트가 DB로 모든 경우가 `rules.is_participant`와
    같은지 확인한다.
    """
    return hidden.is_(false())


def _together(
    season: Season, answer_user_id: ColumnElement[uuid.UUID], counted: ColumnElement[bool]
) -> Select[*tuple[Any, ...]]:
    """함께한 사람의 (`id`, `nickname`, `nickname_key`, 아이콘 9개 열). `answer_user_id`는 시즌 답의
    `user_id` 열, `counted`는 그 답 행이 참여자를 만드는지(`_participation_row`).

    계정 id 집합(답한 계정 UNION 시즌 주인)을 먼저 배열로 만들고 `users` PK로 찾는다.
    `id IN (...) OR id = 주인`으로 쓰면 OR 때문에 `users` 전체를 읽을 수 있다.
    주인 없는 시즌은 주인 줄이 없다. 답이 있는 계정은 닉네임이 있으므로(계약)
    `nickname IS NOT NULL`은 닉네임 없는 주인만 뺀다.
    """
    answered = select(answer_user_id.label("user_id")).where(counted)
    ids = (
        answered.distinct()
        if season.owner_user_id is None
        else union(answered, select(literal(season.owner_user_id, Uuid)))
    )
    # `id = ANY(array(...))`: id 집합을 먼저 배열로 만들어 users PK로만 찾는다. 조인으로 쓰면
    # users가 10만 행 근처일 때 플래너가 Hash Join + users 전체 읽기를 고른다(#76 db-reviewer 3c).
    return select(User.id, User.nickname, User.nickname_key, *_icon_columns()).where(
        User.id == any_(func.array(ids.scalar_subquery())),
        User.nickname.is_not(None),
    )


async def people_count(session: AsyncSession, season: Season, *, now: datetime) -> int:
    """함께한 사람 수(참여자 정의는 공개 전후로 같다, #420). 닉네임은 결과 행에 나오지 않는다."""
    require_aware(now)
    answers = _season_answers(season.id).subquery()
    together = _together(season, answers.c.user_id, _participation_row(answers.c.hidden)).subquery()
    n = await session.scalar(select(func.count()).select_from(together))
    return int(n or 0)


def _by_nickname_key(people: Iterable[tuple[str, str, Icon, bool]]) -> tuple[_Participant, ...]:
    """(`nickname`, `nickname_key`, 아이콘, 보는 계정인지)를 `nickname_key` 코드 포인트
    오름차순으로.

    SQL `ORDER BY`를 쓰지 않는다. 계약이 파이썬 문자열 비교로 정하므로 DB 콜레이션과 상관없게 같은
    연산을 쓴다. `nickname_key`는 UNIQUE라 순서가 하나로 정해진다. 최대 1001명이다.
    """
    return tuple(
        _Participant(nickname, icon, is_me) for nickname, _, icon, is_me in sorted(people, key=_key)
    )


def _key(person: tuple[str, str, Icon, bool]) -> str:
    return person[1]


_MINE: Final = "mine"
_PERSON: Final = "person"
_COUNT: Final = "count"
_SEEN: Final = "seen"
_ADDED: Final = "added"


def _can_view_sql(is_owner: bool, is_participant: ColumnElement[bool]) -> ColumnElement[bool]:
    """`rules.can_view_season`을 한 문장 안으로 옮긴 식(시즌 요약이 닉네임 행을 고르는 데 쓴다).

    판정은 `rules`의 것이다. 이 식은 같은 스냅샷 안에서 닉네임이 결과 행에 나올지 정하려고 SQL로
    옮긴 사본이고, 단위 테스트가 모든 조합에서 `rules.can_view_season`과 같은지 DB로 확인한다.
    """
    return literal(is_owner, Boolean) | is_participant


def _viewer_facts(
    season: Season, user_id: uuid.UUID, is_owner: bool
) -> CompoundSelect[*tuple[Any, ...]]:
    """보는 계정과 함께한 사람에 관한 사실을 한 문장으로. 태그(`kind`)를 단 행들:

    - `mine`: 보는 계정이 답한 질문 id와 그 답이 나만 보는 답인지(질문마다 한 행, `is_private`).
      파이썬에서 `rules.is_participant`에 묻는다. 같은 판정의 SQL 사본(`_participation_row`)으로
      아래 `person`·`count`를 고른다.
    - `person`: 볼 수 있는 계정(주인 또는 참여자)일 때만, 함께한 사람마다 한 행(닉네임·아이콘).
    - `count`: 볼 수 있는 계정이 아닐 때만 한 행, 함께한 사람 수. 닉네임·아이콘은 나오지 않는다.
    - `added`(#737): 볼 수 있는 계정일 때만, 이 시즌의 보탠 질문마다 한 행(`question_id`,
      보탠 사람의 지금 닉네임, `is_me`, `hidden` 자리에 `locked`). `locked`(그 질문의 답 있음)는
      보는 계정이 보탠 질문일 때만 `EXISTS`로 계산하고 아니면 `NULL`이다: `CASE`가 남의 질문의
      답 있음을 계산하지도 결과 행에 싣지도 않는다. 개수는 만들지 않는다. 질문 수와 상관없이
      문장 하나다.
    - `seen`: 이 시즌과 보는 계정의 연출 본 기록(`reveal_seen`)이 있으면 한 행. 볼 수 있는지와
      상관없다(계약 `viewer.reveal_seen`). 기본 키 두 열로 찾는다(계정당 행이 적어 플래너는
      `ix_reveal_seen_user_id`를 고르기도 한다).

    격리 수준은 READ COMMITTED 그대로다. 문장 하나는 스냅샷 하나를 보므로 `has_mine`,
    `is_participant`, 볼 수 있는지, `participants`·`people_count`가 서로 어긋나지 않는다.
    여러 문장으로 나누면 그 사이에 커밋된 답 때문에 어긋날 수 있다. REPEATABLE READ는 쓰지 않는다
    (읽기 전용이면 계정 행 `FOR KEY SHARE`와 충돌하고, 읽기·쓰기면 직렬화 오류로 503이 된다).
    """
    sa = _season_answers(season.id).cte("sa")
    # 한 계정은 질문 하나에 답 하나(UNIQUE)라 질문마다 한 행이다.
    mine = select(sa.c.question_id, sa.c.hidden).where(sa.c.user_id == user_id).cte("mine")
    participates = exists(select(mine.c.question_id).where(_participation_row(mine.c.hidden)))
    viewable = select(_can_view_sql(is_owner, participates).label("v")).scalar_subquery()
    people = _together(season, sa.c.user_id, _participation_row(sa.c.hidden)).cte("people")
    no_id = null().cast(Uuid)
    no_text = null().cast(Text)
    no_bool = null().cast(Boolean)
    no_icon = [null().cast(Integer).label(name) for name in _ICON_FIELDS]
    return union_all(
        select(
            literal(_MINE, Text).label("kind"),
            mine.c.question_id,
            mine.c.hidden.label("hidden"),
            no_text.label("nickname"),
            no_text.label("nickname_key"),
            *no_icon,
            no_bool.label("is_me"),
            null().cast(Integer).label("n"),
        ),
        select(
            literal(_PERSON, Text),
            no_id,
            no_bool,
            people.c.nickname,
            people.c.nickname_key,
            *(people.c[name] for name in _ICON_FIELDS),
            people.c.id == user_id,
            null().cast(Integer),
        ).where(viewable),
        select(
            literal(_COUNT, Text),
            no_id,
            no_bool,
            no_text,
            no_text,
            *no_icon,
            no_bool,
            func.count(),
        )
        .select_from(people)
        .having(~viewable),
        select(
            literal(_ADDED, Text),
            Question.id,
            case(
                (
                    Question.added_by_user_id == user_id,
                    exists().where(Answer.question_id == Question.id),
                ),
                else_=null().cast(Boolean),
            ).label("hidden"),
            select(User.nickname)
            .where(User.id == Question.added_by_user_id)
            .correlate(Question)
            .scalar_subquery(),
            no_text,
            *no_icon,
            Question.added_by_user_id == user_id,
            null().cast(Integer),
        ).where(
            Question.season_id == season.id,
            Question.added_by_user_id.is_not(None),
            viewable,
        ),
        select(
            literal(_SEEN, Text),
            no_id,
            no_bool,
            no_text,
            no_text,
            *no_icon,
            no_bool,
            null().cast(Integer),
        ).where(exists().where(RevealSeen.season_id == season.id, RevealSeen.user_id == user_id)),
    )


async def read_summary(
    session: AsyncSession, season: Season, user_id: uuid.UUID, now: datetime
) -> SummaryResult:
    """시즌 요약(`GET /invites/{code}/summary`). 시즌 행은 이미 읽은 값을 쓴다(`reveal_at`을 다시
    읽지 않는다).

    문장 둘: 질문(질문만 읽는다), 보는 계정·함께한 사람·연출 본 기록에 관한 사실(`_viewer_facts`).
    답 본문과 본문에서 나온 값은 어떤 SELECT에도 없다(공개 전후 같음). `has_mine`은 나만 보는 답도
    센다. 참여자·함께한 사람은 공개 전후 같이 보이는 답만 센다(#176, #420).
    볼 수 있는 계정이 아니면 함께한 사람의 닉네임이 결과 행에 나오지 않는다(수만).
    """
    require_aware(now)
    is_owner = season.owner_user_id == user_id
    view = await view_of(session, season, now)  # 공개 전이면 공개일 질문 문장 없음(#137)
    rows = (await session.execute(_viewer_facts(season, user_id, is_owner))).all()
    mine_rows = [r for r in rows if r.kind == _MINE]
    mine = {r.question_id for r in mine_rows}
    participant = rules.is_participant(
        has_visible_answer=any(not r.hidden for r in mine_rows),
    )
    seen = any(r.kind == _SEEN for r in rows)
    if not rules.can_view_season(is_owner=is_owner, is_participant=participant):
        (n,) = (int(r.n) for r in rows if r.kind == _COUNT)
        return SummaryResult(view, n, is_owner, participant, None, seen)
    people = _by_nickname_key(
        (r.nickname, r.nickname_key, _icon_of(r), bool(r.is_me)) for r in rows if r.kind == _PERSON
    )
    added = {r.question_id: r for r in rows if r.kind == _ADDED}
    questions = tuple(_tally(q.id, q.id in mine, added.get(q.id)) for q in view.questions)
    summary = _SeasonSummary(questions, people)
    can_contribute = _can_contribute(
        view,
        now,
        roster_fixed_at=season.roster_fixed_at,
        is_owner=is_owner,
        participant=participant,
    )
    return SummaryResult(
        view,
        len(people),
        is_owner,
        participant,
        summary,
        seen,
        can_contribute=can_contribute,
        contribute_closes_at=(
            contribute_closes_at(season.reveal_at, season.contribute_deadline)
            if can_contribute
            else None
        ),
    )


def _tally(question_id: uuid.UUID, has_mine: bool, added: Any | None) -> _QuestionTally:
    """요약의 질문 하나. `added`는 그 질문의 `_ADDED` 행(보탠 질문이 아니면 None)."""
    if added is None:
        return _QuestionTally(question_id, has_mine)
    mine = bool(added.is_me)
    # `locked`는 내가 보탠 질문에서만 값이다(`_viewer_facts`의 `CASE`가 남의 질문에는 NULL).
    return _QuestionTally(
        question_id, has_mine, added.nickname, mine, bool(added.hidden) if mine else None
    )


async def list_answer_page(
    session: AsyncSession,
    season: Season,
    user_id: uuid.UUID,
    now: datetime,
    *,
    question_id: uuid.UUID | None,
    author: tuple[bool, str | None] = (True, None),
    limit: int,
    after: tuple[datetime, uuid.UUID] | None,
) -> tuple[list[AnswerView], bool] | Refused:
    """답 목록 한 페이지와 뒤에 더 있는지. `created_at` 오름차순, 같으면 `id` 오름차순.

    - `question_id`가 이 시즌의 질문이 아니면 `invalid_question`(볼 수 있는 계정인지보다 먼저).
    - 범위는 `rules.answer_list_scope`다. `_scope_where`를 WHERE에 건다(볼 수 있는 계정이 아니어도
      내 답은 준다, #176). 남의 범위 밖 답 행(공개 전 남의 답, 남의 나만 보는 답, 볼 수 없는 계정의
      남의 답)은
      결과에 나오지 않고, `limit + 1`도 이 조건 안에서 세므로 뒤에 더 있는지도 범위 안의 답만으로
      정해진다. 본문을 읽은 뒤 파이썬에서 거르지 않는다.
    - `author`(#501) = (맞는지, 조회 키). 맞지 않으면(여러 번·조회 키 없음) `invalid_nickname`(질문
      검사 뒤, 볼 수 있는 계정인지보다 먼저). 키가 있으면 범위 **안에서** `nickname_key`가 이 조회
      키인 계정의 답만 남긴다. 범위 조건에 AND로 더하므로 새는 답이 없고, `limit + 1`과 뒤에 더
      있는지도 거른 뒤로 정한다. 모르는 키는 빈 목록이다(스칼라 하위 질의가 NULL이라 어떤 행도
      맞지 않는다). 문장 수는 그대로다.
    - `after`는 정렬 순서의 위치다(계정·시즌·필터를 담지 않는다). 그 위치의 답이 지워졌어도 된다.
    - 공개 전·공개(#172): 이미 읽은 `season.reveal_at`으로 공개 전이면 그대로 공개 전이다. 공개로
      보이면 검사 문장을 시즌 행 `FOR KEY SHARE`로 바꿔 `reveal_at`·열람 범위·주인을 다시 읽고 그
      값으로 다시 판단한다(지워졌거나 혼자 시즌이고 주인이 아니면 `not_found`). 문장 수는 같다.
    - 고정된 시즌(#173): 이미 읽은 `season.roster_fixed_at`이 있으면 공개이고 다시 읽지 않는다.
      잠금 없이 읽어 고정 전으로 보였으면 위 규칙대로다(공개 전으로 잘못 보는 쪽은 덜 보여 줄 뿐).
    """
    require_aware(now)
    question_ok: ColumnElement[bool] = (
        exists().where(
            Question.id == question_id,
            Question.season_id == season.id,
            Question.state == _VISIBLE,
        )
        if question_id is not None
        else true()
    )
    facts = (
        question_ok.label("question_ok"),
        _visible_mine_in_season(season.id, user_id).label("has_visible"),
    )
    reveal_at, owner_user_id = season.reveal_at, season.owner_user_id
    fixed_at = season.roster_fixed_at
    # 잠금 없이 읽은 값으로 이미 고정된 시즌이면 공개로 정해졌다(고정은 되돌릴 수 없고, 고정된
    # 시즌은 두 PUT이 거절하므로 열람 범위도 바뀌지 않는다). 다시 읽지 않는다(db-reviewer #173).
    if fixed_at is None and _revealed(reveal_at, now, None):
        locked = (await session.execute(_locked_season(season.id, *facts))).one_or_none()
        if locked is None or _hidden_from(locked, user_id):
            return Refused("not_found")
        checked = locked
        reveal_at, owner_user_id = locked.reveal_at, locked.owner_user_id
        fixed_at = locked.roster_fixed_at
    else:
        checked = (await session.execute(select(*facts))).one()
    if not checked.question_ok:
        return Refused("invalid_question")
    author_ok, author_key = author
    if not author_ok:
        return Refused("invalid_nickname")
    can_view = rules.can_view_season(
        is_owner=owner_user_id == user_id,
        is_participant=rules.is_participant(
            has_visible_answer=bool(checked.has_visible),
        ),
    )
    scope = rules.answer_list_scope(can_view=can_view, revealed=_revealed(reveal_at, now, fixed_at))
    in_scope = _scope_where(scope, user_id)

    # `user_id`는 NOT NULL이고 INNER JOIN이라 NULL이 나오지 않는다.
    is_mine = Answer.user_id == user_id
    page = (
        select(
            Answer.id,
            Answer.question_id,
            Answer.author_nickname,
            Answer.created_at,
            Answer.user_id,
            is_mine.label("is_mine"),
            Answer.is_private,
            Answer.body,
        )
        .join(Question, Question.id == Answer.question_id)
        .where(Question.season_id == season.id, Question.state == _VISIBLE, in_scope)
    )
    if question_id is not None:
        page = page.where(Answer.question_id == question_id)
    if author_key is not None:
        page = page.where(
            Answer.user_id
            == select(User.id).where(User.nickname_key == author_key).scalar_subquery()
        )
    if after is not None:
        at, after_id = after
        page = page.where(
            tuple_(Answer.created_at, Answer.id)
            > tuple_(literal(at, Answer.created_at.type), literal(after_id, Answer.id.type))
        )
    # 페이지(`limit + 1`행)를 먼저 자른 뒤 작성자 행을 PK로 찾는다(작성자 아이콘). 조인을 자르기
    # 전에 하면 시즌의 답마다 users를 찾을 수 있다(#76 2a db-reviewer).
    p = page.order_by(Answer.created_at, Answer.id).limit(limit + 1).subquery("p")
    stmt = (
        select(
            p.c.id,
            p.c.question_id,
            p.c.author_nickname,
            p.c.created_at,
            p.c.is_mine,
            p.c.is_private,
            p.c.body,
            *_icon_columns(User),
        )
        .join(User, User.id == p.c.user_id)
        .order_by(p.c.created_at, p.c.id)
    )
    rows = (await session.execute(stmt)).all()
    views = [
        AnswerView(
            id=r.id,
            question_id=r.question_id,
            author_nickname=r.author_nickname,
            author_icon=_icon_of(r),
            created_at=r.created_at,
            body=r.body,
            is_mine=bool(r.is_mine),
            is_private=bool(r.is_private),
        )
        for r in rows[:limit]
    ]
    return views, len(rows) > limit


def _scope_where(
    scope: Literal["mine", "mine_and_shared"], user_id: uuid.UUID
) -> ColumnElement[bool]:
    """`rules.answer_list_scope`의 범위를 `answers` 행 조건으로(규칙의 사본).

    이 조건에 드는 답 = `rules.can_read_answer`가 참인 답이다(`"mine"`은 공개 전이거나 볼 수 있는
    계정이 아닐 때, `"mine_and_shared"`는 볼 수 있는 계정의 공개 뒤). 단위 테스트가 DB로 모든 경우를
    대조한다.
    """
    mine = Answer.user_id == user_id
    if scope == "mine":
        return mine
    return or_(mine, Answer.is_private.is_(false()))


async def lock_season_key(session: AsyncSession, key: int) -> None:
    """`season_lock_key`로 뽑은 키의 답 잠금(트랜잭션 끝까지, 네임스페이스 "RETA")."""
    await advisory_xact_lock(session, RETA, key)


async def _lock_season(session: AsyncSession, season_id: uuid.UUID) -> None:
    await lock_season_key(session, season_lock_key(season_id))


class _Checked:
    """`create_answer`가 읽은 값: 잠근 시즌 행의 열(`locked`)과 그 뒤에 읽은 검사 값(`facts`)."""

    def __init__(self, locked: Any, facts: Any) -> None:
        self.reveal_at: datetime = locked.reveal_at
        self.owner_user_id: uuid.UUID | None = locked.owner_user_id
        self.roster_fixed_at: datetime | None = locked.roster_fixed_at
        self.closed_at: datetime | None = locked.closed_at
        self.past_season_interval: timedelta = locked.past_season_interval
        self.phase: str | None = facts.phase
        self.has_visible: bool = bool(facts.has_visible)
        self.answered: bool = bool(facts.answered)
        self.n: int = int(facts.n)


async def create_answer(
    session: AsyncSession,
    season: Season,
    user_id: uuid.UUID,
    body: Mapping[str, Any],
    now: datetime,
) -> tuple[AnswerView, str] | Refused:
    """계약의 검사 4~10단계를 순서대로 하고 답을 건다. `body`는 JSON 객체다(3단계는 호출자).

    성공이면 (건 답, 그 질문의 `answer_phase`). `answer_phase`는 `answer_written` 이벤트 값이고
    검사 문장에서 이미 읽은 값이다(contracts/events-and-logs.md, 문장을 더하지 않는다).

    검사 전에 시즌을 잠근다. 계정 삭제(accounts 기능)는 지울 시즌을 판단하기 전에
    같은 잠금을 잡으므로, 잠근 뒤에도 시즌이 있으면 이 트랜잭션이 끝날 때까지 지워지지 않고, 이미
    지워졌으면 `not_found`다(질문을 못 찾아 `invalid_question`이 되거나 FK 위반 503이 되지 않는다).
    """
    require_aware(now)
    await _lock_season(session, season.id)

    # 4. 닉네임. FOR SHARE: 이 트랜잭션이 끝날 때까지 닉네임이 바뀌지 않는다. 아이콘도 같은 행에서
    # 읽는다(응답의 `author_icon`). 닉네임이 있으면 아이콘도 있다(DB CHECK).
    me = (
        await session.execute(
            select(User.nickname, *_icon_columns())
            .where(User.id == user_id)
            .with_for_update(read=True)
        )
    ).one()
    nickname: str | None = me.nickname

    # 시즌 행을 `FOR KEY SHARE`로 잠그고 공개일·"누가"·`closed_at`만 읽는다. 질문·답에 관한
    # 검사 값은 잠근 **뒤에 시작한 별도 문장**으로 읽는다(db-reviewer #280). 잠금과 한 문장이면
    # 하위 질의가 잠금을 기다리기 전의 스냅샷을 봐서, 기다리는 동안 커밋된 질문 보관·지우기
    # (시즌 주인의 관리 요청)가 보이지 않는다(보관한 질문에 답이 201로 들어간다). 잠근 뒤에는
    # 관리 요청이 이 트랜잭션이 끝날 때까지 기다리므로 두 번째 문장이 읽은 값이 끝까지 맞다.
    # 지운 시즌(#176)은 행이 없다(`_locked_season`). 판단은 계약 순서 그대로 아래에서 한다.
    question_id = parse_uuid(body.get("question_id"))
    in_season = _in_season(season.id)
    locked = (await session.execute(_locked_season(season.id))).one_or_none()
    if locked is None or _hidden_from(locked, user_id):
        return Refused("not_found")
    facts = (
        await session.execute(
            select(
                select(Question.answer_phase)
                .where(
                    Question.id == question_id,
                    Question.season_id == season.id,
                    Question.state == _VISIBLE,
                )
                .scalar_subquery()
                .label("phase"),
                _visible_mine_in_season(season.id, user_id).label("has_visible"),
                exists()
                .where(Answer.question_id == question_id, Answer.user_id == user_id)
                .label("answered"),
                select(func.count(Answer.id))
                .where(Answer.question_id.in_(in_season))
                .scalar_subquery()
                .label("n"),
            )
        )
    ).one()
    checked = _Checked(locked, facts)
    if nickname is None:
        return Refused("nickname_required")

    # 5. 이 시즌의 질문인지. `question_id`가 UUID가 아니면 NULL과 비교해 `phase`가 NULL이다.
    phase: str | None = checked.phase if question_id is not None else None
    if question_id is None or phase is None:
        return Refused("invalid_question")

    # 6. 본문.
    text = parse_body(body.get("body"))
    if text is None:
        return Refused("invalid_answer_body")

    # 6a. 지난 시즌(#293)이 닫힌 시즌보다 먼저다. 공개일·전환 간격은 잠금 아래에서 읽은 값이고
    # `now`는 요청을 시작한 때의 한 값이다(잠근 뒤 시계를 다시 읽지 않는다).
    if is_past_season(checked.reveal_at, now, interval=checked.past_season_interval):
        return Refused("season_past")
    # 6a. 닫힌 시즌(#280). 잠금 아래에서 읽은 `closed_at`이다.
    if checked.closed_at is not None:
        return Refused("season_closed")

    # 7, 8. 답 받는 기간과 공개 뒤 질문의 볼 수 있는 계정(`rules.write_problem`). 잠금 아래 다시
    # 읽은 `reveal_at`·`roster_fixed_at`(#173)·주인으로(#172).
    can_view = rules.can_view_season(
        is_owner=checked.owner_user_id == user_id,
        is_participant=rules.is_participant(
            has_visible_answer=bool(checked.has_visible),
        ),
    )
    problem = rules.write_problem(
        answer_phase=phase,
        revealed=_revealed(checked.reveal_at, now, checked.roster_fixed_at),
        can_view=can_view,
    )
    if problem is not None:
        return Refused(problem)

    # 9, 10.
    if checked.answered:
        return Refused("already_answered")
    if int(checked.n) >= _SEASON_ANSWER_LIMIT:
        return Refused("season_full")

    answer_id = uuid.uuid4()
    inserted = await session.scalar(
        pg_insert(Answer)
        .values(
            id=answer_id,
            question_id=question_id,
            author_nickname=nickname,
            user_id=user_id,
            body=text,
            created_at=now,
            is_private=False,  # 처음부터 나만 보는 답으로 쓰는 길은 없다(계약)
        )
        .on_conflict_do_nothing(index_elements=[Answer.question_id, Answer.user_id])
        .returning(Answer.id)
    )
    if inserted is None:
        return Refused("already_answered")
    written = AnswerView(
        id=answer_id,
        question_id=question_id,
        author_nickname=nickname,
        author_icon=_icon_of(me),
        created_at=now,
        body=text,
        is_mine=True,
        is_private=False,
    )
    return written, phase


async def find_my_answer(
    session: AsyncSession, answer_id: uuid.UUID, user_id: uuid.UUID
) -> MyAnswer | None:
    """보는 계정의 답이면 그 행(잠금, 본문 없이)과 판정에 쓸 시즌 사실. 없거나 남의 답이면
    None(구분하지 않는다).

    고치기·지우기는 공개 전후와 질문 종류에 상관없이 늘 받으므로(내 답은 `rules.can_read_answer`가
    늘 참, #76 3덩어리) 시즌·질문 종류로 판단하지 않는다. 지운 시즌의 답도 찾는다(#176, 다이어리에서
    고치기). 그래서 시즌 잠금에 `deleted_at` 조건이 없다.

    문장 둘(#173). (1) 그 답의 시즌 행을 `FOR KEY SHARE`로 잠근다. 공개일 예약 작업(`FOR UPDATE`)이
    고정 중이면 기다리고, 이 요청이 먼저면 작업이 이 트랜잭션 끝까지 기다린다. 그래서 지우기와 명단
    고정이 서로의 앞이나 뒤에 일어난 것처럼 끝난다. (2) 답 행을 `FOR UPDATE`로 잠그고 읽는다. 같은
    답의 PATCH·DELETE는 여기서 줄 서고, 앞 요청이 지웠으면 기다린 뒤 행을 찾지 못해 None(404)이다.
    순서는 시즌 → 답이다: 답 → 시즌이면 주인 계정 삭제(시즌 행 DELETE → CASCADE로 이 답 행)와
    고리가 생긴다.

    "같은 시즌에서 이 답을 뺀 보이는 답 수"(`other`)는 문장 (2)의 부분 질의다. 호출자가 계정 행을
    `FOR UPDATE`로 잡은 **뒤의 별도 문장**이어야 한다(db-reviewer 3a): READ COMMITTED에서 이
    문장의 스냅샷은 잠금을 얻은 뒤에 잡히므로 앞서 같은 계정을 잠갔던 요청이 커밋한 나만 보기·
    지우기를 본다.
    잠금과 같은 문장에 넣으면 잠금을 기다린 뒤 다시 확인하는 것은 잠근 행뿐이고 부분 질의는 옛
    스냅샷 그대로라 두 요청이 모두 "다른 보이는 답 1개"를 보고 둘 다 숨길 수 있다. 이 문장의 답 행
    `FOR UPDATE`는 기다리지 않는다: 내 답 행을 바꾸는 쓰기는 모두 같은 계정 행 잠금을 먼저 쥔다.
    센 때 쓰는 인덱스: `questions.season_id`(`uq_questions_season_id_position`) →
    `uq_answers_question_id_user_id`.
    """
    other_answer = aliased(Answer)
    other_question = aliased(Question)
    other = (
        select(func.count())
        .select_from(other_answer)
        .join(other_question, other_question.id == other_answer.question_id)
        .where(
            other_question.season_id == Question.season_id,
            other_question.state == _VISIBLE,
            other_answer.user_id == user_id,
            other_answer.is_private.is_(false()),
            other_answer.id != answer_id,
        )
        .scalar_subquery()
    )

    of_mine = (
        select(Question.season_id)
        .join(Answer, Answer.question_id == Question.id)
        .where(Answer.id == answer_id, Answer.user_id == user_id)
        .scalar_subquery()
    )
    season = (
        await session.execute(
            select(Season.id)
            .where(Season.id == of_mine)
            .with_for_update(of=Season, read=True, key_share=True)
        )
    ).first()
    if season is None:
        return None

    row = (
        await session.execute(
            select(
                Answer.id,
                Answer.question_id,
                Answer.author_nickname,
                Answer.created_at,
                Answer.is_private,
                *_icon_columns(),
                Question.season_id,
                Season.owner_user_id,
                Season.reveal_at,
                Season.past_season_interval,
                Season.visibility,
                Season.deleted_at,
                Season.closed_at,
                Question.state.label("question_state"),
                other.label("other"),
            )
            .join(Question, Question.id == Answer.question_id)
            .join(Season, Season.id == Question.season_id)
            .join(User, User.id == Answer.user_id)
            .where(Answer.id == answer_id, Answer.user_id == user_id)
            .with_for_update(of=Answer)
        )
    ).first()
    if row is None:
        return None
    return MyAnswer(
        id=row.id,
        question_id=row.question_id,
        author_nickname=row.author_nickname,
        author_icon=_icon_of(row),
        created_at=row.created_at,
        season_id=row.season_id,
        is_private=bool(row.is_private),
        is_owner=row.owner_user_id == user_id,
        reveal_at=row.reveal_at,
        past_season_interval=row.past_season_interval,
        is_solo_season=row.visibility == _SOLO_VISIBILITY,
        is_deleted_season=row.deleted_at is not None,
        is_closed_season=row.closed_at is not None,
        question_visible=row.question_state == _VISIBLE,
        question_state=row.question_state,
        other_visible_count=int(row.other),
    )


def _hide_problem(mine: MyAnswer) -> str | None:
    """이 답을 보이지 않게 만들면 거절인가(`rules.hide_problem`).

    공개 전후와 명단 고정 여부는 보지 않는다(#420, 12-10 결정을 덮었다).
    """
    return rules.hide_problem(
        is_solo_season=mine.is_solo_season,
        is_deleted_season=mine.is_deleted_season,
        answer_is_visible=not mine.is_private and mine.question_visible,
        other_visible_count=mine.other_visible_count,
    )


async def update_answer(
    session: AsyncSession,
    mine: MyAnswer,
    *,
    body: str | None,
    is_private: bool | None,
    now: datetime,
) -> AnswerView | Refused:
    """준 값만 바꾼다(PATCH: 고쳐 남기기, 나만 보기, 다시 남기기, 저장).

    `body`·`is_private` 중 하나 이상은 None이 아니다(API가 검사한다). 계약 검사 ⑤~⑦(#176):
    지운 시즌이면 `season_deleted`, 질문 상태 ⑤a와 닫힌 시즌 ⑤b(#353). `is_private` 키가 있으면
    `rules.private_change_problem`(`solo_season`), 나만 보기(`true`)면
    `rules.hide_problem`(`last_visible_answer`, 이미 나만 보는 답이면 늘 None). 거절하면 아무것도
    바꾸지 않는다. 호출자가 계정 행을 `FOR UPDATE`로 잡았다(모듈 설명).

    `body`는 `parse_body`를 통과한 값이다. 옛 본문은 어디에도 옮기지 않는다. 응답 값은
    `RETURNING`으로 받는다(`is_private`만 바꿔도 본문은 내 답이라 내려준다). `id`·`question_id`·
    `created_at`·`author_nickname`은 건드리지 않는다. 행은 `find_my_answer`가 잠갔다.
    """
    require_aware(now)
    if mine.is_deleted_season:  # 지난 회고는 고치지 않는다(계약 검사 ⑤, 대표 결정 12-10)
        return Refused("season_deleted")
    # ⑤a 질문 상태(#353): 지운 질문은 어느 요청이든, 보관한 질문은 고치기·다시 남기기를 거절한다.
    if mine.question_state == _DELETED:
        return Refused("question_deleted")
    if mine.question_state == _ARCHIVED and (body is not None or is_private is False):
        return Refused("question_archived")
    # ⑤a-2 지난 시즌(#293): `body` 키가 있으면 거절한다. `is_private`만 있는 요청은 받는다.
    # 공개일·간격은 시즌 잠금(`find_my_answer`) 아래에서 읽은 값이고 `now`는 요청 시작 시각이다.
    if body is not None and is_past_season(mine.reveal_at, now, interval=mine.past_season_interval):
        return Refused("season_past")
    # ⑤b 닫힌 시즌(#280, #353, #426): `body` 키가 있거나 `is_private: false`면 거절한다.
    # 나만 보기(`is_private: true`만)만 받는다. 시즌 잠금(`find_my_answer`) 아래에서 읽은 값이다.
    if mine.is_closed_season and (is_private is False or body is not None):
        return Refused("season_closed")
    if is_private is not None:
        problem = rules.private_change_problem(
            is_solo_season=mine.is_solo_season,
            current_is_private=mine.is_private,
            requested_is_private=is_private,
        )
        if problem is None and is_private:
            problem = _hide_problem(mine)
        if problem is not None:
            return Refused(problem)
    values: dict[str, Any] = {}
    if body is not None:
        values["body"] = body
    if is_private is not None:
        values["is_private"] = is_private
    table = Answer.__table__
    row = (
        await session.execute(
            table.update()
            .where(table.c.id == mine.id)
            .values(**values)
            .returning(table.c.body, table.c.is_private)
        )
    ).one()
    return AnswerView(
        id=mine.id,
        question_id=mine.question_id,
        author_nickname=mine.author_nickname,
        author_icon=mine.author_icon,
        created_at=mine.created_at,
        body=row.body,
        is_mine=True,
        is_private=bool(row.is_private),
    )


async def delete_answer(session: AsyncSession, mine: MyAnswer, *, now: datetime) -> Refused | None:
    """내 답 행을 지운다. 마지막 보이는 답이면(공개 전후 같다, #420. 혼자 시즌은 제외,
    시즌 주인도 같다)
    지우지 않고 `last_visible_answer`(`rules.hide_problem`, #176). 나만 보는 답은 언제든 지운다.
    연출 본 기록은 건드리지 않는다. 호출자가 계정 행을 `FOR UPDATE`로 잡았다(모듈 설명).
    """
    require_aware(now)
    problem = _hide_problem(mine)
    if problem is not None:
        return Refused(problem)
    await session.execute(Answer.__table__.delete().where(Answer.__table__.c.id == mine.id))
    return None


class _Revealed:
    """`record_reveal_seen`이 읽은 값: 잠근 시즌 행의 열과 그 뒤에 읽은 사실."""

    def __init__(self, locked: Any, facts: Any) -> None:
        self.reveal_at: datetime = locked.reveal_at
        self.owner_user_id: uuid.UUID | None = locked.owner_user_id
        self.roster_fixed_at: datetime | None = locked.roster_fixed_at
        self.has_visible: bool = bool(facts.has_visible)
        self.seen_at: datetime | None = facts.seen_at


async def record_reveal_seen(
    session: AsyncSession, season: Season, user_id: uuid.UUID, now: datetime
) -> tuple[datetime, bool] | Refused:
    """연출 본 기록(`POST /invites/{code}/reveal-seen`). 성공이면 (기록 시각, 새로 기록했는지).

    1. 확인 한 문장: 시즌 행을 `FOR KEY SHARE`로 읽으며(주인, 내 답·보이는 답이 있는지, 이미 있는
       기록 시각) 잠근다(`_locked_season`). 0행이면 시즌이 그사이 지워졌거나 지운 시즌이 된 것이라
       (#176) `not_found`. 잠금 아래 다시 읽은 열람 범위가 혼자 시즌이고 주인이 아니어도
       `not_found`(#172, 그사이 "누가"를 바꾼 경우). 잠금 덕에 이 트랜잭션이 끝날 때까지 시즌이
       지워지지 않으므로 아래 INSERT가 FK 위반(503)이 되지 않는다. `KEY SHARE`는 시즌 행의 키를
       바꾸지 않는 쓰기(UPDATE)와 충돌하지 않는다.
    2. `rules.reveal_seen_problem`(이미 기록이 있어도 규칙이 먼저다).
    3. 기록이 있으면 그 값(쓰기 없음). 없으면 `INSERT … ON CONFLICT DO NOTHING RETURNING`. 행이 오면
       새 기록이다. 안 오면 동시 요청이 먼저 넣은 것이다: 그 INSERT는 앞 트랜잭션이 커밋할 때까지
       기본 키에서 기다렸으므로 다음 문장(READ COMMITTED, 새 스냅샷)이 커밋된 값을 본다.
    시즌 단위 advisory lock을 잡지 않는다(공개 시각에 몰려도 계정끼리 줄 서지 않게).
    """
    require_aware(now)
    seen_at = (
        select(RevealSeen.seen_at)
        .where(RevealSeen.season_id == season.id, RevealSeen.user_id == user_id)
        .scalar_subquery()
    )
    locked = (await session.execute(_locked_season(season.id))).one_or_none()
    if locked is None or _hidden_from(locked, user_id):
        return Refused("not_found")
    # 잠근 뒤에 시작한 별도 문장: 잠금을 기다린 동안 커밋된 답·질문 관리가 보인다.
    facts = (
        await session.execute(
            select(
                _visible_mine_in_season(season.id, user_id).label("has_visible"),
                seen_at.label("seen_at"),
            )
        )
    ).one()
    checked = _Revealed(locked, facts)
    revealed = _revealed(checked.reveal_at, now, checked.roster_fixed_at)
    participant = rules.is_participant(
        has_visible_answer=bool(checked.has_visible),
    )
    can_view = rules.can_view_season(
        is_owner=checked.owner_user_id == user_id, is_participant=participant
    )
    problem = rules.reveal_seen_problem(revealed=revealed, can_view=can_view)
    if problem is not None:
        return Refused(problem)
    if checked.seen_at is not None:
        return checked.seen_at, False
    inserted: datetime | None = await session.scalar(
        pg_insert(RevealSeen)
        .values(season_id=season.id, user_id=user_id, seen_at=now)
        .on_conflict_do_nothing(index_elements=[RevealSeen.season_id, RevealSeen.user_id])
        .returning(RevealSeen.seen_at)
    )
    if inserted is not None:
        return inserted, True
    first: datetime = (
        await session.execute(
            select(RevealSeen.seen_at).where(
                RevealSeen.season_id == season.id, RevealSeen.user_id == user_id
            )
        )
    ).scalar_one()
    return first, False


# ---------------------------------------------------------------- 다이어리 (contracts/diary.md)

_DIARY_BEFORE: Final = "before_reveal"
_DIARY_EPOCH: Final = datetime(1970, 1, 1, tzinfo=UTC)
_DIARY_ONE_US: Final = timedelta(microseconds=1)
# 커서: 지운 시즌 여부 1바이트(0·1) + `reveal_at` 마이크로초 8바이트(부호 있음, 빅엔디언) + 시즌 id
# 16바이트. 25바이트를 base64url(패딩 포함)로 쓴 36글자. 다른 엔드포인트의 커서(24바이트)와 겹치지
# 않는다.
_DIARY_CURSOR_SHAPE: Final = re.compile(r"[A-Za-z0-9_-]{34}==")
_DiaryPosition = tuple[bool, datetime, uuid.UUID]


def _encode_diary_cursor(deleted: bool, reveal_at: datetime, season_id: uuid.UUID) -> str:
    micros = (reveal_at - _DIARY_EPOCH) // _DIARY_ONE_US
    data = bytes([deleted]) + micros.to_bytes(8, "big", signed=True) + season_id.bytes
    return base64.urlsafe_b64encode(data).decode("ascii")


def _decode_diary_cursor(raw: str) -> _DiaryPosition | None:
    """`_encode_diary_cursor`가 만든 모양이면 그 위치. 아니면 None(예외를 올리지 않는다)."""
    if _DIARY_CURSOR_SHAPE.fullmatch(raw) is None:
        return None
    try:
        data = base64.b64decode(raw, altchars=b"-_", validate=True)
    except (binascii.Error, ValueError):
        return None
    if len(data) != 25 or data[0] > 1:
        return None
    micros = int.from_bytes(data[1:9], "big", signed=True)
    try:
        at = _DIARY_EPOCH + micros * _DIARY_ONE_US
    except OverflowError:  # datetime 범위(1~9999년) 밖
        return None
    return bool(data[0]), at, uuid.UUID(bytes=data[9:])


def _diary_after(
    position: _DiaryPosition | None, deleted: ColumnElement[bool]
) -> ColumnElement[bool]:
    """정렬(지운 여부 오름차순, `reveal_at` 내림차순, `id` 오름차순)에서 `position` 다음 시즌."""
    if position is None:
        return true()
    was_deleted, reveal_at, season_id = position
    tail = or_(
        Season.reveal_at < reveal_at,
        and_(Season.reveal_at == reveal_at, Season.id > season_id),
    )
    if was_deleted:
        return and_(deleted, tail)
    return or_(deleted, and_(~deleted, tail))


async def read_diary(
    session: AsyncSession,
    user_id: uuid.UUID,
    now: datetime,
    *,
    limit: int,
    cursor: str | None,
) -> dict[str, Any] | str:
    """`GET /me/diary`의 응답 본문. 커서가 이 엔드포인트의 모양이 아니면 `"invalid_cursor"`.

    시즌 한 페이지(보는 계정의 답이 있는 시즌, `limit + 1`개)와 그 시즌의 내 답을 CTE 한 문장으로
    읽는다(READ COMMITTED에서 시즌과 답이 다른 시점이 되지 않게). 잠금을 잡지 않는다. 답은
    `Answer.user_id = 보는 계정` 조건으로만 읽고 `users`·다른 계정의 행은 읽지 않는다. 시즌 주인은
    읽지 않는다. `stage`(#293)를 위해 명단 고정 시각·전환 간격은 `page` CTE에서
    읽는다. `invite_code`(#544)는 `mine` 조건이 걸린 `page` CTE에서만
    읽는다. 그 열을 LIMIT 앞 다른 `seasons` 조인이나 서브쿼리로 옮기지 않는다(보는 계정의 답이
    있는 시즌의 코드만 읽는다). 지운 시즌이면 `None`으로 바꿔 내려준다.
    """
    require_aware(now)
    position: _DiaryPosition | None = None
    if cursor is not None:
        position = _decode_diary_cursor(cursor)
        if position is None:
            return "invalid_cursor"
    deleted = Season.deleted_at.is_not(None)
    mine = exists().where(
        Question.season_id == Season.id,
        Answer.question_id == Question.id,
        Answer.user_id == user_id,
    )
    page = (
        select(
            Season.id,
            Season.title,
            Season.reveal_at,
            Season.roster_fixed_at,
            Season.past_season_interval,
            Season.visibility,
            Season.invite_code,
            deleted.label("deleted"),
            Season.closed_at.is_not(None).label("closed"),
        )
        .where(mine, _diary_after(position, deleted))
        .order_by(deleted, Season.reveal_at.desc(), Season.id)
        .limit(limit + 1)
        .cte("page")
    )
    rows = (
        await session.execute(
            select(
                page.c.id,
                page.c.title,
                page.c.reveal_at,
                page.c.roster_fixed_at,
                page.c.past_season_interval,
                page.c.visibility,
                page.c.invite_code,
                page.c.deleted,
                page.c.closed,
                Question.id.label("question_id"),
                Question.text,
                Question.answer_phase,
                Question.state.label("question_state"),
                Answer.id.label("answer_id"),
                Answer.body,
                Answer.created_at,
                Answer.is_private,
            )
            .select_from(page)
            .join(Question, Question.season_id == page.c.id)
            .join(Answer, and_(Answer.question_id == Question.id, Answer.user_id == user_id))
            .order_by(
                page.c.deleted,
                page.c.reveal_at.desc(),
                page.c.id,
                Question.answer_phase != _DIARY_BEFORE,
                Question.position,
                Answer.id,
            )
        )
    ).all()
    seasons: dict[uuid.UUID, dict[str, Any]] = {}
    keys: dict[uuid.UUID, _DiaryPosition] = {}
    for row in rows:
        if row.id not in seasons:
            seasons[row.id] = {
                "id": str(row.id),
                "title": row.title,
                "reveal_at": iso(row.reveal_at),
                "revealed": rules.is_revealed(reveal_at=row.reveal_at, now=now),
                "stage": season_stage(
                    row.reveal_at,
                    now,
                    roster_fixed_at=row.roster_fixed_at,
                    past_season_interval=row.past_season_interval,
                ),
                "is_solo": row.visibility == _SOLO_VISIBILITY,
                "is_deleted": row.deleted,
                "is_closed": row.closed,
                "invite_code": None if row.deleted else format_invite_code(row.invite_code),
                "answers": [],
            }
            keys[row.id] = (row.deleted, row.reveal_at, row.id)
        seasons[row.id]["answers"].append(
            {
                "id": str(row.answer_id),
                "question_id": str(row.question_id),
                "question_text": row.text,
                "answer_phase": row.answer_phase,
                "question_state": row.question_state,
                "body": row.body,
                "created_at": iso(row.created_at),
                "is_private": row.is_private,
            }
        )
    ids = list(seasons)
    more = len(ids) > limit
    shown = ids[:limit]
    next_cursor = _encode_diary_cursor(*keys[shown[-1]]) if more else None
    return {"seasons": [seasons[i] for i in shown], "next_cursor": next_cursor}
