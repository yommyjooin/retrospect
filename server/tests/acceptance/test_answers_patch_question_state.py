"""계약: `docs/architecture/contracts/answers.md` "닫힌 시즌·보관한 질문 (#280)"의 `PATCH` ⑤a(#353),
"`PATCH` 검사 순서 표 (#353)"와 그 아래 "겹치는 경우의 응답",
"경계와 오류"의 "(#353) 보관한 질문의 답"·"(#353) 지운 질문의 답".
`contracts/diary.md` "보관한 질문·지운 질문의 답(#322, Q-322b, #353)".

- 지운 질문의 답: `PATCH`는 요청 키와 상관없이 `409 question_deleted`. `DELETE`는 `204`.
  거절 뒤 다이어리의 그 답 항목은 거절 전과 같다.
- 보관한 질문의 답: `body` 키가 있거나 `is_private: false`이면 `409 question_archived`.
  `{"is_private": true}`만은 `200`(이미 나만 보는 답이어도).
  다시 보이면 그다음 요청부터 `{"body"}`가 `200`, 다시 보관하면 다시 `409`.
- 겹치는 경우: 지운 시즌, 지운 질문 → `season_deleted`. 닫힌 시즌, 지운 질문 → `question_deleted`.
  닫힌 시즌, 보관한 질문, 나만 보는 답의 `{"body"}` → `question_archived`.
  혼자 시즌, 보관한 질문, 나만 보는 답의 `{"is_private": false}` → `question_archived`.
  잘못된 `body`, 지운 질문 → `400 invalid_answer_body`. 남의 답, 지운 질문 → `404 not_found`.
- 공개 전·공개 후 같다. 거절된 요청은 아무것도 바꾸지 않는다.

준비: 링크 시즌, 참여자 A는 질문 가(계속 보이는 질문)에 남긴 답 K, 질문 나에 답 T(대상)가 있다.
참여자 B는 질문 가에 답이 있다.
질문 보관·지우기, 시즌 닫기·다시 열기는 seasons 계약 엔드포인트로 한다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_answer_item,
    assert_error,
    assert_unauthorized,
)
from tests.acceptance.support_diary_state import answer_of, bundle_of
from tests.acceptance.support_private import answer_row
from tests.acceptance.support_season_manage import (
    ARCHIVE,
    DELETE,
    MW,
    US,
    Manage,
    detail_ok,
    make_mw,
)
from tests.acceptance.support_visible import (
    answer_rows_of_season,
    force_private,
    set_deleted_at,
)

QUESTION_DELETED = "question_deleted"
QUESTION_ARCHIVED = "question_archived"

WHEN = [
    pytest.param(-timedelta(days=1), id="before"),
    pytest.param(-US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(timedelta(days=10), id="after"),
]

STARTS = [
    pytest.param(False, id="shown-answer"),
    pytest.param(True, id="private-answer"),
]

NEW = "고친 글"

ALL_PAYLOADS = [
    pytest.param({"body": NEW}, id="body"),
    pytest.param({"is_private": True}, id="is-private-true"),
    pytest.param({"is_private": False}, id="is-private-false"),
    pytest.param({"body": NEW, "is_private": True}, id="body-and-true"),
    pytest.param({"body": NEW, "is_private": False}, id="body-and-false"),
]

ARCHIVED_REJECTED = [
    pytest.param({"body": NEW}, id="body"),
    pytest.param({"is_private": False}, id="is-private-false"),
    pytest.param({"body": NEW, "is_private": True}, id="body-and-true"),
    pytest.param({"body": NEW, "is_private": False}, id="body-and-false"),
]


def tag() -> str:
    return uuid.uuid4().hex[:8]


@dataclass
class QW:
    api: AnswerApi
    m: Manage
    w: MW
    a: Person
    b: Person
    ids: dict[str, str] = field(default_factory=dict)
    bodies: dict[str, str] = field(default_factory=dict)

    @property
    def sid(self) -> str:
        return self.w.id

    @property
    def target_q(self) -> str:
        return self.w.q(1)

    def go(self, delta: timedelta) -> None:
        self.api.clock.set(self.w.reveal_at + delta)
        for p in (self.a, self.b, self.w.owner):
            self.api.relogin(p)

    def hide(self, action: str) -> None:
        detail_ok(self.m.hide_question(action, self.w.owner.token, self.sid, self.target_q))

    def unarchive(self) -> None:
        detail_ok(self.m.unarchive(self.w.owner.token, self.sid, self.target_q))

    def close(self) -> None:
        assert detail_ok(self.m.close(self.w.owner.token, self.sid))["closed"] is True

    def patch(self, payload: object, name: str = "t") -> Any:
        return self.api.patch_answer(self.a.token, self.ids[name], payload)


def build(aapi: AnswerApi, *, private: bool = False) -> QW:
    """A의 K(질문 가)·T(질문 나), B의 답(질문 가). `private`면 T를 나만 보기로 둔다(공개 전)."""
    w = make_mw(aapi)
    qw = QW(aapi, Manage(aapi), w, aapi.person(f"에이{tag()}"), aapi.person(f"비{tag()}"))
    for name, p, i in (("k", qw.a, 0), ("t", qw.a, 1), ("b", qw.b, 0)):
        aapi.clock.advance(timedelta(seconds=1))
        qw.bodies[name] = f"원래-{name}-{tag()}"
        qw.ids[name] = aapi.answer(p, w.code, w.q(i), qw.bodies[name])["id"]
    if private:
        aapi.set_private(qw.a, qw.ids["t"], True)
    return qw


def answer_ok(r: Any) -> dict[str, Any]:
    assert r.status_code == 200, (r.status_code, r.text)
    payload = r.json()
    assert set(payload) == {"answer"}, payload
    return assert_answer_item(payload["answer"])


async def row_of(engine: Any, answer_id: str) -> tuple[str, bool]:
    row = await answer_row(engine, answer_id)
    assert row is not None
    return (row["body"], row["is_private"])


async def assert_rejected_and_unchanged(
    qw: QW, engine: Any, payload: object, status: int, code: str, name: str = "t"
) -> None:
    before = await answer_rows_of_season(engine, qw.sid)
    assert_error(qw.patch(payload, name), status, code)
    assert await answer_rows_of_season(engine, qw.sid) == before


# ================================================================ 지운 질문: 409 question_deleted


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
@pytest.mark.parametrize("payload", ALL_PAYLOADS)
async def test_patching_an_answer_to_a_deleted_question_is_409_question_deleted_for_any_keys(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool, payload: dict[str, Any]
) -> None:
    qw = build(aapi, private=private)
    qw.hide(DELETE)
    qw.go(delta)
    await assert_rejected_and_unchanged(qw, auth_db, payload, 409, QUESTION_DELETED)
    assert await row_of(auth_db, qw.ids["t"]) == (qw.bodies["t"], private)


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
async def test_the_same_values_on_an_answer_to_a_deleted_question_are_still_question_deleted(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool
) -> None:
    qw = build(aapi, private=private)
    qw.hide(DELETE)
    qw.go(delta)
    same = {"body": qw.bodies["t"], "is_private": private}
    await assert_rejected_and_unchanged(qw, auth_db, same, 409, QUESTION_DELETED)
    await assert_rejected_and_unchanged(qw, auth_db, {"is_private": private}, 409, QUESTION_DELETED)


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
def test_a_rejected_patch_leaves_the_diary_item_of_an_answer_to_a_deleted_question_unchanged(
    aapi: AnswerApi, delta: timedelta, private: bool
) -> None:
    qw = build(aapi, private=private)
    qw.hide(DELETE)
    qw.go(delta)
    before = bundle_of(aapi, qw.a, qw.sid)
    assert answer_of(before, qw.ids["t"])["question_state"] == "deleted"
    for payload in ({"body": NEW}, {"is_private": True}, {"is_private": False}):
        assert_error(qw.patch(payload), 409, QUESTION_DELETED)
    after = bundle_of(aapi, qw.a, qw.sid)
    assert answer_of(after, qw.ids["t"]) == answer_of(before, qw.ids["t"])
    assert after == before


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
async def test_deleting_an_answer_to_a_deleted_question_is_204_after_a_rejected_patch(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool
) -> None:
    qw = build(aapi, private=private)
    qw.hide(DELETE)
    qw.go(delta)
    assert_error(qw.patch({"body": NEW}), 409, QUESTION_DELETED)
    assert aapi.delete_answer(qw.a.token, qw.ids["t"]).status_code == 204
    assert await answer_row(auth_db, qw.ids["t"]) is None
    assert_error(qw.patch({"body": NEW}), 404, "not_found")


# ============================================================ 보관한 질문: 409 question_archived


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
@pytest.mark.parametrize("payload", ARCHIVED_REJECTED)
async def test_editing_or_republishing_an_answer_to_an_archived_question_is_409_question_archived(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool, payload: dict[str, Any]
) -> None:
    qw = build(aapi, private=private)
    qw.hide(ARCHIVE)
    qw.go(delta)
    await assert_rejected_and_unchanged(qw, auth_db, payload, 409, QUESTION_ARCHIVED)
    assert await row_of(auth_db, qw.ids["t"]) == (qw.bodies["t"], private)


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
async def test_sending_the_same_body_to_an_answer_to_an_archived_question_is_still_409(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool
) -> None:
    qw = build(aapi, private=private)
    qw.hide(ARCHIVE)
    qw.go(delta)
    await assert_rejected_and_unchanged(
        qw, auth_db, {"body": qw.bodies["t"]}, 409, QUESTION_ARCHIVED
    )


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
async def test_making_an_answer_to_an_archived_question_private_is_200(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool
) -> None:
    qw = build(aapi, private=private)
    qw.hide(ARCHIVE)
    qw.go(delta)
    for _ in range(2):  # 두 번 보내도 200
        item = answer_ok(qw.patch({"is_private": True}))
        assert (item["body"], item["is_private"]) == (qw.bodies["t"], True)
        assert await row_of(auth_db, qw.ids["t"]) == (qw.bodies["t"], True)


@pytest.mark.parametrize("delta", [pytest.param(timedelta(0), id="at-reveal")])
async def test_after_reveal_an_answer_to_an_archived_question_is_private_even_with_no_shown_answer(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    qw = build(aapi)
    qw.hide(ARCHIVE)
    # A의 보이는 답은 이제 0개. K가 마지막 보이는 답이라 API로는 409(12-15 #420): DB로 준비한다.
    await force_private(auth_db, qw.ids["k"])
    qw.go(delta)
    item = answer_ok(qw.patch({"is_private": True}))
    assert item["is_private"] is True
    assert await row_of(auth_db, qw.ids["t"]) == (qw.bodies["t"], True)


@pytest.mark.parametrize("delta", WHEN)
async def test_unarchiving_allows_editing_and_archiving_again_rejects_it(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    qw = build(aapi)
    qw.hide(ARCHIVE)
    qw.go(delta)
    await assert_rejected_and_unchanged(qw, auth_db, {"body": NEW}, 409, QUESTION_ARCHIVED)
    qw.unarchive()
    item = answer_ok(qw.patch({"body": NEW}))
    assert (item["body"], item["is_private"]) == (NEW, False)
    qw.hide(ARCHIVE)
    await assert_rejected_and_unchanged(qw, auth_db, {"body": "또 고침"}, 409, QUESTION_ARCHIVED)
    assert await row_of(auth_db, qw.ids["t"]) == (NEW, False)


async def test_unarchiving_allows_republishing_a_private_answer(
    aapi: AnswerApi, auth_db: Any
) -> None:
    qw = build(aapi, private=True)
    qw.hide(ARCHIVE)
    await assert_rejected_and_unchanged(qw, auth_db, {"is_private": False}, 409, QUESTION_ARCHIVED)
    qw.unarchive()
    item = answer_ok(qw.patch({"is_private": False}))
    assert (item["body"], item["is_private"]) == (qw.bodies["t"], False)


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
def test_an_answer_on_a_still_visible_question_can_be_edited_in_the_same_season(
    aapi: AnswerApi, delta: timedelta, action: str
) -> None:
    # 대조군: 질문 상태 거절은 그 답의 질문만 본다.
    qw = build(aapi)
    qw.hide(action)
    qw.go(delta)
    item = answer_ok(qw.patch({"body": "보이는 질문의 답 고침"}, "k"))
    assert (item["body"], item["is_private"]) == ("보이는 질문의 답 고침", False)


# ================================================================ 겹치는 경우


@pytest.mark.parametrize("payload", ALL_PAYLOADS)
async def test_season_deleted_comes_before_question_deleted(
    aapi: AnswerApi, auth_db: Any, payload: dict[str, Any]
) -> None:
    qw = build(aapi)
    qw.hide(DELETE)
    await set_deleted_at(auth_db, qw.sid, aapi.clock())
    await assert_rejected_and_unchanged(qw, auth_db, payload, 409, "season_deleted")


@pytest.mark.parametrize("payload", ARCHIVED_REJECTED)
async def test_season_deleted_comes_before_question_archived(
    aapi: AnswerApi, auth_db: Any, payload: dict[str, Any]
) -> None:
    qw = build(aapi)
    qw.hide(ARCHIVE)
    await set_deleted_at(auth_db, qw.sid, aapi.clock())
    await assert_rejected_and_unchanged(qw, auth_db, payload, 409, "season_deleted")


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("private", STARTS)
@pytest.mark.parametrize("payload", ALL_PAYLOADS)
async def test_question_deleted_comes_before_season_closed(
    aapi: AnswerApi,
    auth_db: Any,
    delta: timedelta,
    private: bool,
    payload: dict[str, Any],
) -> None:
    qw = build(aapi, private=private)
    qw.close()
    qw.hide(DELETE)  # 닫힌 시즌에서도 지우기는 된다
    qw.go(delta)
    await assert_rejected_and_unchanged(qw, auth_db, payload, 409, QUESTION_DELETED)


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    ("private", "payload"),
    [
        pytest.param(True, {"body": NEW}, id="private-body"),
        pytest.param(True, {"is_private": False}, id="private-republish"),
        pytest.param(False, {"body": NEW}, id="shown-body"),
        pytest.param(False, {"body": NEW, "is_private": True}, id="shown-body-and-true"),
    ],
)
async def test_question_archived_comes_before_season_closed(
    aapi: AnswerApi, auth_db: Any, delta: timedelta, private: bool, payload: dict[str, Any]
) -> None:
    qw = build(aapi, private=private)
    qw.hide(ARCHIVE)
    qw.close()
    qw.go(delta)
    await assert_rejected_and_unchanged(qw, auth_db, payload, 409, QUESTION_ARCHIVED)


@pytest.mark.parametrize("delta", WHEN)
async def test_making_an_answer_to_an_archived_question_private_in_a_closed_season_is_200(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    qw = build(aapi)
    qw.hide(ARCHIVE)
    qw.close()
    qw.go(delta)
    item = answer_ok(qw.patch({"is_private": True}))
    assert (item["body"], item["is_private"]) == (qw.bodies["t"], True)


def solo_world(aapi: AnswerApi) -> tuple[MW, Manage, dict[str, str]]:
    w = make_mw(aapi, visibility="private")
    ids = {
        "k": aapi.answer(w.owner, w.code, w.q(0), "혼자 남긴 답")["id"],
        "priv": aapi.answer(w.owner, w.code, w.q(1), "혼자 나만 보는 답")["id"],
        "shown": aapi.answer(w.owner, w.code, w.q(2), "혼자 보관될 남긴 답")["id"],
    }
    return w, Manage(aapi), ids


@pytest.mark.parametrize("delta", WHEN)
async def test_question_archived_comes_before_solo_season(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    w, m, ids = solo_world(aapi)
    await force_private(auth_db, ids["priv"])  # 링크 때 나만 보기로 둔 답
    detail_ok(m.archive(w.owner.token, w.id, w.q(1)))
    aapi.clock.set(w.reveal_at + delta)
    aapi.relogin(w.owner)
    before = await answer_rows_of_season(auth_db, w.id)
    r = aapi.patch_answer(w.owner.token, ids["priv"], {"is_private": False})
    assert_error(r, 409, QUESTION_ARCHIVED)
    assert await answer_rows_of_season(auth_db, w.id) == before
    # 나만 보기 요청이 같은 값이면 ⑤a·⑥ 모두 지나 200이다.
    item = answer_ok(aapi.patch_answer(w.owner.token, ids["priv"], {"is_private": True}))
    assert item["is_private"] is True


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_solo_season_hiding_an_answer_to_an_archived_question_is_solo_season(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    # ⑤a를 지난 `{"is_private": true}`는 ⑥에서 걸린다(혼자 시즌, 지금 값과 다름).
    w, m, ids = solo_world(aapi)
    detail_ok(m.archive(w.owner.token, w.id, w.q(2)))
    aapi.clock.set(w.reveal_at + delta)
    aapi.relogin(w.owner)
    before = await answer_rows_of_season(auth_db, w.id)
    r = aapi.patch_answer(w.owner.token, ids["shown"], {"is_private": True})
    assert_error(r, 409, "solo_season")
    r = aapi.patch_answer(w.owner.token, ids["shown"], {"body": "x"})
    assert_error(r, 409, QUESTION_ARCHIVED)
    assert await answer_rows_of_season(auth_db, w.id) == before


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
@pytest.mark.parametrize(
    "bad",
    [
        pytest.param("", id="empty"),
        pytest.param("   ", id="blank"),
        pytest.param("가" * 2001, id="2001"),
        pytest.param(None, id="null"),
        pytest.param(7, id="number"),
    ],
)
async def test_invalid_answer_body_comes_before_question_state(
    aapi: AnswerApi, auth_db: Any, action: str, bad: object
) -> None:
    qw = build(aapi)
    qw.hide(action)
    await assert_rejected_and_unchanged(qw, auth_db, {"body": bad}, 400, "invalid_answer_body")
    await assert_rejected_and_unchanged(
        qw, auth_db, {"body": bad, "is_private": True}, 400, "invalid_answer_body"
    )


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({}, id="no-keys"),
        pytest.param({"is_private": 1}, id="is-private-1"),
        pytest.param({"is_private": None}, id="is-private-null"),
        pytest.param({"is_private": "true"}, id="is-private-string"),
        pytest.param({"other": True}, id="other-key-only"),
    ],
)
async def test_invalid_body_comes_before_question_state(
    aapi: AnswerApi, auth_db: Any, action: str, payload: dict[str, Any]
) -> None:
    qw = build(aapi)
    qw.hide(action)
    await assert_rejected_and_unchanged(qw, auth_db, payload, 400, "invalid_body")


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
async def test_not_found_comes_before_question_state(
    aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    qw = build(aapi)
    qw.hide(action)
    before = await answer_rows_of_season(auth_db, qw.sid)
    for token, answer_id in (
        (qw.b.token, qw.ids["t"]),  # 남의 답
        (qw.a.token, str(uuid.uuid4())),  # 없는 답
        (qw.a.token, "not-a-uuid"),
    ):
        assert_error(aapi.patch_answer(token, answer_id, {"body": NEW}), 404, "not_found")
    assert await answer_rows_of_season(auth_db, qw.sid) == before


@pytest.mark.parametrize("action", [ARCHIVE, DELETE])
async def test_unauthorized_comes_before_question_state(
    aapi: AnswerApi, auth_db: Any, action: str
) -> None:
    qw = build(aapi)
    qw.hide(action)
    before = await answer_rows_of_season(auth_db, qw.sid)
    assert_unauthorized(aapi.patch_answer(None, qw.ids["t"], {"body": NEW}))
    assert_unauthorized(aapi.patch_answer("not-a-real-token", qw.ids["t"], {"body": NEW}))
    assert await answer_rows_of_season(auth_db, qw.sid) == before
