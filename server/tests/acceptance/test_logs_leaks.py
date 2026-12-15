"""계약: `contracts/events-and-logs.md` "넣지 않는 값 (모든 줄, 모든 등급)".

표식 값을 넣고 성공·실패 요청을 두루 보낸 뒤, 그 동안 생긴 모든 레코드의 `format_record` 결과와
`record.getMessage()`에서 표식을 찾는다.

1. 번호 원문(모든 형식), 인증번호, 세션 토큰(Bearer·쿠키), `X-Origin-Secret` 값
2. 답 본문, 닉네임(처음 짓기 `POST /me/profile`, 바꾸기 `PUT /me/nickname` 200 모두),
   시즌 제목·테마·질문 글
3. 초대 코드(정규형, 보여주는 형, 경로에 넣은 형)
4. `X-Forwarded-For` 값, 연결 주소(테스트 클라이언트의 `testclient`), `User-Agent`
5. 계정 id, 답 id, 질문 id (세션 id는 응답에 나오지 않아 테스트가 알 수 없다)
6. 요청 경로 원문, 쿼리 문자열
- 시즌 id는 이벤트 줄의 `season_id` 값으로만 나온다.

인증번호(숫자 6자리)는 우연히 겹칠 수 있는 무작위 값(`time`, `request_id`, `duration_ms`,
`season_id`)을 뺀 줄에서 숫자 경계로 찾는다. 예외 메시지(7)는 `test_logs_server_errors.py`가 본다.
"""

from __future__ import annotations

import json
import logging
import re
import secrets
from typing import Any

# isort: split
from tests.acceptance.support import (
    INVITE_ALPHABET,
    CodeFactory,
    phone_leak_forms,
    wrong_code,
)
from tests.acceptance.support_lines import Line, LogsAppFactory, capture_lines, token
from tests.acceptance.support_log_leaks import int_code_leaks
from tests.acceptance.support_origin_secret import guard, new_secret

RANDOM_KEYS = ("time", "request_id", "duration_ms", "season_id")
EXPECTED_EVENTS = {
    "otp_requested",
    "login_succeeded",
    "nickname_set",
    "season_created",
    "invite_opened",
    "answer_written",
    "answer_edited",
    "answer_deleted",
    "account_deleted",
}


def marked_invite_code() -> str:
    """16진수 글자가 아닌 글자가 들어 있는 정규형 초대 코드(우연한 겹침을 줄인다)."""
    while True:
        code = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
        if any(c not in "0123456789ABCDEF" for c in code):
            return code


def ip() -> str:
    return f"203.0.113.{secrets.randbelow(200) + 20}"


def without_random(ln: Line) -> str:
    rest = {k: v for k, v in ln.data.items() if k not in RANDOM_KEYS}
    return json.dumps(rest, ensure_ascii=False) + "\n" + ln.message


def test_no_line_carries_personal_data_ids_codes_paths_or_request_headers(
    logs_app_factory: LogsAppFactory,
) -> None:
    secret = new_secret()
    canonical = marked_invite_code()
    display = f"{canonical[:4]}-{canonical[4:]}"
    path_code = display.lower()
    w = logs_app_factory(origin_secret=secret, invite_code_factory=CodeFactory([canonical]))
    guard(w, secret)
    forwarded = f"{ip()}, 198.51.100.{secrets.randbelow(200) + 20}"
    agent = token("agent-")
    w.client.headers["X-Forwarded-For"] = forwarded
    w.client.headers["User-Agent"] = agent
    w.client.headers["X-Real-IP"] = forwarded.split(",")[0]

    nick_owner, nick_member = "닉" + secrets.token_hex(4), "넥" + secrets.token_hex(4)
    nick_renamed = "낙" + secrets.token_hex(4)
    title, theme = token("title-"), token("theme-")
    q1, q2, q3 = token("q1-") + "?", token("q2-") + "?", token("q3-") + "?"
    bodies = [token("body-") for _ in range(5)]
    path_mark, query_mark, bad_token = token("path"), token("query"), token("badtok")

    with capture_lines() as cap:
        owner = w.person(nick_owner)
        season = w.new_season(
            owner,
            [q1, {"text": q2, "answer_phase": "after_reveal"}, q3],
            title=title,
            theme=theme,
        )
        assert season["invite_code"] == display
        qid1, qid2, qid3 = (q["id"] for q in season["questions"])
        member = w.web_login(nickname=nick_member)
        renamed = w.put_nickname(owner.token, {"nickname": nick_renamed})
        assert renamed.status_code == 200, renamed.text

        assert w.send("GET", f"/invites/{path_code}").status_code == 200
        invited = w.invite(display, headers={"Authorization": f"Bearer {owner.token}"})
        assert invited.status_code == 200
        assert w.send("GET", f"/invites/{canonical}", cookie=member.token).status_code == 200

        r = w.send(
            "POST",
            f"/invites/{path_code}/answers",
            cookie=member.token,
            json={"question_id": qid1, "body": bodies[0]},
        )
        assert r.status_code == 201, r.text
        member_answer = r.json()["answer"]["id"]
        owner_answer = w.answer(owner, display, qid1, bodies[1])["id"]
        # 지울 답 말고 보이는 답 하나를 더 둔다(12-15 #420: 마지막 보이는 답 `DELETE`는 `409`).
        w.answer(owner, display, qid3, bodies[4])
        patched = w.send(
            "PATCH", f"/answers/{member_answer}", cookie=member.token, json={"body": bodies[2]}
        )
        assert patched.status_code == 200, patched.text
        assert w.delete_answer(owner.token, owner_answer).status_code == 204

        w.summary(owner.token, display)
        w.answers_page(owner.token, display, query=f"limit=5&zz={query_mark}")
        w.client.get(f"/no-such-{path_mark}?q={query_mark}")
        w.me(bad_token)
        w.send("GET", "/auth/me", cookie=bad_token)
        w.put_nickname(owner.token, {"nickname": nick_member})  # 409
        w.post_answer(owner.token, path_code, {"question_id": qid2, "body": bodies[3]})  # 409
        w.verify(owner.phone, wrong_code(w.sender.codes()[0]))  # 400
        w.delete_me(member)

    lines = cap.lines()
    seen_events = {ln.data["event"] for ln in lines if ln.kind == "event"}
    assert seen_events >= EXPECTED_EVENTS, sorted(EXPECTED_EVENTS - seen_events)
    first_times = sorted(e["first_time"] for e in cap.events("nickname_set"))
    assert first_times == [False, True, True], "처음 짓기 201 두 번과 바꾸기 200 한 번"

    plain = [
        *phone_leak_forms(owner.phone),
        *phone_leak_forms(member.phone),
        owner.token,
        member.token,
        bad_token,
        secret,
        *bodies,
        nick_owner,
        nick_member,
        nick_renamed,
        title,
        theme,
        q1.rstrip("?"),
        q2.rstrip("?"),
        q3.rstrip("?"),
        canonical,
        display,
        path_code,
        canonical.lower(),
        forwarded,
        *(part.strip() for part in forwarded.split(",")),
        "testclient",
        agent,
        owner.user_id,
        member.user_id,
        member_answer,
        owner_answer,
        qid1,
        qid2,
        path_mark,
        query_mark,
    ]
    codes = w.sender.codes()
    assert len(codes) >= 3
    code_patterns = [re.compile(rf"(?<![0-9]){c}(?![0-9])") for c in codes]

    found: list[str] = []
    for ln in lines:
        whole = ln.text + "\n" + ln.message
        found.extend(f"{ln.data['logger']}: {s!r}" for s in plain if s in whole)
        scrubbed = without_random(ln)
        found.extend(
            f"{ln.data['logger']}: code" for p in code_patterns if p.search(scrubbed) is not None
        )
        found.extend(_season_id_leaks(ln, season["id"]))
    assert found == [], found


def _season_id_leaks(ln: Line, season_id: str) -> list[str]:
    """시즌 id는 이벤트 줄의 `season_id` 값으로만."""
    if ln.kind == "event":
        rest: dict[str, Any] = {k: v for k, v in ln.data.items() if k != "season_id"}
        outside = json.dumps(rest, ensure_ascii=False) + "\n" + ln.message
    else:
        outside = ln.text + "\n" + ln.message
    return [f"{ln.data['logger']}: season_id outside event"] if season_id in outside else []


def test_request_line_status_and_duration_are_not_taken_for_an_int_code(
    logs_app_factory: LogsAppFactory,
) -> None:
    """검사 도구 확인(#80): 요청 로그의 `status`·`duration_ms`(계약상 정수)가 인증번호와 같은
    수여도 정수 누출 검사(`support_log_leaks`)가 오탐하지 않는다. 예: 인증번호 `000200`과
    `200` 응답.
    """
    w = logs_app_factory()
    with capture_lines() as cap:
        rs = [w.client.get("/auth/me"), w.client.get("/health/db"), w.client.get("/no-such")]
    request_lines = [ln for ln in cap.lines() if ln.kind == "request"]
    assert len(request_lines) == len(rs)
    for ln in request_lines:
        codes = [f"{ln.data['status']:06d}", f"{ln.data['duration_ms']:06d}"]
        assert int_code_leaks([ln.record], codes) == [], (ln.text, codes)
    # 같은 정수를 다른 키로 남긴 레코드는 여전히 잡는다.
    first = request_lines[0]
    probe = logging.LogRecord("app.requests", logging.INFO, "p.py", 1, "request", None, None)
    probe.zz_leak = {"otp": first.data["status"]}
    assert int_code_leaks([probe], [f"{first.data['status']:06d}"]) != []
