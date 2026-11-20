"""계약: `docs/architecture/contracts/accounts-delete.md` "경계와 오류" 동시성 (#39, 96dd6a3).

잠금 전인 같은 번호로 로그인 확인(`POST /auth/otp/verify`)과 그 번호 계정의 `POST /me/delete`가
동시에 오면, 두 `code`가 맞든 틀리든 응답은 각자 규칙의 결과다: 로그인 확인은 `200` 또는
`400 invalid_code`, 삭제는 `204`, `400 invalid_code` 또는 `401`. 어느 쪽도 `503`이 아니다.
삭제가 `204`이면 모두 끝난 뒤 그 번호의 계정이 없다. 삭제가 `204`가 아니면 계정과 그 답·시즌은
그대로이고, 로그인 확인이 `200`으로 받은 토큰은 `GET /auth/me`에서 `200`이다.

한 번호에 유효한 인증번호는 하나뿐이다("인증번호 목적"). 그래서 가장 최근 인증번호가 어느 쪽이냐로
두 경우를 겨룬다(파라미터 `latest`):

- `A-login-latest`: 삭제용을 받고 로그인용을 받았다. 맞는 로그인 `code` 확인 ‖ 삭제(무효 `code`)
  → 확인 `200`, 삭제 `400 invalid_code`, 확인이 받은 토큰 유효, 계정·답·시즌 그대로.
- `B-delete-latest`: 로그인용을 받고 삭제용을 받았다. 맞는 삭제 `code` 삭제 ‖ 확인(무효 `code`)
  → 삭제 `204`, 확인 `400 invalid_code`, 계정 없음.

무효 `code`(파라미터 `other_code`)는 두 가지다: `stale`은 먼저 받았다가 무효가 된 인증번호의
맞는 `code`, `wrong`은 지금 유효한 인증번호와 다른 형식이 맞는 `code`.

두 요청 모두 같은 번호의 인증번호·번호 상태(연속 실패 수)를 바꾸므로 잠금이 겹친다. 경쟁은
확률적이라 같은 DB를 쓰는 앱 둘(앱마다 자기 이벤트 루프)로 한 판에 한 쌍씩 여러 판을 겨룬다.
올바른 구현에서는 어느 판도 실패하지 않는다.
재시도하지 않는다: 한 번이라도 `503`이면 실패다.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from functools import partial
from typing import Any

import httpx
import pytest
from sqlalchemy import select

# isort: split
from app.db.models import Answer, Season

# isort: split
from tests.acceptance.support import run_concurrently, wrong_code
from tests.acceptance.support_answers import Person
from tests.acceptance.support_delete import (
    SEC,
    DeleteApi,
    DeleteAppFactory,
    all_rows,
    user_row,
)

ROUNDS = 30

LATEST = ["A-login-latest", "B-delete-latest"]
OTHER_CODES = ["stale", "wrong"]
ACCOUNTS = ["with-seasons-and-answers", "no-answers"]


def _err(r: httpx.Response) -> str | None:
    try:
        body = r.json()
    except ValueError:
        return None
    return body.get("error") if isinstance(body, dict) else None


def _show(r: httpx.Response) -> str:
    return f"{r.status_code} {r.text[:200]}"


@dataclass
class Snapshot:
    """삭제가 `204`가 아닐 때 그대로여야 하는 것.

    계정 행, 내 답, 내가 주인인 시즌과 그 시즌의 답.
    """

    user: dict[str, Any] | None
    my_answers: dict[uuid.UUID, tuple[Any, ...]]
    my_seasons: dict[uuid.UUID, tuple[Any, ...]]
    my_seasons_answers: dict[uuid.UUID, tuple[Any, ...]]


async def snapshot(engine: Any, user_id: str) -> Snapshot:
    from app.db.models import Question

    uid = uuid.UUID(user_id)
    user = await user_row(engine, user_id)
    if user is not None:
        user = {k: user[k] for k in ("id", "phone_hash", "phone_enc", "nickname", "nickname_key")}
    async with engine.connect() as conn:
        answers = {
            r[0]: tuple(r[1:])
            for r in await conn.execute(
                select(Answer.id, Answer.question_id, Answer.body, Answer.author_nickname).where(
                    Answer.user_id == uid
                )
            )
        }
        seasons = {
            r[0]: tuple(r[1:])
            for r in await conn.execute(
                select(Season.id, Season.owner_user_id, Season.title, Season.invite_code).where(
                    Season.owner_user_id == uid
                )
            )
        }
        season_answers = {
            r[0]: tuple(r[1:])
            for r in await conn.execute(
                select(Answer.id, Answer.user_id, Answer.body)
                .join(Question, Question.id == Answer.question_id)
                .where(Question.season_id.in_(list(seasons)))
            )
        }
    return Snapshot(user, answers, seasons, season_answers)


def setup_account(api: DeleteApi, host: Person, target: dict[str, Any], kind: str, rnd: int):
    """새 번호의 계정을 만든다.

    `with-seasons-and-answers`면 지울 시즌·남길 시즌·남의 시즌의 답을 단다.
    """
    me = api.person(f"경합{rnd}")
    if kind == "with-seasons-and-answers":
        only_mine = api.new_season(me, ["내 질문"], title=f"내 시즌 {rnd}")
        api.answer(me, only_mine["invite_code"], only_mine["questions"][0]["id"], f"내 답 {rnd}")
        shared = api.new_season(me, ["같이 쓰는 질문"], title=f"같이 쓰는 시즌 {rnd}")
        qid = shared["questions"][0]["id"]
        api.answer(me, shared["invite_code"], qid, f"내 답(같이) {rnd}")
        api.answer(host, shared["invite_code"], qid, f"주인 아닌 답 {rnd}")
        api.answer(me, target["invite_code"], target["questions"][0]["id"], f"남의 시즌 답 {rnd}")
    return me


@pytest.mark.parametrize("account", ACCOUNTS)
@pytest.mark.parametrize("other_code", OTHER_CODES)
@pytest.mark.parametrize("latest", LATEST)
async def test_login_verify_racing_account_delete_on_one_phone_never_503(
    delete_app_factory: DeleteAppFactory, auth_db: Any, latest: str, other_code: str, account: str
) -> None:
    apps = [delete_app_factory() for _ in range(2)]
    api = apps[0]
    host = api.person("다른주인")
    target = api.new_season(host, ["남의 시즌 질문"], title="남의 시즌")
    unavailable: list[int] = []
    failures: list[str] = []
    for rnd in range(ROUNDS):
        me = setup_account(api, host, target, account, rnd)
        user = await user_row(auth_db, me.user_id)
        assert user is not None
        phone_hash = str(user["phone_hash"])
        if latest == "B-delete-latest":
            login_code = api.login_code(me.phone)
            delete_code = api.delete_code(me)
            if other_code == "wrong":
                login_code = wrong_code(delete_code)
        else:
            delete_code = api.delete_code(me)
            login_code = api.login_code(me.phone)
            if other_code == "wrong":
                delete_code = wrong_code(login_code)
        before = await snapshot(auth_db, me.user_id)

        verify_r, delete_r = run_concurrently(
            [
                partial(apps[0].verify, me.phone, login_code),
                partial(apps[1].delete_account, me.token, {"code": delete_code}),
            ]
        )
        where = f"{rnd}판 verify={_show(verify_r)} delete={_show(delete_r)}"

        # 어느 쪽도 503이 아니다. 모든 판을 끝까지 겨뤄 재현율을 함께 보고한다.
        if verify_r.status_code == 503 or delete_r.status_code == 503:
            unavailable.append(rnd)
            failures.append(where)
            api.clock.advance(1 * SEC)
            continue

        # 각자 규칙의 결과.
        assert verify_r.status_code in (200, 400), where
        if verify_r.status_code == 400:
            assert _err(verify_r) == "invalid_code", where
        assert delete_r.status_code in (204, 400, 401), where
        if delete_r.status_code == 400:
            assert _err(delete_r) == "invalid_code", where
        if delete_r.status_code == 401:
            assert _err(delete_r) == "unauthorized", where

        # 한 번호에 유효한 인증번호는 하나뿐이라(나중에 받은 것),
        # 어느 쪽이 맞는지는 순서로 정해진다.
        if latest == "B-delete-latest":
            assert verify_r.status_code == 400, f"로그인 확인의 code는 무효다: {where}"
            assert delete_r.status_code == 204, f"삭제용 code가 유효하다: {where}"
        else:
            assert verify_r.status_code == 200, f"로그인용 code가 유효하다: {where}"
            assert delete_r.status_code == 400, f"삭제의 code는 무효다: {where}"

        if delete_r.status_code == 204:
            after = await snapshot(auth_db, me.user_id)
            assert after.user is None, f"계정 행이 남았다: {where}"
            assert after.my_answers == {}, f"내 답이 남았다: {where}"
            assert after.my_seasons == {}, f"내가 주인인 시즌이 남았다: {where}"
            rows = await all_rows(auth_db)
            # 그 번호의 계정이 없다(같은 phone_hash의 새 계정도 없다).
            # 늦게 끝난 로그인 확인의 실패는 번호 상태(연속 실패 수)에 남을 수 있으므로
            # `auth_phone_states`만 뺀다.
            left = [
                t
                for t, rs in rows.items()
                if t != "auth_phone_states" and phone_hash in json.dumps(rs)
            ]
            assert left == [], f"삭제 뒤 그 번호의 흔적이 남은 테이블 {left}: {where}"
            assert apps[0].me(me.token).status_code == 401, f"삭제한 계정의 토큰: {where}"
        else:
            after = await snapshot(auth_db, me.user_id)
            assert after == before, (
                f"삭제가 {delete_r.status_code}인데 계정·답·시즌이 바뀌었다: {where}"
            )
            assert apps[0].me(me.token).status_code == 200, f"원래 토큰: {where}"
            if verify_r.status_code == 200:
                body = verify_r.json()
                assert body["user"]["id"] == me.user_id, f"같은 번호는 같은 계정: {where}"
                assert body["is_new_user"] is False, where
                got = apps[0].me(body["token"])
                assert got.status_code == 200, f"확인이 받은 토큰: {where}"
                assert got.json()["user"]["id"] == me.user_id, where
        api.clock.advance(1 * SEC)

    print(f"[#39] {latest} {other_code} {account}: 503 {len(unavailable)}/{ROUNDS}판 {unavailable}")
    assert not failures, f"503 {len(unavailable)}/{ROUNDS}판:\n" + "\n".join(failures)
