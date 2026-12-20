"""계약: `docs/architecture/contracts/diary.md` "초대 코드 (#544)",
"초대 코드의 경계 (#544)".

- `is_deleted`가 `false`인 묶음의 `invite_code`는 그 시즌 `Season.invite_code`의
  보여주는 형(`XXXX-XXXX`)이다. `GET /seasons`, `GET /seasons/{season_id}`의 값과 같다.
- `is_deleted`가 `true`인 묶음의 `invite_code`는 `null`이다. 키는 빠지지 않는다.
- 그 밖의 묶음(닫힌 시즌, 혼자 시즌, 주인 없는 시즌, 고정된 시즌, 공개 전·후·지난 시즌,
  나만 보는 답만 있는 시즌, 보관한 질문·지운 질문에만 답이 있는 시즌)은 문자열이다.
- 값은 요청을 처리하기 시작한 시점의 `deleted_at`으로 정한다.
- 새지 않는 것: 답하지 않은 계정의 다이어리와 남의 아지트(`GET /azits/{nickname}`)의
  응답과 SELECT 결과 행에 그 시즌의 초대 코드(정규형·보여주는 형)가 없다.

시즌·질문·답은 될 수 있으면 API로 만든다. API로 만들 수 없는 상태(나만 보는 답만 남은
시즌, 주인 없는 시즌, 고정된 시즌, 지난 시즌, 정해 둔 초대 코드)는 계약에 있는 열을 SQL로
바꿔 만든다: `seasons.invite_code`·`deleted_at`·`closed_at`·`roster_fixed_at`·
`owner_user_id`·`visibility`, `questions.state`, `answers.is_private`.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import DISPLAY_INVITE_CODE, Factory
from tests.acceptance.support_answers import (
    AnswerApi,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_azits import azit, display_code, marked_invite_code
from tests.acceptance.support_diary import (
    DIARY_SEASON_KEYS,
    Book,
    add_season,
    diary,
    diary_all,
    put_answer,
    set_owner_null,
    set_roster_fixed,
)
from tests.acceptance.support_diary_state import bundle_of
from tests.acceptance.support_lists import marker
from tests.acceptance.support_season_manage import Manage, detail_ok
from tests.acceptance.support_visible import force_private, set_deleted_at

DAY = timedelta(days=1)
SEC = timedelta(seconds=1)


# ---------------------------------------------------------------- 준비


async def _exec(engine: Any, sql: str, params: dict[str, Any]) -> int:
    from sqlalchemy import text

    async with engine.begin() as conn:
        result = await conn.execute(text(sql), params)
        return int(result.rowcount)


async def db_invite_code(engine: Any, season_id: str) -> str:
    """DB에 저장된 `Season.invite_code`(정규형)."""
    from sqlalchemy import text

    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT invite_code FROM seasons WHERE id = :id"), {"id": uuid.UUID(season_id)}
        )
        return str(rows.scalar_one())


async def set_invite_code(engine: Any, season_id: str, canonical: str) -> None:
    """정해 둔 정규형 코드로 바꾼다(SELECT 결과 행에서 찾기 쉽게). 답을 받기 전에만 부른다."""
    n = await _exec(
        engine,
        "UPDATE seasons SET invite_code = :c WHERE id = :id",
        {"c": canonical, "id": uuid.UUID(season_id)},
    )
    assert n == 1


async def set_closed_at(engine: Any, season_id: str, when: Any) -> None:
    n = await _exec(
        engine,
        "UPDATE seasons SET closed_at = :t WHERE id = :id",
        {"t": when, "id": uuid.UUID(season_id)},
    )
    assert n == 1


async def set_question_state(engine: Any, question_id: str, state: str) -> None:
    n = await _exec(
        engine,
        "UPDATE questions SET state = :s WHERE id = :id",
        {"s": state, "id": uuid.UUID(question_id)},
    )
    assert n == 1


@dataclass
class World:
    """계약 "초대 코드의 경계"의 준비: 링크 시즌 S(주인 O), 참여자 A·B. A·B·O가 S에 답한다."""

    api: AnswerApi
    m: Manage
    o: Person
    a: Person
    b: Person
    s: dict[str, Any]

    @property
    def sid(self) -> str:
        return str(self.s["id"])

    @property
    def code(self) -> str:
        return str(self.s["invite_code"])

    @property
    def title(self) -> str:
        return str(self.s["title"])


def answer_once(api: AnswerApi, p: Person, season: dict[str, Any], qi: int = 0) -> dict[str, Any]:
    api.clock.advance(SEC)
    return api.answer(
        p, season["invite_code"], season["questions"][qi]["id"], marker("invite-diary")
    )


@pytest.fixture
def w(aapi: AnswerApi) -> World:
    tag = uuid.uuid4().hex[:6]
    o = aapi.person(f"주{tag}")
    a = aapi.person(f"에이{tag}")
    b = aapi.person(f"비{tag}")
    s = aapi.new_season(o, ["S 질문 하나", "S 질문 둘"], title=f"에스-{tag}")
    world = World(api=aapi, m=Manage(aapi), o=o, a=a, b=b, s=s)
    answer_once(aapi, a, s)
    answer_once(aapi, b, s)
    answer_once(aapi, o, s, 1)
    return world


def invite_code_of(api: AnswerApi, p: Person, season_id: str) -> Any:
    return bundle_of(api, p, season_id)["invite_code"]


def season_tab_items(api: AnswerApi, p: Person) -> list[dict[str, Any]]:
    return api.seasons_all(p.token)


# ================================================================ 형식과 같은 값


async def test_the_diary_invite_code_is_the_display_form_of_the_stored_season_code(
    w: World, auth_db: Any
) -> None:
    stored = await db_invite_code(auth_db, w.sid)
    for p in (w.a, w.b, w.o):
        got = invite_code_of(w.api, p, w.sid)
        assert isinstance(got, str), got
        assert DISPLAY_INVITE_CODE.fullmatch(got), got
        assert got == f"{stored[:4]}-{stored[4:]}"
        assert got.replace("-", "") == stored


def test_the_diary_invite_code_is_not_the_canonical_form(w: World) -> None:
    got = invite_code_of(w.api, w.a, w.sid)
    assert "-" in got and len(got) == 9, got
    assert got != got.replace("-", "")


def test_the_diary_invite_code_equals_the_owners_get_season_value(w: World) -> None:
    r = w.api.get_season(w.o.token, w.sid)
    assert r.status_code == 200, r.text
    detail = r.json()["season"]
    for p in (w.a, w.b, w.o):
        assert invite_code_of(w.api, p, w.sid) == detail["invite_code"]


def test_the_diary_invite_code_equals_the_season_tab_value_for_a_participant_and_the_owner(
    w: World,
) -> None:
    joined = [s for s in season_tab_items(w.api, w.b) if s["title"] == w.title]
    assert len(joined) == 1, joined
    assert joined[0]["is_owner"] is False
    assert invite_code_of(w.api, w.b, w.sid) == joined[0]["invite_code"]
    assert invite_code_of(w.api, w.a, w.sid) == joined[0]["invite_code"]

    owned = [s for s in season_tab_items(w.api, w.o) if s.get("id") == w.sid]
    assert len(owned) == 1, owned
    assert invite_code_of(w.api, w.o, w.sid) == owned[0]["invite_code"]


def test_get_invites_with_the_diary_invite_code_opens_that_season(w: World) -> None:
    code = invite_code_of(w.api, w.a, w.sid)
    r = w.api.invite(code)
    assert r.status_code == 200, r.text
    season = r.json()["season"]
    assert season["invite_code"] == code
    assert season["title"] == w.title


# ================================================================ 닫힌 시즌


def test_closing_the_season_keeps_the_diary_invite_code_and_the_invite_still_opens(
    w: World,
) -> None:
    before = invite_code_of(w.api, w.a, w.sid)
    assert detail_ok(w.m.close(w.o.token, w.sid))["closed"] is True
    bundle = bundle_of(w.api, w.a, w.sid)
    assert bundle["is_closed"] is True
    assert bundle["invite_code"] == before
    r = w.api.invite(before)
    assert r.status_code == 200, r.text
    assert r.json()["season"]["invite_code"] == before


def test_reopening_the_season_keeps_the_diary_invite_code(w: World) -> None:
    before = invite_code_of(w.api, w.a, w.sid)
    detail_ok(w.m.close(w.o.token, w.sid))
    detail_ok(w.m.reopen(w.o.token, w.sid))
    assert invite_code_of(w.api, w.a, w.sid) == before


# ================================================================ 지운 시즌


async def make_t(w: World, engine: Any) -> tuple[dict[str, Any], Person]:
    """다른 링크 시즌 T(주인 O). 공개 전에 O와 C가 답하고, C가 답을 모두 지운다. T는 아직 안 지운다.

    C의 답은 C의 마지막 보이는 답이라 API로 지울 수 없다(answers 계약 `409 last_visible_answer`).
    지우기 전에 DB로 나만 보는 답으로 바꾼다.
    """
    api = w.api
    c = api.person(f"씨{uuid.uuid4().hex[:6]}")
    t = api.new_season(w.o, ["T 질문 하나"], title=f"티-{uuid.uuid4().hex[:6]}")
    answer_once(api, w.o, t)
    c_answer = answer_once(api, c, t)
    await force_private(engine, c_answer["id"])
    assert api.delete_answer(c.token, c_answer["id"]).status_code == 204
    return t, c


async def test_a_deleted_season_bundle_is_null_and_the_request_just_before_had_the_code(
    w: World, auth_db: Any
) -> None:
    t, _ = await make_t(w, auth_db)
    just_before = bundle_of(w.api, w.o, t["id"])
    assert just_before["is_deleted"] is False
    assert just_before["invite_code"] == t["invite_code"]

    r = w.m.delete_season(w.o.token, t["id"])
    assert r.status_code == 204, r.text

    after = bundle_of(w.api, w.o, t["id"])
    assert after["is_deleted"] is True
    assert "invite_code" in after
    assert after["invite_code"] is None
    assert set(after) == DIARY_SEASON_KEYS


async def test_a_deleted_season_bundle_stays_null_on_every_later_request(
    w: World, auth_db: Any
) -> None:
    t, _ = await make_t(w, auth_db)
    assert w.m.delete_season(w.o.token, t["id"]).status_code == 204
    for _ in range(3):
        w.api.clock.advance(DAY)
        w.api.relogin(w.o)
        assert invite_code_of(w.api, w.o, t["id"]) is None


async def test_the_deleted_seasons_code_does_not_open_the_invite_anymore(
    w: World, auth_db: Any
) -> None:
    """계약의 근거 문장: 지운 시즌은 모든 초대 코드 경로에서 `404`다. 그래서 `null`을 준다."""
    t, _ = await make_t(w, auth_db)
    code = invite_code_of(w.api, w.o, t["id"])
    assert w.m.delete_season(w.o.token, t["id"]).status_code == 204
    assert w.api.invite(code).status_code == 404
    assert w.api.summary(w.o.token, code).status_code == 404


@pytest.mark.parametrize(
    "offset",
    [
        pytest.param(-100 * DAY, id="long-ago"),
        pytest.param(timedelta(0), id="now"),
        pytest.param(365 * DAY, id="in-the-future"),
    ],
)
async def test_any_deleted_at_makes_every_viewers_bundle_invite_code_null(
    w: World, auth_db: Any, offset: timedelta
) -> None:
    await set_deleted_at(auth_db, w.sid, w.api.clock() + offset)
    for p in (w.a, w.b, w.o):
        bundle = bundle_of(w.api, p, w.sid)
        assert bundle["is_deleted"] is True
        assert "invite_code" in bundle and bundle["invite_code"] is None


async def test_a_deleted_and_closed_season_bundle_has_invite_code_null(
    w: World, auth_db: Any
) -> None:
    detail_ok(w.m.close(w.o.token, w.sid))
    await set_deleted_at(auth_db, w.sid, w.api.clock())
    bundle = bundle_of(w.api, w.a, w.sid)
    assert (bundle["is_deleted"], bundle["is_closed"]) == (True, True)
    assert bundle["invite_code"] is None


async def test_only_the_deleted_bundle_is_null_and_the_others_keep_their_codes(
    w: World, auth_db: Any
) -> None:
    t, _ = await make_t(w, auth_db)
    assert w.m.delete_season(w.o.token, t["id"]).status_code == 204
    got = {s["id"]: s for s in diary_all(w.api, w.o)}
    assert got[t["id"]]["invite_code"] is None
    assert got[w.sid]["invite_code"] == w.code


# ================================================================ 혼자 시즌


def test_a_solo_season_bundle_has_its_code_and_the_owner_opens_the_summary_with_it(
    w: World,
) -> None:
    api = w.api
    p_season = api.new_season(
        w.o, ["혼자 질문"], title=f"피-{uuid.uuid4().hex[:6]}", visibility="private"
    )
    answer_once(api, w.o, p_season)
    bundle = bundle_of(api, w.o, p_season["id"])
    assert bundle["is_solo"] is True
    assert bundle["invite_code"] == p_season["invite_code"]
    assert DISPLAY_INVITE_CODE.fullmatch(bundle["invite_code"])
    r = api.summary(w.o.token, bundle["invite_code"])
    assert r.status_code == 200, r.text
    assert r.json()["season"]["invite_code"] == bundle["invite_code"]


# ================================================================ 시즌 탭에 없는 시즌


async def test_a_season_with_only_private_answers_is_off_the_season_tab_but_has_the_code(
    w: World, auth_db: Any
) -> None:
    api = w.api
    u_owner = api.person(f"유{uuid.uuid4().hex[:6]}")
    u = api.new_season(u_owner, ["U 질문"], title=f"유-{uuid.uuid4().hex[:6]}")
    a_answer = answer_once(api, w.a, u)
    # 배포 전 데이터처럼: A의 하나뿐인 답을 DB로 나만 보는 답으로 만든다.
    await force_private(auth_db, a_answer["id"])

    tab = season_tab_items(api, w.a)
    assert all(s["invite_code"] != u["invite_code"] for s in tab), tab
    assert all(s["title"] != u["title"] for s in tab), tab

    bundle = bundle_of(api, w.a, u["id"])
    assert [a["is_private"] for a in bundle["answers"]] == [True]
    assert bundle["invite_code"] == u["invite_code"]
    r = api.invite(bundle["invite_code"])
    assert r.status_code == 200, r.text
    assert r.json()["season"]["title"] == u["title"]


# ================================================================ 그 밖의 묶음은 모두 문자열


KINDS = [
    "plain",
    "closed",
    "solo",
    "ownerless",
    "fixed",
    "before-reveal",
    "at-reveal",
    "1us-before-reveal",
    "revealed",
    "past",
    "private-only",
    "archived-question-only",
    "deleted-question-only",
    "owned-by-viewer",
]


@pytest.mark.parametrize("kind", KINDS)
async def test_every_bundle_that_is_not_a_deleted_season_has_the_display_code(
    aapi: AnswerApi, make: Factory, auth_db: Any, kind: str
) -> None:
    me = aapi.person(f"나{uuid.uuid4().hex[:6]}")
    now = aapi.clock()
    owner = me.user_id if kind == "owned-by-viewer" else str((await make.user()).id)
    reveal = {
        "before-reveal": now + DAY,
        "at-reveal": now,
        "1us-before-reveal": now + timedelta(microseconds=1),
        "revealed": now - DAY,
        "past": now - 100 * DAY,
    }.get(kind, now + 2 * DAY)
    spec = await add_season(
        make,
        Book(),
        owner,
        reveal_at=reveal,
        visibility="private" if kind == "solo" else "link",
    )
    canonical = marked_invite_code()
    await set_invite_code(auth_db, spec.id, canonical)
    await put_answer(
        auth_db, spec, 0, me, is_private=(kind == "private-only"), created_at=now - 3 * DAY
    )
    if kind == "closed":
        await set_closed_at(auth_db, spec.id, now - DAY)
    elif kind == "ownerless":
        await set_owner_null(auth_db, spec.id)
    elif kind == "fixed":
        await set_roster_fixed(auth_db, spec.id, now - DAY)
    elif kind == "archived-question-only":
        await set_question_state(auth_db, spec.questions[0][0], "archived")
    elif kind == "deleted-question-only":
        await set_question_state(auth_db, spec.questions[0][0], "deleted")

    [bundle] = diary_all(aapi, me)
    assert bundle["id"] == spec.id
    assert bundle["is_deleted"] is False
    assert bundle["invite_code"] == display_code(canonical)


# ================================================================ 남에게 새지 않음


def captured_selects(call: Any) -> tuple[Any, list[Captured]]:
    with capture_app_sql() as captured:
        r = call()
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "요청에서 SELECT를 잡지 못했다"
    return r, selects


@pytest.mark.parametrize(
    "when",
    [
        pytest.param("s-before-reveal", id="s-before-reveal"),
        pytest.param("s-after-reveal", id="s-after-reveal"),
    ],
)
async def test_an_account_that_did_not_answer_s_never_gets_s_code_from_its_diary_or_an_azit(
    aapi: AnswerApi, auth_db: Any, when: str
) -> None:
    api = aapi
    tag = uuid.uuid4().hex[:6]
    o = api.person(f"주{tag}")
    a = api.person(f"에이{tag}")
    b = api.person(f"비{tag}")
    d = api.person(f"디{tag}")
    now = api.clock()

    # S: O의 링크 시즌. A·B·O가 답한다. D는 답하지 않는다.
    s = api.new_season(o, ["S 질문"], title=f"에스-{tag}", reveal_at=now + 3 * DAY)
    canonical = marked_invite_code()
    await set_invite_code(auth_db, s["id"], canonical)
    shown = display_code(canonical)
    s = {**s, "invite_code": shown}
    for p in (a, b, o):
        answer_once(api, p, s)

    # R: D와 A가 함께한 시즌(공개된 링크 시즌). D가 A의 아지트를 열 수 있게 한다.
    r_season = api.new_season(o, ["R 질문"], title=f"알-{tag}", reveal_at=now + DAY)
    answer_once(api, a, r_season)
    answer_once(api, d, r_season)

    api.clock.set(now + (2 * DAY if when == "s-before-reveal" else 4 * DAY))
    for p in (a, d):
        api.relogin(p)
    forbidden = {canonical, shown}

    # 표지가 의미 있는지: A의 다이어리에는 S의 코드가 있다.
    assert bundle_of(api, a, s["id"])["invite_code"] == shown

    # D의 다이어리: R 묶음만 있고, 응답과 SELECT 결과 행에 S의 코드가 없다.
    resp, selects = captured_selects(lambda: diary(api, d.token, limit=50))
    assert resp.status_code == 200, resp.text
    assert [x["id"] for x in resp.json()["seasons"]] == [r_season["id"]]
    assert resp.json()["seasons"][0]["invite_code"] == r_season["invite_code"]
    for value in forbidden:
        assert value not in resp.text, value
    rows = await rerun_selects(auth_db, selects)
    assert markers_in_rows(rows, forbidden) == set(), "D의 다이어리 SELECT 결과 행에 S의 코드"

    # D가 A의 아지트를 본다: 함께한 시즌은 R뿐이다.
    assert a.nickname is not None
    nickname = a.nickname
    resp, selects = captured_selects(lambda: azit(api, d.token, nickname))
    assert resp.status_code == 200, resp.text
    assert [x["invite_code"] for x in resp.json()["seasons"]] == [r_season["invite_code"]]
    for value in forbidden:
        assert value not in resp.text, value
    rows = await rerun_selects(auth_db, selects)
    assert markers_in_rows(rows, forbidden) == set(), "A의 아지트 SELECT 결과 행에 S의 코드"
