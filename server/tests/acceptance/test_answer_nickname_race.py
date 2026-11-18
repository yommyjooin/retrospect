"""계약: `docs/architecture/contracts/answers.md` "데이터" 동시성 문장(b294d39).

> 같은 계정의 답 작성(`POST /invites/{code}/answers`)과 닉네임 바꾸기(`PUT /me/nickname`)가 동시에
> 일어나도, 모두 끝난 뒤 그 계정의 모든 답의 `author_nickname`은 그 계정의 `nickname`과 같다.
> 두 요청의 응답은 각자의 규칙대로(`201`/`409`, `200`/`409`)이고 `503`이 아니다.

경쟁은 확률적이라 한 번만 겨루면 틀린 구현도 통과할 수 있다. 그래서 같은 DB를 쓰는 앱을 여러 개 띄워
(앱마다 자기 이벤트 루프) 요청을 나눠 보내고, 매번 새 질문으로 여러 판을 겨룬다.
올바른 구현에서는 어느 판도 실패하지 않는다(확률이 아니라 계약이 보장하는 성질만 확인한다).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from functools import partial
from typing import Any

import httpx
from sqlalchemy import select

# isort: split
from app.db.models import Answer, User

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_answers import (
    AnswerApi,
    AnswerAppFactory,
    Person,
    nickname_key_of,
)

ROUNDS = 12
QUESTIONS_PER_ROUND = 10  # seasons 계약: 시즌당 질문 1-10
RENAMES_PER_ROUND = 4
APPS = 4


async def stored_state(engine: Any, user_id: str) -> tuple[str | None, str | None, list[str]]:
    uid = uuid.UUID(user_id)
    async with engine.connect() as conn:
        nick, key = (
            await conn.execute(select(User.nickname, User.nickname_key).where(User.id == uid))
        ).one()
        authors = [
            r[0]
            for r in await conn.execute(select(Answer.author_nickname).where(Answer.user_id == uid))
        ]
    return nick, key, authors


def one_round(
    apps: list[AnswerApi], owner: Person, me: Person, rnd: int
) -> tuple[list[httpx.Response], list[httpx.Response], list[str]]:
    api = apps[0]
    season = api.new_season(owner, [f"{rnd}판 질문 {i}" for i in range(QUESTIONS_PER_ROUND)])
    code = season["invite_code"]
    values = [f"경주{rnd}-{j}" for j in range(RENAMES_PER_ROUND)]
    posts: list[Callable[[], httpx.Response]] = [
        partial(
            apps[i % len(apps)].post_answer,
            me.token,
            code,
            {"question_id": q["id"], "body": f"{rnd}판 답 {i}"},
        )
        for i, q in enumerate(season["questions"])
    ]
    puts: list[Callable[[], httpx.Response]] = [
        partial(apps[(j + 1) % len(apps)].put_nickname, me.token, {"nickname": v})
        for j, v in enumerate(values)
    ]
    # 닉네임 바꾸기를 답 작성 사이사이에 끼워 넣는다.
    calls: list[tuple[str, Callable[[], httpx.Response]]] = []
    step = max(1, len(posts) // len(puts))
    for i, post in enumerate(posts):
        if i % step == 0 and puts:
            calls.append(("put", puts.pop(0)))
        calls.append(("post", post))
    calls.extend(("put", put) for put in puts)
    results = run_concurrently([fn for _, fn in calls])
    post_results = [r for (kind, _), r in zip(calls, results, strict=True) if kind == "post"]
    put_results = [r for (kind, _), r in zip(calls, results, strict=True) if kind == "put"]
    assert len(post_results) == QUESTIONS_PER_ROUND
    assert len(put_results) == RENAMES_PER_ROUND
    return post_results, put_results, values


async def test_concurrent_answers_and_nickname_changes_by_one_account_leave_all_authors_equal(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory() for _ in range(APPS)]
    api = apps[0]
    owner = api.person("경주주인")
    me = api.person("경주시작")
    previous = "경주시작"
    created = 0
    for rnd in range(ROUNDS):
        posts, puts, values = one_round(apps, owner, me, rnd)

        statuses = [r.status_code for r in posts] + [r.status_code for r in puts]
        assert {r.status_code for r in posts} <= {201, 409}, [
            (r.status_code, r.text) for r in posts
        ]
        assert {r.status_code for r in puts} <= {200, 409}, [(r.status_code, r.text) for r in puts]
        assert 503 not in statuses
        for r in posts + puts:
            if r.status_code == 409:
                body = r.json()
                assert set(body) == {"error"} and isinstance(body["error"], str), r.text
        ok_values = {r.json()["nickname"] for r in puts if r.status_code == 200}
        assert ok_values <= set(values)
        created += sum(r.status_code == 201 for r in posts)

        nick, key, authors = await stored_state(auth_db, me.user_id)
        if ok_values:
            assert nick in ok_values, (rnd, nick, ok_values)
        else:
            assert nick == previous
        assert key == nickname_key_of(nick or "")
        assert len(authors) == created
        mismatched = [a for a in authors if a != nick]
        assert not mismatched, f"{rnd}판: nickname={nick!r}, 다른 author_nickname={mismatched!r}"
        previous = nick or previous

    assert api.get_nickname(me.token).json() == {"nickname": previous}


async def test_answers_created_while_the_nickname_changes_show_the_final_nickname_in_the_tree(
    answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    apps = [answer_app_factory() for _ in range(APPS)]
    api = apps[0]
    owner = api.person("트리주인")
    me = api.person("트리시작")
    season = api.new_season(owner, [f"질문 {i}" for i in range(QUESTIONS_PER_ROUND)])
    code = season["invite_code"]
    calls: list[Callable[[], httpx.Response]] = []
    for i, q in enumerate(season["questions"]):
        calls.append(
            partial(
                apps[i % APPS].post_answer, me.token, code, {"question_id": q["id"], "body": "답"}
            )
        )
        if i % 3 == 0:
            calls.append(
                partial(apps[(i + 1) % APPS].put_nickname, me.token, {"nickname": f"트리{i}"})
            )
    results = run_concurrently(calls)
    assert all(r.status_code in {200, 201, 409} for r in results), [r.text for r in results]
    nick, _key, _authors = await stored_state(auth_db, me.user_id)
    tree = api.tree_ok(me, code)
    mine = [a for a in tree["answers"] if a["is_mine"]]
    assert len(mine) == sum(r.status_code == 201 for r in results)
    assert {a["author_nickname"] for a in mine} <= {nick}
