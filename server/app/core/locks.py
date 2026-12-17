"""트랜잭션 advisory lock (server-foundation "`app.core.locks`", backend.md 5절).

- `pg_advisory_xact_lock(int4, int4)`를 부르는 곳은 이 모듈뿐이다(`advisory_xact_lock`, 여러 잠금을
  한 문장으로 잡는 `advisory_xact_locks`). 잠금은 트랜잭션이 끝날 때(커밋·롤백) 풀린다. 대기
  상한은 연결의 `lock_timeout`이다(넘으면 DB 오류 → 503).
- 첫 키는 기능마다 고정한 네임스페이스(아래 상수, ASCII 4글자). 새 네임스페이스는 여기에만 더한다.
- 둘째 키는 기능이 정한다. UUID 앞 4바이트는 쓰지 않는다(UUIDv7은 앞부분이 시각이라 같은 시간대가
  한 키로 묶인다). 대신 `hashed_lock_key`로 SHA-256 앞 4바이트를 쓴다. 키가 겹쳐도 줄을 더 세울 뿐
  규칙은 틀리지 않는다.
"""

from __future__ import annotations

import hashlib
from typing import Any, Final

from sqlalchemy import Integer, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

RETR: Final = 0x52455452  # 인증: 번호("RETR")
RETS: Final = 0x52455453  # 시즌 만들기: 계정("RETS")
RETN: Final = 0x5245544E  # 닉네임: 새 nickname_key("RETN")
RETA: Final = 0x52455441  # 답 쓰기: 시즌("RETA")
RETI: Final = 0x52455449  # 처음 짓기·얼굴 바꾸기: 얻는 아이콘 비교 키 번호("RETI")
RETC: Final = 0x52455443  # 한마디 쓰기: 계정("RETC")


def hashed_lock_key(data: bytes) -> int:
    """`data`의 SHA-256 앞 4바이트를 big-endian signed int4로 읽은 값."""
    return int.from_bytes(hashlib.sha256(data).digest()[:4], "big", signed=True)


def _lock_call(namespace: int, key: int) -> Any:
    return func.pg_advisory_xact_lock(literal(namespace, Integer), literal(key, Integer))


async def advisory_xact_lock(session: AsyncSession, namespace: int, key: int) -> None:
    """(`namespace`, `key`) 잠금을 트랜잭션 끝까지 잡는다. 다른 트랜잭션이 쥐고 있으면 기다린다."""
    await session.execute(select(_lock_call(namespace, key)))


async def advisory_xact_locks(session: AsyncSession, *locks: tuple[int, int]) -> None:
    """(`namespace`, `key`) 잠금 여럿을 SELECT 한 문장의 대상 목록에 두고 잡는다.

    PostgreSQL은 대상 목록을 왼쪽부터 평가하므로 `locks` 순서대로 잡힌다. 여러 잠금을 함께 잡는
    곳이 늘 같은 순서로 부르면 교착이 없다.
    """
    await session.execute(select(*(_lock_call(ns, key) for ns, key in locks)))
