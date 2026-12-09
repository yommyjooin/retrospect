"""계약: `contracts/client-reports.md` "절대 일어나면 안 되는 것", "남기는 값",
"IP 키"(IP 키와 IP 원문은 로그·응답에 나오지 않는다), `contracts/events-and-logs.md` "넣지 않는 값".

받은 값 중 "남기는 값" 밖의 것, IP·IP 키·User-Agent 원문, 받은 본문의 다른 키는 어느 줄에도 없다.
표식을 모든 자리에 넣고 이 요청으로 생긴 모든 줄(`format_record` 결과와 `record.getMessage()`),
그리고 응답(헤더·본문)에서 찾는다.
"""

from __future__ import annotations

import secrets

# isort: split
from tests.acceptance.support_client_reports import (
    ReportsApp,
    assert_204,
    client_lines,
    error_item,
    iter_texts,
    page_view,
    report,
    vital,
)
from tests.acceptance.support_lines import capture_lines, token


def code8() -> str:
    while True:
        c = "".join(secrets.choice("ABCDEFGHJKMNPQRSTVWXYZ23456789") for _ in range(8))
        if any(ch.isdigit() for ch in c) and any(ch.isalpha() for ch in c):
            return c


def test_no_received_value_outside_the_kept_values_reaches_any_line_or_the_response(
    reports: ReportsApp,
) -> None:
    marks = {k: token(k) for k in ("top", "item", "build", "plat", "route", "apir", "rid", "src")}
    code = code8()
    dashed = f"{code[:4]}-{code[4:]}"
    phone = "010" + "".join(secrets.choice("0123456789") for _ in range(8))
    bearer = token("tok") + "Z9"
    body = report(
        page_view(marks["route"]),
        {**vital(), "extra": marks["item"]},
        error_item(
            "api",
            message=f"fail {phone} {dashed} {code.lower()} Bearer {bearer} /i/{code}",
            stack=f"at https://evil.example/{marks['src']}/x.js:1:2\nat https://retro.example.com/i/{code}:3:4",
            api_route=f"/invites/{code}/answers",
            status=503,
            request_id=marks["rid"],
        ),
        {"type": "error", "route": "/", "source": marks["src"]},  # 버려지는 항목
        platform=marks["plat"],
        build=marks["build"] + "/bad",
        signed_in=marks["top"],
        unknown_top=marks["top"],
    )
    ip = "203.0.113.177"
    v6 = "2001:db8:abcd:1234::99"
    ua = f"Mozilla/5.0 {marks['item']}UA"
    forbidden = [*marks.values(), code, code.lower(), dashed, phone, bearer, ip, "2001:db8:abcd"]
    with capture_lines() as cap:
        r1 = reports.post(body, ip=f"{ip}, 198.51.100.200", user_agent=ua)
        r2 = reports.post(body, ip=v6, user_agent=ua)
        texts = list(iter_texts(cap))
        lines = client_lines(cap)
    assert_204(r1)
    assert_204(r2)
    assert len(lines) == 6  # 요청마다 page_view, web_vital, client_error
    assert texts
    joined = "\n".join(texts)
    for value in forbidden:
        assert value not in joined, value
        for r in (r1, r2):
            assert value not in str(r.headers) and value not in r.text, value
    assert "198.51.100.200" not in joined
    for d in lines:
        assert d["route"] == "unknown" or d["log_kind"] != "page_view"
        assert d["platform"] == "other" and d["build"] == "unknown" and d["signed_in"] is None
        if d["log_kind"] == "client_error":
            assert d["api_route"] == "unknown"
            assert "api_request_id" not in d
