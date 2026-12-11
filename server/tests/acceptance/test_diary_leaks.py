"""계약: `docs/architecture/contracts/diary.md` "절대 일어나면 안 되는 것"(#281).

- 응답에 다른 계정의 답이 없다. 공개 전·후, 보는 계정이 시즌 주인이어도 같다. 지운 시즌도 같다.
- 판정 기준: 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행한 결과 행 어디에도 다른
  계정의 답 본문, 본문에서 파생된 값(길이, 해시, 일부분), 답 `id`가 없다.
- 응답과 SELECT 결과 행 어디에도 다른 계정의 `nickname`·`nickname_key`·`icon_key`, 번호(암호문·해시
  포함)가 없다. 응답에 보는 계정의 계정 id, 번호가 없다.

파생값은 차분으로 본다: 다시 실행한 결과(R1)를 얻고, 남의 답 본문만 길이·내용이 다른 값으로 바꾼 뒤
다시 실행한 결과(R2)가 R1과 같아야 한다(`test_answers_list.py`와 같은 방법).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import phone_leak_forms
from tests.acceptance.support_answers import (
    AFTER,
    ONE_US,
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    nickname_key_of,
    replace_bodies,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_diary import diary, diary_all
from tests.acceptance.support_icons import icon_key_of
from tests.acceptance.support_lists import marker
from tests.acceptance.support_visible import set_deleted_at

DAY = timedelta(days=1)


@dataclass
class LeakWorld:
    """세 시즌과 지운 시즌 하나.

    - `s`: owner의 링크 시즌(공개 전 q1·q2, 공개 뒤 q3). me·b·owner가 답한다. b의 q2는 나만 보는 답,
      me의 q2도 나만 보는 답.
    - `mine`: me가 주인인 링크 시즌. me와 b가 답한다.
    - `elsewhere`: c의 시즌. c만 답한다.
    - `gone`: owner의 지운 시즌. me와 b가 답한다.
    공개일은 모두 `reveal`이다.
    """

    me: Person
    b: Person
    c: Person
    owner: Person
    reveal: datetime
    season_ids: dict[str, str] = field(default_factory=dict)
    bodies: dict[str, str] = field(default_factory=dict)  # 이름 -> 본문
    ids: dict[str, str] = field(default_factory=dict)  # 이름 -> 답 id
    authors: dict[str, Person] = field(default_factory=dict)

    def people(self) -> dict[str, Person]:
        return {"me": self.me, "b": self.b, "c": self.c, "owner": self.owner}

    def names_of(self, p: Person) -> set[str]:
        return {n for n, a in self.authors.items() if a.user_id == p.user_id}

    def relogin_all(self, api: AnswerApi) -> None:
        for p in self.people().values():
            api.relogin(p)


async def build(api: AnswerApi, engine: Any) -> LeakWorld:
    tag = uuid.uuid4().hex[:6]
    clock = api.clock
    reveal = clock() + 2 * DAY
    w = LeakWorld(
        me=api.person(f"나{tag}"),
        b=api.person(f"비{tag}"),
        c=api.person(f"씨{tag}"),
        owner=api.person(f"주{tag}"),
        reveal=reveal,
    )
    qs3 = ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}]
    s = api.new_season(w.owner, qs3, reveal_at=reveal)
    mine = api.new_season(w.me, ["내 시즌 질문"], reveal_at=reveal)
    elsewhere = api.new_season(w.c, ["딴 시즌 질문"], reveal_at=reveal)
    gone = api.new_season(w.owner, ["지울 시즌 질문"], reveal_at=reveal)
    w.season_ids = {"s": s["id"], "mine": mine["id"], "elsewhere": elsewhere["id"]}
    w.season_ids["gone"] = gone["id"]

    def put(name: str, p: Person, season: dict[str, Any], qi: int, private: bool = False) -> None:
        clock.advance(timedelta(seconds=1))
        w.bodies[name] = marker(f"diary-{name}")
        item = api.answer(p, season["invite_code"], season["questions"][qi]["id"], w.bodies[name])
        w.ids[name] = item["id"]
        w.authors[name] = p
        if private:
            api.set_private(p, item["id"], True)

    put("me_s1", w.me, s, 0)
    put("me_s2", w.me, s, 1, private=True)
    put("b_s1", w.b, s, 0)
    put("b_s2", w.b, s, 1, private=True)
    put("owner_s1", w.owner, s, 0)
    put("me_mine", w.me, mine, 0)
    put("b_mine", w.b, mine, 0)
    put("c_else", w.c, elsewhere, 0)
    put("me_gone", w.me, gone, 0)
    put("b_gone", w.b, gone, 0)
    await set_deleted_at(engine, gone["id"], clock())
    return w


TIMES = [
    pytest.param(-DAY, id="before"),
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(10 * DAY, id="after"),
]
VIEWERS = ["me", "b", "owner", "c"]


async def go(aapi: AnswerApi, auth_db: Any, delta: timedelta) -> LeakWorld:
    w = await build(aapi, auth_db)
    aapi.clock.set(w.reveal + delta)
    w.relogin_all(aapi)
    return w


def capture(aapi: AnswerApi, viewer: Person, limit: int | None) -> list[Captured]:
    with capture_app_sql() as captured:
        r = diary(aapi, viewer.token, limit=limit)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "다이어리 요청에서 SELECT를 잡지 못했다"
    return selects


async def user_secret_values(engine: Any, user_id: str) -> set[str]:
    """그 계정 행의 번호 관련 열 값(암호문·해시)을 문자열로. 열 이름에 `phone`이 든 열."""
    from sqlalchemy import text

    async with engine.connect() as conn:
        row = (
            (
                await conn.execute(
                    text("SELECT * FROM users WHERE id = :id"), {"id": uuid.UUID(user_id)}
                )
            )
            .mappings()
            .one()
        )
    out: set[str] = set()
    for key, value in row.items():
        if "phone" not in key or value is None:
            continue
        if isinstance(value, bytes | bytearray | memoryview):
            raw = bytes(value)
            out.add(raw.decode("utf-8", errors="replace"))
            out.add(raw.hex())
        else:
            out.add(str(value))
    return {v for v in out if len(v) >= 8}


# ---------------------------------------------------------------- 응답


@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer_name", VIEWERS)
async def test_the_diary_has_only_the_viewers_own_answers_before_and_after_reveal(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, viewer_name: str
) -> None:
    w = await go(aapi, auth_db, delta)
    viewer = w.people()[viewer_name]
    mine = w.names_of(viewer)
    got = diary_all(aapi, viewer, limit=1)
    got_ids = {a["id"] for s in got for a in s["answers"]}
    assert got_ids == {w.ids[n] for n in mine}
    for s in got:
        for a in s["answers"]:
            name = next(n for n, i in w.ids.items() if i == a["id"])
            assert a["body"] == w.bodies[name]
    r = diary(aapi, viewer.token, limit=50)
    for n in set(w.ids) - mine:
        assert w.ids[n] not in r.text, n
        assert w.bodies[n] not in r.text, n


@pytest.mark.parametrize("delta", TIMES)
async def test_the_season_owner_does_not_get_participants_answers_in_its_own_season(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    w = await go(aapi, auth_db, delta)
    # me는 `mine` 시즌의 주인이다. b의 답(b_mine)은 나오지 않는다.
    by_season = {s["id"]: s for s in diary_all(aapi, w.me)}
    assert [a["id"] for a in by_season[w.season_ids["mine"]]["answers"]] == [w.ids["me_mine"]]
    # owner는 `s`·`gone`의 주인이다. `gone`에는 owner의 답이 없으니 묶음이 아니다.
    owner_seasons = {s["id"]: s for s in diary_all(aapi, w.owner)}
    assert set(owner_seasons) == {w.season_ids["s"]}
    assert [a["id"] for a in owner_seasons[w.season_ids["s"]]["answers"]] == [w.ids["owner_s1"]]


@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer_name", ["me", "b", "owner"])
async def test_the_response_has_no_account_id_phone_or_other_nickname(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, viewer_name: str
) -> None:
    w = await go(aapi, auth_db, delta)
    viewer = w.people()[viewer_name]
    r = diary(aapi, viewer.token, limit=50)
    assert r.status_code == 200
    forbidden: list[str] = []
    for p in w.people().values():
        forbidden += [p.user_id, *phone_leak_forms(p.phone)]
        if p.user_id != viewer.user_id:
            assert p.nickname is not None and p.icon is not None
            forbidden += [p.nickname, icon_key_of(p.icon)]
        forbidden += sorted(await user_secret_values(auth_db, p.user_id))
    for value in forbidden:
        assert value not in r.text, value


# ---------------------------------------------------------------- SELECT 다시 실행


@pytest.mark.parametrize("limit", [None, 1], ids=["default", "limit-1"])
@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer_name", VIEWERS)
async def test_rerun_of_every_select_returns_no_other_accounts_answer_body_or_id(
    aapi: AnswerApi,
    auth_db: Any,
    engine: Any,
    delta: timedelta,
    viewer_name: str,
    limit: int | None,
) -> None:
    w = await go(aapi, auth_db, delta)
    viewer = w.people()[viewer_name]
    others = set(w.bodies) - w.names_of(viewer)
    selects = capture(aapi, viewer, limit)
    rows = await rerun_selects(engine, selects)
    leaked = markers_in_rows(rows, {w.bodies[n] for n in others})
    leaked |= markers_in_rows(rows, {w.ids[n] for n in others})
    assert leaked == set(), (
        f"{viewer_name} 다이어리 SELECT 결과 행에 남의 답이 실려 옴: {sorted(leaked)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    if limit is None and viewer_name != "c":
        # 대조군: 내 답 본문은 응답에 있으므로 다시 실행한 결과에도 있다(판정 방법이 동작한다).
        own = {w.bodies[n] for n in w.names_of(viewer)}
        assert markers_in_rows(rows, own) == own


@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer_name", ["me", "owner"])
async def test_rerun_of_every_select_does_not_depend_on_other_accounts_bodies(
    aapi: AnswerApi, auth_db: Any, engine: Any, delta: timedelta, viewer_name: str
) -> None:
    w = await go(aapi, auth_db, delta)
    viewer = w.people()[viewer_name]
    others = set(w.bodies) - w.names_of(viewer)
    selects = capture(aapi, viewer, None)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, w.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, (
        "다이어리 SELECT 결과가 남의 답 본문에 따라 달라짐(본문 또는 길이·해시·일부분)\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


async def test_rerun_does_depend_on_the_viewers_own_body(
    aapi: AnswerApi, auth_db: Any, engine: Any
) -> None:
    # 대조군: 차분 판정이 실제로 본문 변화를 잡는다.
    w = await go(aapi, auth_db, timedelta(0))
    selects = capture(aapi, w.me, None)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, w.bodies, {"me_s1"})
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2


@pytest.mark.parametrize("delta", TIMES)
@pytest.mark.parametrize("viewer_name", ["me", "b", "owner"])
async def test_rerun_of_every_select_has_no_other_accounts_nickname_icon_key_or_phone(
    aapi: AnswerApi, auth_db: Any, engine: Any, delta: timedelta, viewer_name: str
) -> None:
    w = await go(aapi, auth_db, delta)
    viewer = w.people()[viewer_name]
    selects = capture(aapi, viewer, None)
    rows = await rerun_selects(engine, selects)
    markers: dict[str, str] = {}
    for name, p in w.people().items():
        if p.user_id == viewer.user_id:
            continue
        assert p.nickname is not None and p.icon is not None
        markers[p.nickname] = f"nickname of {name}"
        markers[nickname_key_of(p.nickname)] = f"nickname_key of {name}"
        markers[icon_key_of(p.icon)] = f"icon_key of {name}"
        for v in phone_leak_forms(p.phone):
            markers[v] = f"phone of {name}"
        for v in await user_secret_values(auth_db, p.user_id):
            markers[v] = f"phone secret of {name}"
    found = markers_in_rows(rows, set(markers))
    assert found == set(), sorted(markers[f] for f in found)
