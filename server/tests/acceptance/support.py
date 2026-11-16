"""인수 테스트 공용 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest

__all__ = [
    "KST",
    "SERVER_DIR",
    "UTC",
    "Factory",
    "new_guest_token",
    "run_alembic",
]

SERVER_DIR = Path(__file__).resolve().parents[2]

KST = timezone(timedelta(hours=9))


def run_alembic(database_url: str, *args: str) -> subprocess.CompletedProcess[str]:
    """`server/`에서 `alembic <args>`를 DATABASE_URL=database_url 로 실행한다.

    실패하면 테스트를 실패시킨다.
    """
    env = {**os.environ, "DATABASE_URL": database_url}
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-m", "alembic", *args],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    if result.returncode != 0:
        pytest.fail(
            f"alembic {' '.join(args)} 실패 (exit {result.returncode})\n"
            f"--- stdout ---\n{result.stdout}\n--- stderr ---\n{result.stderr}"
        )
    return result


class Factory:
    """계약에 있는 모델 필드만으로 행을 만든다. 각 호출은 자기 세션에서 커밋한다."""

    def __init__(self, sessionmaker: Any) -> None:
        self.sessionmaker = sessionmaker

    async def _save(self, obj: Any) -> Any:
        async with self.sessionmaker() as s:
            s.add(obj)
            await s.commit()
            await s.refresh(obj)
        return obj

    async def user(self, **kw: Any) -> Any:
        from app.db.models import User

        return await self._save(User(**kw))

    async def season(
        self,
        owner: Any = None,
        *,
        reveal_at: datetime | None = None,
        title: str = "2026 크리스마스 회고",
        **kw: Any,
    ) -> Any:
        from app.db.models import Season

        if owner is None:
            owner = await self.user()
        kw.setdefault("theme", "올해의 나")
        return await self._save(
            Season(
                owner_user_id=owner.id,
                title=title,
                reveal_at=reveal_at or datetime(2026, 12, 25, 0, 0, tzinfo=KST),
                **kw,
            )
        )

    async def question(
        self, season: Any, *, position: int = 1, text: str = "올해 가장 고마웠던 순간은?"
    ) -> Any:
        from app.db.models import Question

        return await self._save(Question(season_id=season.id, text=text, position=position))

    async def answer(
        self,
        question: Any,
        *,
        nickname: str = "지니",
        user: Any = None,
        guest_token: str | None = None,
        body: str = "답",
        created_at: datetime | None = None,
    ) -> Any:
        from app.db.models import Answer

        kw: dict[str, Any] = {}
        if created_at is not None:
            kw["created_at"] = created_at
        return await self._save(
            Answer(
                question_id=question.id,
                author_nickname=nickname,
                user_id=user.id if user is not None else None,
                guest_token=guest_token,
                body=body,
                **kw,
            )
        )


def new_guest_token() -> str:
    return f"guest-{uuid.uuid4().hex}"
