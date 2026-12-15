"""계약: `contracts/events-and-logs.md` "행동 이벤트" 공통: DB를 바꾸는 엔드포인트는 트랜잭션이
커밋된 뒤에만 이벤트를 남긴다. 커밋이 실패해 `503`이면 남지 않는다.
`contracts/accounts-delete.md`(#80 변경): `204`면 **커밋 뒤** `account_deleted`.

커밋 실패는 PostgreSQL 지연 제약 트리거(`DEFERRABLE INITIALLY DEFERRED`)로 만든다: 행 쓰기는
성공하고 `COMMIT`만 실패한다. 커밋 전에 이벤트를 남기는 구현은 이 요청에서 이벤트를 남긴다.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import new_phone, season_body
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_lines import (
    LogsAppFactory,
    assert_no_events,
    capture_lines,
    commit_fails,
)
from tests.acceptance.support_web import WebApi

Act = Callable[[], httpx.Response]


def _otp_request(w: WebApi) -> Act:
    phone = new_phone()
    return lambda: w.request(phone)


def _login(w: WebApi) -> Act:
    phone = new_phone()
    code = w.issue(phone)
    return lambda: w.verify(phone, code)


def _nickname(w: WebApi) -> Act:
    p = w.person("원래닉")
    return lambda: w.put_nickname(p.token, {"nickname": "커밋닉"})


def _profile(w: WebApi) -> Act:
    p = w.person()
    return lambda: w.post_profile(p.token, {"nickname": "커밋닉", "icon": fresh_icon()})


def _season(w: WebApi) -> Act:
    p = w.person("주인")
    return lambda: w.create_season(p.token, season_body(w.clock))


def _scene(w: WebApi) -> tuple[Any, str, str]:
    owner = w.person("주인")
    season = w.new_season(owner)
    member = w.person("참여")
    return member, season["invite_code"], season["questions"][0]["id"]


def _answer_write(w: WebApi) -> Act:
    member, code, qid = _scene(w)
    return lambda: w.post_answer(member.token, code, {"question_id": qid, "body": "답"})


def _answer_edit(w: WebApi) -> Act:
    member, code, qid = _scene(w)
    answer = w.answer(member, code, qid, "처음")
    return lambda: w.patch_answer(member.token, answer["id"], {"body": "고침"})


def _answer_delete(w: WebApi) -> Act:
    # 지울 답 말고 보이는 답 하나를 더 둔다(12-15 #420: 마지막 보이는 답 `DELETE`는 `409`).
    owner = w.person("주인")
    season = w.new_season(owner, ["하나", "둘"])
    member = w.person("참여")
    code = season["invite_code"]
    answer = w.answer(member, code, season["questions"][0]["id"], "처음")
    w.answer(member, code, season["questions"][1]["id"], "남겨 둘 답")
    return lambda: w.delete_answer(member.token, answer["id"])


def _account_delete(w: WebApi) -> Act:
    p = w.person("지울닉")
    code = w.delete_code(p)
    return lambda: w.delete_account(p.token, {"code": code})


CASES: dict[str, Callable[[WebApi], Act]] = {
    "otp_requested": _otp_request,
    "login_succeeded": _login,
    "nickname_set": _nickname,
    "nickname_set_by_profile": _profile,
    "season_created": _season,
    "answer_written": _answer_write,
    "answer_edited": _answer_edit,
    "answer_deleted": _answer_delete,
    "account_deleted": _account_delete,
}


@pytest.mark.parametrize("event", list(CASES))
async def test_no_event_when_the_commit_fails_with_503(
    logs_app_factory: LogsAppFactory, auth_db: Any, event: str
) -> None:
    w: WebApi = logs_app_factory(raise_server_exceptions=False)
    act = CASES[event](w)
    async with commit_fails(auth_db):
        with capture_lines() as cap:
            r = act()
    assert r.status_code == 503, (event, r.status_code, r.text)
    assert_no_events(cap)
