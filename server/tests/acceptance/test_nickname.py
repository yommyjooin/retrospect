"""계약: `docs/architecture/contracts/answers.md` "`GET /me/nickname`", "`PUT /me/nickname`",
"공통", "경계와 오류"(닉네임).

- 로그인 필요. 401 + `WWW-Authenticate: Bearer`.
- (#76 2a) `PUT /me/nickname`은 바꾸기 전용. 닉네임이 `NULL`이면 본문 검사보다 먼저
  `409 profile_required`. 그래서 이 파일의 계정은 `POST /me/profile`로 임시 닉네임을 먼저 짓는다.
- PUT 검사 순서: ① 본문 JSON 객체 → `400 invalid_body` ② `nickname`.
- `nickname`: 문자열. "닉네임 규칙"(NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을
  하나로)으로 정리한 값이 1~20자이고 금지 글자가 없어야 한다. 아니면 `400 invalid_nickname`.
  저장·응답은 정리한 값. (규칙 자체의 예시·범주는 `test_nickname_rules.py`)
- 다른 계정의 `nickname_key`(`nickname_key_of`: 정리 값의 `str.lower()`에서 U+200D를 지운 값)와
  같으면 `409 nickname_taken`. 자기 지금 값과 키가 같으면 겹침이 아니다.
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
    FakeClock,
    e164,
    phone_leak_forms,
    run_concurrently,
)
from tests.acceptance.support_answers import (
    AnswerApi,
    AnswerAppFactory,
    Person,
    assert_error,
    assert_unauthorized,
    fetch_rows,
    json_bytes,
    nickname_key_of,
    nickname_precis,
    nickname_result,
    run_sql,
    temp_nickname,
)
from tests.acceptance.support_nickname import is_blocked, load_words

COMBINING_ACUTE = "\u0301"
JINI_NFC = "지니"
JINI_NFD = unicodedata.normalize("NFD", JINI_NFC)
KELVIN = "\u212a"  # KELVIN SIGN: NFKC로 정규화하면 ASCII "K"(U+004B)가 된다
FULLWIDTH_GINI = "\uff27\uff29\uff2e\uff29"  # 전각 GINI -> NFKC "GINI"
ZWJ = "\u200d"


def put_ok(api: AnswerApi, p: Person, nickname: str) -> str:
    r = api.put_nickname(p.token, {"nickname": nickname})
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"nickname", "nickname_changeable"}, body  # #487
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
    p = aapi.person(temp_nickname())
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
    p = aapi.person(temp_nickname())
    assert_error(aapi.put_nickname_raw(p.token, content), 400, "invalid_body")
    assert await stored_user(auth_db, p.user_id) == (p.nickname, p.nickname)


def test_other_keys_in_the_body_are_ignored(aapi: AnswerApi) -> None:
    p = aapi.person(temp_nickname())
    other = aapi.person()
    r = aapi.put_nickname(
        p.token, {"nickname": "지니", "user_id": other.user_id, "nickname_key": "zzz", "x": 1}
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": "지니", "nickname_changeable": False}
    assert get_value(aapi, other) is None


# ---------------------------------------------------------------- ② nickname 형식


@pytest.mark.parametrize(
    "value",
    [
        pytest.param("가", id="1-char"),
        pytest.param("가" * 20, id="20-chars"),
        pytest.param("a" * 20, id="20-ascii"),
        pytest.param("  " + "가" * 20 + "   ", id="20-after-strip"),
        pytest.param("\u3000지니\u3000", id="ideographic-space-stripped"),
        pytest.param(unicodedata.normalize("NFD", "가" * 20), id="40-nfd-code-points-are-20-nfc"),
        pytest.param(("e" + COMBINING_ACUTE) * 20, id="decomposed-e-acute-x20"),
        pytest.param("지 니", id="inner-space-kept"),
        pytest.param("🎄트리", id="emoji"),
    ],
)
def test_a_nickname_that_is_1_to_20_characters_after_cleaning_is_saved_as_the_cleaned_value(
    aapi: AnswerApi, value: str
) -> None:
    p = aapi.person(temp_nickname())
    expected = nickname_precis(value)
    assert nickname_result(value) == expected
    assert 1 <= len(expected) <= 20
    assert put_ok(aapi, p, value) == expected
    assert get_value(aapi, p) == expected


async def test_an_nfd_nickname_is_stored_as_nfkc(aapi: AnswerApi, auth_db: Any) -> None:
    p = aapi.person(temp_nickname())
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
        pytest.param("\t\n\u3000", id="unicode-whitespace-only"),
        pytest.param("가" * 21, id="21-chars"),
        pytest.param(" " + "가" * 21 + " ", id="21-after-strip"),
        pytest.param(unicodedata.normalize("NFD", "가" * 21), id="21-nfc-chars-sent-as-nfd"),
        pytest.param("a" * 21, id="21-ascii"),
        pytest.param("지\x00니", id="nul-inside"),
        pytest.param("\x00", id="nul-only"),
        # 계약 b294d39: 정리 ③은 U+0020만 지운다. 탭·줄바꿈(Cc)은 지워지지 않고 금지 글자다.
        pytest.param("  " + "가" * 20 + "\n\t", id="20-chars-with-trailing-newline-and-tab"),
        pytest.param("\t지니", id="leading-tab"),
        pytest.param("지니\n", id="trailing-newline"),
    ],
)
async def test_an_invalid_nickname_is_400_invalid_nickname_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, value: object
) -> None:
    p = aapi.person(temp_nickname())
    put_ok(aapi, p, "원래")
    body: dict[str, Any] = {} if value is MISSING else {"nickname": value}
    assert_error(aapi.put_nickname(p.token, body), 400, "invalid_nickname")
    assert get_value(aapi, p) == "원래"
    assert await stored_user(auth_db, p.user_id) == ("원래", "원래")


@pytest.mark.parametrize("escape", ["\ud800", "\udfff", "\udc00지니", "지니\ud83c"])
async def test_a_nickname_with_an_unpaired_surrogate_is_400_invalid_nickname(
    aapi: AnswerApi, auth_db: Any, escape: str
) -> None:
    p = aapi.person(temp_nickname())
    r = aapi.put_nickname_raw(p.token, json_bytes({"nickname": escape}))
    assert_error(r, 400, "invalid_nickname")
    assert await stored_user(auth_db, p.user_id) == (p.nickname, p.nickname)


def test_a_paired_surrogate_escape_is_a_normal_character(aapi: AnswerApi) -> None:
    p = aapi.person(temp_nickname())
    r = aapi.put_nickname_raw(p.token, json_bytes({"nickname": "트리🎄"}))
    assert r.status_code == 200, r.text
    assert r.json() == {"nickname": "트리🎄", "nickname_changeable": False}


# ---------------------------------------------------------------- nickname_key


@pytest.mark.parametrize(
    ("value", "saved", "key"),
    [
        ("Gini", "Gini", "gini"),
        ("GINI", "GINI", "gini"),
        ("gini", "gini", "gini"),
        ("지니", "지니", "지니"),
        ("Ärger", "Ärger", "ärger"),
        ("ÉCOLE", "ÉCOLE", "école"),
        ("STRASSE", "STRASSE", "strasse"),
        ("Straße", "Straße", "straße"),  # str.lower()는 ß를 ss로 바꾸지 않는다
        (KELVIN, "K", "k"),  # NFKC가 먼저: KELVIN SIGN -> "K" -> 키 "k"
        (FULLWIDTH_GINI, "GINI", "gini"),  # 전각 -> NFKC 반각
        ("\u01c4", "D\u017d", "d\u017e"),  # Ǆ -> NFKC "DŽ" -> 키 "dž"
        ("İ", "İ", "i\u0307"),  # str.lower()는 길이가 늘 수 있다
        ("ΣΑΣ", "ΣΑΣ", "σας"),
        ("Gini" + ZWJ, "Gini" + ZWJ, "gini"),  # U+200D는 저장되지만 키에서 지운다
        ("A-Z_0", "A-Z_0", "a-z_0"),
        ("Gini\ufe0f", "Gini\ufe0f", "gini"),  # f54ffe5: U+FE0E/U+FE0F도 키에서 지운다
        ("\u2764\ufe0f", "\u2764\ufe0f", "\u2764"),
    ],
)
async def test_nickname_key_is_the_lowercase_of_the_cleaned_value_without_zwj(
    aapi: AnswerApi, auth_db: Any, value: str, saved: str, key: str
) -> None:
    p = aapi.person(temp_nickname())
    assert nickname_result(value) == saved
    assert nickname_key_of(saved) == key
    assert put_ok(aapi, p, value) == saved
    assert await stored_user(auth_db, p.user_id) == (saved, key)


async def test_nickname_and_nickname_key_change_together_and_the_icon_stays(
    aapi: AnswerApi, auth_db: Any
) -> None:
    p = aapi.person("Gini")
    put_ok(aapi, p, "Tree")
    assert await stored_user(auth_db, p.user_id) == ("Tree", "tree")
    # #76 2a: `PUT /me/nickname`은 아이콘을 바꾸지 않는다.
    body = aapi.get_profile(p.token).json()
    assert (body["nickname"], body["icon"]) == ("Tree", p.icon)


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
        pytest.param("k", KELVIN, id="kelvin-sign-is-K-after-nfkc"),
        pytest.param("e" + COMBINING_ACUTE, "\u00e9", id="decomposed-e-acute"),
        # 계약 b294d39에서 겹치게 바뀐 것(이전에는 겹치지 않음)
        pytest.param("Ä", "ä", id="non-ascii-case"),
        pytest.param("ÉCOLE", "école", id="non-ascii-capital"),
        pytest.param("gini", FULLWIDTH_GINI, id="fullwidth-is-halfwidth"),
        pytest.param(FULLWIDTH_GINI, "gini", id="fullwidth-first"),
        pytest.param("Gini", "Gini" + ZWJ, id="zwj-removed-from-key"),
        pytest.param("Gini" + ZWJ, "gini", id="zwj-first"),
        pytest.param("지 니", "지  니", id="double-space-collapses"),
        pytest.param("지 니", "지\u3000니", id="ideographic-space-is-space"),
    ],
)
async def test_a_nickname_whose_key_another_account_has_is_409_and_changes_nothing(
    aapi: AnswerApi, auth_db: Any, first: str, second: str
) -> None:
    a = aapi.person(temp_nickname())
    b = aapi.person("원래")  # 처음 짓기만 한 계정: 센 바꾸기를 아직 할 수 있다(#76 2b)
    saved_a = put_ok(aapi, a, first)
    assert_error(aapi.put_nickname(b.token, {"nickname": second}), 409, "nickname_taken")
    assert get_value(aapi, b) == "원래"
    assert get_value(aapi, a) == saved_a
    assert await stored_user(auth_db, b.user_id) == ("원래", "원래")


@pytest.mark.parametrize(
    "content",
    [
        pytest.param('{"nickname": "새이름"}'.encode(), id="valid-new"),
        pytest.param(b'{"nickname": "gini"}', id="taken-by-another"),
        pytest.param(b'{"nickname": ""}', id="invalid-nickname"),
        pytest.param(b"{", id="broken-json"),
        pytest.param(b"[]", id="not-an-object"),
    ],
)
async def test_put_nickname_on_an_account_without_a_nickname_is_409_profile_required_first(
    aapi: AnswerApi, auth_db: Any, content: bytes
) -> None:
    # #76 2a: 처음 짓기는 `POST /me/profile`. 닉네임이 `NULL`이면 본문 검사보다 먼저 409.
    a = aapi.person("Gini")
    b = aapi.person()
    assert_error(aapi.put_nickname_raw(b.token, content), 409, "profile_required")
    assert get_value(aapi, b) is None
    assert aapi.get_profile(b.token).json() == {
        "nickname": None,
        "icon": None,
        "nickname_changeable": False,
        "icon_changeable": False,
    }
    assert await stored_user(auth_db, b.user_id) == (None, None)
    assert get_value(aapi, a) == "Gini"


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("STRASSE", "straße", id="lower-does-not-fold-sharp-s"),
        pytest.param("gini", "gini2", id="different"),
        pytest.param("é", "e", id="accent-differs"),
        # 닮은 글자(UTS #39)는 같게 보지 않는다
        pytest.param("gini", "g\u0456ni", id="cyrillic-i-is-not-latin-i"),
        pytest.param("anna", "\u0430nna", id="cyrillic-a-is-not-latin-a"),
    ],
)
def test_nicknames_whose_keys_differ_do_not_collide(
    aapi: AnswerApi, first: str, second: str
) -> None:
    assert nickname_key_of(nickname_precis(first)) != nickname_key_of(nickname_precis(second))
    a = aapi.person(temp_nickname())
    b = aapi.person(temp_nickname())
    put_ok(aapi, a, first)
    assert put_ok(aapi, b, second) == nickname_precis(second)


@pytest.mark.parametrize(
    ("first", "second"),
    [
        pytest.param("gini", "Gini", id="case-change"),
        pytest.param("Gini", "Gini", id="same-value"),
        pytest.param("GINI", "gini", id="to-lower"),
        pytest.param(JINI_NFC, JINI_NFD, id="same-as-nfd"),
        pytest.param("gini", FULLWIDTH_GINI, id="to-fullwidth"),
        pytest.param("Gini", "Gini" + ZWJ, id="add-zwj"),
        pytest.param("지 니", "  지\u3000\u3000니 ", id="same-after-cleaning"),
    ],
)
async def test_changing_to_a_value_with_my_own_key_is_not_a_collision(
    aapi: AnswerApi, auth_db: Any, first: str, second: str
) -> None:
    p = aapi.person(first)  # #487: 처음 짓기는 변경권을 쓰지 않는다. 바꾸기는 한 번(1장)
    saved = put_ok(aapi, p, second)
    assert saved == nickname_precis(second)
    assert await stored_user(auth_db, p.user_id) == (saved, nickname_key_of(saved))


async def test_a_nickname_given_up_by_one_account_can_be_taken_by_another(
    aapi: AnswerApi, clock: FakeClock, auth_db: Any
) -> None:
    from tests.acceptance.support_nickname import set_nickname_tickets

    a = aapi.person("gini")
    b = aapi.person(temp_nickname())
    assert_error(aapi.put_nickname(b.token, {"nickname": "Gini"}), 409, "nickname_taken")
    put_ok(aapi, a, "트리")
    # #76 2b: 떠난 이름은 30일 동안 잡아 둔다. 그 뒤에 다른 계정이 지을 수 있다.
    assert_error(aapi.put_nickname(b.token, {"nickname": "Gini"}), 409, "nickname_taken")
    clock.advance(timedelta(days=30))
    aapi.relogin(a)
    aapi.relogin(b)
    assert put_ok(aapi, b, "Gini") == "Gini"
    await set_nickname_tickets(auth_db, a.user_id, 1)  # 변경권 0장이면 taken보다 먼저 걸린다(#487)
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
        answers = aapi.answers_all(me, s["invite_code"])
        mine = [a for a in answers if a["is_mine"]]
        assert mine and all(a["author_nickname"] == "새이름" for a in mine)
        assert all(a["author_nickname"] == "남" for a in answers if not a["is_mine"])
        # 시즌 요약의 참여자 닉네임도 지금 닉네임이다(#44).
        summary = aapi.summary_ok(me, s["invite_code"])["summary"]
        assert [p["nickname"] for p in summary["participants"] if p["is_me"]] == ["새이름"]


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
    p = aapi.person(temp_nickname())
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
    people = [aapi.person(temp_nickname()) for _ in range(12)]
    spellings = ["Gini", "gini", "GINI", FULLWIDTH_GINI, "Gini" + ZWJ, " gini\u3000"] * 2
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
            await conn.execute(
                select(User.nickname_key).where(User.id.in_([uuid.UUID(p.user_id) for p in people]))
            )
        ).all()
    # 이긴 하나만 "gini"이고 나머지는 처음 지은 임시 닉네임 그대로다.
    assert sorted(k[0] for k in keys) == sorted(
        ["gini"]
        + [
            nickname_key_of(p.nickname or "")
            for p, r in zip(people, results, strict=True)
            if r.status_code == 409
        ]
    )
    winners = [p for p, r in zip(people, results, strict=True) if r.status_code == 200]
    assert nickname_key_of(get_value(aapi, winners[0]) or "") == "gini"


async def test_concurrent_different_nicknames_by_one_account_end_consistent(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 계약(#487): 응답은 200 또는 409뿐. 변경권 1장으로 실제로 바뀌는 200은 많아야 하나다. 끝난 뒤
    # nickname은 그 값이고 그 계정의 모든 답의 author_nickname이 그 값과 같다.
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
            assert r.json() == {"nickname": v, "nickname_changeable": False}
        else:
            # #487: 처음 짓기 뒤 변경권은 1장이다. 나머지는 변경권이 없다.
            assert r.json() == {"error": "nickname_change_unavailable"}
    assert len(accepted) == 1, accepted
    nickname, key = await stored_user(auth_db, me.user_id)
    assert nickname in accepted
    assert key == nickname_key_of(nickname or "")
    assert await stored_author_nicknames(auth_db, me.user_id) == [nickname] * 4
    assert get_value(aapi, me) == nickname


# ---------------------------------------------------------------- 성질

NICKNAME_TEXT = st.text(
    alphabet=st.one_of(
        st.characters(exclude_categories=["Cs"]),
        st.sampled_from(
            [
                " ",
                "\t",
                "\n",
                "\u3000",
                "\u00a0",
                "\u1680",
                "\u2003",
                "\x00",
                COMBINING_ACUTE,
                "가",
                "A",
                "z",
                "\uff27",
                "\u200b",
                ZWJ,
                "\u202e",
                "\u3164",
                "\ue000",
                "\u2028",
                "\ufdfa",
                # 계약 f54ffe5: 키에서 지우는 글자, Default_Ignorable(Mn), Noncharacter, Cn, U+2800
                "\ufe0e",
                "\ufe0f",
                "\u2764",
                "\u034f",
                "\ufe00",
                "\ufdd0",
                "\uffff",
                "\u0378",
                "\u2800",
                "\u0903",
            ]
        ),
    ),
    max_size=30,
)


PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)


def next_window(api: AnswerApi, clock: FakeClock, url: str, *people: Person) -> None:
    """잡아 둔 이름이 풀리게 30일을 넘기고, 다음 바꾸기를 위해 변경권 1장을 계약 밖에서 넣는다
    (#487: 변경권은 API로 늘지 않는다). 세션도 30일에 만료되므로 다시 로그인한다."""
    clock.advance(timedelta(days=30))
    for p in people:
        api.relogin(p)
        run_sql(
            url,
            "UPDATE users SET nickname_change_tickets = 1 WHERE id = :id",
            {"id": uuid.UUID(p.user_id)},
        )


def test_any_string_is_saved_as_its_cleaned_form_with_its_key_or_rejected_with_400(
    aapi: AnswerApi, migrated: str, clock: FakeClock
) -> None:
    words = load_words()
    p = aapi.person(temp_nickname())
    put_ok(aapi, p, "시작")
    next_window(aapi, clock, migrated, p)
    state = {"current": "시작"}

    @given(
        value=st.one_of(
            NICKNAME_TEXT,
            st.sampled_from(
                [
                    "가" * 20,
                    "가" * 21,
                    " a ",
                    "\ufdfa" + "ab",
                    "\ufdfa" + "abc",
                    ZWJ,
                    ZWJ * 3,
                    f" {ZWJ}\u3000",
                ]
            ),
        )
    )
    @settings(PROPERTY_SETTINGS, max_examples=150)
    def check(value: str) -> None:
        expected = nickname_result(value)
        if is_blocked(value, words):
            expected = None  # #76 2b 막는 이름
        r = aapi.put_nickname(p.token, {"nickname": value})
        if expected is not None:
            assert r.status_code == 200, (value, r.text)
            assert r.json()["nickname"] == expected
            assert set(r.json()) == {"nickname", "nickname_changeable"}, r.text
            state["current"] = expected
            next_window(aapi, clock, migrated, p)
        else:
            assert_error(r, 400, "invalid_nickname")
        assert get_value(aapi, p) == state["current"]
        rows = fetch_rows(
            migrated,
            f"SELECT nickname, nickname_key FROM {User.__table__.name} WHERE id = :id",  # noqa: S608
            {"id": uuid.UUID(p.user_id)},
        )
        assert rows == [(state["current"], nickname_key_of(state["current"]))], value

    check()


def test_sending_a_saved_nickname_again_saves_the_same_value(
    aapi: AnswerApi, clock: FakeClock, migrated: str
) -> None:
    # 정리는 멱등이다: 저장 값을 다시 보내면 같은 값이 저장된다(#487: 같은 글자라 변경권도 그대로).
    p = aapi.person(temp_nickname())

    @given(value=st.one_of(NICKNAME_TEXT, st.sampled_from([ZWJ, ZWJ * 2, f" {ZWJ} "])))
    @settings(PROPERTY_SETTINGS, max_examples=120)
    def check(value: str) -> None:
        first = aapi.put_nickname(p.token, {"nickname": value})
        if first.status_code != 200:
            assert_error(first, 400, "invalid_nickname")
            return
        saved = first.json()["nickname"]
        again = aapi.put_nickname(p.token, {"nickname": saved})
        assert again.status_code == 200, (value, again.text)
        assert again.json() == first.json()
        next_window(aapi, clock, migrated, p)

    check()


def key_preserving_variant(data: st.DataObject, base: str) -> str:
    """대소문자, 전각, U+200D, Zs 공백, 앞뒤 공백을 섞은 변형. 기대값은 계약 함수로 계산한다."""
    out: list[str] = []
    for c in base:
        if c.isascii() and c.isalpha() and data.draw(st.booleans()):
            c = c.swapcase()
        if "!" <= c <= "~" and data.draw(st.booleans()):
            c = chr(ord(c) + 0xFEE0)  # 전각 ASCII
        if c == " " and data.draw(st.booleans()):
            c = data.draw(st.sampled_from(["  ", "\u3000", "\u00a0", "\u2003 "]))
        out.append(c)
        if data.draw(st.booleans()):
            out.append(data.draw(st.sampled_from([ZWJ, "\ufe0e", "\ufe0f"])))
    pad = st.sampled_from(["", " ", "\u3000", "\u00a0\u00a0"])
    return data.draw(pad) + "".join(out) + data.draw(pad)


BASE_NICK = st.text(
    alphabet=st.sampled_from(list("abcXYZ09-_ 가나")), min_size=1, max_size=10
).filter(lambda v: nickname_result(v) is not None)


def test_a_value_with_another_accounts_key_is_409_and_any_other_key_is_saved(
    aapi: AnswerApi, migrated: str
) -> None:
    # 예시마다 처음 짓기만 한 새 계정 둘을 쓴다(#487: 변경권은 1장).
    # 앞 예시의 계정이 남긴 이름과 잡아 둔 이름이 겹치지 않게 예시마다 계정을 모두 지운다.
    words = load_words()

    @given(data=st.data())
    @settings(PROPERTY_SETTINGS, max_examples=80)
    def check(data: st.DataObject) -> None:
        run_sql(migrated, f"TRUNCATE {User.__table__.name} CASCADE")
        a = aapi.person(temp_nickname())
        b = aapi.person(temp_nickname())
        base = data.draw(BASE_NICK.filter(lambda v: not is_blocked(v, words)))
        other = (
            key_preserving_variant(data, base) if data.draw(st.booleans()) else data.draw(BASE_NICK)
        )
        saved_a = put_ok(aapi, a, base)
        expected_b = nickname_result(other)
        if is_blocked(other, words):
            expected_b = None
        r = aapi.put_nickname(b.token, {"nickname": other})
        if expected_b is None:
            assert_error(r, 400, "invalid_nickname")
        elif nickname_key_of(expected_b) == nickname_key_of(saved_a):
            assert_error(r, 409, "nickname_taken")
        else:
            assert r.status_code == 200, (base, other, r.text)
            assert r.json() == {"nickname": expected_b, "nickname_changeable": False}

    check()
