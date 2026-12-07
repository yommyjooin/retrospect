"""웹 세션(#80) 구현 세부: 인수 테스트가 느슨하게 보는 쿠키 헤더 글자와 미들웨어 경계."""

from __future__ import annotations

from fastapi import FastAPI, Response
from fastapi.testclient import TestClient

from app.features.auth.web_session import clear_session_cookie, set_session_cookie
from app.main import _tokens, _WebHeaders


def test_cookie_headers_are_written_exactly_as_decided() -> None:
    # 인수 테스트는 SameSite 값을 대소문자 무시로 보고 따옴표 빈 값도 받는다. 결정은 글자 그대로다.
    issued = Response()
    set_session_cookie(issued, "tok_en-1", 2592000)
    cleared = Response()
    clear_session_cookie(cleared)
    assert issued.headers.getlist("set-cookie") == [
        "__Host-session=tok_en-1; Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict"
    ]
    assert cleared.headers.getlist("set-cookie") == [
        "__Host-session=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict"
    ]


def test_header_tokens_split_lines_trim_and_drop_empty() -> None:
    assert _tokens(["Origin, ,Accept", " X-Client ", ""]) == {"origin", "accept", "x-client"}


def _app(vary: str | None) -> TestClient:
    inner = FastAPI()

    @inner.get("/x")
    async def x() -> Response:
        return Response(headers={"Vary": vary} if vary else None)

    return TestClient(_WebHeaders(inner, frozenset({"https://a.example"})))


def test_vary_origin_is_added_once_after_an_existing_vary() -> None:
    r = _app("Accept-Encoding").get("/x", headers={"Origin": "https://a.example"})
    assert r.headers.get_list("vary") == ["Accept-Encoding, Origin"]
    r = _app("origin").get("/x", headers={"Origin": "https://a.example"})
    assert r.headers.get_list("vary") == ["origin"]


def test_a_preflight_for_a_method_outside_the_list_is_400_without_no_store() -> None:
    client = _app(None)
    r = client.options(
        "/x", headers={"Origin": "https://a.example", "Access-Control-Request-Method": "TRACE"}
    )
    assert r.status_code == 400
    assert r.content == b""
    assert "cache-control" not in r.headers
    assert "access-control-allow-methods" not in r.headers
