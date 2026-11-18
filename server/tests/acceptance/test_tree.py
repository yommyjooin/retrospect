"""계약: `docs/architecture/contracts/answers.md` "`GET /invites/{code}/tree`", "용어",
"경계와 오류".

- 로그인 필요. 인증(401)이 404보다 먼저. 코드 규칙(정규화, 형식 틀림·없음·private → 같은 404)은
  `GET /invites/{code}`와 같다.
- `200 {"season": InviteSeason, "viewer": {"is_owner", "is_participant"}, "answers": [...]}`.
- 볼 수 있는 계정(참여자 또는 시즌 주인)이 아니면 `answers`는 항상 빈 배열(공개 전후 모두).
- 볼 수 있는 계정이면 그 시즌의 모든 답. `created_at` 오름차순, 같으면 `id` 문자열 오름차순.
  공개 전: 보는 계정의 답만 `body`가 있다. 공개: 모든 답의 `body`가 있다.
- 새지 않는 것: 공개 전 요청과, 볼 수 있는 계정이 아닌 요청에서 실행된 모든 SELECT를 같은 파라미터로
  다시 실행해도 결과 행 어디에도 남의 답 본문과 그 파생값(길이, 해시, 일부분)이 없다.
- 볼 수 있는 계정이 아니면 응답에 다른 계정의 닉네임이 나오지 않는다.
"""

from __future__ import annotations

import secrets
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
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
    new_guest_token,
    phone_leak_forms,
    tables_renamed,
)
from tests.acceptance.support_answers import (
    AFTER,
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

ANSWERS = Answer.__table__.name


@dataclass
class TreeWorld:
    owner: Person  # 이 시즌에 답 없음
    p1: Person  # 답 1개
    p2: Person  # 답 2개
    stranger: Person  # 이 시즌에 답 없음 (다른 시즌에는 있음)
    season: dict[str, Any]
    code: str
    reveal: datetime
    q_before: str
    q_before_2: str
    q_after: str
    other_code: str
    bodies: dict[str, str] = field(default_factory=dict)  # 이름 -> 본문(고유 표지)
    owners: dict[str, Person | None] = field(default_factory=dict)  # 이름 -> 쓴 계정
    ids: dict[str, str] = field(default_factory=dict)  # 이름 -> 답 id

    def person(self, kind: str) -> Person:
        return {
            "owner": self.owner,
            "p1": self.p1,
            "p2": self.p2,
            "stranger": self.stranger,
        }[kind]

    def mine(self, p: Person) -> set[str]:
        return {n for n, o in self.owners.items() if o is not None and o.user_id == p.user_id}

    def in_season(self) -> set[str]:
        return {n for n in self.bodies if n != "other_season"}


def marker(name: str) -> str:
    return f"TREEMARK-{name}-{uuid.uuid4().hex}"


async def build_world(api: AnswerApi, make: Factory) -> TreeWorld:
    clock = api.clock
    reveal = clock() + timedelta(days=2)
    owner = api.person(f"주인{secrets.token_hex(3)}")
    p1 = api.person(f"하나{secrets.token_hex(3)}")
    p2 = api.person(f"둘{secrets.token_hex(3)}")
    stranger = api.person(f"남{secrets.token_hex(3)}")
    season = api.new_season(
        owner,
        ["앞 하나", "앞 둘", {"text": "뒤", "answer_phase": AFTER}],
        reveal_at=reveal,
    )
    other_owner = api.person(f"딴주인{secrets.token_hex(3)}")
    other = api.new_season(other_owner, ["딴 질문"], reveal_at=reveal)
    qs = [q["id"] for q in season["questions"]]
    w = TreeWorld(
        owner=owner,
        p1=p1,
        p2=p2,
        stranger=stranger,
        season=season,
        code=season["invite_code"],
        reveal=reveal,
        q_before=qs[0],
        q_before_2=qs[1],
        q_after=qs[2],
        other_code=other["invite_code"],
    )

    def put(name: str, p: Person, code: str, qid: str) -> None:
        w.bodies[name] = marker(name)
        w.owners[name] = p
        clock.advance(timedelta(seconds=1))
        w.ids[name] = api.answer(p, code, qid, w.bodies[name])["id"]

    put("p2_a", p2, w.code, w.q_before)
    put("p1", p1, w.code, w.q_before)
    put("p2_b", p2, w.code, w.q_before_2)
    put("other_season", stranger, w.other_code, other["questions"][0]["id"])
    # 이 계약 밖(ORM)에서 넣은 게스트 답도 그 시즌의 답이다.
    w.bodies["guest"] = marker("guest")
    w.owners["guest"] = None
    row = await make.answer(
        SimpleNamespace(id=uuid.UUID(w.q_before_2)),
        nickname="게스트",
        guest_token=GUEST_TOKEN,
        body=w.bodies["guest"],
        created_at=clock() + timedelta(seconds=1),
    )
    w.ids["guest"] = str(row.id)
    clock.advance(timedelta(seconds=5))
    return w


GUEST_TOKEN = f"guest-tree-{uuid.uuid4().hex}"


@pytest.fixture
async def tw(aapi: AnswerApi, make: Factory) -> TreeWorld:
    return await build_world(aapi, make)


def by_id(tree: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {a["id"]: a for a in tree["answers"]}


# ---------------------------------------------------------------- 모양


def test_the_tree_has_the_same_season_as_the_invite_endpoint(
    aapi: AnswerApi, tw: TreeWorld
) -> None:
    tree = aapi.tree_ok(tw.p1, tw.code)
    assert tree["season"] == aapi.invite(tw.code).json()["season"]
    assert tree["season"]["answer_count"] == 4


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
    aapi: AnswerApi, tw: TreeWorld, kind: str, flags: dict[str, bool]
) -> None:
    assert aapi.tree_ok(tw.person(kind), tw.code)["viewer"] == flags


def test_an_owner_with_an_answer_is_owner_and_participant(aapi: AnswerApi, tw: TreeWorld) -> None:
    aapi.answer(tw.owner, tw.code, tw.q_before, "주인의 답")
    assert aapi.tree_ok(tw.owner, tw.code)["viewer"] == {"is_owner": True, "is_participant": True}


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(lambda c: c.replace("-", ""), id="normal"),
        pytest.param(lambda c: c.lower(), id="lowercase"),
        pytest.param(lambda c: c[:4] + "%20" + c[5:], id="space"),
    ],
)
def test_any_spelling_of_the_code_opens_the_same_tree(
    aapi: AnswerApi, tw: TreeWorld, spell: Any
) -> None:
    assert aapi.tree_ok(tw.p1, spell(tw.code)) == aapi.tree_ok(tw.p1, tw.code)


# ---------------------------------------------------------------- 인증과 404


NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
def test_the_tree_without_a_valid_login_is_401_even_for_a_bad_code(
    aapi: AnswerApi, tw: TreeWorld, authorization: str | None
) -> None:
    for code in (tw.code, "ZZZZ-ZZZU", "nope", "ZZZZZZZZ"):
        assert_unauthorized(aapi.tree(None, code, authorization=authorization))


def test_a_logged_out_or_expired_session_cannot_see_the_tree(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock
) -> None:
    assert aapi.logout(tw.p1.token).status_code == 204
    assert_unauthorized(aapi.tree(tw.p1.token, tw.code))
    clock.advance(timedelta(days=30))
    assert_unauthorized(aapi.tree(tw.p2.token, tw.code))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_with_a_naive_clock_the_tree_is_401_without_bearer_and_503_with_a_token(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, tw: TreeWorld
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.tree(None, tw.code))
    assert_unauthorized(naive.tree(None, tw.code, authorization="Basic eDp5"))
    assert_error(naive.tree(tw.p1.token, tw.code), 503, "unavailable")
    assert_error(naive.tree("unknownTokenUnknownToken0123", tw.code), 503, "unavailable")


async def test_a_missing_malformed_or_private_code_is_the_same_404(
    aapi: AnswerApi, make: Factory, tw: TreeWorld
) -> None:
    private = await make.season(
        SimpleNamespace(id=uuid.UUID(tw.owner.user_id)), visibility="private"
    )
    missing = "ZZZZZZZZ"
    while missing in (tw.code.replace("-", ""), private.invite_code):
        missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    responses = {
        "missing": aapi.tree(tw.p1.token, missing),
        "malformed": aapi.tree(tw.p1.token, "ZZZZ-ZZZU"),
        "short": aapi.tree(tw.p1.token, "ZZZ"),
        "season-id": aapi.tree(tw.p1.token, tw.season["id"]),
        "private": aapi.tree(tw.p1.token, private.invite_code),
        "private-owner": aapi.tree(tw.owner.token, private.invite_code),
    }
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == {"error": "not_found"}, name
    assert len({comparable(r) for r in responses.values()}) == 1


async def test_a_database_error_while_reading_the_tree_is_503(
    aapi: AnswerApi, auth_db: Any, tw: TreeWorld
) -> None:
    async with tables_renamed(auth_db):
        r = aapi.tree(tw.p1.token, tw.code)
    assert_error(r, 503, "unavailable")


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
def test_an_account_that_cannot_view_gets_no_answers_and_no_nicknames(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock, when: Any
) -> None:
    clock.set(when(tw))
    r = aapi.tree(tw.stranger.token, tw.code)
    tree = aapi.tree_ok(tw.stranger, tw.code)
    assert tree["answers"] == []
    assert tree["season"]["answer_count"] == 4
    for p in (tw.owner, tw.p1, tw.p2):
        assert p.nickname and p.nickname not in r.text
    assert "게스트" not in r.text
    for body in tw.bodies.values():
        assert body not in r.text


def test_an_account_that_deleted_all_its_answers_is_not_a_participant(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock
) -> None:
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_a"]).status_code == 204
    assert aapi.tree_ok(tw.p2, tw.code)["viewer"]["is_participant"] is True
    assert aapi.delete_answer(tw.p2.token, tw.ids["p2_b"]).status_code == 204
    clock.set(tw.reveal + timedelta(days=1))
    tree = aapi.tree_ok(tw.p2, tw.code)
    assert tree["viewer"] == {"is_owner": False, "is_participant": False}
    assert tree["answers"] == []


# ---------------------------------------------------------------- 공개 전: 볼 수 있는 계정


@pytest.mark.parametrize("kind", ["p1", "p2", "owner"])
@pytest.mark.parametrize(
    "when",
    [
        pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
        pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    ],
)
def test_before_reveal_a_viewer_sees_every_answer_but_only_own_bodies(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    viewer = tw.person(kind)
    tree = aapi.tree_ok(viewer, tw.code)
    got = by_id(tree)
    assert set(got) == {tw.ids[n] for n in tw.in_season()}
    mine = tw.mine(viewer)
    for name in tw.in_season():
        item = got[tw.ids[name]]
        assert item["is_mine"] is (name in mine), name
        assert item["body"] == (tw.bodies[name] if name in mine else None), name
    r = aapi.tree(viewer.token, tw.code)
    for name in tw.in_season() - mine:
        assert tw.bodies[name] not in r.text


def test_before_reveal_others_answers_still_show_nickname_question_and_created_at(
    aapi: AnswerApi, tw: TreeWorld
) -> None:
    item = by_id(aapi.tree_ok(tw.p1, tw.code))[tw.ids["p2_b"]]
    assert item["author_nickname"] == tw.p2.nickname
    assert item["question_id"] == tw.q_before_2
    assert item["body"] is None
    assert item["is_mine"] is False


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
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    clock.set(when(tw))
    viewer = tw.person(kind)
    got = by_id(aapi.tree_ok(viewer, tw.code))
    assert set(got) == {tw.ids[n] for n in tw.in_season()}
    mine = tw.mine(viewer)
    for name in tw.in_season():
        assert got[tw.ids[name]]["body"] == tw.bodies[name], name
        assert got[tw.ids[name]]["is_mine"] is (name in mine), name


def test_an_after_reveal_answer_is_in_the_tree_with_its_body(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal + timedelta(hours=1))
    item = aapi.answer(tw.p1, tw.code, tw.q_after, "읽고 나니 따뜻하다")
    got = by_id(aapi.tree_ok(tw.p2, tw.code))
    assert got[item["id"]]["body"] == "읽고 나니 따뜻하다"
    assert got[item["id"]]["question_id"] == tw.q_after
    assert aapi.tree_ok(tw.stranger, tw.code)["answers"] == []


# ---------------------------------------------------------------- 순서와 범위


async def test_answers_are_ordered_by_created_at_then_id_string(
    aapi: AnswerApi, make: Factory, tw: TreeWorld, clock: FakeClock
) -> None:
    # 같은 시각의 답 여럿을 만든다.
    same = clock.now
    extra = [aapi.person(f"동시각{i}") for i in range(4)]
    for p in extra:
        clock.set(same)
        aapi.answer(p, tw.code, tw.q_before, "같은 시각")
    # 지금보다 이른 created_at 행(ORM)도 섞는다.
    early = await make.answer(
        SimpleNamespace(id=uuid.UUID(tw.q_before)),
        nickname="이른답",
        guest_token=new_guest_token(),
        created_at=tw.reveal - timedelta(days=30),
    )
    for viewer in (tw.p1, tw.owner):
        items = aapi.tree_ok(viewer, tw.code)["answers"]
        keys = [(instant(a["created_at"]), a["id"]) for a in items]
        assert keys == sorted(keys)
        assert items[0]["id"] == str(early.id)
        tied = [a["id"] for a in items if instant(a["created_at"]) == same]
        assert len(tied) == 4 and tied == sorted(tied)


def test_answers_of_other_seasons_are_not_in_the_tree(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    for viewer in (tw.owner, tw.p1):
        tree = aapi.tree_ok(viewer, tw.code)
        assert tw.ids["other_season"] not in by_id(tree)
        assert tw.bodies["other_season"] not in str(tree)


async def test_answer_fields_equal_the_stored_rows(
    aapi: AnswerApi, auth_db: Any, tw: TreeWorld, clock: FakeClock
) -> None:
    clock.set(tw.reveal)
    got = by_id(aapi.tree_ok(tw.owner, tw.code))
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


def test_tree_responses_contain_no_account_id_phone_or_guest_token(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock
) -> None:
    people = (tw.owner, tw.p1, tw.p2, tw.stranger)
    forbidden = [GUEST_TOKEN]
    for p in people:
        forbidden += [p.user_id, p.user_id.replace("-", ""), mask_phone(e164(p.phone))]
        forbidden += phone_leak_forms(p.phone)
    for when in (tw.reveal - ONE_US, tw.reveal):
        clock.set(when)
        for p in people:
            r = aapi.tree(p.token, tw.code)
            assert r.status_code == 200
            for value in forbidden:
                assert value not in r.text, value


# ---------------------------------------------------------------- 새지 않는 것: SELECT 다시 실행
#
# 판정 기준(계약): 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 별도 연결에서 다시 실행한
# 결과 행 어디에도 보는 계정이 아닌 사람의 답 본문이 없다(표지 검사).
# 파생값(길이, 해시, 일부분)은 차분으로 판정한다: 다시 실행한 결과(R1)를 얻고,
# 남의 답 본문만 길이·내용이 다른 값으로 바꾼 뒤 다시 실행한 결과(R2)가 R1과 같아야 한다.


async def capture_tree(aapi: AnswerApi, viewer: Person, code: str) -> list[Captured]:
    with capture_app_sql() as captured:
        r = aapi.tree(viewer.token, code)
    assert r.status_code == 200, r.text
    selects = [c for c in captured if is_select(c.statement)]
    assert selects, "트리 요청에서 SELECT를 잡지 못했다 (앱 엔진의 SQL이 잡혀야 한다)"
    return selects


async def prepare_viewer(aapi: AnswerApi, tw: TreeWorld, kind: str) -> Person:
    """kind에 맞는 보는 계정. 필요하면 상태를 만든다(공개 전에 불러야 한다)."""
    if kind == "owner_with_answer":
        tw.bodies["owner"] = marker("owner")
        tw.owners["owner"] = tw.owner
        tw.ids["owner"] = aapi.answer(tw.owner, tw.code, tw.q_before, tw.bodies["owner"])["id"]
        return tw.owner
    if kind == "former_participant":
        for name in ("p2_a", "p2_b"):
            assert aapi.delete_answer(tw.p2.token, tw.ids[name]).status_code == 204
            del tw.bodies[name], tw.owners[name], tw.ids[name]
        return tw.p2
    return {
        "owner_without_answers": tw.owner,
        "participant_one_answer": tw.p1,
        "participant_two_answers": tw.p2,
        "stranger": tw.stranger,
    }[kind]


BEFORE_KINDS = [
    "owner_without_answers",
    "owner_with_answer",
    "participant_one_answer",
    "participant_two_answers",
    "stranger",
    "former_participant",
]
NOT_VIEWABLE_AFTER_KINDS = ["stranger", "former_participant"]


def leak_times() -> list[Any]:
    return [
        pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
        pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    ]


@pytest.mark.parametrize("kind", BEFORE_KINDS)
@pytest.mark.parametrize("when", leak_times())
async def test_rerun_of_every_select_before_reveal_returns_no_others_answer_body(
    aapi: AnswerApi, engine: Any, tw: TreeWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    mine = tw.mine(viewer)
    others = set(tw.bodies) - mine
    assert others

    selects = await capture_tree(aapi, viewer, tw.code)
    rows = await rerun_selects(engine, selects)
    leaked = markers_in_rows(rows, {tw.bodies[n] for n in others})
    assert leaked == set(), (
        f"공개 전 {kind} 트리 조회의 SELECT 결과 행에 남의 답 본문이 실려 옴: "
        f"{sorted(n for n in others if tw.bodies[n] in leaked)}\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    # 대조군: 이 시즌의 내 답 본문은 응답에 있으므로 다시 실행한 결과 행에도 나타나야 한다.
    mine_here = {tw.bodies[n] for n in mine & tw.in_season()}
    assert markers_in_rows(rows, mine_here) == mine_here


@pytest.mark.parametrize("kind", BEFORE_KINDS)
@pytest.mark.parametrize("when", leak_times())
async def test_rerun_before_reveal_does_not_depend_on_others_answer_bodies(
    aapi: AnswerApi, engine: Any, tw: TreeWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    others = set(tw.bodies) - tw.mine(viewer)

    selects = await capture_tree(aapi, viewer, tw.code)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, (
        f"공개 전 {kind} 트리 조회의 SELECT 결과가 남의 답 본문에 따라 달라짐 "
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
async def test_rerun_for_an_account_that_cannot_view_after_reveal_returns_no_body(
    aapi: AnswerApi, engine: Any, tw: TreeWorld, clock: FakeClock, kind: str, when: Any
) -> None:
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(when(tw))
    assert tw.mine(viewer) & tw.in_season() == set()
    others = set(tw.bodies) - tw.mine(viewer)

    selects = await capture_tree(aapi, viewer, tw.code)
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {tw.bodies[n] for n in others}) == set(), (
        f"공개 뒤 {kind}(볼 수 있는 계정 아님) 트리 조회의 SELECT에 답 본문이 실려 옴\n"
        f"SELECTs: {[c.statement for c in selects]}"
    )
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 == r2, "볼 수 있는 계정이 아닌 조회의 SELECT 결과가 답 본문에 따라 달라짐"


@pytest.mark.parametrize("kind", ["owner_without_answers", "participant_one_answer"])
async def test_rerun_after_reveal_for_a_viewer_does_depend_on_others_bodies(
    aapi: AnswerApi, engine: Any, tw: TreeWorld, clock: FakeClock, kind: str
) -> None:
    # 대조군: 공개 뒤 볼 수 있는 계정은 같은 절차에서 남의 본문을 바꾸면 결과가 달라져야 한다.
    viewer = await prepare_viewer(aapi, tw, kind)
    clock.set(tw.reveal)
    others = tw.in_season() - tw.mine(viewer)
    selects = await capture_tree(aapi, viewer, tw.code)
    rows = await rerun_selects(engine, selects)
    assert markers_in_rows(rows, {tw.bodies[n] for n in others}) == {tw.bodies[n] for n in others}
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, others)
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2


async def test_rerun_before_reveal_does_depend_on_my_own_body(
    aapi: AnswerApi, engine: Any, tw: TreeWorld, clock: FakeClock
) -> None:
    # 대조군: 차분 판정이 실제로 동작한다(내 본문을 바꾸면 결과가 달라진다).
    clock.set(tw.reveal - ONE_US)
    selects = await capture_tree(aapi, tw.p1, tw.code)
    r1 = await rerun_selects_per_statement(engine, selects)
    await replace_bodies(engine, tw.bodies, {"p1"})
    r2 = await rerun_selects_per_statement(engine, selects)
    assert r1 != r2


# ---------------------------------------------------------------- 성질

VIEWERS = ["owner", "p1", "p2", "stranger"]


def test_tree_rules_hold_for_any_viewer_at_any_time(
    aapi: AnswerApi, tw: TreeWorld, clock: FakeClock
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
    )
    @settings(
        max_examples=80,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(offset: int, kind: str) -> None:
        now = clock.set(start + offset * ONE_US)
        viewer = tw.person(kind)
        tree = aapi.tree_ok(viewer, tw.code)
        if kind == "stranger":
            assert tree["answers"] == []
            return
        mine = tw.mine(viewer)
        got = by_id(tree)
        assert set(got) == {tw.ids[n] for n in tw.in_season()}
        for name in tw.in_season():
            item = got[tw.ids[name]]
            visible = now >= tw.reveal or name in mine
            assert item["body"] == (tw.bodies[name] if visible else None), (name, now)
            assert item["is_mine"] is (name in mine)

    check()
