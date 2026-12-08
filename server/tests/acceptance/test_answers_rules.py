"""계약: `docs/architecture/contracts/answers.md`
"판정 규칙 (`app.features.answers.rules`)"(#76 3덩어리).

DB 없이 순수 함수 6개를 확인한다. 이 파일은 DB 픽스처(`db`, `auth_db`, `engine`, `aapi` 등)를 쓰지
않는다. 인수 테스트 conftest는 DB 픽스처를 자동으로 붙이지 않으므로(autouse 없음) 그대로 돈다.

- 인자는 키워드 인자, 이미 읽은 값과 `now`뿐. 예외를 올리지 않는다.
- `is_revealed`: `now >= reveal_at`.
- `can_view_season`: `is_owner or is_participant`.
- `can_read_answer`: `is_mine`이면 `true`, 아니면 `can_view and revealed and not is_private`.
- `answer_list_scope`: `"none"` / `"mine"` / `"mine_and_shared"`.
  범위에 드는 것 = `can_read_answer`.
- `write_problem`: 공개 뒤 질문이고 공개 전 → `"question_not_open"`,
  공개 뒤 질문이고 볼 수 없음 → `"not_participant"`(앞 것이 먼저), 그 밖 `None`.
  공개 전 질문은 언제나 `None`.
- `reveal_seen_problem`: 공개 전 → `"not_revealed"`, 볼 수 없음 → `"not_participant"`
  (앞 것이 먼저).
"""

from __future__ import annotations

import importlib
import inspect
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from hypothesis import assume, given
from hypothesis import strategies as st

ONE_US = timedelta(microseconds=1)
BEFORE = "before_reveal"
AFTER = "after_reveal"
REVEAL = datetime(2026, 12, 25, 0, 0, tzinfo=timezone(timedelta(hours=9)))

FUNCTIONS: dict[str, list[str]] = {
    "is_revealed": ["reveal_at", "now"],
    "can_view_season": ["is_owner", "is_participant"],
    "can_read_answer": ["is_mine", "is_private", "can_view", "revealed"],
    "answer_list_scope": ["can_view", "revealed"],
    "write_problem": ["answer_phase", "revealed", "can_view"],
    "reveal_seen_problem": ["revealed", "can_view"],
}


def rules() -> Any:
    """`app.features.answers.rules`(계약의 공개 이름). 없으면 이 파일의 모든 테스트가 실패한다."""
    return importlib.import_module("app.features.answers.rules")


# ---------------------------------------------------------------- 시그니처


@pytest.mark.parametrize("name", list(FUNCTIONS), ids=list(FUNCTIONS))
def test_each_rule_takes_exactly_its_contract_arguments_as_keyword_only(name: str) -> None:
    fn = getattr(rules(), name)
    params = inspect.signature(fn).parameters
    assert list(params) == FUNCTIONS[name], (name, list(params))
    for p in params.values():
        assert p.kind is inspect.Parameter.KEYWORD_ONLY, (name, p.name, p.kind)
        assert p.default is inspect.Parameter.empty, (name, p.name)


def test_rules_refuse_positional_arguments() -> None:
    with pytest.raises(TypeError):
        rules().is_revealed(REVEAL, REVEAL)
    with pytest.raises(TypeError):
        rules().can_view_season(True, False)


# ---------------------------------------------------------------- is_revealed

TIMES = {
    "before-1us": REVEAL - ONE_US,
    "at-reveal": REVEAL,
    "after-1us": REVEAL + ONE_US,
    "after-365d": REVEAL + timedelta(days=365),
    "before-1d": REVEAL - timedelta(days=1),
}
REVEALED_AT = {
    "before-1us": False,
    "at-reveal": True,
    "after-1us": True,
    "after-365d": True,
    "before-1d": False,
}


@pytest.mark.parametrize("when", list(TIMES), ids=list(TIMES))
def test_is_revealed_is_now_at_or_after_reveal_at(when: str) -> None:
    assert rules().is_revealed(reveal_at=REVEAL, now=TIMES[when]) is REVEALED_AT[when]


@pytest.mark.parametrize(
    "offset",
    [timedelta(0), timedelta(hours=9), timedelta(hours=-5), timedelta(hours=5, minutes=30)],
    ids=["utc", "kst", "minus-5", "plus-5-30"],
)
def test_is_revealed_compares_instants_whatever_the_offsets(offset: timedelta) -> None:
    tz = timezone(offset)
    at = REVEAL.astimezone(tz)
    r = rules()
    assert r.is_revealed(reveal_at=REVEAL, now=at) is True
    assert r.is_revealed(reveal_at=REVEAL, now=(REVEAL - ONE_US).astimezone(tz)) is False
    assert r.is_revealed(reveal_at=at, now=REVEAL.astimezone(UTC)) is True


@given(
    reveal_us=st.integers(-(10**15), 10**15),
    delta_us=st.one_of(st.integers(-(10**12), 10**12), st.sampled_from([-1, 0, 1])),
    hours=st.integers(-12, 14),
)
def test_is_revealed_holds_for_any_instant(reveal_us: int, delta_us: int, hours: int) -> None:
    reveal_at = datetime(2030, 1, 1, tzinfo=UTC) + reveal_us * ONE_US
    now = (reveal_at + delta_us * ONE_US).astimezone(timezone(timedelta(hours=hours)))
    assert rules().is_revealed(reveal_at=reveal_at, now=now) is (delta_us >= 0)


# ---------------------------------------------------------------- can_view_season


@pytest.mark.parametrize(
    ("is_owner", "is_participant", "expected"),
    [
        (True, False, True),
        (False, True, True),
        (True, True, True),
        (False, False, False),
    ],
    ids=["owner-without-answers", "participant", "owner-and-participant", "stranger"],
)
def test_can_view_season_is_owner_or_participant(
    is_owner: bool, is_participant: bool, expected: bool
) -> None:
    got = rules().can_view_season(is_owner=is_owner, is_participant=is_participant)
    assert got is expected


# ---------------------------------------------------------------- can_read_answer


@given(is_private=st.booleans(), can_view=st.booleans(), revealed=st.booleans())
def test_my_own_answer_is_always_readable(is_private: bool, can_view: bool, revealed: bool) -> None:
    got = rules().can_read_answer(
        is_mine=True, is_private=is_private, can_view=can_view, revealed=revealed
    )
    assert got is True


@pytest.mark.parametrize("is_private", [False, True], ids=["shared", "private"])
@pytest.mark.parametrize("can_view", [False, True], ids=["cannot-view", "can-view"])
@pytest.mark.parametrize("revealed", [False, True], ids=["before", "revealed"])
def test_someone_elses_answer_is_readable_only_when_viewable_revealed_and_shared(
    is_private: bool, can_view: bool, revealed: bool
) -> None:
    got = rules().can_read_answer(
        is_mine=False, is_private=is_private, can_view=can_view, revealed=revealed
    )
    assert got is (can_view and revealed and not is_private)


# 계약 표 (`can_read_answer`, 남의 답).
# 보는 사람은 `can_view_season`의 인자로, 시각은 `is_revealed`로.
VIEWERS = {
    "owner-without-answers": {"is_owner": True, "is_participant": False},
    "participant-with-only-private-answers": {"is_owner": False, "is_participant": True},
    "participant": {"is_owner": False, "is_participant": True},
    "stranger": {"is_owner": False, "is_participant": False},
}
TABLE_TIMES = ["before-1us", "at-reveal", "after-365d"]
# (보는 사람, 남의 답이 나만 보는 답인가) → 시각별 결과
READ_TABLE: dict[tuple[str, bool], list[bool]] = {
    ("owner-without-answers", False): [False, True, True],
    ("participant-with-only-private-answers", False): [False, True, True],
    ("participant", False): [False, True, True],
    ("stranger", False): [False, False, False],
    ("owner-without-answers", True): [False, False, False],
    ("participant-with-only-private-answers", True): [False, False, False],
    ("participant", True): [False, False, False],
    ("stranger", True): [False, False, False],
}
READ_CASES = [
    pytest.param(
        viewer,
        private,
        when,
        READ_TABLE[(viewer, private)][i],
        id=f"{viewer}-{'private' if private else 'shared'}-{when}",
    )
    for (viewer, private) in READ_TABLE
    for i, when in enumerate(TABLE_TIMES)
]


@pytest.mark.parametrize(("viewer", "private", "when", "expected"), READ_CASES)
def test_the_contract_table_of_reading_someone_elses_answer(
    viewer: str, private: bool, when: str, expected: bool
) -> None:
    r = rules()
    can_view = r.can_view_season(**VIEWERS[viewer])
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    got = r.can_read_answer(is_mine=False, is_private=private, can_view=can_view, revealed=revealed)
    assert got is expected


# ---------------------------------------------------------------- answer_list_scope


@pytest.mark.parametrize(
    ("can_view", "revealed", "expected"),
    [
        (False, False, "none"),
        (False, True, "none"),
        (True, False, "mine"),
        (True, True, "mine_and_shared"),
    ],
    ids=["cannot-view-before", "cannot-view-revealed", "can-view-before", "can-view-revealed"],
)
def test_answer_list_scope_table(can_view: bool, revealed: bool, expected: str) -> None:
    assert rules().answer_list_scope(can_view=can_view, revealed=revealed) == expected


@pytest.mark.parametrize("viewer", list(VIEWERS), ids=list(VIEWERS))
@pytest.mark.parametrize("when", TABLE_TIMES, ids=TABLE_TIMES)
def test_answer_list_scope_for_each_viewer_and_time(viewer: str, when: str) -> None:
    r = rules()
    can_view = r.can_view_season(**VIEWERS[viewer])
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    got = r.answer_list_scope(can_view=can_view, revealed=revealed)
    if viewer == "stranger":
        assert got == "none"
    elif when == "before-1us":
        assert got == "mine"
    else:
        assert got == "mine_and_shared"


def in_scope(scope: str, *, is_mine: bool, is_private: bool) -> bool:
    """계약 문장대로 범위에 드는가.

    none = 빈 목록, mine = 보는 계정의 답만, mine_and_shared = 내 답 모두 + 남의 남긴 답.
    """
    if scope == "none":
        return False
    if scope == "mine":
        return is_mine
    assert scope == "mine_and_shared", scope
    return is_mine or not is_private


@given(
    is_mine=st.booleans(),
    is_private=st.booleans(),
    can_view=st.booleans(),
    revealed=st.booleans(),
)
def test_an_answer_is_in_the_list_scope_exactly_when_it_can_be_read(
    is_mine: bool, is_private: bool, can_view: bool, revealed: bool
) -> None:
    # 계약: `"none"`일 때 보는 계정의 답은 없다(답이 있으면 참여자라 `can_view`가 `true`).
    assume(can_view or not is_mine)
    r = rules()
    scope = r.answer_list_scope(can_view=can_view, revealed=revealed)
    readable = r.can_read_answer(
        is_mine=is_mine, is_private=is_private, can_view=can_view, revealed=revealed
    )
    assert in_scope(scope, is_mine=is_mine, is_private=is_private) is readable


@given(
    is_owner=st.booleans(),
    has_answers=st.booleans(),
    is_mine=st.booleans(),
    is_private=st.booleans(),
    delta_us=st.one_of(st.integers(-(10**12), 10**12), st.sampled_from([-1, 0, 1])),
)
def test_scope_and_read_agree_for_any_viewer_and_time(
    is_owner: bool, has_answers: bool, is_mine: bool, is_private: bool, delta_us: int
) -> None:
    # 보는 계정의 답이 있으면 참여자다.
    assume(has_answers or not is_mine)
    r = rules()
    can_view = r.can_view_season(is_owner=is_owner, is_participant=has_answers)
    revealed = r.is_revealed(reveal_at=REVEAL, now=REVEAL + delta_us * ONE_US)
    scope = r.answer_list_scope(can_view=can_view, revealed=revealed)
    readable = r.can_read_answer(
        is_mine=is_mine, is_private=is_private, can_view=can_view, revealed=revealed
    )
    assert in_scope(scope, is_mine=is_mine, is_private=is_private) is readable
    if not is_mine and delta_us < 0:
        assert readable is False  # 공개 전에는 남의 답을 내려주지 않는다


# ---------------------------------------------------------------- write_problem


WRITE_TABLE = [
    # (질문, 보는 사람, 공개됨) → 결과. 계약 표 (`write_problem`).
    pytest.param(BEFORE, True, False, None, id="before-question-viewer-before"),
    pytest.param(BEFORE, True, True, None, id="before-question-viewer-revealed"),
    pytest.param(BEFORE, False, False, None, id="before-question-stranger-before"),
    pytest.param(BEFORE, False, True, None, id="before-question-stranger-revealed"),
    pytest.param(AFTER, True, False, "question_not_open", id="after-question-viewer-before"),
    pytest.param(AFTER, True, True, None, id="after-question-viewer-revealed"),
    pytest.param(AFTER, False, False, "question_not_open", id="after-question-stranger-before"),
    pytest.param(AFTER, False, True, "not_participant", id="after-question-stranger-revealed"),
]


@pytest.mark.parametrize(("phase", "can_view", "revealed", "expected"), WRITE_TABLE)
def test_write_problem_table(
    phase: str, can_view: bool, revealed: bool, expected: str | None
) -> None:
    got = rules().write_problem(answer_phase=phase, revealed=revealed, can_view=can_view)
    assert got == expected
    assert got is None or type(got) is str


@pytest.mark.parametrize("phase", [BEFORE, AFTER], ids=["before-question", "after-question"])
@pytest.mark.parametrize("viewer", list(VIEWERS), ids=list(VIEWERS))
@pytest.mark.parametrize("when", TABLE_TIMES, ids=TABLE_TIMES)
def test_write_problem_for_each_viewer_time_and_question(
    phase: str, viewer: str, when: str
) -> None:
    r = rules()
    can_view = r.can_view_season(**VIEWERS[viewer])
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    got = r.write_problem(answer_phase=phase, revealed=revealed, can_view=can_view)
    if phase == BEFORE:
        expected = None  # 공개 전 질문은 언제나 받는다(공개 후에도)
    elif when == "before-1us":
        expected = "question_not_open"
    elif viewer == "stranger":
        expected = "not_participant"
    else:
        expected = None
    assert got == expected


# ---------------------------------------------------------------- reveal_seen_problem


@pytest.mark.parametrize(
    ("revealed", "can_view", "expected"),
    [
        (False, True, "not_revealed"),
        (False, False, "not_revealed"),
        (True, False, "not_participant"),
        (True, True, None),
    ],
    ids=["viewer-before", "stranger-before", "stranger-revealed", "viewer-revealed"],
)
def test_reveal_seen_problem_table(revealed: bool, can_view: bool, expected: str | None) -> None:
    assert rules().reveal_seen_problem(revealed=revealed, can_view=can_view) == expected


@pytest.mark.parametrize("viewer", list(VIEWERS), ids=list(VIEWERS))
@pytest.mark.parametrize("when", TABLE_TIMES, ids=TABLE_TIMES)
def test_reveal_seen_problem_for_each_viewer_and_time(viewer: str, when: str) -> None:
    r = rules()
    can_view = r.can_view_season(**VIEWERS[viewer])
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    got = r.reveal_seen_problem(revealed=revealed, can_view=can_view)
    if when == "before-1us":
        assert got == "not_revealed"
    elif viewer == "stranger":
        assert got == "not_participant"
    else:
        assert got is None


# ---------------------------------------------------------------- 예외 없음


@given(a=st.booleans(), b=st.booleans(), c=st.booleans(), d=st.booleans())
def test_boolean_rules_never_raise_and_return_the_contract_types(
    a: bool, b: bool, c: bool, d: bool
) -> None:
    r = rules()
    assert type(r.can_view_season(is_owner=a, is_participant=b)) is bool
    assert type(r.can_read_answer(is_mine=a, is_private=b, can_view=c, revealed=d)) is bool
    assert r.answer_list_scope(can_view=a, revealed=b) in {"none", "mine", "mine_and_shared"}
    for phase in (BEFORE, AFTER):
        assert r.write_problem(answer_phase=phase, revealed=a, can_view=b) in {
            None,
            "question_not_open",
            "not_participant",
        }
    assert r.reveal_seen_problem(revealed=a, can_view=b) in {
        None,
        "not_revealed",
        "not_participant",
    }
