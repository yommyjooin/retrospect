"""계약: `docs/architecture/contracts/answers.md` "닫힌 시즌·보관한 질문 (#280)"의
`PATCH` ⑤b(#353), "`PATCH` 검사 순서 표 (#353)", "경계와 오류"의 "(#353) 닫힌 시즌의 저장".
`contracts/diary.md` "고쳐 남기기·다시 남기기 없음(#322, #353)",
`contracts/seasons.md` "닫힌 시즌에서 막히는 것"의 answers 계약 줄.

- 닫힌 시즌에서 `409 season_closed`인 요청: (1) `is_private: false`(다시 남기기)
  (2) `body` 키가 있고 `is_private` 키가 없고 그 답의 지금 `is_private`가 `false`(고쳐 남기기).
- 닫힌 시즌에서 받는 것: 나만 보는 답에 `{"body"}`(저장), 어느 답에든 `{"is_private": true}`와
  `{"body", "is_private": true}`(고친 글과 함께 나만 보기, Q3-12, fdf2f6d).
  받은 요청 뒤 `is_private`는 언제나 `true`다.
  보이는 답의 나만 보기는 ⑦(`last_visible_answer`)에 걸릴 수 있다.
- 다시 열면 그다음 요청부터 고쳐 남기기가 `200`이다.
- 공개 전·공개 후 같다. 거절된 요청은 아무것도 바꾸지 않는다.

준비(계약 문장 그대로): 링크 시즌 S의 참여자 A.
A의 답 X(질문 나)는 `is_private: true`, 답 Y(질문 가)는 `false`.
A는 질문 다에도 남긴 답 Z가 있어 Y의 나만 보기가 ⑦에 걸리지 않는다.
참여자 B는 질문 가에 답이 있다. 주인이 S를 닫는다.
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
)
from tests.acceptance.support_diary_state import answer_of, bundle_of
from tests.acceptance.support_private import answer_row
from tests.acceptance.support_season_manage import MW, US, Manage, detail_ok, make_mw
from tests.acceptance.support_visible import (
    answer_rows_of_season,
    force_private,
    set_deleted_at,
)

SEASON_CLOSED = "season_closed"

WHEN = [
    pytest.param(-timedelta(days=1), id="before"),
    pytest.param(-US, id="1us-before"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(timedelta(days=10), id="after"),
]

AFTER_REVEAL = [
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(timedelta(days=10), id="after"),
]


def tag() -> str:
    return uuid.uuid4().hex[:8]


@dataclass
class CW:
    """닫힌 링크 시즌 S와 A의 답 X(나만 보는 답)·Y·Z(남긴 답), B의 답."""

    api: AnswerApi
    m: Manage
    w: MW
    a: Person
    b: Person
    ids: dict[str, str] = field(default_factory=dict)
    bodies: dict[str, str] = field(default_factory=dict)
    items: dict[str, dict[str, Any]] = field(default_factory=dict)

    @property
    def sid(self) -> str:
        return self.w.id

    def go(self, delta: timedelta) -> None:
        """시계를 `reveal_at + delta`로 옮기고 모두 다시 로그인한다."""
        self.api.clock.set(self.w.reveal_at + delta)
        for p in (self.a, self.b, self.w.owner):
            self.api.relogin(p)

    def close(self) -> None:
        assert detail_ok(self.m.close(self.w.owner.token, self.sid))["closed"] is True

    def reopen(self) -> None:
        assert detail_ok(self.m.reopen(self.w.owner.token, self.sid))["closed"] is False

    def patch(self, name: str, payload: object) -> Any:
        return self.api.patch_answer(self.a.token, self.ids[name], payload)


def build(aapi: AnswerApi, *, close: bool = True) -> CW:
    w = make_mw(aapi)
    a = aapi.person(f"에이{tag()}")
    b = aapi.person(f"비{tag()}")
    cw = CW(aapi, Manage(aapi), w, a, b)
    for name, p, i in (("y", a, 0), ("x", a, 1), ("z", a, 2), ("b", b, 0)):
        aapi.clock.advance(timedelta(seconds=1))
        cw.bodies[name] = f"원래-{name}-{tag()}"
        item = aapi.answer(p, w.code, w.q(i), cw.bodies[name])
        cw.ids[name] = item["id"]
    cw.items["x"] = aapi.set_private(a, cw.ids["x"], True)
    for name in ("y", "z", "b"):
        cw.items[name] = {}
    if close:
        cw.close()
    return cw


@pytest.fixture
def cw(aapi: AnswerApi) -> CW:
    return build(aapi)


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
    cw: CW, engine: Any, name: str, payload: object, code: str = SEASON_CLOSED
) -> None:
    before = await answer_rows_of_season(engine, cw.sid)
    assert_error(cw.patch(name, payload), 409, code)
    assert await answer_rows_of_season(engine, cw.sid) == before


# ================================================================ 나만 보는 답의 저장: 200


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "with_private_true", [False, True], ids=["body-only", "body-and-is-private-true"]
)
async def test_saving_a_private_answer_body_in_a_closed_season_is_200_and_it_stays_private(
    cw: CW, auth_db: Any, delta: timedelta, with_private_true: bool
) -> None:
    cw.go(delta)
    new = f"닫힌 뒤 저장-{tag()}"
    payload: dict[str, Any] = {"body": f"  {new}  "}
    if with_private_true:
        payload["is_private"] = True
    item = answer_ok(cw.patch("x", payload))
    assert item["body"] == new
    assert item["is_private"] is True
    before = cw.items["x"]
    for key in ("id", "question_id", "created_at", "author_nickname"):
        assert item[key] == before[key], key
    assert await row_of(auth_db, cw.ids["x"]) == (new, True)


@pytest.mark.parametrize("delta", WHEN)
async def test_saving_a_private_answer_twice_in_a_closed_season_keeps_the_last_body(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    answer_ok(cw.patch("x", {"body": "첫 저장"}))
    item = answer_ok(cw.patch("x", {"body": "두 번째 저장"}))
    assert (item["body"], item["is_private"]) == ("두 번째 저장", True)
    assert await row_of(auth_db, cw.ids["x"]) == ("두 번째 저장", True)


@pytest.mark.parametrize("delta", WHEN)
async def test_saving_the_same_body_to_a_private_answer_in_a_closed_season_is_200(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    item = answer_ok(cw.patch("x", {"body": cw.bodies["x"]}))
    assert (item["body"], item["is_private"]) == (cw.bodies["x"], True)
    assert await row_of(auth_db, cw.ids["x"]) == (cw.bodies["x"], True)


async def test_saving_a_private_answer_at_max_length_in_a_closed_season_is_200(
    cw: CW, auth_db: Any
) -> None:
    body = "가" * 2000
    item = answer_ok(cw.patch("x", {"body": body}))
    assert (item["body"], item["is_private"]) == (body, True)
    assert await row_of(auth_db, cw.ids["x"]) == (body, True)


@pytest.mark.parametrize("delta", AFTER_REVEAL)
def test_a_saved_private_answer_in_a_closed_season_is_not_shown_to_other_participants(
    cw: CW, delta: timedelta
) -> None:
    cw.go(delta)
    new = f"남이 읽으면 안 되는 저장-{tag()}"
    answer_ok(cw.patch("x", {"body": new}))
    for p in (cw.b, cw.w.owner):
        r = cw.api.answers_page(p.token, cw.w.code)
        assert r.status_code == 200, r.text
        assert new not in r.text
        assert cw.ids["x"] not in r.text
    mine = {a["id"]: a for a in cw.api.answers_all(cw.a, cw.w.code)}
    assert (mine[cw.ids["x"]]["body"], mine[cw.ids["x"]]["is_private"]) == (new, True)


@pytest.mark.parametrize("delta", WHEN)
def test_the_diary_shows_the_saved_body_and_is_private_true_in_a_closed_season(
    cw: CW, delta: timedelta
) -> None:
    cw.go(delta)
    new = f"다이어리 저장-{tag()}"
    answer_ok(cw.patch("x", {"body": new}))
    bundle = bundle_of(cw.api, cw.a, cw.sid)
    assert bundle["is_closed"] is True
    item = answer_of(bundle, cw.ids["x"])
    assert (item["body"], item["is_private"]) == (new, True)


# ================================================================ 다시 남기기: 409 season_closed


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"is_private": False}, id="republish"),
        pytest.param({"body": "다시 남길 글", "is_private": False}, id="republish-with-body"),
        pytest.param({"body": "", "is_private": False}, id="empty-body-is-400-first"),
    ],
)
async def test_republishing_a_private_answer_in_a_closed_season_is_409_season_closed(
    cw: CW, auth_db: Any, delta: timedelta, payload: dict[str, Any]
) -> None:
    cw.go(delta)
    if payload.get("body") == "":
        # ④가 ⑤b보다 먼저다.
        assert_error(cw.patch("x", payload), 400, "invalid_answer_body")
    else:
        await assert_rejected_and_unchanged(cw, auth_db, "x", payload)
    assert await row_of(auth_db, cw.ids["x"]) == (cw.bodies["x"], True)


# ================================================================ 남긴 답 고치기: 409 season_closed


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"body": "고친 글"}, id="body"),
        pytest.param({"body": "고친 글", "is_private": False}, id="body-and-is-private-false"),
        pytest.param({"is_private": False}, id="is-private-false-same-value"),
    ],
)
async def test_editing_a_shown_answer_in_a_closed_season_is_409_season_closed(
    cw: CW, auth_db: Any, delta: timedelta, payload: dict[str, Any]
) -> None:
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "y", payload)
    assert await row_of(auth_db, cw.ids["y"]) == (cw.bodies["y"], False)


@pytest.mark.parametrize("delta", WHEN)
async def test_sending_the_same_body_to_a_shown_answer_in_a_closed_season_is_still_409(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": cw.bodies["y"]})


# ================================================================ 나만 보기: 200


@pytest.mark.parametrize("delta", WHEN)
async def test_hiding_a_shown_answer_with_an_edited_body_in_a_closed_season_is_200(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    new = f"고친 글과 함께 나만 보기-{tag()}"
    item = answer_ok(cw.patch("y", {"body": f" {new} ", "is_private": True}))
    assert (item["body"], item["is_private"]) == (new, True)
    assert await row_of(auth_db, cw.ids["y"]) == (new, True)
    # 다른 답은 그대로다.
    assert await row_of(auth_db, cw.ids["z"]) == (cw.bodies["z"], False)


@pytest.mark.parametrize("delta", AFTER_REVEAL)
def test_a_shown_answer_hidden_with_an_edited_body_in_a_closed_season_is_gone_for_others(
    cw: CW, delta: timedelta
) -> None:
    cw.go(delta)
    new = f"남이 읽으면 안 되는 고친 글-{tag()}"
    answer_ok(cw.patch("y", {"body": new, "is_private": True}))
    for p in (cw.b, cw.w.owner):
        r = cw.api.answers_page(p.token, cw.w.code)
        assert r.status_code == 200, r.text
        assert new not in r.text
        assert cw.ids["y"] not in r.text
        assert cw.bodies["y"] not in r.text


@pytest.mark.parametrize("delta", WHEN)
async def test_hiding_a_shown_answer_with_is_private_true_only_in_a_closed_season_is_200(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    item = answer_ok(cw.patch("y", {"is_private": True}))
    assert (item["body"], item["is_private"]) == (cw.bodies["y"], True)
    assert await row_of(auth_db, cw.ids["y"]) == (cw.bodies["y"], True)
    # 나만 보는 답이 된 Y는 그다음 요청부터 저장할 수 있다.
    item = answer_ok(cw.patch("y", {"body": "나만 보기 뒤 저장"}))
    assert (item["body"], item["is_private"]) == ("나만 보기 뒤 저장", True)


@pytest.mark.parametrize("delta", WHEN)
def test_is_private_true_on_an_already_private_answer_in_a_closed_season_is_200(
    cw: CW, delta: timedelta
) -> None:
    cw.go(delta)
    item = answer_ok(cw.patch("x", {"is_private": True}))
    assert (item["body"], item["is_private"]) == (cw.bodies["x"], True)


@pytest.mark.parametrize("delta", AFTER_REVEAL)
async def test_in_a_closed_season_hiding_the_last_shown_answer_after_reveal_is_last_visible_answer(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    cw = build(aapi, close=False)
    aapi.set_private(cw.a, cw.ids["z"], True)  # 공개 전: A의 보이는 답은 Y 하나
    cw.close()
    cw.go(delta)
    await assert_rejected_and_unchanged(
        cw, auth_db, "y", {"is_private": True}, "last_visible_answer"
    )
    # 고친 글과 함께 나만 보기도 ⑤b를 지나 ⑦에서 걸린다(본문도 그대로).
    await assert_rejected_and_unchanged(
        cw, auth_db, "y", {"body": "x", "is_private": True}, "last_visible_answer"
    )
    # body만이면 ⑤b가 ⑦보다 먼저다.
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "x"})
    # 나만 보는 답의 저장은 ⑦과 상관없다.
    item = answer_ok(cw.patch("x", {"body": "저장", "is_private": True}))
    assert item["is_private"] is True


# ================================================================ 다시 열기


async def test_after_reopening_editing_and_republishing_are_200_from_the_next_request(
    cw: CW, auth_db: Any
) -> None:
    cw.go(-timedelta(days=1))
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "닫힘에 고침"})
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"is_private": False})
    cw.reopen()
    item = answer_ok(cw.patch("y", {"body": "다시 연 뒤 고침"}))
    assert (item["body"], item["is_private"]) == ("다시 연 뒤 고침", False)
    item = answer_ok(cw.patch("x", {"is_private": False}))
    assert (item["body"], item["is_private"]) == (cw.bodies["x"], False)


async def test_closing_again_after_reopening_rejects_editing_again(cw: CW, auth_db: Any) -> None:
    cw.go(-timedelta(days=1))
    cw.reopen()
    answer_ok(cw.patch("y", {"body": "열린 동안 고침"}))
    cw.close()
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "또 고침"})
    assert await row_of(auth_db, cw.ids["y"]) == ("열린 동안 고침", False)


def test_reopening_1us_before_reveal_then_editing_at_reveal_is_200(cw: CW) -> None:
    cw.go(-US)
    cw.reopen()
    cw.api.clock.set(cw.w.reveal_at)  # 1µs 뒤라 세션은 그대로 쓴다
    item = answer_ok(cw.patch("y", {"body": "공개 시각에 고침"}))
    assert item["body"] == "공개 시각에 고침"


# ================================================================ 겹치는 경우와 앞 단계


async def test_season_deleted_comes_before_saving_a_private_answer_in_a_closed_season(
    cw: CW, auth_db: Any
) -> None:
    await set_deleted_at(auth_db, cw.sid, cw.api.clock())
    for payload in ({"body": "저장"}, {"body": "저장", "is_private": True}, {"is_private": True}):
        await assert_rejected_and_unchanged(cw, auth_db, "x", payload, "season_deleted")


@pytest.mark.parametrize(
    ("payload", "status", "code"),
    [
        pytest.param({"body": ""}, 400, "invalid_answer_body", id="empty-body"),
        pytest.param({"body": "   "}, 400, "invalid_answer_body", id="blank-body"),
        pytest.param({"body": "가" * 2001}, 400, "invalid_answer_body", id="body-2001"),
        pytest.param({"body": None}, 400, "invalid_answer_body", id="body-null"),
        pytest.param({}, 400, "invalid_body", id="no-keys"),
        pytest.param({"body": "저장", "is_private": 1}, 400, "invalid_body", id="is-private-1"),
    ],
)
async def test_checks_before_season_closed_still_come_first_for_a_private_answer(
    cw: CW, auth_db: Any, payload: dict[str, Any], status: int, code: str
) -> None:
    before = await answer_rows_of_season(auth_db, cw.sid)
    assert_error(cw.patch("x", payload), status, code)
    assert await answer_rows_of_season(auth_db, cw.sid) == before


async def test_another_accounts_private_answer_is_404_in_a_closed_season(
    cw: CW, auth_db: Any
) -> None:
    before = await answer_rows_of_season(auth_db, cw.sid)
    r = cw.api.patch_answer(cw.b.token, cw.ids["x"], {"body": "남의 답 저장"})
    assert_error(r, 404, "not_found")
    assert await answer_rows_of_season(auth_db, cw.sid) == before


# ================================================================ 혼자 시즌


@pytest.mark.parametrize("delta", WHEN)
async def test_saving_a_private_answer_in_a_closed_solo_season_is_200(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    w = make_mw(aapi, visibility="private")
    m = Manage(aapi)
    priv = aapi.answer(w.owner, w.code, w.q(0), "혼자 나만 보는 답")["id"]
    shown = aapi.answer(w.owner, w.code, w.q(1), "혼자 남긴 답")["id"]
    await force_private(auth_db, priv)  # 링크 때 나만 보기로 둔 답(혼자 시즌 API로는 못 만든다)
    detail_ok(m.close(w.owner.token, w.id))
    aapi.clock.set(w.reveal_at + delta)
    aapi.relogin(w.owner)
    item = answer_ok(aapi.patch_answer(w.owner.token, priv, {"body": "혼자 저장"}))
    assert (item["body"], item["is_private"]) == ("혼자 저장", True)
    r = aapi.patch_answer(w.owner.token, priv, {"body": "혼자 저장 둘", "is_private": True})
    assert answer_ok(r)["body"] == "혼자 저장 둘"
    # ⑤b가 ⑥보다 먼저다.
    before = await answer_rows_of_season(auth_db, w.id)
    r = aapi.patch_answer(w.owner.token, priv, {"is_private": False})
    assert_error(r, 409, SEASON_CLOSED)
    assert_error(aapi.patch_answer(w.owner.token, shown, {"body": "x"}), 409, SEASON_CLOSED)
    # is_private: true가 있으면 ⑤b를 지나 ⑥에서 걸린다(body가 있어도).
    r = aapi.patch_answer(w.owner.token, shown, {"body": "x", "is_private": True})
    assert_error(r, 409, "solo_season")
    assert_error(aapi.patch_answer(w.owner.token, shown, {"is_private": True}), 409, "solo_season")
    assert await answer_rows_of_season(auth_db, w.id) == before
