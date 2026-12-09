"""시즌 만들기, 내 시즌 조회, 초대 코드로 열기 (docs/architecture/contracts/seasons.md).

- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 한 계정의 시즌 생성은 트랜잭션 안의 advisory lock(`app.core.locks`)으로 줄 세운다. 그래서 여러 앱
  인스턴스가 동시에 받아도 24시간 창의 수락이 제한을 넘지 않고, 경쟁 때문에 실패하지 않는다.
- 초대 코드 충돌은 `INSERT ... ON CONFLICT (invite_code) DO NOTHING`으로 확인한다. 동시에 같은
  코드를 고른 요청이 있어도 트랜잭션이 깨지지 않고 다음 코드를 시도한다.
- 커밋은 호출자가 한다(`async with sessionmaker.begin()`).
- 이 모듈은 답(`answers`)을 읽지 않는다. 시즌 응답에 답 수가 없다(contracts/seasons.md).
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from typing import Any, Final

from sqlalchemy import ColumnElement, Select, case, null, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import require_aware, seconds_until
from app.core.limits import Limited
from app.core.locks import RETS, advisory_xact_lock, hashed_lock_key
from app.core.text import clean_text, has_forbidden_chars
from app.db.models import Question, Season, User
from app.invite_codes import format_invite_code

_TITLE_MAX: Final = 40
_THEME_MAX: Final = 40
_QUESTIONS_MAX: Final = 10
_QUESTION_MAX: Final = 200
_REVEAL_MAX_AHEAD: Final = timedelta(days=365)
_CREATE_WINDOW: Final = timedelta(seconds=86400)
_CREATE_LIMIT: Final = 20
_INVITE_CODE_ATTEMPTS: Final = 5
_OPEN_BY_INVITE: Final = ("link", "public")

# 질문 종류 (contracts/answers.md "seasons 계약에 더하는 것"). 공개 전 질문은 공개일 전에만, 공개 뒤
# 질문은 공개일부터 답을 받는다.
_BEFORE_REVEAL: Final = "before_reveal"
AFTER_REVEAL: Final = "after_reveal"
_ANSWER_PHASES: Final = (_BEFORE_REVEAL, AFTER_REVEAL)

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


@dataclass(frozen=True)
class _NewSeason:
    """검사를 통과한 생성 요청. 글은 모두 앞뒤 공백을 지운 값이다. 질문은 배열 순서대로다."""

    title: str
    theme: str | None
    questions: tuple[_NewQuestion, ...]
    reveal_at: datetime


@dataclass(frozen=True)
class CodesExhausted:
    """초대 코드를 `_INVITE_CODE_ATTEMPTS`번 골랐는데 모두 이미 있는 코드였다. 응답은 503."""


@dataclass(frozen=True)
class _QuestionView:
    id: uuid.UUID
    position: int
    text: str | None  # `view_of`에서 공개 전 공개일 질문이면 None(#137)
    answer_phase: str = _BEFORE_REVEAL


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


def _parse_question(item: object) -> _NewQuestion | None:
    """문자열(공개 전 질문) 또는 `{"text": str, "answer_phase": ...}` 객체. 다른 키는 무시한다."""
    if isinstance(item, str):
        text = clean_text(item, _QUESTION_MAX)
        return None if text is None else _NewQuestion(text)
    if not isinstance(item, dict):
        return None
    text = clean_text(item.get("text"), _QUESTION_MAX)
    phase = item.get("answer_phase", _BEFORE_REVEAL)
    # `in` 비교는 `True == 1` 같은 타입 섞임이 없도록 문자열인지 먼저 본다.
    if text is None or not isinstance(phase, str) or phase not in _ANSWER_PHASES:
        return None
    return _NewQuestion(text, phase)


def _parse_questions(raw: object) -> tuple[_NewQuestion, ...] | None:
    """배열 길이 1~10, 항목마다 `_parse_question`이 받고, 공개 전 질문이 하나 이상."""
    if not isinstance(raw, list) or not 1 <= len(raw) <= _QUESTIONS_MAX:
        return None
    parsed = [_parse_question(item) for item in raw]
    questions = tuple(q for q in parsed if q is not None)
    if len(questions) != len(parsed):
        return None
    if all(q.answer_phase != _BEFORE_REVEAL for q in questions):
        return None
    return questions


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


def parse_new_season(body: Mapping[str, Any], now: datetime) -> _NewSeason | Invalid:
    """검사 순서: title → theme → questions → reveal_at(형식, 범위). 처음 걸린 것만 알린다."""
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
    return _NewSeason(title, theme, questions, reveal_at)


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
                visibility="link",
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
        _QuestionView(uuid.uuid4(), position, q.text, q.answer_phase)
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
        visibility="link",
        reveal_at=new.reveal_at,
        created_at=now,
        invite_code=code,
        questions=questions,
    )


def _hides_reveal_question_text(reveal_at: datetime, now: datetime) -> bool:
    """`InviteSeason`에서 공개일(`"after_reveal"`) 질문의 문장을 숨기나.

    공개 전(`now < reveal_at`)이면 숨긴다(#137, contracts/seasons.md `InviteSeason`).
    보는 사람과 상관없다. DB 없는 순수 판정.
    """
    return now < reveal_at


def _question_rows(
    season_ids: Sequence[uuid.UUID], *, hide_reveal_text: bool = False
) -> Select[uuid.UUID, uuid.UUID, int, str | None, str]:
    """시즌들의 질문, 시즌 id와 `position` 순서. `questions`만 읽는다.

    `hide_reveal_text`면 `"after_reveal"` 질문의 문장 자리에 `NULL`을 고른다(#137). 글을 읽어 와서
    나중에 지우지 않고, 결과 행에 그 글이 나오지 않게 SELECT 목록에서 뺀다. 조건·순서는 같다.

    `questions`의 UNIQUE `(season_id, position)`(`uq_questions_season_id_position`)이 시즌 id로
    찾고 순서도 준다.
    """
    text: ColumnElement[Any] = (
        case((Question.answer_phase == AFTER_REVEAL, null()), else_=Question.text)
        if hide_reveal_text
        else Question.text.expression
    )
    return (
        select(
            Question.season_id,
            Question.id,
            Question.position,
            text.label("text"),
            Question.answer_phase,
        )
        .where(Question.season_id.in_(season_ids))
        .order_by(Question.season_id, Question.position)
    )


async def _views(
    session: AsyncSession, seasons: Iterable[Season], *, hide_reveal_text: bool = False
) -> list[SeasonView]:
    rows = list(seasons)
    if not rows:
        return []
    ids = [s.id for s in rows]
    questions: dict[uuid.UUID, list[_QuestionView]] = {i: [] for i in ids}
    stmt = _question_rows(ids, hide_reveal_text=hide_reveal_text)
    for q in (await session.execute(stmt)).all():
        questions[q.season_id].append(_QuestionView(q.id, q.position, q.text, q.answer_phase))
    return [
        SeasonView(
            id=s.id,
            title=s.title,
            theme=s.theme,
            object_type=s.object_type,
            visibility=s.visibility,
            reveal_at=s.reveal_at,
            created_at=s.created_at,
            invite_code=s.invite_code,
            questions=tuple(questions[s.id]),
        )
        for s in rows
    ]


async def list_seasons(
    session: AsyncSession,
    owner_id: uuid.UUID,
    *,
    limit: int,
    after: tuple[datetime, uuid.UUID] | None,
) -> tuple[list[SeasonView], bool]:
    """주인인 시즌 한 페이지와 뒤에 더 있는지. `created_at` 내림차순, 같으면 `id` 오름차순.

    `after`는 정렬 순서의 위치(커서)다. 그 위치 다음부터 `limit`개. 위치의 시즌이 지워졌어도 된다.
    PostgreSQL `uuid` 비교는 16바이트 순서라 소문자 16진 문자열 순서와 같다.
    """
    # 지운 시즌(#176)은 목록에 없고 `limit + 1`에도 세지 않는다. 주인 인덱스 범위를 읽고 힙에서
    # 거른다(건너뛰는 행 = 그 주인의 지운 시즌 수).
    stmt = select(Season).where(Season.owner_user_id == owner_id, Season.deleted_at.is_(None))
    if after is not None:
        at, after_id = after
        # 방향이 섞여 행 값 비교를 못 쓴다. `<=`는 인덱스 범위 조건으로 쓰이게 덧붙였다.
        stmt = stmt.where(
            Season.created_at <= at,
            or_(Season.created_at < at, Season.id > after_id),
        )
    stmt = stmt.order_by(Season.created_at.desc(), Season.id).limit(limit + 1)
    seasons = list((await session.scalars(stmt)).all())
    more = len(seasons) > limit
    return await _views(session, seasons[:limit]), more


async def get_season(
    session: AsyncSession, owner_id: uuid.UUID, season_id: uuid.UUID
) -> SeasonView | None:
    """주인이 아니거나 지운 시즌(#176)이면 없는 것과 같다(None)."""
    season = await session.scalar(
        select(Season).where(
            Season.id == season_id, Season.owner_user_id == owner_id, Season.deleted_at.is_(None)
        )
    )
    if season is None:
        return None
    return (await _views(session, [season]))[0]


async def find_by_invite_code(session: AsyncSession, code: str) -> Season | None:
    """정규형 `code`의 시즌 행. 열람 범위가 `link`·`public`이 아니거나 지운 시즌(#176)이면 None."""
    season: Season | None = await session.scalar(select(Season).where(*_opens_by_invite(code)))
    return season


def _opens_by_invite(code: str) -> tuple[ColumnElement[bool], ...]:
    """초대 코드로 열리는 시즌의 조건: 그 코드, 열람 범위 `link`·`public`, 지운 시즌 아님(#176)."""
    return (
        Season.invite_code == code,
        Season.visibility.in_(_OPEN_BY_INVITE),
        Season.deleted_at.is_(None),
    )


def _invite_with_owner_nickname(code: str) -> Select[Season, str | None]:
    """초대 코드로 연 시즌 행과 주인의 지금 `nickname` 한 문장(#99).

    `users`에서는 `nickname` 한 열만 읽는다(`nickname_key`·아이콘은 읽지 않는다). 주인이 없으면
    (`owner_user_id` NULL) LEFT JOIN이라 NULL이다. `uq_seasons_invite_code`로 시즌 하나를 찾고
    `pk_users`로 주인을 찾는다.
    """
    return (
        select(Season, User.nickname)
        .outerjoin(User, User.id == Season.owner_user_id)
        .where(*_opens_by_invite(code))
    )


async def find_invite_with_owner_nickname(
    session: AsyncSession, code: str
) -> tuple[Season, str | None] | None:
    """정규형 `code`의 시즌 행과 주인의 지금 `nickname`(없으면 None). 열람 범위가 `link`나
    `public`이 아니거나 지운 시즌이면 None.

    `GET /invites/{code}`와 시즌 요약만 쓴다. 답 목록·답 작성은 주인 닉네임을 읽으면 안 되므로
    `find_by_invite_code`를 쓴다(계약 answers.md "공개 이름" #99).
    """
    row = (await session.execute(_invite_with_owner_nickname(code))).one_or_none()
    if row is None:
        return None
    season, nickname = row
    return season, nickname


async def view_of(session: AsyncSession, season: Season, now: datetime) -> SeasonView:
    """초대로 연 시즌 행 하나의 응답 내용(질문, `InviteSeason`용). 답은 읽지 않는다.

    공개 전(`now < reveal_at`)이면 `"after_reveal"` 질문의 `text`가 None이다(#137). 문장은 SELECT
    결과 행에도 나오지 않는다. 시즌 주인용 `SeasonDetail`은 이 함수를 쓰지 않는다(늘 글).
    """
    hide = _hides_reveal_question_text(season.reveal_at, require_aware(now))
    return (await _views(session, [season], hide_reveal_text=hide))[0]
