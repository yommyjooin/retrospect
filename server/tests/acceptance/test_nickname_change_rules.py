"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/nickname`" 검사 순서와 성공 효과,
"`GET /me/profile`" `nickname_changeable`, "데이터" `nickname_change_tickets`·`nickname_holds`
(#487, 12-17 대표 결정. 전의 #76 2b 순서 — 모양만 바꾸기는 세지 않음, 되돌리기, 30일 제한 —
를 덮는다).

검사 순서(앞에서 걸리면 뒤는 보지 않는다. 걸린 요청은 아무것도 바꾸지 않는다):
0. 닉네임이 `NULL`이면 본문 검사보다 먼저 `409 profile_required`(`test_nickname.py`).
1. `400 invalid_body` 2. `400 invalid_nickname`(막는 이름 포함)
3. 정리한 값이 지금 `nickname`과 글자까지 같으면 `200`. 바뀌는 것이 없다(변경권 그대로). 변경권
   검사보다 먼저다.
4. `nickname_change_tickets`가 0이면 `409 nickname_change_unavailable`.
5. 다른 계정의 `nickname_key`이거나 다른 계정이 잡아 둔 이름이면 `409 nickname_taken`.
   자신이 잡아 둔 이름은 걸리지 않는다.
성공(3 말고): 닉네임·키·모든 답의 `author_nickname`을 바꾸고, 변경권을 1 줄인다
(대소문자·띄어쓰기만 바꿔도 1장). 비교 키가 바뀌면 떠나는 키를 `release_at = clock() + 30일`로
잡아 둔다(이미 자신이 잡아 둔 키면 `release_at`만 새로). 비교 키가 같으면 잡아 두지 않는다.
새 키가 자신이 잡아 둔 이름이었으면 그 행을 지운다(되돌리기가 아니라 보통 바꾸기다).
응답(3·성공): `{"nickname": str, "nickname_changeable": bool}`.

변경권 2장 이상은 API로 만들 수 없어 DB에 직접 넣는다(`set_nickname_tickets`). 세션은 발급 + 30일에
만료되므로 30일을 넘기는 테스트는 경계보다 조금 앞에서 다시 로그인한다(`Timeline.at`).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Person,
    assert_error,
    json_bytes,
    temp_nickname,
)
from tests.acceptance.support_icon_change import named_icons, put_icon
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import (
    DAYS_30,
    active_holds,
    hold_rows,
    nickname_tickets,
    profile_now,
    put_ok,
    set_nickname_tickets,
)

DAY = timedelta(days=1)


class Timeline:
    """시계를 옮기고, 세션이 곧 만료될 계정은 경계보다 2분 앞에서 다시 로그인한다."""

    def __init__(self, api: AnswerApi, clock: FakeClock) -> None:
        self.api = api
        self.clock = clock
        self.issued: dict[str, datetime] = {}

    def person(self, nickname: str | None = None) -> Person:
        p = self.api.person(nickname)
        self.issued[p.user_id] = self.clock()
        return p

    def at(self, when: datetime, *people: Person) -> datetime:
        for p in people:
            if when - self.issued[p.user_id] >= timedelta(days=29):
                self.clock.set(when - timedelta(minutes=2))
                self.api.relogin(p)
                self.issued[p.user_id] = self.clock()
        return self.clock.set(when)


@pytest.fixture
def tl(aapi: AnswerApi, clock: FakeClock) -> Timeline:
    return Timeline(aapi, clock)


async def snapshot(engine: Any, p: Person) -> tuple[Any, ...]:
    """계정 행(닉네임·키·변경권), 잡아 둔 행 전부, 답의 `author_nickname` 전부."""
    async with engine.connect() as conn:
        user = (
            await conn.execute(
                text(
                    "SELECT nickname, nickname_key, nickname_change_tickets FROM users "
                    "WHERE id = :id"
                ),
                {"id": uuid.UUID(p.user_id)},
            )
        ).one()
        authors = sorted(
            (
                await conn.execute(
                    text("SELECT author_nickname FROM answers WHERE user_id = :id"),
                    {"id": uuid.UUID(p.user_id)},
                )
            ).scalars()
        )
    return tuple(user), await hold_rows(engine), authors


def with_answer(api: AnswerApi, p: Person) -> str:
    season = api.new_season(p, reveal_at=api.clock() + timedelta(days=300))
    code: str = season["invite_code"]
    api.answer(p, code, season["questions"][0]["id"], "답")
    return code


def authors(api: AnswerApi, p: Person, code: str) -> list[str]:
    return [a["author_nickname"] for a in api.answers_all(p, code)]


def put_body(api: AnswerApi, p: Person, nickname: str) -> tuple[int, Any]:
    r = api.put_nickname(p.token, {"nickname": nickname})
    return r.status_code, r.json()


# ---------------------------------------------------------- GET /me/profile nickname_changeable


def test_nickname_changeable_is_false_for_an_account_without_a_nickname(aapi: AnswerApi) -> None:
    p = aapi.person()
    assert profile_now(aapi, p) == {
        "nickname": None,
        "icon": None,
        "nickname_changeable": False,
        "icon_changeable": False,
    }


async def test_a_new_account_has_one_nickname_ticket_and_a_first_profile_does_not_spend_it(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person()
    assert await nickname_tickets(auth_db, p.user_id) == 1  # 닉네임 짓기 전에도 1장
    r = aapi.post_profile(p.token, {"nickname": "처음", "icon": fresh_icon()})
    assert r.status_code == 201, r.text
    assert await nickname_tickets(auth_db, p.user_id) == 1
    assert profile_now(aapi, p)["nickname_changeable"] is True
    # 처음 짓기 바로 뒤에도 바꾸기를 한 번 할 수 있다.
    put_ok(aapi, p, "두번째", changeable_after=False)


@pytest.mark.parametrize(
    ("n", "expected"),
    [
        pytest.param(0, False, id="zero"),
        pytest.param(1, True, id="one"),
        pytest.param(3, True, id="three"),
    ],
)
async def test_nickname_changeable_is_true_exactly_when_a_named_account_has_a_ticket(
    aapi: AnswerApi, auth_db: Any, n: int, expected: bool
) -> None:
    p = aapi.person("지니")
    blank = aapi.person()
    await set_nickname_tickets(auth_db, p.user_id, n)
    await set_nickname_tickets(auth_db, blank.user_id, n)
    body = profile_now(aapi, p)
    assert body["nickname_changeable"] is expected
    assert body["icon_changeable"] is True  # 얼굴 변경권은 따로 센다
    assert not [v for v in body.values() if type(v) is int], body  # 장수는 나오지 않는다
    assert profile_now(aapi, blank)["nickname_changeable"] is False


async def test_nickname_and_icon_tickets_are_counted_separately(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("지니")
    put_ok(aapi, p, "보리", changeable_after=False)
    body = profile_now(aapi, p)
    assert (body["nickname_changeable"], body["icon_changeable"]) == (False, True)
    r = put_icon(aapi, p.token, {"icon": named_icons(1)[0]})
    assert r.status_code == 200, r.text
    assert r.json()["icon_changeable"] is False
    body = profile_now(aapi, p)
    assert (body["nickname_changeable"], body["icon_changeable"]) == (False, False)
    assert await nickname_tickets(auth_db, p.user_id) == 0


async def test_suggestion_requests_do_not_spend_a_nickname_ticket(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("지니")
    for _ in range(3):
        assert aapi.nickname_suggestions(p.token, {"nickname": "별빛Qz"}).status_code == 200
    assert await nickname_tickets(auth_db, p.user_id) == 1


# ---------------------------------------------------------------- 성공의 효과


async def test_a_change_spends_one_ticket_holds_the_old_key_30_days_and_renames_every_answer(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    code = with_answer(api, a)
    t = api.clock()
    assert put_body(api, a, "보리") == (200, {"nickname": "보리", "nickname_changeable": False})
    assert await snapshot(auth_db, a) == (
        ("보리", "보리", 0),
        {"지니": (a.user_id, t + DAYS_30)},
        ["보리"],
    )
    assert authors(api, a, code) == ["보리"]
    assert profile_now(api, a)["nickname"] == "보리"
    assert profile_now(api, a)["nickname_changeable"] is False


@pytest.mark.parametrize(
    ("first", "second", "key"),
    [
        pytest.param("gini", "Gini", "gini", id="case-only"),
        pytest.param("지니", "지 니", "지니", id="spacing-only"),
        pytest.param("GINI", "gini", "gini", id="lower-case"),
    ],
)
async def test_changing_only_case_or_spacing_spends_a_ticket_and_holds_nothing(
    tl: Timeline, auth_db: Any, first: str, second: str, key: str
) -> None:
    api = tl.api
    a = tl.person(first)
    code = with_answer(api, a)
    assert put_body(api, a, second) == (200, {"nickname": second, "nickname_changeable": False})
    assert await snapshot(auth_db, a) == ((second, key, 0), {}, [second])
    assert authors(api, a, code) == [second]
    # 변경권이 0장이다: 다시 처음 모양으로 바꾸는 것도 거절된다.
    assert_error(api.put_nickname(a.token, {"nickname": first}), 409, "nickname_change_unavailable")


async def test_with_two_tickets_two_changes_hold_both_old_keys(tl: Timeline, auth_db: Any) -> None:
    api = tl.api
    a = tl.person("지니")
    await set_nickname_tickets(auth_db, a.user_id, 2)
    t1 = api.clock()
    put_ok(api, a, "보리", changeable_after=True)
    t2 = tl.at(t1 + DAY, a)
    put_ok(api, a, "구름", changeable_after=False)
    assert await hold_rows(auth_db) == {
        "지니": (a.user_id, t1 + DAYS_30),
        "보리": (a.user_id, t2 + DAYS_30),
    }
    assert await nickname_tickets(auth_db, a.user_id) == 0


# ---------------------------------------------------------------- 3. 같은 글자


@pytest.mark.parametrize(
    "sent",
    [
        pytest.param("지 니", id="exact"),
        pytest.param("  지 니  ", id="outer-spaces-cleaned"),
        pytest.param("지　　니", id="ideographic-spaces-cleaned"),
    ],
)
@pytest.mark.parametrize("zero", [False, True], ids=["one-ticket", "zero-tickets"])
async def test_sending_the_same_cleaned_text_again_is_200_and_spends_nothing(
    tl: Timeline, auth_db: Any, sent: str, zero: bool
) -> None:
    api = tl.api
    a = tl.person("지 니")
    if zero:
        await set_nickname_tickets(auth_db, a.user_id, 0)
    code = with_answer(api, a)
    before = await snapshot(auth_db, a)
    assert put_body(api, a, sent) == (200, {"nickname": "지 니", "nickname_changeable": not zero})
    assert await snapshot(auth_db, a) == before
    assert authors(api, a, code) == ["지 니"]


async def test_a_retry_after_a_change_is_200_with_zero_tickets_and_does_not_renew_the_hold(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    put_ok(api, a, "보리", changeable_after=False)
    before = await snapshot(auth_db, a)
    tl.at(api.clock() + 3 * DAY, a)
    for _ in range(2):
        assert put_body(api, a, "보리") == (200, {"nickname": "보리", "nickname_changeable": False})
    assert await snapshot(auth_db, a) == before


# ---------------------------------------------------------------- 4. 변경권 0장


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("구름", id="new-name"),
        pytest.param("GINI", id="same-key-other-case"),
        pytest.param("gi ni", id="same-key-other-spacing"),
    ],
)
async def test_with_zero_tickets_any_other_text_is_409_nickname_change_unavailable(
    tl: Timeline, auth_db: Any, value: str
) -> None:
    api = tl.api
    a = tl.person("gini")
    await set_nickname_tickets(auth_db, a.user_id, 0)
    code = with_answer(api, a)
    before = await snapshot(auth_db, a)
    assert_error(api.put_nickname(a.token, {"nickname": value}), 409, "nickname_change_unavailable")
    assert await snapshot(auth_db, a) == before
    assert authors(api, a, code) == ["gini"]


async def test_body_and_nickname_errors_come_before_the_ticket_check(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    await set_nickname_tickets(auth_db, a.user_id, 0)
    before = await snapshot(auth_db, a)
    assert_error(api.put_nickname_raw(a.token, b"{"), 400, "invalid_body")
    assert_error(api.put_nickname_raw(a.token, b"[]"), 400, "invalid_body")
    assert_error(api.put_nickname(a.token, {"nickname": ""}), 400, "invalid_nickname")
    assert_error(api.put_nickname(a.token, {"nickname": "x" * 21}), 400, "invalid_nickname")
    raw = json_bytes({"nickname": "지\ud800니"})
    assert_error(api.put_nickname_raw(a.token, raw), 400, "invalid_nickname")
    assert_error(
        api.put_nickname(a.token, {"nickname": "나"}), 400, "invalid_nickname"
    )  # 막는 이름
    assert await snapshot(auth_db, a) == before


@pytest.mark.parametrize("holder_kind", ["current", "held"])
async def test_nickname_change_unavailable_comes_before_taken(
    tl: Timeline, auth_db: Any, holder_kind: str
) -> None:
    api = tl.api
    a = tl.person("지니")
    b = tl.person("별")
    if holder_kind == "held":
        put_ok(api, b, "달")  # B가 `별`을 잡아 둔다
    await set_nickname_tickets(auth_db, a.user_id, 0)
    before = await snapshot(auth_db, a)
    assert_error(api.put_nickname(a.token, {"nickname": "별"}), 409, "nickname_change_unavailable")
    assert await snapshot(auth_db, a) == before


async def test_failed_requests_spend_no_ticket(tl: Timeline, auth_db: Any) -> None:
    api = tl.api
    a = tl.person("지니")
    tl.person("별")
    assert_error(api.put_nickname_raw(a.token, b"{"), 400, "invalid_body")
    assert_error(api.put_nickname(a.token, {"nickname": ""}), 400, "invalid_nickname")
    assert_error(api.put_nickname(a.token, {"nickname": "별"}), 409, "nickname_taken")
    assert await nickname_tickets(auth_db, a.user_id) == 1
    put_ok(api, a, "보리", changeable_after=False)


# ---------------------------------------------------------------- 5. 다른 계정의 이름


async def test_another_accounts_current_name_is_taken_and_changes_nothing(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    tl.person("별 빛")
    code = with_answer(api, a)
    before = await snapshot(auth_db, a)
    for value in ("별 빛", "별빛", "별  빛 "):
        assert_error(api.put_nickname(a.token, {"nickname": value}), 409, "nickname_taken")
    assert await snapshot(auth_db, a) == before
    assert authors(api, a, code) == ["지니"]


@pytest.mark.parametrize("endpoint", ["put", "profile"])
@pytest.mark.parametrize(
    ("offset", "free"),
    [
        pytest.param(-ONE_US, False, id="release-minus-1us"),
        pytest.param(timedelta(0), True, id="release"),
    ],
)
async def test_another_accounts_held_name_is_taken_until_exactly_release_at(
    tl: Timeline, auth_db: Any, endpoint: str, offset: timedelta, free: bool
) -> None:
    api = tl.api
    a = tl.person("지니")
    b = tl.person("임시비" if endpoint == "put" else None)
    t1 = api.clock()
    put_ok(api, a, "보리")  # `지니`를 t1 + 30일까지 잡아 둔다
    tl.at(t1 + DAYS_30 + offset, a, b)
    for value in ("지니", "지 니"):
        if endpoint == "put":
            r = api.put_nickname(b.token, {"nickname": value})
        else:
            r = api.post_profile(b.token, {"nickname": value, "icon": fresh_icon()})
        if not free:
            assert_error(r, 409, "nickname_taken")
            continue
        assert r.status_code == (200 if endpoint == "put" else 201), r.text
        assert r.json()["nickname"] == value
        break
    if not free and endpoint == "put":
        assert await nickname_tickets(auth_db, b.user_id) == 1


async def test_the_contract_example_jini_bori_bori_jini_then_b_on_jini(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    b = tl.person()
    code = with_answer(api, a)
    t = api.clock()
    assert put_body(api, a, "보리") == (200, {"nickname": "보리", "nickname_changeable": False})
    assert await hold_rows(auth_db) == {"지니": (a.user_id, t + DAYS_30)}
    assert put_body(api, a, "보리") == (200, {"nickname": "보리", "nickname_changeable": False})
    # 되돌리기는 없다.
    assert_error(
        api.put_nickname(a.token, {"nickname": "지니"}), 409, "nickname_change_unavailable"
    )
    r = api.post_profile(b.token, {"nickname": "지니", "icon": fresh_icon()})
    assert_error(r, 409, "nickname_taken")
    assert await snapshot(auth_db, a) == (
        ("보리", "보리", 0),
        {"지니": (a.user_id, t + DAYS_30)},
        ["보리"],
    )
    assert authors(api, a, code) == ["보리"]


# ---------------------------------------------------------------- 자신이 잡아 둔 이름


async def test_changing_to_ones_own_held_name_spends_a_ticket_and_deletes_that_hold(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    await set_nickname_tickets(auth_db, a.user_id, 2)
    code = with_answer(api, a)
    put_ok(api, a, "보리", changeable_after=True)  # `지니` 잡아 둠
    t2 = tl.at(api.clock() + DAY, a)
    put_ok(api, a, "지 니", changeable_after=False)  # 자신이 잡아 둔 키: 보통 바꾸기, 1장을 쓴다
    assert await snapshot(auth_db, a) == (
        ("지 니", "지니", 0),
        {"보리": (a.user_id, t2 + DAYS_30)},
        ["지 니"],
    )
    assert authors(api, a, code) == ["지 니"]


async def test_with_one_ticket_left_ones_own_held_name_is_not_a_free_revert(
    tl: Timeline, auth_db: Any
) -> None:
    # 전의 되돌리기(변경권을 쓰지 않음)는 없어졌다: 1장을 쓴 뒤 자기가 잡아 둔 이름으로 못 돌아간다.
    api = tl.api
    a = tl.person("지니")
    put_ok(api, a, "보리", changeable_after=False)
    before = await snapshot(auth_db, a)
    assert_error(
        api.put_nickname(a.token, {"nickname": "지니"}), 409, "nickname_change_unavailable"
    )
    assert await snapshot(auth_db, a) == before


# ---------------------------------------------------------------- 풀린 행이 남아 있어도


async def test_leaving_a_name_whose_old_released_hold_belonged_to_another_account_holds_it_anew(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    b = tl.person("별")
    a = tl.person("임시에이")
    c = tl.person("임시씨")
    await set_nickname_tickets(auth_db, a.user_id, 2)
    t1 = api.clock()
    put_ok(api, b, "달")  # B가 `별`을 t1+30d까지
    tl.at(t1 + DAYS_30, a, b, c)
    put_ok(api, a, "별")  # 풀렸다: A가 가져간다
    tl.at(t1 + DAYS_30 + DAY, a, b, c)
    put_ok(api, a, "해")  # A가 `별`을 떠난다: 이제 A가 잡아 둔다
    now = api.clock()
    assert (await active_holds(auth_db, now))["별"] == (a.user_id, now + DAYS_30)
    await set_nickname_tickets(auth_db, b.user_id, 1)
    assert_error(api.put_nickname(b.token, {"nickname": "별"}), 409, "nickname_taken")
    assert_error(api.put_nickname(c.token, {"nickname": "별"}), 409, "nickname_taken")


async def test_leaving_again_a_name_whose_own_hold_was_released_renews_the_hold(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    b = tl.person("임시비")
    await set_nickname_tickets(auth_db, a.user_id, 3)
    t1 = api.clock()
    put_ok(api, a, "보리")  # 지니 ~ t1+30d
    t2 = tl.at(t1 + DAYS_30, a, b)
    put_ok(api, a, "지니")  # 풀린 뒤 지니로, 보리 ~ t2+30d
    t3 = tl.at(t2 + DAY, a, b)
    put_ok(api, a, "구름")  # 지니를 다시 떠난다
    holds = await active_holds(auth_db, t3, a.user_id)
    assert holds["지니"] == (a.user_id, t3 + DAYS_30)
    assert holds["보리"] == (a.user_id, t2 + DAYS_30)
    assert_error(api.put_nickname(b.token, {"nickname": "지니"}), 409, "nickname_taken")


# ---------------------------------------------------------------- 커밋된 잡아 둔 행 (53cb0e9)


@pytest.mark.parametrize("endpoint", ["put", "profile"])
async def test_a_committed_hold_row_of_another_account_written_directly_is_taken(
    tl: Timeline, auth_db: Any, endpoint: str
) -> None:
    api = tl.api
    holder = tl.person("주인Qz")
    [_, _] = await _hold_directly(auth_db, holder, ["바람결qz", "새벽qz"], api.clock() + DAY)
    p = tl.person(temp_nickname() if endpoint == "put" else None)
    before = await snapshot(auth_db, p)
    for value in ("바람결Qz", "바람 결 QZ", "새벽Qz"):
        if endpoint == "put":
            r = api.put_nickname(p.token, {"nickname": value})
        else:
            r = api.post_profile(p.token, {"nickname": value, "icon": fresh_icon()})
        assert_error(r, 409, "nickname_taken")
    assert await snapshot(auth_db, p) == before


async def _hold_directly(
    engine: Any, holder: Person, keys: list[str], release_at: datetime
) -> list[str]:
    async with engine.begin() as conn:
        for k in keys:
            await conn.execute(
                text(
                    "INSERT INTO nickname_holds (user_id, nickname_key, release_at) "
                    "VALUES (:u, :k, :r)"
                ),
                {"u": uuid.UUID(holder.user_id), "k": k, "r": release_at},
            )
    return keys


# ---------------------------------------------------------------- DB


async def test_nickname_change_tickets_cannot_be_negative_and_nickname_changed_at_is_gone(
    tl: Timeline, auth_db: Any
) -> None:
    from sqlalchemy.exc import DBAPIError

    p = tl.person("지니")
    with pytest.raises(DBAPIError):
        await set_nickname_tickets(auth_db, p.user_id, -1)
    assert await nickname_tickets(auth_db, p.user_id) == 1
    async with auth_db.connect() as conn:
        cols = set(
            (
                await conn.execute(
                    text(
                        "SELECT column_name::text FROM information_schema.columns "
                        "WHERE table_schema = 'public' AND table_name = 'users'"
                    )
                )
            ).scalars()
        )
    assert "nickname_change_tickets" in cols
    assert "nickname_changed_at" not in cols
