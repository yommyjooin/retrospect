"""성질 기반 테스트(hypothesis).

계약: `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)".

1. 검사 순서: 보태기·고치기 요청이 어느 단계들에 함께 걸리든, 응답은 걸린 단계 중
   가장 앞 단계의 것이다.
   성공은 어느 단계에도 걸리지 않을 때뿐이다.
2. 욕설 거르기: 앞뒤 공백을 지운 글을 닉네임 정리 1-4로 정리하고 띄어쓰기로 나눈 낱말마다 비교 키를
   만들어, 어느 낱말이든 "막는 이름" 3번에 걸리면 `400 question_text_blocked`, 아니면 `201`.
   (1·2번 사칭 낱말은 쓰지 않는다.) 기대값은 목록 파일(`app/nickname_words.toml`)에 계약 규칙을
   적용해 계산한다.
3. `position` 불변식: 보태기·고치기·지우기와 시즌 주인의 구역·순서·보관을 어떤 순서로 섞어도, 성공한
   요청 뒤마다 그 시즌 질문 행의 `position`은 1..N이고 공개 전 질문 행은 구역 순위가 줄지 않는다.
   보태기·보탠 사람의 지우기는 다른 행끼리의 상대 순서를 바꾸지 않는다.
"""

from __future__ import annotations

import itertools
import uuid
from dataclasses import dataclass
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import AnswerApi, nickname_key_of, nickname_precis
from tests.acceptance.support_contribute import (
    CW,
    DAY,
    Contrib,
    assert_positions,
    make_cw,
    question_rows,
)
from tests.acceptance.support_nickname import Words, _occurrences, load_words
from tests.acceptance.support_season_manage import Manage

SETTINGS = settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)

_serial = itertools.count()


# ---------------------------------------------------------------- 1. 검사 순서 (보태기)


PROFANE_DUP = "시발 같은 하루였나?"
PLAIN_DUP = "평범한 같은 글"


@dataclass(frozen=True)
class PostCase:
    no_auth: bool
    bad_code: bool
    broken_body: bool
    who: str  # "a" | "loner" | "owner"
    when: str  # "open" | "after-deadline" | "revealed"
    closed: bool
    long_text: bool
    bad_zone: bool
    profane: bool
    dup: bool
    full: bool


post_cases = st.builds(
    PostCase,
    no_auth=st.booleans(),
    bad_code=st.booleans(),
    broken_body=st.booleans(),
    who=st.sampled_from(["a", "loner", "owner"]),
    when=st.sampled_from(["open", "after-deadline", "revealed"]),
    closed=st.booleans(),
    long_text=st.booleans(),
    bad_zone=st.booleans(),
    profane=st.booleans(),
    dup=st.booleans(),
    full=st.booleans(),
)


def expected_post(case: PostCase) -> tuple[int, str | None]:
    if case.no_auth:
        return 401, "unauthorized"
    if case.bad_code:
        return 404, "not_found"
    if case.broken_body:
        return 400, "invalid_body"
    if case.who != "a":
        return 403, "not_contributor"
    if case.when == "revealed":
        return 409, "season_revealed"
    if case.closed:
        return 409, "season_closed"
    if case.when == "after-deadline":
        return 409, "contribute_closed"
    if case.long_text:
        return 400, "invalid_question_text"
    if case.bad_zone:
        return 400, "invalid_zone"
    if case.profane:
        return 400, "question_text_blocked"
    if case.dup:
        return 409, "duplicate_question"
    if case.full:
        return 409, "too_many_questions"
    return 201, None


def _set_state(api: AnswerApi, clock: FakeClock, w: CW, *, closed: bool, when: str) -> None:
    m = Manage(api)
    clock.set(w.closes_at - DAY)
    r = m.close(w.owner.token, w.id) if closed else m.reopen(w.owner.token, w.id)
    assert r.status_code == 200, r.text
    clock.set(
        {
            "open": w.closes_at - DAY,
            "after-deadline": w.closes_at + DAY / 24,
            "revealed": w.reveal_at + DAY,
        }[when]
    )


def _text(*, long_text: bool, profane: bool, dup: bool) -> str:
    if long_text:
        return "가" * 201
    if profane and dup:
        return PROFANE_DUP
    if profane:
        return f"시발 새 글 {next(_serial)}"
    if dup:
        return PLAIN_DUP
    return f"새 글 {next(_serial)}"


def test_post_answers_with_the_earliest_failing_step(aapi: AnswerApi, clock: FakeClock) -> None:
    c = Contrib(aapi)
    base = [(PROFANE_DUP, "present"), (PLAIN_DUP, "present")]
    normal = make_cw(aapi, [*base, ("공개일", None)])
    full = make_cw(aapi, base + [(f"주인 질문 {i}", "present") for i in range(28)])

    @SETTINGS
    @given(case=post_cases)
    def run(case: PostCase) -> None:
        w = full if case.full else normal
        _set_state(aapi, clock, w, closed=case.closed, when=case.when)
        who = {"a": w.a, "loner": w.loner, "owner": w.owner}[case.who]
        token = None if case.no_auth else who.token
        code = "ZZZZ-ZZZZ" if case.bad_code else w.code
        body: dict[str, Any] = {
            "text": _text(long_text=case.long_text, profane=case.profane, dup=case.dup)
        }
        if case.bad_zone:
            body["zone"] = "today"
        r = c.post(token, code, content=b"{") if case.broken_body else c.post(token, code, body)
        status, error = expected_post(case)
        assert r.status_code == status, (case, r.status_code, r.text)
        if error is not None:
            assert r.json() == {"error": error}, (case, r.text)
        else:
            c.delete_ok(w.a, w.code, r.json()["question_id"])

    run()


# ---------------------------------------------------------------- 1. 검사 순서 (고치기)


@dataclass(frozen=True)
class PatchCase:
    no_auth: bool
    bad_code: bool
    target: str  # "free" | "locked" | "others" | "owner"
    bad_bundle: bool
    when: str
    closed: bool
    long_text: bool
    bad_zone: bool
    profane: bool
    dup: bool


patch_cases = st.builds(
    PatchCase,
    no_auth=st.booleans(),
    bad_code=st.booleans(),
    target=st.sampled_from(["free", "locked", "others", "owner"]),
    bad_bundle=st.booleans(),
    when=st.sampled_from(["open", "after-deadline", "revealed"]),
    closed=st.booleans(),
    long_text=st.booleans(),
    bad_zone=st.booleans(),
    profane=st.booleans(),
    dup=st.booleans(),
)


def expected_patch(case: PatchCase) -> tuple[int, str | None]:
    if case.no_auth:
        return 401, "unauthorized"
    if case.bad_code:
        return 404, "not_found"
    if case.target in ("others", "owner"):
        return 404, "not_found"
    if case.bad_bundle:
        return 400, "invalid_body"
    if case.when == "revealed":
        return 409, "season_revealed"
    if case.closed:
        return 409, "season_closed"
    if case.when == "after-deadline":
        return 409, "contribute_closed"
    if case.target == "locked":
        return 409, "question_locked"
    if case.long_text:
        return 400, "invalid_question_text"
    if case.bad_zone:
        return 400, "invalid_zone"
    if case.profane:
        return 400, "question_text_blocked"
    if case.dup:
        return 409, "duplicate_question"
    return 204, None


def test_patch_answers_with_the_earliest_failing_step(aapi: AnswerApi, clock: FakeClock) -> None:
    c = Contrib(aapi)
    w = make_cw(aapi, [(PLAIN_DUP, "past"), (PROFANE_DUP, "present"), ("공개일", None)])
    targets = {
        "free": c.add(w.a, w.code, "가람 답 없는 질문"),
        "locked": c.add(w.a, w.code, "가람 답 있는 질문"),
        "others": c.add(w.b, w.code, "나래가 보탠 질문"),
        "owner": w.q(PLAIN_DUP),
    }
    aapi.answer(w.b, w.code, targets["locked"], "잠그는 답")

    @SETTINGS
    @given(case=patch_cases)
    def run(case: PatchCase) -> None:
        _set_state(aapi, clock, w, closed=case.closed, when=case.when)
        token = None if case.no_auth else w.a.token
        code = "ZZZZ-ZZZZ" if case.bad_code else w.code
        text_ = _text(long_text=case.long_text, profane=case.profane, dup=case.dup)
        body: dict[str, Any] = {"text": text_, "zone": "today" if case.bad_zone else "future"}
        if case.bad_bundle:
            body["zone_index"] = 0
        r = c.patch(token, code, targets[case.target], body)
        status, error = expected_patch(case)
        assert r.status_code == status, (case, r.status_code, r.text)
        if error is not None:
            assert r.json() == {"error": error}, (case, r.text)

    run()


# ---------------------------------------------------------------- 2. 욕설 거르기


WORDS: Words = load_words()


def rule3_blocked(k: str) -> bool:
    """ "막는 이름" 3번만(계약). `k`는 낱말 하나의 비교 키."""
    allowed = [span for w in WORDS.keys("profanity_allow") for span in _occurrences(k, w)]
    for p in WORDS.keys("profanity"):
        for s, e in _occurrences(k, p):
            if not any(a <= s and e <= b for a, b in allowed):
                return True
    return False


def expected_blocked(text_: str) -> bool:
    cleaned = nickname_precis(text_.strip())
    return any(rule3_blocked(nickname_key_of(word)) for word in cleaned.split(" "))


SAFE = [
    "올해",
    "가장",
    "고마웠던",
    "순간은",
    "무엇",
    "하루",
    "시",
    "발",
    "점",
    "그",
    "레",
    "ap",
    "e",
]
PIECES = st.sampled_from(
    SAFE
    + list(WORDS.lists["profanity"][:20])
    + ["rape", "grape", "Rape", "GRAPE"]
    + list(WORDS.lists["profanity_allow"])
)
SEPARATORS = st.sampled_from([" ", "  ", "", "\u3000", "\u00a0"])


@st.composite
def question_texts(draw: st.DrawFn) -> str:
    pieces = draw(st.lists(PIECES, min_size=1, max_size=6))
    seps = draw(st.lists(SEPARATORS, min_size=len(pieces), max_size=len(pieces)))
    body = "".join(p + s for p, s in zip(pieces, seps, strict=True))
    return f"{body} 물음{next(_serial)}"


def test_the_profanity_filter_works_word_by_word(aapi: AnswerApi) -> None:
    c = Contrib(aapi)
    w = make_cw(aapi)

    @SETTINGS
    @given(text_=question_texts())
    def run(text_: str) -> None:
        r = c.post(w.a.token, w.code, {"text": text_})
        if expected_blocked(text_):
            assert r.status_code == 400, (text_, r.status_code, r.text)
            assert r.json() == {"error": "question_text_blocked"}
        else:
            assert r.status_code == 201, (text_, r.status_code, r.text)
            c.delete_ok(w.a, w.code, r.json()["question_id"])

    run()


# ---------------------------------------------------------------- 3. position 불변식


OPS = st.lists(
    st.tuples(
        st.sampled_from(
            [
                "contribute-a",
                "contribute-b",
                "patch-zone",
                "patch-text-zone",
                "delete-mine",
                "owner-zone",
                "owner-move",
                "owner-archive",
            ]
        ),
        st.sampled_from(["past", "present", "future"]),
        st.integers(min_value=0, max_value=40),
    ),
    min_size=1,
    max_size=12,
)


async def test_positions_stay_1_to_n_and_zone_ordered_under_any_sequence(
    aapi: AnswerApi, auth_db: Any
) -> None:
    c = Contrib(aapi)
    m = Manage(aapi)
    w = make_cw(aapi)
    mine: dict[str, list[str]] = {"a": [], "b": []}

    async def rows() -> list[dict[str, Any]]:
        return await question_rows(auth_db, w.id)

    import asyncio

    loop = asyncio.get_running_loop()

    def db_rows() -> list[dict[str, Any]]:
        return asyncio.run_coroutine_threadsafe(rows(), loop).result(timeout=30)

    @SETTINGS
    @given(ops=OPS)
    def run(ops: list[tuple[str, str, int]]) -> None:
        for op, zone, n in ops:
            before = db_rows()
            moved: str | None = None
            removed: str | None = None
            if op.startswith("contribute"):
                who = w.a if op.endswith("a") else w.b
                r = c.post(
                    who.token, w.code, {"text": f"성질 {uuid.uuid4().hex[:8]}", "zone": zone}
                )
                # 새 글이라 30개·200행 상한 말고는 늘 된다.
                assert r.status_code == 201 or r.json() == {"error": "too_many_questions"}, r.text
                if r.status_code == 201:
                    moved = r.json()["question_id"]
                    mine["a" if who is w.a else "b"].append(moved)
            elif op in ("patch-zone", "patch-text-zone", "delete-mine"):
                if not mine["a"]:
                    continue
                qid = mine["a"][n % len(mine["a"])]
                if op == "delete-mine":
                    r = c.delete(w.a.token, w.code, qid)
                    if r.status_code == 204:
                        removed = qid
                        mine["a"].remove(qid)
                else:
                    body: dict[str, Any] = {"zone": zone}
                    if op == "patch-text-zone":
                        body["text"] = f"고친 {uuid.uuid4().hex[:8]}"
                    r = c.patch(w.a.token, w.code, qid, body)
                    moved = qid
            else:
                visible = [x for x in before if x["state"] == "visible" and x["zone"]]
                target = visible[n % len(visible)]["id"]
                if op == "owner-zone":
                    r = m.patch_question(w.owner.token, w.id, target, {"zone": zone})
                elif op == "owner-move":
                    r = m.patch_question(w.owner.token, w.id, target, {"zone_index": n % 5 + 1})
                else:
                    r = m.archive(w.owner.token, w.id, target)
                moved = target
            assert r.status_code < 500, (op, r.status_code, r.text)
            after = db_rows()
            assert_positions(after)
            if r.status_code >= 400:
                assert after == before, (op, r.text)
                continue
            if op.startswith("contribute") or op == "delete-mine":
                keep = [x["id"] for x in before if x["id"] != removed]
                assert [x["id"] for x in after if x["id"] != moved] == keep, op

    await asyncio.to_thread(run)
