"""계약: `docs/architecture/contracts/answers.md` "`PUT /me/nickname`" 검사 순서,
"`GET /me/profile`" `nickname_changeable_at`,
"데이터" `nickname_changed_at`·`nickname_holds`(#76 2b, 0f09585).

검사 순서(앞에서 걸리면 뒤는 보지 않는다):
1. `400 invalid_body` 2. `400 invalid_nickname`(막는 이름 포함)
3. 비교 키가 지금 키와 같으면 `200`. 저장 모양만 바꾼다. 센 바꾸기가 아니고 아무것도
   잡아 두지 않는다.
4. 비교 키가 보는 계정 자신이 잡아 둔 이름이면 되돌리기: 30일 제한과 상관없이 받는다. 센 바꾸기가
   아니다. 그 잡아 둔 행은 없어진다.
5. 그 밖은 센 바꾸기: `nickname_changed_at`이 있고 `clock() < nickname_changed_at + 30일`이면
   `409 nickname_change_too_soon`.
6. 다른 계정의 `nickname_key`이거나 다른 계정이 잡아 둔 이름이면 `409 nickname_taken`.
성공(3·4·5)은 `nickname`·`nickname_key`·모든 답의 `author_nickname`을 바꾼다. 4·5는 떠나는 이름의
비교 키를 보는 계정의 잡아 둔 이름으로 두고 `release_at = clock() + 30일`(이미 보는 계정이 잡아 둔
키면 `release_at`만 새로), 5는 `nickname_changed_at = clock()`.
실패한 요청은 아무것도 바꾸지 않는다.
잡아 둔 이름은 `clock() < release_at`인 행만이다. "30일"은 정확히 30 x 86400초다.

세션은 발급 + 30일에 만료되므로(auth 계약) 30일을 넘기는 테스트는 경계보다 조금 앞에서 다시
로그인한다(`Timeline.at`).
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
from tests.acceptance.support_icons import fresh_icon, writable_icon_columns
from tests.acceptance.support_nickname import (
    DAYS_30,
    active_holds,
    changed_at,
    hold_rows,
    profile_now,
    put_ok,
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
    """계정 행(닉네임·키·센 바꾸기 시각), 잡아 둔 행 전부, 답의 `author_nickname` 전부."""
    async with engine.connect() as conn:
        user = (
            await conn.execute(
                text(
                    "SELECT nickname, nickname_key, nickname_changed_at FROM users WHERE id = :id"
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


def changeable(api: AnswerApi, p: Person) -> datetime | None:
    value = profile_now(api, p)["nickname_changeable_at"]
    if value is None:
        return None
    from tests.acceptance.support import instant

    return instant(value)


def with_answer(api: AnswerApi, p: Person) -> str:
    season = api.new_season(p, reveal_at=api.clock() + timedelta(days=300))
    code: str = season["invite_code"]
    api.answer(p, code, season["questions"][0]["id"], "답")
    return code


def authors(api: AnswerApi, p: Person, code: str) -> list[str]:
    return [a["author_nickname"] for a in api.answers_all(p, code)]


# ---------------------------------------------------------------- GET /me/profile


def test_changeable_at_is_null_for_an_account_without_a_nickname(aapi: AnswerApi) -> None:
    p = aapi.person()
    assert profile_now(aapi, p) == {
        "nickname": None,
        "icon": None,
        "nickname_changeable_at": None,
        "icon_changeable": False,
    }


# ---------------------------------------------------------------- 처음 짓기와 첫 센 바꾸기


async def test_a_first_profile_is_not_counted_so_a_counted_change_is_allowed_right_after(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    assert await changed_at(auth_db, a.user_id) is None
    assert await hold_rows(auth_db) == {}
    assert changeable(api, a) is None
    t1 = api.clock()
    code = with_answer(api, a)

    assert put_ok(api, a, "보리") == "보리"
    assert await changed_at(auth_db, a.user_id) == t1
    assert await hold_rows(auth_db) == {"지니": (a.user_id, t1 + DAYS_30)}
    assert changeable(api, a) == t1 + DAYS_30
    assert authors(api, a, code) == ["보리"]


@pytest.mark.parametrize(
    ("offset", "allowed"),
    [pytest.param(-ONE_US, False, id="30d-minus-1us"), pytest.param(timedelta(0), True, id="30d")],
)
async def test_a_second_counted_change_is_too_soon_until_exactly_30_days_after_the_first(
    tl: Timeline, auth_db: Any, offset: timedelta, allowed: bool
) -> None:
    api = tl.api
    a = tl.person("지니")
    t1 = api.clock()
    code = with_answer(api, a)
    put_ok(api, a, "보리")
    tl.at(t1 + DAYS_30 + offset, a)
    before = await snapshot(auth_db, a)
    r = api.put_nickname(a.token, {"nickname": "구름"})
    if not allowed:
        assert_error(r, 409, "nickname_change_too_soon")
        assert await snapshot(auth_db, a) == before
        assert changeable(api, a) == t1 + DAYS_30
        assert authors(api, a, code) == ["보리"]
        return
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": "구름"}
    now = api.clock()
    assert await changed_at(auth_db, a.user_id) == now
    assert (await hold_rows(auth_db, a.user_id))["보리"] == (a.user_id, now + DAYS_30)
    assert changeable(api, a) == now + DAYS_30
    assert authors(api, a, code) == ["구름"]


def test_changeable_at_is_null_once_the_30_days_are_over(tl: Timeline) -> None:
    api = tl.api
    a = tl.person("지니")
    t1 = api.clock()
    put_ok(api, a, "보리")
    tl.at(t1 + DAYS_30 - ONE_US, a)
    assert changeable(api, a) == t1 + DAYS_30
    tl.at(t1 + DAYS_30, a)
    assert changeable(api, a) is None
    tl.at(t1 + 90 * DAY, a)
    assert changeable(api, a) is None


# ---------------------------------------------------------------- 3. 같은 키


@pytest.mark.parametrize(
    ("first", "same_key"),
    [
        pytest.param("Gini", ["GINI", "g ini", "G I N I"], id="case-and-spaces"),
        pytest.param("지니", ["지 니", " 지  니 "], id="hangul-spaces"),
    ],
)
async def test_changing_to_the_same_key_is_200_any_time_not_counted_and_holds_nothing(
    tl: Timeline, auth_db: Any, first: str, same_key: list[str]
) -> None:
    api = tl.api
    a = tl.person(first)
    code = with_answer(api, a)
    for value in same_key:
        saved = put_ok(api, a, value)
        assert authors(api, a, code) == [saved]
        assert profile_now(api, a)["nickname"] == saved
    assert await changed_at(auth_db, a.user_id) is None
    assert await hold_rows(auth_db) == {}
    assert changeable(api, a) is None

    # 세지 않았으므로 센 바꾸기를 아직 할 수 있다.
    t1 = api.clock()
    put_ok(api, a, "보리")
    # 30일 안에도 같은 키(띄어쓰기만 다름)로는 바꿀 수 있고, 시각과 잡아 둔 이름은 그대로다.
    tl.at(t1 + DAY, a)
    holds_before = await hold_rows(auth_db)
    assert put_ok(api, a, "보 리") == "보 리"
    assert put_ok(api, a, "보리") == "보리"
    assert await changed_at(auth_db, a.user_id) == t1
    assert await hold_rows(auth_db) == holds_before
    assert changeable(api, a) == t1 + DAYS_30
    assert authors(api, a, code) == ["보리"]


# ---------------------------------------------------------------- 검사 순서


async def test_body_and_nickname_errors_come_before_too_soon(tl: Timeline, auth_db: Any) -> None:
    api = tl.api
    a = tl.person("지니")
    put_ok(api, a, "보리")
    before = await snapshot(auth_db, a)
    assert_error(api.put_nickname_raw(a.token, b"{"), 400, "invalid_body")
    assert_error(api.put_nickname(a.token, ["구름"]), 400, "invalid_body")
    for bad in ("나", "", "관리자", "가" * 21, "Gini​"):
        assert_error(api.put_nickname(a.token, {"nickname": bad}), 400, "invalid_nickname")
    assert_error(
        api.put_nickname_raw(a.token, json_bytes({"nickname": "a\ud800"})), 400, "invalid_nickname"
    )
    assert await snapshot(auth_db, a) == before


async def test_too_soon_comes_before_taken(tl: Timeline, auth_db: Any) -> None:
    api = tl.api
    b = tl.person("하늘")
    put_ok(api, b, "바다")  # B가 `하늘`을 잡아 둔다
    c = tl.person("구름")
    a = tl.person("지니")
    put_ok(api, a, "보리")
    before = await snapshot(auth_db, a)
    for value in ("바다", "구름", "하 늘"):  # 다른 계정의 지금 이름, 잡아 둔 이름
        assert_error(
            api.put_nickname(a.token, {"nickname": value}), 409, "nickname_change_too_soon"
        )
    assert_error(api.put_nickname(a.token, {"nickname": "새이름"}), 409, "nickname_change_too_soon")
    assert await snapshot(auth_db, a) == before
    assert c.nickname == "구름"


async def test_another_accounts_current_name_is_taken_for_a_counted_change(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    tl.person("하늘")
    a = tl.person("지니")
    before = await snapshot(auth_db, a)
    for value in ("하늘", "하 늘"):
        assert_error(api.put_nickname(a.token, {"nickname": value}), 409, "nickname_taken")
    assert await snapshot(auth_db, a) == before
    # 실패는 세지 않았다: 센 바꾸기를 아직 할 수 있다.
    put_ok(api, a, "바다")


# ---------------------------------------------------------------- 6. 다른 계정이 잡아 둔 이름


@pytest.mark.parametrize("endpoint", ["put", "profile"])
@pytest.mark.parametrize(
    ("offset", "free"),
    [pytest.param(-ONE_US, False, id="release-minus-1us"), pytest.param(timedelta(0), True,
                                                                         id="release")],
)  # fmt: skip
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
    # A는 그 이름으로 되돌릴 수 없다(풀렸으면 B의 것, 아니면 A의 되돌리기는 다른 테스트).
    if free:
        r = api.put_nickname(a.token, {"nickname": "지니"})
        assert_error(r, 409, "nickname_taken")


# ---------------------------------------------------------------- 4. 되돌리기 (계약 "예")


async def test_the_contract_example_jini_bori_jini_then_gureum_waits_for_the_first_change(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    b = tl.person("임시비")
    code = with_answer(api, a)
    t1 = api.clock()
    put_ok(api, a, "보리")  # 센 바꾸기, `지니` 잡아 둠

    tl.at(t1 + DAY, a, b)
    assert put_ok(api, a, "지니") == "지니"  # 되돌리기
    assert authors(api, a, code) == ["지니"]
    assert await changed_at(auth_db, a.user_id) == t1  # 세지 않는다
    assert await hold_rows(auth_db, a.user_id) == {"보리": (a.user_id, t1 + DAY + DAYS_30)}
    assert changeable(api, a) == t1 + DAYS_30
    # `보리`는 잡아 둔 이름, `지니`는 다시 A의 지금 이름: 둘 다 다른 계정은 쓸 수 없다.
    for value in ("보리", "지니"):
        assert_error(api.put_nickname(b.token, {"nickname": value}), 409, "nickname_taken")

    for when in (t1 + DAY, t1 + DAYS_30 - ONE_US):
        tl.at(when, a)
        r = api.put_nickname(a.token, {"nickname": "구름"})
        assert_error(r, 409, "nickname_change_too_soon")
    tl.at(t1 + DAYS_30, a)
    assert put_ok(api, a, "구름") == "구름"
    assert await changed_at(auth_db, a.user_id) == t1 + DAYS_30
    holds = await hold_rows(auth_db, a.user_id)
    assert holds == {
        "보리": (a.user_id, t1 + DAY + DAYS_30),
        "지니": (a.user_id, t1 + DAYS_30 + DAYS_30),
    }
    assert authors(api, a, code) == ["구름"]


async def test_reverting_back_and_forth_moves_the_hold_and_never_counts(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    t1 = api.clock()
    put_ok(api, a, "보리")
    tl.at(t1 + DAY, a)
    put_ok(api, a, "지 니")  # 되돌리기는 키로 맞춘다. 저장은 쓴 모양.
    tl.at(t1 + 2 * DAY, a)
    assert put_ok(api, a, "보리") == "보리"
    assert await changed_at(auth_db, a.user_id) == t1
    assert await hold_rows(auth_db, a.user_id) == {"지니": (a.user_id, t1 + 2 * DAY + DAYS_30)}
    assert profile_now(api, a)["nickname"] == "보리"


@pytest.mark.parametrize(
    ("offset", "is_revert"),
    [pytest.param(-ONE_US, True, id="release-minus-1us"), pytest.param(timedelta(0), False,
                                                                        id="release")],
)  # fmt: skip
async def test_ones_own_hold_is_a_revert_only_before_its_release_at(
    tl: Timeline, auth_db: Any, offset: timedelta, is_revert: bool
) -> None:
    api = tl.api
    a = tl.person("지니")
    t1 = api.clock()
    put_ok(api, a, "보리")  # changed t1, 지니 ~ t1+30d
    tl.at(t1 + 20 * DAY, a)
    put_ok(api, a, "지니")  # 되돌리기, 보리 ~ t1+50d
    tl.at(t1 + DAYS_30, a)
    put_ok(api, a, "구름")  # 센 바꾸기, changed t1+30d, 지니 ~ t1+60d
    release = t1 + 20 * DAY + DAYS_30
    assert (await hold_rows(auth_db, a.user_id))["보리"] == (a.user_id, release)

    tl.at(release + offset, a)
    before = await snapshot(auth_db, a)
    r = api.put_nickname(a.token, {"nickname": "보리"})
    if is_revert:
        assert r.status_code == 200, r.text
        assert await changed_at(auth_db, a.user_id) == t1 + DAYS_30
        holds = await active_holds(auth_db, api.clock(), a.user_id)
        assert "보리" not in holds
        assert holds["구름"] == (a.user_id, api.clock() + DAYS_30)
    else:
        # 풀린 뒤에는 되돌리기가 아니라 센 바꾸기다: t1+30d + 30일 전이라 너무 이르다.
        assert_error(r, 409, "nickname_change_too_soon")
        assert await snapshot(auth_db, a) == before


# ---------------------------------------------------------------- 풀린 행이 남아 있어도


async def test_leaving_a_name_whose_old_released_hold_belonged_to_another_account_holds_it_anew(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    b = tl.person("별")
    a = tl.person("임시에이")
    c = tl.person("임시씨")
    t1 = api.clock()
    put_ok(api, b, "달")  # B가 `별`을 t1+30d까지
    tl.at(t1 + DAYS_30, a, b, c)
    put_ok(api, a, "별")  # 풀렸다: A가 짓는다(A의 첫 센 바꾸기)
    tl.at(t1 + 2 * DAYS_30, a, b, c)
    put_ok(api, a, "해")  # A가 `별`을 떠난다: 이제 A가 잡아 둔다
    now = api.clock()
    assert (await active_holds(auth_db, now))["별"] == (a.user_id, now + DAYS_30)
    # B의 옛 행이 남아 B의 되돌리기가 되면 안 된다. C에게도 잡아 둔 이름이다.
    assert_error(api.put_nickname(b.token, {"nickname": "별"}), 409, "nickname_taken")
    assert_error(api.put_nickname(c.token, {"nickname": "별"}), 409, "nickname_taken")
    # A에게는 되돌리기다(센 바꾸기였다면 방금 바꿔서 너무 이르다).
    assert put_ok(api, a, "별") == "별"


async def test_leaving_again_a_name_whose_own_hold_was_released_renews_the_hold(
    tl: Timeline, auth_db: Any
) -> None:
    api = tl.api
    a = tl.person("지니")
    b = tl.person("임시비")
    t1 = api.clock()
    put_ok(api, a, "보리")  # 지니 ~ t1+30d
    tl.at(t1 + DAYS_30, a, b)
    put_ok(api, a, "지니")  # 풀린 뒤라 센 바꾸기(허용), 보리 ~ t1+60d
    assert await changed_at(auth_db, a.user_id) == t1 + DAYS_30
    tl.at(t1 + 2 * DAYS_30, a, b)
    put_ok(api, a, "구름")  # 지니를 다시 떠난다
    now = api.clock()
    assert (await active_holds(auth_db, now, a.user_id))["지니"] == (a.user_id, now + DAYS_30)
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


# ---------------------------------------------------------------- DB CHECK (53cb0e9)


async def test_changed_at_cannot_be_set_on_an_account_without_a_nickname(
    tl: Timeline, auth_db: Any
) -> None:
    from sqlalchemy.exc import IntegrityError

    p = tl.person()
    with pytest.raises(IntegrityError):
        async with auth_db.begin() as conn:
            await conn.execute(
                text("UPDATE users SET nickname_changed_at = :t WHERE id = :id"),
                {"t": tl.clock(), "id": uuid.UUID(p.user_id)},
            )
    assert await changed_at(auth_db, p.user_id) is None


async def test_a_nickname_cannot_be_cleared_while_changed_at_stays(
    tl: Timeline, auth_db: Any
) -> None:
    from sqlalchemy.exc import IntegrityError

    api = tl.api
    p = tl.person("지니")
    put_ok(api, p, "보리")
    cols = ", ".join(f"{c} = NULL" for c in ("nickname", "nickname_key", *writable_icon_columns()))
    with pytest.raises(IntegrityError):
        async with auth_db.begin() as conn:
            await conn.execute(
                text(f"UPDATE users SET {cols} WHERE id = :id"),  # noqa: S608
                {"id": uuid.UUID(p.user_id)},
            )
    # 대조: `nickname_changed_at`도 함께 비우면 된다(실패 원인이 이 CHECK였다).
    async with auth_db.begin() as conn:
        await conn.execute(
            text(f"UPDATE users SET {cols}, nickname_changed_at = NULL WHERE id = :id"),  # noqa: S608
            {"id": uuid.UUID(p.user_id)},
        )
    assert profile_now(api, p)["nickname"] is None
