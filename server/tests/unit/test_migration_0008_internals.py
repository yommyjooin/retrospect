"""마이그레이션 0008 구현 세부: 남은 게스트 행 검사의 오류 문구와 순서.

실제 DB에서 실패·왕복은 인수 테스트(`test_answer_author_migration.py`)가 지킨다.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

_PATH = Path(__file__).resolve().parents[2] / "migrations/versions/0008_drop_guest_answers.py"


def _load() -> ModuleType:
    spec = importlib.util.spec_from_file_location("m0008", _PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _Result:
    def __init__(self, row: tuple[int, int]) -> None:
        self._row = row

    def one(self) -> tuple[int, int]:
        return self._row


class _Bind:
    def __init__(self, row: tuple[int, int], calls: list[str]) -> None:
        self._row = row
        self._calls = calls

    def execute(self, stmt: Any) -> _Result:
        self._calls.append(f"count:{stmt}")
        return _Result(self._row)


class _Op:
    """`alembic.op` 대역. 부른 순서만 기록한다."""

    def __init__(self, row: tuple[int, int]) -> None:
        self.calls: list[str] = []
        self._bind = _Bind(row, self.calls)

    def get_bind(self) -> _Bind:
        return self._bind

    def execute(self, sql: str) -> None:
        self.calls.append(f"execute:{sql}")

    def f(self, name: str) -> str:
        return name

    def __getattr__(self, name: str) -> Any:
        def record(*args: Any, **kwargs: Any) -> None:
            self.calls.append(name)

        return record


def test_revision_ids() -> None:
    module = _load()
    assert (module.revision, module.down_revision) == ("0008", "0007")


def test_message_is_none_when_nothing_is_left() -> None:
    assert _load()._leftover_guest_rows_message(0, 0) is None


@pytest.mark.parametrize(("null_user_id", "token_set"), [(3, 0), (0, 5), (2, 7)])
def test_message_names_only_the_count_per_condition(null_user_id: int, token_set: int) -> None:
    message = _load()._leftover_guest_rows_message(null_user_id, token_set)
    assert message == (
        f"answers: {null_user_id} row(s) with user_id NULL, "
        f"{token_set} row(s) with guest_token set; nothing was changed"
    )


@pytest.mark.parametrize("row", [(1, 0), (0, 1), (4, 9)])
def test_upgrade_raises_before_any_ddl(row: tuple[int, int]) -> None:
    module = _load()
    fake = _Op(row)
    module.op = fake  # type: ignore[attr-defined]
    with pytest.raises(RuntimeError) as info:
        module.upgrade()
    assert str(info.value) == module._leftover_guest_rows_message(*row)
    assert len(fake.calls) == 3, fake.calls
    assert fake.calls[0] == "execute:SET LOCAL lock_timeout = '5s'"
    assert fake.calls[1] == "execute:LOCK TABLE seasons, answers IN ACCESS EXCLUSIVE MODE"
    flat = " ".join(fake.calls[2].split())
    assert "count(*) FILTER (WHERE user_id IS NULL)" in flat
    assert "count(*) FILTER (WHERE guest_token IS NOT NULL) FROM answers" in flat


def test_upgrade_with_no_leftover_rows_locks_checks_then_changes_the_schema() -> None:
    module = _load()
    fake = _Op((0, 0))
    module.op = fake  # type: ignore[attr-defined]
    module.upgrade()
    assert fake.calls[0].startswith("execute:SET LOCAL lock_timeout")
    assert fake.calls[1].startswith("execute:LOCK TABLE seasons, answers")
    assert fake.calls[2].startswith("count:")
    assert fake.calls[3:] == [
        "drop_constraint",
        "drop_constraint",
        "drop_index",
        "drop_column",
        "alter_column",
        "drop_index",
        "create_unique_constraint",
        "drop_index",
        "create_index",
        "drop_index",
    ]
