"""계약: `docs/architecture/contracts/answers.md` "`POST /invites/{code}/answers`", "경계와 오류".

검사 순서(앞 단계에서 걸리면 뒤는 보지 않는다):
1 인증 401 → 2 초대 코드 404 → 3 본문 JSON 객체 400 invalid_body → 4 닉네임 없음 409
nickname_required → 5 question_id 400 invalid_question → 6 body 400 invalid_answer_body →
7 답 받는 기간 409 question_not_open(공개 뒤 질문인데 공개 전)
→ 8 공개 뒤 질문인데 볼 수 있는 계정이 아님 403 not_participant
→ 9 이미 답함 409 already_answered → 10 시즌 답 1000개 409 season_full.
공개 전 질문은 공개 후에도 받는다(#76 3덩어리, `question_closed` 없음).
공개 후 쓰기·나만 보는 답과의 관계는 `test_answers_after_reveal_write.py`.

공개 전 = `clock() < reveal_at`, 공개 = `clock() >= reveal_at`. 시각은 모두 주입한 `clock`.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import partial
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import func, select, text

# isort: split
from app.db.models import Answer, User
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    INVITE_ALPHABET,
    Factory,
    FakeClock,
    e164,
    instant,
    phone_leak_forms,
    run_concurrently,
)
from tests.acceptance.support_answers import (
    AFTER,
    BEFORE,
    ONE_US,
    AnswerApi,
    AnswerAppFactory,
    Person,
    assert_answer_item,
    assert_error,
    assert_unauthorized,
    comparable,
    json_bytes,
    run_sql,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_visible import LAST_VISIBLE, force_private
from tests.acceptance.support_zones import past_ok, put_past

ANSWERS = Answer.__table__.name
COMBINING_ACUTE = "́"


@dataclass
class World:
    owner: Person
    season: dict[str, Any]
    code: str
    reveal: datetime
    q_before: str
    q_before_2: str
    q_after: str


def make_world(api: AnswerApi, *, reveal_in: timedelta = timedelta(days=2)) -> World:
    owner = api.person(f"주인{secrets.token_hex(3)}")
    reveal = api.clock() + reveal_in
    season = api.new_season(
        owner,
        [
            "공개 전 질문 하나",
            {"text": "공개 전 질문 둘"},
            {"text": "공개 뒤 질문", "answer_phase": AFTER},
        ],
        reveal_at=reveal,
    )
    qs = season["questions"]
    assert [q["answer_phase"] for q in qs] == [BEFORE, BEFORE, AFTER]
    return World(
        owner=owner,
        season=season,
        code=season["invite_code"],
        reveal=reveal,
        q_before=qs[0]["id"],
        q_before_2=qs[1]["id"],
        q_after=qs[2]["id"],
    )


@pytest.fixture
def w(aapi: AnswerApi) -> World:
    return make_world(aapi)


def body_of(question_id: str, body: str = "올해 고마웠던 건 너") -> dict[str, Any]:
    return {"question_id": question_id, "body": body}


async def answer_rows(engine: Any) -> list[dict[str, Any]]:
    async with engine.connect() as conn:
        sql = f"SELECT * FROM {ANSWERS} ORDER BY created_at, id"  # noqa: S608
        rows = (await conn.execute(text(sql))).mappings()
        return [dict(r) for r in rows]


async def answer_count(engine: Any) -> int:
    async with engine.connect() as conn:
        return int((await conn.execute(select(func.count()).select_from(Answer))).scalar_one())


def created(r: httpx.Response) -> dict[str, Any]:
    assert r.status_code == 201, r.text
    payload = r.json()
    assert set(payload) == {"answer"}, payload
    return assert_answer_item(payload["answer"])


# ---------------------------------------------------------------- 성공


async def test_a_logged_in_account_with_a_nickname_answers_a_question(
    aapi: AnswerApi, auth_db: Any, w: World
) -> None:
    me = aapi.person("답하는사람")
    item = created(aapi.post_answer(me.token, w.code, body_of(w.q_before, "고마운 순간")))
    assert item["question_id"] == w.q_before
    assert item["body"] == "고마운 순간"
    assert item["is_mine"] is True
    assert item["author_nickname"] == "답하는사람"
    assert instant(item["created_at"]) == aapi.clock()

    rows = await answer_rows(auth_db)
    assert len(rows) == 1
    row = rows[0]
    assert str(row["id"]) == item["id"]
    assert str(row["question_id"]) == w.q_before
    assert row["user_id"] == uuid.UUID(me.user_id)
    assert row["author_nickname"] == "답하는사람"
    assert row["body"] == "고마운 순간"
    assert row["created_at"] == aapi.clock()


def test_people_count_grows_with_a_new_person_but_not_with_their_second_answer(
    aapi: AnswerApi, w: World
) -> None:
    # 함께한 사람: 닉네임 있는 주인(답 없음) 1 → 답을 건 나까지 2.
    # 내 두 번째 답은 사람 수를 바꾸지 않는다.
    me = aapi.person("셈")
    assert aapi.invite(w.code).json()["season"]["people_count"] == 1
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    assert aapi.invite(w.code).json()["season"]["people_count"] == 2
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before_2)))
    assert aapi.invite(w.code).json()["season"]["people_count"] == 2


def test_created_at_is_the_injected_clock_to_the_microsecond(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    me = aapi.person("시계")
    clock.advance(timedelta(hours=3, microseconds=123457))
    item = created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    assert instant(item["created_at"]) == clock.now


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(lambda c: c, id="display"),
        pytest.param(lambda c: c.replace("-", ""), id="normal"),
        pytest.param(lambda c: c.lower(), id="lowercase"),
        pytest.param(lambda c: c[:4] + "%20" + c[5:], id="space"),
    ],
)
def test_any_spelling_of_the_invite_code_works(aapi: AnswerApi, w: World, spell: Any) -> None:
    me = aapi.person("철자")
    created(aapi.post_answer(me.token, spell(w.code), body_of(w.q_before)))


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(str.upper, id="uppercase"),
        pytest.param(lambda s: s.replace("-", ""), id="no-hyphens"),
        pytest.param(lambda s: "{" + s + "}", id="braces"),
        pytest.param(lambda s: "urn:uuid:" + s, id="urn"),
    ],
)
def test_question_id_in_any_form_python_uuid_accepts_is_that_question(
    aapi: AnswerApi, w: World, spell: Any
) -> None:
    me = aapi.person("형식")
    item = created(aapi.post_answer(me.token, w.code, body_of(spell(w.q_before))))
    assert item["question_id"] == w.q_before


async def test_ignored_keys_do_not_affect_the_stored_answer(
    aapi: AnswerApi, auth_db: Any, w: World
) -> None:
    me = aapi.person("진짜이름")
    other = aapi.person("남이름")
    r = aapi.post_answer(
        me.token,
        w.code,
        {
            **body_of(w.q_before, "본문"),
            "user_id": other.user_id,
            "author_nickname": "가짜이름",
            "guest_token": "guest-forged",
            "created_at": "2020-01-01T00:00:00Z",
            "id": str(uuid.uuid4()),
            "is_mine": False,
        },
    )
    item = created(r)
    assert item["author_nickname"] == "진짜이름"
    assert item["is_mine"] is True
    assert instant(item["created_at"]) == aapi.clock()
    rows = await answer_rows(auth_db)
    assert len(rows) == 1
    assert rows[0]["user_id"] == uuid.UUID(me.user_id)
    assert rows[0]["author_nickname"] == "진짜이름"
    assert rows[0]["created_at"] == aapi.clock()
    assert str(rows[0]["id"]) == item["id"]


def test_one_account_can_answer_each_question_once(aapi: AnswerApi, w: World) -> None:
    me = aapi.person("여럿")
    a = created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    b = created(aapi.post_answer(me.token, w.code, body_of(w.q_before_2)))
    assert a["id"] != b["id"]


def test_different_accounts_can_answer_the_same_question(aapi: AnswerApi, w: World) -> None:
    for i in range(3):
        created(aapi.post_answer(aapi.person(f"사람{i}").token, w.code, body_of(w.q_before)))


# ---------------------------------------------------------------- 본문 규칙


@pytest.mark.parametrize(
    "body",
    [
        pytest.param("가", id="1-char"),
        pytest.param("가" * 2000, id="2000-chars"),
        pytest.param("  " + "가" * 2000 + "\n\t", id="2000-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 1000, id="2000-code-points-not-nfc-normalized"),
        pytest.param("줄\n바꿈\n  안쪽 공백  유지", id="inner-whitespace-kept"),
    ],
)
async def test_a_body_of_1_to_2000_characters_after_strip_is_stored_stripped(
    aapi: AnswerApi, auth_db: Any, w: World, body: str
) -> None:
    me = aapi.person("본문")
    item = created(aapi.post_answer(me.token, w.code, body_of(w.q_before, body)))
    assert item["body"] == body.strip()
    rows = await answer_rows(auth_db)
    assert rows[0]["body"] == body.strip()


MISSING = object()


@pytest.mark.parametrize(
    "body",
    [
        pytest.param(MISSING, id="missing"),
        pytest.param(None, id="null"),
        pytest.param(1, id="number"),
        pytest.param(True, id="bool"),
        pytest.param(["답"], id="array"),
        pytest.param({"text": "답"}, id="object"),
        pytest.param("", id="empty"),
        pytest.param("   \n\t　", id="whitespace-only"),
        pytest.param("가" * 2001, id="2001-chars"),
        pytest.param(" " + "가" * 2001 + " ", id="2001-after-strip"),
        pytest.param(("e" + COMBINING_ACUTE) * 1000 + "e", id="2001-code-points"),
        pytest.param("답\x00답", id="nul"),
        pytest.param("\x00", id="nul-only"),
    ],
)
async def test_an_invalid_body_is_400_invalid_answer_body_and_stores_nothing(
    aapi: AnswerApi, auth_db: Any, w: World, body: object
) -> None:
    me = aapi.person("틀린본문")
    payload: dict[str, Any] = {"question_id": w.q_before}
    if body is not MISSING:
        payload["body"] = body
    assert_error(aapi.post_answer(me.token, w.code, payload), 400, "invalid_answer_body")
    assert await answer_count(auth_db) == 0


@pytest.mark.parametrize("escape", ["\ud800", "답\udfff", "\udc00\ud800"])
async def test_a_body_with_an_unpaired_surrogate_is_400_invalid_answer_body(
    aapi: AnswerApi, auth_db: Any, w: World, escape: str
) -> None:
    me = aapi.person("서로게이트")
    r = aapi.post_answer_raw(me.token, w.code, json_bytes(body_of(w.q_before, escape)))
    assert_error(r, 400, "invalid_answer_body")
    assert await answer_count(auth_db) == 0


# ---------------------------------------------------------------- 1 인증


NOT_LOGGED_IN = [
    pytest.param(None, id="no-header"),
    pytest.param("Basic eDp5", id="basic"),
    pytest.param("Bearer", id="bearer-without-token"),
    pytest.param("Bearer not-a-real-token-at-all-0123456789", id="unknown-token"),
]


@pytest.mark.parametrize("authorization", NOT_LOGGED_IN)
async def test_answering_without_a_valid_login_is_401_before_everything_else(
    aapi: AnswerApi, auth_db: Any, w: World, authorization: str | None
) -> None:
    calls = [
        aapi.post_answer(None, w.code, body_of(w.q_before), authorization=authorization),
        aapi.post_answer(None, "ZZZZ-ZZZU", body_of(w.q_before), authorization=authorization),
        aapi.post_answer(None, "nope", body_of(w.q_before), authorization=authorization),
        aapi.post_answer_raw(None, w.code, b"{", authorization=authorization),
        aapi.post_answer(None, w.code, body_of("x", ""), authorization=authorization),
    ]
    for r in calls:
        assert_unauthorized(r)
    assert await answer_count(auth_db) == 0


async def test_a_logged_out_or_expired_session_cannot_answer(
    aapi: AnswerApi, auth_db: Any, w: World, clock: FakeClock
) -> None:
    a = aapi.person("로그아웃")
    assert aapi.logout(a.token).status_code == 204
    assert_unauthorized(aapi.post_answer(a.token, w.code, body_of(w.q_before)))
    b = aapi.person("만료")
    clock.advance(timedelta(days=30))
    assert_unauthorized(aapi.post_answer(b.token, w.code, body_of(w.q_after)))
    assert await answer_count(auth_db) == 0


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_answering_is_401_without_bearer_and_503_with_a_token(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory, auth_db: Any, w: World
) -> None:
    me = aapi.person("나이브")
    naive = answer_app_factory(app_clock=NaiveClock())
    assert_unauthorized(naive.post_answer(None, w.code, body_of(w.q_before)))
    assert_unauthorized(
        naive.post_answer(None, w.code, body_of(w.q_before), authorization="Basic eDp5")
    )
    for r in (
        naive.post_answer(me.token, w.code, body_of(w.q_before)),
        naive.post_answer_raw(me.token, w.code, b"{"),
        naive.post_answer(me.token, w.code, body_of(w.q_before, "")),
        naive.post_answer("unknownTokenUnknownToken0123", w.code, body_of(w.q_before)),
    ):
        assert_error(r, 503, "unavailable")
    assert await answer_count(auth_db) == 0


# ---------------------------------------------------------------- 2 초대 코드


async def test_a_missing_malformed_or_others_private_code_is_the_same_404(
    aapi: AnswerApi, auth_db: Any, make: Factory, w: World
) -> None:
    me = aapi.person("코드")
    owner_row = type("O", (), {"id": uuid.UUID(w.owner.user_id)})()
    private = await make.season(owner_row, visibility="private")
    pq = await make.question(private)
    missing = w.code.replace("-", "")
    while missing == w.code.replace("-", "") or missing == private.invite_code:
        missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    cases = {
        "missing": (missing, body_of(w.q_before)),
        "malformed-U": ("ZZZZ-ZZZU", body_of(w.q_before)),
        "short": ("ZZZ", body_of(w.q_before)),
        "season-uuid": (w.season["id"], body_of(w.q_before)),
        "private": (private.invite_code, body_of(str(pq.id))),
    }
    # 혼자 시즌의 주인은 404가 아니다(#172, seasons 계약 "혼자 시즌의 초대 코드 경로").
    # 주인 경우는 `test_private_season_owner.py`가 확인한다.
    responses = {}
    for name, (code, payload) in cases.items():
        responses[name] = aapi.post_answer(me.token, code, payload)
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == {"error": "not_found"}, name
    assert len({comparable(r) for r in responses.values()}) == 1
    assert await answer_count(auth_db) == 0


async def test_the_code_is_checked_before_the_body_and_the_nickname(
    aapi: AnswerApi, w: World
) -> None:
    no_nick = aapi.person()
    for r in (
        aapi.post_answer_raw(no_nick.token, "ZZZZ-ZZZU", b"{"),
        aapi.post_answer(no_nick.token, "ZZZZ-ZZZZ", body_of("x", "")),
        aapi.post_answer_raw(w.owner.token, "ZZZZZZZZ", b"[]"),
    ):
        assert_error(r, 404, "not_found")


# ---------------------------------------------------------------- 3 본문 JSON


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"", id="empty"),
        pytest.param(b"{", id="broken"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'"x"', id="string"),
        pytest.param(b"1", id="number"),
        pytest.param(b"null", id="null"),
    ],
)
async def test_a_body_that_is_not_a_json_object_is_400_invalid_body_even_without_a_nickname(
    aapi: AnswerApi, auth_db: Any, w: World, content: bytes
) -> None:
    with_nick = aapi.person("본문형식")
    no_nick = aapi.person()
    assert_error(aapi.post_answer_raw(with_nick.token, w.code, content), 400, "invalid_body")
    assert_error(aapi.post_answer_raw(no_nick.token, w.code, content), 400, "invalid_body")
    assert await answer_count(auth_db) == 0


# ---------------------------------------------------------------- 4 닉네임


async def test_an_account_without_a_nickname_gets_409_nickname_required(
    aapi: AnswerApi, auth_db: Any, w: World
) -> None:
    me = aapi.person()
    for payload in (
        body_of(w.q_before),
        body_of("not-a-uuid", ""),
        body_of(str(uuid.uuid4())),
        {},
    ):
        assert_error(aapi.post_answer(me.token, w.code, payload), 409, "nickname_required")
    assert await answer_count(auth_db) == 0
    r = aapi.post_profile(me.token, {"nickname": "이제있음", "icon": fresh_icon()})
    assert r.status_code == 201, r.text
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))


def test_the_season_owner_without_a_nickname_also_gets_nickname_required(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person()
    season = aapi.new_season(owner, ["하나"])
    r = aapi.post_answer(owner.token, season["invite_code"], body_of(season["questions"][0]["id"]))
    assert_error(r, 409, "nickname_required")


# ---------------------------------------------------------------- 5 question_id


async def test_a_question_id_that_is_not_a_question_of_this_season_is_400_invalid_question(
    aapi: AnswerApi, auth_db: Any, w: World
) -> None:
    me = aapi.person("질문틀림")
    other = make_world(aapi)
    for qid in (
        MISSING,
        None,
        1,
        True,
        [w.q_before],
        {"id": w.q_before},
        "",
        "not-a-uuid",
        w.q_before + "0",
        str(uuid.uuid4()),
        "00000000-0000-0000-0000-000000000000",
        other.q_before,
        w.season["id"],
    ):
        payload: dict[str, Any] = {"body": "답"}
        if qid is not MISSING:
            payload["question_id"] = qid
        assert_error(aapi.post_answer(me.token, w.code, payload), 400, "invalid_question")
    assert await answer_count(auth_db) == 0


def test_question_id_is_checked_before_the_body(aapi: AnswerApi, w: World) -> None:
    me = aapi.person("순서5")
    assert_error(aapi.post_answer(me.token, w.code, body_of("x", "")), 400, "invalid_question")
    assert_error(aapi.post_answer(me.token, w.code, {"question_id": 3}), 400, "invalid_question")


# ---------------------------------------------------------------- 7 답 받는 기간


def test_a_before_reveal_question_is_open_one_microsecond_before_reveal(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    me = aapi.person("경계전")
    clock.set(w.reveal - ONE_US)
    item = created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    assert instant(item["created_at"]) == w.reveal - ONE_US


@pytest.mark.parametrize(
    "when",
    [
        pytest.param(timedelta(0), id="at-reveal"),
        pytest.param(timedelta(days=7), id="7-days-after"),
        # #293: 지난 시즌 전까지 받는다. 이 시즌의 전환 간격은 기본 14일이다.
        pytest.param(timedelta(days=14) - ONE_US, id="1us-before-past"),
    ],
)
async def test_a_before_reveal_question_stays_open_from_reveal_until_the_past_time(
    aapi: AnswerApi, auth_db: Any, w: World, clock: FakeClock, when: timedelta
) -> None:
    # #76 3덩어리: 공개 전 질문은 공개 후에도 받는다(전에는 `409 question_closed`).
    clock.set(w.reveal + when)
    me = aapi.person("경계")
    owner = aapi.relogin(w.owner)
    r = aapi.post_answer(me.token, w.code, body_of(w.q_before, "늦은 답"))
    assert "question_closed" not in r.text
    item = created(r)
    assert instant(item["created_at"]) == w.reveal + when
    assert item["is_private"] is False
    created(aapi.post_answer(owner.token, w.code, body_of(w.q_before, "주인 늦은 답")))
    assert await answer_count(auth_db) == 2


async def test_an_after_reveal_question_is_not_open_one_microsecond_before_reveal(
    aapi: AnswerApi, auth_db: Any, w: World, clock: FakeClock
) -> None:
    clock.set(w.reveal - ONE_US)
    r = aapi.post_answer(w.owner.token, w.code, body_of(w.q_after))
    assert_error(r, 409, "question_not_open")
    assert await answer_count(auth_db) == 0


def test_an_after_reveal_question_opens_exactly_at_reveal(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    clock.set(w.reveal)
    item = created(aapi.post_answer(w.owner.token, w.code, body_of(w.q_after, "읽는 기분")))
    assert instant(item["created_at"]) == w.reveal
    assert item["body"] == "읽는 기분"


def test_an_after_reveal_question_has_no_deadline_of_its_own_before_the_past_time(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    # #293: 지난 시즌에는 어느 질문도 받지 않는다. 전환 간격을 가장 긴 90일로 두고 그 직전까지 본다.
    past_at = w.reveal + timedelta(days=90)
    past_ok(put_past(aapi, w.owner.token, w.season["id"], past_at), w.reveal, past_at)
    clock.set(past_at - ONE_US)
    owner = aapi.relogin(w.owner)
    created(aapi.post_answer(owner.token, w.code, body_of(w.q_after)))


def test_the_reveal_rule_uses_the_instant_not_the_written_offset(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person("오프셋")
    reveal = clock.now + timedelta(days=1)
    from datetime import timezone

    season = aapi.new_season(
        owner,
        ["하나", {"text": "뒤", "answer_phase": AFTER}],
        reveal_at=reveal.astimezone(timezone(timedelta(hours=-11))),
    )
    code = season["invite_code"]
    q_before, q_after = (q["id"] for q in season["questions"])
    clock.set(reveal.astimezone(timezone(timedelta(hours=14))) - ONE_US)
    created(aapi.post_answer(owner.token, code, body_of(q_before)))
    clock.set(reveal.astimezone(timezone(timedelta(hours=14))))
    created(aapi.post_answer(owner.token, code, body_of(q_after)))


# ------------------------------------------------ 8 공개 뒤 질문은 볼 수 있는 계정만


def test_the_season_owner_without_answers_can_answer_an_after_reveal_question(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    clock.set(w.reveal + timedelta(hours=1))
    item = created(aapi.post_answer(w.owner.token, w.code, body_of(w.q_after)))
    assert item["author_nickname"] == w.owner.nickname


def test_an_account_with_a_before_reveal_answer_can_answer_an_after_reveal_question(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    me = aapi.person("참여자")
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    clock.set(w.reveal)
    created(aapi.post_answer(me.token, w.code, body_of(w.q_after)))


async def test_an_account_that_is_neither_owner_nor_participant_gets_403_not_participant(
    aapi: AnswerApi, auth_db: Any, w: World, clock: FakeClock
) -> None:
    stranger = aapi.person("모르는사람")
    clock.set(w.reveal)
    assert_error(
        aapi.post_answer(stranger.token, w.code, body_of(w.q_after)), 403, "not_participant"
    )
    assert await answer_count(auth_db) == 0


def test_a_participant_of_another_season_is_not_a_participant_here(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    other = make_world(aapi, reveal_in=timedelta(days=2))
    me = aapi.person("딴시즌")
    created(aapi.post_answer(me.token, other.code, body_of(other.q_before)))
    # 다른 시즌의 주인도 이 시즌의 주인이 아니다.
    clock.set(w.reveal)
    assert_error(aapi.post_answer(me.token, w.code, body_of(w.q_after)), 403, "not_participant")
    assert_error(
        aapi.post_answer(other.owner.token, w.code, body_of(w.q_after)), 403, "not_participant"
    )


async def test_an_account_that_deleted_all_its_answers_is_no_longer_a_participant(
    aapi: AnswerApi, auth_db: Any, w: World, clock: FakeClock
) -> None:
    me = aapi.person("지운사람")
    a = created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    b = created(aapi.post_answer(me.token, w.code, body_of(w.q_before_2)))
    assert aapi.delete_answer(me.token, a["id"]).status_code == 204
    clock.set(w.reveal - ONE_US)
    # 12-15 #420: 마지막 보이는 답은 공개 전에도 지울 수 없다.
    assert_error(aapi.delete_answer(me.token, b["id"]), 409, LAST_VISIBLE)
    # 모두 지우는 길은 나만 보는 답만 있는 계정(배포 전 데이터, DB로 준비)뿐이다.
    await force_private(auth_db, b["id"])
    assert aapi.delete_answer(me.token, b["id"]).status_code == 204
    clock.set(w.reveal)
    assert_error(aapi.post_answer(me.token, w.code, body_of(w.q_after)), 403, "not_participant")


def test_an_account_that_kept_one_answer_is_still_a_participant(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    me = aapi.person("하나남김")
    a = created(aapi.post_answer(me.token, w.code, body_of(w.q_before)))
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before_2)))
    assert aapi.delete_answer(me.token, a["id"]).status_code == 204
    clock.set(w.reveal)
    created(aapi.post_answer(me.token, w.code, body_of(w.q_after)))


def test_anyone_logged_in_with_a_nickname_can_answer_a_before_reveal_question(
    aapi: AnswerApi, w: World
) -> None:
    stranger = aapi.person("처음온사람")
    created(aapi.post_answer(stranger.token, w.code, body_of(w.q_before)))


# ---------------------------------------------------------------- 9 이미 답함


async def test_a_second_answer_to_the_same_question_is_409_already_answered(
    aapi: AnswerApi, auth_db: Any, w: World
) -> None:
    me = aapi.person("두번")
    first = created(aapi.post_answer(me.token, w.code, body_of(w.q_before, "첫 답")))
    assert_error(
        aapi.post_answer(me.token, w.code, body_of(w.q_before.upper(), "둘째 답")),
        409,
        "already_answered",
    )
    rows = await answer_rows(auth_db)
    assert [(str(r["id"]), r["body"]) for r in rows] == [(first["id"], "첫 답")]


def test_after_deleting_my_answer_i_can_answer_the_question_again(
    aapi: AnswerApi, w: World
) -> None:
    me = aapi.person("다시")
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before_2, "남겨 둘 답")))
    first = created(aapi.post_answer(me.token, w.code, body_of(w.q_before, "첫 답")))
    assert aapi.delete_answer(me.token, first["id"]).status_code == 204
    again = created(aapi.post_answer(me.token, w.code, body_of(w.q_before, "새 답")))
    assert again["body"] == "새 답"


def test_already_answered_applies_to_after_reveal_questions_too(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    clock.set(w.reveal)
    created(aapi.post_answer(w.owner.token, w.code, body_of(w.q_after)))
    assert_error(
        aapi.post_answer(w.owner.token, w.code, body_of(w.q_after)), 409, "already_answered"
    )


# ---------------------------------------------------------------- 10 시즌당 답 1000개


async def seed_answers(db: Any, question_id: str, n: int) -> None:
    """계정 n개를 만들고 각자 질문에 답 하나씩 ORM으로 건다(이 계약 밖에서 넣은 행)."""
    async with db() as s:
        users = [User() for _ in range(n)]
        s.add_all(users)
        await s.flush()
        s.add_all(
            [
                Answer(
                    question_id=uuid.UUID(question_id),
                    author_nickname=f"씨앗{i}",
                    user_id=u.id,
                    body=f"씨앗 답 {i}",
                )
                for i, u in enumerate(users)
            ]
        )
        await s.commit()


async def test_the_1000th_answer_is_accepted_and_the_1001st_is_409_season_full(
    aapi: AnswerApi, db: Any, auth_db: Any, w: World
) -> None:
    await seed_answers(db, w.q_before, 999)
    a = aapi.person("천번째")
    b = aapi.person("천한번째")
    first = created(aapi.post_answer(a.token, w.code, body_of(w.q_before)))
    assert await answer_count(auth_db) == 1000
    assert_error(aapi.post_answer(b.token, w.code, body_of(w.q_before)), 409, "season_full")
    assert_error(aapi.post_answer(a.token, w.code, body_of(w.q_before_2)), 409, "season_full")
    assert await answer_count(auth_db) == 1000
    # 하나를 지우면 다시 받는다. a의 하나뿐인 보이는 답이라 나만 보는 답으로 준비해 지운다
    # (12-15 #420: 마지막 보이는 답의 `DELETE`는 `409`).
    await force_private(auth_db, first["id"])
    assert aapi.delete_answer(a.token, first["id"]).status_code == 204
    created(aapi.post_answer(b.token, w.code, body_of(w.q_before)))
    assert await answer_count(auth_db) == 1000


async def test_the_limit_counts_answers_of_this_season_only(
    aapi: AnswerApi, db: Any, w: World
) -> None:
    other = make_world(aapi)
    await seed_answers(db, other.q_before, 1000)
    created(aapi.post_answer(aapi.person("이시즌").token, w.code, body_of(w.q_before)))
    assert_error(
        aapi.post_answer(aapi.person("저시즌").token, other.code, body_of(other.q_before)),
        409,
        "season_full",
    )


async def test_the_limit_counts_answers_on_every_question_including_rows_inserted_outside_the_api(
    aapi: AnswerApi, db: Any, make: Factory, w: World
) -> None:
    await seed_answers(db, w.q_before, 500)
    await seed_answers(db, w.q_before_2, 499)
    q = type("Q", (), {"id": uuid.UUID(w.q_before_2)})()
    await make.answer(q)  # 새 계정의 답(행 직접 삽입)
    assert_error(
        aapi.post_answer(aapi.person("꽉참").token, w.code, body_of(w.q_before)), 409, "season_full"
    )


# ---------------------------------------------------------------- 검사 순서 (뒤 단계끼리)


async def test_check_order_between_later_steps(
    aapi: AnswerApi, db: Any, auth_db: Any, w: World, clock: FakeClock
) -> None:
    participant = aapi.person("순서참여자")
    stranger = aapi.person("순서남")
    created(aapi.post_answer(participant.token, w.code, body_of(w.q_before)))

    # 6 본문 > 7 기간: 공개 뒤 공개 전 질문에 빈 본문 → invalid_answer_body
    clock.set(w.reveal)
    assert_error(
        aapi.post_answer(participant.token, w.code, body_of(w.q_before, "")),
        400,
        "invalid_answer_body",
    )
    # 5 질문 > 6 본문
    assert_error(
        aapi.post_answer(participant.token, w.code, body_of(str(uuid.uuid4()), "")),
        400,
        "invalid_question",
    )
    # 공개 뒤 이미 답한 공개 전 질문에 다시 → 기간 문제 없음, 9 already_answered(#76 3덩어리)
    assert_error(
        aapi.post_answer(participant.token, w.code, body_of(w.q_before)), 409, "already_answered"
    )

    # 7 기간 > 8 참여자: 공개 전에 모르는 사람이 공개 뒤 질문 → question_not_open
    clock.set(w.reveal - ONE_US)
    assert_error(
        aapi.post_answer(stranger.token, w.code, body_of(w.q_after)), 409, "question_not_open"
    )

    # 시즌을 1000개로 채운다.
    await seed_answers(db, w.q_before_2, 999)
    assert await answer_count(auth_db) == 1000
    clock.set(w.reveal)
    # 8 참여자 > 10 가득: 모르는 사람 → not_participant
    assert_error(
        aapi.post_answer(stranger.token, w.code, body_of(w.q_after)), 403, "not_participant"
    )
    # 공개 뒤 공개 전 질문은 기간 문제가 없으므로 가득이 걸린다: 10 season_full(#76 3덩어리)
    assert_error(
        aapi.post_answer(stranger.token, w.code, body_of(w.q_before_2)), 409, "season_full"
    )
    # 9 이미 답함 > 10 가득
    clock.set(w.reveal - ONE_US)
    assert_error(
        aapi.post_answer(participant.token, w.code, body_of(w.q_before)), 409, "already_answered"
    )
    # 마지막에야 가득
    assert_error(
        aapi.post_answer(participant.token, w.code, body_of(w.q_before_2)), 409, "season_full"
    )
    clock.set(w.reveal)
    assert_error(
        aapi.post_answer(participant.token, w.code, body_of(w.q_after)), 409, "season_full"
    )
    assert await answer_count(auth_db) == 1000


# ---------------------------------------------------------------- 응답에 나오지 않는 것


def test_answer_responses_contain_no_account_id_or_phone(
    aapi: AnswerApi, w: World, clock: FakeClock
) -> None:
    me = aapi.person("비밀")
    item_r = aapi.post_answer(me.token, w.code, body_of(w.q_before))
    responses = [
        item_r,
        aapi.post_answer(me.token, w.code, body_of(w.q_before)),
        aapi.post_answer(me.token, w.code, body_of("x")),
    ]
    forbidden = [me.user_id, me.user_id.replace("-", ""), mask_phone(e164(me.phone))]
    forbidden += [w.owner.user_id, *phone_leak_forms(me.phone), *phone_leak_forms(w.owner.phone)]
    for r in responses:
        for value in forbidden:
            assert value not in r.text, value
    assert "guest" not in item_r.text
    assert "user_id" not in item_r.text


# ---------------------------------------------------------------- 동시성


async def test_concurrent_answers_by_one_account_to_one_question_give_exactly_one_201(
    aapi: AnswerApi, auth_db: Any, w: World
) -> None:
    me = aapi.person("동시에")
    results = run_concurrently(
        [
            partial(aapi.post_answer, me.token, w.code, body_of(w.q_before, f"동시 {i}"))
            for i in range(10)
        ]
    )
    statuses = sorted(r.status_code for r in results)
    assert statuses == [201] + [409] * 9, [(r.status_code, r.text) for r in results]
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "already_answered"}
    assert await answer_count(auth_db) == 1


async def test_concurrent_answers_never_push_a_season_past_1000(
    aapi: AnswerApi, db: Any, auth_db: Any, w: World
) -> None:
    await seed_answers(db, w.q_before_2, 995)
    people = [aapi.person(f"경쟁{i}") for i in range(20)]
    results = run_concurrently(
        [partial(aapi.post_answer, p.token, w.code, body_of(w.q_before)) for p in people]
    )
    statuses = [r.status_code for r in results]
    assert set(statuses) <= {201, 409}, [(r.status_code, r.text) for r in results]
    assert statuses.count(201) == 5, statuses
    for r in results:
        if r.status_code == 409:
            assert r.json() == {"error": "season_full"}
    assert await answer_count(auth_db) == 1000


async def test_concurrent_answers_across_questions_by_different_accounts_respect_the_limit(
    aapi: AnswerApi, db: Any, auth_db: Any, w: World
) -> None:
    await seed_answers(db, w.q_before, 990)
    people = [aapi.person(f"교차{i}") for i in range(8)]
    calls: list[Callable[[], httpx.Response]] = [
        partial(aapi.post_answer, p.token, w.code, body_of(q))
        for p in people
        for q in (w.q_before, w.q_before_2)
    ]
    results = run_concurrently(calls)
    assert {r.status_code for r in results} <= {201, 409}, [r.text for r in results]
    assert sum(r.status_code == 201 for r in results) == 10
    assert await answer_count(auth_db) == 1000


# ---------------------------------------------------------------- 성질

BODY_TEXT = st.one_of(
    st.text(
        alphabet=st.one_of(
            st.characters(exclude_categories=["Cs"]),
            st.sampled_from([" ", "\n", "\t", "　", "\x00", COMBINING_ACUTE]),
        ),
        max_size=40,
    ),
    st.integers(1995, 2005).map(lambda n: "가" * n),
    st.integers(1995, 2005).map(lambda n: " " + "a" * n + " "),
)


def test_any_body_is_stored_stripped_or_rejected_with_400(
    aapi: AnswerApi, w: World, engine: Any
) -> None:
    me = aapi.person("성질본문")
    # 지울 수 있게 보이는 답 하나를 따로 남겨 둔다(마지막 보이는 답 규칙, 12-15 #420).
    created(aapi.post_answer(me.token, w.code, body_of(w.q_before_2, "남겨 둘 답")))

    @given(value=BODY_TEXT)
    @settings(
        max_examples=80,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(value: str) -> None:
        expected = value.strip()
        r = aapi.post_answer(me.token, w.code, body_of(w.q_before, value))
        if 1 <= len(expected) <= 2000 and "\x00" not in expected:
            item = created(r)
            assert item["body"] == expected
            assert aapi.delete_answer(me.token, item["id"]).status_code == 204
        else:
            assert_error(r, 400, "invalid_answer_body")

    check()


def test_at_any_time_questions_open_by_phase_and_all_close_at_the_past_time(
    aapi: AnswerApi, migrated: str, w: World, clock: FakeClock
) -> None:
    start = clock.now
    span = int((w.reveal - start + timedelta(days=27)) / ONE_US)
    reveal_offset = int((w.reveal - start) / ONE_US)
    past_at = w.reveal + timedelta(days=14)  # #293: 기본 전환 간격
    past_offset = int((past_at - start) / ONE_US)
    edges = [reveal_offset, past_offset]

    @given(
        offset=st.one_of(
            st.integers(0, span),
            st.sampled_from([0, span, *(e + d for e in edges for d in (-1, 0, 1))]),
        )
    )
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(offset: int) -> None:
        run_sql(migrated, f"DELETE FROM {ANSWERS}")  # noqa: S608 - 예시마다 빈 답에서 시작
        now = clock.set(start + offset * ONE_US)
        rb = aapi.post_answer(w.owner.token, w.code, body_of(w.q_before))
        ra = aapi.post_answer(w.owner.token, w.code, body_of(w.q_after))
        if now >= past_at:
            assert_error(rb, 409, "season_past")
            assert_error(ra, 409, "season_past")
            return
        created(rb)  # 공개 전 질문은 지난 시즌 전까지 언제나 받는다(#76 3덩어리, #293)
        if now < w.reveal:
            assert_error(ra, 409, "question_not_open")
        else:
            created(ra)

    check()
