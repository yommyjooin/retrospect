"""accounts 기능의 규칙·쿼리·잠금: 닉네임, 얼굴 바꾸기, 계정 삭제.

## 닉네임 (docs/architecture/contracts/answers.md "닉네임 규칙", "막는 이름", "`GET /me/nickname`",
"`PUT /me/nickname`")

- 닉네임 규칙은 RFC 8266 Nickname 프로필을 따른다(계약 "닉네임 규칙"). 정리·글자 규칙·비교 키는
  `app.core.nickname`에 있다(#501, 답 목록 거르기와 아지트 조회가 같이 쓴다).
  정리(`clean_nickname`)한 값이 1~20자이고, 금지 글자가 없고, 보이는 글자(`L*`·`N*`·`P*`·`S*`)가
  하나 이상이고, 키가 빈 문자열이 아니어야 한다. 여기서는 막는 이름이 아니어야 한다는 규칙을
  더한다. 겹침은
  `nickname_key_of`(정리한 값의 `str.lower()`에서 U+200D·U+FE0E·U+FE0F와 U+0020을 지운 값,
  #76 2b)로 판단한다.
- 미할당 글자(`Cn`)·NFKC·`lower()`는 파이썬 `unicodedata`(3.12 = Unicode 15.0.0)를 따른다.
- 키는 파이썬에서만 계산한다. DB의 `lower()`는 정렬 규칙(locale)과 서버 버전에 따라 달라질 수 있어
  키를 DB CHECK로 묶지 않는다. 마이그레이션 0006·0010은 이 규칙의 고정 사본을 따로 가진다(이 모듈을
  import하지 않는다).
- 막는 이름 목록은 `app/nickname_words.toml`(배열 6개)이다. 처음 쓸 때 한 번 읽어 둔다(`_words`).
  `create_app`이 `suggestion_words()`로 미리 읽으므로 파일이 틀리면 앱이 시작하지 않는다(계약).
  오류 문구에는 배열 이름만 담고 낱말은 담지 않는다. 막는 이름에 걸렸는지와 걸린 낱말은 로그에
  남기지 않는다.

닉네임 바꾸기(`set_nickname`, #76 2b, #487 12-17에 변경권 1장으로 바뀜):

- 검사 순서(계약 `PUT /me/nickname` 3-5): 정리한 값이 지금 닉네임과 글자까지 같으면 200(변경권
  그대로) → 변경권 0장이면 409 `nickname_change_unavailable` → 다른 계정의 지금 키나 아직 안 풀린
  잡아 둔 키면 409 `nickname_taken`. 내가 잡아 둔 이름은 걸리지 않는다(되돌리기라는 따로 길은 없고
  보통 바꾸기다). 앞 둘은 계정 행을 잠근 호출자 아래의 읽기 한 문장(닉네임, 키, 장수)으로 판단하므로
  RETN을 잡지 않는다.
- 비교 키가 바뀌는 요청만 새 키를 **얻는다**. 얻는 요청은 새 키마다 트랜잭션 안의 advisory lock
  (`app.core.locks` "RETN", 둘째 키 = 키의 SHA-256 앞 4바이트)으로 줄 세운다. 키를 얻는 곳은 여기와
  `create_profile`뿐이고 둘 다 이 잠금을 쥔 채 확인·쓰기를 하고 커밋까지 놓지 않는다. 잠근 뒤의 확인
  (`_TAKEN_NICKNAME_SQL`)은 READ COMMITTED 새 스냅샷이라 앞서 같은 키를 얻은 요청의 커밋을 본다.
  비교 키가 같은 바꾸기(대소문자·띄어쓰기만)는 키를 얻지 않으므로 잠그지도 확인하지도 않고 변경권만
  쓴다.
- **떠나는** 키는 잠그지 않는다. 떠나는 키는 한 커밋 안에서 내 `users` 행에서 내 잡아 둔 행으로 옮겨
  가므로, 그 키를 노리는 다른 요청의 확인 문장은 커밋 전 스냅샷(지금 키로 보임)이든 뒤
  스냅샷(잡아 둔 키로 보임)이든 늘 "쓰임"을 본다. 그래서 지금 키와 잡아 둔 키를 통틀어 한 키는 한
  계정의 것이다(backend.md 3절 예외: 시각에 따라 달라 DB 제약으로 둘 수 없다).
- 같은 계정의 동시 요청은 호출자가 잡은 계정 행 `FOR UPDATE`로 줄 선다. 뒤 요청의 읽기는 앞 요청이
  커밋한 장수·닉네임을 보므로 바뀌는 요청은 변경권 한 장당 하나다. `UPDATE ... WHERE
  nickname_change_tickets >= 1`이 두 번째 안전장치, DB CHECK가 마지막이다. 장수를 늘리는 나중 경로는
  계정 행을 잠그거나 원자적 UPDATE를 써야 한다(읽기가 RETN 앞에서 장수를 보기 때문이다).
- 잡아 둔 행 문장(`_HOLD_SQL`)은 얻는 키의 내 행이나 풀린 남의 행을 지우고, 떠나는 키를 내 잡아 둔
  행으로 둔다(내 행이면 `release_at`만 새로, 풀린 남의 행이면 넘겨받음). 아직 안 풀린 남의 행과
  부딪치면(API 밖 직접 쓰기) 0행이라 예외로 끝난다(503).
- 잠금 순서(교착 방지): 계정 행 `FOR UPDATE`(호출자) → RETN → 내 `users` 행 → 내 `answers` 행 →
  `nickname_holds` 행(마지막). 잡아 둔 행을 맨 끝에 두는 이유: 남의 풀린 행을 지우거나 넘겨받을 때
  그 계정이 삭제 중이면 삭제는 (내 답 행을 먼저 지워 잠근 뒤) 계정 행 CASCADE로 그 잡아 둔 행을
  잠근다. 잡아 둔 행을 답보다 먼저 잡으면 서로 기다린다. 계정 삭제는 RETN을 잡지 않는다.
- 이 UNIQUE 위반을 savepoint로 받는 방식(잠금 없이 UPDATE)은 쓰지 않는다. 맞바꾸기를 동시에
  하면 서로의 진행 중인 행을 기다리다 교착(503)이 난다.
- 계정 행을 바꾼 뒤 같은 트랜잭션에서 그 계정의 모든 답 `author_nickname`을 바꾼다. 답 작성은
  계정 행을 `FOR SHARE`로 읽으므로(answers 기능) 바꾸는 중에 옛 닉네임으로 답이
  생기지 않는다.
- 시각은 호출자가 넘긴 `now`(`clock()`)만 쓴다. 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.

## 사람 아이콘과 처음 짓기 (#76 2a, contracts/answers.md "사람 아이콘", "`GET /me/profile`",
"`POST /me/icon-candidates`", "`POST /me/profile`")

- 아이콘 모양 `Icon`은 answers 기능에 있다(답·참여자에 실린다). 값 규칙(부위 표 `_PARTS`,
  `parse_icon`), 비교 키, 처음 짓기, 후보는 여기다.
- `icon_key`(비교 키)는 DB 생성 열이다(`app.db.models.User`). 앱은 그 열을 쓰지 않고, 찾을 때만 같은
  식의 파이썬 사본 `_icon_key_of`로 값을 만든다. 단위 테스트가 380,160개 키 전부로 두 식을 대조한다.
- 비교 키 번호(`_key_number`, 0 ≤ 번호 < 380,160)는 혼합 기수다: skin(5)이 가장 낮은 자리, 그다음
  hair_style(4), hair_color(8), 모자(33 = 없음 1 + 4종 x 8색), 장신구(9 = 없음 1 + 8색), outfit(8).
- 처음 짓기(`create_profile`)는 닉네임 키 잠금(`app.core.locks` "RETN", 닉네임 바꾸기와 같은 키)과
  아이콘 키 잠금("RETI", 둘째 키 = 비교 키 번호라 겹치지 않는다)을 한 문장으로 잡은 뒤 확인하고
  쓴다.
  `nickname_key`를 쓰는 곳(여기와 `set_nickname`)과 `icon_key`를 쓰는 곳(여기뿐)은 모두 그
  키의 잠금을 쥔 채 확인·쓰기를 하고 커밋까지 놓지 않는다. 그래서 잠근 뒤의 확인(READ COMMITTED 새
  스냅샷)은 앞서 같은 키를 쓴 요청의 커밋을 보고, 커밋 안 된 다른 계정의 같은 키를 만나지 않는다.
  API끼리는 UNIQUE 위반에 닿지 않고 409다. API 밖에서 직접 넣은 값과 부딪치면 503이다(계약).
- 두 잠금을 같은 SELECT의 대상 목록에 둔다(`app.core.locks.advisory_xact_locks`). PostgreSQL은
  대상 목록을 왼쪽부터 평가하므로 RETN → RETI 순서이고, 두 잠금을 함께 잡는 곳은 이 문장
  하나뿐이라 어느 트랜잭션이든 순서가 같아 교착이 없다.
  `PUT /me/nickname`은 RETN 하나만 잡는다. 잠금 순서: 계정 행 FOR UPDATE(호출자) → RETN → RETI.
- 후보(`icon_candidates`)는 비교 키 번호 512개를 무작위로 뽑아, 그중 안 쓰인 키만 SQL이 돌려준다
  (`NOT EXISTS`). 지금 아이콘뿐 아니라 풀리지 않은 잡아 둔 아이콘(`icon_holds`, 보는 계정 것
  포함, #487)도 뺀다. 쓰인 키를 읽어 오지 않으므로 결과 행에 다른 계정의 아이콘·닉네임이 없다.
  512개 중 8개가 안 될 때만(키 공간이 거의 찼을 때) 같은 문장의 둘째 가지가 키 공간 전체에서 고른다.
- 요청 제한은 계정 행 FOR UPDATE(호출자)로 같은 계정의 요청을 줄 세우고, `icon_candidate_requests`의
  수락 기록으로 센다(auth의 인증번호 요청 제한과 같은 창 규칙). 기록은 200으로 끝날 요청만 남긴다.
- 처음 짓기의 아이콘 겹침은 다른 계정의 지금 키와 다른 계정이 아직 안 풀린 채 잡아 둔 키
  (`icon_holds`, #487)를 같은 문장에서 본다.
- 처음 짓기의 닉네임 겹침은 다른 계정의 지금 키와 아직 안 풀린 잡아 둔 키(`nickname_holds`, #76
  2b)를 같은 문장에서 본다. 처음 짓기는 잡아 둔 행을 쓰지 않는다(떠나는 이름이 없다. 남의 풀린 행은
  그 키를 나중에 떠날 때 `set_nickname`이 넘겨받는다).
- 닉네임 제안(`nickname_suggestions`, #76 2b): 후보는 `M + " " + B`(B = 요청 정리 값에서 U+0020을 뺀
  값)를 꾸밈말 전부로, 그 뒤 `M + " " + N`을 무작위 64쌍으로 만든다. 각 후보는 `parse_nickname`을
  그대로 통과해야 하고(정리해도 그대로, 규칙, 막는 이름), 비교 키가 요청 키·앞 후보 키와 달라야
  한다. 후보 키를 한 문장으로 보내 다른 계정의 지금 키도 안 풀린 잡아 둔 키도 아닌 것만 순서대로
  돌려받는다(`NOT EXISTS`, 쓰인 키를 읽어 오지 않는다). 앞에서 3개. `M + B`가 모두 앞이라 응답에서도
  앞이다(계약 순서). 쿼리 상한(5) 때문에 다시 뽑지 않는다. 제안은 잡아 두지 않는다. 요청 제한은
  아이콘 후보와 같은 규칙, 다른 기록 표(`nickname_suggestion_requests`)다.
- 시각은 호출자가 넘긴 `now`(`clock()`)만 쓴다. 커밋은 호출자가 한다. 닉네임은 로그에 남기지 않는다.

## 얼굴 바꾸기 (#487, contracts/answers.md "`PUT /me/icon`", "잡아 둔 아이콘")

닉네임 바꾸기(`set_nickname`)와 같은 방식을 아이콘 비교 키에 옮겼다. 표는 `icon_holds`,
잠금은 `RETI`다.

- 변경권(`users.icon_change_tickets`)은 한 장이다. 실제로 바뀔 때만 1 줄인다. 처음 짓기·후보·거절은
  세지 않는다. 장수를 늘리는 길은 계약 밖(예정)이다. 그 길은 계정 행을 FOR UPDATE로 잠그거나
  한 문장 `SET icon_change_tickets = icon_change_tickets + n`으로 늘려야 한다. 이 함수가 RETI 앞에서
  장수를 읽기 때문이다(같은 계정의 요청은 호출자의 계정 행 잠금으로 줄 선다).
- 쿼리 순서: ① 내 값(닉네임, 9개 값, `icon_key`, 장수) 한 문장. 닉네임 없음·본문 오류·같은 키 200·
  변경권 0은 여기서 끝난다(RETI를 잡지 않는다). ② `RETI`(얻는 새 키 번호) ③ 확인 문장(`_TAKEN_SQL`,
  남이 쓰는지만, 새 스냅샷) ④ `users` UPDATE(변경권 1 줄임, 9개 값) ⑤ 잡아 둔 행 문장(`_HOLD_SQL`).
- 얻는 키만 잠근다. 떠나는 키는 한 커밋에서 `users`에서 `icon_holds`로 옮겨 가므로 그 키를 노리는
  확인 문장은 늘 "쓰임"을 본다(닉네임과 같은 이유). 잠금 순서: 계정 행 FOR UPDATE(호출자) → RETI
  하나 → 내 `users` 행 → `icon_holds` 행(맨 끝: 남의 풀린 행을 지우거나 넘겨받을 때 그 계정이 삭제
  중이어도 순환이 없다). `create_profile`의 RETN → RETI와 부딪치지 않는다(이 함수는 RETI만).
- 답 행은 건드리지 않는다. `author_icon`은 `users`에서 읽는다.

## 계정 삭제 (docs/architecture/contracts/accounts-delete.md)

- 미리 보기(`preview`), 삭제용 인증번호(`request_delete_otp`), 삭제(`delete_account`).
- 시간 판단은 모두 호출자가 넘긴 `now`(앱의 `clock()`)로 한다. 커밋은 호출자가 한다.
- 삭제는 한 트랜잭션이다: 인증번호 확인(`app.features.auth.check_code`, 목적 `account_delete`)과
  삭제 1-6. 어느 문장이든 실패하면 호출자가 롤백하므로 인증번호도 쓰이지 않은 채로 남는다.
- 잠금 순서(교착을 피하려고 모든 경로가 같은 순서로 잡는다):
  1. 계정 행 `FOR UPDATE` — 호출자(`app.features.auth.logged_in`, `account_lock="exclusive"`).
     같은 계정의 다른 로그인 요청은 계정 행을 `FOR KEY SHARE` 이상으로 잡으므로 서로 기다린다.
     같은 번호의 로그인 확인(auth 기능의 `verify_otp`)도 번호 잠금 전에 그 계정 행을
     `FOR KEY SHARE`로 잡으므로 삭제와 교착하지 않고 기다린다(#39).
  2. 번호 advisory lock(auth 기능, "RETR") — 인증번호 요청·확인과 줄 선다.
  3. 내가 주인인 시즌마다 답 advisory lock(answers 기능, "RETA"), 키 오름차순.
     남이 그 시즌에 답을 쓰는 것과 줄 선다. 그 뒤에 "지울 시즌"·"남길 시즌"을 판단한다.
  3a. 보탠 질문 정리(#737): 내가 보탠 질문이 있는 시즌 행을 `FOR UPDATE`, id 오름차순으로 잡는다.
     시즌 주인의 질문 고치기·참여자의 보태기와 같은 시즌 행을 기다리므로 순서를 맞춘다.
  4. 데이터 행(DELETE/UPDATE).
- 쿼리에는 계정 id, 시즌 id, `phone_hash`, `code_tag`만 넘긴다. 답 본문 열은 읽지 않는다.
  번호 원문은 `phone_enc`를 메모리에서 풀어 MAC 계산과 문자 발송에만 쓴다.
"""

from __future__ import annotations

import functools
import hmac
import secrets
import tomllib
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from importlib.resources import files
from importlib.resources.abc import Traversable
from typing import Any, Final

from sqlalchemy import (
    ARRAY,
    DateTime,
    Exists,
    SQLColumnExpression,
    Text,
    Uuid,
    any_,
    bindparam,
    delete,
    exists,
    func,
    insert,
    or_,
    select,
    update,
)
from sqlalchemy import text as sql_text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, aliased

from app.core.clock import require_aware, seconds_until
from app.core.limits import Limited
from app.core.locks import RETI, RETN, advisory_xact_lock, advisory_xact_locks, hashed_lock_key
from app.core.nickname import clean_nickname, nickname_key_of, nickname_lookup_key
from app.db.models import (
    OTP_PURPOSE_ACCOUNT_DELETE,
    Answer,
    AuthPhoneState,
    AuthSession,
    IconCandidateRequest,
    IconHold,
    NicknameHold,
    NicknameSuggestionRequest,
    Otp,
    Question,
    Season,
    User,
)
from app.features import answers as answering
from app.features.answers import Icon
from app.features.auth import Accepted, Issued, Rejected, check_code, request_otp
from app.security.keys import PhoneCrypto

# ---------------------------------------------------------------- 닉네임


@dataclass(frozen=True)
class NicknameTaken:
    """다른 계정이 같은 `nickname_key`를 쓰거나 아직 안 풀린 잡아 둔 이름으로 가졌다. 응답은 409."""


@dataclass(frozen=True)
class ProfileRequired:
    """보는 계정에 닉네임이 없다(처음 짓기 전). 응답은 `409 profile_required`."""


# ---------------------------------------------------------------- 막는 이름 목록

_WORDS_FILE: Final = "nickname_words.toml"
_WORD_LISTS: Final = (
    "impersonation_exact",
    "impersonation_contains",
    "profanity",
    "profanity_allow",
    "modifiers",
    "nouns",
)
# 계약 "막는 이름": 목록에 반드시 있는 것(비교 키로 맞춘다).
_REQUIRED_WORDS: Final[dict[str, tuple[str, ...]]] = {
    "impersonation_exact": ("나",),
    "impersonation_contains": ("운영자", "관리자", "Retrospect", "탈퇴한 사용자"),
    "profanity": ("시발", "rape"),
    "profanity_allow": ("시발점", "grape"),
}


@dataclass(frozen=True)
class _Words:
    """목록 파일. 막는 데 쓰는 네 배열은 비교 키로, 꾸밈말·명사는 쓴 그대로 둔다."""

    exact: frozenset[str]
    contains: tuple[str, ...]
    profanity: tuple[str, ...]
    allow: tuple[str, ...]
    modifiers: tuple[str, ...]
    nouns: tuple[str, ...]


def _word_key(word: str) -> str:
    return nickname_key_of(clean_nickname(word))


def _load_words(source: Traversable) -> _Words:
    """목록 파일을 읽고 검사한다. 틀리면 RuntimeError(배열 이름과 이유만, 낱말은 담지 않는다)."""
    try:
        with source.open("rb") as f:
            data = tomllib.load(f)
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise RuntimeError(f"{_WORDS_FILE}: cannot read ({type(exc).__name__})") from None
    if set(data) != set(_WORD_LISTS):
        raise RuntimeError(f"{_WORDS_FILE}: arrays must be exactly {', '.join(_WORD_LISTS)}")
    lists: dict[str, tuple[str, ...]] = {}
    for name in _WORD_LISTS:
        value = data[name]
        if not isinstance(value, list) or not all(isinstance(w, str) for w in value):
            raise RuntimeError(f"{_WORDS_FILE}: {name} is not an array of strings")
        for i, word in enumerate(value):
            if not _word_key(word):
                raise RuntimeError(f"{_WORDS_FILE}: {name}[{i}] has an empty key")
        lists[name] = tuple(value)
    for name, required in _REQUIRED_WORDS.items():
        keys = {_word_key(w) for w in lists[name]}
        for i, word in enumerate(required):
            if _word_key(word) not in keys:
                raise RuntimeError(f"{_WORDS_FILE}: {name} misses required word #{i}")
    return _Words(
        exact=frozenset(_word_key(w) for w in lists["impersonation_exact"]),
        contains=tuple(_word_key(w) for w in lists["impersonation_contains"]),
        profanity=tuple(_word_key(w) for w in lists["profanity"]),
        allow=tuple(_word_key(w) for w in lists["profanity_allow"]),
        modifiers=lists["modifiers"],
        nouns=lists["nouns"],
    )


@functools.cache
def _words() -> _Words:
    """`app/nickname_words.toml`. 한 번 읽어 둔다.

    실패는 저장하지 않으므로 다음 호출이 다시 읽는다.
    """
    return _load_words(files("app").joinpath(_WORDS_FILE))


def suggestion_words() -> tuple[tuple[str, ...], tuple[str, ...]]:
    """제안 낱말 (꾸밈말, 명사). 목록 파일을 처음 읽는 호출이면 파일이 틀릴 때 RuntimeError.

    `app.main.create_app`이 시작할 때 불러 목록 파일을 미리 읽는다(틀리면 앱이 시작하지 않는다).
    """
    words = _words()
    return words.modifiers, words.nouns


def _spans(key: str, word: str) -> list[tuple[int, int]]:
    """`word`가 `key`에 나타나는 모든 자리(겹치는 자리 포함). (시작, 끝)."""
    out: list[tuple[int, int]] = []
    start = key.find(word)
    while start != -1:
        out.append((start, start + len(word)))
        start = key.find(word, start + 1)
    return out


def _profanity_hit(key: str, words: _Words) -> bool:
    """계약 "막는 이름" 3: 욕설 낱말이 `allow` 낱말의 자리에 덮이지 않고 나타난다.

    닉네임(`_is_blocked`)과 아지트 말풍선(`bubble_problem`)이 함께 쓴다(거르기는 한 벌).
    """
    allowed = [span for w in words.allow for span in _spans(key, w)]
    return any(
        not any(a <= s and e <= b for a, b in allowed)
        for p in words.profanity
        for s, e in _spans(key, p)
    )


def _is_blocked(key: str, words: _Words) -> bool:
    """계약 "막는 이름" 1-3. `key`는 정리한 닉네임의 비교 키."""
    if key in words.exact:
        return True
    if any(w in key for w in words.contains):
        return True
    return _profanity_hit(key, words)


def bubble_problem(raw: str) -> bool:
    """아지트 말풍선 글을 저장할 수 없으면 True(`contracts/azits.md` "말풍선 글 규칙" 2·3).

    `raw`를 정리한 값이 닉네임 글자 규칙을 어기거나 욕설에 걸린다. 사칭 낱말은 보지 않는다. DB를
    보지 않고 걸린 낱말을 남기지 않는다.
    """
    key = nickname_lookup_key(raw)
    return key is None or _profanity_hit(key, _words())


def profanity_problem(raw: str) -> bool:
    """질문 글이 "막는 이름" 3번(욕설)에 걸리면 True(`contracts/seasons.md` "질문 보태기 (#737)").

    `raw`를 닉네임 정리 1-4(`clean_nickname`)로 정리하고 띄어쓰기로 나뉜 낱말마다 비교 키를 만들어
    욕설 판정(`_profanity_hit`, 닉네임·말풍선과 같은 한 벌)을 한다. 낱말 사이 띄어쓰기는 지우지
    않는다. 사칭 낱말·글자·길이 규칙은 쓰지 않는다. DB를 보지 않고 걸린 낱말을 남기지 않는다.
    """
    words = _words()
    return any(
        _profanity_hit(key, words)
        for part in clean_nickname(raw).split(" ")
        if (key := nickname_key_of(part))
    )


# ---------------------------------------------------------------- 규칙


def _nickname_problem(nickname: str) -> str | None:
    """정리한 값으로 저장할 수 없는 이유. 저장할 수 있으면 None.

    글자 규칙은 `app.core.nickname`이 판단한다(`"format"`). 막는 이름(`"blocked"`)은 여기서만 본다.
    이유는 고정된 짧은 말이고 닉네임 글자나 걸린 낱말을 담지 않는다(로그에 남지 않게).
    """
    key = nickname_lookup_key(nickname)
    if key is None:
        return "format"
    if _is_blocked(key, _words()):
        return "blocked"
    return None


def parse_nickname(raw: object) -> str | None:
    """문자열이고, 정리한 값을 저장할 수 있으면(`_nickname_problem`이 None) 그 값. 아니면 None."""
    if not isinstance(raw, str):
        return None
    value = clean_nickname(raw)
    return None if _nickname_problem(value) is not None else value


async def get_nickname(session: AsyncSession, user_id: uuid.UUID) -> str | None:
    nickname: str | None = await session.scalar(select(User.nickname).where(User.id == user_id))
    return nickname


def _lock_key(key: str) -> int:
    """`nickname_key`의 SHA-256 앞 4바이트(signed int4). 겹쳐도 줄을 더 세울 뿐이다."""
    return hashed_lock_key(key.encode("utf-8"))


# ---------------------------------------------------------------- 바꾸기

# 떠난 이름·아이콘을 잡아 두는 기간. 계약: 정확히 30 x 86400초.
_HOLD_DAYS: Final = timedelta(days=30)

_BINDS: Final = (
    bindparam("me", type_=Uuid()),
    bindparam("k", type_=Text()),
    bindparam("now", type_=DateTime(timezone=True)),
)

# 잠근 뒤의 한 문장(새 스냅샷). 결과는 참·거짓 하나뿐이다(다른 계정의 닉네임·키가 나오지 않는다).
# 규칙: 다른 계정의 지금 키이거나 다른 계정이 아직 안 풀린 채 잡아 둔 키면 쓰임. 내 잡아 둔 키는
# 걸리지 않는다.
_TAKEN_NICKNAME_SQL: Final = sql_text(
    """
SELECT EXISTS (SELECT 1 FROM users o WHERE o.nickname_key = :k AND o.id <> :me)
       OR EXISTS (SELECT 1 FROM nickname_holds h
                  WHERE h.nickname_key = :k AND h.user_id <> :me AND h.release_at > :now) AS taken
"""
).bindparams(*_BINDS)

# 얻는 키 `k`: 내 행이나 풀린 남의 행을 지운다. 떠나는 키 `old`: 내 잡아 둔 행으로 둔다.
# 이미 있으면 내 행이면 `release_at`만 새로, 풀린 남의 행이면 넘겨받는다. 안 풀린 남의 행이면 0행.
# `k`와 `old`는 다른 키라 두 부분은 서로 다른 행을 다룬다.
_HOLD_SQL: Final = sql_text(
    """
WITH gone AS (
    DELETE FROM nickname_holds
    WHERE nickname_key = :k AND (user_id = :me OR release_at <= :now)
)
INSERT INTO nickname_holds (nickname_key, user_id, release_at) VALUES (:old, :me, :release)
ON CONFLICT (nickname_key) DO UPDATE
    SET user_id = EXCLUDED.user_id, release_at = EXCLUDED.release_at
    WHERE nickname_holds.user_id = EXCLUDED.user_id OR nickname_holds.release_at <= :now
RETURNING 1
"""
).bindparams(
    *_BINDS,
    bindparam("old", type_=Text()),
    bindparam("release", type_=DateTime(timezone=True)),
)


class _HeldByAnother(RuntimeError):
    """떠나는 키를 다른 계정이 아직 안 풀린 채 잡아 두었다(API 밖 직접 쓰기). 503으로 끝난다."""


@dataclass(frozen=True)
class _NicknameChanged:
    """`set_nickname`이 받아들인 결과(바뀐 것이 없는 200 포함). `changed`: 실제로 바뀌었나(행동
    이벤트를 남길지), `changeable`: 요청 뒤 변경권이 1장 이상인가."""

    nickname: str
    changed: bool
    changeable: bool


async def set_nickname(
    session: AsyncSession, user_id: uuid.UUID, nickname: str, now: datetime
) -> _NicknameChanged | NicknameTaken | ProfileRequired | str:
    """계약 검사 3-5와 쓰기. `nickname`은 `parse_nickname`을 통과한 값이다. 호출자가 계정 행을
    FOR UPDATE로 잠갔다. 거절이면 아무것도 쓰지 않는다. 변경권 0장이면 오류 코드
    `"nickname_change_unavailable"`."""
    require_aware(now)
    row = (
        await session.execute(
            select(User.nickname, User.nickname_key, User.nickname_change_tickets).where(
                User.id == user_id
            )
        )
    ).one()
    current: str | None = row.nickname
    old_key: str | None = row.nickname_key
    tickets: int = row.nickname_change_tickets
    if current is None:
        return ProfileRequired()
    if nickname == current:  # 3: 바뀌는 것 없음(변경권이 0장이어도)
        return _NicknameChanged(current, False, tickets >= 1)
    if tickets < 1:  # 4
        return "nickname_change_unavailable"
    key = nickname_key_of(nickname)
    moved = key != old_key
    params = {"me": user_id, "k": key, "now": now}
    if moved:
        # 네임스페이스 "RETN", 둘째 키는 새 `nickname_key`에서 뽑는다(`_lock_key`).
        await advisory_xact_lock(session, RETN, _lock_key(key))
        if (await session.execute(_TAKEN_NICKNAME_SQL, params)).scalar_one():  # 5
            return NicknameTaken()
    left = await session.scalar(
        update(User)
        .where(User.id == user_id, User.nickname_change_tickets >= 1)
        .values(
            nickname=nickname,
            nickname_key=key,
            nickname_change_tickets=User.nickname_change_tickets - 1,
        )
        .returning(User.nickname_change_tickets)
        .execution_options(synchronize_session=False)
    )
    if left is None:  # 계정 행 잠금 아래에서는 오지 않는다. 마지막 안전장치.
        return "nickname_change_unavailable"
    await session.execute(
        update(Answer)
        .where(Answer.user_id == user_id)
        .values(author_nickname=nickname)
        .execution_options(synchronize_session=False)
    )
    if moved:
        hold = {**params, "old": old_key, "release": now + _HOLD_DAYS}
        if (await session.execute(_HOLD_SQL, hold)).first() is None:
            raise _HeldByAnother
    return _NicknameChanged(nickname, True, left >= 1)


# ---------------------------------------------------------------- 사람 아이콘과 처음 짓기

# (부위 키, 개수). `Icon`의 필드 순서와 같다.
_PARTS: Final[tuple[tuple[str, int], ...]] = (
    ("skin", 5),
    ("hair_style", 4),
    ("hair_color", 8),
    ("headwear", 5),
    ("headwear_color", 8),
    ("accessory", 2),
    ("accessory_color", 8),
    ("outfit_color", 8),
    ("scarf_color", 8),
)
_KEYS: Final = frozenset(k for k, _ in _PARTS)
_KEY_SPACE: Final = 380160

# (창 길이, 그 창 안에서 이미 수락된 요청이 이만큼 있으면 거절)
_WINDOWS: Final = ((timedelta(seconds=60), 10), (timedelta(seconds=3600), 100))
_RETENTION: Final = max(window for window, _ in _WINDOWS)
_CANDIDATES: Final = 8
_SAMPLE: Final = 512

_RNG: Final = secrets.SystemRandom()

_SUGGESTIONS: Final = 3
_NOUN_PAIRS: Final = 64

_RequestTable = type[IconCandidateRequest] | type[NicknameSuggestionRequest]


@dataclass(frozen=True)
class _Profile:
    nickname: str
    icon: Icon
    created: bool = False
    # 닉네임 바꾸기를 할 수 있나(닉네임이 있고 변경권 1장 이상, #487). `get_profile`만 채운다.
    nickname_changeable: bool = False
    # 얼굴 바꾸기를 할 수 있나(변경권 1장 이상, #487). `get_profile`만 채운다.
    icon_changeable: bool = False


@dataclass(frozen=True)
class _IconChanged:
    """`change_icon`이 받아들인 결과(바뀐 것이 없는 200 포함): 저장된 아이콘과 요청 뒤 상태."""

    icon: Icon
    changeable: bool


def parse_icon(raw: object) -> Icon | None:
    """키가 정확히 9개, 값은 JSON 정수(bool·소수 아님)이고 `0 <= 값 < 개수`면 `Icon`.

    아니면 None.
    """
    if not isinstance(raw, dict) or set(raw) != _KEYS:
        return None
    for key, count in _PARTS:
        value = raw[key]
        if type(value) is not int or not 0 <= value < count:
            return None
    return Icon(**{key: raw[key] for key, _ in _PARTS})


def _icon_key_of(icon: Icon) -> str:
    """계약 `icon_key_of`. DB 생성 열 식(`app.db.models._ICON_KEY_SQL`)의 파이썬 사본."""
    hc = "-" if icon.headwear == 0 else str(icon.headwear_color)
    ac = "-" if icon.accessory == 0 else str(icon.accessory_color)
    return (
        f"{icon.skin}.{icon.hair_style}.{icon.hair_color}.{icon.headwear}.{hc}."
        f"{icon.accessory}.{ac}.{icon.outfit_color}"
    )


def _key_number(icon: Icon) -> int:
    """비교 키 번호(0 ≤ 번호 < 380,160). 비교 키가 같으면 같고, 다르면 다르다."""
    hw = 0 if icon.headwear == 0 else 1 + (icon.headwear - 1) * 8 + icon.headwear_color
    ac = 0 if icon.accessory == 0 else 1 + icon.accessory_color
    return icon.skin + 5 * (
        icon.hair_style + 4 * (icon.hair_color + 8 * (hw + 33 * (ac + 9 * icon.outfit_color)))
    )


def _key_of_number(n: int) -> str:
    """`_key_number`의 역: 번호 → 비교 키 문자열."""
    s, n = n % 5, n // 5
    hs, n = n % 4, n // 4
    hc, n = n % 8, n // 8
    hw, n = n % 33, n // 33
    ac, o = n % 9, n // 9
    hw_part = "0.-" if hw == 0 else f"{1 + (hw - 1) // 8}.{(hw - 1) % 8}"
    ac_part = "0.-" if ac == 0 else f"1.{ac - 1}"
    return f"{s}.{hs}.{hc}.{hw_part}.{ac_part}.{o}"


def _icon_of_key(key: str) -> Icon:
    """비교 키 → 아이콘. 없음인 부위의 색과 목도리 색은 범위 안에서 무작위."""
    s, hs, hc, hw, hwc, acc, acc_c, o = key.split(".")
    return Icon(
        skin=int(s),
        hair_style=int(hs),
        hair_color=int(hc),
        headwear=int(hw),
        headwear_color=_RNG.randrange(8) if hwc == "-" else int(hwc),
        accessory=int(acc),
        accessory_color=_RNG.randrange(8) if acc_c == "-" else int(acc_c),
        outfit_color=int(o),
        scarf_color=_RNG.randrange(8),
    )


def _icon_columns() -> tuple[InstrumentedAttribute[int | None], ...]:
    """`User`의 아이콘 9개 열(`Icon` 필드 순서)."""
    return (
        User.icon_skin,
        User.icon_hair_style,
        User.icon_hair_color,
        User.icon_headwear,
        User.icon_headwear_color,
        User.icon_accessory,
        User.icon_accessory_color,
        User.icon_outfit_color,
        User.icon_scarf_color,
    )


def _icon_values(icon: Icon) -> dict[str, int]:
    return {f"icon_{key}": getattr(icon, key) for key, _ in _PARTS}


def _stored_icon(values: tuple[int | None, ...]) -> Icon | None:
    """9개 열 값(모델 순서) → `Icon`. 아이콘이 없으면(NULL) None."""
    ints = [v for v in values if v is not None]
    if len(ints) != len(_PARTS):
        return None
    return Icon(*ints)


# ---------------------------------------------------------------- 프로필 조회


async def get_profile(session: AsyncSession, user_id: uuid.UUID, now: datetime) -> _Profile | None:
    """보는 계정의 닉네임, 아이콘, 닉네임·얼굴 바꾸기를 할 수 있나.
    닉네임 짓기 전이면 None.

    닉네임과 아이콘은 함께 있거나 함께 없다(DB CHECK).
    """
    require_aware(now)
    row = (
        await session.execute(
            select(
                User.nickname,
                User.nickname_change_tickets,
                User.icon_change_tickets,
                *_icon_columns(),
            ).where(User.id == user_id)
        )
    ).one()
    nickname, nickname_tickets, tickets, *values = tuple(row)
    icon = _stored_icon(tuple(values))
    if nickname is None or icon is None:
        return None
    return _Profile(
        nickname, icon, nickname_changeable=nickname_tickets >= 1, icon_changeable=tickets >= 1
    )


# ---------------------------------------------------------------- 처음 짓기


async def create_profile(
    session: AsyncSession, user_id: uuid.UUID, nickname: str, icon: Icon, now: datetime
) -> _Profile | str:
    """계약 검사 ④~⑥ 뒤 저장. `nickname`은 `parse_nickname`, `icon`은 `parse_icon`을
    통과한 값이다. 호출자가 계정 행을 FOR UPDATE로 잠갔다. 거절이면 오류 코드 문자열.

    저장했으면 `created=True`, 같은 것이 이미 저장돼 있으면(다시 보낸 요청) `created=False`.
    """
    require_aware(now)
    key = nickname_key_of(nickname)
    icon_key = _icon_key_of(icon)
    # 왼쪽부터 평가: RETN → RETI (모듈 설명 참고).
    await advisory_xact_locks(session, (RETN, _lock_key(key)), (RETI, _key_number(icon)))
    # 잠근 뒤의 문장이라 새 스냅샷이다. 결과 행에는 내 값과 참·거짓 둘만 나온다.
    other = aliased(User)
    row = (
        await session.execute(
            select(
                User.nickname,
                User.nickname_key,
                *_icon_columns(),
                or_(
                    exists().where(other.nickname_key == key, other.id != user_id),
                    exists().where(
                        NicknameHold.nickname_key == key,
                        NicknameHold.user_id != user_id,
                        NicknameHold.release_at > now,
                    ),
                ).label("nickname_taken"),
                or_(
                    exists().where(other.icon_key == icon_key, other.id != user_id),
                    exists().where(
                        IconHold.icon_key == icon_key,
                        IconHold.user_id != user_id,
                        IconHold.release_at > now,
                    ),
                ).label("icon_taken"),
            ).where(User.id == user_id)
        )
    ).one()
    saved_nickname, saved_key, *rest = tuple(row)
    nickname_taken, icon_taken = rest[-2], rest[-1]
    if saved_nickname is not None:
        saved_icon = _stored_icon(tuple(rest[:-2]))
        if saved_key == key and saved_icon == icon and saved_icon is not None:
            return _Profile(saved_nickname, saved_icon)
        return "profile_exists"
    if nickname_taken:
        return "nickname_taken"
    if icon_taken:
        return "icon_taken"
    await session.execute(
        User.__table__.update()
        .where(User.__table__.c.id == user_id)
        .values(nickname=nickname, nickname_key=key, **_icon_values(icon))
    )
    return _Profile(nickname, icon, created=True)


# ---------------------------------------------------------------- 얼굴 바꾸기

# 잠근 뒤의 한 문장(새 스냅샷). 결과는 참·거짓 하나뿐이다(다른 계정의 아이콘·키가 나오지 않는다).
# 보는 계정 자신이 잡아 둔 아이콘은 걸리지 않는다(되돌리기). 규칙: 다른 계정의 지금 아이콘이거나
# 다른 계정이 아직 안 풀린 채 잡아 둔 아이콘이면 쓰임.
_TAKEN_SQL: Final = sql_text(
    """
SELECT EXISTS (SELECT 1 FROM users o WHERE o.icon_key = :k AND o.id <> :me)
       OR EXISTS (SELECT 1 FROM icon_holds h
                  WHERE h.icon_key = :k AND h.user_id <> :me AND h.release_at > :now) AS taken
"""
).bindparams(*_BINDS)

# `_HOLD_SQL`의 사본(표만 다르다). 얻는 키 `k`: 내 행(되돌리기)이나 풀린 남의 행을 지운다. 떠나는
# 키 `old`: 내 잡아 둔 행으로 둔다. 이미 있으면 내 행이면 `release_at`만 새로, 풀린 남의 행이면
# 넘겨받는다. 안 풀린 남의 행이면 0행(API 밖 직접 쓰기뿐). `k`와 `old`는 다른 키다.
_HOLD_ICON_SQL: Final = sql_text(
    """
WITH gone AS (
    DELETE FROM icon_holds
    WHERE icon_key = :k AND (user_id = :me OR release_at <= :now)
)
INSERT INTO icon_holds (icon_key, user_id, release_at) VALUES (:old, :me, :release)
ON CONFLICT (icon_key) DO UPDATE
    SET user_id = EXCLUDED.user_id, release_at = EXCLUDED.release_at
    WHERE icon_holds.user_id = EXCLUDED.user_id OR icon_holds.release_at <= :now
RETURNING 1
"""
).bindparams(
    *_BINDS,
    bindparam("old", type_=Text()),
    bindparam("release", type_=DateTime(timezone=True)),
)


async def change_icon(
    session: AsyncSession, user_id: uuid.UUID, body: dict[str, Any] | None, now: datetime
) -> _IconChanged | str:
    """`PUT /me/icon`의 계약 검사 1~6과 쓰기. `body`는 JSON 객체(아니면 None). 호출자가 계정 행을
    FOR UPDATE로 잠갔다. 거절이면 오류 코드 문자열이고 아무것도 쓰지 않는다.

    같은 비교 키로 보내면(바뀌는 것 없음) 변경권이 0장이어도 저장된 값으로 200이다.
    """
    require_aware(now)
    row = (
        await session.execute(
            select(
                User.nickname,
                User.icon_key,
                User.icon_change_tickets,
                *_icon_columns(),
            ).where(User.id == user_id)
        )
    ).one()
    nickname, old_key, tickets, *values = tuple(row)
    if nickname is None:
        return "profile_required"
    if body is None:
        return "invalid_body"
    icon = parse_icon(body.get("icon"))
    if icon is None:
        return "invalid_icon"
    saved = _stored_icon(tuple(values))
    if saved is None or old_key is None:
        raise RuntimeError("named account without icon")  # DB CHECK `icon_with_nickname`
    key = _icon_key_of(icon)
    if key == old_key:
        return _IconChanged(saved, tickets >= 1)
    if tickets < 1:
        return "icon_change_unavailable"
    # 얻는 키만 잠근다(네임스페이스 "RETI", 둘째 키는 비교 키 번호). 떠나는 키는 잠그지 않는다.
    await advisory_xact_lock(session, RETI, _key_number(icon))
    params = {"me": user_id, "k": key, "now": now}
    if (await session.execute(_TAKEN_SQL, params)).scalar_one():
        return "icon_taken"
    left = await session.scalar(
        update(User)
        .where(User.id == user_id, User.icon_change_tickets >= 1)
        .values(**_icon_values(icon), icon_change_tickets=User.icon_change_tickets - 1)
        .returning(User.icon_change_tickets)
        .execution_options(synchronize_session=False)
    )
    if left is None:  # 계정 행 잠금 아래에서는 오지 않는다. 마지막 안전장치.
        return "icon_change_unavailable"
    hold = {**params, "old": old_key, "release": now + _HOLD_DAYS}
    if (await session.execute(_HOLD_ICON_SQL, hold)).first() is None:
        raise _HeldByAnother
    return _IconChanged(icon, left >= 1)


# ---------------------------------------------------------------- 아이콘 후보

# 둘째 가지(`every_key`)는 380,160개 키를 만드는 식이다. `AS MATERIALIZED`와 그 안의
# `NOT (SELECT ok FROM enough)` 때문에 첫 가지로 8개가 찼으면 만들지 않는다(One-Time Filter).
_CANDIDATE_SQL: Final = sql_text(
    """
WITH sample AS (
    SELECT c.k, c.o FROM unnest(:keys) WITH ORDINALITY AS c(k, o)
    WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.icon_key = c.k)
      AND NOT EXISTS (SELECT 1 FROM icon_holds h WHERE h.icon_key = c.k AND h.release_at > :now)
    ORDER BY c.o LIMIT 8
), enough AS (SELECT count(*) = 8 AS ok FROM sample),
every_key AS MATERIALIZED (
    SELECT s || '.' || hs || '.' || hc || '.' || hw.part || '.' || acc.part || '.' || o AS k
    FROM generate_series(0, 4) s, generate_series(0, 3) hs, generate_series(0, 7) hc,
        (SELECT '0.-' AS part
         UNION ALL SELECT h || '.' || c FROM generate_series(1, 4) h, generate_series(0, 7) c) hw,
        (SELECT '0.-' AS part UNION ALL SELECT '1.' || c FROM generate_series(0, 7) c) acc,
        generate_series(0, 7) o
    WHERE NOT (SELECT ok FROM enough)
)
SELECT k FROM sample WHERE (SELECT ok FROM enough)
UNION ALL
(SELECT e.k FROM every_key e
 WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.icon_key = e.k)
   AND NOT EXISTS (SELECT 1 FROM icon_holds h WHERE h.icon_key = e.k AND h.release_at > :now)
 ORDER BY random() LIMIT 8)
"""
).bindparams(bindparam("keys", type_=ARRAY(Text)), bindparam("now", type_=DateTime(timezone=True)))


def _limit_release(times: list[datetime], now: datetime) -> datetime | None:
    """창마다 제한에 걸렸으면 풀리는 시각. 가장 늦은 것. 걸린 제한이 없으면 None."""
    releases: list[datetime] = []
    for window, limit in _WINDOWS:
        # 창은 (now - 창, now]. 정확히 창 길이만큼 지난 요청은 세지 않는다. 창 안의 요청은
        # `now - 창`보다 늦으므로 풀리는 시각은 늘 `now`보다 늦다.
        inside = [t for t in times if now - window < t <= now]
        if len(inside) >= limit:
            # 창 안의 수가 limit - 1로 줄어드는 시각: 오래된 것부터 len - limit + 1개가 빠질 때.
            releases.append(inside[len(inside) - limit] + window)
    return max(releases) if releases else None


async def _limited(
    session: AsyncSession, table: _RequestTable, user_id: uuid.UUID, now: datetime
) -> Limited | None:
    """`table`의 수락 기록으로 요청 제한을 센다(쿼리 1개). 걸렸으면 `Limited`."""
    times = list(
        (
            await session.scalars(
                select(table.requested_at)
                .where(
                    table.user_id == user_id,
                    table.requested_at > now - _RETENTION,
                    table.requested_at <= now,
                )
                .order_by(table.requested_at)
            )
        ).all()
    )
    release = _limit_release(times, now)
    return None if release is None else Limited(seconds_until(release, now))


async def _record(
    session: AsyncSession, table: _RequestTable, user_id: uuid.UUID, now: datetime
) -> None:
    """수락 기록 한 행을 남기고 그 계정의 1시간 지난 행을 지운다(한 문장)."""
    gone = (
        delete(table)
        .where(table.user_id == user_id, table.requested_at <= now - _RETENTION)
        .cte("gone")
    )
    await session.execute(insert(table).values(user_id=user_id, requested_at=now).add_cte(gone))


async def icon_candidates(
    session: AsyncSession, user_id: uuid.UUID, now: datetime
) -> list[Icon] | Limited:
    """안 쓰인 비교 키의 아이콘 8개(남은 키가 적으면 남은 것 모두). 호출자가 계정 행을 FOR UPDATE로
    잠갔다. 제한에 걸리면 `Limited`이고 아무것도 쓰지 않는다."""
    require_aware(now)
    limited = await _limited(session, IconCandidateRequest, user_id, now)
    if limited is not None:
        return limited

    keys = [_key_of_number(n) for n in _RNG.sample(range(_KEY_SPACE), _SAMPLE)]
    free = list((await session.scalars(_CANDIDATE_SQL, {"keys": keys, "now": now})).all())

    await _record(session, IconCandidateRequest, user_id, now)
    return [_icon_of_key(k) for k in free[:_CANDIDATES]]


# ---------------------------------------------------------------- 닉네임 제안

# 후보 키 중 다른 계정의 지금 키도, 다른 계정의 안 풀린 잡아 둔 키도 아닌 것을 보낸 순서대로
# 앞에서 3개(`_SUGGESTIONS`).
_SUGGESTION_SQL: Final = sql_text(
    """
SELECT c.k FROM unnest(:keys) WITH ORDINALITY AS c(k, o)
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.nickname_key = c.k AND u.id <> :me)
  AND NOT EXISTS (SELECT 1 FROM nickname_holds h
                  WHERE h.nickname_key = c.k AND h.user_id <> :me AND h.release_at > :now)
ORDER BY c.o
LIMIT 3
"""
).bindparams(
    bindparam("keys", type_=ARRAY(Text)),
    bindparam("me", type_=Uuid()),
    bindparam("now", type_=DateTime(timezone=True)),
)


def _suggestion_candidates(nickname: str, rng: secrets.SystemRandom) -> dict[str, str]:
    """비교 키 → 후보. `M + B`(꾸밈말 전부, 무작위 순서)가 먼저, 그 뒤 `M + N` 무작위 쌍.

    `nickname`은 `parse_nickname`을 통과한 값이다. 사전은 넣은 순서를 지킨다.
    """
    modifiers, nouns = suggestion_words()
    b = nickname.replace(" ", "")
    pairs = len(modifiers) * len(nouns)
    shapes = [f"{m} {b}" for m in rng.sample(modifiers, len(modifiers))] + [
        f"{modifiers[i // len(nouns)]} {nouns[i % len(nouns)]}"
        for i in rng.sample(range(pairs), min(_NOUN_PAIRS, pairs))
    ]
    out: dict[str, str] = {}
    seen = {nickname_key_of(nickname)}
    for candidate in shapes:
        if parse_nickname(candidate) != candidate:
            continue
        key = nickname_key_of(candidate)
        if key not in seen:
            seen.add(key)
            out[key] = candidate
    return out


async def nickname_suggestions(
    session: AsyncSession, user_id: uuid.UUID, nickname: str, now: datetime
) -> list[str] | Limited:
    """닉네임 제안 0-3개. `nickname`은 `parse_nickname`을 통과한 값이다. 호출자가 계정 행을
    FOR UPDATE로 잠갔다. 제한에 걸리면 `Limited`이고 아무것도 쓰지 않는다."""
    require_aware(now)
    limited = await _limited(session, NicknameSuggestionRequest, user_id, now)
    if limited is not None:
        return limited

    candidates = _suggestion_candidates(nickname, _RNG)
    free = (
        await session.scalars(
            _SUGGESTION_SQL, {"keys": list(candidates), "me": user_id, "now": now}
        )
    ).all()

    await _record(session, NicknameSuggestionRequest, user_id, now)
    return [candidates[k] for k in free[:_SUGGESTIONS]]


# ---------------------------------------------------------------- 계정 삭제


@dataclass(frozen=True)
class SeasonItem:
    id: uuid.UUID
    title: str
    created_at: datetime


@dataclass(frozen=True)
class Preview:
    answer_count: int
    seasons_to_delete: tuple[SeasonItem, ...]
    seasons_to_keep: tuple[SeasonItem, ...]


@dataclass(frozen=True)
class NoPhone:
    """번호도 카카오도 없는 계정(API로는 생기지 않는다, contracts/auth.md "계정 모양")."""


@dataclass(frozen=True)
class WrongLoginMethod:
    """이 엔드포인트와 다른 로그인 방법의 계정이다(`409 wrong_login_method`, #30). 쓴 것 없음."""


@dataclass(frozen=True)
class KakaoMismatch:
    """다시 확인한 카카오 회원번호가 이 계정의 것이 아니다(`400 kakao_mismatch`, #30). 쓴 것
    없음."""


@dataclass(frozen=True)
class Deleted:
    """삭제 1-6을 마쳤다. 커밋은 호출자가 한다."""


def _newest_first(items: Sequence[SeasonItem]) -> tuple[SeasonItem, ...]:
    """`created_at` 내림차순, 같으면 `id` 문자열 오름차순."""
    by_id = sorted(items, key=lambda s: str(s.id))
    return tuple(sorted(by_id, key=lambda s: s.created_at, reverse=True))


def _others_answer_in(season_id: SQLColumnExpression[uuid.UUID], user_id: uuid.UUID) -> Exists:
    """시즌에 남의 답(다른 계정의 답)이 있는지. 답 본문 열은 읽지 않는다."""
    return exists().where(
        Answer.question_id == Question.id,
        Question.season_id == season_id,
        Answer.user_id != user_id,
    )


async def _classify(
    session: AsyncSession, user_id: uuid.UUID
) -> tuple[list[SeasonItem], list[SeasonItem]]:
    """(지울 시즌, 남길 시즌). 이 문장을 실행한 시점의 DB 상태로 판단한다."""
    others = _others_answer_in(Season.id, user_id)
    rows = (
        await session.execute(
            select(Season.id, Season.title, Season.created_at, others.label("kept")).where(
                Season.owner_user_id == user_id
            )
        )
    ).all()
    to_delete = [SeasonItem(r.id, r.title, r.created_at) for r in rows if not r.kept]
    to_keep = [SeasonItem(r.id, r.title, r.created_at) for r in rows if r.kept]
    return to_delete, to_keep


async def preview(session: AsyncSession, user_id: uuid.UUID) -> Preview:
    count = await session.scalar(select(func.count(Answer.id)).where(Answer.user_id == user_id))
    to_delete, to_keep = await _classify(session, user_id)
    return Preview(int(count or 0), _newest_first(to_delete), _newest_first(to_keep))


async def _account_phone(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID
) -> str | WrongLoginMethod | NoPhone:
    """번호 계정의 번호(E.164). 원문은 반환값으로만 쓰고 저장·기록하지 않는다.

    로그인 방법은 `kakao_hash`만으로 판정한다(contracts/auth.md "계정 모양": 있으면 카카오 계정).
    한 문장으로 두 열을 읽는다(#30 전과 문장 수가 같다).
    """
    row = (
        await session.execute(select(User.phone_enc, User.kakao_hash).where(User.id == user_id))
    ).first()
    if row is not None and row.kakao_hash is not None:
        return WrongLoginMethod()
    if row is None or row.phone_enc is None:
        return NoPhone()
    return crypto.decrypt(row.phone_enc, user_id)


@dataclass(frozen=True)
class DeleteCodeIssued:
    """수락된 삭제용 인증번호 요청. `e164`·`code`는 문자 발송에만 쓴다."""

    e164: str
    code: str


async def request_delete_otp(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID, now: datetime
) -> DeleteCodeIssued | Limited | NoPhone | WrongLoginMethod:
    require_aware(now)
    e164 = await _account_phone(session, crypto, user_id)
    if not isinstance(e164, str):
        return e164
    issued = await request_otp(session, crypto, e164, now, OTP_PURPOSE_ACCOUNT_DELETE)
    if isinstance(issued, Issued):
        return DeleteCodeIssued(e164, issued.code)
    return issued


async def _lock_seasons(session: AsyncSession, user_id: uuid.UUID) -> list[uuid.UUID]:
    """내가 주인인 시즌들의 답 잠금을 키 오름차순으로 잡는다(같은 키는 한 번). 그 시즌 id들."""
    season_ids = list(
        (await session.scalars(select(Season.id).where(Season.owner_user_id == user_id))).all()
    )
    for key in sorted({answering.season_lock_key(sid) for sid in season_ids}):
        await answering.lock_season_key(session, key)
    return season_ids


# 시즌 행 잠금(#737 3a): 내가 주인인 시즌과 내가 보탠 질문이 있는 시즌의 행을 한 문장에서 id
# 오름차순으로 `FOR UPDATE`로 잠근다. 보태기·질문 관리·답 작성(`KEY SHARE`)과 같은 잠금이라 서로의
# 앞이나 뒤에 일어난 것처럼 끝난다. 두 집합을 합쳐 한 순서로 잡는 이유: 따로 잡으면 "보탠 시즌 → 내
# 시즌"과 "내 시즌 → 보탠 시즌"을 하는 두 삭제 요청이 서로를 기다린다. `IN (하위 질의)` 모양은
# 보탠 질문이 많은 계정에서 `seasons`·`questions` 전체 읽기가 나와 `ANY(array(...))`로 쓴다.
_LOCK_SEASON_ROWS: Final = sql_text(
    "SELECT id FROM seasons WHERE id = ANY(array("
    "SELECT unnest(:owned) UNION SELECT season_id FROM questions WHERE added_by_user_id = :u"
    ")) ORDER BY id FOR UPDATE"
).bindparams(bindparam("owned", type_=ARRAY(Uuid)), bindparam("u", type_=Uuid))

# 보탠 질문의 판정 읽기(#737 3a): 질문마다 답 있음(`EXISTS`, 개수 없음)과 그 시즌의 보이는 공개 전
# 질문 수. 성공 1(내 답 지우기) 뒤에 읽으므로 답 있음은 남의 답만 센다.
_CONTRIBUTED: Final = sql_text(
    "WITH mine AS (SELECT id, season_id, state, position FROM questions "
    "WHERE added_by_user_id = :u), "
    "vis AS (SELECT season_id, count(*) AS n FROM questions "
    "WHERE season_id = ANY(array(SELECT DISTINCT season_id FROM mine)) "
    "AND state = 'visible' AND answer_phase = 'before_reveal' GROUP BY season_id) "
    "SELECT m.id, m.season_id, m.state, m.position, "
    "EXISTS (SELECT 1 FROM answers a WHERE a.question_id = m.id) AS has_answers, "
    "COALESCE(v.n, 0) AS visible_before "
    "FROM mine m LEFT JOIN vis v ON v.season_id = m.season_id"
).bindparams(bindparam("u", type_=Uuid))

# 영향받은 시즌 전체의 `position`을 1..N으로 다시 매긴다(다른 행끼리의 상대 순서는 그대로).
# 한 문장이다. 바깥 `questions`에도 시즌 조건을 둔다(조인 쪽만 걸면 표 전체를 읽는다).
# `uq_questions_season_id_position`은 `DEFERRABLE INITIALLY IMMEDIATE`라 문장 안에서 겹쳐도 된다.
_RENUMBER_SEASONS: Final = sql_text(
    "UPDATE questions q SET position = r.rn FROM ("
    "SELECT id, row_number() OVER (PARTITION BY season_id ORDER BY position) AS rn "
    "FROM questions WHERE season_id = ANY(:sids)) r "
    "WHERE q.id = r.id AND q.season_id = ANY(:sids) AND q.position IS DISTINCT FROM r.rn"
).bindparams(bindparam("sids", type_=ARRAY(Uuid)))


def _contributed_to_delete(rows: Sequence[Any]) -> list[Any]:
    """지울 보탠 질문(contracts/accounts-delete.md "보탠 질문 (#737)" 1-3). 답이 있는 질문은 남긴다.
    답이 없는 질문은 지우되, 그러면 그 시즌의 보이는 공개 전 질문이 0개가 되면 후보 중
    `position`이 가장 큰 보이는 질문 하나를 남긴다. DB를 보지 않는다."""
    candidates = [r for r in rows if not r.has_answers]
    doomed = {r.id for r in candidates}
    for season_id in {r.season_id for r in candidates}:
        mine = [r for r in candidates if r.season_id == season_id and r.state == "visible"]
        # `visible_before`는 시즌의 보이는 공개 전 질문 수. 보탠 질문은 모두 공개 전 질문이다.
        if mine and mine[0].visible_before - len(mine) <= 0:
            doomed.discard(max(mine, key=lambda r: r.position).id)
    return [r for r in candidates if r.id in doomed]


async def _delete_contributed(session: AsyncSession, user_id: uuid.UUID) -> None:
    """3a: 삭제하는 계정의 보탠 질문을 정리한다. 시즌 행은 호출자가 잠갔고 내 답은 이미 지웠다.
    문장은 최대 셋(판정 읽기, 지우기, 다시 매기기)이고 대상 수와 상관없다."""
    rows = (await session.execute(_CONTRIBUTED, {"u": user_id})).all()
    doomed = _contributed_to_delete(rows)
    if not doomed:
        return
    await session.execute(
        delete(Question)
        .where(Question.id == any_(bindparam("ids", [r.id for r in doomed], type_=ARRAY(Uuid))))
        .execution_options(synchronize_session=False)
    )
    await session.execute(_RENUMBER_SEASONS, {"sids": sorted({r.season_id for r in doomed})})


async def account_phone_for_delete(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID
) -> str | WrongLoginMethod | NoPhone:
    """`POST /me/delete` 1a(409)를 본문 검사보다 먼저 보려고 API가 먼저 부른다."""
    return await _account_phone(session, crypto, user_id)


async def delete_account(
    session: AsyncSession,
    crypto: PhoneCrypto,
    user_id: uuid.UUID,
    e164: str,
    code: str,
    now: datetime,
) -> Deleted | Limited | Rejected:
    """`code`는 이미 ASCII 숫자 6자리로 검사된 값이다. 계정 행은 호출자가 `FOR UPDATE`로 잠갔고,
    `e164`는 같은 트랜잭션에서 `account_phone_for_delete`로 읽은 번호다."""
    require_aware(now)
    checked = await check_code(session, crypto, e164, code, now, OTP_PURPOSE_ACCOUNT_DELETE)
    if not isinstance(checked, Accepted):
        return checked
    await _erase_account(session, user_id, checked.phone_hash)
    return Deleted()


async def kakao_account_exists(session: AsyncSession, user_id: uuid.UUID) -> bool | None:
    """`POST /me/delete/kakao`의 카카오 호출 전 단계(#30): 카카오 계정이면 True, 번호 계정이면
    False.

    계정 행이 없으면(세션 조회 뒤 그사이 삭제됨) None. 잠그지 않는다(읽기만, 삭제 트랜잭션이 다시
    본다).
    """
    row = (await session.execute(select(User.kakao_hash).where(User.id == user_id))).first()
    if row is None:
        return None
    return row.kakao_hash is not None


async def delete_kakao_account(
    session: AsyncSession, crypto: PhoneCrypto, user_id: uuid.UUID, kakao_user_id: int
) -> Deleted | KakaoMismatch:
    """카카오 계정 삭제(contracts/accounts-delete.md `POST /me/delete/kakao` 삭제 트랜잭션).

    계정 행은 호출자가 `FOR UPDATE`로 잠갔다. 다시 확인한 회원번호의 해시가 이 계정의 `kakao_hash`와
    다르면 아무것도 쓰지 않는다. 같으면 `POST /me/delete`와 같은 잠금 순서(계정 행 → 시즌 RETA →
    데이터 행)로 지운다. 번호가 없으므로 번호 잠금(RETR)과 인증 기록 지우기는 없다.
    """
    stored = await session.scalar(select(User.kakao_hash).where(User.id == user_id))
    given = crypto.kakao_hash(kakao_user_id)
    # 저장 값이 없으면(번호 계정) 비교하지 않고 다르다고 본다(db-reviewer 3a ③).
    if stored is None or not hmac.compare_digest(stored.encode("ascii"), given.encode("ascii")):
        return KakaoMismatch()
    await _erase_account(session, user_id, None)
    return Deleted()


async def _erase_account(session: AsyncSession, user_id: uuid.UUID, phone_hash: str | None) -> None:
    """삭제 1-6(contracts/accounts-delete.md `POST /me/delete` 성공). 계정 행은 호출자가 잠갔다.

    `phone_hash`가 None(카카오 계정)이면 5(`otps`, `auth_phone_states`)는 지울 행이 없어 문장을
    보내지 않는다.
    """
    # 계정 행을 잠갔으니 새 시즌은 생기지 않는다. 남이 답을 쓰는 것과는 시즌 잠금으로 줄 선다.
    owned = await _lock_seasons(session, user_id)
    await session.execute(_LOCK_SEASON_ROWS, {"owned": owned, "u": user_id})
    to_delete, to_keep = await _classify(session, user_id)

    # 1. 내 답
    await session.execute(
        delete(Answer).where(Answer.user_id == user_id).execution_options(synchronize_session=False)
    )
    # 2. 지울 시즌(질문은 FK ON DELETE CASCADE). 답 FK는 RESTRICT(#176)다: 1에서 내 답을 지웠고
    #    지울 시즌에는 남의 답이 없으며(위 시즌 잠금으로 새 답도 없다) 답 행이 남아 있지 않다.
    #    어긋나면 남의 답을 지우지 않고 FK 위반으로 503이다. 지운 시즌(`deleted_at`)도 같은
    #    판정이다.
    if to_delete:
        await session.execute(
            delete(Season)
            .where(Season.id.in_([s.id for s in to_delete]))
            .execution_options(synchronize_session=False)
        )
    # 3. 남길 시즌은 주인만 비운다
    if to_keep:
        await session.execute(
            update(Season)
            .where(Season.id.in_([s.id for s in to_keep]))
            .values(owner_user_id=None)
            .execution_options(synchronize_session=False)
        )
    # 3a. 보탠 질문(#737). 계정 행을 지울 때 FK `SET NULL`이 남은 보탠 질문의 `added_by_user_id`를
    #     비운다.
    await _delete_contributed(session, user_id)
    # 4. 세션(다른 기기 포함)
    await session.execute(
        delete(AuthSession)
        .where(AuthSession.user_id == user_id)
        .execution_options(synchronize_session=False)
    )
    # 5. 이 번호의 인증번호와 번호 상태
    if phone_hash is not None:
        await session.execute(
            delete(Otp)
            .where(Otp.phone_hash == phone_hash)
            .execution_options(synchronize_session=False)
        )
        await session.execute(
            delete(AuthPhoneState)
            .where(AuthPhoneState.phone_hash == phone_hash)
            .execution_options(synchronize_session=False)
        )
    # 6. 계정 행
    await session.execute(
        delete(User).where(User.id == user_id).execution_options(synchronize_session=False)
    )
