"""계약: `docs/architecture/contracts/notifications.md`(#872) "지운 줄", "`dismiss`",
"`restore`", "`clear`", "지우기의 경계".

지우기는 내 목록의 줄만 없앤다. 응답은 대상이 있는지, 누구 것인지 알려 주지 않는다.
"""

from __future__ import annotations

import uuid
from datetime import timedelta, timezone
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import dump_database, instant
from tests.acceptance.support_answers import comparable
from tests.acceptance.support_comments import (
    ONE_US,
    CommentWorld,
    build_comment_world,
    set_column,
)
from tests.acceptance.support_notices import (
    NOT_AWARE_TIMES,
    NOT_OBJECTS,
    NoticeApi,
    add_comment,
    as_notice_api,
    comment_row,
    dismissals,
    execute,
    fetch,
    iso,
    newcomer,
    notice_state,
    revealed_row,
    season_comment_rows,
    seed_seasons,
)
from tests.acceptance.support_visible import force_private, set_deleted_at
from tests.acceptance.support_web import WebApi

HOUR = timedelta(hours=1)
KINDS = ["revealed", "comment"]


@pytest.fixture
def napi(web: WebApi) -> NoticeApi:
    return as_notice_api(web)


@pytest.fixture
def w(napi: NoticeApi) -> CommentWorld:
    """공개 1시간 뒤."""
    w = build_comment_world(napi)
    w.open(w.reveal + HOUR)
    return w


def row_of(napi: NoticeApi, w: CommentWorld, kind: str) -> dict[str, Any] | None:
    rows = napi.rows(w.a)
    return revealed_row(rows, w.season_id) if kind == "revealed" else comment_row(rows, w.a1)


def need(row: dict[str, Any] | None) -> dict[str, Any]:
    assert row is not None, "줄이 있어야 한다"
    return row


def target_of(w: CommentWorld, kind: str) -> str:
    return w.season_id if kind == "revealed" else w.a1


# ================================================================ 한 줄 지우기


@pytest.mark.parametrize("kind", KINDS)
async def test_dismissing_a_row_removes_only_that_row_from_only_my_list(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, kind: str
) -> None:
    made = napi.write_spaced(w.b, w.a1, "한마디")
    napi.write_spaced(w.a, w.answers["b1"], "비의 답에")
    napi.see(w.a, w.a1, made["id"])
    napi.open_list(w.a, napi.clock() - HOUR)
    others = (w.b, w.c, w.owner)

    def world() -> list[Any]:
        shown = [(napi.rows(p), napi.has_new(p)) for p in others]
        lists = [comparable(napi.get_comments(p.token, w.a1)) for p in (w.a, *others)]
        return [shown, lists, comparable(napi.answers_page(w.a.token, w.code))]

    tables = "answers", "comments", "comment_seen", "reveal_seen", "seasons", "users"

    async def stored() -> list[Any]:
        return [await fetch(auth_db, f"SELECT * FROM {t} ORDER BY 1, 2") for t in tables]  # noqa: S608

    before, rows_before = world(), await stored()
    rows = napi.rows(w.a)
    row = need(row_of(napi, w, kind))
    napi.dismiss_row(w.a, row)
    assert napi.rows(w.a) == [r for r in rows if r != row]
    assert world() == before
    assert await stored() == rows_before
    assert await dismissals(auth_db) == {(kind, target_of(w, kind)): instant(row["at"])}


async def test_the_dismissal_reaches_exactly_the_sent_time(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    """`at <= through`이면 줄이 없다. 1마이크로초 앞까지 지우면 줄이 남는다."""
    at = napi.clock()
    await add_comment(auth_db, w.a1, w.b, at)
    napi.clock.advance(HOUR)
    napi.dismiss(w.a, "comment", w.a1, at - ONE_US)
    assert row_of(napi, w, "comment") is not None
    napi.dismiss(w.a, "comment", w.a1, at)
    assert row_of(napi, w, "comment") is None
    await add_comment(auth_db, w.a1, w.c, at)
    assert row_of(napi, w, "comment") is None, "같은 시각까지 지웠다"
    await add_comment(auth_db, w.a1, w.c, at + ONE_US)
    row = need(row_of(napi, w, "comment"))
    assert instant(row["at"]) == at + ONE_US and row["is_new"] is True


async def test_a_comment_that_came_after_the_list_survives_dismissing_the_old_row(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.b, w.a1, "화면에 보인 것")
    old = need(row_of(napi, w, "comment"))
    napi.clock.advance(ONE_US)
    await add_comment(auth_db, w.a1, w.c, napi.clock())
    napi.clock.advance(HOUR)
    napi.dismiss_row(w.a, old)
    row = need(row_of(napi, w, "comment"))
    assert (row["author_nickname"], row["has_other_authors"]) == (w.c.nickname, True)


def test_a_new_comment_brings_the_row_back_but_my_own_does_not(
    napi: NoticeApi, w: CommentWorld
) -> None:
    first = napi.write_spaced(w.b, w.a1, "앞")
    napi.see(w.a, w.a1, first["id"])
    assert napi.reveal_seen(w.a.token, w.code).status_code == 201
    napi.dismiss_row(w.a, need(row_of(napi, w, "comment")))
    napi.write_spaced(w.a, w.a1, "내가 쓴 것")
    assert row_of(napi, w, "comment") is None and napi.has_new(w.a) is False
    napi.write_spaced(w.b, w.a1, "뒤")
    row = need(row_of(napi, w, "comment"))
    assert (row["is_new"], row["has_other_authors"]) == (True, False)
    assert napi.has_new(w.a) is True


def test_hiding_or_deleting_the_last_comment_does_not_bring_a_dismissed_row_back(
    napi: NoticeApi, w: CommentWorld
) -> None:
    napi.write_spaced(w.b, w.a1, "가장 앞")
    middle = napi.write_spaced(w.b, w.a1, "가운데")
    last = napi.write_spaced(w.c, w.a1, "끝")
    napi.dismiss_row(w.a, need(row_of(napi, w, "comment")))
    napi.hide(w.a, last["id"], True)
    assert row_of(napi, w, "comment") is None
    assert napi.delete_comment(w.b.token, middle["id"]).status_code == 204
    assert row_of(napi, w, "comment") is None
    napi.hide(w.a, last["id"], False)
    assert row_of(napi, w, "comment") is None, "지운 줄의 시각보다 늦지 않다"


def test_showing_a_hidden_comment_makes_a_row_only_if_it_is_later_than_the_dismissal(
    napi: NoticeApi, w: CommentWorld
) -> None:
    older = napi.write_spaced(w.b, w.a1, "숨긴 옛것")
    napi.write_spaced(w.b, w.a1, "보이는 것")
    newer = napi.write_spaced(w.c, w.a1, "숨긴 새것")
    for made in (older, newer):
        napi.hide(w.a, made["id"], True)
    napi.dismiss_row(w.a, need(row_of(napi, w, "comment")))
    napi.hide(w.a, older["id"], False)
    assert row_of(napi, w, "comment") is None
    napi.hide(w.a, newer["id"], False)
    assert instant(need(row_of(napi, w, "comment"))["at"]) == instant(newer["created_at"])


async def test_a_dismissed_revealed_row_stays_away_whatever_time_was_sent(
    napi: NoticeApi, w: CommentWorld
) -> None:
    """공개됨 줄은 `through`와 견주지 않는다."""
    row = need(row_of(napi, w, "revealed"))
    napi.dismiss(w.a, "revealed", w.season_id, w.reveal - timedelta(days=300))
    assert row_of(napi, w, "revealed") is None
    napi.write_spaced(w.b, w.a1, "그 시즌의 새 일")
    assert napi.reveal_seen(w.a.token, w.code).status_code == 201
    assert row_of(napi, w, "revealed") is None and row_of(napi, w, "comment") is not None
    napi.restore(w.a, "revealed", w.season_id)
    assert row_of(napi, w, "revealed") == {**row, "is_new": False}


async def test_a_future_time_is_cut_to_the_clock_and_an_older_time_never_wins(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = napi.clock()
    key = ("comment", w.a1)
    kst = timezone(timedelta(hours=9))
    steps = [
        ((now - HOUR).astimezone(kst).isoformat(), now - HOUR),
        (iso(now - 2 * HOUR), now - HOUR),
        (iso(now + timedelta(days=400)), now),
        (iso(now - ONE_US), now),
    ]
    for sent, stored in steps:
        napi.dismiss(w.a, "comment", w.a1, sent)
        assert await dismissals(auth_db) == {key: stored}, sent
    await add_comment(auth_db, w.a1, w.b, now)
    assert row_of(napi, w, "comment") is None
    napi.clock.advance(ONE_US)
    await add_comment(auth_db, w.a1, w.b, napi.clock())
    assert row_of(napi, w, "comment") is not None


async def test_dismissed_rows_never_turn_the_dot_on(napi: NoticeApi, w: CommentWorld) -> None:
    napi.write_spaced(w.b, w.a1, "한마디")
    for kind in KINDS:
        assert napi.has_new(w.a) is True
        napi.dismiss_row(w.a, need(row_of(napi, w, kind)))
    assert napi.rows(w.a) == [] and napi.has_new(w.a) is False
    napi.restore(w.a, "comment", w.a1)
    assert napi.has_new(w.a) is True


async def test_dismissing_a_row_lets_the_101st_row_in(
    napi: NoticeApi, w: CommentWorld, sessionmaker: Any
) -> None:
    me = w.stranger
    reveals = [w.reveal + i * ONE_US for i in range(101)]
    seasons, _ = await seed_seasons(sessionmaker, me, w.b, reveals, comments=False)
    rows = napi.rows(me)
    assert revealed_row(rows, seasons[0]) is None
    napi.dismiss_row(me, rows[0])
    after = napi.rows(me)
    assert [r["season_id"] for r in after] == [*(r["season_id"] for r in rows[1:]), seasons[0]]


# ================================================================ 기록하는 때와 드러나지 않음


async def test_every_valid_dismiss_and_restore_looks_the_same_and_records_only_my_targets(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.b, w.a1, "내 줄")
    napi.write(w.a, w.answers["b1"], "비의 줄")
    solo = napi.new_season(w.b, ["하나"], reveal_at=napi.clock() + timedelta(days=9))
    mine_later = napi.new_season(w.a, ["하나"], reveal_at=napi.clock() + timedelta(days=9))
    gone = napi.new_season(w.a, ["하나"], reveal_at=napi.clock() + HOUR)
    await set_column(auth_db, "seasons", "roster_fixed_at", gone["id"], napi.clock())
    await set_deleted_at(auth_db, gone["id"], napi.clock())
    at = iso(napi.clock())
    nothing = [
        ("comment", w.answers["b1"]),
        ("comment", str(uuid.uuid4())),
        ("comment", w.season_id),
        ("revealed", str(uuid.uuid4())),
        ("revealed", w.a1),
        ("revealed", solo["id"]),
        ("revealed", mine_later["id"]),
        ("revealed", gone["id"]),
        *((k, i) for k in KINDS for i in ("", "not-a-uuid", "\u0000", "가" * 500, w.code)),
    ]
    responses = []
    for kind, target in nothing:
        for name in ("dismiss", "restore"):
            body = {"kind": kind, "id": target, "at": at}
            responses.append(napi.post_notice(w.a.token, name, body))
            assert await dismissals(auth_db) == {}, (name, kind, target)
    for kind, target in (("comment", w.a1), ("revealed", w.season_id)):
        responses.append(
            napi.post_notice(w.a.token, "dismiss", {"kind": kind, "id": target, "at": at})
        )
    assert set(await dismissals(auth_db, w.a)) == {("comment", w.a1), ("revealed", w.season_id)}
    for r in responses:
        assert r.status_code == 204, r.text
        assert comparable(r) == comparable(responses[-1])
    assert await dismissals(auth_db, w.b) == {}
    assert season_comment_rows(napi.rows(w.b), w.season_id) == [w.answers["b1"]]


async def test_nobody_can_dismiss_or_restore_another_accounts_row(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.b, w.a1, "한마디")
    before = napi.rows(w.a)
    for p in (w.b, w.owner, w.stranger):
        napi.dismiss(p, "comment", w.a1, napi.clock())
    napi.dismiss(w.b, "revealed", w.season_id, napi.clock())
    assert napi.rows(w.a) == before
    for row in before:
        napi.dismiss_row(w.a, row)
    kept = await dismissals(auth_db, w.a)
    for p in (w.b, w.owner, w.stranger):
        napi.restore(p, "comment", w.a1)
        napi.restore(p, "revealed", w.season_id)
        napi.clear(p)
    assert napi.rows(w.a) == []
    assert await dismissals(auth_db) == kept, "되돌리기는 자기 기록만 없앤다"


@pytest.mark.parametrize("kind", KINDS)
async def test_an_uppercase_id_is_the_same_target(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, kind: str
) -> None:
    napi.write(w.b, w.a1, "한마디")
    row = need(row_of(napi, w, kind))
    target = target_of(w, kind)
    assert target.upper() != target, "글자가 하나도 없는 UUID"
    napi.dismiss(w.a, kind, target.upper(), row["at"])
    assert row_of(napi, w, kind) is None
    assert await dismissals(auth_db) == {(kind, target): instant(row["at"])}
    napi.restore(w.a, kind, target.upper())
    assert row_of(napi, w, kind) == row
    assert await dismissals(auth_db) == {}


async def test_dismissing_before_reveal_leaves_no_record_and_the_row_still_comes(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    w.open(w.reveal - ONE_US)
    for p in (w.owner, w.a):
        napi.dismiss(p, "revealed", w.season_id, w.reveal)
    assert await dismissals(auth_db) == {}
    w.open()
    for p in (w.owner, w.a):
        assert revealed_row(napi.rows(p), w.season_id) is not None
        napi.dismiss(p, "revealed", w.season_id, w.reveal)
        assert napi.rows(p) == []


async def test_a_revealed_dismissal_needs_only_an_answer_or_ownership_in_a_revealed_season(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    """줄이 지금 없어도 내 답이 있는 공개된 시즌이면 기록한다. 답이 없으면 기록하지 않는다."""
    p, answer = newcomer(w)
    await force_private(auth_db, answer)
    for who, recorded in ((p, True), (w.owner, True), (w.stranger, False)):
        napi.dismiss(who, "revealed", w.season_id, napi.clock())
        assert bool(await dismissals(auth_db, who)) is recorded
    # 고정된 시즌은 공개일 전에도 공개된 시즌이다
    w.open(w.reveal - HOUR)
    await set_column(auth_db, "seasons", "roster_fixed_at", w.season_id, napi.clock())
    napi.dismiss(w.a, "revealed", w.season_id, w.reveal)
    assert await dismissals(auth_db, w.a) == {("revealed", w.season_id): napi.clock()}
    assert napi.rows(w.a) == []


async def test_a_broken_body_is_invalid_body_and_writes_nothing(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.b, w.a1, "한마디")
    good: dict[str, object] = {"kind": "comment", "id": w.a1, "at": iso(napi.clock())}
    cases: list[tuple[str, str, object]] = []
    for name in ("dismiss", "restore", "clear"):
        cases += [(name, f"{name}-{k}", v) for k, v in NOT_OBJECTS.items()]
        cases.append((name, f"{name}-no-keys", {}))
    for name in ("dismiss", "restore"):
        wrong: list[tuple[str, list[object]]] = [
            ("kind", [None, "", "Comment", "comment ", "reveal", 1, True, ["comment"], {}]),
            ("id", [None, 1, True, [w.a1], {}]),
        ]
        for key, values in wrong:
            cases += [(name, f"{name}-{key}-{v!r}", {**good, key: v}) for v in values]
            cases.append((name, f"{name}-no-{key}", {k: v for k, v in good.items() if k != key}))
    cases.append(("dismiss", "no-at", {k: v for k, v in good.items() if k != "at"}))
    cases += [("dismiss", f"at-{k}", {**good, "at": v}) for k, v in NOT_AWARE_TIMES.items()]
    cases += [("clear", f"through-{k}", {"through": v}) for k, v in NOT_AWARE_TIMES.items()]
    cases.append(("clear", "clear-other-key", {"at": iso(napi.clock())}))
    before = await dump_database(auth_db)
    for name, label, body in cases:
        r = napi.post_notice(w.a.token, name, body)
        assert (r.status_code, r.text) == (400, '{"error":"invalid_body"}'), (label, r.text)
    assert await dump_database(auth_db) == before
    # 다른 키는 무시한다. `restore`는 `at`을 보지 않는다
    assert napi.post_notice(w.a.token, "restore", {**good, "at": 1}).status_code == 204
    extra = {**good, "through": "x", "user_id": w.b.user_id}
    assert napi.post_notice(w.a.token, "dismiss", extra).status_code == 204
    assert set(await dismissals(auth_db)) == {("comment", w.a1)}
    assert await dismissals(auth_db, w.b) == {}


async def test_times_with_0_to_6_fraction_digits_and_any_offset_are_taken_exactly(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    second = napi.clock().replace(microsecond=0) - HOUR
    for digits in range(7):
        # 자리마다 더 늦은 값이다: 0, 0.1, 0.12, ... 0.123456초
        at = second + timedelta(microseconds=int("123456"[:digits].ljust(6, "0")))
        fraction = f".{'123456'[:digits]}" if digits else ""
        for offset, name in ((0, "Z"), (0, "+00:00"), (540, "+09:00"), (-330, "-05:30")):
            local = second + timedelta(minutes=offset)
            sent = f"{local:%Y-%m-%dT%H:%M:%S}{fraction}{name}"
            napi.open_list(w.a, sent)
            napi.clear(w.a, sent)
            napi.dismiss(w.a, "comment", w.a1, sent)
            state = await notice_state(auth_db, w.a)
            assert (state["opened"], state["cleared"]) == (at, at), sent
            assert state["dismissed"] == {("comment", w.a1): at}, sent


@pytest.mark.parametrize(
    "when",
    ["0001-01-01T00:00:00+23:59", "9999-12-31T23:59:59.999999-23:59", "0001-01-01T00:00:00Z"],
    ids=["before-year-1", "after-year-9999", "year-1"],
)
def test_a_time_at_the_edge_of_the_calendar_is_never_a_server_error(
    napi: NoticeApi, w: CommentWorld, when: str
) -> None:
    for name, body in (
        ("opened", {"opened_at": when}),
        ("dismiss", {"kind": "comment", "id": w.a1, "at": when}),
        ("dismiss", {"kind": "revealed", "id": w.season_id, "at": when}),
        ("clear", {"through": when}),
    ):
        r = napi.post_notice(w.a.token, name, body)
        assert r.status_code in (204, 400), (name, r.status_code, r.text)


# ================================================================ 되돌리기


@pytest.mark.parametrize("kind", KINDS)
async def test_restore_brings_the_same_row_back_and_works_twice(
    napi: NoticeApi, w: CommentWorld, auth_db: Any, kind: str
) -> None:
    napi.write_spaced(w.b, w.a1, "한마디")
    before = napi.rows(w.a)
    row = need(row_of(napi, w, kind))
    for _ in range(2):
        napi.dismiss_row(w.a, row)
        assert row_of(napi, w, kind) is None
    napi.restore(w.a, kind, target_of(w, kind))
    assert napi.rows(w.a) == before
    assert await dismissals(auth_db) == {}, "두 번 지웠어도 한 번에 기록이 없어진다"
    napi.restore(w.a, kind, target_of(w, kind))
    assert napi.rows(w.a) == before


async def test_restore_removes_only_the_record_of_that_kind_and_target(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    a2 = w.answers["a2"]
    for answer in (w.a1, a2):
        napi.write_spaced(w.b, answer, "한마디")
    for row in napi.rows(w.a):
        napi.dismiss_row(w.a, row)
    napi.restore(w.a, "revealed", w.a1)
    napi.restore(w.a, "comment", w.season_id)
    assert len(await dismissals(auth_db, w.a)) == 3
    napi.restore(w.a, "comment", w.a1)
    assert set(await dismissals(auth_db, w.a)) == {("comment", a2), ("revealed", w.season_id)}
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [w.a1]


def test_the_later_of_dismiss_and_restore_stays(napi: NoticeApi, w: CommentWorld) -> None:
    napi.write(w.b, w.a1, "한마디")
    row = need(row_of(napi, w, "comment"))
    napi.dismiss_row(w.a, row)
    napi.restore(w.a, "comment", w.a1)
    napi.dismiss_row(w.a, row)
    assert row_of(napi, w, "comment") is None


# ================================================================ 모두 지우기


async def test_clear_reaches_exactly_the_time_of_the_list(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    g = napi.clock()
    a2 = w.answers["a2"]
    await add_comment(auth_db, w.a1, w.b, g)
    generated = napi.page(w.a)["generated_at"]
    napi.clock.advance(HOUR)
    await add_comment(auth_db, a2, w.b, g + ONE_US)
    others = [(napi.rows(p), napi.has_new(p)) for p in (w.b, w.owner)]
    state = await notice_state(auth_db, w.a)
    napi.clear(w.a, generated)
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [a2]
    assert row_of(napi, w, "revealed") is None
    assert napi.has_new(w.a) is True, "그사이 온 줄의 점은 켜진다"
    assert await notice_state(auth_db, w.a) == {**state, "cleared": g}
    assert [(napi.rows(p), napi.has_new(p)) for p in (w.b, w.owner)] == others
    # 지운 답에 새 한마디가 오면 줄이 다시 생긴다
    await add_comment(auth_db, w.a1, w.b, g + 2 * ONE_US)
    assert season_comment_rows(napi.rows(w.a), w.season_id) == [w.a1, a2]


async def test_clear_never_goes_back_and_a_future_value_is_cut_to_the_clock(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    now = napi.clock()
    kst = timezone(timedelta(hours=9))
    steps = [
        ((now - HOUR).astimezone(kst).isoformat(), now - HOUR),
        (iso(now - 2 * HOUR), now - HOUR),
        (iso(now + timedelta(days=400)), now),
        (iso(now - ONE_US), now),
        (iso(now), now),
    ]
    for sent, stored in steps:
        napi.clear(w.a, sent)
        assert (await notice_state(auth_db, w.a))["cleared"] == stored, sent
    napi.clock.advance(ONE_US)
    await add_comment(auth_db, w.a1, w.b, napi.clock())
    assert row_of(napi, w, "comment") is not None


async def test_clear_also_removes_the_rows_beyond_the_first_100(
    napi: NoticeApi, w: CommentWorld, sessionmaker: Any
) -> None:
    me = w.stranger
    reveals = [w.reveal + i * ONE_US for i in range(60)]
    await seed_seasons(sessionmaker, me, w.b, reveals, comments=True)
    w.open(w.reveal + 2 * HOUR)
    assert len(napi.rows(me)) == 100
    napi.clear(me)
    assert napi.rows(me) == [] and napi.has_new(me) is False
    napi.clear(me)
    assert napi.rows(me) == []


async def test_restore_after_clear_does_not_bring_the_row_back(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    napi.write(w.b, w.a1, "한마디")
    rows = napi.rows(w.a)
    for row in rows:
        napi.dismiss_row(w.a, row)
    napi.clear(w.a)
    for row in rows:
        napi.restore(w.a, row["kind"], target_of(w, row["kind"]))
    assert await dismissals(auth_db) == {}
    assert napi.rows(w.a) == [] and napi.has_new(w.a) is False


def test_hiding_the_last_comment_after_clear_does_not_bring_the_row_back(
    napi: NoticeApi, w: CommentWorld
) -> None:
    napi.write_spaced(w.b, w.a1, "앞")
    napi.clear(w.a)
    last = napi.write_spaced(w.c, w.a1, "뒤")
    assert row_of(napi, w, "comment") is not None
    napi.hide(w.a, last["id"], True)
    assert row_of(napi, w, "comment") is None


async def test_clear_with_no_rows_is_still_204_and_later_rows_come(
    napi: NoticeApi, w: CommentWorld
) -> None:
    w.open(w.reveal - ONE_US)
    napi.clear(w.a)
    assert napi.rows(w.a) == []
    w.open()
    assert row_of(napi, w, "revealed") is not None


# ================================================================ 함께 지워지는 기록


async def _leave_every_record(napi: NoticeApi, w: CommentWorld) -> None:
    for p, answer, writer in ((w.a, w.a1, w.b), (w.b, w.answers["b1"], w.a)):
        made = napi.write_spaced(writer, answer, "한마디")
        napi.see(p, answer, made["id"])
        for row in napi.rows(p):
            napi.dismiss_row(p, row)
        napi.open_list(p)
        napi.clear(p)


async def test_deleting_an_answer_removes_its_seen_time_and_dismissal(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    await _leave_every_record(napi, w)
    assert napi.delete_answer(w.a.token, w.a1).status_code == 204
    state = await notice_state(auth_db, w.a)
    assert state["seen"] == {}
    assert set(state["dismissed"]) == {("revealed", w.season_id)}
    assert napi.rows(w.a) == []


async def test_deleting_an_account_removes_all_its_records_and_nobody_elses(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    await _leave_every_record(napi, w)
    kept = await notice_state(auth_db, w.b)
    assert kept["seen"] and len(kept["dismissed"]) == 2
    napi.delete_me(w.a)
    for table in ("comment_seen", "notice_answer_dismissals", "notice_season_dismissals"):
        left = await fetch(auth_db, f"SELECT user_id FROM {table}")  # noqa: S608
        assert {str(r["user_id"]) for r in left} == {w.b.user_id}, table
    assert await notice_state(auth_db, w.b) == kept


async def test_deleting_a_season_row_removes_its_dismissals(
    napi: NoticeApi, w: CommentWorld, auth_db: Any
) -> None:
    season = napi.new_season(w.a, ["하나"], reveal_at=napi.clock() + HOUR)
    napi.clock.advance(HOUR)
    napi.dismiss(w.a, "revealed", season["id"], napi.clock())
    napi.dismiss(w.a, "revealed", w.season_id, napi.clock())
    assert len(await dismissals(auth_db)) == 2
    await execute(auth_db, "DELETE FROM seasons WHERE id = :s", s=uuid.UUID(season["id"]))
    assert set(await dismissals(auth_db)) == {("revealed", w.season_id)}
