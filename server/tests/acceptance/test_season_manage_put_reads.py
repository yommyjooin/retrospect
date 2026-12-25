"""계약: `docs/architecture/contracts/seasons.md` "`PUT /seasons/{season_id}/reveal-at`" 쿼리 수 줄
(c62d96c, #280): 응답의 질문·`has_answers`·`others_answered`는 시즌 잠금을 얻은 뒤 시작한 문장으로
읽는다. 잠금을 기다리는 동안 커밋된 질문 관리·답 쓰기가 응답에 보인다. `PUT .../visibility`도 같다.

판정: 테스트가 시즌 행을 `FOR UPDATE`로 잡은 채 `PUT`을 보내고, 그 요청이 이 잠금을 기다리는 것을
본 뒤
같은 트랜잭션에서 질문 행 하나와 남의 답 행 하나를 넣고 커밋한다. `PUT`의 응답에 새 질문이 있고,
답이 달린 질문의 `has_answers`와 `others_answered`가 `true`다.
(상태를 만드는 엔드포인트도 시즌 잠금을 잡으므로, 같은 상태는 테스트가 잠금을 쥔 채 SQL로 만든다.)
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from typing import Any

import httpx
from sqlalchemy import text

# isort: split
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_season_manage import MW, detail_ok, make_mw

WAIT_LIMIT = 20.0


async def _blocked_by(engine: Any, holder_pid: int) -> bool:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT pid FROM pg_stat_activity WHERE datname = current_database() "
                    "AND pid <> pg_backend_pid() AND :h = ANY(pg_blocking_pids(pid))"
                ),
                {"h": holder_pid},
            )
        ).all()
    return bool(rows)


async def _put_while_holding_the_season(
    auth_db: Any, aapi: AnswerApi, w: MW, call: Callable[[], httpx.Response]
) -> tuple[httpx.Response, str]:
    """시즌 행을 잡은 채 `call`을 보내고, 기다리는 동안 질문·남의 답 행을 넣고 커밋한다."""
    from app.db.models import Answer

    guest = aapi.person(f"손님{uuid.uuid4().hex[:8]}")
    new_qid = uuid.uuid4()
    top = max(q["position"] for q in w.season["questions"])
    holder = await auth_db.connect()
    try:
        await holder.execute(
            text("SELECT id FROM seasons WHERE id = :s FOR UPDATE"), {"s": uuid.UUID(w.id)}
        )
        pid = int((await holder.execute(text("SELECT pg_backend_pid()"))).scalar_one())
        with ThreadPoolExecutor(max_workers=1) as pool:
            fut = pool.submit(call)
            deadline = time.monotonic() + WAIT_LIMIT
            while not await _blocked_by(auth_db, pid):
                if fut.done():
                    r = fut.result()
                    raise AssertionError(
                        f"요청이 시즌 잠금을 기다리지 않고 끝났다: {r.status_code} {r.text}"
                    )
                assert time.monotonic() < deadline, "요청이 시즌 잠금을 기다리지 않는다"
                await asyncio.sleep(0.02)
            await holder.execute(
                text(
                    "INSERT INTO questions "
                    "(id, season_id, text, position, answer_phase, state, zone) "
                    "VALUES (:id, :s, '잠금 중 더한 질문', :p, 'before_reveal', 'visible', "
                    "'present')"
                ),
                {"id": new_qid, "s": uuid.UUID(w.id), "p": top + 1},
            )
            from sqlalchemy import insert

            await holder.execute(
                insert(Answer),
                [
                    {
                        "id": uuid.uuid4(),
                        "question_id": uuid.UUID(w.q(0)),
                        "user_id": uuid.UUID(guest.user_id),
                        "author_nickname": guest.nickname,
                        "body": "잠금 중 남긴 답",
                        "created_at": aapi.clock(),
                    }
                ],
            )
            await holder.commit()
            r = fut.result(timeout=60)
    finally:
        await holder.close()
    return r, str(new_qid)


def _assert_sees_the_committed_changes(season: dict[str, Any], new_qid: str, w: MW) -> None:
    ids = [q["id"] for q in season["questions"]]
    assert new_qid in ids, ids
    first = next(q for q in season["questions"] if q["id"] == w.q(0))
    assert first["has_answers"] is True
    assert season["others_answered"] is True


async def test_reveal_at_change_responds_with_questions_and_answers_read_after_the_lock(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, ["질문 가", "질문 나"])
    new = (aapi.clock() + timedelta(days=9)).isoformat()
    r, qid = await _put_while_holding_the_season(
        auth_db, aapi, w, lambda: aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": new})
    )
    _assert_sees_the_committed_changes(detail_ok(r), qid, w)


async def test_contribute_deadline_change_responds_with_what_is_read_after_the_lock(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # #737: 잠금과 응답 읽기는 공개일 바꾸기와 같다.
    w = make_mw(aapi, ["질문 가", "질문 나"])
    body = {"contribute_closes_at": (aapi.clock() + timedelta(hours=5)).isoformat()}
    r, qid = await _put_while_holding_the_season(
        auth_db, aapi, w, lambda: aapi.put_contribute_closes_at(w.owner.token, w.id, body)
    )
    _assert_sees_the_committed_changes(detail_ok(r), qid, w)


async def test_visibility_change_responds_with_questions_and_answers_read_after_the_lock(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, ["질문 가", "질문 나"])
    r, qid = await _put_while_holding_the_season(
        auth_db, aapi, w, lambda: aapi.put_visibility(w.owner.token, w.id, {"visibility": "link"})
    )
    _assert_sees_the_committed_changes(detail_ok(r), qid, w)


async def test_a_private_change_waiting_on_the_lock_sees_the_answer_committed_meanwhile(
    aapi: AnswerApi, auth_db: Any
) -> None:
    w = make_mw(aapi, ["질문 가", "질문 나"])
    r, _ = await _put_while_holding_the_season(
        auth_db,
        aapi,
        w,
        lambda: aapi.put_visibility(w.owner.token, w.id, {"visibility": "private"}),
    )
    assert r.status_code == 409, r.text
    assert r.json() == {"error": "others_answered"}
