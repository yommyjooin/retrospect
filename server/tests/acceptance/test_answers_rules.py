"""계약: `docs/architecture/contracts/answers.md`
"판정 규칙 (`app.features.answers.rules`)"(#76 3덩어리, #176).

DB 없이 순수 함수 9개를 확인한다. 이 파일은 DB 픽스처(`db`, `auth_db`, `engine`, `aapi` 등)를 쓰지
않는다. 인수 테스트 conftest는 DB 픽스처를 자동으로 붙이지 않으므로(autouse 없음) 그대로 돈다.

- 인자는 키워드 인자, 이미 읽은 값과 `now`뿐. 예외를 올리지 않는다.
- `is_revealed`: `now >= reveal_at`.
- `is_participant`(#176): 공개 전이면 `has_answer`, 공개면 `has_visible_answer`.
- `can_view_season`: `is_owner or is_participant`.
- `can_read_answer`: `is_mine`이면 `true`, 아니면 `can_view and revealed and not is_private`.
- `answer_list_scope`(#176에서 `"none"` 없앰): 공개면서 볼 수 있으면 `"mine_and_shared"`, 그 밖은
  `"mine"`. 반환 Literal은 두 값뿐. 범위에 드는 것 = `can_read_answer`.
- `write_problem`: 공개 뒤 질문이고 공개 전 → `"question_not_open"`,
  공개 뒤 질문이고 볼 수 없음 → `"not_participant"`(앞 것이 먼저), 그 밖 `None`.
  공개 전 질문은 언제나 `None`.
- `reveal_seen_problem`: 공개 전 → `"not_revealed"`, 볼 수 없음 → `"not_participant"`
  (앞 것이 먼저).
- `private_change_problem`(#176): 혼자 시즌이고 `requested_is_private != current_is_private`이면
  `"solo_season"`, 그 밖 `None`.
- `hide_problem`(#176, 12-10 대표 결정 9): 공개 · 혼자 시즌 아님 · 지운 시즌 아님 · 보이는 답 ·
  다른 보이는 답 0개가 모두 맞으면 `"last_visible_answer"`, 그 밖 `None`. 시즌 주인인지는 묻지
  않는다(인자에 `is_owner`가 없다). 링크 시즌 주인도 규칙에 든다.
"""

from __future__ import annotations

import importlib
import inspect
import typing
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from hypothesis import given
from hypothesis import strategies as st

ONE_US = timedelta(microseconds=1)
BEFORE = "before_reveal"
AFTER = "after_reveal"
REVEAL = datetime(2026, 12, 25, 0, 0, tzinfo=timezone(timedelta(hours=9)))

FUNCTIONS: dict[str, list[str]] = {
    "is_revealed": ["reveal_at", "now"],
    "is_participant": ["has_answer", "has_visible_answer", "revealed"],
    "can_view_season": ["is_owner", "is_participant"],
    "can_read_answer": ["is_mine", "is_private", "can_view", "revealed"],
    "answer_list_scope": ["can_view", "revealed"],
    "write_problem": ["answer_phase", "revealed", "can_view"],
    "reveal_seen_problem": ["revealed", "can_view"],
    "private_change_problem": ["is_solo_season", "current_is_private", "requested_is_private"],
    "hide_problem": [
        "revealed",
        "is_solo_season",
        "is_deleted_season",
        "answer_is_visible",
        "other_visible_count",
    ],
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


# 계약 표 (`can_read_answer`, 남의 답, #176).
# 보는 사람은 (시즌 주인인가, 그 시즌에 답이 있나, 보이는 답이 있나)로 정하고, 참여자는
# `is_participant`(시각에 따라 다르다), 볼 수 있는 계정은 `can_view_season`으로 구한다.
VIEWERS: dict[str, dict[str, bool]] = {
    "owner-without-answers": {"is_owner": True, "has_answer": False, "has_visible": False},
    "participant": {"is_owner": False, "has_answer": True, "has_visible": True},
    # 공개 전에 모든 답을 나만 보기로 바꾼 계정(Q0-169f).
    "all-answers-private": {"is_owner": False, "has_answer": True, "has_visible": False},
    "stranger": {"is_owner": False, "has_answer": False, "has_visible": False},
}
TABLE_TIMES = ["before-1us", "at-reveal", "after-365d"]
# (보는 사람, 남의 답이 나만 보는 답인가) → 시각별 결과
READ_TABLE: dict[tuple[str, bool], list[bool]] = {
    ("owner-without-answers", False): [False, True, True],
    ("participant", False): [False, True, True],
    ("all-answers-private", False): [False, False, False],
    ("stranger", False): [False, False, False],
    ("owner-without-answers", True): [False, False, False],
    ("participant", True): [False, False, False],
    ("all-answers-private", True): [False, False, False],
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


def view_at(viewer: str, when: str) -> tuple[bool, bool]:
    """(can_view, revealed): 계약 함수만으로 구한다."""
    r = rules()
    v = VIEWERS[viewer]
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    participant = r.is_participant(
        has_answer=v["has_answer"], has_visible_answer=v["has_visible"], revealed=revealed
    )
    can_view = r.can_view_season(is_owner=v["is_owner"], is_participant=participant)
    return can_view, revealed


@pytest.mark.parametrize(("viewer", "private", "when", "expected"), READ_CASES)
def test_the_contract_table_of_reading_someone_elses_answer(
    viewer: str, private: bool, when: str, expected: bool
) -> None:
    can_view, revealed = view_at(viewer, when)
    got = rules().can_read_answer(
        is_mine=False, is_private=private, can_view=can_view, revealed=revealed
    )
    assert got is expected


# ---------------------------------------------------------------- is_participant (#176)

# (has_answer, has_visible_answer, revealed) → 결과. `has_visible_answer`면 `has_answer`(부르는 쪽).
PARTICIPANT_TABLE = [
    pytest.param(False, False, False, False, id="no-answer-before"),
    pytest.param(False, False, True, False, id="no-answer-revealed"),
    pytest.param(True, False, False, True, id="only-private-before"),
    pytest.param(True, False, True, False, id="only-private-revealed"),
    pytest.param(True, True, False, True, id="visible-before"),
    pytest.param(True, True, True, True, id="visible-revealed"),
]


@pytest.mark.parametrize(("has_answer", "has_visible", "revealed", "expected"), PARTICIPANT_TABLE)
def test_is_participant_table(
    has_answer: bool, has_visible: bool, revealed: bool, expected: bool
) -> None:
    got = rules().is_participant(
        has_answer=has_answer, has_visible_answer=has_visible, revealed=revealed
    )
    assert got is expected


@pytest.mark.parametrize("when", list(TIMES), ids=list(TIMES))
def test_an_account_with_only_private_answers_is_a_participant_until_reveal_only(when: str) -> None:
    r = rules()
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    got = r.is_participant(has_answer=True, has_visible_answer=False, revealed=revealed)
    assert got is (not REVEALED_AT[when])


@given(has_answer=st.booleans(), has_visible=st.booleans(), revealed=st.booleans())
def test_is_participant_is_has_answer_before_reveal_and_has_visible_answer_after(
    has_answer: bool, has_visible: bool, revealed: bool
) -> None:
    has_answer = has_answer or has_visible  # 부르는 쪽이 지키는 관계
    got = rules().is_participant(
        has_answer=has_answer, has_visible_answer=has_visible, revealed=revealed
    )
    assert got is (has_visible if revealed else has_answer)


# ---------------------------------------------------------------- answer_list_scope


@pytest.mark.parametrize(
    ("can_view", "revealed", "expected"),
    [
        (False, False, "mine"),
        (False, True, "mine"),
        (True, False, "mine"),
        (True, True, "mine_and_shared"),
    ],
    ids=["cannot-view-before", "cannot-view-revealed", "can-view-before", "can-view-revealed"],
)
def test_answer_list_scope_table(can_view: bool, revealed: bool, expected: str) -> None:
    assert rules().answer_list_scope(can_view=can_view, revealed=revealed) == expected


def test_answer_list_scope_return_annotation_has_only_mine_and_mine_and_shared() -> None:
    hints = typing.get_type_hints(rules().answer_list_scope)
    ret = hints["return"]
    assert typing.get_origin(ret) is typing.Literal, ret
    assert set(typing.get_args(ret)) == {"mine", "mine_and_shared"}


@pytest.mark.parametrize("viewer", list(VIEWERS), ids=list(VIEWERS))
@pytest.mark.parametrize("when", TABLE_TIMES, ids=TABLE_TIMES)
def test_answer_list_scope_for_each_viewer_and_time(viewer: str, when: str) -> None:
    can_view, revealed = view_at(viewer, when)
    got = rules().answer_list_scope(can_view=can_view, revealed=revealed)
    if when != "before-1us" and viewer in ("owner-without-answers", "participant"):
        assert got == "mine_and_shared"
    else:
        # 공개 전 누구든, 공개 후 볼 수 있는 계정이 아닌 사람(모두 나만 보기·낯선 사람): 내 답만.
        assert got == "mine"


def in_scope(scope: str, *, is_mine: bool, is_private: bool) -> bool:
    """계약 문장대로 범위에 드는가.

    mine = 보는 계정의 답만(나만 보는 답 포함), mine_and_shared = 내 답 모두 + 남의 남긴 답.
    """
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
    # #176: `"none"`이 없어져 가정 없이 모든 조합에서 같다(볼 수 없는 계정도 내 답은 받는다).
    r = rules()
    scope = r.answer_list_scope(can_view=can_view, revealed=revealed)
    readable = r.can_read_answer(
        is_mine=is_mine, is_private=is_private, can_view=can_view, revealed=revealed
    )
    assert in_scope(scope, is_mine=is_mine, is_private=is_private) is readable


@given(
    is_owner=st.booleans(),
    has_answer=st.booleans(),
    has_visible=st.booleans(),
    is_mine=st.booleans(),
    is_private=st.booleans(),
    delta_us=st.one_of(st.integers(-(10**12), 10**12), st.sampled_from([-1, 0, 1])),
)
def test_scope_and_read_agree_for_any_viewer_and_time(
    is_owner: bool,
    has_answer: bool,
    has_visible: bool,
    is_mine: bool,
    is_private: bool,
    delta_us: int,
) -> None:
    has_answer = has_answer or has_visible or is_mine  # 내 답이 있으면 답이 있다
    if is_mine and not is_private:
        has_visible = True  # 내 보이는 답이면 보이는 답이 있다
    r = rules()
    revealed = r.is_revealed(reveal_at=REVEAL, now=REVEAL + delta_us * ONE_US)
    participant = r.is_participant(
        has_answer=has_answer, has_visible_answer=has_visible, revealed=revealed
    )
    can_view = r.can_view_season(is_owner=is_owner, is_participant=participant)
    scope = r.answer_list_scope(can_view=can_view, revealed=revealed)
    readable = r.can_read_answer(
        is_mine=is_mine, is_private=is_private, can_view=can_view, revealed=revealed
    )
    assert in_scope(scope, is_mine=is_mine, is_private=is_private) is readable
    if is_mine:
        assert readable is True  # 내 답은 늘 받는다(공개 후 볼 수 없는 계정이어도)
    if not is_mine and delta_us < 0:
        assert readable is False  # 공개 전에는 남의 답을 내려주지 않는다
    if not is_mine and not is_owner and revealed and not has_visible:
        assert readable is False  # 보이는 답이 없는 계정은 공개 후 남의 답을 읽지 않는다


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
    can_view, revealed = view_at(viewer, when)
    got = rules().write_problem(answer_phase=phase, revealed=revealed, can_view=can_view)
    if phase == BEFORE:
        expected = None  # 공개 전 질문은 언제나 받는다(공개 후에도)
    elif when == "before-1us":
        expected = "question_not_open"
    elif viewer in ("stranger", "all-answers-private"):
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
    can_view, revealed = view_at(viewer, when)
    got = rules().reveal_seen_problem(revealed=revealed, can_view=can_view)
    if when == "before-1us":
        assert got == "not_revealed"
    elif viewer in ("stranger", "all-answers-private"):
        assert got == "not_participant"
    else:
        assert got is None


# ---------------------------------------------------------------- private_change_problem (#176)


@pytest.mark.parametrize("current", [False, True], ids=["now-shared", "now-private"])
@pytest.mark.parametrize("requested", [False, True], ids=["ask-shared", "ask-private"])
@pytest.mark.parametrize("solo", [False, True], ids=["link-season", "solo-season"])
def test_private_change_problem_refuses_only_a_change_in_a_solo_season(
    solo: bool, current: bool, requested: bool
) -> None:
    got = rules().private_change_problem(
        is_solo_season=solo, current_is_private=current, requested_is_private=requested
    )
    assert got == ("solo_season" if solo and current != requested else None)


# ---------------------------------------------------------------- hide_problem (#176)

# 계약 표 (`hide_problem`, 공개 후·지운 시즌 아님·보이는 답. 12-10 대표 결정 9).
# 쓴 계정이 시즌 주인인지는 인자가 아니다: 표의 행은 `is_solo_season` 값으로만 갈린다.
# (행 이름, is_solo_season)
HIDE_ROWS = [
    ("link-season-owner", False),
    ("link-season-not-owner", False),
    ("ownerless-season-anyone", False),
    ("solo-season-anyone-incl-owner", True),
]
HIDE_TABLE = [
    pytest.param(
        solo,
        others,
        None if solo or others > 0 else "last_visible_answer",
        id=f"{row}-{others}-other-visible",
    )
    for row, solo in HIDE_ROWS
    for others in (0, 1, 2)
]


@pytest.mark.parametrize(("is_solo", "others", "expected"), HIDE_TABLE)
def test_hide_problem_table_after_reveal(is_solo: bool, others: int, expected: str | None) -> None:
    got = rules().hide_problem(
        revealed=True,
        is_solo_season=is_solo,
        is_deleted_season=False,
        answer_is_visible=True,
        other_visible_count=others,
    )
    assert got == expected


def test_hide_problem_does_not_ask_whether_the_author_is_the_season_owner() -> None:
    # 12-10 대표 결정 9: `is_owner` 인자가 없어졌다. 옛 인자로 부르면 TypeError.
    r = rules()
    assert "is_owner" not in inspect.signature(r.hide_problem).parameters
    with pytest.raises(TypeError):
        r.hide_problem(
            revealed=True,
            is_owner=True,
            is_deleted_season=False,
            answer_is_visible=True,
            other_visible_count=0,
        )


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"revealed": False}, id="before-reveal"),
        pytest.param({"is_deleted_season": True}, id="deleted-season"),
        pytest.param({"answer_is_visible": False}, id="already-private"),
        pytest.param({"is_solo_season": True}, id="solo-season"),
        pytest.param({"other_visible_count": 1}, id="one-other-visible"),
    ],
)
def test_hide_problem_is_none_when_any_one_condition_is_missing(overrides: dict[str, Any]) -> None:
    kw: dict[str, Any] = {
        "revealed": True,
        "is_solo_season": False,
        "is_deleted_season": False,
        "answer_is_visible": True,
        "other_visible_count": 0,
    }
    assert rules().hide_problem(**kw) == "last_visible_answer"  # 대조군: 다섯이 모두 맞음
    kw.update(overrides)
    assert rules().hide_problem(**kw) is None


@pytest.mark.parametrize(
    ("revealed", "deleted", "visible"),
    [
        pytest.param(False, False, True, id="before-reveal"),
        pytest.param(True, True, True, id="deleted-season"),
        pytest.param(True, False, False, id="already-private"),
    ],
)
@pytest.mark.parametrize("is_solo", [False, True], ids=["link", "solo"])
def test_hide_problem_is_none_for_anyone_before_reveal_in_a_deleted_season_or_when_private(
    revealed: bool, deleted: bool, visible: bool, is_solo: bool
) -> None:
    for others in (0, 1):
        assert (
            rules().hide_problem(
                revealed=revealed,
                is_solo_season=is_solo,
                is_deleted_season=deleted,
                answer_is_visible=visible,
                other_visible_count=others,
            )
            is None
        )


@pytest.mark.parametrize("when", list(TIMES), ids=list(TIMES))
def test_hide_problem_starts_exactly_at_reveal(when: str) -> None:
    r = rules()
    revealed = r.is_revealed(reveal_at=REVEAL, now=TIMES[when])
    got = r.hide_problem(
        revealed=revealed,
        is_solo_season=False,
        is_deleted_season=False,
        answer_is_visible=True,
        other_visible_count=0,
    )
    assert got == ("last_visible_answer" if REVEALED_AT[when] else None)
    # 혼자 시즌은 공개 전후 모두 None.
    assert (
        r.hide_problem(
            revealed=revealed,
            is_solo_season=True,
            is_deleted_season=False,
            answer_is_visible=True,
            other_visible_count=0,
        )
        is None
    )


@given(
    revealed=st.booleans(),
    is_solo=st.booleans(),
    deleted=st.booleans(),
    visible=st.booleans(),
    others=st.one_of(st.integers(0, 1000), st.sampled_from([0, 1, 2])),
)
def test_hide_problem_is_last_visible_answer_exactly_when_all_five_hold(
    revealed: bool, is_solo: bool, deleted: bool, visible: bool, others: int
) -> None:
    got = rules().hide_problem(
        revealed=revealed,
        is_solo_season=is_solo,
        is_deleted_season=deleted,
        answer_is_visible=visible,
        other_visible_count=others,
    )
    blocked = revealed and not is_solo and not deleted and visible and others == 0
    assert got == ("last_visible_answer" if blocked else None)


@given(
    visible=st.booleans(),
    others=st.integers(0, 50),
    delta_us=st.one_of(st.integers(-(10**12), 10**12), st.sampled_from([-1, 0, 1])),
)
def test_a_hide_that_is_allowed_after_reveal_never_ends_participation_outside_a_solo_season(
    visible: bool, others: int, delta_us: int
) -> None:
    # 성질: 공개 후 혼자 시즌도 지운 시즌도 아니면, 누구든(시즌 주인 포함) 허용된 나만 보기·지우기로
    # 참여자에서 빠지지 않는다(보이는 답이 늘 하나 남는다).
    r = rules()
    revealed = r.is_revealed(reveal_at=REVEAL, now=REVEAL + delta_us * ONE_US)
    before_visible = others + (1 if visible else 0)
    problem = r.hide_problem(
        revealed=revealed,
        is_solo_season=False,
        is_deleted_season=False,
        answer_is_visible=visible,
        other_visible_count=others,
    )
    if problem is not None:
        return
    after_visible = others  # 그 답은 보이지 않게 된다(나만 보기) 또는 없어진다(지우기)
    was = r.is_participant(
        has_answer=True, has_visible_answer=before_visible > 0, revealed=revealed
    )
    now = r.is_participant(
        has_answer=after_visible > 0 or not visible,
        has_visible_answer=after_visible > 0,
        revealed=revealed,
    )
    if revealed and was:
        assert now is True


# ---------------------------------------------------------------- 예외 없음


@given(a=st.booleans(), b=st.booleans(), c=st.booleans(), d=st.booleans(), n=st.integers(0, 10**6))
def test_boolean_rules_never_raise_and_return_the_contract_types(
    a: bool, b: bool, c: bool, d: bool, n: int
) -> None:
    r = rules()
    assert type(r.can_view_season(is_owner=a, is_participant=b)) is bool
    assert type(r.can_read_answer(is_mine=a, is_private=b, can_view=c, revealed=d)) is bool
    assert type(r.is_participant(has_answer=a or b, has_visible_answer=b, revealed=c)) is bool
    assert r.answer_list_scope(can_view=a, revealed=b) in {"mine", "mine_and_shared"}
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
    assert r.private_change_problem(
        is_solo_season=a, current_is_private=b, requested_is_private=c
    ) in {None, "solo_season"}
    assert r.hide_problem(
        revealed=a,
        is_solo_season=b,
        is_deleted_season=c,
        answer_is_visible=d,
        other_visible_count=n,
    ) in {None, "last_visible_answer"}
