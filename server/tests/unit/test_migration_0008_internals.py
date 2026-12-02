"""마이그레이션 0008 구현 세부: 남은 게스트 행 검사의 오류 문구 성질과 잠금·검사·DDL 순서.

실제 DB에서 실패·왕복은 인수 테스트(`test_answer_author_migration.py`)가 지킨다.
"""

from __future__ import annotations

import importlib.util
import inspect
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


_DDL = {
    "drop_constraint",
    "drop_index",
    "drop_column",
    "alter_column",
    "add_column",
    "create_unique_constraint",
    "create_index",
    "create_check_constraint",
}


def _first_ddl(calls: list[str]) -> int:
    return next(i for i, call in enumerate(calls) if call in _DDL)


def _lock_index(calls: list[str]) -> int:
    return next(i for i, call in enumerate(calls) if call.startswith("execute:LOCK TABLE"))


@pytest.mark.parametrize(("null_user_id", "token_set"), [(3, 0), (0, 5), (2, 7), (123, 4567)])
def test_message_carries_both_counts_and_nothing_else(null_user_id: int, token_set: int) -> None:
    message = _load()._leftover_guest_rows_message(null_user_id, token_set)
    assert message is not None
    assert str(null_user_id) in message
    assert str(token_set) in message
    # 받는 값이 두 개수뿐이라 토큰·본문·id가 들어갈 자리가 없다.
    params = list(inspect.signature(_load()._leftover_guest_rows_message).parameters)
    assert len(params) == 2


def test_message_differs_by_counts() -> None:
    fn = _load()._leftover_guest_rows_message
    assert fn(1, 2) != fn(2, 1)


@pytest.mark.parametrize("row", [(1, 0), (0, 1), (4, 9)])
def test_upgrade_raises_before_any_ddl(row: tuple[int, int]) -> None:
    module = _load()
    fake = _Op(row)
    module.op = fake  # type: ignore[attr-defined]
    with pytest.raises(RuntimeError) as info:
        module.upgrade()
    assert str(info.value) == module._leftover_guest_rows_message(*row)
    assert not any(call in _DDL for call in fake.calls), fake.calls
    assert any(call.startswith("count:") for call in fake.calls)


def test_upgrade_locks_and_checks_before_the_first_ddl() -> None:
    module = _load()
    fake = _Op((0, 0))
    module.op = fake  # type: ignore[attr-defined]
    module.upgrade()
    first = _first_ddl(fake.calls)
    count = next(i for i, call in enumerate(fake.calls) if call.startswith("count:"))
    assert _lock_index(fake.calls) < count < first, fake.calls


def test_downgrade_sets_lock_timeout_and_locks_before_the_first_ddl() -> None:
    module = _load()
    fake = _Op((0, 0))
    module.op = fake  # type: ignore[attr-defined]
    module.downgrade()
    first = _first_ddl(fake.calls)
    timeout = next(
        i for i, c in enumerate(fake.calls) if c.startswith("execute:SET LOCAL lock_timeout")
    )
    assert timeout < _lock_index(fake.calls) < first, fake.calls
    lock = fake.calls[_lock_index(fake.calls)]
    assert lock.index("seasons") < lock.index("answers")
