"""계약: `docs/architecture/contracts/answers.md` "닫힌 시즌·보관한 질문 (#280)"의
`PATCH` ⑤b(#426, Q-426a 12-15 대표), "`PATCH` 검사 순서 표", "경계와 오류"의
"(#426) 닫힌 시즌에서 본문 고치기 없음".
`contracts/diary.md` "본문 고치기·다시 남기기 없음(#322, #353, #426)",
`contracts/seasons.md` "닫힌 시즌에서 막히는 것"의 answers 계약 줄.

- 닫힌 시즌에서 `409 season_closed`인 요청: (1) `is_private: false`(다시 남기기) (2) `body` 키가
  있음. 그 답의 지금 `is_private`, 요청의 `is_private` 값과 상관없다(고쳐 남기기, 나만 보는 답의
  저장, 고친 글과 함께 나만 보기 모두). 앞 판(#353, Q-322c)은 저장과
  `{"body", "is_private": true}`를 받았다. #426이 뒤집었다.
- 닫힌 시즌에서 받는 것: 어느 답에든 `{"is_private": true}`만. 보이는 답의 나만 보기는
  ⑦(`last_visible_answer`)에 걸릴 수 있다. ⑤b가 ⑥⑦보다 먼저다.
- 다시 열면 그다음 요청부터 `body`가 다시 된다. 공개 전·공개 후 같다.
- 거절된 요청은 아무것도 바꾸지 않는다(`body`, `is_private` 모두 그대로).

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
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import AUTH_T0, FakeClock
from tests.acceptance.support_answers import (
    ONE_US,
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
from tests.acceptance.test_answers_patch_order_property import fetch_answers, run_many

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

# 닫힌 시즌에서 `body` 키가 있는 요청. 지금 `is_private`와 상관없이 모두 `409 season_closed`.
BODY_PAYLOADS = [
    pytest.param({"body": "고친 글"}, id="body"),
    pytest.param({"body": "고친 글", "is_private": True}, id="body-and-is-private-true"),
    pytest.param({"body": "고친 글", "is_private": False}, id="body-and-is-private-false"),
]

# 닫힌 시즌에서 `409 season_closed`인 모든 요청 모양.
REJECTED_PAYLOADS = [
    *BODY_PAYLOADS,
    pytest.param({"is_private": False}, id="is-private-false"),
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
    aapi.set_private(a, cw.ids["x"], True)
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


# ================================================================ 나만 보는 답의 저장: 409


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("payload", BODY_PAYLOADS)
async def test_any_body_on_a_private_answer_in_a_closed_season_is_409_season_closed(
    cw: CW, auth_db: Any, delta: timedelta, payload: dict[str, Any]
) -> None:
    # Q-426a: 나만 보는 답의 저장(`{"body"}`)과 `{"body", "is_private": true}`도 거절한다.
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "x", payload)
    assert await row_of(auth_db, cw.ids["x"]) == (cw.bodies["x"], True)


@pytest.mark.parametrize("delta", WHEN)
async def test_saving_the_same_body_to_a_private_answer_in_a_closed_season_is_still_409(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": cw.bodies["x"]})
    await assert_rejected_and_unchanged(
        cw, auth_db, "x", {"body": cw.bodies["x"], "is_private": True}
    )


async def test_saving_a_private_answer_at_max_length_in_a_closed_season_is_409(
    cw: CW, auth_db: Any
) -> None:
    # 2000자는 ④를 지나 ⑤b에서 걸린다.
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": "가" * 2000})


async def test_saving_a_private_answer_twice_in_a_closed_season_is_409_both_times(
    cw: CW, auth_db: Any
) -> None:
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": "첫 저장"})
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": "두 번째 저장"})
    assert await row_of(auth_db, cw.ids["x"]) == (cw.bodies["x"], True)


@pytest.mark.parametrize("delta", WHEN)
def test_the_diary_is_unchanged_after_a_rejected_save_in_a_closed_season(
    cw: CW, delta: timedelta
) -> None:
    cw.go(delta)
    before = bundle_of(cw.api, cw.a, cw.sid)
    assert before["is_closed"] is True
    for payload in ({"body": "다이어리 저장"}, {"body": "다이어리 저장", "is_private": True}):
        assert_error(cw.patch("x", payload), 409, SEASON_CLOSED)
    after = bundle_of(cw.api, cw.a, cw.sid)
    assert after == before
    item = answer_of(after, cw.ids["x"])
    assert (item["body"], item["is_private"]) == (cw.bodies["x"], True)


# ================================================================ 다시 남기기: 409 season_closed


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"is_private": False}, id="republish"),
        pytest.param({"body": "다시 남길 글", "is_private": False}, id="republish-with-body"),
    ],
)
async def test_republishing_a_private_answer_in_a_closed_season_is_409_season_closed(
    cw: CW, auth_db: Any, delta: timedelta, payload: dict[str, Any]
) -> None:
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "x", payload)
    assert await row_of(auth_db, cw.ids["x"]) == (cw.bodies["x"], True)


# ================================================================ 남긴 답 고치기: 409 season_closed


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize("payload", REJECTED_PAYLOADS)
async def test_editing_a_shown_answer_in_a_closed_season_is_409_season_closed(
    cw: CW, auth_db: Any, delta: timedelta, payload: dict[str, Any]
) -> None:
    # Y는 ⑦에 걸리지 않는다(Z가 있다). 그래도 `body`가 있으면 ⑤b에서 걸린다.
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "y", payload)
    assert await row_of(auth_db, cw.ids["y"]) == (cw.bodies["y"], False)


@pytest.mark.parametrize("delta", WHEN)
async def test_sending_the_same_body_to_a_shown_answer_in_a_closed_season_is_still_409(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": cw.bodies["y"]})


@pytest.mark.parametrize("delta", AFTER_REVEAL)
def test_a_rejected_edit_in_a_closed_season_shows_others_the_old_body(
    cw: CW, delta: timedelta
) -> None:
    cw.go(delta)
    new = f"남이 읽으면 안 되는 고친 글-{tag()}"
    for payload in ({"body": new}, {"body": new, "is_private": True}):
        assert_error(cw.patch("y", payload), 409, SEASON_CLOSED)
    for p in (cw.b, cw.w.owner):
        r = cw.api.answers_page(p.token, cw.w.code)
        assert r.status_code == 200, r.text
        assert new not in r.text
        assert cw.bodies["y"] in r.text
        assert cw.ids["x"] not in r.text


# ================================================================ 나만 보기: 200


@pytest.mark.parametrize("delta", WHEN)
async def test_hiding_a_shown_answer_with_is_private_true_only_in_a_closed_season_is_200(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    item = answer_ok(cw.patch("y", {"is_private": True}))
    assert (item["body"], item["is_private"]) == (cw.bodies["y"], True)
    assert await row_of(auth_db, cw.ids["y"]) == (cw.bodies["y"], True)
    # 다른 답은 그대로다.
    assert await row_of(auth_db, cw.ids["z"]) == (cw.bodies["z"], False)
    # 나만 보는 답이 된 Y도 그다음 요청부터 본문을 고칠 수 없다.
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "나만 보기 뒤 저장"})
    assert await row_of(auth_db, cw.ids["y"]) == (cw.bodies["y"], True)


@pytest.mark.parametrize("delta", WHEN)
async def test_is_private_true_on_an_already_private_answer_in_a_closed_season_is_200(
    cw: CW, auth_db: Any, delta: timedelta
) -> None:
    cw.go(delta)
    before = await answer_rows_of_season(auth_db, cw.sid)
    item = answer_ok(cw.patch("x", {"is_private": True}))
    assert (item["body"], item["is_private"]) == (cw.bodies["x"], True)
    assert await answer_rows_of_season(auth_db, cw.sid) == before


@pytest.mark.parametrize("delta", WHEN)
async def test_in_a_closed_season_season_closed_comes_before_last_visible_answer(
    aapi: AnswerApi, auth_db: Any, delta: timedelta
) -> None:
    cw = build(aapi, close=False)
    aapi.set_private(cw.a, cw.ids["z"], True)  # A의 보이는 답은 Y 하나(마지막 보이는 답)
    cw.close()
    cw.go(delta)
    # `{"is_private": true}`만이면 ⑤b를 지나 ⑦에서 걸린다(12-15 #420: 공개 전에도).
    await assert_rejected_and_unchanged(
        cw, auth_db, "y", {"is_private": True}, "last_visible_answer"
    )
    # `body`가 있으면 ⑤b가 ⑦보다 먼저다.
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "x", "is_private": True})
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "x"})
    # 나만 보는 답의 저장도 ⑤b에서 걸린다.
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": "저장", "is_private": True})
    assert await row_of(auth_db, cw.ids["y"]) == (cw.bodies["y"], False)


# ================================================================ 열린 시즌·다시 열기


@pytest.mark.parametrize("delta", WHEN)
@pytest.mark.parametrize(
    ("name", "payload", "private_after"),
    [
        pytest.param("x", {"body": "열린 시즌 글"}, True, id="private-body"),
        pytest.param("x", {"body": "열린 시즌 글", "is_private": True}, True, id="priv-body-true"),
        pytest.param("y", {"body": "열린 시즌 글"}, False, id="shown-body"),
        pytest.param("y", {"body": "열린 시즌 글", "is_private": True}, True, id="shown-body-true"),
    ],
)
async def test_in_an_open_season_the_same_body_requests_are_200(
    aapi: AnswerApi,
    auth_db: Any,
    delta: timedelta,
    name: str,
    payload: dict[str, Any],
    private_after: bool,
) -> None:
    cw = build(aapi, close=False)
    cw.go(delta)
    item = answer_ok(cw.patch(name, payload))
    assert (item["body"], item["is_private"]) == ("열린 시즌 글", private_after)
    assert await row_of(auth_db, cw.ids[name]) == ("열린 시즌 글", private_after)


async def test_after_reopening_body_edits_on_both_answers_are_200_from_the_next_request(
    cw: CW, auth_db: Any
) -> None:
    cw.go(-timedelta(days=1))
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": "닫힘에 저장"})
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "닫힘에 고침"})
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"is_private": False})
    cw.reopen()
    item = answer_ok(cw.patch("x", {"body": "다시 연 뒤 저장"}))
    assert (item["body"], item["is_private"]) == ("다시 연 뒤 저장", True)
    item = answer_ok(cw.patch("x", {"body": "다시 연 뒤 함께", "is_private": True}))
    assert (item["body"], item["is_private"]) == ("다시 연 뒤 함께", True)
    item = answer_ok(cw.patch("y", {"body": "다시 연 뒤 고침"}))
    assert (item["body"], item["is_private"]) == ("다시 연 뒤 고침", False)
    item = answer_ok(cw.patch("x", {"is_private": False}))
    assert (item["body"], item["is_private"]) == ("다시 연 뒤 함께", False)
    assert await row_of(auth_db, cw.ids["y"]) == ("다시 연 뒤 고침", False)


async def test_closing_again_after_reopening_rejects_body_edits_again(cw: CW, auth_db: Any) -> None:
    cw.go(-timedelta(days=1))
    cw.reopen()
    answer_ok(cw.patch("x", {"body": "열린 동안 저장"}))
    answer_ok(cw.patch("y", {"body": "열린 동안 고침"}))
    cw.close()
    await assert_rejected_and_unchanged(cw, auth_db, "x", {"body": "또 저장"})
    await assert_rejected_and_unchanged(cw, auth_db, "y", {"body": "또 고침"})
    assert await row_of(auth_db, cw.ids["x"]) == ("열린 동안 저장", True)
    assert await row_of(auth_db, cw.ids["y"]) == ("열린 동안 고침", False)


def test_reopening_1us_before_reveal_then_saving_at_reveal_is_200(cw: CW) -> None:
    cw.go(-US)
    cw.reopen()
    cw.api.clock.set(cw.w.reveal_at)  # 1µs 뒤라 세션은 그대로 쓴다
    item = answer_ok(cw.patch("x", {"body": "공개 시각에 저장"}))
    assert (item["body"], item["is_private"]) == ("공개 시각에 저장", True)
    item = answer_ok(cw.patch("y", {"body": "공개 시각에 고침"}))
    assert (item["body"], item["is_private"]) == ("공개 시각에 고침", False)


# ================================================================ 겹치는 경우와 앞 단계


async def test_season_deleted_comes_before_season_closed_for_a_private_answer(
    cw: CW, auth_db: Any
) -> None:
    await set_deleted_at(auth_db, cw.sid, cw.api.clock())
    for payload in (
        {"body": "저장"},
        {"body": "저장", "is_private": True},
        {"is_private": True},
        {"is_private": False},
    ):
        await assert_rejected_and_unchanged(cw, auth_db, "x", payload, "season_deleted")


@pytest.mark.parametrize(
    ("payload", "status", "code"),
    [
        pytest.param({"body": ""}, 400, "invalid_answer_body", id="empty-body"),
        pytest.param({"body": "   "}, 400, "invalid_answer_body", id="blank-body"),
        pytest.param({"body": "가" * 2001}, 400, "invalid_answer_body", id="body-2001"),
        pytest.param(
            {"body": "가" * 2001, "is_private": True},
            400,
            "invalid_answer_body",
            id="body-2001-and-true",
        ),
        pytest.param(
            {"body": "", "is_private": False}, 400, "invalid_answer_body", id="empty-and-false"
        ),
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
async def test_in_a_closed_solo_season_body_edits_are_409_season_closed_before_solo_season(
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
    before = await answer_rows_of_season(auth_db, w.id)
    # ⑤b가 ⑥보다 먼저다.
    for answer_id, payload in (
        (priv, {"body": "혼자 저장"}),
        (priv, {"body": "혼자 저장", "is_private": True}),
        (priv, {"is_private": False}),
        (priv, {"body": "혼자 저장", "is_private": False}),
        (shown, {"body": "x"}),
        (shown, {"body": "x", "is_private": True}),
        (shown, {"is_private": False}),
    ):
        r = aapi.patch_answer(w.owner.token, answer_id, payload)
        assert_error(r, 409, SEASON_CLOSED)
    # `{"is_private": true}`만이면 ⑤b를 지나 ⑥에서 걸린다(지금 값과 다를 때).
    assert_error(aapi.patch_answer(w.owner.token, shown, {"is_private": True}), 409, "solo_season")
    assert await answer_rows_of_season(auth_db, w.id) == before
    # 지금 값과 같으면 ⑥도 지나 200이다(바뀌는 것 없음).
    item = answer_ok(aapi.patch_answer(w.owner.token, priv, {"is_private": True}))
    assert (item["body"], item["is_private"]) == ("혼자 나만 보는 답", True)
    assert await answer_rows_of_season(auth_db, w.id) == before


# ================================================================ 성질

# (body 키가 있는지, is_private 값. None이면 키 없음)
PROP_SHAPES: list[tuple[bool, bool | None]] = [
    (True, None),
    (True, True),
    (True, False),
    (False, True),
    (False, False),
]

PROP_ALPHABET = "가나다라마바사아자차카타파하abcxyzABC0123456789"


def test_in_a_closed_season_only_is_private_true_alone_can_pass_season_closed(
    aapi: AnswerApi, clock: FakeClock, database_url: str
) -> None:
    """요청 키 조합, 그 답의 지금 `is_private`, 닫힘, 시각의 모든 조합에서 항상 참인 것.

    - 닫힌 시즌이고 `body` 키가 있거나 `is_private: false`이면 `409 season_closed`이고 두 답 행이
      그대로다.
    - 닫힌 시즌에서 `{"is_private": true}`만이면 `season_closed`가 아니다(`200` 또는 ⑦).
    - 열린 시즌이면 `season_closed`가 아니다. `200`이면 행이 요청대로 바뀐다.
    """
    w = make_mw(aapi, ["질문 가", "질문 나"])
    a = aapi.person(f"에이{tag()}")
    k = aapi.answer(a, w.code, w.q(0), "원래 다른 답")["id"]
    t = aapi.answer(a, w.code, w.q(1), "원래 대상 답")["id"]
    sid = uuid.UUID(w.id)
    reveal = w.reveal_at
    whens = [AUTH_T0 + timedelta(hours=1), reveal - ONE_US, reveal, reveal + timedelta(days=3)]

    @given(
        shape=st.sampled_from(PROP_SHAPES),
        body=st.text(alphabet=PROP_ALPHABET, min_size=1, max_size=40),
        current_private=st.booleans(),
        other_shown=st.booleans(),
        closed=st.booleans(),
        when=st.sampled_from(whens),
    )
    @settings(
        max_examples=120,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        shape: tuple[bool, bool | None],
        body: str,
        current_private: bool,
        other_shown: bool,
        closed: bool,
        when: Any,
    ) -> None:
        orig_t = ("원래 대상 답", current_private)
        orig_k = ("원래 다른 답", not other_shown)
        run_many(
            database_url,
            [
                (
                    "UPDATE answers SET body = :b, is_private = :p WHERE id = :id",
                    {"b": orig_t[0], "p": orig_t[1], "id": uuid.UUID(t)},
                ),
                (
                    "UPDATE answers SET body = :b, is_private = :p WHERE id = :id",
                    {"b": orig_k[0], "p": orig_k[1], "id": uuid.UUID(k)},
                ),
                (
                    "UPDATE seasons SET closed_at = :c WHERE id = :id",
                    {"c": AUTH_T0 if closed else None, "id": sid},
                ),
            ],
        )
        clock.set(when)
        has_body, req = shape
        payload: dict[str, Any] = {}
        if has_body:
            payload["body"] = body
        if req is not None:
            payload["is_private"] = req
        r = aapi.patch_answer(a.token, t, payload)
        rows = fetch_answers(database_url, [t, k])
        assert rows[k] == orig_k
        if closed and (has_body or req is False):
            assert r.status_code == 409, (payload, r.status_code, r.text)
            assert r.json() == {"error": SEASON_CLOSED}, (payload, r.text)
            assert rows[t] == orig_t
            return
        if req is True and not current_private and not other_shown:
            # 남는 거절은 ⑦뿐이다: 다른 보이는 답이 없는 보이는 답의 나만 보기(닫힘과 상관없다).
            assert r.status_code == 409, (payload, closed, r.status_code, r.text)
            assert r.json() == {"error": "last_visible_answer"}, (payload, closed, r.text)
            assert rows[t] == orig_t
            return
        item = assert_answer_item(r.json()["answer"])
        want = (body if has_body else orig_t[0], current_private if req is None else req)
        assert (item["body"], item["is_private"]) == want
        assert rows[t] == want

    check()
