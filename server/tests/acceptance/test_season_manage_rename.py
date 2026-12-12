"""계약: `docs/architecture/contracts/seasons.md` "시즌 관리 (#280)" → "`PATCH /seasons/{season_id}`
(시즌 이름 고치기)", "시즌 관리 경계"의 이름 줄.

- 요청 `{"title": str}`. 검사 순서: ① 지난 시즌(`clock() >= reveal_at + 14일`) `409 season_past`
  ② `400 invalid_body` ③ `title` 키가 없거나 `POST /seasons`의 `title` 규칙(문자열, 앞뒤 공백 제거
  뒤
  1-40자, U+0000·짝 없는 서로게이트 없음)을 어기면 `400 invalid_title`.
- 공개 전·공개 후·닫힌 시즌 모두 받는다. 성공: `title`만 바뀐다(공백 제거 값). 같은 값이어도 `200`.
- 경계: 지난 시즌 시각 - 1µs에 `200`, 그 시각에 `409 season_past`.
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import FakeClock, dump_database
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_season_manage import (
    MW,
    US,
    Manage,
    assert_error,
    detail_of,
    detail_ok,
    make_mw,
    season_row,
)


@pytest.fixture
def m(aapi: AnswerApi) -> Manage:
    return Manage(aapi)


@pytest.fixture
def w(aapi: AnswerApi) -> MW:
    return make_mw(aapi)


def rename(m: Manage, w: MW, title: object) -> Any:
    return m.rename(w.owner.token, w.id, {"title": title})


def test_the_owner_renames_the_season_and_only_the_title_changes(
    m: Manage, aapi: AnswerApi, w: MW
) -> None:
    before = detail_of(aapi, w)
    got = detail_ok(rename(m, w, "새 시즌 이름"))
    assert got["title"] == "새 시즌 이름"
    assert {k: v for k, v in got.items() if k != "title"} == {
        k: v for k, v in before.items() if k != "title"
    }
    assert detail_of(aapi, w) == got
    assert aapi.invite(w.code).json()["season"]["title"] == "새 시즌 이름"


async def test_the_stored_title_is_stripped(m: Manage, w: MW, auth_db: Any) -> None:
    got = detail_ok(rename(m, w, "  \t 앞뒤 공백 \n "))
    assert got["title"] == "앞뒤 공백"
    assert (await season_row(auth_db, w.id))["title"] == "앞뒤 공백"


def test_the_same_title_again_is_200(m: Manage, w: MW) -> None:
    detail_ok(rename(m, w, "같은 이름"))
    assert detail_ok(rename(m, w, "같은 이름"))["title"] == "같은 이름"
    assert detail_ok(rename(m, w, w.season["title"]))["title"] == w.season["title"]


def test_forty_characters_are_accepted_and_forty_one_are_invalid_title(m: Manage, w: MW) -> None:
    assert detail_ok(rename(m, w, "가" * 40))["title"] == "가" * 40
    assert detail_ok(rename(m, w, "  " + "나" * 40 + "  "))["title"] == "나" * 40
    assert_error(rename(m, w, "다" * 41), 400, "invalid_title")


@pytest.mark.parametrize(
    "title",
    ["", "   ", "\t\n", None, 1, True, ["x"], {"t": "x"}, "a\u0000b"],
    ids=["empty", "spaces", "whitespace", "null", "int", "bool", "list", "object", "nul"],
)
async def test_a_title_breaking_the_create_rule_is_invalid_title_and_changes_nothing(
    m: Manage, w: MW, auth_db: Any, title: object
) -> None:
    before = await dump_database(auth_db)
    assert_error(rename(m, w, title), 400, "invalid_title")
    assert await dump_database(auth_db) == before


def test_a_missing_title_is_invalid_title(m: Manage, w: MW) -> None:
    assert_error(m.rename(w.owner.token, w.id, {}), 400, "invalid_title")
    assert_error(m.rename(w.owner.token, w.id, {"name": "x"}), 400, "invalid_title")


def test_a_lone_surrogate_in_the_title_is_invalid_title(m: Manage, w: MW) -> None:
    assert_error(m.rename_raw(w.owner.token, w.id, b'{"title": "a\\ud800b"}'), 400, "invalid_title")


def test_invalid_body_comes_before_invalid_title(m: Manage, w: MW) -> None:
    assert_error(m.rename_raw(w.owner.token, w.id, b"[]"), 400, "invalid_body")


# ---------------------------------------------------------------- 때


@pytest.mark.parametrize(
    "when", ["before-reveal-1us", "at-reveal", "after-reveal"], ids=["before", "at", "after"]
)
def test_renaming_works_before_and_after_reveal(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, when: str
) -> None:
    at = {
        "before-reveal-1us": w.reveal_at - US,
        "at-reveal": w.reveal_at,
        "after-reveal": w.reveal_at + (w.past_at - w.reveal_at) / 2,
    }[when]
    clock.set(at)
    aapi.relogin(w.owner)
    assert detail_ok(rename(m, w, f"이름 {when}"))["title"] == f"이름 {when}"


def test_renaming_a_closed_season_is_200_and_it_stays_closed(m: Manage, w: MW) -> None:
    detail_ok(m.close(w.owner.token, w.id))
    got = detail_ok(rename(m, w, "닫힌 시즌 이름"))
    assert got["title"] == "닫힌 시즌 이름"
    assert got["closed"] is True


def test_one_microsecond_before_the_past_season_time_renaming_is_200(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    clock.set(w.past_at - US)
    aapi.relogin(w.owner)
    assert detail_ok(rename(m, w, "마지막 순간"))["title"] == "마지막 순간"


async def test_at_the_past_season_time_renaming_is_409_season_past_and_changes_nothing(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW, auth_db: Any
) -> None:
    clock.set(w.past_at)
    aapi.relogin(w.owner)
    before = await dump_database(auth_db)
    assert_error(rename(m, w, "늦었다"), 409, "season_past")
    clock.set(w.past_at + US * 10**9)
    assert_error(rename(m, w, "더 늦었다"), 409, "season_past")
    assert await dump_database(auth_db) == before


def test_season_past_comes_before_invalid_body_and_invalid_title(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    clock.set(w.past_at)
    aapi.relogin(w.owner)
    assert_error(m.rename_raw(w.owner.token, w.id, b"{"), 409, "season_past")
    assert_error(rename(m, w, ""), 409, "season_past")


def test_the_past_season_time_follows_a_changed_reveal_at(
    m: Manage, aapi: AnswerApi, clock: FakeClock, w: MW
) -> None:
    later = w.reveal_at + US * 86_400 * 10**6 * 3  # 사흘 뒤로
    r = aapi.put_reveal_at(w.owner.token, w.id, {"reveal_at": later.isoformat()})
    assert r.status_code == 200, r.text
    clock.set(w.past_at)  # 옛 공개일 기준의 지난 시즌 시각: 새 공개일 기준으로는 아직 아니다
    aapi.relogin(w.owner)
    assert detail_ok(rename(m, w, "아직 지난 시즌 아님"))["title"] == "아직 지난 시즌 아님"
