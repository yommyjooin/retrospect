"""계약: `docs/architecture/contracts/answers.md` "공개 이름 (#44에서 추가·변경한 것)",
"페이지 나누기 (공통, #44)".

- `app.api.common.read_page(params: QueryParams, *, default, maximum)`
  → 성공이면 `(limit, after)`(`after`는 커서 위치, 없으면 `None`), 실패면 `"invalid_limit"` 또는
  `"invalid_cursor"`(`limit`을 먼저 본다). 예외를 올리지 않고 DB에 접근하지 않는다.
- `app.api.common.encode_cursor(created_at, item_id)` → 길이 1~200의 커서. `read_page`에 주면
  `after == (created_at, item_id)`(시간대 있는 `created_at`, 같은 순간).

HTTP 규칙은 `test_list_pagination.py`. 여기서는 starlette `QueryParams`로 직접 부른다(DB 없음).
"""

from __future__ import annotations

import importlib
import re
import uuid
from datetime import UTC, datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from starlette.datastructures import QueryParams

from tests.acceptance.support import KST

_ASCII_DIGITS = re.compile(r"[0-9]+", re.ASCII)


def common() -> Any:
    """`app.api.common`. 구현 전 이름이 없어도 mypy가 막지 않도록 importlib로 가져온다."""
    return importlib.import_module("app.api.common")


def read_page(query: str, *, default: int = 20, maximum: int = 50) -> Any:
    return common().read_page(QueryParams(query), default=default, maximum=maximum)


def encode_cursor(created_at: datetime, item_id: uuid.UUID) -> str:
    cursor = common().encode_cursor(created_at, item_id)
    assert isinstance(cursor, str), cursor
    return cursor


def q(**params: str) -> str:
    return "&".join(f"{k}={quote(v, safe='')}" for k, v in params.items())


RANGES = [
    pytest.param(20, 50, id="seasons-20-50"),
    pytest.param(50, 100, id="answers-50-100"),
]


def expected_limit(value: str, maximum: int) -> int | None:
    """계약 문장 그대로: ASCII 숫자만(앞자리 0 허용)이고 1~maximum이면 그 수."""
    if not _ASCII_DIGITS.fullmatch(value):
        return None
    n = int(value)
    return n if 1 <= n <= maximum else None


# ---------------------------------------------------------------- limit


@pytest.mark.parametrize(("default", "maximum"), RANGES)
def test_read_page_without_limit_or_cursor_gives_the_default_and_no_position(
    default: int, maximum: int
) -> None:
    assert read_page("", default=default, maximum=maximum) == (default, None)
    assert read_page("other=1", default=default, maximum=maximum) == (default, None)


@pytest.mark.parametrize(("default", "maximum"), RANGES)
def test_read_page_accepts_ascii_digit_limits_in_range_including_leading_zeros(
    default: int, maximum: int
) -> None:
    cases = {
        "1": 1,
        str(maximum): maximum,
        "05": 5,
        "007": 7,
        f"0{maximum}": maximum,
        "0000000000000000000003": 3,
    }
    for value, n in cases.items():
        assert read_page(q(limit=value), default=default, maximum=maximum) == (n, None), value


BAD_LIMITS = [
    "",
    "+5",
    "-1",
    "-0",
    " 5",
    "5 ",
    "5.0",
    "5.",
    "0",
    "00",
    "1e1",
    "0x5",
    "five",
    chr(0x0665),  # ARABIC-INDIC DIGIT FIVE
    chr(0xFF15),  # FULLWIDTH DIGIT FIVE
    "5" + chr(0xA0),
    "1_0",
    "99999999999999999999999999",
]


@pytest.mark.parametrize(("default", "maximum"), RANGES)
def test_read_page_rejects_limits_that_are_not_ascii_digits_in_range(
    default: int, maximum: int
) -> None:
    for value in [*BAD_LIMITS, str(maximum + 1), f"0{maximum + 1}"]:
        got = read_page(q(limit=value), default=default, maximum=maximum)
        assert got == "invalid_limit", (value, got)


@pytest.mark.parametrize("query", ["limit=5&limit=5", "limit=5&limit=6", "limit=&limit=5"])
def test_read_page_rejects_a_limit_given_twice(query: str) -> None:
    assert read_page(query) == "invalid_limit"


# ---------------------------------------------------------------- cursor


def test_read_page_rejects_an_empty_too_long_or_repeated_cursor() -> None:
    valid = encode_cursor(datetime(2031, 3, 14, 1, 0, tzinfo=UTC), uuid.uuid4())
    for query in (
        "cursor=",
        q(cursor="A" * 201),
        q(cursor=(valid + "A" * 201)[:201]),
        f"{q(cursor=valid)}&{q(cursor=valid)}",
        f"cursor=&{q(cursor=valid)}",
    ):
        assert read_page(query) == "invalid_cursor", query


def test_read_page_checks_limit_before_cursor() -> None:
    for query in ("limit=0&cursor=", f"limit=abc&{q(cursor='A' * 201)}", "limit=5&limit=5&cursor="):
        assert read_page(query) == "invalid_limit", query


def test_read_page_with_a_valid_limit_and_cursor_gives_both() -> None:
    at = datetime(2031, 3, 14, 1, 2, 3, 456789, tzinfo=UTC)
    item = uuid.uuid4()
    assert read_page(q(limit="07", cursor=encode_cursor(at, item))) == (7, (at, item))


# ---------------------------------------------------------------- encode_cursor


@pytest.mark.parametrize(
    "created_at",
    [
        pytest.param(datetime(2031, 3, 14, 1, 0, tzinfo=UTC), id="utc"),
        pytest.param(datetime(2031, 3, 14, 10, 0, tzinfo=KST), id="kst"),
        pytest.param(
            datetime(2031, 3, 13, 20, 30, tzinfo=timezone(timedelta(hours=-4, minutes=-30))),
            id="negative-offset",
        ),
        pytest.param(datetime(2031, 3, 14, 1, 0, 0, 1, tzinfo=UTC), id="one-microsecond"),
        pytest.param(datetime(2031, 3, 14, 1, 0, 0, 999999, tzinfo=UTC), id="max-microsecond"),
        pytest.param(datetime(1970, 1, 1, tzinfo=UTC), id="epoch"),
        pytest.param(datetime(2099, 12, 31, 23, 59, 59, 999999, tzinfo=UTC), id="far-future"),
    ],
)
def test_an_encoded_cursor_is_1_to_200_chars_and_reads_back_as_the_same_position(
    created_at: datetime,
) -> None:
    item = uuid.uuid4()
    cursor = encode_cursor(created_at, item)
    assert 1 <= len(cursor) <= 200, len(cursor)
    got = read_page(q(cursor=cursor))
    assert isinstance(got, tuple), got
    limit, after = got
    assert limit == 20
    assert after is not None
    at, got_id = after
    assert at == created_at  # 같은 순간(시간대는 달라도 된다)
    assert at.utcoffset() is not None, "시간대 있는 값"
    assert got_id == item and isinstance(got_id, uuid.UUID)


def test_the_same_instant_in_different_time_zones_gives_the_same_position() -> None:
    item = uuid.uuid4()
    utc = datetime(2031, 3, 14, 1, 0, 0, 123456, tzinfo=UTC)
    afters = []
    for when in (utc, utc.astimezone(KST), utc.astimezone(timezone(timedelta(hours=-11)))):
        got = read_page(q(cursor=encode_cursor(when, item)))
        assert isinstance(got, tuple), got
        afters.append(got[1])
    assert afters == [(utc, item)] * 3


def test_different_items_give_different_positions() -> None:
    at = datetime(2031, 3, 14, 1, 0, tzinfo=UTC)
    a, b = uuid.uuid4(), uuid.uuid4()
    pa = read_page(q(cursor=encode_cursor(at, a)))
    pb = read_page(q(cursor=encode_cursor(at + timedelta(microseconds=1), b)))
    assert pa == (20, (at, a))
    assert pb == (20, (at + timedelta(microseconds=1), b))


# ---------------------------------------------------------------- 성질

AWARE = st.datetimes(
    min_value=datetime(1900, 1, 1),  # noqa: DTZ001 - hypothesis는 naive 경계값을 받는다
    max_value=datetime(2200, 1, 1),  # noqa: DTZ001
    timezones=st.sampled_from(
        [
            UTC,
            KST,
            timezone(timedelta(hours=-12)),
            timezone(timedelta(hours=14)),
            timezone(timedelta(hours=5, minutes=45)),
        ]
    ),
)


@given(created_at=AWARE, item=st.uuids(), limit=st.one_of(st.none(), st.integers(1, 100)))
@settings(max_examples=300, deadline=None)
def test_encode_then_read_page_round_trips_any_position(
    created_at: datetime, item: uuid.UUID, limit: int | None
) -> None:
    cursor = encode_cursor(created_at, item)
    assert 1 <= len(cursor) <= 200
    query = q(cursor=cursor) if limit is None else q(limit=str(limit), cursor=cursor)
    got = read_page(query, default=50, maximum=100)
    assert got == (50 if limit is None else limit, (created_at, item))


QUERY_TEXT = st.text(max_size=250)


@given(
    limits=st.lists(QUERY_TEXT, max_size=3),
    cursors=st.lists(QUERY_TEXT, max_size=3),
    extra=st.text(max_size=40),
)
@settings(max_examples=500, deadline=None)
def test_read_page_never_raises_and_returns_only_the_contract_shapes(
    limits: list[str], cursors: list[str], extra: str
) -> None:
    parts = [f"limit={quote(v, safe='')}" for v in limits]
    parts += [f"cursor={quote(v, safe='')}" for v in cursors]
    parts.append(f"other={quote(extra, safe='')}")  # 다른 이름의 쿼리는 상관없다
    got = read_page("&".join(parts), default=20, maximum=50)  # 예외가 나면 실패
    # limit 규칙은 cursor와 상관없이 먼저 정해진다.
    if len(limits) > 1 or (limits and expected_limit(limits[0], 50) is None):
        assert got == "invalid_limit", got
        return
    if len(cursors) > 1 or (cursors and not 1 <= len(cursors[0]) <= 200):
        assert got == "invalid_cursor", got
        return
    if got == "invalid_cursor":
        assert cursors, "커서가 없으면 invalid_cursor가 아니다"
        return
    assert isinstance(got, tuple) and len(got) == 2, got
    limit, after = got
    assert limit == (expected_limit(limits[0], 50) if limits else 20)
    if not cursors:
        assert after is None
    if after is not None:
        at, item = after
        assert isinstance(at, datetime) and at.utcoffset() is not None
        assert isinstance(item, uuid.UUID)


@given(value=st.text(max_size=30))
@settings(max_examples=500, deadline=None)
def test_read_page_limit_follows_the_ascii_digit_rule_for_any_string(value: str) -> None:
    got = read_page(q(limit=value), default=50, maximum=100)
    n = expected_limit(value, 100)
    assert got == ("invalid_limit" if n is None else (n, None)), (value, got)
