"""계약: `docs/architecture/contracts/seasons.md` (8bd85f1) — 짝 없는 서로게이트.

"U+0000이 들어 있으면 안 된다"는 규칙이 있는 모든 필드(`title`, `theme`, `questions` 항목)에는
짝이 없는 서로게이트(U+D800-U+DFFF, JSON의 `"\\ud800"` 같은 이스케이프)도 들어 있으면 안 된다.
어기면 그 필드의 `400` 오류 코드다(`503`이 아니다).

짝 없는 서로게이트는 UTF-8로 인코딩할 수 없으므로 본문을 `\\uXXXX` 이스케이프가 든
JSON 바이트로 직접 보낸다(`json.dumps(..., ensure_ascii=True)`).
"""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

# isort: split
from app.db.models import Question, Season

# isort: split
from tests.acceptance.support import SeasonApi, count_rows, season_body

HI = chr(0xD800)
HI_LAST = chr(0xDBFF)
LO = chr(0xDC00)
LO_LAST = chr(0xDFFF)
TREE = chr(0x1F384)  # 🎄, JSON으로는 정상 서로게이트 쌍 "🎄"

LONE = [
    pytest.param(HI, id="high-alone"),
    pytest.param(LO_LAST, id="low-alone"),
    pytest.param("가" + LO + "나", id="low-in-the-middle"),
    pytest.param("가" + HI + "나", id="high-in-the-middle"),
    pytest.param("가나" + HI_LAST, id="high-at-the-end"),
    pytest.param("가나" + LO, id="low-at-the-end"),
    pytest.param(LO + HI, id="reversed-pair"),
    pytest.param(HI + "a", id="high-followed-by-ascii"),
    pytest.param(TREE + LO, id="valid-pair-then-lone-low"),
]


def post_escaped(api: SeasonApi, token: str, body: dict[str, Any]) -> httpx.Response:
    raw = json.dumps(body, ensure_ascii=True).encode("ascii")
    return api.create_raw(token, raw)


def assert_error(r: httpx.Response, code: str) -> None:
    assert r.status_code == 400, r.text
    assert r.json() == {"error": code}


async def assert_nothing_stored(engine: Any) -> None:
    assert await count_rows(engine, Season) == 0
    assert await count_rows(engine, Question) == 0


def test_the_request_bytes_really_carry_escaped_lone_surrogates() -> None:
    # 전제 확인: 테스트가 보내는 본문은 ASCII JSON이고 서로게이트는 이스케이프로 들어 있다.
    raw = json.dumps({"title": "가" + HI}, ensure_ascii=True)
    assert raw == '{"title": "\\uac00\\ud800"}'


@pytest.mark.parametrize("value", LONE)
async def test_a_title_with_a_lone_surrogate_is_invalid_title(
    api: SeasonApi, auth_db: Any, value: str
) -> None:
    token, _ = api.login_user()
    assert_error(post_escaped(api, token, season_body(api.clock, title=value)), "invalid_title")
    await assert_nothing_stored(auth_db)


@pytest.mark.parametrize("value", LONE)
async def test_a_theme_with_a_lone_surrogate_is_invalid_theme(
    api: SeasonApi, auth_db: Any, value: str
) -> None:
    token, _ = api.login_user()
    assert_error(post_escaped(api, token, season_body(api.clock, theme=value)), "invalid_theme")
    await assert_nothing_stored(auth_db)


@pytest.mark.parametrize("value", LONE)
async def test_a_question_with_a_lone_surrogate_is_invalid_questions(
    api: SeasonApi, auth_db: Any, value: str
) -> None:
    token, _ = api.login_user()
    assert_error(
        post_escaped(api, token, season_body(api.clock, questions=[value])), "invalid_questions"
    )
    await assert_nothing_stored(auth_db)


async def test_a_lone_surrogate_in_a_later_question_rejects_the_whole_request(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock, questions=["하나", "둘", "셋" + HI])
    assert_error(post_escaped(api, token, body), "invalid_questions")
    await assert_nothing_stored(auth_db)


def test_a_lone_surrogate_follows_the_field_check_order(api: SeasonApi) -> None:
    token, _ = api.login_user()
    clock = api.clock
    cases = [
        (season_body(clock, title=HI, theme=LO, questions=[HI]), "invalid_title"),
        (season_body(clock, theme=LO, questions=[HI]), "invalid_theme"),
        (season_body(clock, questions=[HI], reveal_at="nope"), "invalid_questions"),
        (season_body(clock, title="가" * 41, theme=HI), "invalid_title"),
    ]
    for body, code in cases:
        assert_error(post_escaped(api, token, body), code)


def test_a_whitespace_padded_lone_surrogate_is_still_rejected(api: SeasonApi) -> None:
    token, _ = api.login_user()
    for field, code in (("title", "invalid_title"), ("theme", "invalid_theme")):
        body = season_body(api.clock, **{field: "  " + HI + "  "})
        assert_error(post_escaped(api, token, body), code)
    body = season_body(api.clock, questions=["  " + LO + "  "])
    assert_error(post_escaped(api, token, body), "invalid_questions")


def test_a_valid_escaped_surrogate_pair_is_accepted_in_every_field(api: SeasonApi) -> None:
    token, _ = api.login_user()
    body = season_body(
        api.clock,
        title=TREE + " 트리",
        theme="올해의 " + TREE,
        questions=[TREE, "가" + TREE + "나"],
    )
    raw = json.dumps(body, ensure_ascii=True)
    assert "\\ud83c\\udf84" in raw
    r = post_escaped(api, token, body)
    assert r.status_code == 201, r.text
    season = r.json()["season"]
    assert season["title"] == TREE + " 트리"
    assert season["theme"] == "올해의 " + TREE
    assert [q["text"] for q in season["questions"]] == [TREE, "가" + TREE + "나"]
    got = api.get_season(token, season["id"]).json()["season"]
    assert got["title"] == TREE + " 트리"


def test_forty_characters_of_surrogate_pairs_count_as_forty_code_points(api: SeasonApi) -> None:
    token, _ = api.login_user()
    r = post_escaped(api, token, season_body(api.clock, title=TREE * 40))
    assert r.status_code == 201, r.text
    assert r.json()["season"]["title"] == TREE * 40
    assert_error(post_escaped(api, token, season_body(api.clock, title=TREE * 41)), "invalid_title")
