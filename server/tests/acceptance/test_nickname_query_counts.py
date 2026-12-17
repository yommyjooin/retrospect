"""계약: `docs/architecture/contracts/answers.md` "쿼리 수"(#76 2b, 0f09585).

- 셈: 요청 하나를 처리하는 동안 `sqlalchemy.engine.Engine` 클래스에 건 `before_cursor_execute`가
  불린 횟수. 성공(2xx)하는 요청에 적용하고 데이터 수와 상관없다.
- 상한: `POST /me/profile` 7, `PUT /me/nickname` 8(답 수와 상관없음),
  `POST /me/nickname-suggestions` 5.

`PUT /me/nickname`은 성공의 네 갈래(#487: 같은 글자, 같은 키 다른 모양, 새 키, 자신이 잡아 둔 키)를
답 0개와 50개에서 센다. 변경권 2장 이상은 DB에 직접 넣는다.
"""

from __future__ import annotations

import secrets
from collections.abc import Callable
from datetime import timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import AnswerApi, nickname_key_of
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_nickname import (
    DAYS_30,
    insert_holds,
    insert_named_users,
    load_words,
    nickname_tickets,
    set_nickname_tickets,
)

CAP_PROFILE = 7
CAP_PUT = 8
CAP_SUGGESTIONS = 5


def assert_within(
    call: Callable[[], httpx.Response], cap: int, label: str, status: int = 200
) -> int:
    with count_queries() as captured:
        r = call()
    assert r.status_code == status, (label, r.status_code, r.text)
    n = len(captured)
    assert n <= cap, f"{label}: 쿼리 {n}개 > 상한 {cap}\n" + "\n---\n".join(
        c.statement for c in captured
    )
    return n


@pytest.mark.parametrize("answers", [0, 50], ids=["no-answers", "50-answers"])
async def test_every_kind_of_nickname_change_takes_at_most_8_queries_whatever_the_answer_count(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any, answers: int
) -> None:
    a = aapi.person("지니")
    await set_nickname_tickets(auth_db, a.user_id, 3)
    for s in range(answers // 10):
        season = aapi.new_season(a, [f"질문{i}" for i in range(10)])
        for q in season["questions"]:
            aapi.answer(a, season["invite_code"], q["id"], f"답{s}-{q['id'][:4]}")
    put = aapi.put_nickname
    assert_within(lambda: put(a.token, {"nickname": "지니"}), CAP_PUT, "same text")
    assert_within(lambda: put(a.token, {"nickname": "지 니"}), CAP_PUT, "same key")
    assert_within(lambda: put(a.token, {"nickname": "보리"}), CAP_PUT, "new key")
    clock.advance(timedelta(days=1))
    assert_within(lambda: put(a.token, {"nickname": "지니"}), CAP_PUT, "own held key")
    assert await nickname_tickets(auth_db, a.user_id) == 0


@pytest.mark.parametrize("others", [0, 2000], ids=["no-other-accounts", "2000-accounts"])
async def test_suggestions_take_at_most_5_queries(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, others: int
) -> None:
    words = load_words()
    request = "별빛Qz"
    if others:
        # 후보가 될 수 있는 이름 대부분을 쓰이거나 잡아 둔 상태로 만든다.
        mb = [f"{m} 별빛Qz" for m in words.modifiers if len(m) <= 14]
        mn = [f"{m} {n}" for m in words.modifiers for n in words.nouns]
        used = [*mb[::2], *mn[::2]][:others]
        await insert_named_users(auth_db, used, clock())
        filler = [f"쿼리{i}{secrets.token_hex(3)}" for i in range(max(0, others - len(used)))]
        ids = await insert_named_users(auth_db, filler or ["쿼리홀더"], clock())
        held = {nickname_key_of(s) for s in [*mb[1::2], *mn[1::2]]}
        await insert_holds(auth_db, ids[0], sorted(held), clock() + DAYS_30)
    me = aapi.person()
    for _ in range(4):
        assert_within(
            lambda: aapi.nickname_suggestions(me.token, {"nickname": request}),
            CAP_SUGGESTIONS,
            "suggestions",
        )


async def test_a_first_profile_takes_at_most_7_queries_with_holds_present(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    ids = await insert_named_users(auth_db, [f"쿼리{i}" for i in range(50)], clock())
    await insert_holds(auth_db, ids[0], [f"잡힌쿼리{i}" for i in range(50)], clock() + DAYS_30)
    me = aapi.person()
    body = {"nickname": f"쿼리나{secrets.token_hex(3)}", "icon": fresh_icon()}
    assert_within(lambda: aapi.post_profile(me.token, body), CAP_PROFILE, "POST 201", status=201)
    assert_within(lambda: aapi.post_profile(me.token, body), CAP_PROFILE, "POST retry 200")
