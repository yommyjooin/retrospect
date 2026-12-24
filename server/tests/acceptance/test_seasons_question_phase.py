"""계약: `docs/architecture/contracts/answers.md` "seasons 계약에 더하는 것 (질문 종류)",
`docs/architecture/contracts/seasons.md` "`POST /seasons`" `questions`,
`SeasonDetail`, `InviteSeason`.

- `questions` 항목은 문자열 또는 `{"text": str, "answer_phase": "before_reveal" | "after_reveal"}`.
- 문자열 항목은 `"before_reveal"`. 객체에 `answer_phase` 키가 없으면 `"before_reveal"`.
  다른 키는 무시.
  `text`는 문자열 항목과 같은 규칙(앞뒤 공백 제거 뒤 1~200자, U+0000·짝 없는 서로게이트 없음).
- 객체의 `text`가 규칙에 맞지 않거나 `answer_phase`가 두 값이 아니면 `400 invalid_questions`.
- 공개 전 질문은 1-30개, 공개일 질문은 따로 0-3개를 받는다(#296).
- `InviteSeason`의 질문 항목은 정확히 `{"id", "position", "text", "answer_phase", "zone"}`(#295).
  `SeasonDetail`의 질문 항목은 여기에 `archived`, `has_answers`를 더한 것(#280).
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from app.db.models import Question, Season

# isort: split
from tests.acceptance.support import (
    DETAIL_QUESTION_KEYS,
    QUESTION_KEYS,
    Factory,
    SeasonApi,
    count_rows,
    season_body,
)
from tests.acceptance.support_answers import AFTER, BEFORE, assert_error, json_bytes

QUESTIONS = Question.__table__.name


def create(api: SeasonApi, token: str, questions: list[Any], **kw: Any) -> Any:
    return api.create_season(token, season_body(api.clock, questions=questions, **kw))


def created_questions(api: SeasonApi, token: str, questions: list[Any]) -> list[dict[str, Any]]:
    r = create(api, token, questions)
    assert r.status_code == 201, r.text
    qs: list[dict[str, Any]] = r.json()["season"]["questions"]
    for q in qs:
        assert (
            set(q)
            == DETAIL_QUESTION_KEYS
            == {"id", "position", "text", "answer_phase", "zone"}  # #295
            | {
                "archived",
                "has_answers",
                "added_by_nickname",  # #737
            }
        )  # #280
    return qs


async def stored_phases(engine: Any, season_id: str) -> list[tuple[int, str, str]]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                f"SELECT position, text, answer_phase FROM {QUESTIONS} "  # noqa: S608
                "WHERE season_id = :id ORDER BY position"
            ),
            {"id": uuid.UUID(season_id)},
        )
        return [(r[0], r[1], r[2]) for r in rows]


async def counts(engine: Any) -> tuple[int, int]:
    return await count_rows(engine, Season), await count_rows(engine, Question)


# ---------------------------------------------------------------- 받는 모양


def test_a_string_item_is_a_before_reveal_question(api: SeasonApi) -> None:
    token, _ = api.login_user()
    qs = created_questions(api, token, ["하나", "둘"])
    assert [q["answer_phase"] for q in qs] == [BEFORE, BEFORE]


def test_an_object_without_answer_phase_is_a_before_reveal_question(api: SeasonApi) -> None:
    token, _ = api.login_user()
    qs = created_questions(api, token, [{"text": "객체 질문"}])
    assert [(q["position"], q["text"], q["answer_phase"]) for q in qs] == [(1, "객체 질문", BEFORE)]


async def test_strings_and_objects_mix_in_array_order_and_are_stored_with_their_phase(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    r = create(
        api,
        token,
        [
            {"text": "  뒤 하나  ", "answer_phase": AFTER},
            "앞 문자열",
            {"text": "앞 객체", "answer_phase": BEFORE},
            {"text": "앞 기본"},
            {"text": "뒤 둘", "answer_phase": AFTER},
        ],
    )
    assert r.status_code == 201, r.text
    season = r.json()["season"]
    expected = [
        (1, "뒤 하나", AFTER),
        (2, "앞 문자열", BEFORE),
        (3, "앞 객체", BEFORE),
        (4, "앞 기본", BEFORE),
        (5, "뒤 둘", AFTER),
    ]
    assert [(q["position"], q["text"], q["answer_phase"]) for q in season["questions"]] == expected
    assert await stored_phases(auth_db, season["id"]) == expected


def test_other_keys_in_a_question_object_are_ignored(api: SeasonApi) -> None:
    token, _ = api.login_user()
    forged = str(uuid.uuid4())
    qs = created_questions(
        api,
        token,
        [
            "첫째",
            {"text": "둘째", "answer_phase": AFTER, "position": 9, "id": forged, "x": [1]},
        ],
    )
    assert [(q["position"], q["text"], q["answer_phase"]) for q in qs] == [
        (1, "첫째", BEFORE),
        (2, "둘째", AFTER),
    ]
    assert qs[1]["id"] != forged


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("가" * 200, id="200-chars"),
        pytest.param("  " + "가" * 200 + "\n", id="200-after-strip"),
        pytest.param("가", id="1-char"),
    ],
)
def test_object_text_of_1_to_200_characters_after_strip_is_accepted(
    api: SeasonApi, value: str
) -> None:
    token, _ = api.login_user()
    qs = created_questions(api, token, ["앞", {"text": value, "answer_phase": AFTER}])
    assert qs[1]["text"] == value.strip()


def test_ten_items_with_separate_phase_counts_are_accepted(api: SeasonApi) -> None:
    token, _ = api.login_user()
    items: list[Any] = [f"앞 {i}" for i in range(7)] + [
        {"text": f"뒤 {i}", "answer_phase": AFTER} for i in range(3)
    ]
    qs = created_questions(api, token, items)
    assert [q["answer_phase"] for q in qs] == [BEFORE] * 7 + [AFTER] * 3


# ---------------------------------------------------------------- 400 invalid_questions

BAD_ITEMS = [
    pytest.param({"answer_phase": AFTER}, id="object-without-text"),
    pytest.param({"text": None}, id="text-null"),
    pytest.param({"text": 1}, id="text-number"),
    pytest.param({"text": ["질문"]}, id="text-array"),
    pytest.param({"text": ""}, id="text-empty"),
    pytest.param({"text": "   "}, id="text-whitespace"),
    pytest.param({"text": "가" * 201}, id="text-201"),
    pytest.param({"text": " " + "가" * 201 + " "}, id="text-201-after-strip"),
    pytest.param({"text": "질\x00문"}, id="text-nul"),
    pytest.param({"text": "질문", "answer_phase": None}, id="phase-null"),
    pytest.param({"text": "질문", "answer_phase": ""}, id="phase-empty"),
    pytest.param({"text": "질문", "answer_phase": "AFTER_REVEAL"}, id="phase-uppercase"),
    pytest.param({"text": "질문", "answer_phase": "after"}, id="phase-short"),
    pytest.param({"text": "질문", "answer_phase": " after_reveal"}, id="phase-space"),
    pytest.param({"text": "질문", "answer_phase": 1}, id="phase-number"),
    pytest.param({"text": "질문", "answer_phase": True}, id="phase-bool"),
    pytest.param({"text": "질문", "answer_phase": [AFTER]}, id="phase-array"),
    pytest.param({}, id="empty-object"),
]


@pytest.mark.parametrize("item", BAD_ITEMS)
async def test_an_invalid_question_object_is_400_invalid_questions_and_stores_nothing(
    api: SeasonApi, auth_db: Any, item: Any
) -> None:
    token, _ = api.login_user()
    assert_error(create(api, token, ["좋은 질문", item]), 400, "invalid_questions")
    assert await counts(auth_db) == (0, 0)


async def test_an_object_text_with_an_unpaired_surrogate_is_400_invalid_questions(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    body = season_body(api.clock, questions=["앞", {"text": "뒤\ud800", "answer_phase": AFTER}])
    r = api.create_raw(token, json_bytes(body))
    assert_error(r, 400, "invalid_questions")
    assert await counts(auth_db) == (0, 0)


@pytest.mark.parametrize(
    "questions",
    [
        pytest.param([{"text": "뒤", "answer_phase": AFTER}], id="one-after"),
        pytest.param(
            [{"text": f"뒤{i}", "answer_phase": AFTER} for i in range(3)], id="three-after"
        ),
    ],
)
async def test_a_season_without_a_before_reveal_question_is_400_invalid_questions(
    api: SeasonApi, auth_db: Any, questions: list[Any]
) -> None:
    token, _ = api.login_user()
    assert_error(create(api, token, questions), 400, "invalid_questions")
    assert await counts(auth_db) == (0, 0)


async def test_four_reveal_questions_are_rejected_even_with_one_before_reveal_question(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    items: list[Any] = ["앞"] + [{"text": f"뒤 {i}", "answer_phase": AFTER} for i in range(4)]
    assert_error(create(api, token, items), 400, "invalid_questions")
    assert await counts(auth_db) == (0, 0)


def test_question_phase_errors_keep_the_check_order(api: SeasonApi) -> None:
    token, _ = api.login_user()
    only_after = [{"text": "뒤", "answer_phase": AFTER}]
    # ② title이 ④ questions보다 먼저
    assert_error(create(api, token, only_after, title=""), 400, "invalid_title")
    # ④ questions가 ⑤ reveal_at보다 먼저
    assert_error(create(api, token, only_after, reveal_at="nope"), 400, "invalid_questions")
    bad_phase = ["앞", {"text": "뒤", "answer_phase": "x"}]
    assert_error(create(api, token, bad_phase, reveal_at="nope"), 400, "invalid_questions")


# ---------------------------------------------------------------- 응답 모양 (모든 엔드포인트)


def test_every_season_response_shows_answer_phase_with_exactly_four_question_keys(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    r = create(api, token, ["앞", {"text": "뒤", "answer_phase": AFTER}])
    assert r.status_code == 201, r.text
    season = r.json()["season"]
    listed = api.list_seasons(token).json()["seasons"]
    detail = api.get_season(token, season["id"]).json()["season"]
    invite = api.invite(season["invite_code"]).json()["season"]
    for got in (season, listed[0], detail):  # #280: SeasonDetail 질문에 archived, has_answers
        assert [set(q) for q in got["questions"]] == [DETAIL_QUESTION_KEYS, DETAIL_QUESTION_KEYS]
    for got in (invite,):
        assert [set(q) for q in got["questions"]] == [QUESTION_KEYS, QUESTION_KEYS]
    for got in (season, listed[0], detail, invite):
        assert [q["answer_phase"] for q in got["questions"]] == [BEFORE, AFTER]
    assert season["questions"] == detail["questions"] == listed[0]["questions"]
    # #137: 공개 전 InviteSeason은 공개일 질문의 text만 null이다(나머지는 SeasonDetail과 같다).
    shown = [{k: q[k] for k in QUESTION_KEYS} for q in season["questions"]]  # #280
    hidden = [{**q, "text": None} if q["answer_phase"] == AFTER else q for q in shown]
    assert invite["questions"] == hidden


async def test_a_question_made_without_answer_phase_is_shown_as_before_reveal(
    api: SeasonApi, make: Factory
) -> None:
    token, user_id = api.login_user()
    season = await make.season(SimpleNamespace(id=uuid.UUID(user_id)))
    await make.question(season, position=1)
    await make.question(season, position=2, answer_phase=AFTER)
    for got in (
        api.invite(season.invite_code).json()["season"],
        api.get_season(token, str(season.id)).json()["season"],
    ):
        assert [q["answer_phase"] for q in got["questions"]] == [BEFORE, AFTER]


async def test_existing_reveal_questions_over_the_new_limit_are_preserved_in_saved_order(
    api: SeasonApi, make: Factory, auth_db: Any
) -> None:
    token, user_id = api.login_user()
    season = await make.season(SimpleNamespace(id=uuid.UUID(user_id)))
    texts = ["공개 전 질문", "넷", "셋", "둘", "하나"]
    await make.question(season, text=texts[0])
    for position, value in reversed(list(enumerate(texts[1:], 2))):
        await make.question(season, text=value, position=position, answer_phase=AFTER)

    detail = api.get_season(token, str(season.id))
    assert detail.status_code == 200, detail.text
    assert [(q["position"], q["text"]) for q in detail.json()["season"]["questions"]] == list(
        enumerate(texts, 1)
    )
    assert await stored_phases(auth_db, str(season.id)) == [
        (i, value, BEFORE if i == 1 else AFTER) for i, value in enumerate(texts, 1)
    ]


# ---------------------------------------------------------------- 성질

ITEM = st.one_of(
    st.tuples(st.just("string"), st.just(BEFORE)),
    st.tuples(st.just("object-default"), st.just(BEFORE)),
    st.tuples(st.just("object"), st.sampled_from([BEFORE, AFTER])),
)


def test_mixed_question_shapes_follow_each_phase_count_limit(
    api: SeasonApi,
) -> None:
    @given(items=st.lists(ITEM, max_size=34))
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(items: list[tuple[str, str]]) -> None:
        payload: list[Any] = []
        for i, (kind, phase) in enumerate(items):
            if kind == "string":
                payload.append(f"질문 {i}")
            elif kind == "object-default":
                payload.append({"text": f"질문 {i}"})
            else:
                payload.append({"text": f"질문 {i}", "answer_phase": phase})
        token, _ = api.login_user()  # 계정당 하루 20개 제한을 피해 예시마다 새 계정
        r = create(api, token, payload)
        phases = [phase for _, phase in items]
        if 1 <= phases.count(BEFORE) <= 30 and phases.count(AFTER) <= 3:
            assert r.status_code == 201, r.text
            got = r.json()["season"]["questions"]
            assert [q["answer_phase"] for q in got] == phases
            assert [q["position"] for q in got] == list(range(1, len(items) + 1))
        else:
            assert_error(r, 400, "invalid_questions")

    check()
