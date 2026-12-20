"""계약: `docs/architecture/contracts/diary.md` "초대 코드 (#544)" 성질 기반 테스트.

무작위 시즌 상태 조합(지운 시즌, 닫힌 시즌, 혼자 시즌, 주인 없는 시즌, 고정된 시즌, 질문 상태), 보는
계정의 답(나만 보는 답인가), 시각, `limit`에서 항상 참인 것:

- 묶음마다 `is_deleted`가 `false` ↔ `invite_code`가 문자열.
- 문자열이면 그 시즌 `Season.invite_code`(정규형)의 보여주는 형(`XXXX-XXXX`)이다.
- `invite_code` 키는 모든 묶음에 있다.

시즌·질문은 테스트 시작 때 한 번 만들고 정해 둔 초대 코드를 넣는다. 예시마다 답 행과
계약에 있는 열만 SQL로 바꾼다(동기 테스트, `run_sql`): `deleted_at`·`closed_at`·
`visibility`·`owner_user_id`·`roster_fixed_at`, `questions.state`.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, DISPLAY_INVITE_CODE, Factory, FakeClock
from tests.acceptance.support_answers import AFTER, BEFORE, ONE_US, AnswerApi, Person, run_sql
from tests.acceptance.support_azits import display_code, marked_invite_code
from tests.acceptance.support_diary import Book, SeasonSpec, add_season, diary_pages

T0 = AUTH_T0
DAY = timedelta(days=1)
N_SEASONS = 6
REVEALS = [T0 + 2 * DAY, T0 - DAY, T0 + 2 * DAY, T0 - 100 * DAY, T0 + 9 * DAY, T0]
QUESTION_STATES = ("visible", "archived", "deleted")

season_state = st.fixed_dictionaries(
    {
        "deleted": st.booleans(),
        "closed": st.booleans(),
        "solo": st.booleans(),
        "ownerless": st.booleans(),
        "fixed": st.booleans(),
        "question_state": st.sampled_from(QUESTION_STATES),
        # 보는 계정의 답: 없음 / 보이는 답 / 나만 보는 답
        "answer": st.sampled_from(["none", "visible", "private"]),
    }
)


@pytest.fixture
async def pool(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> tuple[Person, str, list[SeasonSpec], dict[str, str]]:
    from sqlalchemy import text

    viewer = aapi.person(f"코드성질{uuid.uuid4().hex[:6]}")
    owner = str((await make.user()).id)
    book = Book()
    specs: list[SeasonSpec] = []
    codes: dict[str, str] = {}
    for reveal in REVEALS:
        spec = await add_season(make, book, owner, reveal_at=reveal, phases=[BEFORE, AFTER])
        canonical = marked_invite_code()
        async with auth_db.begin() as conn:
            await conn.execute(
                text("UPDATE seasons SET invite_code = :c WHERE id = :id"),
                {"c": canonical, "id": uuid.UUID(spec.id)},
            )
        codes[spec.id] = canonical
        specs.append(spec)
    return viewer, owner, specs, codes


def test_is_deleted_false_if_and_only_if_invite_code_is_the_display_form_of_the_season_code(
    aapi: AnswerApi,
    clock: FakeClock,
    database_url: str,
    pool: tuple[Person, str, list[SeasonSpec], dict[str, str]],
) -> None:
    viewer, owner, specs, codes = pool

    @given(
        states=st.lists(season_state, min_size=N_SEASONS, max_size=N_SEASONS),
        limit=st.one_of(st.none(), st.integers(1, 4)),
        when=st.sampled_from([T0, T0 + 2 * DAY - ONE_US, T0 + 2 * DAY, T0 + 20 * DAY]),
    )
    @settings(
        max_examples=50,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(states: list[dict[str, Any]], limit: int | None, when: Any) -> None:
        run_sql(database_url, "DELETE FROM answers")
        expected_deleted: dict[str, bool] = {}
        for spec, st_ in zip(specs, states, strict=True):
            sid = uuid.UUID(spec.id)
            run_sql(
                database_url,
                "UPDATE seasons SET deleted_at = :d, closed_at = :c, visibility = :v, "
                "owner_user_id = :o, roster_fixed_at = :f WHERE id = :id",
                {
                    "d": T0 - DAY if st_["deleted"] else None,
                    "c": T0 - DAY if st_["closed"] else None,
                    "v": "private" if st_["solo"] else "link",
                    "o": None if st_["ownerless"] else uuid.UUID(owner),
                    "f": T0 - DAY if st_["fixed"] else None,
                    "id": sid,
                },
            )
            qid = uuid.UUID(spec.questions[0][0])
            run_sql(
                database_url,
                "UPDATE questions SET state = :s WHERE id = :id",
                {"s": st_["question_state"], "id": qid},
            )
            if st_["answer"] != "none":
                run_sql(
                    database_url,
                    "INSERT INTO answers (id, question_id, user_id, author_nickname, body, "
                    "created_at, is_private) VALUES (:id, :q, :u, :n, :b, :c, :p)",
                    {
                        "id": uuid.uuid4(),
                        "q": qid,
                        "u": uuid.UUID(viewer.user_id),
                        "n": viewer.nickname,
                        "b": "코드 성질 답",
                        "c": T0 - 2 * DAY,
                        "p": st_["answer"] == "private",
                    },
                )
                expected_deleted[spec.id] = bool(st_["deleted"])
        clock.set(when)

        got = [b for page in diary_pages(aapi, viewer, limit=limit) for b in page]
        assert {b["id"] for b in got} == set(expected_deleted)
        for b in got:
            assert "invite_code" in b, b
            assert b["is_deleted"] is expected_deleted[b["id"]]
            assert (b["is_deleted"] is False) == isinstance(b["invite_code"], str), b
            if b["is_deleted"]:
                assert b["invite_code"] is None, b
            else:
                assert DISPLAY_INVITE_CODE.fullmatch(b["invite_code"]), b
                assert b["invite_code"] == display_code(codes[b["id"]]), b

    check()
