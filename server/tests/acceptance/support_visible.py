"""#176(공개 후 보이는 답, 마지막 보이는 답 지키기, 혼자 시즌 나만 보기 거절, 지운 시즌) 도우미.

계약: `docs/architecture/contracts/answers.md`(#176), `contracts/seasons.md` "지운 시즌".
conftest가 아닌 일반 모듈이다. 계약에 있는 열 이름(`seasons.deleted_at`, `seasons.visibility`,
`answers.is_private`)만 SQL로 읽고 쓴다.

계약 밖에서 바꾸는 것(테스트 준비용, 계약에 그 상태를 만드는 엔드포인트가 없거나 API로는 만들 수
없는 상태):
- `answers.is_private`: 12-15 #420 뒤에는 마지막 보이는 답을 나만 보기로 바꿀 수 없어, 나만 보는
  답만 있는 계정(배포 전 데이터)은 `force_private`로만 만든다.
- `questions.state`: 누군가의 마지막 보이는 답이 달린 질문은 API로 보관할 수 없다
  (`question_holds_last_visible_answer`). 보관한 질문에만 보이는 답이 있는 계정은
  `set_question_state`로 만든다.
- `seasons.deleted_at`: 시즌 지우기 엔드포인트는 이 계약에 없다(seasons 계약 "지운 시즌").
- `seasons.visibility`: `PUT /seasons/{id}/visibility`(#172)가 main에 아직 없다.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import text

__all__ = [
    "LAST_VISIBLE",
    "SOLO_SEASON",
    "answer_rows_of_season",
    "force_private",
    "question_rows_of_season",
    "season_deleted_at",
    "season_full_row",
    "set_deleted_at",
    "set_question_state",
    "set_visibility",
    "visible_count",
]

LAST_VISIBLE = "last_visible_answer"
SOLO_SEASON = "solo_season"


async def _exec(engine: Any, sql: str, params: dict[str, Any]) -> int:
    async with engine.begin() as conn:
        result = await conn.execute(text(sql), params)
        return int(result.rowcount)


async def _rows(engine: Any, sql: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    async with engine.connect() as conn:
        return [dict(r) for r in (await conn.execute(text(sql), params)).mappings().all()]


async def set_deleted_at(engine: Any, season_id: str, when: datetime | None) -> None:
    """시즌을 지운 시즌으로 만든다(`deleted_at = when`). 계약에 그 엔드포인트가 아직 없다."""
    n = await _exec(
        engine,
        "UPDATE seasons SET deleted_at = :t WHERE id = :id",
        {"t": when, "id": uuid.UUID(season_id)},
    )
    assert n == 1, "테스트 데이터 오류: 시즌을 찾지 못함"


async def season_deleted_at(engine: Any, season_id: str) -> datetime | None:
    rows = await _rows(
        engine, "SELECT deleted_at FROM seasons WHERE id = :id", {"id": uuid.UUID(season_id)}
    )
    assert len(rows) == 1
    value: datetime | None = rows[0]["deleted_at"]
    return value


async def set_visibility(engine: Any, season_id: str, value: str) -> None:
    """시즌의 열람 범위(`"link"` | `"private"`)를 DB로 바꾼다(#172 `PUT`이 main에 아직 없다)."""
    n = await _exec(
        engine,
        "UPDATE seasons SET visibility = :v WHERE id = :id",
        {"v": value, "id": uuid.UUID(season_id)},
    )
    assert n == 1, "테스트 데이터 오류: 시즌을 찾지 못함"


async def force_private(engine: Any, answer_id: str) -> None:
    """답을 API 밖에서 나만 보는 답으로 만든다(공개 후 API로는 만들 수 없는 상태를 준비할 때)."""
    n = await _exec(
        engine,
        "UPDATE answers SET is_private = true WHERE id = :id",
        {"id": uuid.UUID(answer_id)},
    )
    assert n == 1, "테스트 데이터 오류: 답을 찾지 못함"


async def set_question_state(engine: Any, question_id: str, state: str) -> None:
    """질문 상태(`"visible"` | `"archived"` | `"deleted"`)를 DB로 바꾼다(API 밖 준비)."""
    n = await _exec(
        engine,
        "UPDATE questions SET state = :s WHERE id = :id",
        {"s": state, "id": uuid.UUID(question_id)},
    )
    assert n == 1, "테스트 데이터 오류: 질문을 찾지 못함"


async def visible_count(engine: Any, user_id: str, season_id: str) -> int:
    """그 계정의 그 시즌 보이는 답(`is_private = false`) 수."""
    rows = await _rows(
        engine,
        "SELECT count(*) AS n FROM answers a JOIN questions q ON q.id = a.question_id "
        "WHERE a.user_id = :u AND q.season_id = :s AND a.is_private = false",
        {"u": uuid.UUID(user_id), "s": uuid.UUID(season_id)},
    )
    return int(rows[0]["n"])


async def season_full_row(engine: Any, season_id: str) -> dict[str, Any] | None:
    rows = await _rows(engine, "SELECT * FROM seasons WHERE id = :id", {"id": uuid.UUID(season_id)})
    return rows[0] if rows else None


async def question_rows_of_season(engine: Any, season_id: str) -> list[dict[str, Any]]:
    return await _rows(
        engine,
        "SELECT * FROM questions WHERE season_id = :s ORDER BY id",
        {"s": uuid.UUID(season_id)},
    )


async def answer_rows_of_season(engine: Any, season_id: str) -> list[dict[str, Any]]:
    return await _rows(
        engine,
        "SELECT a.* FROM answers a JOIN questions q ON q.id = a.question_id "
        "WHERE q.season_id = :s ORDER BY a.id",
        {"s": uuid.UUID(season_id)},
    )
