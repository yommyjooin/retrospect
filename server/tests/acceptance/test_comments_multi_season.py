"""계약: `docs/architecture/contracts/comments.md`(#481) "용어"의 "볼 수 있는 계정은 그 답의
시즌으로 판단한다", "실행 환경"의 공개 판정, `GET`·`POST` 검사 순서.

시즌이 여럿일 때 판정(지운 시즌, 볼 수 있는 계정, 공개)은 그 답의 시즌 행 하나로만
한다. 다른 시즌의 공개일·고정·열람 범위·주인·참여는 섞이지 않는다. 만든 순서(먼저 만든 시즌,
나중 만든 시즌)를 바꿔도 같다. 12-17 대표 Q7-481c B: 혼자 시즌 단계(`409 solo_season`)는 없다.
열람 범위는 `POST` 판정에 들지 않는다.

성질: 시즌 셋의 속성(공개 여부, 고정, 열람 범위, 지운 시즌)을 무작위로 정해도, 응답 = 그 답의
시즌 속성만으로 계산한 값.

상태는 계약에 있는 열(`seasons.reveal_at`, `seasons.roster_fixed_at`, `seasons.visibility`,
`seasons.deleted_at`)을 SQL로 바꿔 만든다.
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
from tests.acceptance.support_answers import Person, assert_error
from tests.acceptance.support_comments import (
    CommentApi,
    as_comment_api,
    clear_comments_sync,
    comment_count,
    comment_rows_sync,
    run_sync,
    set_column,
)
from tests.acceptance.support_web import WebApi

HOUR = timedelta(hours=1)


@pytest.fixture
def capi(web: WebApi) -> CommentApi:
    return as_comment_api(web)


@dataclass
class S:
    """시즌 하나: 주인(닉네임 있음, 답 없음), 답 주인 `a`(답 둘), 참여자 `b`(답 둘)."""

    id: str
    code: str
    reveal: datetime
    owner: Person
    a: Person
    b: Person
    answers: dict[str, str] = field(default_factory=dict)

    @property
    def a1(self) -> str:
        return self.answers["a1"]

    @property
    def b1(self) -> str:
        return self.answers["b1"]


def make_season(
    capi: CommentApi,
    reveal_at: datetime,
    *,
    visibility: str | None = None,
    owner: Person | None = None,
) -> S:
    tag = secrets.token_hex(3)
    owner = owner or capi.person(f"주{tag}")
    extra: dict[str, Any] = {}
    if visibility is not None:
        extra["visibility"] = visibility
    season = capi.new_season(owner, ["하나", "둘"], reveal_at=reveal_at, **extra)
    s = S(
        id=str(season["id"]),
        code=str(season["invite_code"]),
        reveal=reveal_at,
        owner=owner,
        a=capi.person(f"가{tag}"),
        b=capi.person(f"나{tag}"),
    )
    q1, q2 = (str(q["id"]) for q in season["questions"])
    if visibility == "private":
        return s  # 혼자 시즌: 남은 답할 수 없다(테스트가 SQL로 바꿀 때만 쓴다)
    for name, p, q in (("a1", s.a, q1), ("a2", s.a, q2), ("b1", s.b, q1), ("b2", s.b, q2)):
        s.answers[name] = capi.answer(p, s.code, q, f"{name} {tag}")["id"]
    return s


def two_seasons(capi: CommentApi, *, revealed_first: bool) -> tuple[S, S]:
    """(공개된 시즌, 공개 전 시즌). `revealed_first`면 공개된 시즌을 먼저 만든다.

    둘 다 만든 뒤 시계를 공개된 시즌의 공개일 + 1시간(다른 시즌의 공개일 3일 전)으로 옮긴다.
    """
    t = capi.clock()
    early = t + timedelta(days=1)
    late = t + timedelta(days=5)
    if revealed_first:
        revealed = make_season(capi, early)
        hidden = make_season(capi, late)
    else:
        hidden = make_season(capi, late)
        revealed = make_season(capi, early)
    capi.clock.set(early + HOUR)
    return revealed, hidden


ORDERS = pytest.mark.parametrize("revealed_first", [True, False], ids=["a-first", "b-first"])


# ================================================================ 공개 판정


@ORDERS
async def test_an_answer_in_an_unrevealed_season_is_409_even_when_another_season_is_revealed(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    a, b = two_seasons(capi, revealed_first=revealed_first)
    for viewer in (b.b, b.owner, b.a):
        assert_error(capi.get_comments(viewer.token, b.a1), 409, "not_revealed")
    assert_error(capi.post_comment(b.b.token, b.a1, {"body": "일찍"}), 409, "not_revealed")
    assert_error(capi.post_comment(b.owner.token, b.a1, {"body": "일찍"}), 409, "not_revealed")
    assert await comment_count(auth_db) == 0
    # 공개된 시즌은 그대로 된다.
    capi.write(a.b, a.a1, "공개된 시즌")
    assert [i["body"] for i in capi.comments_ok(a.owner, a.a1)] == ["공개된 시즌"]


@ORDERS
async def test_a_fixed_season_does_not_make_another_season_revealed(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    fixed, other = two_seasons(capi, revealed_first=revealed_first)
    # 둘 다 공개 전 시각으로 되돌리고, 한 시즌만 고정된 시즌으로 만든다.
    capi.clock.set(fixed.reveal - HOUR)
    await set_column(auth_db, "seasons", "roster_fixed_at", fixed.id, fixed.reveal - HOUR)
    capi.write(fixed.b, fixed.a1, "고정된 시즌")
    assert_error(capi.get_comments(other.b.token, other.a1), 409, "not_revealed")
    assert_error(capi.post_comment(other.b.token, other.a1, {"body": "x"}), 409, "not_revealed")
    assert await comment_count(auth_db) == 1


@ORDERS
def test_a_revealed_season_stays_open_when_another_season_is_not_revealed(
    capi: CommentApi, revealed_first: bool
) -> None:
    a, _b = two_seasons(capi, revealed_first=revealed_first)
    capi.write(a.b, a.a1, "열림")
    assert len(capi.comments_ok(a.b, a.a1)) == 1


# ================================================================ 볼 수 있는 계정


@ORDERS
async def test_a_participant_of_another_season_gets_403_on_this_seasons_answer(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    a, b = two_seasons(capi, revealed_first=revealed_first)
    capi.clock.set(b.reveal + HOUR)  # 둘 다 공개
    capi.write(b.b, b.a1, "B 안의 한마디")
    for outsider in (a.a, a.b):
        r = capi.get_comments(outsider.token, b.a1)
        assert_error(r, 403, "not_participant")
        assert "B 안의 한마디" not in r.text
        assert_error(capi.post_comment(outsider.token, b.a1, {"body": "x"}), 403, "not_participant")
    for outsider in (b.a, b.b):
        assert_error(capi.get_comments(outsider.token, a.a1), 403, "not_participant")
    assert await comment_count(auth_db) == 1


@ORDERS
async def test_the_owner_of_another_season_is_not_an_owner_here(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    a, b = two_seasons(capi, revealed_first=revealed_first)
    capi.clock.set(b.reveal + HOUR)
    for owner, other in ((a.owner, b), (b.owner, a)):
        assert_error(capi.get_comments(owner.token, other.a1), 403, "not_participant")
        assert_error(
            capi.post_comment(owner.token, other.a1, {"body": "x"}), 403, "not_participant"
        )
    assert await comment_count(auth_db) == 0
    # 자기 시즌에서는 주인으로 된다.
    capi.write(a.owner, a.a1, "내 시즌")
    capi.write(b.owner, b.a1, "내 시즌")


async def test_an_owner_of_both_seasons_is_checked_per_season(
    capi: CommentApi, auth_db: Any
) -> None:
    """같은 주인의 두 시즌: 공개 여부는 시즌마다 따로다."""
    owner = capi.person(f"둘주{secrets.token_hex(3)}")
    t = capi.clock()
    early = make_season(capi, t + timedelta(days=1), owner=owner)
    late = make_season(capi, t + timedelta(days=5), owner=owner)
    capi.clock.set(early.reveal + HOUR)
    capi.write(owner, early.a1, "공개된 쪽")
    assert_error(capi.post_comment(owner.token, late.a1, {"body": "x"}), 409, "not_revealed")
    assert await comment_count(auth_db) == 1


# ================================================================ 열람 범위·지운 시즌


@ORDERS
async def test_a_private_season_next_to_a_link_season_takes_comments_by_the_same_steps(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    link, solo = two_seasons(capi, revealed_first=revealed_first)
    capi.clock.set(solo.reveal + HOUR)
    await set_column(auth_db, "seasons", "visibility", solo.id, "private")
    assert capi.write(solo.b, solo.a1, "남의 답")["is_hidden"] is None
    assert capi.write(solo.a, solo.a1, "내 답")["is_hidden"] is False
    assert_error(capi.post_comment(link.b.token, solo.a1, {"body": "x"}), 403, "not_participant")
    capi.write(link.b, link.a1, "링크 시즌은 된다")
    assert await comment_count(auth_db) == 3


@ORDERS
async def test_a_link_season_next_to_a_solo_season_is_still_a_link_season(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    solo, link = two_seasons(capi, revealed_first=revealed_first)
    capi.clock.set(link.reveal + HOUR)
    await set_column(auth_db, "seasons", "visibility", solo.id, "private")
    capi.write(link.b, link.a1, "링크 시즌")
    # 12-17: 답 주인도 자기 답에 쓴다. 옆 시즌의 열람 범위는 섞이지 않는다.
    own = capi.write(link.a, link.a1, "내 답에")
    assert own["is_hidden"] is False
    assert await comment_count(auth_db) == 2


def test_a_solo_season_owner_comments_on_their_own_answer_next_to_a_link_season(
    capi: CommentApi,
) -> None:
    t = capi.clock()
    link = make_season(capi, t + timedelta(days=1))
    owner = capi.person(f"혼{secrets.token_hex(3)}")
    season = capi.new_season(owner, ["혼자"], reveal_at=t + timedelta(days=3), visibility="private")
    mine = capi.answer(owner, season["invite_code"], season["questions"][0]["id"], "혼자 답")
    capi.clock.set(t + timedelta(days=1, hours=1))
    # 옆 링크 시즌은 공개됐지만 혼자 시즌은 공개 전: 그 답의 시즌으로 판정한다.
    assert_error(capi.post_comment(owner.token, mine["id"], {"body": "x"}), 409, "not_revealed")
    capi.write(link.b, link.a1, "링크")
    assert_error(capi.post_comment(owner.token, link.a1, {"body": "x"}), 403, "not_participant")
    capi.clock.set(t + timedelta(days=3))
    item = capi.write(owner, mine["id"], "혼자 시즌 내 답에")
    assert item["is_hidden"] is False
    assert item["is_mine"] is True
    assert [i["id"] for i in capi.comments_ok(owner, mine["id"])] == [item["id"]]
    assert_error(capi.post_comment(link.b.token, mine["id"], {"body": "x"}), 403, "not_participant")


@ORDERS
async def test_a_deleted_season_next_to_a_live_one_only_closes_its_own_answers(
    capi: CommentApi, auth_db: Any, revealed_first: bool
) -> None:
    first, second = two_seasons(capi, revealed_first=revealed_first)
    capi.clock.set(second.reveal + HOUR)
    await set_column(auth_db, "seasons", "deleted_at", first.id, capi.clock())
    assert_error(capi.get_comments(first.b.token, first.a1), 404, "not_found")
    capi.write(second.b, second.a1, "살아 있는 시즌")
    await set_column(auth_db, "seasons", "deleted_at", first.id, None)
    await set_column(auth_db, "seasons", "deleted_at", second.id, capi.clock())
    assert_error(capi.get_comments(second.b.token, second.a1), 404, "not_found")
    capi.write(first.b, first.a1, "다시 산 시즌")


# ================================================================ 성질


def expected(
    *,
    method: str,
    deleted: bool,
    viewer_role: str,
    revealed: bool,
    solo: bool,
) -> tuple[int, str | None]:
    """그 답의 시즌 속성만으로 정한 응답. `viewer_role`은 그 답의 시즌 안의 역할."""
    if deleted:
        return 404, "not_found"
    if viewer_role == "outsider":
        return 403, "not_participant"
    if not revealed:
        return 409, "not_revealed"
    # 12-17 대표 Q7-481c B: 혼자 시즌 단계는 없다. `solo`는 판정에 들지 않는다.
    return (200, None) if method == "GET" else (201, None)


SEASON_STATE = st.fixed_dictionaries(
    {
        "revealed": st.booleans(),
        "fixed": st.booleans(),
        "solo": st.booleans(),
        "deleted": st.booleans(),
    }
)


def test_with_many_seasons_the_result_depends_only_on_the_answers_season(
    capi: CommentApi, database_url: str
) -> None:
    t = capi.clock()
    seasons = [make_season(capi, t + timedelta(days=d)) for d in (1, 2, 3)]
    now = t + timedelta(days=4)
    capi.clock.set(now)
    people: list[tuple[int, str, Person]] = []
    for i, s in enumerate(seasons):
        people += [(i, "season_owner", s.owner), (i, "answer_owner", s.a), (i, "participant", s.b)]

    @given(
        states=st.lists(SEASON_STATE, min_size=3, max_size=3),
        target=st.integers(0, 2),
        who=st.integers(0, len(people) - 1),
        method=st.sampled_from(["GET", "POST"]),
    )
    @settings(
        max_examples=150,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(states: list[dict[str, bool]], target: int, who: int, method: str) -> None:
        clear_comments_sync(database_url)
        run_sync(
            database_url,
            [
                (
                    "UPDATE seasons SET reveal_at = :r, roster_fixed_at = :f, visibility = :v, "
                    "deleted_at = :d WHERE id = :id",
                    {
                        "r": now - HOUR if st_["revealed"] else now + HOUR,
                        "f": now - HOUR if st_["fixed"] else None,
                        "v": "private" if st_["solo"] else "link",
                        "d": now - HOUR if st_["deleted"] else None,
                        "id": uuid.UUID(s.id),
                    },
                )
                for s, st_ in zip(seasons, states, strict=True)
            ],
        )
        s = seasons[target]
        st_ = states[target]
        home, role, viewer = people[who]
        status, code = expected(
            method=method,
            deleted=st_["deleted"],
            viewer_role=role if home == target else "outsider",
            revealed=st_["revealed"] or st_["fixed"],
            solo=st_["solo"],
        )
        if method == "GET":
            r = capi.get_comments(viewer.token, s.a1)
        else:
            r = capi.post_comment(viewer.token, s.a1, {"body": "여럿"})
        assert r.status_code == status, (status, code, r.status_code, r.text, states, target, role)
        if code is not None:
            assert r.json() == {"error": code}, r.text
        rows = comment_rows_sync(database_url, s.a1)
        assert len(rows) == (1 if status == 201 else 0)

    check()
