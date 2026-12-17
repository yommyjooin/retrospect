"""계약: `docs/architecture/contracts/answers.md` "`GET /invites/{code}/answers`"의
`author_nickname`
거르기, "페이지 나누기", "쿼리 수" (#501).

- 검사 순서: `401` → `404` → `limit` → `cursor` → `question_id` `400 invalid_question` →
  `author_nickname`이 여러 번이거나 조회 키(`nickname_lookup_key`)가 `None`이면(빈 값 포함)
  `400 invalid_nickname`. 볼 수 있는 계정인지와 상관없이 먼저 한다.
- 거르기는 범위(`answer_list_scope`)를 먼저 정하고 그 안에서 `nickname_key`가 조회 키와 같은
  계정의 답만
  남긴다. 판정: 거른 응답의 답 목록(끝까지 이어 받은 것) == 거르지 않은 응답의 답 목록 중
  `nickname_key_of(author_nickname)`이 조회 키와 같은 답만 같은 순서로 남긴 것.
- 모르는 닉네임, 그 계정의 답이 범위에 없음 → `200 {"answers": [], "next_cursor": null}`.
- `next_cursor`와 `limit`은 거른 뒤의 답으로 정한다. 커서는 위치만 담는다(다른 `author_nickname`과
  섞어 보내도 그 요청의 목록에서 같은 위치 다음부터).
- 어느 닉네임을 넣어도 범위 밖의 답(공개 전 남의 답, 남의 나만 보는 답, 볼 수 있는 계정이 아닌
  요청의 남의 답)은 응답과 SQL 결과 행에 없다.
- 쿼리 수 6 이하(`author_nickname`이 있어도).
"""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import quote

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import MAX_PAGES, _auth_headers, assert_page_cursor, query_string
from tests.acceptance.support_answers import (
    AFTER,
    ONE_US,
    AnswerApi,
    Person,
    assert_answer_item,
    assert_error,
    assert_unauthorized,
    capture_app_sql,
    is_select,
    markers_in_rows,
    nickname_key_of,
    rerun_selects,
)
from tests.acceptance.support_azits import fullwidth, lookup_key
from tests.acceptance.support_lists import count_queries, insert_answers, marker

SEC = timedelta(seconds=1)


def page(
    api: AnswerApi,
    token: str | None,
    code: str,
    *,
    author: str | None = None,
    limit: str | int | None = None,
    cursor: str | None = None,
    question_id: str | None = None,
    query: str | None = None,
) -> httpx.Response:
    url = f"/invites/{code}/answers" + query_string(
        query, question_id=question_id, author_nickname=author, limit=limit, cursor=cursor
    )
    return api._keep(api.client.get(url, headers=_auth_headers(token, None)))


def page_ok(api: AnswerApi, p: Person, code: str, **kw: Any) -> dict[str, Any]:
    r = page(api, p.token, code, **kw)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    assert set(body) == {"answers", "next_cursor"}, sorted(body)
    for item in body["answers"]:
        assert_answer_item(item)
    assert_page_cursor(body["next_cursor"], body["answers"])
    limit = kw.get("limit")
    assert len(body["answers"]) <= (int(limit) if limit is not None else 50)
    return body


def walk(api: AnswerApi, p: Person, code: str, **kw: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    cursor: str | None = None
    for _ in range(MAX_PAGES):
        body = page_ok(api, p, code, cursor=cursor, **kw)
        out.extend(body["answers"])
        cursor = body["next_cursor"]
        if cursor is None:
            ids = [a["id"] for a in out]
            assert len(ids) == len(set(ids)), "이어 받는 중 같은 답이 두 번 왔다"
            return out
    raise AssertionError("next_cursor가 끝나지 않는다")


def keep_author(items: list[dict[str, Any]], author: str) -> list[dict[str, Any]]:
    key = lookup_key(author)
    assert key is not None
    return [a for a in items if nickname_key_of(a["author_nickname"]) == key]


@dataclass
class FW:
    api: AnswerApi
    owner: Person
    a: Person
    b: Person
    c: Person
    stranger: Person
    code: str
    other_code: str
    qids: list[str]
    reveal: datetime
    bodies: dict[str, str] = field(default_factory=dict)  # 이름 -> 본문
    ids: dict[str, str] = field(default_factory=dict)
    authors: dict[str, Person] = field(default_factory=dict)
    private: set[str] = field(default_factory=set)

    def people(self) -> dict[str, Person]:
        return {
            "owner": self.owner,
            "a": self.a,
            "b": self.b,
            "c": self.c,
            "stranger": self.stranger,
        }


def build(api: AnswerApi) -> FW:
    """링크 시즌 하나(질문: 공개 전 둘, 공개 뒤 하나)와 다른 시즌 하나.

    답(1초 간격): a q0, b q0, c q0, a q1, b q1(나만 보는 답으로 바꿈), c q1, 다른 시즌 a.
    주인은 답이 없다. stranger는 이 시즌에 답이 없다.
    """
    clock = api.clock
    tag = secrets.token_hex(2)
    owner = api.person(f"Own Er{tag}")
    a = api.person(f"Al Pha{tag}")
    b = api.person(f"Be Ta{tag}")
    c = api.person(f"가 나{tag}")
    stranger = api.person(f"Str{tag}")
    reveal = clock() + timedelta(days=2)
    season = api.new_season(
        owner, ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}], reveal_at=reveal
    )
    other = api.new_season(stranger, ["딴 질문"], reveal_at=reveal)
    w = FW(
        api=api,
        owner=owner,
        a=a,
        b=b,
        c=c,
        stranger=stranger,
        code=season["invite_code"],
        other_code=other["invite_code"],
        qids=[q["id"] for q in season["questions"]],
        reveal=reveal,
    )

    def put(name: str, p: Person, code: str, qid: str) -> None:
        clock.advance(SEC)
        w.bodies[name] = marker(f"author-{name}")
        item = api.answer(p, code, qid, w.bodies[name])
        w.ids[name] = item["id"]
        w.authors[name] = p

    put("a0", a, w.code, w.qids[0])
    put("b0", b, w.code, w.qids[0])
    put("c0", c, w.code, w.qids[0])
    put("a1", a, w.code, w.qids[1])
    put("b1", b, w.code, w.qids[1])
    put("c1", c, w.code, w.qids[1])
    put("a-other", a, w.other_code, other["questions"][0]["id"])
    api.set_private(b, w.ids["b1"], True)
    w.private.add("b1")
    return w


@pytest.fixture
def fw(aapi: AnswerApi) -> FW:
    return build(aapi)


def after_reveal(fw: FW) -> FW:
    fw.api.clock.set(fw.reveal + SEC)
    return fw


def nick(p: Person) -> str:
    assert p.nickname is not None
    return p.nickname


# ---------------------------------------------------------------- 검사 순서

BAD_AUTHORS = {
    "empty": "",
    "21-chars": "가" * 21,
    "zero-width-space": "Gi​ni",
    "hangul-filler": "ㅤ",
    "combining-only": "́",
    "zwj-only": "‍",
    "spaces-only": "   ",
    "tab": "지\t니",
}


@pytest.mark.parametrize("bad", list(BAD_AUTHORS), ids=list(BAD_AUTHORS))
def test_a_bad_author_nickname_is_400_invalid_nickname(fw: FW, bad: str) -> None:
    after_reveal(fw)
    for viewer in (fw.a, fw.owner, fw.stranger):
        assert_error(
            page(fw.api, viewer.token, fw.code, author=BAD_AUTHORS[bad]), 400, "invalid_nickname"
        )


def test_author_nickname_given_twice_is_400_invalid_nickname(fw: FW) -> None:
    after_reveal(fw)
    name = nick(fw.a)
    q = f"author_nickname={quote(name)}&author_nickname={quote(name)}"
    assert_error(page(fw.api, fw.a.token, fw.code, query=q), 400, "invalid_nickname")


def test_twenty_characters_is_a_valid_author_nickname(fw: FW) -> None:
    after_reveal(fw)
    body = page_ok(fw.api, fw.a, fw.code, author="가" * 20)
    assert body == {"answers": [], "next_cursor": None}


def test_the_nickname_check_comes_after_the_question_check(fw: FW) -> None:
    after_reveal(fw)
    assert_error(
        page(fw.api, fw.a.token, fw.code, author="", question_id="x"), 400, "invalid_question"
    )
    assert_error(
        page(fw.api, fw.a.token, fw.code, author="", question_id=fw.qids[0] + "0"),
        400,
        "invalid_question",
    )


def test_limit_and_cursor_errors_come_before_the_nickname_check(fw: FW) -> None:
    after_reveal(fw)
    assert_error(page(fw.api, fw.a.token, fw.code, author="", limit="0"), 400, "invalid_limit")
    assert_error(page(fw.api, fw.a.token, fw.code, author="", cursor=""), 400, "invalid_cursor")


def test_auth_and_unknown_code_come_before_the_nickname_check(fw: FW) -> None:
    after_reveal(fw)
    assert_unauthorized(page(fw.api, None, fw.code, author=""))
    assert_error(page(fw.api, fw.a.token, "ZZZZ-ZZZZ", author=""), 404, "not_found")


# -------------------- 거르기 = 거르지 않은 것에서 남기기


@pytest.mark.parametrize("viewer_name", ["owner", "a", "b"])
@pytest.mark.parametrize("limit", [None, 1, 2], ids=["default", "limit-1", "limit-2"])
def test_filtered_answers_are_the_unfiltered_ones_by_that_author_in_the_same_order(
    fw: FW, viewer_name: str, limit: int | None
) -> None:
    after_reveal(fw)
    viewer = fw.people()[viewer_name]
    full = walk(fw.api, viewer, fw.code, limit=limit)
    for author in (fw.a, fw.b, fw.c, fw.owner, fw.stranger):
        got = walk(fw.api, viewer, fw.code, limit=limit, author=nick(author))
        assert got == keep_author(full, nick(author)), (viewer_name, nick(author))


def test_filtering_combines_with_question_id(fw: FW) -> None:
    after_reveal(fw)
    full = walk(fw.api, fw.owner, fw.code, question_id=fw.qids[1])
    got = walk(fw.api, fw.owner, fw.code, question_id=fw.qids[1], author=nick(fw.c))
    assert got == keep_author(full, nick(fw.c))
    assert [a["id"] for a in got] == [fw.ids["c1"]]


def test_the_author_filter_gives_that_authors_shared_answers(fw: FW) -> None:
    after_reveal(fw)
    got = walk(fw.api, fw.owner, fw.code, author=nick(fw.a))
    assert [a["id"] for a in got] == [fw.ids["a0"], fw.ids["a1"]]
    assert [a["body"] for a in got] == [fw.bodies["a0"], fw.bodies["a1"]]
    assert all(a["author_nickname"] == nick(fw.a) for a in got)


def test_case_spacing_and_fullwidth_spellings_filter_the_same_author(fw: FW) -> None:
    after_reveal(fw)
    name = nick(fw.a)
    base = walk(fw.api, fw.owner, fw.code, author=name)
    assert [x["id"] for x in base] == [fw.ids["a0"], fw.ids["a1"]]
    for spelling in (
        name.upper(),
        name.lower(),
        name.replace(" ", ""),
        "  " + name.replace(" ", "　") + " ",
        fullwidth(name),
    ):
        assert walk(fw.api, fw.owner, fw.code, author=spelling) == base, spelling


def test_an_unknown_nickname_gives_an_empty_page(fw: FW) -> None:
    after_reveal(fw)
    body = page_ok(fw.api, fw.a, fw.code, author="없는사람" + secrets.token_hex(3))
    assert body == {"answers": [], "next_cursor": None}


def test_an_author_without_answers_in_the_scope_gives_an_empty_page(fw: FW) -> None:
    after_reveal(fw)
    for author in (fw.owner, fw.stranger):
        assert page_ok(fw.api, fw.a, fw.code, author=nick(author)) == {
            "answers": [],
            "next_cursor": None,
        }


# -------------------- 범위 밖은 어떤 닉네임으로도 안 나온다


def selects_of(fw: FW, viewer: Person, **kw: Any) -> tuple[httpx.Response, list[Any]]:
    with capture_app_sql() as captured:
        r = page(fw.api, viewer.token, fw.code, **kw)
    return r, [c for c in captured if is_select(c.statement)]


@pytest.mark.parametrize("when", [-ONE_US, -timedelta(days=1)], ids=["1us-before", "1-day-before"])
async def test_before_reveal_another_authors_answers_do_not_come_with_any_nickname(
    fw: FW, engine: Any, when: timedelta
) -> None:
    fw.api.clock.set(fw.reveal + when)
    for viewer in (fw.a, fw.owner):
        for author in (fw.b, fw.c, fw.a):
            r, selects = selects_of(fw, viewer, author=nick(author))
            assert r.status_code == 200, r.text
            ids = [x["id"] for x in r.json()["answers"]]
            if author is viewer:
                assert ids == [fw.ids["a0"], fw.ids["a1"]]
            else:
                assert ids == []
                assert r.json()["next_cursor"] is None
            others = {fw.bodies[n] for n, p in fw.authors.items() if p is not viewer}
            rows = await rerun_selects(engine, selects)
            assert markers_in_rows(rows, others) == set(), (nick(viewer), nick(author))
            for n, p in fw.authors.items():
                if p is not viewer:
                    assert fw.ids[n] not in r.text


async def test_a_viewer_who_cannot_view_the_season_gets_no_other_answers_with_any_nickname(
    fw: FW, engine: Any
) -> None:
    after_reveal(fw)
    for author in (fw.a, fw.b, fw.c, fw.stranger):
        r, selects = selects_of(fw, fw.stranger, author=nick(author))
        assert r.status_code == 200, r.text
        assert r.json() == {"answers": [], "next_cursor": None}
        rows = await rerun_selects(engine, selects)
        assert markers_in_rows(rows, set(fw.bodies.values()) - {fw.bodies["a-other"]}) == set()


@pytest.mark.parametrize("viewer_name", ["owner", "a", "c"])
async def test_another_accounts_private_answer_does_not_come_with_its_authors_nickname(
    fw: FW, engine: Any, viewer_name: str
) -> None:
    after_reveal(fw)
    viewer = fw.people()[viewer_name]
    r, selects = selects_of(fw, viewer, author=nick(fw.b))
    assert r.status_code == 200, r.text
    assert [x["id"] for x in r.json()["answers"]] == [fw.ids["b0"]]
    assert fw.ids["b1"] not in r.text
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {fw.bodies["b1"]}) == set()


def test_my_own_private_answer_comes_with_my_nickname(fw: FW) -> None:
    after_reveal(fw)
    got = walk(fw.api, fw.b, fw.code, author=nick(fw.b))
    assert [(x["id"], x["is_private"]) for x in got] == [
        (fw.ids["b0"], False),
        (fw.ids["b1"], True),
    ]


# ---------------------------------------------------------------- 페이지


def test_next_cursor_is_decided_after_filtering(fw: FW) -> None:
    after_reveal(fw)
    # a의 답은 둘. 그 뒤에 c의 답(c1)이 있지만 거른 범위에는 남은 답이 없다.
    body = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.a), limit=2)
    assert [x["id"] for x in body["answers"]] == [fw.ids["a0"], fw.ids["a1"]]
    assert body["next_cursor"] is None
    first = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.a), limit=1)
    assert [x["id"] for x in first["answers"]] == [fw.ids["a0"]]
    assert first["next_cursor"] is not None
    second = page_ok(
        fw.api, fw.owner, fw.code, author=nick(fw.a), limit=1, cursor=first["next_cursor"]
    )
    assert [x["id"] for x in second["answers"]] == [fw.ids["a1"]]
    assert second["next_cursor"] is None


def test_limit_counts_filtered_answers(fw: FW) -> None:
    after_reveal(fw)
    body = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.c), limit=1)
    assert [x["id"] for x in body["answers"]] == [fw.ids["c0"]]


def test_a_cursor_from_the_unfiltered_list_continues_the_filtered_list_at_that_position(
    fw: FW,
) -> None:
    after_reveal(fw)
    unfiltered = page_ok(fw.api, fw.owner, fw.code, limit=2)  # a0, b0
    assert [x["id"] for x in unfiltered["answers"]] == [fw.ids["a0"], fw.ids["b0"]]
    got = walk(fw.api, fw.owner, fw.code, author=nick(fw.c))
    rest = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.c), cursor=unfiltered["next_cursor"])
    assert [x["id"] for x in rest["answers"]] == [x["id"] for x in got]
    after_a0 = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.a), limit=1)
    mixed = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.b), cursor=after_a0["next_cursor"])
    assert [x["id"] for x in mixed["answers"]] == [fw.ids["b0"]]
    after_c0 = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.c), limit=1)
    mixed = page_ok(fw.api, fw.owner, fw.code, author=nick(fw.a), cursor=after_c0["next_cursor"])
    assert [x["id"] for x in mixed["answers"]] == [fw.ids["a1"]]


# ---------------------------------------------------------------- 쿼리 수


async def test_the_filtered_list_runs_at_most_six_queries(fw: FW, engine: Any) -> None:
    after_reveal(fw)
    rows = [
        {"question_id": fw.qids[0], "created_at": fw.reveal - timedelta(hours=1, seconds=i)}
        for i in range(40)
    ]
    await insert_answers(engine, rows)
    for kw in (
        {"author": nick(fw.a)},
        {"author": nick(fw.c), "limit": 1},
        {"author": "없는이름" + secrets.token_hex(2)},
        {"author": nick(fw.b), "question_id": fw.qids[1]},
    ):
        with count_queries() as captured:
            r = page(fw.api, fw.owner.token, fw.code, **kw)
        assert r.status_code == 200, r.text
        assert len(captured) <= 6, [c.statement for c in captured]


# ---------------------------------------------------------------- 성질


def test_filtering_equals_keeping_the_authors_answers_for_any_viewer_limit_and_spelling(
    fw: FW,
) -> None:
    after_reveal(fw)
    people = fw.people()
    spellings: dict[str, Callable[[str], str]] = {
        "plain": lambda s: s,
        "upper": str.upper,
        "fullwidth": fullwidth,
        "nospace": lambda s: s.replace(" ", ""),
        "padded": lambda s: " " + s + "　",
    }

    @given(
        viewer=st.sampled_from(sorted(people)),
        author=st.sampled_from(sorted(people)),
        spelling=st.sampled_from(sorted(spellings)),
        limit=st.one_of(st.none(), st.integers(1, 4)),
        question=st.one_of(st.none(), st.integers(0, 2)),
        when=st.sampled_from([-ONE_US, timedelta(0), timedelta(days=3)]),
    )
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(
        viewer: str,
        author: str,
        spelling: str,
        limit: int | None,
        question: int | None,
        when: timedelta,
    ) -> None:
        fw.api.clock.set(fw.reveal + when)
        v = people[viewer]
        qid = fw.qids[question] if question is not None else None
        name = spellings[spelling](nick(people[author]))
        full = walk(fw.api, v, fw.code, limit=limit, question_id=qid)
        got = walk(fw.api, v, fw.code, limit=limit, question_id=qid, author=name)
        assert got == keep_author(full, name)

    check()
