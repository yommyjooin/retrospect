"""계약: `docs/architecture/contracts/diary.md` `GET /me/diary`(#281).

- 묶음은 보는 계정의 답이 하나 이상 있는 시즌이다. 나만 보는 답 하나만, 혼자 시즌, 주인 없는 시즌,
  고정된 시즌, 지운 시즌도 같다. 주인이지만 내 답이 없는 시즌은 묶음이 아니다.
- `DiarySeason`·`DiaryAnswer`의 키는 정확히 계약의 것이다. `body`는 저장된 그대로다.
- 순서: 지운 시즌이 아닌 묶음 먼저, 지운 시즌 묶음 맨 아래. 각 무리 안에서 `reveal_at` 내림차순,
  같으면 `id` 오름차순. 묶음 안의 답은 공개 전 질문 먼저
  `position` 순, 다음 공개 뒤 질문 `position` 순.
- `revealed`는 `clock() >= reveal_at`만 본다(고정된 시즌도). `is_solo`는 요청 때 `visibility`.

시즌·질문·답 행은 계약 밖(`Factory`, SQL)에서 넣는다(`support_diary.py` 머리말).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import AUTH_T0, Factory, FakeClock, instant, phone_leak_forms
from tests.acceptance.support_answers import (
    AFTER,
    BEFORE,
    ONE_US,
    AnswerApi,
    Person,
)
from tests.acceptance.support_diary import (
    Book,
    SeasonSpec,
    add_season,
    diary_all,
    diary_ok,
    expected_answer_ids,
    expected_season_ids,
    others,
    put_answer,
    set_owner_null,
    set_roster_fixed,
)
from tests.acceptance.support_visible import force_private, set_deleted_at, set_visibility

T0 = AUTH_T0
DAY = timedelta(days=1)
SEC = timedelta(seconds=1)
EMPTY: dict[str, Any] = {"seasons": [], "next_cursor": None}


def by_id(seasons: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {s["id"]: s for s in seasons}


@pytest.fixture
def me(aapi: AnswerApi) -> Person:
    return aapi.person(f"다이어리나{uuid.uuid4().hex[:6]}")


# ---------------------------------------------------------------- 빈 목록


def test_an_account_with_no_answers_gets_an_empty_diary(aapi: AnswerApi, me: Person) -> None:
    for limit in (None, 1, 50):
        assert diary_ok(aapi, me, limit=limit) == EMPTY


async def test_a_season_the_viewer_owns_without_its_own_answers_is_not_a_bundle(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [other] = await others(auth_db, 1, T0)
    for reveal in (T0 + DAY, T0 - DAY):  # 공개 전·공개 후 모두
        spec = await add_season(make, book, me.user_id, reveal_at=reveal, phases=[BEFORE, AFTER])
        await put_answer(auth_db, spec, 0, other, created_at=T0 - 3 * DAY)
    assert diary_ok(aapi, me) == EMPTY


async def test_seasons_where_only_other_accounts_answered_are_not_bundles(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    owner, other = await others(auth_db, 2, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 - DAY)
    await put_answer(auth_db, spec, 0, other, created_at=T0 - 2 * DAY)
    deleted = await add_season(make, book, owner, reveal_at=T0 - DAY, deleted_at=T0)
    await put_answer(auth_db, deleted, 0, other, created_at=T0 - 2 * DAY)
    assert diary_ok(aapi, me) == EMPTY


# ---------------------------------------------------------------- 어떤 시즌이 묶음이 되나


async def test_a_season_with_only_one_private_answer_of_the_viewer_is_a_bundle(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 + DAY, phases=[BEFORE, BEFORE])
    aid = await put_answer(auth_db, spec, 1, me, is_private=True, created_at=T0 - SEC)
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert bundle["id"] == spec.id
    assert [(a["id"], a["is_private"]) for a in bundle["answers"]] == [(aid, True)]


@pytest.mark.parametrize(
    "kind",
    ["link", "solo", "ownerless", "fixed", "deleted", "owned-by-viewer"],
)
async def test_every_kind_of_season_with_a_viewer_answer_is_a_bundle(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, kind: str
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    owner_id = me.user_id if kind == "owned-by-viewer" else owner
    spec = await add_season(
        make,
        book,
        owner_id,
        reveal_at=T0 + DAY,
        visibility="private" if kind == "solo" else "link",
        deleted_at=T0 if kind == "deleted" else None,
    )
    if kind == "ownerless":
        await set_owner_null(auth_db, spec.id)
    if kind == "fixed":
        await set_roster_fixed(auth_db, spec.id, T0)
    aid = await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    body = diary_ok(aapi, me)
    assert body["next_cursor"] is None
    [bundle] = body["seasons"]
    assert bundle["id"] == spec.id
    assert [a["id"] for a in bundle["answers"]] == [aid]
    assert bundle["is_solo"] is (kind == "solo")
    assert bundle["is_deleted"] is (kind == "deleted")
    # 고정된 시즌도 `revealed`는 공개 시각만 본다.
    assert bundle["revealed"] is False


async def test_a_bundle_holds_every_viewer_answer_of_the_season_and_no_other_answer(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    owner, b, c = await others(auth_db, 3, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 - DAY, phases=[BEFORE] * 3 + [AFTER])
    mine = [
        await put_answer(auth_db, spec, 0, me, created_at=T0 - 3 * DAY),
        await put_answer(auth_db, spec, 1, me, is_private=True, created_at=T0 - 3 * DAY),
        await put_answer(auth_db, spec, 3, me, created_at=T0 - SEC),
    ]
    for who in (owner, b, c):
        await put_answer(auth_db, spec, 0, who, created_at=T0 - 2 * DAY)
        await put_answer(auth_db, spec, 2, who, is_private=True, created_at=T0 - 2 * DAY)
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert sorted(a["id"] for a in bundle["answers"]) == sorted(mine)


# ---------------------------------------------------------------- 키와 값


async def test_bundle_and_answer_fields_equal_the_stored_rows(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    reveal = datetime(2031, 3, 12, 15, 0, 0, 123456, tzinfo=UTC)
    spec = await add_season(
        make, book, owner, reveal_at=reveal, phases=[BEFORE, AFTER], title="  올해의  다이어리 "
    )
    t1 = datetime(2031, 3, 10, 9, 8, 7, 654321, tzinfo=UTC)
    t2 = datetime(2031, 3, 13, 1, 2, 3, 1, tzinfo=UTC)
    a1 = await put_answer(auth_db, spec, 0, me, body="첫 답", is_private=True, created_at=t1)
    a2 = await put_answer(auth_db, spec, 1, me, body="공개 뒤 답", created_at=t2)
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert bundle["id"] == spec.id
    assert bundle["title"] == "  올해의  다이어리 "
    assert instant(bundle["reveal_at"]) == reveal
    assert bundle["revealed"] is True
    assert bundle["is_solo"] is False
    assert bundle["is_deleted"] is False
    q1, q2 = spec.questions
    assert bundle["answers"] == [
        {
            "id": a1,
            "question_id": q1[0],
            "question_text": q1[3],
            "answer_phase": BEFORE,
            "question_state": "visible",
            "body": "첫 답",
            "created_at": bundle["answers"][0]["created_at"],
            "is_private": True,
        },
        {
            "id": a2,
            "question_id": q2[0],
            "question_text": q2[3],
            "answer_phase": AFTER,
            "question_state": "visible",
            "body": "공개 뒤 답",
            "created_at": bundle["answers"][1]["created_at"],
            "is_private": False,
        },
    ]
    assert instant(bundle["answers"][0]["created_at"]) == t1
    assert instant(bundle["answers"][1]["created_at"]) == t2


@pytest.mark.parametrize(
    "body",
    [
        pytest.param("가", id="one-char"),
        pytest.param("가" * 2000, id="2000-chars"),
        pytest.param("첫 줄\n둘째 줄\r\n\t탭", id="newlines-and-tab"),
        pytest.param("  앞뒤 공백이 저장된 행  ", id="padded-row"),
        pytest.param("\U0001f384 ‍ ️ <b>&amp;</b> \"'\\", id="emoji-and-markup"),
    ],
)
async def test_the_body_is_returned_exactly_as_stored(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, body: str
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    for reveal in (T0 + DAY, T0 - DAY):
        spec = await add_season(make, book, owner, reveal_at=reveal)
        await put_answer(auth_db, spec, 0, me, body=body, is_private=True, created_at=T0 - 2 * DAY)
    got = diary_ok(aapi, me)["seasons"]
    assert len(got) == 2
    assert all(s["answers"][0]["body"] == body for s in got)


async def test_the_response_has_no_account_id_phone_canonical_invite_code_or_other_nickname(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    owner = aapi.person(f"주인닉{uuid.uuid4().hex[:6]}")
    other = aapi.person(f"딴닉{uuid.uuid4().hex[:6]}")
    season = aapi.new_season(owner, ["앞 하나", "앞 둘"])
    code = season["invite_code"]
    q1, q2 = (q["id"] for q in season["questions"])
    aapi.answer(me, code, q1, "내 답")
    aapi.answer(other, code, q1, "남의 답")
    aapi.answer(owner, code, q2, "주인 답")
    r = aapi.client.get("/me/diary", headers={"Authorization": f"Bearer {me.token}"})
    assert r.status_code == 200, r.text
    forbidden = [
        me.user_id,
        owner.user_id,
        other.user_id,
        # #544: 묶음은 보여주는 형 `invite_code`를 준다. 정규형은 여전히 없다.
        code.replace("-", ""),
        str(owner.nickname),
        str(other.nickname),
        "남의 답",
        "주인 답",
        *phone_leak_forms(me.phone),
        *phone_leak_forms(other.phone),
    ]
    for value in forbidden:
        assert value not in r.text, value
    assert "내 답" in r.text


# ---------------------------------------------------------------- 순서


async def test_bundles_are_ordered_live_seasons_first_then_deleted_each_by_reveal_at_desc_then_id(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    reveals = [T0 - 5 * DAY, T0 + 3 * DAY, T0 + DAY, T0 + 3 * DAY, T0 - 5 * DAY, T0 + 3 * DAY]
    specs: list[SeasonSpec] = []
    for r in reveals:
        specs.append(await add_season(make, book, owner, reveal_at=r))
    # 지운 시즌: 가장 늦은 공개일, 가장 이른 공개일, 같은 공개일 둘.
    for r in (T0 + 30 * DAY, T0 - 30 * DAY, T0 + 2 * DAY, T0 + 2 * DAY):
        specs.append(await add_season(make, book, owner, reveal_at=r, deleted_at=T0))
    # 만든 순서와 답한 순서는 정렬에 쓰이지 않는다: 거꾸로 답한다.
    for i, spec in enumerate(reversed(specs)):
        await put_answer(auth_db, spec, 0, me, created_at=T0 - DAY + i * SEC)
    expected = expected_season_ids(book, me.user_id)
    got = [s["id"] for s in diary_ok(aapi, me, limit=50)["seasons"]]
    assert got == expected
    flags = [s["is_deleted"] for s in diary_ok(aapi, me, limit=50)["seasons"]]
    assert flags == [False] * 6 + [True] * 4


async def test_bundles_with_the_same_reveal_at_are_in_id_string_order(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    for _ in range(6):
        spec = await add_season(make, book, owner, reveal_at=T0 + DAY)
        await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    got = [s["id"] for s in diary_ok(aapi, me)["seasons"]]
    assert got == sorted(book.seasons)


async def test_answers_are_before_reveal_questions_by_position_then_after_reveal_by_position(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    phases = [AFTER, BEFORE, AFTER, BEFORE, BEFORE, AFTER]
    spec = await add_season(make, book, owner, reveal_at=T0 - DAY, phases=phases)
    # 답한 순서(created_at)는 position과 거꾸로다. id도 position과 상관없다.
    for i, idx in enumerate([5, 4, 3, 2, 1, 0]):
        await put_answer(auth_db, spec, idx, me, created_at=T0 - 10 * DAY + i * SEC)
    [bundle] = diary_ok(aapi, me)["seasons"]
    got = [a["id"] for a in bundle["answers"]]
    assert got == expected_answer_ids(spec, me.user_id)
    positions = {q[0]: (q[2], q[1]) for q in spec.questions}
    assert [positions[a["question_id"]] for a in bundle["answers"]] == [
        (BEFORE, 2),
        (BEFORE, 4),
        (BEFORE, 5),
        (AFTER, 1),
        (AFTER, 3),
        (AFTER, 6),
    ]
    assert [a["answer_phase"] for a in bundle["answers"]] == [BEFORE] * 3 + [AFTER] * 3


async def test_answers_with_the_same_created_at_still_follow_position(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 + DAY, phases=[BEFORE] * 10)
    ids = [
        str(uuid.UUID(int=(10 - i) * 1000 + 7)) for i in range(10)
    ]  # id 문자열 순서가 position과 거꾸로
    for i in range(10):
        await put_answer(auth_db, spec, i, me, created_at=T0 - SEC, answer_id=ids[i])
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert [a["id"] for a in bundle["answers"]] == ids


# ---------------------------------------------------------------- revealed 경계


@pytest.mark.parametrize(
    ("delta", "revealed"),
    [
        pytest.param(-DAY, False, id="1-day-before"),
        pytest.param(-ONE_US, False, id="1us-before"),
        pytest.param(timedelta(0), True, id="at-reveal"),
        pytest.param(ONE_US, True, id="1us-after"),
        pytest.param(10 * DAY, True, id="10-days-after"),
    ],
)
@pytest.mark.parametrize("fixed", [False, True], ids=["not-fixed", "fixed"])
async def test_revealed_is_clock_at_or_after_reveal_at_even_for_a_fixed_season(
    aapi: AnswerApi,
    make: Factory,
    auth_db: Any,
    clock: FakeClock,
    me: Person,
    delta: timedelta,
    revealed: bool,
    fixed: bool,
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    reveal = T0 + 2 * DAY + timedelta(microseconds=500)
    spec = await add_season(make, book, owner, reveal_at=reveal)
    await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    if fixed:
        await set_roster_fixed(auth_db, spec.id, T0)
    clock.set(reveal + delta)
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert bundle["revealed"] is revealed


@pytest.mark.parametrize(
    "tz",
    [
        pytest.param(UTC, id="utc"),
        pytest.param(timezone(timedelta(hours=9)), id="kst"),
        pytest.param(timezone(timedelta(hours=-11)), id="minus-11"),
    ],
)
async def test_revealed_compares_instants_whatever_offset_the_clock_uses(
    aapi: AnswerApi, make: Factory, auth_db: Any, clock: FakeClock, me: Person, tz: timezone
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    reveal = T0 + DAY
    spec = await add_season(make, book, owner, reveal_at=reveal)
    await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    clock.set((reveal - ONE_US).astimezone(tz))
    assert diary_ok(aapi, me)["seasons"][0]["revealed"] is False
    clock.set(reveal.astimezone(tz))
    assert diary_ok(aapi, me)["seasons"][0]["revealed"] is True


# ---------------------------------------------------------------- 혼자 ↔ 링크


async def test_is_solo_follows_visibility_at_request_time_and_private_answers_stay_private(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    spec = await add_season(make, book, me.user_id, reveal_at=T0 + DAY, phases=[BEFORE, BEFORE])
    shared = await put_answer(auth_db, spec, 0, me, created_at=T0 - 2 * SEC)
    private = await put_answer(auth_db, spec, 1, me, is_private=True, created_at=T0 - SEC)
    want = {shared: False, private: True}

    def check(solo: bool) -> None:
        [bundle] = diary_ok(aapi, me)["seasons"]
        assert bundle["is_solo"] is solo
        assert {a["id"]: a["is_private"] for a in bundle["answers"]} == want

    check(False)
    await set_visibility(auth_db, spec.id, "private")
    check(True)  # Q0-169g: 링크 시즌에서 나만 보기로 둔 답은 그대로 나만 보는 답
    await set_visibility(auth_db, spec.id, "link")
    check(False)


async def test_a_public_visibility_season_is_not_solo(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 + DAY, visibility="public")
    await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    assert diary_ok(aapi, me)["seasons"][0]["is_solo"] is False


# ---------------------------------------------------------------- 지운 시즌


@pytest.mark.parametrize(
    "deleted_at",
    [
        pytest.param(T0 - 100 * DAY, id="long-ago"),
        pytest.param(T0, id="now"),
        pytest.param(T0 + 365 * DAY, id="in-the-future"),
    ],
)
async def test_a_deleted_season_keeps_the_viewers_answers_as_they_were(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, deleted_at: datetime
) -> None:
    book = Book()
    owner, other = await others(auth_db, 2, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 - DAY, phases=[BEFORE, BEFORE, AFTER])
    t1, t2, t3 = T0 - 5 * DAY, T0 - 4 * DAY + ONE_US, T0 - SEC
    a1 = await put_answer(auth_db, spec, 0, me, body="지운 시즌 첫 답", created_at=t1)
    a2 = await put_answer(auth_db, spec, 1, me, body="나만", is_private=True, created_at=t2)
    a3 = await put_answer(auth_db, spec, 2, me, body="공개 뒤", created_at=t3)
    for i in range(3):
        await put_answer(auth_db, spec, i, other, created_at=T0 - 3 * DAY)
    before = diary_ok(aapi, me)["seasons"]
    await set_deleted_at(auth_db, spec.id, deleted_at)
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert bundle["is_deleted"] is True
    # #544: 지운 시즌 묶음의 `invite_code`는 `null`이 된다(test_diary_invite_code.py가 본다).
    changed = ("is_deleted", "invite_code")
    assert {k: v for k, v in bundle.items() if k not in changed} == {
        k: v for k, v in before[0].items() if k not in changed
    }
    got = [
        (a["id"], a["body"], a["is_private"], instant(a["created_at"])) for a in bundle["answers"]
    ]
    assert got == [
        (a1, "지운 시즌 첫 답", False, t1),
        (a2, "나만", True, t2),
        (a3, "공개 뒤", False, t3),
    ]
    assert "deleted_at" not in bundle


async def test_a_season_deleted_by_its_owner_who_is_the_viewer_still_shows_the_viewers_answers(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [other] = await others(auth_db, 1, T0)
    spec = await add_season(make, book, me.user_id, reveal_at=T0 - DAY, deleted_at=T0)
    mine = await put_answer(auth_db, spec, 0, me, created_at=T0 - 2 * DAY)
    await put_answer(auth_db, spec, 0, other, created_at=T0 - 2 * DAY)
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert bundle["is_deleted"] is True
    assert [a["id"] for a in bundle["answers"]] == [mine]


# ---------------------------------------------------------------- Q0-169f (API로 만든 상태)


async def test_an_account_with_only_private_answers_still_gets_the_bundle_before_and_after_reveal(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock, me: Person
) -> None:
    # 12-15 #420: 나만 보는 답만 있는 계정(참여자 아님, 배포 전 데이터)도 그 시즌 묶음을 받는다.
    owner = aapi.person(f"주인{uuid.uuid4().hex[:6]}")
    other = aapi.person(f"참여{uuid.uuid4().hex[:6]}")
    reveal = clock() + 2 * DAY
    season = aapi.new_season(owner, ["앞 하나", "앞 둘"], reveal_at=reveal)
    code = season["invite_code"]
    q1, q2 = (q["id"] for q in season["questions"])
    a1 = aapi.answer(me, code, q1, "나만 하나")["id"]
    a2 = aapi.answer(me, code, q2, "나만 둘")["id"]
    aapi.answer(other, code, q1, "남긴 남의 답")
    aapi.set_private(me, a1, True)
    # a2는 마지막 보이는 답이라 API로는 409(12-15 #420): DB로 준비한다.
    r = aapi.patch_answer(me.token, a2, {"is_private": True})
    assert (r.status_code, r.json()) == (409, {"error": "last_visible_answer"}), r.text
    await force_private(auth_db, a2)
    for now in (reveal - ONE_US, reveal, reveal + 10 * DAY):
        clock.set(now)
        [bundle] = diary_ok(aapi, me)["seasons"]
        assert bundle["id"] == season["id"]
        assert bundle["revealed"] is (now >= reveal)
        assert [(a["id"], a["is_private"], a["body"]) for a in bundle["answers"]] == [
            (a1, True, "나만 하나"),
            (a2, True, "나만 둘"),
        ]


def test_an_answer_made_through_the_api_shows_up_with_the_values_the_api_returned(
    aapi: AnswerApi, clock: FakeClock, me: Person
) -> None:
    owner = aapi.person(f"주인{uuid.uuid4().hex[:6]}")
    season = aapi.new_season(owner, ["앞", {"text": "뒤 질문", "answer_phase": AFTER}])
    code = season["invite_code"]
    q_before, q_after = season["questions"]
    item = aapi.answer(me, code, q_before["id"], "  앞뒤 공백은 지워진다  ")
    clock.set(instant(season["reveal_at"]))
    after = aapi.answer(me, code, q_after["id"], "공개 뒤에 쓴 답")
    [bundle] = diary_ok(aapi, me)["seasons"]
    assert bundle["title"] == season["title"]
    assert instant(bundle["reveal_at"]) == instant(season["reveal_at"])
    assert [
        (a["id"], a["body"], a["question_text"], a["answer_phase"]) for a in bundle["answers"]
    ] == [
        (item["id"], "앞뒤 공백은 지워진다", "앞", BEFORE),
        (after["id"], "공개 뒤에 쓴 답", "뒤 질문", AFTER),
    ]
    assert instant(bundle["answers"][0]["created_at"]) == instant(item["created_at"])


# ------------------------------------------------- 다른 계정의 다이어리를 주는 길 없음


@pytest.mark.parametrize(
    "extra",
    [
        pytest.param("user_id={uid}", id="user_id"),
        pytest.param("user={uid}", id="user"),
        pytest.param("account_id={uid}", id="account_id"),
        pytest.param("viewer={uid}&as={uid}", id="viewer-as"),
    ],
)
async def test_query_names_other_than_limit_and_cursor_are_ignored(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, extra: str
) -> None:
    book = Book()
    other = aapi.person(f"딴{uuid.uuid4().hex[:6]}")
    [owner] = await others(auth_db, 1, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 + DAY)
    mine = await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    spec2 = await add_season(make, book, owner, reveal_at=T0 + DAY)
    await put_answer(auth_db, spec2, 0, other, created_at=T0 - SEC)
    from tests.acceptance.support_diary import diary

    r = diary(aapi, me.token, query=extra.format(uid=other.user_id))
    assert r.status_code == 200, r.text
    assert [[a["id"] for a in s["answers"]] for s in r.json()["seasons"]] == [[mine]]


async def test_a_new_account_on_the_same_phone_after_account_deletion_has_an_empty_diary(
    dapi: Any, make: Factory, auth_db: Any
) -> None:
    from tests.acceptance.support_answers import temp_nickname

    me = dapi.person(temp_nickname())
    owner = dapi.person(temp_nickname())
    season = dapi.new_season(owner, ["앞 하나"])
    dapi.answer(me, season["invite_code"], season["questions"][0]["id"], "지워질 답")
    assert len(diary_ok(dapi, me)["seasons"]) == 1
    dapi.delete_me(me)
    dapi.clock.advance(60 * SEC)
    token, user_id = dapi.login_user(me.phone)
    assert user_id != me.user_id
    fresh = Person(phone=me.phone, token=token, user_id=user_id)
    assert diary_ok(dapi, fresh) == EMPTY


# ---------------------------------------------------------------- 여러 계정 대조


async def test_two_accounts_answering_the_same_seasons_each_see_only_their_own(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    you = aapi.person(f"너{uuid.uuid4().hex[:6]}")
    [owner] = await others(auth_db, 1, T0)
    for i in range(4):
        spec = await add_season(
            make, book, owner, reveal_at=T0 + (i - 2) * DAY, phases=[BEFORE] * 2
        )
        if i != 3:
            await put_answer(auth_db, spec, 0, me, created_at=T0 - 3 * DAY)
        if i != 0:
            await put_answer(auth_db, spec, 1 if i % 2 else 0, you, created_at=T0 - 3 * DAY)
    for p in (me, you):
        got = diary_all(aapi, p, limit=1)
        assert [s["id"] for s in got] == expected_season_ids(book, p.user_id)
        for s in got:
            assert [a["id"] for a in s["answers"]] == expected_answer_ids(
                book.seasons[s["id"]], p.user_id
            )
