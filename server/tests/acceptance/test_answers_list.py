"""계약: `docs/architecture/contracts/answers.md` "`GET /invites/{code}/answers`"(#44), "용어",
"경계와 오류". 예전 `/tree` 응답의 `answers` 규칙을 옮긴 것이다.

- 로그인 필요. 인증(401), 코드(404)는 시즌 요약과 같다.
- 쿼리: `question_id`(선택), `limit`(기본 50, 1~100), `cursor`(선택).
- 검사 순서: 401 → 404 → `invalid_limit` → `invalid_cursor` → `invalid_question`.
- `200 {"answers": [AnswerItem], "next_cursor": str | null}`.
- 볼 수 있는 계정이 아니면 항상 `{"answers": [], "next_cursor": null}`
  (공개 전후, `question_id`·`cursor`와 상관없이 위 검사를 통과한 요청).
- 볼 수 있는 계정이면 그 시즌의 답(`question_id`가 있으면 그 질문의 답만). `created_at` 오름차순,
  같으면 `id` 문자열 오름차순. 공개 전: 보는 계정의 답만 준다(남의 답 행은 주인에게도 없다,
  `next_cursor`도 내 답만으로). 공개: 모든 답과 `body`.
- 새지 않는 것: 공개 전 요청과, 볼 수 있는 계정이 아닌 요청에서 실행된 모든 SELECT를 다시 실행해도
  남의 답 본문과 파생값이 없다.
- 볼 수 있는 계정이 아니면 응답에 다른 계정의 닉네임이 나오지 않는다.

페이지 나누기 공통 규칙(limit 형식, cursor, next_cursor, 이어 받기)은 `test_list_pagination.py`.

맨 아래 "#69에서 옮김"은 기반 계약에서 지운 `list_answers`의 검사 중
이 HTTP 계약에 같은 규칙이 있는데 아직 HTTP 테스트가 없던 것을 옮긴 것이다
(시계의 시간대, 답 없는 시즌, 공개 전 본문 밖 필드, `utcoffset()`이 없는 시계).
"""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta, timezone, tzinfo
from types import SimpleNamespace
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

# isort: split
from app.db.models import Answer
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    INVITE_ALPHABET,
    Factory,
    FakeClock,
    e164,
    instant,
    phone_leak_forms,
    tables_renamed,
)
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    Captured,
    Person,
    assert_error,
    assert_unauthorized,
    capture_app_sql,
    comparable,
    is_select,
    markers_in_rows,
    replace_bodies,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_lists import (
    BEFORE_KINDS,
    NOT_VIEWABLE_AFTER_KINDS,
    AnswerWorld,
    answer_key,
    build_world,
    insert_answers,
    prepare_viewer,
)

ANSWERS = Answer.__table__.name
EMPTY: dict[str, Any] = {"answers": [], "next_cursor": None}


@pytest.fixture
async def tw(aapi: AnswerApi, make: Factory) -> AnswerWorld:
    return await build_world(aapi, make)


def by_id(items: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {a["id"]: a for a in items}


def a_cursor(aapi: AnswerApi, tw: AnswerWorld) -> str:
    """이 API가 만든 유효한 커서 하나(답이 둘인 p2가 limit 1로 받은 첫 페이지의 next_cursor)."""
    cursor = aapi.answers_ok(tw.p2, tw.code, limit=1)["next_cursor"]
    assert isinstance(cursor, str)
    return cursor


# ---------------------------------------------------------------- 인증과 404


NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
def test_the_answer_list_without_a_valid_login_is_401_even_for_bad_code_and_query(
    aapi: AnswerApi, tw: AnswerWorld, authorization: str | None
) -> None:
    for code in (tw.code, "ZZZZ-ZZZU", "nope", "ZZZZZZZZ"):
        assert_unauthorized(aapi.answers_page(None, code, authorization=authorization))
        assert_unauthorized(
            aapi.answers_page(
                None,
                code,
                authorization=authorization,
                limit="0",
                cursor="",
                question_id="not-a-uuid",
            )
        )


def test_a_logged_out_or_expired_session_cannot_list_answers(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    assert aapi.logout(tw.p1.token).status_code == 204
    assert_unauthorized(aapi.answers_page(tw.p1.token, tw.code))
    clock.advance(timedelta(days=30))
    assert_unauthorized(aapi.answers_page(tw.p2.token, tw.code))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_with_a_naive_clock_the_answer_list_is_401_without_bearer_and_503_with_a_token(
    answer_app_factory: AnswerAppFactory, tw: AnswerWorld
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.answers_page(None, tw.code))
    assert_unauthorized(naive.answers_page(None, tw.code, authorization="Basic eDp5"))
    assert_error(naive.answers_page(tw.p1.token, tw.code), 503, "unavailable")
    assert_error(naive.answers_page(tw.p1.token, tw.code, limit="0"), 503, "unavailable")
    assert_error(naive.answers_page("unknownTokenUnknownToken0123", tw.code), 503, "unavailable")


async def test_a_missing_malformed_or_private_code_is_the_same_404_for_the_answer_list(
    aapi: AnswerApi, make: Factory, tw: AnswerWorld
) -> None:
    private = await make.season(
        SimpleNamespace(id=uuid.UUID(tw.owner.user_id)), visibility="private"
    )
    missing = "ZZZZZZZZ"
    while missing in (tw.code.replace("-", ""), private.invite_code):
        missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    responses = {
        "missing": aapi.answers_page(tw.p1.token, missing),
        "malformed": aapi.answers_page(tw.p1.token, "ZZZZ-ZZZU"),
        "short": aapi.answers_page(tw.p1.token, "ZZZ"),
        "season-id": aapi.answers_page(tw.p1.token, tw.season["id"]),
        "private": aapi.answers_page(tw.p1.token, private.invite_code),
        "private-owner": aapi.answers_page(tw.owner.token, private.invite_code),
    }
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == {"error": "not_found"}, name
    assert len({comparable(r) for r in responses.values()}) == 1


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(lambda c: c.replace("-", ""), id="normal"),
        pytest.param(lambda c: c.lower(), id="lowercase"),
        pytest.param(lambda c: c[:4] + "%20" + c[5:], id="space"),
    ],
)
def test_any_spelling_of_the_code_lists_the_same_answers(
    aapi: AnswerApi, tw: AnswerWorld, spell: Any
) -> None:
    assert aapi.answers_ok(tw.p1, spell(tw.code)) == aapi.answers_ok(tw.p1, tw.code)


async def test_a_database_error_while_listing_answers_is_503(
    aapi: AnswerApi, auth_db: Any, tw: AnswerWorld
) -> None:
    async with tables_renamed(auth_db):
        r = aapi.answers_page(tw.p1.token, tw.code)
    assert_error(r, 503, "unavailable")


# ---------------------------------------------------------------- 검사 순서


def test_a_missing_code_is_404_before_a_bad_limit_cursor_or_question(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    for code in ("ZZZZ-ZZZU", "ZZZZZZZZ"):
        r = aapi.answers_page(tw.p1.token, code, limit="0", cursor="", question_id="x")
        assert_error(r, 404, "not_found")


@pytest.mark.parametrize("kind", ["p1", "stranger"])
def test_a_bad_limit_is_invalid_limit_before_a_bad_cursor_or_question(
    aapi: AnswerApi, tw: AnswerWorld, kind: str
) -> None:
    token = tw.person(kind).token
    for limit in ("0", "101", "abc"):
        r = aapi.answers_page(token, tw.code, limit=limit, cursor="!!", question_id="x")
        assert_error(r, 400, "invalid_limit")


@pytest.mark.parametrize("kind", ["p1", "stranger"])
def test_a_bad_cursor_is_invalid_cursor_before_a_bad_question(
    aapi: AnswerApi, tw: AnswerWorld, kind: str
) -> None:
    token = tw.person(kind).token
    for cursor in ("A" * 201, ""):
        r = aapi.answers_page(token, tw.code, limit="10", cursor=cursor, question_id="x")
        assert_error(r, 400, "invalid_cursor")


@pytest.mark.parametrize("kind", ["p1", "owner", "stranger"])
@pytest.mark.parametrize(
    "question",
    [
        pytest.param(lambda w: "not-a-uuid", id="not-a-uuid"),
        pytest.param(lambda w: "", id="empty"),
        pytest.param(lambda w: str(uuid.uuid4()), id="unknown-uuid"),
        pytest.param(lambda w: w.other_question, id="other-season"),
        pytest.param(lambda w: w.season["id"], id="season-id"),
        pytest.param(lambda w: w.ids["p1"], id="answer-id"),
    ],
)
def test_a_question_id_that_is_not_a_question_of_this_season_is_invalid_question(
    aapi: AnswerApi, tw: AnswerWorld, kind: str, question: Any
) -> None:
    r = aapi.answers_page(tw.person(kind).token, tw.code, question_id=question(tw))
    assert_error(r, 400, "invalid_question")
    # 유효한 limit·cursor와 함께여도 같다.
    r = aapi.answers_page(
        tw.person(kind).token,
        tw.code,
        question_id=question(tw),
        limit="5",
        cursor=a_cursor(aapi, tw),
    )
    assert_error(r, 400, "invalid_question")


@pytest.mark.parametrize("kind", ["p1", "owner", "stranger"])
@pytest.mark.parametrize(
    "query",
    [
        pytest.param(
            lambda w: f"question_id={w.q_before}&question_id={w.q_before}", id="same-twice"
        ),
        pytest.param(
            lambda w: f"question_id={w.q_before}&question_id={w.q_before_2}", id="two-questions"
        ),
        pytest.param(lambda w: f"question_id=&question_id={w.q_before}", id="empty-then-valid"),
        pytest.param(
            lambda w: f"question_id={w.q_before}&limit=5&question_id={w.q_before}", id="split"
        ),
    ],
)
def test_question_id_given_twice_is_invalid_question(
    aapi: AnswerApi, tw: AnswerWorld, kind: str, query: Any
) -> None:
    # 계약 e8263c9: 같은 이름이 여러 번이면 invalid_question. 볼 수 없는 계정에게도 먼저 검사한다.
    r = aapi.answers_page(tw.person(kind).token, tw.code, query=query(tw))
    assert_error(r, 400, "invalid_question")


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(str.upper, id="uppercase"),
        pytest.param(lambda s: s.replace("-", ""), id="no-hyphens"),
        pytest.param(lambda s: "{" + s + "}", id="braces"),
        pytest.param(lambda s: "urn:uuid:" + s, id="urn"),
    ],
)
def test_question_id_in_any_form_python_uuid_accepts_is_that_question(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, spell: Any
) -> None:
    clock.set(tw.reveal)
    got = aapi.answers_ok(tw.owner, tw.code, question_id=spell(tw.q_before_2))
    assert {a["id"] for a in got["answers"]} == {tw.ids["p2_b"], tw.ids["p3"]}


# ---------------------------------------------------------------- 볼 수 있는 계정이 아님


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
        pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
        pytest.param(lambda w: w.reveal, id="at-reveal"),
        pytest.param(lambda w: w.reveal + timedelta(days=20), id="after"),
    ],
)
def test_an_account_that_cannot_view_gets_an_empty_list_and_no_nicknames(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, when: Any
) -> None:
    cursor = a_cursor(aapi, tw)
    clock.set(when(tw))
    requests = {
        "plain": {},
        "limit-1": {"limit": "1"},
        "limit-100": {"limit": "100"},
        "question": {"question_id": tw.q_before},
        "cursor": {"cursor": cursor},
        "all": {"question_id": tw.q_before_2, "cursor": cursor, "limit": "2"},
    }
    for name, kw in requests.items():
        r = aapi.answers_page(tw.stranger.token, tw.code, **kw)
        assert r.status_code == 200, (name, r.text)
        assert r.json() == EMPTY, name
        for p in (tw.owner, tw.p1, tw.p2, tw.p3):
            assert p.nickname and p.nickname not in r.text, name
        for body in tw.bodies.values():
            assert body not in r.text, name


def test_an_account_that_deleted_all_its_answers_gets_an_empty_list(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_a"]).status_code == 204
    assert aapi.answers_all(tw.p2, tw.code) != []
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_b"]).status_code == 204
    clock.set(tw.reveal + timedelta(days=1))
    assert aapi.answers_ok(tw.p2, tw.code) == EMPTY
    assert aapi.summary_ok(tw.p2, tw.code)["viewer"] == {"is_owner": False, "is_participant": False}


# ---------------------------------------------------------------- 공개 전: 볼 수 있는 계정
#
# 계약: 공개 전에는 보는 계정의 답만 준다. 다른 계정의 답 행(`id`, `question_id`,
# `author_nickname`, `created_at`)은 주인에게도 주지 않는다. `next_cursor`도 내 답만으로 정한다.


BEFORE_TIMES = [
    pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
]


@pytest.mark.parametrize("kind", ["p1", "p2", "owner"])
@pytest.mark.parametrize("when", BEFORE_TIMES)
def test_before_reveal_a_viewer_gets_only_own_answers_with_bodies(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    viewer = tw.person(kind)
    mine = tw.mine(viewer) & tw.in_season()
    got = aapi.answers_all(viewer, tw.code)
    assert [a["id"] for a in got] == [tw.ids[n] for n in tw.in_order() if n in mine]
    for item in got:
        name = tw.name_of(item["id"])
        assert item["is_mine"] is True
        assert item["body"] == tw.bodies[name]


def others_row_values(tw: AnswerWorld, viewer: Person) -> dict[str, str]:
    """보는 계정이 아닌 사람의 답 행 값(id 두 모양, 닉네임, created_at 문자열)."""
    out: dict[str, str] = {}
    for name in tw.in_season() - tw.mine(viewer):
        out[f"{name}.id"] = tw.ids[name]
        out[f"{name}.id_hex"] = uuid.UUID(tw.ids[name]).hex
        out[f"{name}.created_at"] = tw.created[name]
        out[f"{name}.body"] = tw.bodies[name]
    for p in (tw.owner, tw.p1, tw.p2, tw.p3, tw.stranger):
        if p.user_id != viewer.user_id:
            out[f"{p.nickname}.nickname"] = str(p.nickname)
    return out


@pytest.mark.parametrize("kind", ["p1", "p2", "p3", "owner"])
@pytest.mark.parametrize("when", BEFORE_TIMES)
def test_before_reveal_no_page_or_cursor_carries_another_accounts_answer_id_nickname_or_time(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    viewer = tw.person(kind)
    forbidden = others_row_values(tw, viewer)
    for qid in (None, *tw.questions()):
        for limit in (None, "1", "2"):
            cursor: str | None = None
            for _ in range(10):
                r = aapi.answers_page(
                    viewer.token, tw.code, limit=limit, cursor=cursor, question_id=qid
                )
                assert r.status_code == 200, r.text
                leaked = sorted(k for k, v in forbidden.items() if v in r.text)
                assert leaked == [], (qid, limit, leaked)
                cursor = r.json()["next_cursor"]
                if cursor is None:
                    break


@pytest.mark.parametrize(
    ("kind", "question", "pages"),
    [
        # p1의 답 하나 뒤에 p2_b, p3(남의 답)가 남는다.
        pytest.param("p1", None, 1, id="p1-all"),
        # p2_a, p2_b 뒤에 p3이 남는다.
        pytest.param("p2", None, 2, id="p2-all"),
        # 앞 하나: p2_a 뒤에 p1이 남는다.
        pytest.param("p2", 0, 1, id="p2-question"),
        # 앞 둘: p3 하나뿐, 그 앞에 p2_b가 있다.
        pytest.param("p3", 1, 1, id="p3-question"),
        # 주인은 답이 없다: 남의 답 넷이 있어도 빈 페이지 하나.
        pytest.param("owner", None, 1, id="owner-all"),
    ],
)
def test_before_reveal_next_cursor_is_null_when_only_others_answers_remain(
    aapi: AnswerApi,
    tw: AnswerWorld,
    clock: FakeClock,
    kind: str,
    question: int | None,
    pages: int,
) -> None:
    clock.set(tw.reveal - ONE_US)
    viewer = tw.person(kind)
    qid = None if question is None else tw.questions()[question]
    cursor: str | None = None
    seen: list[str] = []
    for page in range(1, pages + 1):
        body = aapi.answers_ok(viewer, tw.code, limit=1, cursor=cursor, question_id=qid)
        seen += [a["id"] for a in body["answers"]]
        cursor = body["next_cursor"]
        assert (cursor is None) is (page == pages), (page, cursor)
    mine = tw.mine(viewer) & tw.in_season()
    expected = [tw.ids[n] for n in tw.in_order() if n in mine]
    if qid is not None:
        expected = [i for i in expected if tw.question_of(tw.name_of(i)) == qid]
    assert seen == expected


def test_before_reveal_pages_are_the_same_whatever_others_answer(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    """남의 답이 어디에 몇 개 있든 공개 전 응답(커서 포함)은 바이트까지 같다(성질)."""
    viewer = tw.p2  # 답 둘: p2_a(1번째), p2_b(3번째)
    base_now = clock.now  # build_world의 답은 모두 이 시각 6~10초 전에 걸렸다
    clock.set(base_now - timedelta(seconds=20))
    others = [aapi.person(f"딴사람{i}{secrets.token_hex(2)}") for i in range(3)]

    def walk(limit: str | None, qid: str | None) -> list[bytes]:
        out: list[bytes] = []
        cursor: str | None = None
        for _ in range(10):
            r = aapi.answers_page(
                viewer.token, tw.code, limit=limit, cursor=cursor, question_id=qid
            )
            assert r.status_code == 200, r.text
            out.append(r.content)
            cursor = r.json()["next_cursor"]
            if cursor is None:
                return out
        raise AssertionError("next_cursor가 끝나지 않는다")

    shapes = [(lim, qid) for lim in (None, "1", "2") for qid in (None, tw.q_before, tw.q_before_2)]
    clock.set(tw.reveal - ONE_US)
    baseline = {shape: walk(*shape) for shape in shapes}

    @given(
        placements=st.lists(
            st.tuples(st.integers(0, 2), st.sampled_from([0, 1]), st.integers(-3, 30)),
            min_size=1,
            max_size=3,
            unique_by=lambda t: (t[0], t[1]),
        )
    )
    @settings(
        max_examples=25,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(placements: list[tuple[int, int, int]]) -> None:
        made: list[tuple[Person, str]] = []
        try:
            for who, q, sec in placements:
                # 공개 전 질문에 남이 거는 시각: tw의 답들 앞, 사이, 뒤 어디든.
                clock.set(base_now - timedelta(seconds=9) + timedelta(seconds=sec))
                qid = [tw.q_before, tw.q_before_2][q]
                made.append((others[who], aapi.answer(others[who], tw.code, qid, "남의 답")["id"]))
            clock.set(tw.reveal - ONE_US)
            for shape in shapes:
                assert walk(*shape) == baseline[shape], (shape, placements)
        finally:
            clock.set(tw.reveal - timedelta(days=1))
            for p, answer_id in made:
                assert aapi.delete_answer(p.token, answer_id).status_code == 204

    check()


# ---------------------------------------------------------------- 공개: 볼 수 있는 계정


@pytest.mark.parametrize("kind", ["p1", "p2", "owner"])
@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal, id="at-reveal"),
        pytest.param(lambda w: w.reveal + ONE_US, id="1us-after"),
        pytest.param(lambda w: w.reveal + timedelta(days=25), id="after"),
    ],
)
def test_from_reveal_a_viewer_sees_every_body(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    viewer = tw.person(kind)
    got = by_id(aapi.answers_all(viewer, tw.code))
    assert set(got) == {tw.ids[n] for n in tw.in_season()}
    mine = tw.mine(viewer)
    for name in tw.in_season():
        assert got[tw.ids[name]]["body"] == tw.bodies[name], name
        assert got[tw.ids[name]]["is_mine"] is (name in mine), name


def test_an_after_reveal_answer_is_in_the_list_with_its_body(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal + timedelta(hours=1))
    item = aapi.answer(tw.p1, tw.code, tw.q_after, "읽고 나니 따뜻하다")
    got = by_id(aapi.answers_all(tw.p2, tw.code))
    assert got[item["id"]]["body"] == "읽고 나니 따뜻하다"
    assert got[item["id"]]["question_id"] == tw.q_after
    assert aapi.answers_ok(tw.stranger, tw.code) == EMPTY


# ---------------------------------------------------------------- question_id로 거르기


@pytest.mark.parametrize(
    "when", [pytest.param(-ONE_US, id="1us-before"), pytest.param(timedelta(0), id="at-reveal")]
)
def test_question_id_keeps_only_that_questions_answers_with_the_same_body_rules(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, when: timedelta
) -> None:
    clock.set(tw.reveal + when)
    revealed = when >= timedelta(0)
    # 공개 전에는 p1의 답만 남는다.
    expected = {
        tw.q_before: ["p2_a", "p1"],
        tw.q_before_2: ["p2_b", "p3"],
        tw.q_after: [],
    }
    for qid, names in expected.items():
        names = [n for n in names if revealed or n == "p1"]
        got = aapi.answers_all(tw.p1, tw.code, question_id=qid)
        assert [a["id"] for a in got] == [tw.ids[n] for n in names], qid
        assert all(a["question_id"] == qid for a in got)
        for a, n in zip(got, names, strict=True):
            assert a["body"] == tw.bodies[n], n
            assert a["is_mine"] is (n == "p1")


def test_question_id_of_a_question_with_no_answers_is_an_empty_page(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    assert aapi.answers_ok(tw.owner, tw.code, question_id=tw.q_after) == EMPTY


def test_the_filtered_list_is_the_full_list_restricted_to_that_question(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    full = aapi.answers_all(tw.owner, tw.code)
    for qid in tw.questions():
        filtered = aapi.answers_all(tw.owner, tw.code, question_id=qid)
        assert filtered == [a for a in full if a["question_id"] == qid]


# ---------------------------------------------------------------- limit 기본값과 범위


async def _season_with_many_answers(
    aapi: AnswerApi, auth_db: Any, n: int
) -> tuple[Person, str, list[str]]:
    """남의 답 n개가 있는 시즌. 주인이 모두 보도록 시계를 공개 시각으로 옮긴다."""
    owner = aapi.person(f"많은답{secrets.token_hex(3)}")
    reveal = aapi.clock() + timedelta(days=1)
    season = aapi.new_season(owner, ["많이"], reveal_at=reveal)
    qid = season["questions"][0]["id"]
    base = aapi.clock() - timedelta(hours=1)
    ids = await insert_answers(
        auth_db,
        [{"question_id": qid, "created_at": base + i * ONE_US} for i in range(n)],
    )
    aapi.clock.set(reveal)
    return owner, season["invite_code"], ids


@pytest.mark.parametrize(
    ("n", "first_len", "has_next"),
    [
        pytest.param(49, 49, False, id="49"),
        pytest.param(50, 50, False, id="50"),
        pytest.param(51, 50, True, id="51"),
    ],
)
async def test_the_default_limit_is_50(
    aapi: AnswerApi, auth_db: Any, n: int, first_len: int, has_next: bool
) -> None:
    owner, code, ids = await _season_with_many_answers(aapi, auth_db, n)
    page = aapi.answers_ok(owner, code)
    assert [a["id"] for a in page["answers"]] == ids[:first_len]
    assert (page["next_cursor"] is not None) is has_next


@pytest.mark.parametrize("limit", ["1", "100"])
async def test_limit_1_and_100_are_accepted(aapi: AnswerApi, auth_db: Any, limit: str) -> None:
    owner, code, ids = await _season_with_many_answers(aapi, auth_db, 101)
    page = aapi.answers_ok(owner, code, limit=limit)
    assert [a["id"] for a in page["answers"]] == ids[: int(limit)]
    assert page["next_cursor"] is not None


@pytest.mark.parametrize("limit", ["0", "101", "1000"])
def test_limit_outside_1_to_100_is_invalid_limit(
    aapi: AnswerApi, tw: AnswerWorld, limit: str
) -> None:
    assert_error(aapi.answers_page(tw.p1.token, tw.code, limit=limit), 400, "invalid_limit")


# ---------------------------------------------------------------- 순서와 범위


async def test_answers_are_ordered_by_created_at_then_id_string(
    aapi: AnswerApi, make: Factory, tw: AnswerWorld, clock: FakeClock
) -> None:
    same = clock.now
    extra = [aapi.person(f"동시각{i}") for i in range(4)]
    for p in extra:
        clock.set(same)
        aapi.answer(p, tw.code, tw.q_before, "같은 시각")
    early = await make.answer(
        SimpleNamespace(id=uuid.UUID(tw.q_before)),
        nickname="이른답",
        created_at=tw.reveal - timedelta(days=30),
    )
    clock.set(tw.reveal)
    for viewer in (tw.p1, tw.owner):
        for limit in (None, "1", "3"):
            items = aapi.answers_all(viewer, tw.code, limit=limit)
            keys = [answer_key(a) for a in items]
            assert keys == sorted(keys)
            assert items[0]["id"] == str(early.id)
            tied = [a["id"] for a in items if instant(a["created_at"]) == same]
            assert len(tied) == 4 and tied == sorted(tied)


def test_answers_of_other_seasons_are_not_in_the_list(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    for viewer in (tw.owner, tw.p1):
        items = aapi.answers_all(viewer, tw.code)
        assert tw.ids["other_season"] not in by_id(items)
        assert tw.bodies["other_season"] not in str(items)


async def test_answer_fields_equal_the_stored_rows(
    aapi: AnswerApi, auth_db: Any, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    got = by_id(aapi.answers_all(tw.owner, tw.code))
    async with auth_db.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    f"SELECT id, question_id, author_nickname, created_at, body FROM {ANSWERS} "  # noqa: S608
                    "WHERE id = ANY(:ids)"
                ),
                {"ids": [uuid.UUID(tw.ids[n]) for n in tw.in_season()]},
            )
        ).all()
    assert len(rows) == len(got) == 4
    for row in rows:
        item = got[str(row[0])]
        assert item["question_id"] == str(row[1])
        assert item["author_nickname"] == row[2]
        assert instant(item["created_at"]) == row[3]
        assert item["body"] == row[4]


# ---------------------------------------------------------------- 응답에 나오지 않는 것


def test_answer_list_responses_contain_no_account_id_or_phone(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    people = (tw.owner, tw.p1, tw.p2, tw.p3, tw.stranger)
    forbidden: list[str] = []
    for p in people:
        forbidden += [p.user_id, p.user_id.replace("-", ""), mask_phone(e164(p.phone))]
        forbidden += phone_leak_forms(p.phone)
    for when in (tw.reveal - ONE_US, tw.reveal):
        clock.set(when)
        for p in people:
            for limit in ("1", "100"):
                r = aapi.answers_page(p.token, tw.code, limit=limit)
                assert r.status_code == 200
                for value in forbidden:
                    assert value not in r.text, value


# ---------------------------------------------------------------- 새지 않는 것: SELECT 다시 실행
#
# 판정 기준(계약): 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 별도 연결에서 다시 실행한
# 결과 행 어디에도 보는 계정이 아닌 사람의 답 본문이 없다(표지 검사).
# 파생값(길이, 해시, 일부분)은 차분으로 판정한다: 다시 실행한 결과(R1)를 얻고,
# 남의 답 본문만 길이·내용이 다른 값으로 바꾼 뒤 다시 실행한 결과(R2)가 R1과 같아야 한다.


async def capture_list(aapi: AnswerApi, viewer: Person, code: str, **kw: Any) -> list[Captured]:
    with capture_app_sql() as captured:
        r = aapi.answers_page(viewer.token, code, **kw)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "답 목록 요청에서 SELECT를 잡지 못했다 (앱 엔진의 SQL이 잡혀야 한다)"
    return selects


def leak_times() -> list[Any]:
    return [
        pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
        pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    ]


LIST_SHAPES = [
    pytest.param({}, id="plain"),
    pytest.param({"limit": "1"}, id="limit-1"),
    pytest.param({"question_id": "q_before_2"}, id="question"),
]


def resolve(tw: AnswerWorld, kw: dict[str, str]) -> dict[str, str]:
    out = dict(kw)
    if out.get("question_id") == "q_before_2":
        out["question_id"] = tw.q_before_2
    return out


@pytest.mark.parametrize("kind", BEFORE_KINDS)
@pytest.mark.parametrize("when", leak_times())
@pytest.mark.parametrize("shape", LIST_SHAPES)
async def test_rerun_of_every_select_before_reveal_returns_no_others_answer_body(
    aapi: AnswerApi,
    engine: Any,
    tw: AnswerWorld,
    clock: FakeClock,
    kind: str,
    when: Any,
    shape: dict[str, str],
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    mine = tw.mine(viewer)
    others = set(tw.bodies) - mine
    assert others

    selects = await capture_list(aapi, viewer, tw.code, **resolve(tw, shape))
    rows = await rerun_selects(engine, selects)
    leaked = markers_in_rows(rows, {tw.bodies[n] for n in others})
    assert leaked == set(), (
        f"공개 전 {kind} 답 목록 조회의 SELECT 결과 행에 남의 답 본문이 실려 옴: "
        f"{sorted(n for n in others if tw.bodies[n] in leaked)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    if not shape:
        # 대조군: 이 시즌의 내 답 본문은 응답에 있으므로 다시 실행한 결과 행에도 나타나야 한다.
        mine_here = {tw.bodies[n] for n in mine & tw.in_season()}
        assert markers_in_rows(rows, mine_here) == mine_here


@pytest.mark.parametrize("kind", BEFORE_KINDS)
@pytest.mark.parametrize("when", leak_times())
@pytest.mark.parametrize("shape", LIST_SHAPES)
async def test_rerun_before_reveal_does_not_depend_on_others_answer_bodies(
    aapi: AnswerApi,
    engine: Any,
    tw: AnswerWorld,
    clock: FakeClock,
    kind: str,
    when: Any,
    shape: dict[str, str],
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    others = set(tw.bodies) - tw.mine(viewer)

    selects = await capture_list(aapi, viewer, tw.code, **resolve(tw, shape))
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, (
        f"공개 전 {kind} 답 목록 조회의 SELECT 결과가 남의 답 본문에 따라 달라짐 "
        f"(본문 또는 길이·해시·일부분 같은 파생값이 실려 옴)\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


@pytest.mark.parametrize("kind", NOT_VIEWABLE_AFTER_KINDS)
@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal, id="at-reveal"),
        pytest.param(lambda w: w.reveal + timedelta(days=10), id="after"),
    ],
)
@pytest.mark.parametrize("shape", LIST_SHAPES)
async def test_rerun_for_an_account_that_cannot_view_after_reveal_returns_no_body(
    aapi: AnswerApi,
    engine: Any,
    tw: AnswerWorld,
    clock: FakeClock,
    kind: str,
    when: Any,
    shape: dict[str, str],
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    assert tw.mine(viewer) & tw.in_season() == set()
    others = set(tw.bodies) - tw.mine(viewer)

    selects = await capture_list(aapi, viewer, tw.code, **resolve(tw, shape))
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {tw.bodies[n] for n in others}) == set(), (
        f"공개 뒤 {kind}(볼 수 있는 계정 아님) 답 목록 조회의 SELECT에 답 본문이 실려 옴\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, "볼 수 있는 계정이 아닌 조회의 SELECT 결과가 답 본문에 따라 달라짐"


@pytest.mark.parametrize("kind", ["owner_without_answers", "participant_one_answer"])
async def test_rerun_after_reveal_for_a_viewer_does_depend_on_others_bodies(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld, clock: FakeClock, kind: str
) -> None:
    # 대조군: 공개 뒤 볼 수 있는 계정은 같은 절차에서 남의 본문을 바꾸면 결과가 달라져야 한다.
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(tw.reveal)
    others = tw.in_season() - tw.mine(viewer)
    selects = await capture_list(aapi, viewer, tw.code)
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {tw.bodies[n] for n in others}) == {tw.bodies[n] for n in others}
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2


async def test_rerun_before_reveal_does_depend_on_my_own_body(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld, clock: FakeClock
) -> None:
    # 대조군: 차분 판정이 실제로 동작한다(내 본문을 바꾸면 결과가 달라진다).
    clock.set(tw.reveal - ONE_US)
    selects = await capture_list(aapi, tw.p1, tw.code)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, {"p1"})
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2


# ---------------------------------------------------------------- 성질

VIEWERS = ["owner", "p1", "p2", "stranger"]


def test_answer_list_rules_hold_for_any_viewer_time_filter_and_limit(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    start = clock.now
    span = int((tw.reveal - start + timedelta(days=20)) / ONE_US)
    reveal_offset = int((tw.reveal - start) / ONE_US)

    @given(
        offset=st.one_of(
            st.integers(0, span),
            st.sampled_from([reveal_offset - 1, reveal_offset, reveal_offset + 1]),
        ),
        kind=st.sampled_from(VIEWERS),
        question=st.sampled_from([None, 0, 1, 2]),
        limit=st.one_of(st.none(), st.integers(1, 100)),
    )
    @settings(
        max_examples=80,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(offset: int, kind: str, question: int | None, limit: int | None) -> None:
        now = clock.set(start + offset * ONE_US)
        viewer = tw.person(kind)
        qid = None if question is None else tw.questions()[question]
        got = aapi.answers_all(viewer, tw.code, question_id=qid, limit=limit)
        if kind == "stranger":
            assert got == []
            return
        mine = tw.mine(viewer)
        revealed = now >= tw.reveal
        names = [
            n
            for n in tw.in_order()
            if (qid is None or tw.question_of(n) == qid) and (revealed or n in mine)
        ]
        assert [a["id"] for a in got] == [tw.ids[n] for n in names], (kind, now, qid)
        for item, name in zip(got, names, strict=True):
            assert item["body"] == tw.bodies[name], (name, now)
            assert item["is_mine"] is (name in mine)

    check()


# ---------------------------------------------------------- #69에서 옮김 (`list_answers` 검사)

CLOCK_OFFSETS = [
    pytest.param(UTC, id="utc"),
    pytest.param(timezone(timedelta(hours=-11)), id="minus-11"),
    pytest.param(timezone(timedelta(hours=14)), id="plus-14"),
    pytest.param(timezone.min, id="min-offset"),
    pytest.param(timezone.max, id="max-offset"),
]


@pytest.mark.parametrize("offset", CLOCK_OFFSETS)
def test_reveal_is_compared_as_an_instant_whatever_offset_the_clock_returns(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, offset: timezone
) -> None:
    # 계약: 공개 전 = `clock() < reveal_at`, 공개 = `clock() >= reveal_at`(같은 순간 비교).
    viewer = tw.p1
    mine = tw.mine(viewer)
    clock.set((tw.reveal - ONE_US).astimezone(offset))
    got = by_id(aapi.answers_all(viewer, tw.code))
    assert set(got) == {tw.ids[n] for n in mine}, "1us-before"
    clock.set(tw.reveal.astimezone(offset))
    got = by_id(aapi.answers_all(viewer, tw.code))
    for name in tw.in_season():
        assert got[tw.ids[name]]["body"] == tw.bodies[name], (name, "at-reveal")


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(timedelta(days=-1), id="before"),
        pytest.param(-ONE_US, id="1us-before"),
        pytest.param(timedelta(0), id="at-reveal"),
        pytest.param(timedelta(days=20), id="after"),
    ],
)
def test_the_owner_of_a_season_without_answers_gets_an_empty_list(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, when: timedelta
) -> None:
    owner = aapi.person(f"빈주인{secrets.token_hex(3)}")
    season = aapi.new_season(owner, ["아직 아무도 답하지 않은 질문"], reveal_at=tw.reveal)
    clock.set(tw.reveal + when)
    assert aapi.answers_ok(owner, season["invite_code"]) == EMPTY
    qid = season["questions"][0]["id"]
    assert aapi.answers_ok(owner, season["invite_code"], question_id=qid) == EMPTY


class _OffsetlessTZ(tzinfo):
    """tzinfo는 붙어 있지만 utcoffset()이 None이다. 파이썬 정의상 이런 datetime은 naive다."""

    def utcoffset(self, dt: datetime | None) -> timedelta | None:
        return None

    def dst(self, dt: datetime | None) -> timedelta | None:
        return None

    def tzname(self, dt: datetime | None) -> str | None:
        return "OFFSETLESS"


class OffsetlessClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0, tzinfo=_OffsetlessTZ())


def test_with_an_offsetless_clock_the_answer_list_is_401_without_bearer_and_503_with_a_token(
    answer_app_factory: AnswerAppFactory, tw: AnswerWorld
) -> None:
    now = OffsetlessClock()()
    assert now.tzinfo is not None and now.utcoffset() is None
    app = answer_app_factory(app_clock=OffsetlessClock())
    assert_unauthorized(app.answers_page(None, tw.code))
    assert_error(app.answers_page(tw.p1.token, tw.code), 503, "unavailable")
    assert_error(app.answers_page("unknownTokenUnknownToken0123", tw.code), 503, "unavailable")
