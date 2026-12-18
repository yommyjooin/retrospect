"""아지트 말풍선(#552) 인수 테스트 도우미.

계약: `docs/architecture/contracts/azits.md` "아지트 말풍선 (#552)". 구현을 보지 않고 계약
문장만으로 기대값을 계산한다.

- 상한 N은 이 모듈의 `BUBBLE_CAP` 하나에만 둔다(❓Q11-552a 대표 답으로 바뀔 수 있다).
- 말풍선 글 규칙 = 닉네임 글자 규칙(`nickname_result`) + "막는 이름" 3번(욕설)만. 사칭 낱말(1·2번)은
  쓰지 않는다. 욕설 판정은 목록 파일(`server/app/nickname_words.toml`)의 낱말에 계약 규칙을 적용해
  계산한다.
- 테스트가 넣는 표지 말풍선은 ASCII다. 저장 방법(열·테이블·JSON)을 계약이 정하지 않아서, JSON 글로
  저장해 한글이 `\\uXXXX`로 바뀌어도 표지 검색이 놓치지 않게 한다.
"""

from __future__ import annotations

import secrets

import httpx

from tests.acceptance.support import _auth_headers
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    nickname_key_of,
    nickname_result,
)
from tests.acceptance.support_azits import my_azit_ok
from tests.acceptance.support_nickname import Words

__all__ = [
    "BUBBLES_PATH",
    "BUBBLE_CAP",
    "BUBBLE_MAX_LEN",
    "assert_bubbles_body",
    "assert_invalid_body",
    "assert_invalid_bubble",
    "bubble_result",
    "marker",
    "markers",
    "my_bubbles",
    "profanity_hit",
    "put_bubbles",
    "put_bubbles_ok",
    "put_bubbles_raw",
]

# 계약 "상한 N": 3(가정, ❓Q11-552a). 값이 바뀌면 이 숫자만 바꾼다.
BUBBLE_CAP = 3
# 계약 "말풍선 글 규칙" 2: 길이 1-20(유니코드 코드 포인트).
BUBBLE_MAX_LEN = 20
BUBBLES_PATH = "/me/azit/bubbles"


# ---------------------------------------------------------------- 규칙(테스트 쪽 사본)


def _spans(text: str, word: str) -> list[tuple[int, int]]:
    """`word`가 `text`에 나타나는 모든 자리(겹치는 자리 포함). (시작, 끝)."""
    out: list[tuple[int, int]] = []
    if not word:
        return out
    start = text.find(word)
    while start != -1:
        out.append((start, start + len(word)))
        start = text.find(word, start + 1)
    return out


def profanity_hit(k: str, words: Words) -> bool:
    """계약 "막는 이름" 3번: `profanity`의 한 낱말이 K에 나타나는 자리 중 `profanity_allow`의 어떤
    낱말이 나타나는 자리에 완전히 덮이지 않는 것이 있다."""
    allowed = [span for w in words.keys("profanity_allow") for span in _spans(k, w)]
    for p in words.keys("profanity"):
        for s, e in _spans(k, p):
            if not any(a <= s and e <= b for a, b in allowed):
                return True
    return False


def bubble_result(raw: str, words: Words) -> str | None:
    """계약 "말풍선 글 규칙": 통과하면 정리한 값, 아니면 `None`."""
    cleaned = nickname_result(raw)
    if cleaned is None:
        return None
    if profanity_hit(nickname_key_of(cleaned), words):
        return None
    return cleaned


def marker(prefix: str = "Bub") -> str:
    """규칙을 통과하는 ASCII 표지 말풍선(겹치지 않는 값)."""
    return f"{prefix}{secrets.token_hex(4)}"


def markers(n: int, prefix: str = "Bub") -> list[str]:
    return [marker(prefix) for _ in range(n)]


# ---------------------------------------------------------------- HTTP


def put_bubbles(
    api: AnswerApi,
    token: str | None,
    body: object,
    *,
    authorization: str | None = None,
    path: str = BUBBLES_PATH,
) -> httpx.Response:
    """Bearer `PUT /me/azit/bubbles`(본문은 JSON)."""
    return api._keep(api.client.put(path, json=body, headers=_auth_headers(token, authorization)))


def put_bubbles_raw(api: AnswerApi, token: str | None, content: bytes) -> httpx.Response:
    headers = {"Content-Type": "application/json", **_auth_headers(token, None)}
    return api._keep(api.client.put(BUBBLES_PATH, content=content, headers=headers))


def assert_bubbles_body(r: httpx.Response) -> list[str]:
    """성공 `200 {"bubbles": [str, ...]}`. 키는 `bubbles` 하나뿐."""
    assert r.status_code == 200, (r.status_code, r.text)
    body = r.json()
    assert isinstance(body, dict) and set(body) == {"bubbles"}, body
    assert isinstance(body["bubbles"], list), body
    assert all(isinstance(b, str) for b in body["bubbles"]), body
    out: list[str] = body["bubbles"]
    return out


def put_bubbles_ok(api: AnswerApi, p: Person, bubbles: list[str]) -> list[str]:
    r = put_bubbles(api, p.token, {"bubbles": bubbles})
    return assert_bubbles_body(r)


def my_bubbles(api: AnswerApi, p: Person) -> list[str]:
    """`GET /me/azit`의 `bubbles`."""
    out: list[str] = my_azit_ok(api, p)["bubbles"]
    return out


def assert_invalid_body(r: httpx.Response) -> None:
    assert_error(r, 400, "invalid_body")


def assert_invalid_bubble(r: httpx.Response) -> None:
    """`400 {"error": "invalid_bubble"}`. 본문에 다른 키가 없다.

    어느 글·어느 규칙인지 알리지 않는다.
    """
    assert_error(r, 400, "invalid_bubble")
