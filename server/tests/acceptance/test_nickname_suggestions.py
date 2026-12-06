"""계약: `docs/architecture/contracts/answers.md` "`POST /me/nickname-suggestions`"
(#76 2b, N9, 0f09585).

- 요청 `{"nickname": str}`(다른 키 무시). 닉네임이 있어도 없어도 부를 수 있다.
- 검사 순서: ① `400 invalid_body` ② `400 invalid_nickname`(막는 이름 포함) ③ `429` ④ 성공.
- 성공 `200 {"suggestions": [str, ...]}` 0-3개(찾을 수 있으면 3개). 각 제안은 정확히 `M + " " + B`
  또는 `M + " " + N`(B = 요청 정리 값에서 U+0020을 모두 뺀 값, M ∈ `modifiers`, N ∈ `nouns`).
  `M + " " + N`은 `M + " " + B`가 조건을 만족하지 못할 때만 쓴다.
- 각 제안: 정리해도 바뀌지 않는다. 닉네임 규칙과 막는 이름을 통과한다(1-20자). 숫자 꼬리표가 없다.
  제안끼리 비교 키가 다르고 요청의 비교 키와 다르다. 다른 계정의 `nickname_key`도, 다른 계정이
  잡아 둔 키도 아니다. 서버는 제안을 잡아 두지 않는다.
- 요청 제한: 아이콘 후보와 같은 규칙과 숫자(1분 10번, 1시간 100번, `Retry-After`), 따로 센다.
  수락(`200`)만 센다. 동시에 많이 요청해도 제한을 넘는 수락은 없고 응답은 `200`·`429`뿐.
- 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 `nickname`이 없고, `nickname_key`는 이
  요청이 만든 후보의 키와 같은 값만 나올 수 있다.

"찾을 수 있으면 3개"는 쓰이는 이름이 거의 없는 DB에서만 본다(찾는 횟수는 테스트하지 않는다).
"""

from __future__ import annotations

import json
import re
from datetime import timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import FakeClock, run_concurrently
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    Captured,
    Person,
    assert_error,
    capture_app_sql,
    is_select,
    json_bytes,
    markers_in_rows,
    nickname_key_of,
    nickname_precis,
    nickname_result,
    rerun_selects,
    temp_nickname,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import (
    DAYS_30,
    Words,
    assert_suggestions,
    hold_rows,
    insert_holds,
    insert_named_users,
    is_blocked,
    load_words,
    profile_now,
)

SEC = timedelta(seconds=1)
REQUEST = "Qz별"  # 짧고, 반드시 있는 막는 낱말의 글자가 없는 이름


def b_of(nickname: str) -> str:
    return nickname_precis(nickname).replace(" ", "")


def shape_of(s: str, request: str, words: Words) -> str:
    """제안의 모양: `"MB"`, `"MN"`. 둘 다 아니면 실패한다."""
    b = b_of(request)
    if any(s == f"{m} {b}" for m in words.modifiers):
        return "MB"
    if any(s == f"{m} {n}" for m in words.modifiers for n in words.nouns):
        return "MN"
    raise AssertionError(f"제안이 계약의 두 모양이 아니다: {s!r}")


def assert_each_suggestion(out: list[str], request: str, words: Words) -> None:
    keys = [nickname_key_of(s) for s in out]
    assert len(set(keys)) == len(keys), out
    assert nickname_key_of(nickname_precis(request)) not in keys, out
    for s in out:
        shape_of(s, request, words)
        assert nickname_result(s) == s, s  # 정리해도 그대로, 규칙 통과, 1-20자
        assert not is_blocked(s, words), s


def suggest_ok(api: AnswerApi, p: Person, request: str, words: Words) -> list[str]:
    out = assert_suggestions(api.nickname_suggestions(p.token, {"nickname": request}))
    assert_each_suggestion(out, request, words)
    return out


def mb_candidates(request: str, words: Words) -> list[str]:
    b = b_of(request)
    return [
        f"{m} {b}"
        for m in words.modifiers
        if nickname_result(f"{m} {b}") == f"{m} {b}" and not is_blocked(f"{m} {b}", words)
    ]


def mn_candidates(words: Words) -> list[str]:
    return [f"{m} {n}" for m in words.modifiers for n in words.nouns]


# ---------------------------------------------------------------- 모양


def test_suggestions_for_a_free_short_name_are_three_valid_names_of_the_contract_shapes(
    aapi: AnswerApi,
) -> None:
    words = load_words()
    usable = {nickname_key_of(s) for s in mb_candidates(REQUEST, words)}
    assert len(usable) >= 3, "테스트 전제: 목록으로 M + B를 3개 이상 만들 수 있다"
    for has_nickname in (False, True):
        p = aapi.person(temp_nickname() if has_nickname else None)
        out = suggest_ok(aapi, p, REQUEST, words)
        assert len(out) == 3, out


def test_suggestions_never_carry_a_number_tag(aapi: AnswerApi) -> None:
    words = load_words()
    p = aapi.person()
    for request in ("Qz별", "별빛 Qz", "Gini"):
        for s in suggest_ok(aapi, p, request, words):
            extra = s.replace(b_of(request), "")
            assert not any(c.isdigit() for c in extra), s


def test_a_long_name_gets_only_modifier_noun_suggestions(aapi: AnswerApi) -> None:
    words = load_words()
    request = "가다라마바사아자차카타파하가다라마바사아"  # 20자: M + " " + B는 20자를 넘는다
    assert len(request) == 20 and not is_blocked(request, words)
    p = aapi.person()
    out = suggest_ok(aapi, p, request, words)
    assert out, "M + N 모양으로 찾을 수 있다"
    assert {shape_of(s, request, words) for s in out} == {"MN"}, out


def test_b_drops_the_spaces_of_the_request(aapi: AnswerApi) -> None:
    words = load_words()
    p = aapi.person()
    out = suggest_ok(aapi, p, "  Q z 별 ", words)
    assert out
    for s in out:
        if shape_of(s, "Qz별", words) == "MB":
            assert s.endswith(" Qz별"), s


def test_other_keys_in_the_body_are_ignored_and_nothing_is_saved(
    aapi: AnswerApi,
) -> None:
    words = load_words()
    p = aapi.person()
    r = aapi.nickname_suggestions(p.token, {"nickname": REQUEST, "count": 99, "icon": {}})
    assert_each_suggestion(assert_suggestions(r), REQUEST, words)
    assert profile_now(aapi, p)["nickname"] is None


@pytest.mark.parametrize(
    "content",
    [b"{", b"[]", b'"Qz"', b"null", b"{}", b'{"nickname": 3}'],
    ids=["broken", "array", "string", "null", "no-key", "not-string"],
)
def test_a_bad_body_is_400(aapi: AnswerApi, content: bytes) -> None:
    p = aapi.person()
    r = aapi.nickname_suggestions_raw(p.token, content)
    assert r.status_code == 400, r.text
    assert r.json() in ({"error": "invalid_body"}, {"error": "invalid_nickname"})
    if content in (b"{", b"[]", b'"Qz"', b"null"):
        assert_error(r, 400, "invalid_body")


@pytest.mark.parametrize(
    "value",
    ["", "   ", "가" * 21, "Gini​", "지\t니", "나", "관리자"],
    ids=["empty", "spaces", "21-chars", "zwsp", "tab", "na", "admin"],
)
def test_an_invalid_or_blocked_request_name_is_400_invalid_nickname(
    aapi: AnswerApi, value: str
) -> None:
    p = aapi.person()
    assert_error(aapi.nickname_suggestions(p.token, {"nickname": value}), 400, "invalid_nickname")
    r = aapi.nickname_suggestions_raw(p.token, json_bytes({"nickname": "a\ud800"}))
    assert_error(r, 400, "invalid_nickname")


def test_suggestions_require_login(aapi: AnswerApi) -> None:
    r = aapi.nickname_suggestions(None, {"nickname": REQUEST})
    assert_error(r, 401, "unauthorized")
    assert r.headers.get("www-authenticate") == "Bearer"


# ---------------------------------------------------------------- 쓰이거나 잡아 둔 이름


async def test_suggestions_skip_names_other_accounts_use_or_hold_and_are_free_to_take(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    words = load_words()
    mb = mb_candidates(REQUEST, words)
    assert len(mb) >= 2, "테스트 전제"
    # M + B를 모두 막는다: 반은 다른 계정의 지금 이름(띄어쓰기 없이 저장), 반은 잡아 둔 이름.
    used = [s.replace(" ", "") for s in mb[::2]]
    held_keys = [nickname_key_of(s) for s in mb[1::2]]
    await insert_named_users(auth_db, used, clock())
    [holder] = await insert_named_users(auth_db, ["잡는사람Qz"], clock())
    await insert_holds(auth_db, holder, held_keys, clock() + DAYS_30)
    taken = {nickname_key_of(s) for s in mb}

    viewer = aapi.person()
    for _ in range(3):
        out = suggest_ok(aapi, viewer, REQUEST, words)
        assert out, "M + N 모양으로 찾을 수 있다"
        assert not {nickname_key_of(s) for s in out} & taken, out
        assert {shape_of(s, REQUEST, words) for s in out} == {"MN"}, out
        # 돌려받은 제안은 다른 계정이 바로 지을 수 있다.
        for s in out:
            taker = aapi.person()
            r = aapi.post_profile(taker.token, {"nickname": s, "icon": fresh_icon()})
            assert r.status_code == 201, (s, r.text)
            taken.add(nickname_key_of(s))
        clock.advance(SEC)


async def test_a_released_hold_is_suggested_again(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    # 두 모양의 후보 전부를 다른 계정이 잡아 두었지만 모두 이미 풀렸다(`clock() >= release_at`).
    words = load_words()
    every = {nickname_key_of(s) for s in [*mb_candidates(REQUEST, words), *mn_candidates(words)]}
    [holder] = await insert_named_users(auth_db, ["잡는사람Qz"], clock())
    await insert_holds(auth_db, holder, sorted(every), clock())
    viewer = aapi.person()
    out = suggest_ok(aapi, viewer, REQUEST, words)
    assert len(out) == 3, out
    assert {nickname_key_of(s) for s in out} <= every


async def test_suggestions_are_not_held_for_the_requester(aapi: AnswerApi, auth_db: Any) -> None:
    words = load_words()
    viewer = aapi.person()
    out = suggest_ok(aapi, viewer, REQUEST, words)
    assert await hold_rows(auth_db) == {}
    other = aapi.person()
    r = aapi.post_profile(other.token, {"nickname": out[0], "icon": fresh_icon()})
    assert r.status_code == 201, r.text


def test_ones_own_current_name_as_the_request_is_never_suggested_back(aapi: AnswerApi) -> None:
    words = load_words()
    m, n = words.modifiers[0], words.nouns[0]
    p = aapi.person(f"{m} {n}")
    for _ in range(3):
        out = suggest_ok(aapi, p, f"{m}{n}", words)
        assert nickname_key_of(f"{m} {n}") not in {nickname_key_of(s) for s in out}


# ---------------------------------------------------------------- 성질

PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    max_examples=60,
)
LETTERS = st.sampled_from(list("가다라마바별빛숲abcXYZ019 "))


def test_any_valid_request_gets_suggestions_of_the_contract_shapes(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    words = load_words()
    p = aapi.person()

    @given(request=st.text(alphabet=LETTERS, min_size=1, max_size=20))
    @PROPERTY_SETTINGS
    def check(request: str) -> None:
        clock.advance(7 * SEC)  # 1분 10번 제한 아래로
        r = aapi.nickname_suggestions(p.token, {"nickname": request})
        if nickname_result(request) is None or is_blocked(request, words):
            assert_error(r, 400, "invalid_nickname")
            return
        assert_each_suggestion(assert_suggestions(r), request, words)

    check()


# ---------------------------------------------------------------- 요청 제한


def assert_too_many(r: httpx.Response, retry_after: int) -> None:
    assert_error(r, 429, "too_many_requests")
    assert r.headers.get("retry-after") == str(retry_after), (r.headers.get("retry-after"), r.text)


def ok(api: AnswerApi, p: Person) -> None:
    assert_suggestions(api.nickname_suggestions(p.token, {"nickname": REQUEST}))


def test_the_eleventh_request_in_60_seconds_is_429_until_exactly_60_seconds_later(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    me = aapi.person()
    other = aapi.person()
    t0 = clock()
    for _ in range(10):
        ok(aapi, me)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 60)
    ok(aapi, other)  # 계정 단위
    clock.set(t0 + timedelta(seconds=30.7))
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 30)
    clock.set(t0 + 60 * SEC - ONE_US)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 1)
    clock.set(t0 + 60 * SEC)
    ok(aapi, me)


def test_the_101st_request_in_an_hour_is_429_with_retry_after_of_the_later_limit(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    me = aapi.person()
    t0 = clock()
    for minute in range(10):
        clock.set(t0 + minute * 60 * SEC)
        for _ in range(10):
            ok(aapi, me)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 3060)
    clock.set(t0 + 600 * SEC)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 3000)
    clock.set(t0 + 3600 * SEC - ONE_US)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 1)
    clock.set(t0 + 3600 * SEC)
    ok(aapi, me)


def test_rejected_requests_are_not_counted_and_400_comes_before_429(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    me = aapi.person()
    t0 = clock()
    for _ in range(5):  # 400은 세지 않는다
        assert_error(
            aapi.nickname_suggestions(me.token, {"nickname": "나"}), 400, "invalid_nickname"
        )
        assert_error(aapi.nickname_suggestions_raw(me.token, b"{"), 400, "invalid_body")
    for _ in range(10):
        ok(aapi, me)
    clock.set(t0 + 30 * SEC)
    # 제한에 걸린 동안에도 본문·닉네임 검사가 먼저다.
    assert_error(aapi.nickname_suggestions_raw(me.token, b"{"), 400, "invalid_body")
    assert_error(aapi.nickname_suggestions(me.token, {"nickname": "나"}), 400, "invalid_nickname")
    for _ in range(10):
        assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 30)
    clock.set(t0 + 60 * SEC)
    for _ in range(10):
        ok(aapi, me)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 60)


def test_suggestions_and_icon_candidates_are_counted_separately(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    me = aapi.person()
    for _ in range(10):
        ok(aapi, me)
    assert_too_many(aapi.nickname_suggestions(me.token, {"nickname": REQUEST}), 60)
    for _ in range(10):
        assert aapi.icon_candidates(me.token).status_code == 200
    assert_error(aapi.icon_candidates(me.token), 429, "too_many_requests")

    clock.advance(61 * SEC)
    for _ in range(10):
        assert aapi.icon_candidates(me.token).status_code == 200
    for _ in range(10):
        ok(aapi, me)


APPS = 4
BURST = 30
ROUNDS = 3


def test_concurrent_requests_never_accept_more_than_the_limit(
    answer_app_factory: AnswerAppFactory, clock: FakeClock
) -> None:
    apps = [answer_app_factory() for _ in range(APPS)]
    me = apps[0].person()
    for rnd in range(ROUNDS):
        results = run_concurrently(
            [
                partial(apps[i % APPS].nickname_suggestions, me.token, {"nickname": REQUEST})
                for i in range(BURST)
            ]
        )
        statuses = [r.status_code for r in results]
        assert set(statuses) <= {200, 429}, [(r.status_code, r.text) for r in results]
        assert statuses.count(200) <= 10, (rnd, statuses)
        left = 10 - statuses.count(200)
        follow = [
            apps[0].nickname_suggestions(me.token, {"nickname": REQUEST}) for _ in range(left + 1)
        ]
        assert [f.status_code for f in follow[:-1]] == [200] * left, (rnd, statuses)
        assert follow[-1].status_code == 429, (rnd, statuses)
        clock.advance(61 * SEC)


# ---------------------------------------------------------------- SELECT 결과 행


def whole_markers_in_rows(rows: list[list[Any]], markers: set[str]) -> set[str]:
    """`markers_in_rows`와 같되 표식 앞뒤가 글자(`\\w`)가 아닐 때만 찾은 것으로 친다.

    표식 `엽서 Qz별`은 이 요청의 정당한 후보 `그림엽서 Qz별` 안에 부분 문자열로 들어 있다.
    값 통째로, 또는 JSON·배열 안의 한 값으로 나온 표식은 그대로 잡는다.
    """
    found = markers_in_rows(rows, markers)
    return {
        m
        for m in found
        if any(re.search(rf"(?<!\w){re.escape(m)}(?!\w)", s) for s in _row_strings(rows))
    }


def _row_strings(rows: list[list[Any]]) -> list[str]:
    return [s for row in rows for v in row for s in _texts(v)]


def _texts(v: Any) -> list[str]:
    """한 값 안의 문자열들. 배열·복합 타입은 원소마다, 사전은 JSON 한 덩어리로."""
    if v is None:
        return []
    if isinstance(v, bytes | bytearray | memoryview):
        return [bytes(v).decode("utf-8", errors="replace")]
    if isinstance(v, dict):
        return [json.dumps(v, ensure_ascii=False, default=str)]
    if isinstance(v, list | tuple | set | frozenset):
        return [s for x in v for s in _texts(x)]
    if hasattr(v, "values") and callable(v.values):  # asyncpg Record (복합 타입)
        return [s for x in v.values() for s in _texts(x)]
    return [str(v)]


async def test_suggestion_selects_return_no_other_accounts_nickname_or_unrelated_key(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    words = load_words()
    mb = mb_candidates(REQUEST, words)
    # 후보가 될 수 있는 이름을 다른 계정이 띄어 쓴 모양 그대로 쓴다(저장 값 `M B`는 키와 다르다).
    candidate_users = mb[::2]
    await insert_named_users(auth_db, candidate_users, clock())
    # 후보와 상관없는 계정과 잡아 둔 키: 어떤 SELECT 결과에도 나오면 안 된다.
    unrelated = [f"누설Qx{i}Zv" for i in range(30)]
    ids = await insert_named_users(auth_db, unrelated, clock())
    await insert_holds(auth_db, ids[0], [f"잡힌qx{i}zv" for i in range(30)], clock() + DAYS_30)
    viewer = aapi.person()
    markers = set(candidate_users) | set(unrelated) | {nickname_key_of(u) for u in unrelated}
    markers |= {f"잡힌qx{i}zv" for i in range(30)}
    for _ in range(5):
        with capture_app_sql() as captured:
            r = aapi.nickname_suggestions(viewer.token, {"nickname": REQUEST})
        out = assert_suggestions(r)
        selects: list[Captured] = [c for c in captured if is_select(c.statement)]
        rows = await rerun_selects(auth_db, selects)
        leaked = whole_markers_in_rows(rows, markers)
        assert leaked == set(), sorted(leaked)[:5]
        assert not whole_markers_in_rows([[r.text], out], markers)
        assert not {nickname_key_of(s) for s in out} & {nickname_key_of(u) for u in candidate_users}
        clock.advance(SEC)


# ---------------------------------------------------------------- 응답 순서 (53cb0e9)


def assert_mb_before_mn(out: list[str], request: str, words: Words) -> list[str]:
    shapes = [shape_of(s, request, words) for s in out]
    if "MN" in shapes:
        assert "MB" not in shapes[shapes.index("MN") :], out
    return shapes


def test_a_free_short_name_gets_modifier_plus_name_suggestions_first(aapi: AnswerApi) -> None:
    words = load_words()
    p = aapi.person()
    out = suggest_ok(aapi, p, REQUEST, words)
    shapes = assert_mb_before_mn(out, REQUEST, words)
    assert shapes[0] == "MB", out


async def test_when_only_one_modifier_plus_name_is_free_it_comes_first_then_modifier_noun(
    aapi: AnswerApi, auth_db: Any, clock: FakeClock
) -> None:
    words = load_words()
    mb = mb_candidates(REQUEST, words)
    assert len(mb) >= 2, "테스트 전제"
    free, taken = mb[0], mb[1:]
    [holder] = await insert_named_users(auth_db, ["잡는사람Qz"], clock())
    await insert_holds(auth_db, holder, [nickname_key_of(s) for s in taken], clock() + DAYS_30)
    viewer = aapi.person()
    for _ in range(3):
        out = suggest_ok(aapi, viewer, REQUEST, words)
        shapes = assert_mb_before_mn(out, REQUEST, words)
        assert out[0] == free, out
        assert shapes == ["MB", "MN", "MN"], out
        clock.advance(SEC)


def test_any_request_lists_every_modifier_plus_name_before_any_modifier_noun(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    words = load_words()
    p = aapi.person()

    @given(request=st.text(alphabet=LETTERS, min_size=1, max_size=20))
    @PROPERTY_SETTINGS
    def check(request: str) -> None:
        if nickname_result(request) is None or is_blocked(request, words):
            return
        clock.advance(7 * SEC)
        out = suggest_ok(aapi, p, request, words)
        assert_mb_before_mn(out, request, words)

    check()
