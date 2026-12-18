"""계약: `docs/architecture/contracts/azits.md` "아지트 말풍선 (#552)"
`PUT /me/azit/bubbles`, "말풍선 글 규칙", "경계 (#552)".

- 요청 `{"bubbles": [str, ...]}`. 다른 키는 무시한다. 바꾸는 목록은 늘 세션 계정의 것이다.
- 검사 순서(앞에서 걸리면 뒤는 보지 않고 아무것도 바꾸지 않는다): 인증(`401`, 웹 세션이면 CSRF
  `403`) → `409 nickname_required` → `400 invalid_body`(JSON 객체 아님·깨짐, `bubbles` 없음,
  배열 아님, 문자열 아닌 값, 길이 N 넘음) → `400 invalid_bubble`.
- 성공 `200 {"bubbles": [...]}`: 키 하나, 정리한 값, 보낸 순서. `[]`은 모두 비움. 같은 목록을 다시
  보내도 같은 `200`. 성공 바로 뒤 `GET /me/azit`의 `bubbles`가 같다.
- 실패한 요청은 저장된 목록을 바꾸지 않는다.
- 글 규칙: `clean_nickname` → 닉네임 글자 규칙(길이 1-20 코드 포인트, 금지 글자 없음, 보이는 글자,
  비교 키 빈 값 아님) → 욕설(`profanity`·`profanity_allow`). 사칭 낱말은 쓰지 않는다. 같은 글 둘은
  막지 않는다.

상한 N은 `support_bubbles.BUBBLE_CAP` 하나에서 읽는다.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import pytest

# isort: split
from tests.acceptance.support_answers import (
    Person,
    assert_error,
    assert_unauthorized,
    nickname_result,
    temp_nickname,
)
from tests.acceptance.support_bubbles import (
    BUBBLE_CAP,
    BUBBLE_MAX_LEN,
    BUBBLES_PATH,
    assert_bubbles_body,
    assert_invalid_body,
    assert_invalid_bubble,
    bubble_result,
    markers,
    my_bubbles,
    put_bubbles,
    put_bubbles_ok,
    put_bubbles_raw,
)
from tests.acceptance.support_nickname import load_words
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory, assert_forbidden


@pytest.fixture
def owner(web: WebApi) -> Person:
    """닉네임이 있고 말풍선 목록이 `["처음", "그대로"]`인 계정."""
    p = web.person(temp_nickname())
    assert put_bubbles_ok(web, p, ["처음", "그대로"]) == ["처음", "그대로"]
    return p


SAVED = ["처음", "그대로"]


def assert_kept(web: WebApi, p: Person, expected: list[str] | None = None) -> None:
    assert my_bubbles(web, p) == (SAVED if expected is None else expected)


# ---------------------------------------------------------------- 인증·CSRF


def test_put_bubbles_without_a_token_is_401(web: WebApi, owner: Person) -> None:
    body = {"bubbles": ["안녕"]}
    assert_unauthorized(put_bubbles(web, None, body))
    assert_unauthorized(put_bubbles(web, None, body, authorization="Basic eDp5"))
    assert_unauthorized(put_bubbles(web, "unknownTokenUnknownToken0123", body))
    assert_unauthorized(put_bubbles(web, None, {"nope": 1}))
    assert_kept(web, owner)


def test_put_bubbles_with_an_expired_session_is_401_and_keeps_the_list(
    web: WebApi, owner: Person
) -> None:
    web.clock.advance(timedelta(days=30))
    assert_unauthorized(put_bubbles(web, owner.token, {"bubbles": ["바뀜"]}))
    web.relogin(owner)
    assert_kept(web, owner)


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_put_bubbles_with_a_naive_clock_is_503_and_without_a_token_401(
    web: WebApi, web_app_factory: WebAppFactory, owner: Person
) -> None:
    naive = web_app_factory(app_clock=NaiveClock())
    assert_error(put_bubbles(naive, owner.token, {"bubbles": ["바뀜"]}), 503, "unavailable")
    assert_unauthorized(put_bubbles(naive, None, {"bubbles": ["바뀜"]}))
    assert_kept(web, owner)


def web_owner(web: WebApi, nickname: str | None = None) -> Person:
    p = web.web_login(nickname=nickname)
    if nickname is not None:
        r = web.send("PUT", BUBBLES_PATH, cookie=p.token, json={"bubbles": SAVED})
        assert assert_bubbles_body(r) == SAVED
    return p


@pytest.mark.parametrize(
    ("origin", "x_client"),
    [
        (None, "web"),
        ("https://evil.example.com", "web"),
        ("https://RETRO.example.com", "web"),
        (ORIGIN + "/", "web"),
        (ORIGIN, None),
        (ORIGIN, "app"),
    ],
    ids=["no-origin", "other-origin", "upper-host", "trailing-slash", "no-x-client", "x-app"],
)
def test_a_cookie_put_without_csrf_pass_is_403_and_keeps_the_list(
    web: WebApi, origin: str | None, x_client: str | None
) -> None:
    p = web_owner(web, temp_nickname())
    r = web.send(
        "PUT",
        BUBBLES_PATH,
        cookie=p.token,
        origin=origin,
        x_client=x_client,
        json={"bubbles": ["바뀜"]},
    )
    assert_forbidden(r)
    after = web.send("GET", "/me/azit", cookie=p.token)
    assert after.status_code == 200, after.text
    assert after.json()["bubbles"] == SAVED


def test_a_cookie_put_with_csrf_pass_is_200_and_saves(web: WebApi) -> None:
    p = web_owner(web, temp_nickname())
    r = web.send("PUT", BUBBLES_PATH, cookie=p.token, json={"bubbles": ["  웹에서  "]})
    assert assert_bubbles_body(r) == ["웹에서"]
    assert web.send("GET", "/me/azit", cookie=p.token).json()["bubbles"] == ["웹에서"]


@pytest.mark.parametrize(
    "body",
    [{"bubbles": ["안녕"]}, {"bubbles": "x"}, {"bubbles": ["시발"]}, {}],
    ids=["valid", "invalid-body", "invalid-bubble", "empty-object"],
)
def test_csrf_403_comes_before_nickname_required_and_body_errors(
    web: WebApi, body: dict[str, Any]
) -> None:
    unnamed = web_owner(web)
    r = web.send("PUT", BUBBLES_PATH, cookie=unnamed.token, origin=None, json=body)
    assert_forbidden(r)
    named = web_owner(web, temp_nickname())
    r = web.send("PUT", BUBBLES_PATH, cookie=named.token, origin=None, json=body)
    assert_forbidden(r)


def test_csrf_403_comes_before_the_401_of_an_unknown_cookie(web: WebApi) -> None:
    r = web.send(
        "PUT",
        BUBBLES_PATH,
        cookie="unknownTokenUnknownToken0123",
        origin=None,
        json={"bubbles": ["a"]},
    )
    assert_forbidden(r)


def test_a_bearer_put_is_not_csrf_checked_even_with_a_bad_origin(
    web: WebApi, owner: Person
) -> None:
    r = web.send(
        "PUT",
        BUBBLES_PATH,
        bearer=owner.token,
        origin="https://evil.example.com",
        x_client=None,
        json={"bubbles": ["베어러"]},
    )
    assert assert_bubbles_body(r) == ["베어러"]
    assert_kept(web, owner, ["베어러"])


# ---------------------------------------------------------------- 409 nickname_required


@pytest.mark.parametrize(
    "body",
    [
        {"bubbles": ["안녕"]},
        {"bubbles": []},
        {"bubbles": "not-a-list"},
        {"bubbles": [1]},
        {"bubbles": ["a"] * (BUBBLE_CAP + 1)},
        {"bubbles": ["시발"]},
        {"bubbles": [""]},
        {},
        [],
        None,
    ],
    ids=[
        "valid",
        "empty-list",
        "not-a-list",
        "non-string",
        "over-cap",
        "profanity",
        "empty-text",
        "no-key",
        "json-array",
        "no-body",
    ],
)
def test_put_before_the_nickname_is_made_is_409_nickname_required_whatever_the_body(
    web: WebApi, body: object
) -> None:
    token, _ = web.login_user()
    assert_error(put_bubbles(web, token, body), 409, "nickname_required")
    r = web.client.get("/me/azit", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert r.json()["bubbles"] == []


def test_nickname_required_comes_before_a_broken_json_body(web: WebApi) -> None:
    token, _ = web.login_user()
    assert_error(put_bubbles_raw(web, token, b'{"bubbles": ['), 409, "nickname_required")
    assert_error(put_bubbles_raw(web, token, b"not json"), 409, "nickname_required")


def test_after_making_the_nickname_the_same_put_is_200(web: WebApi) -> None:
    p = web.person()
    assert_error(put_bubbles(web, p.token, {"bubbles": ["안녕"]}), 409, "nickname_required")
    from tests.acceptance.support_icons import fresh_icon

    made = web.post_profile(p.token, {"nickname": temp_nickname(), "icon": fresh_icon()})
    assert made.status_code == 201, made.text
    assert put_bubbles_ok(web, p, ["안녕"]) == ["안녕"]


# ---------------------------------------------------------------- 400 invalid_body

INVALID_BODIES: list[Any] = [
    pytest.param([], id="json-array"),
    pytest.param(["a"], id="json-array-of-text"),
    pytest.param("bubbles", id="json-string"),
    pytest.param(3, id="json-number"),
    pytest.param(True, id="json-true"),
    pytest.param({}, id="no-key"),
    pytest.param({"bubble": ["a"]}, id="wrong-key-name"),
    pytest.param({"Bubbles": ["a"]}, id="key-case"),
    pytest.param({"bubbles": None}, id="bubbles-null"),
    pytest.param({"bubbles": "a"}, id="bubbles-string"),
    pytest.param({"bubbles": 1}, id="bubbles-number"),
    pytest.param({"bubbles": True}, id="bubbles-bool"),
    pytest.param({"bubbles": {"0": "a"}}, id="bubbles-object"),
    pytest.param({"bubbles": [1]}, id="item-number"),
    pytest.param({"bubbles": [True]}, id="item-bool"),
    pytest.param({"bubbles": [None]}, id="item-null"),
    pytest.param({"bubbles": ["a", None]}, id="text-then-null"),
    pytest.param({"bubbles": ["a", ["b"]]}, id="text-then-list"),
    pytest.param({"bubbles": ["a", {"text": "b"}]}, id="text-then-object"),
    pytest.param({"bubbles": [1.5, "a"]}, id="float-then-text"),
    pytest.param({"bubbles": ["시발", 1]}, id="bad-text-then-number"),
    pytest.param({"bubbles": ["", 1]}, id="empty-text-then-number"),
    pytest.param({"bubbles": ["a"] * (BUBBLE_CAP + 1)}, id="cap-plus-one"),
    pytest.param({"bubbles": ["시발"] * (BUBBLE_CAP + 1)}, id="cap-plus-one-bad-texts"),
    pytest.param({"bubbles": ["a" * 21] * (BUBBLE_CAP + 1)}, id="cap-plus-one-long-texts"),
    pytest.param({"bubbles": ["a"] * (BUBBLE_CAP + 10)}, id="far-over-cap"),
]


@pytest.mark.parametrize("body", INVALID_BODIES)
def test_an_invalid_body_is_400_invalid_body_and_keeps_the_list(
    web: WebApi, owner: Person, body: object
) -> None:
    assert_invalid_body(put_bubbles(web, owner.token, body))
    assert_kept(web, owner)


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"null",
        b"not json",
        b'{"bubbles": [',
        b'{"bubbles": ["a",]}',
        b"\xff\xfe",
        b"{'bubbles': []}",
    ],
    ids=[
        "empty",
        "json-null",
        "not-json",
        "cut-off",
        "trailing-comma",
        "not-utf8",
        "single-quotes",
    ],
)
def test_a_broken_json_body_is_400_invalid_body_and_keeps_the_list(
    web: WebApi, owner: Person, content: bytes
) -> None:
    assert_invalid_body(put_bubbles_raw(web, owner.token, content))
    assert_kept(web, owner)


def test_n_bubbles_are_accepted_and_n_plus_one_is_invalid_body(web: WebApi, owner: Person) -> None:
    n = markers(BUBBLE_CAP)
    assert put_bubbles_ok(web, owner, n) == n
    assert_invalid_body(put_bubbles(web, owner.token, {"bubbles": [*n, "하나더"]}))
    assert my_bubbles(web, owner) == n
    assert put_bubbles_ok(web, owner, n[:1]) == n[:1]


# ---------------------------------------------------------------- 400 invalid_bubble

INVALID_TEXTS = [
    pytest.param("", id="empty"),
    pytest.param("   ", id="spaces-only"),
    pytest.param("\u3000\u3000", id="ideographic-spaces-only"),
    pytest.param("\u200b", id="zero-width-space-only"),
    pytest.param("Gi\u200bni", id="zero-width-space-inside"),
    pytest.param("\u3164", id="hangul-filler"),
    pytest.param("\u0301", id="combining-only"),
    pytest.param("\u200d", id="zwj-only"),
    pytest.param("a" * 21, id="21-ascii"),
    pytest.param("가" * 21, id="21-hangul"),
    pytest.param("👍🏽" * 10 + "a", id="21-code-points-emoji"),
    pytest.param("안녕\n하세요", id="newline"),
    pytest.param("안녕\r\n", id="crlf-inside"),
    pytest.param("\n안녕", id="leading-newline"),
    pytest.param("지\t니", id="tab"),
    pytest.param("a\x00b", id="nul"),
    pytest.param("시발", id="profanity"),
    pytest.param("시 발", id="profanity-spaced"),
    pytest.param("점시발", id="profanity-after-jeom"),
    pytest.param("시발점시발", id="allow-then-profanity"),
    pytest.param("rape", id="rape"),
    pytest.param("RAPE", id="rape-upper"),
    pytest.param("\uff52\uff41\uff50\uff45", id="rape-fullwidth"),
    pytest.param("오늘 시발 같다", id="profanity-in-sentence"),
]


def _value(param: Any) -> str:
    value: str = param.values[0]
    return value


def test_the_invalid_text_examples_follow_from_the_contract_rule() -> None:
    words = load_words()
    for p in INVALID_TEXTS:
        assert bubble_result(_value(p), words) is None, p.id


@pytest.mark.parametrize("text", INVALID_TEXTS)
def test_a_text_that_breaks_the_rules_is_400_invalid_bubble_and_keeps_the_list(
    web: WebApi, owner: Person, text: str
) -> None:
    assert_invalid_bubble(put_bubbles(web, owner.token, {"bubbles": [text]}))
    assert_kept(web, owner)


@pytest.mark.parametrize("position", [0, 1, 2], ids=["bad-first", "bad-middle", "bad-last"])
@pytest.mark.parametrize("bad", ["시발", "a" * 21, "안녕\n"], ids=["profanity", "21", "newline"])
def test_a_list_mixing_valid_and_invalid_texts_is_invalid_bubble_and_saves_nothing(
    web: WebApi, owner: Person, position: int, bad: str
) -> None:
    items = ["좋은 하루", "고마워요"]
    items.insert(position, bad)
    items = items[:BUBBLE_CAP]
    if bad not in items:
        items[-1] = bad
    assert_invalid_bubble(put_bubbles(web, owner.token, {"bubbles": items}))
    assert_kept(web, owner)


def test_the_invalid_bubble_response_does_not_tell_which_text_or_rule(
    web: WebApi, owner: Person
) -> None:
    responses = [
        put_bubbles(web, owner.token, {"bubbles": [text]})
        for text in ("시발", "a" * 21, "안녕\n하세요", "", "\u200b")
    ]
    responses.append(put_bubbles(web, owner.token, {"bubbles": ["좋아", "시발"]}))
    first = responses[0]
    for r in responses:
        assert_invalid_bubble(r)
        assert r.content == first.content
        assert "시발" not in r.text
    assert_kept(web, owner)


# ---------------------------------------------------------------- 성공

ACCEPTED = [
    pytest.param("  안녕  ", "안녕", id="trim-spaces"),
    pytest.param("\uff21\uff22", "AB", id="fullwidth-nfkc"),
    pytest.param("좋은   하루", "좋은 하루", id="inner-spaces-collapse"),
    pytest.param("좋은\u3000하루", "좋은 하루", id="ideographic-space-to-space"),
    pytest.param("a" * 20, "a" * 20, id="20-ascii"),
    pytest.param("가" * 20, "가" * 20, id="20-hangul"),
    pytest.param(" " + "가" * 20 + " ", "가" * 20, id="20-after-trim"),
    pytest.param("👍🏽", "👍🏽", id="emoji-with-skin-tone"),
    pytest.param("👍🏽" * 10, "👍🏽" * 10, id="20-code-points-emoji"),
    pytest.param("a", "a", id="one-char"),
    pytest.param("시발점", "시발점", id="allow-word"),
    pytest.param("grape", "grape", id="grape"),
    pytest.param("나", "나", id="impersonation-exact-na"),
    pytest.param("관리자님 고마워요", "관리자님 고마워요", id="impersonation-admin"),
    pytest.param("Retrospect 좋아요", "Retrospect 좋아요", id="impersonation-retrospect"),
    pytest.param("운영자", "운영자", id="impersonation-operator"),
    pytest.param("탈퇴한 사용자", "탈퇴한 사용자", id="impersonation-withdrawn"),
    pytest.param("오늘도 무엇을 남길까?", "오늘도 무엇을 남길까?", id="sentence-with-mark"),
]


def test_the_accepted_examples_follow_from_the_contract_rule() -> None:
    words = load_words()
    for p in ACCEPTED:
        raw, cleaned = (str(v) for v in p.values)
        assert bubble_result(raw, words) == cleaned, p.id
        assert len(cleaned) <= BUBBLE_MAX_LEN


def test_the_emoji_with_skin_tone_is_two_code_points() -> None:
    assert len("👍🏽") == 2
    assert nickname_result("👍🏽" * 10) is not None
    assert nickname_result("👍🏽" * 10 + "a") is None


@pytest.mark.parametrize(("raw", "cleaned"), ACCEPTED)
def test_an_accepted_text_is_saved_and_returned_cleaned(
    web: WebApi, owner: Person, raw: str, cleaned: str
) -> None:
    assert put_bubbles_ok(web, owner, [raw]) == [cleaned]
    assert my_bubbles(web, owner) == [cleaned]


def test_the_success_body_has_only_the_bubbles_key_in_the_sent_order(
    web: WebApi, owner: Person
) -> None:
    items = ["셋째", " 첫째 ", "둘째"][:BUBBLE_CAP]
    r = put_bubbles(web, owner.token, {"bubbles": items})
    assert r.status_code == 200, r.text
    assert r.json() == {"bubbles": [s.strip() for s in items]}
    assert my_bubbles(web, owner) == [s.strip() for s in items]


def test_an_empty_list_clears_every_bubble(web: WebApi, owner: Person) -> None:
    r = put_bubbles(web, owner.token, {"bubbles": []})
    assert r.status_code == 200, r.text
    assert r.json() == {"bubbles": []}
    assert my_bubbles(web, owner) == []
    again = put_bubbles(web, owner.token, {"bubbles": []})
    assert again.status_code == 200 and again.json() == {"bubbles": []}


def test_sending_the_same_list_again_gives_the_same_200(web: WebApi, owner: Person) -> None:
    first = put_bubbles(web, owner.token, {"bubbles": ["처음", "그대로"]})
    second = put_bubbles(web, owner.token, {"bubbles": ["  처음", "그대로  "]})
    assert first.status_code == second.status_code == 200
    assert first.content == second.content
    assert first.json() == {"bubbles": SAVED}
    assert_kept(web, owner)


def test_the_same_text_twice_is_allowed(web: WebApi, owner: Person) -> None:
    assert put_bubbles_ok(web, owner, ["안녕", " 안녕 "]) == ["안녕", "안녕"]
    assert my_bubbles(web, owner) == ["안녕", "안녕"]


def test_a_new_list_replaces_the_whole_old_list(web: WebApi, owner: Person) -> None:
    assert put_bubbles_ok(web, owner, ["새것"]) == ["새것"]
    assert my_bubbles(web, owner) == ["새것"]
    assert put_bubbles_ok(web, owner, ["그대로", "처음"]) == ["그대로", "처음"]
    assert my_bubbles(web, owner) == ["그대로", "처음"]


def test_get_my_azit_right_after_a_put_has_the_same_bubbles(web: WebApi, owner: Person) -> None:
    for items in (["하나"], markers(BUBBLE_CAP), [], ["  둘  ", "\uff21"]):
        saved = put_bubbles_ok(web, owner, items)
        assert my_bubbles(web, owner) == saved


def test_other_body_keys_are_ignored(web: WebApi, owner: Person) -> None:
    other = web.person(temp_nickname())
    put_bubbles_ok(web, other, ["남의것"])
    body = {
        "bubbles": ["내것"],
        "nickname": other.nickname,
        "user_id": other.user_id,
        "owner": other.user_id,
        "id": other.user_id,
    }
    r = put_bubbles(web, owner.token, body)
    assert r.status_code == 200, r.text
    assert r.json() == {"bubbles": ["내것"]}
    assert my_bubbles(web, owner) == ["내것"]
    assert my_bubbles(web, other) == ["남의것"]


# ---------------------------------------------------------------- 다른 계정


def test_a_put_changes_only_the_session_accounts_list(web: WebApi, owner: Person) -> None:
    v = web.person(temp_nickname())
    assert my_bubbles(web, v) == []
    assert put_bubbles_ok(web, v, ["보는사람"]) == ["보는사람"]
    assert_kept(web, owner)
    assert put_bubbles_ok(web, v, []) == []
    assert_kept(web, owner)
    assert my_bubbles(web, v) == []


@pytest.mark.parametrize(
    "suffix",
    ["?nickname={nick}", "?user_id={uid}", "?owner={uid}&nickname={nick}"],
    ids=["query-nickname", "query-user-id", "query-both"],
)
def test_naming_another_account_in_the_query_does_not_change_its_list(
    web: WebApi, owner: Person, suffix: str
) -> None:
    v = web.person(temp_nickname())
    assert owner.nickname is not None
    path = BUBBLES_PATH + suffix.format(nick=owner.nickname, uid=owner.user_id)
    r = put_bubbles(web, v.token, {"bubbles": ["보는사람"]}, path=path)
    assert r.status_code == 200, r.text
    assert my_bubbles(web, v) == ["보는사람"]
    assert_kept(web, owner)


def test_a_failed_put_of_another_account_does_not_touch_the_owner(
    web: WebApi, owner: Person
) -> None:
    v = web.person(temp_nickname())
    put_bubbles_ok(web, v, ["보는사람"])
    for body in ({"bubbles": ["시발"]}, {"bubbles": [1]}, {"bubbles": ["a"] * (BUBBLE_CAP + 1)}):
        assert put_bubbles(web, v.token, body).status_code == 400
    assert my_bubbles(web, v) == ["보는사람"]
    assert_kept(web, owner)


# ---------------------------------------------------------------- 닉네임 바꾸기


def test_changing_the_nickname_keeps_the_bubbles(web: WebApi, owner: Person) -> None:
    r = web.put_nickname(owner.token, {"nickname": "새이름" + temp_nickname()[2:]})
    assert r.status_code == 200, r.text
    assert_kept(web, owner)
