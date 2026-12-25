"""계약: `docs/architecture/contracts/accounts-delete.md` "삭제 뒤의 동작" — 주인 없는 시즌.

- `GET /invites/{code}`, `GET /invites/{code}/summary`는 그대로 동작한다. 요약의 `viewer.is_owner`는
  누구에게나
  `false`.
- `GET /seasons/{season_id}`는 누구에게나 `404 not_found`. `GET /seasons`에는 주인 시즌으로는
  누구에게도 나오지 않는다. 그 시즌에 답한 계정에게는 답한 시즌(`JoinedSeasonItem`)으로 나온다
  (#257, seasons 계약 "`GET /seasons`": "주인 없는 시즌도 든다").
- 답 작성·수정·삭제, 공개 전후 규칙은 answers 계약 그대로. 공개 뒤 본문을 볼 수 있는 계정과 공개 뒤
  질문에
  답할 수 있는 계정은 참여자뿐이다(answers 계약 "볼 수 있는 계정": 주인 없는 시즌에서는 참여자뿐).
- 공개일은 그대로 온다.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, instant
from tests.acceptance.support_answers import AFTER, ONE_US, Person, assert_error
from tests.acceptance.support_delete import (
    DeleteApi,
    insert_answer,
    season_row,
)


@dataclass
class Ownerless:
    former_owner: Person
    p1: Person  # 앞 질문 하나에 답
    p2: Person  # 앞 질문 둘에 답
    stranger: Person  # 이 시즌에 답 없음
    season: dict[str, Any]
    code: str
    reveal: datetime
    q1: str
    q2: str
    q_after: str
    bodies: dict[str, str]


@pytest.fixture
async def ow(dapi: DeleteApi, auth_db: Any) -> Ownerless:
    reveal = dapi.clock() + timedelta(days=2)
    owner = dapi.person(f"옛주인{secrets.token_hex(3)}")
    p1 = dapi.person(f"하나{secrets.token_hex(3)}")
    p2 = dapi.person(f"둘{secrets.token_hex(3)}")
    stranger = dapi.person(f"낯선{secrets.token_hex(3)}")
    season = dapi.new_season(
        owner, ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}], reveal_at=reveal
    )
    code = season["invite_code"]
    q1, q2, q_after = (q["id"] for q in season["questions"])
    bodies = {
        "owner": f"OW-주인-{secrets.token_hex(5)}",
        "p1": f"OW-하나-{secrets.token_hex(5)}",
        "p2": f"OW-둘-{secrets.token_hex(5)}",
    }
    dapi.answer(owner, code, q1, bodies["owner"])
    dapi.answer(p1, code, q1, bodies["p1"])
    dapi.answer(p2, code, q2, bodies["p2"])
    dapi.delete_me(owner)
    row = await season_row(auth_db, season["id"])
    assert row is not None and row["owner_user_id"] is None, "남의 답이 있으니 주인 없는 시즌"
    return Ownerless(
        former_owner=owner,
        p1=p1,
        p2=p2,
        stranger=stranger,
        season=season,
        code=code,
        reveal=reveal,
        q1=q1,
        q2=q2,
        q_after=q_after,
        bodies=bodies,
    )


# ---------------------------------------------------------------- 초대 코드로 열기


def test_the_invite_of_an_ownerless_season_still_opens_with_the_same_reveal_at(
    dapi: DeleteApi, ow: Ownerless
) -> None:
    r = dapi.invite(ow.code)
    assert r.status_code == 200, r.text
    season = r.json()["season"]
    assert instant(season["reveal_at"]) == ow.reveal
    assert season["title"] == ow.season["title"]
    # 공개 전이므로 공개일 질문의 text만 null이다(#137).
    assert season["questions"] == [
        {
            # #280, #295: InviteSeason 질문 키
            **{k: q[k] for k in ("id", "position", "answer_phase", "zone")},
            "text": None if q["answer_phase"] == AFTER else q["text"],
        }
        for q in ow.season["questions"]
    ]
    assert season["people_count"] == 2  # 참여자 p1, p2만(주인 없음)


@pytest.mark.parametrize("who", ["p1", "stranger"])
def test_the_summary_of_an_ownerless_season_opens_and_nobody_is_the_owner(
    dapi: DeleteApi, ow: Ownerless, who: str
) -> None:
    p = ow.p1 if who == "p1" else ow.stranger
    resp = dapi.summary_ok(p, ow.code)
    assert resp["viewer"]["is_owner"] is False
    assert resp["viewer"]["is_participant"] is (who == "p1")
    # 주인 없는 시즌에서 볼 수 있는 계정은 참여자뿐이다: 요약도 참여자에게만 있다(#44).
    assert (resp["summary"] is not None) is (who == "p1")


def test_the_former_owners_number_logging_in_again_is_not_the_owner(
    dapi: DeleteApi, ow: Ownerless
) -> None:
    code = dapi.login_code(ow.former_owner.phone)
    token = dapi.verify(ow.former_owner.phone, code).json()["token"]
    again = Person(ow.former_owner.phone, token, "")
    resp = dapi.summary_ok(again, ow.code)
    assert resp["viewer"] == {
        "is_owner": False,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert resp["summary"] is None
    assert dapi.answers_ok(again, ow.code) == {"answers": [], "next_cursor": None}
    assert dapi.list_seasons(token).json() == {"seasons": [], "next_cursor": None}
    assert_error(dapi.get_season(token, ow.season["id"]), 404, "not_found")


# ---------------------------------------------------------------- 내 시즌 조회


@pytest.mark.parametrize("who", ["p1", "p2", "stranger"])
def test_an_ownerless_season_is_listed_only_for_its_answerers_and_its_detail_is_404(
    dapi: DeleteApi, ow: Ownerless, who: str
) -> None:
    p = {"p1": ow.p1, "p2": ow.p2, "stranger": ow.stranger}[who]
    items = dapi.seasons_all(p.token)
    assert all(s["is_owner"] is False for s in items), "주인 없는 시즌은 누구의 주인 시즌도 아니다"
    codes = [s["invite_code"] for s in items]
    assert codes == ([ow.code] if who != "stranger" else []), codes
    assert_error(dapi.get_season(p.token, ow.season["id"]), 404, "not_found")


def test_a_season_created_after_the_deletion_is_still_listed_for_its_owner(
    dapi: DeleteApi, ow: Ownerless
) -> None:
    dapi.clock.advance(timedelta(seconds=1))  # 새 시즌이 목록 맨 앞(created_at 내림차순)
    mine = dapi.new_season(ow.p1, ["새 질문"])
    items = dapi.seasons_all(ow.p1.token)
    assert [(s["invite_code"], s["is_owner"]) for s in items] == [
        (mine["invite_code"], True),
        (ow.code, False),  # #257: 답한 주인 없는 시즌
    ]
    assert items[0]["id"] == mine["id"]


# ---------------------------------------------------------------- 공개 전


def test_before_reveal_a_participant_sees_only_their_own_answer(
    dapi: DeleteApi, ow: Ownerless
) -> None:
    answers = dapi.answers_all(ow.p1, ow.code)
    assert [(a["body"], a["is_mine"]) for a in answers] == [(ow.bodies["p1"], True)]


def test_before_reveal_a_non_participant_sees_no_answers_and_can_answer_a_before_question(
    dapi: DeleteApi, ow: Ownerless
) -> None:
    assert dapi.summary_ok(ow.stranger, ow.code)["summary"] is None
    assert dapi.answers_ok(ow.stranger, ow.code) == {"answers": [], "next_cursor": None}
    item = dapi.answer(ow.stranger, ow.code, ow.q2, "낯선 사람의 답")
    assert item["is_mine"] is True
    assert dapi.summary_ok(ow.stranger, ow.code)["viewer"]["is_participant"] is True


def test_before_reveal_a_participant_can_edit_but_not_delete_their_last_visible_answer(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    # 12-15 #420: 주인 없는 시즌에서도 모든 참여자에게 마지막 보이는 답 규칙이 공개 전후 든다.
    clock.set(ow.reveal - ONE_US)
    mine = [a for a in dapi.answers_all(ow.p1, ow.code) if a["is_mine"]]
    assert len(mine) == 1
    r = dapi.patch_answer(ow.p1.token, mine[0]["id"], {"body": "고친 답"})
    assert r.status_code == 200, r.text
    r = dapi.delete_answer(ow.p1.token, mine[0]["id"])
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text
    r = dapi.patch_answer(ow.p1.token, mine[0]["id"], {"is_private": True})
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text


def test_an_after_reveal_question_of_an_ownerless_season_is_not_open_before_reveal(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    clock.set(ow.reveal - ONE_US)
    r = dapi.post_answer(ow.p1.token, ow.code, {"question_id": ow.q_after, "body": "이르다"})
    assert_error(r, 409, "question_not_open")


# ---------------------------------------------------------------- 공개 뒤 (공개일은 그대로 온다)


def test_at_reveal_participants_see_every_remaining_body(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    clock.set(ow.reveal)
    for p in (ow.p1, ow.p2):
        answers = dapi.answers_all(p, ow.code)
        assert {a["body"] for a in answers} == {ow.bodies["p1"], ow.bodies["p2"]}


def test_at_reveal_a_non_participant_sees_no_answers_and_no_nicknames(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    clock.set(ow.reveal)
    r = dapi.summary(ow.stranger.token, ow.code)
    assert r.status_code == 200
    assert r.json()["summary"] is None
    listed = dapi.answers_page(ow.stranger.token, ow.code)
    assert listed.status_code == 200
    assert listed.json() == {"answers": [], "next_cursor": None}
    for resp in (r, listed):
        for p in (ow.p1, ow.p2):
            assert p.nickname is not None and p.nickname not in resp.text
        for body in ow.bodies.values():
            assert body not in resp.text


def test_after_reveal_a_stranger_can_answer_a_before_reveal_question_and_then_read(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    # #76 3덩어리: 공개 전 질문은 공개 후에도 받는다. 주인 없는 시즌도 같다.
    clock.set(ow.reveal)
    r = dapi.post_answer(ow.stranger.token, ow.code, {"question_id": ow.q2, "body": "늦었다"})
    assert r.status_code == 201, r.text
    assert "question_closed" not in r.text
    # 그다음 요청부터 참여자다: 요약과 남의 본문을 받는다.
    assert dapi.summary_ok(ow.stranger, ow.code)["summary"] is not None
    bodies = {a["body"] for a in dapi.answers_all(ow.stranger, ow.code)}
    # 남아 있는 계정의 답은 모두 읽고, 지운 주인의 답은 계정 삭제와 함께 지워져 없다.
    assert bodies == {ow.bodies["p1"], ow.bodies["p2"], "늦었다"}
    assert ow.bodies["owner"] not in bodies


def test_after_reveal_only_participants_can_answer_the_after_reveal_question(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    clock.set(ow.reveal)
    r = dapi.post_answer(ow.stranger.token, ow.code, {"question_id": ow.q_after, "body": "남"})
    assert_error(r, 403, "not_participant")
    item = dapi.answer(ow.p1, ow.code, ow.q_after, "참여자의 공개 뒤 답")
    assert item["is_mine"] is True
    # #293: 주인 없는 시즌도 지난 시즌(공개 14일 뒤) 전까지만 받는다.
    clock.set(ow.reveal + timedelta(days=14) - ONE_US)
    dapi.answer(ow.p2, ow.code, ow.q_after, "한참 뒤 답")


def test_after_reveal_answers_can_be_edited_and_deleted_in_an_ownerless_season(
    dapi: DeleteApi, ow: Ownerless, clock: FakeClock
) -> None:
    # #76 3덩어리: `answer_locked`는 없어졌다. 공개 후에도 고치고 지운다.
    clock.set(ow.reveal)
    # #176: 주인 없는 시즌에서도 마지막 보이는 답은 지울 수 없으므로 보이는 답을 하나 더 둔다.
    dapi.answer(ow.p1, ow.code, ow.q_after, "공개 뒤 답")
    mine = next(a for a in dapi.answers_all(ow.p1, ow.code) if a["is_mine"])
    r = dapi.patch_answer(ow.p1.token, mine["id"], {"body": "고친 답"})
    assert r.status_code == 200, r.text
    assert r.json()["answer"]["body"] == "고친 답"
    seen = {a["id"]: a["body"] for a in dapi.answers_all(ow.p2, ow.code)}
    assert seen[mine["id"]] == "고친 답"
    assert dapi.delete_answer(ow.p1.token, mine["id"]).status_code == 204
    assert mine["id"] not in {a["id"] for a in dapi.answers_all(ow.p2, ow.code)}


async def test_an_ownerless_season_kept_by_a_row_from_outside_the_api_shows_no_body_to_a_stranger(
    dapi: DeleteApi, clock: FakeClock, auth_db: Any
) -> None:
    reveal = clock() + timedelta(days=2)
    owner = dapi.person("손님만")
    season = dapi.new_season(owner, ["앞"], reveal_at=reveal)
    kept_body = f"OW-손님-{secrets.token_hex(5)}"
    await insert_answer(auth_db, season["questions"][0]["id"], kept_body, nickname="손님")
    dapi.delete_me(owner)
    row = await season_row(auth_db, season["id"])
    assert row is not None and row["owner_user_id"] is None
    clock.set(reveal)
    viewer = dapi.person("구경꾼")
    r = dapi.summary(viewer.token, season["invite_code"])
    assert r.status_code == 200
    assert r.json()["summary"] is None
    assert r.json()["viewer"] == {
        "is_owner": False,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert kept_body not in r.text
    listed = dapi.answers_page(viewer.token, season["invite_code"])
    assert listed.status_code == 200
    assert listed.json() == {"answers": [], "next_cursor": None}
    assert kept_body not in listed.text
    assert dapi.invite(season["invite_code"]).json()["season"]["people_count"] == 1
