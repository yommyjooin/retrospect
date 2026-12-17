"""계약: `docs/architecture/contracts/accounts-delete.md` "경계와 오류" 동시성.

1. 같은 계정이 같은 맞는 `code`로 `POST /me/delete`를 동시에 여러 번 보내면 정확히 하나만 `204`,
   나머지는 `400 invalid_code` 또는 `401`(`503`이 아니다).
2. 삭제와 같은 계정의 답 작성·닉네임 바꾸기·시즌 만들기가 동시에 일어나면, 모두 끝난 뒤 그 계정의
   행, 그 계정의 답, 그 계정이 주인인 시즌이 남지 않는다. 다른 요청의 응답은 각자 규칙의 성공 또는
   `401`.
3. 내가 주인인 시즌에 다른 계정이 답을 쓰는 것과 삭제가 동시에 일어나면, `201`을 받은 답은 삭제
   뒤에도 남아 있다(그 시즌은 남길 시즌). 시즌이 지워졌다면 그 계정의 응답은 정확히
   `404 not_found`다(`400 invalid_question`이나 `503`이 아니다, 6ffd912).

경쟁은 확률적이라 같은 DB를 쓰는 앱을 여러 개 띄워(앱마다 자기 이벤트 루프) 여러 판을 겨룬다.
올바른 구현에서는 어느 판도 실패하지 않는다.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from datetime import timedelta
from functools import partial
from typing import Any

import httpx
from sqlalchemy import select

# isort: split
from app.db.models import Answer, Season, User

# isort: split
from tests.acceptance.support import run_concurrently
from tests.acceptance.support_delete import (
    SEC,
    DeleteApi,
    DeleteAppFactory,
    all_rows,
    user_row,
)

APPS = 4
ROUNDS = 8


async def leftovers(engine: Any, user_id: str) -> tuple[int, int, int]:
    uid = uuid.UUID(user_id)
    async with engine.connect() as conn:
        users = len((await conn.execute(select(User.id).where(User.id == uid))).all())
        answers = len((await conn.execute(select(Answer.id).where(Answer.user_id == uid))).all())
        seasons = len(
            (await conn.execute(select(Season.id).where(Season.owner_user_id == uid))).all()
        )
    return users, answers, seasons


def _err(r: httpx.Response) -> str | None:
    try:
        body = r.json()
    except ValueError:
        return None
    return body.get("error") if isinstance(body, dict) else None


async def test_concurrent_deletes_with_the_same_code_succeed_exactly_once(
    delete_app_factory: DeleteAppFactory, auth_db: Any
) -> None:
    apps = [delete_app_factory() for _ in range(APPS)]
    api = apps[0]
    for rnd in range(ROUNDS):
        me = api.person(f"동시삭제{rnd}")
        owner_season = api.new_season(me, ["질문"])
        api.answer(me, owner_season["invite_code"], owner_season["questions"][0]["id"], "답")
        user = await user_row(auth_db, me.user_id)
        assert user is not None
        phone_hash = str(user["phone_hash"])
        code = api.delete_code(me)
        calls: list[Callable[[], httpx.Response]] = [
            partial(apps[i % APPS].delete_account, me.token, {"code": code}) for i in range(6)
        ]
        results = run_concurrently(calls)
        statuses = [r.status_code for r in results]
        assert statuses.count(204) == 1, (rnd, statuses, [r.text for r in results])
        for r in results:
            if r.status_code == 204:
                continue
            assert r.status_code in (400, 401), (rnd, r.status_code, r.text)
            assert _err(r) == ("invalid_code" if r.status_code == 400 else "unauthorized")
        assert await leftovers(auth_db, me.user_id) == (0, 0, 0)
        # 늦게 끝난 요청이 이 번호의 인증번호·번호 상태 행을 다시 만들지 않는다.
        rows = json.dumps(await all_rows(auth_db))
        assert phone_hash not in rows, f"{rnd}판: 삭제 뒤 phone_hash가 남았다"


async def test_deleting_while_the_same_account_answers_renames_and_creates_seasons_leaves_nothing(
    delete_app_factory: DeleteAppFactory, auth_db: Any
) -> None:
    apps = [delete_app_factory() for _ in range(APPS)]
    api = apps[0]
    host = api.person("동시주인")
    target = api.new_season(host, [f"질문 {i}" for i in range(10)])
    qids = [q["id"] for q in target["questions"]]
    # #487: 두 PUT은 변경권 1장을 다투므로 하나는 `409 nickname_change_unavailable`일 수 있다.
    allowed: dict[str, set[int]] = {
        "post": {201, 401},
        "put": {200, 401, 409},
        "create": {201, 401},
    }
    for rnd in range(ROUNDS):
        me = api.person(f"동시{rnd}")
        mine = api.new_season(me, ["내 질문"])
        api.answer(me, target["invite_code"], qids[rnd % len(qids)], "먼저 쓴 답")
        code = api.delete_code(me)
        reveal = (api.clock() + timedelta(days=3)).isoformat()
        calls: list[tuple[str, Callable[[], httpx.Response]]] = [
            ("delete", partial(apps[0].delete_account, me.token, {"code": code})),
        ]
        for i in range(3):
            q = qids[(rnd + 1 + i) % len(qids)]
            calls.append(
                (
                    "post",
                    partial(
                        apps[(i + 1) % APPS].post_answer,
                        me.token,
                        target["invite_code"],
                        {"question_id": q, "body": f"{rnd}판 답 {i}"},
                    ),
                )
            )
        calls.append(
            (
                "post",
                partial(
                    apps[2].post_answer,
                    me.token,
                    mine["invite_code"],
                    {"question_id": mine["questions"][0]["id"], "body": "내 시즌 답"},
                ),
            )
        )
        for i in range(2):
            calls.append(
                (
                    "put",
                    partial(
                        apps[(i + 2) % APPS].put_nickname, me.token, {"nickname": f"바꿈{rnd}-{i}"}
                    ),
                )
            )
            calls.append(
                (
                    "create",
                    partial(
                        apps[(i + 3) % APPS].create_season,
                        me.token,
                        {"title": f"동시 시즌 {i}", "questions": ["q"], "reveal_at": reveal},
                    ),
                )
            )
        results = run_concurrently([fn for _, fn in calls])
        for (kind, _), r in zip(calls, results, strict=True):
            if kind == "delete":
                assert r.status_code == 204, (rnd, r.status_code, r.text)
            else:
                assert r.status_code in allowed[kind], (rnd, kind, r.status_code, r.text)
                if r.status_code == 401:
                    assert _err(r) == "unauthorized"
                if r.status_code == 409:
                    assert _err(r) == "nickname_change_unavailable"  # #487
        assert await leftovers(auth_db, me.user_id) == (0, 0, 0), rnd
        api.clock.advance(1 * SEC)


async def test_an_answer_that_got_201_during_the_owners_deletion_survives_and_keeps_the_season(
    delete_app_factory: DeleteAppFactory, auth_db: Any
) -> None:
    apps = [delete_app_factory() for _ in range(APPS)]
    api: DeleteApi = apps[0]
    guests = [api.person(f"손{i}") for i in range(3)]
    for rnd in range(ROUNDS * 2):
        owner = api.person(f"떠날주인{rnd}")
        season = api.new_season(owner, ["질문 하나", "질문 둘"])
        code = api.delete_code(owner)
        calls: list[tuple[str, Callable[[], httpx.Response]]] = [
            ("delete", partial(apps[0].delete_account, owner.token, {"code": code}))
        ]
        for i, g in enumerate(guests):
            calls.append(
                (
                    "post",
                    partial(
                        apps[(i + 1) % APPS].post_answer,
                        g.token,
                        season["invite_code"],
                        {"question_id": season["questions"][i % 2]["id"], "body": f"{rnd}-{i}"},
                    ),
                )
            )
        results = run_concurrently([fn for _, fn in calls])
        delete_r = results[0]
        assert delete_r.status_code == 204, (rnd, delete_r.text)
        created = [
            uuid.UUID(r.json()["answer"]["id"])
            for (kind, _), r in zip(calls, results, strict=True)
            if kind == "post" and r.status_code == 201
        ]
        for (kind, _), r in zip(calls[1:], results[1:], strict=True):
            assert r.status_code in (201, 404), (rnd, kind, r.status_code, r.text)
            if r.status_code == 404:
                assert _err(r) == "not_found"
        async with auth_db.connect() as conn:
            season_rows = (
                await conn.execute(
                    select(Season.id, Season.owner_user_id).where(
                        Season.id == uuid.UUID(season["id"])
                    )
                )
            ).all()
            kept_answers = {
                r[0] for r in await conn.execute(select(Answer.id).where(Answer.id.in_(created)))
            }
        assert kept_answers == set(created), f"{rnd}판: 201을 받은 답이 사라졌다"
        # 201을 받은 답이 있으면 남길 시즌(주인 없음), 없으면 지울 시즌(행 없음).
        assert bool(season_rows) == bool(created), (rnd, season_rows, created)
        if season_rows:
            assert season_rows[0][1] is None, "남길 시즌은 주인이 없다"
        api.clock.advance(1 * SEC)
