"""계약(#137, 12-05 대표 결정 F, flows.md C-36):
`docs/architecture/contracts/seasons.md` "초대 화면 시즌 (`InviteSeason`)", "`GET /invites/{code}`",
"실행 환경"(naive·예외 `clock`), "경계 사례"; `docs/architecture/contracts/answers.md`
"seasons 계약에 더하는 것 (질문 종류)", "`GET /invites/{code}/summary`".

- 공개 전(`clock() < reveal_at`)에는 `InviteSeason`에서 `answer_phase`가 `"after_reveal"`인 질문의
  `text`가 `null`이다. 그 질문의 `id`, `position`, `answer_phase`는 그대로다.
- 공개(`clock() >= reveal_at`)부터는 `text`가 저장된 글이다.
- `"before_reveal"` 질문의 `text`는 공개 전후 모두 저장된 글이다.
- 보는 사람(로그인 안 함, 함께하지 않은 사람, 참여자, 시즌 주인)과 상관없이 같다.
- `InviteSeason`을 주는 요청: `GET /invites/{code}`, `GET /invites/{code}/summary`의 `season`.
- `SeasonDetail`(`POST /seasons` 응답, `GET /seasons`, `GET /seasons/{season_id}`)의 `text`는 늘
  저장된 글이다.
- 경계: `reveal_at - 1µs`에 `null`, `reveal_at`에 저장된 글. 같은 시즌의 `SeasonDetail`은 두 시각
  모두 저장된 글.
- 공개 전 두 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도
  `"after_reveal"` 질문의 `text` 값이 없다. 같은 글의 `"before_reveal"` 질문이 같은 시즌에 있으면
  그 글은 판정에서 뺀다.
- `GET /invites/{code}`: 형식이 맞는 코드로 시즌을 찾은 뒤 `clock`이 naive이거나 예외를 올리면
  `503 {"error": "unavailable"}`. 형식이 틀린 코드·없는 코드·`private` 시즌의 `404`는 `clock`과
  상관없이 그대로다.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    assert_invite_season,
    assert_owned_season_item,
    assert_season_detail,
    random_invite_code,
)
from tests.acceptance.support_answers import (
    AFTER,
    BEFORE,
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    Captured,
    Person,
    capture_app_sql,
    is_select,
    markers_in_rows,
    rerun_selects,
)
from tests.acceptance.support_errors import RaisingClock

UNAVAILABLE = {"error": "unavailable"}
NOT_FOUND = {"error": "not_found"}


def before_text() -> str:
    return f"앞질문표지-{secrets.token_hex(8)}?"


def after_text() -> str:
    return f"공개일질문표지-{secrets.token_hex(8)}?"


def shown(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """`InviteSeason` 질문 항목의 키만 남긴다(#280: `SeasonDetail` 질문에는 키가 둘 더 있다)."""
    keys = ("id", "position", "text", "answer_phase", "zone")  # #295 `zone`
    return [{k: q[k] for k in keys} for q in questions]


def hidden(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """공개 전 `InviteSeason`에서 보여야 하는 질문 목록: 공개일 질문의 `text`만 `null`."""
    return [{**q, "text": None} if q["answer_phase"] == AFTER else q for q in shown(questions)]


# ---------------------------------------------------------------- 세계


@dataclass
class World:
    """주인(닉네임 있음), 참여자 p1(앞 질문에 답), 함께하지 않은 사람, 질문 4개(앞·뒤·앞·뒤)."""

    owner: Person
    p1: Person
    stranger: Person
    season: dict[str, Any]  # 만들 때의 SeasonDetail
    reveal: datetime

    @property
    def code(self) -> str:
        return str(self.season["invite_code"])

    @property
    def questions(self) -> list[dict[str, Any]]:
        return list(self.season["questions"])

    @property
    def after_texts(self) -> list[str]:
        return [q["text"] for q in self.questions if q["answer_phase"] == AFTER]

    def person(self, kind: str) -> Person:
        return {"owner": self.owner, "participant": self.p1, "stranger": self.stranger}[kind]

    def headers(self, kind: str) -> dict[str, str] | None:
        if kind == "anonymous":
            return None
        return {"Authorization": f"Bearer {self.person(kind).token}"}


@pytest.fixture
def w(aapi: AnswerApi) -> World:
    reveal = aapi.clock() + timedelta(days=2)
    owner = aapi.person(f"주인{secrets.token_hex(3)}")
    p1 = aapi.person(f"하나{secrets.token_hex(3)}")
    stranger = aapi.person(f"낯선{secrets.token_hex(3)}")
    texts = [before_text(), after_text(), before_text(), after_text()]
    season = aapi.new_season(
        owner,
        [
            texts[0],
            {"text": texts[1], "answer_phase": AFTER},
            {"text": texts[2], "answer_phase": BEFORE},
            {"text": texts[3], "answer_phase": AFTER},
        ],
        reveal_at=reveal,
    )
    assert [q["text"] for q in season["questions"]] == texts
    assert [q["answer_phase"] for q in season["questions"]] == [BEFORE, AFTER, BEFORE, AFTER]
    aapi.answer(p1, season["invite_code"], season["questions"][0]["id"], "참여자 답")
    return World(owner=owner, p1=p1, stranger=stranger, season=season, reveal=reveal)


INVITE_VIEWERS = ["anonymous", "stranger", "participant", "owner"]
SUMMARY_VIEWERS = ["stranger", "participant", "owner"]  # 시즌 요약은 로그인이 필요하다

When = Callable[[World], datetime]
BEFORE_TIMES = [
    pytest.param(lambda w: w.reveal - timedelta(days=2), id="at-creation"),
    pytest.param(lambda w: w.reveal - timedelta(hours=1), id="1h-before"),
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
]
FROM_REVEAL_TIMES = [
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + ONE_US, id="1us-after"),
    pytest.param(lambda w: w.reveal + timedelta(days=10), id="10d-after"),
]


def invite_questions(aapi: AnswerApi, w: World, kind: str) -> list[dict[str, Any]]:
    r = aapi.invite(w.code, headers=w.headers(kind))
    assert r.status_code == 200, r.text
    assert set(r.json()) == {"season"}
    season = assert_invite_season(r.json()["season"])
    return list(season["questions"])


def summary_season(aapi: AnswerApi, w: World, kind: str) -> dict[str, Any]:
    body = aapi.summary_ok(w.person(kind), w.code)
    return dict(body["season"])


# ---------------------------------------------------------------- 공개 전: null


@pytest.mark.parametrize("when", BEFORE_TIMES)
@pytest.mark.parametrize("kind", INVITE_VIEWERS)
def test_before_reveal_the_invite_gives_null_text_for_after_reveal_questions_to_every_viewer(
    aapi: AnswerApi, w: World, clock: FakeClock, kind: str, when: When
) -> None:
    clock.set(when(w))
    got = invite_questions(aapi, w, kind)
    assert got == hidden(w.questions)
    for text in w.after_texts:
        r = aapi.invite(w.code, headers=w.headers(kind))
        assert text not in r.text
        assert text.split("-")[-1] not in r.text, "표지의 일부도 없다"


@pytest.mark.parametrize("when", BEFORE_TIMES)
@pytest.mark.parametrize("kind", SUMMARY_VIEWERS)
def test_before_reveal_the_summary_season_gives_null_text_for_after_reveal_questions(
    aapi: AnswerApi, w: World, clock: FakeClock, kind: str, when: When
) -> None:
    clock.set(when(w))
    assert summary_season(aapi, w, kind)["questions"] == hidden(w.questions)
    r = aapi.summary(w.person(kind).token, w.code)
    for text in w.after_texts:
        assert text not in r.text
        assert text.split("-")[-1] not in r.text


@pytest.mark.parametrize("when", BEFORE_TIMES)
def test_before_reveal_a_hidden_question_keeps_its_id_position_and_answer_phase(
    aapi: AnswerApi, w: World, clock: FakeClock, when: When
) -> None:
    clock.set(when(w))
    got = invite_questions(aapi, w, "anonymous")
    assert [(q["id"], q["position"], q["answer_phase"]) for q in got] == [
        (q["id"], q["position"], q["answer_phase"]) for q in w.questions
    ]
    assert [q["text"] is None for q in got] == [False, True, False, True]


@pytest.mark.parametrize("when", [*BEFORE_TIMES, *FROM_REVEAL_TIMES])
def test_before_reveal_questions_always_have_their_stored_text(
    aapi: AnswerApi, w: World, clock: FakeClock, when: When
) -> None:
    clock.set(when(w))
    for kind in INVITE_VIEWERS:
        got = invite_questions(aapi, w, kind)
        assert [q["text"] for q in got if q["answer_phase"] == BEFORE] == [
            q["text"] for q in w.questions if q["answer_phase"] == BEFORE
        ], kind


# ---------------------------------------------------------------- 공개부터: 저장된 글


@pytest.mark.parametrize("when", FROM_REVEAL_TIMES)
@pytest.mark.parametrize("kind", INVITE_VIEWERS)
def test_from_reveal_the_invite_gives_the_stored_text_of_every_question_to_every_viewer(
    aapi: AnswerApi, w: World, clock: FakeClock, kind: str, when: When
) -> None:
    clock.set(when(w))
    assert invite_questions(aapi, w, kind) == shown(w.questions)


@pytest.mark.parametrize("when", FROM_REVEAL_TIMES)
@pytest.mark.parametrize("kind", SUMMARY_VIEWERS)
def test_from_reveal_the_summary_season_gives_the_stored_text_of_every_question(
    aapi: AnswerApi, w: World, clock: FakeClock, kind: str, when: When
) -> None:
    clock.set(when(w))
    assert summary_season(aapi, w, kind)["questions"] == shown(w.questions)


@pytest.mark.parametrize("when", [*BEFORE_TIMES, *FROM_REVEAL_TIMES])
def test_the_invite_season_is_the_same_for_every_viewer_and_in_the_summary(
    aapi: AnswerApi, w: World, clock: FakeClock, when: When
) -> None:
    clock.set(when(w))
    seasons = {kind: aapi.invite(w.code, headers=w.headers(kind)).json() for kind in INVITE_VIEWERS}
    first = seasons["anonymous"]
    for kind, got in seasons.items():
        assert got == first, kind
    for kind in SUMMARY_VIEWERS:
        assert summary_season(aapi, w, kind) == first["season"], kind


# ---------------------------------------------------------------- 경계: reveal_at - 1µs / reveal_at


def test_after_reveal_text_is_null_one_microsecond_before_reveal_and_stored_exactly_at_reveal(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    clock.set(w.reveal - ONE_US)
    assert invite_questions(aapi, w, "anonymous") == hidden(w.questions)
    assert summary_season(aapi, w, "owner")["questions"] == hidden(w.questions)
    clock.set(w.reveal)
    assert invite_questions(aapi, w, "anonymous") == shown(w.questions)
    assert summary_season(aapi, w, "owner")["questions"] == shown(w.questions)


@pytest.mark.parametrize(
    "when", [lambda w: w.reveal - ONE_US, lambda w: w.reveal], ids=["1us-before", "at-reveal"]
)
def test_season_detail_has_the_stored_text_one_microsecond_before_reveal_and_at_reveal(
    aapi: AnswerApi, w: World, clock: FakeClock, when: When
) -> None:
    clock.set(when(w))
    r = aapi.get_season(w.owner.token, w.season["id"])
    assert r.status_code == 200, r.text
    assert shown(assert_season_detail(r.json()["season"])["questions"]) == shown(w.questions)
    r = aapi.list_seasons(w.owner.token)
    assert r.status_code == 200, r.text
    listed = [s for s in r.json()["seasons"] if s["id"] == w.season["id"]]
    assert len(listed) == 1
    assert shown(assert_owned_season_item(listed[0])["questions"]) == shown(w.questions)


def test_a_season_revealed_one_microsecond_after_creation_hides_then_shows_the_text(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person(f"주인{secrets.token_hex(3)}")
    texts = [before_text(), after_text()]
    reveal = clock() + ONE_US
    season = aapi.new_season(
        owner, [texts[0], {"text": texts[1], "answer_phase": AFTER}], reveal_at=reveal
    )
    # POST /seasons 응답(SeasonDetail)은 공개 1µs 전이어도 저장된 글이다.
    assert [q["text"] for q in season["questions"]] == texts
    code = season["invite_code"]
    r = aapi.invite(code)
    assert r.status_code == 200, r.text
    assert r.json()["season"]["questions"] == hidden(season["questions"])
    detail = aapi.get_season(owner.token, season["id"]).json()["season"]
    assert detail["questions"] == season["questions"]
    clock.set(reveal)
    r = aapi.invite(code)
    assert r.status_code == 200, r.text
    assert r.json()["season"]["questions"] == shown(season["questions"])


# ---------------------------------------------------------------- 그 밖의 시즌 모양


def test_an_after_reveal_question_with_the_same_text_as_a_before_reveal_one_is_still_null(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person(f"주인{secrets.token_hex(3)}")
    same = before_text()
    season = aapi.new_season(owner, [same, {"text": same, "answer_phase": AFTER}])
    r = aapi.invite(season["invite_code"])
    assert r.status_code == 200, r.text
    got = r.json()["season"]["questions"]
    assert [(q["answer_phase"], q["text"]) for q in got] == [(BEFORE, same), (AFTER, None)]


def test_a_season_with_only_before_reveal_questions_is_unchanged_before_reveal(
    aapi: AnswerApi,
) -> None:
    owner = aapi.person(f"주인{secrets.token_hex(3)}")
    season = aapi.new_season(owner, [before_text(), before_text()])
    r = aapi.invite(season["invite_code"])
    assert r.status_code == 200, r.text
    assert r.json()["season"]["questions"] == shown(season["questions"])


@pytest.mark.parametrize("visibility", ["link", "public"])
async def test_a_season_stored_directly_hides_after_reveal_text_before_reveal_for_link_and_public(
    aapi: AnswerApi, make: Factory, clock: FakeClock, visibility: str
) -> None:
    owner = await make.user()
    reveal = clock() + timedelta(days=5)
    season = await make.season(owner, reveal_at=reveal, visibility=visibility)
    b = before_text()
    # #296 전에 만들 수 있던 공개일 질문 네 개를 역순으로 넣는다.
    legacy = [(position, after_text()) for position in (3, 4, 5, 6)]
    for position, value in reversed(legacy):
        await make.question(season, position=position, text=value, answer_phase=AFTER)
    await make.question(season, position=1, text=b)
    r = aapi.invite(season.invite_code)
    assert r.status_code == 200, r.text
    got = r.json()["season"]["questions"]
    assert [(q["position"], q["answer_phase"], q["text"]) for q in got] == [
        (1, BEFORE, b),
        *((position, AFTER, None) for position, _ in legacy),
    ]
    clock.set(reveal)
    r = aapi.invite(season.invite_code)
    assert r.status_code == 200, r.text
    got = r.json()["season"]["questions"]
    assert [(q["position"], q["text"]) for q in got] == [(1, b), *legacy]


# ---------------------------------------------------------------- 새지 않는 것: SELECT 결과 행


def selects_of(captured: list[Captured]) -> list[Captured]:
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "요청에서 SELECT를 잡지 못했다 (앱 엔진의 SQL이 잡혀야 한다)"
    return selects


def leak_markers(after_texts: list[str], before_texts: list[str]) -> set[str]:
    """찾을 표지: 공개일 질문의 글과 그 고유 부분. 같은 시즌의 공개 전 질문과 같은 글은 뺀다."""
    markers: set[str] = set()
    for t in after_texts:
        if t in before_texts:
            continue
        markers |= {t, t.split("-")[-1].rstrip("?")}
    return markers


async def leaked_after_texts(
    engine: Any, captured: list[Captured], after_texts: list[str], before_texts: list[str]
) -> set[str]:
    rows = await rerun_selects(engine, selects_of(captured))
    return markers_in_rows(rows, leak_markers(after_texts, before_texts))


def before_texts_of(w: World) -> list[str]:
    return [q["text"] for q in w.questions if q["answer_phase"] == BEFORE]


@pytest.mark.parametrize("when", BEFORE_TIMES)
@pytest.mark.parametrize("kind", INVITE_VIEWERS)
async def test_before_reveal_invite_selects_return_no_after_reveal_question_text(
    aapi: AnswerApi, engine: Any, w: World, clock: FakeClock, kind: str, when: When
) -> None:
    clock.set(when(w))
    with capture_app_sql() as captured:
        r = aapi.invite(w.code, headers=w.headers(kind))
    assert r.status_code == 200, r.text
    leaked = await leaked_after_texts(engine, captured, w.after_texts, before_texts_of(w))
    assert leaked == set(), (leaked, [c.statement for c in captured])


@pytest.mark.parametrize("when", BEFORE_TIMES)
@pytest.mark.parametrize("kind", SUMMARY_VIEWERS)
async def test_before_reveal_summary_selects_return_no_after_reveal_question_text(
    aapi: AnswerApi, engine: Any, w: World, clock: FakeClock, kind: str, when: When
) -> None:
    clock.set(when(w))
    with capture_app_sql() as captured:
        r = aapi.summary(w.person(kind).token, w.code)
    assert r.status_code == 200, r.text
    leaked = await leaked_after_texts(engine, captured, w.after_texts, before_texts_of(w))
    assert leaked == set(), (leaked, [c.statement for c in captured])


async def test_from_reveal_invite_selects_do_return_the_after_reveal_text_so_the_check_sees_it(
    aapi: AnswerApi, engine: Any, w: World, clock: FakeClock
) -> None:
    # 대조군: 공개부터는 응답에 글이 있으므로 SELECT 결과 행에도 있다. 판정이 헛돌지 않음을 보인다.
    clock.set(w.reveal)
    with capture_app_sql() as captured:
        r = aapi.invite(w.code)
    assert r.status_code == 200, r.text
    leaked = await leaked_after_texts(engine, captured, w.after_texts, before_texts_of(w))
    assert set(w.after_texts) <= leaked


async def test_a_same_text_before_reveal_question_is_excluded_but_other_after_texts_still_count(
    aapi: AnswerApi, engine: Any
) -> None:
    owner = aapi.person(f"주인{secrets.token_hex(3)}")
    same, own = before_text(), after_text()
    season = aapi.new_season(
        owner,
        [same, {"text": same, "answer_phase": AFTER}, {"text": own, "answer_phase": AFTER}],
    )
    with capture_app_sql() as captured:
        r = aapi.invite(season["invite_code"])
    assert r.status_code == 200, r.text
    assert [q["text"] for q in r.json()["season"]["questions"]] == [same, None, None]
    leaked = await leaked_after_texts(engine, captured, [same, own], [same])
    assert leaked == set(), (leaked, [c.statement for c in captured])


# ---------------------------------------------------------------- naive·예외 clock


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def broken_clock(kind: str) -> Any:
    if kind == "naive":
        return NaiveClock()
    clock = RaisingClock()
    clock.exc = RuntimeError(f"clock broke {secrets.token_hex(4)}")
    return clock


CLOCK_KINDS = ["naive", "raising"]


@pytest.mark.parametrize("visibility", ["link", "public"])
@pytest.mark.parametrize("clock_kind", CLOCK_KINDS)
async def test_invite_of_an_existing_code_is_503_when_the_clock_is_naive_or_raises(
    answer_app_factory: AnswerAppFactory, make: Factory, clock_kind: str, visibility: str
) -> None:
    season = await make.season(visibility=visibility)
    await make.question(season, position=1, text=before_text())
    await make.question(season, position=2, text=after_text(), answer_phase=AFTER)
    broken = answer_app_factory(app_clock=broken_clock(clock_kind))
    code = season.invite_code
    for path in (code, code.lower(), f"{code[:4]}-{code[4:]}"):
        r = broken.invite(path)
        assert r.status_code == 503, (path, r.text)
        assert r.json() == UNAVAILABLE
    with_token = broken.invite(code, headers={"Authorization": "Bearer whatever-token-value"})
    assert with_token.status_code == 503, with_token.text


@pytest.mark.parametrize("clock_kind", CLOCK_KINDS)
async def test_invite_404s_stay_404_when_the_clock_is_naive_or_raises(
    answer_app_factory: AnswerAppFactory, make: Factory, clock_kind: str
) -> None:
    existing = (await make.season()).invite_code
    private = await make.season(visibility="private")
    await make.question(private, position=1, text=before_text())
    missing = random_invite_code()
    while missing in (existing, private.invite_code):
        missing = random_invite_code()
    broken = answer_app_factory(app_clock=broken_clock(clock_kind))
    paths = {
        "malformed-7": "K7MQXP2",
        "malformed-symbol": "K7MQ!XP2",
        "uuid": str(uuid.uuid4()),
        "missing": missing,
        "private": private.invite_code,
        "private-lowercase": private.invite_code.lower(),
    }
    for name, path in paths.items():
        r: httpx.Response = broken.invite(path)
        assert r.status_code == 404, (name, r.text)
        assert r.json() == NOT_FOUND, name


# ---------------------------------------------------------------- 성질


def test_for_any_question_mix_and_clock_offset_only_after_reveal_text_is_hidden_before_reveal(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    t0 = clock()
    day_us = 86_400_000_000
    reveal_in = timedelta(days=10)

    @st.composite
    def create_phases(draw: st.DrawFn) -> list[str]:
        before_count = draw(st.integers(1, 30))
        after_count = draw(st.integers(0, 3))
        return draw(st.permutations([BEFORE] * before_count + [AFTER] * after_count))

    @given(
        phases=create_phases(),
        offset_us=st.one_of(
            st.integers(-3, 3),
            st.integers(-10 * day_us, 15 * day_us),
        ),
    )
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    @example(phases=[AFTER, *([BEFORE] * 15), AFTER, *([BEFORE] * 15), AFTER], offset_us=-1)
    @example(phases=[AFTER, *([BEFORE] * 15), AFTER, *([BEFORE] * 15), AFTER], offset_us=0)
    def check(phases: list[str], offset_us: int) -> None:
        clock.set(t0)
        owner = aapi.person()  # 계정당 하루 20개 제한을 피해 예시마다 새 계정
        texts = [after_text() if p == AFTER else before_text() for p in phases]
        reveal = t0 + reveal_in
        season = aapi.new_season(
            owner,
            [{"text": t, "answer_phase": p} for t, p in zip(texts, phases, strict=True)],
            reveal_at=reveal,
        )
        now = clock.set(reveal + timedelta(microseconds=offset_us))
        revealed = now >= reveal
        expected = shown(season["questions"]) if revealed else hidden(season["questions"])
        r = aapi.invite(season["invite_code"])
        assert r.status_code == 200, r.text
        got = r.json()["season"]["questions"]
        assert got == expected, (offset_us, phases)
        for q, t, p in zip(got, texts, phases, strict=True):
            assert q["text"] == (t if p == BEFORE or revealed else None)
        s = aapi.summary(owner.token, season["invite_code"])
        assert s.status_code == 200, s.text
        assert s.json()["season"]["questions"] == expected
        d = aapi.get_season(owner.token, season["id"])
        assert d.status_code == 200, d.text
        assert [q["text"] for q in d.json()["season"]["questions"]] == texts

    check()
