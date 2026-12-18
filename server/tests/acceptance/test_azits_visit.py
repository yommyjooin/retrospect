"""계약: `docs/architecture/contracts/azits.md` "`GET /azits/{nickname}`" 성공(`200`), "함께한
시즌",
"기념품 셈", "경계" (#501).

- 응답 키는 정확히 `nickname`, `icon`, `keepsakes`, `seasons`, `next_cursor`, `bubbles`(#552).
  `JointSeason` 키는
  정확히
  `title`, `reveal_at`, `invite_code`(보여주는 형).
- `seasons`: 함께한 시즌(혼자 시즌 아님, 지운 시즌 아님, 공개됨, V와 O가 둘 다 볼 수 있는 계정).
  `reveal_at` 내림차순, 같으면 `Season.id` 내림차순. 페이지 나누기는 answers 계약과 같다.
- `keepsakes`: O의 받은 기념품만, `state` `"received"`, `reveal_at` `null`. 페이지와 상관없이 늘
  전부.
  같은 DB·`clock()`에서 O의 `GET /me/azit`의 `received` 항목과 (`object_type`, `year`)
  목록·순서가 같다.
- 대소문자·띄어쓰기·전각만 다른 경로도 같은 아지트. 응답 `nickname`은 O가 저장한 모양.
- 쿼리 수 6 이하(함께한 시즌·답·기념품·말풍선 수와 상관없음, #552에서 5 → 6).
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    assert_error,
)
from tests.acceptance.support_azits import (
    AzWorld,
    azit,
    azit_all,
    azit_ok,
    fullwidth,
    joint_view,
    keepsake_pairs,
    my_azit_ok,
    seasons_view,
)
from tests.acceptance.support_lists import count_queries

DAY = timedelta(days=1)
Y2024 = datetime(2024, 12, 24, 15, 0, tzinfo=UTC)
Y2025 = datetime(2025, 12, 24, 15, 0, tzinfo=UTC)
Y2026 = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)


@pytest.fixture
def w(aapi: AnswerApi, make: Factory, auth_db: Any) -> AzWorld:
    return AzWorld(aapi, make, auth_db)


def titles(items: list[dict[str, Any]]) -> list[str]:
    return [s["title"] for s in items]


async def shared(w: AzWorld, name: str, v: Any, o: Any, reveal: datetime, **kw: Any) -> Any:
    """V와 O가 둘 다 보이는 답을 단 시즌(남의 주인)."""
    s = await w.season(name, None, reveal, **kw)
    await w.answer(name, 0, v)
    await w.answer(name, 1, o)
    return s


# ---------------------------------------------------------------- 모양


async def test_a_shared_revealed_season_gives_200_with_exactly_the_contract_keys(
    w: AzWorld,
) -> None:
    v, o = w.person("보는"), w.person("주인")
    s = await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert set(body) == {"nickname", "icon", "keepsakes", "seasons", "next_cursor", "bubbles"}
    assert body["nickname"] == o.nickname
    assert body["icon"] == o.icon
    assert body["keepsakes"] == [
        {"object_type": "tree", "year": 2026, "state": "received", "reveal_at": None}
    ]
    assert body["seasons"] == [
        {"title": s.title, "reveal_at": body["seasons"][0]["reveal_at"], "invite_code": s.display}
    ]
    assert seasons_view(body["seasons"]) == [joint_view(s)]
    assert set(body["seasons"][0]) == {"title", "reveal_at", "invite_code"}
    assert body["next_cursor"] is None


async def test_the_body_has_no_account_ids_season_ids_or_answer_bodies(w: AzWorld) -> None:
    v, o = w.person("아이디"), w.person("없음")
    s = await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    r = azit(w.api, v.token, o.nickname)
    assert r.status_code == 200
    for value in (v.user_id, o.user_id, s.id, *(a.id for a in w.answers)):
        assert value not in r.text
    for a in w.answers:
        assert a.body not in r.text


# ---------------------------------------------------------------- 함께한 시즌 정의


async def test_an_owner_without_answers_shares_the_season_with_a_participant_both_ways(
    w: AzWorld,
) -> None:
    v, o = w.person("참여자"), w.person("주인답없음")
    s1 = await w.season("o-owns", o, Y2026)
    await w.answer("o-owns", 0, v)
    s2 = await w.season("v-owns", v, Y2025)
    await w.answer("v-owns", 0, o)
    assert o.nickname is not None and v.nickname is not None
    assert titles(azit_ok(w.api, v, o.nickname)["seasons"]) == [s1.title, s2.title]
    assert titles(azit_ok(w.api, o, v.nickname)["seasons"]) == [s1.title, s2.title]


async def test_a_closed_season_is_a_joint_season(w: AzWorld) -> None:
    v, o = w.person("닫힘보는"), w.person("닫힘주인")
    s = await shared(w, "s", v, o, Y2026, closed=True)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert titles(body["seasons"]) == [s.title]
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2026)]


async def test_an_ownerless_season_is_joint_when_both_are_participants(w: AzWorld) -> None:
    v, o = w.person("주인없는"), w.person("시즌")
    s = await shared(w, "s", v, o, Y2026, ownerless=True)
    assert o.nickname is not None
    assert titles(azit_ok(w.api, v, o.nickname)["seasons"]) == [s.title]


async def test_a_fixed_season_is_joint_before_its_reveal_at(w: AzWorld) -> None:
    v, o = w.person("고정보는"), w.person("고정주인")
    s = await shared(w, "s", v, o, w.now + 5 * DAY, fixed=True)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert titles(body["seasons"]) == [s.title]
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2031)]


async def test_a_season_becomes_joint_exactly_at_reveal_at(w: AzWorld) -> None:
    v, o = w.person("경계보는"), w.person("경계주인")
    anchor = await shared(w, "anchor", v, o, Y2024)
    reveal = w.now + DAY
    s = await shared(w, "s", v, o, reveal)
    assert o.nickname is not None
    w.api.clock.set(reveal - ONE_US)
    body = azit_ok(w.api, v, o.nickname)
    assert titles(body["seasons"]) == [anchor.title]
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2024)]
    w.api.clock.set(reveal)
    body = azit_ok(w.api, v, o.nickname)
    assert titles(body["seasons"]) == [s.title, anchor.title]
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2031), ("tree", 2024)]


@pytest.mark.parametrize(
    "kind",
    [
        "solo",
        "deleted",
        "unrevealed",
        "o-only-private",
        "o-only-archived",
        "o-only-deleted-question",
        "v-only-private",
    ],
)
async def test_seasons_that_are_not_joint_are_not_listed(w: AzWorld, kind: str) -> None:
    v, o = w.person("아님보는"), w.person("아님주인")
    anchor = await shared(w, "anchor", v, o, Y2024)
    if kind in ("solo", "deleted", "unrevealed"):
        options: dict[str, dict[str, Any]] = {
            "solo": {"visibility": "private"},
            "deleted": {"deleted": True},
            "unrevealed": {},
        }
        flags = options[kind]
        reveal = w.now + DAY if kind == "unrevealed" else Y2026
        owner = o if kind == "solo" else None
        await w.season("x", owner, reveal, **flags)
        await w.answer("x", 0, v)
        await w.answer("x", 1, o)
    else:
        states = {
            "o-only-archived": ["visible", "archived"],
            "o-only-deleted-question": ["visible", "deleted"],
        }.get(kind, ["visible", "visible"])
        await w.season("x", None, Y2026, states=states)
        await w.answer("x", 0, v, private=kind == "v-only-private")
        await w.answer("x", 1, o, private=kind == "o-only-private")
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert titles(body["seasons"]) == [anchor.title]
    assert [joint_view(s) for s in w.joint(v, o)] == seasons_view(body["seasons"])


async def test_solo_deleted_and_unrevealed_seasons_still_count_for_the_owners_keepsakes(
    w: AzWorld,
) -> None:
    v, o = w.person("셈보는"), w.person("셈주인")
    await shared(w, "anchor", v, o, Y2024)
    await w.season("solo", o, Y2025, visibility="private")
    await w.answer("solo", 0, o)
    await w.season("gone", None, Y2026, deleted=True, object_type="wreath")
    await w.answer("gone", 0, o)
    await w.season("later", None, w.now + DAY)
    await w.answer("later", 0, o)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert keepsake_pairs(body["keepsakes"]) == [
        ("wreath", 2026),
        ("tree", 2025),
        ("tree", 2024),
    ]
    mine = my_azit_ok(w.api, o)["keepsakes"]
    assert keepsake_pairs(mine, "upcoming") == [("tree", 2031)]
    assert keepsake_pairs(mine, "received") == keepsake_pairs(body["keepsakes"])


@pytest.mark.parametrize("kind", ["private", "archived", "deleted-question"])
async def test_private_answers_and_answers_on_hidden_questions_do_not_count_for_the_visitor(
    w: AzWorld, kind: str
) -> None:
    v, o = w.person("근거아님보는"), w.person("근거아님주인")
    await shared(w, "anchor", v, o, Y2024)
    states = {"archived": ["archived"], "deleted-question": ["deleted"]}.get(kind, ["visible"])
    await w.season("x", None, Y2026, states=states, object_type="bell")
    await w.answer("x", 0, o, private=kind == "private")
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2024)]
    assert keepsake_pairs(my_azit_ok(w.api, o)["keepsakes"]) == [("tree", 2024)]


async def test_the_owners_upcoming_keepsake_is_not_in_the_visitors_view(w: AzWorld) -> None:
    v, o = w.person("곧보는"), w.person("곧주인")
    await shared(w, "anchor", v, o, Y2024)
    t = await w.season("t2027", None, datetime(2031, 12, 31, 15, 0, tzinfo=UTC))
    await w.answer("t2027", 0, o)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2024)]
    assert all(k["state"] == "received" and k["reveal_at"] is None for k in body["keepsakes"])
    mine = my_azit_ok(w.api, o)["keepsakes"]
    assert [(k["state"], k["year"]) for k in mine] == [("upcoming", 2032), ("received", 2024)]
    assert mine[0]["reveal_at"] is not None
    assert datetime.fromisoformat(mine[0]["reveal_at"]) == t.reveal_at


async def test_received_and_unrevealed_of_the_same_year_show_one_received_keepsake(
    w: AzWorld,
) -> None:
    v, o = w.person("둘보는"), w.person("둘주인")
    now = w.now
    await shared(w, "open", v, o, now - DAY)
    await w.season("later", None, now + DAY)
    await w.answer("later", 0, o)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2031)]
    assert keepsake_pairs(my_azit_ok(w.api, o)["keepsakes"]) == [("tree", 2031)]


async def test_the_owners_keepsakes_count_seasons_the_visitor_did_not_share(w: AzWorld) -> None:
    v, o, x = w.person("같이"), w.person("주인"), w.person("딴사람")
    await shared(w, "anchor", v, o, Y2026)
    await w.season("ox", x, Y2025, object_type="wreath")
    await w.answer("ox", 0, o)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2026), ("wreath", 2025)]
    assert len(body["seasons"]) == 1


async def test_when_the_visitor_leaves_the_season_it_drops_out_and_then_404(w: AzWorld) -> None:
    v, o = w.person("떠남"), w.person("남음")
    s1 = await shared(w, "s1", v, o, Y2026)
    s2 = await shared(w, "s2", v, o, Y2025)
    assert o.nickname is not None
    assert titles(azit_ok(w.api, v, o.nickname)["seasons"]) == [s1.title, s2.title]
    v_s1 = next(a for a in w.answers if a.season == "s1" and a.user_id == v.user_id)
    await w.set_private(v_s1, True)
    assert titles(azit_ok(w.api, v, o.nickname)["seasons"]) == [s2.title]
    v_s2 = next(a for a in w.answers if a.season == "s2" and a.user_id == v.user_id)
    await w.set_private(v_s2, True)
    assert_error(azit(w.api, v.token, o.nickname), 404, "not_found")


# ---------------------------------------------------------------- 순서·페이지


async def test_joint_seasons_are_ordered_by_reveal_at_then_id_descending(w: AzWorld) -> None:
    v, o = w.person("순서보는"), w.person("순서주인")
    for i, reveal in enumerate([Y2025, Y2026, Y2026, Y2024, Y2026, Y2025]):
        await shared(w, f"s{i}", v, o, reveal)
    expected = w.joint(v, o)
    assert len(expected) == 6
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert seasons_view(body["seasons"]) == [joint_view(s) for s in expected]
    same = [s for s in expected if s.reveal_at == Y2026]
    assert [s.id for s in same] == sorted((s.id for s in same), reverse=True)


async def test_limit_one_walks_three_joint_seasons_once_each_in_order(w: AzWorld) -> None:
    v, o = w.person("한장"), w.person("씩")
    for i, reveal in enumerate([Y2025, Y2026, Y2024]):
        await shared(w, f"s{i}", v, o, reveal)
    assert o.nickname is not None
    pages: list[dict[str, Any]] = []
    cursor: str | None = None
    while True:
        body = azit_ok(w.api, v, o.nickname, limit=1, cursor=cursor)
        pages.append(body)
        cursor = body["next_cursor"]
        if cursor is None:
            break
        assert len(pages) < 10
    assert [len(p["seasons"]) for p in pages] == [1, 1, 1]
    assert pages[-1]["next_cursor"] is None
    got = [s for p in pages for s in p["seasons"]]
    assert seasons_view(got) == [joint_view(s) for s in w.joint(v, o)]
    assert all(p["keepsakes"] == pages[0]["keepsakes"] for p in pages)
    assert keepsake_pairs(pages[0]["keepsakes"]) == [("tree", 2026), ("tree", 2025), ("tree", 2024)]


@pytest.mark.parametrize("limit", [None, 1, 2, 3, 4, 100])
async def test_paging_returns_every_joint_season_once_for_any_limit(
    w: AzWorld, limit: int | None
) -> None:
    v, o = w.person("페이지"), w.person("나눔")
    for i in range(4):
        await shared(w, f"s{i}", v, o, Y2024 + timedelta(days=97 * i))
    await w.season("not", None, Y2026)
    await w.answer("not", 0, o)
    assert o.nickname is not None
    seasons, first = azit_all(w.api, v, o.nickname, limit=limit)
    assert seasons_view(seasons) == [joint_view(s) for s in w.joint(v, o)]
    assert first["keepsakes"] == [
        {k: d[k] for k in ("object_type", "year", "state", "reveal_at")} for d in w.received(o)
    ]


async def test_an_exactly_full_last_page_has_a_null_next_cursor(w: AzWorld) -> None:
    v, o = w.person("꽉찬"), w.person("페이지")
    for i in range(2):
        await shared(w, f"s{i}", v, o, Y2024 + timedelta(days=i))
    assert o.nickname is not None
    assert azit_ok(w.api, v, o.nickname, limit=2)["next_cursor"] is None
    first = azit_ok(w.api, v, o.nickname, limit=1)
    assert first["next_cursor"] is not None
    second = azit_ok(w.api, v, o.nickname, limit=1, cursor=first["next_cursor"])
    assert second["next_cursor"] is None


async def test_a_cursor_past_the_end_of_joint_seasons_gives_200_with_no_seasons(
    w: AzWorld,
) -> None:
    v, o = w.person("끝너머"), w.person("커서")
    s0 = await shared(w, "s0", v, o, Y2026)
    s1 = await shared(w, "s1", v, o, Y2025)
    s2 = await shared(w, "s2", v, o, Y2024)
    assert o.nickname is not None
    page = azit_ok(w.api, v, o.nickname, limit=2)
    assert titles(page["seasons"]) == [s0.title, s1.title]
    await w.set_deleted(s2)
    body = azit_ok(w.api, v, o.nickname, cursor=page["next_cursor"])
    assert body["seasons"] == []
    assert body["next_cursor"] is None
    assert body["nickname"] == o.nickname
    assert keepsake_pairs(body["keepsakes"]) == [("tree", 2026), ("tree", 2025), ("tree", 2024)]


async def test_a_cursor_holds_only_a_position_and_works_for_another_nickname(
    w: AzWorld,
) -> None:
    v, o1, o2 = w.person("위치"), w.person("하나"), w.person("둘")
    a = await shared(w, "a", v, o1, Y2025 + timedelta(days=100))
    await shared(w, "b", v, o1, Y2024)
    c = await shared(w, "c", v, o2, Y2026)
    d = await shared(w, "d", v, o2, Y2025)
    e = await shared(w, "e", v, o2, Y2024 + timedelta(days=1))
    assert o1.nickname is not None and o2.nickname is not None
    first = azit_ok(w.api, v, o1.nickname, limit=1)
    assert titles(first["seasons"]) == [a.title]
    other = azit_ok(w.api, v, o2.nickname, cursor=first["next_cursor"])
    # o2의 함께한 시즌 중 a(2025-12-24 + 100일)보다 뒤에 오는 것만
    assert titles(other["seasons"]) == [d.title, e.title]
    assert c.title not in titles(other["seasons"])


@pytest.mark.parametrize(
    "limit",
    [
        pytest.param("", id="empty"),
        pytest.param("0", id="zero"),
        pytest.param("101", id="101"),
        pytest.param("-1", id="minus"),
        pytest.param("+5", id="plus"),
        pytest.param(" 5", id="space"),
        pytest.param("5.0", id="decimal"),
        pytest.param("abc", id="text"),
    ],
)
async def test_a_bad_limit_is_400_invalid_limit(w: AzWorld, limit: str) -> None:
    v, o = w.person("리밋"), w.person("틀림")
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    assert_error(azit(w.api, v.token, o.nickname, limit=limit), 400, "invalid_limit")


async def test_limit_bounds_and_leading_zero_are_accepted(w: AzWorld) -> None:
    v, o = w.person("리밋범위"), w.person("맞음")
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    for limit in ("1", "100", "05", "050"):
        assert azit(w.api, v.token, o.nickname, limit=limit).status_code == 200, limit
    r = azit(w.api, v.token, o.nickname, query="limit=1&limit=2")
    assert_error(r, 400, "invalid_limit")


@pytest.mark.parametrize(
    "query",
    [
        pytest.param("cursor=", id="empty"),
        pytest.param("cursor=" + "A" * 201, id="201-chars"),
        pytest.param("cursor=AAAA&cursor=BBBB", id="twice"),
    ],
)
async def test_a_bad_cursor_is_400_invalid_cursor(w: AzWorld, query: str) -> None:
    v, o = w.person("커서"), w.person("틀림")
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    assert_error(azit(w.api, v.token, o.nickname, query=query), 400, "invalid_cursor")


async def test_other_query_names_are_ignored(w: AzWorld) -> None:
    v, o = w.person("무시"), w.person("쿼리")
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    plain = azit(w.api, v.token, o.nickname)
    odd = azit(w.api, v.token, o.nickname, query="foo=bar&question_id=x")
    assert plain.status_code == odd.status_code == 200
    assert plain.json() == odd.json()


# ---------------------------------------------------------------- 닉네임 모양


async def test_case_spacing_and_fullwidth_variants_open_the_same_azit(w: AzWorld) -> None:
    v = w.person("변형")
    o = w.api.person("Az Gini" + secrets.token_hex(2))
    s = await shared(w, "s", v, o, Y2026)
    stored = o.nickname
    assert stored is not None and " " in stored
    variants = [
        stored,
        stored.upper(),
        stored.lower(),
        stored.replace(" ", ""),
        stored.replace(" ", "   "),
        "  " + stored + "  ",
        stored.replace(" ", "　"),
        fullwidth(stored),
        fullwidth(stored.upper()),
    ]
    bodies = [azit_ok(w.api, v, name) for name in variants]
    for name, body in zip(variants, bodies, strict=True):
        assert body == bodies[0], name
        assert body["nickname"] == stored, name
        assert titles(body["seasons"]) == [s.title], name


async def test_the_response_nickname_is_the_owners_stored_form(w: AzWorld) -> None:
    v = w.person("저장")
    o = w.api.person("포근한 털실" + secrets.token_hex(2))
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname.replace(" ", ""))
    assert body["nickname"] == o.nickname


async def test_after_a_rename_the_new_nickname_opens_the_azit(w: AzWorld) -> None:
    v, o = w.person("새이름보는"), w.person("옛이름")
    await shared(w, "s", v, o, Y2026)
    old = o.nickname
    assert old is not None
    new = "새이름" + secrets.token_hex(3)
    r = w.api.put_nickname(o.token, {"nickname": new})
    assert r.status_code == 200, r.text
    assert_error(azit(w.api, v.token, old), 404, "not_found")
    assert azit_ok(w.api, v, new)["nickname"] == new


# ---------------------------------------------------------------- 쿼리 수


@pytest.mark.parametrize("size", [1, 8], ids=["one", "many"])
async def test_a_visit_runs_at_most_six_queries_whatever_the_data_size(
    w: AzWorld, size: int
) -> None:
    v, o = w.person("쿼리수"), w.person("주인")
    for i in range(size):
        await shared(w, f"s{i}", v, o, Y2024 + timedelta(days=40 * i), closed=bool(i % 2))
        await w.season(f"o{i}", None, Y2024 + timedelta(days=50 * i), object_type="wreath")
        await w.answer(f"o{i}", 0, o)
        await w.answer(f"o{i}", 1, o, private=True)
    assert o.nickname is not None
    for limit in (None, 1):
        with count_queries() as captured:
            r = azit(w.api, v.token, o.nickname, limit=limit)
        assert r.status_code == 200, r.text
        assert len(captured) <= 6, [c.statement for c in captured]
