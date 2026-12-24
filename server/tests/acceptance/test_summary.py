"""계약: `docs/architecture/contracts/answers.md` "`GET /invites/{code}/summary`"(#44 요약), "용어",
"경계와 오류".

- 로그인 필요. 인증(401)이 404보다 먼저. 코드 규칙(정규화, 형식 틀림·없음·private → 같은 404)은
  `GET /invites/{code}`와 같다. 단 private 시즌(혼자 시즌)의 주인은 404가 아니다(#172).
- `200 {"season": InviteSeason, "viewer": {"is_owner", "is_participant", "reveal_seen"},
  "summary": SeasonSummary | null}`.
  응답에 `answers` 키는 없다(답은 `GET /invites/{code}/answers`, `test_answers_list.py`).
- `summary`는 볼 수 있는 계정이 아니면 `null`(공개 전후 모두).
- `SeasonSummary = {"questions": [{"question_id", "has_mine"}], "participants":
  [{"nickname", "icon", "is_me"}]}`(`icon`은 #76 2a, 그 계정의 지금 아이콘 9개 값 그대로).
  질문은 `position` 오름차순. 질문별 답 수는 주지 않는다.
- `participants`는 함께한 사람 모두(참여자 + `nickname`이 있는 시즌 주인, 주인 없는 시즌은
  참여자만). 순서는 `nickname_key` 코드 포인트 오름차순, 지금 닉네임.
  `len(participants) == season.people_count`(`summary_ok`가 매번 확인한다).
- 새지 않는 것: 이 요청의 모든 SELECT를 같은 파라미터로 다시 실행해도 결과 행 어디에도 답 본문과
  파생값(길이, 해시, 일부분)이 없다. 보는 계정의 답 본문도 마찬가지다.
- 볼 수 있는 계정이 아니면 응답에 다른 계정의 닉네임이 나오지 않는다. 시즌 주인의 닉네임은
  `season.owner_nickname`에서만 예외다(#99). 그 밖의 자리에는 주인 닉네임도 나오지 않는다.
- 시즌의 `reveal_at`은 한 번만 읽는다.
- #69: `/tree`에서 이름을 바꿨다. 옛 경로 `GET /invites/{code}/tree`는 없다(404).
"""

from __future__ import annotations

import json
import secrets
import uuid
from collections.abc import AsyncIterator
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
    RecordingSender,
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
    nickname_key_of,
    replace_bodies,
    rerun_selects,
    rerun_selects_per_statement,
)
from tests.acceptance.support_lists import (
    BEFORE_KINDS,
    AnswerWorld,
    build_world,
    insert_answers,
    insert_users,
    prepare_viewer,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world
from tests.acceptance.support_visible import force_private


@pytest.fixture(scope="module")
async def tw_saved(engine: Any, sessionmaker: Any) -> AsyncIterator[SavedWorld[AnswerWorld]]:
    """`build_world`를 이 파일에서 한 번만 공개 API로 만들고 사진을 찍는다(#153)."""
    async with save_world(
        engine, sessionmaker, AnswerApi, lambda kit: build_world(kit.api, kit.make)
    ) as saved:
        yield saved


@pytest.fixture
async def tw(
    tw_saved: SavedWorld[AnswerWorld],
    aapi: AnswerApi,
    make: Factory,
    engine: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> AnswerWorld:
    """테스트마다 사진으로 되돌린 세계. `make`·`aapi`에 의존해 DB 비우기가 먼저 돈다."""
    return await tw_saved.load(WorldKit(aapi, make, engine, clock, sender))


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


def has_mine(summary: dict[str, Any]) -> list[bool]:
    return [q["has_mine"] for q in summary["questions"]]


def text_outside_owner_nickname(r: Any) -> str:
    """응답 JSON에서 `season.owner_nickname` 값만 뺀 텍스트(#99: 주인 닉네임은 그 자리만 예외)."""
    body = r.json()
    if isinstance(body, dict) and isinstance(body.get("season"), dict):
        body = {**body, "season": {**body["season"], "owner_nickname": None}}
    return json.dumps(body, ensure_ascii=False)


def names(summary: dict[str, Any]) -> list[str]:
    return [p["nickname"] for p in summary["participants"]]


def people(viewer: Person, *members: Person) -> list[dict[str, Any]]:
    """계약의 `participants`: 함께한 사람을 `nickname_key` 코드 포인트 오름차순으로."""
    ordered = sorted(members, key=lambda m: nickname_key_of(str(m.nickname)))
    return [
        {"nickname": m.nickname, "icon": m.icon, "is_me": m.user_id == viewer.user_id}
        for m in ordered
    ]


def world_people(tw: AnswerWorld, viewer: Person) -> list[dict[str, Any]]:
    """`build_world`의 함께한 사람: 닉네임 있는 주인(답 없음)과 참여자 p1, p2, p3.

    닉네임 앞글자 주인·하나·둘·셋의 코드 포인트 순서는 둘, 셋, 주인, 하나다.
    가장 이른 답 순서(p2, p1, p3)와도, 계정을 만든 순서와도 다르다.
    """
    return people(viewer, tw.owner, tw.p1, tw.p2, tw.p3)


# ---------------------------------------------------------------- 모양


def test_the_summary_has_the_same_season_as_the_invite_endpoint(
    aapi: AnswerApi, tw: AnswerWorld
) -> None:
    resp = aapi.summary_ok(tw.p1, tw.code)
    assert resp["season"] == aapi.invite(tw.code).json()["season"]
    # 함께한 사람: 닉네임 있는 주인(답 없음) + 참여자 셋.
    assert resp["season"]["people_count"] == 4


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
        (
            "owner",
            {
                "is_owner": True,
                "is_participant": False,
                "reveal_seen": False,
                "can_contribute": False,
                "contribute_closes_at": None,
            },
        ),
        (
            "p1",
            {
                "is_owner": False,
                "is_participant": True,
                "reveal_seen": False,
                "can_contribute": True,
                "contribute_closes_at": "reveal_at",
            },
        ),
        (
            "p2",
            {
                "is_owner": False,
                "is_participant": True,
                "reveal_seen": False,
                "can_contribute": True,
                "contribute_closes_at": "reveal_at",
            },
        ),
        (
            "stranger",
            {
                "is_owner": False,
                "is_participant": False,
                "reveal_seen": False,
                "can_contribute": False,
                "contribute_closes_at": None,
            },
        ),
    ],
)
def test_viewer_flags_tell_owner_and_participant(
    aapi: AnswerApi, tw: AnswerWorld, kind: str, flags: dict[str, Any]
) -> None:
    # #737(12-24): 마감을 정하지 않은 시즌의 참여자는 공개 때까지 보탤 수 있다. 마감은 공개일이다.
    viewer = aapi.summary_ok(tw.person(kind), tw.code)["viewer"]
    if flags["contribute_closes_at"] is not None:
        assert instant(viewer["contribute_closes_at"]) == tw.reveal
        viewer = {**viewer, "contribute_closes_at": "reveal_at"}
    assert viewer == flags


def test_an_owner_with_an_answer_is_owner_and_participant(aapi: AnswerApi, tw: AnswerWorld) -> None:
    aapi.answer(tw.owner, tw.code, tw.q_before, "주인의 답")
    assert aapi.summary_ok(tw.owner, tw.code)["viewer"] == {
        "is_owner": True,
        "is_participant": True,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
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


async def test_a_missing_malformed_or_others_private_code_is_the_same_404(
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
        # 혼자 시즌의 주인은 404가 아니다(#172): `test_private_season_owner.py`.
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
def test_summary_lists_every_question_in_position_order(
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
    assert has_mine(summary) == [False, False, False]
    assert summary["participants"] == [{"nickname": "자리순", "icon": owner.icon, "is_me": True}]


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


def test_has_mine_follows_a_new_and_a_deleted_answer(aapi: AnswerApi, tw: AnswerWorld) -> None:
    item = aapi.answer(tw.p1, tw.code, tw.q_before_2, "하나 더")
    assert has_mine(summary_of(aapi, tw.p1, tw.code)) == [True, True, False]
    assert has_mine(summary_of(aapi, tw.p2, tw.code)) == [True, True, False]
    assert aapi.delete_answer(tw.p1.token, item["id"]).status_code == 204
    assert has_mine(summary_of(aapi, tw.p1, tw.code)) == [True, False, False]


def test_has_mine_marks_an_after_reveal_answer_under_the_after_reveal_question(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal + timedelta(hours=1))
    aapi.answer(tw.p1, tw.code, tw.q_after, "읽고 나니")
    s = summary_of(aapi, tw.p1, tw.code)
    assert has_mine(s) == [True, False, True]
    assert has_mine(summary_of(aapi, tw.p2, tw.code)) == [True, True, False]


def test_authors_of_other_seasons_answers_are_not_listed(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    s = summary_of(aapi, tw.owner, tw.code)
    assert s["participants"] == world_people(tw, tw.owner)
    assert tw.stranger.nickname not in names(s)
    assert tw.stranger.user_id not in str(s)


# ---------------------------------------------------------------- 요약: 함께한 사람


@pytest.mark.parametrize("kind", ["owner", "p1", "p2"])
@pytest.mark.parametrize("when", ALL_TIMES)
def test_participants_are_everyone_who_took_part_including_the_owner_in_nickname_key_order(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    # 답 없는 주인(닉네임 있음)도 든다. 순서는 둘, 셋, 주인, 하나
    # (가장 이른 답 순서 p2, p1, p3와 다름).
    clock.set(when(tw))
    viewer = tw.person(kind)
    resp = aapi.summary_ok(viewer, tw.code)
    assert resp["summary"]["participants"] == world_people(tw, viewer)
    assert resp["season"]["people_count"] == 4


# 거는 순서(= 가장 이른 답 순서). 닉네임 그대로 비교하면 "Zeta" < "alpha", "Éclair" < "éa",
# "❤b" < "❤️a"(U+FE0F > "b")이지만 `nickname_key`(소문자, U+FE0F 지움)로는 반대다.
MIXED = ["🎄트리", "하늘", "Zeta", "가나다", "❤b", "alpha", "9lives", "❤\ufe0fa", "Éclair", "éa"]
# 계약 순서: `nickname_key` 코드 포인트 오름차순. 주인 "Mango"(답 없음)가 사이에 든다.
MIXED_ORDER = [
    "9lives",
    "alpha",
    "Mango",
    "Zeta",
    "éa",
    "Éclair",
    "❤\ufe0fa",
    "❤b",
    "가나다",
    "하늘",
    "🎄트리",
]


def test_participants_with_mixed_script_nicknames_are_ordered_by_nickname_key_code_points(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person("Mango")
    season = aapi.new_season(owner, ["무엇이 남았나요?"])
    code, qid = season["invite_code"], season["questions"][0]["id"]
    members = [aapi.person(n) for n in MIXED]
    for i, p in enumerate(members):
        clock.advance(timedelta(seconds=1))
        aapi.answer(p, code, qid, f"답{i}")
    assert sorted(MIXED_ORDER, key=nickname_key_of) == MIXED_ORDER  # 기대값 자체 확인
    for viewer in (owner, members[0]):
        got = summary_of(aapi, viewer, code)["participants"]
        assert [p["nickname"] for p in got] == MIXED_ORDER
        assert [p["is_me"] for p in got] == [n == viewer.nickname for n in MIXED_ORDER]


def test_a_participant_with_several_answers_appears_once(aapi: AnswerApi, tw: AnswerWorld) -> None:
    s = summary_of(aapi, tw.p1, tw.code)
    assert tw.p2.nickname is not None
    assert names(s).count(tw.p2.nickname) == 1
    assert len(s["participants"]) == 4


def test_an_owner_who_also_answered_appears_once(aapi: AnswerApi, tw: AnswerWorld) -> None:
    aapi.answer(tw.owner, tw.code, tw.q_before_2, "주인도 답")
    resp = aapi.summary_ok(tw.p1, tw.code)
    assert resp["summary"]["participants"] == world_people(tw, tw.p1)
    assert resp["season"]["people_count"] == 4


def test_an_owner_without_a_nickname_is_not_among_the_people_who_took_part(
    aapi: AnswerApi,
) -> None:
    owner = aapi.person()  # 닉네임을 정하지 않은 주인
    guest = aapi.person(f"손님{secrets.token_hex(3)}")
    season = aapi.new_season(owner, ["무엇이 고마웠나요?"])
    code, qid = season["invite_code"], season["questions"][0]["id"]
    resp = aapi.summary_ok(owner, code)
    assert resp["viewer"] == {
        "is_owner": True,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert resp["summary"]["participants"] == []
    assert resp["season"]["people_count"] == 0
    aapi.answer(guest, code, qid, "따뜻한 저녁")
    assert aapi.summary_ok(owner, code)["summary"]["participants"] == people(owner, guest)
    assert aapi.invite(code).json()["season"]["people_count"] == 1


async def test_a_full_season_lists_all_1001_people_on_one_response(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 계약: 답 1000개 시즌의 `participants`는 참여자 1000 + 답 없는 주인 = 최대 1001, 페이지 없음.
    owner = aapi.person("주인")
    season = aapi.new_season(owner, ["하나"])
    at = aapi.clock() - timedelta(hours=1)
    # 서로 다른 8자리 hex를 뽑는다(#510). `token_hex(4)` 1000개는 생일 충돌로 `nickname_key`
    # 유일 제약에 걸릴 수 있었다. `sample`은 무작위 순서로 돌려준다. 그래서 넣는 순서와
    # `nickname_key` 순서가 같지 않고, 정렬하지 않는 구현은 아래 단언에서 실패한다.
    nicknames = [f"{n:08x}참" for n in secrets.SystemRandom().sample(range(16**8), 1000)]
    assert len({nickname_key_of(n) for n in nicknames}) == 1000
    assert nicknames != sorted(nicknames, key=nickname_key_of)
    user_ids = await insert_users(auth_db, nicknames, at)
    qid = season["questions"][0]["id"]
    await insert_answers(
        auth_db,
        [
            {"question_id": qid, "user_id": u, "author_nickname": n, "created_at": at}
            for u, n in zip(user_ids, nicknames, strict=True)
        ],
    )
    resp = aapi.summary_ok(owner, season["invite_code"])
    assert resp["season"]["people_count"] == 1001
    expected = sorted([*nicknames, "주인"], key=nickname_key_of)
    assert names(resp["summary"]) == expected


async def test_a_participant_who_deletes_every_answer_leaves_the_people_who_took_part(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld
) -> None:
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_a"]).status_code == 204
    assert aapi.summary_ok(tw.p1, tw.code)["summary"]["participants"] == world_people(tw, tw.p1)
    # 마지막 보이는 답은 지울 수 없다(12-15 #420).
    r = aapi.delete_answer(tw.p2.token, tw.ids["p2_b"])
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text
    assert aapi.summary_ok(tw.p1, tw.code)["summary"]["participants"] == world_people(tw, tw.p1)
    # 나만 보는 답(DB로 준비)이 되면 그것만으로 빠지고, 지워도 빠진 채다.
    await force_private(engine, tw.ids["p2_b"])
    resp = aapi.summary_ok(tw.p1, tw.code)
    assert resp["summary"]["participants"] == people(tw.p1, tw.owner, tw.p1, tw.p3)
    assert resp["season"]["people_count"] == 3
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_b"]).status_code == 204
    resp = aapi.summary_ok(tw.p1, tw.code)
    assert resp["summary"]["participants"] == people(tw.p1, tw.owner, tw.p1, tw.p3)
    assert resp["season"]["people_count"] == 3


def test_participant_nickname_is_the_current_nickname(aapi: AnswerApi, tw: AnswerWorld) -> None:
    new = f"바뀐{secrets.token_hex(3)}"
    r = aapi.put_nickname(tw.p1.token, {"nickname": new})
    assert r.status_code == 200, r.text
    tw.p1.nickname = new
    s = summary_of(aapi, tw.p2, tw.code)
    assert s["participants"] == world_people(tw, tw.p2)
    assert new in names(s)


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
def test_an_account_that_cannot_view_gets_summary_null_and_no_nickname_but_the_owners(
    aapi: AnswerApi, tw: AnswerWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(tw))
    r = aapi.summary(tw.stranger.token, tw.code)
    resp = aapi.summary_ok(tw.stranger, tw.code)
    assert resp["summary"] is None
    assert resp["season"]["people_count"] == 4
    assert resp["season"]["owner_nickname"] == tw.owner.nickname  # #99 유일한 예외
    rest = text_outside_owner_nickname(r)
    for p in (tw.owner, tw.p1, tw.p2, tw.p3):
        assert p.nickname and p.nickname not in rest
    for p in (tw.p1, tw.p2, tw.p3):
        assert p.nickname and p.nickname not in r.text
    for body in tw.bodies.values():
        assert body not in r.text


async def test_an_account_that_deleted_all_its_answers_gets_summary_null(
    aapi: AnswerApi, engine: Any, tw: AnswerWorld, clock: FakeClock
) -> None:
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_a"]).status_code == 204
    assert aapi.summary_ok(tw.p2, tw.code)["summary"] is not None
    await force_private(engine, tw.ids["p2_b"])  # 마지막 보이는 답(API로는 409, 12-15 #420)
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_b"]).status_code == 204
    clock.set(tw.reveal + timedelta(days=1))
    r = aapi.summary(tw.p2.token, tw.code)
    resp = aapi.summary_ok(tw.p2, tw.code)
    assert resp["viewer"] == {
        "is_owner": False,
        "is_participant": False,
        "reveal_seen": False,
        "can_contribute": False,
        "contribute_closes_at": None,
    }
    assert resp["summary"] is None
    assert tw.p1.nickname and tw.p1.nickname not in r.text
    assert r.json()["season"]["owner_nickname"] == tw.owner.nickname  # #99 유일한 예외
    assert tw.owner.nickname and tw.owner.nickname not in text_outside_owner_nickname(r)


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
    viewer = await prepare_viewer(aapi, tw, kind, engine=engine)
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
    viewer = await prepare_viewer(aapi, tw, kind, engine=engine)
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
            assert resp["season"]["owner_nickname"] == tw.owner.nickname
            rest = text_outside_owner_nickname(r)
            for p in (tw.owner, tw.p1, tw.p2, tw.p3):
                assert p.nickname and p.nickname not in rest
            return
        s = resp["summary"]
        assert has_mine(s) == expected_has_mine[kind]
        assert s["participants"] == world_people(tw, viewer)

    check()
