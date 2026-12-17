"""계약: `docs/architecture/contracts/azits.md` "새지 않는 것 (판정 기준)", "실행 환경"(로그)
(#501).

`GET /azits/{nickname}` 요청 하나(`200`이든 `404`든)에서 실행된 모든 SELECT를 같은 파라미터로 다시
실행했을 때, 결과 행 어디에도 아래가 없다. 응답 본문에도 없다.

1. 함께한 시즌이 아닌 시즌의 `title`, `invite_code`.
2. 어느 답의 `body`와 본문에서 파생된 값(길이, 해시, 일부분).
3. O의 근거 답이 있는 공개 전 시즌의 `reveal_at`, `id`, `title`, `invite_code`.
4. 휴대폰 번호 열의 값.

파생값은 차분으로 본다: 다시 실행한 결과(R1)를 얻고, 모든 답 본문을 길이·내용이 다른 값으로 바꾼 뒤
다시 실행한 결과(R2)가 R1과 같아야 한다(`test_diary_leaks.py`와 같은 방법).

"함께한 시즌"은 그 요청의 V와 O로 정한다. O가 없는 요청(형식 틀림, 없는 닉네임)에는 함께한 시즌이
없다. O가 V인 요청(내 닉네임)은 계약 정의를 글자 그대로 따라 V가 볼 수 있는 계정인 시즌을 함께한
시즌으로 본다(계약 모호점으로 보고).

로그: 요청 로그의 `route`는 경로 틀이고, 서버는 로그에 닉네임과 답 본문을 남기지 않는다. 새 행동
이벤트가 없다.
"""

from __future__ import annotations

import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote

import pytest

# isort: split
from tests.acceptance.support import Factory, phone_leak_forms
from tests.acceptance.support_answers import (
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    replace_bodies,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_azits import (
    AzWorld,
    Markers,
    SeasonM,
    azit,
    expected_joint,
    fullwidth,
    is_revealed,
    lookup_key,
    my_azit,
    user_secret_values,
)
from tests.acceptance.support_lines import capture_lines

DAY = timedelta(days=1)
Y2025 = datetime(2025, 12, 24, 15, 0, tzinfo=UTC)
Y2026 = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)


@dataclass
class LW:
    w: AzWorld
    v: Person
    o: Person
    stranger: Person
    people: list[Person]


async def build(api: AnswerApi, make: Factory, engine: Any) -> LW:
    w = AzWorld(api, make, engine)
    v, o, x, stranger = w.person("보는"), w.person("주인"), w.person("딴"), w.person("남남")
    now = w.now
    # 함께한 시즌
    await w.season("joint", None, Y2026)
    await w.answer("joint", 0, v)
    await w.answer("joint", 1, o)
    await w.answer("joint", 0, x)
    await w.season("joint-closed", o, Y2025, closed=True)
    await w.answer("joint-closed", 0, v)
    # 함께하지 않은 시즌들
    await w.season("o-only", x, Y2026, object_type="wreath")
    await w.answer("o-only", 0, o)
    await w.answer("o-only", 1, x)
    await w.season("v-only", None, Y2025)
    await w.answer("v-only", 0, v)
    await w.season("o-solo", o, Y2025, visibility="private")
    await w.answer("o-solo", 0, o)
    await w.answer("o-solo", 1, v)
    await w.season("deleted", None, Y2026, deleted=True)
    await w.answer("deleted", 0, o)
    await w.answer("deleted", 1, v)
    await w.season("o-private", None, Y2026)
    await w.answer("o-private", 0, o, private=True)
    await w.answer("o-private", 1, v)
    await w.season("o-archived", None, Y2026, states=["archived", "visible"])
    await w.answer("o-archived", 0, o)
    await w.answer("o-archived", 1, v)
    await w.season("stranger", stranger, Y2026)
    await w.answer("stranger", 0, x)
    # O의 공개 전 시즌(근거 답 있음): 공개일에 마이크로초를 넣어 표지로 쓴다.
    await w.season("o-later", None, now + timedelta(days=3, microseconds=123457))
    await w.answer("o-later", 0, o)
    await w.answer("o-later", 1, v)
    await w.season(
        "o-later-solo", o, now + timedelta(days=5, microseconds=654321), visibility="private"
    )
    await w.answer("o-later-solo", 0, o)
    await w.season("v-later", None, now + timedelta(days=4, microseconds=314159))
    await w.answer("v-later", 0, v)
    return LW(w=w, v=v, o=o, stranger=stranger, people=[v, o, x, stranger])


@pytest.fixture
async def lw(aapi: AnswerApi, make: Factory, auth_db: Any) -> LW:
    return await build(aapi, make, auth_db)


def cases(lw: LW) -> dict[str, tuple[str, str | None]]:
    """경우 -> (경로 닉네임, O의 user_id 또는 None)."""
    assert lw.o.nickname and lw.v.nickname and lw.stranger.nickname
    return {
        "200": (lw.o.nickname, lw.o.user_id),
        "404-self": (lw.v.nickname, lw.v.user_id),
        "404-no-shared-season": (lw.stranger.nickname, lw.stranger.user_id),
        "404-missing": ("없는이름" + secrets.token_hex(3), None),
        "404-malformed": ("Gi​ni", None),
    }


async def markers_for(lw: LW, owner_id: str | None) -> Markers:
    w = lw.w
    m = Markers()
    joint: set[str] = set()
    if owner_id is not None:
        joint = {
            s.name for s in expected_joint(w.seasons, w.answers, lw.v.user_id, owner_id, w.now)
        }
    for s in w.seasons.values():
        if s.name not in joint:
            add_season(m, s, f"함께하지 않은 시즌 {s.name}", with_id=False)
    if owner_id is not None:
        for a in w.answers:
            s = w.seasons[a.season]
            ground = not a.private and s.question_states[a.question_id] == "visible"
            if a.user_id == owner_id and ground and not is_revealed(s, w.now):
                add_season(m, s, f"O의 공개 전 시즌 {s.name}", with_id=True)
    for a in w.answers:
        m.add(a.body, f"답 본문 {a.name}")
    for p in lw.people:
        for form in phone_leak_forms(p.phone):
            m.add(form, "번호")
        for value in await user_secret_values(w.engine, p.user_id):
            m.add(value, "번호 열 값")
    return m


def add_season(m: Markers, s: SeasonM, why: str, *, with_id: bool) -> None:
    m.add(s.title, why + " title")
    m.add(s.code, why + " invite_code")
    m.add(s.display, why + " invite_code")
    if with_id:
        m.add(s.id, why + " id")
        m.add_time(s.reveal_at, why + " reveal_at")


def capture(lw: LW, name: str, limit: int | None = None) -> tuple[Any, list[Captured]]:
    # 전제: 엔드포인트가 있다(라우트가 없어 나는 404로 판정이 그냥 통과하지 않게).
    assert lw.o.nickname is not None
    assert azit(lw.w.api, lw.v.token, lw.o.nickname).status_code == 200
    with capture_app_sql() as captured:
        r = azit(lw.w.api, lw.v.token, name, limit=limit)
    return r, [c for c in captured if is_select(c.statement)]


CASES = ["200", "404-self", "404-no-shared-season", "404-missing", "404-malformed"]


@pytest.mark.parametrize("limit", [None, 1], ids=["default", "limit-1"])
@pytest.mark.parametrize("case", CASES)
async def test_rerun_of_every_select_returns_none_of_the_forbidden_values(
    lw: LW, engine: Any, case: str, limit: int | None
) -> None:
    name, owner_id = cases(lw)[case]
    r, selects = capture(lw, name, limit)
    assert r.status_code == (200 if case == "200" else 404), r.text
    rows = await rerun_selects(engine, selects)
    m = await markers_for(lw, owner_id)
    found = markers_in_rows(rows, set(m.items))
    assert found == set(), (
        f"{case}: SELECT 결과 행에 새면 안 되는 값: {sorted(m.items[f] for f in found)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    in_body = {v for v in m.items if v in r.text}
    assert in_body == set(), sorted(m.items[f] for f in in_body)


async def test_the_judgement_does_see_joint_season_titles_in_the_rerun(lw: LW, engine: Any) -> None:
    # 대조군: 응답에 있는 함께한 시즌 제목은 다시 실행한 결과에도 있다(판정 방법이 동작한다).
    name, _ = cases(lw)["200"]
    r, selects = capture(lw, name)
    assert r.status_code == 200
    rows = await rerun_selects(engine, selects)
    joint_title = lw.w.seasons["joint"].title
    assert joint_title in r.text
    assert markers_in_rows(rows, {joint_title}) == {joint_title}


@pytest.mark.parametrize("case", CASES)
async def test_rerun_of_every_select_does_not_depend_on_any_answer_body(
    lw: LW, engine: Any, case: str
) -> None:
    name, _ = cases(lw)[case]
    r, selects = capture(lw, name)
    assert r.status_code == (200 if case == "200" else 404), r.text
    bodies = {a.name: a.body for a in lw.w.answers}
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, bodies, set(bodies))
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, (
        f"{case}: SELECT 결과가 답 본문(또는 길이·해시·일부분)에 따라 달라진다\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


async def test_the_my_azit_body_has_no_answer_body_or_season_identity(lw: LW) -> None:
    r = my_azit(lw.w.api, lw.o.token)
    assert r.status_code == 200
    for s in lw.w.seasons.values():
        for value in (s.title, s.code, s.display, s.id):
            assert value not in r.text, (s.name, value)
    for a in lw.w.answers:
        assert a.body not in r.text
    for p in lw.people:
        assert p.user_id not in r.text
        for form in phone_leak_forms(p.phone):
            assert form not in r.text


# ---------------------------------------------------------------- 로그


def name_forms(name: str) -> set[str]:
    key = lookup_key(name)
    forms = {name, quote(name, safe=""), quote(name), name.upper(), fullwidth(name)}
    if key is not None:
        forms |= {key, quote(key, safe="")}
    return {f for f in forms if len(f) >= 3}


async def test_logs_have_no_nickname_or_answer_body_and_use_the_route_template(lw: LW) -> None:
    api = lw.w.api
    names = cases(lw)
    joint = lw.w.seasons["joint"]
    with capture_lines() as cap:
        responses = [azit(api, lw.v.token, name) for name, _ in names.values()]
        responses.append(azit(api, lw.v.token, fullwidth(names["200"][0]), limit=1))
        responses.append(my_azit(api, lw.o.token))
        assert lw.o.nickname is not None
        listing = api.answers_page(
            lw.v.token, joint.display, query=f"author_nickname={quote(lw.o.nickname)}"
        )
    assert [r.status_code for r in responses] == [200, 404, 404, 404, 404, 200, 200]
    assert listing.status_code == 200, listing.text
    lines = cap.lines()
    assert lines, "로그 줄을 잡지 못했다"
    forbidden: dict[str, str] = {}
    for p in lw.people:
        assert p.nickname is not None
        for f in name_forms(p.nickname):
            forbidden[f] = "닉네임"
    for name, _ in names.values():
        for f in name_forms(name):
            forbidden[f] = "경로 닉네임"
    for a in lw.w.answers:
        forbidden[a.body] = "답 본문"
    found: list[str] = []
    for ln in lines:
        whole = ln.text + "\n" + ln.message
        found.extend(f"{ln.data.get('logger')}: {forbidden[f]}" for f in forbidden if f in whole)
    assert found == [], found
    routes = [d["route"] for d in cap.requests()]
    assert routes.count("/azits/{nickname}") == 6, routes
    assert routes.count("/me/azit") == 1, routes
    assert cap.events() == [], [json.dumps(e, ensure_ascii=False) for e in cap.events()]
