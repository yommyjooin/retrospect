"""계약: `docs/architecture/contracts/azits.md` "아지트 말풍선 (#552)" "읽기", "경계 (#552)",
"방문 불가 (`404`)", "새지 않는 것" 5번, 쿼리 수(`GET /me/azit` 4, `GET /azits/{nickname}` 6).

- 두 응답 모두 끝에 `bubbles` 키가 늘 있다. 값은 O(내 아지트에서는 V)의 목록, 저장된 순서 그대로.
  없으면 `[]`. 닉네임을 짓기 전이면 `[]`.
- `GET /azits/{nickname}` `200`의 `bubbles`는 `cursor`·`limit`과 상관없이 늘 같은 전부다.
- 방문 불가: O에게 말풍선이 있든 없든, 없는 닉네임이든 상태·본문·헤더(`X-Request-Id` 값 말고)가
  같고 SQL 문장 목록이 같다. `404`인 요청에서 실행된 SELECT를 다시 실행한 결과 행에 O의 말풍선 글이
  없다.
- O가 `PUT`한 뒤 V의 다음 방문은 새 목록이다. O가 닉네임을 바꿔도 목록 그대로다.
- 말풍선은 공개 시각과 상관없다.

표지 말풍선은 ASCII다(`support_bubbles` 머리말).
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory
from tests.acceptance.support_answers import (
    Person,
    assert_error,
    capture_app_sql,
    comparable,
    is_select,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_azits import (
    AzWorld,
    azit,
    azit_all,
    azit_ok,
    capture_texts,
    my_azit,
    my_azit_ok,
    sql_texts,
)
from tests.acceptance.support_bubbles import (
    BUBBLE_CAP,
    markers,
    my_bubbles,
    put_bubbles_ok,
)
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_web import WebApi

DAY = timedelta(days=1)
Y2024 = datetime(2024, 12, 24, 15, 0, tzinfo=UTC)
Y2025 = datetime(2025, 12, 24, 15, 0, tzinfo=UTC)
Y2026 = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)

# 계약 쿼리 수 상한(#552에서 3 → 4, 5 → 6).
CAP_MY_AZIT = 4
CAP_VISIT = 6


@pytest.fixture
def w(web: WebApi, make: Factory, auth_db: Any) -> AzWorld:
    return AzWorld(web, make, auth_db)


async def shared(w: AzWorld, name: str, v: Person, o: Person, reveal: datetime) -> None:
    await w.season(name, None, reveal)
    await w.answer(name, 0, v)
    await w.answer(name, 1, o)


# ---------------------------------------------------------------- GET /me/azit


def test_my_azit_before_the_nickname_has_empty_bubbles(web: WebApi) -> None:
    token, _ = web.login_user()
    r = my_azit(web, token)
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": None, "icon": None, "keepsakes": [], "bubbles": []}


def test_my_azit_always_has_a_bubbles_key_empty_until_a_put(web: WebApi) -> None:
    me = web.person("말풍선없음")
    body = my_azit_ok(web, me)
    assert list(body)[-1] == "bubbles", list(body)
    assert body["bubbles"] == []


def test_my_azit_shows_my_bubbles_in_the_saved_order(web: WebApi) -> None:
    me = web.person("내말풍선")
    items = ["셋", "하나", "둘"][:BUBBLE_CAP]
    put_bubbles_ok(web, me, items)
    assert my_azit_ok(web, me)["bubbles"] == items


async def test_my_bubbles_do_not_depend_on_the_reveal_time(w: AzWorld) -> None:
    me = w.person("공개전만")
    await w.season("later", None, w.now + 3 * DAY)
    await w.answer("later", 0, me)
    put_bubbles_ok(w.api, me, ["공개 전에도"])
    assert my_bubbles(w.api, me) == ["공개 전에도"]
    w.api.clock.advance(4 * DAY)
    w.api.relogin(me)
    assert my_bubbles(w.api, me) == ["공개 전에도"]


# ---------------------------------------------------------------- GET /azits/{nickname} 200


async def test_a_visit_shows_the_owners_bubbles_in_order_and_the_owner_sees_the_same(
    w: AzWorld,
) -> None:
    v, o = w.person("보는"), w.person("주인")
    await shared(w, "s", v, o, Y2026)
    put_bubbles_ok(w.api, o, ["a", "b"])
    put_bubbles_ok(w.api, v, ["보는사람것"])
    assert o.nickname is not None
    body = azit_ok(w.api, v, o.nickname)
    assert list(body)[-1] == "bubbles", list(body)
    assert body["bubbles"] == ["a", "b"]
    assert my_bubbles(w.api, o) == ["a", "b"]


async def test_a_visit_to_an_owner_without_bubbles_has_an_empty_list(w: AzWorld) -> None:
    v, o = w.person("보는"), w.person("빈주인")
    await shared(w, "s", v, o, Y2026)
    put_bubbles_ok(w.api, v, ["보는사람것"])
    assert o.nickname is not None
    assert azit_ok(w.api, v, o.nickname)["bubbles"] == []


async def test_the_visit_bubbles_are_all_of_them_on_every_page_and_limit(w: AzWorld) -> None:
    v, o = w.person("보는"), w.person("주인")
    for i, reveal in enumerate([Y2024, Y2025, Y2026]):
        await shared(w, f"s{i}", v, o, reveal)
    items = markers(BUBBLE_CAP)
    put_bubbles_ok(w.api, o, items)
    assert o.nickname is not None
    for limit in (None, 1, 2, 100):
        seasons, first = azit_all(w.api, v, o.nickname, limit=limit)
        assert len(seasons) == 3
        assert first["bubbles"] == items, limit
    # 커서가 끝을 지난 마지막 페이지에도 전부다.
    page = azit_ok(w.api, v, o.nickname, limit=3)
    assert page["next_cursor"] is None
    assert page["bubbles"] == items


async def test_after_the_owner_puts_the_next_visit_shows_the_new_list(w: AzWorld) -> None:
    v, o = w.person("보는"), w.person("주인")
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    put_bubbles_ok(w.api, o, ["옛것"])
    assert azit_ok(w.api, v, o.nickname)["bubbles"] == ["옛것"]
    put_bubbles_ok(w.api, o, ["새것", "둘째"])
    assert azit_ok(w.api, v, o.nickname)["bubbles"] == ["새것", "둘째"]
    put_bubbles_ok(w.api, o, [])
    assert azit_ok(w.api, v, o.nickname)["bubbles"] == []


async def test_a_visitors_put_never_changes_the_owners_visit_bubbles(w: AzWorld) -> None:
    v, o = w.person("보는"), w.person("주인")
    await shared(w, "s", v, o, Y2026)
    assert o.nickname is not None
    put_bubbles_ok(w.api, o, ["주인것"])
    for items in (["바꿔"], [], markers(BUBBLE_CAP)):
        put_bubbles_ok(w.api, v, items)
        assert azit_ok(w.api, v, o.nickname)["bubbles"] == ["주인것"]
        assert my_bubbles(w.api, o) == ["주인것"]


async def test_after_a_nickname_change_the_new_nickname_has_the_same_bubbles(w: AzWorld) -> None:
    v, o = w.person("보는"), w.person("옛이름")
    await shared(w, "s", v, o, Y2026)
    put_bubbles_ok(w.api, o, ["그대로", "둘"])
    old = o.nickname
    assert old is not None
    new = "새이름" + secrets.token_hex(3)
    r = w.api.put_nickname(o.token, {"nickname": new})
    assert r.status_code == 200, r.text
    assert my_bubbles(w.api, o) == ["그대로", "둘"]
    assert azit_ok(w.api, v, new)["bubbles"] == ["그대로", "둘"]
    assert_error(azit(w.api, v.token, old), 404, "not_found")


# ---------------------------------------------------------------- 방문 불가 (404)


@dataclass
class NF:
    w: AzWorld
    v: Person
    with_bubbles: Person  # 함께한 시즌 없음, 말풍선 N개
    without_bubbles: Person  # 함께한 시즌 없음, 말풍선 없음
    ok_with: Person  # 함께한 시즌 있음, 말풍선 N개
    ok_without: Person  # 함께한 시즌 있음, 말풍선 없음
    missing: str
    secret: list[str]  # with_bubbles의 말풍선
    v_secret: list[str]  # v의 말풍선


async def build_nf(w: AzWorld) -> NF:
    v = w.person("보는")
    x = w.person("딴")
    with_b, without_b = w.person("풍선남"), w.person("빈남")
    ok_with, ok_without = w.person("풍선벗"), w.person("빈벗")
    # 함께하지 않은 시즌: 주인들은 x와만 함께한다.
    await w.season("apart", x, Y2026)
    await w.answer("apart", 0, with_b)
    await w.answer("apart", 1, without_b)
    # V가 답한 공개 전 시즌에 with_b도 답했다(공개 전이라 함께한 시즌이 아니다).
    await w.season("later", None, w.now + 3 * DAY)
    await w.answer("later", 0, v)
    await w.answer("later", 1, with_b)
    await shared(w, "ok1", v, ok_with, Y2026)
    await shared(w, "ok2", v, ok_without, Y2025)
    secret = markers(BUBBLE_CAP, "Sec")
    put_bubbles_ok(w.api, with_b, secret)
    put_bubbles_ok(w.api, ok_with, markers(BUBBLE_CAP, "Ok"))
    v_secret = markers(1, "Me")
    put_bubbles_ok(w.api, v, v_secret)
    return NF(
        w=w,
        v=v,
        with_bubbles=with_b,
        without_bubbles=without_b,
        ok_with=ok_with,
        ok_without=ok_without,
        missing="없는이름" + secrets.token_hex(3),
        secret=secret,
        v_secret=v_secret,
    )


@pytest.fixture
async def nf(w: AzWorld) -> NF:
    return await build_nf(w)


def names_404(nf: NF) -> dict[str, str]:
    assert nf.with_bubbles.nickname and nf.without_bubbles.nickname and nf.v.nickname
    return {
        "no-such-nickname": nf.missing,
        "no-joint-with-bubbles": nf.with_bubbles.nickname,
        "no-joint-without-bubbles": nf.without_bubbles.nickname,
        "my-own-nickname-with-bubbles": nf.v.nickname,
    }


def names_200(nf: NF) -> dict[str, str]:
    assert nf.ok_with.nickname and nf.ok_without.nickname
    return {
        "joint-with-bubbles": nf.ok_with.nickname,
        "joint-without-bubbles": nf.ok_without.nickname,
    }


async def test_the_three_not_visitable_cases_are_the_same_404(nf: NF) -> None:
    api = nf.w.api
    assert azit(api, nf.v.token, names_200(nf)["joint-with-bubbles"]).status_code == 200  # 전제
    responses = {case: azit(api, nf.v.token, name) for case, name in names_404(nf).items()}
    first = responses["no-such-nickname"]
    for case, r in responses.items():
        assert_error(r, 404, "not_found")
        assert r.json() == {"error": "not_found"}
        assert comparable(r) == comparable(first), case
        for text in [*nf.secret, *nf.v_secret]:
            assert text not in r.text, case


@pytest.mark.parametrize("limit", [None, 1], ids=["default", "limit-1"])
async def test_404_and_200_visits_run_the_same_sql_whether_or_not_the_owner_has_bubbles(
    nf: NF, limit: int | None
) -> None:
    api = nf.w.api
    lists: dict[str, list[str]] = {}
    for case, name in {**names_200(nf), **names_404(nf)}.items():
        r, captured = capture_texts(partial(azit, api, nf.v.token, name, limit=limit))
        assert r.status_code == (200 if case.startswith("joint") else 404), (case, r.text)
        lists[case] = sql_texts(captured)
    reference = lists["no-such-nickname"]
    assert reference, "SQL을 잡지 못했다"
    differ = {case: t for case, t in lists.items() if t != reference}
    assert differ == {}, f"SQL 문장 목록이 다르다\n기준(no-such-nickname): {reference}\n{differ}"


def capture_selects(nf: NF, name: str) -> tuple[Any, list[Any]]:
    api = nf.w.api
    # 전제: 엔드포인트가 있고 bubbles를 준다(라우트가 없어 나는 404로 판정이 그냥 통과하지 않게).
    ok = azit(api, nf.v.token, names_200(nf)["joint-with-bubbles"])
    assert ok.status_code == 200 and "bubbles" in ok.json(), ok.text
    with capture_app_sql() as captured:
        r = azit(api, nf.v.token, name)
    return r, [c for c in captured if is_select(c.statement)]


@pytest.mark.parametrize(
    "case",
    ["no-joint-with-bubbles", "my-own-nickname-with-bubbles", "no-such-nickname"],
    ids=["no-joint", "own-nickname", "missing"],
)
async def test_a_404_visit_selects_no_row_with_the_owners_bubble_text(
    nf: NF, engine: Any, case: str
) -> None:
    r, selects = capture_selects(nf, names_404(nf)[case])
    assert_error(r, 404, "not_found")
    rows = await rerun_selects(engine, selects)
    owner_texts = {
        "no-joint-with-bubbles": nf.secret,
        "my-own-nickname-with-bubbles": nf.v_secret,
        "no-such-nickname": [],
    }[case]
    # 없는 닉네임: O가 없다. 그래도 다른 계정의 말풍선이 걸려 나오면 안 된다.
    targets = set(owner_texts) | (set(nf.secret) if case == "no-such-nickname" else set())
    found = markers_in_rows(rows, targets)
    assert found == set(), (
        f"{case}: 404 요청의 SELECT 결과 행에 말풍선 글: {sorted(found)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


async def test_the_judgement_does_see_bubbles_in_a_200_visit(nf: NF, engine: Any) -> None:
    # 대조군: 200 응답의 말풍선은 다시 실행한 SELECT 결과에도 있다(판정 방법이 동작한다).
    name = names_200(nf)["joint-with-bubbles"]
    r, selects = capture_selects(nf, name)
    assert r.status_code == 200
    rows = await rerun_selects(engine, selects)
    expected = set(r.json()["bubbles"])
    assert expected
    assert markers_in_rows(rows, expected) == expected


async def test_a_visit_to_an_owner_with_no_joint_season_stays_404_after_the_owner_puts(
    nf: NF,
) -> None:
    api = nf.w.api
    before = comparable(azit(api, nf.v.token, nf.missing))
    for items in ([], markers(BUBBLE_CAP)):
        put_bubbles_ok(api, nf.without_bubbles, items)
        assert nf.without_bubbles.nickname is not None
        r = azit(api, nf.v.token, nf.without_bubbles.nickname)
        assert_error(r, 404, "not_found")
        assert comparable(r) == before


# ---------------------------------------------------------------- 쿼리 수


@pytest.mark.parametrize("size", [0, 1, BUBBLE_CAP], ids=["no-bubbles", "one", "cap"])
async def test_my_azit_takes_at_most_four_queries_whatever_the_bubble_count(
    w: AzWorld, size: int
) -> None:
    me = w.person("쿼리수")
    for i in range(3):
        await w.season(f"s{i}", None, Y2024 + timedelta(days=300 * i))
        await w.answer(f"s{i}", 0, me)
    put_bubbles_ok(w.api, me, markers(size))
    with count_queries() as captured:
        r = my_azit(w.api, me.token)
    assert r.status_code == 200, r.text
    assert len(captured) <= CAP_MY_AZIT, [c.statement for c in captured]
    assert len(r.json()["bubbles"]) == size


@pytest.mark.parametrize("size", [0, 1, BUBBLE_CAP], ids=["no-bubbles", "one", "cap"])
async def test_a_visit_takes_at_most_six_queries_whatever_the_bubble_count(
    w: AzWorld, size: int
) -> None:
    v, o = w.person("쿼리수"), w.person("주인")
    for i in range(3):
        await shared(w, f"s{i}", v, o, Y2024 + timedelta(days=300 * i))
    put_bubbles_ok(w.api, o, markers(size))
    assert o.nickname is not None
    for limit in (None, 1):
        with count_queries() as captured:
            r = azit(w.api, v.token, o.nickname, limit=limit)
        assert r.status_code == 200, r.text
        assert len(captured) <= CAP_VISIT, [c.statement for c in captured]
        assert len(r.json()["bubbles"]) == size
