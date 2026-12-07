"""계약: `docs/architecture/contracts/answers.md` "페이지 나누기 (공통, #44)",
`contracts/seasons.md` "`GET /seasons`".

`GET /seasons`(limit 1~50)와 `GET /invites/{code}/answers`(limit 1~100)에 같은 규칙:

- `limit`: ASCII 숫자만으로 된 10진 정수이고 범위 안. 빈 값, 부호, 공백, 소수점, 범위 밖,
  같은 이름 여러 번 → `400 invalid_limit`.
- `cursor`: 위치로 해석할 수 없는 값(깨진 값, 빈 문자열, 길이 1~200 밖, 같은 이름 여러 번)
  → `400 invalid_cursor`. 서명하지 않는다: 고친 값이나 다른 엔드포인트의 커서도 해석되면
  그 위치 다음부터 준다(e8263c9). 해석 가능 여부는 구현 몫이라 200이면 성질로 본다.
- `limit` 앞자리 0은 괜찮다(`05` = 5, e8263c9).
- `next_cursor`: 뒤에 남은 항목이 있으면 문자열, 없으면 `null`.
  마지막 페이지가 정확히 `limit`개면 `null`.
- 커서는 위치만 담는다: 다른 계정·시즌·`question_id`와 함께 보내면
  그 요청의 목록에서 같은 위치 다음부터.
- 이어 받는 사이에 항목이 생기거나 지워져도: 받은 항목이 다시 오지 않고,
  끝까지 있던 항목은 빠지지 않고, 지워진 항목은 그 뒤에 나오지 않는다.
  커서의 항목이 지워져도 커서는 유효하다.
- 응답 본문·`next_cursor`에 계정 id, 번호, 답 본문이 없다.

커서는 해석하지 않는다(디코딩하지 않고 문자열 포함 여부만 본다).
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    Factory,
    FakeClock,
    RecordingSender,
    e164,
    instant,
    phone_leak_forms,
)
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
)
from tests.acceptance.support_lists import (
    delete_answers_sql,
    delete_seasons_sql,
    insert_answers,
    marker,
)
from tests.acceptance.support_snapshot import SavedWorld, WorldKit, save_world

SEC = timedelta(seconds=1)
N_ITEMS = 25  # 3개씩 같은 created_at 묶음(마지막 묶음은 1개)


def tie_time(base: datetime, i: int) -> datetime:
    return base + (i // 3) * SEC


@dataclass
class Listing:
    """한 엔드포인트의 목록 하나. `keys`는 내 목록에 있어야 할 항목 id → 정렬 키."""

    kind: str  # "seasons" | "answers"
    api: AnswerApi
    make: Factory
    engine: Any
    me: Person
    max_limit: int
    code: str = ""
    question_ids: list[str] = field(default_factory=list)
    keys: dict[str, tuple[Any, ...]] = field(default_factory=dict)
    bodies: list[str] = field(default_factory=list)

    @property
    def items_key(self) -> str:
        return self.kind

    def key_of(self, created_at: datetime, item_id: str) -> tuple[Any, ...]:
        if self.kind == "seasons":
            return (-created_at.timestamp(), item_id)
        return (created_at, item_id)

    def page(
        self,
        *,
        limit: str | int | None = None,
        cursor: str | None = None,
        query: str | None = None,
        token: str | None = None,
        code: str | None = None,
        question_id: str | None = None,
    ) -> httpx.Response:
        token = token or self.me.token
        if self.kind == "seasons":
            return self.api.list_seasons(token, limit=limit, cursor=cursor, query=query)
        return self.api.answers_page(
            token,
            code or self.code,
            limit=limit,
            cursor=cursor,
            query=query,
            question_id=question_id,
        )

    def ok(
        self, *, limit: str | int | None = None, cursor: str | None = None, **kw: Any
    ) -> tuple[list[str], str | None]:
        r = self.page(limit=limit, cursor=cursor, **kw)
        assert r.status_code == 200, r.text
        body = r.json()
        assert set(body) == {self.items_key, "next_cursor"}, sorted(body)
        items = body[self.items_key]
        if limit is not None:
            assert len(items) <= int(limit)
        nc = body["next_cursor"]
        assert nc is None or (isinstance(nc, str) and 1 <= len(nc) <= 200), nc
        return [i["id"] for i in items], nc

    def all(self, *, limit: str | int | None = None, **kw: Any) -> list[str]:
        out: list[str] = []
        cursor: str | None = None
        for _ in range(500):
            ids, cursor = self.ok(limit=limit, cursor=cursor, **kw)
            out.extend(ids)
            if cursor is None:
                return out
        raise AssertionError("next_cursor가 끝나지 않는다")

    def expected(self) -> list[str]:
        return sorted(self.keys, key=lambda i: self.keys[i])

    def a_cursor(self, limit: int = 1) -> str:
        _, cursor = self.ok(limit=limit)
        assert cursor is not None
        return cursor

    async def add(self, created_at: datetime) -> str:
        """내 목록에 항목 하나를 만든다(시즌 또는 답, created_at 지정)."""
        if self.kind == "seasons":
            row = await self.make.season(
                SimpleNamespace(id=uuid.UUID(self.me.user_id)), created_at=created_at
            )
            item_id = str(row.id)
        else:
            body = marker("page")
            self.bodies.append(body)
            [item_id] = await insert_answers(
                self.engine,
                [
                    {
                        "question_id": self.question_ids[len(self.keys) % 2],
                        "created_at": created_at,
                        "body": body,
                    }
                ],
            )
        self.keys[item_id] = self.key_of(created_at, item_id)
        return item_id

    async def delete(self, ids: list[str]) -> None:
        if self.kind == "seasons":
            await delete_seasons_sql(self.engine, ids)
        else:
            await delete_answers_sql(self.engine, ids)
        for i in ids:
            self.keys.pop(i, None)

    base: datetime = field(default_factory=lambda: datetime(2000, 1, 1, tzinfo=UTC))


async def build_listing(kind: str, api: AnswerApi, make: Factory, engine: Any) -> Listing:
    me = api.person(f"페이지{secrets.token_hex(3)}")
    base = api.clock() - timedelta(days=3)
    if kind == "seasons":
        listing = Listing(kind, api, make, engine, me, max_limit=50)
    else:
        season = api.new_season(me, ["하나", "둘"])
        listing = Listing(
            kind,
            api,
            make,
            engine,
            me,
            max_limit=100,
            code=season["invite_code"],
            question_ids=[q["id"] for q in season["questions"]],
        )
    listing.base = base
    for i in range(N_ITEMS):
        await listing.add(tie_time(base, i))
    if kind == "answers":
        # 답은 모두 남의 답이다. 공개 전에는 주인에게도 남의 답 행이 오지 않으므로(#76)
        # 페이지 나누기는 공개 시각에서 본다. 공개 전 내 답 페이지는 `test_answers_list.py`.
        api.clock.set(instant(season["reveal_at"]))
    return listing


@pytest.fixture(scope="module", params=["seasons", "answers"])
async def listing_saved(
    request: pytest.FixtureRequest, engine: Any, sessionmaker: Any
) -> AsyncIterator[SavedWorld[Listing]]:
    """목록 하나를 이 파일에서 종류마다 한 번만 만들고 사진을 찍는다(#153)."""
    kind = request.param
    async with save_world(
        engine,
        sessionmaker,
        AnswerApi,
        lambda kit: build_listing(kind, kit.api, kit.make, kit.engine),
    ) as saved:
        yield saved


@pytest.fixture
async def listing(
    listing_saved: SavedWorld[Listing],
    aapi: AnswerApi,
    make: Factory,
    auth_db: Any,
    clock: FakeClock,
    sender: RecordingSender,
) -> Listing:
    """테스트마다 사진으로 되돌린 목록. `make`·`aapi`에 의존해 DB 비우기가 먼저 돈다."""
    return await listing_saved.load(WorldKit(aapi, make, auth_db, clock, sender))


# ---------------------------------------------------------------- limit 형식


def bad_limits(max_limit: int) -> list[str]:
    return [
        "",
        "+5",
        "-1",
        "-0",
        " 5",
        "5 ",
        "5.0",
        "5.",
        "0",
        str(max_limit + 1),
        "1e1",
        "0x5",
        "five",
        chr(0x0665),  # ARABIC-INDIC DIGIT FIVE: 파이썬 int()는 받지만 ASCII 숫자가 아니다
        chr(0xFF15),  # FULLWIDTH DIGIT FIVE
        "5" + chr(0xA0),  # NO-BREAK SPACE
        "1_0",
        "99999999999999999999999999",
    ]


BAD_LIMIT_IDS = [
    "empty",
    "plus",
    "minus",
    "minus-zero",
    "leading-space",
    "trailing-space",
    "decimal",
    "trailing-dot",
    "zero",
    "max-plus-1",
    "exponent",
    "hex",
    "word",
    "arabic-indic-digit",
    "fullwidth-digit",
    "nbsp",
    "underscore",
    "huge",
]


@pytest.mark.parametrize("index", range(len(BAD_LIMIT_IDS)), ids=BAD_LIMIT_IDS)
def test_a_limit_that_is_not_ascii_digits_in_range_is_invalid_limit(
    listing: Listing, index: int
) -> None:
    value = bad_limits(listing.max_limit)[index]
    assert_error(listing.page(limit=value), 400, "invalid_limit")


@pytest.mark.parametrize(
    ("value", "n"),
    [
        pytest.param("05", 5, id="05"),
        pytest.param("007", 7, id="007"),
        pytest.param("01", 1, id="01"),
        pytest.param("0000000000000000000003", 3, id="many-zeros"),
    ],
)
def test_a_limit_with_leading_zeros_is_that_number(listing: Listing, value: str, n: int) -> None:
    ids, cursor = listing.ok(limit=value)
    assert ids == listing.expected()[:n]
    assert cursor is not None
    ids2, _ = listing.ok(limit=value, cursor=cursor)
    assert ids2 == listing.expected()[n : 2 * n]


def test_the_maximum_limit_with_a_leading_zero_is_accepted(listing: Listing) -> None:
    ids, cursor = listing.ok(limit=f"0{listing.max_limit}")
    assert ids == listing.expected()
    assert cursor is None


@pytest.mark.parametrize("which", ["00", "0-max-plus-1"])
def test_a_limit_with_leading_zeros_is_still_range_checked(listing: Listing, which: str) -> None:
    value = "00" if which == "00" else f"0{listing.max_limit + 1}"
    assert_error(listing.page(limit=value), 400, "invalid_limit")


@pytest.mark.parametrize(
    "query",
    [
        pytest.param("limit=5&limit=5", id="same-twice"),
        pytest.param("limit=5&limit=6", id="different-twice"),
        pytest.param("limit=&limit=5", id="empty-then-valid"),
    ],
)
def test_a_limit_given_twice_is_invalid_limit(listing: Listing, query: str) -> None:
    assert_error(listing.page(query=query), 400, "invalid_limit")


def test_limit_1_and_the_maximum_are_accepted(listing: Listing) -> None:
    ids, cursor = listing.ok(limit=1)
    assert ids == listing.expected()[:1]
    assert cursor is not None
    ids, cursor = listing.ok(limit=listing.max_limit)
    assert ids == listing.expected()
    assert cursor is None


def test_a_bad_limit_is_reported_before_a_bad_cursor(listing: Listing) -> None:
    assert_error(listing.page(limit="0", cursor="A" * 201), 400, "invalid_limit")
    assert_error(listing.page(limit="0", cursor=""), 400, "invalid_limit")


# ---------------------------------------------------------------- cursor 형식


def tamper_variants(valid: str) -> dict[str, str]:
    mid = len(valid) // 2
    swapped = valid[:mid] + ("A" if valid[mid] != "A" else "B") + valid[mid + 1 :]
    return {
        "middle-char-changed": swapped,
        "reversed": valid[::-1],
        "first-half": valid[: max(1, mid)],
        "last-char-dropped": valid[:-1],
        "char-appended": valid + "A",
    }


def assert_invalid_or_a_position_slice(listing: Listing, r: httpx.Response, limit: int) -> None:
    """계약 e8263c9: 커서는 서명하지 않는다. 해석할 수 없으면 `400 invalid_cursor`, 해석되면
    "그 위치 다음부터"다. 어느 쪽인지는 구현 몫이라, 200이면 위치만 담는다는 성질을 본다:
    내 목록의 정렬 순서에서 이어진 한 구간(어떤 위치 다음 `limit`개)이고, 남의 항목이 없고,
    `next_cursor`는 그 뒤에 남은 항목이 있을 때만 있다."""
    if r.status_code == 400:
        assert r.json() == {"error": "invalid_cursor"}, r.text
        return
    assert r.status_code == 200, (r.status_code, r.text)
    body = r.json()
    assert set(body) == {listing.items_key, "next_cursor"}, sorted(body)
    ids = [i["id"] for i in body[listing.items_key]]
    expected = listing.expected()
    assert set(ids) <= set(expected), "남의 항목이 나왔다"
    k = expected.index(ids[0]) if ids else len(expected)
    assert ids == expected[k : k + limit], "정렬 순서에서 이어진 한 구간이 아니다"
    has_more = k + len(ids) < len(expected)
    assert (body["next_cursor"] is not None) is has_more, body["next_cursor"]


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("", id="empty"),
        pytest.param("A" * 201, id="201-chars"),
        pytest.param("A" * 1000, id="1000-chars"),
    ],
)
def test_an_empty_or_too_long_cursor_is_invalid_cursor(listing: Listing, value: str) -> None:
    assert_error(listing.page(cursor=value), 400, "invalid_cursor")


def test_a_valid_cursor_padded_beyond_200_characters_is_invalid_cursor(listing: Listing) -> None:
    valid = listing.a_cursor(limit=3)
    assert_error(listing.page(cursor=(valid + "A" * 201)[:201]), 400, "invalid_cursor")


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("x", id="one-char"),
        pytest.param("not-a-cursor", id="word"),
        pytest.param("null", id="null-word"),
        pytest.param("0", id="zero"),
        pytest.param("A" * 200, id="200-chars"),
        pytest.param("%" * 10, id="percent-signs"),
        pytest.param("\u00e9\u00e9\u00e9", id="non-ascii"),
        pytest.param('{"id": 1}', id="json"),
    ],
)
@pytest.mark.parametrize("limit", [3, 100], ids=["limit-3", "limit-100"])
def test_a_cursor_not_made_by_this_api_is_invalid_or_gives_a_slice_of_my_list(
    listing: Listing, value: str, limit: int
) -> None:
    limit = min(limit, listing.max_limit)
    assert_invalid_or_a_position_slice(listing, listing.page(cursor=value, limit=limit), limit)


def test_a_tampered_cursor_is_invalid_or_gives_a_slice_of_my_list(listing: Listing) -> None:
    valid = listing.a_cursor(limit=3)
    for name, value in tamper_variants(valid).items():
        if value == valid or not 1 <= len(value) <= 200:
            continue
        r = listing.page(cursor=value, limit=4)
        try:
            assert_invalid_or_a_position_slice(listing, r, 4)
        except AssertionError as exc:
            raise AssertionError(f"{name}: {exc}") from exc


async def test_a_tampered_cursor_from_another_account_never_shows_its_items(
    aapi: AnswerApi, make: Factory, auth_db: Any, listing: Listing
) -> None:
    # 남의 목록에서 받은 커서를 고쳐 보내도 결과는 내 목록의 한 구간이다.
    other = await build_listing(listing.kind, aapi, make, auth_db)
    valid = other.a_cursor(limit=5)
    for name, value in {"as-is": valid, **tamper_variants(valid)}.items():
        if not 1 <= len(value) <= 200:
            continue
        r = listing.page(cursor=value, limit=4)
        try:
            assert_invalid_or_a_position_slice(listing, r, 4)
        except AssertionError as exc:
            raise AssertionError(f"{name}: {exc}") from exc
        if r.status_code == 200:
            got = {i["id"] for i in r.json()[listing.items_key]}
            assert not got & set(other.keys), name


@pytest.mark.parametrize("same", [True, False], ids=["same-twice", "two-different"])
def test_a_cursor_given_twice_is_invalid_cursor(listing: Listing, same: bool) -> None:
    c1 = listing.a_cursor(limit=1)
    c2 = c1 if same else listing.a_cursor(limit=2)
    from urllib.parse import quote

    query = f"cursor={quote(c1, safe='')}&cursor={quote(c2, safe='')}"
    assert_error(listing.page(query=query), 400, "invalid_cursor")


def test_every_next_cursor_is_1_to_200_characters(listing: Listing) -> None:
    for limit in (1, 2, 7):
        cursor: str | None = None
        while True:
            _, cursor = listing.ok(limit=limit, cursor=cursor)
            if cursor is None:
                break
            assert 1 <= len(cursor) <= 200


# ---------------------------------------------------------------- next_cursor


@pytest.mark.parametrize("limit", [1, 5, 25], ids=["limit-1", "limit-5", "limit-25"])
def test_next_cursor_is_null_when_the_last_page_ends_exactly_at_limit(
    listing: Listing, limit: int
) -> None:
    assert N_ITEMS % limit == 0
    pages: list[list[str]] = []
    cursor: str | None = None
    while True:
        ids, cursor = listing.ok(limit=limit, cursor=cursor)
        pages.append(ids)
        if cursor is None:
            break
    assert len(pages) == N_ITEMS // limit, "빈 다음 페이지를 만들지 않는다"
    assert all(len(p) == limit for p in pages)
    assert [i for p in pages for i in p] == listing.expected()


@pytest.mark.parametrize("limit", [2, 7, 24], ids=["limit-2", "limit-7", "limit-24"])
def test_next_cursor_is_a_string_while_items_remain_and_null_on_the_short_last_page(
    listing: Listing, limit: int
) -> None:
    pages: list[list[str]] = []
    cursor: str | None = None
    while True:
        ids, cursor = listing.ok(limit=limit, cursor=cursor)
        pages.append(ids)
        if cursor is None:
            break
        assert len(ids) == limit, "남은 항목이 있으면 꽉 찬 페이지"
    assert len(pages) == -(-N_ITEMS // limit)
    assert len(pages[-1]) == N_ITEMS % limit
    assert [i for p in pages for i in p] == listing.expected()


def test_a_page_boundary_inside_a_group_of_equal_created_at_keeps_the_id_order(
    listing: Listing,
) -> None:
    # 3개씩 같은 created_at이라 limit 1·2·4는 묶음 가운데에서 페이지가 끊긴다.
    for limit in (1, 2, 4):
        assert listing.all(limit=limit) == listing.expected(), limit


def test_the_same_cursor_twice_gives_the_same_page(listing: Listing) -> None:
    cursor = listing.a_cursor(limit=4)
    first = listing.page(limit=4, cursor=cursor)
    second = listing.page(limit=4, cursor=cursor)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    ids = [i["id"] for i in first.json()[listing.items_key]]
    assert ids == listing.expected()[4:8]


def test_a_cursor_works_with_a_different_limit(listing: Listing) -> None:
    cursor = listing.a_cursor(limit=3)
    ids, _ = listing.ok(limit=10, cursor=cursor)
    assert ids == listing.expected()[3:13]


# ---------------------------------------------------------------- 이어 받는 사이에 바뀜


async def test_items_added_or_deleted_between_pages_are_never_repeated_or_skipped(
    listing: Listing,
) -> None:
    start = listing.expected()
    first, cursor = listing.ok(limit=6)
    assert first == start[:6]
    # 이미 받은 것 둘(커서 항목 포함)과 아직 안 받은 것 둘을 지운다.
    deleted_seen = [start[2], start[5]]
    deleted_unseen = [start[8], start[20]]
    await listing.delete(deleted_seen + deleted_unseen)
    # 정렬 순서 맨 앞(이미 지나간 자리)과 맨 뒤에 하나씩 생긴다.
    sign = -1 if listing.kind == "seasons" else 1  # 시즌은 created_at 내림차순
    front = await listing.add(listing.base - sign * 1000 * SEC)  # 정렬 순서 맨 앞
    back = await listing.add(listing.base + sign * 1000 * SEC)  # 정렬 순서 맨 뒤
    assert cursor is not None
    rest = _rest(listing, cursor, limit=4)
    got = first + rest
    assert len(got) == len(set(got)), "이미 받은 항목이 다시 왔다"
    survivors = [i for i in start if i not in deleted_seen + deleted_unseen]
    assert set(survivors) <= set(got), "처음부터 끝까지 있던 항목이 빠졌다"
    assert not set(deleted_unseen) & set(rest), "지워진 항목이 뒤 페이지에 나왔다"
    assert front not in rest, "커서 위치 앞에 생긴 항목은 뒤 페이지에 없다"
    assert rest == [i for i in listing.expected() if i in set(rest)], "정렬 순서"
    assert rest[-1] == back


def _rest(listing: Listing, cursor: str, *, limit: int) -> list[str]:
    out: list[str] = []
    c: str | None = cursor
    while c is not None:
        ids, c = listing.ok(limit=limit, cursor=c)
        out.extend(ids)
    return out


@pytest.mark.parametrize("which", ["cursor-item", "cursor-item-and-the-one-before"])
async def test_a_cursor_whose_item_was_deleted_still_continues_from_the_same_position(
    listing: Listing, which: str
) -> None:
    start = listing.expected()
    _, cursor = listing.ok(limit=5)
    assert cursor is not None
    gone = [start[4]] if which == "cursor-item" else [start[3], start[4]]
    await listing.delete(gone)
    ids, _ = listing.ok(limit=5, cursor=cursor)
    assert ids == start[5:10]


async def test_an_item_deleted_before_the_cursor_does_not_shift_the_next_page(
    listing: Listing,
) -> None:
    # OFFSET으로 이어 받으면 앞의 항목이 지워질 때 다음 페이지 첫 항목을 건너뛴다.
    start = listing.expected()
    _, cursor = listing.ok(limit=5)
    assert cursor is not None
    await listing.delete([start[0], start[1]])
    ids, _ = listing.ok(limit=5, cursor=cursor)
    assert ids == start[5:10]


async def test_an_item_added_before_the_cursor_does_not_repeat_the_last_item(
    listing: Listing,
) -> None:
    start = listing.expected()
    _, cursor = listing.ok(limit=5)
    assert cursor is not None
    sign = -1 if listing.kind == "seasons" else 1
    await listing.add(listing.base - sign * 10_000 * SEC)  # 정렬 순서 맨 앞
    ids, _ = listing.ok(limit=5, cursor=cursor)
    assert ids == start[5:10]


# ---------------------------------------------------------------- 커서는 위치만 담는다


async def test_a_cursor_from_another_account_gives_this_accounts_items_after_that_position(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    a = await build_listing("seasons", aapi, make, auth_db)
    b_person = aapi.person(f"다른계정{secrets.token_hex(3)}")
    b = Listing("seasons", aapi, make, auth_db, b_person, max_limit=50)
    b.base = a.base
    for i in range(12):
        # A와 같은 시각(동점)과 그 사이 시각을 섞는다.
        await b.add(a.base + (i // 2) * SEC + (i % 2) * timedelta(milliseconds=500))
    for limit in (1, 4, 10):
        _, cursor = a.ok(limit=limit)
        assert cursor is not None
        pos = a.keys[a.expected()[limit - 1]]
        want = [i for i in b.expected() if b.keys[i] > pos]
        ids = _rest(b, cursor, limit=50)
        assert ids == want, limit
        assert not set(ids) & set(a.keys), "다른 계정의 시즌이 나왔다"


async def test_a_cursor_from_another_season_gives_this_seasons_answers_after_that_position(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    s1 = await build_listing("answers", aapi, make, auth_db)
    season2 = aapi.new_season(s1.me, ["다른 시즌 질문"])
    aapi.clock.set(instant(season2["reveal_at"]))
    s2 = Listing(
        "answers",
        aapi,
        make,
        auth_db,
        s1.me,
        max_limit=100,
        code=season2["invite_code"],
        question_ids=[season2["questions"][0]["id"]] * 2,
    )
    s2.base = s1.base
    for i in range(12):
        await s2.add(s1.base + (i // 2) * SEC + (i % 2) * timedelta(milliseconds=500))
    for limit in (1, 4, 10):
        _, cursor = s1.ok(limit=limit)
        assert cursor is not None
        pos = s1.keys[s1.expected()[limit - 1]]
        want = [i for i in s2.expected() if s2.keys[i] > pos]
        ids = _rest(s2, cursor, limit=100)
        assert ids == want, limit
        assert not set(ids) & set(s1.keys), "다른 시즌의 답이 나왔다"


async def test_a_cursor_from_another_question_filter_gives_this_questions_answers_after_it(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    s = await build_listing("answers", aapi, make, auth_db)
    q0, q1 = s.question_ids
    # build_listing은 답을 두 질문에 번갈아 건다(짝수 번째 q0, 홀수 번째 q1).
    full = s.expected()
    by_q = {q: s.ok(limit=100, question_id=q)[0] for q in (q0, q1)}
    for q in (q0, q1):
        assert by_q[q] == [i for i in full if i in set(by_q[q])]
    assert set(by_q[q0]) | set(by_q[q1]) == set(full)
    assert not set(by_q[q0]) & set(by_q[q1])
    for limit in (1, 3, 5):
        _, cursor = s.ok(limit=limit, question_id=q0)
        assert cursor is not None
        pos = s.keys[by_q[q0][limit - 1]]
        want = [i for i in by_q[q1] if s.keys[i] > pos]
        got: list[str] = []
        c: str | None = cursor
        while c is not None:
            ids, c = s.ok(limit=3, cursor=c, question_id=q1)
            got.extend(ids)
        assert got == want, limit
        assert not set(got) & set(by_q[q0]), "다른 질문의 답이 나왔다"
    # 필터 없는 목록의 커서를 필터와 함께 써도 같다.
    _, cursor = s.ok(limit=4)
    pos = s.keys[full[3]]
    ids, _ = s.ok(limit=100, cursor=cursor, question_id=q1)
    assert ids == [i for i in by_q[q1] if s.keys[i] > pos]


async def test_a_cursor_from_a_viewer_used_by_an_account_that_cannot_view_gives_nothing(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    s = await build_listing("answers", aapi, make, auth_db)
    stranger = aapi.person(f"남{secrets.token_hex(3)}")
    cursor = s.a_cursor(limit=3)
    r = s.page(cursor=cursor, token=stranger.token)
    assert r.status_code == 200, r.text
    assert r.json() == {"answers": [], "next_cursor": None}


async def test_a_cursor_from_the_other_endpoint_is_invalid_or_gives_a_slice_of_my_list(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    # 계약 e8263c9: 다른 엔드포인트가 준 커서도 해석되면 "그 위치 다음부터"(남의 항목 없음).
    seasons = await build_listing("seasons", aapi, make, auth_db)
    answers = await build_listing("answers", aapi, make, auth_db)
    for source, target in ((seasons, answers), (answers, seasons)):
        for limit in (1, 4, 10):
            cursor = source.a_cursor(limit=limit)
            r = target.page(cursor=cursor, limit=5)
            assert_invalid_or_a_position_slice(target, r, 5)
            if r.status_code == 200:
                got = {i["id"] for i in r.json()[target.items_key]}
                assert not got & set(source.keys), (source.kind, target.kind)


# ---------------------------------------------------------------- 새지 않는 것


def test_pages_and_cursors_contain_no_account_id_or_phone(listing: Listing) -> None:
    me = listing.me
    forbidden = [me.user_id, me.user_id.replace("-", ""), mask_phone(e164(me.phone))]
    forbidden += phone_leak_forms(me.phone)
    for limit in (1, 3, listing.max_limit):
        cursor: str | None = None
        while True:
            r = listing.page(limit=limit, cursor=cursor)
            assert r.status_code == 200, r.text
            for value in forbidden:
                assert value not in r.text, value
            cursor = r.json()["next_cursor"]
            if cursor is None:
                break
            for value in forbidden:
                assert value not in cursor, value


async def test_after_reveal_cursors_contain_no_answer_body(
    aapi: AnswerApi, make: Factory, auth_db: Any
) -> None:
    s = await build_listing("answers", aapi, make, auth_db)
    aapi.clock.advance(timedelta(days=3))  # 기본 공개일(만들 때 + 2일)을 지난다
    seen_body = False
    cursor: str | None = None
    while True:
        r = s.page(limit=2, cursor=cursor)
        assert r.status_code == 200, r.text
        bodies = [a["body"] for a in r.json()["answers"]]
        seen_body = seen_body or any(b in s.bodies for b in bodies)
        cursor = r.json()["next_cursor"]
        if cursor is None:
            break
        for b in s.bodies:
            assert b not in cursor
            assert b.split("-")[-1] not in cursor
    assert seen_body, "대조군: 공개 뒤에는 본문이 응답에 있다"


# ---------------------------------------------------------------- 성질


def test_following_cursors_with_any_limit_returns_the_whole_list_in_order(
    listing: Listing,
) -> None:
    expected = listing.expected()
    assert len(expected) == N_ITEMS

    @given(limit=st.integers(1, listing.max_limit))
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(limit: int) -> None:
        assert listing.all(limit=limit) == expected

    check()


def test_following_cursors_with_a_changing_limit_returns_the_whole_list_in_order(
    listing: Listing,
) -> None:
    expected = listing.expected()

    @given(limits=st.lists(st.integers(1, 9), min_size=1, max_size=30))
    @settings(
        max_examples=30,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(limits: list[int]) -> None:
        out: list[str] = []
        cursor: str | None = None
        i = 0
        while True:
            limit = limits[i % len(limits)]
            ids, cursor = listing.ok(limit=limit, cursor=cursor)
            out.extend(ids)
            i += 1
            if cursor is None:
                break
        assert out == expected

    check()
