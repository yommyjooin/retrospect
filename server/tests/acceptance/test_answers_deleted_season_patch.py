"""계약: `docs/architecture/contracts/answers.md` `PATCH /answers/{answer_id}` 검사 순서 ⑤
(12-10 대표 결정, #176), `DELETE /answers/{answer_id}`의 지운 시즌(C-176a),
`contracts/seasons.md` "지운 시즌", `docs/product/requirements/diary.md` 분기표 "지운 시즌".

- 지운 시즌(`Season.deleted_at`이 `NULL`이 아님)의 답에 대한 `PATCH`는 `body`·`is_private` 어느
  키든 `409 {"error": "season_deleted"}`다. 지금과 같은 값을 보내도 같다. 아무것도 바꾸지 않는다.
- 검사 순서: ① 401 ② 404 not_found ③ 400 invalid_body ④ 400 invalid_answer_body
  ⑤ season_deleted ⑥ solo_season ⑦ last_visible_answer.
- 공개 전·공개 시각·공개 후 모두 같다. 링크 시즌의 시즌 주인 답도 같다.
- 같은 답의 `DELETE`는 지운 시즌에서도 `204`다(공개 후 마지막 보이는 답이어도, `hide_problem` 없음).
- 지우지 않은 시즌에서는 같은 `PATCH`가 지금처럼 `200`이다(대조군).

지운 시즌은 DB로 만든다(`deleted_at`을 채우는 엔드포인트는 계약에 아직 없다). 혼자 시즌도 DB로
`visibility`를 바꿔 만든다(`support_visible.py`).
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, RecordingSender
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
    json_bytes,
)
from tests.acceptance.support_private import PrivateWorld, answer_row, build_private_world_kit
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import (
    LAST_VISIBLE,
    SOLO_SEASON,
    answer_rows_of_season,
    force_private,
    set_deleted_at,
    set_visibility,
    visible_count,
)

SEASON_DELETED = "season_deleted"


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

AFTER_REVEAL = [
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(timedelta(days=10), id="after"),
]


async def delete_season(engine: Any, aapi: AnswerApi, season_id: str) -> None:
    await set_deleted_at(engine, season_id, aapi.clock())


def go_to(aapi: AnswerApi, pw: PrivateWorld, delta: timedelta) -> None:
    aapi.clock.set(pw.reveal + delta)
    pw.relogin_all(aapi)


async def row_of(engine: Any, answer_id: str) -> dict[str, Any]:
    row = await answer_row(engine, answer_id)
    assert row is not None
    return row


async def assert_rejected_and_unchanged(
    aapi: AnswerApi,
    engine: Any,
    season_id: str,
    token: str,
    answer_id: str,
    payload: object,
    status: int,
    code: str,
) -> None:
    """요청이 그 오류로 거절되고, 그 시즌의 답 행이 하나도 바뀌지 않았는지 본다."""
    before = await answer_rows_of_season(engine, season_id)
    assert_error(aapi.patch_answer(token, answer_id, payload), status, code)
    assert await answer_rows_of_season(engine, season_id) == before


# ================================================================ ⑤ season_deleted: body


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "new_body",
    [
        pytest.param("다이어리에서 고친 글", id="new-text"),
        pytest.param("  앞뒤 공백  ", id="padded"),
        pytest.param("가" * 2000, id="max-length-2000"),
    ],
)
async def test_patching_the_body_of_an_answer_in_a_deleted_season_is_409_season_deleted(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta, new_body: str
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    await assert_rejected_and_unchanged(
        aapi,
        auth_db,
        pw.season_id,
        pw.b.token,
        pw.ids["b1"],
        {"body": new_body},
        409,
        SEASON_DELETED,
    )
    row = await row_of(auth_db, pw.ids["b1"])
    assert (row["body"], row["is_private"]) == (pw.bodies["b1"], False)


@pytest.mark.parametrize("delta", WHEN)
async def test_patching_the_same_body_again_in_a_deleted_season_is_still_409_season_deleted(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    await assert_rejected_and_unchanged(
        aapi,
        auth_db,
        pw.season_id,
        pw.a.token,
        pw.ids["a1"],
        {"body": pw.bodies["a1"]},
        409,
        SEASON_DELETED,
    )


# ================================================================ ⑤ season_deleted: is_private


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    ("starts_private", "requested"),
    [
        pytest.param(False, True, id="shared-to-private"),
        pytest.param(False, False, id="shared-same-value"),
        pytest.param(True, False, id="private-to-shared"),
        pytest.param(True, True, id="private-same-value"),
    ],
)
async def test_patching_is_private_in_a_deleted_season_is_409_season_deleted(
    aapi: AnswerApi,
    auth_db: Any,
    pw: PrivateWorld,
    delta: timedelta,
    starts_private: bool,
    requested: bool,
) -> None:
    a2 = pw.ids["a2"]
    if starts_private:
        await force_private(auth_db, a2)
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    await assert_rejected_and_unchanged(
        aapi, auth_db, pw.season_id, pw.a.token, a2, {"is_private": requested}, 409, SEASON_DELETED
    )
    row = await row_of(auth_db, a2)
    assert (row["body"], row["is_private"]) == (pw.bodies["a2"], starts_private)


# ============================================================ ⑤ season_deleted: body + is_private


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"body": "고쳐서 나만 보기", "is_private": True}, id="body-and-private"),
        pytest.param({"body": "고쳐서 다시 남기기", "is_private": False}, id="body-and-shared"),
        pytest.param(
            {"body": "다른 키도", "is_private": True, "extra": "ignored"}, id="with-extra-key"
        ),
    ],
)
async def test_patching_body_and_is_private_together_in_a_deleted_season_changes_neither(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta, payload: dict[str, Any]
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    for name in ("a1", "b1", "c2"):
        answer_id = pw.ids[name]
        token = pw.authors[name].token
        await assert_rejected_and_unchanged(
            aapi, auth_db, pw.season_id, token, answer_id, payload, 409, SEASON_DELETED
        )
        row = await row_of(auth_db, answer_id)
        assert (row["body"], row["is_private"]) == (pw.bodies[name], False)


async def test_patching_twice_in_a_deleted_season_is_409_both_times(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, timedelta(days=1))
    for payload in (
        {"body": "한 번"},
        {"body": "한 번"},
        {"is_private": True},
        {"is_private": True},
    ):
        await assert_rejected_and_unchanged(
            aapi, auth_db, pw.season_id, pw.b.token, pw.ids["b1"], payload, 409, SEASON_DELETED
        )


async def test_a_deleted_at_later_than_now_still_makes_the_season_deleted_for_patch(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    # 계약: `deleted_at`이 NULL이 아니면 지운 시즌이다. 지금 시각과 비교하지 않는다.
    await set_deleted_at(auth_db, pw.season_id, aapi.clock() + timedelta(days=365))
    go_to(aapi, pw, -timedelta(days=1))
    await assert_rejected_and_unchanged(
        aapi,
        auth_db,
        pw.season_id,
        pw.b.token,
        pw.ids["b1"],
        {"body": "미래"},
        409,
        SEASON_DELETED,
    )


async def test_a_season_deleted_409_body_has_only_the_error_key(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    r = aapi.patch_answer(pw.b.token, pw.ids["b1"], {"body": "x"})
    assert r.status_code == 409, r.text
    assert r.json() == {"error": SEASON_DELETED}
    assert pw.bodies["b1"] not in r.text


# ================================================================ 검사 순서: ①②③④가 ⑤보다 먼저


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"body": "고침"}, id="body"),
        pytest.param({"is_private": True}, id="private"),
        pytest.param({}, id="no-keys"),
        pytest.param({"body": ""}, id="empty-body"),
    ],
)
@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Bearer not-a-real-token", id="unknown-token"),
        pytest.param("Basic abc", id="wrong-scheme"),
    ],
)
async def test_without_a_valid_login_patch_in_a_deleted_season_is_401_first(
    aapi: AnswerApi,
    auth_db: Any,
    pw: PrivateWorld,
    payload: dict[str, Any],
    authorization: str | None,
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    before = await answer_rows_of_season(auth_db, pw.season_id)
    r = aapi.patch_answer(None, pw.ids["b1"], payload, authorization=authorization)
    assert_unauthorized(r)
    assert await answer_rows_of_season(auth_db, pw.season_id) == before


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"body": "남의 답 고침"}, id="body"),
        pytest.param({"is_private": True}, id="private"),
        pytest.param({"body": "x", "is_private": False}, id="both"),
    ],
)
async def test_someone_elses_or_an_unknown_answer_in_a_deleted_season_is_404_first(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, payload: dict[str, Any]
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, timedelta(0))
    before = await answer_rows_of_season(auth_db, pw.season_id)
    unknown = aapi.patch_answer(pw.a.token, str(uuid.uuid4()), payload)
    assert_error(unknown, 404, "not_found")
    for p in (pw.a, pw.owner, pw.stranger):  # b1은 b의 답. 시즌 주인에게도 남의 답이다
        r = aapi.patch_answer(p.token, pw.ids["b1"], payload)
        assert_error(r, 404, "not_found")
        assert comparable(r) == comparable(unknown)
    assert_error(aapi.patch_answer(pw.b.token, "not-a-uuid", payload), 404, "not_found")
    assert await answer_rows_of_season(auth_db, pw.season_id) == before


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{", id="broken-json"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'"body"', id="string"),
        pytest.param(b"null", id="null"),
        pytest.param(b"{}", id="no-keys"),
        pytest.param(json_bytes({"other": "x"}), id="only-other-key"),
        pytest.param(json_bytes({"is_private": 0}), id="private-0"),
        pytest.param(json_bytes({"is_private": 1}), id="private-1"),
        pytest.param(json_bytes({"is_private": "true"}), id="private-string"),
        pytest.param(json_bytes({"is_private": None}), id="private-null"),
        pytest.param(
            json_bytes({"body": "고침", "is_private": "false"}), id="body-and-bad-private"
        ),
    ],
)
async def test_a_broken_request_in_a_deleted_season_is_400_invalid_body_first(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, content: bytes
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, timedelta(days=1))
    before = await answer_rows_of_season(auth_db, pw.season_id)
    r = aapi.patch_answer_raw(pw.b.token, pw.ids["b1"], content)
    assert_error(r, 400, "invalid_body")
    assert await answer_rows_of_season(auth_db, pw.season_id) == before


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"body": ""}, id="empty"),
        pytest.param({"body": "   "}, id="spaces-only"),
        pytest.param({"body": "가" * 2001}, id="length-2001"),
        pytest.param({"body": "가\u0000나"}, id="nul-char"),
        pytest.param({"body": "", "is_private": True}, id="empty-with-private"),
        pytest.param({"body": "가" * 2001, "is_private": False}, id="long-with-shared"),
    ],
)
async def test_an_invalid_answer_body_in_a_deleted_season_is_400_invalid_answer_body_first(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, payload: dict[str, Any]
) -> None:
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, timedelta(days=1))
    await assert_rejected_and_unchanged(
        aapi, auth_db, pw.season_id, pw.b.token, pw.ids["b1"], payload, 400, "invalid_answer_body"
    )


# ================================================================ 검사 순서: ⑤가 ⑥⑦보다 먼저


@pytest.mark.parametrize("delta", AFTER_REVEAL)
async def test_season_deleted_comes_before_last_visible_answer(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    b1 = pw.ids["b1"]  # b의 하나뿐인 답: 공개 후 마지막 보이는 답
    go_to(aapi, pw, delta)
    # 대조군: 지우지 않은 시즌에서는 같은 요청이 ⑦에 걸린다.
    await assert_rejected_and_unchanged(
        aapi, auth_db, pw.season_id, pw.b.token, b1, {"is_private": True}, 409, LAST_VISIBLE
    )
    await delete_season(auth_db, aapi, pw.season_id)
    for payload in ({"is_private": True}, {"is_private": True, "body": "고쳐서 나만 보기"}):
        await assert_rejected_and_unchanged(
            aapi, auth_db, pw.season_id, pw.b.token, b1, payload, 409, SEASON_DELETED
        )
    assert await visible_count(auth_db, pw.b.user_id, pw.season_id) == 1


async def make_solo_season(aapi: AnswerApi, engine: Any) -> tuple[Person, str, datetime, str, str]:
    """혼자 시즌: 주인의 보이는 답 하나, 나만 보는 답 하나. (주인, 시즌 id, 공개일, 두 답 id)."""
    owner = aapi.person("지운혼자주인")
    reveal = aapi.clock() + timedelta(days=2)
    season = aapi.new_season(owner, ["하나", "둘"], reveal_at=reveal)
    code = season["invite_code"]
    q1, q2 = (q["id"] for q in season["questions"])
    shared = aapi.answer(owner, code, q1, "혼자 보이는 답")["id"]
    private = aapi.answer(owner, code, q2, "혼자 나만 보는 답")["id"]
    aapi.set_private(owner, private, True)  # 링크 시즌일 때는 된다
    await set_visibility(engine, season["id"], "private")
    return owner, season["id"], reveal, shared, private


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_deleted_solo_season_season_deleted_comes_before_solo_season(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    owner, season_id, reveal, shared, private = await make_solo_season(aapi, auth_db)
    aapi.clock.set(reveal + delta)
    aapi.relogin(owner)
    changes: list[tuple[str, dict[str, object]]] = [
        (shared, {"is_private": True}),
        (private, {"is_private": False}),
    ]
    # 대조군: 지우지 않은 혼자 시즌에서는 같은 요청이 ⑥에 걸린다.
    for answer_id, payload in changes:
        await assert_rejected_and_unchanged(
            aapi, auth_db, season_id, owner.token, answer_id, payload, 409, SOLO_SEASON
        )
    await set_deleted_at(auth_db, season_id, aapi.clock())
    edits: list[tuple[str, dict[str, object]]] = [
        (shared, {"body": "고침"}),
        (private, {"body": "저장"}),
    ]
    for answer_id, payload in changes + edits:
        await assert_rejected_and_unchanged(
            aapi, auth_db, season_id, owner.token, answer_id, payload, 409, SEASON_DELETED
        )
    assert (await row_of(auth_db, shared))["is_private"] is False
    assert (await row_of(auth_db, private))["is_private"] is True


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_deleted_solo_season_the_owner_can_still_delete_both_answers(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    owner, season_id, reveal, shared, private = await make_solo_season(aapi, auth_db)
    await set_deleted_at(auth_db, season_id, aapi.clock())
    aapi.clock.set(reveal + delta)
    aapi.relogin(owner)
    assert aapi.delete_answer(owner.token, shared).status_code == 204
    assert aapi.delete_answer(owner.token, private).status_code == 204
    assert await answer_rows_of_season(auth_db, season_id) == []


# ================================================================ 시즌 주인(링크 시즌)의 답


@pytest.mark.parametrize("delta", WHEN)
async def test_the_season_owners_answer_in_a_deleted_link_season_cannot_be_patched(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 답")["id"]
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    for payload in (
        {"body": "주인이 고침"},
        {"is_private": True},
        {"is_private": False},
        {"body": "주인이 고침", "is_private": True},
    ):
        await assert_rejected_and_unchanged(
            aapi, auth_db, pw.season_id, pw.owner.token, mine, payload, 409, SEASON_DELETED
        )
    row = await row_of(auth_db, mine)
    assert (row["body"], row["is_private"]) == ("주인의 답", False)


@pytest.mark.parametrize("delta", WHEN)
async def test_the_season_owner_can_delete_its_last_visible_answer_in_a_deleted_link_season(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    mine = aapi.answer(pw.owner, pw.code, pw.q1, "주인의 하나뿐인 답")["id"]
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    assert_error(aapi.patch_answer(pw.owner.token, mine, {"body": "x"}), 409, SEASON_DELETED)
    assert aapi.delete_answer(pw.owner.token, mine).status_code == 204
    assert await answer_row(auth_db, mine) is None


# ================================================================ DELETE는 받는다 (C-176a)


@pytest.mark.parametrize("delta", WHEN)
async def test_the_author_can_delete_its_last_visible_answer_in_a_deleted_season(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    b1 = pw.ids["b1"]
    await delete_season(auth_db, aapi, pw.season_id)
    go_to(aapi, pw, delta)
    assert_error(aapi.patch_answer(pw.b.token, b1, {"is_private": True}), 409, SEASON_DELETED)
    r = aapi.delete_answer(pw.b.token, b1)
    assert r.status_code == 204, r.text
    assert await answer_row(auth_db, b1) is None
    assert await visible_count(auth_db, pw.b.user_id, pw.season_id) == 0
    assert_error(aapi.delete_answer(pw.b.token, b1), 404, "not_found")
    assert_error(aapi.patch_answer(pw.b.token, b1, {"body": "x"}), 404, "not_found")
    # 다른 계정의 답은 그대로다.
    assert await answer_row(auth_db, pw.ids["a1"]) is not None


# ================================================================ 대조군: 지우지 않은 시즌


@pytest.mark.parametrize("delta", WHEN)
async def test_the_same_patches_succeed_in_a_season_that_is_not_deleted(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld, delta: timedelta
) -> None:
    go_to(aapi, pw, delta)
    a1 = pw.ids["a1"]  # a는 a2도 보이는 답이라 공개 후에도 나만 보기가 된다
    r = aapi.patch_answer(pw.a.token, a1, {"body": "  열린 시즌에서 고침 "})
    assert r.status_code == 200, r.text
    assert r.json()["answer"]["body"] == "열린 시즌에서 고침"
    r = aapi.patch_answer(pw.a.token, a1, {"is_private": True})
    assert r.status_code == 200, r.text
    assert r.json()["answer"]["is_private"] is True
    r = aapi.patch_answer(pw.a.token, a1, {"body": "다시", "is_private": False})
    assert r.status_code == 200, r.text
    assert (r.json()["answer"]["body"], r.json()["answer"]["is_private"]) == ("다시", False)
    row = await row_of(auth_db, a1)
    assert (row["body"], row["is_private"]) == ("다시", False)


async def test_deleting_one_season_does_not_block_patches_in_another_season(
    aapi: AnswerApi, auth_db: Any, pw: PrivateWorld
) -> None:
    other = aapi.new_season(pw.owner, ["다른 시즌 질문"], reveal_at=pw.reveal)
    mine = aapi.answer(pw.b, other["invite_code"], other["questions"][0]["id"], "다른 시즌 답")
    await delete_season(auth_db, aapi, pw.season_id)
    assert_error(aapi.patch_answer(pw.b.token, pw.ids["b1"], {"body": "x"}), 409, SEASON_DELETED)
    r = aapi.patch_answer(pw.b.token, mine["id"], {"body": "다른 시즌에서 고침"})
    assert r.status_code == 200, r.text
    assert r.json()["answer"]["body"] == "다른 시즌에서 고침"
