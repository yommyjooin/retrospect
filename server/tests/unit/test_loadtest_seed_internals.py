"""부하 테스트 시드(`loadtest.seed`)가 지금 스키마와 맞는지 본다 (#377).

- 작은 규모로 실제로 넣어 본다: 닉네임이 있는 계정은 아이콘 9개도 있어야 하고
  (`ck_users_icon_with_nickname`), 아이콘 조합은 계정마다 달라야 한다(`uq_users_icon_key`).
  스키마가 바뀌어 시드가 어긋나면 여기서 실패한다.
- 아이콘 번호 → 열 값은 앱의 비교 키 번호(`_key_number`)와 일대일이다.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Answer, AuthSession, User
from app.features.accounts import service
from app.features.answers import Icon
from loadtest import seed

SM = async_sessionmaker[AsyncSession]


def test_icon_numbers_map_one_to_one_onto_the_app_key_space() -> None:
    keys = set()
    for n in range(seed._ICON_KEY_SPACE):
        cols = seed._icon_of(n)
        icon = Icon(**{k.removeprefix("icon_"): v for k, v in cols.items()})
        keys.add(service._key_number(icon))
        assert seed._key_of(cols) == service._icon_key_of(icon)
    assert len(keys) == seed._ICON_KEY_SPACE


async def test_seed_inserts_distinct_icons_and_matching_counts(
    sm: SM, unit_db_url: str, tmp_path: Path
) -> None:
    args = argparse.Namespace(
        participants=7, reveal_in=60.0, body_chars=20, out=tmp_path / "seed.json"
    )
    result = await seed._seed(unit_db_url, args)
    assert result["participants"] == 7
    async with sm() as s:
        assert await s.scalar(select(func.count()).select_from(User)) == 8
        assert await s.scalar(select(func.count(func.distinct(User.icon_key)))) == 8
        assert await s.scalar(select(func.count()).select_from(Answer)) == 21
        assert await s.scalar(select(func.count()).select_from(AuthSession)) == 7


async def test_seed_twice_in_the_same_database_does_not_collide(
    sm: SM, unit_db_url: str, tmp_path: Path
) -> None:
    args = argparse.Namespace(
        participants=4, reveal_in=60.0, body_chars=20, out=tmp_path / "seed.json"
    )
    await seed._seed(unit_db_url, args)
    await seed._seed(unit_db_url, args)
    async with sm() as s:
        assert await s.scalar(select(func.count(func.distinct(User.icon_key)))) == 10
