"""계약: `docs/architecture/contracts/seasons.md` "`GET /seasons`"(#257 답한 시즌),
`contracts/answers.md` "페이지 나누기"·"쿼리 수", `contracts/reveal-job.md`(고정된 시즌은 공개),
seasons 계약 "지운 시즌".

- 목록에 드는 시즌: 지운 시즌이 아니고, 내가 주인이거나 내 보이는 답(보이는 질문에 달린
  `is_private = false` 답, answers 계약 용어)이 하나 이상 있는 시즌. 공개 전후 같다(12-15 #420.
  전에는 나만 보는 답도 셌다). 나만 보는 답만 있는 시즌, 보관한 질문·지운 질문에만 답이 있는
  시즌은 없다. 주인 없는 시즌도 든다. 링크만 열어 본 시즌, 남의 시즌, 답을 모두 지운 시즌은 없다.
  한 시즌은 한 번만(주인이면서 답한 시즌은 `OwnedSeasonItem` 하나).
- 정렬: 시즌 `created_at` 내림차순, 같으면 시즌 `id` 문자열 오름차순. 두 종류를 섞어 한 순서.
- `OwnedSeasonItem` = `SeasonDetail` 키 + `is_owner: true` + `stage`.
  `JoinedSeasonItem` = 정확히 `invite_code`·`title`·`object_type`·`reveal_at`·`stage`·
  `closed`(#322)·`is_owner: false`.
  질문(문장·개수·id), 사람 수, 답 수, 시즌 `id`, 다른 계정의 id·닉네임, 답 본문은 없다.
- `stage`: 공개(`is_revealed`, 고정된 시즌은 공개)가 아니면 `before_reveal`, 공개이고
  `clock() < reveal_at + 14일`이면 `revealed`, 그 뒤는 `past`.
- 쿼리 수: 페이지 하나에 4개 이하. 시즌 수, 답 수, 주인·답한 시즌 비율과 상관없다.

답한 시즌 항목에는 `id`가 없어 시즌은 `invite_code`(보여 주는 형 `XXXX-XXXX`)로 대조한다.
"""

from __future__ import annotations

import asyncio
import json
import secrets
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    JOINED_SEASON_ITEM_KEYS,
    OWNED_SEASON_ITEM_KEYS,
    Factory,
    FakeClock,
    assert_joined_season_item,
    assert_owned_season_item,
    distinct_hex,
    instant,
    random_invite_code,
    season_detail_part,
)
from tests.acceptance.support_answers import AFTER, BEFORE, ONE_US, AnswerApi, Person
from tests.acceptance.support_delete import DeleteApi, season_row
from tests.acceptance.support_lists import count_queries, insert_answers, marker
from tests.acceptance.support_reveal import mark_fixed
from tests.acceptance.support_visible import (
    LAST_VISIBLE,
    force_private,
    set_deleted_at,
    set_question_state,
)

SEC = timedelta(seconds=1)
DAY = timedelta(days=1)
PAST_AFTER = timedelta(days=14)
CAP_SEASONS = 4


# ---------------------------------------------------------------- 도우미


def display(code: str) -> str:
    """저장된 정규형 초대 코드(`XXXXXXXX`)를 보여 주는 형(`XXXX-XXXX`)으로."""
    plain = code.replace("-", "")
    assert len(plain) == 8, code
    return f"{plain[:4]}-{plain[4:]}"


def nick(prefix: str) -> str:
    # 성질 테스트는 예시마다 계정을 새로 만든다. 꼬리표가 겹치지 않아야 한다(#510).
    return f"{prefix}{distinct_hex(6)}"


def listing(api: AnswerApi, p: Person, *, limit: int | None = None) -> list[dict[str, Any]]:
    """끝까지 이어 받은 목록. 모양은 `seasons_page`가, 중복은 `seasons_all`이 확인한다."""
    return api.seasons_all(p.token, limit=limit)


def codes(items: list[dict[str, Any]]) -> list[str]:
    return [s["invite_code"] for s in items]


def blob(r: httpx.Response) -> str:
    """응답 본문 전체를 문자열로(원문과, 비ASCII를 풀어 쓴 JSON 둘 다)."""
    return r.text + "\n" + json.dumps(r.json(), ensure_ascii=False)


def owner_obj(user_id: str | None) -> Any:
    return SimpleNamespace(id=uuid.UUID(user_id) if user_id is not None else None)


@dataclass
class Joined:
    """주인(`owner`)의 시즌 하나와 그 시즌에 답한 `me`, 다른 참여자 `p2`, 답 없는 `stranger`."""

    owner: Person
    me: Person
    p2: Person
    stranger: Person
    season: dict[str, Any]
    code: str
    reveal: datetime
    title: str
    theme: str
    q_texts: list[str]
    my_body: str
    p2_body: str
    my_answer_id: str
    p2_answer_id: str


def build_joined(api: AnswerApi) -> Joined:
    clock = api.clock
    reveal = clock() + 2 * DAY
    owner = api.person(nick("주"))
    me = api.person(nick("나"))
    p2 = api.person(nick("둘"))
    stranger = api.person(nick("남"))
    title = f"함께 시즌 {secrets.token_hex(4)}"
    theme = f"테마-{secrets.token_hex(6)}"
    q_texts = [
        f"앞질문-{secrets.token_hex(6)}",
        f"앞둘질문-{secrets.token_hex(6)}",
        f"뒤질문-{secrets.token_hex(6)}",
    ]
    season = api.new_season(
        owner,
        [q_texts[0], q_texts[1], {"text": q_texts[2], "answer_phase": AFTER}],
        reveal_at=reveal,
        title=title,
        theme=theme,
    )
    q_before = season["questions"][0]["id"]
    my_body, p2_body = marker("mine"), marker("p2")
    clock.advance(SEC)
    mine = api.answer(me, season["invite_code"], q_before, my_body)
    clock.advance(SEC)
    theirs = api.answer(p2, season["invite_code"], q_before, p2_body)
    clock.advance(SEC)
    return Joined(
        owner=owner,
        me=me,
        p2=p2,
        stranger=stranger,
        season=season,
        code=season["invite_code"],
        reveal=reveal,
        title=title,
        theme=theme,
        q_texts=q_texts,
        my_body=my_body,
        p2_body=p2_body,
        my_answer_id=mine["id"],
        p2_answer_id=theirs["id"],
    )


# ================================================================ 답한 시즌이 나온다


def test_a_season_i_answered_is_listed_as_a_joined_season_item(aapi: AnswerApi) -> None:
    j = build_joined(aapi)
    page = aapi.seasons_page(j.me.token)
    assert page["next_cursor"] is None
    [item] = page["seasons"]
    assert set(item) == JOINED_SEASON_ITEM_KEYS, sorted(item)
    assert_joined_season_item(item)
    assert item["invite_code"] == j.code
    assert item["title"] == j.title
    assert item["object_type"] == "tree"
    assert instant(item["reveal_at"]) == instant(j.season["reveal_at"]) == j.reveal
    assert item["stage"] == "before_reveal"
    assert item["is_owner"] is False


def test_every_account_that_answered_gets_the_season_and_the_owner_gets_it_once_as_owned(
    aapi: AnswerApi,
) -> None:
    j = build_joined(aapi)
    for p in (j.me, j.p2):
        assert [(s["invite_code"], s["is_owner"]) for s in listing(aapi, p)] == [(j.code, False)]
    [owned] = listing(aapi, j.owner)
    assert owned["is_owner"] is True and owned["id"] == j.season["id"]


@pytest.mark.parametrize(
    "when",
    [pytest.param(timedelta(0), id="before-reveal"), pytest.param(DAY, id="after-reveal")],
)
def test_a_season_i_only_opened_by_link_is_not_listed(
    aapi: AnswerApi, clock: FakeClock, when: timedelta
) -> None:
    j = build_joined(aapi)
    if when:
        clock.set(j.reveal + when)
        aapi.relogin(j.stranger)
        aapi.relogin(j.me)
    bearer = {"Authorization": f"Bearer {j.stranger.token}"}
    assert aapi.invite(j.code, headers=bearer).status_code == 200  # invite_opened
    assert aapi.invite(j.code).status_code == 200
    assert aapi.summary(j.stranger.token, j.code).status_code == 200
    assert aapi.answers_page(j.stranger.token, j.code).status_code == 200
    aapi.reveal_seen(j.stranger.token, j.code)  # 답 없는 계정의 연출 본 기록 시도(결과와 상관없다)
    q_before = j.season["questions"][0]["id"]
    rejected = aapi.post_answer(j.stranger.token, j.code, {"question_id": q_before, "body": ""})
    assert 400 <= rejected.status_code < 500, rejected.text  # 남지 않은 답
    assert aapi.seasons_page(j.stranger.token) == {"seasons": [], "next_cursor": None}
    assert codes(listing(aapi, j.me)) == [j.code]  # 대조군: 답한 계정에게는 나온다


def test_deleting_my_last_visible_answer_is_refused_so_the_season_stays_listed(
    aapi: AnswerApi,
) -> None:
    # 12-15 #420: 링크 시즌의 마지막 보이는 답은 공개 전에도 지울 수 없다.
    j = build_joined(aapi)
    second = aapi.answer(j.me, j.code, j.season["questions"][1]["id"], marker("x"))
    assert aapi.delete_answer(j.me.token, j.my_answer_id).status_code == 204
    assert codes(listing(aapi, j.me)) == [j.code], "답이 하나라도 남으면 나온다"
    r = aapi.delete_answer(j.me.token, second["id"])
    assert (r.status_code, r.json()) == (409, {"error": LAST_VISIBLE}), r.text
    assert codes(listing(aapi, j.me)) == [j.code]


async def test_a_season_whose_answers_i_all_deleted_is_not_listed(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 답을 모두 지우는 길: 나만 보는 답만 있는 계정(배포 전 데이터, DB로 준비)이 그 답을 지운다.
    j = build_joined(aapi)
    await force_private(auth_db, j.my_answer_id)
    assert aapi.delete_answer(j.me.token, j.my_answer_id).status_code == 204
    assert aapi.seasons_page(j.me.token) == {"seasons": [], "next_cursor": None}
    assert codes(listing(aapi, j.p2)) == [j.code]  # 남의 답은 그대로


def test_another_accounts_season_is_not_listed_even_if_others_answered_it(
    aapi: AnswerApi,
) -> None:
    j = build_joined(aapi)
    mine = aapi.new_season(j.stranger, ["내 시즌 질문"])
    items = listing(aapi, j.stranger)
    assert [(s["invite_code"], s["is_owner"]) for s in items] == [(mine["invite_code"], True)]


LIST_TIMES = [
    pytest.param(None, id="now-before-reveal"),
    pytest.param(-ONE_US, id="1us-before-reveal"),
    pytest.param(timedelta(0), id="at-reveal"),
    pytest.param(DAY, id="after-reveal"),
]


@pytest.mark.parametrize("when", LIST_TIMES)
async def test_a_season_where_i_have_only_a_private_answer_is_not_listed(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, when: timedelta | None
) -> None:
    # 12-15 #420(T7): 나만 보는 답만 있는 시즌(배포 전 데이터, DB로 준비)은 공개 전후 들지 않는다.
    j = build_joined(aapi)
    r = aapi.patch_answer(j.me.token, j.my_answer_id, {"is_private": True})
    assert (r.status_code, r.json()) == (409, {"error": LAST_VISIBLE}), r.text
    await force_private(auth_db, j.my_answer_id)
    if when is not None:
        clock.set(j.reveal + when)
        aapi.relogin(j.me)
        aapi.relogin(j.p2)
    assert aapi.seasons_page(j.me.token) == {"seasons": [], "next_cursor": None}
    assert codes(listing(aapi, j.p2)) == [j.code]  # 대조군: 보이는 답이 있는 계정에게는 나온다


@pytest.mark.parametrize("when", LIST_TIMES)
async def test_sharing_my_private_answer_again_lists_the_season_from_the_next_request(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, when: timedelta | None
) -> None:
    j = build_joined(aapi)
    await force_private(auth_db, j.my_answer_id)
    if when is not None:
        clock.set(j.reveal + when)
        aapi.relogin(j.me)
    assert listing(aapi, j.me) == []
    aapi.set_private(j.me, j.my_answer_id, False)
    [item] = listing(aapi, j.me)
    assert item["invite_code"] == j.code
    assert item["is_owner"] is False
    revealed = when is not None and when >= timedelta(0)
    assert item["stage"] == ("revealed" if revealed else "before_reveal")


@pytest.mark.parametrize("state", ["archived", "deleted"], ids=["archived", "deleted"])
@pytest.mark.parametrize("when", LIST_TIMES)
async def test_a_season_where_my_answers_are_only_on_hidden_questions_is_not_listed(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, when: timedelta | None, state: str
) -> None:
    # 보관한 질문·지운 질문의 답은 보이는 답이 아니다. API로는 마지막 보이는 답이 달린 질문을
    # 보관할 수 없으므로 질문 상태를 DB로 바꾼다.
    j = build_joined(aapi)
    await set_question_state(auth_db, j.season["questions"][0]["id"], state)
    if when is not None:
        clock.set(j.reveal + when)
        aapi.relogin(j.me)
    assert aapi.seasons_page(j.me.token) == {"seasons": [], "next_cursor": None}
    # 대조군: 보이는 질문에 남기면 나온다.
    aapi.answer(j.me, j.code, j.season["questions"][1]["id"], marker("보이는"))
    assert codes(listing(aapi, j.me)) == [j.code]


async def test_an_ownerless_season_i_answered_is_listed_as_a_joined_item(
    dapi: DeleteApi, auth_db: Any
) -> None:
    j = build_joined(dapi)
    dapi.delete_me(j.owner)
    row = await season_row(auth_db, j.season["id"])
    assert row is not None and row["owner_user_id"] is None, "남의 답이 있으니 주인 없는 시즌"
    for p in (j.me, j.p2):
        items = listing(dapi, p)
        assert [(s["invite_code"], s["is_owner"]) for s in items] == [(j.code, False)]
        assert_joined_season_item(items[0])
    assert dapi.seasons_page(j.stranger.token) == {"seasons": [], "next_cursor": None}


async def test_a_deleted_season_is_listed_for_neither_its_owner_nor_its_answerers(
    aapi: AnswerApi, auth_db: Any
) -> None:
    j = build_joined(aapi)
    aapi.answer(j.owner, j.code, j.season["questions"][0]["id"], marker("owner"))
    for p in (j.owner, j.me, j.p2):
        assert codes(listing(aapi, p)) == [j.code]  # 대조군
    await set_deleted_at(auth_db, j.season["id"], aapi.clock())
    for p in (j.owner, j.me, j.p2, j.stranger):
        assert aapi.seasons_page(p.token) == {"seasons": [], "next_cursor": None}


async def test_a_deleted_joined_season_does_not_count_for_next_cursor(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    older = build_joined(aapi)
    clock.advance(SEC)
    newer = aapi.new_season(older.owner, ["새 질문"])
    aapi.answer(older.me, newer["invite_code"], newer["questions"][0]["id"], marker("n"))
    assert codes(listing(aapi, older.me, limit=1)) == [newer["invite_code"], older.code]
    await set_deleted_at(auth_db, older.season["id"], aapi.clock())
    page = aapi.seasons_page(older.me.token, limit=1)
    assert codes(page["seasons"]) == [newer["invite_code"]]
    assert page["next_cursor"] is None


# ================================================================ 주인이면서 답한 시즌


def test_a_season_i_own_and_answered_is_listed_once_as_an_owned_item(aapi: AnswerApi) -> None:
    j = build_joined(aapi)
    q_before = j.season["questions"][0]["id"]
    aapi.answer(j.owner, j.code, q_before, marker("owner"))
    for limit in (None, 1):
        items = listing(aapi, j.owner, limit=limit)
        assert len(items) == 1, items
        [item] = items
        assert set(item) == OWNED_SEASON_ITEM_KEYS, sorted(item)
        assert_owned_season_item(item)
        assert item["is_owner"] is True
        assert item["stage"] == "before_reveal"
        detail = aapi.get_season(j.owner.token, j.season["id"])
        assert detail.status_code == 200, detail.text
        assert season_detail_part(item) == detail.json()["season"]


def test_an_owned_item_has_the_stored_question_texts_before_reveal(aapi: AnswerApi) -> None:
    j = build_joined(aapi)
    [item] = listing(aapi, j.owner)
    assert [q["text"] for q in item["questions"]] == j.q_texts
    assert item["theme"] == j.theme


def test_a_season_i_own_without_answers_or_nickname_is_an_owned_item(aapi: AnswerApi) -> None:
    owner = aapi.person()  # 닉네임 없음
    season = aapi.new_season(owner, ["혼자 질문"], visibility="private")
    [item] = listing(aapi, owner)
    assert set(item) == OWNED_SEASON_ITEM_KEYS, sorted(item)
    assert item["id"] == season["id"] and item["is_owner"] is True


# ================================================================ 답한 시즌 항목에 없는 것


@pytest.mark.parametrize(
    "delta",
    [
        pytest.param(None, id="now"),
        pytest.param(-ONE_US, id="1us-before-reveal"),
        pytest.param(timedelta(0), id="at-reveal"),
        pytest.param(PAST_AFTER, id="past"),
    ],
)
def test_a_joined_item_has_no_question_text_counts_ids_nicknames_or_bodies(
    aapi: AnswerApi, clock: FakeClock, delta: timedelta | None
) -> None:
    j = build_joined(aapi)
    if delta is not None:
        clock.set(j.reveal + delta)
        aapi.relogin(j.me)
    r = aapi.list_seasons(j.me.token)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["next_cursor"] is None
    [item] = body["seasons"]
    assert set(item) == JOINED_SEASON_ITEM_KEYS, sorted(item)
    text = blob(r)
    forbidden = {
        "after-reveal question text": j.q_texts[2],
        "before-reveal question text": j.q_texts[0],
        "second before-reveal question text": j.q_texts[1],
        "theme": j.theme,
        "other answer body": j.p2_body,
        "my answer body": j.my_body,
        "other nickname": j.p2.nickname,
        "owner nickname": j.owner.nickname,
        "my nickname": j.me.nickname,
        "season id": j.season["id"],
        "owner id": j.owner.user_id,
        "other id": j.p2.user_id,
        "my id": j.me.user_id,
        "my answer id": j.my_answer_id,
        "other answer id": j.p2_answer_id,
        **{f"question id {i}": q["id"] for i, q in enumerate(j.season["questions"])},
    }
    for label, value in forbidden.items():
        assert value is not None
        assert value not in text, label
        assert value.replace("-", "") not in text, label
    for key in ("questions", "people_count", "answer_count", "participants", "owner_nickname"):
        assert key not in item, key


# ================================================================ stage


@pytest.mark.parametrize(
    ("delta", "stage"),
    [
        pytest.param(-ONE_US, "before_reveal", id="1us-before-reveal"),
        pytest.param(timedelta(0), "revealed", id="at-reveal"),
        pytest.param(PAST_AFTER - ONE_US, "revealed", id="1us-before-14-days"),
        pytest.param(PAST_AFTER, "past", id="at-14-days"),
        pytest.param(PAST_AFTER + DAY, "past", id="after-14-days"),
    ],
)
def test_stage_follows_reveal_at_and_the_14_day_line_for_both_item_shapes(
    aapi: AnswerApi, clock: FakeClock, delta: timedelta, stage: str
) -> None:
    j = build_joined(aapi)
    clock.set(j.reveal + delta)
    for p in (j.owner, j.me):
        aapi.relogin(p)
    [owned] = listing(aapi, j.owner)
    [joined] = listing(aapi, j.me)
    assert owned["is_owner"] is True and joined["is_owner"] is False
    assert (owned["stage"], joined["stage"]) == (stage, stage)
    assert set(joined) == JOINED_SEASON_ITEM_KEYS


@pytest.mark.parametrize(
    ("before_reveal", "stage"),
    [
        pytest.param(DAY, "revealed", id="1-day-before-reveal"),
        pytest.param(ONE_US, "revealed", id="1us-before-reveal"),
    ],
)
async def test_a_fixed_season_is_revealed_even_before_reveal_at_for_both_item_shapes(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, before_reveal: timedelta, stage: str
) -> None:
    j = build_joined(aapi)
    clock.set(j.reveal - before_reveal)
    for p in (j.owner, j.me):
        aapi.relogin(p)
    assert [s["stage"] for s in listing(aapi, j.me)] == ["before_reveal"]  # 대조군
    await mark_fixed(auth_db, j.season["id"], clock())
    [owned] = listing(aapi, j.owner)
    [joined] = listing(aapi, j.me)
    assert (owned["stage"], joined["stage"]) == (stage, stage)


async def test_a_fixed_season_is_past_from_reveal_at_plus_14_days(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    j = build_joined(aapi)
    await mark_fixed(auth_db, j.season["id"], j.reveal - DAY)
    # 세션은 30일 유효해 공개 + 14일(만든 지 16일)에도 같은 토큰을 쓴다.
    for delta, stage in ((PAST_AFTER - ONE_US, "revealed"), (PAST_AFTER, "past")):
        clock.set(j.reveal + delta)
        [owned] = listing(aapi, j.owner)
        [joined] = listing(aapi, j.me)
        assert (owned["stage"], joined["stage"]) == (stage, stage), delta


# ================================================================ 정렬과 페이지


@dataclass
class Mixed:
    me: Person
    expected: list[tuple[str, bool, str]] = field(default_factory=list)  # (코드, 주인?, id)


async def build_mixed(aapi: AnswerApi, make: Factory, auth_db: Any) -> Mixed:
    """주인 시즌과 답한 시즌을 같은 `created_at` 묶음에 섞는다. 넣지 않을 시즌도 섞는다."""
    me = aapi.person(nick("섞"))
    other = aapi.person(nick("딴"))
    base = datetime(2031, 1, 1, tzinfo=UTC)
    me_obj, other_obj = owner_obj(me.user_id), owner_obj(other.user_id)
    included: list[tuple[Any, bool]] = []

    async def season(owner: Any, at: datetime, *, my_answers: int, others: int) -> Any:
        row = await make.season(owner, created_at=at, title=f"섞인 {secrets.token_hex(3)}")
        qs = [await make.question(row, position=p, text=f"질문 {p}") for p in (1, 2, 3)]
        for q in qs[:my_answers]:
            await make.answer(q, user=owner_obj(me.user_id), nickname=me.nickname or "나")
        if others:
            await insert_answers(
                auth_db,
                [{"question_id": str(q.id), "created_at": at} for q in qs for _ in range(others)],
            )
        return row

    for t, plan in enumerate(
        [
            # 같은 created_at 묶음마다 주인·답한·주인 없는 답한·빠질 시즌을 섞는다.
            [("own", 0, 2), ("joined", 1, 1), ("own", 2, 0), ("other", 0, 2), ("ownerless", 1, 0)],
            [("joined", 3, 2), ("own", 3, 1), ("deleted-joined", 1, 0), ("joined", 1, 0)],
            [("own", 0, 0), ("deleted-own", 0, 0), ("joined", 2, 2), ("own", 1, 0)],
            [("other", 0, 3), ("joined", 1, 3)],
        ]
    ):
        at = base + t * SEC
        for kind, mine, others in plan:
            owner = {
                "own": me_obj,
                "deleted-own": me_obj,
                "joined": other_obj,
                "deleted-joined": other_obj,
                "other": other_obj,
                "ownerless": owner_obj(None),
            }[kind]
            row = await season(owner, at, my_answers=mine, others=others)
            if kind.startswith("deleted"):
                await set_deleted_at(auth_db, str(row.id), aapi.clock())
            elif kind in ("own", "joined", "ownerless"):
                included.append((row, kind == "own"))
    ordered = sorted(included, key=lambda x: (-x[0].created_at.timestamp(), str(x[0].id)))
    return Mixed(
        me=me,
        expected=[(display(r.invite_code), own, str(r.id)) for r, own in ordered],
    )


def as_tuples(items: list[dict[str, Any]], ids: dict[str, str]) -> list[tuple[str, bool, str]]:
    out: list[tuple[str, bool, str]] = []
    for s in items:
        # 답한 시즌 항목에는 id가 없으므로 코드로 만든 시즌의 id를 찾아 붙인다.
        out.append((s["invite_code"], s["is_owner"], s.get("id") or ids[s["invite_code"]]))
    return out


@pytest.mark.parametrize("limit", [None, 1, 2, 3, 4, 50], ids=lambda v: f"limit-{v}")
async def test_owned_and_joined_seasons_are_merged_by_created_at_descending_then_id(
    aapi: AnswerApi, make: Factory, auth_db: Any, limit: int | None
) -> None:
    m = await build_mixed(aapi, make, auth_db)
    ids = {code: sid for code, _, sid in m.expected}
    got = as_tuples(listing(aapi, m.me, limit=limit), ids)
    assert got == m.expected
    for s in listing(aapi, m.me, limit=limit):
        if s["is_owner"]:
            assert s["id"] == ids[s["invite_code"]]


async def test_following_next_cursor_over_mixed_items_has_no_duplicates_or_gaps(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    m = await build_mixed(aapi, make, auth_db)
    want = [c for c, _, _ in m.expected]
    for limit in (1, 2, 3, 5, 7):
        seen: list[str] = []
        cursor: str | None = None
        pages = 0
        while True:
            page = aapi.seasons_page(m.me.token, limit=limit, cursor=cursor)
            assert len(page["seasons"]) <= limit
            seen.extend(codes(page["seasons"]))
            cursor = page["next_cursor"]
            pages += 1
            if cursor is None:
                break
            assert len(page["seasons"]) == limit, "다음 커서가 있는 페이지는 꽉 차 있다"
        assert seen == want, limit
        assert pages == -(-len(want) // limit), (limit, pages)


@pytest.mark.parametrize(
    ("limit", "sizes"),
    [
        pytest.param(4, [4], id="limit-4-exact"),
        pytest.param(2, [2, 2], id="limit-2-exact"),
        pytest.param(3, [3, 1], id="limit-3"),
    ],
)
async def test_the_last_page_with_exactly_limit_mixed_items_has_a_null_next_cursor(
    aapi: AnswerApi, make: Factory, limit: int, sizes: list[int]
) -> None:
    me = aapi.person(nick("끝"))
    other = aapi.person(nick("딴"))
    base = datetime(2031, 2, 1, tzinfo=UTC)
    for i, own in enumerate([True, False, True, False]):
        row = await make.season(
            owner_obj(me.user_id if own else other.user_id), created_at=base + i * SEC
        )
        if not own:
            q = await make.question(row)
            await make.answer(q, user=owner_obj(me.user_id), nickname=me.nickname or "나")
    got: list[int] = []
    cursor: str | None = None
    while True:
        page = aapi.seasons_page(me.token, limit=limit, cursor=cursor)
        got.append(len(page["seasons"]))
        cursor = page["next_cursor"]
        if cursor is None:
            break
        assert len(got) < 10
    assert got == sizes


# ================================================================ 쿼리 수


@pytest.mark.parametrize(
    ("owned", "joined"),
    [
        pytest.param(30, 0, id="owned-only"),
        pytest.param(0, 30, id="joined-only"),
        pytest.param(15, 15, id="mixed"),
        pytest.param(1, 1, id="one-each"),
    ],
)
async def test_listing_owned_and_joined_seasons_takes_at_most_4_queries_per_page(
    aapi: AnswerApi, make: Factory, auth_db: Any, owned: int, joined: int
) -> None:
    me = aapi.person(nick("셈"))
    other = aapi.person(nick("딴"))
    base = datetime(2031, 1, 1, tzinfo=UTC)
    for i in range(owned + joined):
        own = i % 2 == 0 if owned and joined else owned > 0
        row = await make.season(
            owner_obj(me.user_id if own else other.user_id), created_at=base + (i // 3) * SEC
        )
        qs = [await make.question(row, position=p, text=f"질문 {p}") for p in (1, 2, 3)]
        rows: list[dict[str, Any]] = [
            {"question_id": str(q.id), "created_at": base} for q in qs for _ in range(3)
        ]
        rows += [{"question_id": str(q.id), "created_at": base, "user_id": me.user_id} for q in qs]
        await insert_answers(auth_db, rows)
    total = owned + joined

    def within(label: str, **kw: Any) -> dict[str, Any]:
        with count_queries() as captured:
            r = aapi.list_seasons(me.token, **kw)
        assert r.status_code == 200, (label, r.text)
        assert len(captured) <= CAP_SEASONS, (
            f"{label}: 쿼리 {len(captured)}개 > 상한 {CAP_SEASONS}\n"
            + "\n---\n".join(c.statement for c in captured)
        )
        body: dict[str, Any] = r.json()
        return body

    first = within("default")
    assert len(first["seasons"]) == min(total, 20)
    assert len(within("limit=50", limit=50)["seasons"]) == min(total, 50)
    within("limit=1", limit=1)
    if first["next_cursor"] is not None:
        within("second page", cursor=first["next_cursor"])
    assert len(listing(aapi, me, limit=50)) == total


# ================================================================ 성질


OWNERS = ("me", "other", "none")
WHO = ("me", "other")
REVEALS = {"future": 2 * DAY, "revealed": -DAY, "past": -(PAST_AFTER + DAY)}


@dataclass
class Plan:
    owner: str
    created: int
    deleted: bool
    reveal: str
    fixed: bool
    answers: list[tuple[int, str, bool]]  # (질문 번호, 쓴 사람, 나만 보기)


@st.composite
def plans(draw: st.DrawFn) -> Plan:
    raw = draw(
        st.lists(st.tuples(st.integers(0, 1), st.sampled_from(WHO), st.booleans()), max_size=4)
    )
    seen: set[tuple[int, str]] = set()
    answers = []
    for q, who, private in raw:
        if (q, who) in seen:
            continue
        seen.add((q, who))
        answers.append((q, who, private))
    return Plan(
        owner=draw(st.sampled_from(OWNERS)),
        created=draw(st.integers(0, 2)),
        deleted=draw(st.booleans()),
        reveal=draw(st.sampled_from(sorted(REVEALS))),
        fixed=draw(st.booleans()),
        answers=answers,
    )


def seed_plans(url: str, now: datetime, items: list[Plan], ids: dict[str, str]) -> list[Any]:
    """계획대로 시즌·질문·답을 DB에 넣는다. (id, code, created_at, plan) 목록을 돌려준다."""
    from sqlalchemy import insert

    # isort: split
    from app.db.models import Answer, Question, Season
    from app.db.session import create_engine

    out: list[Any] = []
    base = datetime(2031, 6, 1, tzinfo=UTC)

    async def go() -> None:
        eng = create_engine(url)
        try:
            async with eng.begin() as conn:
                for plan in items:
                    sid = uuid.uuid4()
                    code = random_invite_code()
                    created = base + plan.created * SEC
                    await conn.execute(
                        insert(Season).values(
                            id=sid,
                            owner_user_id=(
                                uuid.UUID(ids[plan.owner]) if plan.owner != "none" else None
                            ),
                            title=f"성질 {sid.hex[:6]}",
                            theme=None,
                            reveal_at=now + REVEALS[plan.reveal],
                            invite_code=code,
                            created_at=created,
                            deleted_at=now - DAY if plan.deleted else None,
                            roster_fixed_at=now - 2 * DAY if plan.fixed else None,
                        )
                    )
                    qids = [uuid.uuid4(), uuid.uuid4()]
                    for pos, qid in enumerate(qids, start=1):
                        await conn.execute(
                            insert(Question).values(
                                id=qid,
                                season_id=sid,
                                text=f"질문 {pos}",
                                position=pos,
                                answer_phase=BEFORE,
                                zone="present",  # #295: 공개 전 질문 행은 구역이 있어야 한다
                            )
                        )
                    for n, (q, who, private) in enumerate(plan.answers):
                        await conn.execute(
                            insert(Answer).values(
                                id=uuid.uuid4(),
                                question_id=qids[q],
                                author_nickname=f"닉{who}",
                                user_id=uuid.UUID(ids[who]),
                                body=f"성질 답 {n}",
                                is_private=private,
                                created_at=created + n * timedelta(microseconds=1),
                            )
                        )
                    out.append((sid, code, created, plan))
        finally:
            await eng.dispose()

    asyncio.run(go())
    return out


def expected_stage(plan: Plan) -> str:
    offset = REVEALS[plan.reveal]  # reveal_at - now
    revealed = plan.fixed or offset <= timedelta(0)
    if not revealed:
        return "before_reveal"
    return "past" if -offset >= PAST_AFTER else "revealed"


def test_the_list_is_my_owned_and_answered_seasons_minus_deleted_ones_for_any_arrangement(
    aapi: AnswerApi, migrated: str
) -> None:
    other = aapi.person(nick("성딴"))

    @given(items=st.lists(plans(), max_size=6), limit=st.integers(1, 4))
    @settings(
        max_examples=30,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(items: list[Plan], limit: int) -> None:
        me = aapi.person(nick("성"))
        now = aapi.clock()
        seeded = seed_plans(migrated, now, items, {"me": me.user_id, "other": other.user_id})
        want = [
            (sid, code, created, plan)
            for sid, code, created, plan in seeded
            if not plan.deleted
            and (
                plan.owner == "me"
                or any(who == "me" and not private for _, who, private in plan.answers)
            )
        ]
        want.sort(key=lambda x: (-x[2].timestamp(), str(x[0])))
        got = listing(aapi, me, limit=limit)
        assert [s["invite_code"] for s in got] == [display(c) for _, c, _, _ in want]
        for s, (sid, _, _, plan) in zip(got, want, strict=True):
            assert s["is_owner"] is (plan.owner == "me")
            if plan.owner == "me":
                assert s["id"] == str(sid)
            else:
                assert set(s) == JOINED_SEASON_ITEM_KEYS
            assert s["stage"] == expected_stage(plan), (plan, s)

    check()
