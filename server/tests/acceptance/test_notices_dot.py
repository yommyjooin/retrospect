"""계약: `docs/architecture/contracts/notifications.md`(#872) "`GET /me/notices/dot`",
"`POST /me/notices/opened`", "`POST /answers/{answer_id}/comments/seen`".

"연 시각"은 단추의 점만, "본 시각"은 줄의 `is_new`를 바꾼다. 둘은 따로다.
"""

from __future__ import annotations

import uuid
from datetime import timedelta, timezone
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import assert_error, comparable
from tests.acceptance.support_comments import (
    ONE_US,
    CommentWorld,
    build_comment_world,
    set_column,
)
from tests.acceptance.support_notices import (
    KEEP,
    NOT_AWARE_TIMES,
    NOT_OBJECTS,
    NoticeApi,
    add_comment,
    as_notice_api,
    comment_row,
    execute,
    iso,
    newcomer,
    notice_state,
    revealed_row,
    seed_seasons,
    seen_at,
)
from tests.acceptance.support_visible import force_private, set_deleted_at, set_question_state
from tests.acceptance.support_web import WebApi

HOUR = timedelta(hours=1)


@pytest.fixture
def napi(web: WebApi) -> NoticeApi:
    return as_notice_api(web)


@pytest.fixture
def w(napi: NoticeApi) -> CommentWorld:
    """공개 1시간 뒤. `a`는 연출을 봤다(그래서 `a`의 새 줄은 한마디뿐이다)."""
    w = build_comment_world(napi)
    w.open()
    assert napi.reveal_seen(w.a.token, w.code).status_code == 201
    w.open(w.reveal + HOUR)
    return w


def is_new(napi: NoticeApi, w: CommentWorld, answer_id: str) -> bool:
    row = comment_row(napi.rows(w.a), answer_id)
    assert row is not None
    value: bool = row["is_new"]
    return value


# ================================================================ 단추의 점


def test_before_the_first_open_any_new_row_turns_the_dot_on(
    napi: NoticeApi, w: CommentWorld
) -> None:
    assert napi.has_new(w.a) is False, "공개됨 줄은 있지만 새 줄이 아니다"
    assert napi.has_new(w.b) is True, "연출을 안 본 공개됨 줄도 새 줄이다"
    assert napi.has_new(w.stranger) is False
    napi.write(w.b, w.a1, "한마디")
    assert napi.has_new(w.a) is True


def test_opening_turns_the_dot_off_but_the_row_stays_new(napi: NoticeApi, w: CommentWorld) -> None:
    napi.write(w.b, w.a1, "한마디")
    before = napi.rows(w.a)
    napi.open_list(w.a)
    assert napi.has_new(w.a) is False
    assert napi.rows(w.a) == before and is_new(napi, w, w.a1)
    napi.write_spaced(w.b, w.answers["a2"], "그 뒤에 온 것")
    assert napi.has_new(w.a) is True


async def test_a_comment_between_the_list_and_opened_keeps_the_dot_on(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    generated = napi.page(w.a)["generated_at"]
    napi.clock.advance(ONE_US)
    await add_comment(auth_db, w.a1, w.b, napi.clock())
    napi.clock.advance(HOUR)
    napi.open_list(w.a, generated)
    assert napi.has_new(w.a) is True
    napi.open_list(w.a)
    assert napi.has_new(w.a) is False


async def test_only_a_row_strictly_later_than_the_last_open_counts(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    at = napi.clock()
    await add_comment(auth_db, w.a1, w.b, at)
    napi.open_list(w.a, at - ONE_US)
    assert napi.has_new(w.a) is True
    napi.open_list(w.a, at)
    assert napi.has_new(w.a) is False


def test_a_row_already_seen_does_not_turn_the_dot_on(napi: NoticeApi, w: CommentWorld) -> None:
    made = napi.write(w.b, w.a1, "다이어리에서 먼저 본 한마디")
    napi.see(w.a, w.a1, made["id"])
    assert is_new(napi, w, w.a1) is False
    assert napi.has_new(w.a) is False


async def test_what_is_not_a_row_never_turns_the_dot_on(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.a, w.a1, "내가 내 답에")
    assert napi.has_new(w.a) is False
    made = napi.write(w.b, w.a1, "숨길 한마디")
    assert napi.has_new(w.a) is True
    napi.hide(w.a, made["id"], True)
    assert napi.has_new(w.a) is False
    napi.hide(w.a, made["id"], False)
    for state in ("archived", "deleted"):
        await set_question_state(auth_db, w.q1, state)
        assert napi.has_new(w.a) is False, state
    await set_question_state(auth_db, w.q1, "visible")
    await set_deleted_at(auth_db, w.season_id, napi.clock())
    assert napi.has_new(w.a) is False and napi.has_new(w.b) is False
    await set_deleted_at(auth_db, w.season_id, None)
    assert napi.has_new(w.a) is True
    # 볼 수 없게 된 시즌
    await force_private(auth_db, w.a1)
    await force_private(auth_db, w.answers["a2"])
    assert napi.rows(w.a) == [] and napi.has_new(w.a) is False


@pytest.mark.parametrize("kind", ["revealed", "comment"])
@pytest.mark.parametrize(
    ("age", "on"), [(KEEP - ONE_US, True), (KEEP, False)], ids=["1us-short", "exactly-90-days"]
)
async def test_the_dot_uses_the_same_90_days_as_the_list(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, kind: str, age: timedelta, on: bool
) -> None:
    me = w.b if kind == "revealed" else w.a
    now = w.reveal + age
    napi.clock.set(now - HOUR)
    napi.relogin(me)
    napi.clock.set(now)
    if kind == "comment":
        await add_comment(auth_db, w.a1, w.b, now - age)
    assert napi.has_new(me) is on
    assert bool(napi.rows(me)) is on


async def test_a_new_row_beyond_the_first_100_still_turns_the_dot_on(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, sessionmaker: Any
) -> None:
    me = w.stranger
    reveals = [w.reveal + i * HOUR for i in range(101)]
    seasons, _ = await seed_seasons(sessionmaker, me, w.b, reveals, comments=False)
    w.open(reveals[-1])
    await execute(
        auth_db,
        "INSERT INTO reveal_seen (season_id, user_id, seen_at) "
        "SELECT id, owner_user_id, :t FROM seasons WHERE owner_user_id = :u AND id <> :oldest",
        t=napi.clock(),
        u=uuid.UUID(me.user_id),
        oldest=uuid.UUID(seasons[0]),
    )
    rows = napi.rows(me)
    assert len(rows) == 100 and not any(r["is_new"] for r in rows)
    assert napi.has_new(me) is True
    napi.open_list(me)
    assert napi.has_new(me) is False


# ================================================================ opened


async def test_opened_never_goes_back_and_a_future_value_is_cut_to_the_clock(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = napi.clock()
    kst = timezone(timedelta(hours=9))
    steps = [
        (iso(now - HOUR), now - HOUR),
        (iso(now - 2 * HOUR), now - HOUR),
        ((now - 30 * ONE_US).astimezone(kst).isoformat(), now - 30 * ONE_US),
        ((now - 10 * ONE_US).isoformat().replace("+00:00", "Z"), now - 10 * ONE_US),
        (iso(now + timedelta(days=400)), now),
        (iso(now - ONE_US), now),
        (iso(now), now),
    ]
    for sent, stored in steps:
        napi.open_list(w.a, sent)
        assert (await notice_state(auth_db, w.a))["opened"] == stored, sent
    # 미래 값이 잘리지 않았다면 이 한마디는 점을 켜지 못한다
    napi.clock.advance(ONE_US)
    await add_comment(auth_db, w.a1, w.b, napi.clock())
    assert napi.has_new(w.a) is True


async def test_opened_stores_only_my_open_time(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.b, w.a1, "한마디")
    others = [await notice_state(auth_db, p) for p in (w.b, w.owner)]
    r = napi.post_notice(
        w.a.token, "opened", {"opened_at": iso(napi.clock()), "user_id": w.b.user_id, "x": 1}
    )
    assert r.status_code == 204, r.text
    assert await notice_state(auth_db, w.a) == {
        "opened": napi.clock(),
        "cleared": None,
        "seen": {},
        "dismissed": {},
    }
    assert [await notice_state(auth_db, p) for p in (w.b, w.owner)] == others
    assert napi.has_new(w.b) is True, "다른 계정의 점은 그대로다"


async def test_a_broken_opened_body_is_invalid_body_and_writes_nothing(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    bodies: dict[str, object] = {**NOT_OBJECTS, "no-key": {}, "other-key": {"at": iso(w.reveal)}}
    bodies |= {f"value-{k}": {"opened_at": v} for k, v in NOT_AWARE_TIMES.items()}
    before = await notice_state(auth_db, w.a)
    for name, body in bodies.items():
        r = napi.post_notice(w.a.token, "opened", body)
        assert (r.status_code, r.text) == (400, '{"error":"invalid_body"}'), (name, r.text)
    assert await notice_state(auth_db, w.a) == before


# ================================================================ seen


async def test_seen_turns_the_row_off_until_another_comment_comes(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    first = napi.write_spaced(w.b, w.a1, "앞")
    napi.write_spaced(w.b, w.answers["a2"], "다른 답")
    napi.clock.advance(HOUR)
    napi.see(w.a, w.a1, first["id"])
    assert await seen_at(auth_db, w.a, w.a1) == instant(first["created_at"]), "부른 시각이 아니다"
    assert is_new(napi, w, w.a1) is False
    assert is_new(napi, w, w.answers["a2"]) is True, "답마다 따로다"
    second = napi.write_spaced(w.c, w.a1, "뒤")
    assert is_new(napi, w, w.a1) is True
    # 옛 한마디를 본 요청이 늦게 와도 뒤로 가지 않는다
    napi.see(w.a, w.a1, second["id"])
    napi.see(w.a, w.a1, first["id"])
    assert await seen_at(auth_db, w.a, w.a1) == instant(second["created_at"])
    assert is_new(napi, w, w.a1) is False


async def test_a_comment_newer_than_the_one_on_the_screen_stays_new(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    at = napi.clock()
    shown = await add_comment(auth_db, w.a1, w.b, at - ONE_US)
    await add_comment(auth_db, w.a1, w.c, at)
    napi.see(w.a, w.a1, shown)
    assert is_new(napi, w, w.a1) is True


async def test_is_new_follows_only_the_seen_time_when_comments_are_hidden_and_shown(
    napi: NoticeApi, w: CommentWorld
) -> None:
    first = napi.write_spaced(w.b, w.a1, "앞")
    second = napi.write_spaced(w.c, w.a1, "뒤")
    napi.see(w.a, w.a1, first["id"])
    napi.hide(w.a, second["id"], True)
    assert is_new(napi, w, w.a1) is False
    napi.hide(w.a, second["id"], False)
    assert is_new(napi, w, w.a1) is True


async def test_my_own_comment_id_is_accepted_and_marks_everything_before_it(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write_spaced(w.b, w.a1, "남의 것")
    mine = napi.write_spaced(w.a, w.a1, "내 것")
    napi.see(w.a, w.a1, mine["id"])
    assert await seen_at(auth_db, w.a, w.a1) == instant(mine["created_at"])
    assert is_new(napi, w, w.a1) is False


@pytest.mark.parametrize(
    "state",
    ["before-reveal", "archived", "deleted-question", "deleted-season", "private", "hidden"],
)
async def test_seen_does_not_look_at_reveal_question_season_or_hiding(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, state: str
) -> None:
    at = w.reveal - HOUR
    cid = await add_comment(auth_db, w.a1, w.b, at, hidden=state == "hidden")
    if state == "before-reveal":
        w.open(at)
    elif state == "deleted-season":
        await set_deleted_at(auth_db, w.season_id, napi.clock())
    elif state == "private":
        await force_private(auth_db, w.a1)
        await force_private(auth_db, w.answers["a2"])
    elif state != "hidden":
        await set_question_state(auth_db, w.q1, state.removesuffix("-question"))
    napi.see(w.a, w.a1, cid)
    assert await seen_at(auth_db, w.a, w.a1) == at


async def test_seen_is_the_same_404_for_every_wrong_target_and_writes_nothing(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    on_a1 = napi.write_spaced(w.b, w.a1, "내 답에")["id"]
    on_a2 = napi.write_spaced(w.b, w.answers["a2"], "내 다른 답에")["id"]
    on_b1 = napi.write_spaced(w.a, w.answers["b1"], "남의 답에 내가")["id"]
    gone = napi.write_spaced(w.b, w.a1, "지운 것")["id"]
    assert napi.delete_comment(w.b.token, gone).status_code == 204
    wrong: list[tuple[str, object]] = [
        (str(uuid.uuid4()), on_a1),
        (w.answers["b1"], on_b1),
        (w.a1, on_a2),
        (w.a1, on_b1),
        (w.a1, gone),
        (w.a1, str(uuid.uuid4())),
        (w.a1, "not-a-uuid"),
        (w.a1, ""),
        (w.a1, "\u0000"),
        ("not-a-uuid", on_a1),
    ]
    answers = [napi.post_seen(w.a.token, a, {"comment_id": c}) for a, c in wrong]
    for (a, c), r in zip(wrong, answers, strict=True):
        assert r.status_code == 404, (a, c, r.text)
        assert comparable(r) == comparable(answers[0]), (a, c)
    assert_error(answers[0], 404, "not_found")
    assert_error(napi.post_seen(w.b.token, w.a1, {"comment_id": on_a1}), 404, "not_found")
    for p in w.people():
        assert (await notice_state(auth_db, p))["seen"] == {}


async def test_seen_checks_the_path_then_the_body_then_the_answer(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    bodies: dict[str, object] = {**NOT_OBJECTS, "no-key": {}}
    values: list[object] = [None, 1, True, [], {}]
    bodies |= {f"value-{i}": {"comment_id": v} for i, v in enumerate(values)}
    for name, body in bodies.items():
        r = napi.post_seen(w.a.token, "not-a-uuid", body)
        assert (r.status_code, r.json()) == (404, {"error": "not_found"}), (name, r.text)
        for answer in (w.a1, w.answers["b1"], str(uuid.uuid4())):
            r = napi.post_seen(w.a.token, answer, body)
            assert (r.status_code, r.json()) == (400, {"error": "invalid_body"}), (name, r.text)
    assert (await notice_state(auth_db, w.a))["seen"] == {}


async def test_the_writer_cannot_tell_whether_the_owner_has_seen_it(
    napi: NoticeApi, w: CommentWorld
) -> None:
    made = napi.write(w.b, w.a1, "봤을까")
    before = [comparable(napi.get_comments(p.token, w.a1)) for p in (w.b, w.c, w.owner, w.a)]
    napi.see(w.a, w.a1, made["id"])
    napi.open_list(w.a)
    after = [comparable(napi.get_comments(p.token, w.a1)) for p in (w.b, w.c, w.owner, w.a)]
    assert after == before


async def test_seen_of_an_unviewable_season_waits_for_the_season_to_come_back(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    """볼 수 없는 동안의 본 시각도 남는다: 다시 볼 수 있게 되면 새 줄이 아니다."""
    p, answer = newcomer(w)
    cid = await add_comment(auth_db, answer, w.b, napi.clock())
    await force_private(auth_db, answer)
    assert napi.rows(p) == []
    napi.see(p, answer, cid)
    await set_column(auth_db, "answers", "is_private", answer, False)
    row = comment_row(napi.rows(p), answer)
    assert row is not None and row["is_new"] is False
    assert revealed_row(napi.rows(p), w.season_id) is None, "공개 뒤에 남긴 답이다"
