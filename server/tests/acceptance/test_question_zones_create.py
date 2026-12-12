"""계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)" → "`POST /seasons`의
질문 항목 (#295)", "구역 값", "질문 구역과 순서의 경계"의 구역 값 줄, `contracts/answers.md`
"seasons 계약에 더하는 것"(객체 항목의 `zone`은 무시하지 않는다).

- 문자열 항목: 공개 전 질문, 구역 `"present"`(Q-295b A).
- 공개 전 객체 항목: `zone` 키가 없거나 `null`이면 `"present"`, 구역 값이면 그 값, 그 밖의 값은
  `400 invalid_questions`(검사 ④의 자리, `invalid_zone`이 아니다).
- 공개 전 질문 항목을 배열 순서대로 늘어놓았을 때 구역 순위가 줄면 `400 invalid_questions`.
  서버는 다시 늘어놓지 않는다. `position`은 배열 순서대로 1..n.
- 공개 뒤 질문 객체의 `zone`은 무시하고 저장값은 `null`(❓Q-295a 가정, 이름에 q295a).
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import ZONE_RANK, ZONES, dump_database, season_body
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi


def create(aapi: AnswerApi, questions: list[Any], token: str | None = None, **kw: Any) -> Any:
    if token is None:
        token, _ = aapi.login_user()
    return aapi.create_season(token, season_body(aapi.clock, questions=questions, **kw))


def created(aapi: AnswerApi, questions: list[Any]) -> dict[str, Any]:
    r = create(aapi, questions)
    assert r.status_code == 201, r.text
    season: dict[str, Any] = r.json()["season"]
    return season


def assert_invalid_questions(r: Any) -> None:
    assert r.status_code == 400, (r.status_code, r.text)
    assert r.json() == {"error": "invalid_questions"}, r.text


# ---------------------------------------------------------------- 구역 값


def test_a_string_question_is_a_before_reveal_question_in_the_present_zone(
    aapi: AnswerApi,
) -> None:
    season = created(aapi, ["문자열 질문"])
    [q] = season["questions"]
    assert (q["answer_phase"], q["zone"], q["position"]) == (BEFORE, "present", 1)


@pytest.mark.parametrize("zone", ZONES)
def test_an_object_question_is_stored_in_the_zone_it_names(aapi: AnswerApi, zone: str) -> None:
    season = created(aapi, [{"text": "객체 질문", "zone": zone}])
    assert season["questions"][0]["zone"] == zone


@pytest.mark.parametrize(
    "item",
    [
        {"text": "구역 없음"},
        {"text": "구역 null", "zone": None},
        {"text": "공개 전 명시", "answer_phase": BEFORE},
        {"text": "공개 전 null", "answer_phase": BEFORE, "zone": None},
    ],
    ids=["no-key", "null", "phase-no-key", "phase-null"],
)
def test_a_before_reveal_object_without_a_zone_or_with_null_is_present(
    aapi: AnswerApi, item: dict[str, Any]
) -> None:
    season = created(aapi, [item])
    assert season["questions"][0]["zone"] == "present"


@pytest.mark.parametrize(
    "zone",
    ["Past", "today", "", "PRESENT", " past", "past ", 1, 0, True, False, ["past"], {"z": "past"}],
    ids=[
        "capital",
        "today",
        "empty",
        "upper",
        "lead-space",
        "trail-space",
        "int-1",
        "int-0",
        "true",
        "false",
        "list",
        "object",
    ],
)
async def test_a_before_reveal_object_with_a_non_zone_value_is_invalid_questions(
    aapi: AnswerApi, auth_db: Any, zone: object
) -> None:
    token, _ = aapi.login_user()
    before = await dump_database(auth_db)
    r = create(aapi, ["앞 질문", {"text": "구역 틀림", "zone": zone}], token)
    assert_invalid_questions(r)
    assert await dump_database(auth_db) == before


def test_a_bad_zone_is_reported_at_the_questions_step_after_title_and_before_reveal_at(
    aapi: AnswerApi,
) -> None:
    bad = [{"text": "구역 틀림", "zone": "today"}]
    r = create(aapi, bad, title="")
    assert r.status_code == 400 and r.json() == {"error": "invalid_title"}, r.text
    r = create(aapi, bad, reveal_at="not-a-time")
    assert_invalid_questions(r)


# ---------------------------------------------------------------- 구역 순서


@pytest.mark.parametrize(
    "questions",
    [
        ["가", {"text": "나", "zone": "past"}],
        [{"text": "가", "zone": "future"}, {"text": "나", "zone": "past"}],
        [{"text": "가", "zone": "future"}, "나"],
        [{"text": "가", "zone": "present"}, {"text": "나", "zone": "past"}],
        [
            {"text": "가", "zone": "past"},
            {"text": "나", "zone": "future"},
            {"text": "다", "zone": "present"},
        ],
        [{"text": "가", "zone": "future"}, {"text": "나"}],
    ],
    ids=[
        "present-then-past",
        "future-then-past",
        "future-then-string",
        "present-then-past-objects",
        "past-future-present",
        "future-then-missing-zone",
    ],
)
async def test_before_reveal_zones_that_go_down_in_array_order_are_invalid_questions(
    aapi: AnswerApi, auth_db: Any, questions: list[Any]
) -> None:
    token, _ = aapi.login_user()
    before = await dump_database(auth_db)
    assert_invalid_questions(create(aapi, questions, token))
    assert await dump_database(auth_db) == before


def test_zones_that_never_go_down_are_kept_in_array_order_with_positions_1_to_n(
    aapi: AnswerApi,
) -> None:
    qs = [
        {"text": "가", "zone": "past"},
        {"text": "나", "zone": "past"},
        "다",
        {"text": "라", "zone": "present"},
        {"text": "마", "zone": "future"},
        {"text": "바", "zone": "future"},
    ]
    season = created(aapi, qs)
    got = [(q["position"], q["text"], q["zone"]) for q in season["questions"]]
    assert got == [
        (1, "가", "past"),
        (2, "나", "past"),
        (3, "다", "present"),
        (4, "라", "present"),
        (5, "마", "future"),
        (6, "바", "future"),
    ]


def test_contract_example_with_a_reveal_question_in_the_middle_is_201_in_array_order(
    aapi: AnswerApi,
) -> None:
    qs = [
        {"text": "가", "zone": "past"},
        "나",
        {"text": "다", "answer_phase": AFTER, "zone": "past"},
        {"text": "라", "zone": "future"},
    ]
    season = created(aapi, qs)
    got = [(q["position"], q["text"], q["answer_phase"]) for q in season["questions"]]
    assert got == [(1, "가", BEFORE), (2, "나", BEFORE), (3, "다", AFTER), (4, "라", BEFORE)]
    before = [q["zone"] for q in season["questions"] if q["answer_phase"] == BEFORE]
    assert before == ["past", "present", "future"]


def test_q295a_contract_example_gives_the_reveal_question_zone_null(aapi: AnswerApi) -> None:
    qs = [
        {"text": "가", "zone": "past"},
        "나",
        {"text": "다", "answer_phase": AFTER, "zone": "past"},
        {"text": "라", "zone": "future"},
    ]
    season = created(aapi, qs)
    assert [q["zone"] for q in season["questions"]] == ["past", "present", None, "future"]


@pytest.mark.parametrize(
    "zone",
    ["past", "future", "bogus", 7, None],
    ids=["past", "future", "bogus", "int", "null"],
)
def test_q295a_the_zone_key_of_a_reveal_question_object_is_ignored_and_stored_null(
    aapi: AnswerApi, zone: object
) -> None:
    season = created(aapi, ["앞", {"text": "공개일 질문", "answer_phase": AFTER, "zone": zone}])
    assert [q["zone"] for q in season["questions"]] == ["present", None]


@pytest.mark.parametrize(
    "questions",
    [
        [{"text": "뒤", "answer_phase": AFTER}, {"text": "가", "zone": "past"}],
        [{"text": "가", "zone": "future"}, {"text": "뒤", "answer_phase": AFTER}],
        [
            {"text": "가", "zone": "past"},
            {"text": "뒤", "answer_phase": AFTER},
            {"text": "나", "zone": "past"},
            {"text": "뒤2", "answer_phase": AFTER},
            {"text": "다", "zone": "future"},
        ],
    ],
    ids=["reveal-first", "reveal-last", "reveal-between-same-zone"],
)
def test_q295a_reveal_questions_anywhere_do_not_take_part_in_the_zone_order_check(
    aapi: AnswerApi, questions: list[Any]
) -> None:
    season = created(aapi, questions)
    assert [q["position"] for q in season["questions"]] == list(range(1, len(questions) + 1))


def test_a_reveal_question_between_does_not_hide_a_zone_going_down(aapi: AnswerApi) -> None:
    qs = [
        {"text": "가", "zone": "future"},
        {"text": "뒤", "answer_phase": AFTER},
        {"text": "나", "zone": "past"},
    ]
    assert_invalid_questions(create(aapi, qs))


def test_the_zones_are_the_same_in_the_detail_list_and_invite(aapi: AnswerApi) -> None:
    token, _ = aapi.login_user()
    qs = [{"text": "가", "zone": "past"}, "나", {"text": "다", "zone": "future"}]
    r = create(aapi, qs, token)
    assert r.status_code == 201, r.text
    season = r.json()["season"]
    detail = aapi.get_season(token, season["id"]).json()["season"]
    listed = aapi.list_seasons(token).json()["seasons"][0]
    invite = aapi.invite(season["invite_code"]).json()["season"]
    for got in (season, detail, listed, invite):
        assert [q["zone"] for q in got["questions"]] == ["past", "present", "future"]


# ---------------------------------------------------------------- 성질


zone_item = st.one_of(
    st.sampled_from(ZONES).map(lambda z: ("obj", z)),
    st.just(("str", "present")),
    st.just(("none", "present")),
)


def test_a_season_is_created_if_and_only_if_before_reveal_zones_never_go_down(
    aapi: AnswerApi,
) -> None:
    @given(
        items=st.lists(zone_item, min_size=1, max_size=10),
        reveal_at=st.one_of(st.none(), st.integers(0, 10)),
    )
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(items: list[tuple[str, str]], reveal_at: int | None) -> None:
        qs: list[Any] = []
        for i, (kind, zone) in enumerate(items):
            label = f"질문 {i} {uuid.uuid4().hex[:4]}"
            if kind == "obj":
                qs.append({"text": label, "zone": zone})
            elif kind == "str":
                qs.append(label)
            else:
                qs.append({"text": label, "zone": None})
        if reveal_at is not None and len(qs) < 10:
            qs.insert(min(reveal_at, len(qs)), {"text": "공개일 질문", "answer_phase": AFTER})
        ranks = [ZONE_RANK[z] for _, z in items]
        r = create(aapi, qs)
        if ranks != sorted(ranks):
            assert_invalid_questions(r)
            return
        assert r.status_code == 201, r.text
        got = r.json()["season"]["questions"]
        assert [q["position"] for q in got] == list(range(1, len(qs) + 1))
        assert [q["zone"] for q in got if q["answer_phase"] == BEFORE] == [z for _, z in items]

    check()
