"""계약: `docs/architecture/contracts/notifications.md`(#872) "줄의 규칙", 목록, "경계".

줄이 생기는 조건과 생기지 않는 조건, 차례, 90일과 100줄, `is_new`, 응답 모양.
지우기는 `test_notices_dismiss.py`, 점은 `test_notices_dot.py`가 본다.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.ext.asyncio import create_async_engine

# isort: split
from tests.acceptance.support import dump_database, instant
from tests.acceptance.support_answers import Person
from tests.acceptance.support_comments import (
    ONE_US,
    CommentWorld,
    build_comment_world,
    set_column,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_notices import (
    KEEP,
    NoticeApi,
    add_comment,
    as_notice_api,
    comment_row,
    execute,
    fetch,
    newcomer,
    revealed_row,
    season_comment_rows,
    seed_seasons,
)
from tests.acceptance.support_season_manage import Manage
from tests.acceptance.support_visible import force_private, set_deleted_at, set_question_state
from tests.acceptance.support_web import WebApi, WebAppFactory

HOUR = timedelta(hours=1)
HIDDEN_STATES = ["archived", "deleted"]


@pytest.fixture
def napi(web: WebApi) -> NoticeApi:
    return as_notice_api(web)


@pytest.fixture
def w(napi: NoticeApi) -> CommentWorld:
    return build_comment_world(napi)


def later(w: CommentWorld, when: Any, *people: Person) -> None:
    """시계를 옮기고 그 사람들의 세션을 새로 받는다(세션은 30일)."""
    w.api.clock.set(when - HOUR)
    for p in people:
        w.api.relogin(p)
    w.api.clock.set(when)


# ================================================================ 공개됨 줄


def test_the_revealed_row_appears_exactly_at_reveal_at(napi: NoticeApi, w: CommentWorld) -> None:
    w.open(w.reveal - ONE_US)
    for p in w.people():
        assert napi.rows(p) == []
    w.open()
    for p in (w.owner, w.a, w.b):
        [row] = napi.rows(p)
        assert instant(row.pop("at")) == w.reveal
        assert row == {
            "kind": "revealed",
            "is_new": True,
            "season_id": w.season_id,
            "season_title": w.season["title"],
            "invite_code": w.code,
        }
    assert napi.rows(w.stranger) == []


async def test_a_season_fixed_before_reveal_at_already_has_its_rows(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    """공개된 시즌 = `clock() >= reveal_at` 또는 고정된 시즌."""
    now = w.reveal - HOUR
    w.open(now)
    await add_comment(auth_db, w.a1, w.b, now - ONE_US)
    assert napi.rows(w.a) == []
    await set_column(auth_db, "seasons", "roster_fixed_at", w.season_id, now)
    rows = napi.rows(w.a)
    assert [r["kind"] for r in rows] == ["revealed", "comment"]
    assert instant(rows[0]["at"]) == w.reveal


@pytest.mark.parametrize(
    ("offset", "there"),
    [(-ONE_US, True), (timedelta(0), False), (ONE_US, False)],
    ids=["1us-before", "at-reveal", "1us-after"],
)
async def test_only_an_answer_left_before_reveal_at_gives_a_participant_the_revealed_row(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, offset: timedelta, there: bool
) -> None:
    p, answer = newcomer(w)
    await set_column(auth_db, "answers", "created_at", answer, w.reveal + offset)
    w.open(w.reveal + HOUR)
    assert (revealed_row(napi.rows(p), w.season_id) is not None) is there


def test_a_first_answer_after_reveal_gives_no_revealed_row_but_the_owner_has_one(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal + HOUR)
    napi.answer(w.stranger, w.code, w.q3, "공개 뒤 첫 답")
    napi.answer(w.owner, w.code, w.q3, "주인의 공개 뒤 첫 답")
    assert napi.rows(w.stranger) == []
    assert revealed_row(napi.rows(w.owner), w.season_id) is not None
    # 공개 뒤에 온 사람도 자기 답에 온 한마디의 줄은 받는다
    mine = napi.answers_all(w.stranger, w.code, question_id=w.q3)
    answer = next(a["id"] for a in mine if a["is_mine"])
    napi.write(w.b, answer, "반가워요")
    assert [r["kind"] for r in napi.rows(w.stranger)] == ["comment"]


@pytest.mark.parametrize("state", ["private", *HIDDEN_STATES])
async def test_only_private_or_hidden_question_answers_give_no_revealed_row_unless_the_owner(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    p, answer = newcomer(w)
    napi.answer(w.owner, w.code, w.q3, "주인의 답")
    if state == "private":
        await force_private(auth_db, answer)
    else:
        await set_question_state(auth_db, w.q3, state)
    w.open()
    assert revealed_row(napi.rows(p), w.season_id) is None
    assert revealed_row(napi.rows(w.owner), w.season_id) is not None
    # 공개 뒤에 남긴 보이는 답이 있어도, 공개 전에 남긴 보이는 답이 없으면 줄이 없다
    napi.answer(p, w.code, w.q2, "공개 뒤 보이는 답")
    assert revealed_row(napi.rows(p), w.season_id) is None
    # 목록을 부른 때의 상태로 정한다: 다시 보이면 줄이 있다
    if state == "private":
        await set_column(auth_db, "answers", "is_private", answer, False)
    else:
        await set_question_state(auth_db, w.q3, "visible")
    assert revealed_row(napi.rows(p), w.season_id) is not None


def test_the_revealed_row_is_new_until_that_account_has_seen_the_reveal(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open()
    assert napi.reveal_seen(w.a.token, w.code).status_code == 201
    for p, new in ((w.a, False), (w.b, True), (w.owner, True)):
        row = revealed_row(napi.rows(p), w.season_id)
        assert row is not None and row["is_new"] is new


# ================================================================ 한마디 줄


def test_a_comment_row_has_exactly_the_contract_values(napi: NoticeApi, w: CommentWorld) -> None:
    w.open(w.reveal + HOUR)
    made = napi.write(w.b, w.a1, "한마디")
    row = comment_row(napi.rows(w.a), w.a1)
    assert row == {
        "kind": "comment",
        "at": row["at"] if row else None,
        "is_new": True,
        "season_id": w.season_id,
        "season_title": w.season["title"],
        "answer_id": w.a1,
        "question_text": "질문 하나",
        "author_nickname": w.b.nickname,
        "author_icon": w.b.icon,
        "has_other_authors": False,
    }
    assert instant(row["at"]) == instant(made["created_at"]) == w.reveal + HOUR
    for p in (w.owner, w.b, w.c, w.stranger):
        assert season_comment_rows(napi.rows(p), w.season_id) == [], "남의 줄은 오지 않는다"


def test_three_comments_on_one_answer_make_one_row_with_the_last_time_and_face(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal + HOUR)
    for p in (w.c, w.b, w.owner):
        napi.write_spaced(p, w.a1, "하나씩")
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [w.a1]
    row = comment_row(napi.rows(w.a), w.a1)
    assert row is not None
    assert instant(row["at"]) == napi.clock()
    assert (row["author_nickname"], row["author_icon"]) == (w.owner.nickname, w.owner.icon)
    assert row["has_other_authors"] is True


async def test_of_comments_at_the_same_time_the_largest_id_is_the_last(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    at = w.reveal + HOUR
    w.open(at)
    low, high = sorted(str(uuid.uuid4()) for _ in range(2))
    for answer, first, second in ((w.a1, w.b, w.c), (w.answers["a2"], w.c, w.b)):
        # 큰 id를 먼저 넣는다: 넣은 차례가 아니라 id로 정한다
        await execute(auth_db, "DELETE FROM comments")
        await add_comment(auth_db, answer, second, at, comment_id=high)
        await add_comment(auth_db, answer, first, at, comment_id=low)
        row = comment_row(napi.rows(w.a), answer)
        assert row is not None and row["author_nickname"] == second.nickname


def test_rows_of_two_answers_are_newest_first_and_a_new_comment_lifts_its_row(
    napi: NoticeApi, w: CommentWorld
) -> None:
    a1, a2 = w.a1, w.answers["a2"]
    w.open(w.reveal + HOUR)
    napi.write_spaced(w.b, a1, "앞")
    napi.write_spaced(w.b, a2, "뒤")
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [a2, a1]
    napi.write_spaced(w.c, a1, "다시 앞")
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [a1, a2]


def test_my_own_comment_makes_no_row_and_changes_nothing_in_an_existing_row(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal + HOUR)
    napi.write_spaced(w.a, w.a1, "내가 내 답에")
    assert comment_row(napi.rows(w.a), w.a1) is None
    napi.write_spaced(w.b, w.a1, "남이")
    before = comment_row(napi.rows(w.a), w.a1)
    assert before is not None and before["has_other_authors"] is False
    napi.write_spaced(w.a, w.a1, "또 내가")
    assert comment_row(napi.rows(w.a), w.a1) == before


def test_hiding_falls_back_to_the_previous_comment_and_showing_brings_the_row_back(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal + HOUR)
    one = napi.write_spaced(w.b, w.a1, "앞")
    only_one = comment_row(napi.rows(w.a), w.a1)
    two = napi.write_spaced(w.c, w.a1, "뒤")
    both = comment_row(napi.rows(w.a), w.a1)
    assert both is not None and both["has_other_authors"] is True
    napi.hide(w.a, two["id"], True)
    assert comment_row(napi.rows(w.a), w.a1) == only_one
    napi.hide(w.a, one["id"], True)
    assert comment_row(napi.rows(w.a), w.a1) is None
    napi.hide(w.a, one["id"], False)
    assert comment_row(napi.rows(w.a), w.a1) == only_one
    napi.hide(w.a, two["id"], False)
    assert comment_row(napi.rows(w.a), w.a1) == both
    # 앞의 것을 숨기면 남은 사람은 하나다
    napi.hide(w.a, one["id"], True)
    row = comment_row(napi.rows(w.a), w.a1)
    assert row is not None and row["has_other_authors"] is False
    assert row["author_nickname"] == w.c.nickname


def test_when_the_author_deletes_the_comment_or_the_account_the_row_and_nickname_are_gone(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal + HOUR)
    a2 = w.answers["a2"]
    made = napi.write_spaced(w.b, w.a1, "지울 것")
    napi.write_spaced(w.c, a2, "계정을 지울 사람")
    assert napi.delete_comment(w.b.token, made["id"]).status_code == 204
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [a2]
    napi.delete_me(w.c)
    r = napi.notices(w.a.token)
    assert season_comment_rows(napi.rows(w.a), w.season_id) == []
    assert str(w.b.nickname) not in r.text and str(w.c.nickname) not in r.text


def test_the_row_shows_the_authors_current_nickname_and_icon(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal + HOUR)
    napi.write(w.b, w.a1, "이름을 바꿀 사람")
    nickname, icon = f"새{secrets.token_hex(3)}", fresh_icon()
    assert napi.put_nickname(w.b.token, {"nickname": nickname}).is_success
    assert napi.send("PUT", "/me/icon", bearer=w.b.token, json={"icon": icon}).is_success
    row = comment_row(napi.rows(w.a), w.a1)
    assert row is not None
    assert (row["author_nickname"], row["author_icon"]) == (nickname, icon)


async def test_the_row_shows_the_current_title_and_the_whole_question(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    longest = "가 나" * 66 + "끝?"
    assert len(longest) > 190
    await set_column(auth_db, "questions", "text", w.q1, longest)
    w.open(w.reveal + HOUR)
    napi.write(w.b, w.a1, "긴 질문의 답에")
    assert Manage(napi).rename(w.owner.token, w.season_id, {"title": "새 시즌 이름"}).is_success
    rows = napi.rows(w.a)
    assert [r["season_title"] for r in rows] == ["새 시즌 이름"] * 2
    assert rows[0]["question_text"] == longest


async def test_my_private_answer_keeps_its_row_while_i_can_still_view_the_season(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    p, answer = newcomer(w)
    second = napi.answer(p, w.code, w.q2, "다른 보이는 답")["id"]
    own = napi.answer(w.owner, w.code, w.q3, "주인의 답")["id"]
    w.open(w.reveal + HOUR)
    for target in (answer, own):
        napi.write(w.b, target, "한마디")
    napi.set_private(p, answer, True)
    assert season_comment_rows(napi.rows(p), w.season_id) == [answer]
    # 보이는 답이 0개가 되면 그 시즌의 한마디 줄이 없다. 시즌 주인에게는 있다
    await force_private(auth_db, second)
    assert napi.get_comments(p.token, answer).status_code == 403
    assert napi.rows(p) == []
    await force_private(auth_db, own)
    assert season_comment_rows(napi.rows(w.owner), w.season_id) == [own]


@pytest.mark.parametrize("state", HIDDEN_STATES)
async def test_a_hidden_question_has_no_comment_row_until_it_is_visible_again(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    w.open(w.reveal + HOUR)
    napi.write(w.b, w.a1, "질문이 사라질 답에")
    before = napi.rows(w.a)
    await set_question_state(auth_db, w.q1, state)
    assert [r["kind"] for r in napi.rows(w.a)] == ["revealed"], "다른 보이는 답이 남아 있다"
    await set_question_state(auth_db, w.q1, "visible")
    assert napi.rows(w.a) == before


# ================================================================ 두 종류의 시즌 조건


async def test_a_deleted_season_has_no_rows_of_either_kind(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open(w.reveal + HOUR)
    napi.write(w.b, w.a1, "지울 시즌")
    before = napi.rows(w.a)
    assert len(before) == 2
    await set_deleted_at(auth_db, w.season_id, napi.clock())
    for p in w.people():
        assert napi.rows(p) == []
    await set_deleted_at(auth_db, w.season_id, None)
    assert napi.rows(w.a) == before


async def test_solo_closed_past_and_ownerless_seasons_follow_the_same_rules(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    assert Manage(napi).close(w.owner.token, w.season_id).is_success
    w.open(w.past_at + HOUR)
    napi.write(w.b, w.a1, "지난 시즌에 온 한마디")
    before = napi.rows(w.a)
    assert [r["kind"] for r in before] == ["comment", "revealed"]
    await set_column(auth_db, "seasons", "visibility", w.season_id, "private")
    assert napi.rows(w.a) == before
    napi.delete_me(w.owner)
    assert napi.rows(w.a) == before


# ================================================================ 90일


@pytest.mark.parametrize(
    ("age", "there"),
    [(KEEP - ONE_US, True), (KEEP, False), (KEEP + ONE_US, False)],
    ids=["1us-short", "exactly-90-days", "1us-over"],
)
async def test_a_row_disappears_at_exactly_90_days(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, age: timedelta, there: bool
) -> None:
    now = w.reveal + age
    later(w, now, w.a)
    assert (revealed_row(napi.rows(w.a), w.season_id) is not None) is there
    await add_comment(auth_db, w.a1, w.b, now - age)
    assert (comment_row(napi.rows(w.a), w.a1) is not None) is there


async def test_only_the_last_comment_has_to_be_within_90_days_and_older_authors_still_count(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = w.reveal + KEEP + timedelta(days=5)
    later(w, now, w.a)
    await add_comment(auth_db, w.a1, w.c, now - KEEP - HOUR)
    assert napi.rows(w.a) == []
    fresh = await add_comment(auth_db, w.a1, w.b, now - HOUR)
    [row] = napi.rows(w.a)
    assert (row["author_nickname"], row["has_other_authors"]) == (w.b.nickname, True)
    # 최근 것을 숨기면 마지막 한마디가 90일 밖이라 줄이 없다
    await set_column(auth_db, "comments", "is_hidden", fresh, True)
    assert napi.rows(w.a) == []


@pytest.fixture
async def new_york_api(
    auth_db: Any, database_url: str, web_app_factory: WebAppFactory
) -> AsyncIterator[NoticeApi]:
    """DB의 기본 시간대가 `America/New_York`일 때 띄운 앱. 끝나면 시간대를 되돌린다."""
    [db] = await fetch(auth_db, "SELECT quote_ident(current_database()) AS name")
    await execute(auth_db, f"ALTER DATABASE {db['name']} SET timezone TO 'America/New_York'")
    try:
        # 새로 여는 연결이 정말 그 시간대인지 앱의 엔진 도우미 없이 본다
        plain = create_async_engine(database_url)
        try:
            [zone] = await fetch(plain, "SELECT current_setting('TimeZone') AS name")
        finally:
            await plain.dispose()
        assert zone["name"] == "America/New_York"
        yield as_notice_api(web_app_factory())
    finally:
        await execute(auth_db, f"ALTER DATABASE {db['name']} RESET timezone")
        await auth_db.dispose()  # 그 사이에 열린 연결은 뉴욕 시간대로 남는다


@pytest.mark.parametrize("kind", ["revealed", "comment"])
@pytest.mark.parametrize(
    "now",
    [datetime(2031, 12, 15, 12, tzinfo=UTC), datetime(2032, 5, 1, 12, tzinfo=UTC)],
    ids=["summer-time-ended", "summer-time-began"],
)
@pytest.mark.parametrize(
    ("age", "there"), [(KEEP - ONE_US, True), (KEEP, False)], ids=["1us-short", "exactly-90-days"]
)
async def test_90_days_are_2160_hours_even_when_summer_time_changes_in_between(
    new_york_api: NoticeApi,
    auth_db: Any,
    sessionmaker: Any,
    kind: str,
    now: datetime,
    age: timedelta,
    there: bool,
) -> None:
    """뉴욕의 서머타임은 2031-11-02에 끝나고 2032-03-14에 시작한다. 목록과 점이 같은 경계를 쓴다."""
    assert timedelta(hours=2160) == KEEP
    new_york = ZoneInfo("America/New_York")
    at = now - age
    assert at.astimezone(new_york).utcoffset() != now.astimezone(new_york).utcoffset()
    api = new_york_api
    api.clock.set(now - HOUR)
    me, author = (api.person(f"뉴욕{secrets.token_hex(3)}") for _ in range(2))
    # 한마디를 볼 때는 공개를 하루 앞에 두어 공개됨 줄이 90일 밖에 있게 한다
    reveal = at if kind == "revealed" else at - timedelta(days=1)
    _, [answer] = await seed_seasons(sessionmaker, me, author, [reveal], comments=False)
    if kind == "comment":
        await add_comment(auth_db, answer, author, at)
    api.clock.set(now)
    shown = [r["kind"] for r in api.rows(me)]
    assert (shown, api.has_new(me)) == (([kind], True) if there else ([], False))


# ================================================================ 차례와 100줄


async def test_rows_at_the_same_time_are_revealed_first_then_by_target_id(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, sessionmaker: Any
) -> None:
    seasons, answers = await seed_seasons(
        sessionmaker, w.stranger, w.b, [w.reveal] * 6, comments=False
    )
    for answer in answers:
        await add_comment(auth_db, answer, w.b, w.reveal)
    w.open(w.reveal + HOUR)
    rows = napi.rows(w.stranger)
    assert [r["kind"] for r in rows] == ["revealed"] * 6 + ["comment"] * 6
    assert [r["season_id"] for r in rows[:6]] == sorted(seasons)
    assert [r["answer_id"] for r in rows[6:]] == sorted(answers)
    assert napi.rows(w.stranger) == rows, "부를 때마다 같은 차례다"


async def test_of_101_rows_the_oldest_is_left_out_whichever_kind_it_is(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, sessionmaker: Any
) -> None:
    me = w.stranger
    reveals = [w.reveal + i * timedelta(hours=3) for i in range(50)]
    seasons, answers = await seed_seasons(sessionmaker, me, w.b, reveals, comments=True)
    w.open(reveals[-1] + timedelta(hours=2))
    assert len(napi.rows(me)) == 100
    # 101번째: 가장 이른 줄(첫 시즌의 공개됨)이 빠진다
    [extra], _ = await seed_seasons(
        sessionmaker, me, w.b, [reveals[0] + timedelta(hours=2)], comments=False
    )
    rows = napi.rows(me)
    assert len(rows) == 100
    assert revealed_row(rows, extra) is not None
    assert revealed_row(rows, seasons[0]) is None and comment_row(rows, answers[0]) is not None
    # 102번째: 다음으로 이른 줄(첫 시즌의 한마디)이 빠진다
    await seed_seasons(sessionmaker, me, w.b, [reveals[-1] + HOUR], comments=False)
    rows = napi.rows(me)
    assert len(rows) == 100
    assert comment_row(rows, answers[0]) is None and revealed_row(rows, extra) is not None


async def test_when_the_100_row_cut_falls_in_one_moment_the_order_decides_which_rows_stay(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, sessionmaker: Any
) -> None:
    """차례를 매긴 뒤 앞의 100개다: 같은 시각이면 공개됨 먼저, 그다음 대상 id 오름차순."""
    me = w.stranger
    tied, answers = await seed_seasons(sessionmaker, me, w.b, [w.reveal] * 10, comments=False)
    for answer in answers:
        await add_comment(auth_db, answer, w.b, w.reveal)
    later_reveals = [w.reveal + (i + 1) * timedelta(minutes=1) for i in range(95)]
    w.open(w.reveal + 3 * HOUR)

    # 뒤의 줄 85개 + 같은 시각의 공개됨 10개 + 같은 시각의 한마디 10개 가운데 5개
    await seed_seasons(sessionmaker, me, w.b, later_reveals[:85], comments=False)
    rows = napi.rows(me)
    assert len(rows) == 100
    assert [r["season_id"] for r in rows[85:95]] == sorted(tied)
    assert [r.get("answer_id") for r in rows[95:]] == sorted(answers)[:5]

    # 뒤의 줄 95개 + 같은 시각의 공개됨 10개 가운데 5개. 한마디는 모두 밀려난다
    await seed_seasons(sessionmaker, me, w.b, later_reveals[85:], comments=False)
    rows = napi.rows(me)
    assert len(rows) == 100
    assert [r["kind"] for r in rows] == ["revealed"] * 100
    assert [r["season_id"] for r in rows[95:]] == sorted(tied)[:5]


# ================================================================ 새는 것과 바꾸지 않는 것


def test_before_reveal_other_peoples_answers_never_change_my_list_or_dot(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal - HOUR)
    people = (w.owner, w.a, w.stranger)

    def shown() -> list[tuple[Any, bool]]:
        return [(napi.rows(p), napi.has_new(p)) for p in people]

    before = shown()
    assert before == [([], False)] * 3
    made = napi.answer(w.b, w.code, w.q3, "새 답")["id"]
    assert shown() == before
    assert napi.patch_answer(w.b.token, made, {"body": "고친 답"}).is_success
    assert shown() == before
    assert napi.delete_answer(w.b.token, made).status_code == 204
    assert shown() == before


async def test_reading_the_list_or_dot_changes_nothing_and_ignores_the_query_string(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open(w.reveal + HOUR)
    napi.write(w.b, w.a1, "한마디")
    before = await dump_database(auth_db)
    first = napi.page(w.a)
    for query in (f"?user_id={w.b.user_id}", "?limit=1", "?limit=abc&cursor=x", "?at="):
        r = napi.notices(w.a.token, query)
        assert (r.status_code, r.json()) == (200, first), query
    assert napi.has_new(w.a) is True
    assert napi.comments_ok(w.a, w.a1)
    assert await dump_database(auth_db) == before


def test_generated_at_is_the_clock_with_microseconds(napi: NoticeApi, w: CommentWorld) -> None:
    w.open(w.reveal + timedelta(microseconds=123456))
    assert "123456" in napi.page(w.a)["generated_at"]
    w.open(w.reveal + ONE_US)
    assert instant(napi.page(w.a)["generated_at"]) == w.reveal + ONE_US


def test_an_account_with_nothing_gets_an_empty_list_and_no_dot(napi: NoticeApi) -> None:
    for p in (napi.person(), napi.person(f"새{secrets.token_hex(3)}")):
        assert napi.rows(p) == []
        assert napi.has_new(p) is False
