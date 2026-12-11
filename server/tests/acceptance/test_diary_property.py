"""계약: `docs/architecture/contracts/diary.md`(#281) 성질 기반 테스트.

무작위 답 구성(누가 어느 시즌 어느 질문에 답했나, 나만 보는 답인가), 지운 시즌·혼자 시즌, 시각,
보는 계정, `limit`에서 항상 참인 것:

- 끝까지 받은 응답의 답 id 집합 == DB에서 `answers.user_id`가 보는 계정인 답 id 집합.
- 묶음 id 목록 == 보는 계정의 답이 있는 시즌을 계약 순서(지운 시즌 아닌 것 먼저, `reveal_at`
  내림차순, `id`)로 놓은 것. 묶음 안의 답은 계약 순서(공개 전 질문 먼저, `position`).
- `revealed`·`is_solo`·`is_deleted`·`body`·`is_private`가 저장된 값과 같다.
- 각 페이지는 `limit`개 이하이고, 남은 묶음이 있을 때만 `next_cursor`가 있다.

시즌·질문은 테스트 시작 때 한 번 만들고, 예시마다 답 행과 시즌의 `deleted_at`·`visibility`만 SQL로
바꾼다(동기 테스트, `run_sql`·`fetch_rows`).
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, Factory, FakeClock, instant
from tests.acceptance.support_answers import (
    AFTER,
    BEFORE,
    ONE_US,
    AnswerApi,
    Person,
    fetch_rows,
    run_sql,
)
from tests.acceptance.support_diary import (
    Book,
    SeasonSpec,
    add_season,
    diary_pages,
    expected_answer_ids,
    expected_season_ids,
)

T0 = AUTH_T0
DAY = timedelta(days=1)
N_PEOPLE = 3
# 공개일: 둘은 같다(id 순서), 하나는 지난 시각.
REVEALS = [T0 + 2 * DAY, T0 + 2 * DAY, T0 + 5 * DAY, T0 - DAY, T0 + 9 * DAY, T0 + 2 * DAY]
PHASES = [[BEFORE, AFTER, BEFORE], [AFTER, BEFORE], [BEFORE], [BEFORE, BEFORE, AFTER, BEFORE]]


@pytest.fixture
async def pool(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> tuple[list[Person], list[SeasonSpec]]:
    people = [aapi.person(f"성질{i}{uuid.uuid4().hex[:6]}") for i in range(N_PEOPLE)]
    book = Book()
    specs = []
    for i, reveal in enumerate(REVEALS):
        owner = people[i % N_PEOPLE].user_id
        specs.append(
            await add_season(make, book, owner, reveal_at=reveal, phases=PHASES[i % len(PHASES)])
        )
    return people, specs


answer_cell = st.tuples(
    st.integers(0, N_PEOPLE - 1),  # 누가
    st.integers(0, len(REVEALS) - 1),  # 어느 시즌
    st.integers(0, 3),  # 어느 질문(그 시즌 질문 수로 나눈 나머지)
    st.booleans(),  # 나만 보는 답인가
)


def test_the_diary_is_exactly_the_viewers_answers_in_contract_order(
    aapi: AnswerApi,
    clock: FakeClock,
    database_url: str,
    pool: tuple[list[Person], list[SeasonSpec]],
) -> None:
    people, specs = pool
    by_id = {s.id: s for s in specs}

    @given(
        cells=st.lists(answer_cell, max_size=25, unique_by=lambda c: (c[0], c[1], c[2] % 4)),
        deleted=st.sets(st.integers(0, len(REVEALS) - 1)),
        solo=st.sets(st.integers(0, len(REVEALS) - 1)),
        viewer=st.integers(0, N_PEOPLE - 1),
        limit=st.one_of(st.none(), st.integers(1, 7)),
        when=st.sampled_from(
            [T0, T0 + 2 * DAY - ONE_US, T0 + 2 * DAY, T0 + 5 * DAY - ONE_US, T0 + 20 * DAY]
        ),
        body_seed=st.text(min_size=1, max_size=30),
    )
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        cells: list[tuple[int, int, int, bool]],
        deleted: set[int],
        solo: set[int],
        viewer: int,
        limit: int | None,
        when: Any,
        body_seed: str,
    ) -> None:
        body_seed = body_seed.replace("\x00", "") or "답"
        run_sql(database_url, "DELETE FROM answers")
        for s in specs:
            s.answers.clear()
        seen: set[tuple[int, str]] = set()
        for k, (who, si, qi, private) in enumerate(cells):
            spec = specs[si]
            q = spec.questions[qi % len(spec.questions)]
            if (who, q[0]) in seen:
                continue
            seen.add((who, q[0]))
            aid = str(uuid.uuid4())
            body = f"{body_seed}-{k}"
            created = T0 - DAY + timedelta(seconds=k)
            p = people[who]
            run_sql(
                database_url,
                "INSERT INTO answers (id, question_id, user_id, author_nickname, body, "
                "created_at, is_private) VALUES (:id, :q, :u, :n, :b, :c, :p)",
                {
                    "id": uuid.UUID(aid),
                    "q": uuid.UUID(q[0]),
                    "u": uuid.UUID(p.user_id),
                    "n": p.nickname,
                    "b": body,
                    "c": created,
                    "p": private,
                },
            )
            spec.answers[aid] = (p.user_id, q[0], body, private, created)
        for i, s in enumerate(specs):
            s.deleted = i in deleted
            s.visibility = "private" if i in solo else "link"
            run_sql(
                database_url,
                "UPDATE seasons SET deleted_at = :d, visibility = :v WHERE id = :id",
                {"d": T0 if s.deleted else None, "v": s.visibility, "id": uuid.UUID(s.id)},
            )
        clock.set(when)
        me = people[viewer]

        pages = diary_pages(aapi, me, limit=limit)
        got = [b for page in pages for b in page]
        size = limit if limit is not None else 20
        assert all(len(page) <= size for page in pages)
        assert all(len(page) == size for page in pages[:-1]), "남은 묶음이 있으면 꽉 찬 페이지"

        db_ids = {
            str(r[0])
            for r in fetch_rows(
                database_url,
                "SELECT id FROM answers WHERE user_id = :u",
                {"u": uuid.UUID(me.user_id)},
            )
        }
        assert {a["id"] for b in got for a in b["answers"]} == db_ids
        book = Book(seasons=by_id)
        assert [b["id"] for b in got] == expected_season_ids(book, me.user_id)
        for b in got:
            spec = by_id[b["id"]]
            assert b["revealed"] is (when >= spec.reveal_at)
            assert b["is_solo"] is (spec.visibility == "private")
            assert b["is_deleted"] is spec.deleted
            assert instant(b["reveal_at"]) == spec.reveal_at
            assert [a["id"] for a in b["answers"]] == expected_answer_ids(spec, me.user_id)
            for a in b["answers"]:
                user_id, qid, body, private, created = spec.answers[a["id"]]
                assert user_id == me.user_id
                assert (a["question_id"], a["body"], a["is_private"]) == (qid, body, private)
                assert instant(a["created_at"]) == created
                assert a["answer_phase"] == spec.question(qid)[2]
                assert a["question_text"] == spec.question(qid)[3]

    check()
