"""계약: `docs/architecture/contracts/answers.md` "`PATCH /answers/{answer_id}`",
"`DELETE /answers/{answer_id}`", "경계와 오류"(수정·삭제).

- PATCH 요청 `{"body"?, "is_private"?}`(#76 3덩어리). 검사 순서: ① 401
  ② UUID 아님·없는 답·보는 계정의 답이 아님 → 같은 `404 not_found`
  ③ `400 invalid_body`(JSON 객체 아님·깨짐, `body`·`is_private` 둘 다 없음,
  `is_private`가 JSON bool 아님) ④ `body` 키가 있으면 `400 invalid_answer_body`
  (작성과 같은 규칙).
- 공개 전·공개 시각·공개 후, 공개 전 질문·공개 뒤 질문 어느 경우든 받는다(`answer_locked` 없음).
- 성공: `200 {"answer": AnswerItem}`. `body` 키만 보내면 본문만 바뀐다. 고치기 전 본문은 어디에도
  남지 않는다.
- DELETE 검사 순서: ① 401 ② 404. 공개 전후·질문 종류 상관없이 성공 `204`, 행이 지워지고 본문은
  남지 않는다.
- 나만 보기·다시 남기기(`is_private`)는 `test_answers_private.py`.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from app.db.models import Answer

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    RecordingSender,
    dump_database,
    instant,
)
from tests.acceptance.support_answers import (
    AFTER,
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    Person,
    assert_answer_item,
    assert_error,
    assert_unauthorized,
    comparable,
    json_bytes,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world

ANSWERS = Answer.__table__.name
COMBINING_ACUTE = "́"


@dataclass
class EditWorld:
    owner: Person
    me: Person
    other: Person
    code: str
    reveal: datetime
    q_before: str
    q_before_2: str
    q_after: str
    mine: dict[str, Any]  # 내 답(공개 전 질문)
    others: dict[str, Any]  # 남의 답


def build_edit_world(aapi: AnswerApi) -> EditWorld:
    owner = aapi.person(f"주인{secrets.token_hex(3)}")
    me = aapi.person(f"나{secrets.token_hex(3)}")
    other = aapi.person(f"남{secrets.token_hex(3)}")
    reveal = aapi.clock() + timedelta(days=2)
    season = aapi.new_season(
        owner, ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}], reveal_at=reveal
    )
    qs = [q["id"] for q in season["questions"]]
    code = season["invite_code"]
    mine = aapi.answer(me, code, qs[0], f"고치기 전 본문 {uuid.uuid4().hex}")
    others = aapi.answer(other, code, qs[0], f"남의 본문 {uuid.uuid4().hex}")
    return EditWorld(owner, me, other, code, reveal, qs[0], qs[1], qs[2], mine, others)


async def _build_edit_world(kit: WorldKit) -> EditWorld:
    return build_edit_world(kit.api)


@pytest.fixture(scope="module")
async def ew_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[EditWorld]]:
    """`build_edit_world`를 이 파일에서 한 번만 만들고 사진을 찍는다(#153)."""
    async with save_world(engine, sessionmaker, AnswerApi, _build_edit_world) as saved:
        yield saved


@pytest.fixture
async def ew(
    ew_saved: SavedWorld[EditWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> EditWorld:
    """테스트마다 사진으로 되돌린 세계. `make`·`aapi`에 의존해 DB 비우기가 먼저 돈다."""
    return await ew_saved.load(WorldKit(aapi, make, engine, clock, sender))


def anchor(aapi: AnswerApi, ew: EditWorld) -> dict[str, Any]:
    """나의 둘째 보이는 답(앞 둘). 12-15 #420 뒤에는 링크 시즌의 마지막 보이는 답을 지울 수 없으므로
    (`409 last_visible_answer`), 지우기 자체를 보는 테스트는 이 답을 먼저 남겨 둔다."""
    return aapi.answer(ew.me, ew.code, ew.q_before_2, f"남겨 둘 답 {uuid.uuid4().hex}")


async def row_of(engine: Any, answer_id: str) -> dict[str, Any] | None:
    async with engine.connect() as conn:
        row = (
            (
                await conn.execute(
                    text(f"SELECT * FROM {ANSWERS} WHERE id = :id"),  # noqa: S608
                    {"id": uuid.UUID(answer_id)},
                )
            )
            .mappings()
            .one_or_none()
        )
    return dict(row) if row is not None else None


def patched(r: httpx.Response) -> dict[str, Any]:
    assert r.status_code == 200, r.text
    payload = r.json()
    assert set(payload) == {"answer"}, payload
    return assert_answer_item(payload["answer"])


# ---------------------------------------------------------------- PATCH 성공


async def test_patch_changes_only_the_body(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, clock: FakeClock
) -> None:
    before = await row_of(auth_db, ew.mine["id"])
    clock.advance(timedelta(hours=5, microseconds=7))
    item = patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "  고친 본문  "}))
    assert item["body"] == "고친 본문"
    assert item["is_mine"] is True
    assert item["id"] == ew.mine["id"]
    assert item["question_id"] == ew.mine["question_id"]
    assert item["author_nickname"] == ew.mine["author_nickname"] == ew.me.nickname
    assert instant(item["created_at"]) == instant(ew.mine["created_at"])
    after = await row_of(auth_db, ew.mine["id"])
    assert before is not None and after is not None
    assert after["body"] == "고친 본문"
    assert {k: v for k, v in after.items() if k != "body"} == {
        k: v for k, v in before.items() if k != "body"
    }


async def test_patch_leaves_no_trace_of_the_old_body_anywhere(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld
) -> None:
    old = ew.mine["body"]
    patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "새 본문"}))
    rows_text, raw = await dump_database(auth_db)
    assert old not in rows_text
    assert old.split()[-1] not in rows_text  # 표지 부분(hex)도 없다
    assert all(old.encode() not in b for b in raw)


def test_patch_twice_keeps_the_latest_body(aapi: AnswerApi, ew: EditWorld) -> None:
    patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "하나"}))
    patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "둘"}))
    answers = aapi.answers_all(ew.me, ew.code)
    assert [a["body"] for a in answers if a["is_mine"]] == ["둘"]


def test_patch_does_not_touch_other_answers(
    aapi: AnswerApi, ew: EditWorld, clock: FakeClock
) -> None:
    patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "내 것만"}))
    clock.set(ew.reveal)
    got = {a["id"]: a for a in aapi.answers_all(ew.other, ew.code)}
    assert got[ew.others["id"]]["body"] == ew.others["body"]


@pytest.mark.parametrize(
    "body",
    [
        pytest.param("가" * 2000, id="2000-chars"),
        pytest.param("\n" + "가" * 2000 + " ", id="2000-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 1000, id="2000-code-points"),
        pytest.param("가", id="1-char"),
    ],
)
def test_patch_accepts_a_body_of_1_to_2000_characters_after_strip(
    aapi: AnswerApi, ew: EditWorld, body: str
) -> None:
    item = patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": body}))
    assert item["body"] == body.strip()


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(str.upper, id="uppercase"),
        pytest.param(lambda s: s.replace("-", ""), id="no-hyphens"),
    ],
)
def test_answer_id_in_any_form_python_uuid_accepts_is_that_answer(
    aapi: AnswerApi, ew: EditWorld, spell: Any
) -> None:
    anchor(aapi, ew)
    item = patched(aapi.patch_answer(ew.me.token, spell(ew.mine["id"]), {"body": "형식"}))
    assert item["id"] == ew.mine["id"]
    assert aapi.delete_answer(ew.me.token, spell(ew.mine["id"])).status_code == 204


# ---------------------------------------------------------------- DELETE 성공


async def test_delete_removes_the_row_and_leaves_no_trace_of_the_body(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld
) -> None:
    old = ew.mine["body"]
    anchor(aapi, ew)
    r = aapi.delete_answer(ew.me.token, ew.mine["id"])
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert await row_of(auth_db, ew.mine["id"]) is None
    assert await row_of(auth_db, ew.others["id"]) is not None
    rows_text, raw = await dump_database(auth_db)
    assert old not in rows_text
    assert all(old.encode() not in b for b in raw)


def test_after_delete_the_answer_is_gone_for_every_endpoint(
    aapi: AnswerApi, ew: EditWorld, clock: FakeClock
) -> None:
    # 함께한 사람: 주인, 나, 남. 나는 보이는 답이 하나 더 있어 지운 뒤에도 함께한 사람이다.
    kept = anchor(aapi, ew)
    assert aapi.invite(ew.code).json()["season"]["people_count"] == 3
    assert aapi.delete_answer(ew.me.token, ew.mine["id"]).status_code == 204
    assert aapi.invite(ew.code).json()["season"]["people_count"] == 3
    assert_error(aapi.delete_answer(ew.me.token, ew.mine["id"]), 404, "not_found")
    assert_error(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "x"}), 404, "not_found")
    clock.set(ew.reveal)
    # 시계가 멈춰 있으면 `created_at`이 같을 수 있어 순서는 보지 않는다(정렬은 다른 테스트).
    assert sorted(a["id"] for a in aapi.answers_all(ew.owner, ew.code)) == sorted(
        [ew.others["id"], kept["id"]]
    )


# ---------------------------------------------------------------- ① 401

NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
async def test_patch_and_delete_without_a_valid_login_are_401_before_404(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, authorization: str | None
) -> None:
    for answer_id in (ew.mine["id"], "not-a-uuid", str(uuid.uuid4())):
        assert_unauthorized(
            aapi.patch_answer(None, answer_id, {"body": "x"}, authorization=authorization)
        )
        assert_unauthorized(
            aapi.patch_answer_raw(None, answer_id, b"{", authorization=authorization)
        )
        assert_unauthorized(aapi.delete_answer(None, answer_id, authorization=authorization))
    row = await row_of(auth_db, ew.mine["id"])
    assert row is not None and row["body"] == ew.mine["body"]


def test_a_logged_out_session_cannot_patch_or_delete(aapi: AnswerApi, ew: EditWorld) -> None:
    assert aapi.logout(ew.me.token).status_code == 204
    assert_unauthorized(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "x"}))
    assert_unauthorized(aapi.delete_answer(ew.me.token, ew.mine["id"]))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_patch_and_delete_are_401_without_bearer_and_503_with_a_token(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, auth_db: Any, ew: EditWorld
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.patch_answer(None, ew.mine["id"], {"body": "x"}))
    assert_unauthorized(naive.delete_answer(None, ew.mine["id"], authorization="Basic eDp5"))
    for r in (
        naive.patch_answer(ew.me.token, ew.mine["id"], {"body": "x"}),
        naive.patch_answer_raw(ew.me.token, ew.mine["id"], b"{"),
        naive.patch_answer(ew.me.token, ew.mine["id"], {"body": ""}),
        naive.delete_answer(ew.me.token, ew.mine["id"]),
    ):
        assert_error(r, 503, "unavailable")
    row = await row_of(auth_db, ew.mine["id"])
    assert row is not None and row["body"] == ew.mine["body"]


# ---------------------------------------------------------------- ② 404


async def test_not_a_uuid_missing_and_someone_elses_answer_are_the_same_404(
    aapi: AnswerApi, auth_db: Any, make: Factory, ew: EditWorld
) -> None:
    outside = await make.answer(  # 새 계정의 답(행 직접 삽입)
        SimpleNamespace(id=uuid.UUID(ew.q_before_2)),
        nickname="밖에서",
        body="밖에서 넣은 답",
    )
    targets = {
        "not-a-uuid": "not-a-uuid",
        "uuid-plus": ew.mine["id"] + "0",
        "missing": str(uuid.uuid4()),
        "others": ew.others["id"],
        "outside-row": str(outside.id),
        "question-id": ew.q_before,
    }
    patch = {n: aapi.patch_answer(ew.me.token, t, {"body": "가로채기"}) for n, t in targets.items()}
    patch_broken = {n: aapi.patch_answer_raw(ew.me.token, t, b"{") for n, t in targets.items()}
    patch_empty = {n: aapi.patch_answer(ew.me.token, t, {"body": ""}) for n, t in targets.items()}
    delete = {n: aapi.delete_answer(ew.me.token, t) for n, t in targets.items()}
    # 시즌 주인도 남의 답을 고치거나 지울 수 없다.
    owner_patch = aapi.patch_answer(ew.owner.token, ew.others["id"], {"body": "주인"})
    owner_delete = aapi.delete_answer(ew.owner.token, ew.others["id"])
    every = [*patch.values(), *patch_broken.values(), *patch_empty.values()]
    every += [*delete.values(), owner_patch, owner_delete]
    for r in every:
        assert_error(r, 404, "not_found")
    assert len({comparable(r) for r in [*patch.values(), owner_patch]}) == 1
    assert len({comparable(r) for r in [*delete.values(), owner_delete]}) == 1
    others = await row_of(auth_db, ew.others["id"])
    assert others is not None and others["body"] == ew.others["body"]
    assert await row_of(auth_db, str(outside.id)) is not None


async def test_someone_elses_answer_is_404_even_after_reveal(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, clock: FakeClock
) -> None:
    clock.set(ew.reveal)
    assert_error(aapi.patch_answer(ew.me.token, ew.others["id"], {"body": "x"}), 404, "not_found")
    assert_error(aapi.delete_answer(ew.me.token, ew.others["id"]), 404, "not_found")


# ---------------------------------------------------------------- ③ 본문, ④ body


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"", id="empty"),
        pytest.param(b"{", id="broken"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'"x"', id="string"),
        pytest.param(b"null", id="null"),
    ],
)
async def test_patch_with_a_body_that_is_not_a_json_object_is_400_invalid_body(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, content: bytes
) -> None:
    assert_error(aapi.patch_answer_raw(ew.me.token, ew.mine["id"], content), 400, "invalid_body")
    row = await row_of(auth_db, ew.mine["id"])
    assert row is not None and row["body"] == ew.mine["body"]


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({}, id="empty-object"),
        pytest.param({"text": "다른 키"}, id="other-key-only"),
        pytest.param({"Body": "대문자 키"}, id="capital-key"),
    ],
)
async def test_patch_without_body_or_is_private_is_400_invalid_body(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, payload: dict[str, Any]
) -> None:
    # #76 3덩어리: `body`·`is_private` 키가 둘 다 없으면 `invalid_body`
    # (전에는 `invalid_answer_body`).
    assert_error(aapi.patch_answer(ew.me.token, ew.mine["id"], payload), 400, "invalid_body")
    row = await row_of(auth_db, ew.mine["id"])
    assert row is not None and row["body"] == ew.mine["body"]


def test_patch_ignores_other_keys_next_to_body(aapi: AnswerApi, ew: EditWorld) -> None:
    item = patched(
        aapi.patch_answer(
            ew.me.token, ew.mine["id"], {"body": "다른 키와 함께", "id": "x", "created_at": "y"}
        )
    )
    assert item["body"] == "다른 키와 함께"
    assert item["id"] == ew.mine["id"]
    assert instant(item["created_at"]) == instant(ew.mine["created_at"])


@pytest.mark.parametrize(
    "body",
    [
        pytest.param(None, id="null"),
        pytest.param(1, id="number"),
        pytest.param(["x"], id="array"),
        pytest.param("", id="empty"),
        pytest.param(" \n\t", id="whitespace"),
        pytest.param("가" * 2001, id="2001-chars"),
        pytest.param(" " + "가" * 2001, id="2001-after-strip"),
        pytest.param("가\x00", id="nul"),
    ],
)
async def test_patch_with_an_invalid_body_is_400_invalid_answer_body_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, body: object
) -> None:
    payload: dict[str, Any] = {"body": body}
    assert_error(aapi.patch_answer(ew.me.token, ew.mine["id"], payload), 400, "invalid_answer_body")
    row = await row_of(auth_db, ew.mine["id"])
    assert row is not None and row["body"] == ew.mine["body"]


async def test_patch_with_an_unpaired_surrogate_is_400_invalid_answer_body(
    aapi: AnswerApi, ew: EditWorld
) -> None:
    r = aapi.patch_answer_raw(ew.me.token, ew.mine["id"], json_bytes({"body": "고침\ud800"}))
    assert_error(r, 400, "invalid_answer_body")


# ------------------------------------------------------- 공개 전후 (#76 3덩어리: 잠김 없음)


def test_patch_and_delete_succeed_one_microsecond_before_reveal(
    aapi: AnswerApi, ew: EditWorld, clock: FakeClock
) -> None:
    clock.set(ew.reveal - ONE_US)
    patched(aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "마지막 고침"}))
    # 12-15 #420: 마지막 보이는 답의 `DELETE`는 공개 1µs 전에도 `409`.
    assert_error(aapi.delete_answer(ew.me.token, ew.mine["id"]), 409, "last_visible_answer")
    anchor(aapi, ew)
    assert aapi.delete_answer(ew.me.token, ew.mine["id"]).status_code == 204


AT_AND_AFTER_REVEAL = [
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + ONE_US, id="1us-after"),
    # #293: 본문 고치기는 지난 시즌 전까지다(기본 전환 간격 14일).
    pytest.param(lambda w: w.reveal + timedelta(days=14) - ONE_US, id="1us-before-past"),
]


@pytest.mark.parametrize("when", AT_AND_AFTER_REVEAL)
async def test_patch_succeeds_at_and_after_reveal_and_others_read_the_new_body_next(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(ew))
    aapi.relogin(ew.me)
    aapi.relogin(ew.other)
    r = aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "  공개 후 고침  "})
    assert "answer_locked" not in r.text
    item = patched(r)
    assert item["body"] == "공개 후 고침"
    assert instant(item["created_at"]) == instant(ew.mine["created_at"])
    row = await row_of(auth_db, ew.mine["id"])
    assert row is not None and row["body"] == "공개 후 고침"
    # 공개 후 남긴 답을 고치면 볼 수 있는 계정이 그다음 요청부터 새 본문을 읽는다.
    seen = {a["id"]: a["body"] for a in aapi.answers_all(ew.other, ew.code)}
    assert seen[ew.mine["id"]] == "공개 후 고침"


@pytest.mark.parametrize("when", AT_AND_AFTER_REVEAL)
async def test_delete_succeeds_at_and_after_reveal(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(ew))
    aapi.relogin(ew.me)
    aapi.relogin(ew.other)
    # #176: 공개 후 마지막 보이는 답은 지울 수 없으므로 보이는 답을 하나 더 둔다.
    aapi.answer(ew.me, ew.code, ew.q_before_2, "둘째 답")
    r = aapi.delete_answer(ew.me.token, ew.mine["id"])
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert await row_of(auth_db, ew.mine["id"]) is None
    assert ew.mine["id"] not in {a["id"] for a in aapi.answers_all(ew.other, ew.code)}


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal, id="at-reveal"),
        pytest.param(lambda w: w.reveal + timedelta(days=14) - ONE_US, id="1us-before-past"),
        pytest.param(lambda w: w.reveal - ONE_US, id="clock-back-1us-before"),
        pytest.param(lambda w: w.reveal - timedelta(days=1), id="clock-back-1-day-before"),
    ],
)
async def test_an_answer_to_an_after_reveal_question_can_be_edited_and_deleted(
    aapi: AnswerApi, auth_db: Any, ew: EditWorld, clock: FakeClock, when: Any
) -> None:
    # 쓴 계정은 참여자 `me`(보이는 답 `mine`이 하나 더 있다). 12-10 대표 결정 9로 링크 시즌
    # 주인도 공개 후 마지막 보이는 답을 지울 수 없어서, 주인의 하나뿐인 답으로는 지우기를
    # 볼 수 없다.
    clock.set(ew.reveal)
    item = aapi.answer(ew.me, ew.code, ew.q_after, "공개 뒤 답")
    clock.set(when(ew))
    got = patched(aapi.patch_answer(ew.me.token, item["id"], {"body": "고친 공개 뒤 답"}))
    assert got["body"] == "고친 공개 뒤 답"
    assert got["question_id"] == ew.q_after
    row = await row_of(auth_db, item["id"])
    assert row is not None and row["body"] == "고친 공개 뒤 답"
    assert aapi.delete_answer(ew.me.token, item["id"]).status_code == 204
    assert await row_of(auth_db, item["id"]) is None


def test_after_reveal_patch_still_checks_body_rules_in_order(
    aapi: AnswerApi, ew: EditWorld, clock: FakeClock
) -> None:
    clock.set(ew.reveal)
    assert_error(aapi.patch_answer_raw(ew.me.token, ew.mine["id"], b"{"), 400, "invalid_body")
    assert_error(
        aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": ""}), 400, "invalid_answer_body"
    )
    r = aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": "ok"})
    assert patched(r)["body"] == "ok"


# ---------------------------------------------------------------- 성질


def test_editing_my_answer_is_allowed_at_any_time_until_the_past_time(
    aapi: AnswerApi, ew: EditWorld, clock: FakeClock
) -> None:
    start = clock.now
    span = int((ew.reveal - start + timedelta(days=20)) / ONE_US)
    reveal_offset = int((ew.reveal - start) / ONE_US)
    past_at = ew.reveal + timedelta(days=14)  # #293: 기본 전환 간격
    past_offset = int((past_at - start) / ONE_US)
    state = {"body": ew.mine["body"]}

    @given(
        offset=st.one_of(
            st.integers(0, span),
            st.sampled_from([e + d for e in (reveal_offset, past_offset) for d in (-1, 0, 1)]),
        )
    )
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(offset: int) -> None:
        now = clock.set(start + offset * ONE_US)
        new = f"시각 {offset}"
        r = aapi.patch_answer(ew.me.token, ew.mine["id"], {"body": new})
        if now >= past_at:
            assert_error(r, 409, "season_past")
        else:
            assert patched(r)["body"] == new
            state["body"] = new
        clock.set(ew.reveal)
        mine = [a for a in aapi.answers_all(ew.me, ew.code) if a["is_mine"]]
        assert [a["body"] for a in mine] == [state["body"]]

    check()
