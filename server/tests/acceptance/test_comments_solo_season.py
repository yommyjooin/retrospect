"""계약: `docs/architecture/contracts/comments.md`(#481) 12-17 대표 Q7-481c B.

원문: "혼자 시즌에도 자기 답에 자기가 답 달 수 있음. 만약 공유하는 시즌으로 돌렸다면, 다른사람들도
달 수 있음".

- `POST` 5단계(`409 solo_season`)는 없다. 이 코드는 어느 응답에도 나오지 않는다.
- 혼자 시즌의 주인은 자기 답에 한마디를 쓴다: `201`, `is_mine: true`, `is_hidden: false`.
  주인의 `GET`은 그 한마디를 최신순(`created_at`·`id` 내림차순)으로 받는다.
- 다른 단계는 그대로: 공개 전 `409 not_revealed`(정확히 `reveal_at`부터 쓴다)가 본문 검사보다
  먼저, 보관·지운 질문의 답은 `404`. 자기 나만 보는 답에도 쓴다.
- 자기 한마디는 지운다(`204`). 답 주인이 자기 답에 쓴 한마디의 `PATCH`는 `404`.
- 개수 상한은 없고 요청 수 제한(창 60초에 10개, `429`)은 같다(Q7-481b A).
- 혼자 시즌은 공개 전에만 링크 시즌으로 바꿀 수 있다(seasons 계약 `PUT /seasons/{id}/visibility`).
  바꾼 시즌은 링크 시즌이라 모든 함께한 사람이 쓴다.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import Person, assert_error
from tests.acceptance.support_comments import (
    MAX_BODY,
    ONE_US,
    RATE,
    WINDOW,
    CommentApi,
    as_comment_api,
    assert_too_many,
    comment_count,
    comment_rows,
    set_column,
)
from tests.acceptance.support_web import WebApi


@dataclass
class Solo:
    """혼자 시즌 하나. 주인 `owner`(닉네임 있음)가 q1·q2에 답(`mine`, `mine2`). q3은 답 없음.

    공개일 `reveal`(만든 뒤 2일). 시계는 만든 뒤 그대로(공개 전)다.
    """

    owner: Person
    season: dict[str, Any]
    reveal: datetime
    q1: str
    q2: str
    q3: str
    mine: str
    mine2: str

    @property
    def season_id(self) -> str:
        return str(self.season["id"])

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])


def build_solo(capi: CommentApi) -> Solo:
    tag = secrets.token_hex(3)
    owner = capi.person(f"혼{tag}")
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(
        owner, ["혼자 하나", "혼자 둘", "혼자 셋"], reveal_at=reveal, visibility="private"
    )
    assert season["visibility"] == "private", season
    q1, q2, q3 = (str(q["id"]) for q in season["questions"])
    mine = capi.answer(owner, str(season["invite_code"]), q1, f"혼자 답 {tag}")["id"]
    mine2 = capi.answer(owner, str(season["invite_code"]), q2, f"혼자 둘 {tag}")["id"]
    return Solo(owner, season, reveal, q1, q2, q3, str(mine), str(mine2))


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def s(capi: CommentApi) -> Solo:
    return build_solo(capi)


# ================================================================ 쓰기와 읽기


async def test_the_solo_season_owner_writes_on_their_own_answer_and_gets_201(
    capi: CommentApi, s: Solo, auth_db: Any
) -> None:
    capi.clock.set(s.reveal + timedelta(hours=1))
    r = capi.post_comment(s.owner.token, s.mine, {"body": "  혼자 남기는 한마디  "})
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["is_mine"] is True
    assert item["is_hidden"] is False
    assert item["body"] == "혼자 남기는 한마디"
    assert item["answer_id"] == s.mine
    assert item["author_nickname"] == s.owner.nickname
    assert instant(item["created_at"]) == capi.clock()
    rows = await comment_rows(auth_db, s.mine)
    assert len(rows) == 1
    assert str(rows[0]["user_id"]) == s.owner.user_id
    assert rows[0]["is_hidden"] is False
    assert rows[0]["body"] == "혼자 남기는 한마디"


def test_the_solo_season_owner_gets_their_comments_newest_first(capi: CommentApi, s: Solo) -> None:
    capi.clock.set(s.reveal)
    first = capi.write(s.owner, s.mine, "첫째")
    capi.clock.advance(timedelta(seconds=1))
    second = capi.write(s.owner, s.mine, "둘째")
    same_a = capi.write(s.owner, s.mine, "같은 시각 하나")
    same_b = capi.write(s.owner, s.mine, "같은 시각 둘")
    capi.clock.advance(timedelta(hours=1))
    last = capi.write(s.owner, s.mine, "마지막")
    other = capi.write(s.owner, s.mine2, "다른 답")
    got = capi.comments_ok(s.owner, s.mine)
    tied = sorted([second, same_a, same_b], key=lambda m: m["id"], reverse=True)
    assert [i["id"] for i in got] == [last["id"], *[m["id"] for m in tied], first["id"]]
    assert all(i["is_mine"] is True and i["is_hidden"] is False for i in got)
    assert all(i["answer_id"] == s.mine for i in got)
    assert [i["id"] for i in capi.comments_ok(s.owner, s.mine2)] == [other["id"]]


def test_solo_season_error_code_never_appears(capi: CommentApi, s: Solo) -> None:
    responses = []
    for at in (s.reveal - ONE_US, s.reveal, s.reveal + timedelta(days=30)):
        capi.clock.set(at)
        responses += [
            capi.post_comment(s.owner.token, s.mine, {"body": "x"}),
            capi.post_comment_raw(s.owner.token, s.mine, b"{"),
            capi.post_comment(s.owner.token, s.mine, {"body": ""}),
            capi.get_comments(s.owner.token, s.mine),
        ]
    for r in responses:
        assert "solo_season" not in r.text, r.text
    assert any(r.status_code == 201 for r in responses)


async def test_the_solo_season_owner_can_comment_on_their_own_private_answer(
    capi: CommentApi, auth_db: Any
) -> None:
    """혼자 시즌에서는 나만 보기로 바꿀 수 없다(answers 계약 `409 solo_season`). 링크 시즌일 때
    나만 보기로 둔 답이 혼자 시즌으로 바꾼 뒤에도 그대로 나만 보는 답인 경우다."""
    tag = secrets.token_hex(3)
    owner = capi.person(f"혼{tag}")
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(owner, ["하나", "둘"], reveal_at=reveal)
    code = str(season["invite_code"])
    q1, q2 = (str(q["id"]) for q in season["questions"])
    capi.answer(owner, code, q1, "보이는 답")
    private = str(capi.answer(owner, code, q2, "나만 볼 답")["id"])
    capi.set_private(owner, private, True)
    r = capi.put_visibility(owner.token, str(season["id"]), {"visibility": "private"})
    assert r.status_code == 200, r.text
    s = Solo(owner, season, reveal, q1, q2, q2, private, private)
    capi.clock.set(s.reveal)
    item = capi.write(s.owner, s.mine2, "나만 보는 답에")
    assert item["is_hidden"] is False
    assert [i["id"] for i in capi.comments_ok(s.owner, s.mine2)] == [item["id"]]
    assert_error(capi.post_comment_raw(s.owner.token, s.mine2, b"{"), 400, "invalid_body")
    assert len(await comment_rows(auth_db, s.mine2)) == 1


async def test_a_bad_body_on_the_solo_owners_own_answer_is_400_and_nothing_is_saved(
    capi: CommentApi, s: Solo, auth_db: Any
) -> None:
    capi.clock.set(s.reveal)
    assert_error(capi.post_comment_raw(s.owner.token, s.mine, b"[]"), 400, "invalid_body")
    assert_error(
        capi.post_comment(s.owner.token, s.mine, {"body": " "}), 400, "invalid_comment_body"
    )
    assert_error(
        capi.post_comment(s.owner.token, s.mine, {"body": "가" * (MAX_BODY + 1)}),
        400,
        "invalid_comment_body",
    )
    assert await comment_count(auth_db) == 0
    capi.write(s.owner, s.mine, "가" * MAX_BODY)


# ================================================================ 공개 경계와 404


async def test_before_reveal_the_solo_owner_gets_409_not_revealed_even_with_a_bad_body(
    capi: CommentApi, s: Solo, auth_db: Any
) -> None:
    capi.clock.set(s.reveal - ONE_US)
    assert_error(capi.post_comment(s.owner.token, s.mine, {"body": "일찍"}), 409, "not_revealed")
    assert_error(capi.post_comment_raw(s.owner.token, s.mine, b"{"), 409, "not_revealed")
    assert_error(capi.get_comments(s.owner.token, s.mine), 409, "not_revealed")
    assert await comment_count(auth_db) == 0
    capi.clock.set(s.reveal)
    capi.write(s.owner, s.mine, "정각")


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_the_solo_owners_answer_on_an_archived_or_deleted_question_is_404(
    capi: CommentApi, s: Solo, auth_db: Any, state: str
) -> None:
    capi.clock.set(s.reveal)
    await set_column(auth_db, "questions", "state", s.q1, state)
    assert_error(capi.post_comment(s.owner.token, s.mine, {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment_raw(s.owner.token, s.mine, b"{"), 404, "not_found")
    assert await comment_count(auth_db) == 0
    capi.write(s.owner, s.mine2, "보이는 질문의 답은 된다")


async def test_a_deleted_solo_season_is_404(capi: CommentApi, s: Solo, auth_db: Any) -> None:
    capi.clock.set(s.reveal)
    await set_column(auth_db, "seasons", "deleted_at", s.season_id, s.reveal)
    assert_error(capi.post_comment(s.owner.token, s.mine, {"body": "x"}), 404, "not_found")
    assert await comment_count(auth_db) == 0


def test_another_account_cannot_comment_in_a_solo_season(capi: CommentApi, s: Solo) -> None:
    capi.clock.set(s.reveal)
    other = capi.person(f"남{secrets.token_hex(3)}")
    assert_error(capi.post_comment(other.token, s.mine, {"body": "x"}), 403, "not_participant")
    assert_error(capi.get_comments(other.token, s.mine), 403, "not_participant")


# ================================================================ 지우기·숨기기


async def test_the_solo_owner_deletes_their_own_comment(
    capi: CommentApi, s: Solo, auth_db: Any
) -> None:
    capi.clock.set(s.reveal)
    keep = capi.write(s.owner, s.mine, "남길 것")
    gone = capi.write(s.owner, s.mine, "지울 것")
    r = capi.delete_comment(s.owner.token, gone["id"])
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert [i["id"] for i in capi.comments_ok(s.owner, s.mine)] == [keep["id"]]
    assert [str(x["id"]) for x in await comment_rows(auth_db, s.mine)] == [keep["id"]]
    assert_error(capi.delete_comment(s.owner.token, gone["id"]), 404, "not_found")


@pytest.mark.parametrize("value", [True, False], ids=["hide", "unhide"])
async def test_patch_on_the_solo_owners_own_comment_is_404_and_changes_nothing(
    capi: CommentApi, s: Solo, auth_db: Any, value: bool
) -> None:
    capi.clock.set(s.reveal)
    made = capi.write(s.owner, s.mine, "숨길 수 없음")
    assert_error(
        capi.patch_comment(s.owner.token, made["id"], {"is_hidden": value}), 404, "not_found"
    )
    rows = await comment_rows(auth_db, s.mine)
    assert [(str(x["id"]), x["is_hidden"]) for x in rows] == [(made["id"], False)]
    assert capi.comments_ok(s.owner, s.mine)[0]["is_hidden"] is False


# ================================================================ 개수 상한 없음, 요청 수 제한


async def test_the_solo_owner_gets_429_on_the_11th_comment_in_a_window(
    capi: CommentApi, s: Solo, auth_db: Any
) -> None:
    capi.clock.set(s.reveal)
    for i in range(RATE):
        capi.write(s.owner, s.mine if i % 2 else s.mine2, f"{i}")
    assert_too_many(capi.post_comment(s.owner.token, s.mine, {"body": "11번째"}), 60)
    assert await comment_count(auth_db) == RATE


async def test_the_solo_owner_can_write_21_or_more_on_one_answer_across_windows(
    capi: CommentApi, s: Solo, auth_db: Any
) -> None:
    capi.clock.set(s.reveal)
    for _ in range(2):
        for i in range(RATE):
            capi.write(s.owner, s.mine, f"{i}")
        capi.clock.advance(WINDOW)
    capi.write(s.owner, s.mine, "21번째")
    assert len(await comment_rows(auth_db, s.mine)) == 2 * RATE + 1
    assert len(capi.comments_ok(s.owner, s.mine)) == 2 * RATE + 1


# ================================================================ 링크 시즌으로 바꾼 시즌


def _switch_to_link(capi: CommentApi, s: Solo) -> None:
    r = capi.put_visibility(s.owner.token, s.season_id, {"visibility": "link"})
    assert r.status_code == 200, r.text
    assert r.json()["season"]["visibility"] == "link"


def test_a_solo_season_switched_to_link_before_reveal_lets_everyone_comment(
    capi: CommentApi, s: Solo
) -> None:
    _switch_to_link(capi, s)
    friend = capi.person(f"벗{secrets.token_hex(3)}")
    theirs = capi.answer(friend, s.code, s.q1, "함께한 답")["id"]
    capi.clock.set(s.reveal)
    on_owner = capi.write(friend, s.mine, "주인 답에")
    assert on_owner["is_hidden"] is None
    capi.clock.advance(timedelta(seconds=1))
    own = capi.write(s.owner, s.mine, "내 답에")
    on_friend = capi.write(s.owner, theirs, "벗 답에")
    assert on_friend["is_hidden"] is None
    owner_view = capi.comments_ok(s.owner, s.mine)
    assert [(i["id"], i["is_hidden"]) for i in owner_view] == [
        (own["id"], False),
        (on_owner["id"], False),
    ]
    friend_view = capi.comments_ok(friend, s.mine)
    assert [i["id"] for i in friend_view] == [own["id"], on_owner["id"]]
    assert all(i["is_hidden"] is None for i in friend_view)
    capi.hide(s.owner, on_owner["id"], True)


def test_a_switched_season_follows_the_reveal_date_like_any_link_season(
    capi: CommentApi, s: Solo
) -> None:
    _switch_to_link(capi, s)
    friend = capi.person(f"벗{secrets.token_hex(3)}")
    capi.answer(friend, s.code, s.q3, "함께한 답")
    capi.clock.set(s.reveal - ONE_US)
    for p in (friend, s.owner):
        assert_error(capi.post_comment(p.token, s.mine, {"body": "일찍"}), 409, "not_revealed")
    capi.clock.set(s.reveal)
    capi.write(friend, s.mine, "정각")


def test_visibility_cannot_change_after_reveal_so_a_revealed_solo_season_stays_owner_only(
    capi: CommentApi, s: Solo
) -> None:
    capi.clock.set(s.reveal)
    r = capi.put_visibility(s.owner.token, s.season_id, {"visibility": "link"})
    assert_error(r, 409, "season_revealed")
    capi.write(s.owner, s.mine, "공개 뒤에도 혼자")
    other = capi.person(f"남{secrets.token_hex(3)}")
    assert_error(capi.post_comment(other.token, s.mine, {"body": "x"}), 403, "not_participant")
