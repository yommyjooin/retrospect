"""계약: `docs/architecture/contracts/accounts-delete.md` `POST /me/delete` 성공, "삭제 뒤의 동작".

성공(`204`)이면 한 트랜잭션에서: 내 답을 모두 지운다 / 지울 시즌을 지운다(질문·답도) /
남길 시즌의 `owner_user_id`를 `NULL`로(다른 열·질문·남의 답은 그대로) / 계정의 세션을 모두 지운다 /
이 번호의 `phone_hash`로 저장된 `otps`, `auth_phone_states` 행을 지운다 / `users` 행을 지운다.
인증번호를 맞다고 판단해 쓰는 것과 1-6이 모두 한 트랜잭션이다. 하나라도 실패하면 아무것도 바뀌지
않고 `503`: 그 인증번호는 쓰이지 않은 채로 남고(같은 `code`로 유효 기간 안에 다시 시도할 수 있다),
연속 실패 수도 그대로다(6ffd912).

삭제 뒤: 어느 테이블 어느 열에도 계정 id, `phone_hash`, 번호 암호문, 닉네임, 닉네임 키, 아이콘
비교 키(`icon_key`), 세션 토큰 해시, 내 답 본문이 남지 않는다. 토큰은 모든 엔드포인트에서 `401`.
같은 번호로 다시 로그인하면 새 계정. 닉네임과 아이콘(같은 `icon_key`)은 바로 다른 계정이 쓸 수 있다.
다른 참여자의 시즌 요약·답 목록에서 내 답이 사라지고,
내가 함께한 사람이었던 시즌은 `participants`에서 빠지고 `people_count`가 1 준다.
"""

from __future__ import annotations

import json
import secrets
import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from app.db.models import Answer, Question, Season, User

# isort: split
from tests.acceptance.support import Factory, FakeClock, RecordingSender, e164, instant, new_phone
from tests.acceptance.support_answers import (
    AFTER,
    Person,
    assert_error,
    assert_unauthorized,
    nickname_key_of,
)
from tests.acceptance.support_delete import (
    SEC,
    DeleteApi,
    account_footprint,
    all_rows,
    footprint_left,
    insert_answer,
    season_row,
    user_row,
    uuid_rows,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world

USERS = User.__table__.name
SEASONS = Season.__table__.name
ANSWERS = Answer.__table__.name


def mark(name: str) -> str:
    return f"EF-{name}-{secrets.token_hex(6)}"


@dataclass
class World:
    me: Person
    me_second_token: str
    other: Person
    third: Person
    s_del: dict[str, Any]  # 내 시즌, 내 답만 → 지울 시즌
    s_empty: dict[str, Any]  # 내 시즌, 답 없음 → 지울 시즌
    s_keep: dict[str, Any]  # 내 시즌, 남의 답 + 손님 답 + 내 답 → 남길 시즌
    s_theirs: dict[str, Any]  # other의 시즌, 내 답 + 남의 답
    my_bodies: list[str] = field(default_factory=list)
    other_bodies: dict[str, str] = field(default_factory=dict)
    my_answer_ids: list[str] = field(default_factory=list)


async def build(dapi: DeleteApi, auth_db: Any) -> World:
    me = dapi.person(f"지울{secrets.token_hex(4)}")
    first = me.token
    dapi.clock.advance(60 * SEC)
    dapi.relogin(me)  # 같은 계정의 다른 기기 세션
    second = me.token
    me.token = first
    other = dapi.person(f"남{secrets.token_hex(3)}")
    third = dapi.person(f"셋{secrets.token_hex(3)}")
    qs: list[Any] = ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}]
    w = World(
        me=me,
        me_second_token=second,
        other=other,
        third=third,
        s_del=dapi.new_season(me, qs, title="지울 시즌", theme="테마 하나"),
        s_empty=dapi.new_season(me, qs, title="빈 시즌"),
        s_keep=dapi.new_season(me, qs, title="남길 시즌", theme="남길 테마"),
        s_theirs=dapi.new_season(other, qs, title="남의 시즌"),
    )

    def mine(season: dict[str, Any], i: int) -> None:
        body = mark(f"내답{len(w.my_bodies)}")
        item = dapi.answer(me, season["invite_code"], season["questions"][i]["id"], body)
        w.my_bodies.append(body)
        w.my_answer_ids.append(item["id"])

    def theirs(p: Person, season: dict[str, Any], i: int, name: str) -> None:
        body = mark(name)
        dapi.answer(p, season["invite_code"], season["questions"][i]["id"], body)
        w.other_bodies[name] = body

    mine(w.s_del, 0)
    mine(w.s_del, 1)
    mine(w.s_keep, 0)
    mine(w.s_theirs, 0)
    theirs(other, w.s_keep, 0, "keep-other")
    theirs(third, w.s_keep, 1, "keep-third")
    theirs(third, w.s_theirs, 0, "theirs-third")
    theirs(other, w.s_theirs, 1, "theirs-owner")
    outside = mark("keep-outside")  # API 밖에서 넣은 다른 계정의 답
    await insert_answer(auth_db, w.s_keep["questions"][1]["id"], outside, nickname="옛손님")
    w.other_bodies["keep-outside"] = outside
    return w


@pytest.fixture(scope="module")
async def w_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[World]]:
    """`build`를 이 파일에서 한 번만 만들고 사진을 찍는다(#153)."""
    async with save_world(
        engine, sessionmaker, DeleteApi, lambda kit: build(kit.api, kit.engine)
    ) as saved:
        yield saved


@pytest.fixture
async def w(
    w_saved: SavedWorld[World],
    dapi: DeleteApi,
    make: Factory,
    auth_db: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> World:
    """테스트마다 사진으로 되돌린 세계. `make`·`dapi`에 의존해 DB 비우기가 먼저 돈다."""
    return await w_saved.load(WorldKit(dapi, make, auth_db, clock, sender))


# ---------------------------------------------------------------- 지우는 것


async def test_the_account_row_is_deleted(dapi: DeleteApi, w: World, auth_db: Any) -> None:
    dapi.delete_me(w.me)
    assert await user_row(auth_db, w.me.user_id) is None


async def test_all_my_answers_in_every_season_are_deleted(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    dapi.delete_me(w.me)
    answers = await uuid_rows(auth_db, Answer)
    assert not [a for a in answers.values() if str(a["user_id"]) == w.me.user_id]
    for aid in w.my_answer_ids:
        assert uuid.UUID(aid) not in answers


async def test_my_seasons_without_other_answers_are_deleted_with_their_questions_and_answers(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    gone = [w.s_del, w.s_empty]
    question_ids = {uuid.UUID(q["id"]) for s in gone for q in s["questions"]}
    dapi.delete_me(w.me)
    for s in gone:
        assert await season_row(auth_db, s["id"]) is None
        assert_error(dapi.invite(s["invite_code"]), 404, "not_found")
        assert_error(dapi.summary(w.other.token, s["invite_code"]), 404, "not_found")
    assert not question_ids & set(await uuid_rows(auth_db, Question))
    answers = await uuid_rows(auth_db, Answer)
    assert not [a for a in answers.values() if a["question_id"] in question_ids]


async def test_a_kept_season_loses_only_its_owner_and_every_other_column_stays(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    before = await season_row(auth_db, w.s_keep["id"])
    assert before is not None and str(before["owner_user_id"]) == w.me.user_id
    dapi.delete_me(w.me)
    after = await season_row(auth_db, w.s_keep["id"])
    assert after is not None
    assert after["owner_user_id"] is None
    assert {k: v for k, v in after.items() if k != "owner_user_id"} == {
        k: v for k, v in before.items() if k != "owner_user_id"
    }


async def test_questions_and_other_peoples_answers_of_a_kept_season_are_unchanged(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    qids = {uuid.UUID(q["id"]) for q in w.s_keep["questions"]}
    questions_before = {k: v for k, v in (await uuid_rows(auth_db, Question)).items() if k in qids}
    answers_before = {
        k: v
        for k, v in (await uuid_rows(auth_db, Answer)).items()
        if v["question_id"] in qids and str(v["user_id"]) != w.me.user_id
    }
    assert len(answers_before) == 3  # 남 하나, 셋째 하나, 손님(user_id NULL) 하나
    dapi.delete_me(w.me)
    questions_after = {k: v for k, v in (await uuid_rows(auth_db, Question)).items() if k in qids}
    answers_after = {
        k: v for k, v in (await uuid_rows(auth_db, Answer)).items() if v["question_id"] in qids
    }
    assert questions_after == questions_before
    assert answers_after == answers_before


async def test_nothing_else_in_the_database_changes(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    """지우는 것(계정 행, 내 답, 지울 시즌과 그 질문·답, 세션, 번호의 otps·상태)과
    남길 시즌의 `owner_user_id` 말고는 어느 행도 바뀌거나 생기지 않는다."""
    user = await user_row(auth_db, w.me.user_id)
    assert user is not None
    anchors = {w.me.user_id, str(user["phone_hash"])}
    for s in (w.s_del, w.s_empty):
        anchors.add(s["id"])
        anchors.update(q["id"] for q in s["questions"])
    keep_id = w.s_keep["id"]
    dapi.clock.advance(60 * SEC)
    code = dapi.delete_code(w.me, wait=False)
    before = await all_rows(auth_db)
    r = dapi.delete_account(w.me.token, {"code": code})
    assert r.status_code == 204, r.text
    after = await all_rows(auth_db)

    def key(row: dict[str, Any]) -> str:
        return json.dumps(row, sort_keys=True, ensure_ascii=False)

    for table, rows in before.items():
        expected = []
        for row in rows:
            flat = key(row)
            if table == SEASONS and row.get("id") == keep_id:
                expected.append(key({**row, "owner_user_id": None}))
            elif not any(a in flat for a in anchors):
                expected.append(flat)
        assert sorted(expected) == sorted(key(r) for r in after.get(table, [])), table
    assert set(after) == set(before), "테이블이 생기거나 없어지지 않는다"


async def test_no_trace_of_the_account_is_left_in_any_table_or_column(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    dapi.clock.advance(60 * SEC)
    code = dapi.delete_code(w.me, wait=False)
    # 지우기 직전 상태에서 흔적을 모은다(삭제용 인증번호 행과 번호 상태 행 포함).
    fp = await account_footprint(auth_db, w.me.user_id, my_answer_bodies=w.my_bodies)
    assert {
        "계정 id",
        "phone_hash",
        "닉네임",
        "닉네임 키",
        "아이콘 비교 키",
        "번호 암호문(16진)",
    } <= set(fp.named)
    assert fp.derived, "세션 토큰 해시 같은, 계정 행에만 있는 값을 찾았어야 한다"
    r = dapi.delete_account(w.me.token, {"code": code})
    assert r.status_code == 204, r.text
    assert await footprint_left(auth_db, fp) == []


async def test_the_footprint_check_would_see_a_trace_left_behind(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    # 판정 방법 대조군: 지우기 전에는 모든 흔적이 보인다.
    fp = await account_footprint(auth_db, w.me.user_id, my_answer_bodies=w.my_bodies)
    left = await footprint_left(auth_db, fp)
    assert set(fp.named) <= set(left)
    assert "번호 암호문(bytea)" in left


async def test_the_numbers_otp_and_phone_state_rows_are_deleted(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    user = await user_row(auth_db, w.me.user_id)
    assert user is not None
    phone_hash = str(user["phone_hash"])
    for k in range(2):  # 틀린 시도로 번호 상태도 만들어 둔다
        dapi.verify(w.me.phone, f"{(k + 1) % 10}{k}{k}{k}{k}{k}")
    dapi.delete_me(w.me)
    rows = await all_rows(auth_db)
    for table in ("otps", "auth_phone_states"):
        assert table in rows, f"계약에 이름이 나온 테이블 {table}"
        assert not [r for r in rows[table] if phone_hash in json.dumps(r)], table


# ---------------------------------------------------------------- 남은 것은 남는다


async def test_other_accounts_and_their_sessions_stay(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    dapi.delete_me(w.me)
    for p in (w.other, w.third):
        assert await user_row(auth_db, p.user_id) is not None
        assert dapi.me(p.token).status_code == 200
        assert dapi.get_nickname(p.token).json() == {"nickname": p.nickname}


async def test_another_numbers_otp_is_not_touched(
    dapi: DeleteApi, w: World, clock: FakeClock
) -> None:
    stranger = new_phone()
    code = dapi.issue(stranger)
    dapi.delete_me(w.me)
    assert dapi.verify(stranger, code).status_code == 200


# ---------------------------------------------------------------- 세션


ENDPOINTS: dict[str, Callable[[DeleteApi, str, World], httpx.Response]] = {
    "GET /auth/me": lambda a, t, w: a.me(t),
    "POST /auth/logout": lambda a, t, w: a.logout(t),
    "GET /seasons": lambda a, t, w: a.list_seasons(t),
    "GET /seasons/{id}": lambda a, t, w: a.get_season(t, w.s_keep["id"]),
    "POST /seasons": lambda a, t, w: a.create_season(
        t, {"title": "t", "questions": ["q"], "reveal_at": "2031-12-25T00:00:00Z"}
    ),
    "GET /me/nickname": lambda a, t, w: a.get_nickname(t),
    "PUT /me/nickname": lambda a, t, w: a.put_nickname(t, {"nickname": "새이름"}),
    "GET /invites/{code}/summary": lambda a, t, w: a.summary(t, w.s_keep["invite_code"]),
    "GET /invites/{code}/answers": lambda a, t, w: a.answers_page(t, w.s_keep["invite_code"]),
    "POST /invites/{code}/answers": lambda a, t, w: a.post_answer(
        t, w.s_keep["invite_code"], {"question_id": w.s_keep["questions"][1]["id"], "body": "x"}
    ),
    "PATCH /answers/{id}": lambda a, t, w: a.patch_answer(t, w.my_answer_ids[2], {"body": "x"}),
    "DELETE /answers/{id}": lambda a, t, w: a.delete_answer(t, w.my_answer_ids[2]),
    "GET /me/delete/preview": lambda a, t, w: a.preview(t),
    "POST /me/delete/otp": lambda a, t, w: a.delete_otp(t),
    "POST /me/delete": lambda a, t, w: a.delete_account(t, {"code": "123456"}),
}


@pytest.mark.parametrize("which", ["this", "other-device"])
def test_every_token_of_the_deleted_account_is_401_on_every_endpoint(
    dapi: DeleteApi, w: World, which: str
) -> None:
    token = w.me.token if which == "this" else w.me_second_token
    assert dapi.me(w.me_second_token).status_code == 200
    dapi.delete_me(w.me)
    for name, call in ENDPOINTS.items():
        r = call(dapi, token, w)
        assert r.status_code == 401, (name, r.status_code, r.text)
        assert_unauthorized(r)


def test_a_new_app_instance_also_rejects_the_deleted_accounts_token(
    dapi: DeleteApi, w: World, delete_app_factory: Any
) -> None:
    dapi.delete_me(w.me)
    fresh = delete_app_factory()
    assert_unauthorized(fresh.me(w.me.token))
    assert_unauthorized(fresh.me(w.me_second_token))


# ---------------------------------------------------------------- 다시 오면 새 계정


async def test_logging_in_again_with_the_same_number_makes_a_new_empty_account(
    dapi: DeleteApi, w: World, auth_db: Any
) -> None:
    dapi.delete_me(w.me)
    code = dapi.issue(w.me.phone)
    r = dapi.verify(w.me.phone, code)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["is_new_user"] is True
    assert body["user"]["id"] != w.me.user_id
    token = body["token"]
    assert dapi.get_nickname(token).json() == {"nickname": None}
    assert dapi.list_seasons(token).json() == {"seasons": [], "next_cursor": None}
    assert dapi.preview(token).json() == {
        "answer_count": 0,
        "seasons_to_delete": [],
        "seasons_to_keep": [],
    }
    assert_error(dapi.get_season(token, w.s_keep["id"]), 404, "not_found")
    resp = dapi.summary(token, w.s_theirs["invite_code"]).json()
    assert resp["viewer"] == {
        "is_owner": False,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert resp["summary"] is None
    listed = dapi.answers_page(token, w.s_theirs["invite_code"])
    assert listed.status_code == 200, listed.text
    assert listed.json() == {"answers": [], "next_cursor": None}


def test_the_otp_request_limits_start_over_for_the_same_number(
    dapi: DeleteApi, w: World, clock: FakeClock, sender: RecordingSender
) -> None:
    # 지우기 전 한 시간 안에 이 번호로 수락된 요청: 로그인 둘(build) + 삭제용 하나 = 3
    dapi.delete_me(w.me)
    # 계약(6ffd912): "60초 다시 받기 간격 포함: 삭제 직후 `POST /auth/otp/request`는 `202`".
    # 시간당 10번(계약 f75e36d, #76). 이전 3번을 그대로 셌다면 늦어도 여덟 번째에서 429다.
    for i in range(10):
        r = dapi.request(w.me.phone)
        assert r.status_code == 202, (i, r.text)
        clock.advance(60 * SEC)
    assert dapi.request(w.me.phone).status_code == 429  # 새로 센 열 번
    assert len(sender.texts_to(e164(w.me.phone))) >= 10


def test_the_deleted_nickname_can_be_taken_by_another_account_right_away(
    dapi: DeleteApi, w: World
) -> None:
    assert w.me.nickname is not None
    newcomer = dapi.person()
    r = dapi.post_profile(newcomer.token, {"nickname": w.me.nickname, "icon": fresh_icon()})
    assert_error(r, 409, "nickname_taken")
    dapi.delete_me(w.me)
    r = dapi.post_profile(newcomer.token, {"nickname": w.me.nickname.upper(), "icon": fresh_icon()})
    assert r.status_code == 201, r.text
    assert nickname_key_of(r.json()["nickname"]) == nickname_key_of(w.me.nickname)


def test_the_deleted_icon_can_be_taken_by_another_account_right_away(
    dapi: DeleteApi, w: World
) -> None:
    # 계약(e1d3912): 삭제한 계정의 아이콘(같은 `icon_key`)은 바로 다른 계정이 정할 수 있다.
    assert w.me.icon is not None
    same_key = {**w.me.icon, "scarf_color": (w.me.icon["scarf_color"] + 1) % 8}
    newcomer = dapi.person()
    r = dapi.post_profile(newcomer.token, {"nickname": "새로온이", "icon": same_key})
    assert_error(r, 409, "icon_taken")
    dapi.delete_me(w.me)
    r = dapi.post_profile(newcomer.token, {"nickname": "새로온이", "icon": same_key})
    assert r.status_code == 201, r.text
    assert r.json()["icon"] == same_key


# ---------------------------------------------------------------- 다른 참여자의 시즌 요약


def _my_items(answers: list[dict[str, Any]], nickname: str | None) -> list[dict[str, Any]]:
    return [a for a in answers if a["author_nickname"] == nickname]


def _participant_names(resp: dict[str, Any]) -> list[str]:
    return [p["nickname"] for p in resp["summary"]["participants"]]


def test_my_answers_disappear_from_other_participants_summaries_and_people_count_drops(
    dapi: DeleteApi, w: World
) -> None:
    # 답 목록에서 남의 답은 공개 뒤에만 보이므로 공개 시각에서 비교한다.
    dapi.clock.set(max(instant(w.s_theirs["reveal_at"]), instant(w.s_keep["reveal_at"])))
    before_theirs = dapi.summary_ok(w.other, w.s_theirs["invite_code"])
    before_keep = dapi.summary_ok(w.third, w.s_keep["invite_code"])
    list_theirs = dapi.answers_all(w.other, w.s_theirs["invite_code"])
    list_keep = dapi.answers_all(w.third, w.s_keep["invite_code"])
    assert len(_my_items(list_theirs, w.me.nickname)) == 1
    assert len(_my_items(list_keep, w.me.nickname)) == 1
    assert w.me.nickname in _participant_names(before_theirs)
    assert w.me.nickname in _participant_names(before_keep)
    dapi.delete_me(w.me)
    after_theirs = dapi.summary_ok(w.other, w.s_theirs["invite_code"])
    after_keep = dapi.summary_ok(w.third, w.s_keep["invite_code"])
    after_list_theirs = dapi.answers_all(w.other, w.s_theirs["invite_code"])
    after_list_keep = dapi.answers_all(w.third, w.s_keep["invite_code"])
    assert after_list_theirs == [a for a in list_theirs if a["author_nickname"] != w.me.nickname]
    assert after_list_keep == [a for a in list_keep if a["author_nickname"] != w.me.nickname]
    assert w.me.nickname not in _participant_names(after_theirs)
    assert w.me.nickname not in _participant_names(after_keep)
    # s_theirs: other(주인·참여자), 나, third 3명 → 2명.
    # s_keep: 나(주인·참여자), other, third, 옛손님 4명 → 3명.
    assert (before_theirs["season"]["people_count"], after_theirs["season"]["people_count"]) == (
        3,
        2,
    )
    assert (before_keep["season"]["people_count"], after_keep["season"]["people_count"]) == (4, 3)
    assert dapi.invite(w.s_theirs["invite_code"]).json()["season"]["people_count"] == 2
    assert dapi.invite(w.s_keep["invite_code"]).json()["season"]["people_count"] == 3


def test_an_account_can_be_deleted_while_it_holds_the_last_visible_answer_before_reveal(
    dapi: DeleteApi, w: World
) -> None:
    # 12-15 #420(answers 계약 "계정 삭제는 이 규칙과 상관없이 내 답을 모두 지운다"): 링크 시즌의
    # 마지막 보이는 답은 공개 1µs 전에도 지울 수 없지만(`409`), 계정 삭제는 막지 않는다.
    code = w.s_theirs["invite_code"]
    dapi.clock.set(instant(w.s_theirs["reveal_at"]) - timedelta(microseconds=1))
    mine = _my_items(dapi.answers_all(w.me, code), w.me.nickname)
    assert len(mine) == 1
    r = dapi.delete_answer(w.me.token, mine[0]["id"])
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text
    assert dapi.invite(code).json()["season"]["people_count"] == 3
    dapi.delete_me(w.me)
    assert dapi.invite(code).json()["season"]["people_count"] == 2
    assert all(a["id"] != mine[0]["id"] for a in dapi.answers_all(w.third, code))


def test_a_season_where_i_only_participated_stays_the_same_for_its_owner_and_participants(
    dapi: DeleteApi, w: World
) -> None:
    dapi.delete_me(w.me)
    r = dapi.get_season(w.other.token, w.s_theirs["id"])
    assert r.status_code == 200
    # #257: other는 s_theirs의 주인이고, 주인 없는 시즌이 된 s_keep에 답했다(답한 시즌).
    listed = {s["invite_code"]: s for s in dapi.seasons_all(w.other.token)}
    assert set(listed) == {w.s_theirs["invite_code"], w.s_keep["invite_code"]}
    assert listed[w.s_theirs["invite_code"]]["is_owner"] is True
    assert listed[w.s_theirs["invite_code"]]["id"] == w.s_theirs["id"]
    assert listed[w.s_keep["invite_code"]]["is_owner"] is False
    resp = dapi.summary_ok(w.third, w.s_theirs["invite_code"])
    # #737(12-24): 마감을 정하지 않은 시즌의 참여자는 공개 때까지 보탤 수 있다.
    assert resp["viewer"] == {
        "is_owner": False,
        "is_participant": True,
        "reveal_seen": False,
        "can_contribute": True,
        "contribute_closes_at": resp["season"]["reveal_at"],
    }
    owner_resp = dapi.summary_ok(w.other, w.s_theirs["invite_code"])
    assert owner_resp["viewer"]["is_owner"] is True


# ---------------------------------------------------------------- 답·시즌 없는 계정


async def test_an_account_with_no_answers_and_no_seasons_is_deleted(
    dapi: DeleteApi, auth_db: Any
) -> None:
    lone = dapi.person()  # 닉네임도 없다
    assert dapi.preview_ok(lone) == {
        "answer_count": 0,
        "seasons_to_delete": [],
        "seasons_to_keep": [],
    }
    fp = await account_footprint(auth_db, lone.user_id)
    dapi.delete_me(lone)
    assert await user_row(auth_db, lone.user_id) is None
    assert_unauthorized(dapi.me(lone.token))
    assert await footprint_left(auth_db, fp) == []


# ---------------------------------------------------------------- 한 트랜잭션


class blocking_trigger:
    """`table`의 `event`(DELETE/UPDATE)에 예외를 올리는 트리거를 잠시 건다(처리 중 DB 오류 흉내)."""

    def __init__(self, engine: Any, table: str, event: str) -> None:
        self.engine = engine
        self.table = table
        self.event = event

    async def __aenter__(self) -> None:
        q = self.engine.sync_engine.dialect.identifier_preparer.quote(self.table)
        async with self.engine.begin() as conn:
            await conn.execute(
                text(
                    "CREATE OR REPLACE FUNCTION td31_block() RETURNS trigger AS $$ "
                    "BEGIN RAISE EXCEPTION 'td31 blocked'; END $$ LANGUAGE plpgsql"
                )
            )
            await conn.execute(
                text(
                    f"CREATE TRIGGER td31_block BEFORE {self.event} ON {q} "
                    "FOR EACH ROW EXECUTE FUNCTION td31_block()"
                )
            )

    async def __aexit__(self, *exc: object) -> None:
        q = self.engine.sync_engine.dialect.identifier_preparer.quote(self.table)
        async with self.engine.begin() as conn:
            await conn.execute(text(f"DROP TRIGGER IF EXISTS td31_block ON {q}"))
            await conn.execute(text("DROP FUNCTION IF EXISTS td31_block()"))


# 각 단계의 행 변경을 막는다: 계정 행 삭제(6), 남길 시즌 owner NULL(3), 지울 시즌 삭제(2), 답
# 삭제(1).
BLOCKS = [(USERS, "DELETE"), (SEASONS, "UPDATE"), (SEASONS, "DELETE"), (ANSWERS, "DELETE")]


def _unchanged(before: dict[str, Any], after: dict[str, Any]) -> list[str]:
    """행이 달라진 테이블 이름(인증번호 `otps`·번호 상태 `auth_phone_states` 포함)."""
    changed = []
    for name in sorted(set(before) | set(after)):
        old = sorted(json.dumps(x, sort_keys=True) for x in before.get(name, []))
        new = sorted(json.dumps(x, sort_keys=True) for x in after.get(name, []))
        if old != new:
            changed.append(name)
    return changed


def _fail_twice(dapi: DeleteApi, w: World, code: str) -> None:
    """틀린 code 2번: 번호 상태(연속 실패 수)와 인증번호의 틀린 시도 수가 0이 아니게 해 둔다."""
    for k in (1, 2):
        bad = f"{(int(code) + k) % 1_000_000:06d}"
        assert_error(dapi.delete_account(w.me.token, {"code": bad}), 400, "invalid_code")


@pytest.mark.parametrize(("table", "event"), BLOCKS, ids=[f"{t}-{e}" for t, e in BLOCKS])
async def test_if_any_step_fails_the_delete_is_503_and_nothing_is_changed(
    dapi: DeleteApi, w: World, auth_db: Any, table: str, event: str
) -> None:
    code = dapi.delete_code(w.me)
    _fail_twice(dapi, w, code)
    before = await all_rows(auth_db)
    assert before["auth_phone_states"], "연속 실패 수가 있는 번호 상태 행"
    async with blocking_trigger(auth_db, table, event):
        r = dapi.delete_account(w.me.token, {"code": code})
    assert_error(r, 503, "unavailable")
    after = await all_rows(auth_db)
    assert _unchanged(before, after) == [], "503이면 인증번호·번호 상태까지 아무것도 바뀌지 않는다"
    assert dapi.me(w.me.token).status_code == 200
    assert dapi.me(w.me_second_token).status_code == 200
    assert dapi.summary_ok(w.other, w.s_theirs["invite_code"])["season"]["people_count"] == 3


@pytest.mark.parametrize(("table", "event"), BLOCKS, ids=[f"{t}-{e}" for t, e in BLOCKS])
async def test_after_a_503_the_same_code_is_still_unused_and_deletes_the_account(
    dapi: DeleteApi, w: World, auth_db: Any, table: str, event: str
) -> None:
    code = dapi.delete_code(w.me)
    async with blocking_trigger(auth_db, table, event):
        assert_error(dapi.delete_account(w.me.token, {"code": code}), 503, "unavailable")
    dapi.clock.advance(179 * SEC)  # 발급 후 179초: 아직 유효 기간 안
    r = dapi.delete_account(w.me.token, {"code": code})
    assert r.status_code == 204, r.text
    assert await user_row(auth_db, w.me.user_id) is None


@pytest.mark.parametrize(
    ("more", "locked"),
    [(5, False), (6, True)],
    ids=["503-not-counted-as-failure", "503-does-not-reset-count"],
)
async def test_a_503_leaves_the_consecutive_failure_count_as_it_was(
    dapi: DeleteApi, w: World, auth_db: Any, more: int, locked: bool
) -> None:
    code = dapi.delete_code(w.me)
    for k in range(1, 5):  # 이 인증번호로 4번 틀림: 연속 실패 4
        bad = f"{(int(code) + k) % 1_000_000:06d}"
        assert_error(dapi.delete_account(w.me.token, {"code": bad}), 400, "invalid_code")
    async with blocking_trigger(auth_db, USERS, "DELETE"):
        assert_error(dapi.delete_account(w.me.token, {"code": code}), 503, "unavailable")
    # 로그인 확인으로 더 실패한다(이 삭제용 인증번호의 틀린 시도 수는 늘지 않는다).
    # 503 뒤 연속 실패 수가 그대로 4라면: 5번 더 → 9(맞는 code는 204), 6번 더 → 10(잠금, 429).
    # 503을 실패로 셌다면 첫 경우가 429, 0으로 되돌렸다면 둘째 경우가 204가 된다.
    for k in range(more):
        bad = f"{(int(code) + 10 + k) % 1_000_000:06d}"
        assert_error(dapi.verify(w.me.phone, bad), 400, "invalid_code")
    r = dapi.delete_account(w.me.token, {"code": code})
    if locked:
        assert_error(r, 429, "too_many_requests")
        assert await user_row(auth_db, w.me.user_id) is not None
    else:
        assert r.status_code == 204, r.text
