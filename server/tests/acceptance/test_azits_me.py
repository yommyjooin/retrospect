"""계약: `docs/architecture/contracts/azits.md` "`GET /me/azit`", "기념품 셈", "`MyKeepsake`",
"순서",
"경계" (#501).

- 응답 키는 정확히 `nickname`, `icon`, `keepsakes`, `bubbles`(#552). 닉네임을 짓기 전이면
  `nickname`·`icon`은 `null`, `bubbles`는 `[]`.
- `keepsakes`는 V의 받은 기념품과 곧 올 기념품. 같은 (`object_type`, 기념품 해)의 받은 기념품이
  있으면
  곧 올 기념품은 없다. 곧 올 기념품의 `reveal_at`은 그 항목의 공개 전 시즌 중 가장 이른 값.
- 기념품 해는 Asia/Seoul. 지운·닫힌·혼자·주인 없는 시즌도 센다. 나만 보는 답과 보관한·지운
  질문의 답은
  근거 답이 아니다. 고정된 시즌은 `clock()`과 상관없이 공개다.
- `sole_answer_id`: 받은 기념품의 근거 답(같은 키의 공개된 시즌들에 걸친 V의 보이는 답)이 정확히
  하나면 그 답 id. 공개 전 시즌의 답은 세지 않는다. `upcoming`은 늘 `null`.
- 순서: `upcoming`(reveal_at 오름차순, 같으면 object_type) 다음 `received`(year 내림차순, 같으면
  object_type).
- 쿼리 수 4 이하(데이터 수와 상관없음, #552에서 3 → 4).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    assert_error,
    assert_unauthorized,
)
from tests.acceptance.support_azits import (
    AzWorld,
    keepsake_pairs,
    my_azit,
    my_azit_ok,
    normalize_my,
)
from tests.acceptance.support_lists import count_queries

DAY = timedelta(days=1)
Y2025 = datetime(2025, 12, 24, 15, 0, tzinfo=UTC)
Y2026 = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)


@pytest.fixture
def w(aapi: AnswerApi, make: Factory, auth_db: Any) -> AzWorld:
    return AzWorld(aapi, make, auth_db)


def got(w: AzWorld, p: Any) -> list[dict[str, Any]]:
    return normalize_my(my_azit_ok(w.api, p)["keepsakes"])


# ---------------------------------------------------------------- 모양·인증


def test_my_azit_without_a_nickname_has_null_nickname_and_icon_and_no_keepsakes(
    aapi: AnswerApi,
) -> None:
    token, _ = aapi.login_user()
    r = my_azit(aapi, token)
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": None, "icon": None, "keepsakes": [], "bubbles": []}


def test_my_azit_has_exactly_the_contract_keys_and_my_nickname_and_icon(aapi: AnswerApi) -> None:
    me = aapi.person("내아지트Ab")
    body = my_azit_ok(aapi, me)
    assert set(body) == {"nickname", "icon", "keepsakes", "bubbles"}
    assert body["nickname"] == me.nickname
    assert body["icon"] == me.icon
    assert body["keepsakes"] == []


async def test_my_azit_shows_the_nickname_after_a_change(aapi: AnswerApi) -> None:
    me = aapi.person("바뀔이름")
    r = aapi.put_nickname(me.token, {"nickname": "  바뀐  이름  "})
    assert r.status_code == 200, r.text
    assert my_azit_ok(aapi, me)["nickname"] == "바뀐 이름"


async def test_my_keepsake_has_exactly_the_contract_keys(w: AzWorld) -> None:
    me = w.person("키")
    await w.season("past", None, Y2026)
    await w.season("future", None, w.now + 3 * DAY)
    await w.answer("past", 0, me)
    await w.answer("future", 0, me)
    items = my_azit_ok(w.api, me)["keepsakes"]
    assert [set(i) for i in items] == [
        {"object_type", "year", "state", "reveal_at", "sole_answer_id"}
    ] * 2


def test_my_azit_without_a_token_is_401(aapi: AnswerApi) -> None:
    assert_unauthorized(my_azit(aapi, None))
    assert_unauthorized(my_azit(aapi, None, authorization="Basic eDp5"))
    assert_unauthorized(my_azit(aapi, "unknownTokenUnknownToken0123"))


def test_my_azit_with_an_expired_session_is_401(aapi: AnswerApi) -> None:
    me = aapi.person("만료")
    aapi.clock.advance(timedelta(days=30))
    assert_unauthorized(my_azit(aapi, me.token))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_my_azit_with_a_naive_clock_is_503_and_without_a_token_401(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory
) -> None:
    me = aapi.person("나이브")
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_error(my_azit(naive, me.token), 503, "unavailable")
    assert_unauthorized(my_azit(naive, None))


async def test_my_azit_ignores_other_query_names(w: AzWorld) -> None:
    me = w.person("쿼리")
    await w.season("s", None, Y2026)
    await w.answer("s", 0, me)
    plain = my_azit(w.api, me.token)
    odd = my_azit(w.api, me.token, query="limit=0&cursor=&x=1")
    assert plain.status_code == odd.status_code == 200
    assert plain.json() == odd.json()


# ---------------------------------------------------------------- received / upcoming


async def test_a_visible_answer_in_a_revealed_season_is_a_received_keepsake(w: AzWorld) -> None:
    me = w.person("받음")
    await w.season("s", None, Y2026)
    a = await w.answer("s", 0, me)
    assert got(w, me) == [
        {
            "object_type": "tree",
            "year": 2026,
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": a.id,
        }
    ]


async def test_answers_only_in_an_unrevealed_season_make_an_upcoming_keepsake(w: AzWorld) -> None:
    me = w.person("곧")
    t = await w.season("t", None, datetime(2031, 12, 24, 15, 0, tzinfo=UTC))
    await w.answer("t", 0, me)
    assert got(w, me) == [
        {
            "object_type": "tree",
            "year": 2031,
            "state": "upcoming",
            "reveal_at": t.reveal_at,
            "sole_answer_id": None,
        }
    ]


async def test_a_received_keepsake_hides_the_upcoming_one_of_the_same_year(w: AzWorld) -> None:
    me = w.person("같은해")
    now = w.now
    await w.season("open", None, now - DAY)
    await w.season("later", None, now + DAY)
    a = await w.answer("open", 0, me)
    await w.answer("later", 0, me)
    assert got(w, me) == [
        {
            "object_type": "tree",
            "year": 2031,
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": a.id,
        }
    ]


async def test_two_unrevealed_seasons_of_one_year_make_one_upcoming_with_the_earlier_reveal(
    w: AzWorld,
) -> None:
    me = w.person("이른")
    now = w.now
    await w.season("late", None, now + 9 * DAY)
    early = await w.season("early", None, now + 2 * DAY)
    await w.answer("late", 0, me)
    await w.answer("early", 0, me)
    items = got(w, me)
    assert len(items) == 1
    assert items[0]["state"] == "upcoming"
    assert items[0]["reveal_at"] == early.reveal_at


async def test_the_keepsake_turns_received_exactly_at_reveal_at(w: AzWorld) -> None:
    me = w.person("경계")
    reveal = w.now + DAY
    await w.season("s", None, reveal)
    a = await w.answer("s", 0, me)
    w.api.clock.set(reveal - ONE_US)
    assert [(i["state"], i["reveal_at"]) for i in got(w, me)] == [("upcoming", reveal)]
    w.api.clock.set(reveal)
    assert got(w, me) == [
        {
            "object_type": "tree",
            "year": 2031,
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": a.id,
        }
    ]


async def test_a_fixed_season_is_received_even_before_its_reveal_at(w: AzWorld) -> None:
    me = w.person("고정")
    await w.season("s", None, w.now + 5 * DAY, fixed=True)
    await w.answer("s", 0, me)
    assert keepsake_pairs(got(w, me), "received") == [("tree", 2031)]
    assert keepsake_pairs(got(w, me), "upcoming") == []


@pytest.mark.parametrize(
    ("reveal_at", "year"),
    [
        pytest.param(datetime(2026, 12, 31, 15, 0, tzinfo=UTC), 2027, id="seoul-new-year"),
        pytest.param(datetime(2026, 12, 31, 14, 59, 59, 999999, tzinfo=UTC), 2026, id="1us-before"),
        pytest.param(datetime(2026, 1, 1, 0, 0, tzinfo=UTC), 2026, id="utc-new-year"),
        pytest.param(datetime(2025, 12, 31, 15, 0, tzinfo=UTC), 2026, id="seoul-2026"),
    ],
)
async def test_the_keepsake_year_is_counted_in_asia_seoul(
    w: AzWorld, reveal_at: datetime, year: int
) -> None:
    me = w.person("서울")
    await w.season("s", None, reveal_at)
    await w.answer("s", 0, me)
    assert keepsake_pairs(got(w, me)) == [("tree", year)]


async def test_the_upcoming_keepsake_year_is_counted_in_asia_seoul(w: AzWorld) -> None:
    me = w.person("서울곧")
    await w.season("a", None, datetime(2031, 12, 31, 15, 0, tzinfo=UTC))
    await w.season("b", None, datetime(2031, 12, 31, 14, 59, 59, 999999, tzinfo=UTC))
    await w.answer("a", 0, me)
    await w.answer("b", 0, me)
    items = got(w, me)
    assert [(i["year"], i["state"]) for i in items] == [(2031, "upcoming"), (2032, "upcoming")]


# ---------------------------------------------------------------- 어떤 시즌·답을 세나


@pytest.mark.parametrize(
    "kind",
    ["deleted", "closed", "solo", "ownerless", "solo-and-deleted"],
)
async def test_deleted_closed_solo_and_ownerless_seasons_still_count(w: AzWorld, kind: str) -> None:
    me = w.person("셈")
    options: dict[str, dict[str, Any]] = {
        "deleted": {"deleted": True},
        "closed": {"closed": True},
        "solo": {"visibility": "private"},
        "ownerless": {"ownerless": True},
        "solo-and-deleted": {"visibility": "private", "deleted": True},
    }
    flags = options[kind]
    owner = me if flags.get("visibility") == "private" else None
    await w.season("s", owner, Y2025, **flags)
    a = await w.answer("s", 0, me)
    items = got(w, me)
    assert keepsake_pairs(items) == [("tree", 2025)]
    assert items[0]["sole_answer_id"] == a.id


async def test_a_private_answer_is_not_a_ground_answer(w: AzWorld) -> None:
    me = w.person("나만")
    await w.season("s", None, Y2026)
    await w.season("t", None, w.now + DAY)
    await w.answer("s", 0, me, private=True)
    await w.answer("t", 0, me, private=True)
    assert got(w, me) == []


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_answers_on_archived_or_deleted_questions_are_not_ground_answers(
    w: AzWorld, state: str
) -> None:
    me = w.person("보관")
    await w.season("s", None, Y2026, states=[state, "visible"])
    await w.season("t", None, w.now + DAY, states=[state])
    await w.answer("s", 0, me)
    await w.answer("t", 0, me)
    assert got(w, me) == []


async def test_other_accounts_answers_do_not_make_my_keepsakes(w: AzWorld) -> None:
    me, other = w.person("나"), w.person("남")
    await w.season("s", me, Y2026)
    await w.answer("s", 0, other)
    assert got(w, me) == []
    assert keepsake_pairs(got(w, other)) == [("tree", 2026)]


async def test_seasons_without_my_answers_do_not_count_even_if_i_own_them(w: AzWorld) -> None:
    me, other = w.person("주인"), w.person("참여")
    await w.season("s", me, Y2026)
    await w.season("t", me, w.now + DAY)
    await w.answer("s", 0, other)
    await w.answer("t", 0, other)
    assert got(w, me) == []


# ---------------------------------------------------------------- sole_answer_id


async def test_sole_answer_id_is_the_only_ground_answer_of_that_keepsake(w: AzWorld) -> None:
    me = w.person("하나")
    await w.season("s", None, Y2026)
    a = await w.answer("s", 0, me)
    await w.answer("s", 1, me, private=True)  # 나만 보는 답은 세지 않는다
    assert got(w, me)[0]["sole_answer_id"] == a.id


async def test_sole_answer_id_is_null_with_two_visible_answers_in_one_season(w: AzWorld) -> None:
    me = w.person("둘")
    await w.season("s", None, Y2026)
    await w.answer("s", 0, me)
    await w.answer("s", 1, me)
    items = got(w, me)
    assert keepsake_pairs(items) == [("tree", 2026)]
    assert items[0]["sole_answer_id"] is None


async def test_sole_answer_id_is_null_with_another_answer_in_another_season_of_that_year(
    w: AzWorld,
) -> None:
    me = w.person("딴시즌")
    await w.season("s", None, Y2026)
    await w.season("s2", None, Y2026 + timedelta(hours=3), visibility="private", deleted=True)
    await w.answer("s", 0, me)
    await w.answer("s2", 0, me)
    items = got(w, me)
    assert keepsake_pairs(items) == [("tree", 2026)]
    assert items[0]["sole_answer_id"] is None


async def test_sole_answer_id_ignores_answers_in_unrevealed_seasons_of_the_same_year(
    w: AzWorld,
) -> None:
    me = w.person("공개전")
    now = w.now
    await w.season("open", None, now - DAY)
    await w.season("later", None, now + DAY)
    a = await w.answer("open", 0, me)
    await w.answer("later", 0, me)
    await w.answer("later", 1, me)
    items = got(w, me)
    assert len(items) == 1
    assert items[0]["sole_answer_id"] == a.id


async def test_sole_answer_id_ignores_answers_of_another_year_or_object_type(w: AzWorld) -> None:
    me = w.person("딴해")
    await w.season("y26", None, Y2026)
    await w.season("y25", None, Y2025)
    await w.season("wreath", None, Y2026, object_type="wreath")
    a26 = await w.answer("y26", 0, me)
    a25 = await w.answer("y25", 0, me)
    aw = await w.answer("wreath", 0, me)
    assert got(w, me) == [
        {
            "object_type": "tree",
            "year": 2026,
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": a26.id,
        },
        {
            "object_type": "wreath",
            "year": 2026,
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": aw.id,
        },
        {
            "object_type": "tree",
            "year": 2025,
            "state": "received",
            "reveal_at": None,
            "sole_answer_id": a25.id,
        },
    ]


async def test_sole_answer_id_of_an_upcoming_keepsake_is_always_null(w: AzWorld) -> None:
    me = w.person("곧하나")
    await w.season("t", None, w.now + DAY)
    await w.answer("t", 0, me)
    items = got(w, me)
    assert items[0]["state"] == "upcoming"
    assert items[0]["sole_answer_id"] is None


async def test_deleting_the_only_ground_answer_of_a_solo_season_removes_the_keepsake(
    w: AzWorld,
) -> None:
    me = w.person("혼자")
    await w.season("solo", me, Y2026, visibility="private")
    a = await w.answer("solo", 0, me)
    items = got(w, me)
    assert items[0]["sole_answer_id"] == a.id
    r = w.api.delete_answer(me.token, a.id)
    assert r.status_code == 204, r.text
    assert got(w, me) == []


async def test_deleting_one_of_two_ground_answers_keeps_the_keepsake_and_names_the_other(
    w: AzWorld,
) -> None:
    me = w.person("남은하나")
    await w.season("solo", me, Y2026, visibility="private")
    a = await w.answer("solo", 0, me)
    b = await w.answer("solo", 1, me)
    assert got(w, me)[0]["sole_answer_id"] is None
    assert w.api.delete_answer(me.token, a.id).status_code == 204
    assert got(w, me)[0]["sole_answer_id"] == b.id


# ---------------------------------------------------------------- 순서


async def test_upcoming_come_first_by_reveal_at_then_received_by_year_descending(
    w: AzWorld,
) -> None:
    me = w.person("순서")
    now = w.now
    same = now + 4 * DAY
    await w.season("u1", None, now + 6 * DAY, object_type="tree")
    await w.season("u2", None, same, object_type="wreath")
    await w.season("u3", None, same, object_type="star")
    await w.season("r1", None, datetime(2024, 12, 24, tzinfo=UTC), object_type="tree")
    await w.season("r2", None, Y2026, object_type="wreath")
    await w.season("r3", None, Y2026, object_type="bell")
    await w.season("r4", None, Y2025, object_type="tree")
    for name in ("u1", "u2", "u3", "r1", "r2", "r3", "r4"):
        await w.answer(name, 0, me)
    items = got(w, me)
    assert [(i["state"], i["object_type"], i["year"]) for i in items] == [
        ("upcoming", "star", 2031),
        ("upcoming", "wreath", 2031),
        ("upcoming", "tree", 2031),
        ("received", "bell", 2026),
        ("received", "wreath", 2026),
        ("received", "tree", 2025),
        ("received", "tree", 2024),
    ]
    assert items == w.my(me)


# ---------------------------------------------------------------- 쿼리 수


@pytest.mark.parametrize("size", [0, 1, 12], ids=["empty", "one", "many"])
async def test_my_azit_runs_at_most_four_queries_whatever_the_data_size(
    w: AzWorld, size: int
) -> None:
    me = w.person("쿼리수")
    for i in range(size):
        name = f"s{i}"
        reveal = Y2025 + timedelta(days=200 * i) if i % 3 else w.now + timedelta(days=1 + i)
        await w.season(name, None, reveal, object_type=("tree", "wreath")[i % 2])
        await w.answer(name, 0, me)
        await w.answer(name, 1, me, private=bool(i % 2))
    with count_queries() as captured:
        r = my_azit(w.api, me.token)
    assert r.status_code == 200, r.text
    assert len(captured) <= 4, [c.statement for c in captured]
    assert normalize_my(r.json()["keepsakes"]) == w.my(me)
