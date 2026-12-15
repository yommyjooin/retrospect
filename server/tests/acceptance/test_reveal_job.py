"""계약: `docs/architecture/contracts/reveal-job.md` (#173) `app.jobs.reveal.run_reveal`.

- 대상: `reveal_at <= now`이고 `roster_fixed_at`이 `NULL`인 모든 시즌
  (주인 없는 시즌, `private` 포함).
- 명단: 그 시즌의 공개 전 참여자(`created_at < reveal_at`인 보이는 답이 있는 계정)마다 행 하나,
  `first_answered_at` = 남아 있는 그런 보이는 답 중 가장 이른 `created_at`. `roster_fixed_at = now`.
  보이는 답 = 보이는 질문(`state = 'visible'`)의 `is_private = false` 답(12-15 #420). 나만 보는 답,
  보관·지운 질문의 답은 명단에도 시각에도 들지 않는다. 시즌 주인도 같다.
- 경계, `batch_size`, naive 시계, 멱등, 한 시즌 DB 오류.

행은 DB에 직접 넣는다(계약 밖에서 넣은 행). 시각은 실제 시스템 시각과 먼 값(2031)을 쓴다.
"""

from __future__ import annotations

import dataclasses
import inspect
import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import UTC
from tests.acceptance.support_reveal import (
    JOB_T0,
    US,
    RevealWorld,
    all_rows_but_roster,
    failing_season,
    fixed_at,
    reveal_module,
    roster,
    roster_users,
    seed_answer,
    seed_season,
    seed_user,
)
from tests.acceptance.support_visible import LAST_VISIBLE, force_private, set_question_state

NOW = JOB_T0
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)


async def run(sessionmaker: Any, now: datetime | Any, **kw: Any) -> Any:
    return await reveal_module().run_reveal(sessionmaker, lambda: now, **kw)


# ---------------------------------------------------------------- 인터페이스


async def test_reveal_run_result_is_a_frozen_dataclass_with_two_counts(
    auth_db: Any, sessionmaker: Any
) -> None:
    mod = reveal_module()
    assert dataclasses.is_dataclass(mod.RevealRunResult)
    names = [f.name for f in dataclasses.fields(mod.RevealRunResult)]
    assert names == ["seasons_fixed", "roster_rows"]
    result: Any = await run(sessionmaker, NOW)
    same_class = result.__class__ is mod.RevealRunResult
    assert same_class
    assert (result.seasons_fixed, result.roster_rows) == (0, 0)
    with pytest.raises(dataclasses.FrozenInstanceError):
        result.seasons_fixed = 1


def test_run_reveal_is_async_and_batch_size_is_keyword_only_with_default_100() -> None:
    fn = reveal_module().run_reveal
    assert inspect.iscoroutinefunction(fn)
    params = inspect.signature(fn).parameters
    assert list(params)[:2] == ["sessionmaker", "clock"]
    assert params["batch_size"].kind is inspect.Parameter.KEYWORD_ONLY
    assert params["batch_size"].default == 100


# ---------------------------------------------------------------- 대상 시즌


async def test_every_revealed_season_is_fixed_including_ownerless_and_private(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    seasons = [
        await seed_season(auth_db, reveal_at=NOW - DAY, owner=owner, visibility="link"),
        await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner, visibility="private"),
        await seed_season(auth_db, reveal_at=NOW - 400 * DAY, owner=owner, visibility="public"),
        await seed_season(auth_db, reveal_at=NOW - DAY, owner=None),
    ]
    result = await run(sessionmaker, NOW)
    assert result.seasons_fixed == 4
    assert result.roster_rows == 0
    assert await fixed_at(auth_db) == {s.id: NOW for s in seasons}


async def test_a_season_revealing_exactly_now_is_fixed_and_one_microsecond_later_is_not(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    guest = await seed_user(auth_db)
    exact = await seed_season(auth_db, reveal_at=NOW, owner=owner)
    later = await seed_season(auth_db, reveal_at=NOW + US, owner=owner)
    for s in (exact, later):
        await seed_answer(auth_db, s.q_before, guest, s.reveal_at - HOUR)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (1, 1)
    assert await fixed_at(auth_db) == {exact.id: NOW, later.id: None}
    assert await roster(auth_db) == {(exact.id, guest, NOW - HOUR)}


async def test_seasons_revealing_in_the_future_are_left_alone(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW + DAY, owner=owner)
    await seed_answer(auth_db, s.q_before, owner, NOW - HOUR)
    before = await all_rows_but_roster(auth_db)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (0, 0)
    assert await fixed_at(auth_db) == {s.id: None}
    assert await roster(auth_db) == set()
    assert await all_rows_but_roster(auth_db) == before


async def test_run_reveal_uses_only_the_given_clock_not_the_system_time(
    auth_db: Any, sessionmaker: Any
) -> None:
    # 시계는 실제 시각(2026)보다 이르다. 2021 공개 시즌은 실제로는 지났지만 시계로는 아직이다.
    past_now = datetime(2020, 1, 1, tzinfo=UTC)
    owner = await seed_user(auth_db)
    due = await seed_season(auth_db, reveal_at=past_now - DAY, owner=owner)
    not_yet = await seed_season(auth_db, reveal_at=datetime(2021, 1, 1, tzinfo=UTC), owner=owner)
    result = await run(sessionmaker, past_now)
    assert result.seasons_fixed == 1
    assert await fixed_at(auth_db) == {due.id: past_now, not_yet.id: None}


async def test_now_is_read_once_at_the_start_of_the_run(auth_db: Any, sessionmaker: Any) -> None:
    owner = await seed_user(auth_db)
    due = await seed_season(auth_db, reveal_at=NOW - US, owner=owner)
    soon = await seed_season(auth_db, reveal_at=NOW + 30 * 60 * 1_000_000 * US, owner=owner)
    calls: list[datetime] = []

    def ticking() -> datetime:
        value = NOW + len(calls) * HOUR  # 부를 때마다 한 시간씩 간다
        calls.append(value)
        return value

    result = await reveal_module().run_reveal(sessionmaker, ticking)
    assert calls, "clock을 한 번은 읽는다"
    assert result.seasons_fixed == 1
    assert await fixed_at(auth_db) == {due.id: NOW, soon.id: None}


async def test_roster_fixed_at_once_set_is_not_changed_by_a_later_run(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - DAY, owner=owner)
    await run(sessionmaker, NOW)
    await run(sessionmaker, NOW + 10 * DAY)
    assert await fixed_at(auth_db) == {s.id: NOW}


# ---------------------------------------------------------------- 명단 정의


async def test_roster_has_one_row_per_pre_reveal_participant_with_the_earliest_answer_time(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    b = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    r = s.reveal_at
    await seed_answer(auth_db, s.q_before2, a, r - 2 * DAY)
    await seed_answer(auth_db, s.q_before, a, r - 3 * DAY)  # a의 가장 이른 답(나중에 넣음)
    await seed_answer(auth_db, s.q_before, b, r - 5 * US)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (1, 2)
    assert await roster(auth_db) == {(s.id, a, r - 3 * DAY), (s.id, b, r - 5 * US)}


async def test_answer_one_microsecond_before_reveal_counts_and_at_reveal_does_not(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    just_before = await seed_user(auth_db)
    exactly = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    await seed_answer(auth_db, s.q_before, just_before, s.reveal_at - US)
    await seed_answer(auth_db, s.q_before, exactly, s.reveal_at)
    result = await run(sessionmaker, NOW)
    assert result.roster_rows == 1
    assert await roster(auth_db) == {(s.id, just_before, s.reveal_at - US)}


async def test_answers_created_after_reveal_do_not_put_an_account_on_the_roster(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    late_after_q = await seed_user(auth_db)
    late_before_q = await seed_user(auth_db)
    both = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - DAY, owner=owner)
    r = s.reveal_at
    await seed_answer(auth_db, s.q_after, late_after_q, r + HOUR)
    await seed_answer(auth_db, s.q_before, late_before_q, r + US)
    await seed_answer(auth_db, s.q_before, both, r - DAY)
    await seed_answer(auth_db, s.q_after, both, r + US)
    await run(sessionmaker, NOW)
    # both의 first_answered_at은 공개 전 답의 시각이다(공개 뒤 답은 보지 않는다).
    assert await roster(auth_db) == {(s.id, both, r - DAY)}


async def test_a_season_owner_without_answers_is_not_on_the_roster(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    guest = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    await seed_answer(auth_db, s.q_before, guest, s.reveal_at - DAY)
    await run(sessionmaker, NOW)
    assert await roster_users(auth_db, s.id) == {guest}


async def test_a_season_owner_who_answered_before_reveal_is_on_the_roster(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    await seed_answer(auth_db, s.q_before, owner, s.reveal_at - DAY)
    await run(sessionmaker, NOW)
    assert await roster(auth_db) == {(s.id, owner, s.reveal_at - DAY)}


async def test_a_season_with_no_pre_reveal_participants_is_fixed_with_zero_rows(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    late = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - DAY, owner=owner)
    await seed_answer(auth_db, s.q_after, late, s.reveal_at + HOUR)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (1, 0)
    assert await fixed_at(auth_db) == {s.id: NOW}
    assert await roster(auth_db) == set()


async def test_rosters_are_per_season(auth_db: Any, sessionmaker: Any) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    s1 = await seed_season(auth_db, reveal_at=NOW - DAY, owner=owner)
    s2 = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=None)
    await seed_answer(auth_db, s1.q_before, a, s1.reveal_at - 2 * DAY)
    await seed_answer(auth_db, s2.q_before, a, s2.reveal_at - US)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (2, 2)
    assert await roster(auth_db) == {
        (s1.id, a, s1.reveal_at - 2 * DAY),
        (s2.id, a, s2.reveal_at - US),
    }


async def test_first_answered_at_is_the_earliest_remaining_answer_not_the_first_ever(
    auth_db: Any, sessionmaker: Any
) -> None:
    from sqlalchemy import text

    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    first = await seed_answer(auth_db, s.q_before, a, s.reveal_at - 3 * DAY)
    await seed_answer(auth_db, s.q_before2, a, s.reveal_at - DAY)
    async with auth_db.begin() as conn:
        await conn.execute(text("DELETE FROM answers WHERE id = :id"), {"id": first})
    await run(sessionmaker, NOW)
    assert await roster(auth_db) == {(s.id, a, s.reveal_at - DAY)}


async def test_accounts_that_deleted_all_answers_or_their_account_before_the_job_are_not_listed(
    dapi: Any, sessionmaker: Any, auth_db: Any
) -> None:
    """공개 전에 답을 모두 지운 계정(`204`), 공개 뒤·고정 전에 계정을 지운 계정은 명단에 없다.

    12-15 #420: 마지막 보이는 답은 공개 전에도 지울 수 없다(`409`). 그래서 남은 하나는 DB로 나만
    보는 답으로 둔 뒤 지운다(배포 전 데이터 흉내).
    """
    from tests.acceptance.support import instant

    owner = dapi.person("작업주인")
    stays = dapi.person("남는손님")
    removed_answers = dapi.person("지운손님")
    gone = dapi.person("떠난손님")
    season = dapi.new_season(owner, ["공개 전 질문", "둘째 질문"])
    code = season["invite_code"]
    q1, q2 = (q["id"] for q in season["questions"])
    reveal = instant(season["reveal_at"])
    kept = dapi.answer(stays, code, q1, "남는 답")
    dapi.answer(gone, code, q1, "떠날 답")
    first = dapi.answer(removed_answers, code, q1, "첫 답")
    second = dapi.answer(removed_answers, code, q2, "둘째 답")
    assert dapi.delete_answer(removed_answers.token, first["id"]).status_code == 204
    last = dapi.delete_answer(removed_answers.token, second["id"])
    assert (last.status_code, last.json()) == (409, {"error": LAST_VISIBLE}), last.text
    await force_private(auth_db, second["id"])
    assert dapi.delete_answer(removed_answers.token, second["id"]).status_code == 204
    dapi.clock.set(reveal + HOUR)
    dapi.delete_me(gone)
    await run(sessionmaker, reveal + 2 * HOUR)
    sid = uuid.UUID(season["id"])
    assert await roster(auth_db) == {(sid, uuid.UUID(stays.user_id), instant(kept["created_at"]))}


# ---------------------------------------------------------------- 보이는 답만 (12-15 #420)


async def test_an_account_with_only_private_answers_before_reveal_is_not_on_the_roster(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    hidden = await seed_user(auth_db)
    shown = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    r = s.reveal_at
    await seed_answer(auth_db, s.q_before, hidden, r - DAY, is_private=True)
    await seed_answer(auth_db, s.q_before2, hidden, r - US, is_private=True)
    await seed_answer(auth_db, s.q_before, shown, r - US)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (1, 1)
    assert await roster(auth_db) == {(s.id, shown, r - US)}


async def test_a_season_owner_with_only_private_answers_is_not_on_the_roster(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    guest = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    await seed_answer(auth_db, s.q_before, owner, s.reveal_at - DAY, is_private=True)
    await seed_answer(auth_db, s.q_before, guest, s.reveal_at - HOUR)
    await run(sessionmaker, NOW)
    assert await roster_users(auth_db, s.id) == {guest}


@pytest.mark.parametrize("state", ["archived", "deleted"])
async def test_an_account_with_pre_reveal_answers_only_on_hidden_questions_is_not_on_the_roster(
    auth_db: Any, sessionmaker: Any, state: str
) -> None:
    owner = await seed_user(auth_db)
    only_hidden = await seed_user(auth_db)
    shown = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    r = s.reveal_at
    await seed_answer(auth_db, s.q_before2, only_hidden, r - DAY)
    await seed_answer(auth_db, s.q_before2, shown, r - 2 * DAY)  # 이 시각은 들지 않는다
    await seed_answer(auth_db, s.q_before, shown, r - HOUR)
    await set_question_state(auth_db, str(s.q_before2), state)
    result = await run(sessionmaker, NOW)
    assert result.roster_rows == 1
    assert await roster(auth_db) == {(s.id, shown, r - HOUR)}


async def test_first_answered_at_is_the_earliest_visible_answer_not_an_earlier_private_one(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    r = s.reveal_at
    await seed_answer(auth_db, s.q_before, a, r - 3 * DAY, is_private=True)
    await seed_answer(auth_db, s.q_before2, a, r - US)
    await run(sessionmaker, NOW)
    assert await roster(auth_db) == {(s.id, a, r - US)}


async def test_a_visible_answer_at_reveal_at_does_not_list_an_account_whose_earlier_one_is_private(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    s = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    r = s.reveal_at
    await seed_answer(auth_db, s.q_before, a, r - DAY, is_private=True)
    await seed_answer(auth_db, s.q_after, a, r)
    result = await run(sessionmaker, NOW)
    assert (result.seasons_fixed, result.roster_rows) == (1, 0)


async def test_sharing_again_before_the_roster_is_fixed_puts_the_account_on_it(
    dapi: Any, sessionmaker: Any, auth_db: Any
) -> None:
    """나만 보는 답만 있는 계정(DB로 준비)이 고정 전에 다시 남기면(`200`) 명단에 있다. 시각은 그
    답의 `created_at`(다시 남긴 시각이 아니다)."""
    from tests.acceptance.support import instant

    owner = dapi.person("다시주인")
    back = dapi.person("다시손님")
    season = dapi.new_season(owner, ["공개 전 질문"])
    code = season["invite_code"]
    q1 = season["questions"][0]["id"]
    reveal = instant(season["reveal_at"])
    answer = dapi.answer(back, code, q1, "숨긴 답")
    await force_private(auth_db, answer["id"])
    dapi.clock.set(reveal - US)
    r = dapi.patch_answer(back.token, answer["id"], {"is_private": False})
    assert r.status_code == 200, r.text
    await run(sessionmaker, reveal + HOUR)
    sid = uuid.UUID(season["id"])
    assert await roster(auth_db) == {(sid, uuid.UUID(back.user_id), instant(answer["created_at"]))}


async def test_sharing_again_after_the_roster_is_fixed_does_not_change_it(
    dapi: Any, sessionmaker: Any, auth_db: Any
) -> None:
    from tests.acceptance.support import instant

    owner = dapi.person("뒤주인")
    stays = dapi.person("뒤남는")
    back = dapi.person("뒤손님")
    season = dapi.new_season(owner, ["공개 전 질문"])
    code = season["invite_code"]
    q1 = season["questions"][0]["id"]
    reveal = instant(season["reveal_at"])
    kept = dapi.answer(stays, code, q1, "남는 답")
    answer = dapi.answer(back, code, q1, "숨긴 답")
    await force_private(auth_db, answer["id"])
    await run(sessionmaker, reveal)
    sid = uuid.UUID(season["id"])
    expected = {(sid, uuid.UUID(stays.user_id), instant(kept["created_at"]))}
    assert await roster(auth_db) == expected
    dapi.clock.set(reveal + HOUR)
    r = dapi.patch_answer(back.token, answer["id"], {"is_private": False})
    assert r.status_code == 200, r.text
    await run(sessionmaker, reveal + 2 * HOUR)
    assert await roster(auth_db) == expected
    assert await fixed_at(auth_db) == {sid: reveal}


# ---------------------------------------------------------------- batch_size


async def _seed_batch_world(engine: Any) -> RevealWorld:
    w = RevealWorld()
    users = [await seed_user(engine) for _ in range(4)]
    for i in range(7):
        s = w.add_season(
            await seed_season(
                engine,
                reveal_at=NOW - (i + 1) * HOUR,
                owner=users[0] if i % 3 else None,
                title=f"묶음 {i}",
                visibility=("link", "private", "public")[i % 3],
            )
        )
        for j, u in enumerate(users[: i % 4 + 1]):
            at = s.reveal_at - (j + 1) * US * (i + 1)
            await seed_answer(engine, s.q_before, u, at)
            w.add_answer(s.id, u, at)
    for i in range(2):  # 아직 공개 전
        s = w.add_season(
            await seed_season(engine, reveal_at=NOW + (i + 1) * US, owner=users[1], title=f"뒤 {i}")
        )
        await seed_answer(engine, s.q_before, users[2], NOW - HOUR)
        w.add_answer(s.id, users[2], NOW - HOUR)
    return w


@pytest.mark.parametrize("batch_size", [1, 2, 3, 7, 100], ids=lambda b: f"batch{b}")
async def test_batch_size_does_not_change_the_result(
    auth_db: Any, sessionmaker: Any, batch_size: int
) -> None:
    w = await _seed_batch_world(auth_db)
    due = w.due(NOW)
    assert len(due) == 7
    expected = w.expected(due)
    result = await run(sessionmaker, NOW, batch_size=batch_size)
    assert (result.seasons_fixed, result.roster_rows) == (7, len(expected))
    assert await roster(auth_db) == expected
    fixed = await fixed_at(auth_db)
    assert {sid for sid, at in fixed.items() if at is not None} == due
    assert all(fixed[sid] == NOW for sid in due)


@pytest.mark.parametrize("batch_size", [0, -1], ids=["zero", "negative"])
async def test_batch_size_below_one_is_a_value_error_and_changes_nothing(
    auth_db: Any, sessionmaker: Any, batch_size: int
) -> None:
    await _seed_batch_world(auth_db)
    before = await all_rows_but_roster(auth_db)
    with pytest.raises(ValueError):
        await run(sessionmaker, NOW, batch_size=batch_size)
    assert set((await fixed_at(auth_db)).values()) == {None}
    assert await roster(auth_db) == set()
    assert await all_rows_but_roster(auth_db) == before


# ---------------------------------------------------------------- naive 시계


async def test_a_naive_clock_is_a_value_error_and_changes_nothing(
    auth_db: Any, sessionmaker: Any
) -> None:
    await _seed_batch_world(auth_db)
    before = await all_rows_but_roster(auth_db)
    naive = NOW.replace(tzinfo=None)
    with pytest.raises(ValueError):
        await run(sessionmaker, naive)
    assert set((await fixed_at(auth_db)).values()) == {None}
    assert await roster(auth_db) == set()
    assert await all_rows_but_roster(auth_db) == before


# ---------------------------------------------------------------- 멱등


async def test_running_again_with_the_same_clock_changes_nothing(
    auth_db: Any, sessionmaker: Any
) -> None:
    w = await _seed_batch_world(auth_db)
    await run(sessionmaker, NOW)
    rows, fixed = await roster(auth_db), await fixed_at(auth_db)
    again = await run(sessionmaker, NOW)
    assert (again.seasons_fixed, again.roster_rows) == (0, 0)
    assert await roster(auth_db) == rows == w.expected(w.due(NOW))
    assert await fixed_at(auth_db) == fixed


async def test_a_later_run_fixes_only_seasons_revealed_since_and_keeps_fixed_rosters(
    auth_db: Any, sessionmaker: Any
) -> None:
    owner = await seed_user(auth_db)
    a = await seed_user(auth_db)
    b = await seed_user(auth_db)
    first = await seed_season(auth_db, reveal_at=NOW - HOUR, owner=owner)
    second = await seed_season(auth_db, reveal_at=NOW + HOUR, owner=owner)
    await seed_answer(auth_db, first.q_before, a, first.reveal_at - DAY)
    await seed_answer(auth_db, second.q_before, b, second.reveal_at - DAY)
    r1 = await run(sessionmaker, NOW)
    assert (r1.seasons_fixed, r1.roster_rows) == (1, 1)
    # 고정 뒤 계약 밖에서 생긴 공개 전 답도 이미 고정한 명단을 바꾸지 않는다.
    await seed_answer(auth_db, first.q_before2, b, first.reveal_at - 2 * DAY)
    r2 = await run(sessionmaker, NOW + 2 * HOUR)
    assert (r2.seasons_fixed, r2.roster_rows) == (1, 1)
    assert await roster(auth_db) == {
        (first.id, a, first.reveal_at - DAY),
        (second.id, b, second.reveal_at - DAY),
    }
    assert await fixed_at(auth_db) == {first.id: NOW, second.id: NOW + 2 * HOUR}


# ---------------------------------------------------------------- 한 시즌 DB 오류


async def test_a_db_error_in_one_season_leaves_that_season_untouched_and_raises(
    auth_db: Any, sessionmaker: Any
) -> None:
    w = await _seed_batch_world(auth_db)
    due = sorted(w.due(NOW), key=lambda sid: w.seasons[sid].reveal_at)
    bad = due[3]
    assert w.expected({bad}), "실패시킬 시즌에는 공개 전 참여자가 있다"
    async with failing_season(auth_db, bad):
        with pytest.raises(Exception):  # noqa: B017 - 계약은 예외 종류를 정하지 않는다
            await run(sessionmaker, NOW, batch_size=2)
        fixed = await fixed_at(auth_db)
        rows = await roster(auth_db)
    assert fixed[bad] is None
    assert not {r for r in rows if r[0] == bad}
    # 다른 시즌은 끝났거나(명단 전부와 roster_fixed_at) 건드리지 않았거나 둘 중 하나다.
    for sid in due:
        if sid == bad:
            continue
        mine = {r for r in rows if r[0] == sid}
        if fixed[sid] is None:
            assert mine == set()
        else:
            assert fixed[sid] == NOW
            assert mine == w.expected({sid})
    # 오류가 사라진 뒤 다시 돌리면 남은 시즌이 모두 고정된다.
    left = sum(1 for sid in due if fixed[sid] is None)
    again = await run(sessionmaker, NOW)
    assert again.seasons_fixed == left
    assert await roster(auth_db) == w.expected(set(due))
    assert {sid for sid, at in (await fixed_at(auth_db)).items() if at is not None} == set(due)
