"""계약: `docs/architecture/contracts/seasons.md` "`GET /invites/{code}`",
"초대 화면 시즌 (`InviteSeason`)".

- 인증이 필요 없다. `Authorization` 헤더는 무시한다(틀린 토큰이어도 401이 아니다).
- 경로 조각을 `normalize_invite_code`로 정규형으로 바꿔 찾는다.
- `visibility`가 `link` 또는 `public`이면 `200 {"season": InviteSeason}`.
- 형식이 틀림, 없는 코드, `private`은 모두 같은 `404 not_found`.
- 키는 정확히 InviteSeason의 것뿐이다. 시즌 id, 주인의 계정 id·번호·가린 번호·`nickname_key`·
  사람 아이콘, 열람 범위, 답 본문, 주인이 아닌 계정의 닉네임이 없다. 주인 닉네임은
  `owner_nickname`(#99, 자세한 것은 `test_invite_owner_nickname.py`).
- 공개일 전이든 후든 응답 모양은 같고, 답 본문은 어떤 경우에도 내려주지 않는다.
- `people_count`: 함께한 사람 수(답이 있는 계정 + 닉네임 있는 주인). 답 수가 아니다.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta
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
    INVITE_ALPHABET,
    INVITE_SEASON_KEYS,
    KST,
    CodeFactory,
    Factory,
    FakeClock,
    SeasonApi,
    SeasonAppFactory,
    assert_invite_season,
    e164,
    instant,
    new_phone,
    phone_leak_forms,
    season_body,
    tables_renamed,
)
from tests.acceptance.support_icons import fresh_icon, icon_columns

SEC = timedelta(seconds=1)
NOT_FOUND = {"error": "not_found"}
CODE = "K7MQ0P1R"  # 0과 1이 들어 있어 O/I/L 대체를 확인할 수 있다
SHOWN = "K7MQ-0P1R"


def _masked(name: str, value: str) -> str:
    """`X-Request-Id`는 응답마다 새로 만드는 무작위 값이라 비교에서 값만 가린다(#80)."""
    return "<request-id>" if name.lower() == "x-request-id" else value


def comparable(r: httpx.Response) -> tuple[int, bytes, tuple[tuple[str, str], ...]]:
    headers = tuple(
        sorted((k.lower(), _masked(k, v)) for k, v in r.headers.items() if k.lower() != "date")
    )
    return r.status_code, r.content, headers


def invite_ok(api: SeasonApi, code: str, **kw: Any) -> dict[str, Any]:
    r = api.invite(code, **kw)
    assert r.status_code == 200, (code, r.text)
    body = r.json()
    assert set(body) == {"season"}, body
    return assert_invite_season(body["season"])


def assert_not_found(r: httpx.Response) -> None:
    assert r.status_code == 404, r.text
    assert r.json() == NOT_FOUND


@pytest.fixture
def coded(season_app_factory: SeasonAppFactory) -> SeasonApi:
    """첫 시즌의 초대 코드가 `CODE`인 앱. 그 뒤로는 무작위 정규형 코드."""
    factory = CodeFactory(
        [CODE], then=lambda: "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    )
    return season_app_factory(invite_code_factory=factory)


def make_season(api: SeasonApi, **overrides: Any) -> tuple[str, str, dict[str, Any]]:
    token, user_id = api.login_user()
    r = api.create_season(token, season_body(api.clock, **overrides))
    assert r.status_code == 201, r.text
    return token, user_id, r.json()["season"]


def owner_of(user_id: str) -> Any:
    return SimpleNamespace(id=uuid.UUID(user_id))


# ---------------------------------------------------------------- 성공


def test_anyone_can_open_a_season_by_its_invite_code_without_login(coded: SeasonApi) -> None:
    _, _, season = make_season(
        coded, title="크리스마스 회고", theme="올해의 나", questions=["하나", "둘"]
    )
    got = invite_ok(coded, SHOWN)
    assert set(got) == INVITE_SEASON_KEYS
    assert got == {
        "invite_code": SHOWN,
        "title": "크리스마스 회고",
        "theme": "올해의 나",
        "object_type": "tree",
        "reveal_at": got["reveal_at"],
        # #280: InviteSeason 질문 항목 = SeasonDetail 질문 항목 - `archived`, `has_answers`
        "questions": [
            {k: q[k] for k in ("id", "position", "text", "answer_phase", "zone")}  # #295
            for q in season["questions"]
        ],
        "people_count": 0,  # 주인은 닉네임이 없고 답도 없다
        "owner_nickname": None,  # 주인의 nickname이 NULL이면 null (#99)
        "closed": False,  # #280
        "stage": "before_reveal",  # #293
    }
    assert instant(got["reveal_at"]) == instant(season["reveal_at"])


def test_invite_season_has_no_season_id_owner_or_visibility(coded: SeasonApi) -> None:
    phone = new_phone()
    token, user_id = coded.login_user(phone)
    r = coded.create_season(token, season_body(coded.clock))
    season = r.json()["season"]
    raw = coded.invite(SHOWN)
    assert raw.status_code == 200
    got = raw.json()["season"]
    for key in ("id", "season_id", "owner_user_id", "owner", "user", "visibility", "created_at"):
        assert key not in got, key
    for value in (season["id"], user_id, mask_phone(e164(phone)), *phone_leak_forms(phone)):
        assert value not in raw.text, value
    assert "visibility" not in raw.text
    assert '"link"' not in raw.text


def test_theme_null_is_returned_as_null(coded: SeasonApi) -> None:
    make_season(coded, theme=None)
    assert invite_ok(coded, CODE)["theme"] is None


@pytest.mark.parametrize(
    "path",
    [
        pytest.param("K7MQ0P1R", id="normal-form"),
        pytest.param("K7MQ-0P1R", id="display-form"),
        pytest.param("k7mq-0p1r", id="lowercase"),
        pytest.param("K7MQ%200P1R", id="space-percent-encoded"),
        pytest.param("K7MQ%090P1R", id="tab-percent-encoded"),
        pytest.param("%20K7MQ0P1R%20", id="surrounding-spaces"),
        pytest.param("K-7-M-Q-0-P-1-R", id="many-hyphens"),
        pytest.param("--K7MQ0P1R--", id="surrounding-hyphens"),
        pytest.param("K7MQ-OP1R", id="O-for-0"),
        pytest.param("K7MQ-oP1R", id="o-for-0"),
        pytest.param("K7MQ-0PIR", id="I-for-1"),
        pytest.param("K7MQ-0PiR", id="i-for-1"),
        pytest.param("K7MQ-0PLR", id="L-for-1"),
        pytest.param("k7mqoplr", id="l-and-o-lowercase"),
    ],
)
def test_every_normalizing_variant_of_the_code_opens_the_same_season(
    coded: SeasonApi, path: str
) -> None:
    _, _, season = make_season(coded)
    got = invite_ok(coded, path)
    assert got["invite_code"] == SHOWN
    assert got["title"] == season["title"]


def test_contract_example_paths_open_the_same_season(
    season_app_factory: SeasonAppFactory,
) -> None:
    api = season_app_factory(invite_code_factory=CodeFactory(["K7MQXP2R"]))
    make_season(api)
    bodies = [invite_ok(api, p) for p in ("k7mq-xp2r", "K7MQXP2R", "K7MQ%20XP2R")]
    assert bodies[0] == bodies[1] == bodies[2]
    assert bodies[0]["invite_code"] == "K7MQ-XP2R"


def test_each_code_opens_its_own_season(api: SeasonApi) -> None:
    seasons = [make_season(api, title=f"시즌 {i}")[2] for i in range(3)]
    for s in seasons:
        got = invite_ok(api, s["invite_code"])
        assert got["title"] == s["title"]
        keys = ("id", "position", "text", "answer_phase", "zone")  # #280, #295: InviteSeason
        assert got["questions"] == [{k: q[k] for k in keys} for q in s["questions"]]


async def test_questions_are_ordered_by_position(api: SeasonApi, make: Factory) -> None:
    _, user_id = api.login_user()
    season = await make.season(owner_of(user_id))
    for pos in (2, 5, 1):
        await make.question(season, position=pos, text=f"질문 {pos}")
    got = invite_ok(api, season.invite_code)
    assert [(q["position"], q["text"]) for q in got["questions"]] == [
        (1, "질문 1"),
        (2, "질문 2"),
        (5, "질문 5"),
    ]


@pytest.mark.parametrize("visibility", ["link", "public"])
async def test_link_and_public_seasons_open_by_code(
    api: SeasonApi, make: Factory, visibility: str
) -> None:
    season = await make.season(visibility=visibility, title=f"{visibility} 시즌")
    assert invite_ok(api, season.invite_code)["title"] == f"{visibility} 시즌"


# ---------------------------------------------------------------- 404


async def test_a_private_season_missing_code_and_malformed_code_are_the_same_404(
    api: SeasonApi, make: Factory
) -> None:
    private = await make.season(visibility="private")
    existing = (await make.season()).invite_code
    missing = existing
    while missing in (existing, private.invite_code):
        missing = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))
    paths = {
        "private": private.invite_code,
        "private-lowercase": private.invite_code.lower(),
        "missing": missing,
        "7-chars": existing[:7],
        "9-chars": existing + "0",
        "has-U": existing[:7] + "U",
        "has-symbol": existing[:7] + "!",
        "fullwidth": "".join(chr(ord(c) + 0xFEE0) for c in existing),
        "nbsp": existing[:4] + "%C2%A0" + existing[4:],
        "newline": existing[:4] + "%0A" + existing[4:],
        "underscore": existing[:4] + "_" + existing[4:],
        "only-hyphens": "----",
        "season-uuid": str(uuid.uuid4()),
    }
    responses = {name: api.invite(p) for name, p in paths.items()}
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == NOT_FOUND, name
    assert len({comparable(r) for r in responses.values()}) == 1, "어느 경우인지 구분할 수 없다"
    # 대조군: 같은 앱에서 있는 link 시즌은 열린다.
    assert api.invite(existing).status_code == 200


async def test_a_season_id_is_not_an_invite_code(api: SeasonApi) -> None:
    _, _, season = make_season(api)
    assert_not_found(api.invite(season["id"]))


# ---------------------------------------------------------------- Authorization 무시


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param("Bearer not-a-real-token-at-all", id="unknown-token"),
        pytest.param("Bearer", id="bearer-without-token"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("garbage", id="garbage"),
    ],
)
def test_an_authorization_header_is_ignored(coded: SeasonApi, authorization: str) -> None:
    make_season(coded)
    plain = coded.invite(CODE)
    with_header = coded.invite(CODE, headers={"Authorization": authorization})
    assert with_header.status_code == 200, with_header.text
    assert with_header.json() == plain.json()
    assert "www-authenticate" not in {k.lower() for k in with_header.headers}
    miss = coded.invite("ZZZZZZZZ", headers={"Authorization": authorization})
    assert_not_found(miss)


def test_a_valid_token_of_the_owner_or_an_expired_token_changes_nothing(
    coded: SeasonApi, clock: FakeClock
) -> None:
    token, _, _ = make_season(coded)
    plain = coded.invite(CODE).json()
    assert coded.invite(CODE, headers={"Authorization": f"Bearer {token}"}).json() == plain
    assert coded.logout(token).status_code == 204
    assert coded.invite(CODE, headers={"Authorization": f"Bearer {token}"}).json() == plain
    clock.advance(timedelta(days=31))
    # 공개일(30일 뒤)도 지나 `stage`가 바뀐다(#293). 만료된 토큰은 토큰 없음과 같다.
    later = coded.invite(CODE).json()
    assert later["season"]["stage"] == "revealed"
    assert coded.invite(CODE, headers={"Authorization": f"Bearer {token}"}).json() == later


# ---------------------------------------------------------------- 답 본문과 닉네임


async def add_answers(make: Factory, season: dict[str, Any]) -> tuple[list[str], list[str]]:
    """질문 k에 계정 k와 k+1의 답을 ORM으로 건다(계정은 닉네임 있음, 주인은 답 없음).

    질문이 n개면 답 2n개, 함께한 사람 n+1명(주인은 닉네임이 없어 들지 않는다).
    (본문 목록, 닉네임 목록)을 돌려준다.
    """
    nicknames = [f"닉{secrets.token_hex(4)}" for _ in range(len(season["questions"]) + 1)]
    users = [
        await make.user(nickname=n, nickname_key=n, **icon_columns(fresh_icon())) for n in nicknames
    ]
    bodies: list[str] = []
    for k, q in enumerate(season["questions"]):
        question = SimpleNamespace(id=uuid.UUID(q["id"]))
        for j in (k, k + 1):
            body = f"비밀본문-{secrets.token_hex(8)}"
            await make.answer(question, nickname=nicknames[j], user=users[j], body=body)
            bodies.append(body)
    return bodies, nicknames


async def test_people_count_is_shown_but_answer_bodies_and_nicknames_never_are(
    coded: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    reveal = clock.now + timedelta(days=1)
    token, _, season = make_season(
        coded, questions=["하나", "둘", "셋"], reveal_at=reveal.isoformat()
    )
    bodies, nicknames = await add_answers(make, season)
    before = coded.invite(CODE)
    # 공개일이 지난 뒤, 그리고 주인 토큰을 붙여도 마찬가지다.
    clock.set(reveal)
    at_reveal = coded.invite(CODE)
    clock.set(reveal + timedelta(days=10))
    after = coded.invite(CODE, headers={"Authorization": f"Bearer {token}"})
    for r in (before, at_reveal, after):
        assert r.status_code == 200, r.text
        got = assert_invite_season(r.json()["season"])
        # 답 6개, 계정 4명(같은 계정의 답 둘은 한 사람), 닉네임 없는 주인은 빠진다.
        assert (got["people_count"], len(bodies)) == (4, 6)
        for secret in (*bodies, *nicknames):
            assert secret not in r.text, secret
            assert secret[-8:] not in r.text
    seasons = [r.json()["season"] for r in (before, at_reveal, after)]
    # #293: 시각에 따라 바뀌는 값은 `stage` 하나다.
    assert [s.pop("stage") for s in seasons] == ["before_reveal", "revealed", "revealed"]
    assert seasons[0] == seasons[1] == seasons[2], "공개일 전후 `stage` 말고는 같다"


async def test_people_of_other_seasons_are_not_counted(api: SeasonApi, make: Factory) -> None:
    _, _, a = make_season(api, questions=["하나"])
    _, _, b = make_season(api, questions=["하나", "둘"])
    await add_answers(make, b)
    assert invite_ok(api, a["invite_code"])["people_count"] == 0
    assert invite_ok(api, b["invite_code"])["people_count"] == 3


async def test_invite_response_has_the_same_keys_before_and_after_reveal_for_any_season(
    api: SeasonApi, make: Factory
) -> None:
    past = await make.season(reveal_at=datetime(2020, 1, 1, tzinfo=KST))
    future = await make.season(reveal_at=datetime(2099, 1, 1, tzinfo=KST))
    for s in (past, future):
        q = await make.question(s)
        await make.answer(q, body=f"본문{secrets.token_hex(8)}")
        r = api.invite(s.invite_code)
        assert r.status_code == 200
        assert set(r.json()["season"]) == INVITE_SEASON_KEYS
        assert "본문" not in r.text


# ---------------------------------------------------------------- 성질


def test_any_noisy_spelling_of_an_existing_code_opens_it(
    season_app_factory: SeasonAppFactory,
) -> None:
    api = season_app_factory(invite_code_factory=CodeFactory(["H0JK1MNP"]))
    make_season(api)
    lookalike = {"0": "0Oo", "1": "1IiLl"}

    @given(
        parts=st.lists(
            st.tuples(st.sampled_from(["", "-", "--", "%20", "%09", "-%20"]), st.integers(0, 4)),
            min_size=9,
            max_size=9,
        ),
        lower=st.lists(st.booleans(), min_size=8, max_size=8),
    )
    @settings(
        max_examples=60,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(parts: list[tuple[str, int]], lower: list[bool]) -> None:
        out = []
        for i, ch in enumerate("H0JK1MNP"):
            sep, pick = parts[i]
            out.append(sep)
            options = lookalike.get(ch, ch)
            c = options[pick % len(options)]
            out.append(c.lower() if lower[i] else c)
        out.append(parts[8][0])
        path = "".join(out)
        r = api.invite(path)
        assert r.status_code == 200, (path, r.text)
        assert r.json()["season"]["invite_code"] == "H0JK-1MNP"

    check()


# ---------------------------------------------------------------- 223b907 명확화

MALFORMED = {
    "7-chars": "K7MQXP2",
    "9-chars": "K7MQXP2RA",
    "has-U": "K7MQXP2U",
    "symbol": "K7MQ!XP2",
    "nbsp": "K7MQ%C2%A0XP2R",
    "only-hyphens": "----",
    "uuid": "00000000-0000-4000-8000-000000000000",
}


async def test_a_malformed_code_is_404_without_touching_the_database_even_during_a_db_error(
    api: SeasonApi, auth_db: Any
) -> None:
    async with tables_renamed(auth_db):
        responses = {name: api.invite(p) for name, p in MALFORMED.items()}
        well_formed = api.invite("K7MQ-XP2R")
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == NOT_FOUND, name
    assert well_formed.status_code == 503, well_formed.text
    assert well_formed.json() == {"error": "unavailable"}


async def test_every_spelling_of_a_well_formed_code_is_503_during_a_db_error(
    coded: SeasonApi, auth_db: Any
) -> None:
    make_season(coded)
    async with tables_renamed(auth_db):
        responses = [coded.invite(p) for p in (CODE, SHOWN, "k7mq-op1r", "K7MQ%200PIR")]
    for r in responses:
        assert r.status_code == 503, r.text
        assert r.json() == {"error": "unavailable"}
    assert coded.invite(CODE).status_code == 200
