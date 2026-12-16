"""계약: `docs/architecture/contracts/azits.md` "기념품 셈", "함께한 시즌", "순서" 성질 기반
테스트 (#501).

무작위 답 배치(누가 어느 시즌 어느 질문에, 나만 보는 답인가)와 시각, 보는 계정, `limit`에서 늘
참인 것:

- O의 `GET /me/azit` `keepsakes` == 계약 규칙으로 계산한 기대값(받은·곧 올, `reveal_at`,
  `sole_answer_id`, 순서).
- 같은 DB·같은 `clock()`에서 V의 `GET /azits/{O}` `keepsakes`의 (`object_type`, `year`) 목록·순서 ==
  O의 `GET /me/azit` `keepsakes` 중 `received` 항목의 목록·순서. 모든 항목은 `received`,
  `reveal_at` null.
- `GET /azits/{O}`를 끝까지 이어 받은 `seasons` == 함께한 시즌의 기대 목록(순서 포함). 함께한 시즌이
  없으면 `404 not_found`.

시즌·질문은 테스트 시작 때 한 번 만들고, 예시마다 답 행만 SQL로 바꾼다(동기 테스트, `run_sql`).
V와 O는 O가 주인인 고정 시즌(V의 답 하나)으로 늘 함께한다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, Factory, FakeClock
from tests.acceptance.support_answers import ONE_US, AnswerApi, Person, assert_error, run_sql
from tests.acceptance.support_azits import (
    AnswerM,
    AzWorld,
    azit,
    azit_all,
    joint_view,
    keepsake_pairs,
    my_azit_ok,
    normalize_my,
    seasons_view,
)

T0 = AUTH_T0
DAY = timedelta(days=1)

SEASONS: list[tuple[str, str, datetime, dict[str, Any]]] = [
    # (이름, 주인: "none"|"V"|"O"|"X", reveal_at, 옵션)
    ("y25", "none", datetime(2025, 12, 24, 15, 0, tzinfo=UTC), {}),
    ("y26", "none", datetime(2026, 12, 24, 15, 0, tzinfo=UTC), {}),
    ("y26w", "none", datetime(2026, 12, 24, 15, 0, tzinfo=UTC), {"object_type": "wreath"}),
    ("seoul27", "none", datetime(2026, 12, 31, 15, 0, tzinfo=UTC), {}),
    ("seoul26", "none", datetime(2026, 12, 31, 14, 59, 59, 999999, tzinfo=UTC), {}),
    (
        "solo",
        "O",
        datetime(2026, 6, 1, tzinfo=UTC),
        {"visibility": "private", "object_type": "star"},
    ),
    ("deleted", "X", datetime(2025, 6, 1, tzinfo=UTC), {"deleted": True, "object_type": "sock"}),
    ("closed", "none", datetime(2025, 3, 1, tzinfo=UTC), {"closed": True, "object_type": "candle"}),
    (
        "ownerless",
        "X",
        datetime(2026, 2, 1, tzinfo=UTC),
        {"ownerless": True, "object_type": "wreath"},
    ),
    ("f2", "none", T0 + 2 * DAY, {}),
    ("f5", "none", T0 + 5 * DAY, {}),
    ("f2w", "none", T0 + 2 * DAY, {"object_type": "wreath"}),
    ("fixed", "none", T0 + 9 * DAY, {"fixed": True}),
    (
        "archived",
        "none",
        datetime(2026, 4, 1, tzinfo=UTC),
        {"states": ["archived", "visible"], "object_type": "bell"},
    ),
    ("v-owns", "V", datetime(2025, 9, 1, tzinfo=UTC), {}),
    ("o-owns-later", "O", T0 + 5 * DAY, {}),
]
WHEN = [T0, T0 + 2 * DAY - ONE_US, T0 + 2 * DAY, T0 + 5 * DAY, T0 + 12 * DAY]


@dataclass
class Pool:
    w: AzWorld
    v: Person
    o: Person
    x: Person
    anchor: AnswerM


@pytest.fixture
async def pool(aapi: AnswerApi, make: Factory, auth_db: Any) -> Pool:
    w = AzWorld(aapi, make, auth_db)
    v, o, x = w.person("성질V"), w.person("성질O"), w.person("성질X")
    who = {"none": None, "V": v, "O": o, "X": x}
    await w.season("anchor", o, datetime(2024, 12, 24, 15, 0, tzinfo=UTC))
    anchor = await w.answer("anchor", 0, v)
    for name, owner, reveal, kw in SEASONS:
        await w.season(name, who[owner], reveal, **kw)
    return Pool(w=w, v=v, o=o, x=x, anchor=anchor)


@st.composite
def grids(draw: st.DrawFn) -> list[tuple[int, int, int, bool]]:
    """(누가, 어느 시즌, 어느 질문, 나만 보는 답인가) 목록. 칸마다 답할지를 따로 뽑는다.

    `sparse`가 클수록 답이 드물다(촘촘한 배치와 드문 배치를 모두 본다).
    """
    sparse = draw(st.sampled_from([0, 2, 6, 20, 60]))
    pick = st.integers(0, sparse + 1)
    out: list[tuple[int, int, int, bool]] = []
    for who in range(3):
        for si in range(len(SEASONS)):
            for qi in range(2):
                c = draw(pick)
                if c <= 1:
                    out.append((who, si, qi, c == 1))
    return out


def put_answers(url: str, p: Pool, cells: list[tuple[int, int, int, bool]]) -> list[AnswerM]:
    people = [p.v, p.o, p.x]
    rows: list[AnswerM] = []
    seen: set[tuple[int, str]] = set()
    for k, (who, si, qi, private) in enumerate(cells):
        s = p.w.seasons[SEASONS[si][0]]
        qid = s.question_ids[qi]
        if (who, qid) in seen:
            continue
        seen.add((who, qid))
        person = people[who]
        rows.append(
            AnswerM(
                name=f"h{k}",
                id=str(uuid.uuid4()),
                season=s.name,
                question_id=qid,
                user_id=person.user_id,
                private=private,
                body=f"성질본문-{k}",
                created_at=T0 - DAY + timedelta(seconds=k),
            )
        )
    run_sql(url, "DELETE FROM answers WHERE id <> :keep", {"keep": uuid.UUID(p.anchor.id)})
    if rows:
        values = []
        params: dict[str, Any] = {}
        nick = {pp.user_id: pp.nickname for pp in people}
        for i, a in enumerate(rows):
            values.append(f"(:id{i}, :q{i}, :u{i}, :n{i}, :b{i}, :c{i}, :p{i})")
            params |= {
                f"id{i}": uuid.UUID(a.id),
                f"q{i}": uuid.UUID(a.question_id),
                f"u{i}": uuid.UUID(a.user_id),
                f"n{i}": nick[a.user_id],
                f"b{i}": a.body,
                f"c{i}": a.created_at,
                f"p{i}": a.private,
            }
        columns = "id, question_id, user_id, author_nickname, body, created_at, is_private"
        statement = " ".join(["INSERT INTO answers (", columns, ") VALUES", ", ".join(values)])
        run_sql(url, statement, params)
    return rows


def test_visit_keepsakes_equal_my_received_and_both_follow_the_rules(
    pool: Pool, clock: FakeClock, database_url: str
) -> None:
    p = pool
    api = p.w.api

    @given(
        cells=grids(),
        when=st.sampled_from(WHEN),
        viewer=st.sampled_from(["V", "X"]),
        limit=st.one_of(st.none(), st.integers(1, 4)),
    )
    @settings(
        max_examples=150,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        cells: list[tuple[int, int, int, bool]], when: datetime, viewer: str, limit: int | None
    ) -> None:
        p.w.answers = [p.anchor, *put_answers(database_url, p, cells)]
        api.clock.set(when)
        o = p.o
        v = p.v if viewer == "V" else p.x
        assert o.nickname is not None

        mine = my_azit_ok(api, o)["keepsakes"]
        assert normalize_my(mine) == p.w.my(o)

        joint = p.w.joint(v, o)
        if not joint:
            assert_error(azit(api, v.token, o.nickname), 404, "not_found")
            return
        seasons, first = azit_all(api, v, o.nickname, limit=limit)
        assert seasons_view(seasons) == [joint_view(s) for s in joint]
        visit = first["keepsakes"]
        assert keepsake_pairs(visit) == keepsake_pairs(mine, "received")
        assert all(k["state"] == "received" and k["reveal_at"] is None for k in visit)
        assert visit == p.w.received(o)

    check()


def test_my_azit_of_every_account_follows_the_rules(
    pool: Pool, clock: FakeClock, database_url: str
) -> None:
    p = pool
    api = p.w.api

    @given(cells=grids(), when=st.sampled_from(WHEN))
    @settings(
        max_examples=80,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(cells: list[tuple[int, int, int, bool]], when: datetime) -> None:
        p.w.answers = [p.anchor, *put_answers(database_url, p, cells)]
        api.clock.set(when)
        for person in (p.v, p.o, p.x):
            assert normalize_my(my_azit_ok(api, person)["keepsakes"]) == p.w.my(person)

    check()
