"""계약: `docs/architecture/contracts/seasons.md` "지운 시즌"(#176, C-169b)과 "생성 횟수"(b1abeff),
`contracts/answers.md`(#176) "데이터"(FK `RESTRICT`), `/invites/{code}/*`의 지운 시즌 `404`,
`PATCH`(`409 season_deleted`)·`DELETE /answers/{id}`의 지운 시즌(C-176a),
`contracts/accounts-delete.md` 2.

- `Season.deleted_at`이 `NULL`이 아니면 지운 시즌. 아래 어느 경로에서도 열리지 않는다(시즌 주인
  포함, 구분할 수 없는 `404 not_found`): `GET /seasons/{id}`, `PUT /seasons/{id}/reveal-at`,
  `PUT /seasons/{id}/visibility`, `GET /invites/{code}`, `/invites/{code}/summary`·`answers`
  (GET·POST)·`reveal-seen`. `GET /seasons`에 나오지 않고 `next_cursor`도 지운 시즌을 세지 않는다.
  두 `PUT`의 지운 시즌 `404`는 검사 순서 2단계라 공개 전후가 같고, 공개 후에도 3단계
  `409 season_revealed`보다 먼저다(2c04569).
- 시즌 행·이름·질문 행·질문 글·답 행은 그대로 남는다.
- 쓴 계정의 `DELETE`는 받고 `hide_problem`이 들지 않는다(공개 후 마지막 보이는 답도).
  `PATCH`는 `409 season_deleted`다(12-10 대표 결정, 자세한 것은
  `test_answers_deleted_season_patch.py`).
- 답이 있는 질문·시즌 행은 SQL로 지울 수 없다(FK `answers.question_id` `ON DELETE RESTRICT`).
- 계정 삭제의 "지울 시즌" 판정은 `deleted_at`과 상관없다.
- 생성 횟수(20개/24시간)에는 지운 시즌도 센다.

지운 시즌은 DB로 만든다(`deleted_at`을 채우는 엔드포인트는 계약에 아직 없다).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    RecordingSender,
    random_invite_code,
    season_body,
)
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Person,
    assert_error,
    comparable,
)
from tests.acceptance.support_delete import DeleteApi, season_row
from tests.acceptance.support_private import (
    PrivateWorld,
    answer_row,
    build_private_world,
    build_private_world_kit,
    reveal_seen_rows,
)
from tests.acceptance.support_settings import make_world, stored_season
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import (
    answer_rows_of_season,
    question_rows_of_season,
    season_deleted_at,
    season_full_row,
    set_deleted_at,
    visible_count,
)


@pytest.fixture(scope="module")
async def pw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[PrivateWorld]]:
    async with save_world(engine, sessionmaker, AnswerApi, build_private_world_kit) as saved:
        yield saved


@pytest.fixture
async def pw(
    pw_saved: SavedWorld[PrivateWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> PrivateWorld:
    return await pw_saved.load(WorldKit(aapi, make, engine, clock, sender))


WHEN = [
    pytest.param(-timedelta(days=1), id="before"),
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(timedelta(days=10), id="after"),
]


async def delete_season(engine: Any, aapi: AnswerApi, season_id: str) -> None:
    await set_deleted_at(engine, season_id, aapi.clock())


def go_to(aapi: AnswerApi, pw: PrivateWorld, delta: timedelta) -> None:
    aapi.clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)


def spellings(code: str) -> list[str]:
    plain = code.replace("-", "")
    return [code, plain, plain.lower()]


# ================================================================ 모든 경로에서 404


@pytest.mark.parametrize("delta", WHEN)
async def test_a_deleted_season_is_404_on_every_invite_path_for_everyone(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    for code in spellings(pw.code):
        assert_error(aapi.invite(code), 404, "not_found")
        for p in pw.people().values():
            assert_error(aapi.summary(p.token, code), 404, "not_found")
            assert_error(aapi.answers_page(p.token, code), 404, "not_found")
            assert_error(aapi.answers_page(p.token, code, limit=1), 404, "not_found")
            assert_error(aapi.reveal_seen(p.token, code), 404, "not_found")
    assert await reveal_seen_rows(auth_db) == []


@pytest.mark.parametrize("delta", WHEN)
async def test_answering_in_a_deleted_season_is_404_and_writes_nothing(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    before = await answer_rows_of_season(auth_db, pw.season_id)
    tries: list[tuple[Person, str]] = [
        (pw.stranger, pw.q1),
        (pw.owner, pw.q1),
        (pw.b, pw.q2),
        (pw.owner, pw.q_after),
        (pw.a, pw.q_after),
    ]
    for p, q in tries:
        r = aapi.post_answer(p.token, pw.code, {"question_id": q, "body": "지운 시즌에 답"})
        assert_error(r, 404, "not_found")
    assert await answer_rows_of_season(auth_db, pw.season_id) == before


@pytest.mark.parametrize("delta", [pytest.param(-ONE_US, id="1us-before"), WHEN[2]])
async def test_a_deleted_season_404_cannot_be_told_from_an_unknown_code(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    unknown = random_invite_code()
    assert comparable(aapi.invite(pw.code)) == comparable(aapi.invite(unknown))
    for p in (pw.owner, pw.a):
        assert comparable(aapi.summary(p.token, pw.code)) == comparable(
            aapi.summary(p.token, unknown)
        )
        assert comparable(aapi.answers_page(p.token, pw.code)) == comparable(
            aapi.answers_page(p.token, unknown)
        )
        assert comparable(aapi.reveal_seen(p.token, pw.code)) == comparable(
            aapi.reveal_seen(p.token, unknown)
        )


@pytest.mark.parametrize("delta", WHEN)
async def test_the_owner_gets_404_for_a_deleted_season_by_id(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    assert aapi.get_season(pw.owner.token, pw.season_id).status_code == 200  # 대조군
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    r = aapi.get_season(pw.owner.token, pw.season_id)
    assert_error(r, 404, "not_found")
    assert comparable(r) == comparable(aapi.get_season(pw.owner.token, str(uuid.uuid4())))


SETTINGS_WHEN = [
    pytest.param(timedelta(0), id="made-now"),
    pytest.param(timedelta(days=2) - ONE_US, id="1us-before-reveal"),
    pytest.param(timedelta(days=2), id="at-reveal"),
    pytest.param(timedelta(days=12), id="after-reveal"),
]


def put_settings(aapi: AnswerApi, token: str, season_id: str, which: str) -> Any:
    if which == "reveal-at":
        when = aapi.clock() + timedelta(days=5)
        return aapi.put_reveal_at(token, season_id, {"reveal_at": when.isoformat()})
    if which == "contribute-closes-at":  # #737
        soon = aapi.clock() + timedelta(hours=1)
        body = {"contribute_closes_at": soon.isoformat()}
        return aapi.put_contribute_closes_at(token, season_id, body)
    value = which.removeprefix("visibility-")
    return aapi.put_visibility(token, season_id, {"visibility": value})


SETTINGS_PUTS = ["reveal-at", "contribute-closes-at", "visibility-private", "visibility-link"]


@pytest.mark.parametrize("which", SETTINGS_PUTS)
@pytest.mark.parametrize("delta", SETTINGS_WHEN)
async def test_the_owner_cannot_change_reveal_at_or_visibility_of_a_deleted_season(
    aapi: AnswerApi, auth_db: Any, which: str, delta: timedelta
) -> None:
    sw = make_world(aapi)  # 공개일 = 만든 시각 + 2일, visibility "link", 답 없음
    await delete_season(auth_db, aapi, sw.id)
    before = await stored_season(auth_db, sw.id)
    if delta:
        aapi.clock.set(aapi.clock() + delta)
        aapi.relogin(sw.owner)
    r = put_settings(aapi, sw.owner.token, sw.id, which)
    assert_error(r, 404, "not_found")
    assert comparable(r) == comparable(put_settings(aapi, sw.owner.token, str(uuid.uuid4()), which))
    after = await stored_season(auth_db, sw.id)
    assert after == before
    assert (after["reveal_at"], after["visibility"]) == (before["reveal_at"], "link")
    assert after["deleted_at"] is not None


@pytest.mark.parametrize("which", SETTINGS_PUTS)
async def test_the_same_settings_put_succeeds_before_the_season_is_deleted(
    aapi: AnswerApi, auth_db: Any, which: str
) -> None:
    """대조군: 위 404는 지운 시즌이어서이지 본문·인증 때문이 아니다."""
    sw = make_world(aapi)
    r = put_settings(aapi, sw.owner.token, sw.id, which)
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("which", SETTINGS_PUTS)
@pytest.mark.parametrize(
    "delta",
    [pytest.param(timedelta(days=2), id="at-reveal"), pytest.param(timedelta(days=12), id="after")],
)
async def test_the_same_settings_put_on_a_revealed_live_season_is_season_revealed(
    aapi: AnswerApi, auth_db: Any, which: str, delta: timedelta
) -> None:
    """대조군: 공개 후 지우지 않은 시즌은 409. 지운 시즌의 404가 이보다 먼저임을 보인다."""
    sw = make_world(aapi)
    before = await stored_season(auth_db, sw.id)
    aapi.clock.set(aapi.clock() + delta)
    aapi.relogin(sw.owner)
    assert_error(put_settings(aapi, sw.owner.token, sw.id, which), 409, "season_revealed")
    assert await stored_season(auth_db, sw.id) == before


async def test_only_the_deleted_season_is_hidden(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    kept = aapi.new_season(pw.owner, ["남는 시즌 질문"], reveal_at=pw.reveal)
    await delete_season(auth_db, aapi, pw.season_id)
    assert aapi.invite(kept["invite_code"]).status_code == 200
    assert aapi.get_season(pw.owner.token, kept["id"]).status_code == 200
    assert aapi.summary_ok(pw.owner, kept["invite_code"])["summary"] is not None


# ================================================================ 내 시즌 목록


async def test_a_deleted_season_is_not_in_the_season_list(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    # 목록은 created_at 내림차순: 세계의 시즌이 가장 오래됐다.
    clock.advance(timedelta(seconds=1))
    s2 = aapi.new_season(pw.owner, ["둘째"], reveal_at=pw.reveal)
    clock.advance(timedelta(seconds=1))
    s3 = aapi.new_season(pw.owner, ["셋째"], reveal_at=pw.reveal)
    ids = [s["id"] for s in aapi.seasons_all(pw.owner.token)]
    assert ids == [s3["id"], s2["id"], pw.season_id]  # 대조군
    await delete_season(auth_db, aapi, pw.season_id)
    for limit in (None, 1, 2, 50):
        got = [s["id"] for s in aapi.seasons_all(pw.owner.token, limit=limit)]
        assert got == [s3["id"], s2["id"]], limit
    # 남은 것이 지운 시즌뿐이면 next_cursor는 null.
    page = aapi.seasons_page(pw.owner.token, limit=2)
    assert [s["id"] for s in page["seasons"]] == [s3["id"], s2["id"]]
    assert page["next_cursor"] is None


async def test_a_deleted_season_in_the_middle_does_not_shift_or_end_the_pages(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, clock: FakeClock
) -> None:
    made = []
    for i in range(4):
        clock.advance(timedelta(seconds=1))
        made.append(aapi.new_season(pw.owner, [f"질문 {i}"], reveal_at=pw.reveal)["id"])
    newest_first = [*reversed(made), pw.season_id]
    await delete_season(auth_db, aapi, made[2])
    expected = [i for i in newest_first if i != made[2]]
    page = aapi.seasons_page(pw.owner.token, limit=1)
    assert [s["id"] for s in page["seasons"]] == expected[:1]
    for limit in (1, 2, 3):
        got = [s["id"] for s in aapi.seasons_all(pw.owner.token, limit=limit)]
        assert got == expected, limit


# ================================================================ 행은 남는다


async def test_a_deleted_season_keeps_its_season_question_and_answer_rows(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    season_before = await season_full_row(auth_db, pw.season_id)
    questions_before = await question_rows_of_season(auth_db, pw.season_id)
    answers_before = await answer_rows_of_season(auth_db, pw.season_id)
    assert season_before is not None and len(answers_before) == 4
    when = aapi.clock()
    await set_deleted_at(auth_db, pw.season_id, when)
    go_to(aapi, pw, timedelta(days=1))
    # 여러 경로를 두드려도 아무것도 지워지거나 바뀌지 않는다.
    for p in pw.people().values():
        aapi.summary(p.token, pw.code)
        aapi.answers_page(p.token, pw.code)
        aapi.reveal_seen(p.token, pw.code)
    aapi.list_seasons(pw.owner.token)
    aapi.get_season(pw.owner.token, pw.season_id)
    after = await season_full_row(auth_db, pw.season_id)
    assert after is not None
    assert after["deleted_at"] == when
    assert {k: v for k, v in after.items() if k != "deleted_at"} == {
        k: v for k, v in season_before.items() if k != "deleted_at"
    }
    assert await question_rows_of_season(auth_db, pw.season_id) == questions_before
    assert await answer_rows_of_season(auth_db, pw.season_id) == answers_before


async def test_a_deleted_seasons_invite_code_stays_unique(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    other = aapi.new_season(pw.owner, ["다른 시즌"], reveal_at=pw.reveal)
    row = await season_full_row(auth_db, pw.season_id)
    assert row is not None
    with pytest.raises(DBAPIError):
        async with auth_db.begin() as conn:
            await conn.execute(
                text("UPDATE seasons SET invite_code = :c WHERE id = :id"),
                {"c": row["invite_code"], "id": uuid.UUID(other["id"])},
            )


# ================================================================ 쓴 계정의 PATCH·DELETE (C-176a)


@pytest.mark.parametrize("delta", WHEN)
async def test_the_author_cannot_patch_but_can_delete_the_last_visible_answer_in_a_deleted_season(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    b1 = pw.ids["b1"]
    for payload in (
        {"body": "  다이어리에서 고침 "},
        {"is_private": True},
        {"is_private": False, "body": "다시"},
    ):
        assert_error(aapi.patch_answer(pw.b.token, b1, payload), 409, "season_deleted")
    row = await answer_row(auth_db, b1)
    assert row is not None and (row["body"], row["is_private"]) == (pw.bodies["b1"], False)
    assert aapi.delete_answer(pw.b.token, b1).status_code == 204
    assert await answer_row(auth_db, b1) is None
    assert await visible_count(auth_db, pw.b.user_id, pw.season_id) == 0


async def test_after_reveal_every_answer_of_an_account_can_be_deleted_in_a_deleted_season(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, timedelta(0))
    assert aapi.delete_answer(pw.a.token, pw.ids["a1"]).status_code == 204
    assert aapi.delete_answer(pw.a.token, pw.ids["a2"]).status_code == 204  # 마지막 보이는 답
    assert aapi.delete_answer(pw.c.token, pw.ids["c2"]).status_code == 204
    assert await visible_count(auth_db, pw.a.user_id, pw.season_id) == 0
    assert await answer_row(auth_db, pw.ids["a2"]) is None


async def test_in_a_deleted_season_patch_and_delete_still_check_owner_and_body(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, timedelta(0))
    assert_error(aapi.patch_answer(pw.a.token, pw.ids["b1"], {"body": "남의"}), 404, "not_found")
    assert_error(aapi.delete_answer(pw.owner.token, pw.ids["b1"]), 404, "not_found")
    assert_error(
        aapi.patch_answer(pw.b.token, pw.ids["b1"], {"body": ""}), 400, "invalid_answer_body"
    )
    assert_error(
        aapi.patch_answer(pw.b.token, pw.ids["b1"], {"is_private": 0}), 400, "invalid_body"
    )
    row = await answer_row(auth_db, pw.ids["b1"])
    assert row is not None and (row["body"], row["is_private"]) == (pw.bodies["b1"], False)


# ================================================================ FK RESTRICT


async def test_a_question_with_answers_cannot_be_deleted_by_sql(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    before = await question_rows_of_season(auth_db, pw.season_id)
    answers = await answer_rows_of_season(auth_db, pw.season_id)
    with pytest.raises(DBAPIError):
        async with auth_db.begin() as conn:
            await conn.execute(text("DELETE FROM questions WHERE id = :q"), {"q": uuid.UUID(pw.q1)})
    assert await question_rows_of_season(auth_db, pw.season_id) == before
    assert await answer_rows_of_season(auth_db, pw.season_id) == answers


@pytest.mark.parametrize("deleted", [False, True], ids=["live-season", "deleted-season"])
async def test_a_season_with_answers_cannot_be_deleted_by_sql(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, deleted: bool
) -> None:
    if deleted:
        await delete_season(auth_db, aapi, pw.season_id)
    season = await season_full_row(auth_db, pw.season_id)
    answers = await answer_rows_of_season(auth_db, pw.season_id)
    with pytest.raises(DBAPIError):
        async with auth_db.begin() as conn:
            await conn.execute(
                text("DELETE FROM seasons WHERE id = :s"), {"s": uuid.UUID(pw.season_id)}
            )
    assert await season_full_row(auth_db, pw.season_id) == season
    assert await answer_rows_of_season(auth_db, pw.season_id) == answers


async def test_a_question_without_answers_and_a_season_without_answers_can_still_be_deleted(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    async with auth_db.begin() as conn:
        await conn.execute(
            text("DELETE FROM questions WHERE id = :q"), {"q": uuid.UUID(pw.q_after)}
        )
    empty = aapi.new_season(pw.owner, ["답 없는 질문"], reveal_at=pw.reveal)
    async with auth_db.begin() as conn:
        await conn.execute(text("DELETE FROM seasons WHERE id = :s"), {"s": uuid.UUID(empty["id"])})
    assert await season_full_row(auth_db, empty["id"]) is None
    assert await question_rows_of_season(auth_db, empty["id"]) == []


# ================================================================ 계정 삭제 (accounts-delete 2)


async def test_deleting_the_owners_account_deletes_a_deleted_season_with_only_the_owners_answers(
    dapi: DeleteApi, auth_db: Any
) -> None:
    owner = dapi.person("지운시즌주인")
    season = dapi.new_season(owner, ["앞", "둘"])
    code = season["invite_code"]
    for q in season["questions"]:
        dapi.answer(owner, code, q["id"], "주인 답")
    await set_deleted_at(auth_db, season["id"], dapi.clock())
    dapi.delete_me(owner)
    assert await season_row(auth_db, season["id"]) is None
    assert await question_rows_of_season(auth_db, season["id"]) == []
    assert await answer_rows_of_season(auth_db, season["id"]) == []


async def test_deleting_the_owners_account_keeps_a_deleted_season_with_others_answers(
    dapi: DeleteApi, auth_db: Any
) -> None:
    w = build_private_world(dapi)
    when = dapi.clock()
    await set_deleted_at(auth_db, w.season_id, when)
    before = await season_full_row(auth_db, w.season_id)
    answers = await answer_rows_of_season(auth_db, w.season_id)
    dapi.delete_me(w.owner)
    after = await season_full_row(auth_db, w.season_id)
    assert after is not None and before is not None
    assert after["owner_user_id"] is None
    assert after["deleted_at"] == when
    assert {k: v for k, v in after.items() if k != "owner_user_id"} == {
        k: v for k, v in before.items() if k != "owner_user_id"
    }
    assert await answer_rows_of_season(auth_db, w.season_id) == answers


async def test_deleting_a_participants_account_deletes_its_answers_in_a_deleted_season(
    dapi: DeleteApi, auth_db: Any
) -> None:
    w = build_private_world(dapi)
    await set_deleted_at(auth_db, w.season_id, dapi.clock())
    dapi.clock.set(w.reveal)  # 공개 후 마지막 보이는 답이어도 계정 삭제는 지운다
    dapi.relogin(w.b)
    dapi.delete_me(w.b)
    assert await answer_row(auth_db, w.ids["b1"]) is None
    assert await answer_row(auth_db, w.ids["a1"]) is not None
    assert await season_deleted_at(auth_db, w.season_id) is not None


# ================================================================ 생성 횟수 (b1abeff)


async def test_a_deleted_season_still_counts_toward_the_daily_creation_limit(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    owner = aapi.person("많이만듦")
    made = []
    for _ in range(20):
        r = aapi.create_season(owner.token, season_body(clock))
        assert r.status_code == 201, r.text
        made.append(r.json()["season"]["id"])
        clock.advance(timedelta(seconds=1))
    await set_deleted_at(auth_db, made[5], clock())
    r = aapi.create_season(owner.token, season_body(clock))
    assert_error(r, 429, "too_many_requests")
    assert int(r.headers["retry-after"]) >= 1
    # 첫 시즌의 created_at에서 86400초가 지나면 다시 만든다(지운 시즌도 같은 창으로 센다).
    clock.set(clock() - timedelta(seconds=20) + timedelta(seconds=86400))
    aapi.relogin(owner)
    r = aapi.create_season(owner.token, season_body(clock))
    assert r.status_code == 201, r.text
