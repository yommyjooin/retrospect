"""계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)" → "구역 값", "데이터",
"`SeasonDetail`·`InviteSeason`에 더하는 것 (#295)", `PATCH .../questions/{id}`의 키 묶음,
"관리 엔드포인트 공통"의 쿼리 수, `contracts/answers.md`의 질문 항목 키.

- `SeasonDetail.questions` 항목은 정확히 여덟 키(#737 `added_by_nickname`을 더함, 앞 판 일곱),
  `InviteSeason.questions` 항목은 다섯 키.
  `zone`은 저장된 값이고 보는 사람·공개 전후·닫힌 시즌과 상관없이 같다.
- 공개 뒤 질문의 `zone`은 `null`(❓Q-295a 가정: 이름에 q295a).
- `Question.zone` CHECK: 공개 전 질문은 세 값 중 하나(NULL 안 됨), 공개 뒤 질문은 NULL.
  ORM으로 공개 전 질문을 만들 때 `zone`을 생략하면 `"present"`.
- 키 묶음은 `{"text"}`, `{"archived"}`, `{"zone"}`, `{"text", "zone"}`, `{"zone_index"}` 중 하나.
  그 밖은 `400 invalid_body`. 다른 키(`position` 등)는 묶음을 셀 때 빼고 무시한다.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from functools import partial
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

# isort: split
from tests.acceptance.support import Factory, FakeClock, dump_database
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_season_manage import Manage, assert_error, detail_of
from tests.acceptance.support_zones import ZW, make_zw, move, ok, order, set_zone

SPEC: list[tuple[str, str | None]] = [
    ("A", "past"),
    ("B", "present"),
    ("C", "future"),
    ("R", None),
]
CAP_MANAGE = 8


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> ZW:
    return make_zw(aapi, SPEC)


def zones(questions: list[dict[str, Any]]) -> dict[str, Any]:
    return {q["id"]: q["zone"] for q in questions}


# ---------------------------------------------------------------- 모양


def test_season_detail_questions_have_exactly_eight_keys_and_invite_questions_five(
    aapi: AnswerApi, w: ZW
) -> None:
    detail = detail_of(aapi, w)
    for q in detail["questions"]:
        assert set(q) == {
            "id",
            "position",
            "text",
            "answer_phase",
            "zone",
            "archived",
            "has_answers",
            "added_by_nickname",
        }
        # 시즌 주인이 정한 질문이다(seasons 계약 "질문 보태기 (#737)")
        assert q["added_by_nickname"] is None
    invite = aapi.invite(w.code).json()["season"]
    for q in invite["questions"]:
        assert set(q) == {"id", "position", "text", "answer_phase", "zone"}
    g = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    summary = aapi.summary_ok(g, w.code)["season"]
    for q in summary["questions"]:
        assert set(q) == {"id", "position", "text", "answer_phase", "zone"}


def test_the_zone_is_the_same_for_every_viewer_before_and_after_reveal_and_when_closed(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    want = {w.id_of("A"): "past", w.id_of("B"): "present", w.id_of("C"): "future"}
    g = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    aapi.answer(g, w.code, w.id_of("A"), "답")

    def seen() -> list[dict[str, Any]]:
        return [
            zones(detail_of(aapi, w)["questions"]),
            zones(aapi.list_seasons(w.owner.token).json()["seasons"][0]["questions"]),
            zones(aapi.invite(w.code).json()["season"]["questions"]),
            zones(aapi.summary_ok(g, w.code)["season"]["questions"]),
            zones(aapi.summary_ok(w.owner, w.code)["season"]["questions"]),
        ]

    for got in seen():
        assert {k: v for k, v in got.items() if k in want} == want
    ok(m.close(w.owner.token, w.id))
    for got in seen():
        assert {k: v for k, v in got.items() if k in want} == want
    clock.set(w.reveal_at)
    for p in (w.owner, g):
        aapi.relogin(p)
    for got in seen():
        assert {k: v for k, v in got.items() if k in want} == want


def test_q295a_the_reveal_question_zone_is_null_in_every_response(
    aapi: AnswerApi, clock: FakeClock, w: ZW
) -> None:
    rid = w.id_of("R")
    assert zones(w.season["questions"])[rid] is None
    assert zones(detail_of(aapi, w)["questions"])[rid] is None
    assert zones(aapi.invite(w.code).json()["season"]["questions"])[rid] is None
    clock.set(w.reveal_at)
    aapi.relogin(w.owner)
    assert zones(detail_of(aapi, w)["questions"])[rid] is None
    assert zones(aapi.invite(w.code).json()["season"]["questions"])[rid] is None


def test_q295a_hiding_the_reveal_question_text_before_reveal_leaves_its_zone_null(
    aapi: AnswerApi, w: ZW
) -> None:
    [r] = [
        q for q in aapi.invite(w.code).json()["season"]["questions"] if q["answer_phase"] == AFTER
    ]
    assert (r["text"], r["zone"]) == (None, None)


# ---------------------------------------------------------------- 키 묶음


@pytest.mark.parametrize(
    "body",
    [
        {"zone_index": 1, "zone": "past"},
        {"archived": True, "zone": "past"},
        {"archived": False, "zone": "past"},
        {"archived": True, "zone_index": 1},
        {"archived": True, "text": "글", "zone": "past"},
        {"zone_index": 1, "text": "글", "zone": "past"},
        {},
        {"position": 2},
        {"position": 2, "answer_phase": AFTER},
    ],
    ids=[
        "index-zone",
        "archived-zone",
        "unarchive-zone",
        "archived-index",
        "archived-text-zone",
        "index-text-zone",
        "empty",
        "position-only",
        "position-phase",
    ],
)
async def test_a_body_that_is_not_one_of_the_five_bundles_is_invalid_body(
    m: Manage, w: ZW, auth_db: Any, body: dict[str, Any]
) -> None:
    before = await dump_database(auth_db)
    r = m.patch_question(w.owner.token, w.id, w.id_of("A"), body)
    assert_error(r, 400, "invalid_body")
    assert await dump_database(auth_db) == before


def test_other_keys_are_left_out_when_counting_the_bundle_and_ignored(m: Manage, w: ZW) -> None:
    got = ok(
        m.patch_question(
            w.owner.token, w.id, w.id_of("A"), {"zone": "future", "position": 1, "id": "x"}
        )
    )
    assert order(got, w) == ["B", "C", "A", "R"]
    got = ok(
        m.patch_question(
            w.owner.token, w.id, w.id_of("A"), {"zone_index": 1, "position": 99, "answer_phase": 1}
        )
    )
    assert order(got, w) == ["B", "A", "C", "R"]
    a = next(q for q in got["questions"] if q["id"] == w.id_of("A"))
    assert (a["zone"], a["answer_phase"]) == ("future", BEFORE)


def test_the_answer_phase_key_does_not_turn_an_added_question_into_a_reveal_question(
    m: Manage, w: ZW
) -> None:
    got = ok(
        m.add_question(w.owner.token, w.id, {"text": "새", "zone": "past", "answer_phase": AFTER}),
        201,
    )
    new = next(q for q in got["questions"] if q["text"] == "새")
    assert (new["answer_phase"], new["zone"]) == (BEFORE, "past")


# ---------------------------------------------------------------- 데이터


async def test_the_database_refuses_a_before_reveal_question_without_a_zone_or_with_another_value(
    aapi: AnswerApi, auth_db: Any, w: ZW
) -> None:
    for bad in (None, "today", "Past", ""):
        with pytest.raises(IntegrityError):
            async with auth_db.begin() as conn:
                await conn.execute(
                    text("UPDATE questions SET zone = :z WHERE id = :q"),
                    {"z": bad, "q": uuid.UUID(w.id_of("A"))},
                )
    for good in ("past", "present", "future"):
        async with auth_db.begin() as conn:
            await conn.execute(
                text("UPDATE questions SET zone = :z WHERE id = :q"),
                {"z": good, "q": uuid.UUID(w.id_of("A"))},
            )


async def test_q295a_the_database_refuses_a_zone_on_a_reveal_question(
    aapi: AnswerApi, auth_db: Any, w: ZW
) -> None:
    for bad in ("past", "present", "future"):
        with pytest.raises(IntegrityError):
            async with auth_db.begin() as conn:
                await conn.execute(
                    text("UPDATE questions SET zone = :z WHERE id = :q"),
                    {"z": bad, "q": uuid.UUID(w.id_of("R"))},
                )


async def test_a_before_reveal_question_made_with_the_orm_without_a_zone_is_present(
    aapi: AnswerApi, make: Factory
) -> None:
    token, user_id = aapi.login_user()
    season = await make.season(SimpleNamespace(id=uuid.UUID(user_id)))
    await make.question(season, position=1)
    await make.question(season, position=2, text="뒤", answer_phase=AFTER)
    got = ok(aapi.get_season(token, str(season.id)))
    assert got["questions"][0]["zone"] == "present"


async def test_q295a_a_reveal_question_made_with_the_orm_has_zone_null(
    aapi: AnswerApi, make: Factory
) -> None:
    token, user_id = aapi.login_user()
    season = await make.season(SimpleNamespace(id=uuid.UUID(user_id)))
    await make.question(season, position=1)
    await make.question(season, position=2, text="뒤", answer_phase=AFTER)
    got = ok(aapi.get_season(token, str(season.id)))
    assert [q["zone"] for q in got["questions"]] == ["present", None]


# ---------------------------------------------------------------- 쿼리 수


@pytest.mark.parametrize("size", [1, 10], ids=["small", "large"])
def test_zone_change_and_reorder_take_at_most_8_queries(
    m: Manage, aapi: AnswerApi, size: int
) -> None:
    spec: list[tuple[str, str | None]] = [(f"질문 {i}", "present") for i in range(size)]
    w = make_zw(aapi, [("첫", "past"), *spec[: max(size - 1, 1)]])
    tok = w.owner.token
    first = w.id_of("첫")
    cases: list[tuple[str, Callable[[], httpx.Response], int]] = [
        ("zone", partial(set_zone, m, w, first, "future"), 200),
        ("index", partial(move, m, w, first, 1), 200),
        (
            "text-zone",
            partial(m.patch_question, tok, w.id, first, {"text": "첫 고침", "zone": "past"}),
            200,
        ),
        ("add-zone", partial(m.add_question, tok, w.id, {"text": "더함", "zone": "past"}), 201),
    ]
    for label, call, status in cases:
        with count_queries() as captured:
            r = call()
        assert r.status_code == status, (label, r.text)
        assert len(captured) <= CAP_MANAGE, (label, [c.statement for c in captured])
