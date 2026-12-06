"""시즌 만들기, 내 시즌 조회, 초대 코드로 열기 (docs/architecture/contracts/seasons.md).

- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 한 계정의 시즌 생성은 트랜잭션 안의 `pg_advisory_xact_lock`으로 줄 세운다. 그래서 여러 앱
  인스턴스가 동시에 받아도 24시간 창의 수락이 제한을 넘지 않고, 경쟁 때문에 실패하지 않는다.
- 초대 코드 충돌은 `INSERT ... ON CONFLICT (invite_code) DO NOTHING`으로 확인한다. 동시에 같은
  코드를 고른 요청이 있어도 트랜잭션이 깨지지 않고 다음 코드를 시도한다.
- 커밋은 호출자가 한다(`async with sessionmaker.begin()`).
- 이 모듈은 답(`answers`)을 읽지 않는다. 시즌 응답에 답 수가 없다(contracts/seasons.md).
"""

from __future__ import annotations

import hashlib
import re
import uuid
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from typing import Any, Final

from sqlalchemy import Integer, Select, func, literal, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Question, Season, User
from app.invite_codes import format_invite_code
from app.services.auth import Limited, require_aware, seconds_until

TITLE_MAX: Final = 40
THEME_MAX: Final = 40
QUESTIONS_MAX: Final = 10
QUESTION_MAX: Final = 200
REVEAL_MAX_AHEAD: Final = timedelta(days=365)
CREATE_WINDOW: Final = timedelta(seconds=86400)
CREATE_LIMIT: Final = 20
INVITE_CODE_ATTEMPTS: Final = 5
OPEN_BY_INVITE: Final = ("link", "public")

# 질문 종류 (contracts/answers.md "seasons 계약에 더하는 것"). 공개 전 질문은 공개일 전에만, 공개 뒤
# 질문은 공개일부터 답을 받는다.
BEFORE_REVEAL: Final = "before_reveal"
AFTER_REVEAL: Final = "after_reveal"
ANSWER_PHASES: Final = (BEFORE_REVEAL, AFTER_REVEAL)

# pg_advisory_xact_lock(int4, int4)의 첫 키. 인증의 번호 잠금("RETR")과 겹치지 않게 고정("RETS").
SEASON_LOCK_NAMESPACE: Final = 0x52455453

_REVEAL_AT: Final = re.compile(
    r"([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})"
    r"(?:\.([0-9]{1,6}))?"
    r"(?:Z|([+-])([0-9]{2}):([0-9]{2}))"
)

# 글 필드에 들어 있으면 안 되는 글자: U+0000과 짝 없는 서로게이트(U+D800-U+DFFF).
# `json.loads`는 이스케이프된 정상 서로게이트 쌍을 코드 포인트 하나로 합치므로, 남은 서로게이트는
# 모두 짝이 없다. UTF-8로 인코딩할 수 없어 DB까지 가면 503이 되므로 여기서 400으로 막는다.
_FORBIDDEN_CHARS: Final = re.compile("[\x00\ud800-\udfff]")

CodeFactory = Callable[[], str]


@dataclass(frozen=True)
class Invalid:
    """400. `code`는 오류 코드(`invalid_title` 등)."""

    code: str


@dataclass(frozen=True)
class NewQuestion:
    """검사를 통과한 질문 하나. `text`는 앞뒤 공백을 지운 값이다."""

    text: str
    answer_phase: str = BEFORE_REVEAL


@dataclass(frozen=True)
class NewSeason:
    """검사를 통과한 생성 요청. 글은 모두 앞뒤 공백을 지운 값이다. 질문은 배열 순서대로다."""

    title: str
    theme: str | None
    questions: tuple[NewQuestion, ...]
    reveal_at: datetime


@dataclass(frozen=True)
class CodesExhausted:
    """초대 코드를 `INVITE_CODE_ATTEMPTS`번 골랐는데 모두 이미 있는 코드였다. 응답은 503."""


@dataclass(frozen=True)
class QuestionView:
    id: uuid.UUID
    position: int
    text: str
    answer_phase: str = BEFORE_REVEAL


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
    questions: tuple[QuestionView, ...]

    @property
    def shown_invite_code(self) -> str:
        return format_invite_code(self.invite_code)


# ---------------------------------------------------------------- 요청 검사 (DB 없음)


def _clean_text(raw: object, max_len: int) -> str | None:
    """문자열, 금지 글자 없음, 앞뒤 공백 제거 값이 1자 이상 max_len자 이하면 그 값. 아니면 None."""
    if not isinstance(raw, str) or has_forbidden_chars(raw):
        return None
    value = raw.strip()
    return value if 1 <= len(value) <= max_len else None


def has_forbidden_chars(value: str) -> bool:
    """U+0000 또는 짝 없는 서로게이트가 있으면 True."""
    return _FORBIDDEN_CHARS.search(value) is not None


def parse_title(raw: object) -> str | None:
    return _clean_text(raw, TITLE_MAX)


def parse_theme(raw: object) -> tuple[bool, str | None]:
    """(맞는지, 저장할 값). 없음·null·공백뿐이면 (True, None)."""
    if raw is None:
        return True, None
    if not isinstance(raw, str) or has_forbidden_chars(raw):
        return False, None
    value = raw.strip()
    if not value:
        return True, None
    return (True, value) if len(value) <= THEME_MAX else (False, None)


def parse_question(item: object) -> NewQuestion | None:
    """문자열(공개 전 질문) 또는 `{"text": str, "answer_phase": ...}` 객체. 다른 키는 무시한다."""
    if isinstance(item, str):
        text = _clean_text(item, QUESTION_MAX)
        return None if text is None else NewQuestion(text)
    if not isinstance(item, dict):
        return None
    text = _clean_text(item.get("text"), QUESTION_MAX)
    phase = item.get("answer_phase", BEFORE_REVEAL)
    # `in` 비교는 `True == 1` 같은 타입 섞임이 없도록 문자열인지 먼저 본다.
    if text is None or not isinstance(phase, str) or phase not in ANSWER_PHASES:
        return None
    return NewQuestion(text, phase)


def parse_questions(raw: object) -> tuple[NewQuestion, ...] | None:
    """배열 길이 1~10, 항목마다 `parse_question`이 받고, 공개 전 질문이 하나 이상."""
    if not isinstance(raw, list) or not 1 <= len(raw) <= QUESTIONS_MAX:
        return None
    parsed = [parse_question(item) for item in raw]
    questions = tuple(q for q in parsed if q is not None)
    if len(questions) != len(parsed):
        return None
    if all(q.answer_phase != BEFORE_REVEAL for q in questions):
        return None
    return questions


def parse_reveal_at(raw: object) -> datetime | None:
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


def parse_new_season(body: Mapping[str, Any], now: datetime) -> NewSeason | Invalid:
    """검사 순서: title → theme → questions → reveal_at(형식, 범위). 처음 걸린 것만 알린다."""
    title = parse_title(body.get("title"))
    if title is None:
        return Invalid("invalid_title")
    theme_ok, theme = parse_theme(body.get("theme"))
    if not theme_ok:
        return Invalid("invalid_theme")
    questions = parse_questions(body.get("questions"))
    if questions is None:
        return Invalid("invalid_questions")
    reveal_at = parse_reveal_at(body.get("reveal_at"))
    if reveal_at is None or not now < reveal_at <= now + REVEAL_MAX_AHEAD:
        return Invalid("invalid_reveal_at")
    return NewSeason(title, theme, questions, reveal_at)


# ---------------------------------------------------------------- DB


def lock_key(user_id: uuid.UUID) -> int:
    """계정 id의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐 규칙은 틀리지 않는다.

    id 앞 4바이트를 쓰지 않는다. UUIDv7은 앞부분이 시각이라 같은 시간대의 계정이 한 키로 묶인다.
    """
    return int.from_bytes(hashlib.sha256(user_id.bytes).digest()[:4], "big", signed=True)


async def _lock_owner(session: AsyncSession, user_id: uuid.UUID) -> None:
    await session.execute(
        select(
            func.pg_advisory_xact_lock(
                literal(SEASON_LOCK_NAMESPACE, Integer),
                literal(lock_key(user_id), Integer),
            )
        )
    )


def creation_limit(created: Sequence[datetime], now: datetime) -> Limited | None:
    """`created`는 창 `(now - 86400초, now]` 안의 생성 시각들.

    이미 한도면 가장 이른 것 + 86400초까지 기다린다.
    """
    if len(created) < CREATE_LIMIT:
        return None
    return Limited(seconds_until(min(created) + CREATE_WINDOW, now))


async def create_season(
    session: AsyncSession,
    owner_id: uuid.UUID,
    new: NewSeason,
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
                    Season.created_at > now - CREATE_WINDOW,
                    Season.created_at <= now,
                )
            )
        ).all()
    )
    limited = creation_limit(created, now)
    if limited is not None:
        return limited

    season_id = uuid.uuid4()
    code: str | None = None
    for _ in range(INVITE_CODE_ATTEMPTS):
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
        QuestionView(uuid.uuid4(), position, q.text, q.answer_phase)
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


def _question_rows(
    season_ids: Sequence[uuid.UUID],
) -> Select[uuid.UUID, uuid.UUID, int, str, str]:
    """시즌들의 질문, 시즌 id와 `position` 순서. `questions`만 읽는다.

    `questions`의 UNIQUE `(season_id, position)`(`uq_questions_season_id_position`)이 시즌 id로
    찾고 순서도 준다.
    """
    return (
        select(
            Question.season_id,
            Question.id,
            Question.position,
            Question.text,
            Question.answer_phase,
        )
        .where(Question.season_id.in_(season_ids))
        .order_by(Question.season_id, Question.position)
    )


async def _views(session: AsyncSession, seasons: Iterable[Season]) -> list[SeasonView]:
    rows = list(seasons)
    if not rows:
        return []
    ids = [s.id for s in rows]
    questions: dict[uuid.UUID, list[QuestionView]] = {i: [] for i in ids}
    for q in (await session.execute(_question_rows(ids))).all():
        questions[q.season_id].append(QuestionView(q.id, q.position, q.text, q.answer_phase))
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


def newest_first(views: Iterable[SeasonView]) -> list[SeasonView]:
    """`created_at` 내림차순, 같으면 `id` 문자열 오름차순."""
    by_id = sorted(views, key=lambda v: str(v.id))
    return sorted(by_id, key=lambda v: v.created_at, reverse=True)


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
    stmt = select(Season).where(Season.owner_user_id == owner_id)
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
    """주인이 아니면 없는 것과 같다(None)."""
    season = await session.scalar(
        select(Season).where(Season.id == season_id, Season.owner_user_id == owner_id)
    )
    if season is None:
        return None
    return (await _views(session, [season]))[0]


async def find_by_invite_code(session: AsyncSession, code: str) -> Season | None:
    """정규형 `code`의 시즌 행. 열람 범위가 `link`나 `public`이 아니면 None."""
    season: Season | None = await session.scalar(
        select(Season).where(Season.invite_code == code, Season.visibility.in_(OPEN_BY_INVITE))
    )
    return season


def _invite_with_owner_nickname(code: str) -> Select[Season, str | None]:
    """초대 코드로 연 시즌 행과 주인의 지금 `nickname` 한 문장(#99).

    `users`에서는 `nickname` 한 열만 읽는다(`nickname_key`·아이콘은 읽지 않는다). 주인이 없으면
    (`owner_user_id` NULL) LEFT JOIN이라 NULL이다. `uq_seasons_invite_code`로 시즌 하나를 찾고
    `pk_users`로 주인을 찾는다.
    """
    return (
        select(Season, User.nickname)
        .outerjoin(User, User.id == Season.owner_user_id)
        .where(Season.invite_code == code, Season.visibility.in_(OPEN_BY_INVITE))
    )


async def find_invite_with_owner_nickname(
    session: AsyncSession, code: str
) -> tuple[Season, str | None] | None:
    """정규형 `code`의 시즌 행과 주인의 지금 `nickname`(없으면 None). 열람 범위가 `link`나
    `public`이 아니면 None.

    `GET /invites/{code}`와 시즌 요약만 쓴다. 답 목록·답 작성은 주인 닉네임을 읽으면 안 되므로
    `find_by_invite_code`를 쓴다(계약 answers.md "공개 이름" #99).
    """
    row = (await session.execute(_invite_with_owner_nickname(code))).one_or_none()
    if row is None:
        return None
    season, nickname = row
    return season, nickname


async def view_of(session: AsyncSession, season: Season) -> SeasonView:
    """시즌 행 하나의 응답 내용(질문). 답은 읽지 않는다."""
    return (await _views(session, [season]))[0]
