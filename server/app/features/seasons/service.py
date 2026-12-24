"""시즌 만들기, 내 시즌 조회, 초대 코드로 열기 (docs/architecture/contracts/seasons.md).

- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 한 계정의 시즌 생성은 트랜잭션 안의 advisory lock(`app.core.locks`)으로 줄 세운다. 그래서 여러 앱
  인스턴스가 동시에 받아도 24시간 창의 수락이 제한을 넘지 않고, 경쟁 때문에 실패하지 않는다.
- 초대 코드 충돌은 `INSERT ... ON CONFLICT (invite_code) DO NOTHING`으로 확인한다. 동시에 같은
  코드를 고른 요청이 있어도 트랜잭션이 깨지지 않고 다음 코드를 시도한다.
- 커밋은 호출자가 한다(`async with sessionmaker.begin()`).
- 이 모듈은 답 본문을 읽지 않는다. 시즌 응답에 답 수가 없다(contracts/seasons.md). 답 행은 "누가"
  바꾸기(`change_visibility`)에서 남의 답이 있는지, 시즌 목록(`list_seasons`, #257)에서 내가 답한
  시즌이 어디인지만 본다.
- 공개일·"누가" 바꾸기(#172)는 시즌 행을 `FOR UPDATE`로 잠그는 문장에서 시즌과 질문을 함께 읽고, 그
  뒤에 `clock()`을 읽어 판단한다. 답 작성·답 목록(answers 기능)은 같은 시즌 행을 `FOR KEY SHARE`로
  잠그고 `reveal_at`·`visibility`·`owner_user_id`를 다시 읽는다. 그래서 바꾸기와 답 작성은 서로의
  앞이나 뒤에 일어난 것처럼 끝난다. 잠금 순서: 계정 행(호출자) → 시즌 행. advisory lock은 잡지
  않는다(답 작성은 RETA → 시즌 행 순서라 서로 기다리는 고리가 없다).
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, fields, replace
from datetime import UTC, datetime, timedelta, timezone
from itertools import pairwise
from typing import Any, Final

from sqlalchemy import (
    ARRAY,
    Boolean,
    ColumnElement,
    Integer,
    Select,
    SQLColumnExpression,
    Uuid,
    and_,
    bindparam,
    case,
    delete,
    exists,
    false,
    func,
    literal,
    not_,
    null,
    or_,
    select,
    update,
)
from sqlalchemy import text as sql_text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import Clock, require_aware, seconds_until
from app.core.limits import Limited
from app.core.locks import RETS, advisory_xact_lock, hashed_lock_key
from app.core.text import clean_text, has_forbidden_chars
from app.db.models import Answer, Question, Season, User
from app.features.seasons import rules
from app.invite_codes import format_invite_code, normalize_invite_code

_TITLE_MAX: Final = 40
_THEME_MAX: Final = 40
_QUESTION_TEXT_MAX: Final = 200
_BEFORE_REVEAL_MAX: Final = 30  # 보이는 공개 전 질문 상한 (Q5-12 B)
_AFTER_REVEAL_CREATE_MAX: Final = 3  # 새 시즌의 공개일 질문 상한 (#296)
_REVEAL_MAX_AHEAD: Final = timedelta(days=365)
_CREATE_WINDOW: Final = timedelta(seconds=86400)
_CREATE_LIMIT: Final = 20
_INVITE_CODE_ATTEMPTS: Final = 5
_OPEN_BY_INVITE: Final = ("link", "public")
# 시즌 단계(`GET /seasons`, #257).
_STAGE_BEFORE_REVEAL: Final = "before_reveal"
_STAGE_REVEALED: Final = "revealed"
_STAGE_PAST: Final = "past"

# 열람 범위("누가", #172). 이 API로 고를 수 있는 값은 링크 시즌과 혼자 시즌뿐이다.
_LINK: Final = "link"
_PRIVATE: Final = "private"
_CHOOSABLE_VISIBILITIES: Final = (_LINK, _PRIVATE)
# 질문 세트(#172). 시즌 만들기에서 고를 수 있는 것(n일 챌린지는 준비 중이라 뺀다).
_CUSTOM: Final = "custom"
_CHOOSABLE_QUESTION_SETS: Final = ("year_end", "relationship", _CUSTOM)

# 질문 종류 (contracts/answers.md "seasons 계약에 더하는 것"). 공개 전 질문은 공개일 전에만, 공개 뒤
# 질문은 공개일부터 답을 받는다.
_BEFORE_REVEAL: Final = "before_reveal"
AFTER_REVEAL: Final = "after_reveal"
_ANSWER_PHASES: Final = (_BEFORE_REVEAL, AFTER_REVEAL)

# 질문 구역 (#295, 0017). 순서가 구역 순위다.
_ZONES: Final = ("past", "present", "future")
_PRESENT: Final = "present"
_ZONE_RANK: Final = {zone: rank for rank, zone in enumerate(_ZONES)}
_PAST_INTERVAL_MIN: Final = timedelta(days=1)
_PAST_INTERVAL_MAX: Final = timedelta(days=90)
_PAST_INTERVAL_DEFAULT: Final = timedelta(days=14)
_CHANGE_PAST_MIN_AHEAD: Final = timedelta(hours=1)

# 질문 상태 (#280, 0016).
_VISIBLE: Final = "visible"
_ARCHIVED: Final = "archived"
_DELETED: Final = "deleted"
_POSITION_MAX: Final = 200  # 질문 행 상한(`ck_questions_position_range`)

_REVEAL_AT: Final = re.compile(
    r"([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})"
    r"(?:\.([0-9]{1,6}))?"
    r"(?:Z|([+-])([0-9]{2}):([0-9]{2}))"
)

CodeFactory = Callable[[], str]


@dataclass(frozen=True)
class Invalid:
    """400. `code`는 오류 코드(`invalid_title` 등)."""

    code: str


@dataclass(frozen=True)
class _NewQuestion:
    """검사를 통과한 질문 하나. `text`는 앞뒤 공백을 지운 값이다."""

    text: str
    answer_phase: str = _BEFORE_REVEAL
    zone: str | None = _PRESENT  # 공개 뒤 질문은 None


@dataclass(frozen=True)
class _NewSeason:
    """검사를 통과한 생성 요청. 글은 모두 앞뒤 공백을 지운 값이다. 질문은 배열 순서대로다."""

    title: str
    theme: str | None
    questions: tuple[_NewQuestion, ...]
    reveal_at: datetime
    visibility: str = _LINK
    question_set: str = _CUSTOM
    contribute_deadline: datetime | None = None  # #737: None = 공개 때까지


@dataclass(frozen=True)
class Refused:
    """`PUT`과 시즌 관리 엔드포인트의 거절(`not_found`, `season_revealed`, `season_closed`, ...).
    상태 코드는 API가 정한다."""

    code: str


@dataclass(frozen=True)
class CodesExhausted:
    """초대 코드를 `_INVITE_CODE_ATTEMPTS`번 골랐는데 모두 이미 있는 코드였다. 응답은 503."""


@dataclass(frozen=True)
class _QuestionView:
    id: uuid.UUID
    position: int
    text: str | None  # `view_of`에서 공개 전 공개일 질문이면 None(#137)
    answer_phase: str = _BEFORE_REVEAL
    # #280. `state`는 "visible"·"archived"·"deleted". `has_answers`는 `SeasonDetail`용으로만 읽는다.
    state: str = _VISIBLE
    has_answers: bool = False
    zone: str | None = _PRESENT  # #295: 공개 뒤 질문은 None
    # #737. `contributed`: 보탠 질문(`added_by_user_id`가 NULL이 아니다). `added_by_nickname`: 보탠
    # 사람의 지금 닉네임(`flags`로 읽을 때만, `SeasonDetail`용). `added_by_user_id`: 보태기
    # 엔드포인트가 "내가 보탠 질문인가"를 판단할 때만 읽는다.
    contributed: bool = False
    added_by_nickname: str | None = None
    added_by_user_id: uuid.UUID | None = None


@dataclass(frozen=True)
class SeasonView:
    """응답에 필요한 시즌 내용. `invite_code`는 정규형이다(보여주는 형은 응답을 만들 때)."""

    id: uuid.UUID
    title: str
    theme: str | None
    object_type: str
    visibility: str
    reveal_at: datetime
    created_at: datetime
    invite_code: str
    questions: tuple[_QuestionView, ...]
    question_set: str = _CUSTOM
    closed: bool = False  # #280: `closed_at`이 있다
    others_answered: bool = False  # #280: 남의 답 행이 있다(`SeasonDetail`용으로만 읽는다)
    past_season_interval: timedelta = _PAST_INTERVAL_DEFAULT  # #330
    contribute_deadline: datetime | None = (
        None  # #737: 시즌 주인이 정한 보태기 마감. None = 공개 때까지
    )

    @property
    def contribute_closes_at(self) -> datetime:
        """보태기 마감(#737): `rules.contribute_closes_at`의 값."""
        return rules.contribute_closes_at(self.reveal_at, self.contribute_deadline)

    @property
    def shown_invite_code(self) -> str:
        return format_invite_code(self.invite_code)


# ---------------------------------------------------------------- 요청 검사 (DB 없음)


def _parse_title(raw: object) -> str | None:
    return clean_text(raw, _TITLE_MAX)


def _parse_theme(raw: object) -> tuple[bool, str | None]:
    """(맞는지, 저장할 값). 없음·null·공백뿐이면 (True, None)."""
    if raw is None:
        return True, None
    if not isinstance(raw, str) or has_forbidden_chars(raw):
        return False, None
    value = raw.strip()
    if not value:
        return True, None
    return (True, value) if len(value) <= _THEME_MAX else (False, None)


def _parse_question_text(raw: object) -> str | None:
    """앞뒤 공백을 지운 1-200자 질문 글. 금지 글자가 있거나 범위를 벗어나면 None."""
    return clean_text(raw, _QUESTION_TEXT_MAX)


def _parse_question(item: object) -> _NewQuestion | None:
    """문자열(공개 전 질문, 구역 "present") 또는 `{"text", "answer_phase", "zone"}` 객체. 다른 키는
    무시한다. 공개 전 질문의 `zone`은 없음·null이면 "present", 구역 값이 아니면 None(#295). 공개 뒤
    질문의 `zone`은 무시하고 저장값은 None이다."""
    if isinstance(item, str):
        text = _parse_question_text(item)
        return None if text is None else _NewQuestion(text)
    if not isinstance(item, dict):
        return None
    text = _parse_question_text(item.get("text"))
    phase = item.get("answer_phase", _BEFORE_REVEAL)
    # `in` 비교는 `True == 1` 같은 타입 섞임이 없도록 문자열인지 먼저 본다.
    if text is None or not isinstance(phase, str) or phase not in _ANSWER_PHASES:
        return None
    if phase == AFTER_REVEAL:
        return _NewQuestion(text, phase, None)
    raw_zone = item.get("zone")
    if raw_zone is None:
        return _NewQuestion(text, phase, _PRESENT)
    zone = _parse_zone(raw_zone)
    return None if zone is None else _NewQuestion(text, phase, zone)


def _parse_zone(raw: object) -> str | None:
    """구역 값(`"past"`, `"present"`, `"future"`)이면 그 값, 아니면 None(`null` 포함)."""
    return raw if isinstance(raw, str) and raw in _ZONE_RANK else None


def _zones_in_order(questions: Sequence[_NewQuestion]) -> bool:
    """공개 전 질문을 배열 순서대로 늘어놓았을 때 구역 순위가 줄지 않는다(공개 뒤 질문은 뺀다)."""
    ranks = [_ZONE_RANK[str(q.zone)] for q in questions if q.answer_phase == _BEFORE_REVEAL]
    return all(a <= b for a, b in pairwise(ranks))


def _parse_questions(raw: object) -> tuple[_NewQuestion, ...] | None:
    """공개 전 질문 1-30개와 공개일 질문 0-3개를 배열 순서대로 검사한다."""
    max_questions = _BEFORE_REVEAL_MAX + _AFTER_REVEAL_CREATE_MAX
    if not isinstance(raw, list) or not 1 <= len(raw) <= max_questions:
        return None
    parsed = [_parse_question(item) for item in raw]
    questions = tuple(q for q in parsed if q is not None)
    if len(questions) != len(parsed):
        return None
    before_reveal_count = sum(q.answer_phase == _BEFORE_REVEAL for q in questions)
    after_reveal_count = len(questions) - before_reveal_count
    if not 1 <= before_reveal_count <= _BEFORE_REVEAL_MAX:
        return None
    if after_reveal_count > _AFTER_REVEAL_CREATE_MAX:
        return None
    return questions if _zones_in_order(questions) else None


def _parse_reveal_at(raw: object) -> datetime | None:
    """계약 형식(`YYYY-MM-DDTHH:MM:SS[.f{1,6}](Z|±HH:MM)`)의 시각. 아니면 None.

    `datetime.fromisoformat`은 계약보다 넓은 형식(날짜만, 오프셋 없음, 쉼표 소수 등)을 받으므로
    쓰지 않는다. 있을 수 없는 날짜·시각(윤초 `:60` 포함)은 `datetime`이 거절한다.
    """
    if not isinstance(raw, str):
        return None
    m = _REVEAL_AT.fullmatch(raw)
    if m is None:
        return None
    year, month, day, hour, minute, second = (int(g) for g in m.groups()[:6])
    fraction, sign, off_h, off_m = m.group(7), m.group(8), m.group(9), m.group(10)
    micro = int(fraction.ljust(6, "0")) if fraction else 0
    tz = UTC
    if sign is not None:
        hours, minutes = int(off_h), int(off_m)
        if hours > 23 or minutes > 59:
            return None
        offset = timedelta(hours=hours, minutes=minutes)
        tz = timezone(-offset if sign == "-" else offset)
    try:
        return datetime(year, month, day, hour, minute, second, micro, tzinfo=tz)
    except ValueError:
        return None


def _parse_contribute_deadline(
    raw: object, now: datetime, reveal_at: datetime
) -> datetime | Invalid | None:
    """`contribute_closes_at`(#737)의 저장할 값. 키 없음·`null`은 None(공개 때까지). 문자열이면
    `now < 값 <= reveal_at`이어야 한다. `reveal_at`과 같은 시각은 None으로 저장한다(뜻이 같고,
    공개일을 미뤄도 그 뜻이 남는다)."""
    if raw is None:
        return None
    parsed = _parse_reveal_at(raw)
    if parsed is None or not now < parsed <= reveal_at:
        return Invalid("invalid_contribute_closes_at")
    return None if parsed == reveal_at else parsed


def _parse_choice(raw: object, choices: Sequence[str], default: str) -> str | None:
    """키 없음·`null`이면 `default`, `choices` 중 하나인 문자열이면 그 값, 아니면 None."""
    if raw is None:
        return default
    # `in` 비교는 타입 섞임이 없도록 문자열인지 먼저 본다.
    return raw if isinstance(raw, str) and raw in choices else None


def parse_new_season(body: Mapping[str, Any], now: datetime) -> _NewSeason | Invalid:
    """검사 순서: title → theme → questions → reveal_at(형식, 범위) → visibility → question_set →
    contribute_closes_at(#737). 처음 걸린 것만 알린다."""
    title = _parse_title(body.get("title"))
    if title is None:
        return Invalid("invalid_title")
    theme_ok, theme = _parse_theme(body.get("theme"))
    if not theme_ok:
        return Invalid("invalid_theme")
    questions = _parse_questions(body.get("questions"))
    if questions is None:
        return Invalid("invalid_questions")
    reveal_at = _parse_reveal_at(body.get("reveal_at"))
    if reveal_at is None or not now < reveal_at <= now + _REVEAL_MAX_AHEAD:
        return Invalid("invalid_reveal_at")
    visibility = _parse_choice(body.get("visibility"), _CHOOSABLE_VISIBILITIES, _LINK)
    if visibility is None:
        return Invalid("invalid_visibility")
    question_set = _parse_choice(body.get("question_set"), _CHOOSABLE_QUESTION_SETS, _CUSTOM)
    if question_set is None:
        return Invalid("invalid_question_set")
    deadline = _parse_contribute_deadline(body.get("contribute_closes_at"), now, reveal_at)
    if isinstance(deadline, Invalid):
        return deadline
    return _NewSeason(title, theme, questions, reveal_at, visibility, question_set, deadline)


# ---------------------------------------------------------------- DB


def _lock_key(user_id: uuid.UUID) -> int:
    """계정 id의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐 규칙은 틀리지 않는다.

    id 앞 4바이트를 쓰지 않는다. UUIDv7은 앞부분이 시각이라 같은 시간대의 계정이 한 키로 묶인다.
    """
    return hashed_lock_key(user_id.bytes)


async def _lock_owner(session: AsyncSession, user_id: uuid.UUID) -> None:
    await advisory_xact_lock(session, RETS, _lock_key(user_id))


def _creation_limit(created: Sequence[datetime], now: datetime) -> Limited | None:
    """`created`는 창 `(now - 86400초, now]` 안의 생성 시각들.

    이미 한도면 가장 이른 것 + 86400초까지 기다린다.
    """
    if len(created) < _CREATE_LIMIT:
        return None
    return Limited(seconds_until(min(created) + _CREATE_WINDOW, now))


async def create_season(
    session: AsyncSession,
    owner_id: uuid.UUID,
    new: _NewSeason,
    now: datetime,
    code_factory: CodeFactory,
) -> SeasonView | Limited | CodesExhausted:
    require_aware(now)
    await _lock_owner(session, owner_id)

    created = list(
        (
            await session.scalars(
                select(Season.created_at).where(
                    Season.owner_user_id == owner_id,
                    Season.created_at > now - _CREATE_WINDOW,
                    Season.created_at <= now,
                )
            )
        ).all()
    )
    limited = _creation_limit(created, now)
    if limited is not None:
        return limited

    season_id = uuid.uuid4()
    code: str | None = None
    for _ in range(_INVITE_CODE_ATTEMPTS):
        candidate = code_factory()
        inserted = await session.scalar(
            pg_insert(Season)
            .values(
                id=season_id,
                owner_user_id=owner_id,
                title=new.title,
                theme=new.theme,
                object_type="tree",
                reveal_at=new.reveal_at,
                visibility=new.visibility,
                question_set=new.question_set,
                contribute_deadline=new.contribute_deadline,
                invite_code=candidate,
                created_at=now,
            )
            .on_conflict_do_nothing(index_elements=[Season.invite_code])
            .returning(Season.id)
        )
        if inserted is not None:
            code = candidate
            break
    if code is None:
        return CodesExhausted()

    questions = tuple(
        _QuestionView(uuid.uuid4(), position, q.text, q.answer_phase, zone=q.zone)
        for position, q in enumerate(new.questions, start=1)
    )
    await session.execute(
        pg_insert(Question).values(
            [
                {
                    "id": q.id,
                    "season_id": season_id,
                    "text": q.text,
                    "position": q.position,
                    "answer_phase": q.answer_phase,
                    "zone": q.zone,
                }
                for q in questions
            ]
        )
    )
    return SeasonView(
        id=season_id,
        title=new.title,
        theme=new.theme,
        object_type="tree",
        visibility=new.visibility,
        reveal_at=new.reveal_at,
        created_at=now,
        invite_code=code,
        questions=questions,
        question_set=new.question_set,
        contribute_deadline=new.contribute_deadline,
    )


def _hides_reveal_question_text(
    reveal_at: datetime, now: datetime, *, roster_fixed_at: datetime | None
) -> bool:
    """`InviteSeason`에서 공개일(`"after_reveal"`) 질문의 문장을 숨기나.

    공개 전이면 숨긴다(#137, contracts/seasons.md `InviteSeason`). 고정된 시즌(#173)은 공개라
    숨기지 않는다(contracts/reveal-job.md). 보는 사람과 상관없다. DB 없는 순수 판정.
    """
    return not rules.is_revealed(reveal_at, now, roster_fixed_at=roster_fixed_at)


def _others_in(
    season_id: SQLColumnExpression[Any], owner_id: SQLColumnExpression[Any]
) -> ColumnElement[bool]:
    """그 시즌에 주인이 아닌 계정의 답 행(어느 질문 상태든, 나만 보는 답 포함)이 있는지.

    답 본문 열은 읽지 않는다. 안쪽 `Question`은 별칭이라 바깥 문장의 `Question`과 섞이지 않는다.

    `season_id`·`owner_id`가 바깥 행의 열이 아니면(관리 읽기: 값) 한 번만 계산한다. 주인의 답은
    질문마다 하나라 남의 답이 없어도 읽는 행은 질문 수 정도고, 있으면 처음 행에서 멈춘다
    (`uq_questions_season_id_position` → `uq_answers_question_id_user_id`).
    """
    q = aliased(Question)
    return exists().where(
        q.season_id == season_id, Answer.question_id == q.id, Answer.user_id != owner_id
    )


def _question_rows(
    season_ids: Sequence[uuid.UUID],
    *,
    states: Sequence[str],
    hide_reveal_text: bool = False,
    flags: bool = False,
    others_of: Season | None = None,
    added_by: bool = False,
) -> Select[*tuple[Any, ...]]:
    """시즌들의 질문(`states`에 드는 것만), 시즌 id와 `position` 순서.

    `hide_reveal_text`면 `"after_reveal"` 질문의 문장 자리에 `NULL`을 고른다(#137). 글을 읽어 와서
    나중에 지우지 않고, 결과 행에 그 글이 나오지 않게 SELECT 목록에서 뺀다. `flags`면 `has_answers`
    (그 질문에 답 행이 있는지, 나만 보는 답 포함)를 더한다: `SeasonDetail`용이고 `InviteSeason`은
    읽지 않는다. `others_of`(시즌 하나)가 있으면 `others_answered`도 더한다(값으로 한 번만 계산).
    (#737) `flags`는 `contributed`와 보탠 사람의 닉네임(`added_by_nickname`)도 더한다. 닉네임은
    조인이 아니라 스칼라 하위 질의다: 여러 시즌의 질문을 한 번에 읽는 `GET /seasons`에서 플래너가
    `users` 전체를 해시 조인하지 못하게 늘 `pk_users` 한 행 조회로 못 박는다(NULL 키는 바로 끝난다).
    `added_by`는 `added_by_user_id` 값을 읽는다(보태기 엔드포인트용, 닉네임은 읽지 않는다).

    `questions`의 UNIQUE `(season_id, position)`(`uq_questions_season_id_position`)이 시즌 id로
    찾고 순서도 준다. `state`는 그 행들에서 거른다(시즌당 질문 200행 이하, CHECK).
    """
    text: ColumnElement[Any] = (
        case((Question.answer_phase == AFTER_REVEAL, null()), else_=Question.text)
        if hide_reveal_text
        else Question.text.expression
    )
    columns: list[Any] = [
        Question.season_id,
        Question.id,
        Question.position,
        text.label("text"),
        Question.answer_phase,
        Question.state,
        Question.zone,
    ]
    if flags:
        columns.append(exists().where(Answer.question_id == Question.id).label("has_answers"))
        columns.append(Question.added_by_user_id.is_not(None).label("contributed"))
        columns.append(
            select(User.nickname)
            .where(User.id == Question.added_by_user_id)
            .correlate(Question)
            .scalar_subquery()
            .label("added_by_nickname")
        )
    if added_by:
        columns.append(Question.added_by_user_id)
    if others_of is not None:
        columns.append(
            _others_in(literal(others_of.id, Uuid), literal(others_of.owner_user_id, Uuid)).label(
                "others_answered"
            )
        )
    return (
        select(*columns)
        .where(Question.season_id.in_(season_ids), Question.state.in_(states))
        .order_by(Question.season_id, Question.position)
    )


def _question_view(row: Any) -> _QuestionView:
    return _QuestionView(
        row.id,
        row.position,
        row.text,
        row.answer_phase,
        row.state,
        bool(getattr(row, "has_answers", False)),
        row.zone,
        bool(getattr(row, "contributed", False)),
        getattr(row, "added_by_nickname", None),
        getattr(row, "added_by_user_id", None),
    )


async def _views(
    session: AsyncSession,
    seasons: Iterable[tuple[Season, bool]],
    *,
    hide_reveal_text: bool = False,
    detail: bool = False,
) -> list[SeasonView]:
    """(시즌 행, `others_answered`)들의 응답 내용. `detail`이면 `SeasonDetail`용(보이는 질문과
    보관한 질문, `has_answers`), 아니면 `InviteSeason`용(보이는 질문만)."""
    rows = list(seasons)
    if not rows:
        return []
    ids = [s.id for s, _ in rows]
    questions: dict[uuid.UUID, list[_QuestionView]] = {i: [] for i in ids}
    stmt = _question_rows(
        ids,
        states=(_VISIBLE, _ARCHIVED) if detail else (_VISIBLE,),
        hide_reveal_text=hide_reveal_text,
        flags=detail,
    )
    for q in (await session.execute(stmt)).all():
        questions[q.season_id].append(_question_view(q))
    return [_view_row(s, tuple(questions[s.id]), others if detail else False) for s, others in rows]


def _view_row(s: Season, questions: tuple[_QuestionView, ...], others: bool) -> SeasonView:
    return SeasonView(
        id=s.id,
        title=s.title,
        theme=s.theme,
        object_type=s.object_type,
        visibility=s.visibility,
        reveal_at=s.reveal_at,
        created_at=s.created_at,
        invite_code=s.invite_code,
        questions=questions,
        question_set=s.question_set,
        closed=s.closed_at is not None,
        others_answered=others,
        past_season_interval=s.past_season_interval,
        contribute_deadline=s.contribute_deadline,
    )


@dataclass(frozen=True)
class _ListedSeason(SeasonView):
    """`GET /seasons`의 항목 하나(#257). `is_owner`면 질문이 있는 `OwnedSeasonItem`, 아니면 질문이
    비어 있는 `JoinedSeasonItem`(응답은 `JoinedSeasonItem` 키만 쓴다). `stage`는 시즌 단계."""

    is_owner: bool = False
    stage: str = _STAGE_BEFORE_REVEAL


def _stage_of(season: Season, now: datetime) -> str:
    """시즌 단계: 공개가 아니면 `before_reveal`, 전환 시각(#330) 전이면 `revealed`, 그 뒤 `past`."""
    if not rules.is_revealed(season.reveal_at, now, roster_fixed_at=season.roster_fixed_at):
        return _STAGE_BEFORE_REVEAL
    past_at = rules.past_season_at(season.reveal_at, season.past_season_interval)
    return _STAGE_REVEALED if now < past_at else _STAGE_PAST


def _listed_ids(user_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    """`user_id`가 주인이거나 답한 시즌의 id(중복 없음). 주인 인덱스와 답 `user_id` 인덱스로 각각
    찾고 UNION으로 합친다(`OR EXISTS`로 쓰면 시즌을 모두 훑는다)."""
    owned = select(Season.id).where(Season.owner_user_id == user_id)
    answered = (
        select(Question.season_id)
        .join(Answer, Answer.question_id == Question.id)
        .where(
            Answer.user_id == user_id,
            Answer.is_private.is_(false()),
            Question.state == _VISIBLE,
        )
    )
    ids = owned.union(answered).subquery()
    return select(ids.c.id)


async def list_seasons(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    limit: int,
    after: tuple[datetime, uuid.UUID] | None,
    now: datetime,
) -> tuple[list[_ListedSeason], bool]:
    """내가 주인이거나 답한 시즌 한 페이지와 뒤에 더 있는지(#257). `created_at` 내림차순, 같으면
    `id` 오름차순.

    `after`는 정렬 순서의 위치(커서)다. 그 위치 다음부터 `limit`개. 위치의 시즌이 지워졌어도 된다.
    PostgreSQL `uuid` 비교는 16바이트 순서라 소문자 16진 문자열 순서와 같다. 질문은 주인 시즌의
    것만 읽는다(문장은 저장된 글).
    """
    require_aware(now)
    # 지운 시즌(#176)은 목록에 없고 `limit + 1`에도 세지 않는다. `others_answered`는 같은 문장의
    # 열이다(#280, 주인 시즌에만 쓴다).
    others = _others_in(Season.id, Season.owner_user_id).label("others_answered")
    stmt = select(Season, others).where(
        Season.deleted_at.is_(None), Season.id.in_(_listed_ids(user_id).scalar_subquery())
    )
    if after is not None:
        at, after_id = after
        # 방향이 섞여 행 값 비교를 못 쓴다.
        stmt = stmt.where(
            Season.created_at <= at,
            or_(Season.created_at < at, Season.id > after_id),
        )
    stmt = stmt.order_by(Season.created_at.desc(), Season.id).limit(limit + 1)
    found = [(r[0], bool(r.others_answered)) for r in (await session.execute(stmt)).all()]
    more = len(found) > limit
    page = found[:limit]
    owned = [(s, o) for s, o in page if s.owner_user_id == user_id]
    owned_views = {v.id: v for v in await _views(session, owned, detail=True)}
    return [_listed(s, owned_views.get(s.id), now) for s, _ in page], more


def _listed(season: Season, owned: SeasonView | None, now: datetime) -> _ListedSeason:
    view = owned if owned is not None else _view_row(season, (), False)
    return _ListedSeason(
        **{f.name: getattr(view, f.name) for f in fields(SeasonView)},
        is_owner=owned is not None,
        stage=_stage_of(season, now),
    )


async def get_season(
    session: AsyncSession, owner_id: uuid.UUID, season_id: uuid.UUID
) -> SeasonView | None:
    """주인이 아니거나 지운 시즌(#176)이면 없는 것과 같다(None)."""
    row = (
        await session.execute(
            select(Season, _others_in(Season.id, Season.owner_user_id).label("others")).where(
                Season.id == season_id,
                Season.owner_user_id == owner_id,
                Season.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        return None
    return (await _views(session, [(row[0], bool(row.others))], detail=True))[0]


def _open_to(viewer_id: uuid.UUID | None) -> ColumnElement[bool]:
    """초대 코드로 열 수 있는 시즌(지운 시즌 제외, #176): `link`·`public`, 그리고 `viewer_id`가
    주인인 시즌(혼자 시즌, #172 "혼자 시즌의 초대 코드 경로"). 주인 없는 시즌(`owner_user_id`
    NULL)은 `=`가 NULL이라 더하지 않는다."""
    shared = Season.visibility.in_(_OPEN_BY_INVITE)
    if viewer_id is None:
        return and_(shared, Season.deleted_at.is_(None))
    return and_(or_(shared, Season.owner_user_id == viewer_id), Season.deleted_at.is_(None))


def _normal(code: str) -> str | None:
    """`code`의 정규형(이미 정규형이면 그대로, 보여주는 형도 받는다). 형식이 틀리면 None."""
    try:
        return normalize_invite_code(code)
    except ValueError:
        return None


async def find_by_invite_code(
    session: AsyncSession, code: str, *, viewer_id: uuid.UUID | None = None
) -> Season | None:
    """`code`(정규형, 보여주는 형도 같은 시즌)의 시즌 행. 열람 범위가 `link`나 `public`이 아니면
    None(`viewer_id`가 그 시즌 주인이면 `private`도 찾는다). 형식이 틀린 코드는 DB 없이 None."""
    normal = _normal(code)
    if normal is None:
        return None
    season: Season | None = await session.scalar(
        select(Season).where(Season.invite_code == normal, _open_to(viewer_id))
    )
    return season


def _invite_with_owner_nickname(
    code: str, viewer_id: uuid.UUID | None
) -> Select[Season, str | None]:
    """초대 코드로 연 시즌 행과 주인의 지금 `nickname` 한 문장(#99).

    `users`에서는 `nickname` 한 열만 읽는다(`nickname_key`·아이콘은 읽지 않는다). 주인이 없으면
    (`owner_user_id` NULL) LEFT JOIN이라 NULL이다. `uq_seasons_invite_code`로 시즌 하나를 찾고
    `pk_users`로 주인을 찾는다.
    """
    return (
        select(Season, User.nickname)
        .outerjoin(User, User.id == Season.owner_user_id)
        .where(Season.invite_code == code, _open_to(viewer_id))
    )


async def find_invite_with_owner_nickname(
    session: AsyncSession, code: str, *, viewer_id: uuid.UUID | None = None
) -> tuple[Season, str | None] | None:
    """`code`(정규형, 보여주는 형도 같은 시즌)의 시즌 행과 주인의 지금 `nickname`(없으면 None).
    열람 범위가 `link`나 `public`이 아니면 None(`viewer_id`가 그 시즌 주인이면 `private`도
    찾는다). 형식이 틀린 코드는 DB 없이 None.

    `GET /invites/{code}`와 시즌 요약만 쓴다. 답 목록·답 작성은 주인 닉네임을 읽으면 안 되므로
    `find_by_invite_code`를 쓴다(계약 answers.md "공개 이름" #99).
    """
    normal = _normal(code)
    if normal is None:
        return None
    row = (await session.execute(_invite_with_owner_nickname(normal, viewer_id))).one_or_none()
    if row is None:
        return None
    season, nickname = row
    return season, nickname


async def view_of(session: AsyncSession, season: Season, now: datetime) -> SeasonView:
    """초대로 연 시즌 행 하나의 응답 내용(보이는 질문, `InviteSeason`용). 답은 읽지 않는다.

    공개 전(`now < reveal_at`이고 고정 전, #173)이면 `"after_reveal"` 질문의 `text`가 None이다
    (#137). 문장은 SELECT 결과 행에도 나오지 않는다. 시즌 주인용 `SeasonDetail`은 이 함수를
    쓰지 않는다(늘 글). 보관한 질문·지운 질문은 `id`도 주지 않는다(#280).
    """
    hide = _hides_reveal_question_text(
        season.reveal_at, require_aware(now), roster_fixed_at=season.roster_fixed_at
    )
    return (await _views(session, [(season, False)], hide_reveal_text=hide))[0]


# ---------------------------------------------------------------- 시즌 관리 (#172, #280)
#
# 쓰기 요청의 공통 순서(`_open`): 시즌 행 잠금 문장(시즌 행만 읽는다) → `clock()` 한 번 → 질문·답
# 플래그 읽기 문장 하나 → 검사 → 쓰기. 질문·플래그는 잠금을 얻은 **뒤에 시작한 문장**으로 읽는다:
# 잠금과 한 문장으로 읽으면 잠금을 기다린 동안 커밋된 질문 관리·답 쓰기가 옛 스냅샷이라 보이지
# 않는다(READ COMMITTED는 잠근 행만 다시 확인한다).
#
# 잠금은 반드시 `FOR UPDATE`다. 답 작성·고치기·지우기(answers 기능)는 시즌 행을 `FOR KEY SHARE`로
# 잡는데, 이것과 충돌하는 가장 약한 잠금이 `FOR UPDATE`다. 잠금 없는 `UPDATE`는
# `FOR NO KEY UPDATE`만 잡아 `KEY SHARE`와 충돌하지 않으므로, `UPDATE`만으로는 순서가 서지
# 않는다. 그래서 `SELECT ... FOR UPDATE`로 잠근 뒤 `UPDATE`한다(`key_share`·`read` 옵션을 붙이지
# 않는다).
# 잠금 순서: 관리 요청은 시즌 행만 잡는다(계정 행·advisory lock 없음). 답 쪽은 계정 행 → (RETA) →
# 시즌 행이라 서로 기다리는 고리가 없다.


@dataclass(frozen=True)
class _Open:
    """잠근 시즌 행과 그 뒤에 읽은 값. `questions`는 지운 질문까지 모든 행(`position` 순서)이다."""

    season: Season
    now: datetime
    questions: tuple[_QuestionView, ...]
    others_answered: bool

    @property
    def revealed(self) -> bool:
        s = self.season
        return rules.is_revealed(s.reveal_at, self.now, roster_fixed_at=s.roster_fixed_at)

    @property
    def past(self) -> bool:
        s = self.season
        return rules.is_past_season(s.reveal_at, self.now, interval=s.past_season_interval)

    @property
    def closed(self) -> bool:
        return self.season.closed_at is not None

    def view(self, **changes: Any) -> SeasonView:
        """응답 내용: 보이는 질문과 보관한 질문(지운 질문 없음). `changes`는 바뀐 값."""
        s = self.season
        return replace(
            SeasonView(
                id=s.id,
                title=s.title,
                theme=s.theme,
                object_type=s.object_type,
                visibility=s.visibility,
                reveal_at=s.reveal_at,
                created_at=s.created_at,
                invite_code=s.invite_code,
                questions=tuple(q for q in self.questions if q.state != _DELETED),
                question_set=s.question_set,
                closed=self.closed,
                others_answered=self.others_answered,
                past_season_interval=s.past_season_interval,
                contribute_deadline=s.contribute_deadline,
            ),
            **changes,
        )

    def visible(self) -> list[_QuestionView]:
        return [q for q in self.questions if q.state == _VISIBLE]

    def visible_before(self) -> list[_QuestionView]:
        return [q for q in self.visible() if q.answer_phase == _BEFORE_REVEAL]


def _locked_season(season_id: uuid.UUID, owner_id: uuid.UUID) -> Select[Season]:
    """주인의 시즌 행 하나를 `FOR UPDATE`로 잠그는 문장. 시즌 행만 읽는다(질문·답은 잠근 뒤의
    별도 문장). 없는 시즌·남의 시즌·주인 없는 시즌·지운 시즌(#176)은 행이 없다."""
    return (
        select(Season)
        .where(
            Season.id == season_id, Season.owner_user_id == owner_id, Season.deleted_at.is_(None)
        )
        .with_for_update(of=Season)
        .execution_options(populate_existing=True)
    )


async def _open(
    session: AsyncSession, owner_id: uuid.UUID, season_id: uuid.UUID | None, clock: Clock
) -> _Open | Refused:
    """주인의 시즌 행을 `FOR UPDATE`로 잠그고, `clock()`을 한 번 읽고, 질문·플래그를 읽는다.

    없는 시즌·남의 시즌·주인 없는 시즌·지운 시즌(#176)은 `not_found`다. `pk_seasons`로 시즌 하나,
    `uq_questions_season_id_position`으로 질문들을 찾는다. 시계가 실패하거나 naive면 예외가
    올라가고 호출자의 트랜잭션이 503으로 끝난다.
    """
    if season_id is None:
        return Refused("not_found")
    season = await session.scalar(_locked_season(season_id, owner_id))
    if season is None:
        return Refused("not_found")
    now = require_aware(clock())
    rows = (
        await session.execute(
            _question_rows(
                [season.id],
                states=(_VISIBLE, _ARCHIVED, _DELETED),
                flags=True,
                others_of=season,
            )
        )
    ).all()
    others = bool(rows[0].others_answered) if rows else False
    return _Open(season, now, tuple(_question_view(r) for r in rows), others)


async def _set(session: AsyncSession, season_id: uuid.UUID, **values: Any) -> None:
    await session.execute(
        update(Season)
        .where(Season.id == season_id)
        .values(**values)
        .execution_options(synchronize_session=False)
    )


async def _set_question(session: AsyncSession, question_id: uuid.UUID, **values: Any) -> None:
    await session.execute(
        update(Question)
        .where(Question.id == question_id)
        .values(**values)
        .execution_options(synchronize_session=False)
    )


def _replaced(ctx: _Open, question: _QuestionView, **changes: Any) -> tuple[_QuestionView, ...]:
    return tuple(replace(q, **changes) if q.id == question.id else q for q in ctx.questions)


async def change_reveal_at(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`PUT /seasons/{season_id}/reveal-at`의 검사 2-5와 저장. 인증(1)은 호출자가 했다.

    `season_id`는 경로에서 읽은 UUID(아니면 None), `body`는 JSON 객체(아니면 None)다.
    `clock()`은 시즌 행을 잠근 뒤 한 번 읽는다(앞서 기다린 동안 공개 시각이 지났을 수 있다).
    """
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.revealed:
        return Refused("season_revealed")
    if ctx.closed:
        return Refused("season_closed")
    if body is None:
        return Refused("invalid_body")
    new = _parse_reveal_at(body.get("reveal_at"))
    if new is None or not rules.reveal_at_change_ok(new, ctx.now):
        return Refused("invalid_reveal_at")
    await _set(session, ctx.season.id, reveal_at=new)
    return ctx.view(reveal_at=new)


async def change_contribute_closes_at(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`PUT /seasons/{season_id}/contribute-closes-at`(#737)의 검사 2-7과 저장. 인증(1)은 호출자가
    했다.

    검사 순서: 404 → 공개 `season_revealed` → 닫힘 `season_closed` → 본문 `invalid_body` → 키·형식
    `invalid_contribute_closes_at` → `now < 값 <= reveal_at`. `reveal_at`은 시즌 행을 잠근 뒤 읽은
    값이라 같은 시즌의 공개일 바꾸기와 줄을 선다. `reveal_at`을 바꾸지 않고 이 열만 쓴다.
    """
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.revealed:
        return Refused("season_revealed")
    if ctx.closed:
        return Refused("season_closed")
    if body is None:
        return Refused("invalid_body")
    if "contribute_closes_at" not in body:
        return Refused("invalid_contribute_closes_at")
    deadline = _parse_contribute_deadline(
        body["contribute_closes_at"], ctx.now, ctx.season.reveal_at
    )
    if isinstance(deadline, Invalid):
        return Refused(deadline.code)
    await _set(session, ctx.season.id, contribute_deadline=deadline)
    return ctx.view(contribute_deadline=deadline)


async def change_past_season_at(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`PUT /seasons/{season_id}/past-season-at`(#330)의 검사 2-7과 저장. 인증(1)은 호출자가 했다.

    검사 순서: 404 → 지난 시즌 `season_past` → 본문 `invalid_body` → 형식·범위(공개일 + 1~90일)·
    "지금 + 1시간 이후" `invalid_past_season_at`. 저장하는 것은 시각이 아니라 간격
    (`new - reveal_at`)이다.
    `reveal_at`·간격은 시즌 행을 잠근 뒤 읽은 값이라 같은 시즌의 공개일 바꾸기와 줄을 선다.
    """
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.past:
        return Refused("season_past")
    if body is None:
        return Refused("invalid_body")
    new = _parse_reveal_at(body.get("past_season_at"))
    if new is None:
        return Refused("invalid_past_season_at")
    reveal_at = ctx.season.reveal_at
    interval = new - reveal_at
    if not _PAST_INTERVAL_MIN <= interval <= _PAST_INTERVAL_MAX:
        return Refused("invalid_past_season_at")
    if new < ctx.now + _CHANGE_PAST_MIN_AHEAD:
        return Refused("invalid_past_season_at")
    await _set(session, ctx.season.id, past_season_interval=interval)
    return ctx.view(past_season_interval=interval)


async def change_visibility(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`PUT /seasons/{season_id}/visibility`의 검사 2-6과 저장. 인증(1)은 호출자가 했다.

    6의 남의 답 확인은 `_open`이 잠근 **뒤에 시작한** 문장으로 읽은 값이다. 잠근 뒤에는 이 시즌에
    답을 거는 요청이 시즌 행 잠금(`FOR KEY SHARE`)에서 기다리므로 새 답이 끼어들지 않는다.
    """
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.revealed:
        return Refused("season_revealed")
    if body is None:
        return Refused("invalid_body")
    raw = body.get("visibility")
    if not isinstance(raw, str) or raw not in _CHOOSABLE_VISIBILITIES:
        return Refused("invalid_visibility")
    # 지금 이미 혼자 시즌이면 확인하지 않는다(계약 6).
    if raw == _PRIVATE and ctx.season.visibility != _PRIVATE and ctx.others_answered:
        return Refused("others_answered")
    await _set(session, ctx.season.id, visibility=raw)
    return ctx.view(visibility=raw)


# ---------------------------------------------------------------- 시즌 관리 (#280)


def _same_text_exists(ctx: _Open, text: str, *, except_id: uuid.UUID | None = None) -> bool:
    """보이는 질문(공개 전·공개 뒤 모두) 중 같은 글(`question_text_key`)이 있는가(Q5-17)."""
    key = rules.question_text_key(text)
    return any(
        rules.question_text_key(str(q.text)) == key for q in ctx.visible() if q.id != except_id
    )


async def rename_season(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`PATCH /seasons/{season_id}`: 시즌 이름 고치기."""
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.past:
        return Refused("season_past")
    if body is None:
        return Refused("invalid_body")
    title = _parse_title(body.get("title"))
    if title is None:
        return Refused("invalid_title")
    await _set(session, ctx.season.id, title=title)
    return ctx.view(title=title)


# ---------------------------------------------------------------- 질문 자리 (#295)
#
# 자리 계산은 순수 함수(DB 없음)이고, 모두 "그 시즌의 모든 질문 행(어느 상태든)을 `position` 순서로
# 늘어놓은 목록"을 받아 새 목록을 돌려준다. 새 `position`은 목록 순서대로 1..N이다(불변식 1).
# 규칙의 원본은 계약 "질문 구역과 순서 (#295)"다. 새 공개 이름을 만들지 않으려고 `rules.py`가 아니라
# 이 모듈의 `_` 이름으로 둔다(`tests/unit/`이 표로 돌린다).


def _before_rows(rows: Sequence[_QuestionView]) -> list[_QuestionView]:
    return [q for q in rows if q.answer_phase == _BEFORE_REVEAL]


def _rank(q: _QuestionView) -> int:
    return _ZONE_RANK[str(q.zone)]


def _inserted_at_zone_end(
    rows: Sequence[_QuestionView], target: _QuestionView
) -> list[_QuestionView]:
    """`target`(새 `zone`이 든 것)을 뺀 `rows` 안에서 `target.zone`의 끝 자리에 넣은 목록.

    끝 자리: 구역 순위가 `target.zone` 이하인 공개 전 질문이 있으면 그중 마지막 행의 바로 뒤. 없으면
    공개 전 질문의 첫 행 바로 앞. 공개 전 질문이 없으면 맨 앞.
    """
    others = [q for q in rows if q.id != target.id]
    before = _before_rows(others)
    reach = [q for q in before if _rank(q) <= _rank(target)]
    if reach:
        at = others.index(reach[-1]) + 1
    elif before:
        at = others.index(before[0])
    else:
        at = 0
    return [*others[:at], target, *others[at:]]


def _zone_list(rows: Sequence[_QuestionView], zone: str | None) -> list[_QuestionView]:
    """구역 목록: 그 구역의 보이는 공개 전 질문, `position` 순서."""
    return [q for q in _before_rows(rows) if q.zone == zone and q.state == _VISIBLE]


def _moved_within_zone(
    rows: Sequence[_QuestionView], target: _QuestionView, zone_index: int
) -> list[_QuestionView]:
    """구역 목록에서 `target`이 `zone_index`번째(1부터)가 되게 옮긴 목록. 이미 그 자리면 그대로.

    `zone_index` ≤ n-1이면 (target을 뺀 구역 목록의) `zone_index`번째 행 바로 앞, n이면 마지막 행
    바로 뒤. 보관한 질문은 자기 이웃 사이를 지킨다(다른 행끼리 상대 순서는 바뀌지 않는다).
    """
    zone_rows = _zone_list(rows, target.zone)
    if zone_rows.index(target) + 1 == zone_index:
        return list(rows)
    others = [q for q in rows if q.id != target.id]
    rest = [q for q in zone_rows if q.id != target.id]
    if zone_index <= len(rest):
        at = others.index(rest[zone_index - 1])
    else:
        at = others.index(rest[-1]) + 1
    return [*others[:at], target, *others[at:]]


def _numbered(order: Sequence[_QuestionView]) -> tuple[_QuestionView, ...]:
    """목록 순서대로 `position` 1..N을 붙인다."""
    return tuple(replace(q, position=i) for i, q in enumerate(order, start=1))


_RENUMBER: Final = sql_text(
    "UPDATE questions q SET position = v.pos "
    "FROM unnest(:ids, :pos) AS v(id, pos) "
    "WHERE q.id = v.id AND q.position IS DISTINCT FROM v.pos"
).bindparams(bindparam("ids", type_=ARRAY(Uuid)), bindparam("pos", type_=ARRAY(Integer)))


async def _renumber(
    session: AsyncSession, before: Sequence[_QuestionView], after: Sequence[_QuestionView]
) -> None:
    """`before`에 있던 행 중 `position`이 바뀐 것만 한 문장으로 쓴다(바뀐 것이 없으면 쓰지 않는다).

    `uq_questions_season_id_position`이 `DEFERRABLE INITIALLY IMMEDIATE`라 검사는 문장 끝에 한다:
    문장 안에서 `position`이 서로 겹쳐도 막히지 않는다(0017). 호출자가 시즌 행을 `FOR UPDATE`로
    잠근 뒤에만 부른다(같은 시즌의 다른 요청과 `position`을 두고 겹치지 않는다).
    """
    old = {q.id: q.position for q in before}
    changed = [q for q in after if q.id in old and old[q.id] != q.position]
    if changed:
        await session.execute(
            _RENUMBER, {"ids": [q.id for q in changed], "pos": [q.position for q in changed]}
        )


async def add_question(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`POST /seasons/{season_id}/questions`: 공개 전 질문 더하기. 검사 순서는 계약 ①~⑦."""
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.revealed:
        return Refused("season_revealed")
    if ctx.closed:
        return Refused("season_closed")
    if body is None:
        return Refused("invalid_body")
    text = _parse_question_text(body.get("text"))
    if text is None:
        return Refused("invalid_question_text")
    raw_zone = body.get("zone")
    zone = _PRESENT if raw_zone is None else _parse_zone(raw_zone)
    if zone is None:
        return Refused("invalid_zone")
    if _same_text_exists(ctx, text):
        return Refused("duplicate_question")
    top = max((q.position for q in ctx.questions), default=0)
    if len(ctx.visible_before()) >= _BEFORE_REVEAL_MAX or top >= _POSITION_MAX:
        return Refused("too_many_questions")
    _, after = await _place_new_question(session, ctx, text, zone)
    return replace(ctx, questions=after).view()


async def _place_new_question(
    session: AsyncSession,
    ctx: _Open,
    text: str,
    zone: str,
    added_by_user_id: uuid.UUID | None = None,
) -> tuple[uuid.UUID, tuple[_QuestionView, ...]]:
    """새 공개 전 질문을 그 구역의 끝 자리에 넣는다(주인의 더하기와 참여자의 보태기가 함께 쓴다).

    뒤 행을 먼저 밀고(한 문장) 새 행을 넣는다. 새 행의 자리는 밀린 뒤에 비어 있다. (id, 새 목록).
    """
    added = _QuestionView(
        uuid.uuid4(),
        0,
        text,
        _BEFORE_REVEAL,
        _VISIBLE,
        False,
        zone,
        added_by_user_id is not None,
    )
    after = _numbered(_inserted_at_zone_end(ctx.questions, added))
    await _renumber(session, ctx.questions, after)
    placed = next(q for q in after if q.id == added.id)
    await session.execute(
        pg_insert(Question).values(
            id=placed.id,
            season_id=ctx.season.id,
            text=text,
            position=placed.position,
            answer_phase=_BEFORE_REVEAL,
            state=_VISIBLE,
            zone=zone,
            added_by_user_id=added_by_user_id,
        )
    )
    return placed.id, after


def _find_question(ctx: _Open, question_id: uuid.UUID | None) -> _QuestionView | None:
    """이 시즌의 지우지 않은 질문. 지운 질문은 없는 것과 같다."""
    return next((q for q in ctx.questions if q.id == question_id and q.state != _DELETED), None)


def _is_last_question(ctx: _Open, q: _QuestionView) -> bool:
    """마지막 질문(Q5-13): 보이는 공개 전 질문이고, 그 시즌의 보이는 공개 전 질문이 그것뿐이다."""
    return (
        q.state == _VISIBLE and q.answer_phase == _BEFORE_REVEAL and len(ctx.visible_before()) == 1
    )


async def _holds_last_visible_answer(session: AsyncSession, ctx: _Open, q: _QuestionView) -> bool:
    """`q`를 보관·지우면 보이는 답이 1개 이상에서 0개가 되는 계정이 있는가(Q0-170e).

    보이는 질문에 달린 `is_private = false` 답을 계정별로 모아, 답이 `q`에만 있는 계정이 하나라도
    있으면 참이다. 혼자 시즌은 시즌 주인을 뺀다. 시즌의 보이는 답 전체(상한 1000행)를 한 번 읽는다.
    `_open`이 잠근 뒤에 시작한 문장이라 앞서 끝난 답 고치기·지우기가 보인다.
    """
    if q.state != _VISIBLE:
        return False
    grouped = (
        select(Answer.user_id)
        .join(Question, Question.id == Answer.question_id)
        .where(
            Question.season_id == ctx.season.id,
            Question.state == _VISIBLE,
            Answer.is_private.is_(False),
        )
        .group_by(Answer.user_id)
        .having(
            func.bool_or(Question.id == q.id, type_=Boolean),
            not_(func.bool_or(Question.id != q.id, type_=Boolean)),
        )
    )
    if ctx.season.visibility == _PRIVATE:
        grouped = grouped.where(Answer.user_id != ctx.season.owner_user_id)
    return bool(await session.scalar(select(exists(grouped))))


def _text_change_problem(ctx: _Open, q: _QuestionView, raw: object) -> str | None:
    if ctx.revealed:
        return "season_revealed"
    if ctx.closed:
        return "season_closed"
    if q.state == _ARCHIVED or q.has_answers or q.contributed:  # #737: 남이 보탠 질문은 잠김
        return "question_locked"
    text = _parse_question_text(raw)
    if text is None:
        return "invalid_question_text"
    if _same_text_exists(ctx, text, except_id=q.id):
        return "duplicate_question"
    return None


_QUESTION_KEYS: Final = ("text", "archived", "zone", "zone_index")
# 키 묶음(`_QUESTION_KEYS` 중 요청에 있는 것)이 정확히 이 다섯 중 하나여야 한다(계약).
_QUESTION_BUNDLES: Final = (
    frozenset({"text"}),
    frozenset({"archived"}),
    frozenset({"zone"}),
    frozenset({"text", "zone"}),
    frozenset({"zone_index"}),
)


def _zone_change_problem(ctx: _Open, q: _QuestionView, *, with_text: bool) -> str | None:
    """구역 바꾸기·순서 바꾸기의 앞쪽 검사(계약 ②~⑤). `with_text`(`{"text","zone"}`)면 답이 달린
    질문도 `question_locked`다(Q5-4 글 잠금). `{"zone"}`·`{"zone_index"}`는 답이 있어도 받는다."""
    if ctx.revealed:
        return "season_revealed"
    if ctx.closed:
        return "season_closed"
    if q.answer_phase == AFTER_REVEAL:
        return "reveal_question"
    if q.state == _ARCHIVED or (with_text and (q.has_answers or q.contributed)):
        return "question_locked"
    return None


async def _change_zone(
    session: AsyncSession, ctx: _Open, q: _QuestionView, body: Mapping[str, Any]
) -> SeasonView | Refused:
    """`{"zone"}`, `{"text", "zone"}`: 구역 바꾸기. 글과 구역을 한 문장으로 쓴다."""
    with_text = "text" in body
    problem = _zone_change_problem(ctx, q, with_text=with_text)
    if problem is not None:
        return Refused(problem)
    text = None
    if with_text:
        text = _parse_question_text(body["text"])
        if text is None:
            return Refused("invalid_question_text")
    zone = _parse_zone(body["zone"])
    if zone is None:
        return Refused("invalid_zone")
    if text is not None and _same_text_exists(ctx, text, except_id=q.id):
        return Refused("duplicate_question")
    values: dict[str, Any] = {} if zone == q.zone else {"zone": zone}
    if text is not None and text != q.text:
        values["text"] = text
    moved = replace(q, zone=zone, text=q.text if text is None else text)
    # 같은 구역이면 자리는 그대로다(맨 끝으로 가지 않는다).
    order = list(ctx.questions) if zone == q.zone else _inserted_at_zone_end(ctx.questions, moved)
    after = _numbered([moved if x.id == q.id else x for x in order])
    if values:
        await _set_question(session, q.id, **values)
    await _renumber(session, ctx.questions, after)
    return replace(ctx, questions=after).view()


async def _change_zone_index(
    session: AsyncSession, ctx: _Open, q: _QuestionView, raw: object
) -> SeasonView | Refused:
    """`{"zone_index"}`: 구역 안에서 순서 바꾸기."""
    problem = _zone_change_problem(ctx, q, with_text=False)
    if problem is not None:
        return Refused(problem)
    size = len(_zone_list(ctx.questions, q.zone))
    # `bool`은 `int`의 하위 형이라 따로 뺀다. `1.0`·문자열·`null`은 JSON 정수가 아니다.
    if not isinstance(raw, int) or isinstance(raw, bool) or not 1 <= raw <= size:
        return Refused("invalid_zone_index")
    after = _numbered(_moved_within_zone(ctx.questions, q, raw))
    await _renumber(session, ctx.questions, after)
    return replace(ctx, questions=after).view()


async def change_question(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    question_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`PATCH /seasons/{season_id}/questions/{question_id}`: 글 고치기, 보관, 다시 보이기, 구역
    바꾸기, 구역 안 순서 바꾸기(#295)."""
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    q = _find_question(ctx, question_id)
    if q is None:
        return Refused("not_found")
    # ① 본문: 키 묶음이 `_QUESTION_BUNDLES` 중 하나. `archived`는 JSON 불리언.
    if body is None or frozenset(k for k in _QUESTION_KEYS if k in body) not in _QUESTION_BUNDLES:
        return Refused("invalid_body")
    if "zone_index" in body:
        return await _change_zone_index(session, ctx, q, body["zone_index"])
    if "zone" in body:
        return await _change_zone(session, ctx, q, body)
    if "text" in body:
        problem = _text_change_problem(ctx, q, body["text"])
        if problem is not None:
            return Refused(problem)
        text = str(_parse_question_text(body["text"]))
        await _set_question(session, q.id, text=text)
        return replace(ctx, questions=_replaced(ctx, q, text=text)).view()
    archived = body["archived"]
    if not isinstance(archived, bool):
        return Refused("invalid_body")
    if archived:
        if q.state == _ARCHIVED:
            return ctx.view()
        problem = _archive_problem(ctx, q)
        if problem is None and await _holds_last_visible_answer(session, ctx, q):
            problem = "question_holds_last_visible_answer"
        if problem is not None:
            return Refused(problem)
        state = _ARCHIVED
    else:
        if q.state == _VISIBLE:
            return ctx.view()
        if ctx.past:
            return Refused("season_past")
        if ctx.closed:
            return Refused("season_closed")
        if q.answer_phase == _BEFORE_REVEAL and len(ctx.visible_before()) >= _BEFORE_REVEAL_MAX:
            return Refused("too_many_questions")
        state = _VISIBLE
    await _set_question(session, q.id, state=state)
    return replace(ctx, questions=_replaced(ctx, q, state=state)).view()


def _archive_problem(ctx: _Open, q: _QuestionView) -> str | None:
    """보관·지우기의 앞쪽 검사(보이는 답 0 검사 전): 공개일 질문, 마지막 질문."""
    if q.answer_phase == AFTER_REVEAL:
        return "reveal_question"
    if _is_last_question(ctx, q):
        return "last_question"
    return None


async def delete_question(
    session: AsyncSession,
    owner_id: uuid.UUID,
    season_id: uuid.UUID | None,
    question_id: uuid.UUID | None,
    clock: Clock,
) -> SeasonView | Refused:
    """`DELETE /seasons/{season_id}/questions/{question_id}`: 질문 지우기(행은 남는다)."""
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    q = _find_question(ctx, question_id)
    if q is None:
        return Refused("not_found")
    problem = _archive_problem(ctx, q)
    if problem is None and await _holds_last_visible_answer(session, ctx, q):
        problem = "question_holds_last_visible_answer"
    if problem is not None:
        return Refused(problem)
    await _set_question(session, q.id, state=_DELETED)
    return replace(ctx, questions=_replaced(ctx, q, state=_DELETED)).view()


async def close_season(
    session: AsyncSession, owner_id: uuid.UUID, season_id: uuid.UUID | None, clock: Clock
) -> SeasonView | Refused:
    """`POST /seasons/{season_id}/close`."""
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.past:
        return Refused("season_past")
    if ctx.closed:
        return ctx.view()
    await _set(session, ctx.season.id, closed_at=ctx.now)
    return ctx.view(closed=True)


async def reopen_season(
    session: AsyncSession, owner_id: uuid.UUID, season_id: uuid.UUID | None, clock: Clock
) -> SeasonView | Refused:
    """`POST /seasons/{season_id}/reopen`: 공개 전에만."""
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if not ctx.closed:
        return ctx.view()
    if ctx.revealed:
        return Refused("season_revealed")
    await _set(session, ctx.season.id, closed_at=None)
    return ctx.view(closed=False)


async def delete_season(
    session: AsyncSession, owner_id: uuid.UUID, season_id: uuid.UUID | None, clock: Clock
) -> Refused | None:
    """`DELETE /seasons/{season_id}`: 남의 답 행이 없을 때만 `deleted_at`을 채운다. 행은 남는다.

    남의 답이 있는지는 `_open`이 잠근 뒤에 시작한 문장으로 읽은 값이다(답 작성은 시즌 행
    `KEY SHARE`에서 기다린다).
    """
    ctx = await _open(session, owner_id, season_id, clock)
    if isinstance(ctx, Refused):
        return ctx
    if ctx.others_answered:
        return Refused("others_answered")
    await _set(session, ctx.season.id, deleted_at=ctx.now)
    return None


# ---------------------------------------------------------------- 참여자의 질문 보태기 (#737)
#
# 세 엔드포인트(`contribute_question`, `change_contributed_question`,
# `delete_contributed_question`)의 공통 흐름: 초대 코드로 시즌 행을 찾으며 `FOR UPDATE`로 잠그는 한
# 문장(찾기와 잠금을 합쳐 문장을 아낀다) → `clock()` 한 번 → 질문·답 읽기. 읽기는 잠근 **뒤에
# 시작한 문장**이다(READ COMMITTED는 잠근 행만 다시 확인하므로 잠금과 한 문장이면 기다린 동안
# 커밋된 질문 관리·답 쓰기가 옛 스냅샷이라 안 보인다). 잠금은 시즌 행 하나라 교착이 없다(답 작성은
# RETA → 시즌 행 `KEY SHARE`, 계정 삭제는 시즌 행을 id 순으로). 잠금 아래에서 바깥 호출은 없다.
# 잠금 아래 문장: 참여자 `EXISTS`(보태기만), 질문 행 읽기, 답 있음 `EXISTS`(고치기·지우기만),
# 쓰기 둘 이하. 같은 글 비교와 30개·200행 셈은 질문 행 읽기(한 문장, 200행 이하)로 파이썬에서 한다.

Profanity = Callable[[str], bool]

# 보탠 사람의 고치기 키 묶음(계약): 아래 셋 중 하나다(`archived`·`zone_index`가 있으면 아님).
_CONTRIBUTOR_BUNDLES: Final = (
    frozenset({"text"}),
    frozenset({"zone"}),
    frozenset({"text", "zone"}),
)


async def _lock_by_code(
    session: AsyncSession, code: str, viewer_id: uuid.UUID
) -> tuple[Season | None, bool]:
    """초대 코드의 시즌 행을 `FOR UPDATE`로 잠그며 읽는다. (시즌, 형식이 맞는 코드인지).

    열 수 없는 시즌(없음, 지움, 주인이 아닌 계정의 혼자 시즌)은 행이 없다. 형식이 틀린 코드는 DB를
    거치지 않는다.
    """
    normal = _normal(code)
    if normal is None:
        return None, False
    season: Season | None = await session.scalar(
        select(Season)
        .where(Season.invite_code == normal, _open_to(viewer_id))
        .with_for_update(of=Season)
        .execution_options(populate_existing=True)
    )
    return season, True


async def _is_participant(session: AsyncSession, season_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """규칙의 사본: 이 계정이 이 시즌의 참여자인가(`answers.rules.is_participant`: 보이는 질문에
    달린 나만 보는 답이 아닌 답이 하나 이상). seasons는 answers를 import할 수 없어(기능 방향)
    SQL로 한 문장에 둔다. `tests/unit/`이 DB로 `answers.rules.is_participant`와 같은지 묶는다."""
    found = exists().where(
        Answer.user_id == user_id,
        Answer.is_private.is_(false()),
        Answer.question_id == Question.id,
        Question.season_id == season_id,
        Question.state == _VISIBLE,
    )
    return bool(await session.scalar(select(found)))


async def _has_answers(session: AsyncSession, question_id: uuid.UUID) -> bool:
    """그 질문에 답 행이 하나라도 있는가(나만 보는 답 포함). 개수를 만들지 않는다
    (`uq_answers_question_id_user_id`의 Index Only Scan)."""
    return bool(await session.scalar(select(exists().where(Answer.question_id == question_id))))


def _contribute_gate(season: Season, now: datetime) -> str | None:
    """공개 → 닫힘 → 보태기 마감 순서의 거절 코드(세 엔드포인트 공통)."""
    if rules.is_revealed(season.reveal_at, now, roster_fixed_at=season.roster_fixed_at):
        return "season_revealed"
    if season.closed_at is not None:
        return "season_closed"
    if now >= rules.contribute_closes_at(season.reveal_at, season.contribute_deadline):
        return "contribute_closed"
    return None


async def _contribution_context(session: AsyncSession, season: Season, now: datetime) -> _Open:
    """잠근 시즌의 질문 행 전부(지운 질문까지, `position` 순서)를 한 문장으로. 공개일 질문의 글은
    읽지 않는다(`hide_reveal_text`): 같은 글 비교는 공개 전 질문하고만 하므로 필요 없고, 숨긴 글이
    결과 행에 나오지 않는다."""
    rows = (
        await session.execute(
            _question_rows(
                [season.id],
                states=(_VISIBLE, _ARCHIVED, _DELETED),
                hide_reveal_text=True,
                added_by=True,
            )
        )
    ).all()
    return _Open(season, now, tuple(_question_view(r) for r in rows), False)


def _same_before_text_exists(ctx: _Open, text: str, *, except_id: uuid.UUID | None = None) -> bool:
    """보이는 공개 전 질문 중 같은 글(`question_text_key`)이 있는가. 공개일 질문과는 비교하지
    않는다(숨긴 글이 `409`로 새지 않게, 계약 "질문 보태기 (#737)")."""
    key = rules.question_text_key(text)
    return any(
        rules.question_text_key(str(q.text)) == key
        for q in ctx.visible_before()
        if q.id != except_id
    )


async def contribute_question(
    session: AsyncSession,
    viewer_id: uuid.UUID,
    code: str,
    body: Mapping[str, Any] | None,
    clock: Clock,
    profanity: Profanity,
) -> uuid.UUID | Refused:
    """`POST /invites/{code}/questions`: 참여자의 질문 보태기. 검사 순서는 계약 2~13(1은 인증)."""
    season, _ = await _lock_by_code(session, code, viewer_id)
    if season is None:
        return Refused("not_found")
    if body is None:
        return Refused("invalid_body")
    now = require_aware(clock())
    if season.owner_user_id == viewer_id or not await _is_participant(
        session, season.id, viewer_id
    ):
        return Refused("not_contributor")
    problem = _contribute_gate(season, now)
    if problem is not None:
        return Refused(problem)
    text = _parse_question_text(body.get("text"))
    if text is None:
        return Refused("invalid_question_text")
    raw_zone = body.get("zone")
    zone = _PRESENT if raw_zone is None else _parse_zone(raw_zone)
    if zone is None:
        return Refused("invalid_zone")
    if profanity(text):
        return Refused("question_text_blocked")
    ctx = await _contribution_context(session, season, now)
    if _same_before_text_exists(ctx, text):
        return Refused("duplicate_question")
    top = max((q.position for q in ctx.questions), default=0)
    if len(ctx.visible_before()) >= _BEFORE_REVEAL_MAX or top >= _POSITION_MAX:
        return Refused("too_many_questions")
    question_id, _ = await _place_new_question(session, ctx, text, zone, viewer_id)
    return question_id


async def _my_contribution(
    session: AsyncSession,
    viewer_id: uuid.UUID,
    code: str,
    question_id: uuid.UUID | None,
    clock: Clock,
) -> tuple[_Open, _QuestionView] | Refused:
    """고치기·지우기의 공통 앞부분: 시즌 잠금 → 질문 읽기 → 질문 `404` 판정. 어느 경우든 `not_found`
    하나다(없는 질문, 이 시즌이 아님, 보관·지운 질문, 내가 보탠 질문이 아님)."""
    season, _ = await _lock_by_code(session, code, viewer_id)
    if season is None:
        return Refused("not_found")
    now = require_aware(clock())
    ctx = await _contribution_context(session, season, now)
    q = next(
        (
            x
            for x in ctx.questions
            if x.id == question_id and x.state == _VISIBLE and x.added_by_user_id == viewer_id
        ),
        None,
    )
    if q is None:
        return Refused("not_found")
    return ctx, q


async def change_contributed_question(
    session: AsyncSession,
    viewer_id: uuid.UUID,
    code: str,
    question_id: uuid.UUID | None,
    body: Mapping[str, Any] | None,
    clock: Clock,
    profanity: Profanity,
) -> Refused | None:
    """`PATCH /invites/{code}/questions/{question_id}`: 보탠 사람의 고치기(성공은 `None`, `204`).
    검사 순서는 계약 2~12. 참여자 판정을 다시 하지 않는다."""
    found = await _my_contribution(session, viewer_id, code, question_id, clock)
    if isinstance(found, Refused):
        return found
    ctx, q = found
    if (
        body is None
        or frozenset(k for k in _QUESTION_KEYS if k in body) not in _CONTRIBUTOR_BUNDLES
    ):
        return Refused("invalid_body")
    problem = _contribute_gate(ctx.season, ctx.now)
    if problem is not None:
        return Refused(problem)
    if await _has_answers(session, q.id):
        return Refused("question_locked")
    text = None
    if "text" in body:
        text = _parse_question_text(body["text"])
        if text is None:
            return Refused("invalid_question_text")
    zone = q.zone
    if "zone" in body:
        zone = _parse_zone(body["zone"])
        if zone is None:
            return Refused("invalid_zone")
    if text is not None:
        if profanity(text):
            return Refused("question_text_blocked")
        if _same_before_text_exists(ctx, text, except_id=q.id):
            return Refused("duplicate_question")
    values: dict[str, Any] = {}
    if text is not None and text != q.text:
        values["text"] = text
    if zone != q.zone:
        values["zone"] = zone
    if values:
        await _set_question(session, q.id, **values)
    if zone != q.zone:
        moved = replace(q, zone=zone, text=q.text if text is None else text)
        after = _numbered(
            [moved if x.id == q.id else x for x in _inserted_at_zone_end(ctx.questions, moved)]
        )
        await _renumber(session, ctx.questions, after)
    return None


async def delete_contributed_question(
    session: AsyncSession,
    viewer_id: uuid.UUID,
    code: str,
    question_id: uuid.UUID | None,
    clock: Clock,
) -> Refused | None:
    """`DELETE /invites/{code}/questions/{question_id}`: 보탠 사람의 지우기(성공은 `None`, `204`).
    행을 DB에서 지우고 남은 행의 `position`을 1..N으로 다시 매긴다."""
    found = await _my_contribution(session, viewer_id, code, question_id, clock)
    if isinstance(found, Refused):
        return found
    ctx, q = found
    problem = _contribute_gate(ctx.season, ctx.now)
    if problem is not None:
        return Refused(problem)
    if await _has_answers(session, q.id):
        return Refused("question_locked")
    if _is_last_question(ctx, q):
        return Refused("last_question")
    await session.execute(
        delete(Question).where(Question.id == q.id).execution_options(synchronize_session=False)
    )
    await _renumber(session, ctx.questions, _numbered([x for x in ctx.questions if x.id != q.id]))
    return None
