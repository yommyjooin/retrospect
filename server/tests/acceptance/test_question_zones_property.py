"""계약: `docs/architecture/contracts/seasons.md` "질문 구역과 순서 (#295)" 성질 기반 테스트.

무작위 시즌(구역이 줄지 않는 공개 전 질문 + 어디에나 놓인 공개일 질문)에 무작위 요청(질문 더하기,
구역 바꾸기, 순서 바꾸기, 보관, 다시 보이기, 지우기)을 차례로 보낸 뒤 늘 참인 것:

- 불변식 1: 질문 행이 N개면 `position`은 정확히 1..N.
- 불변식 2: 공개 전 질문 행은 `position` 순으로 구역 순위가 줄지 않는다.
- 불변식 3: 자리를 바꾸는 요청(더하기·구역 바꾸기·순서 바꾸기)은 대상 말고 다른 행끼리의 상대
  순서를 바꾸지 않는다. 보관·다시 보이기·지우기와 실패한 요청은 `position`을 바꾸지 않는다.
- 더하기는 가장 큰 `position`을 1 키우고, 구역 바꾸기·순서 바꾸기는 바꾸지 않는다.
- 행 순서는 계약 문장("구역 끝 자리", 순서 바꾸기의 L')으로 계산한 순서와 같다.
- 응답(`SeasonDetail.questions`)은 지운 질문을 뺀 행을 같은 순서로 준다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import ZONE_RANK, ZONES
from tests.acceptance.support_answers import AFTER, BEFORE, AnswerApi, fetch_rows
from tests.acceptance.support_season_manage import Manage


@dataclass
class Row:
    id: str
    phase: str
    zone: str | None
    state: str = "visible"


def end_slot(rows: list[Row], zone: str) -> int:
    """계약 "구역 끝 자리": `rows`(대상을 이미 뺀 목록)에 넣을 자리(index)."""
    before = [i for i, r in enumerate(rows) if r.phase == BEFORE]
    low = [i for i in before if ZONE_RANK[r_zone(rows[i])] <= ZONE_RANK[zone]]
    if low:
        return max(low) + 1
    if before:
        return min(before)
    return 0


def r_zone(r: Row) -> str:
    assert r.zone is not None
    return r.zone


def visible_before(rows: list[Row]) -> list[Row]:
    return [r for r in rows if r.phase == BEFORE and r.state == "visible"]


def read_rows(url: str, season_id: str) -> list[tuple[str, int, str, str | None, str]]:
    return [
        (str(r[0]), int(r[1]), str(r[2]), r[3], str(r[4]))
        for r in fetch_rows(
            url,
            "SELECT id, position, answer_phase, zone, state FROM questions "
            "WHERE season_id = :s ORDER BY position",
            {"s": uuid.UUID(season_id)},
        )
    ]


op_strategy = st.one_of(
    st.tuples(st.just("add"), st.sampled_from([*ZONES, None]), st.just(0)),
    st.tuples(st.just("zone"), st.sampled_from(ZONES), st.integers(0, 50)),
    st.tuples(st.just("move"), st.integers(0, 6), st.integers(0, 50)),
    st.tuples(st.just("archive"), st.just(None), st.integers(0, 50)),
    st.tuples(st.just("unarchive"), st.just(None), st.integers(0, 50)),
    st.tuples(st.just("delete"), st.just(None), st.integers(0, 50)),
)


def test_positions_stay_1_to_n_zones_stay_grouped_and_other_rows_keep_their_order(
    aapi: AnswerApi, database_url: str
) -> None:
    m = Manage(aapi)

    @given(
        initial=st.lists(st.sampled_from(ZONES), min_size=1, max_size=6).map(
            lambda zs: sorted(zs, key=ZONE_RANK.__getitem__)
        ),
        reveal_spot=st.one_of(st.none(), st.integers(0, 6)),
        ops=st.lists(op_strategy, min_size=1, max_size=8),
    )
    @settings(
        max_examples=30,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(initial: list[str], reveal_spot: int | None, ops: list[tuple[str, Any, int]]) -> None:
        token, _ = aapi.login_user()
        qs: list[Any] = [{"text": f"처음 {i}", "zone": z} for i, z in enumerate(initial)]
        if reveal_spot is not None:
            qs.insert(min(reveal_spot, len(qs)), {"text": "공개일 질문", "answer_phase": AFTER})
        r = aapi.create_season(
            token,
            {
                "title": "성질 시즌",
                "theme": None,
                "questions": qs,
                "reveal_at": (aapi.clock() + timedelta(days=5)).isoformat(),
            },
        )
        assert r.status_code == 201, r.text
        season = r.json()["season"]
        sid = season["id"]
        model = [
            Row(q["id"], q["answer_phase"], q["zone"] if q["answer_phase"] == BEFORE else None)
            for q in season["questions"]
        ]

        for k, (kind, arg, pick) in enumerate(ops):
            before_db = read_rows(database_url, sid)
            before_ids = [x[0] for x in before_db]
            alive = [x for x in model if x.state != "deleted" and x.phase == BEFORE]
            target = alive[pick % len(alive)] if alive else None
            moved: str | None = None
            changed = True
            if kind == "add":
                body: dict[str, Any] = {"text": f"더한 {k} {uuid.uuid4().hex[:6]}"}
                if arg is not None:
                    body["zone"] = arg
                resp = m.add_question(token, sid, body)
                assert resp.status_code == 201, resp.text
                new = next(
                    q for q in resp.json()["season"]["questions"] if q["text"] == body["text"]
                )
                zone = arg or "present"
                row = Row(new["id"], BEFORE, zone)
                model.insert(end_slot(model, zone), row)
                moved = new["id"]
            elif target is None:
                continue
            elif kind == "zone":
                resp = m.patch_question(token, sid, target.id, {"zone": arg})
                if target.state == "archived":
                    assert resp.status_code == 409, resp.text
                    changed = False
                else:
                    assert resp.status_code == 200, resp.text
                    if target.zone != arg:
                        model.remove(target)
                        target.zone = arg
                        model.insert(end_slot(model, arg), target)
                    moved = target.id
            elif kind == "move":
                lst = [x for x in visible_before(model) if x.zone == target.zone]
                index = arg
                resp = m.patch_question(token, sid, target.id, {"zone_index": index})
                if target.state == "archived":
                    assert resp.status_code == 409, resp.text
                    changed = False
                elif not 1 <= index <= len(lst):
                    assert resp.status_code == 400, resp.text
                    assert resp.json() == {"error": "invalid_zone_index"}
                    changed = False
                else:
                    assert resp.status_code == 200, resp.text
                    rest = [x for x in lst if x is not target]
                    if lst.index(target) + 1 != index:
                        model.remove(target)
                        if index <= len(rest):
                            at = model.index(rest[index - 1])
                        else:
                            at = model.index(rest[-1]) + 1
                        model.insert(at, target)
                    moved = target.id
            elif kind == "archive":
                resp = m.archive(token, sid, target.id)
                last = target.state == "visible" and len(visible_before(model)) == 1
                if last:
                    assert resp.status_code == 409, resp.text
                    changed = False
                else:
                    assert resp.status_code == 200, resp.text
                    target.state = "archived"
            elif kind == "unarchive":
                resp = m.unarchive(token, sid, target.id)
                assert resp.status_code == 200, resp.text
                target.state = "visible"
            else:
                resp = m.delete_question(token, sid, target.id)
                last = target.state == "visible" and len(visible_before(model)) == 1
                if last:
                    assert resp.status_code == 409, resp.text
                    changed = False
                else:
                    assert resp.status_code == 200, resp.text
                    target.state = "deleted"

            after_db = read_rows(database_url, sid)
            # 불변식 1·2
            assert [x[1] for x in after_db] == list(range(1, len(after_db) + 1)), after_db
            ranks = [ZONE_RANK[str(x[3])] for x in after_db if x[2] == BEFORE]
            assert ranks == sorted(ranks), after_db
            # 계약 문장으로 계산한 순서·구역·상태와 같다.
            assert [(x[0], x[3], x[4]) for x in after_db] == [
                (x.id, x.zone, x.state) for x in model
            ], (kind, arg, pick)
            after_ids = [x[0] for x in after_db]
            if moved is None or not changed:
                # 자리를 바꾸지 않는 요청과 실패한 요청은 position을 바꾸지 않는다.
                assert after_ids == before_ids
            else:
                # 불변식 3
                assert [i for i in after_ids if i != moved] == [i for i in before_ids if i != moved]
                top_before = len(before_ids)
                assert len(after_ids) == top_before + (1 if kind == "add" else 0)
            # 응답은 지운 질문을 뺀 같은 순서다.
            shown = [q["id"] for q in aapi.get_season(token, sid).json()["season"]["questions"]]
            assert shown == [x[0] for x in after_db if x[4] != "deleted"]

    check()
