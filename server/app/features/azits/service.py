"""기념품 셈과 아지트 조회의 쿼리 (docs/architecture/contracts/azits.md).

- 기념품 셈은 `list_keepsakes` 한 곳이다. `GET /me/azit`과 `GET /azits/{nickname}`이 같이 부른다.
  O의 근거 답(보이는 질문에 달린 `is_private`가 아닌 답)에서 (`object_type`, 기념품 해)마다 한 행을
  `GROUP BY`로 센다. 지운·닫힌·혼자·주인 없는 시즌도 센다(시즌 종류를 보지 않는다).
- 시간 판단은 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. DB `now()`를 쓰지 않는다.
- 남의 아지트(`include_upcoming=False`)는 공개 조건을 WHERE에 건다. 곧 올 기념품의 행(`reveal_at`)이
  SQL 결과에 나오지 않는다. 파이썬에서 거르지 않는다.
- `GET /azits/{nickname}`의 문장은 세 개다: O 찾기와 함께한 시즌 유무(한 문장), 함께한 시즌 한
  페이지, 기념품. 형식이 맞는 닉네임이면 O가 없거나 방문할 수 없어도 세 문장을 모두 같은 글로
  실행한다(O 자리에 NULL 바인드). 그래서 문장 목록으로 닉네임이 있는지가 드러나지 않는다.
  `literal(값, Uuid)`로 O를 넣고 `None`이어도 분기하지 않으므로(`== None` → `IS NULL`로 바뀌지
  않는다) 문장 글이 같다.
- 함께한 시즌 문장은 O의 후보 시즌(O의 답이 달린 질문의 시즌 UNION ALL O가 주인인 시즌)에서
  출발한다. 후보 없이 `seasons` 전체를 읽지 않는다(db-reviewer 12-17). 후보 안에서 V와 O가 둘 다
  볼 수 있는 계정인지(`can_view_season_clause`)를 본다.
- 말풍선(#552): `GET /azits/{nickname}`의 넷째 문장은 O의 `azit_bubbles`만 읽는다. 방문할 수 없으면
  O 자리가 NULL 바인드라 0행이다(`_find_owner`에는 이 열이 없다. 방문 불가여도 O의 행을
  돌려주기 때문이다).
  `replace_bubbles`는 `UPDATE ... RETURNING` 한 문장으로 쓴다(행 잠금이 겹친 요청을 줄 세운다).
- 서비스는 `commit()`을 부르지 않는다. 닉네임과 답 본문은 로그에 남기지 않고 어떤 SELECT에도 답
  본문 열이 없다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, fields
from datetime import datetime
from typing import Any, Final

from sqlalchemy import (
    ARRAY,
    ColumnElement,
    DateTime,
    Select,
    Uuid,
    exists,
    extract,
    false,
    func,
    literal,
    literal_column,
    or_,
    select,
    tuple_,
    type_coerce,
    union_all,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import require_aware
from app.core.nickname import clean_nickname
from app.db.models import Answer, Question, Season, User
from app.features.accounts import bubble_problem
from app.features.answers import Icon, can_view_season_clause

# 질문 상태 `visible`(근거 답은 보이는 질문의 답), 혼자 시즌의 `visibility`(seasons 계약 #172).
_VISIBLE: Final = "visible"
_SOLO_VISIBILITY: Final = "private"
# 말풍선 상한 N(contracts/azits.md). 마이그레이션 0021의 CHECK도 3을 담는다.
_BUBBLE_CAP: Final = 3
_RECEIVED: Final = "received"
_UPCOMING: Final = "upcoming"
# 기념품 해는 한국 시간으로 센다. GROUP BY와 SELECT가 같은 글이 되게 바인드가 아닌 글자로 쓴다.
_SEOUL: Final[Any] = literal_column("'Asia/Seoul'")


@dataclass(frozen=True)
class _Keepsake:
    object_type: str
    year: int
    state: str
    reveal_at: datetime | None
    sole_answer_id: uuid.UUID | None


@dataclass(frozen=True)
class _JointSeason:
    id: uuid.UUID
    title: str
    reveal_at: datetime
    invite_code: str


@dataclass(frozen=True)
class _Owner:
    nickname: str
    icon: Icon


@dataclass(frozen=True)
class Visit:
    """방문할 수 있을 때의 결과: O, 함께한 시즌 한 페이지, 뒤에 더 있는지."""

    owner: _Owner
    seasons: list[_JointSeason]
    more: bool
    keepsakes: list[_Keepsake]
    bubbles: list[str]


@dataclass(frozen=True)
class MyAzit:
    nickname: str | None
    icon: Icon | None
    keepsakes: list[_Keepsake]
    bubbles: list[str]


class _Refused(Exception):
    """`replace_bubbles`가 거절했다. `code`는 `unauthorized`, `nickname_required`, `invalid_body`,
    `invalid_bubble` 중 하나다(글이나 낱말을 담지 않는다)."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


_ICON_FIELDS: Final = tuple(f.name for f in fields(Icon))


def _icon_columns() -> list[ColumnElement[int]]:
    return [getattr(User, f"icon_{name}").label(name) for name in _ICON_FIELDS]


def _icon_of(row: Any) -> Icon | None:
    """아이콘 9개 열 → `Icon`. 처음 짓기 전이면(열이 NULL) None."""
    values = [getattr(row, name) for name in _ICON_FIELDS]
    if any(v is None for v in values):
        return None
    return Icon(**{name: int(v) for name, v in zip(_ICON_FIELDS, values, strict=True)})


def _revealed(now: datetime) -> ColumnElement[bool]:
    """시즌 행이 공개인가: 고정됐거나(`roster_fixed_at`) `reveal_at <= now`(seasons `is_revealed`의
    SQL 사본)."""
    return or_(Season.roster_fixed_at.is_not(None), Season.reveal_at <= now)


def _uuid(value: uuid.UUID | None) -> ColumnElement[uuid.UUID]:
    """`None`이어도 같은 글이 되도록 타입 있는 바인드로."""
    return literal(value, Uuid)


# ---------------------------------------------------------------- 기념품 셈


async def list_keepsakes(
    session: AsyncSession, user_id: uuid.UUID | None, *, now: datetime, include_upcoming: bool
) -> list[_Keepsake]:
    """`user_id`의 기념품(`contracts/azits.md` "기념품 셈"). 쿼리 하나.

    순서: 곧 올 기념품(`reveal_at` 오름차순, `object_type` 오름차순) → 받은 기념품(`year` 내림차순,
    `object_type` 오름차순). `include_upcoming`이 거짓이면 받은 기념품만이고, 공개 전 시즌은
    WHERE에서 빠진다(SELECT에 `reveal_at`·`sole_answer_id`가 없다). `user_id`가 None이면 결과가
    비지만 문장 글은 같다(404 경로).
    """
    require_aware(now)
    year = extract("year", func.timezone(_SEOUL, Season.reveal_at)).label("year")
    revealed = _revealed(now)
    base = (
        select(Season.object_type, year)
        .select_from(Answer)
        .join(Question, Question.id == Answer.question_id)
        .join(Season, Season.id == Question.season_id)
        .where(
            Answer.user_id == _uuid(user_id),
            Answer.is_private.is_(false()),
            Question.state == _VISIBLE,
        )
    )
    if not include_upcoming:
        rows = (
            await session.execute(base.where(revealed).group_by(Season.object_type, year.element))
        ).all()
        received = [_Keepsake(r.object_type, int(r.year), _RECEIVED, None, None) for r in rows]
        received.sort(key=lambda k: (-k.year, k.object_type))
        return received
    stmt = base.add_columns(
        func.count(Answer.id).filter(revealed).label("n_received"),
        func.min(Season.reveal_at).filter(~revealed).label("upcoming_at"),
        # `min(uuid)`가 없어서 첫 원소를 쓴다. 받은 근거 답이 정확히 하나일 때만 쓰는 값이다.
        type_coerce(func.array_agg(Answer.id).filter(revealed), ARRAY(Uuid))[1].label("sole_id"),
    ).group_by(Season.object_type, year.element)
    out: list[_Keepsake] = []
    for r in (await session.execute(stmt)).all():
        n = int(r.n_received)
        if n > 0:
            sole = r.sole_id if n == 1 else None
            out.append(_Keepsake(r.object_type, int(r.year), _RECEIVED, None, sole))
        else:
            out.append(_Keepsake(r.object_type, int(r.year), _UPCOMING, r.upcoming_at, None))
    upcoming = sorted(
        (k for k in out if k.state == _UPCOMING),
        key=lambda k: (k.reveal_at or now, k.object_type),
    )
    received = sorted(
        (k for k in out if k.state == _RECEIVED), key=lambda k: (-k.year, k.object_type)
    )
    return upcoming + received


# ---------------------------------------------------------------- 내 아지트


async def read_my_azit(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> MyAzit:
    """`GET /me/azit`: 내 닉네임·아이콘(문장 하나)과 기념품(문장 하나)."""
    row = (
        await session.execute(
            select(User.nickname, User.azit_bubbles, *_icon_columns()).where(User.id == user_id)
        )
    ).one_or_none()
    keepsakes = await list_keepsakes(session, user_id, now=now, include_upcoming=True)
    if row is None or row.nickname is None:
        return MyAzit(None, None, keepsakes, [])
    return MyAzit(row.nickname, _icon_of(row), keepsakes, list(row.azit_bubbles))


# ---------------------------------------------------------------- 남의 아지트


def _candidate_seasons(owner: Any) -> Select[tuple[uuid.UUID]]:
    """O의 후보 시즌 id: O의 답이 달린 질문의 시즌 UNION ALL O가 주인인 시즌.

    함께한 시즌은 O가 볼 수 있는 계정(주인이거나 참여자)이어야 하므로 이 밖에는 없다. 이 출발점이
    없으면 `seasons` 전체를 읽는다.
    """
    mine = aliased(Season)
    # `owner`가 바깥 문장의 열(`users.id`, O 찾기 문장)이면 그 표에 맞춘다. 답·질문·시즌 별칭은
    # 늘 이 문장 안의 표다.
    return select(
        union_all(
            select(Question.season_id)
            .join(Answer, Answer.question_id == Question.id)
            .where(Answer.user_id == owner)
            .correlate_except(Question, Answer),
            select(mine.id).where(mine.owner_user_id == owner).correlate_except(mine),
        )
        .subquery()
        .c.season_id
    )


def _joint_where(owner: Any, viewer_id: uuid.UUID, now: datetime) -> list[ColumnElement[bool]]:
    """함께한 시즌 `Season` 행의 조건(`contracts/azits.md` "용어"): 혼자 시즌이 아니고, 지운 시즌이
    아니고, 공개됐고, V와 O가 둘 다 볼 수 있는 계정."""
    return [
        Season.id.in_(_candidate_seasons(owner)),
        Season.visibility != _SOLO_VISIBILITY,
        Season.deleted_at.is_(None),
        _revealed(now),
        can_view_season_clause(
            season_id=Season.id, owner_user_id=Season.owner_user_id, user_id=_uuid(viewer_id)
        ),
        can_view_season_clause(
            season_id=Season.id, owner_user_id=Season.owner_user_id, user_id=owner
        ),
    ]


async def _find_owner(
    session: AsyncSession, key: str, viewer_id: uuid.UUID, now: datetime
) -> tuple[uuid.UUID, _Owner, bool] | None:
    """조회 키의 계정과 V와 함께한 시즌이 있는지(커서 없음). 문장 하나. 열은 하나씩 고른다."""
    joint = exists().where(*_joint_where(User.id, viewer_id, now)).correlate(User)
    row = (
        await session.execute(
            select(User.id, User.nickname, *_icon_columns(), joint.label("has_joint")).where(
                User.nickname_key == key
            )
        )
    ).one_or_none()
    if row is None or row.nickname is None:
        return None
    icon = _icon_of(row)
    if icon is None:
        return None
    return row.id, _Owner(row.nickname, icon), bool(row.has_joint)


async def _joint_page(
    session: AsyncSession,
    owner_id: uuid.UUID | None,
    viewer_id: uuid.UUID,
    now: datetime,
    *,
    limit: int,
    after: tuple[datetime, uuid.UUID] | None,
) -> tuple[list[_JointSeason], bool]:
    stmt = select(Season.id, Season.title, Season.reveal_at, Season.invite_code).where(
        *_joint_where(_uuid(owner_id), viewer_id, now)
    )
    if after is not None:
        at, after_id = after
        stmt = stmt.where(
            tuple_(Season.reveal_at, Season.id)
            < tuple_(literal(at, DateTime(timezone=True)), literal(after_id, Uuid))
        )
    rows = (
        await session.execute(
            stmt.order_by(Season.reveal_at.desc(), Season.id.desc()).limit(limit + 1)
        )
    ).all()
    seasons = [_JointSeason(r.id, r.title, r.reveal_at, r.invite_code) for r in rows[:limit]]
    return seasons, len(rows) > limit


async def visit_azit(
    session: AsyncSession,
    key: str,
    viewer_id: uuid.UUID,
    now: datetime,
    *,
    limit: int,
    after: tuple[datetime, uuid.UUID] | None,
) -> Visit | None:
    """`GET /azits/{nickname}`. 방문할 수 없으면 None(`404`, 이유는 구별하지 않는다).

    문장 셋(O 찾기, 함께한 시즌 페이지, 기념품)은 O가 없든 방문할 수 없든 같은 글로 모두 실행한다.
    방문할 수 없으면 뒤 두 문장의 O는 NULL 바인드다(결과가 빈다).
    """
    require_aware(now)
    found = await _find_owner(session, key, viewer_id, now)
    visitable = found is not None and found[0] != viewer_id and found[2]
    owner_id = found[0] if found is not None and visitable else None
    seasons, more = await _joint_page(session, owner_id, viewer_id, now, limit=limit, after=after)
    keepsakes = await list_keepsakes(session, owner_id, now=now, include_upcoming=False)
    # 방문할 수 없어도 같은 글로 실행한다(O 자리 NULL → 0행). 404에서는 말풍선 글이 결과에 없다.
    bubbles = list(
        (
            await session.scalars(select(User.azit_bubbles).where(User.id == _uuid(owner_id)))
        ).one_or_none()
        or []
    )
    if found is None or not visitable:
        return None
    return Visit(found[1], seasons, more, keepsakes, bubbles)


# ---------------------------------------------------------------- 말풍선 바꾸기


def _cleaned(bubbles: list[str]) -> list[str] | None:
    """정리한 글 목록. 한 글이라도 규칙(`bubble_problem`)을 어기면 None."""
    if any(bubble_problem(b) for b in bubbles):
        return None
    return [clean_nickname(b) for b in bubbles]


async def _write(session: AsyncSession, user_id: uuid.UUID, cleaned: list[str]) -> list[str] | None:
    """닉네임이 있는 계정의 목록을 바꾼다. 바뀐 행이 없으면(계정 없음·닉네임 없음) None."""
    stored = await session.scalar(
        update(User)
        .where(User.id == user_id, User.nickname.is_not(None))
        .values(azit_bubbles=cleaned)
        .returning(User.azit_bubbles)
        .execution_options(synchronize_session=False)
    )
    return None if stored is None else list(stored)


async def replace_bubbles(
    session: AsyncSession, user_id: uuid.UUID, bubbles: list[str] | None
) -> list[str]:
    """`PUT /me/azit/bubbles`: 보는 계정의 말풍선 목록 전체를 바꾸고 저장한 목록을 돌려준다.

    돌려주는 목록은 정리한 값이다. `bubbles`가 None이면 본문 모양이 틀린 것이다(`invalid_body`).
    검사 순서는 계약대로 `409 nickname_required` → `400 invalid_body` → `400 invalid_bubble`이라
    본문이 틀려도 닉네임을 먼저 본다. 거절은 `_Refused`(글과 낱말을 담지 않는다). 성공 경로는 문장
    하나(`UPDATE ... WHERE nickname IS NOT NULL RETURNING`)이고, 0행이거나 본문이 틀리면 닉네임
    상태를 읽는 문장 하나를 더한다.
    """
    cleaned: list[str] | None = None
    code = "invalid_body"
    if bubbles is not None and len(bubbles) <= _BUBBLE_CAP:
        cleaned = _cleaned(bubbles)
        code = "invalid_bubble"
    if cleaned is not None:
        stored = await _write(session, user_id, cleaned)
        if stored is not None:
            return stored
    row = (await session.execute(select(User.nickname).where(User.id == user_id))).one_or_none()
    if row is None:
        raise _Refused("unauthorized")
    if row.nickname is None:
        raise _Refused("nickname_required")
    if cleaned is None:
        raise _Refused(code)
    # UPDATE가 0행이었는데 그사이 닉네임이 생겼다(드문 경주). 한 번 더 쓴다.
    stored = await _write(session, user_id, cleaned)
    if stored is None:
        raise _Refused("unauthorized")
    return stored
