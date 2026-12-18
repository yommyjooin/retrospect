"""accounts 기능의 사람 아이콘·처음 짓기 내부 (#76 2a, `app.features.accounts.service`).

- `icon_key` 생성 열 식(DB)과 파이썬 사본 `_icon_key_of`가 380,160개 비교 키 전부에서 같다.
  `alembic check`는 생성 열 식이 달라져도 잡지 못하므로(Alembic은 경고만) 여기서 대조한다.
- 비교 키 번호(`_key_number`)는 키마다 하나이고 `_key_of_number`의 역이다(잠금 키, 후보).
- 수락된 후보 요청은 이 계정의 1시간 지난 기록만 지운다(표가 커지지 않게).
- 처음 짓기의 닉네임 잠금 키는 `PUT /me/nickname`의 잠금 키와 같다(같은 키를 쓰는 두 경로가
  줄 선다). #46 뒤로 두 경로는 같은 함수 `_lock_key`를 쓰고, 여기서는 그 값이 옮기기 전 식
  (SHA-256 앞 4바이트)과 같은지 본다.
"""

from __future__ import annotations

import hashlib
from dataclasses import fields
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import IconCandidateRequest, User
from app.features.accounts import service as profiles
from app.features.answers import Icon

SM = async_sessionmaker[AsyncSession]
_COLUMNS = [f"icon_{f.name}" for f in fields(Icon)]
US = timedelta(microseconds=1)


async def test_generated_icon_key_matches_python_for_every_key_with_random_none_colors(
    sm: SM,
) -> None:
    numbers = range(profiles._KEY_SPACE)
    keys = [profiles._key_of_number(n) for n in numbers]
    assert len(set(keys)) == profiles._KEY_SPACE
    # 없음인 부위의 색과 목도리 색은 무작위(`_icon_of_key`). 비교 키에 들지 않아야 한다.
    icons = [profiles._icon_of_key(k) for k in keys]
    assert [profiles._icon_key_of(i) for i in icons] == keys
    assert [profiles._key_number(i) for i in icons] == list(numbers)

    columns = {c: [getattr(i, c.removeprefix("icon_")) for i in icons] for c in _COLUMNS}
    async with sm() as s:
        await s.execute(text("CREATE TEMP TABLE t (LIKE users INCLUDING GENERATED) ON COMMIT DROP"))
        await s.execute(text("ALTER TABLE t ADD COLUMN n integer"))
        await s.execute(text("ALTER TABLE t ALTER COLUMN icon_change_tickets SET DEFAULT 1"))
        await s.execute(text("ALTER TABLE t ALTER COLUMN nickname_change_tickets SET DEFAULT 1"))
        await s.execute(text("ALTER TABLE t ALTER COLUMN azit_bubbles SET DEFAULT '{}'::text[]"))
        names = ", ".join(_COLUMNS)
        unnests = ", ".join(f"CAST(:{c} AS integer[])" for c in _COLUMNS)
        await s.execute(
            text(
                f"INSERT INTO t (id, created_at, n, {names}) "  # noqa: S608 - 고정된 열 이름
                "SELECT gen_random_uuid(), now(), u.* "
                f"FROM unnest(CAST(:n AS integer[]), {unnests}) u"
            ),
            {"n": list(numbers), **columns},
        )
        db_keys = list((await s.scalars(text("SELECT icon_key FROM t ORDER BY n"))).all())
        await s.rollback()
    assert db_keys == keys


def test_profile_nickname_lock_key_is_the_nickname_change_lock_key() -> None:
    for key in ["gini", "지 니", "❤", "a" * 20, ""]:
        before = hashlib.sha256(key.encode("utf-8")).digest()[:4]
        assert profiles._lock_key(key) == int.from_bytes(before, "big", signed=True)


async def test_an_accepted_candidate_request_prunes_only_this_accounts_rows_older_than_an_hour(
    sm: SM,
) -> None:
    now = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
    hour = timedelta(seconds=3600)
    async with sm.begin() as s:
        me, other = User(), User()
        s.add_all([me, other])
        await s.flush()
        ids = (me.id, other.id)
        s.add_all(
            IconCandidateRequest(user_id=uid, requested_at=at)
            for uid in ids
            for at in (now - hour - US, now - hour, now - hour + US)
        )
    async with sm.begin() as s:
        got = await profiles.icon_candidates(s, ids[0], now)
        assert isinstance(got, list) and len(got) == 8
    async with sm() as s:
        rows = (
            await s.execute(select(IconCandidateRequest.user_id, IconCandidateRequest.requested_at))
        ).all()
    left = {(uid, at) for uid, at in rows}
    assert left == {
        (ids[0], now - hour + US),
        (ids[0], now),
        *((ids[1], at) for at in (now - hour - US, now - hour, now - hour + US)),
    }
