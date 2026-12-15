"""계약: `docs/architecture/contracts/accounts-delete.md` `GET /me/delete/preview`, "용어", "경계와
오류".

- `200`, 키는 정확히 `answer_count`, `seasons_to_delete`, `seasons_to_keep`. 시즌 항목은 `{"id",
  "title"}`.
- `answer_count`: 내 답 개수(모든 시즌, 공개 전후 어느 질문이든).
- 지울 시즌 = 내가 주인이고 남의 답이 없음(내 답만 있거나 답이 없음).
  남길 시즌 = 내가 주인이고 남의 답이 하나 이상(공개 뒤 질문의 답도, `user_id`가 `NULL`인 답도).
- 둘 다 `created_at` 내림차순, 같으면 `id` 문자열 오름차순. 없으면 빈 배열.
- 요청을 처리하기 시작한 시점의 DB 상태. 바뀌는 것은 없다. 실제 삭제는 그 시점의 상태로 다시 판단.
- 남의 답의 개수·닉네임·본문은 내려주지 않는다.
"""

from __future__ import annotations

import secrets
import uuid
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import AFTER, Person, assert_unauthorized
from tests.acceptance.support_delete import (
    SEC,
    DeleteApi,
    all_rows,
    insert_answer,
    season_row,
)
from tests.acceptance.support_visible import force_private


def mark(name: str) -> str:
    return f"PV-{name}-{secrets.token_hex(6)}"


@dataclass
class PreviewWorld:
    me: Person
    other: Person
    seasons: dict[str, dict[str, Any]] = field(default_factory=dict)  # 이름 -> SeasonDetail
    bodies: dict[str, str] = field(default_factory=dict)  # 이름 -> 남의 답 본문
    my_answers: int = 0

    def code(self, name: str) -> str:
        code: str = self.seasons[name]["invite_code"]
        return code

    def q(self, name: str, i: int = 0) -> str:
        qid: str = self.seasons[name]["questions"][i]["id"]
        return qid

    def ids(self, *names: str) -> list[dict[str, str]]:
        return [{"id": self.seasons[n]["id"], "title": self.seasons[n]["title"]} for n in names]


QUESTIONS: list[Any] = ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}]


async def build(dapi: DeleteApi, auth_db: Any) -> PreviewWorld:
    clock = dapi.clock
    me = dapi.person(f"미리{secrets.token_hex(3)}")
    other = dapi.person(f"남{secrets.token_hex(3)}")
    w = PreviewWorld(me=me, other=other)
    # 내 시즌 다섯 개. 1초 간격으로 만들어 created_at이 다르다(마지막이 가장 최근).
    for name in ("empty", "mine_only", "other", "outside", "after"):
        clock.advance(1 * SEC)
        w.seasons[name] = dapi.new_season(me, QUESTIONS, title=f"시즌 {name}")
    clock.advance(1 * SEC)
    w.seasons["theirs"] = dapi.new_season(other, QUESTIONS, title="남의 시즌")

    dapi.answer(me, w.code("mine_only"), w.q("mine_only", 0), mark("내답1"))
    dapi.answer(me, w.code("mine_only"), w.q("mine_only", 1), mark("내답2"))
    dapi.answer(me, w.code("other"), w.q("other", 0), mark("내답3"))
    dapi.answer(me, w.code("theirs"), w.q("theirs", 0), mark("내답4"))
    w.my_answers = 4

    w.bodies["other"] = mark("남의답")
    dapi.answer(other, w.code("other"), w.q("other", 1), w.bodies["other"])
    # API 밖(행 직접 삽입)에서 넣은 다른 계정의 답 하나뿐인 시즌.
    w.bodies["outside"] = mark("밖에서넣은답")
    await insert_answer(auth_db, w.q("outside", 0), w.bodies["outside"], nickname="옛손님")
    w.bodies["after"] = mark("공개뒤남의답")
    await insert_answer(
        auth_db, w.q("after", 2), w.bodies["after"], user_id=other.user_id, nickname="공개뒤"
    )
    return w


@pytest.fixture
async def pw(dapi: DeleteApi, auth_db: Any) -> PreviewWorld:
    return await build(dapi, auth_db)


# ---------------------------------------------------------------- 모양과 분류


def test_preview_has_exactly_the_three_keys_and_season_items_have_only_id_and_title(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    body = dapi.preview_ok(pw.me)  # 키 집합과 항목 모양은 preview_ok가 확인한다
    assert body["seasons_to_delete"] and body["seasons_to_keep"]


def test_answer_count_is_the_number_of_my_answers_in_all_seasons(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    assert dapi.preview_ok(pw.me)["answer_count"] == pw.my_answers


def test_my_season_without_answers_or_with_only_my_answers_is_to_be_deleted(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    body = dapi.preview_ok(pw.me)
    assert body["seasons_to_delete"] == pw.ids("mine_only", "empty")


def test_my_season_with_another_accounts_answer_is_to_be_kept(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    keep = [s["id"] for s in dapi.preview_ok(pw.me)["seasons_to_keep"]]
    assert pw.seasons["other"]["id"] in keep


def test_my_season_whose_only_answer_is_another_accounts_is_to_be_kept(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    keep = [s["id"] for s in dapi.preview_ok(pw.me)["seasons_to_keep"]]
    assert pw.seasons["outside"]["id"] in keep


def test_my_season_whose_only_other_answer_is_to_an_after_reveal_question_is_to_be_kept(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    keep = [s["id"] for s in dapi.preview_ok(pw.me)["seasons_to_keep"]]
    assert pw.seasons["after"]["id"] in keep


def test_seasons_to_keep_are_newest_first(dapi: DeleteApi, pw: PreviewWorld) -> None:
    assert dapi.preview_ok(pw.me)["seasons_to_keep"] == pw.ids("after", "outside", "other")


def test_a_season_of_another_owner_where_i_answered_is_in_neither_list(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    body = dapi.preview_ok(pw.me)
    listed = {s["id"] for s in body["seasons_to_delete"] + body["seasons_to_keep"]}
    assert pw.seasons["theirs"]["id"] not in listed
    # 그 시즌 주인에게는 내 답이 남의 답이다: 남길 시즌
    theirs = dapi.preview_ok(pw.other)
    assert theirs["seasons_to_keep"] == pw.ids("theirs")
    assert theirs["seasons_to_delete"] == []
    assert theirs["answer_count"] == 2  # other의 답: 내 시즌 하나, 공개 뒤 질문(DB) 하나


def test_a_new_account_has_zero_answers_and_two_empty_lists(dapi: DeleteApi) -> None:
    p = dapi.person()
    assert dapi.preview_ok(p) == {"answer_count": 0, "seasons_to_delete": [], "seasons_to_keep": []}


def test_preview_does_not_reveal_other_peoples_answer_count_nickname_or_body(
    dapi: DeleteApi, pw: PreviewWorld
) -> None:
    r = dapi.preview(pw.me.token)
    assert r.status_code == 200
    text = r.text
    assert pw.other.nickname is not None
    for value in [pw.other.nickname, "옛손님", "공개뒤", *pw.bodies.values()]:
        assert value not in text, value
    assert pw.other.user_id not in text


# ---------------------------------------------------------------- 정렬 경계


def test_seasons_created_at_the_same_instant_are_ordered_by_id_string_ascending(
    dapi: DeleteApi, clock: FakeClock
) -> None:
    me = dapi.person("같은시각")
    other = dapi.person("같은시각남")
    clock.advance(1 * SEC)
    same = [dapi.new_season(me, ["질문"], title=f"동시 {i}") for i in range(4)]
    clock.advance(1 * SEC)
    newest = dapi.new_season(me, ["질문"], title="가장 최근")
    body = dapi.preview_ok(me)
    tied = sorted(({"id": s["id"], "title": s["title"]} for s in same), key=lambda x: x["id"])
    expected = [{"id": newest["id"], "title": "가장 최근"}, *tied]
    assert body["seasons_to_delete"] == expected
    for s in [*same, newest]:  # 모두 남길 시즌으로 옮겨도 같은 순서
        dapi.answer(other, s["invite_code"], s["questions"][0]["id"], "남의 답")
    body = dapi.preview_ok(me)
    assert body["seasons_to_keep"] == expected
    assert body["seasons_to_delete"] == []


def test_the_title_in_the_preview_is_the_stored_title(dapi: DeleteApi) -> None:
    me = dapi.person()
    s = dapi.new_season(me, ["질문"], title="  다듬은 제목  ")
    assert dapi.preview_ok(me)["seasons_to_delete"] == [{"id": s["id"], "title": "다듬은 제목"}]


# ---------------------------------------------------------------- 시점과 부작용


async def test_preview_changes_nothing_in_the_database(
    dapi: DeleteApi, pw: PreviewWorld, auth_db: Any
) -> None:
    before = await all_rows(auth_db)
    first = dapi.preview_ok(pw.me)
    second = dapi.preview_ok(pw.me)
    assert first == second
    assert await all_rows(auth_db) == before
    assert dapi.me(pw.me.token).status_code == 200
    assert (await season_row(auth_db, pw.seasons["empty"]["id"])) is not None


async def test_preview_reflects_the_database_at_the_time_of_the_request(
    dapi: DeleteApi, pw: PreviewWorld, auth_db: Any
) -> None:
    # 남의 답이 생기면 지울 시즌이 남길 시즌으로 옮긴다.
    dapi.answer(pw.other, pw.code("empty"), pw.q("empty", 0), "이제 남의 답")
    body = dapi.preview_ok(pw.me)
    assert body["seasons_to_delete"] == pw.ids("mine_only")
    assert pw.seasons["empty"]["id"] in [s["id"] for s in body["seasons_to_keep"]]
    # 남의 답이 지워지면 다시 지울 시즌이 된다.
    other_answer = next(a for a in dapi.answers_all(pw.other, pw.code("other")) if a["is_mine"])
    # 마지막 보이는 답은 지울 수 없어(12-15 #420) 나만 보는 답으로 준비한 뒤 지운다.
    await force_private(auth_db, other_answer["id"])
    assert dapi.delete_answer(pw.other.token, other_answer["id"]).status_code == 204
    body = dapi.preview_ok(pw.me)
    assert {s["id"] for s in body["seasons_to_delete"]} == {
        pw.seasons[n]["id"] for n in ("mine_only", "other")
    }
    # 내 답을 지우면 개수가 준다.
    mine = next(a for a in dapi.answers_all(pw.me, pw.code("theirs")) if a["is_mine"])
    await force_private(auth_db, mine["id"])
    assert dapi.delete_answer(pw.me.token, mine["id"]).status_code == 204
    assert dapi.preview_ok(pw.me)["answer_count"] == pw.my_answers - 1


async def test_the_deletion_judges_seasons_again_at_delete_time_not_from_the_preview(
    dapi: DeleteApi, pw: PreviewWorld, auth_db: Any
) -> None:
    body = dapi.preview_ok(pw.me)
    assert pw.seasons["empty"]["id"] in [s["id"] for s in body["seasons_to_delete"]]
    # 미리 보기 뒤에 남의 답이 생겼다.
    dapi.answer(pw.other, pw.code("empty"), pw.q("empty", 0), "미리 보기 뒤의 답")
    dapi.delete_me(pw.me)
    row = await season_row(auth_db, pw.seasons["empty"]["id"])
    assert row is not None, "삭제 시점에 남의 답이 있으면 남길 시즌이다"
    assert row["owner_user_id"] is None


async def test_the_deletion_removes_a_season_whose_other_answers_vanished_after_the_preview(
    dapi: DeleteApi, pw: PreviewWorld, auth_db: Any
) -> None:
    body = dapi.preview_ok(pw.me)
    assert pw.seasons["other"]["id"] in [s["id"] for s in body["seasons_to_keep"]]
    other_answer = next(a for a in dapi.answers_all(pw.other, pw.code("other")) if a["is_mine"])
    await force_private(auth_db, other_answer["id"])  # 마지막 보이는 답(12-15 #420)
    assert dapi.delete_answer(pw.other.token, other_answer["id"]).status_code == 204
    dapi.delete_me(pw.me)
    assert await season_row(auth_db, pw.seasons["other"]["id"]) is None


# ---------------------------------------------------------------- 인증


def test_preview_without_a_valid_login_is_401(dapi: DeleteApi, clock: FakeClock) -> None:
    me = dapi.person()
    for r in (
        dapi.preview(None),
        dapi.preview(None, authorization=f"Basic {me.token}"),
        dapi.preview(None, authorization="Bearer"),
        dapi.preview("unknownTokenUnknownToken0123"),
    ):
        assert_unauthorized(r)
    clock.advance(timedelta(days=30))
    assert_unauthorized(dapi.preview(me.token))


def test_preview_accepts_any_bearer_scheme_case(dapi: DeleteApi) -> None:
    me = dapi.person()
    for scheme in ("bearer", "BEARER", "Bearer"):
        r = dapi.preview(None, authorization=f"{scheme}  {me.token}")
        assert r.status_code == 200, (scheme, r.text)


def test_preview_ids_are_canonical_uuid_strings(dapi: DeleteApi, pw: PreviewWorld) -> None:
    body = dapi.preview_ok(pw.me)
    for item in body["seasons_to_delete"] + body["seasons_to_keep"]:
        assert str(uuid.UUID(item["id"])) == item["id"]
