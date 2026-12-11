"""초대 시즌의 시즌 주인 닉네임 `owner_nickname`(#99, 12-06 10차 대표 결정).

계약:
- `docs/architecture/contracts/seasons.md` "초대 화면 시즌 (`InviteSeason`)": 키는 정확히
  `invite_code`, `title`, `theme`, `object_type`, `reveal_at`, `questions`, `people_count`,
  `owner_nickname`. 주인의 계정 id·번호·가린 번호·`nickname_key`·사람 아이콘, 열람 범위, 답 본문,
  주인이 아닌 계정의 닉네임은 없다.
- `owner_nickname: str | null`: 응답 시점의 주인 `User.nickname` 그대로(저장된 정리 값). 주인이
  없거나(`owner_user_id` NULL) 주인의 `nickname`이 NULL이면 null. 주인이 닉네임을 바꾸면 그 뒤
  요청부터 새 값. 로그인 전·함께하지 않은 사람에게도 준다(N1의 유일한 예외).
- `docs/architecture/contracts/answers.md` "`GET /invites/{code}/summary`": `season`은 seasons
  계약과 같은 값(그래서 `season.owner_nickname`도 같다). 볼 수 있는 계정이 아니면 응답에 다른
  계정의 닉네임이 나오지 않는다(`season.owner_nickname`만 예외).
- `docs/architecture/contracts/accounts-delete.md`: 주인 계정을 지우면 남의 답이 있는 시즌은
  주인 없는 시즌이 된다.

주인 닉네임이 NULL인 계정은 계약의 방법(로그인만 하고 `POST /me/profile`을 하지 않음)으로 만든다.
SELECT 결과 행 판정은 `test_nickname_select_leaks.py`가 본다.
"""

from __future__ import annotations

import itertools
import json
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, assume, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import FakeClock, assert_invite_season
from tests.acceptance.support_answers import (
    ONE_US,
    AnswerApi,
    Person,
    nickname_key_of,
    nickname_result,
)
from tests.acceptance.support_delete import DeleteApi, season_row
from tests.acceptance.support_icons import fresh_icon, icon_key_of

EXPECTED_KEYS = {
    "invite_code",
    "title",
    "theme",
    "object_type",
    "reveal_at",
    "questions",
    "people_count",
    "owner_nickname",
    "closed",  # #280
}

_serial = itertools.count()


def unique(prefix: str) -> str:
    """대문자가 섞여 `nickname_key`와 글자가 다른 고유 닉네임(20자 이하)."""
    nick = f"{prefix}Q{secrets.token_hex(4).upper()}{next(_serial)}"
    assert len(nick) <= 20 and nickname_key_of(nick) != nick
    return nick


def invite_season(api: AnswerApi, code: str, token: str | None = None) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}"} if token else None
    r = api.invite(code, headers=headers)
    assert r.status_code == 200, r.text
    assert set(r.json()) == {"season"}, r.text
    return assert_invite_season(r.json()["season"])


def owner_nickname_of(api: AnswerApi, code: str, token: str | None = None) -> Any:
    return invite_season(api, code, token)["owner_nickname"]


def summary_owner_nickname(api: AnswerApi, viewer: Person, code: str) -> Any:
    return api.summary_ok(viewer, code)["season"]["owner_nickname"]


def text_outside_owner_nickname(r: httpx.Response) -> str:
    """응답 JSON에서 `season.owner_nickname` 값만 뺀 텍스트."""
    body = r.json()
    body = {**body, "season": {**body["season"], "owner_nickname": None}}
    return json.dumps(body, ensure_ascii=False)


@dataclass
class OwnerWorld:
    owner: Person  # 닉네임 있는 주인, 이 시즌에 답 없음
    p1: Person  # 참여자(주인보다 먼저 계정을 만들고 먼저 답을 걸었다)
    stranger: Person  # 닉네임 있음, 이 시즌에 답 없음
    bare: Person  # 로그인만 한 계정(닉네임 NULL)
    code: str
    reveal: datetime

    def token(self, who: str) -> str | None:
        return {
            "anonymous": None,
            "owner": self.owner.token,
            "participant": self.p1.token,
            "stranger": self.stranger.token,
            "no_nickname": self.bare.token,
            "garbage": "not-a-real-token",
        }[who]

    def person(self, who: str) -> Person:
        return {
            "owner": self.owner,
            "participant": self.p1,
            "stranger": self.stranger,
            "no_nickname": self.bare,
        }[who]


def build_owner_world(api: AnswerApi) -> OwnerWorld:
    reveal = api.clock() + timedelta(days=2)
    p1 = api.person(unique("하나"))  # 주인보다 먼저 만든 계정
    owner = api.person(unique("주인"))
    stranger = api.person(unique("남"))
    bare = api.person()
    season = api.new_season(owner, ["앞 하나"], reveal_at=reveal)
    code = season["invite_code"]
    api.clock.advance(timedelta(seconds=1))
    api.answer(p1, code, season["questions"][0]["id"], f"본문-{secrets.token_hex(6)}")
    return OwnerWorld(owner, p1, stranger, bare, code, reveal)


@pytest.fixture
def ow(aapi: AnswerApi) -> OwnerWorld:
    return build_owner_world(aapi)


TIMES: list[Any] = [
    pytest.param(lambda w: w.reveal - timedelta(days=1), id="before"),
    pytest.param(lambda w: w.reveal - ONE_US, id="1us-before"),
    pytest.param(lambda w: w.reveal, id="at-reveal"),
    pytest.param(lambda w: w.reveal + timedelta(days=10), id="after"),
]
REQUESTERS = ["anonymous", "owner", "participant", "stranger", "no_nickname", "garbage"]
SUMMARY_VIEWERS = ["owner", "participant", "stranger", "no_nickname"]


# ---------------------------------------------------------------- 키


def test_invite_season_keys_are_exactly_the_contract_list_including_owner_nickname(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    r = aapi.invite(ow.code)
    assert r.status_code == 200, r.text
    assert set(r.json()["season"]) == EXPECTED_KEYS


def test_summary_season_keys_are_exactly_the_contract_list_including_owner_nickname(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    for who in SUMMARY_VIEWERS:
        r = aapi.summary(ow.person(who).token, ow.code)
        assert r.status_code == 200, r.text
        assert set(r.json()["season"]) == EXPECTED_KEYS, who


def test_owner_nickname_key_is_present_with_null_rather_than_missing_when_there_is_no_nickname(
    aapi: AnswerApi,
) -> None:
    bare_owner = aapi.person()
    code = aapi.new_season(bare_owner, ["하나"])["invite_code"]
    season = aapi.invite(code).json()["season"]
    assert "owner_nickname" in season
    assert season["owner_nickname"] is None


# ---------------------------------------------------------------- 값: 누구에게나 같은 주인 닉네임


@pytest.mark.parametrize("when", TIMES)
@pytest.mark.parametrize("who", REQUESTERS)
def test_owner_nickname_is_the_owners_nickname_for_every_requester_before_and_after_reveal(
    aapi: AnswerApi, ow: OwnerWorld, clock: FakeClock, who: str, when: Callable[[Any], datetime]
) -> None:
    clock.set(when(ow))  # 가장 늦은 시각도 세션 30일 안이다
    assert owner_nickname_of(aapi, ow.code, ow.token(who)) == ow.owner.nickname


@pytest.mark.parametrize("when", TIMES)
@pytest.mark.parametrize("who", SUMMARY_VIEWERS)
def test_summary_season_owner_nickname_equals_the_invite_value_for_every_viewer(
    aapi: AnswerApi, ow: OwnerWorld, clock: FakeClock, who: str, when: Callable[[Any], datetime]
) -> None:
    clock.set(when(ow))
    resp = aapi.summary_ok(ow.person(who), ow.code)
    assert resp["season"]["owner_nickname"] == ow.owner.nickname
    assert resp["season"] == invite_season(aapi, ow.code)


def test_owner_nickname_is_the_same_before_and_after_reveal(
    aapi: AnswerApi, ow: OwnerWorld, clock: FakeClock
) -> None:
    clock.set(ow.reveal - ONE_US)
    before = owner_nickname_of(aapi, ow.code)
    clock.set(ow.reveal)
    assert owner_nickname_of(aapi, ow.code) == before == ow.owner.nickname


def test_owner_nickname_is_the_owners_not_the_first_participants(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    got = owner_nickname_of(aapi, ow.code)
    assert got == ow.owner.nickname
    assert got != ow.p1.nickname


def test_owner_nickname_is_the_nickname_not_the_nickname_key(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    assert ow.owner.nickname is not None
    key = nickname_key_of(ow.owner.nickname)
    assert key != ow.owner.nickname  # 대문자가 있어 키와 글자가 다르다
    r = aapi.invite(ow.code)
    assert r.json()["season"]["owner_nickname"] == ow.owner.nickname
    assert key not in r.text


def test_the_invite_response_has_no_owner_icon_or_other_accounts_nicknames(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    r = aapi.invite(ow.code)
    assert r.status_code == 200
    rest = text_outside_owner_nickname(r)
    for p in (ow.owner, ow.p1, ow.stranger):
        assert p.nickname is not None and p.nickname not in rest
    for p in (ow.p1, ow.stranger):
        assert p.nickname is not None and p.nickname not in r.text
    assert ow.owner.icon is not None
    assert icon_key_of(ow.owner.icon) not in r.text
    assert ow.owner.user_id not in r.text
    assert "icon" not in r.text


def test_a_stranger_summary_shows_the_owner_nickname_only_in_season(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    r = aapi.summary(ow.stranger.token, ow.code)
    assert r.status_code == 200, r.text
    assert r.json()["summary"] is None
    assert r.json()["season"]["owner_nickname"] == ow.owner.nickname
    rest = text_outside_owner_nickname(r)
    assert ow.owner.nickname is not None and ow.owner.nickname not in rest
    assert ow.p1.nickname is not None and ow.p1.nickname not in r.text


def test_each_season_has_its_own_owners_nickname(aapi: AnswerApi) -> None:
    a_owner = aapi.person(unique("가"))
    b_owner = aapi.person(unique("나"))
    a = aapi.new_season(a_owner, ["하나"])["invite_code"]
    b = aapi.new_season(b_owner, ["하나"])["invite_code"]
    a2 = aapi.new_season(a_owner, ["둘"])["invite_code"]
    assert owner_nickname_of(aapi, a) == a_owner.nickname
    assert owner_nickname_of(aapi, b) == b_owner.nickname
    assert owner_nickname_of(aapi, a2) == a_owner.nickname


def test_an_owner_who_also_answered_is_still_reported_as_the_owner_nickname(
    aapi: AnswerApi,
) -> None:
    p1 = aapi.person(unique("먼저"))
    owner = aapi.person(unique("주인"))
    season = aapi.new_season(owner, ["하나"])
    code, qid = season["invite_code"], season["questions"][0]["id"]
    aapi.answer(p1, code, qid, "참여자 답")
    aapi.answer(owner, code, qid, "주인 답")
    assert owner_nickname_of(aapi, code) == owner.nickname
    assert summary_owner_nickname(aapi, p1, code) == owner.nickname


# ---------------------------------------------------------------- 저장된 정리 값 그대로


@pytest.mark.parametrize(
    ("raw", "stored"),
    [
        pytest.param("  지니\uff21  ", "지니A", id="surrounding-spaces-fullwidth"),
        pytest.param("지\u3000\u3000니B", "지 니B", id="ideographic-spaces-collapse"),
        pytest.param("\uff27\uff49\uff4e\uff49\uff23", "GiniC", id="fullwidth-latin"),
        pytest.param("지\u00a0니D", "지 니D", id="nbsp"),
        pytest.param("❤\ufe0f하트E", "❤\ufe0f하트E", id="emoji-vs16-kept"),
        pytest.param("가" * 19 + "F", "가" * 19 + "F", id="max-20-chars"),
        pytest.param("G", "G", id="one-char"),
    ],
)
def test_owner_nickname_is_the_stored_cleaned_nickname(
    aapi: AnswerApi, raw: str, stored: str
) -> None:
    assert nickname_result(raw) == stored  # 기대값 자체 확인(계약 정리 규칙)
    # 테스트마다 DB를 비우므로(conftest) 고정 값이어도 키가 겹치지 않는다.
    owner = aapi.person(raw)
    assert owner.nickname == stored
    code = aapi.new_season(owner, ["하나"])["invite_code"]
    assert owner_nickname_of(aapi, code) == stored
    stranger = aapi.person(unique("남"))
    assert summary_owner_nickname(aapi, stranger, code) == stored
    assert summary_owner_nickname(aapi, owner, code) == stored


# ---------------------------------------------------------------- 닉네임을 바꾸면 다음 요청부터


def test_after_the_owner_changes_nickname_the_next_request_has_the_new_value(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    old = ow.owner.nickname
    assert owner_nickname_of(aapi, ow.code) == old
    new = unique("새이름")
    r = aapi.put_nickname(ow.owner.token, {"nickname": f"  {new}  "})
    assert r.status_code == 200, r.text
    assert owner_nickname_of(aapi, ow.code) == new
    assert summary_owner_nickname(aapi, ow.stranger, ow.code) == new
    assert summary_owner_nickname(aapi, ow.p1, ow.code) == new
    r = aapi.invite(ow.code)
    assert old is not None and old not in r.text


def test_a_case_only_nickname_change_shows_the_new_spelling(aapi: AnswerApi) -> None:
    # 계약: 자기 지금 값과 키가 같으면(`gini` → `Gini`) 겹침이 아니다. 키가 아니라 저장 값을 준다.
    lower = f"gini{secrets.token_hex(4)}"
    owner = aapi.person(lower)
    code = aapi.new_season(owner, ["하나"])["invite_code"]
    assert owner_nickname_of(aapi, code) == lower
    upper = lower.upper()
    r = aapi.put_nickname(owner.token, {"nickname": upper})
    assert r.status_code == 200, r.text
    assert owner_nickname_of(aapi, code) == upper


def test_a_participants_nickname_change_does_not_change_owner_nickname(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    r = aapi.put_nickname(ow.p1.token, {"nickname": unique("바뀐참여")})
    assert r.status_code == 200, r.text
    assert owner_nickname_of(aapi, ow.code) == ow.owner.nickname


@pytest.mark.parametrize(
    "bad", [pytest.param("", id="empty"), pytest.param("가" * 21, id="21-chars")]
)
def test_a_rejected_nickname_change_leaves_owner_nickname_unchanged(
    aapi: AnswerApi, ow: OwnerWorld, bad: str
) -> None:
    r = aapi.put_nickname(ow.owner.token, {"nickname": bad})
    assert r.status_code == 400, r.text
    assert owner_nickname_of(aapi, ow.code) == ow.owner.nickname


def test_a_taken_nickname_change_leaves_owner_nickname_unchanged(
    aapi: AnswerApi, ow: OwnerWorld
) -> None:
    r = aapi.put_nickname(ow.owner.token, {"nickname": ow.p1.nickname})
    assert r.status_code == 409, r.text
    assert owner_nickname_of(aapi, ow.code) == ow.owner.nickname


def test_every_change_in_a_row_is_reflected_on_the_very_next_request(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    # #76 2b(answers 계약 `PUT /me/nickname` 3~5): 센 바꾸기 뒤 30일 안의 센 바꾸기는 `409`.
    # 그래서 연달아 바꾸기는 30일 제한과 상관없는 경로(저장 모양만 바꾸기, 되돌리기)와
    # 30일 뒤의 센 바꾸기를 섞는다. 바뀔 때마다 바로 다음 요청이 바뀐 값을 보여야 한다.
    first = unique("처음")
    owner = aapi.person(first)
    code = aapi.new_season(owner, ["하나"])["invite_code"]
    assert owner_nickname_of(aapi, code) == first

    def change_to(value: str) -> None:
        r = aapi.put_nickname(owner.token, {"nickname": value})
        assert r.status_code == 200, r.text
        assert r.json()["nickname"] == value
        assert owner_nickname_of(aapi, code) == value

    counted_at = clock()
    second = unique("바꿈")
    change_to(second)  # 센 바꾸기(처음 이름은 주인이 잡아 둔다)
    change_to(second.lower())  # 저장 모양만 바꾸기(키가 같다)
    change_to(first)  # 되돌리기(자신이 잡아 둔 이름)
    # 세션도 30일에 끝나므로 30일 뒤 시계에서 다시 로그인한다.
    clock.set(counted_at + timedelta(days=30))
    aapi.relogin(owner)
    change_to(unique("또바꿈"))  # 첫 센 바꾸기 + 정확히 30일: 다시 센 바꾸기가 된다


# ---------------------------------------------------------------- null


@pytest.mark.parametrize("who", ["anonymous", "owner", "stranger"])
def test_owner_nickname_is_null_when_the_owner_has_no_nickname(aapi: AnswerApi, who: str) -> None:
    owner = aapi.person()  # 로그인만: nickname NULL
    assert owner.nickname is None
    participant = aapi.person(unique("참여"))
    stranger = aapi.person(unique("남"))
    season = aapi.new_season(owner, ["하나"])
    code = season["invite_code"]
    # 닉네임 있는 참여자가 있어도 그 닉네임이 대신 나오지 않는다.
    aapi.answer(participant, code, season["questions"][0]["id"], "참여자 답")
    token = {"anonymous": None, "owner": owner.token, "stranger": stranger.token}[who]
    assert owner_nickname_of(aapi, code, token) is None
    viewer = {"anonymous": participant, "owner": owner, "stranger": stranger}[who]
    assert summary_owner_nickname(aapi, viewer, code) is None


def test_owner_nickname_turns_from_null_to_the_new_nickname_after_the_owner_creates_a_profile(
    aapi: AnswerApi,
) -> None:
    owner = aapi.person()
    code = aapi.new_season(owner, ["하나"])["invite_code"]
    assert owner_nickname_of(aapi, code) is None
    nick = unique("이제")
    r = aapi.post_profile(owner.token, {"nickname": nick, "icon": fresh_icon()})
    assert r.status_code == 201, r.text
    assert owner_nickname_of(aapi, code) == nick
    assert invite_season(aapi, code)["people_count"] == 1


@pytest.fixture
async def ownerless(dapi: DeleteApi, auth_db: Any) -> tuple[DeleteApi, str, Person, Person]:
    owner = dapi.person(unique("옛주인"))
    p1 = dapi.person(unique("남은"))
    season = dapi.new_season(owner, ["하나"])
    code = season["invite_code"]
    dapi.answer(p1, code, season["questions"][0]["id"], "남는 답")
    assert owner_nickname_of(dapi, code) == owner.nickname  # 대조군: 지우기 전에는 있다
    dapi.delete_me(owner)
    row = await season_row(auth_db, season["id"])
    assert row is not None and row["owner_user_id"] is None, "주인 없는 시즌"
    return dapi, code, owner, p1


@pytest.mark.parametrize("who", ["anonymous", "participant", "stranger"])
def test_owner_nickname_is_null_for_an_ownerless_season(
    ownerless: tuple[DeleteApi, str, Person, Person], who: str
) -> None:
    dapi, code, former_owner, p1 = ownerless
    stranger = dapi.person(unique("구경"))
    token = {"anonymous": None, "participant": p1.token, "stranger": stranger.token}[who]
    r = dapi.invite(code, headers={"Authorization": f"Bearer {token}"} if token else None)
    assert r.status_code == 200, r.text
    assert assert_invite_season(r.json()["season"])["owner_nickname"] is None
    assert former_owner.nickname is not None and former_owner.nickname not in r.text
    viewer = p1 if who == "participant" else stranger
    s = dapi.summary(viewer.token, code)
    assert s.status_code == 200, s.text
    assert s.json()["season"]["owner_nickname"] is None
    assert former_owner.nickname not in s.text


def test_a_new_account_taking_the_former_owners_nickname_does_not_become_owner_nickname(
    ownerless: tuple[DeleteApi, str, Person, Person],
) -> None:
    dapi, code, former_owner, _ = ownerless
    assert former_owner.nickname is not None
    newcomer = dapi.person(former_owner.nickname)  # 지운 계정의 닉네임은 다시 쓸 수 있다
    assert newcomer.nickname == former_owner.nickname
    assert owner_nickname_of(dapi, code) is None


# ---------------------------------------------------------------- 성질 (hypothesis)

# 정리 규칙이 건드리는 글자를 섞는다: 한글, ASCII 대소문자, 전각, 여러 공백, 이모지와 VS16·ZWJ.
NICK_ALPHABET = [
    *"지니가Ab Z",
    "\uff21",
    "\uff42",
    "\u3000",
    "\u00a0",
    "❤",
    "\ufe0f",
    "\u200d",
    "\uff17",
]


def test_owner_nickname_is_always_the_stored_value_for_any_valid_nickname(
    aapi: AnswerApi,
) -> None:
    stranger = aapi.person(unique("남"))

    @given(core=st.text(alphabet=NICK_ALPHABET, min_size=0, max_size=12))
    @settings(
        max_examples=40,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(core: str) -> None:
        raw = f"{core}Q{secrets.token_hex(2)}{next(_serial)}"
        stored = nickname_result(raw)
        assume(stored is not None)
        owner = aapi.person(raw)
        assert owner.nickname == stored
        code = aapi.new_season(owner, ["하나"])["invite_code"]
        assert owner_nickname_of(aapi, code) == stored
        assert owner_nickname_of(aapi, code, owner.token) == stored
        assert summary_owner_nickname(aapi, stranger, code) == stored

    check()
