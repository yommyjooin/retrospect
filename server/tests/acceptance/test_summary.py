"""계약: `docs/architecture/contracts/answers.md` "`GET /invites/{code}/summary`"(#44 요약), "용어",
"경계와 오류".

- 로그인 필요. 인증(401)이 404보다 먼저. 코드 규칙(정규화, 형식 틀림·없음·private → 같은 404)은
  `GET /invites/{code}`와 같다.
- `200 {"season": InviteSeason, "viewer": {"is_owner", "is_participant"},
  "summary": SeasonSummary | null}`.
  응답에 `answers` 키는 없다(답은 `GET /invites/{code}/answers`, `test_answers_list.py`).
- `summary`는 볼 수 있는 계정이 아니면 `null`(공개 전후 모두).
- `SeasonSummary = {"questions": [{"question_id", "answer_count", "has_mine"}], "participants":
  [{"nickname", "is_me"}]}`. 질문은 `position` 오름차순, 답 수는 0 포함.
  참여자는 각자 가장 이른 답의 (`created_at`, `id` 문자열) 오름차순, 지금 닉네임,
  시즌 주인이라도 답이 없으면 없다.
- 새지 않는 것: 이 요청의 모든 SELECT를 같은 파라미터로 다시 실행해도 결과 행 어디에도 답 본문과
  파생값(길이, 해시, 일부분)이 없다. 보는 계정의 답 본문도 마찬가지다.
- 볼 수 있는 계정이 아니면 응답에 다른 계정의 닉네임이 나오지 않는다.
- 시즌의 `reveal_at`은 한 번만 읽는다.
- #69: `/tree`에서 이름을 바꿨다. 옛 경로 `GET /invites/{code}/tree`는 없다(404).
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    INVITE_ALPHABET,
    Factory,
    FakeClock,
    e164,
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
    AnswerWorld,
    build_world,
    insert_answers,
    prepare_viewer,
)


@pytest.fixture
async def tw(aapi: AnswerApi, make: Factory) -> AnswerWorld:
    return await build_world(aapi, make)


VIEWER_KINDS = ["owner", "p1", "p2", "stranger"]
ALL_TIMES = [
    pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + ONE_US, id="1us-after"),
    pytest.param(lambda w: w.reveal + timedelta(days=20), id="after"),
]


def summary_of(aapi: AnswerApi, p: Person, code: str) -> dict[str, Any]:
    summary = aapi.summary_ok(p, code)["summary"]
    assert summary is not None, "볼 수 있는 계정에게는 요약이 있다"
    assert isinstance(summary, dict)
    return summary


def counts(summary: dict[str, Any]) -> list[int]:
    return [q["answer_count"] for q in summary["questions"]]


def has_mine(summary: dict[str, Any]) -> list[bool]:
    return [q["has_mine"] for q in summary["questions"]]


def names(summary: dict[str, Any]) -> list[str]:
    return [p["nickname"] for p in summary["participants"]]


# ---------------------------------------------------------------- 모양


def test_the_summary_has_the_same_season_as_the_invite_endpoint(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    resp = aapi.summary_ok(tw.p1, tw.code)
    assert resp["season"] == aapi.invite(tw.code).json()["season"]
    assert resp["season"]["answer_count"] == 4


@pytest.mark.parametrize("kind", ["owner", "participant"])
def test_the_summary_season_carries_the_theme_like_the_invite_endpoint(
    aapi: AnswerApi, kind: str
) -> None:
    # 계약: 요약의 `season`은 seasons 계약 `GET /invites/{code}`와 같은 값(`theme` 포함).
    owner = aapi.person(f"테마주인{secrets.token_hex(3)}")
    guest = aapi.person(f"테마손님{secrets.token_hex(3)}")
    theme = f"올해의 나 {secrets.token_hex(3)}"
    season = aapi.new_season(owner, ["올해 고마웠던 순간은?"], theme=theme)
    code = season["invite_code"]
    aapi.answer(guest, code, season["questions"][0]["id"], "따뜻한 저녁")
    viewer = owner if kind == "owner" else guest
    resp = aapi.summary_ok(viewer, code)
    invite = aapi.invite(code)
    assert invite.status_code == 200, invite.text
    assert invite.json()["season"]["theme"] == theme
    assert resp["season"]["theme"] == theme
    assert resp["season"] == invite.json()["season"]


@pytest.mark.parametrize(
    ("kind", "flags"),
    [
        ("owner", {"is_owner": True, "is_participant": False}),
        ("p1", {"is_owner": False, "is_participant": True}),
        ("p2", {"is_owner": False, "is_participant": True}),
        ("stranger", {"is_owner": False, "is_participant": False}),
    ],
)
def test_viewer_flags_tell_owner_and_participant(
    aapi: AnswerApi, tw: AnswerWorld, kind: str, flags: dict[str, bool]
) -> None:
    assert aapi.summary_ok(tw.person(kind), tw.code)["viewer"] == flags


def test_an_owner_with_an_answer_is_owner_and_participant(aapi: AnswerApi, tw: AnswerWorld) -> None:
    aapi.answer(tw.owner, tw.code, tw.q_before, "주인의 답")
    assert aapi.summary_ok(tw.owner, tw.code)["viewer"] == {
        "is_owner": True,
        "is_participant": True,
    }


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(lambda c: c.replace("-", ""), id="normal"),
        pytest.param(lambda c: c.lower(), id="lowercase"),
        pytest.param(lambda c: c[:4] + "%20" + c[5:], id="space"),
    ],
)
def test_any_spelling_of_the_code_opens_the_same_summary(
    aapi: AnswerApi, tw: AnswerWorld, spell: Any
) -> None:
    assert aapi.summary_ok(tw.p1, spell(tw.code)) == aapi.summary_ok(tw.p1, tw.code)


@pytest.mark.parametrize("kind", VIEWER_KINDS)
@pytest.mark.parametrize("when", ALL_TIMES)
def test_the_summary_has_exactly_season_viewer_and_summary_and_no_answers_key(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    r = aapi.summary(tw.person(kind).token, tw.code)
    assert r.status_code == 200, r.text
    assert set(r.json()) == {"season", "viewer", "summary"}
    assert "answers" not in r.json()
    aapi.summary_ok(tw.person(kind), tw.code)  # 요약 모양(키 집합·타입)


# ---------------------------------------------------------------- 인증과 404


NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
def test_the_summary_without_a_valid_login_is_401_even_for_a_bad_code(
    aapi: AnswerApi, tw: AnswerWorld, authorization: str | None
) -> None:
    for code in (tw.code, "ZZZZ-ZZZU", "nope", "ZZZZZZZZ"):
        assert_unauthorized(aapi.summary(None, code, authorization=authorization))


def test_a_logged_out_or_expired_session_cannot_see_the_summary(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    assert aapi.logout(tw.p1.token).status_code == 204
    assert_unauthorized(aapi.summary(tw.p1.token, tw.code))
    clock.advance(timedelta(days=30))
    assert_unauthorized(aapi.summary(tw.p2.token, tw.code))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_with_a_naive_clock_the_summary_is_401_without_bearer_and_503_with_a_token(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, tw: AnswerWorld
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.summary(None, tw.code))
    assert_unauthorized(naive.summary(None, tw.code, authorization="Basic eDp5"))
    assert_error(naive.summary(tw.p1.token, tw.code), 503, "unavailable")
    assert_error(naive.summary("unknownTokenUnknownToken0123", tw.code), 503, "unavailable")


async def test_a_missing_malformed_or_private_code_is_the_same_404(
    aapi: AnswerApi, make: Factory, tw: AnswerWorld
) -> None:
    private = await make.season(
        SimpleNamespace(id=uuid.UUID(tw.owner.user_id)), visibility="private"
    )
    missing = "ZZZZZZZZ"
    while missing in (tw.code.replace("-", ""), private.invite_code):
        missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    responses = {
        "missing": aapi.summary(tw.p1.token, missing),
        "malformed": aapi.summary(tw.p1.token, "ZZZZ-ZZZU"),
        "short": aapi.summary(tw.p1.token, "ZZZ"),
        "season-id": aapi.summary(tw.p1.token, tw.season["id"]),
        "private": aapi.summary(tw.p1.token, private.invite_code),
        "private-owner": aapi.summary(tw.owner.token, private.invite_code),
    }
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == {"error": "not_found"}, name
    assert len({comparable(r) for r in responses.values()}) == 1


async def test_a_database_error_while_reading_the_summary_is_503(
    aapi: AnswerApi, auth_db: Any, tw: AnswerWorld
) -> None:
    async with tables_renamed(auth_db):
        r = aapi.summary(tw.p1.token, tw.code)
    assert_error(r, 503, "unavailable")


# ---------------------------------------------------------------- 옛 경로 `/tree` (#69)
#
# 계약: "#69에서 `/tree`에서 이름을 바꿨다. `GET /invites/{code}/tree`는 없다: 404."
# 라우트가 없으므로 인증(401)·코드(404 not_found)·시각과 상관없이 404이고,
# 요약 내용이 나오지 않는다.
# 없는 라우트의 404 본문 모양은 계약에 없어서 상태 코드와 "요약 내용이 없음"만 본다.

OLD_PATH_AUTH = [
    pytest.param("p1", id="participant"),
    pytest.param("owner", id="owner"),
    pytest.param("stranger", id="stranger"),
    pytest.param("no-header", id="no-header"),
    pytest.param("basic", id="basic"),
    pytest.param("unknown-token", id="unknown-token"),
]
OLD_PATH_CODES = [
    pytest.param("valid", id="valid"),
    pytest.param("valid-lowercase", id="valid-lowercase"),
    pytest.param("missing", id="missing"),
    pytest.param("malformed", id="malformed"),
    pytest.param("private", id="private"),
]


def _old_path_headers(tw: AnswerWorld, auth: str) -> dict[str, str]:
    if auth == "no-header":
        return {}
    if auth == "basic":
        return {"Authorization": "Basic eDp5"}
    if auth == "unknown-token":
        return {"Authorization": "Bearer not-a-real-token-at-all-0123456789"}
    return {"Authorization": f"Bearer {tw.person(auth).token}"}


async def _old_path_code(make: Factory, tw: AnswerWorld, which: str) -> str:
    if which == "valid":
        return tw.code
    if which == "valid-lowercase":
        return tw.code.lower()
    if which == "missing":
        missing = "ZZZZZZZZ"
        while missing == tw.code.replace("-", ""):
            missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
        return missing
    if which == "malformed":
        return "ZZZZ-ZZZU"
    private = await make.season(
        SimpleNamespace(id=uuid.UUID(tw.owner.user_id)), visibility="private"
    )
    return str(private.invite_code)


def assert_no_summary_content(r: Any, tw: AnswerWorld) -> None:
    """옛 경로 응답에 요약·시즌 내용이 하나도 없다."""
    assert r.status_code == 404, (r.status_code, r.text)
    text = r.text
    try:
        body = r.json()
    except ValueError:
        body = None
    if isinstance(body, dict):
        for key in ("season", "viewer", "summary", "answers", "questions", "participants"):
            assert key not in body, (key, text)
    for p in (tw.owner, tw.p1, tw.p2):
        assert p.nickname and p.nickname not in text
    for value in tw.bodies.values():
        assert value not in text
    assert tw.season["title"] not in text
    assert tw.season["id"] not in text
    for q in tw.season["questions"]:
        assert q["id"] not in text
        assert len(q["text"]) < 2 or q["text"] not in text


@pytest.mark.parametrize("auth", OLD_PATH_AUTH)
@pytest.mark.parametrize("which", OLD_PATH_CODES)
async def test_the_old_tree_path_is_404_whatever_the_login_and_code(
    aapi: AnswerApi, make: Factory, tw: AnswerWorld, auth: str, which: str
) -> None:
    code = await _old_path_code(make, tw, which)
    r = aapi.client.get(f"/invites/{code}/tree", headers=_old_path_headers(tw, auth))
    assert_no_summary_content(r, tw)


@pytest.mark.parametrize("when", ALL_TIMES)
def test_the_old_tree_path_is_404_before_and_after_reveal(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(tw))
    for kind in VIEWER_KINDS:
        p = tw.person(kind)
        r = aapi.client.get(
            f"/invites/{tw.code}/tree", headers={"Authorization": f"Bearer {p.token}"}
        )
        assert_no_summary_content(r, tw)
        # 같은 순간 새 경로는 열린다(대조군: 404가 시각·계정 때문이 아님).
        assert aapi.summary(p.token, tw.code).status_code == 200


@pytest.mark.parametrize("method", ["GET", "HEAD", "POST", "PUT", "DELETE"])
def test_no_method_on_the_old_tree_path_reaches_a_route(
    aapi: AnswerApi, tw: AnswerWorld, method: str
) -> None:
    # 다른 메서드로만 남겨 둔 라우트가 있으면 405가 된다. 라우트가 없으면 어느 메서드든 404다.
    headers = {"Authorization": f"Bearer {tw.p1.token}"}
    r = aapi.client.request(method, f"/invites/{tw.code}/tree", headers=headers)
    assert r.status_code == 404, (method, r.status_code, r.text)
    if method != "HEAD":
        assert_no_summary_content(r, tw)


def test_the_old_tree_path_with_a_trailing_slash_does_not_lead_to_the_summary(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    headers = {"Authorization": f"Bearer {tw.p1.token}"}
    r = aapi.client.get(f"/invites/{tw.code}/tree/", headers=headers, follow_redirects=True)
    assert_no_summary_content(r, tw)


# ---------------------------------------------------------------- 요약: 질문


@pytest.mark.parametrize("kind", ["owner", "p1", "p2"])
@pytest.mark.parametrize("when", ALL_TIMES)
def test_summary_lists_every_question_in_position_order_with_its_answer_count(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    resp = aapi.summary_ok(tw.person(kind), tw.code)
    summary = resp["summary"]
    assert summary is not None
    assert [q["question_id"] for q in summary["questions"]] == [
        q["id"] for q in resp["season"]["questions"]
    ]
    assert [q["question_id"] for q in summary["questions"]] == tw.questions()
    # 앞 하나: p2_a, p1 / 앞 둘: p2_b, p3 / 뒤: 0개(0도 나온다)
    assert counts(summary) == [2, 2, 0]


async def test_summary_questions_follow_position_not_creation_order(
    aapi: AnswerApi, make: Factory
) -> None:
    owner = aapi.person("자리순")
    season = await make.season(SimpleNamespace(id=uuid.UUID(owner.user_id)))
    third = await make.question(season, position=3, text="셋")
    first = await make.question(season, position=1, text="하나")
    second = await make.question(season, position=2, text="둘")
    code = season.invite_code
    summary = summary_of(aapi, owner, code)
    assert [q["question_id"] for q in summary["questions"]] == [
        str(first.id),
        str(second.id),
        str(third.id),
    ]
    assert counts(summary) == [0, 0, 0]
    assert has_mine(summary) == [False, False, False]
    assert summary["participants"] == []


def test_summary_answer_counts_add_up_to_the_season_answer_count(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    resp = aapi.summary_ok(tw.owner, tw.code)
    assert sum(counts(resp["summary"])) == resp["season"]["answer_count"] == 4


@pytest.mark.parametrize(
    ("kind", "expected"),
    [
        ("owner", [False, False, False]),
        ("p1", [True, False, False]),
        ("p2", [True, True, False]),
    ],
)
def test_has_mine_is_true_only_for_questions_the_viewer_answered(
    aapi: AnswerApi, tw: AnswerWorld, kind: str, expected: list[bool]
) -> None:
    assert has_mine(summary_of(aapi, tw.person(kind), tw.code)) == expected


def test_counts_and_has_mine_follow_a_new_and_a_deleted_answer(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    item = aapi.answer(tw.p1, tw.code, tw.q_before_2, "하나 더")
    s = summary_of(aapi, tw.p1, tw.code)
    assert counts(s) == [2, 3, 0]
    assert has_mine(s) == [True, True, False]
    assert has_mine(summary_of(aapi, tw.p2, tw.code)) == [True, True, False]
    assert aapi.delete_answer(tw.p1.token, item["id"]).status_code == 204
    assert aapi.delete_answer(tw.p1.token, tw.ids["p1"]).status_code == 204
    # p1은 이제 참여자가 아니다(답 없음): 요약은 null. 남은 참여자에게 보이는 수는 준다.
    assert aapi.summary_ok(tw.p1, tw.code)["summary"] is None
    s2 = summary_of(aapi, tw.p2, tw.code)
    assert counts(s2) == [1, 2, 0]


def test_after_reveal_answers_are_counted_under_the_after_reveal_question(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal + timedelta(hours=1))
    aapi.answer(tw.p1, tw.code, tw.q_after, "읽고 나니")
    s = summary_of(aapi, tw.p1, tw.code)
    assert counts(s) == [2, 2, 1]
    assert has_mine(s) == [True, False, True]
    assert has_mine(summary_of(aapi, tw.p2, tw.code)) == [True, True, False]


def test_answers_of_other_seasons_are_not_counted_and_their_authors_are_not_listed(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    s = summary_of(aapi, tw.owner, tw.code)
    assert counts(s) == [2, 2, 0]
    assert tw.stranger.nickname not in names(s)
    assert tw.stranger.user_id not in str(s)


# ---------------------------------------------------------------- 요약: 참여자


@pytest.mark.parametrize("kind", ["owner", "p1", "p2"])
def test_participants_are_ordered_by_each_ones_earliest_answer(
    aapi: AnswerApi, tw: AnswerWorld, kind: str
) -> None:
    # p2의 답은 1·3번째, p1은 2번째, p3은 5번째: 가장 이른 답 기준이면 p2, p1, p3
    # (계정을 만든 순서는 p1, p2, p3).
    viewer = tw.person(kind)
    s = summary_of(aapi, viewer, tw.code)
    assert s["participants"] == [
        {"nickname": tw.p2.nickname, "is_me": kind == "p2"},
        {"nickname": tw.p1.nickname, "is_me": kind == "p1"},
        {"nickname": tw.p3.nickname, "is_me": kind == "p3"},
    ]


def test_a_participant_with_several_answers_appears_once(aapi: AnswerApi, tw: AnswerWorld) -> None:
    s = summary_of(aapi, tw.p1, tw.code)
    assert tw.p2.nickname is not None
    assert names(s).count(tw.p2.nickname) == 1
    assert len(s["participants"]) == 3


def test_participant_order_uses_the_earliest_remaining_answer_after_a_delete(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_a"]).status_code == 204
    s = summary_of(aapi, tw.p2, tw.code)
    assert s["participants"] == [
        {"nickname": tw.p1.nickname, "is_me": False},
        {"nickname": tw.p2.nickname, "is_me": True},
        {"nickname": tw.p3.nickname, "is_me": False},
    ]


def test_participants_with_the_same_earliest_created_at_are_ordered_by_answer_id_string(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    same = clock.advance(timedelta(seconds=1))
    first_ids: dict[str, str] = {}
    people = [aapi.person(f"같은때{i}{secrets.token_hex(2)}") for i in range(6)]
    for p in people:
        clock.set(same)
        assert p.nickname is not None
        first_ids[p.nickname] = aapi.answer(p, tw.code, tw.q_before, "같은 시각")["id"]
    # 같은 사람의 더 늦은 답은 순서에 영향이 없다.
    clock.set(same + timedelta(seconds=1))
    for p in people[:3]:
        aapi.answer(p, tw.code, tw.q_before_2, "나중 답")
    tied = sorted(first_ids, key=lambda n: first_ids[n])
    s = summary_of(aapi, tw.owner, tw.code)
    assert names(s) == [tw.p2.nickname, tw.p1.nickname, tw.p3.nickname, *tied]


def _uuid_with_prefix(prefix: str) -> str:
    """id 문자열 순서를 정하기 위해 앞 8자리를 고른 UUID."""
    return str(uuid.UUID(prefix + uuid.uuid4().hex[8:]))


@pytest.mark.parametrize("insert_order", ["low-id-first", "low-id-last"])
async def test_a_participants_earliest_answer_among_same_created_at_answers_is_the_lowest_id(
    aapi: AnswerApi, tw: AnswerWorld, engine: Any, insert_order: str
) -> None:
    # 계약: 참여자 순서는 각자 "가장 이른 답"의 (`created_at`, `id` 문자열) 오름차순.
    # A의 답 셋이 모두 같은 `created_at`이면 A의 가장 이른 답은 id가 가장 작은 것(a_low)이다.
    # B의 유일한 답도 같은 `created_at`이고 id가 a_low와 A의 나머지 답 사이에 온다.
    # 그래서 A가 B보다 앞이다. A의 답을 id 없이 고르면(나머지 둘 중 하나) B가 앞이 된다.
    a = aapi.person(f"에이{secrets.token_hex(3)}")
    b = aapi.person(f"비{secrets.token_hex(3)}")
    same = aapi.clock() + timedelta(seconds=1)
    a_low = _uuid_with_prefix("10000000")
    b_id = _uuid_with_prefix("80000000")
    a_high = [_uuid_with_prefix("c0000000"), _uuid_with_prefix("f0000000")]
    a_rows = [
        {"id": i, "question_id": q, "user_id": a.user_id, "author_nickname": a.nickname}
        for i, q in zip([a_low, *a_high], [tw.q_before, tw.q_before_2, tw.q_after], strict=True)
    ]
    if insert_order == "low-id-last":
        a_rows.reverse()
    b_row = {
        "id": b_id,
        "question_id": tw.q_before,
        "user_id": b.user_id,
        "author_nickname": b.nickname,
    }
    rows = [{**r, "created_at": same} for r in [*a_rows, b_row]]
    await insert_answers(engine, rows)
    assert a_low < b_id < min(a_high)
    aapi.clock.advance(timedelta(seconds=5))
    s = summary_of(aapi, tw.owner, tw.code)
    assert s["participants"] == [
        {"nickname": tw.p2.nickname, "is_me": False},
        {"nickname": tw.p1.nickname, "is_me": False},
        {"nickname": tw.p3.nickname, "is_me": False},
        {"nickname": a.nickname, "is_me": False},
        {"nickname": b.nickname, "is_me": False},
    ]
    s_b = summary_of(aapi, b, tw.code)
    assert names(s_b) == [tw.p2.nickname, tw.p1.nickname, tw.p3.nickname, a.nickname, b.nickname]


def test_the_owner_without_answers_is_not_a_participant_but_gets_a_summary(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    s = summary_of(aapi, tw.owner, tw.code)
    assert tw.owner.nickname not in names(s)
    assert not any(p["is_me"] for p in s["participants"])


def test_the_owner_appears_last_after_answering(aapi: AnswerApi, tw: AnswerWorld) -> None:
    aapi.answer(tw.owner, tw.code, tw.q_before_2, "주인도 답")
    s = summary_of(aapi, tw.owner, tw.code)
    assert s["participants"] == [
        {"nickname": tw.p2.nickname, "is_me": False},
        {"nickname": tw.p1.nickname, "is_me": False},
        {"nickname": tw.p3.nickname, "is_me": False},
        {"nickname": tw.owner.nickname, "is_me": True},
    ]


def test_participant_nickname_is_the_current_nickname(aapi: AnswerApi, tw: AnswerWorld) -> None:
    new = f"바뀐{secrets.token_hex(3)}"
    r = aapi.put_nickname(tw.p1.token, {"nickname": new})
    assert r.status_code == 200, r.text
    s = summary_of(aapi, tw.p2, tw.code)
    assert names(s) == [tw.p2.nickname, new, tw.p3.nickname]
    assert tw.p1.nickname not in names(s)


@pytest.mark.parametrize("kind", ["owner", "p1", "p2"])
def test_the_summary_is_the_same_before_and_after_reveal(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str
) -> None:
    clock.set(tw.reveal - ONE_US)
    before = summary_of(aapi, tw.person(kind), tw.code)
    clock.set(tw.reveal)
    assert summary_of(aapi, tw.person(kind), tw.code) == before


# ---------------------------------------------------------------- 볼 수 있는 계정이 아님


@pytest.mark.parametrize("when", ALL_TIMES)
def test_an_account_that_cannot_view_gets_summary_null_and_no_nicknames(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(tw))
    r = aapi.summary(tw.stranger.token, tw.code)
    resp = aapi.summary_ok(tw.stranger, tw.code)
    assert resp["summary"] is None
    assert resp["season"]["answer_count"] == 4
    for p in (tw.owner, tw.p1, tw.p2, tw.p3):
        assert p.nickname and p.nickname not in r.text
    for body in tw.bodies.values():
        assert body not in r.text


def test_an_account_that_deleted_all_its_answers_gets_summary_null(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_a"]).status_code == 204
    assert aapi.summary_ok(tw.p2, tw.code)["summary"] is not None
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_b"]).status_code == 204
    clock.set(tw.reveal + timedelta(days=1))
    r = aapi.summary(tw.p2.token, tw.code)
    resp = aapi.summary_ok(tw.p2, tw.code)
    assert resp["viewer"] == {"is_owner": False, "is_participant": False}
    assert resp["summary"] is None
    assert tw.p1.nickname and tw.p1.nickname not in r.text
    assert tw.owner.nickname and tw.owner.nickname not in r.text


# ---------------------------------------------------------------- 응답에 나오지 않는 것


@pytest.mark.parametrize("kind", VIEWER_KINDS)
@pytest.mark.parametrize("when", ALL_TIMES)
def test_the_summary_response_contains_no_answer_body_not_even_the_viewers_own(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    r = aapi.summary(tw.person(kind).token, tw.code)
    assert r.status_code == 200
    for name, body in tw.bodies.items():
        assert body not in r.text, name
        assert body.split("-")[-1] not in r.text, name  # 표지의 일부분


def test_summary_responses_contain_no_account_id_or_phone(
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
            r = aapi.summary(p.token, tw.code)
            assert r.status_code == 200
            for value in forbidden:
                assert value not in r.text, value


# ---------------------------------------------------------------- 새지 않는 것: SELECT 다시 실행
#
# 판정 기준(계약): 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 별도 연결에서 다시 실행한
# 결과 행 어디에도 답 본문이 없다(보는 계정의 본문 포함, 표지 검사).
# 파생값(길이, 해시, 일부분)은 차분으로 판정한다: 다시 실행한 결과(R1)를 얻고,
# 모든 답 본문을 길이·내용이 다른 값으로 바꾼 뒤 다시 실행한 결과(R2)가 R1과 같아야 한다.
# 대조군(차분 판정이 실제로 동작함)은 `test_answers_list.py`의 답 목록 조회에 있다.


async def capture_summary(aapi: AnswerApi, viewer: Person, code: str) -> list[Captured]:
    with capture_app_sql() as captured:
        r = aapi.summary(viewer.token, code)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "요약 요청에서 SELECT를 잡지 못했다 (앱 엔진의 SQL이 잡혀야 한다)"
    return selects


TREE_LEAK_KINDS = [*BEFORE_KINDS]
TREE_LEAK_TIMES = [
    pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + timedelta(days=10), id="after"),
]


@pytest.mark.parametrize("kind", TREE_LEAK_KINDS)
@pytest.mark.parametrize("when", TREE_LEAK_TIMES)
async def test_rerun_of_every_summary_select_returns_no_answer_body_not_even_the_viewers_own(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    selects = await capture_summary(aapi, viewer, tw.code)
    rows = await rerun_selects(engine, selects)
    leaked = markers_in_rows(rows, set(tw.bodies.values()))
    assert leaked == set(), (
        f"{kind} 시즌 요약의 SELECT 결과 행에 답 본문이 실려 옴: "
        f"{sorted(n for n, b in tw.bodies.items() if b in leaked)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


@pytest.mark.parametrize("kind", TREE_LEAK_KINDS)
@pytest.mark.parametrize("when", TREE_LEAK_TIMES)
async def test_rerun_of_every_summary_select_does_not_depend_on_any_answer_body(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    selects = await capture_summary(aapi, viewer, tw.code)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, set(tw.bodies))
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, (
        f"{kind} 시즌 요약의 SELECT 결과가 답 본문에 따라 달라짐 "
        f"(본문 또는 길이·해시·일부분 같은 파생값이 실려 옴)\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


@pytest.mark.parametrize("kind", ["owner", "p1", "stranger"])
async def test_the_summary_reads_the_season_reveal_at_only_once(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld, clock: FakeClock, kind: str
) -> None:
    # 판정: 잡은 SELECT를 다시 실행해 결과 행에 그 시즌의 `reveal_at` 값이 나오는 문장 수.
    clock.set(tw.reveal - ONE_US)
    selects = await capture_summary(aapi, tw.person(kind), tw.code)
    per_statement: list[int] = []
    async with engine.connect() as conn:
        raw = await conn.get_raw_connection()
        driver = raw.driver_connection
        for c in selects:
            params = tuple(c.parameters or ())
            records = await driver.fetch(c.statement, *params)
            hit = any(v == tw.reveal for rec in records for v in rec.values())
            per_statement.append(int(hit))
        await conn.rollback()
    assert sum(per_statement) == 1, (
        f"시즌의 reveal_at을 읽은 SELECT 수: {sum(per_statement)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )


# ---------------------------------------------------------------- 성질


def test_summary_rules_hold_for_any_viewer_at_any_time(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    start = clock.now
    span = int((tw.reveal - start + timedelta(days=20)) / ONE_US)
    reveal_offset = int((tw.reveal - start) / ONE_US)
    expected_has_mine = {
        "owner": [False, False, False],
        "p1": [True, False, False],
        "p2": [True, True, False],
    }

    @given(
        offset=st.one_of(
            st.integers(0, span),
            st.sampled_from([reveal_offset - 1, reveal_offset, reveal_offset + 1]),
        ),
        kind=st.sampled_from(VIEWER_KINDS),
    )
    @settings(
        max_examples=80,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(offset: int, kind: str) -> None:
        clock.set(start + offset * ONE_US)
        viewer = tw.person(kind)
        r = aapi.summary(viewer.token, tw.code)
        resp = aapi.summary_ok(viewer, tw.code)
        for body in tw.bodies.values():
            assert body not in r.text
        if kind == "stranger":
            assert resp["summary"] is None
            for p in (tw.owner, tw.p1, tw.p2, tw.p3):
                assert p.nickname and p.nickname not in r.text
            return
        s = resp["summary"]
        assert counts(s) == [2, 2, 0]
        assert has_mine(s) == expected_has_mine[kind]
        assert s["participants"] == [
            {"nickname": tw.p2.nickname, "is_me": kind == "p2"},
            {"nickname": tw.p1.nickname, "is_me": kind == "p1"},
            {"nickname": tw.p3.nickname, "is_me": False},
        ]

    check()
