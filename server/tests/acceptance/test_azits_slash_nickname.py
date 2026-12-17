"""계약: `docs/architecture/contracts/azits.md` "`GET /azits/{nickname}`" 경로 `nickname` (#512).

- 경로 `nickname`은 `/azits/` 뒤의 경로 전체를 URL 디코딩한 문자열이다. `/`가 들어 있어도 된다
  (닉네임 규칙은 `/`를 허용한다). `/azits/a/b`와 `/azits/a%2Fb`의 `nickname`은 둘 다 `a/b`다.
- `/azits/`(빈 값)는 형식 틀림이다: `404 not_found`, 세션 조회 뒤 SQL 없음.
- 이 경로의 응답은 `/`가 들어 있어도 이 절의 규칙을 따른다.
  프레임워크 기본 `404`(`{"detail": ...}`)가 나오지 않는다.
- 요청 로그의 `route`는 늘 `/azits/{nickname}`이고 `nickname` 값이 로그에 없다.

세션 조회 경계는 `test_azits_not_found.py`와 같은 해석이다: `limit`이 틀린 요청(인증 뒤 곧 `400`)의
문장 목록을 세션 조회로 본다.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

import httpx
import pytest

# isort: split
from tests.acceptance.support import Factory, _auth_headers
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
    nickname_result,
)
from tests.acceptance.support_azits import AzWorld, azit, capture_texts, lookup_key, sql_texts
from tests.acceptance.support_lines import capture_lines

Y2026 = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)


def raw_get(api: AnswerApi, token: str | None, path: str) -> httpx.Response:
    """경로를 그대로 보낸다(`/`를 퍼센트 인코딩하지 않는 표기용)."""
    return api._keep(api.client.get(path, headers=_auth_headers(token, None)))


def slash_path(name: str) -> str:
    """`/azits/a/b` 표기: `/`는 그대로, 다른 글자는 퍼센트 인코딩."""
    return "/azits/" + quote(name, safe="/")


def encoded_path(name: str) -> str:
    """`/azits/a%2Fb` 표기."""
    return "/azits/" + quote(name, safe="")


class SW:
    def __init__(self, w: AzWorld, v: Person, o: Person, lone: Person) -> None:
        self.w, self.v, self.o, self.lone = w, v, o, lone

    @property
    def api(self) -> AnswerApi:
        return self.w.api


@pytest.fixture
async def sw(aapi: AnswerApi, make: Factory, auth_db: Any) -> SW:
    w = AzWorld(aapi, make, auth_db)
    tag = secrets.token_hex(3)
    v = w.person("보는")
    o = aapi.person(f"하나/둘{tag}")
    lone = aapi.person(f"혼자/{tag}/끝")
    await w.season("s", None, Y2026)
    await w.answer("s", 0, v)
    await w.answer("s", 1, o)
    return SW(w, v, o, lone)


def nick(p: Person) -> str:
    assert p.nickname is not None
    return p.nickname


def ref_404(sw: SW) -> httpx.Response:
    """계약 404의 기준(형식이 맞는, 없는 닉네임)."""
    r = azit(sw.api, sw.v.token, "없는이름" + secrets.token_hex(3))
    assert_error(r, 404, "not_found")
    return r


def test_a_nickname_with_a_slash_passes_the_nickname_rules() -> None:
    for name in ("a/b", "하나/둘", "/앞", "뒤/", "a//b"):
        assert nickname_result(name) == name
        assert lookup_key(name) == name.lower()


async def test_the_owner_with_a_slash_nickname_was_saved_as_written(sw: SW) -> None:
    assert "/" in nick(sw.o)
    r = sw.api.get_profile(sw.o.token)
    assert r.status_code == 200, r.text
    assert r.json()["nickname"] == nick(sw.o)


async def test_slash_and_percent_encoded_spellings_open_the_same_azit(sw: SW) -> None:
    name = nick(sw.o)
    plain = raw_get(sw.api, sw.v.token, slash_path(name))
    encoded = raw_get(sw.api, sw.v.token, encoded_path(name))
    assert plain.status_code == 200, plain.text
    assert encoded.status_code == 200, encoded.text
    assert plain.json() == encoded.json()
    body = plain.json()
    assert body["nickname"] == name
    assert [s["title"] for s in body["seasons"]] == [sw.w.seasons["s"].title]


async def test_a_slash_nickname_variant_in_case_and_width_opens_the_same_azit(sw: SW) -> None:
    name = nick(sw.o)
    base = raw_get(sw.api, sw.v.token, slash_path(name))
    for variant in (name.upper(), name.replace("/", chr(0xFF0F)), " " + name + " "):
        r = raw_get(sw.api, sw.v.token, slash_path(variant))
        assert r.status_code == 200, (variant, r.text)
        assert r.json() == base.json(), variant


async def test_a_slash_nickname_without_a_joint_season_is_the_contract_404(sw: SW) -> None:
    ref = ref_404(sw)
    for path in (slash_path(nick(sw.lone)), encoded_path(nick(sw.lone))):
        r = raw_get(sw.api, sw.v.token, path)
        assert_error(r, 404, "not_found")
        assert comparable(r) == comparable(ref), path


@pytest.mark.parametrize(
    "name",
    [
        pytest.param("a/b", id="a-slash-b"),
        pytest.param("없는/이름/셋", id="two-slashes"),
        pytest.param("끝이/", id="trailing-slash"),
        pytest.param("a//b", id="double-slash"),
    ],
)
async def test_an_unknown_slash_nickname_is_the_same_404_in_both_spellings(
    sw: SW, name: str
) -> None:
    ref = ref_404(sw)
    for path in (slash_path(name), encoded_path(name)):
        r = raw_get(sw.api, sw.v.token, path)
        assert_error(r, 404, "not_found")
        assert "detail" not in r.text
        assert comparable(r) == comparable(ref), path


async def test_my_own_slash_nickname_is_the_contract_404(sw: SW) -> None:
    ref = ref_404(sw)
    for path in (slash_path(nick(sw.lone)), encoded_path(nick(sw.lone))):
        r = raw_get(sw.api, sw.lone.token, path)
        assert comparable(r) == comparable(ref), path


async def test_the_empty_path_is_404_not_found_like_other_404s(sw: SW) -> None:
    ref = ref_404(sw)
    r = raw_get(sw.api, sw.v.token, "/azits/")
    assert_error(r, 404, "not_found")
    assert "detail" not in r.text
    assert comparable(r) == comparable(ref)


async def test_the_empty_path_without_a_token_is_401(sw: SW) -> None:
    assert_unauthorized(raw_get(sw.api, None, "/azits/"))
    assert_unauthorized(raw_get(sw.api, None, slash_path("a/b")))


async def test_the_empty_path_runs_no_sql_after_the_session_lookup(sw: SW) -> None:
    bad, auth_only = capture_texts(
        lambda: raw_get(sw.api, sw.v.token, encoded_path(nick(sw.o)) + "?limit=0")
    )
    assert_error(bad, 400, "invalid_limit")
    r, captured = capture_texts(lambda: raw_get(sw.api, sw.v.token, "/azits/"))
    assert_error(r, 404, "not_found")
    assert sql_texts(captured) == sql_texts(auth_only)


async def test_limit_and_cursor_checks_come_first_for_slash_paths(sw: SW) -> None:
    for path in ("/azits/", slash_path("a/b"), slash_path(nick(sw.o))):
        assert_error(raw_get(sw.api, sw.v.token, path + "?limit=0"), 400, "invalid_limit")
        assert_error(raw_get(sw.api, sw.v.token, path + "?cursor="), 400, "invalid_cursor")


async def test_well_formed_slash_404_and_200_run_the_same_sql_statements(sw: SW) -> None:
    calls = {
        "200-slash": slash_path(nick(sw.o)),
        "200-encoded": encoded_path(nick(sw.o)),
        "404-no-joint": slash_path(nick(sw.lone)),
        "404-unknown-slash": slash_path("a/b"),
        "404-unknown-encoded": encoded_path("a/b"),
        "404-plain-unknown": encoded_path("없는이름" + secrets.token_hex(3)),
    }
    lists: dict[str, list[str]] = {}
    for case, path in calls.items():

        def call(path: str = path) -> httpx.Response:
            return raw_get(sw.api, sw.v.token, path)

        r, captured = capture_texts(call)
        assert r.status_code == (200 if case.startswith("200") else 404), (case, r.text)
        lists[case] = sql_texts(captured)
    reference = lists["200-slash"]
    assert reference
    assert {c: t for c, t in lists.items() if t != reference} == {}


async def test_logs_use_the_route_template_and_have_no_slash_nickname(sw: SW) -> None:
    paths = [
        slash_path(nick(sw.o)),
        encoded_path(nick(sw.o)),
        slash_path(nick(sw.lone)),
        slash_path("모르는/이름"),
        "/azits/",
    ]
    with capture_lines() as cap:
        statuses = [raw_get(sw.api, sw.v.token, p).status_code for p in paths]
    assert statuses == [200, 200, 404, 404, 404]
    requests = cap.requests()
    assert [d["route"] for d in requests] == ["/azits/{nickname}"] * len(paths), requests
    forbidden: set[str] = set()
    for name in (nick(sw.o), nick(sw.lone), "모르는/이름"):
        forbidden |= {name, quote(name, safe=""), quote(name, safe="/")}
        forbidden |= {part for part in name.split("/") if len(part) >= 2}
    found: list[str] = []
    for ln in cap.lines():
        whole = ln.text + "\n" + ln.message
        found.extend(f for f in forbidden if f in whole)
    assert found == [], found
    assert cap.events() == []
