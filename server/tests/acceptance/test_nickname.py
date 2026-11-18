"""계약: `docs/architecture/contracts/answers.md` "`GET /me/nickname`", "`PUT /me/nickname`",
"공통", "경계와 오류"(닉네임).

- 로그인 필요. 401 + `WWW-Authenticate: Bearer`.
- PUT 검사 순서: ① 본문 JSON 객체 → `400 invalid_body` ② `nickname`.
- `nickname`: 문자열. NFC 정규화 → 앞뒤 공백 제거 → 1~20자, 금지 글자(U+0000, 짝 없는 서로게이트)
  없음. 아니면 `400 invalid_nickname`. 저장·응답은 그 값.
- 다른 계정의 `nickname_key`(ASCII `A`~`Z`만 소문자로 바꾼 값)와 같으면 `409 nickname_taken`.
  자기 지금 값과 키가 같으면 겹침이 아니다.
- 성공하면 `nickname`, `nickname_key`, 그 계정의 모든 답 `author_nickname`이 한 트랜잭션으로 바뀐다.
  실패한 요청은 아무것도 바꾸지 않는다.
- 동시에 같은 키를 요청하면 정확히 하나만 200, 나머지 409(503이 아니다).
"""

from __future__ import annotations

import unicodedata
import uuid
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import select

# isort: split
from app.db.models import Answer, User
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    e164,
    phone_leak_forms,
    run_concurrently,
)
from tests.acceptance.support_answers import (
    AnswerApi,
    AnswerAppFactory,
    Person,
    ascii_lower,
    assert_error,
    assert_unauthorized,
    json_bytes,
    nfc_strip,
)

COMBINING_ACUTE = "́"
JINI_NFC = "지니"
JINI_NFD = unicodedata.normalize("NFD", JINI_NFC)
KELVIN = "\u212a"  # KELVIN SIGN: NFC로 정규화하면 ASCII "K"(U+004B)가 된다
FULLWIDTH_GINI = "\uff27\uff29\uff2e\uff29"  # 전각 GINI


def put_ok(api: AnswerApi, p: Person, nickname: str) -> str:
    r = api.put_nickname(p.token, {"nickname": nickname})
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"nickname"}, body
    assert isinstance(body["nickname"], str)
    value: str = body["nickname"]
    return value


def get_value(api: AnswerApi, p: Person) -> str | None:
    r = api.get_nickname(p.token)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"nickname"}, body
    value: str | None = body["nickname"]
    return value


async def stored_user(engine: Any, user_id: str) -> tuple[str | None, str | None]:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                select(User.nickname, User.nickname_key).where(User.id == uuid.UUID(user_id))
            )
        ).one()
    return row[0], row[1]


async def stored_author_nicknames(engine: Any, user_id: str) -> list[str]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            select(Answer.author_nickname).where(Answer.user_id == uuid.UUID(user_id))
        )
        return [r[0] for r in rows]


# ---------------------------------------------------------------- GET


def test_a_new_account_has_no_nickname(aapi: AnswerApi) -> None:
    p = aapi.person()
    assert get_value(aapi, p) is None


def test_get_returns_the_nickname_that_was_set(aapi: AnswerApi) -> None:
    p = aapi.person()
    put_ok(aapi, p, "지니")
    assert get_value(aapi, p) == "지니"


def test_get_returns_only_the_session_accounts_nickname(aapi: AnswerApi) -> None:
    a = aapi.person("앨리스")
    b = aapi.person()
    assert get_value(aapi, a) == "앨리스"
    assert get_value(aapi, b) is None


# ---------------------------------------------------------------- 인증

NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
def test_nickname_endpoints_without_a_valid_login_are_401(
    aapi: AnswerApi, authorization: str | None
) -> None:
    assert_unauthorized(aapi.get_nickname(None, authorization=authorization))
    assert_unauthorized(aapi.put_nickname(None, {"nickname": "지니"}, authorization=authorization))
    assert_unauthorized(aapi.put_nickname_raw(None, b"{", authorization=authorization))


async def test_a_logged_out_or_expired_session_cannot_set_a_nickname(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person()
    assert aapi.logout(p.token).status_code == 204
    assert_unauthorized(aapi.put_nickname(p.token, {"nickname": "지니"}))
    q = aapi.person()
    aapi.clock.advance(timedelta(days=30))
    assert_unauthorized(aapi.put_nickname(q.token, {"nickname": "지니"}))
    assert_unauthorized(aapi.get_nickname(q.token))
    assert await stored_user(auth_db, p.user_id) == (None, None)
    assert await stored_user(auth_db, q.user_id) == (None, None)


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer", id="bearer-without-token"),
    ],
)
def test_with_a_naive_clock_nickname_requests_without_a_bearer_token_are_401(
    answer_app_factory: AnswerAppFactory, authorization: str | None
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.get_nickname(None, authorization=authorization))
    assert_unauthorized(naive.put_nickname_raw(None, b"{", authorization=authorization))


async def test_with_a_naive_clock_a_well_formed_token_is_503_before_the_body_check(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, auth_db: Any
) -> None:
    p = aapi.person()
    naive = answer_app_factory(app_clock=NaiveClock())
    responses = {
        "get": naive.get_nickname(p.token),
        "valid": naive.put_nickname(p.token, {"nickname": "지니"}),
        "broken json": naive.put_nickname_raw(p.token, b"{"),
        "bad nickname": naive.put_nickname(p.token, {"nickname": ""}),
        "unknown token": naive.put_nickname("unknownTokenUnknownToken0123", {"nickname": "x"}),
    }
    for name, r in responses.items():
        assert_error(r, 503, "unavailable")
        assert name
    assert await stored_user(auth_db, p.user_id) == (None, None)


# ---------------------------------------------------------------- ① 본문


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"", id="empty"),
        pytest.param(b"{", id="broken"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'["nickname"]', id="array-of-string"),
        pytest.param(b'"gini"', id="string"),
        pytest.param(b"1", id="number"),
        pytest.param(b"null", id="null"),
        pytest.param(b'{"nickname": "gini"', id="truncated"),
    ],
)
async def test_a_body_that_is_not_a_json_object_is_400_invalid_body(
    aapi: AnswerApi, auth_db: Any, content: bytes
) -> None:
    p = aapi.person()
    assert_error(aapi.put_nickname_raw(p.token, content), 400, "invalid_body")
    assert await stored_user(auth_db, p.user_id) == (None, None)


def test_other_keys_in_the_body_are_ignored(aapi: AnswerApi) -> None:
    p = aapi.person()
    other = aapi.person()
    r = aapi.put_nickname(
        p.token, {"nickname": "지니", "user_id": other.user_id, "nickname_key": "zzz", "x": 1}
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": "지니"}
    assert get_value(aapi, other) is None


# ---------------------------------------------------------------- ② nickname 형식


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("가", id="1-char"),
        pytest.param("가" * 20, id="20-chars"),
        pytest.param("a" * 20, id="20-ascii"),
        pytest.param("  " + "가" * 20 + "\n\t", id="20-after-strip"),
        pytest.param("　지니　", id="ideographic-space-stripped"),
        pytest.param(unicodedata.normalize("NFD", "가" * 20), id="40-nfd-code-points-are-20-nfc"),
        pytest.param(("e" + COMBINING_ACUTE) * 20, id="decomposed-e-acute-x20"),
        pytest.param("지 니", id="inner-space-kept"),
        pytest.param("🎄트리", id="emoji"),
    ],
)
def test_a_nickname_that_is_1_to_20_characters_after_nfc_and_strip_is_saved_as_that_value(
    aapi: AnswerApi, value: str
) -> None:
    p = aapi.person()
    expected = nfc_strip(value)
    assert 1 <= len(expected) <= 20
    assert put_ok(aapi, p, value) == expected
    assert get_value(aapi, p) == expected


async def test_an_nfd_nickname_is_stored_as_nfc(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person()
    assert JINI_NFD != JINI_NFC
    assert put_ok(aapi, p, JINI_NFD) == JINI_NFC
    assert await stored_user(auth_db, p.user_id) == (JINI_NFC, JINI_NFC)


MISSING = object()


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(MISSING, id="missing"),
        pytest.param(None, id="null"),
        pytest.param(1, id="number"),
        pytest.param(True, id="bool"),
        pytest.param(["지니"], id="array"),
        pytest.param({"nickname": "지니"}, id="object"),
        pytest.param("", id="empty"),
        pytest.param("   ", id="spaces-only"),
        pytest.param("\t\n　", id="unicode-whitespace-only"),
        pytest.param("가" * 21, id="21-chars"),
        pytest.param(" " + "가" * 21 + " ", id="21-after-strip"),
        pytest.param(unicodedata.normalize("NFD", "가" * 21), id="21-nfc-chars-sent-as-nfd"),
        pytest.param("a" * 21, id="21-ascii"),
        pytest.param("지\x00니", id="nul-inside"),
        pytest.param("\x00", id="nul-only"),
    ],
)
async def test_an_invalid_nickname_is_400_invalid_nickname_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, value: object
) -> None:
    p = aapi.person()
    put_ok(aapi, p, "원래")
    body: dict[str, Any] = {} if value is MISSING else {"nickname": value}
    assert_error(aapi.put_nickname(p.token, body), 400, "invalid_nickname")
    assert get_value(aapi, p) == "원래"
    assert await stored_user(auth_db, p.user_id) == ("원래", "원래")


@pytest.mark.parametrize("escape", ["\ud800", "\udfff", "\udc00지니", "지니\ud83c"])
async def test_a_nickname_with_an_unpaired_surrogate_is_400_invalid_nickname(
    aapi: AnswerApi, auth_db: Any, escape: str
) -> None:
    p = aapi.person()
    r = aapi.put_nickname_raw(p.token, json_bytes({"nickname": escape}))
    assert_error(r, 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == (None, None)


def test_a_paired_surrogate_escape_is_a_normal_character(aapi: AnswerApi) -> None:
    p = aapi.person()
    r = aapi.put_nickname_raw(p.token, json_bytes({"nickname": "트리🎄"}))
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": "트리🎄"}


# ---------------------------------------------------------------- nickname_key


@pytest.mark.parametrize(
    ("value", "key"),
    [
        ("Gini", "gini"),
        ("GINI", "gini"),
        ("gini", "gini"),
        ("지니", "지니"),
        ("Ärger", "Ärger"),
        ("ÉCOLE", "École"),
        ("STRASSE", "strasse"),
        ("Straße", "straße"),
        (KELVIN, "k"),  # NFC가 먼저: KELVIN SIGN -> "K" -> 키 "k"
        (FULLWIDTH_GINI, FULLWIDTH_GINI),  # 전각 문자
        ("A-Z_0", "a-z_0"),
    ],
)
async def test_nickname_key_lowercases_only_ascii_a_to_z(
    aapi: AnswerApi, auth_db: Any, value: str, key: str
) -> None:
    p = aapi.person()
    saved = put_ok(aapi, p, value)
    assert saved == nfc_strip(value)
    assert await stored_user(auth_db, p.user_id) == (saved, key)
    assert ascii_lower(saved) == key


async def test_nickname_and_nickname_key_change_together(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person()
    put_ok(aapi, p, "Gini")
    put_ok(aapi, p, "Tree")
    assert await stored_user(auth_db, p.user_id) == ("Tree", "tree")


# ---------------------------------------------------------------- 겹침


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("Gini", "gini", id="Gini-then-gini"),
        pytest.param("gini", "Gini", id="gini-then-Gini"),
        pytest.param("gini", "GINI", id="gini-then-GINI"),
        pytest.param("gIni", "GinI", id="mixed-case"),
        pytest.param("지니", "지니", id="same-hangul"),
        pytest.param(JINI_NFC, JINI_NFD, id="nfc-then-nfd"),
        pytest.param(JINI_NFD, JINI_NFC, id="nfd-then-nfc"),
        pytest.param("gini", "  gini  ", id="spaces-around"),
        pytest.param("Gini Tree", "gini tree", id="with-inner-space"),
        pytest.param("k", KELVIN, id="kelvin-sign-is-K-after-nfc"),
        pytest.param("e" + COMBINING_ACUTE, "\u00e9", id="decomposed-e-acute"),
    ],
)
async def test_a_nickname_whose_key_another_account_has_is_409_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, first: str, second: str
) -> None:
    a = aapi.person()
    b = aapi.person()
    saved_a = put_ok(aapi, a, first)
    put_ok(aapi, b, "원래")
    assert_error(aapi.put_nickname(b.token, {"nickname": second}), 409, "nickname_taken")
    assert get_value(aapi, b) == "원래"
    assert get_value(aapi, a) == saved_a
    assert await stored_user(auth_db, b.user_id) == ("원래", "원래")


def test_an_account_without_a_nickname_gets_409_for_a_taken_one_and_stays_null(
    aapi: AnswerApi,
) -> None:
    a = aapi.person("Gini")
    b = aapi.person()
    assert_error(aapi.put_nickname(b.token, {"nickname": "gini"}), 409, "nickname_taken")
    assert get_value(aapi, b) is None
    assert get_value(aapi, a) == "Gini"


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("Ä", "ä", id="non-ascii-case"),
        pytest.param("ÉCOLE", "école", id="non-ascii-capital"),
        pytest.param("STRASSE", "straße", id="sharp-s-not-folded"),
        pytest.param("gini", FULLWIDTH_GINI, id="fullwidth-is-different"),
        pytest.param("gini", "gini2", id="different"),
        pytest.param("지니", "지 니", id="inner-space-differs"),
        pytest.param("é", "e", id="accent-differs"),
    ],
)
def test_nicknames_that_differ_beyond_ascii_case_do_not_collide(
    aapi: AnswerApi, first: str, second: str
) -> None:
    a = aapi.person()
    b = aapi.person()
    put_ok(aapi, a, first)
    assert put_ok(aapi, b, second) == second


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("gini", "Gini", id="case-change"),
        pytest.param("Gini", "Gini", id="same-value"),
        pytest.param("GINI", "gini", id="to-lower"),
        pytest.param(JINI_NFC, JINI_NFD, id="same-as-nfd"),
    ],
)
async def test_changing_to_a_value_with_my_own_key_is_not_a_collision(
    aapi: AnswerApi, auth_db: Any, first: str, second: str
) -> None:
    p = aapi.person()
    put_ok(aapi, p, first)
    saved = put_ok(aapi, p, second)
    assert saved == nfc_strip(second)
    assert await stored_user(auth_db, p.user_id) == (saved, ascii_lower(saved))


def test_a_nickname_given_up_by_one_account_can_be_taken_by_another(aapi: AnswerApi) -> None:
    a = aapi.person("gini")
    b = aapi.person()
    assert_error(aapi.put_nickname(b.token, {"nickname": "Gini"}), 409, "nickname_taken")
    put_ok(aapi, a, "트리")
    assert put_ok(aapi, b, "Gini") == "Gini"
    assert_error(aapi.put_nickname(a.token, {"nickname": "GINI"}), 409, "nickname_taken")


# ---------------------------------------------------------------- 답의 author_nickname


async def test_changing_the_nickname_changes_author_nickname_of_all_my_answers(
    aapi: AnswerApi, auth_db: Any
) -> None:
    owner = aapi.person("주인")
    me = aapi.person("처음이름")
    other = aapi.person("남")
    s1 = aapi.new_season(owner, ["하나", "둘"])
    s2 = aapi.new_season(owner, ["셋"])
    for s in (s1, s2):
        for q in s["questions"]:
            aapi.answer(me, s["invite_code"], q["id"], "내 답")
    aapi.answer(other, s1["invite_code"], s1["questions"][0]["id"], "남의 답")

    put_ok(aapi, me, "새이름")

    assert await stored_author_nicknames(auth_db, me.user_id) == ["새이름"] * 3
    assert await stored_author_nicknames(auth_db, other.user_id) == ["남"]
    for s in (s1, s2):
        tree = aapi.tree_ok(me, s["invite_code"])
        mine = [a for a in tree["answers"] if a["is_mine"]]
        assert mine and all(a["author_nickname"] == "새이름" for a in mine)
        assert all(a["author_nickname"] == "남" for a in tree["answers"] if not a["is_mine"])


async def test_a_rejected_nickname_change_leaves_my_answers_alone(
    aapi: AnswerApi, auth_db: Any
) -> None:
    owner = aapi.person("주인2")
    me = aapi.person("내이름")
    aapi.person("Taken")
    s = aapi.new_season(owner)
    aapi.answer(me, s["invite_code"], s["questions"][0]["id"], "답")
    assert_error(aapi.put_nickname(me.token, {"nickname": "taken"}), 409, "nickname_taken")
    assert_error(aapi.put_nickname(me.token, {"nickname": ""}), 400, "invalid_nickname")
    assert_error(aapi.put_nickname_raw(me.token, b"{"), 400, "invalid_body")
    assert await stored_author_nicknames(auth_db, me.user_id) == ["내이름"]
    assert await stored_user(auth_db, me.user_id) == ("내이름", "내이름")


# ---------------------------------------------------------------- 응답에 나오지 않는 것


def test_nickname_responses_contain_no_account_id_or_phone(aapi: AnswerApi) -> None:
    p = aapi.person()
    responses = [
        aapi.get_nickname(p.token),
        aapi.put_nickname(p.token, {"nickname": "지니"}),
        aapi.get_nickname(p.token),
        aapi.put_nickname(p.token, {"nickname": ""}),
    ]
    assert [r.status_code for r in responses] == [200, 200, 200, 400]
    forbidden = [p.user_id, p.user_id.replace("-", ""), mask_phone(e164(p.phone))]
    forbidden += phone_leak_forms(p.phone)
    for r in responses:
        for value in forbidden:
            assert value not in r.text, value


# ---------------------------------------------------------------- 동시성


async def test_concurrent_requests_for_the_same_key_give_exactly_one_200_and_the_rest_409(
    aapi: AnswerApi, auth_db: Any
) -> None:
    people = [aapi.person() for _ in range(12)]
    spellings = ["Gini", "gini", "GINI", "gInI", "GiNi", "giNI"] * 2
    results = run_concurrently(
        [
            partial(aapi.put_nickname, p.token, {"nickname": v})
            for p, v in zip(people, spellings, strict=True)
        ]
    )
    statuses = sorted(r.status_code for r in results)
    assert statuses == [200] + [409] * 11, [(r.status_code, r.text) for r in results]
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "nickname_taken"}
    async with auth_db.connect() as conn:
        keys = (
            await conn.execute(select(User.nickname_key).where(User.nickname_key.is_not(None)))
        ).all()
    assert [k[0] for k in keys] == ["gini"]
    winners = [p for p, r in zip(people, results, strict=True) if r.status_code == 200]
    assert ascii_lower(get_value(aapi, winners[0]) or "") == "gini"


async def test_concurrent_different_nicknames_by_one_account_end_consistent(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 계약(2ab98bc): 응답은 200 또는 409뿐. 끝난 뒤 nickname은 200을 받은 값 중 하나이고
    # 그 계정의 모든 답의 author_nickname이 그 값과 같다.
    owner = aapi.person("동시주인")
    me = aapi.person("처음값")
    s1 = aapi.new_season(owner, ["하나", "둘", "셋"])
    s2 = aapi.new_season(owner, ["넷"])
    for s in (s1, s2):
        for q in s["questions"]:
            aapi.answer(me, s["invite_code"], q["id"], "답")
    values = [f"새이름{i}" for i in range(10)]
    results = run_concurrently(
        [partial(aapi.put_nickname, me.token, {"nickname": v}) for v in values]
    )
    assert {r.status_code for r in results} <= {200, 409}, [
        (r.status_code, r.text) for r in results
    ]
    accepted = {v for v, r in zip(values, results, strict=True) if r.status_code == 200}
    assert accepted, "적어도 하나는 받아들여진다(겹치는 다른 계정이 없다)"
    for v, r in zip(values, results, strict=True):
        if r.status_code == 200:
            assert r.json() == {"nickname": v}
        else:
            assert r.json() == {"error": "nickname_taken"}
    nickname, key = await stored_user(auth_db, me.user_id)
    assert nickname in accepted
    assert key == ascii_lower(nickname or "")
    assert await stored_author_nicknames(auth_db, me.user_id) == [nickname] * 4
    assert get_value(aapi, me) == nickname


# ---------------------------------------------------------------- 성질

NICKNAME_TEXT = st.text(
    alphabet=st.one_of(
        st.characters(exclude_categories=["Cs"]),
        st.sampled_from([" ", "\t", "\n", "　", "\x00", COMBINING_ACUTE, "가", "A", "z"]),
    ),
    max_size=30,
)


def test_any_string_is_saved_as_its_nfc_stripped_form_or_rejected_with_400(
    aapi: AnswerApi,
) -> None:
    p = aapi.person()
    put_ok(aapi, p, "시작")
    state = {"current": "시작"}

    @given(value=st.one_of(NICKNAME_TEXT, st.sampled_from(["가" * 20, "가" * 21, " a "])))
    @settings(
        max_examples=120,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(value: str) -> None:
        expected = nfc_strip(value)
        r = aapi.put_nickname(p.token, {"nickname": value})
        if 1 <= len(expected) <= 20 and "\x00" not in expected:
            assert r.status_code == 200, (value, r.text)
            assert r.json() == {"nickname": expected}
            state["current"] = expected
        else:
            assert_error(r, 400, "invalid_nickname")
        assert get_value(aapi, p) == state["current"]

    check()


async def test_stored_nickname_key_is_always_the_ascii_lowercase_of_the_nickname(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person()
    values = [
        "AbC가",
        "ÀBC",
        "MiXeD Case",
        "ZZZ",
        "Ǆ",
        "ΣΑΣ",
        "İstanbul",
        "ﬀ",
        "\uff3a",
        "@[`{",  # A-Z 바로 앞뒤 글자
    ]
    for v in values:
        saved = put_ok(aapi, p, v)
        nickname, key = await stored_user(auth_db, p.user_id)
        assert nickname == saved == nfc_strip(v)
        assert key == ascii_lower(saved), (v, key)
