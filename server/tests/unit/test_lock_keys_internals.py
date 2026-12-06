"""advisory lock 키(#45): UUID 앞 4바이트가 아니라 SHA-256에서, 닉네임은 `nickname_key`마다.

키 함수가 서비스의 실제 잠금에 쓰이는지는 DB에서 확인한다. 다른 연결이 그 키의 잠금을 쥐고 있으면
짧은 `lock_timeout`(55P03)으로 실패하고, 다른 키를 쥐고 있으면 기다리지 않고 끝난다.
"""

from __future__ import annotations

import hashlib
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime, timedelta

import pytest
import pytest_asyncio
from sqlalchemy import Integer, func, literal, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import DatabaseSettings
from app.db.models import Question, Season, User
from app.db.session import create_engine, create_sessionmaker
from app.invite_codes import generate_invite_code
from app.services import answering, nicknames, profiles
from app.services import seasons as seasons_service
from app.services.answers import AnswerView
from tests.unit.icons import icon_values

SM = async_sessionmaker[AsyncSession]
T0 = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
NOW = T0 - timedelta(days=1)


def _sha256_int4(data: bytes) -> int:
    return int.from_bytes(hashlib.sha256(data).digest()[:4], "big", signed=True)


def _same_prefix_ids() -> tuple[uuid.UUID, uuid.UUID]:
    """UUIDv7처럼 앞 6바이트(밀리초 시각)가 같고 뒤가 다른 두 id."""
    prefix = (1_900_000_000_000).to_bytes(6, "big")
    a = uuid.UUID(bytes=prefix + bytes.fromhex("7000" + "80" + "00" * 7))
    b = uuid.UUID(bytes=prefix + bytes.fromhex("7abc" + "9f" + "11" * 7))
    return a, b


# ---------------------------------------------------------------- 키 함수


def test_season_lock_key_is_sha256_prefix_not_id_prefix() -> None:
    a, b = _same_prefix_ids()
    assert a.bytes[:4] == b.bytes[:4]
    assert answering.season_lock_key(a) != answering.season_lock_key(b)
    assert answering.season_lock_key(a) == _sha256_int4(a.bytes)
    assert seasons_service.lock_key(a) != seasons_service.lock_key(b)
    assert seasons_service.lock_key(a) == _sha256_int4(a.bytes)


def test_lock_keys_are_signed_int4() -> None:
    keys = [answering.season_lock_key(uuid.uuid4()) for _ in range(256)]
    keys += [seasons_service.lock_key(uuid.uuid4()) for _ in range(256)]
    assert all(-(2**31) <= k < 2**31 for k in keys)
    assert any(k < 0 for k in keys)
    assert any(k > 0 for k in keys)


def test_known_vectors_fix_byte_order_and_sign() -> None:
    # SHA-256 앞 4바이트: 16 x 0x00 -> 374708ff(양수), UUID(int=3) -> 8b1ae42f(음수),
    # "gini" -> 8c059d0b(음수).
    assert answering.season_lock_key(uuid.UUID(int=0)) == 0x374708FF
    assert seasons_service.lock_key(uuid.UUID(int=0)) == 0x374708FF
    assert answering.season_lock_key(uuid.UUID(int=3)) == 0x8B1AE42F - 2**32
    assert seasons_service.lock_key(uuid.UUID(int=3)) == 0x8B1AE42F - 2**32
    assert nicknames._lock_key("gini") == 0x8C059D0B - 2**32


def test_nickname_lock_key_follows_the_nickname_key() -> None:
    assert nicknames._lock_key("gini") == nicknames._lock_key("gini")
    assert nicknames._lock_key("gini") != nicknames._lock_key("tree")
    # 키는 UTF-8 바이트에서 뽑는다.
    assert nicknames._lock_key("지니") == _sha256_int4("지니".encode())
    assert -(2**31) <= nicknames._lock_key("지니") < 2**31


# ---------------------------------------------------------------- DB 배선


@pytest_asyncio.fixture
async def impatient(sm: SM, unit_db_url: str) -> AsyncIterator[SM]:
    """lock_timeout 200ms 엔진의 세션 공장(같은 테스트 DB). `sm`이 테이블을 비운 뒤에 만든다."""
    eng = create_engine(unit_db_url, DatabaseSettings(lock_timeout_ms=200))
    yield create_sessionmaker(eng)
    await eng.dispose()


async def _while_holding(
    sm: SM, namespace: int, key: int, work: Callable[[], Awaitable[object]]
) -> object:
    """다른 연결이 (namespace, key) advisory lock을 쥔 동안 `work()`를 부른다."""
    async with sm.begin() as holder:
        await holder.execute(
            select(func.pg_advisory_xact_lock(literal(namespace, Integer), literal(key, Integer)))
        )
        return await work()


def _lock_not_available(err: DBAPIError) -> bool:
    return getattr(err.orig, "sqlstate", None) == "55P03"


async def _user(sm: SM, nickname: str | None) -> uuid.UUID:
    async with sm.begin() as s:
        user = User(
            nickname=nickname,
            nickname_key=None if nickname is None else nicknames.nickname_key_of(nickname),
            **({} if nickname is None else icon_values()),
        )
        s.add(user)
        await s.flush()
        return user.id


async def _season(sm: SM, owner: uuid.UUID) -> tuple[Season, uuid.UUID]:
    async with sm.begin() as s:
        season = Season(owner_user_id=owner, title="t", reveal_at=T0)
        s.add(season)
        await s.flush()
        q = Question(season_id=season.id, text="q", position=1, answer_phase="before_reveal")
        s.add(q)
        await s.flush()
        return season, q.id


async def test_set_nickname_waits_only_for_the_lock_of_its_new_key(sm: SM, impatient: SM) -> None:
    me = await _user(sm, "처음")  # 바꾸기 전용(#76 2a): 닉네임이 있는 계정

    def change(value: str) -> Callable[[], Awaitable[object]]:
        async def run() -> object:
            async with impatient.begin() as s:
                return await nicknames.set_nickname(s, me, value, T0)

        return run

    ns = nicknames.NICKNAME_LOCK_NAMESPACE
    # 다른 키("gini")의 잠금은 상관없다.
    assert await _while_holding(sm, ns, nicknames._lock_key("gini"), change("Tree")) == "Tree"
    # 새 키("leaf")의 잠금을 쥐고 있으면 기다리다 lock_timeout.
    with pytest.raises(DBAPIError) as info:
        await _while_holding(sm, ns, nicknames._lock_key("leaf"), change("Leaf"))
    assert _lock_not_available(info.value)
    async with sm() as s:
        assert await nicknames.get_nickname(s, me) == "Tree"


async def test_create_profile_waits_for_its_nickname_key_lock_and_its_icon_key_lock(
    sm: SM, impatient: SM
) -> None:
    me = await _user(sm, None)
    icon = profiles.Icon(1, 2, 3, 0, 4, 1, 5, 6, 7)
    same_key = profiles.Icon(1, 2, 3, 0, 0, 1, 5, 6, 0)  # 없음인 모자 색·목도리 색만 다르다
    other = profiles.Icon(0, 2, 3, 0, 4, 1, 5, 6, 7)

    async def create() -> object:
        async with impatient.begin() as s:
            return await profiles.create_profile(s, me, "Gini", icon, T0)

    rn, ri = nicknames.NICKNAME_LOCK_NAMESPACE, profiles._ICON_LOCK_NAMESPACE
    for namespace, key in [
        (rn, nicknames._lock_key("gini")),  # PUT /me/nickname과 같은 닉네임 잠금
        (ri, profiles._key_number(icon)),
        (ri, profiles._key_number(same_key)),  # 비교 키가 같으면 같은 잠금
    ]:
        with pytest.raises(DBAPIError) as info:
            await _while_holding(sm, namespace, key, create)
        assert _lock_not_available(info.value)
    # 다른 닉네임 키, 다른 비교 키, 다른 네임스페이스의 같은 숫자는 기다리지 않는다.
    for namespace, key in [
        (rn, nicknames._lock_key("tree")),
        (ri, profiles._key_number(other)),
        (rn, profiles._key_number(icon)),
    ]:
        async with sm() as s:
            assert await profiles.get_profile(s, me, T0) is None
        got = await _while_holding(sm, namespace, key, create)
        assert not isinstance(got, str), got
        async with sm.begin() as s:
            await s.execute(
                User.__table__.update()
                .where(User.__table__.c.id == me)
                .values(
                    nickname=None,
                    nickname_key=None,
                    **dict.fromkeys(profiles._icon_values(icon), None),
                )
            )


async def test_create_answer_waits_only_for_its_own_season_lock(sm: SM, impatient: SM) -> None:
    owner = await _user(sm, "owner")
    me = await _user(sm, "me")
    season, q = await _season(sm, owner)
    other_season, _ = await _season(sm, owner)

    async def create() -> object:
        async with impatient.begin() as s:
            return await answering.create_answer(
                s, season, me, {"question_id": str(q), "body": "hi"}, NOW
            )

    ns = answering.ANSWER_LOCK_NAMESPACE
    with pytest.raises(DBAPIError) as info:
        await _while_holding(sm, ns, answering.season_lock_key(season.id), create)
    assert _lock_not_available(info.value)
    other = answering.season_lock_key(other_season.id)
    assert isinstance(await _while_holding(sm, ns, other, create), AnswerView)


async def test_create_season_waits_only_for_its_owner_lock(sm: SM, impatient: SM) -> None:
    me = await _user(sm, None)
    someone = await _user(sm, None)
    new = seasons_service.NewSeason("t", None, (seasons_service.NewQuestion("q"),), T0)

    async def create() -> object:
        async with impatient.begin() as s:
            return await seasons_service.create_season(s, me, new, NOW, generate_invite_code)

    ns = seasons_service.SEASON_LOCK_NAMESPACE
    with pytest.raises(DBAPIError) as info:
        await _while_holding(sm, ns, seasons_service.lock_key(me), create)
    assert _lock_not_available(info.value)
    created = await _while_holding(sm, ns, seasons_service.lock_key(someone), create)
    assert isinstance(created, seasons_service.SeasonView)
