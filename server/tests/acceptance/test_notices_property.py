"""계약: `docs/architecture/contracts/notifications.md`(#872) 성질 기반 테스트.

"줄의 규칙" 절만 보고 만든 작은 기준 모델(`expected_rows`)과 앱의 목록·점을 견준다.

1. 무작위 상태: 시즌 둘(지움, 고정, 주인), 질문 상태, 나만 보는 답, 답을 남긴 때, 한마디(쓴 사람,
   숨김, 90일과 같은 시각의 경계), 본 시각, 연출 본 기록, 연 시각, 지운 기록, 모두 지운 시각.
2. 무작위 순서: 한마디 쓰기·숨기기·다시 보이기·지우기와 쓰기 다섯을 섞어도 모델과 같다.
"""

from __future__ import annotations

import secrets
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import instant
from tests.acceptance.support_answers import Person
from tests.acceptance.support_comments import build_comment_world, run_sync
from tests.acceptance.support_notices import KEEP, NoticeApi, as_notice_api, iso
from tests.acceptance.support_web import WebApi

US = timedelta(microseconds=1)
HOUR = timedelta(hours=1)
CHECKS = [HealthCheck.too_slow, HealthCheck.function_scoped_fixture, HealthCheck.data_too_large]


@pytest.fixture
def napi(web: WebApi) -> NoticeApi:
    return as_notice_api(web)


# ================================================================ 기준 모델


@dataclass
class Comment:
    id: str
    author: str  # "me" 또는 남의 이름
    at: datetime
    hidden: bool = False


@dataclass
class Answer:
    id: str
    created_at: datetime
    private: bool = False
    question: str = "visible"
    comments: list[Comment] = field(default_factory=list)
    seen: datetime | None = None
    through: datetime | None = None


@dataclass
class Season:
    id: str
    reveal: datetime
    mine: bool = False
    deleted: bool = False
    fixed: bool = False
    watched: bool = False
    dismissed: bool = False
    answers: list[Answer] = field(default_factory=list)


@dataclass
class State:
    seasons: list[Season]
    opened: datetime | None = None
    cleared: datetime | None = None


# (종류, 대상 id, at, is_new, 마지막 한마디를 쓴 사람, has_other_authors)
Row = tuple[str, str, datetime, bool, str | None, bool | None]


def expected_rows(s: State, now: datetime) -> list[Row]:
    """계약 "줄의 규칙"을 문장 차례대로 옮긴 것. 100줄에서 자르지 않는다."""
    rows: list[Row] = []
    for season in s.seasons:
        if season.deleted or not (now >= season.reveal or season.fixed):
            continue
        visible = [a for a in season.answers if not a.private and a.question == "visible"]
        before = [a for a in visible if a.created_at < season.reveal]
        if (season.mine or before) and season.reveal > now - KEEP and not season.dismissed:
            rows.append(("revealed", season.id, season.reveal, not season.watched, None, None))
        if not (season.mine or visible):
            continue
        for a in season.answers:
            others = [c for c in a.comments if c.author != "me" and not c.hidden]
            if a.question != "visible" or not others:
                continue
            last = max(others, key=lambda c: (c.at, c.id))
            if last.at <= now - KEEP or (a.through is not None and last.at <= a.through):
                continue
            new = a.seen is None or last.at > a.seen
            many = len({c.author for c in others}) >= 2
            rows.append(("comment", a.id, last.at, new, last.author, many))
    if s.cleared is not None:
        cleared = s.cleared
        rows = [r for r in rows if r[2] > cleared]
    rows.sort(key=lambda r: (r[0] != "revealed", r[1]))
    rows.sort(key=lambda r: r[2], reverse=True)
    return rows


def expected_dot(s: State, now: datetime) -> bool:
    return any(r[3] and (s.opened is None or r[2] > s.opened) for r in expected_rows(s, now))


def shown_rows(napi: NoticeApi, me: Person, names: dict[str, str]) -> list[Row]:
    out: list[Row] = []
    for r in napi.rows(me):
        at, new = instant(r["at"]), r["is_new"]
        if r["kind"] == "revealed":
            out.append(("revealed", r["season_id"], at, new, None, None))
        else:
            who = names[r["author_nickname"]]
            out.append(("comment", r["answer_id"], at, new, who, r["has_other_authors"]))
    return out


# ================================================================ 1. 무작위 상태

AGES = [timedelta(0), US, HOUR, 2 * HOUR, KEEP - US, KEEP, KEEP + US]
ages = st.sampled_from(AGES)
maybe_age = st.none() | ages

answer_plans = st.fixed_dictionaries(
    {
        "private": st.sampled_from([False, False, True]),
        "question": st.sampled_from(["visible", "visible", "archived", "deleted"]),
        "late": st.sampled_from([-US, timedelta(0), US]),
        "comments": st.lists(
            st.tuples(st.sampled_from(["me", "b", "c"]), ages, st.booleans()), max_size=4
        ),
        "seen": maybe_age,
        "through": maybe_age,
    }
)
season_plans = st.fixed_dictionaries(
    {
        "mine": st.booleans(),
        "deleted": st.sampled_from([False, False, False, True]),
        "fixed": st.booleans(),
        "watched": st.booleans(),
        "dismissed": st.sampled_from([False, False, True]),
        "answers": st.tuples(answer_plans, answer_plans),
    }
)


def test_the_list_and_dot_equal_the_reference_model_in_any_state(
    napi: NoticeApi, database_url: str
) -> None:
    tag = secrets.token_hex(3)
    me, b, c = (napi.person(f"{n}{tag}") for n in ("나", "비", "씨"))
    people = {"me": me, "b": b, "c": c}
    names = {str(p.nickname): k for k, p in people.items()}
    first = napi.clock() + timedelta(days=2)
    templates: list[Season] = []
    for i in range(2):
        reveal = first + i * HOUR
        made = napi.new_season(b, ["하나", "둘"], reveal_at=reveal)
        season = Season(made["id"], reveal)
        for q in made["questions"]:
            item = napi.answer(me, made["invite_code"], q["id"], "답")
            season.answers.append(Answer(item["id"], instant(item["created_at"])))
        templates.append(season)
    # 세션은 30일이다. 공개 무렵과 90일 뒤에 쓸 세션을 미리 받는다
    napi.clock.set(first - HOUR)
    early = napi.relogin(me).token
    napi.clock.set(first + KEEP - HOUR)
    late = napi.relogin(me).token
    moments = [
        first - US,
        first,
        first + HOUR,
        first + timedelta(days=3),
        first + KEEP - US,
        first + KEEP,
        first + KEEP + HOUR,
    ]
    uid = uuid.UUID(me.user_id)

    @given(
        now=st.sampled_from(moments),
        plans=st.tuples(season_plans, season_plans),
        opened=maybe_age,
        cleared=st.none() | st.none() | ages,
    )
    @settings(max_examples=250, deadline=None, suppress_health_check=CHECKS)
    def check(
        now: datetime,
        plans: tuple[dict[str, Any], dict[str, Any]],
        opened: timedelta | None,
        cleared: timedelta | None,
    ) -> None:
        def ago(age: timedelta | None) -> datetime | None:
            return None if age is None else now - age

        state = State([], ago(opened), ago(cleared))
        sql: list[tuple[str, dict[str, Any]]] = [
            (f"DELETE FROM {t}", {})  # noqa: S608
            for t in (
                "comments",
                "comment_seen",
                "reveal_seen",
                "notice_answer_dismissals",
                "notice_season_dismissals",
            )
        ]
        sql.append(
            (
                "UPDATE users SET notices_opened_at = :o, notices_cleared_through = :c "
                "WHERE id = :u",
                {"o": state.opened, "c": state.cleared, "u": uid},
            )
        )
        for base, plan in zip(templates, plans, strict=True):
            season = Season(
                base.id,
                base.reveal,
                plan["mine"],
                plan["deleted"],
                plan["fixed"],
                plan["watched"],
                plan["dismissed"],
            )
            state.seasons.append(season)
            sid = uuid.UUID(season.id)
            sql.append(
                (
                    "UPDATE seasons SET owner_user_id = :o, deleted_at = :d, roster_fixed_at = :f "
                    "WHERE id = :s",
                    {
                        "o": uid if season.mine else uuid.UUID(b.user_id),
                        "d": now if season.deleted else None,
                        "f": now if season.fixed else None,
                        "s": sid,
                    },
                )
            )
            mark = {"u": uid, "s": sid, "t": now - 200 * KEEP}
            if season.watched:
                sql.append(
                    (
                        "INSERT INTO reveal_seen (season_id, user_id, seen_at) VALUES (:s, :u, :t)",
                        mark,
                    )
                )
            if season.dismissed:
                sql.append(
                    (
                        "INSERT INTO notice_season_dismissals (user_id, season_id, kind, through) "
                        "VALUES (:u, :s, 'revealed', :t)",
                        mark,
                    )
                )
            for old, p in zip(base.answers, plan["answers"], strict=True):
                answer = Answer(
                    old.id,
                    season.reveal + p["late"],
                    p["private"],
                    p["question"],
                    [
                        Comment(str(uuid.uuid4()), who, now - age, h)
                        for who, age, h in p["comments"]
                    ],
                    ago(p["seen"]),
                    ago(p["through"]),
                )
                season.answers.append(answer)
                aid = uuid.UUID(answer.id)
                sql.append(
                    (
                        "UPDATE answers SET is_private = :p, created_at = :t WHERE id = :a",
                        {"p": answer.private, "t": answer.created_at, "a": aid},
                    )
                )
                sql.append(
                    (
                        "UPDATE questions SET state = :s "
                        "WHERE id = (SELECT question_id FROM answers WHERE id = :a)",
                        {"s": answer.question, "a": aid},
                    )
                )
                for cm in answer.comments:
                    sql.append(
                        (
                            "INSERT INTO comments "
                            "(id, answer_id, user_id, body, is_hidden, created_at) "
                            "VALUES (:id, :a, :u, 'x', :h, :t)",
                            {
                                "id": uuid.UUID(cm.id),
                                "a": aid,
                                "u": uuid.UUID(people[cm.author].user_id),
                                "h": cm.hidden,
                                "t": cm.at,
                            },
                        )
                    )
                for table, column, value in (
                    ("comment_seen", "seen_at", answer.seen),
                    ("notice_answer_dismissals", "through", answer.through),
                ):
                    if value is not None:
                        sql.append(
                            (
                                f"INSERT INTO {table} (user_id, answer_id, {column}) "  # noqa: S608
                                "VALUES (:u, :a, :t)",
                                {"u": uid, "a": aid, "t": value},
                            )
                        )
        run_sync(database_url, sql)
        napi.clock.set(now)
        me.token = early if now < first + timedelta(days=20) else late
        assert shown_rows(napi, me, names) == expected_rows(state, now)
        assert napi.has_new(me) is expected_dot(state, now)

    check()


# ================================================================ 2. 무작위 순서

steps = st.lists(
    st.tuples(
        st.sampled_from(
            [
                "write",
                "write",
                "write",
                "hide",
                "delete",
                "see",
                "watch",
                "list",
                "dismiss",
                "dismiss",
                "restore",
                "clear",
                "open",
            ]
        ),
        st.integers(0, 5),
        st.booleans(),
    ),
    min_size=3,
    max_size=22,
)


def test_any_order_of_comments_and_notice_writes_equals_the_reference_model(
    napi: NoticeApi, database_url: str
) -> None:
    w = build_comment_world(napi)
    me = w.a
    people = {"me": w.a, "b": w.b, "c": w.c}
    names = {str(p.nickname): k for k, p in people.items()}
    uid = {"u": uuid.UUID(me.user_id)}
    reset: list[tuple[str, dict[str, Any]]] = [
        ("DELETE FROM comments", {}),
        ("DELETE FROM comment_seen", {}),
        ("DELETE FROM reveal_seen", {}),
        ("DELETE FROM notice_answer_dismissals", {}),
        ("DELETE FROM notice_season_dismissals", {}),
        (
            "UPDATE users SET notices_opened_at = NULL, notices_cleared_through = NULL "
            "WHERE id = :u",
            uid,
        ),
    ]

    @given(plan=steps)
    @settings(max_examples=60, deadline=None, suppress_health_check=CHECKS)
    def check(plan: list[tuple[str, int, bool]]) -> None:
        run_sync(database_url, reset)
        w.open(w.reveal + HOUR)
        season = Season(w.season_id, w.reveal)
        for key in ("a1", "a2"):
            season.answers.append(Answer(w.answers[key], w.reveal - HOUR))
        state = State([season])
        # 화면이 들고 있는 목록. 새로 받기 전에는 옛것이다
        screen = napi.page(me)
        for op, n, flag in plan:
            answer = season.answers[n % 2]
            comments = answer.comments
            if flag:
                napi.clock.advance(timedelta(seconds=7))
            if op == "write":
                who = ("b", "c", "me")[n % 3]
                r = napi.post_comment(people[who].token, answer.id, {"body": "x"})
                if r.status_code == 429:
                    continue
                assert r.status_code == 201, r.text
                made = r.json()
                comments.append(Comment(made["id"], who, instant(made["created_at"])))
            elif op in ("hide", "delete") and comments:
                target = comments[n % len(comments)]
                if op == "delete":
                    token = people[target.author].token
                    assert napi.delete_comment(token, target.id).status_code == 204
                    comments.remove(target)
                elif target.author != "me":
                    napi.hide(me, target.id, not target.hidden)
                    target.hidden = not target.hidden
            elif op == "see" and comments:
                target = comments[n % len(comments)]
                napi.see(me, answer.id, target.id)
                answer.seen = max(answer.seen or target.at, target.at)
            elif op == "watch":
                assert napi.reveal_seen(me.token, w.code).is_success
                season.watched = True
            elif op == "list":
                screen = napi.page(me)
            elif op == "dismiss" and screen["items"]:
                row = screen["items"][n % len(screen["items"])]
                napi.dismiss_row(me, row)
                if row["kind"] == "revealed":
                    season.dismissed = True
                else:
                    [a] = [a for a in season.answers if a.id == row["answer_id"]]
                    a.through = max(a.through or instant(row["at"]), instant(row["at"]))
            elif op == "restore":
                if flag:
                    napi.restore(me, "revealed", season.id)
                    season.dismissed = False
                else:
                    napi.restore(me, "comment", answer.id)
                    answer.through = None
            elif op == "clear" and n == 0:  # 자주 지우면 볼 줄이 없다
                g = instant(screen["generated_at"])
                napi.clear(me, screen["generated_at"])
                state.cleared = max(state.cleared or g, g)
            elif op == "open":
                g = instant(screen["generated_at"])
                napi.open_list(me, iso(g))
                state.opened = max(state.opened or g, g)
            now = napi.clock()
            assert shown_rows(napi, me, names) == expected_rows(state, now), (op, n, flag)
            assert napi.has_new(me) is expected_dot(state, now), (op, n, flag)

    check()
