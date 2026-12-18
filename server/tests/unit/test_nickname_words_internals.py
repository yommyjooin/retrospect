"""막는 이름 목록과 닉네임 제안 구현 세부(#76 2b).

`app.features.accounts.service`의 목록 파일 읽기·검사(`_load_words`), 막는 이름 판정
(`_is_blocked`), 제안 후보 만들기(`_suggestion_candidates`), 30일 상수 대조.
계약 동작(HTTP, 순서, 겹침)은 인수 테스트가 지킨다.
"""

from __future__ import annotations

import random
import tomllib
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from app.core.nickname import nickname_key_of
from app.features.accounts import service as nicknames

WORDS = Path(nicknames.__file__).resolve().parents[2] / "nickname_words.toml"


def _data() -> dict[str, Any]:
    with WORDS.open("rb") as f:
        return dict(tomllib.load(f))


def _write(tmp_path: Path, data: dict[str, Any]) -> Path:
    import json

    lines = []
    for name, value in data.items():
        lines.append(f"{name} = {json.dumps(value, ensure_ascii=False)}")
    path = tmp_path / "words.toml"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def test_the_shipped_file_loads_and_matches_the_cached_words() -> None:
    words = nicknames._load_words(WORDS)
    assert words == nicknames._words()
    assert nicknames.suggestion_words() == (words.modifiers, words.nouns)
    assert len(words.modifiers) == 155


@pytest.mark.parametrize(
    "change",
    ["extra", "empty-key", "required-exact", "not-list"],
)
def test_a_broken_file_raises_without_naming_any_word(tmp_path: Path, change: str) -> None:
    data = _data()
    if change == "extra":
        data["more"] = ["x"]
    elif change == "empty-key":
        data["nouns"] = [*data["nouns"], "  "]
    elif change == "required-exact":
        data["impersonation_exact"] = [w for w in data["impersonation_exact"] if w != "나"]
    else:
        data["profanity"] = {"a": "b"}
    with pytest.raises(RuntimeError) as info:
        nicknames._load_words(_write(tmp_path, data))
    message = str(info.value)
    for word in ("나", "시발", "관리자"):
        assert word not in message


def test_a_missing_or_unparsable_file_raises_runtime_error(tmp_path: Path) -> None:
    with pytest.raises(RuntimeError):
        nicknames._load_words(tmp_path / "none.toml")
    bad = tmp_path / "bad.toml"
    bad.write_text("nouns = [\n", encoding="utf-8")
    with pytest.raises(RuntimeError):
        nicknames._load_words(bad)


@pytest.mark.parametrize(
    ("key", "blocked"),
    [
        ("나", True),
        ("나무", False),
        ("진짜운영자", True),
        ("시발점", False),
        ("시발점시발", True),
        ("시발시발점", True),
        ("시발점시발점", False),
        ("시발역점", False),
        ("admin", True),
        ("badminton", False),
        ("administrator", True),
    ],
)
def test_is_blocked_follows_the_three_rules(key: str, blocked: bool) -> None:
    assert nicknames._is_blocked(key, nicknames._words()) is blocked


def test_overlapping_profanity_spans_must_each_be_covered() -> None:
    words = nicknames._Words(
        exact=frozenset(),
        contains=(),
        profanity=("aa",),
        allow=("aab",),
        modifiers=(),
        nouns=(),
    )
    assert not nicknames._is_blocked("aab", words)
    assert nicknames._is_blocked("aaab", words)  # 0-2 자리는 덮이지 않는다
    assert not nicknames._is_blocked("aabaab", words)


def test_blocked_is_the_last_problem() -> None:
    assert nicknames._nickname_problem("관리자") == "blocked"
    assert nicknames._nickname_problem("가" * 21) == "format"
    assert nicknames.parse_nickname(" 운 영 자 ") is None


def test_the_hold_period_is_exactly_30_days() -> None:
    assert timedelta(seconds=30 * 86400) == nicknames._HOLD_DAYS


class _FixedRandom(random.Random):
    def __init__(self) -> None:
        super().__init__(76)


def test_candidates_put_every_modifier_plus_name_first_then_noun_pairs() -> None:
    modifiers, nouns = nicknames.suggestion_words()
    rng: Any = _FixedRandom()
    out = nicknames._suggestion_candidates("Qz 별", rng)
    values = list(out.values())
    mb = [v for v in values if v.endswith(" Qz별")]
    assert len(mb) == len(modifiers)
    assert values[: len(mb)] == mb
    rest = values[len(mb) :]
    assert 0 < len(rest) <= nicknames._NOUN_PAIRS
    pairs = {f"{m} {n}" for m in modifiers for n in nouns}
    assert set(rest) <= pairs
    for key, value in out.items():
        assert nicknames.parse_nickname(value) == value
        assert nickname_key_of(value) == key
    assert nickname_key_of("Qz 별") not in out


def test_candidates_skip_modifier_plus_name_that_is_too_long_or_blocked() -> None:
    rng: Any = _FixedRandom()
    out = nicknames._suggestion_candidates("가" * 20, rng)
    modifiers, nouns = nicknames.suggestion_words()
    assert set(out.values()) <= {f"{m} {n}" for m in modifiers for n in nouns}
    out = nicknames._suggestion_candidates("영자", rng)
    assert not any(nicknames._is_blocked(k, nicknames._words()) for k in out)


def test_every_modifier_noun_pair_is_a_valid_unblocked_name() -> None:
    modifiers, nouns = nicknames.suggestion_words()
    for m in modifiers:
        for n in nouns:
            pair = f"{m} {n}"
            assert nicknames.parse_nickname(pair) == pair, pair


@pytest.mark.parametrize(
    ("raw", "problem"),
    [
        ("안녕", False),
        ("  안녕  ", False),
        ("나", False),  # 사칭 낱말은 말풍선에서 쓰지 않는다
        ("관리자님 고마워요", False),
        ("Retrospect 좋아요", False),
        ("시발", True),
        ("시 발", True),  # 띄어쓰기는 비교 키에서 빠진다
        ("시발점", False),
        ("rape", True),
        ("grape", False),
        ("", True),
        ("   ", True),
        ("a" * 20, False),
        ("a" * 21, True),
        ("안녕\n하세요", True),
        ("\ud800", True),  # 짝 없는 서로게이트
    ],
)
def test_bubble_problem_is_the_nickname_format_and_profanity_rules_only(
    raw: str, problem: bool
) -> None:
    assert nicknames.bubble_problem(raw) is problem


def test_bubble_problem_and_nickname_blocking_share_one_profanity_function() -> None:
    words = nicknames._words()
    for word in words.profanity:
        assert nicknames._profanity_hit(word, words)
        assert nicknames._is_blocked(word, words)
        assert nicknames.bubble_problem(word)
