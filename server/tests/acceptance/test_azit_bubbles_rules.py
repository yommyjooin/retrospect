"""계약: `docs/architecture/contracts/azits.md` "말풍선 글 규칙"(#552), "경계 (#552)".

- 글 규칙을 따로 쓰지 않고 닉네임 규칙을 그대로 쓴다: 글자 규칙(= `nickname_lookup_key(raw)`가
  `None`이 아님) + "막는 이름" 3번(욕설, 같은 방법). 사칭 낱말(1·2번)은 쓰지 않는다.
- 닉네임으로 `400 invalid_nickname`이 되는 욕설 글은 말풍선에서도 `400 invalid_bubble`이다
  (목록 파일의 `profanity` 낱말 모두에 대해 성질로 확인).
- 같은 낱말 목록·같은 욕설 함수를 쓴다(거르기 두 벌 없음): 목록 파일의 모든 낱말에서 두 엔드포인트의
  판정이 욕설 쪽으로 같다.

기대값은 목록 파일의 낱말에 계약 규칙을 적용해 계산한다(`support_bubbles.bubble_result`).
"""

from __future__ import annotations

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_answers import (
    Person,
    assert_error,
    nickname_key_of,
    nickname_result,
    temp_nickname,
)
from tests.acceptance.support_azits import fullwidth
from tests.acceptance.support_bubbles import (
    BUBBLE_CAP,
    assert_invalid_bubble,
    bubble_result,
    my_bubbles,
    profanity_hit,
    put_bubbles,
    put_bubbles_ok,
)
from tests.acceptance.support_nickname import is_blocked, load_words
from tests.acceptance.support_web import WebApi

PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    max_examples=150,
)
KEPT = ["그대로"]


@pytest.fixture
def owner(web: WebApi) -> Person:
    p = web.person(temp_nickname())
    assert put_bubbles_ok(web, p, KEPT) == KEPT
    return p


def variants(word: str) -> list[str]:
    """낱말 그대로, 앞뒤에 다른 글자, 전각(ASCII 낱말), 대문자. 중복 없이."""
    out: list[str] = []
    for v in (word, f"별{word}별", f"오늘 {word}", fullwidth(word), word.upper()):
        if v not in out:
            out.append(v)
    return out


# ---------------------------------------------------------------- 목록 파일 전체


def test_every_profanity_word_rejected_as_a_nickname_is_rejected_as_a_bubble(
    web: WebApi, owner: Person
) -> None:
    words = load_words()
    nick = web.person(temp_nickname())
    checked = 0
    for word in words.lists["profanity"]:
        for text in variants(word):
            cleaned = nickname_result(text)
            if cleaned is None or not profanity_hit(nickname_key_of(cleaned), words):
                continue
            as_nickname = web.put_nickname(nick.token, {"nickname": text})
            assert_error(as_nickname, 400, "invalid_nickname")
            r = put_bubbles(web, owner.token, {"bubbles": [text]})
            assert r.status_code == 400 and r.json() == {"error": "invalid_bubble"}, (
                f"닉네임에서 막히는 욕설 글이 말풍선에서 통과했다: {text!r} -> {r.status_code}"
            )
            checked += 1
    assert checked >= len(words.lists["profanity"]), checked
    assert my_bubbles(web, owner) == KEPT


def test_every_profanity_word_is_rejected_even_next_to_a_valid_bubble(
    web: WebApi, owner: Person
) -> None:
    words = load_words()
    for word in words.lists["profanity"]:
        if bubble_result(word, words) is not None:
            continue
        items = ["좋은 하루", word][:BUBBLE_CAP]
        assert_invalid_bubble(put_bubbles(web, owner.token, {"bubbles": items}))
    assert my_bubbles(web, owner) == KEPT


def test_every_profanity_allow_word_that_the_rule_passes_is_accepted(
    web: WebApi, owner: Person
) -> None:
    words = load_words()
    passed = 0
    for word in words.lists["profanity_allow"]:
        for text in (word, f"별{word}별"):
            expected = bubble_result(text, words)
            if expected is None:
                continue
            assert put_bubbles_ok(web, owner, [text]) == [expected], text
            passed += 1
    assert passed > 0


def test_every_impersonation_word_is_accepted_as_a_bubble(web: WebApi, owner: Person) -> None:
    # 사칭 낱말은 말풍선에 쓰지 않는다(PM 판단 12-18, ❓Q11-552d B).
    words = load_words()
    seen = 0
    for name in ("impersonation_exact", "impersonation_contains"):
        for word in words.lists[name]:
            for text in (word, f"{word}님 고마워요"):
                expected = bubble_result(text, words)
                if expected is None:
                    continue
                if text == word:
                    assert is_blocked(text, words), text  # 닉네임이었다면 막혔다
                    seen += 1
                assert put_bubbles_ok(web, owner, [text]) == [expected], text
    assert seen >= len(words.lists["impersonation_exact"])


def test_the_bubble_rule_examples_from_the_contract(web: WebApi, owner: Person) -> None:
    words = load_words()
    for text in ("시발", "rape"):
        assert bubble_result(text, words) is None
        assert_invalid_bubble(put_bubbles(web, owner.token, {"bubbles": [text]}))
    for text in ("시발점", "grape", "나", "관리자님 고마워요", "Retrospect 좋아요"):
        assert put_bubbles_ok(web, owner, [text]) == [text]


# ---------------------------------------------------------------- 성질

_WORDS = load_words()
FRAGMENTS = st.sampled_from(
    sorted(
        {
            *_WORDS.lists["profanity"],
            *_WORDS.lists["profanity_allow"],
            *_WORDS.lists["impersonation_exact"],
            *_WORDS.lists["impersonation_contains"],
            "별",
            "a",
            "점",
            "g",
            " ",
            "\u3000",
            "\uff21",
            "\n",
            "\u200b",
            "\t",
            "😀",
        }
    )
)


def test_a_text_built_from_listed_words_is_judged_exactly_by_the_rule(
    web: WebApi, owner: Person
) -> None:
    words = load_words()

    @given(parts=st.lists(FRAGMENTS, min_size=1, max_size=5))
    @PROPERTY_SETTINGS
    def check(parts: list[str]) -> None:
        text = "".join(parts)
        expected = bubble_result(text, words)
        r = put_bubbles(web, owner.token, {"bubbles": [text]})
        if expected is None:
            assert r.status_code == 400 and r.json() == {"error": "invalid_bubble"}, (text, r.text)
        else:
            assert r.status_code == 200 and r.json() == {"bubbles": [expected]}, (text, r.text)

    check()


def test_any_unicode_text_is_accepted_exactly_when_the_nickname_character_rules_pass(
    web: WebApi, owner: Person
) -> None:
    words = load_words()

    @given(text=st.text(max_size=24))
    @PROPERTY_SETTINGS
    def check(text: str) -> None:
        expected = bubble_result(text, words)
        r = put_bubbles(web, owner.token, {"bubbles": [text]})
        if expected is None:
            assert r.status_code == 400 and r.json() == {"error": "invalid_bubble"}, (text, r.text)
        else:
            assert r.status_code == 200 and r.json() == {"bubbles": [expected]}, (text, r.text)

    check()


def test_a_list_is_saved_only_when_every_text_passes(web: WebApi, owner: Person) -> None:
    words = load_words()
    texts = st.sampled_from(
        ["좋아", "  고마워 ", "시발", "grape", "rape", "a" * 21, "나", "\n", ""]
    )

    @given(items=st.lists(texts, min_size=0, max_size=BUBBLE_CAP))
    @PROPERTY_SETTINGS
    def check(items: list[str]) -> None:
        before = my_bubbles(web, owner)
        results = [bubble_result(t, words) for t in items]
        r = put_bubbles(web, owner.token, {"bubbles": items})
        if any(x is None for x in results):
            assert_invalid_bubble(r)
            assert my_bubbles(web, owner) == before
        else:
            assert r.status_code == 200 and r.json() == {"bubbles": results}, (items, r.text)
            assert my_bubbles(web, owner) == results

    check()
