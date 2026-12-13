"""계약: `docs/architecture/contracts/seasons.md` "`POST /seasons`", "경계와 오류".

- 인증(401)이 먼저, 그다음 ① 본문 ② title ③ theme ④ questions ⑤ reveal_at ⑥ visibility
  ⑦ question_set ⑧ 생성 횟수(#172: ⑥⑦은 `test_seasons_create_settings.py`).
- 성공: `201 {"season": SeasonDetail}`. owner는 세션 계정, tree, created_at = clock(), 답 0개.
  `visibility`를 주지 않으면 link(#172).
- 초대 코드: `invite_code_factory()`가 준 코드. 이미 있는 코드면 다시 부른다.
  최대 5번, 모두 겹치면 503.
- 실패한 요청(400, 401, 429, 503)은 시즌도 질문도 남기지 않는다.
- 생성 횟수: 계정당 `(now - 86400초, now]` 창에 20개.
  `Retry-After` = 가장 이른 created_at + 86400초까지 남은 초를 올림.

시각은 모두 주입한 `clock`으로 판단한다. 기본 시계는 `AUTH_T0`(2031-03-14, 벽시계와 멀다).
"""

from __future__ import annotations

import json
import uuid
from collections import Counter
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from functools import partial
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from app.db.models import Question, Season

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    INVITE_ALPHABET,
    KST,
    UTC,
    CodeFactory,
    Factory,
    FakeClock,
    SeasonApi,
    SeasonAppFactory,
    assert_season_detail,
    count_rows,
    instant,
    random_invite_code,
    run_concurrently,
    season_body,
    tables_renamed,
)

SEC = timedelta(seconds=1)
US = timedelta(microseconds=1)
DAY = timedelta(seconds=86400)
YEAR = timedelta(days=365)
TOO_MANY = {"error": "too_many_requests"}
SEASONS = Season.__table__.name
QUESTIONS = Question.__table__.name


def assert_error(r: httpx.Response, status: int, code: str) -> None:
    assert r.status_code == status, r.text
    assert r.json() == {"error": code}


def assert_created(r: httpx.Response) -> dict[str, Any]:
    assert r.status_code == 201, r.text
    body = r.json()
    assert set(body) == {"season"}, body
    season = assert_season_detail(body["season"])
    assert season["visibility"] == "link", "visibility를 주지 않으면 link(#172)"
    return season


def assert_429(r: httpx.Response, retry_after: int | None = None) -> None:
    assert r.status_code == 429, r.text
    assert r.json() == TOO_MANY
    value = r.headers.get("retry-after")
    assert value is not None, "429에는 Retry-After 헤더가 있어야 한다"
    assert value.isascii() and value.isdigit() and int(value) >= 1, value
    if retry_after is not None:
        assert int(value) == retry_after, (value, retry_after)


async def season_and_question_counts(engine: Any) -> tuple[int, int]:
    return await count_rows(engine, Season), await count_rows(engine, Question)


async def stored_season(engine: Any, season_id: str) -> dict[str, Any]:
    async with engine.connect() as conn:
        row = (
            (
                await conn.execute(
                    text(f"SELECT * FROM {SEASONS} WHERE id = :id"),  # noqa: S608
                    {"id": uuid.UUID(season_id)},
                )
            )
            .mappings()
            .one()
        )
    return dict(row)


async def stored_questions(engine: Any, season_id: str) -> list[tuple[int, str, uuid.UUID]]:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    f"SELECT position, text, id FROM {QUESTIONS} "  # noqa: S608
                    "WHERE season_id = :id ORDER BY position"
                ),
                {"id": uuid.UUID(season_id)},
            )
        ).all()
    return [(r[0], r[1], r[2]) for r in rows]


def create_ok(api: SeasonApi, token: str, **overrides: Any) -> dict[str, Any]:
    return assert_created(api.create_season(token, season_body(api.clock, **overrides)))


# ---------------------------------------------------------------- 성공


def test_creating_a_season_returns_201_with_exactly_the_season_detail_keys(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    r = api.create_season(token, season_body(api.clock))
    assert r.status_code == 201, r.text
    assert set(r.json()) == {"season"}
    assert assert_season_detail(r.json()["season"])["visibility"] == "link"


def test_created_season_has_the_given_title_theme_questions_and_reveal_at(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    reveal = clock.now + timedelta(days=100, microseconds=123456)
    season = create_ok(
        api,
        token,
        title="크리스마스 트리",
        theme="올해의 나",
        questions=["첫 질문", "둘째 질문", "셋째 질문"],
        reveal_at=reveal.astimezone(KST).isoformat(),
    )
    assert season["title"] == "크리스마스 트리"
    assert season["theme"] == "올해의 나"
    assert [(q["position"], q["text"]) for q in season["questions"]] == [
        (1, "첫 질문"),
        (2, "둘째 질문"),
        (3, "셋째 질문"),
    ]
    assert len({q["id"] for q in season["questions"]}) == 3
    assert instant(season["reveal_at"]) == reveal


def test_created_season_is_a_tree_with_link_visibility(api: SeasonApi) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token)
    assert season["object_type"] == "tree"
    assert season["visibility"] == "link"


def test_created_at_is_the_injected_clock_time_to_the_microsecond(
    season_app_factory: SeasonAppFactory,
) -> None:
    clock = FakeClock(datetime(2033, 7, 1, 4, 5, 6, 654321, tzinfo=UTC))
    api = season_app_factory(app_clock=clock)
    token, _ = api.login_user()
    clock.advance(timedelta(seconds=17, microseconds=1))
    season = create_ok(api, token)
    assert instant(season["created_at"]) == clock.now


@pytest.mark.parametrize(
    "fmt",
    [
        pytest.param(lambda d: d.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ"), id="Z"),
        pytest.param(lambda d: d.astimezone(KST).isoformat(), id="+09:00"),
        pytest.param(
            lambda d: d.astimezone(timezone(-timedelta(hours=5, minutes=30))).isoformat(),
            id="-05:30",
        ),
        pytest.param(lambda d: d.astimezone(UTC).isoformat(), id="+00:00"),
    ],
)
def test_reveal_at_in_the_response_is_the_same_instant_to_the_microsecond(
    api: SeasonApi, clock: FakeClock, fmt: Any
) -> None:
    token, _ = api.login_user()
    reveal = clock.now + timedelta(days=3, microseconds=654321)
    season = create_ok(api, token, reveal_at=fmt(reveal))
    assert instant(season["reveal_at"]) == reveal


async def test_invite_code_is_returned_in_display_form_and_stored_in_normal_form(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token)
    code = season["invite_code"]
    assert code[4] == "-"
    row = await stored_season(auth_db, season["id"])
    assert row["invite_code"] == code.replace("-", "")


async def test_the_season_owner_is_the_session_account(api: SeasonApi, auth_db: Any) -> None:
    token, user_id = api.login_user()
    season = create_ok(api, token)
    row = await stored_season(auth_db, season["id"])
    assert row["owner_user_id"] == uuid.UUID(user_id)


async def test_season_and_questions_are_stored_as_returned(
    api: SeasonApi, auth_db: Any, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    reveal = clock.now + timedelta(days=9, microseconds=5)
    season = create_ok(
        api,
        token,
        title="  제목  ",
        theme="  테마  ",
        questions=["  하나  ", "둘", "\t셋\n"],
        reveal_at=reveal.isoformat(),
    )
    row = await stored_season(auth_db, season["id"])
    assert row["title"] == "제목"
    assert row["theme"] == "테마"
    assert row["object_type"] == "tree"
    assert row["visibility"] == "link"
    assert row["reveal_at"] == reveal
    assert row["created_at"] == clock.now
    stored = await stored_questions(auth_db, season["id"])
    assert [(p, t) for p, t, _ in stored] == [(1, "하나"), (2, "둘"), (3, "셋")]
    assert [str(i) for _, _, i in stored] == [q["id"] for q in season["questions"]]


async def test_ignored_keys_do_not_affect_the_stored_season(
    season_app_factory: SeasonAppFactory, auth_db: Any, clock: FakeClock
) -> None:
    factory = CodeFactory(["K7MQXP2R"])
    api = season_app_factory(invite_code_factory=factory)
    token, user_id = api.login_user()
    _, other_id = api.login_user()
    given_id = str(uuid.uuid4())
    reveal = clock.now + timedelta(days=30)
    body = season_body(
        clock,
        reveal_at=reveal.isoformat(),
        object_type="star",
        owner_user_id=other_id,
        invite_code="ZZZZ-ZZZZ",
        id=given_id,
        created_at=(clock.now - timedelta(days=3)).isoformat(),
        answer_count=99,
        questions=["하나"],
        contribute_closes_at=(clock.now + timedelta(days=1)).isoformat(),
        past_season_at=(clock.now + timedelta(days=2)).isoformat(),
    )
    season = assert_created(api.create_season(token, body))
    assert season["visibility"] == "link"
    assert season["question_set"] == "custom"
    assert instant(season["contribute_closes_at"]) == reveal - timedelta(seconds=259_200)
    assert instant(season["past_season_at"]) == reveal + timedelta(seconds=1_209_600)
    assert season["object_type"] == "tree"
    assert season["invite_code"] == "K7MQ-XP2R"
    assert season["id"] != given_id
    assert instant(season["created_at"]) == clock.now
    row = await stored_season(auth_db, season["id"])
    assert row["owner_user_id"] == uuid.UUID(user_id)
    assert row["visibility"] == "link"
    assert row["question_set"] == "custom"
    assert row["object_type"] == "tree"
    assert row["invite_code"] == "K7MQXP2R"
    assert row["created_at"] == clock.now
    async with auth_db.connect() as conn:
        found = (
            await conn.execute(
                text(f"SELECT count(*) FROM {SEASONS} WHERE id = :id"),  # noqa: S608
                {"id": uuid.UUID(given_id)},
            )
        ).scalar_one()
    assert found == 0


def test_each_season_gets_a_different_invite_code_by_default(api: SeasonApi) -> None:
    token, _ = api.login_user()
    codes = [create_ok(api, token)["invite_code"] for _ in range(10)]
    assert len(set(codes)) == 10
    assert all(set(c.replace("-", "")) <= set(INVITE_ALPHABET) for c in codes)


# ---------------------------------------------------------------- 인증


def assert_unauthorized(r: httpx.Response) -> None:
    assert_error(r, 401, "unauthorized")
    assert r.headers.get("www-authenticate") == "Bearer"


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer", id="bearer-without-token"),
        pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
    ],
)
async def test_creating_a_season_without_a_valid_login_is_401_and_stores_nothing(
    api: SeasonApi, auth_db: Any, authorization: str | None
) -> None:
    r = api.create_season(None, season_body(api.clock), authorization=authorization)
    assert_unauthorized(r)
    assert await season_and_question_counts(auth_db) == (0, 0)


def test_a_logged_out_token_cannot_create_a_season(api: SeasonApi) -> None:
    token, _ = api.login_user()
    assert api.logout(token).status_code == 204
    assert_unauthorized(api.create_season(token, season_body(api.clock)))


def test_an_expired_session_cannot_create_a_season(api: SeasonApi, clock: FakeClock) -> None:
    token, _ = api.login_user()
    clock.advance(timedelta(days=30))
    assert_unauthorized(api.create_season(token, season_body(clock)))


def test_a_bearer_scheme_in_any_case_is_accepted(api: SeasonApi) -> None:
    token, _ = api.login_user()
    r = api.create_season(None, season_body(api.clock), authorization=f"bEaReR   {token}")
    assert_created(r)


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{", id="broken-json"),
        pytest.param(b'{"title": 1, "questions": 2}', id="invalid-fields"),
        pytest.param(b"[]", id="array"),
    ],
)
def test_authentication_is_checked_before_the_body(api: SeasonApi, content: bytes) -> None:
    assert_unauthorized(api.create_raw(None, content))
    assert_unauthorized(api.create_raw(None, content, authorization="Bearer nope-nope-nope"))


# ---------------------------------------------------------------- ① 본문


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"", id="empty"),
        pytest.param(b"{", id="broken"),
        pytest.param(b'{"title": }', id="broken-value"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'[{"title": "t"}]', id="array-of-object"),
        pytest.param(b'"title"', id="string"),
        pytest.param(b"1", id="number"),
        pytest.param(b"null", id="null"),
        pytest.param(b"true", id="true"),
        pytest.param(b"\xff\xfe", id="not-utf8"),
    ],
)
async def test_a_body_that_is_not_a_json_object_is_invalid_body(
    api: SeasonApi, auth_db: Any, content: bytes
) -> None:
    token, _ = api.login_user()
    assert_error(api.create_raw(token, content), 400, "invalid_body")
    assert await season_and_question_counts(auth_db) == (0, 0)


def test_an_empty_json_object_is_invalid_title_not_invalid_body(api: SeasonApi) -> None:
    token, _ = api.login_user()
    assert_error(api.create_raw(token, b"{}"), 400, "invalid_title")


# ---------------------------------------------------------------- ② title

COMBINING_ACUTE = chr(0x0301)


@pytest.mark.parametrize(
    "title",
    [
        pytest.param("가", id="1-char"),
        pytest.param("가" * 40, id="40-hangul"),
        pytest.param("a" * 40, id="40-ascii"),
        pytest.param(chr(0x1F384) * 40, id="40-emoji"),
        pytest.param(("e" + COMBINING_ACUTE) * 20, id="40-code-points-combining"),
    ],
)
def test_title_of_1_to_40_code_points_is_accepted(api: SeasonApi, title: str) -> None:
    token, _ = api.login_user()
    assert create_ok(api, token, title=title)["title"] == title


@pytest.mark.parametrize(
    ("raw", "stored"),
    [
        pytest.param("  가  ", "가", id="contract-example"),
        pytest.param("\t\n가 나\r\n", "가 나", id="tabs-newlines-keep-inner-space"),
        pytest.param(chr(0x3000) + "가" + chr(0x00A0), "가", id="unicode-whitespace"),
        pytest.param("   " + "가" * 40 + "   ", "가" * 40, id="40-after-strip"),
    ],
)
def test_title_is_stored_and_returned_without_surrounding_whitespace(
    api: SeasonApi, raw: str, stored: str
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, title=raw)
    assert season["title"] == stored
    assert api.get_season(token, season["id"]).json()["season"]["title"] == stored


MISSING = object()


@pytest.mark.parametrize(
    "title",
    [
        pytest.param(MISSING, id="missing"),
        pytest.param(None, id="null"),
        pytest.param(1, id="number"),
        pytest.param(True, id="bool"),
        pytest.param(["제목"], id="array"),
        pytest.param({"t": "제목"}, id="object"),
        pytest.param("", id="empty"),
        pytest.param("   ", id="spaces"),
        pytest.param("\t\n" + chr(0x3000), id="unicode-whitespace-only"),
        pytest.param("가" * 41, id="41-chars"),
        pytest.param(" " + "가" * 41 + " ", id="41-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 20 + "e", id="41-code-points-combining"),
        pytest.param("가\x00나", id="nul-inside"),
        pytest.param("\x00", id="nul-only"),
    ],
)
async def test_invalid_titles_are_rejected_with_invalid_title(
    api: SeasonApi, auth_db: Any, title: object
) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock)
    if title is MISSING:
        del body["title"]
    else:
        body["title"] = title
    assert_error(api.create_season(token, body), 400, "invalid_title")
    assert await season_and_question_counts(auth_db) == (0, 0)


# ---------------------------------------------------------------- ③ theme


async def test_a_missing_theme_is_stored_as_null(api: SeasonApi, auth_db: Any) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock)
    del body["theme"]
    season = assert_created(api.create_season(token, body))
    assert season["theme"] is None
    assert (await stored_season(auth_db, season["id"]))["theme"] is None


@pytest.mark.parametrize(
    "theme",
    [
        pytest.param(None, id="null"),
        pytest.param("", id="empty"),
        pytest.param("   ", id="spaces"),
        pytest.param("\t\n" + chr(0x3000), id="unicode-whitespace-only"),
    ],
)
async def test_null_empty_or_whitespace_theme_is_stored_as_null(
    api: SeasonApi, auth_db: Any, theme: str | None
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, theme=theme)
    assert season["theme"] is None
    assert (await stored_season(auth_db, season["id"]))["theme"] is None


@pytest.mark.parametrize(
    ("raw", "stored"),
    [
        pytest.param("나", "나", id="1-char"),
        pytest.param("나" * 40, "나" * 40, id="40-chars"),
        pytest.param("  올해의 나  ", "올해의 나", id="stripped"),
        pytest.param("\n" + "나" * 40 + "\t", "나" * 40, id="40-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 20, ("e" + COMBINING_ACUTE) * 20, id="40-cp"),
    ],
)
async def test_theme_of_1_to_40_characters_is_stored_without_surrounding_whitespace(
    api: SeasonApi, auth_db: Any, raw: str, stored: str
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, theme=raw)
    assert season["theme"] == stored
    assert (await stored_season(auth_db, season["id"]))["theme"] == stored


@pytest.mark.parametrize(
    "theme",
    [
        pytest.param("나" * 41, id="41-chars"),
        pytest.param(" " + "나" * 41 + " ", id="41-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 20 + "e", id="41-code-points"),
        pytest.param(0, id="zero"),
        pytest.param(1, id="number"),
        pytest.param(False, id="false"),
        pytest.param([], id="empty-array"),
        pytest.param(["나"], id="array"),
        pytest.param({}, id="object"),
        pytest.param("나\x00", id="nul"),
        pytest.param("\x00", id="nul-only"),
    ],
)
async def test_invalid_themes_are_rejected_with_invalid_theme(
    api: SeasonApi, auth_db: Any, theme: object
) -> None:
    token, _ = api.login_user()
    assert_error(
        api.create_season(token, season_body(api.clock, theme=theme)), 400, "invalid_theme"
    )
    assert await season_and_question_counts(auth_db) == (0, 0)


# ---------------------------------------------------------------- ④ questions


@pytest.mark.parametrize("n", [1, 2, 9, 10, 11, 30])
def test_one_to_thirty_questions_are_accepted_with_positions_1_to_n(api: SeasonApi, n: int) -> None:
    token, _ = api.login_user()
    texts = [f"질문 {i}" for i in range(n)]
    season = create_ok(api, token, questions=texts)
    assert [(q["position"], q["text"]) for q in season["questions"]] == [
        (i + 1, t) for i, t in enumerate(texts)
    ]


@pytest.mark.parametrize("after_count", [1, 2, 3])
def test_reveal_questions_do_not_count_against_thirty_before_reveal_questions(
    api: SeasonApi, after_count: int
) -> None:
    token, _ = api.login_user()
    before = [
        {"text": f"질문 {i}", "zone": zone}
        for i, zone in enumerate(["past"] * 10 + ["present"] * 10 + ["future"] * 10)
    ]
    after = [
        {"text": f"공개일 질문 {i}", "answer_phase": "after_reveal"} for i in range(after_count)
    ]
    items = [*before[:10], *after, *before[10:]]
    season = create_ok(api, token, questions=items)
    assert [
        (q["position"], q["text"], q["answer_phase"], q["zone"]) for q in season["questions"]
    ] == [
        (i, item["text"], item.get("answer_phase", "before_reveal"), item.get("zone"))
        for i, item in enumerate(items, 1)
    ]


@pytest.mark.parametrize(
    "question",
    [
        pytest.param("가", id="1-char"),
        pytest.param("가" * 200, id="200-chars"),
        pytest.param("  " + "가" * 200 + "\n", id="200-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 100, id="200-code-points"),
    ],
)
def test_a_question_of_1_to_200_characters_is_accepted(api: SeasonApi, question: str) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, questions=[question])
    assert season["questions"][0]["text"] == question.strip()


def test_questions_keep_array_order_not_alphabetical_order(api: SeasonApi) -> None:
    token, _ = api.login_user()
    texts = ["다", "가", "나", "가"]
    season = create_ok(api, token, questions=texts)
    assert [q["text"] for q in season["questions"]] == texts
    assert [q["position"] for q in season["questions"]] == [1, 2, 3, 4]


async def test_duplicate_question_texts_are_allowed_and_stored_separately(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, questions=["같은 질문", " 같은 질문 ", "같은 질문"])
    assert [q["text"] for q in season["questions"]] == ["같은 질문"] * 3
    assert len({q["id"] for q in season["questions"]}) == 3
    assert len(await stored_questions(auth_db, season["id"])) == 3


@pytest.mark.parametrize(
    "questions",
    [
        pytest.param(MISSING, id="missing"),
        pytest.param(None, id="null"),
        pytest.param("질문", id="string"),
        pytest.param({"0": "질문"}, id="object"),
        pytest.param(1, id="number"),
        pytest.param([], id="zero-questions"),
        pytest.param([f"질문 {i}" for i in range(31)], id="31-before-reveal-questions"),
        pytest.param(["가" * 201], id="201-chars"),
        pytest.param([" " + "가" * 201 + " "], id="201-after-strip"),
        pytest.param([("e" + COMBINING_ACUTE) * 100 + "e"], id="201-code-points"),
        pytest.param(["   "], id="whitespace-only"),
        pytest.param([""], id="empty-string"),
        pytest.param(["좋은 질문", ""], id="second-empty"),
        pytest.param(["좋은 질문", "둘째", "\t\n"], id="last-whitespace"),
        pytest.param(["좋은 질문", 1], id="number-item"),
        pytest.param([None], id="null-item"),
        pytest.param([True], id="bool-item"),
        pytest.param([["질문"]], id="array-item"),
        # 질문 객체(contracts/answers.md)는 이제 받는다. `text`가 없는 객체는 여전히 400.
        pytest.param([{"question": "질문"}], id="object-item-without-text"),
        pytest.param(["질\x00문"], id="nul"),
        pytest.param(["좋은 질문", "\x00"], id="nul-only-item"),
    ],
)
async def test_invalid_questions_are_rejected_with_invalid_questions(
    api: SeasonApi, auth_db: Any, questions: object
) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock)
    if questions is MISSING:
        del body["questions"]
    else:
        body["questions"] = questions
    assert_error(api.create_season(token, body), 400, "invalid_questions")
    assert await season_and_question_counts(auth_db) == (0, 0)


# ---------------------------------------------------------------- ⑤ reveal_at 형식

# 아래 시각들은 모두 기본 시계(2031-03-14T01:00Z) 기준 범위 안이다. 형식만 문제다.


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2031-04-01T00:00:00Z", datetime(2031, 4, 1, tzinfo=UTC)),
        ("2031-04-01T09:00:00+09:00", datetime(2031, 4, 1, tzinfo=UTC)),
        ("2031-03-31T18:30:00-05:30", datetime(2031, 4, 1, tzinfo=UTC)),
        ("2031-04-01T00:00:00+00:00", datetime(2031, 4, 1, tzinfo=UTC)),
        ("2031-04-01T00:00:00-00:00", datetime(2031, 4, 1, tzinfo=UTC)),
        ("2031-04-01T00:00:00.1Z", datetime(2031, 4, 1, 0, 0, 0, 100000, tzinfo=UTC)),
        ("2031-04-01T00:00:00.12Z", datetime(2031, 4, 1, 0, 0, 0, 120000, tzinfo=UTC)),
        ("2031-04-01T00:00:00.123Z", datetime(2031, 4, 1, 0, 0, 0, 123000, tzinfo=UTC)),
        ("2031-04-01T00:00:00.000001Z", datetime(2031, 4, 1, 0, 0, 0, 1, tzinfo=UTC)),
        ("2031-04-01T00:00:00.123456+09:00", datetime(2031, 3, 31, 15, 0, 0, 123456, tzinfo=UTC)),
        ("2031-04-01T23:59:59Z", datetime(2031, 4, 1, 23, 59, 59, tzinfo=UTC)),
        ("2032-02-29T00:00:00Z", datetime(2032, 2, 29, tzinfo=UTC)),
    ],
)
def test_reveal_at_in_the_contract_format_is_accepted_as_that_instant(
    api: SeasonApi, raw: str, expected: datetime
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, reveal_at=raw)
    assert instant(season["reveal_at"]) == expected


FULLWIDTH_DIGITS = str.maketrans("0123456789", "".join(chr(0xFF10 + i) for i in range(10)))


@pytest.mark.parametrize(
    "raw",
    [
        pytest.param("2031-04-01T00:00:00", id="no-offset"),
        pytest.param("2031-04-01", id="date-only"),
        pytest.param("2031-04-01Z", id="date-with-z"),
        pytest.param("2031-04-01T00:00Z", id="no-seconds"),
        pytest.param("2031-04-01T00Z", id="hour-only"),
        pytest.param("2031-04-01t00:00:00Z", id="lowercase-t"),
        pytest.param("2031-04-01T00:00:00z", id="lowercase-z"),
        pytest.param("2031-04-01 00:00:00Z", id="space-separator"),
        pytest.param("2031-04-01T00:00:00+0900", id="offset-without-colon"),
        pytest.param("2031-04-01T00:00:00+09", id="offset-hours-only"),
        pytest.param("2031-04-01T00:00:00+09:00:00", id="offset-with-seconds"),
        pytest.param("2031-04-01T00:00:00.Z", id="dot-without-digits"),
        pytest.param("2031-04-01T00:00:00.1234567Z", id="7-fraction-digits"),
        pytest.param("2031-04-01T00:00:00,5Z", id="comma-fraction"),
        pytest.param("20310401T000000Z", id="basic-format"),
        pytest.param("2031-W14-2T00:00:00Z", id="week-date"),
        pytest.param("2031-091T00:00:00Z", id="ordinal-date"),
        pytest.param("2031-4-1T00:00:00Z", id="single-digit-month-day"),
        pytest.param("2031-04-01T0:00:00Z", id="single-digit-hour"),
        pytest.param(" 2031-04-01T00:00:00Z", id="leading-space"),
        pytest.param("2031-04-01T00:00:00Z ", id="trailing-space"),
        pytest.param("2031-04-01T00:00:00Z\n", id="trailing-newline"),
        pytest.param("2031-04-01T00:00:00ZZ", id="double-z"),
        pytest.param("2031-04-01T00:00:00Z+09:00", id="z-and-offset"),
        pytest.param("2031-04-01T00:00:00UTC", id="utc-word"),
        pytest.param("2031-04-01T00:00:00 +09:00", id="space-before-offset"),
        pytest.param("2031-02-29T00:00:00Z", id="feb-29-non-leap"),
        pytest.param("2031-04-31T00:00:00Z", id="april-31"),
        pytest.param("2031-13-01T00:00:00Z", id="month-13"),
        pytest.param("2031-00-10T00:00:00Z", id="month-0"),
        pytest.param("2031-04-00T00:00:00Z", id="day-0"),
        pytest.param("2031-04-01T24:00:00Z", id="hour-24"),
        pytest.param("2031-04-01T00:60:00Z", id="minute-60"),
        pytest.param("2031-04-01T00:00:61Z", id="second-61"),
        pytest.param("2031-04-01T00:00:00Z".translate(FULLWIDTH_DIGITS), id="fullwidth-digits"),
        pytest.param("2031-04-01T00:00:0" + chr(0x0661) + "Z", id="arabic-indic-digit"),
        pytest.param("", id="empty"),
        pytest.param("tomorrow", id="word"),
        pytest.param("1932860800", id="epoch-string"),
    ],
)
async def test_reveal_at_outside_the_contract_format_is_invalid_reveal_at(
    api: SeasonApi, auth_db: Any, raw: str
) -> None:
    token, _ = api.login_user()
    assert_error(
        api.create_season(token, season_body(api.clock, reveal_at=raw)), 400, "invalid_reveal_at"
    )
    assert await season_and_question_counts(auth_db) == (0, 0)


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(MISSING, id="missing"),
        pytest.param(None, id="null"),
        pytest.param(1932860800, id="epoch-number"),
        pytest.param(1932860800.5, id="float"),
        pytest.param(True, id="bool"),
        pytest.param(["2031-04-01T00:00:00Z"], id="array"),
        pytest.param({"at": "2031-04-01T00:00:00Z"}, id="object"),
    ],
)
def test_reveal_at_that_is_not_a_string_is_invalid_reveal_at(api: SeasonApi, value: object) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock)
    if value is MISSING:
        del body["reveal_at"]
    else:
        body["reveal_at"] = value
    assert_error(api.create_season(token, body), 400, "invalid_reveal_at")


# ---------------------------------------------------------------- ⑤ reveal_at 범위


@pytest.mark.parametrize(
    ("delta", "accepted"),
    [
        pytest.param(-DAY, False, id="a-day-ago"),
        pytest.param(-US, False, id="1us-ago"),
        pytest.param(timedelta(0), False, id="exactly-now"),
        pytest.param(US, True, id="now+1us"),
        pytest.param(SEC, True, id="now+1s"),
        pytest.param(YEAR - US, True, id="365d-1us"),
        pytest.param(YEAR, True, id="exactly-365d"),
        pytest.param(YEAR + US, False, id="365d+1us"),
        pytest.param(YEAR + DAY, False, id="366d"),
    ],
)
def test_reveal_at_must_be_after_now_and_at_most_365_days_later(
    season_app_factory: SeasonAppFactory, delta: timedelta, accepted: bool
) -> None:
    # 시계에 마이크로초를 넣어, 초 단위로 자르는 구현이 경계에서 틀리게 한다.
    clock = FakeClock(datetime(2031, 3, 14, 1, 0, 0, 500001, tzinfo=UTC))
    api = season_app_factory(app_clock=clock)
    token, _ = api.login_user()
    reveal = clock.now + delta
    r = api.create_season(token, season_body(clock, reveal_at=reveal.isoformat()))
    if accepted:
        assert instant(assert_created(r)["reveal_at"]) == reveal
    else:
        assert_error(r, 400, "invalid_reveal_at")


@pytest.mark.parametrize(
    ("delta", "accepted"),
    [(timedelta(0), False), (US, True), (YEAR, True), (YEAR + US, False)],
)
def test_reveal_at_range_compares_instants_whatever_the_offsets(
    season_app_factory: SeasonAppFactory, delta: timedelta, accepted: bool
) -> None:
    # 시계는 KST, 요청은 -05:00. 벽시계 숫자가 아니라 같은 순간인지로 판단해야 한다.
    clock = FakeClock(datetime(2031, 3, 14, 10, 0, 0, 250000, tzinfo=KST))
    api = season_app_factory(app_clock=clock)
    token, _ = api.login_user()
    reveal = (clock.now + delta).astimezone(timezone(-timedelta(hours=5)))
    r = api.create_season(token, season_body(clock, reveal_at=reveal.isoformat()))
    if accepted:
        assert instant(assert_created(r)["reveal_at"]) == reveal
    else:
        assert_error(r, 400, "invalid_reveal_at")


def test_reveal_at_range_spans_a_leap_day_as_exactly_365_days(
    season_app_factory: SeasonAppFactory,
) -> None:
    # 2032-02-29를 지나는 1년: "1년 뒤 같은 날짜"(2032-03-01, 366일 뒤)가 아니라 정확히 365일
    # 뒤(2032-02-29)까지다.
    clock = FakeClock(datetime(2031, 3, 1, 0, 0, tzinfo=UTC))
    api = season_app_factory(app_clock=clock)
    token, _ = api.login_user()
    assert clock.now + YEAR == datetime(2032, 2, 29, tzinfo=UTC)
    assert_created(api.create_season(token, season_body(clock, reveal_at="2032-02-29T00:00:00Z")))
    assert_error(
        api.create_season(token, season_body(clock, reveal_at="2032-02-29T00:00:00.000001Z")),
        400,
        "invalid_reveal_at",
    )
    assert_error(
        api.create_season(token, season_body(clock, reveal_at="2032-03-01T00:00:00Z")),
        400,
        "invalid_reveal_at",
    )


def test_reveal_at_is_accepted_if_and_only_if_it_is_within_the_next_365_days(
    season_app_factory: SeasonAppFactory,
) -> None:
    clock = FakeClock(datetime(2031, 3, 14, 1, 0, 0, 777777, tzinfo=UTC))
    api = season_app_factory(app_clock=clock)
    year_us = YEAR // US
    offsets = st.sampled_from([0, 9 * 60, -5 * 60 - 30, 14 * 60, -12 * 60])

    @given(
        delta_us=st.integers(min_value=-2 * 86400 * 10**6, max_value=year_us + 2 * 86400 * 10**6),
        offset_min=offsets,
    )
    @example(delta_us=0, offset_min=0)
    @example(delta_us=1, offset_min=9 * 60)
    @example(delta_us=year_us, offset_min=-5 * 60 - 30)
    @example(delta_us=year_us + 1, offset_min=0)
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(delta_us: int, offset_min: int) -> None:
        # 계정마다 시즌 하나: 생성 횟수 제한에 닿지 않는다.
        token, _ = api.login_user()
        reveal = clock.now + timedelta(microseconds=delta_us)
        shown = reveal.astimezone(timezone(timedelta(minutes=offset_min))).isoformat()
        r = api.create_season(token, season_body(clock, reveal_at=shown))
        if 0 < delta_us <= year_us:
            assert instant(assert_created(r)["reveal_at"]) == reveal
        else:
            assert_error(r, 400, "invalid_reveal_at")

    check()


# ---------------------------------------------------------------- 검사 순서

BAD_TITLE: dict[str, Any] = {"title": "   "}
BAD_THEME: dict[str, Any] = {"theme": "나" * 41}
BAD_QUESTIONS: dict[str, Any] = {"questions": []}
BAD_REVEAL: dict[str, Any] = {"reveal_at": "2031-04-01T00:00:00"}


@pytest.mark.parametrize(
    ("broken", "expected"),
    [
        pytest.param({**BAD_TITLE, **BAD_THEME, **BAD_QUESTIONS, **BAD_REVEAL}, "invalid_title"),
        pytest.param({**BAD_THEME, **BAD_QUESTIONS, **BAD_REVEAL}, "invalid_theme"),
        pytest.param({**BAD_QUESTIONS, **BAD_REVEAL}, "invalid_questions"),
        pytest.param({**BAD_TITLE, **BAD_REVEAL}, "invalid_title"),
        pytest.param({**BAD_THEME, **BAD_REVEAL}, "invalid_theme"),
        pytest.param({**BAD_TITLE, **BAD_QUESTIONS}, "invalid_title"),
        pytest.param({**BAD_THEME, **BAD_QUESTIONS}, "invalid_theme"),
        pytest.param({**BAD_QUESTIONS, "reveal_at": None}, "invalid_questions"),
        pytest.param({"title": 1, "theme": 1, "questions": 1, "reveal_at": 1}, "invalid_title"),
        pytest.param({"theme": 1, "questions": 1, "reveal_at": 1}, "invalid_theme"),
        pytest.param({"questions": 1, "reveal_at": 1}, "invalid_questions"),
    ],
)
def test_validation_stops_at_the_first_failing_step(
    api: SeasonApi, broken: dict[str, Any], expected: str
) -> None:
    token, _ = api.login_user()
    assert_error(api.create_season(token, season_body(api.clock, **broken)), 400, expected)


def test_a_reveal_at_in_the_past_is_reported_after_invalid_questions(api: SeasonApi) -> None:
    token, _ = api.login_user()
    past = (api.clock.now - DAY).isoformat()
    assert_error(
        api.create_season(token, season_body(api.clock, questions=[""], reveal_at=past)),
        400,
        "invalid_questions",
    )


def test_invalid_fields_are_reported_before_the_creation_limit(api: SeasonApi) -> None:
    token, _ = api.login_user()
    for _ in range(20):
        create_ok(api, token)
    assert_429(api.create_season(token, season_body(api.clock)))
    cases = {
        "invalid_title": BAD_TITLE,
        "invalid_theme": BAD_THEME,
        "invalid_questions": BAD_QUESTIONS,
        "invalid_reveal_at": BAD_REVEAL,
    }
    for code, broken in cases.items():
        assert_error(api.create_season(token, season_body(api.clock, **broken)), 400, code)
    past = (api.clock.now - SEC).isoformat()
    assert_error(
        api.create_season(token, season_body(api.clock, reveal_at=past)), 400, "invalid_reveal_at"
    )
    assert_error(api.create_raw(token, b"[]"), 400, "invalid_body")


# ---------------------------------------------------------------- ⑥ 생성 횟수


def test_twenty_seasons_in_24_hours_are_accepted_and_the_21st_is_429(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    for i in range(20):
        create_ok(api, token, title=f"시즌 {i + 1}")
        clock.advance(SEC)
    assert_429(api.create_season(token, season_body(clock)))


async def test_a_429_stores_nothing(api: SeasonApi, auth_db: Any) -> None:
    token, _ = api.login_user()
    for _ in range(20):
        create_ok(api, token, questions=["하나", "둘"])
    before = await season_and_question_counts(auth_db)
    assert before == (20, 40)
    assert_429(api.create_season(token, season_body(api.clock)))
    assert await season_and_question_counts(auth_db) == before


def test_retry_after_is_the_rounded_up_seconds_until_the_earliest_creation_plus_one_day(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    first = clock.now
    create_ok(api, token)
    clock.advance(10 * SEC)
    for _ in range(19):
        create_ok(api, token)
    clock.set(first + timedelta(seconds=3600, microseconds=250000))
    assert_429(api.create_season(token, season_body(clock)), retry_after=82800)
    clock.set(first + timedelta(seconds=7200))
    assert_429(api.create_season(token, season_body(clock)), retry_after=79200)
    clock.set(first + DAY - US)
    assert_429(api.create_season(token, season_body(clock)), retry_after=1)
    clock.set(first + DAY - SEC - US)
    assert_429(api.create_season(token, season_body(clock)), retry_after=2)


def test_creation_is_accepted_again_exactly_86400_seconds_after_the_first_season(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    first = clock.now
    create_ok(api, token)
    clock.advance(10 * SEC)
    for _ in range(19):
        create_ok(api, token)
    clock.set(first + DAY - US)
    assert_429(api.create_season(token, season_body(clock)), retry_after=1)
    clock.set(first + DAY)
    create_ok(api, token)
    # 이제 창 안에 다시 20개다. 가장 이른 것은 first + 10초에 만든 19개.
    assert_429(api.create_season(token, season_body(clock)), retry_after=10)


def test_retry_after_rounds_up_a_fraction_of_a_second(
    season_app_factory: SeasonAppFactory,
) -> None:
    clock = FakeClock(datetime(2031, 3, 14, 1, 0, 0, 900000, tzinfo=UTC))
    api = season_app_factory(app_clock=clock)
    token, _ = api.login_user()
    first = clock.now
    for _ in range(20):
        create_ok(api, token)
    clock.set(first + timedelta(seconds=99, microseconds=200000))  # 남은 시간 86300.8초
    assert_429(api.create_season(token, season_body(clock)), retry_after=86301)
    clock.set(first + timedelta(seconds=86399, microseconds=999999))
    assert_429(api.create_season(token, season_body(clock)), retry_after=1)


async def test_rejected_requests_do_not_count_toward_the_limit(
    season_app_factory: SeasonAppFactory, make: Factory, clock: FakeClock
) -> None:
    taken = await make.season()
    factory = CodeFactory(then=random_invite_code)
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    first = clock.now
    for _ in range(19):
        create_ok(api, token)
    # 400, 503(코드 충돌) — 세지 않는다.
    for broken in (BAD_TITLE, BAD_THEME, BAD_QUESTIONS, BAD_REVEAL):
        assert api.create_season(token, season_body(clock, **broken)).status_code == 400
    factory.codes = [taken.invite_code] * 5
    assert_error(api.create_season(token, season_body(clock)), 503, "unavailable")
    create_ok(api, token)  # 20번째
    # 429 — 세지 않는다.
    for _ in range(5):
        clock.advance(SEC)
        assert_429(api.create_season(token, season_body(clock)))
    clock.set(first + DAY)
    for _ in range(20):
        create_ok(api, token)
    assert_429(api.create_season(token, season_body(clock)))


def test_the_creation_limit_is_per_account(api: SeasonApi) -> None:
    token, _ = api.login_user()
    other, _ = api.login_user()
    for _ in range(20):
        create_ok(api, token)
    assert_429(api.create_season(token, season_body(api.clock)))
    create_ok(api, other)


def test_the_creation_limit_is_shared_across_app_instances(
    season_app_factory: SeasonAppFactory,
) -> None:
    a = season_app_factory()
    b = season_app_factory()
    token, _ = a.login_user()
    for i in range(20):
        create_ok(a if i % 2 else b, token)
    assert_429(a.create_season(token, season_body(a.clock)))
    assert_429(b.create_season(token, season_body(b.clock)))


def owner_of(user_id: str) -> Any:
    return SimpleNamespace(id=uuid.UUID(user_id))


async def test_seasons_created_exactly_86400_seconds_ago_do_not_count(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, user_id = api.login_user()
    for _ in range(20):
        await make.season(owner_of(user_id), created_at=clock.now - DAY)
    create_ok(api, token)


async def test_seasons_created_less_than_86400_seconds_ago_count(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, user_id = api.login_user()
    for _ in range(20):
        await make.season(owner_of(user_id), created_at=clock.now - DAY + US)
    assert_429(api.create_season(token, season_body(clock)), retry_after=1)


async def test_seasons_created_at_now_count(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, user_id = api.login_user()
    for _ in range(20):
        await make.season(owner_of(user_id), created_at=clock.now)
    assert_429(api.create_season(token, season_body(clock)), retry_after=86400)


async def test_seasons_with_created_at_after_now_do_not_count(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    # 창은 `(now - 86400초, now]`이다. now보다 뒤인 created_at은 창 밖이다.
    token, user_id = api.login_user()
    for _ in range(20):
        await make.season(owner_of(user_id), created_at=clock.now + US)
    create_ok(api, token)


async def test_seasons_of_other_accounts_do_not_count(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    _, other_id = api.login_user()
    for _ in range(20):
        await make.season(owner_of(other_id), created_at=clock.now)
    create_ok(api, token)


async def test_concurrent_creations_never_accept_more_than_20_in_the_window(
    season_app_factory: SeasonAppFactory, auth_db: Any, clock: FakeClock
) -> None:
    a = season_app_factory()
    b = season_app_factory()
    token, _ = a.login_user()
    for _ in range(15):
        create_ok(a, token)
    calls: list[Callable[[], httpx.Response]] = [
        partial(app.create_season, token, season_body(clock, title=f"동시 {i}"))
        for i, app in enumerate([a, b] * 6)
    ]
    results = run_concurrently(calls)
    statuses = Counter(r.status_code for r in results)
    # 동시 요청의 응답은 201 또는 429뿐이다(경쟁 때문에 503이 나면 안 된다).
    assert set(statuses) <= {201, 429}, statuses
    assert 15 + statuses[201] <= 20, statuses
    for r in results:
        if r.status_code == 201:
            assert_season_detail(r.json()["season"])
        else:
            assert_429(r)
    assert await count_rows(auth_db, Season) == 15 + statuses[201]
    # 남은 자리는 차례로 채울 수 있고, 창 안의 수락은 정확히 20개에서 멈춘다.
    while True:
        r = a.create_season(token, season_body(clock))
        if r.status_code != 201:
            assert_429(r)
            break
        assert_season_detail(r.json()["season"])
    assert await count_rows(auth_db, Season) == 20


async def test_a_burst_of_concurrent_creations_from_empty_accepts_at_most_20(
    season_app_factory: SeasonAppFactory, auth_db: Any, clock: FakeClock
) -> None:
    a = season_app_factory()
    b = season_app_factory()
    token, _ = a.login_user()
    calls: list[Callable[[], httpx.Response]] = [
        partial(app.create_season, token, season_body(clock)) for app in [a, b] * 15
    ]
    results = run_concurrently(calls)
    statuses = Counter(r.status_code for r in results)
    assert set(statuses) <= {201, 429}, statuses
    assert statuses[201] <= 20, statuses
    assert await count_rows(auth_db, Season) == statuses[201]
    for r in results:
        if r.status_code == 429:
            assert_429(r)
    while True:
        r = a.create_season(token, season_body(clock))
        if r.status_code != 201:
            assert_429(r)
            break
    assert await count_rows(auth_db, Season) == 20


# ---------------------------------------------------------------- 초대 코드 생성기


def test_the_invite_code_comes_from_the_invite_code_factory(
    season_app_factory: SeasonAppFactory,
) -> None:
    factory = CodeFactory(["K7MQXP2R", "00000000"])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert create_ok(api, token)["invite_code"] == "K7MQ-XP2R"
    assert create_ok(api, token)["invite_code"] == "0000-0000"
    assert factory.calls == 2


async def test_a_code_that_collides_with_an_existing_season_is_discarded_and_regenerated(
    season_app_factory: SeasonAppFactory, make: Factory
) -> None:
    taken = await make.season()
    fresh = random_invite_code()
    while fresh == taken.invite_code:
        fresh = random_invite_code()
    factory = CodeFactory([taken.invite_code, fresh])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    season = create_ok(api, token)
    assert season["invite_code"] == f"{fresh[:4]}-{fresh[4:]}"
    assert factory.calls == 2


def test_a_code_that_collides_with_the_owners_own_season_is_regenerated(
    season_app_factory: SeasonAppFactory,
) -> None:
    factory = CodeFactory(["AAAAAAAA", "AAAAAAAA", "BBBBBBBB"])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert create_ok(api, token)["invite_code"] == "AAAA-AAAA"
    assert create_ok(api, token)["invite_code"] == "BBBB-BBBB"
    assert factory.calls == 3


async def test_four_collisions_then_a_fresh_code_succeeds_on_the_fifth_call(
    season_app_factory: SeasonAppFactory, make: Factory
) -> None:
    taken = [(await make.season()).invite_code for _ in range(4)]
    factory = CodeFactory([*taken, "ZZZZ9999"])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert create_ok(api, token)["invite_code"] == "ZZZZ-9999"
    assert factory.calls == 5


async def test_five_collisions_are_503_unavailable_and_nothing_is_stored(
    season_app_factory: SeasonAppFactory, make: Factory, auth_db: Any
) -> None:
    taken = await make.season()
    factory = CodeFactory([taken.invite_code] * 5)  # 6번째 호출은 AssertionError
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    before = await season_and_question_counts(auth_db)
    r = api.create_season(token, season_body(api.clock, questions=["하나", "둘", "셋"]))
    assert_error(r, 503, "unavailable")
    assert factory.calls == 5, "한 요청에서 최대 5번 부른다"
    assert await season_and_question_counts(auth_db) == before


async def test_after_five_collisions_a_later_request_can_still_succeed(
    season_app_factory: SeasonAppFactory, make: Factory
) -> None:
    taken = await make.season()
    factory = CodeFactory([taken.invite_code] * 5 + ["QQQQRRRR"])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert_error(api.create_season(token, season_body(api.clock)), 503, "unavailable")
    assert create_ok(api, token)["invite_code"] == "QQQQ-RRRR"
    assert factory.calls == 6


# ---------------------------------------------------------------- 실패하면 아무것도 남지 않는다


@pytest.mark.parametrize(
    "broken",
    [
        pytest.param({"questions": ["하나", "둘", "셋", ""]}, id="last-question-invalid"),
        pytest.param({"questions": ["하나", "둘", "\x00"]}, id="last-question-nul"),
        pytest.param({"reveal_at": "2099-01-01T00:00:00Z"}, id="reveal-too-late"),
        pytest.param({"title": "제목\x00"}, id="title-nul"),
        pytest.param({"theme": "테마\x00"}, id="theme-nul"),
    ],
)
async def test_a_rejected_request_leaves_no_season_and_no_question(
    api: SeasonApi, auth_db: Any, broken: dict[str, Any]
) -> None:
    token, _ = api.login_user()
    create_ok(api, token)
    before = await season_and_question_counts(auth_db)
    r = api.create_season(token, season_body(api.clock, **broken))
    assert r.status_code == 400, r.text
    assert await season_and_question_counts(auth_db) == before


# ---------------------------------------------------------------- 시계와 DB 오류


class NaiveClock:
    """시간대가 없는(naive) 시각을 돌려주는 잘못된 시계."""

    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_a_naive_clock_makes_a_valid_create_request_503_and_stores_nothing(
    api: SeasonApi, season_app_factory: SeasonAppFactory, auth_db: Any
) -> None:
    token, _ = api.login_user()
    naive = season_app_factory(app_clock=NaiveClock())
    body = season_body(api.clock)
    r = naive.create_season(token, body)
    assert_error(r, 503, "unavailable")
    assert await season_and_question_counts(auth_db) == (0, 0)


@pytest.mark.parametrize(
    "authorization",
    [pytest.param(None, id="no-header"), pytest.param("Basic eDp5", id="basic")],
)
def test_with_a_naive_clock_requests_without_a_bearer_token_are_still_401(
    season_app_factory: SeasonAppFactory, authorization: str | None
) -> None:
    naive = season_app_factory(app_clock=NaiveClock())
    body = season_body(lambda: AUTH_T0)
    assert_unauthorized(naive.create_season(None, body, authorization=authorization))
    assert_unauthorized(naive.create_raw(None, b"{", authorization=authorization))


async def test_a_database_error_during_creation_is_503_unavailable(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock)
    async with tables_renamed(auth_db):
        r = api.create_season(token, body)
    assert_error(r, 503, "unavailable")
    assert await season_and_question_counts(auth_db) == (0, 0)


def test_error_bodies_have_only_the_error_key(api: SeasonApi) -> None:
    token, _ = api.login_user()
    responses = [
        api.create_season(None, season_body(api.clock)),
        api.create_raw(token, b"{"),
        api.create_season(token, season_body(api.clock, title="")),
        api.create_season(token, season_body(api.clock, theme=1)),
        api.create_season(token, season_body(api.clock, questions=[])),
        api.create_season(token, season_body(api.clock, reveal_at="x")),
    ]
    for r in responses:
        assert r.status_code in (400, 401), r.text
        body = json.loads(r.content)
        assert list(body) == ["error"], body
        assert isinstance(body["error"], str)


# ---------------------------------------------------------------- 223b907 명확화


@pytest.mark.parametrize(
    "raw",
    [
        pytest.param("2031-06-30T23:59:60Z", id="leap-second-utc"),
        pytest.param("2031-07-01T08:59:60+09:00", id="leap-second-kst"),
        pytest.param("2031-04-01T00:00:60.5Z", id="second-60-with-fraction"),
        pytest.param("2031-04-01T00:00:00+24:00", id="offset-plus-24"),
        pytest.param("2031-04-01T00:00:00-24:00", id="offset-minus-24"),
        pytest.param("2031-04-01T00:00:00+25:00", id="offset-plus-25"),
        pytest.param("2031-04-01T00:00:00+99:00", id="offset-plus-99"),
        pytest.param("2031-04-01T00:00:00+23:60", id="offset-minute-60"),
        pytest.param("2031-04-01T00:00:00-23:60", id="offset-minus-minute-60"),
        pytest.param("2031-04-01T00:00:00+12:60", id="offset-12-60"),
        pytest.param("2031-04-01T00:00:00+12:99", id="offset-12-99"),
        pytest.param("2031-04-01T00:00:00-00:60", id="offset-minus-00-60"),
        pytest.param("2031-04-01T00:00:00+00:99", id="offset-00-99"),
    ],
)
async def test_a_leap_second_or_an_offset_outside_plus_minus_23_59_is_invalid_reveal_at(
    api: SeasonApi, auth_db: Any, raw: str
) -> None:
    token, _ = api.login_user()
    assert_error(
        api.create_season(token, season_body(api.clock, reveal_at=raw)), 400, "invalid_reveal_at"
    )
    assert await season_and_question_counts(auth_db) == (0, 0)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2031-04-01T23:59:00+23:59", datetime(2031, 4, 1, 0, 0, tzinfo=UTC)),
        ("2031-03-31T00:01:00-23:59", datetime(2031, 4, 1, 0, 0, tzinfo=UTC)),
        ("2031-04-01T23:59:59Z", datetime(2031, 4, 1, 23, 59, 59, tzinfo=UTC)),
        ("2031-04-01T12:59:00+12:59", datetime(2031, 4, 1, 0, 0, tzinfo=UTC)),
        ("2031-03-31T23:00:00-01:00", datetime(2031, 4, 1, 0, 0, tzinfo=UTC)),
        ("2031-04-01T00:59:00+00:59", datetime(2031, 4, 1, 0, 0, tzinfo=UTC)),
    ],
)
def test_offsets_up_to_plus_minus_23_59_and_second_59_are_accepted(
    api: SeasonApi, raw: str, expected: datetime
) -> None:
    token, _ = api.login_user()
    season = create_ok(api, token, reveal_at=raw)
    assert instant(season["reveal_at"]) == expected


async def test_the_invite_code_factory_is_not_called_for_requests_rejected_with_400_401_or_429(
    season_app_factory: SeasonAppFactory, make: Factory, clock: FakeClock
) -> None:
    factory = CodeFactory()  # 불리면 AssertionError로 요청이 실패한다
    api = season_app_factory(invite_code_factory=factory)
    token, user_id = api.login_user()
    assert_unauthorized(api.create_season(None, season_body(clock)))
    assert_unauthorized(api.create_season("unknown-token-unknown-token", season_body(clock)))
    assert_error(api.create_raw(token, b"{"), 400, "invalid_body")
    for broken in (BAD_TITLE, BAD_THEME, BAD_QUESTIONS, BAD_REVEAL):
        assert api.create_season(token, season_body(clock, **broken)).status_code == 400
    past = (clock.now - SEC).isoformat()
    assert_error(
        api.create_season(token, season_body(clock, reveal_at=past)), 400, "invalid_reveal_at"
    )
    for _ in range(20):
        await make.season(owner_of(user_id), created_at=clock.now)
    assert_429(api.create_season(token, season_body(clock)))
    assert factory.calls == 0


def test_the_invite_code_factory_is_called_once_for_an_accepted_request_without_collision(
    season_app_factory: SeasonAppFactory,
) -> None:
    factory = CodeFactory(["MNPQ2345"])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    assert create_ok(api, token)["invite_code"] == "MNPQ-2345"
    assert factory.calls == 1


# naive clock: 헤더 없음·Bearer 형식이 아님 → 401. 형식이 맞는 토큰이면 맞든 틀리든 503이
# 본문 검사보다 먼저다. `/invites`는 찾은 시즌이 있으면 503(#137, 위 테스트).

NOT_BEARER = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Token abcdefghijklmnop", id="other-scheme"),
]


@pytest.mark.parametrize("authorization", NOT_BEARER)
def test_with_a_naive_clock_create_and_list_without_a_bearer_token_are_401(
    season_app_factory: SeasonAppFactory, authorization: str | None
) -> None:
    naive = season_app_factory(app_clock=NaiveClock())
    body = season_body(lambda: AUTH_T0)
    assert_unauthorized(naive.create_season(None, body, authorization=authorization))
    assert_unauthorized(naive.create_raw(None, b"{", authorization=authorization))
    assert_unauthorized(naive.list_seasons(None, authorization=authorization))


async def test_with_a_naive_clock_a_valid_token_is_503_before_any_body_check(
    api: SeasonApi, season_app_factory: SeasonAppFactory, auth_db: Any
) -> None:
    token, _ = api.login_user()
    naive = season_app_factory(app_clock=NaiveClock())
    responses = {
        "valid body": naive.create_season(token, season_body(api.clock)),
        "broken json": naive.create_raw(token, b"{"),
        "array body": naive.create_raw(token, b"[]"),
        "bad title": naive.create_season(token, season_body(api.clock, **BAD_TITLE)),
        "bad theme": naive.create_season(token, season_body(api.clock, **BAD_THEME)),
        "bad questions": naive.create_season(token, season_body(api.clock, **BAD_QUESTIONS)),
        "bad reveal_at": naive.create_season(token, season_body(api.clock, **BAD_REVEAL)),
        "lowercase scheme": naive.create_season(
            None, season_body(api.clock), authorization=f"bearer {token}"
        ),
        "list": naive.list_seasons(token),
    }
    for name, r in responses.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
    assert await season_and_question_counts(auth_db) == (0, 0)


async def test_with_a_naive_clock_an_unknown_well_formed_token_is_503_not_401(
    season_app_factory: SeasonAppFactory, auth_db: Any
) -> None:
    naive = season_app_factory(app_clock=NaiveClock())
    unknown = "unknownTokenUnknownToken0123456789"
    responses = {
        "valid body": naive.create_season(unknown, season_body(lambda: AUTH_T0)),
        "broken json": naive.create_raw(unknown, b"{"),
        "bad title": naive.create_season(unknown, season_body(lambda: AUTH_T0, **BAD_TITLE)),
        "list": naive.list_seasons(unknown),
    }
    for name, r in responses.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
    assert await season_and_question_counts(auth_db) == (0, 0)


def test_a_naive_clock_makes_opening_an_existing_season_by_invite_code_503_but_404s_stay(
    api: SeasonApi, season_app_factory: SeasonAppFactory
) -> None:
    # #137: 형식이 맞는 코드로 시즌을 찾은 뒤 clock이 naive면 503. 형식이 틀린·없는 코드는 404.
    token, _ = api.login_user()
    season = create_ok(api, token)
    naive = season_app_factory(app_clock=NaiveClock())
    for headers in (None, {"Authorization": f"Bearer {token}"}):
        r = naive.invite(season["invite_code"], headers=headers)
        assert r.status_code == 503, r.text
        assert r.json() == {"error": "unavailable"}
        missing = naive.invite("ZZZZ-ZZZZ" if season["invite_code"] != "ZZZZ-ZZZZ" else "YYYY-YYYY")
        assert missing.status_code == 404
        assert missing.json() == {"error": "not_found"}
        assert naive.invite("K7MQXP2U", headers=headers).status_code == 404


# ---------------------------------------------------------------- 411b7fa 명확화
# naive clock 규칙은 POST /seasons, GET /seasons, GET /seasons/{season_id} 모두에 적용된다.
# 형식이 맞는 토큰 = 스킴이 대소문자 구분 없이 Bearer, 공백 하나 이상 뒤 공백 아닌 글자 1자 이상.

MALFORMED_BEARER = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-only"),
    pytest.param("Bearer   ", id="bearer-and-spaces"),
    pytest.param("bearer ", id="lowercase-bearer-and-space"),
    pytest.param("Bearerabcdefgh", id="no-space"),
]


@pytest.mark.parametrize("authorization", MALFORMED_BEARER)
def test_with_a_naive_clock_a_malformed_authorization_is_401_on_every_seasons_endpoint(
    season_app_factory: SeasonAppFactory, authorization: str | None
) -> None:
    naive = season_app_factory(app_clock=NaiveClock())
    sid = str(uuid.uuid4())
    responses = {
        "create": naive.create_season(
            None, season_body(lambda: AUTH_T0), authorization=authorization
        ),
        "create broken body": naive.create_raw(None, b"{", authorization=authorization),
        "list": naive.list_seasons(None, authorization=authorization),
        "detail": naive.get_season(None, sid, authorization=authorization),
        "detail not uuid": naive.get_season(None, "not-a-uuid", authorization=authorization),
    }
    for name, r in responses.items():
        assert r.status_code == 401, (name, r.text)
        assert r.json() == {"error": "unauthorized"}, name
        assert r.headers.get("www-authenticate") == "Bearer", name


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param("Bearer !!!", id="punctuation-token"),
        pytest.param("bEaReR    x", id="mixed-case-many-spaces-one-char"),
        pytest.param("BEARER unknownTokenUnknownToken", id="uppercase-unknown"),
    ],
)
async def test_with_a_naive_clock_any_well_formed_bearer_token_is_503_on_every_seasons_endpoint(
    season_app_factory: SeasonAppFactory, auth_db: Any, authorization: str
) -> None:
    naive = season_app_factory(app_clock=NaiveClock())
    responses = {
        "create": naive.create_season(
            None, season_body(lambda: AUTH_T0), authorization=authorization
        ),
        "create broken body": naive.create_raw(None, b"{", authorization=authorization),
        "list": naive.list_seasons(None, authorization=authorization),
        "detail": naive.get_season(None, str(uuid.uuid4()), authorization=authorization),
        "detail not uuid": naive.get_season(None, "not-a-uuid", authorization=authorization),
    }
    for name, r in responses.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
    assert await season_and_question_counts(auth_db) == (0, 0)


def test_with_a_naive_clock_season_detail_with_a_valid_token_is_503_before_404(
    api: SeasonApi, season_app_factory: SeasonAppFactory
) -> None:
    token, _ = api.login_user()
    other, _ = api.login_user()
    mine = create_ok(api, token)["id"]
    theirs = create_ok(api, other)["id"]
    naive = season_app_factory(app_clock=NaiveClock())
    for target in (mine, theirs, str(uuid.uuid4()), "not-a-uuid"):
        r = naive.get_season(token, target)
        assert r.status_code == 503, (target, r.text)
        assert r.json() == {"error": "unavailable"}


# ---------------------------------------------------------------- 7f638c0: 원자성

_FAIL_FN = "retrospect_test_fail_question_insert"


class failing_question_inserts:
    """`questions` 테이블 INSERT마다 예외를 내는 트리거를 잠시 건다(시즌 INSERT는 성공한다)."""

    def __init__(self, engine: Any) -> None:
        self.engine = engine
        self.table = engine.sync_engine.dialect.identifier_preparer.quote(QUESTIONS)

    async def __aenter__(self) -> None:
        async with self.engine.begin() as conn:
            await conn.execute(
                text(
                    f"CREATE OR REPLACE FUNCTION {_FAIL_FN}() RETURNS trigger "
                    "LANGUAGE plpgsql AS $$ BEGIN "
                    "RAISE EXCEPTION 'question insert blocked by test'; END $$"
                )
            )
            await conn.execute(
                text(
                    f"CREATE TRIGGER {_FAIL_FN} BEFORE INSERT ON {self.table} "
                    f"FOR EACH ROW EXECUTE FUNCTION {_FAIL_FN}()"
                )
            )

    async def __aexit__(self, *exc: object) -> None:
        async with self.engine.begin() as conn:
            await conn.execute(text(f"DROP TRIGGER IF EXISTS {_FAIL_FN} ON {self.table}"))
            await conn.execute(text(f"DROP FUNCTION IF EXISTS {_FAIL_FN}()"))


async def test_a_db_error_while_saving_questions_is_503_and_leaves_no_season(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    async with failing_question_inserts(auth_db):
        r = api.create_season(token, season_body(api.clock, questions=["하나", "둘", "셋"]))
    assert_error(r, 503, "unavailable")
    assert await season_and_question_counts(auth_db) == (0, 0)


async def test_a_failed_question_save_keeps_existing_seasons_and_does_not_count_toward_the_limit(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    kept = create_ok(api, token, questions=["원래 질문"])
    for _ in range(18):
        create_ok(api, token)
    before = await season_and_question_counts(auth_db)
    assert before == (19, 1 + 2 * 18)
    async with failing_question_inserts(auth_db):
        for _ in range(3):
            assert_error(api.create_season(token, season_body(api.clock)), 503, "unavailable")
    assert await season_and_question_counts(auth_db) == before
    assert api.get_season(token, kept["id"]).json()["season"] == kept
    # 실패한 요청은 생성 횟수에 들어가지 않는다: 20번째는 성공, 21번째는 429.
    create_ok(api, token)
    assert_429(api.create_season(token, season_body(api.clock)))


async def test_creation_works_again_once_question_saves_succeed(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    async with failing_question_inserts(auth_db):
        assert_error(api.create_season(token, season_body(api.clock)), 503, "unavailable")
    season = create_ok(api, token, questions=["하나", "둘"])
    assert [q["text"] for q in season["questions"]] == ["하나", "둘"]
    assert await season_and_question_counts(auth_db) == (1, 2)
