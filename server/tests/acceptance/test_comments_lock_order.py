"""계약: `docs/architecture/contracts/comments.md`(#481) `POST` "잠금과 동시성"과 "공개 이름"의
`locked_season_of_answer` 문장(9c4ae2d, db-reviewer 권고): 참여 여부와 5-7단계 판정은 시즌 행
잠금을 얻은 **뒤** 읽는다. 그래서 잠금을 기다리는 동안 끝난 변경(질문 보관, 나만 보기)을 본다.

방법: 테스트 연결이 그 시즌 행을 `FOR UPDATE`로 잠그고, 같은 트랜잭션에서 상태를 바꾼다(계약 열
`questions.state`, `answers.is_private`). 그동안 한마디 `POST`를 보낸다. `POST`가 테스트 연결 때문에
기다리는 것을 `pg_locks`로 확인한 뒤 커밋한다. 잠금 뒤에 읽었다면 `POST`는 바뀐 상태로 판정된다.

API로는 마지막 보이는 답을 품은 질문 보관·나만 보기가 거절되므로
(`question_holds_last_visible_answer`, `last_visible_answer`), 바뀐 상태는 테스트 연결이 직접
만든다. 판정이 보는 것은 "보관이 먼저 끝났다"는 결과 상태뿐이다.
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import assert_error
from tests.acceptance.support_comments import (
    CommentApi,
    CommentWorld,
    as_comment_api,
    build_comment_world,
    comment_count,
)
from tests.acceptance.support_web import WebApi

WAIT_LIMIT = 20.0
POLL = 0.02


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


async def _blocked_by(engine: Any, holder_pid: int) -> bool:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT pid FROM pg_stat_activity "
                    "WHERE :h = ANY(pg_blocking_pids(pid)) "
                    "AND datname = current_database()"
                ),
                {"h": holder_pid},
            )
        ).all()
    return bool(rows)


async def post_while_season_locked(
    engine: Any,
    season_id: str,
    changes: list[tuple[str, dict[str, Any]]],
    send: Callable[[], httpx.Response],
) -> httpx.Response:
    """시즌 행을 잠그고 `changes`를 실행한 채 `send`를 보낸다. `send`가 기다리는 것을 본 뒤 커밋."""
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        async with engine.connect() as holder:
            trans = await holder.begin()
            pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())
            await holder.execute(
                text("SELECT id FROM seasons WHERE id = :id FOR UPDATE"),
                {"id": uuid.UUID(season_id)},
            )
            for sql, params in changes:
                await holder.execute(text(sql), params)
            future: Future[httpx.Response] = pool.submit(send)
            deadline = time.monotonic() + WAIT_LIMIT
            while not future.done() and not await _blocked_by(engine, pid):
                if time.monotonic() > deadline:
                    await trans.rollback()
                    pytest.fail("POST가 시즌 잠금을 기다리지도, 끝나지도 않았다")
                await asyncio.sleep(POLL)
            await trans.commit()
        return await asyncio.wrap_future(future)
    finally:
        pool.shutdown(wait=True)


async def test_a_post_waiting_while_the_viewers_only_visible_question_is_archived_is_403(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    v = capi.person(f"하나뿐{uuid.uuid4().hex[:6]}")
    capi.answer(v, w.code, w.q3, "유일한 보이는 답")
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [("UPDATE questions SET state = 'archived' WHERE id = :q", {"q": uuid.UUID(w.q3)})],
        lambda: capi.post_comment(v.token, w.a1, {"body": "겹친 한마디"}),
    )
    assert_error(r, 403, "not_participant")
    assert await comment_count(auth_db) == 0


async def test_a_post_waiting_while_the_viewers_only_visible_answer_goes_private_is_403(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    v = capi.person(f"하나뿐{uuid.uuid4().hex[:6]}")
    only = capi.answer(v, w.code, w.q3, "유일한 보이는 답")["id"]
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [("UPDATE answers SET is_private = true WHERE id = :a", {"a": uuid.UUID(only)})],
        lambda: capi.post_comment(v.token, w.a1, {"body": "겹친 한마디"}),
    )
    assert_error(r, 403, "not_participant")
    assert await comment_count(auth_db) == 0


async def test_a_post_waiting_while_the_target_answer_goes_private_is_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [("UPDATE answers SET is_private = true WHERE id = :a", {"a": uuid.UUID(w.a1)})],
        lambda: capi.post_comment(w.b.token, w.a1, {"body": "겹친 한마디"}),
    )
    assert_error(r, 404, "not_found")
    assert await comment_count(auth_db) == 0


async def test_a_post_waiting_while_the_target_question_is_archived_is_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [("UPDATE questions SET state = 'archived' WHERE id = :q", {"q": uuid.UUID(w.q1)})],
        lambda: capi.post_comment(w.b.token, w.a1, {"body": "겹친 한마디"}),
    )
    assert_error(r, 404, "not_found")
    assert await comment_count(auth_db) == 0


async def test_a_post_waiting_while_the_season_is_deleted_is_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [
            (
                "UPDATE seasons SET deleted_at = :t WHERE id = :s",
                {"t": w.reveal, "s": uuid.UUID(w.season_id)},
            )
        ],
        lambda: capi.post_comment(w.b.token, w.a1, {"body": "겹친 한마디"}),
    )
    assert_error(r, 404, "not_found")
    assert await comment_count(auth_db) == 0


async def test_a_post_waiting_while_the_season_becomes_private_is_still_201(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    """12-17 대표 Q7-481c B: 열람 범위는 `POST` 판정에 들지 않는다(전의 `409 solo_season`)."""
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [
            (
                "UPDATE seasons SET visibility = 'private' WHERE id = :s",
                {"s": uuid.UUID(w.season_id)},
            )
        ],
        lambda: capi.post_comment(w.b.token, w.a1, {"body": "겹친 한마디"}),
    )
    assert r.status_code == 201, r.text
    assert await comment_count(auth_db) == 1


async def test_control_a_post_waiting_on_an_unchanged_season_is_201(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = await post_while_season_locked(
        auth_db,
        w.season_id,
        [],
        lambda: capi.post_comment(w.b.token, w.a1, {"body": "대조군"}),
    )
    assert r.status_code == 201, r.text
    assert await comment_count(auth_db) == 1
