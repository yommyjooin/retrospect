"""계약: `docs/architecture/contracts/accounts-delete.md` `POST /me/delete` 6, "삭제 뒤 남는 것",
"삭제 뒤의 동작"(#76 2b, 0f09585).

- 계정 행을 지울 때 그 계정이 잡아 둔 이름(`nickname_holds`)과 아이콘 후보·닉네임 제안 요청 기록도
  함께 지워진다.
- 삭제 뒤 어느 테이블의 어느 열에도 닉네임 키(잡아 둔 이름 포함)가 남지 않는다.
- 그 계정이 바꾸기로 잡아 둔 예전 이름도 바로 다른 계정이 정할 수 있다(N7의 30일을 덮음).
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import text

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import assert_error, nickname_key_of, temp_nickname
from tests.acceptance.support_delete import DeleteApi, account_footprint, footprint_left
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import hold_rows, put_ok, set_nickname_tickets

OLD = "잡힌옛이름Qzv"
OLD_2 = "두번째옛이름Wkx"


async def count_rows_with(engine: Any, user_id: str) -> dict[str, int]:
    """`public` 스키마 모든 테이블에서 그 계정 id를 담은 행 수(테이블 이름 -> 수)."""
    out: dict[str, int] = {}
    async with engine.connect() as conn:
        tables = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                        "AND tablename <> 'alembic_version'"
                    )
                )
            ).scalars()
        )
        for t in tables:
            n = (
                await conn.execute(
                    text(f'SELECT count(*) FROM "{t}" AS x WHERE row_to_json(x)::text LIKE :p'),  # noqa: S608
                    {"p": f"%{user_id}%"},
                )
            ).scalar_one()
            if n:
                out[t] = int(n)
    return out


@pytest.mark.parametrize("endpoint", ["profile", "put"])
async def test_a_name_the_deleted_account_held_can_be_taken_right_away(
    dapi: DeleteApi, auth_db: Any, endpoint: str
) -> None:
    me = dapi.person(OLD)
    put_ok(dapi, me, "새이름Qzv")  # `OLD`를 30일 동안 잡아 둔다
    newcomer = dapi.person(temp_nickname() if endpoint == "put" else None)

    def take() -> Any:
        if endpoint == "put":
            return dapi.put_nickname(newcomer.token, {"nickname": OLD})
        return dapi.post_profile(newcomer.token, {"nickname": OLD, "icon": fresh_icon()})

    assert_error(take(), 409, "nickname_taken")
    dapi.delete_me(me)
    r = take()
    assert r.status_code == (200 if endpoint == "put" else 201), r.text
    assert r.json()["nickname"] == OLD


async def test_deleting_removes_the_accounts_holds_and_request_records(
    dapi: DeleteApi, auth_db: Any, clock: FakeClock
) -> None:
    me = dapi.person(OLD)
    await set_nickname_tickets(auth_db, me.user_id, 2)  # 2장은 API로 만들 수 없다(#487)
    put_ok(dapi, me, "새이름Qzv")
    put_ok(dapi, me, OLD)  # 자신이 잡아 둔 이름으로: 이제 `새이름Qzv`를 잡아 둔다
    other = dapi.person(temp_nickname())
    other_old = nickname_key_of(other.nickname or "")
    put_ok(dapi, other, OLD_2)  # 다른 계정이 잡아 둔 `other_old`는 남아야 한다
    for _ in range(3):
        assert dapi.nickname_suggestions(me.token, {"nickname": "별빛Qz"}).status_code == 200
        assert dapi.icon_candidates(me.token).status_code == 200
    assert set(await hold_rows(auth_db, me.user_id)) == {"새이름qzv"}
    assert len(await count_rows_with(auth_db, me.user_id)) >= 3  # 계정, 잡아 둔 이름, 기록

    dapi.delete_me(me)

    assert await count_rows_with(auth_db, me.user_id) == {}
    assert await hold_rows(auth_db, me.user_id) == {}
    assert set(await hold_rows(auth_db)) == {other_old}


async def test_after_deletion_no_held_key_is_left_anywhere(dapi: DeleteApi, auth_db: Any) -> None:
    me = dapi.person(OLD)
    put_ok(dapi, me, OLD_2)  # `OLD`를 잡아 둔다
    assert dapi.nickname_suggestions(me.token, {"nickname": "별빛Qz"}).status_code == 200
    fp = await account_footprint(auth_db, me.user_id)
    for i, key in enumerate(sorted(await hold_rows(auth_db, me.user_id))):
        fp.named[f"잡아 둔 키 {i}"] = key
    assert "잡아 둔 키 0" in fp.named
    assert fp.named["잡아 둔 키 0"] == nickname_key_of(OLD)

    dapi.delete_me(me)
    assert await footprint_left(auth_db, fp) == []


async def test_the_footprint_check_sees_a_held_key_left_behind(
    dapi: DeleteApi, auth_db: Any
) -> None:
    # 검사 자체 확인: 잡아 둔 키가 다른 곳(다른 계정의 잡아 둔 행)에 남으면 찾아낸다.
    me = dapi.person(OLD)
    put_ok(dapi, me, OLD_2)
    fp = await account_footprint(auth_db, me.user_id)
    fp.named["잡아 둔 키"] = nickname_key_of(OLD)
    dapi.delete_me(me)
    other = dapi.person(temp_nickname())
    async with auth_db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO nickname_holds (user_id, nickname_key, release_at) VALUES (:u, :k, :r)"
            ),
            {"u": uuid.UUID(other.user_id), "k": nickname_key_of(OLD), "r": dapi.clock()},
        )
    assert "잡아 둔 키" in await footprint_left(auth_db, fp)
