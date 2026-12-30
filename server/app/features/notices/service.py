"""알림 모아보기 (docs/architecture/contracts/notifications.md).

- 줄을 저장하지 않는다. 요청 때 시즌·답·한마디에서 만든다. 저장하는 것은 연 시각, 본 시각, 지운
  기록, 모두 지운 시각뿐이다.
- 시간은 호출자가 넘긴 `now`(앱의 `clock()`)로만 판단한다. DB `now()`를 쓰지 않는다.
- 답 본문·한마디 본문 열은 어느 문장도 읽지 않는다.
- 읽기 문장은 판정(`seasons.is_revealed`, `answers.rules`의 참여자·볼 수 있는 계정)을 SQL로 옮긴
  사본이다. 단위 테스트가 모든 조합에서 규칙 함수와 같은지 DB로 확인한다.
- 문장 모양은 실행 계획을 재서 정했다(progress/2026-12-28-872-server-memo.md). 바꾸면 내 답이 많은
  계정의 generic plan을 다시 잰다:
  - 내 시즌은 `id = ANY(ARRAY(UNION))`으로 좁힌다(`OR`·`IN`은 `seasons`·`questions`를 훑는다).
  - "남긴 시즌" 검사는 질문에서 시작하고 내 답은 스칼라 하위 질의로 읽는다. 답에서 시작하면 시즌마다
    내 답을 모두 훑는다. 그 하위 질의는 `uq_answers_question_id_user_id` 때문에 많아야 한 행이다.
    답이 없거나 나만 보는 답이면 NULL이라 참이 아니다.
  - 점의 본 시각·지운 기록은 `NOT EXISTS`가 아니라 스칼라 하위 질의로 견준다(generic plan에서 내 답
    수의 제곱이 된다).

잠금: `dismiss`·`restore`·`seen`은 호출자가 계정 행을 `FOR KEY SHARE`로 잡는다(답·계정 삭제의
`FOR UPDATE`와 차례가 서서 FK 위반이 없다). `opened`·`clear`는 한 문장 `UPDATE`가 행을 잠근다.
"""

from __future__ import annotations

import uuid
from dataclasses import fields
from datetime import UTC, datetime
from typing import Any, Final

from sqlalchemy import (
    ARRAY,
    DateTime,
    Text,
    TextClause,
    Uuid,
    any_,
    bindparam,
    literal,
    select,
    text,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.types import TypeEngine

from app.core.clock import require_aware
from app.core.http import iso
from app.db.models import User
from app.features.answers import Icon
from app.invite_codes import format_invite_code

_REVEALED: Final = "revealed"
_COMMENT: Final = "comment"
# 저장할 시각의 아래 끝. 연도 1의 시각은 시간대를 UTC로 바꾸면 범위를 벗어난다.
_FLOOR: Final = datetime(2, 1, 1, tzinfo=UTC)
# `Icon`의 필드 이름(= 계약 `Icon` 키). 열 이름은 `icon_<이름>`이다.
_ICON_FIELDS: Final = tuple(f.name for f in fields(Icon))

_TYPES: Final[dict[str, TypeEngine[Any]]] = {
    "me": Uuid(),
    "now": DateTime(timezone=True),
    "at": DateTime(timezone=True),
    "target": Uuid(),
    "cid": Uuid(),
    "aid": Uuid(),
    "kind": Text(),
}


def _sql(statement: str, *names: str) -> TextClause:
    return text(statement).bindparams(*(bindparam(n, type_=_TYPES[n]) for n in names))


# 내가 주인이거나 참여자인 시즌 id(`answers.rules.can_view_season`의 사본).
_MY_SEASONS: Final = """ARRAY(SELECT id FROM seasons WHERE owner_user_id = :me
    UNION SELECT season_id FROM questions
     WHERE id = ANY (ARRAY(SELECT question_id FROM answers
                            WHERE user_id = :me AND is_private IS false))
       AND state = 'visible')"""

# 공개됨 줄의 조건: 주인이거나, 공개 전에 남긴 보이는 답이 있다.
_OWNED_OR_LEFT: Final = """(s.owner_user_id = :me OR EXISTS (
    SELECT 1 FROM questions q WHERE q.season_id = s.id AND q.state = 'visible'
       AND (SELECT a.created_at FROM answers a
             WHERE a.question_id = q.id AND a.user_id = :me AND a.is_private IS false)
           < s.reveal_at))"""

_NOT_DISMISSED_SEASON: Final = """NOT EXISTS (SELECT 1 FROM notice_season_dismissals d
    WHERE d.user_id = :me AND d.season_id = s.id AND d.kind = 'revealed')"""

# 90일은 2,160시간이다. `'90 days'`는 DB 시간대의 서머타임에 따라 1시간 달라진다.
_LIST_CUT: Final = """o AS MATERIALIZED (
  SELECT greatest(coalesce(notices_cleared_through, '-infinity'),
                  :now - interval '2160 hours') AS cut
    FROM users WHERE id = :me)"""

_DOT_SINCE: Final = """(SELECT greatest(coalesce(u.notices_opened_at, '-infinity'),
                 coalesce(u.notices_cleared_through, '-infinity'),
                 :now - interval '2160 hours') FROM users u WHERE u.id = :me)"""


def _candidates(since: str) -> str:
    """내 답마다 `since`보다 늦은 마지막 남의 한마디."""
    return f"""SELECT a.id, a.question_id, lc.created_at AS at, lc.user_id AS author_id
  FROM answers a CROSS JOIN LATERAL (
    SELECT c.created_at, c.user_id FROM comments c
     WHERE c.answer_id = a.id AND c.user_id <> :me AND c.is_hidden IS false
       AND c.created_at > {since}
     ORDER BY c.created_at DESC, c.id DESC LIMIT 1) lc
  WHERE a.user_id = :me"""  # noqa: S608 - 상수 조각만 잇는다


_VIEWABLE: Final = f"""viewable AS MATERIALIZED (
  SELECT s.id, s.title FROM seasons s
   WHERE s.id = ANY ({_MY_SEASONS})
     AND s.deleted_at IS NULL AND (s.reveal_at <= :now OR s.roster_fixed_at IS NOT NULL))"""  # noqa: S608

_REVEALED_ROWS: Final = _sql(
    f"""WITH {_LIST_CUT}
SELECT s.id, s.title, s.reveal_at, s.invite_code,
  NOT EXISTS (SELECT 1 FROM reveal_seen rs
               WHERE rs.season_id = s.id AND rs.user_id = :me) AS unread
  FROM seasons s
 WHERE s.id = ANY ({_MY_SEASONS})
   AND s.deleted_at IS NULL AND s.reveal_at > (SELECT cut FROM o)
   AND (s.reveal_at <= :now OR s.roster_fixed_at IS NOT NULL)
   AND {_OWNED_OR_LEFT}
   AND {_NOT_DISMISSED_SEASON}
 ORDER BY s.reveal_at DESC, s.id LIMIT 100""",  # noqa: S608 - 상수 조각만 잇는다
    "me",
    "now",
)

_COMMENT_ROWS: Final = _sql(
    f"""WITH {_LIST_CUT},
cand AS MATERIALIZED (
  {_candidates("(SELECT cut FROM o)")}),
{_VIEWABLE},
top AS (
  SELECT cand.id AS answer_id, v.id AS season_id, v.title, q.text, cand.at, cand.author_id
    FROM cand JOIN questions q ON q.id = cand.question_id AND q.state = 'visible'
    JOIN viewable v ON v.id = q.season_id
   WHERE NOT EXISTS (SELECT 1 FROM notice_answer_dismissals d
          WHERE d.user_id = :me AND d.answer_id = cand.id AND d.through >= cand.at)
   ORDER BY cand.at DESC, cand.id LIMIT 100)
SELECT top.*, (cs.seen_at IS NULL OR top.at > cs.seen_at) AS unread,
  EXISTS (SELECT 1 FROM comments c WHERE c.answer_id = top.answer_id AND c.user_id <> :me
            AND c.user_id <> top.author_id AND c.is_hidden IS false) AS has_others
  FROM top LEFT JOIN comment_seen cs ON cs.user_id = :me AND cs.answer_id = top.answer_id
 ORDER BY top.at DESC, top.answer_id""",  # noqa: S608 - 상수 조각만 잇는다
    "me",
    "now",
)

_HAS_NEW: Final = _sql(
    f"""SELECT EXISTS (
  SELECT 1 FROM seasons s
   WHERE s.id = ANY ({_MY_SEASONS})
     AND s.deleted_at IS NULL AND s.reveal_at > {_DOT_SINCE}
     AND (s.reveal_at <= :now OR s.roster_fixed_at IS NOT NULL)
     AND {_OWNED_OR_LEFT}
     AND NOT EXISTS (SELECT 1 FROM reveal_seen r2
                      WHERE r2.season_id = s.id AND r2.user_id = :me)
     AND {_NOT_DISMISSED_SEASON}
) OR EXISTS (
  WITH cand AS MATERIALIZED (
    {_candidates(_DOT_SINCE)}),
  {_VIEWABLE}
  SELECT 1 FROM cand
    JOIN questions q ON q.id = cand.question_id AND q.state = 'visible'
    JOIN viewable v ON v.id = q.season_id
   WHERE cand.at > coalesce((SELECT cs.seen_at FROM comment_seen cs
           WHERE cs.user_id = :me AND cs.answer_id = cand.id), '-infinity')
     AND cand.at > coalesce((SELECT d.through FROM notice_answer_dismissals d
           WHERE d.user_id = :me AND d.answer_id = cand.id), '-infinity')
) AS has_new""",  # noqa: S608 - 상수 조각만 잇는다
    "me",
    "now",
)

_OPENED: Final = _sql(
    """UPDATE users SET notices_opened_at = greatest(notices_opened_at, :at)
 WHERE id = :me RETURNING id""",
    "me",
    "at",
)

_CLEAR: Final = _sql(
    """UPDATE users SET notices_cleared_through = greatest(notices_cleared_through, :at)
 WHERE id = :me RETURNING id""",
    "me",
    "at",
)

_SEEN: Final = _sql(
    """INSERT INTO comment_seen (user_id, answer_id, seen_at)
SELECT a.user_id, c.answer_id, c.created_at
  FROM comments c JOIN answers a ON a.id = c.answer_id
 WHERE c.id = :cid AND c.answer_id = :aid AND a.user_id = :me
ON CONFLICT (user_id, answer_id)
DO UPDATE SET seen_at = greatest(comment_seen.seen_at, excluded.seen_at)
RETURNING answer_id""",
    "me",
    "cid",
    "aid",
)

_DISMISS_COMMENT: Final = _sql(
    """INSERT INTO notice_answer_dismissals (user_id, answer_id, through)
SELECT a.user_id, a.id, :at FROM answers a WHERE a.id = :target AND a.user_id = :me
ON CONFLICT (user_id, answer_id)
DO UPDATE SET through = greatest(notice_answer_dismissals.through, excluded.through)""",
    "me",
    "target",
    "at",
)

# 지운 시즌이 아닌 공개된 시즌이고, 내가 주인이거나 내 답(어느 상태든)이 있을 때만 쓴다.
_DISMISS_SEASON: Final = _sql(
    """INSERT INTO notice_season_dismissals (user_id, season_id, kind, through)
SELECT :me, s.id, 'revealed', :at FROM seasons s
 WHERE s.id = :target AND s.deleted_at IS NULL
   AND (s.reveal_at <= :now OR s.roster_fixed_at IS NOT NULL)
   AND (s.owner_user_id = :me OR EXISTS (
         SELECT 1 FROM questions q WHERE q.season_id = s.id
            AND (SELECT a.user_id FROM answers a
                  WHERE a.question_id = q.id AND a.user_id = :me) IS NOT NULL))
ON CONFLICT (user_id, season_id, kind)
DO UPDATE SET through = greatest(notice_season_dismissals.through, excluded.through)""",
    "me",
    "target",
    "at",
    "now",
)

_RESTORE_COMMENT: Final = _sql(
    "DELETE FROM notice_answer_dismissals WHERE user_id = :me AND answer_id = :target",
    "me",
    "target",
)

_RESTORE_SEASON: Final = _sql(
    """DELETE FROM notice_season_dismissals
 WHERE user_id = :me AND season_id = :target AND kind = :kind""",
    "me",
    "target",
    "kind",
)


def _past(value: datetime, now: datetime) -> datetime:
    """화면이 보낸 시각을 저장할 값으로. 미래는 `now`로 자른다."""
    return max(min(value, now), _FLOOR)


async def list_notices(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> dict[str, Any]:
    """계약 `GET /me/notices`의 본문. 문장은 셋이다(줄·답·한마디 수와 상관없다).

    두 종류를 각각 100줄까지 읽어 합친 뒤 앞의 100줄을 낸다.
    """
    require_aware(now)
    params = {"me": user_id, "now": now}
    revealed = (await session.execute(_REVEALED_ROWS, params)).all()
    commented = (await session.execute(_COMMENT_ROWS, params)).all()
    # 쓴 사람은 id 배열로 한 번에 읽는다. 줄이 없어도 같은 문장을 보내 쿼리 수가 일정하다.
    author_ids = sorted({r.author_id for r in commented})
    icons = [getattr(User, f"icon_{name}").label(name) for name in _ICON_FIELDS]
    authors = {
        a.id: a
        for a in (
            await session.execute(
                select(User.id, User.nickname, *icons).where(
                    User.id == any_(literal(author_ids, ARRAY(Uuid)))
                )
            )
        ).all()
    }
    # (시각, 종류 순위, 대상 id, 줄)
    rows: list[tuple[datetime, int, str, dict[str, Any]]] = []
    for s in revealed:
        item = {
            "kind": _REVEALED,
            "at": iso(s.reveal_at),
            "is_new": bool(s.unread),
            "season_id": str(s.id),
            "season_title": s.title,
            "invite_code": format_invite_code(s.invite_code),
        }
        rows.append((s.reveal_at, 0, str(s.id), item))
    for c in commented:
        author = authors.get(c.author_id)
        if author is None:  # 그사이 쓴 계정이 지워졌다
            continue
        item = {
            "kind": _COMMENT,
            "at": iso(c.at),
            "is_new": bool(c.unread),
            "season_id": str(c.season_id),
            "season_title": c.title,
            "answer_id": str(c.answer_id),
            "question_text": c.text,
            "author_nickname": author.nickname,
            "author_icon": {name: int(getattr(author, name)) for name in _ICON_FIELDS},
            "has_other_authors": bool(c.has_others),
        }
        rows.append((c.at, 1, str(c.answer_id), item))
    rows.sort(key=lambda r: (r[1], r[2]))
    rows.sort(key=lambda r: r[0], reverse=True)  # 안정 정렬: 같은 시각은 위 차례가 남는다
    return {
        "items": [r[3] for r in rows[:100]],
        "generated_at": now.astimezone(UTC).isoformat(timespec="microseconds"),
    }


async def has_new_notice(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> bool:
    """단추의 점. 한 문장."""
    require_aware(now)
    return bool(await session.scalar(_HAS_NEW, {"me": user_id, "now": now}))


async def mark_opened(
    session: AsyncSession, user_id: uuid.UUID, opened_at: datetime, now: datetime
) -> bool:
    """마지막 연 시각을 늦은 값으로. 계정 행이 없으면 False. 한 문장."""
    params = {"me": user_id, "at": _past(opened_at, now)}
    return await session.scalar(_OPENED, params) is not None


async def clear_rows(
    session: AsyncSession, user_id: uuid.UUID, through: datetime, now: datetime
) -> bool:
    """모두 지운 시각을 늦은 값으로. 계정 행이 없으면 False. 한 문장."""
    params = {"me": user_id, "at": _past(through, now)}
    return await session.scalar(_CLEAR, params) is not None


async def mark_comments_seen(
    session: AsyncSession, user_id: uuid.UUID, answer_id: uuid.UUID, comment_id: uuid.UUID
) -> bool:
    """본 시각을 그 한마디의 `created_at`까지 올린다. 내 답의 한마디가 아니면 False. 한 문장."""
    params = {"me": user_id, "aid": answer_id, "cid": comment_id}
    return await session.scalar(_SEEN, params) is not None


async def dismiss_row(
    session: AsyncSession,
    user_id: uuid.UUID,
    kind: str,
    target: uuid.UUID,
    at: datetime,
    now: datetime,
) -> None:
    """줄 하나를 지운 기록. 대상이 내 것이 아니면 아무것도 쓰지 않는다. 한 문장."""
    params: dict[str, Any] = {"me": user_id, "target": target, "at": _past(at, now)}
    if kind == _COMMENT:
        await session.execute(_DISMISS_COMMENT, params)
    else:
        await session.execute(_DISMISS_SEASON, params | {"now": now})


async def restore_row(
    session: AsyncSession, user_id: uuid.UUID, kind: str, target: uuid.UUID
) -> None:
    """지운 기록을 없앤다. 기록이 없어도 된다. 한 문장."""
    params: dict[str, Any] = {"me": user_id, "target": target}
    if kind == _COMMENT:
        await session.execute(_RESTORE_COMMENT, params)
    else:
        await session.execute(_RESTORE_SEASON, params | {"kind": kind})
