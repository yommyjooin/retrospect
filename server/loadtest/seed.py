"""공개일 부하 테스트용 데이터 넣기 (docs/ops/loadtest.md).

시즌 하나, 참여자 N명(기본 200), 참여자마다 질문마다 답 하나, 참여자마다 세션 토큰 하나를 만든다.
공개일은 지금부터 `--reveal-in`초 뒤다. 결과(초대 코드, 공개일, 토큰 목록)는 JSON 파일로 쓴다.

- 운영 DB를 쓰지 않는다. 접속 주소의 호스트가 localhost·127.0.0.1·::1이 아니면 거부한다.
  주소에 `host` 쿼리(유닉스 소켓)가 있어도 거부한다. localhost로 연 Cloud SQL Auth Proxy를 막으려고
  `cloudsqlsuperuser` 역할이 있는 DB(Cloud SQL)도 거부한다.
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

from sqlalchemy import insert, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from app.db.models import Answer, AuthSession, Question, Season, User
from app.invite_codes import format_invite_code, generate_invite_code
from app.security.tokens import new_session_token, token_digest
from app.services.nicknames import nickname_key_of

_RUN_DIR = Path(__file__).parent / ".run"  # .gitignore 대상
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
_QUESTIONS = (
    "올해 가장 고마웠던 순간은?",
    "요즘 나를 웃게 하는 것은?",
    "지금의 나에게 해 주고 싶은 말은?",
)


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
        {"id": owner_id, "nickname": f"주인{run}", "nickname_key": nickname_key_of(f"주인{run}")}
    ]
    participants: list[uuid.UUID] = []
    for i in range(args.participants):
        uid = uuid.uuid4()
        name = f"부하{run}{i:03d}"
        users.append({"id": uid, "nickname": name, "nickname_key": nickname_key_of(name)})
        participants.append(uid)

    questions = [
        {"id": uuid.uuid4(), "season_id": season_id, "text": t, "position": i}
        for i, t in enumerate(_QUESTIONS)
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
