"""계약: `docs/architecture/server-foundation.md` `app.services.answers` — `AnswerView`.

#69에서 기반 계약의 목록 조회 함수(`list_answers`, `count_answers`, `Viewer`)를 지웠다.
답 목록 규칙은 `contracts/answers.md` `GET /invites/{code}/answers`(`test_answers_list.py`),
시즌의 답 수는 어느 응답에도 없다(#76, 함께한 사람 수 `people_count`는 `test_invites.py`).

이 파일에는 남은 기반 계약(`AnswerView`)과, 새지 않는 것 판정에 쓰는 도구
(`support_answers`의 `markers_in_rows`, `replacement_body`, `rerun_selects`)의 대조 검사만 둔다.
"""

from __future__ import annotations

import dataclasses
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select

# isort: split
from app.db.models import Answer, Question
from app.services.answers import AnswerView

# isort: split
from tests.acceptance.support import Factory
from tests.acceptance.support_answers import (
    capture_app_sql,
    is_select,
    markers_in_rows,
    replacement_body,
    rerun_selects,
)


def test_answer_view_has_contract_fields() -> None:
    assert dataclasses.is_dataclass(AnswerView)
    names = {f.name for f in dataclasses.fields(AnswerView)}
    assert names == {
        "id",
        "question_id",
        "author_nickname",
        "author_icon",
        "created_at",
        "body",
        "is_mine",
        "is_private",  # #76 3덩어리 `AnswerView.is_private: bool`
    }


# ---------------------------------------------------------------- 판정 도구의 대조 검사


def test_marker_scanner_finds_markers_inside_nested_values() -> None:
    rows: list[list[Any]] = [
        [uuid.uuid4(), None, "앞-M1-뒤"],
        [["x", "M2"], {"k": "M3"}, b"M4"],
        [42, datetime(2026, 1, 1, tzinfo=UTC)],
    ]
    assert markers_in_rows(rows, {"M1", "M2", "M3", "M4", "M5"}) == {"M1", "M2", "M3", "M4"}


def test_replacement_body_differs_in_length_prefix_suffix_and_content() -> None:
    for old in ("a", "LEAKMARK-x-" + "0" * 32, "가" * 2000):
        new = replacement_body(old)
        assert new != old
        assert len(new) != len(old)
        assert new[0] != old[0] and new[-1] != old[-1]
        assert 1 <= len(new) <= 2000


async def test_rerun_detector_catches_a_leaky_parameterised_select(
    db: Any, engine: Any, make: Factory
) -> None:
    # 파라미터가 있는 SELECT로 본문을 읽으면 다시 실행한 결과 행에서 잡히고,
    # 그 SELECT가 읽지 않은 다른 시즌의 본문은 잡히지 않는다.
    season = await make.season()
    other_season = await make.season()
    q = await make.question(season)
    oq = await make.question(other_season)
    mine = f"LEAKMARK-here-{uuid.uuid4().hex}"
    elsewhere = f"LEAKMARK-elsewhere-{uuid.uuid4().hex}"
    await make.answer(q, body=mine)
    await make.answer(oq, body=elsewhere)

    async with db() as s:
        with capture_app_sql() as captured:
            await s.execute(
                select(Answer.id, Answer.body)
                .join(Question, Question.id == Answer.question_id)
                .where(Question.season_id == season.id)
            )
    selects = [c for c in captured if is_select(c.statement)]
    assert any(c.parameters for c in selects)
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {mine, elsewhere}) == {mine}
