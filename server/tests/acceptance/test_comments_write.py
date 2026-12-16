"""계약: `docs/architecture/contracts/comments.md`(#481) `POST /answers/{answer_id}/comments`,
"경계와 오류"의 글 길이·공개 경계·상한.

- 검사 순서(앞에서 걸리면 뒤는 보지 않고 아무것도 저장하지 않는다): 인증 → `404 not_found` →
  `403 not_participant` → `409 not_revealed` → `409 solo_season` →
  `404 not_found`(남의 나만 보는 답, 보관·지운 질문. 자기 답도 같다) → `409 nickname_required` →
  `400 invalid_body` → `400 invalid_comment_body` → `409 comment_limit`.
- 막지 않는 것: 닫힌 시즌, 지난 시즌, 마지막 보이는 답, 주인 없는 시즌, 공개 뒤 질문의 답.
- 12-17 대표: `409 own_answer`는 없다. 자기 답(자기 나만 보는 답 포함, 보이는 질문)에도 쓴다.
- 성공 `201`: `CommentItem`(`is_mine: true`, `is_hidden`은 남의 답 `null`·자기 답 `false`).
  저장은 앞뒤 공백을 뺀 `body`,
  `created_at = clock()`, `is_hidden = false`. 다른 키는 무시한다. 같은 글 두 번은 둘 다 저장.
- 상한: 계정마다 답마다 20개(숨긴 것 포함, 자기 답에 쓴 것 포함, 지운 것은 세지 않음).
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import AFTER, assert_error, json_bytes
from tests.acceptance.support_comments import (
    LIMIT,
    MAX_BODY,
    ONE_US,
    CommentApi,
    CommentWorld,
    as_comment_api,
    build_comment_world,
    comment_count,
    comment_rows,
    marker,
    set_column,
)
from tests.acceptance.support_season_manage import Manage
from tests.acceptance.support_web import WebApi


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@pytest.fixture
def w(capi: CommentApi) -> CommentWorld:
    return build_comment_world(capi)


async def assert_nothing_saved(auth_db: Any) -> None:
    assert await comment_count(auth_db) == 0


# ================================================================ 성공


async def test_a_participant_writes_a_comment_and_gets_the_item(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    at = w.reveal + timedelta(minutes=5, microseconds=3)
    w.open(at)
    r = capi.post_comment(w.b.token, w.a1, {"body": "  고마웠어요  "})
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["body"] == "고마웠어요"
    assert item["answer_id"] == w.a1
    assert item["is_mine"] is True
    assert item["is_hidden"] is None
    assert item["author_nickname"] == w.b.nickname
    assert item["author_icon"] == w.b.icon
    assert instant(item["created_at"]) == at
    [row] = await comment_rows(auth_db, w.a1)
    assert str(row["id"]) == item["id"]
    assert str(row["user_id"]) == w.b.user_id
    assert str(row["answer_id"]) == w.a1
    assert row["body"] == "고마웠어요"
    assert row["is_hidden"] is False
    assert row["created_at"] == at


def test_the_season_owner_without_answers_writes_a_comment(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    item = capi.write(w.owner, w.a1, "주인의 한마디")
    assert item["author_nickname"] == w.owner.nickname


async def test_other_request_keys_are_ignored(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    payload = {
        "body": "다른 키",
        "user_id": w.c.user_id,
        "answer_id": w.answers["b1"],
        "is_hidden": True,
        "created_at": "2001-01-01T00:00:00+00:00",
        "id": str(uuid.uuid4()),
        "author_nickname": "가짜",
    }
    r = capi.post_comment(w.b.token, w.a1, payload)
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["id"] != payload["id"]
    assert item["answer_id"] == w.a1
    assert item["author_nickname"] == w.b.nickname
    [row] = await comment_rows(auth_db)
    assert str(row["user_id"]) == w.b.user_id
    assert str(row["answer_id"]) == w.a1
    assert row["is_hidden"] is False
    assert row["created_at"] == w.reveal


async def test_the_same_text_sent_twice_is_saved_twice(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    one = capi.write(w.b, w.a1, "같은 글")
    two = capi.write(w.b, w.a1, "같은 글")
    assert one["id"] != two["id"]
    assert [r["body"] for r in await comment_rows(auth_db, w.a1)] == ["같은 글", "같은 글"]


# ================================================================ 글 길이와 글자


@pytest.mark.parametrize(
    "body",
    [
        "가" * MAX_BODY,
        "a" * MAX_BODY,
        "\U0001f600" * MAX_BODY,
        "\U0001f44d\U0001f3fd" * (MAX_BODY // 2),
        "  " + "나" * MAX_BODY + "  ",
        "\n\t " + "다" * MAX_BODY + " \r\n",
        "x",
        "안 녕\n하세요",
    ],
    ids=[
        "200-hangul",
        "200-ascii",
        "200-emoji",
        "100-emoji-with-modifier",
        "200-with-spaces-around",
        "200-with-whitespace-around",
        "1-char",
        "inner-whitespace-kept",
    ],
)
async def test_a_body_up_to_200_code_points_after_strip_is_accepted(
    capi: CommentApi, w: CommentWorld, auth_db: Any, body: str
) -> None:
    w.open()
    item = capi.write(w.b, w.a1, body)
    assert item["body"] == body.strip()
    [row] = await comment_rows(auth_db)
    assert row["body"] == body.strip()


@pytest.mark.parametrize(
    "body",
    [
        "가" * (MAX_BODY + 1),
        "\U0001f600" * (MAX_BODY + 1),
        "\U0001f44d\U0001f3fd" * (MAX_BODY // 2) + "a",
        "  " + "나" * (MAX_BODY + 1) + "  ",
        "",
        " ",
        "   \n\t  ",
        "　",
        "앞\u0000뒤",
        "\u0000",
    ],
    ids=[
        "201-hangul",
        "201-emoji",
        "201-code-points",
        "201-with-spaces",
        "empty",
        "one-space",
        "whitespace-only",
        "ideographic-space-only",
        "nul-inside",
        "nul-only",
    ],
)
async def test_an_empty_too_long_or_forbidden_body_is_400_and_nothing_is_saved(
    capi: CommentApi, w: CommentWorld, auth_db: Any, body: str
) -> None:
    w.open()
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": body}), 400, "invalid_comment_body")
    await assert_nothing_saved(auth_db)


@pytest.mark.parametrize(
    "surrogate", ["\ud800", "\udfff", "a\udc00b"], ids=["d800", "dfff", "dc00"]
)
async def test_a_lone_surrogate_is_400_invalid_comment_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any, surrogate: str
) -> None:
    w.open()
    r = capi.post_comment_raw(w.b.token, w.a1, json_bytes({"body": surrogate}))
    assert_error(r, 400, "invalid_comment_body")
    await assert_nothing_saved(auth_db)


@pytest.mark.parametrize(
    "value",
    [None, 1, 0, True, False, 1.5, ["글"], {"t": "글"}],
    ids=lambda v: repr(v).encode().hex(),
)
async def test_a_body_that_is_not_a_string_is_400_invalid_comment_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any, value: object
) -> None:
    w.open()
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": value}), 400, "invalid_comment_body")
    await assert_nothing_saved(auth_db)


@pytest.mark.parametrize(
    "content",
    [b"", b"{", b"not json", b"[]", b'"body"', b"1", b"null", b"{}", b'{"text": "x"}'],
    ids=["empty", "broken", "not-json", "array", "string", "number", "null", "no-key", "other-key"],
)
async def test_a_body_that_is_not_an_object_with_body_is_400_invalid_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any, content: bytes
) -> None:
    w.open()
    assert_error(capi.post_comment_raw(w.b.token, w.a1, content), 400, "invalid_body")
    await assert_nothing_saved(auth_db)


# ================================================================ 검사 순서


def test_unauthenticated_post_is_401(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    r = capi.post_comment(None, w.a1, {"body": "x"})
    assert_error(r, 401, "unauthorized")


@pytest.mark.parametrize("path", ["not-a-uuid", "00000000-0000-0000-0000-00000000000g"])
async def test_a_path_that_is_not_a_uuid_is_404_even_with_a_bad_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any, path: str
) -> None:
    w.open()
    assert_error(capi.post_comment_raw(w.b.token, path, b"{"), 404, "not_found")
    await assert_nothing_saved(auth_db)


def test_a_missing_answer_is_404(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    assert_error(capi.post_comment(w.b.token, str(uuid.uuid4()), {"body": "x"}), 404, "not_found")


async def test_a_deleted_season_is_404_and_wins_over_everything_after_it(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    await set_column(auth_db, "seasons", "deleted_at", w.season_id, w.reveal)
    w.open(w.reveal - ONE_US)
    for p in (w.stranger, w.a, w.b, w.owner):
        assert_error(capi.post_comment(p.token, w.a1, {"body": ""}), 404, "not_found")
    await assert_nothing_saved(auth_db)


async def test_a_logged_in_stranger_gets_403_and_nothing_is_saved(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = capi.post_comment(w.stranger.token, w.a1, {"body": "끼어들기"})
    assert_error(r, 403, "not_participant")
    assert "끼어들기" not in r.text
    await assert_nothing_saved(auth_db)


async def test_not_participant_wins_over_not_revealed_and_a_bad_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open(w.reveal - ONE_US)
    assert_error(capi.post_comment_raw(w.stranger.token, w.a1, b"{"), 403, "not_participant")
    await assert_nothing_saved(auth_db)


async def test_an_account_with_only_private_answers_gets_403(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    p = capi.person(f"나만{uuid.uuid4().hex[:6]}")
    mine = capi.answer(p, w.code, w.q3, "나만 볼 답")
    await set_column(auth_db, "answers", "is_private", mine["id"], True)
    w.open()
    assert_error(capi.post_comment(p.token, w.a1, {"body": "x"}), 403, "not_participant")
    await assert_nothing_saved(auth_db)


async def test_the_reveal_boundary_is_exactly_reveal_at(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open(w.reveal - ONE_US)
    for p in (w.b, w.owner):
        assert_error(capi.post_comment(p.token, w.a1, {"body": "일찍"}), 409, "not_revealed")
    await assert_nothing_saved(auth_db)
    capi.clock.set(w.reveal)
    capi.write(w.b, w.a1, "정각")


async def test_not_revealed_wins_over_solo_season_and_a_bad_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    await set_column(auth_db, "seasons", "visibility", w.season_id, "private")
    w.open(w.reveal - ONE_US)
    assert_error(capi.post_comment_raw(w.a.token, w.a1, b"{"), 409, "not_revealed")
    assert_error(capi.post_comment_raw(w.b.token, w.a1, b"{"), 409, "not_revealed")


async def test_a_fixed_season_takes_comments_before_reveal_at(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    await set_column(auth_db, "seasons", "roster_fixed_at", w.season_id, w.reveal)
    w.open(w.reveal - timedelta(hours=2))
    capi.write(w.b, w.a1, "고정된 시즌")


async def test_a_solo_season_is_409_solo_season_for_own_and_others_and_private_answers(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.set_private(w.c, w.answers["c1"], True)
    await set_column(auth_db, "seasons", "visibility", w.season_id, "private")
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "x"}), 409, "solo_season")
    assert_error(capi.post_comment(w.a.token, w.a1, {"body": "x"}), 409, "solo_season")
    assert_error(capi.post_comment(w.b.token, w.answers["c1"], {"body": "x"}), 409, "solo_season")
    assert_error(capi.post_comment_raw(w.owner.token, w.a1, b"{"), 409, "solo_season")
    await assert_nothing_saved(auth_db)


def test_the_solo_season_owner_cannot_comment_on_their_own_answer(capi: CommentApi) -> None:
    owner = capi.person(f"혼자{uuid.uuid4().hex[:6]}")
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(owner, ["하나"], reveal_at=reveal, visibility="private")
    mine = capi.answer(owner, season["invite_code"], season["questions"][0]["id"], "혼자 답")
    capi.clock.set(reveal)
    assert_error(capi.post_comment(owner.token, mine["id"], {"body": "x"}), 409, "solo_season")


async def test_the_answer_owner_can_comment_on_their_own_answer(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = capi.post_comment(w.a.token, w.a1, {"body": "  내 답에 한마디  "})
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["is_mine"] is True
    assert item["is_hidden"] is False
    assert item["body"] == "내 답에 한마디"
    assert item["author_nickname"] == w.a.nickname
    [row] = await comment_rows(auth_db, w.a1)
    assert str(row["user_id"]) == w.a.user_id
    assert row["is_hidden"] is False
    [own_view] = capi.comments_ok(w.a, w.a1)
    assert own_view["is_hidden"] is False and own_view["is_mine"] is True
    for p in (w.b, w.owner):
        [other_view] = capi.comments_ok(p, w.a1)
        assert other_view["id"] == item["id"]
        assert other_view["is_hidden"] is None and other_view["is_mine"] is False


def test_own_answer_error_code_never_appears(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    for _ in range(3):
        r = capi.post_comment(w.a.token, w.a1, {"body": "또"})
        assert r.status_code == 201, r.text
    assert "own_answer" not in capi.post_comment_raw(w.a.token, w.a1, b"{").text


async def test_the_answer_owner_can_comment_on_their_own_private_answer_and_only_they_get_it(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.set_private(w.a, w.a1, True)
    secret = marker("own-private")
    r = capi.post_comment(w.a.token, w.a1, {"body": secret})
    assert r.status_code == 201, r.text
    assert r.json()["is_hidden"] is False
    assert [i["body"] for i in capi.comments_ok(w.a, w.a1)] == [secret]
    for p in (w.b, w.c, w.owner):
        got = capi.get_comments(p.token, w.a1)
        assert_error(got, 404, "not_found")
        assert secret not in got.text
    assert len(await comment_rows(auth_db, w.a1)) == 1


def test_a_comment_on_your_own_private_answer_reaches_others_after_sharing_again(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    before = capi.write(w.b, w.a1, "나만 보기 전")
    capi.clock.advance(timedelta(seconds=1))
    capi.set_private(w.a, w.a1, True)
    own = capi.write(w.a, w.a1, "나만 보는 동안 내가")
    capi.clock.advance(timedelta(seconds=1))
    for p in (w.b, w.c, w.owner):
        got = capi.get_comments(p.token, w.a1)
        assert_error(got, 404, "not_found")
        assert "나만 보는 동안 내가" not in got.text
    capi.set_private(w.a, w.a1, False)
    for p in (w.b, w.c, w.owner):
        items = capi.comments_ok(p, w.a1)
        assert [i["id"] for i in items] == [own["id"], before["id"]], p.nickname
        assert all(i["is_hidden"] is None for i in items)
        assert items[0]["is_mine"] is False
        assert items[0]["author_nickname"] == w.a.nickname
    owner_view = [(i["id"], i["is_hidden"]) for i in capi.comments_ok(w.a, w.a1)]
    assert owner_view == [(own["id"], False), (before["id"], False)]


async def test_own_private_answer_passes_step_7_so_a_bad_body_is_400(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.set_private(w.a, w.a1, True)
    assert_error(capi.post_comment_raw(w.a.token, w.a1, b"{"), 400, "invalid_body")
    assert_error(capi.post_comment(w.a.token, w.a1, {"body": ""}), 400, "invalid_comment_body")
    await assert_nothing_saved(auth_db)


@pytest.mark.parametrize("state", ["archived", "deleted"])
@pytest.mark.parametrize("private", [False, True], ids=["shared", "private"])
async def test_own_answer_on_an_archived_or_deleted_question_is_404_before_a_bad_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any, state: str, private: bool
) -> None:
    w.open()
    if private:
        capi.set_private(w.a, w.a1, True)
    await set_column(auth_db, "questions", "state", w.q1, state)
    assert_error(capi.post_comment(w.a.token, w.a1, {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment_raw(w.a.token, w.a1, b"{"), 404, "not_found")
    await assert_nothing_saved(auth_db)


async def test_comments_on_your_own_answer_count_toward_the_limit(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(LIMIT):
        capi.write(w.a, w.a1, f"내 답 {i}")
    assert_error(capi.post_comment(w.a.token, w.a1, {"body": "넘침"}), 409, "comment_limit")
    capi.write(w.b, w.a1, "다른 계정은 센다 밖")
    capi.write(w.a, w.answers["a2"], "내 다른 답")
    assert len(await comment_rows(auth_db, w.a1)) == LIMIT + 1


async def test_anothers_private_answer_is_404_and_wins_over_a_bad_body(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    capi.set_private(w.a, w.a1, True)
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment_raw(w.b.token, w.a1, b"{"), 404, "not_found")
    await assert_nothing_saved(auth_db)


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_an_answer_on_an_archived_or_deleted_question_is_404(
    capi: CommentApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    w.open()
    await set_column(auth_db, "questions", "state", w.q1, state)
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "x"}), 404, "not_found")
    assert_error(capi.post_comment(w.owner.token, w.a1, {"body": "x"}), 404, "not_found")
    await assert_nothing_saved(auth_db)


def _nameless_owner_world(capi: CommentApi) -> tuple[Any, str, str]:
    """닉네임 없는 시즌 주인, 그 시즌의 답 하나(a1). (주인, a1, 시즌 id)."""
    owner = capi.person()
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(owner, ["하나", "둘"], reveal_at=reveal)
    a = capi.person(f"가{uuid.uuid4().hex[:6]}")
    q1, q2 = (q["id"] for q in season["questions"])
    a1 = capi.answer(a, season["invite_code"], q1, "가 답")["id"]
    capi.answer(a, season["invite_code"], q2, "가 둘")
    capi.clock.set(reveal)
    return owner, a1, season["id"]


async def test_a_season_owner_without_a_nickname_gets_409_nickname_required(
    capi: CommentApi, auth_db: Any
) -> None:
    owner, a1, _ = _nameless_owner_world(capi)
    assert_error(capi.post_comment(owner.token, a1, {"body": "x"}), 409, "nickname_required")
    assert_error(capi.post_comment_raw(owner.token, a1, b"{"), 409, "nickname_required")
    assert_error(capi.post_comment(owner.token, a1, {"body": ""}), 409, "nickname_required")
    await assert_nothing_saved(auth_db)


async def test_a_private_answer_404_wins_over_nickname_required(
    capi: CommentApi, auth_db: Any
) -> None:
    owner, a1, _ = _nameless_owner_world(capi)
    await set_column(auth_db, "answers", "is_private", a1, True)
    assert_error(capi.post_comment(owner.token, a1, {"body": "x"}), 404, "not_found")


async def test_invalid_body_wins_over_invalid_comment_body_and_the_limit(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(LIMIT):
        capi.write(w.b, w.a1, f"채우기 {i}")
    assert_error(capi.post_comment_raw(w.b.token, w.a1, b"[]"), 400, "invalid_body")
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": ""}), 400, "invalid_comment_body")
    assert_error(
        capi.post_comment(w.b.token, w.a1, {"body": "가" * (MAX_BODY + 1)}),
        400,
        "invalid_comment_body",
    )
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "ok"}), 409, "comment_limit")
    assert await comment_count(auth_db) == LIMIT


# ================================================================ 상한


async def test_the_20th_comment_is_accepted_and_the_21st_is_409(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    for i in range(LIMIT):
        capi.write(w.b, w.a1, f"{i}번째")
    r = capi.post_comment(w.b.token, w.a1, {"body": "21번째"})
    assert_error(r, 409, "comment_limit")
    assert "21번째" not in r.text
    assert len(await comment_rows(auth_db, w.a1)) == LIMIT


async def test_deleting_one_at_the_limit_lets_one_more_in(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    made = [capi.write(w.b, w.a1, f"{i}") for i in range(LIMIT)]
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 409, "comment_limit")
    r = capi.delete_comment(w.b.token, made[7]["id"])
    assert r.status_code == 204, r.text
    capi.write(w.b, w.a1, "다시")
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "또 넘침"}), 409, "comment_limit")
    assert len(await comment_rows(auth_db, w.a1)) == LIMIT


def test_hidden_comments_count_toward_the_limit(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    made = [capi.write(w.b, w.a1, f"{i}") for i in range(LIMIT)]
    for m in made[:5]:
        capi.hide(w.a, m["id"], True)
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 409, "comment_limit")


def test_the_limit_is_per_account_and_per_answer(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    for i in range(LIMIT):
        capi.write(w.b, w.a1, f"{i}")
    capi.write(w.c, w.a1, "다른 계정")
    capi.write(w.owner, w.a1, "주인")
    capi.write(w.b, w.answers["a2"], "다른 답")
    capi.write(w.b, w.answers["c1"], "또 다른 답")
    assert_error(capi.post_comment(w.b.token, w.a1, {"body": "넘침"}), 409, "comment_limit")


# ================================================================ 막지 않는 것


async def test_a_closed_season_takes_comments(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open()
    r = Manage(capi).close(w.owner.token, w.season_id)
    assert r.status_code == 200, r.text
    capi.write(w.b, w.a1, "닫힌 시즌")
    assert len(await comment_rows(auth_db, w.a1)) == 1


def test_a_past_season_takes_comments(capi: CommentApi, w: CommentWorld) -> None:
    w.open(w.past_at + timedelta(seconds=1))
    for p in w.people():
        capi.relogin(p)
    capi.write(w.b, w.a1, "지난 시즌")
    assert [i["body"] for i in capi.comments_ok(w.c, w.a1)] == ["지난 시즌"]


def test_a_past_and_closed_season_takes_comments(capi: CommentApi, w: CommentWorld) -> None:
    w.open()
    r = Manage(capi).close(w.owner.token, w.season_id)
    assert r.status_code == 200, r.text
    capi.clock.set(w.past_at)
    capi.write(w.b, w.a1, "지난 닫힌 시즌")


def test_the_answer_owners_last_visible_answer_takes_comments(capi: CommentApi) -> None:
    owner = capi.person(f"주{uuid.uuid4().hex[:6]}")
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(owner, ["하나"], reveal_at=reveal)
    only = capi.person(f"하나{uuid.uuid4().hex[:6]}")
    other = capi.person(f"둘{uuid.uuid4().hex[:6]}")
    qid = season["questions"][0]["id"]
    target = capi.answer(only, season["invite_code"], qid, "유일한 답")["id"]
    capi.answer(other, season["invite_code"], qid, "다른 답")
    capi.clock.set(reveal)
    capi.write(other, target, "마지막 답에도")


def test_an_answer_to_an_after_reveal_question_takes_comments(capi: CommentApi) -> None:
    owner = capi.person(f"주{uuid.uuid4().hex[:6]}")
    reveal = capi.clock() + timedelta(days=2)
    season = capi.new_season(
        owner, ["앞", {"text": "공개일 질문", "answer_phase": AFTER}], reveal_at=reveal
    )
    a = capi.person(f"가{uuid.uuid4().hex[:6]}")
    b = capi.person(f"나{uuid.uuid4().hex[:6]}")
    q_before, q_after = (q["id"] for q in season["questions"])
    capi.answer(a, season["invite_code"], q_before, "앞 답")
    capi.answer(b, season["invite_code"], q_before, "나 앞 답")
    capi.clock.set(reveal)
    after = capi.answer(a, season["invite_code"], q_after, "공개 뒤 답")["id"]
    capi.write(b, after, "공개 뒤 질문에도")


def test_a_stranger_who_leaves_an_answer_can_comment_from_the_next_request(
    capi: CommentApi, w: CommentWorld
) -> None:
    w.open()
    assert_error(capi.post_comment(w.stranger.token, w.a1, {"body": "x"}), 403, "not_participant")
    assert_error(capi.get_comments(w.stranger.token, w.a1), 403, "not_participant")
    capi.answer(w.stranger, w.code, w.q3, "이제 함께")
    capi.write(w.stranger, w.a1, "이제 쓴다")
    assert [i["body"] for i in capi.comments_ok(w.stranger, w.a1)] == ["이제 쓴다"]


async def test_an_account_with_only_private_answers_can_comment_after_sharing_one_again(
    capi: CommentApi, w: CommentWorld, auth_db: Any
) -> None:
    p = capi.person(f"나만{uuid.uuid4().hex[:6]}")
    mine = capi.answer(p, w.code, w.q3, "나만 볼 답")
    await set_column(auth_db, "answers", "is_private", mine["id"], True)
    w.open()
    assert_error(capi.post_comment(p.token, w.a1, {"body": "x"}), 403, "not_participant")
    capi.set_private(p, mine["id"], False)
    capi.write(p, w.a1, "다시 남겼다")
    assert len(capi.comments_ok(p, w.a1)) == 1
