"""#295 #330 구현 세부: 자리 계산(순수 함수), 구역 파싱, 전환 간격 규칙, 지연 가능 UNIQUE,
세트 데이터 파일 검사.

HTTP로 보이는 동작은 인수 테스트(`test_question_zones_*.py`, `test_past_season_interval*.py`,
`test_season_options.py`)가 지킨다.
"""

from __future__ import annotations

import copy
import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Question, Season
from app.features.seasons import rules, service
from app.features.seasons.api import _load_season_options

SM = async_sessionmaker[AsyncSession]
_FILE = Path(__file__).resolve().parents[2] / "app" / "content" / "question_sets.json"


def _q(
    label: str, zone: str | None, *, state: str = "visible", phase: str = "before_reveal"
) -> Any:
    """질문 하나. `id`는 라벨에서 만들어 비교가 쉽다."""
    return service._QuestionView(
        uuid.uuid5(uuid.NAMESPACE_OID, label), 0, label, phase, state, False, zone
    )


def _labels(order: Any) -> list[str]:
    return [str(q.text) for q in order]


# ---------------------------------------------------------------- 구역 끝 자리

_A, _B, _C, _R = (
    _q("A", "past"),
    _q("B", "present"),
    _q("C", "future"),
    _q("R", None, phase="after_reveal"),
)


@pytest.mark.parametrize(
    ("new_zone", "expected"),
    [
        ("past", ["A", "D", "B", "C", "R"]),
        ("present", ["A", "B", "D", "C", "R"]),
        ("future", ["A", "B", "C", "D", "R"]),
    ],
)
def test_a_new_question_goes_to_the_end_of_its_zone(new_zone: str, expected: list[str]) -> None:
    placed = service._inserted_at_zone_end([_A, _B, _C, _R], _q("D", new_zone))
    assert _labels(placed) == expected


def test_a_zone_without_questions_goes_before_the_first_before_reveal_row() -> None:
    placed = service._inserted_at_zone_end([_B, _C, _R], _q("D", "past"))
    assert _labels(placed) == ["D", "B", "C", "R"]


def test_the_only_before_reveal_row_may_come_after_the_reveal_question_row() -> None:
    # 공개일 질문 행이 앞에 있어도 구역 끝 자리는 공개 전 질문 행만 본다.
    assert _labels(service._inserted_at_zone_end([_R, _B], _q("D", "future"))) == ["R", "B", "D"]
    assert _labels(service._inserted_at_zone_end([_R, _B], _q("D", "past"))) == ["R", "D", "B"]


def test_without_before_reveal_rows_the_new_row_is_first() -> None:
    assert _labels(service._inserted_at_zone_end([_R], _q("D", "present"))) == ["D", "R"]
    assert _labels(service._inserted_at_zone_end([], _q("D", "present"))) == ["D"]


def test_archived_and_deleted_rows_count_for_the_end_of_a_zone() -> None:
    gone = _q("X", "present", state="deleted")
    placed = service._inserted_at_zone_end([_A, _B, gone, _C], _q("D", "present"))
    assert _labels(placed) == ["A", "B", "X", "D", "C"]


def test_moving_a_row_to_another_zone_ignores_its_old_place() -> None:
    moved = _q("A", "future")
    assert _labels(service._inserted_at_zone_end([_A, _B, _C, _R], moved)) == ["B", "C", "A", "R"]


# ---------------------------------------------------------------- 구역 안 순서 바꾸기

_P1, _P2, _P3 = _q("P1", "present"), _q("P2", "present"), _q("P3", "present")
_X = _q("X", "present", state="archived")


@pytest.mark.parametrize(
    ("target", "index", "expected"),
    [
        (_P3, 1, ["P3", "P1", "P2"]),
        (_P1, 3, ["P2", "P3", "P1"]),
        (_P1, 2, ["P2", "P1", "P3"]),
        (_P2, 2, ["P1", "P2", "P3"]),
        (_P1, 1, ["P1", "P2", "P3"]),
    ],
)
def test_moving_within_a_zone(target: Any, index: int, expected: list[str]) -> None:
    assert _labels(service._moved_within_zone([_P1, _P2, _P3], target, index)) == expected


def test_an_archived_row_keeps_its_place_next_to_its_neighbour() -> None:
    moved = service._moved_within_zone([_P1, _X, _P2], _P2, 1)
    assert _labels(moved) == ["P2", "P1", "X"]
    # 다시 보이게 하면 구역 목록은 [P2, P1, X]다.
    shown = [replace_state(q) for q in moved]
    assert _labels(service._zone_list(shown, "present")) == ["P2", "P1", "X"]


def replace_state(q: Any) -> Any:
    from dataclasses import replace

    return replace(q, state="visible")


def test_the_same_zone_index_changes_nothing_even_next_to_an_archived_row() -> None:
    rows = [_P1, _X, _P2]
    assert service._moved_within_zone(rows, _P1, 1) == rows


def test_other_zones_and_the_reveal_row_keep_their_relative_order() -> None:
    rows = [_A, _P1, _P2, _C, _R]
    moved = service._moved_within_zone(rows, _P2, 1)
    assert _labels(moved) == ["A", "P2", "P1", "C", "R"]


def test_numbering_is_one_to_n_in_list_order() -> None:
    assert [q.position for q in service._numbered([_B, _A, _R])] == [1, 2, 3]


# ---------------------------------------------------------------- 요청 검사


@pytest.mark.parametrize(
    ("item", "expected"),
    [
        ("가", ("가", "before_reveal", "present")),
        ({"text": "가"}, ("가", "before_reveal", "present")),
        ({"text": "가", "zone": None}, ("가", "before_reveal", "present")),
        ({"text": "가", "zone": "past"}, ("가", "before_reveal", "past")),
        (
            {"text": "가", "answer_phase": "after_reveal", "zone": "past"},
            ("가", "after_reveal", None),
        ),
        ({"text": "가", "answer_phase": "after_reveal", "zone": 1}, ("가", "after_reveal", None)),
    ],
)
def test_parse_question_reads_the_zone(item: Any, expected: tuple[str, str, str | None]) -> None:
    got = service._parse_question(item)
    assert got is not None and (got.text, got.answer_phase, got.zone) == expected


@pytest.mark.parametrize("zone", ["Past", "today", "", 1, True, ["past"], {}])
def test_parse_question_rejects_a_value_that_is_not_a_zone(zone: object) -> None:
    assert service._parse_question({"text": "가", "zone": zone}) is None


def test_zone_ranks_may_not_fall_but_the_reveal_question_may_be_anywhere() -> None:
    ok = [
        {"text": "가", "zone": "past"},
        "나",
        {"text": "다", "answer_phase": "after_reveal", "zone": "past"},
        {"text": "라", "zone": "future"},
    ]
    assert service._parse_questions(ok) is not None
    assert service._parse_questions(["가", {"text": "나", "zone": "past"}]) is None
    assert (
        service._parse_questions(
            [{"text": "가", "zone": "future"}, {"text": "나", "zone": "present"}]
        )
        is None
    )


# ---------------------------------------------------------------- 전환 간격 규칙

_R0 = datetime(2026, 12, 25, 10, 0, tzinfo=UTC)


def test_the_interval_replaces_the_14_day_default() -> None:
    assert rules.past_season_at(_R0) == _R0 + timedelta(days=14)
    assert rules.past_season_at(_R0, timedelta(days=30)) == _R0 + timedelta(days=30)
    day20 = _R0 + timedelta(days=20)
    assert rules.is_past_season(_R0, day20)
    assert not rules.is_past_season(_R0, day20, interval=timedelta(days=30))
    assert rules.is_past_season(_R0, _R0 + timedelta(days=30), interval=timedelta(days=30))


# ---------------------------------------------------------------- DB: 지연 가능 UNIQUE


async def test_the_position_unique_is_deferrable_but_not_deferred(sm: SM) -> None:
    async with sm() as session:
        row = (
            await session.execute(
                text(
                    "SELECT condeferrable, condeferred FROM pg_constraint "
                    "WHERE conname = 'uq_questions_season_id_position'"
                )
            )
        ).one()
    assert (row.condeferrable, row.condeferred) == (True, False)


async def test_renumbering_swaps_positions_in_one_statement(sm: SM) -> None:
    season_id = uuid.uuid4()
    ids = [uuid.uuid4() for _ in range(4)]
    async with sm.begin() as session:
        session.add(
            Season(
                id=season_id,
                title="t",
                reveal_at=datetime(2030, 1, 1, tzinfo=UTC),
            )
        )
        await session.flush()
        for n, qid in enumerate(ids, start=1):
            session.add(Question(id=qid, season_id=season_id, text=f"q{n}", position=n))
    before = [
        service._QuestionView(qid, n, f"q{n}", "before_reveal") for n, qid in enumerate(ids, 1)
    ]
    after = service._numbered([before[3], before[0], before[1], before[2]])
    async with sm.begin() as session:
        await service._renumber(session, before, after)
    async with sm() as session:
        rows = (
            await session.execute(
                text("SELECT text FROM questions WHERE season_id = :s ORDER BY position"),
                {"s": season_id},
            )
        ).all()
    assert [r[0] for r in rows] == ["q4", "q1", "q2", "q3"]


async def test_a_real_collision_is_still_rejected_at_the_end_of_the_statement(sm: SM) -> None:
    season_id = uuid.uuid4()
    async with sm.begin() as session:
        session.add(Season(id=season_id, title="t", reveal_at=datetime(2030, 1, 1, tzinfo=UTC)))
        await session.flush()
        session.add(Question(season_id=season_id, text="a", position=1))
        session.add(Question(season_id=season_id, text="b", position=2))
    from sqlalchemy.exc import IntegrityError

    with pytest.raises(IntegrityError):
        async with sm.begin() as session:
            await session.execute(
                text("UPDATE questions SET position = 1 WHERE season_id = :s"), {"s": season_id}
            )


async def test_the_orm_default_zone_follows_the_answer_phase(sm: SM) -> None:
    season_id = uuid.uuid4()
    async with sm.begin() as session:
        session.add(Season(id=season_id, title="t", reveal_at=datetime(2030, 1, 1, tzinfo=UTC)))
        await session.flush()
        session.add(Question(season_id=season_id, text="a", position=1))
        session.add(
            Question(season_id=season_id, text="r", position=2, answer_phase="after_reveal")
        )
    async with sm() as session:
        rows = (
            await session.execute(
                text("SELECT text, zone FROM questions WHERE season_id = :s ORDER BY position"),
                {"s": season_id},
            )
        ).all()
    assert [tuple(r) for r in rows] == [("a", "present"), ("r", None)]


# ---------------------------------------------------------------- 세트 데이터 파일


def test_the_real_data_file_is_valid_and_keeps_the_contract_table() -> None:
    options = _load_season_options(_FILE)
    sets = {s["key"]: s for s in options["question_sets"]}
    assert list(sets) == ["year_end", "n_day_challenge", "relationship", "custom"]
    assert [q["zone"] for q in sets["year_end"]["questions"]] == (
        ["past"] * 5 + ["present"] * 3 + ["future"] * 4
    )
    assert [q["zone"] for q in sets["relationship"]["questions"]] == (
        ["past"] * 3 + ["present"] * 2 + ["future"]
    )
    assert options["default_reveal_time"] == "19:00"


def _write(tmp_path: Path, data: Any) -> Path:
    path = tmp_path / "sets.json"
    path.write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")
    return path


def _good() -> dict[str, Any]:
    return copy.deepcopy(json.loads(_FILE.read_text(encoding="utf-8")))


def _break_set(key: str, **change: Any) -> dict[str, Any]:
    data = _good()
    next(s for s in data["question_sets"] if s["key"] == key).update(change)
    return data


def _drop(key: str) -> dict[str, Any]:
    data = _good()
    del data[key]
    return data


def _top(**change: Any) -> dict[str, Any]:
    data = _good()
    data.update(change)
    return data


_BAD: dict[str, Any] = {
    "not-json": "{",
    "not-object": "[]",
    "missing-key": _drop("time_zone"),
    "extra-key": _top(extra=1),
    "bad-time": _top(default_reveal_time="24:00"),
    "bad-time-format": _top(default_reveal_time="7:00"),
    "bad-zone-name": _top(time_zone="Mars/Base"),
    "order": _top(question_sets=list(reversed(_good()["question_sets"]))),
    "short-list": _top(question_sets=_good()["question_sets"][:3]),
    "zone-value": _break_set("year_end", questions=[{"text": "가", "zone": "Past"}]),
    "zone-falls": _break_set(
        "year_end", questions=[{"text": "가", "zone": "future"}, {"text": "나", "zone": "past"}]
    ),
    "item-keys": _break_set("year_end", questions=[{"text": "가"}]),
    "plain-string": _break_set("year_end", questions=["가"]),
    "padded-text": _break_set("year_end", questions=[{"text": " 가", "zone": "past"}]),
    "empty-text": _break_set("year_end", questions=[{"text": "", "zone": "past"}]),
    "too-long": _break_set("year_end", questions=[{"text": "가" * 201, "zone": "past"}]),
    "forbidden-char": _break_set("year_end", questions=[{"text": "가\x00", "zone": "past"}]),
    "thirty-one": _break_set(
        "year_end", questions=[{"text": f"질문 {n}", "zone": "present"} for n in range(31)]
    ),
    "unavailable-with-questions": _break_set(
        "n_day_challenge", questions=[{"text": "가", "zone": "past"}]
    ),
    "unavailable-with-reveal": _break_set("n_day_challenge", reveal_question="가"),
    "available-without-reveal": _break_set("custom", reveal_question=None),
    "available-not-bool": _break_set("custom", available=1),
    "set-extra-key": _break_set("custom", help="x"),
}


@pytest.mark.parametrize("name", sorted(_BAD))
def test_a_wrong_data_file_stops_the_server_from_starting(tmp_path: Path, name: str) -> None:
    with pytest.raises(ValueError):
        _load_season_options(_write(tmp_path, _BAD[name]))


def test_a_missing_data_file_stops_the_server_from_starting(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        _load_season_options(tmp_path / "none.json")


def test_the_error_names_the_set_and_never_the_text(tmp_path: Path) -> None:
    data = _break_set("year_end", questions=[{"text": "비밀 문장 ", "zone": "past"}])
    with pytest.raises(ValueError) as info:
        _load_season_options(_write(tmp_path, data))
    assert "year_end[1]" in str(info.value) and "비밀" not in str(info.value)


def test_a_set_of_exactly_thirty_questions_starts_the_server(tmp_path: Path) -> None:
    """상한은 30이다(#768, `POST /seasons`의 공개 전 질문 상한). 30개는 통과하고 31개는 위
    `thirty-one`이 막는다."""
    zones = ["past"] * 10 + ["present"] * 10 + ["future"] * 10
    data = _break_set(
        "year_end", questions=[{"text": f"질문 {n}", "zone": z} for n, z in enumerate(zones)]
    )
    options = _load_season_options(_write(tmp_path, data))
    assert len(options["question_sets"][0]["questions"]) == 30
