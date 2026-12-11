"""계약: `docs/architecture/contracts/diary.md` `GET /me/diary`
인증·검사 순서·페이지 나누기·쿼리 수.

- 인증 순서: 준비 안 됨 503 → CSRF 403 → 401 → naive `clock` 503 → 세션 조회. 그 뒤 `limit`
  `400 invalid_limit` → `cursor` `400 invalid_cursor`.
- `limit`(기본 20, 1~50)은 시즌 묶음의 수다. 한 묶음은 두 페이지로 나뉘지 않는다.
- `next_cursor`: 뒤에 묶음이 남아 있으면 문자열, 없으면 `null`(정확히 `limit`개로 끝나면 `null`).
- 커서는 위치(지운 시즌인지, `reveal_at`, 시즌 `id`)만 담는다. 다른 계정의 커서는 그 요청의 목록에서
  같은 위치 다음부터. 다른 엔드포인트(`GET /seasons`, `GET /invites/{code}/answers`)의 커서는
  `400 invalid_cursor`(0382506).
- 이어 받는 사이 내 답이 모두 지워진 묶음은 뒤 페이지에 없다. 받은 묶음은 다시 오지 않고,
  끝까지 묶음이었던 시즌은 빠지지 않는다.
- 쿼리 수: 성공 요청에 4개 이하, 묶음·답 수와 상관없다.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import uuid
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import quote

import httpx
import pytest

# isort: split
from tests.acceptance.support import (
    AUTH_T0,
    SERVER_DIR,
    Factory,
    FakeClock,
    phone_leak_forms,
    tables_renamed,
)
from tests.acceptance.support_answers import (
    BEFORE,
    AnswerApi,
    AnswerAppFactory,
    Person,
    assert_error,
    assert_unauthorized,
)
from tests.acceptance.support_diary import (
    Book,
    SeasonSpec,
    add_season,
    delete_all_answers_of,
    diary,
    diary_all,
    diary_ok,
    diary_pages,
    expected_answer_ids,
    expected_season_ids,
    others,
    put_answer,
)
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_web import WebApi

T0 = AUTH_T0
DAY = timedelta(days=1)
SEC = timedelta(seconds=1)
CAP_DIARY = 4


@pytest.fixture
def me(aapi: AnswerApi) -> Person:
    return aapi.person(f"쪽나{uuid.uuid4().hex[:6]}")


async def fill(
    make: Factory,
    engine: Any,
    me: Person,
    *,
    live: int,
    deleted: int,
    answers_per_season: int = 1,
    book: Book | None = None,
) -> Book:
    """내 답이 있는 시즌을 만든다. 공개일은 셋씩 같다(같은 공개일 묶음 안에서 페이지가 끊긴다)."""
    book = book if book is not None else Book()
    [owner] = await others(engine, 1, T0)
    for i in range(live + deleted):
        is_deleted = i >= live
        spec = await add_season(
            make,
            book,
            owner,
            reveal_at=T0 + ((i % live if not is_deleted else i) // 3 - 4) * DAY,
            phases=[BEFORE] * answers_per_season,
            deleted_at=T0 if is_deleted else None,
        )
        for q in range(answers_per_season):
            await put_answer(engine, spec, q, me, created_at=T0 - DAY)
    return book


def ids(seasons: list[dict[str, Any]]) -> list[str]:
    return [s["id"] for s in seasons]


# ================================================================ 인증과 검사 순서


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer", id="bearer-without-token"),
        pytest.param("Bearer unknown-token-unknown-token", id="unknown-token"),
    ],
)
@pytest.mark.parametrize(
    "query",
    [
        pytest.param("", id="no-query"),
        pytest.param("limit=0", id="bad-limit"),
        pytest.param("cursor=", id="bad-cursor"),
        pytest.param("limit=abc&cursor=zzz", id="both"),
        pytest.param("limit=5&limit=5", id="limit-twice"),
    ],
)
def test_without_a_valid_login_the_diary_is_401_before_limit_and_cursor_checks(
    aapi: AnswerApi, authorization: str | None, query: str
) -> None:
    assert_unauthorized(diary(aapi, None, authorization=authorization, query=query))


def test_a_logged_out_session_is_401_even_with_a_bad_limit(aapi: AnswerApi, me: Person) -> None:
    assert aapi.logout(me.token).status_code == 204
    assert_unauthorized(diary(aapi, me.token, limit="0", cursor=""))


def test_an_expired_session_is_401(aapi: AnswerApi, clock: FakeClock, me: Person) -> None:
    clock.advance(400 * DAY)
    assert_unauthorized(diary(aapi, me.token))


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_with_a_naive_clock_a_token_makes_the_diary_503_before_limit_and_cursor(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, me: Person
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_error(diary(naive, me.token), 503, "unavailable")
    assert_error(diary(naive, me.token, limit="0", cursor=""), 503, "unavailable")
    assert_error(diary(naive, "unknownTokenUnknownToken0123"), 503, "unavailable")
    assert_unauthorized(diary(naive, None, limit="0"))


_UNREADY_CHILD = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
bearer = {"Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789"}
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    calls = {
        "health": lambda: client.get("/health"),
        "bearer": lambda: client.get("/me/diary", headers=bearer),
        "no_header": lambda: client.get("/me/diary"),
        "basic": lambda: client.get("/me/diary", headers={"Authorization": "Basic eDp5"}),
        "bad_limit": lambda: client.get("/me/diary?limit=0", headers=bearer),
        "bad_cursor": lambda: client.get("/me/diary?cursor=", headers=bearer),
        "cookie": lambda: client.get(
            "/me/diary", headers={"Cookie": "__Host-session=abcdefghijklmnop0123456789"}
        ),
    }
    for name, call in calls.items():
        r = call()
        out[name] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""

UNREADY_ENVS: dict[str, dict[str, str | None]] = {
    "no-database-url": {"DATABASE_URL": None},
    "bad-database-url": {"DATABASE_URL": "not-a-database-url"},
    "broken-aead-keyset": {"PHONE_AEAD_KEYSET": "{not json"},
    "no-keysets": {"PHONE_AEAD_KEYSET": None, "PHONE_MAC_KEYSET": None},
}


@pytest.mark.parametrize("changes", list(UNREADY_ENVS.values()), ids=list(UNREADY_ENVS))
def test_when_startup_could_not_prepare_the_diary_is_503_before_401_limit_and_cursor(
    migrated: str, changes: dict[str, str | None]
) -> None:
    env = dict(os.environ)
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _UNREADY_CHILD],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result = json.loads(line.removeprefix("RESULT:"))
    assert result["health"]["status"] == 200
    for name in ("bearer", "no_header", "basic", "bad_limit", "bad_cursor", "cookie"):
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name


@pytest.mark.parametrize(
    ("origin", "x_client"),
    [
        pytest.param(None, None, id="no-origin-no-x-client"),
        pytest.param("https://evil.example.com", None, id="foreign-origin"),
        pytest.param(None, "web", id="x-client-only"),
    ],
)
async def test_a_web_session_cookie_gets_the_diary_without_a_csrf_check(
    web: WebApi, make: Factory, auth_db: Any, origin: str | None, x_client: str | None
) -> None:
    # ce1fab5: GET이라 CSRF 검사가 들지 않는다(`403`이 없다).
    me = web.web_login(nickname=f"웹나{uuid.uuid4().hex[:6]}")
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    spec = await add_season(make, book, owner, reveal_at=T0 + DAY)
    aid = await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    r = web.send("GET", "/me/diary", cookie=me.token, origin=origin, x_client=x_client)
    assert r.status_code == 200, r.text
    body = r.json()
    assert [[a["id"] for a in s["answers"]] for s in body["seasons"]] == [[aid]]
    assert body["next_cursor"] is None
    bad = web.send("GET", "/me/diary?limit=0", cookie=me.token, origin=origin, x_client=x_client)
    assert_error(bad, 400, "invalid_limit")


def test_an_unknown_web_session_cookie_is_401(web: WebApi) -> None:
    cookie = "unknownCookieValue0123456789"
    r = web.send("GET", "/me/diary", cookie=cookie, origin=None, x_client=None)
    assert r.status_code == 401, r.text
    assert r.json() == {"error": "unauthorized"}


async def test_a_database_error_makes_the_diary_503_and_without_a_header_401(
    aapi: AnswerApi, auth_db: Any, me: Person
) -> None:
    async with tables_renamed(auth_db):
        with_token = diary(aapi, me.token)
        bad_limit = diary(aapi, me.token, limit="0")
        no_header = diary(aapi, None)
    assert_error(with_token, 503, "unavailable")
    assert_error(bad_limit, 503, "unavailable")
    assert_unauthorized(no_header)
    assert diary_ok(aapi, me) == {"seasons": [], "next_cursor": None}


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("0", id="zero"),
        pytest.param("51", id="51"),
        pytest.param("", id="empty"),
        pytest.param("-1", id="minus-1"),
        pytest.param("1.0", id="decimal"),
        pytest.param("+5", id="plus"),
        pytest.param(" 5", id="leading-space"),
        pytest.param("5 ", id="trailing-space"),
        pytest.param("five", id="word"),
        pytest.param("00", id="zero-zero"),
        pytest.param("051", id="leading-zero-51"),
        pytest.param("100", id="100"),
        pytest.param(chr(0xFF15), id="fullwidth-digit"),
        pytest.param("99999999999999999999999", id="huge"),
    ],
)
def test_a_limit_that_is_not_1_to_50_in_ascii_digits_is_invalid_limit(
    aapi: AnswerApi, me: Person, value: str
) -> None:
    assert_error(diary(aapi, me.token, limit=value), 400, "invalid_limit")


@pytest.mark.parametrize(
    "query",
    [
        pytest.param("limit=5&limit=5", id="same-twice"),
        pytest.param("limit=5&limit=6", id="different-twice"),
        pytest.param("limit=&limit=5", id="empty-then-valid"),
    ],
)
def test_a_limit_given_twice_is_invalid_limit(aapi: AnswerApi, me: Person, query: str) -> None:
    assert_error(diary(aapi, me.token, query=query), 400, "invalid_limit")


def test_a_bad_limit_is_reported_before_a_bad_cursor(aapi: AnswerApi, me: Person) -> None:
    assert_error(diary(aapi, me.token, limit="0", cursor=""), 400, "invalid_limit")
    assert_error(diary(aapi, me.token, limit="51", cursor="A" * 201), 400, "invalid_limit")
    assert_error(diary(aapi, me.token, query="limit=-1&cursor=&cursor="), 400, "invalid_limit")


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("", id="empty"),
        pytest.param("A" * 201, id="201-chars"),
        pytest.param("A" * 1000, id="1000-chars"),
    ],
)
def test_an_empty_or_too_long_cursor_is_invalid_cursor(
    aapi: AnswerApi, me: Person, value: str
) -> None:
    assert_error(diary(aapi, me.token, cursor=value), 400, "invalid_cursor")
    assert_error(diary(aapi, me.token, limit="50", cursor=value), 400, "invalid_cursor")


async def test_a_cursor_given_twice_is_invalid_cursor(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    await fill(make, auth_db, me, live=4, deleted=0)
    c1 = diary_ok(aapi, me, limit=1)["next_cursor"]
    c2 = diary_ok(aapi, me, limit=2)["next_cursor"]
    assert c1 is not None and c2 is not None
    for a, b in ((c1, c1), (c1, c2)):
        q = f"cursor={quote(a, safe='')}&cursor={quote(b, safe='')}"
        assert_error(diary(aapi, me.token, query=q), 400, "invalid_cursor")


async def test_a_cursor_from_get_seasons_is_invalid_cursor(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    await fill(make, auth_db, me, live=4, deleted=0)
    for _ in range(3):
        aapi.new_season(me, ["질문"])
    page = aapi.seasons_page(me.token, limit=1)
    cursor = page["next_cursor"]
    assert cursor is not None
    assert_error(diary(aapi, me.token, cursor=cursor), 400, "invalid_cursor")
    assert_error(diary(aapi, me.token, cursor=cursor, limit=50), 400, "invalid_cursor")


async def test_a_cursor_from_the_answer_list_is_invalid_cursor(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    await fill(make, auth_db, me, live=4, deleted=0)
    season = aapi.new_season(me, ["하나", "둘", "셋"])
    code = season["invite_code"]
    for q in season["questions"]:
        aapi.answer(me, code, q["id"], "내 답")
    cursor = aapi.answers_ok(me, code, limit=1)["next_cursor"]
    assert cursor is not None
    assert_error(diary(aapi, me.token, cursor=cursor), 400, "invalid_cursor")


async def test_a_diary_cursor_is_not_rejected_by_this_endpoint_and_errors_have_one_key(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    await fill(make, auth_db, me, live=3, deleted=0)
    cursor = diary_ok(aapi, me, limit=1)["next_cursor"]
    assert cursor is not None
    assert diary(aapi, me.token, cursor=cursor).status_code == 200
    r = diary(aapi, me.token, cursor="")
    assert r.json() == {"error": "invalid_cursor"}


# ================================================================ limit 값


@pytest.mark.parametrize(
    ("n", "first_len", "has_next"),
    [
        pytest.param(19, 19, False, id="19"),
        pytest.param(20, 20, False, id="20"),
        pytest.param(21, 20, True, id="21"),
    ],
)
async def test_the_default_limit_is_20_bundles(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, n: int, first_len: int, has_next: bool
) -> None:
    book = await fill(make, auth_db, me, live=n, deleted=0)
    page = diary_ok(aapi, me)
    assert ids(page["seasons"]) == expected_season_ids(book, me.user_id)[:first_len]
    assert (page["next_cursor"] is not None) is has_next


@pytest.mark.parametrize(
    ("limit", "n"),
    [
        pytest.param("1", 1, id="1"),
        pytest.param("50", 50, id="50"),
        pytest.param("05", 5, id="leading-zero"),
        pytest.param("050", 50, id="leading-zero-50"),
    ],
)
async def test_limit_1_to_50_is_accepted(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, limit: str, n: int
) -> None:
    book = await fill(make, auth_db, me, live=47, deleted=4)
    page = diary_ok(aapi, me, limit=limit)
    assert ids(page["seasons"]) == expected_season_ids(book, me.user_id)[:n]
    assert page["next_cursor"] is not None


async def test_limit_counts_bundles_not_answers(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = await fill(make, auth_db, me, live=3, deleted=1, answers_per_season=10)
    pages = diary_pages(aapi, me, limit=1)
    assert [len(p) for p in pages] == [1, 1, 1, 1]
    for page in pages:
        [bundle] = page
        spec = book.seasons[bundle["id"]]
        assert [a["id"] for a in bundle["answers"]] == expected_answer_ids(spec, me.user_id)
        assert len(bundle["answers"]) == 10


# ================================================================ next_cursor


@pytest.mark.parametrize("limit", [1, 4, 12], ids=["limit-1", "limit-4", "limit-12"])
async def test_next_cursor_is_null_when_the_last_page_ends_exactly_at_limit(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, limit: int
) -> None:
    book = await fill(make, auth_db, me, live=9, deleted=3)
    pages = diary_pages(aapi, me, limit=limit)
    assert len(pages) == 12 // limit, "빈 다음 페이지를 만들지 않는다"
    assert all(len(p) == limit for p in pages)
    assert [s["id"] for p in pages for s in p] == expected_season_ids(book, me.user_id)


@pytest.mark.parametrize("limit", [2, 5, 7, 11], ids=["limit-2", "limit-5", "limit-7", "limit-11"])
async def test_pages_follow_the_order_and_only_the_short_last_page_has_null_cursor(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, limit: int
) -> None:
    book = await fill(make, auth_db, me, live=9, deleted=4)
    pages = diary_pages(aapi, me, limit=limit)
    assert all(len(p) == limit for p in pages[:-1])
    assert 1 <= len(pages[-1]) <= limit
    assert [s["id"] for p in pages for s in p] == expected_season_ids(book, me.user_id)


@pytest.mark.parametrize("limit", [1, 2, 3, 4, 5], ids=[f"limit-{n}" for n in range(1, 6)])
async def test_a_page_boundary_between_live_and_deleted_bundles_keeps_the_order(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person, limit: int
) -> None:
    # 지운 시즌 묶음의 공개일이 지운 시즌 아닌 묶음보다 늦다(정렬이 reveal_at만 보면 섞인다).
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    for r in (T0 - 3 * DAY, T0 - 3 * DAY, T0 - 2 * DAY, T0 - 5 * DAY):
        spec = await add_season(make, book, owner, reveal_at=r)
        await put_answer(auth_db, spec, 0, me, created_at=T0 - DAY)
    for r in (T0 + 30 * DAY, T0 - 100 * DAY, T0 + 30 * DAY):
        spec = await add_season(make, book, owner, reveal_at=r, deleted_at=T0)
        await put_answer(auth_db, spec, 0, me, created_at=T0 - DAY)
    expected = expected_season_ids(book, me.user_id)
    pages = diary_pages(aapi, me, limit=limit)
    assert [s["id"] for p in pages for s in p] == expected
    flags = [s["is_deleted"] for p in pages for s in p]
    assert flags == [False] * 4 + [True] * 3


async def test_the_first_page_ends_at_the_last_live_bundle_and_the_next_starts_with_deleted(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = await fill(make, auth_db, me, live=4, deleted=3)
    first = diary_ok(aapi, me, limit=4)
    assert [s["is_deleted"] for s in first["seasons"]] == [False] * 4
    assert first["next_cursor"] is not None
    second = diary_ok(aapi, me, limit=4, cursor=first["next_cursor"])
    assert [s["is_deleted"] for s in second["seasons"]] == [True] * 3
    assert second["next_cursor"] is None
    assert ids(first["seasons"]) + ids(second["seasons"]) == expected_season_ids(book, me.user_id)


async def test_with_only_deleted_bundles_the_pages_still_follow_reveal_at_desc_then_id(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = Book()
    [owner] = await others(auth_db, 1, T0)
    for r in (T0, T0 + DAY, T0, T0 - DAY, T0):
        spec = await add_season(make, book, owner, reveal_at=r, deleted_at=T0)
        await put_answer(auth_db, spec, 0, me, created_at=T0 - DAY)
    assert ids(diary_all(aapi, me, limit=2)) == expected_season_ids(book, me.user_id)


async def test_the_same_cursor_twice_gives_the_same_page_and_works_with_another_limit(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = await fill(make, auth_db, me, live=10, deleted=3)
    expected = expected_season_ids(book, me.user_id)
    cursor = diary_ok(aapi, me, limit=3)["next_cursor"]
    assert cursor is not None
    a = diary(aapi, me.token, limit=4, cursor=cursor)
    b = diary(aapi, me.token, limit=4, cursor=cursor)
    assert a.status_code == b.status_code == 200
    assert a.json() == b.json()
    assert ids(a.json()["seasons"]) == expected[3:7]
    assert ids(diary_ok(aapi, me, limit=50, cursor=cursor)["seasons"]) == expected[3:]


async def test_every_next_cursor_is_1_to_200_chars_and_has_no_account_id_or_phone(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    await fill(make, auth_db, me, live=6, deleted=2)
    forbidden = [me.user_id, me.user_id.replace("-", ""), *phone_leak_forms(me.phone)]
    for limit in (1, 3):
        cursor: str | None = None
        while True:
            r = diary(aapi, me.token, limit=limit, cursor=cursor)
            assert r.status_code == 200, r.text
            for value in forbidden:
                assert value not in r.text, value
            cursor = r.json()["next_cursor"]
            if cursor is None:
                break
            assert 1 <= len(cursor) <= 200
            for value in forbidden:
                assert value not in cursor, value


# ================================================================ 다른 계정의 커서


async def test_a_cursor_from_another_account_continues_my_list_from_the_same_position(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    you = aapi.person(f"너{uuid.uuid4().hex[:6]}")
    [owner] = await others(auth_db, 1, T0)
    book = Book()
    # 같은 공개일 넷. 내 것과 네 것이 공개일 순서에서 섞인다.
    specs: list[SeasonSpec] = []
    for r in (T0 + 3 * DAY, T0 + 2 * DAY, T0 + DAY, T0, T0 - DAY, T0 - 2 * DAY):
        specs.append(await add_season(make, book, owner, reveal_at=r))
    for i, spec in enumerate(specs):
        await put_answer(auth_db, spec, 0, me if i % 2 == 0 else you, created_at=T0 - DAY)
    yours = expected_season_ids(book, you.user_id)  # specs 1, 3, 5
    cursor = diary_ok(aapi, you, limit=1)["next_cursor"]  # 위치: specs[1] 다음
    assert cursor is not None
    got = diary_all_from(aapi, me, cursor, limit=1)
    assert got == [specs[2].id, specs[4].id]
    assert not set(got) & set(yours)


def diary_all_from(api: AnswerApi, p: Person, cursor: str, *, limit: int) -> list[str]:
    out: list[str] = []
    c: str | None = cursor
    while c is not None:
        body = diary_ok(api, p, limit=limit, cursor=c)
        out.extend(ids(body["seasons"]))
        c = body["next_cursor"]
    return out


async def test_a_cursor_from_an_account_with_no_bundles_after_it_gives_an_empty_page(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    you = aapi.person(f"너{uuid.uuid4().hex[:6]}")
    await fill(make, auth_db, you, live=3, deleted=0)
    cursor = diary_ok(aapi, you, limit=1)["next_cursor"]
    assert cursor is not None
    assert diary_ok(aapi, me, cursor=cursor) == {"seasons": [], "next_cursor": None}


def tamper_variants(valid: str) -> dict[str, str]:
    mid = len(valid) // 2
    swapped = valid[:mid] + ("A" if valid[mid] != "A" else "B") + valid[mid + 1 :]
    return {
        "middle-char-changed": swapped,
        "reversed": valid[::-1],
        "first-half": valid[: max(1, mid)],
        "last-char-dropped": valid[:-1],
        "char-appended": valid + "A",
        "word": "not-a-cursor",
        "one-char": "x",
        "200-chars": "A" * 200,
        "non-ascii": "éé",
    }


def assert_invalid_or_a_slice(r: httpx.Response, expected: list[str], limit: int) -> None:
    """서명하지 않은 커서: 해석할 수 없으면 `400 invalid_cursor`, 해석되면 내 목록의 이어진 구간."""
    if r.status_code == 400:
        assert r.json() == {"error": "invalid_cursor"}, r.text
        return
    assert r.status_code == 200, (r.status_code, r.text)
    got = ids(r.json()["seasons"])
    assert set(got) <= set(expected), "내 묶음이 아닌 것이 나왔다"
    k = expected.index(got[0]) if got else len(expected)
    assert got == expected[k : k + limit], "정렬 순서에서 이어진 구간이 아니다"
    assert (r.json()["next_cursor"] is not None) is (k + len(got) < len(expected))


async def test_a_tampered_cursor_is_invalid_or_gives_a_slice_of_my_list(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    you = aapi.person(f"너{uuid.uuid4().hex[:6]}")
    book = await fill(make, auth_db, me, live=6, deleted=3)
    yours = await fill(make, auth_db, you, live=4, deleted=2)
    expected = expected_season_ids(book, me.user_id)
    for source in (me, you):
        valid = diary_ok(aapi, source, limit=3)["next_cursor"]
        assert valid is not None
        for name, value in tamper_variants(valid).items():
            if not 1 <= len(value) <= 200:
                continue
            r = diary(aapi, me.token, cursor=value, limit=4)
            try:
                assert_invalid_or_a_slice(r, expected, 4)
            except AssertionError as exc:
                raise AssertionError(f"{name}: {exc}") from exc
            if r.status_code == 200:
                assert not set(ids(r.json()["seasons"])) & set(yours.seasons), name


# ================================================================ 이어 받는 사이에 바뀜


async def test_a_bundle_whose_answers_are_all_deleted_between_pages_does_not_appear_later(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = await fill(make, auth_db, me, live=8, deleted=3, answers_per_season=2)
    start = expected_season_ids(book, me.user_id)
    first = diary_ok(aapi, me, limit=3)
    assert ids(first["seasons"]) == start[:3]
    gone_seen = [start[1], start[2]]  # 이미 받은 것(커서 묶음 포함)
    gone_unseen = [start[5], start[9]]  # 아직 안 받은 것(지운 시즌 묶음 하나 포함)
    for sid in gone_seen + gone_unseen:
        await delete_all_answers_of(auth_db, book.seasons[sid], me.user_id)
    cursor = first["next_cursor"]
    assert cursor is not None
    rest = diary_all_from(aapi, me, cursor, limit=2)
    got = ids(first["seasons"]) + rest
    assert len(got) == len(set(got)), "이미 받은 묶음이 다시 왔다"
    assert not set(gone_unseen) & set(rest)
    survivors = [s for s in start if s not in gone_seen + gone_unseen]
    assert set(survivors) <= set(got), "끝까지 묶음이었던 시즌이 빠졌다"
    assert rest == [s for s in start[3:] if s not in gone_unseen]


async def test_a_bundle_added_before_the_cursor_position_is_not_in_later_pages(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = await fill(make, auth_db, me, live=6, deleted=2)
    start = expected_season_ids(book, me.user_id)
    first = diary_ok(aapi, me, limit=3)
    [owner] = await others(auth_db, 1, T0)
    front = await add_season(make, book, owner, reveal_at=T0 + 300 * DAY)  # 맨 앞
    await put_answer(auth_db, front, 0, me, created_at=T0 - SEC)
    back = await add_season(make, book, owner, reveal_at=T0 - 300 * DAY, deleted_at=T0)  # 맨 뒤
    await put_answer(auth_db, back, 0, me, created_at=T0 - SEC)
    cursor = first["next_cursor"]
    assert cursor is not None
    rest = diary_all_from(aapi, me, cursor, limit=2)
    assert front.id not in rest
    assert rest == [*start[3:], back.id]


async def test_a_cursor_whose_bundle_lost_all_its_answers_still_continues_from_that_position(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    book = await fill(make, auth_db, me, live=7, deleted=3)
    # limit 6: 두 번째에는 커서 묶음이 지운 시즌 아닌 묶음의 마지막이다.
    for limit in (4, 6):
        current = expected_season_ids(book, me.user_id)
        cursor = diary_ok(aapi, me, limit=limit)["next_cursor"]
        assert cursor is not None
        await delete_all_answers_of(auth_db, book.seasons[current[limit - 1]], me.user_id)
        assert diary_all_from(aapi, me, cursor, limit=2) == current[limit:]


# ================================================================ 쿼리 수


@pytest.mark.parametrize(
    ("live", "deleted", "per"),
    [
        pytest.param(1, 0, 1, id="1-bundle-1-answer"),
        pytest.param(0, 1, 1, id="1-deleted-bundle"),
        pytest.param(45, 10, 10, id="55-bundles-10-answers"),
    ],
)
async def test_the_diary_takes_at_most_4_queries_whatever_the_bundle_and_answer_counts(
    aapi: AnswerApi,
    make: Factory,
    auth_db: Any,
    me: Person,
    live: int,
    deleted: int,
    per: int,
) -> None:
    if live:
        await fill(make, auth_db, me, live=live, deleted=deleted, answers_per_season=per)
    else:
        book = Book()
        [owner] = await others(auth_db, 1, T0)
        spec = await add_season(make, book, owner, reveal_at=T0, deleted_at=T0)
        await put_answer(auth_db, spec, 0, me, created_at=T0 - SEC)
    for limit in (None, 1, 50):
        with count_queries() as captured:
            r = diary(aapi, me.token, limit=limit)
        assert r.status_code == 200, r.text
        n = len(captured)
        assert n <= CAP_DIARY, f"limit={limit}: 쿼리 {n}개\n" + "\n---\n".join(
            c.statement for c in captured
        )
        cursor = r.json()["next_cursor"]
        if cursor is not None:
            with count_queries() as captured:
                r2 = diary(aapi, me.token, limit=limit, cursor=cursor)
            assert r2.status_code == 200
            assert len(captured) <= CAP_DIARY


def test_an_empty_diary_takes_at_most_4_queries(aapi: AnswerApi, me: Person) -> None:
    with count_queries() as captured:
        r = diary(aapi, me.token)
    assert r.status_code == 200
    assert len(captured) <= CAP_DIARY


async def test_a_full_page_has_at_most_limit_times_10_answers(
    aapi: AnswerApi, make: Factory, auth_db: Any, me: Person
) -> None:
    await fill(make, auth_db, me, live=5, deleted=0, answers_per_season=10)
    page = diary_ok(aapi, me, limit=3)
    assert sum(len(s["answers"]) for s in page["seasons"]) == 30
