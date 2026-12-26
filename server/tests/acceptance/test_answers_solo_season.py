"""계약: `docs/architecture/contracts/answers.md`(#176) `PATCH /answers/{answer_id}` 검사 순서 ⑤,
판정 규칙 `private_change_problem`, "경계와 오류"의 "혼자 시즌(Q0-169g)".

- 혼자 시즌(`Season.visibility == "private"`) 주인의 `PATCH`에서 `is_private`가 지금 값과 다르면
  `409 solo_season`(본문도 그대로). 같은 값이거나 `is_private` 키가 없으면 지금과 같다(`200`).
- 링크 시즌에서 나만 보는 답을 둔 채 혼자 시즌으로 바꾸면 그 답은 그대로 나만 보는 답이고, 다시
  남기기는 `409 solo_season`이다. 공개 전후 같다.
- 검사 순서: ① 401 ② 404 ③ invalid_body ④ invalid_answer_body ⑤ solo_season.

혼자 시즌 만들기: 링크 시즌으로 만들고 주인이 답한 뒤(나만 보는 답 하나 포함) DB로 `visibility`를
`"private"`로 바꾼다(`PUT /seasons/{id}/visibility`가 main에 아직 없다). 혼자 시즌의 초대 코드
경로(#172)는 이 파일의 범위가 아니므로 쓰지 않는다. 답은 `/answers/{id}`와 DB로만 확인한다.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass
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
)
from tests.acceptance.support_private import answer_row
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import SOLO_SEASON, set_visibility


@dataclass
class SoloWorld:
    owner: Person
    other: Person
    season_id: str
    code: str
    reveal: datetime
    shared: dict[str, Any]  # 주인의 보이는 답
    private: dict[str, Any]  # 주인의 나만 보는 답(링크 시즌일 때 나만 보기로 바꿈)


async def build_solo_world(kit: WorldKit) -> SoloWorld:
    api = kit.api
    owner = api.person("혼자주인")
    other = api.person("다른사람")
    reveal = api.clock() + timedelta(days=2)
    season = api.new_season(owner, ["하나", "둘"], reveal_at=reveal)
    code = season["invite_code"]
    q1, q2 = (q["id"] for q in season["questions"])
    shared = api.answer(owner, code, q1, "보이는 답")
    private = api.answer(owner, code, q2, "나만 보는 답")
    private = api.set_private(owner, private["id"], True)  # 링크 시즌에서는 된다
    await set_visibility(kit.engine, season["id"], "private")
    return SoloWorld(owner, other, season["id"], code, reveal, shared, private)


@pytest.fixture(scope="module")
async def sw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[SoloWorld]]:
    async with save_world(engine, sessionmaker, AnswerApi, build_solo_world) as saved:
        yield saved


@pytest.fixture
async def sw(
    sw_saved: SavedWorld[SoloWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> SoloWorld:
    return await sw_saved.load(WorldKit(aapi, make, engine, clock, sender))


WHEN = [
    pytest.param(-timedelta(days=1), id="before"),
    pytest.param(-ONE_US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    # 지난 시즌(공개 14일 뒤)에는 `body` 키가 있으면 `season_past`가 먼저다(#293).
    pytest.param(timedelta(days=14) - ONE_US, id="1us-before-past"),
]


def go_to(aapi: AnswerApi, sw: SoloWorld, delta: timedelta) -> None:
    aapi.clock.set(sw.reveal + delta)
    aapi.relogin(sw.owner)
    aapi.relogin(sw.other)


async def state(engine: Any, answer_id: str) -> tuple[str, bool]:
    row = await answer_row(engine, answer_id)
    assert row is not None
    return row["body"], row["is_private"]


# ================================================================ 바꾸는 요청: 409


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"is_private": True}, id="private"),
        pytest.param({"is_private": True, "body": "고친 글"}, id="private-with-body"),
    ],
)
async def test_in_a_solo_season_making_a_shared_answer_private_is_409_solo_season(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld, delta: timedelta, payload: dict[str, Any]
) -> None:
    go_to(aapi, sw, delta)
    before = await answer_row(auth_db, sw.shared["id"])
    assert_error(aapi.patch_answer(sw.owner.token, sw.shared["id"], payload), 409, SOLO_SEASON)
    assert await answer_row(auth_db, sw.shared["id"]) == before


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"is_private": False}, id="share-again"),
        pytest.param({"is_private": False, "body": "고친 글"}, id="share-again-with-body"),
    ],
)
async def test_a_private_answer_kept_when_the_season_became_solo_cannot_be_shared_again(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld, delta: timedelta, payload: dict[str, Any]
) -> None:
    go_to(aapi, sw, delta)
    assert await state(auth_db, sw.private["id"]) == ("나만 보는 답", True)
    before = await answer_row(auth_db, sw.private["id"])
    assert_error(aapi.patch_answer(sw.owner.token, sw.private["id"], payload), 409, SOLO_SEASON)
    assert await answer_row(auth_db, sw.private["id"]) == before


# ================================================================ 바꾸지 않는 요청: 200


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_solo_season_the_same_is_private_value_is_200(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld, delta: timedelta
) -> None:
    go_to(aapi, sw, delta)
    r = aapi.patch_answer(sw.owner.token, sw.shared["id"], {"is_private": False, "body": "새 글"})
    assert r.status_code == 200, r.text
    assert (r.json()["answer"]["body"], r.json()["answer"]["is_private"]) == ("새 글", False)
    r = aapi.patch_answer(sw.owner.token, sw.private["id"], {"is_private": True})
    assert r.status_code == 200, r.text
    assert r.json()["answer"]["is_private"] is True
    assert await state(auth_db, sw.shared["id"]) == ("새 글", False)
    assert await state(auth_db, sw.private["id"]) == ("나만 보는 답", True)


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_solo_season_a_body_only_patch_is_200_and_keeps_is_private(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld, delta: timedelta
) -> None:
    go_to(aapi, sw, delta)
    for item, private in ((sw.shared, False), (sw.private, True)):
        r = aapi.patch_answer(sw.owner.token, item["id"], {"body": "  본문만  "})
        assert r.status_code == 200, r.text
        assert (r.json()["answer"]["body"], r.json()["answer"]["is_private"]) == ("본문만", private)
        assert await state(auth_db, item["id"]) == ("본문만", private)


async def test_in_a_solo_season_the_owner_can_delete_both_answers_after_reveal(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld
) -> None:
    go_to(aapi, sw, timedelta(0))
    assert aapi.delete_answer(sw.owner.token, sw.private["id"]).status_code == 204
    assert aapi.delete_answer(sw.owner.token, sw.shared["id"]).status_code == 204
    assert await answer_row(auth_db, sw.shared["id"]) is None


# ================================================================ 대조군: 링크 시즌으로 되돌리면


async def test_back_in_a_link_season_the_same_answers_can_change_is_private(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld
) -> None:
    await set_visibility(auth_db, sw.season_id, "link")
    go_to(aapi, sw, -ONE_US)
    assert aapi.set_private(sw.owner, sw.private["id"], False)["is_private"] is False
    assert aapi.set_private(sw.owner, sw.shared["id"], True)["is_private"] is True


# ================================================================ 검사 순서


async def test_without_login_it_is_401_before_solo_season(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld
) -> None:
    assert_unauthorized(aapi.patch_answer(None, sw.shared["id"], {"is_private": True}))
    assert await state(auth_db, sw.shared["id"]) == ("보이는 답", False)


def test_someone_elses_answer_in_a_solo_season_is_404_before_solo_season(
    aapi: AnswerApi, sw: SoloWorld
) -> None:
    r = aapi.patch_answer(sw.other.token, sw.shared["id"], {"is_private": True})
    assert_error(r, 404, "not_found")
    r = aapi.patch_answer(sw.other.token, sw.private["id"], {"is_private": False})
    assert_error(r, 404, "not_found")


@pytest.mark.parametrize(
    ("payload", "code"),
    [
        pytest.param({"is_private": "true"}, "invalid_body", id="string-true"),
        pytest.param({"is_private": None}, "invalid_body", id="null"),
        pytest.param({"is_private": True, "body": ""}, "invalid_answer_body", id="empty-body"),
        pytest.param({"is_private": True, "body": " \n "}, "invalid_answer_body", id="blank-body"),
    ],
)
async def test_body_checks_come_before_solo_season(
    aapi: AnswerApi, auth_db: Any, sw: SoloWorld, payload: dict[str, Any], code: str
) -> None:
    assert_error(aapi.patch_answer(sw.owner.token, sw.shared["id"], payload), 400, code)
    assert await state(auth_db, sw.shared["id"]) == ("보이는 답", False)


def test_broken_json_is_invalid_body_before_solo_season(aapi: AnswerApi, sw: SoloWorld) -> None:
    r = aapi.patch_answer_raw(sw.owner.token, sw.shared["id"], b'{"is_private": true')
    assert_error(r, 400, "invalid_body")
