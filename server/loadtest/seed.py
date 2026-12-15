"""공개일 부하 테스트용 데이터 넣기 (docs/ops/loadtest.md).

시즌 하나, 참여자 N명(기본 200), 참여자마다 질문마다 답 하나, 참여자마다 세션 토큰 하나를 만든다.
공개일은 지금부터 `--reveal-in`초 뒤다. 결과(초대 코드, 공개일, 토큰 목록)는 JSON 파일로 쓴다.

- 운영 DB를 쓰지 않는다. 접속 주소의 호스트가 localhost·127.0.0.1·::1이 아니면 거부한다.
  주소에 `host` 쿼리(유닉스 소켓)가 있어도 거부한다. localhost로 연 Cloud SQL Auth Proxy를 막으려고
  `cloudsqlsuperuser` 역할이 있는 DB(Cloud SQL)도 거부한다.
- 계정마다 닉네임과 서로 다른 아이콘을 넣는다(`ck_users_icon_with_nickname`, `uq_users_icon_key`).
- 계정에는 번호를 넣지 않는다(번호 없는 계정). 문자 발송·키셋이 필요 없다.
- 토큰 파일은 이 로컬 테스트에서만 쓰는 비밀값이다. 레포에 커밋하지 않는다
  (기본 경로 `loadtest/.run/`, git 무시).

실행 (server/ 에서):
    DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect \\
        uv run python -m loadtest.seed --participants 200 --reveal-in 60
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import insert, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from app.db.models import Answer, AuthSession, Question, Season, User
from app.features.accounts import nickname_key_of
from app.invite_codes import format_invite_code, generate_invite_code
from app.security.tokens import new_session_token, token_digest

_RUN_DIR = Path(__file__).parent / ".run"  # .gitignore 대상
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
_QUESTIONS = (
    "올해 가장 고마웠던 순간은?",
    "요즘 나를 웃게 하는 것은?",
    "지금의 나에게 해 주고 싶은 말은?",
)


# 비교 키(`users.icon_key`) 공간의 크기. 앱의 키 공간(contracts/answers.md "사람 아이콘")과 같다.
_ICON_KEY_SPACE = 380_160


def _icon_of(n: int) -> dict[str, int]:
    """번호 n(0 이상 380,160 미만) -> 아이콘 열 9개. 번호가 다르면 비교 키도 다르다.

    앱 `_key_of_number`와 같은 혼합 진법이다. 없음(0)인 부위의 색 자리와 목도리 색은 0으로 둔다.
    """
    n, skin = divmod(n, 5)
    n, hair_style = divmod(n, 4)
    n, hair_color = divmod(n, 8)
    n, hw = divmod(n, 33)
    outfit_color, ac = divmod(n, 9)
    return {
        "icon_skin": skin,
        "icon_hair_style": hair_style,
        "icon_hair_color": hair_color,
        "icon_headwear": 0 if hw == 0 else 1 + (hw - 1) // 8,
        "icon_headwear_color": 0 if hw == 0 else (hw - 1) % 8,
        "icon_accessory": 0 if ac == 0 else 1,
        "icon_accessory_color": 0 if ac == 0 else ac - 1,
        "icon_outfit_color": outfit_color,
        "icon_scarf_color": 0,
    }


def _key_of(icon: dict[str, int]) -> str:
    """`users.icon_key`(DB 생성 열)와 같은 비교 키 문자열."""
    hw, ac = icon["icon_headwear"], icon["icon_accessory"]
    return (
        f"{icon['icon_skin']}.{icon['icon_hair_style']}.{icon['icon_hair_color']}.{hw}."
        f"{'-' if hw == 0 else icon['icon_headwear_color']}.{ac}."
        f"{'-' if ac == 0 else icon['icon_accessory_color']}.{icon['icon_outfit_color']}"
    )


def _free_icons(used: set[str | None], count: int) -> list[dict[str, int]]:
    """`used`에 없는 비교 키의 아이콘을 번호 순으로 count개. 모자라면 SystemExit."""
    found: list[dict[str, int]] = []
    for n in range(_ICON_KEY_SPACE):
        if len(found) == count:
            break
        icon = _icon_of(n)
        if _key_of(icon) not in used:
            found.append(icon)
    if len(found) < count:
        raise SystemExit(f"남은 아이콘 조합({len(found)})이 계정 수({count})보다 적습니다")
    return found


class _NotLocalError(Exception):
    """Cloud SQL로 보이는 DB. 넣지 않는다."""


def _parse() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--participants", type=int, default=200)
    p.add_argument("--reveal-in", type=float, default=60.0, help="공개일까지 남은 초")
    p.add_argument("--body-chars", type=int, default=300, help="답 본문 글자 수")
    p.add_argument("--out", type=Path, default=_RUN_DIR / "seed.json")
    return p.parse_args()


async def _seed(url: str, args: argparse.Namespace) -> dict[str, object]:
    now = datetime.now(UTC)
    reveal_at = now + timedelta(seconds=args.reveal_in)
    run = uuid.uuid4().hex[:6]
    owner_id = uuid.uuid4()
    season_id = uuid.uuid4()
    code = generate_invite_code()

    users = [
        {
            "id": owner_id,
            "nickname": f"주인{run}",
            "nickname_key": nickname_key_of(f"주인{run}"),
        }
    ]
    participants: list[uuid.UUID] = []
    for i in range(args.participants):
        uid = uuid.uuid4()
        name = f"부하{run}{i:03d}"
        users.append(
            {
                "id": uid,
                "nickname": name,
                "nickname_key": nickname_key_of(name),
            }
        )
        participants.append(uid)

    questions = [
        {"id": uuid.uuid4(), "season_id": season_id, "text": t, "position": i}
        for i, t in enumerate(_QUESTIONS, start=1)  # 위치는 1부터(`ck_questions_position_range`)
    ]
    body = ("고마웠던 순간을 적어 둔다. " * 40)[: args.body_chars]
    answers = [
        {
            "question_id": q["id"],
            "author_nickname": users[n + 1]["nickname"],
            "user_id": uid,
            "body": body,
            "created_at": now,
        }
        for n, uid in enumerate(participants)
        for q in questions
    ]
    tokens = [new_session_token() for _ in participants]
    sessions = [
        {
            "user_id": uid,
            "token_hash": token_digest(tok),
            "created_at": now,
            "expires_at": now + timedelta(days=1),
        }
        for uid, tok in zip(participants, tokens, strict=True)
    ]

    engine = create_async_engine(url)
    try:
        async with engine.begin() as conn:
            cloud_sql = await conn.scalar(
                text("SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cloudsqlsuperuser')")
            )
            if cloud_sql:
                raise _NotLocalError
            # 이미 있는 계정(이전 시드)의 아이콘은 건너뛴다. 같은 DB에 다시 넣어도 부딪치지 않는다.
            used = set((await conn.scalars(select(User.icon_key))).all()) - {None}
            for user, icon in zip(users, _free_icons(used, len(users)), strict=True):
                user.update(icon)
            await conn.execute(insert(User), users)
            await conn.execute(
                insert(Season),
                [
                    {
                        "id": season_id,
                        "owner_user_id": owner_id,
                        "title": f"부하 테스트 {run}",
                        "reveal_at": reveal_at,
                        "invite_code": code,
                    }
                ],
            )
            await conn.execute(insert(Question), questions)
            await conn.execute(insert(Answer), answers)
            await conn.execute(insert(AuthSession), sessions)
    finally:
        await engine.dispose()

    return {
        "invite_code": format_invite_code(code),
        "reveal_at": reveal_at.isoformat(),
        "participants": len(participants),
        "answers": len(answers),
        "tokens": tokens,
    }


def main() -> int:
    args = _parse()
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        print("DATABASE_URL이 필요합니다", file=sys.stderr)
        return 2
    parsed = make_url(url)
    if parsed.host not in _LOCAL_HOSTS or "host" in parsed.query:
        print("로컬 DB(localhost)에만 넣습니다. 운영·원격 DB는 거부합니다", file=sys.stderr)
        return 2
    try:
        result = asyncio.run(_seed(url, args))
    except _NotLocalError:
        print("Cloud SQL로 보이는 DB입니다(cloudsqlsuperuser 역할). 넣지 않습니다", file=sys.stderr)
        return 2
    args.out.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    args.out.touch(mode=0o600)
    args.out.write_text(json.dumps(result), encoding="utf-8")
    print(
        f"seeded: participants={result['participants']} answers={result['answers']} "
        f"reveal_at={result['reveal_at']} -> {args.out}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
