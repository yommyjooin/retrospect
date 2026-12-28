"""`X-Account`(#755) 인수 테스트 도우미: 대상 엔드포인트 목록과 세계.

계약: `docs/architecture/contracts/auth.md` "요청한 계정 확인 (`X-Account`, #755)".

- `write_operations(app)`는 앱의 라우트와 OpenAPI 문서에서 상태를 바꾸는 메서드를 모두 모은다.
  로그인이 필요 없는 것은 `NOT_TARGETS`에 이름으로 적는다. 나머지는 모두 `CASES`에 있어야 한다.
  새 엔드포인트를 만들면 목록 시험이 실패하고, `CASES`에 한 줄을 더해야 한다.
- `CASES`의 요청은 헤더가 없으면 **성공하는** 요청이다. 그래서 견주기가 빠지면 DB가 바뀐다.
"""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import httpx

from tests.acceptance.support import instant
from tests.acceptance.support_answers import Person
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_kakao import STATE_COOKIE, KakaoWeb
from tests.acceptance.support_web import ORIGIN, SESSION_COOKIE

__all__ = [
    "ACCOUNT_CHANGED",
    "CASES",
    "HEADER",
    "NOT_TARGETS",
    "SOURCES",
    "AccountWorld",
    "Req",
    "all_operations",
    "build_account_world",
    "call",
    "write_operations",
    "wrong_values",
]

HEADER = "X-Account"
ACCOUNT_CHANGED = {"error": "account_changed"}
WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
SOURCES = ("cookie", "bearer")

# 이 헤더를 보지 않는 쓰기 엔드포인트. `/auth/*`는 계약이 뺀다. 클라이언트 보고는 로그인이 없다.
NOT_TARGETS = frozenset(
    {
        "POST /auth/otp/request",
        "POST /auth/otp/verify",
        "POST /auth/logout",
        "POST /auth/kakao/start",
        "POST /auth/kakao/login",
        "POST /client-reports",
    }
)


def _walk(routes: Any, prefix: str = "") -> set[str]:
    found: set[str] = set()
    for route in routes:
        path = prefix + str(getattr(route, "path", ""))
        found |= {f"{m} {path}" for m in (getattr(route, "methods", None) or ())}
        inner = getattr(route, "routes", None)
        if inner:
            found |= _walk(inner, path)
    return found


def all_operations(app: Any) -> set[str]:
    """`"메서드 경로"` 모음. 문서에서 감춘 라우트도 잡도록 라우트 표와 OpenAPI를 합친다."""
    documented = {
        f"{method.upper()} {path}"
        for path, item in app.openapi()["paths"].items()
        for method in item
        if method in {"get", "post", "put", "patch", "delete"}
    }
    return documented | _walk(app.routes)


def write_operations(app: Any) -> set[str]:
    return {op for op in all_operations(app) if op.split(" ", 1)[0] in WRITE_METHODS}


# ---------------------------------------------------------------- 세계


@dataclass
class AccountWorld:
    """`me`가 요청에 실리는 세션의 계정(B), `other`가 화면이 아는 다른 계정(A).

    - `mine`: `me`의 열린 시즌(공개 전, 답 없음). `closed`: `me`의 닫힌 시즌.
    - `theirs`: `other`의 시즌(공개 전). `me`의 답 둘, `me`가 보탠 질문 하나, 답 없는 질문 하나.
    - `opened`: `other`의 시즌(공개 후). `me`의 답 하나와 `other`의 답 하나, 서로 단 한마디.
    - `blank`: 처음 짓기 전 계정. `leaver`: 삭제 인증번호를 받은 번호 계정. `kakao`: 카카오 계정.
    """

    api: KakaoWeb
    me: Person
    other: Person
    blank: Person
    leaver: Person
    leaver_code: str
    kakao: Any
    kakao_code: str
    kakao_state: str
    kakao_cookie: str
    mine: dict[str, Any]
    closed: dict[str, Any]
    theirs: dict[str, Any]
    opened: dict[str, Any]
    my_answer: str
    my_question: str
    my_open_answer: str
    other_open_answer: str
    my_comment: str
    comment_on_mine: str

    def people(self) -> list[Person]:
        return [self.me, self.other, self.blank, self.leaver, self.kakao]


def _ok(r: httpx.Response) -> Any:
    assert r.is_success, (r.request.method, r.request.url.path, r.status_code, r.text)
    return r.json() if r.content else None


def build_account_world(api: KakaoWeb) -> AccountWorld:
    tag = secrets.token_hex(3)
    me = api.person(f"비{tag}")
    other = api.person(f"가{tag}")
    now = api.clock()
    far = now + timedelta(days=10)
    mine = api.new_season(me, ["하나", "둘", "셋"], reveal_at=far)
    closed = api.new_season(me, ["하나"], reveal_at=far)
    _ok(api.send("POST", f"/seasons/{closed['id']}/close", bearer=me.token))
    theirs = api.new_season(other, ["하나", "둘", "셋"], reveal_at=far)
    opened = api.new_season(other, ["하나"], reveal_at=now + timedelta(days=1))
    t_code, o_code = theirs["invite_code"], opened["invite_code"]
    my_answer = api.answer(me, t_code, theirs["questions"][0]["id"], "내 답 하나")["id"]
    api.answer(me, t_code, theirs["questions"][1]["id"], "내 답 둘")
    before = {q["id"] for q in theirs["questions"]}
    _ok(
        api.send(
            "POST", f"/invites/{t_code}/questions", bearer=me.token, json={"text": "보탠 질문"}
        )
    )
    detail = _ok(api.get_season(other.token, theirs["id"]))["season"]
    (my_question,) = [q["id"] for q in detail["questions"] if q["id"] not in before]
    my_open = api.answer(me, o_code, opened["questions"][0]["id"], "공개된 내 답")["id"]
    other_open = api.answer(other, o_code, opened["questions"][0]["id"], "공개된 답")["id"]

    api.clock.advance(timedelta(days=1, minutes=1))
    my_comment = _ok(
        api.send(
            "POST", f"/answers/{other_open}/comments", bearer=me.token, json={"body": "내 한마디"}
        )
    )["id"]
    comment_on_mine = _ok(
        api.send(
            "POST", f"/answers/{my_open}/comments", bearer=other.token, json={"body": "한마디"}
        )
    )["id"]
    blank = api.person()
    leaver = api.person(f"떠{tag}")
    leaver_code = api.delete_code(leaver)
    kakao = api.sign_in(nickname=f"카{tag}")
    kakao_code = api.kakao.grant(kakao.kakao_id)
    started = api.begin("account_delete")
    # 요청 수 제한(한마디, 인증번호 다시 받기)에 걸리지 않게 준비와 시험 사이를 띄운다
    api.clock.advance(timedelta(minutes=2))
    return AccountWorld(
        api=api,
        me=me,
        other=other,
        blank=blank,
        leaver=leaver,
        leaver_code=leaver_code,
        kakao=kakao,
        kakao_code=kakao_code,
        kakao_state=started.state,
        kakao_cookie=started.cookie,
        mine=mine,
        closed=closed,
        theirs=theirs,
        opened=opened,
        my_answer=my_answer,
        my_question=my_question,
        my_open_answer=my_open,
        other_open_answer=other_open,
        my_comment=my_comment,
        comment_on_mine=comment_on_mine,
    )


# ---------------------------------------------------------------- 요청


@dataclass(frozen=True)
class Req:
    """`who`의 세션으로 보내는 요청 하나. `body`가 `None`이면 본문이 없다."""

    who: Person
    params: dict[str, str]
    body: Any = None
    state_cookie: str | None = None
    changes_db: bool = True


def _mine(w: AccountWorld, body: Any = None, **params: str) -> Req:
    return Req(w.me, {"season_id": w.mine["id"], **params}, body)


def _theirs(w: AccountWorld, body: Any = None, **params: str) -> Req:
    return Req(w.me, {"code": w.theirs["invite_code"], **params}, body)


def _shift(w: AccountWorld, key: str, days: int) -> dict[str, str]:
    return {key: (instant(w.mine["reveal_at"]) + timedelta(days=days)).isoformat()}


CASES: dict[str, Callable[[AccountWorld], Req]] = {
    "POST /me/profile": lambda w: Req(
        w.blank, {}, {"nickname": f"새{secrets.token_hex(3)}", "icon": fresh_icon()}
    ),
    "PUT /me/nickname": lambda w: Req(w.me, {}, {"nickname": f"바{secrets.token_hex(3)}"}),
    "PUT /me/icon": lambda w: Req(w.me, {}, {"icon": fresh_icon()}),
    "POST /me/icon-candidates": lambda w: Req(w.me, {}, changes_db=False),
    "POST /me/nickname-suggestions": lambda w: Req(
        w.me, {}, {"nickname": w.other.nickname}, changes_db=False
    ),
    "PUT /me/azit/bubbles": lambda w: Req(w.me, {}, {"bubbles": ["오늘은 뜨개"]}),
    "POST /me/delete/otp": lambda w: Req(w.me, {}),
    "POST /me/delete": lambda w: Req(w.leaver, {}, {"code": w.leaver_code}),
    "POST /me/delete/kakao": lambda w: Req(
        w.kakao, {}, {"code": w.kakao_code, "state": w.kakao_state}, w.kakao_cookie
    ),
    "POST /seasons": lambda w: Req(
        w.me,
        {},
        {"title": "새 시즌", "theme": None, "questions": ["하나"], **_shift(w, "reveal_at", 1)},
    ),
    "PATCH /seasons/{season_id}": lambda w: _mine(w, {"title": "바꾼 이름"}),
    "DELETE /seasons/{season_id}": lambda w: _mine(w),
    "PUT /seasons/{season_id}/reveal-at": lambda w: _mine(w, _shift(w, "reveal_at", 1)),
    "PUT /seasons/{season_id}/past-season-at": lambda w: _mine(w, _shift(w, "past_season_at", 5)),
    "PUT /seasons/{season_id}/contribute-closes-at": lambda w: _mine(
        w, _shift(w, "contribute_closes_at", -2)
    ),
    "PUT /seasons/{season_id}/visibility": lambda w: _mine(w, {"visibility": "private"}),
    "POST /seasons/{season_id}/close": lambda w: _mine(w),
    "POST /seasons/{season_id}/reopen": lambda w: Req(w.me, {"season_id": w.closed["id"]}),
    "POST /seasons/{season_id}/questions": lambda w: _mine(w, {"text": "더한 질문"}),
    "PATCH /seasons/{season_id}/questions/{question_id}": lambda w: _mine(
        w, {"text": "고친 질문"}, question_id=w.mine["questions"][0]["id"]
    ),
    "DELETE /seasons/{season_id}/questions/{question_id}": lambda w: _mine(
        w, question_id=w.mine["questions"][0]["id"]
    ),
    "POST /invites/{code}/answers": lambda w: _theirs(
        w, {"question_id": w.theirs["questions"][2]["id"], "body": "새 답"}
    ),
    "POST /invites/{code}/reveal-seen": lambda w: Req(w.me, {"code": w.opened["invite_code"]}),
    "POST /invites/{code}/questions": lambda w: _theirs(w, {"text": "또 보탠 질문"}),
    "PATCH /invites/{code}/questions/{question_id}": lambda w: _theirs(
        w, {"text": "고친 보탠 질문"}, question_id=w.my_question
    ),
    "DELETE /invites/{code}/questions/{question_id}": lambda w: _theirs(
        w, question_id=w.my_question
    ),
    "PATCH /answers/{answer_id}": lambda w: Req(
        w.me, {"answer_id": w.my_answer}, {"body": "고친 답"}
    ),
    "DELETE /answers/{answer_id}": lambda w: Req(w.me, {"answer_id": w.my_answer}),
    "POST /answers/{answer_id}/comments": lambda w: Req(
        w.me, {"answer_id": w.other_open_answer}, {"body": "또 한마디"}
    ),
    "PATCH /comments/{comment_id}": lambda w: Req(
        w.me, {"comment_id": w.comment_on_mine}, {"is_hidden": True}
    ),
    "DELETE /comments/{comment_id}": lambda w: Req(w.me, {"comment_id": w.my_comment}),
    # 알림 모아보기(#872, `contracts/notifications.md`). 되돌리기는 지운 기록이 없어 DB가 그대로다.
    # 거절된 되돌리기가 기록을 남겨 두는지는 `test_x_account.py`가 따로 본다.
    "POST /me/notices/opened": lambda w: Req(w.me, {}, {"opened_at": w.api.clock().isoformat()}),
    "POST /me/notices/dismiss": lambda w: Req(
        w.me, {}, {"kind": "comment", "id": w.my_open_answer, "at": w.api.clock().isoformat()}
    ),
    "POST /me/notices/restore": lambda w: Req(
        w.me, {}, {"kind": "comment", "id": w.my_open_answer}, changes_db=False
    ),
    "POST /me/notices/clear": lambda w: Req(w.me, {}, {"through": w.api.clock().isoformat()}),
    "POST /answers/{answer_id}/comments/seen": lambda w: Req(
        w.me, {"answer_id": w.my_open_answer}, {"comment_id": w.comment_on_mine}
    ),
}

_KEEP: Any = object()


def call(
    api: KakaoWeb,
    op: str,
    req: Req,
    source: str,
    account: str | bytes | list[str] | None,
    *,
    token: str | None = _KEEP,
    params: dict[str, str] | None = None,
    content: bytes | None = None,
    body: Any = _KEEP,
    origin: str = ORIGIN,
) -> httpx.Response:
    """`op`을 `source`(쿠키 또는 Bearer)로 보낸다. `account`가 `None`이면 `X-Account`가 없다.

    `account`가 목록이면 헤더를 그 수만큼 보낸다. `token=None`이면 세션이 없다.
    """
    method, template = op.split(" ", 1)
    session = req.who.token if token is _KEEP else token
    headers: list[tuple[str, str | bytes]] = [("Origin", origin), ("X-Client", "web")]
    cookies = [] if req.state_cookie is None else [f"{STATE_COOKIE}={req.state_cookie}"]
    if session is not None and source == "cookie":
        cookies.append(f"{SESSION_COOKIE}={session}")
    elif session is not None:
        headers.append(("Authorization", f"Bearer {session}"))
    if cookies:
        headers.append(("Cookie", "; ".join(cookies)))
    for value in account if isinstance(account, list) else [account]:
        if value is not None:
            headers.append((HEADER, value))
    kwargs: dict[str, Any] = {}
    payload = req.body if body is _KEEP else body
    if content is not None:
        headers.append(("Content-Type", "application/json"))
        kwargs["content"] = content
    elif payload is not None:
        kwargs["json"] = payload
    raw = [(k.encode(), v if isinstance(v, bytes) else v.encode("latin-1")) for k, v in headers]
    api.client.cookies.clear()
    try:
        r: httpx.Response = api.client.request(
            method, template.format(**(params or req.params)), headers=raw, **kwargs
        )
        return r
    finally:
        api.client.cookies.clear()


def wrong_values(own: str, other: str) -> dict[str, str | bytes | list[str]]:
    """세션 계정 `own`과 정확히 같지 않은 값들."""
    assert own.upper() != own, "글자가 하나도 없는 UUID"
    return {
        "other-account": other,
        "empty": "",
        "upper": own.upper(),
        "no-dashes": own.replace("-", ""),
        "braces": "{" + own + "}",
        "urn": f"urn:uuid:{own}",
        "leading-space": f" {own}",
        "trailing-space": f"{own} ",
        "one-char-short": own[:-1],
        "one-char-more": own + "0",
        "own-then-other": f"{own},{other}",
        "not-an-id": "me",
        "null-word": "null",
        "non-ascii": "계정".encode(),
        "very-long": own * 50,
        "sent-twice-both-wrong": [other, "me"],
        "sent-twice-own-first": [own, other],
        "sent-twice-own-last": [other, own],
        "sent-twice-both-own": [own, own],
        "sent-twice-own-and-empty": [own, ""],
        "sent-three-times-own": [own, own, own],
    }
