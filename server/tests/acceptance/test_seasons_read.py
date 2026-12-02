"""계약: `docs/architecture/contracts/seasons.md` "`GET /seasons`", "`GET /seasons/{season_id}`".

- 목록: 세션 계정이 주인인 시즌만, 전부. `created_at` 내림차순, 같으면 `id` 문자열 오름차순.
- 상세: 주인이면 200. UUID 아님·없음·남의 시즌은 모두 같은 `404 not_found`.
- `answer_count`는 `count_answers(season.id)`. 질문은 `position` 오름차순.
- 한 번 정해진 `invite_code`는 어떤 엔드포인트로도 바뀌지 않는다.
- 응답 어디에도 시즌 주인의 번호 원문·가린 번호가 없다.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from sqlalchemy import text

# isort: split
from app.db.models import Season
from app.security.phone import mask_phone

# isort: split
from tests.acceptance.support import (
    UTC,
    CodeFactory,
    Factory,
    FakeClock,
    SeasonApi,
    SeasonAppFactory,
    assert_season_detail,
    e164,
    instant,
    new_guest_token,
    new_phone,
    phone_leak_forms,
    season_body,
    tables_renamed,
)

SEC = timedelta(seconds=1)
SEASONS = Season.__table__.name
NOT_FOUND = {"error": "not_found"}


def assert_unauthorized(r: httpx.Response) -> None:
    assert r.status_code == 401, r.text
    assert r.json() == {"error": "unauthorized"}
    assert r.headers.get("www-authenticate") == "Bearer"


def create(api: SeasonApi, token: str, **overrides: Any) -> dict[str, Any]:
    r = api.create_season(token, season_body(api.clock, **overrides))
    assert r.status_code == 201, r.text
    season: dict[str, Any] = r.json()["season"]
    return season


def listed(api: SeasonApi, token: str) -> list[dict[str, Any]]:
    """내 시즌 전부(#44: `next_cursor`를 따라 끝까지 받는다. 모양은 `seasons_page`가 확인)."""
    seasons = api.seasons_all(token)
    for s in seasons:
        assert_season_detail(s)
    return seasons


def detail(api: SeasonApi, token: str, season_id: str) -> dict[str, Any]:
    r = api.get_season(token, season_id)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"season"}, body
    return assert_season_detail(body["season"])


def owner_of(user_id: str) -> Any:
    return SimpleNamespace(id=uuid.UUID(user_id))


def comparable(r: httpx.Response) -> tuple[int, bytes, tuple[tuple[str, str], ...]]:
    headers = tuple(sorted((k.lower(), v) for k, v in r.headers.items() if k.lower() != "date"))
    return r.status_code, r.content, headers


# ---------------------------------------------------------------- GET /seasons


def test_listing_with_no_seasons_returns_an_empty_array(api: SeasonApi) -> None:
    token, _ = api.login_user()
    r = api.list_seasons(token)
    assert r.status_code == 200
    assert r.json() == {"seasons": [], "next_cursor": None}


def test_listing_returns_only_the_session_accounts_seasons(api: SeasonApi) -> None:
    mine, _ = api.login_user()
    other, _ = api.login_user()
    my_ids = {create(api, mine, title=f"내 것 {i}")["id"] for i in range(3)}
    their_ids = {create(api, other, title=f"남의 것 {i}")["id"] for i in range(2)}
    assert {s["id"] for s in listed(api, mine)} == my_ids
    assert {s["id"] for s in listed(api, other)} == their_ids


def test_following_next_cursor_returns_all_seasons(api: SeasonApi, clock: FakeClock) -> None:
    token, _ = api.login_user()
    ids = set()
    for _ in range(3):  # 생성 횟수 제한(24시간 20개)을 넘겨 가며 여러 날에 걸쳐 만든다
        for _ in range(20):
            ids.add(create(api, token)["id"])
            clock.advance(SEC)
        clock.advance(timedelta(days=1))
    # 세션은 30일 만료라 3일 동안은 같은 토큰이 유효하다.
    assert {s["id"] for s in listed(api, token)} == ids
    assert len(ids) == 60
    # 기본 limit 20: 첫 페이지는 20개이고 다음 커서가 있다(#44).
    first = api.seasons_page(token)
    assert len(first["seasons"]) == 20
    assert first["next_cursor"] is not None


def test_listing_is_ordered_by_created_at_descending(api: SeasonApi, clock: FakeClock) -> None:
    token, _ = api.login_user()
    created = []
    for i in range(5):
        created.append(create(api, token, title=f"{i}")["id"])
        clock.advance(timedelta(microseconds=1 + i))
    assert [s["id"] for s in listed(api, token)] == list(reversed(created))


def test_seasons_with_the_same_created_at_are_ordered_by_id_string_ascending(
    api: SeasonApi, clock: FakeClock
) -> None:
    token, _ = api.login_user()
    early = [create(api, token)["id"] for _ in range(3)]
    clock.advance(SEC)
    late = [create(api, token)["id"] for _ in range(4)]
    clock.advance(SEC)
    last = create(api, token)["id"]
    expected = [last, *sorted(late), *sorted(early)]
    assert [s["id"] for s in listed(api, token)] == expected


async def test_ordering_ties_use_the_id_string_for_orm_created_seasons(
    api: SeasonApi, make: Factory
) -> None:
    token, user_id = api.login_user()
    at = datetime(2031, 3, 1, tzinfo=UTC)
    ids = [str((await make.season(owner_of(user_id), created_at=at)).id) for _ in range(6)]
    newer = str(
        (await make.season(owner_of(user_id), created_at=at + timedelta(microseconds=1))).id
    )
    assert [s["id"] for s in listed(api, token)] == [newer, *sorted(ids)]


def test_listed_seasons_are_the_same_as_their_detail(api: SeasonApi, clock: FakeClock) -> None:
    token, _ = api.login_user()
    for i in range(3):
        create(api, token, title=f"시즌 {i}", questions=[f"질문 {i}", "둘째"])
        clock.advance(SEC)
    for s in listed(api, token):
        assert detail(api, token, s["id"]) == s


@pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no-header"),
        pytest.param("Basic eDp5", id="basic"),
        pytest.param("Bearer unknown-token-unknown-token", id="unknown-token"),
    ],
)
def test_listing_without_a_valid_login_is_401(api: SeasonApi, authorization: str | None) -> None:
    assert_unauthorized(api.list_seasons(None, authorization=authorization))


def test_listing_with_an_expired_or_logged_out_session_is_401(
    api: SeasonApi, clock: FakeClock
) -> None:
    old, _ = api.login_user()
    gone, _ = api.login_user()
    assert api.logout(gone).status_code == 204
    assert_unauthorized(api.list_seasons(gone))
    clock.advance(timedelta(days=30))
    assert_unauthorized(api.list_seasons(old))


# ---------------------------------------------------------------- GET /seasons/{id}


def test_the_owner_gets_the_same_detail_as_the_create_response(api: SeasonApi) -> None:
    token, _ = api.login_user()
    created = create(api, token, theme=None, questions=["하나", "둘", "셋"])
    assert detail(api, token, created["id"]) == created


async def test_detail_questions_are_ordered_by_position(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, user_id = api.login_user()
    season = await make.season(owner_of(user_id), created_at=clock.now)
    for pos in (3, 1, 10, 2):
        await make.question(season, position=pos, text=f"질문 {pos}")
    got = detail(api, token, str(season.id))
    assert [(q["position"], q["text"]) for q in got["questions"]] == [
        (1, "질문 1"),
        (2, "질문 2"),
        (3, "질문 3"),
        (10, "질문 10"),
    ]


async def test_answer_count_is_the_number_of_answers_in_the_season(
    api: SeasonApi, make: Factory
) -> None:
    token, user_id = api.login_user()
    created = create(api, token, questions=["하나", "둘"])
    other = create(api, token, questions=["남의 시즌 질문"])
    q1, q2 = (SimpleNamespace(id=uuid.UUID(q["id"])) for q in created["questions"])
    oq = SimpleNamespace(id=uuid.UUID(other["questions"][0]["id"]))
    await make.answer(q1, nickname="가", guest_token=new_guest_token())
    await make.answer(q1, nickname="나", user=owner_of(user_id))
    await make.answer(q2, nickname="다", guest_token=new_guest_token())
    await make.answer(oq, nickname="라", guest_token=new_guest_token())
    assert detail(api, token, created["id"])["answer_count"] == 3
    assert detail(api, token, other["id"])["answer_count"] == 1
    by_id = {s["id"]: s for s in listed(api, token)}
    assert by_id[created["id"]]["answer_count"] == 3
    assert by_id[other["id"]]["answer_count"] == 1


async def test_detail_of_an_orm_season_with_no_theme_has_theme_null(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, user_id = api.login_user()
    season = await make.season(owner_of(user_id), theme=None, created_at=clock.now)
    got = detail(api, token, str(season.id))
    assert got["theme"] is None
    assert got["questions"] == []
    assert got["invite_code"] == f"{season.invite_code[:4]}-{season.invite_code[4:]}"
    assert instant(got["created_at"]) == clock.now
    assert instant(got["reveal_at"]) == season.reveal_at


def test_not_a_uuid_missing_and_someone_elses_season_are_the_same_404(api: SeasonApi) -> None:
    mine, _ = api.login_user()
    other, _ = api.login_user()
    theirs = create(api, other)["id"]
    responses = {
        "someone else's": api.get_season(mine, theirs),
        "missing": api.get_season(mine, str(uuid.uuid4())),
        "not a uuid": api.get_season(mine, "not-a-uuid"),
        "number": api.get_season(mine, "12345"),
        "truncated uuid": api.get_season(mine, theirs[:-1]),
        "uuid with extra": api.get_season(mine, theirs + "0"),
    }
    for name, r in responses.items():
        assert r.status_code == 404, (name, r.text)
        assert r.json() == NOT_FOUND, name
    shapes = {comparable(r) for r in responses.values()}
    assert len(shapes) == 1, "어느 경우인지 응답으로 구분할 수 없다"


def test_detail_without_a_valid_login_is_401_even_for_a_missing_season(api: SeasonApi) -> None:
    token, _ = api.login_user()
    season_id = create(api, token)["id"]
    for target in (season_id, str(uuid.uuid4()), "not-a-uuid"):
        assert_unauthorized(api.get_season(None, target))
        assert_unauthorized(api.get_season(None, target, authorization="Basic eDp5"))
        assert_unauthorized(api.get_season("unknown-token-unknown", target))


# ---------------------------------------------------------------- invite_code는 바뀌지 않는다


async def test_the_invite_code_never_changes_through_any_endpoint(
    season_app_factory: SeasonAppFactory, auth_db: Any, clock: FakeClock
) -> None:
    factory = CodeFactory(["K7MQXP2R", "AAAABBBB", "CCCCDDDD"])
    api = season_app_factory(invite_code_factory=factory)
    token, _ = api.login_user()
    first = create(api, token)
    assert first["invite_code"] == "K7MQ-XP2R"
    for _ in range(3):
        assert detail(api, token, first["id"])["invite_code"] == "K7MQ-XP2R"
        assert api.invite("K7MQXP2R").status_code == 200
        assert api.invite("k7mq-xp2r").status_code == 200
        listed(api, token)
    clock.advance(SEC)
    create(api, token)
    create(api, token, invite_code="ZZZZ-ZZZZ")
    assert detail(api, token, first["id"])["invite_code"] == "K7MQ-XP2R"
    async with auth_db.connect() as conn:
        stored = (
            await conn.execute(
                text(f"SELECT invite_code FROM {SEASONS} WHERE id = :id"),  # noqa: S608
                {"id": uuid.UUID(first["id"])},
            )
        ).scalar_one()
    assert stored == "K7MQXP2R"


# ---------------------------------------------------------------- 번호가 새지 않는다


def test_no_season_response_contains_the_owners_phone_or_masked_phone(api: SeasonApi) -> None:
    phone = new_phone()
    token, _ = api.login_user(phone)
    season = create(api, token)
    code = season["invite_code"]
    responses = [
        api.create_season(token, season_body(api.clock)),
        api.list_seasons(token),
        api.get_season(token, season["id"]),
        api.get_season(token, str(uuid.uuid4())),
        api.invite(code),
        api.invite(code.lower()),
        api.invite(code, headers={"Authorization": f"Bearer {token}"}),
    ]
    forbidden = [*phone_leak_forms(phone), mask_phone(e164(phone))]
    for r in responses:
        assert r.status_code in (200, 201, 404), r.text
        blob = r.text + "\n" + "\n".join(f"{k}: {v}" for k, v in r.headers.items())
        for f in forbidden:
            assert f not in blob, (r.request.url, f)


# ---------------------------------------------------------------- DB 오류


async def test_a_database_error_while_reading_is_503_unavailable(
    api: SeasonApi, auth_db: Any
) -> None:
    token, _ = api.login_user()
    season = create(api, token)
    async with tables_renamed(auth_db):
        responses = {
            "list": api.list_seasons(token),
            "detail": api.get_season(token, season["id"]),
            "invite": api.invite(season["invite_code"]),
        }
    for name, r in responses.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name


# ---------------------------------------------------------------- 223b907 명확화


@pytest.mark.parametrize("visibility", ["private", "link", "public"])
async def test_detail_and_list_show_the_stored_visibility(
    api: SeasonApi, make: Factory, clock: FakeClock, visibility: str
) -> None:
    token, user_id = api.login_user()
    season = await make.season(owner_of(user_id), visibility=visibility, created_at=clock.now)
    assert detail(api, token, str(season.id))["visibility"] == visibility
    assert [s["visibility"] for s in listed(api, token)] == [visibility]


async def test_private_and_public_seasons_are_listed_for_their_owner_with_api_seasons(
    api: SeasonApi, make: Factory, clock: FakeClock
) -> None:
    token, user_id = api.login_user()
    made = create(api, token)
    private = await make.season(owner_of(user_id), visibility="private", created_at=clock.now - SEC)
    public = await make.season(
        owner_of(user_id), visibility="public", created_at=clock.now - 2 * SEC
    )
    got = [(s["id"], s["visibility"]) for s in listed(api, token)]
    assert got == [(made["id"], "link"), (str(private.id), "private"), (str(public.id), "public")]


@pytest.mark.parametrize(
    "spell",
    [
        pytest.param(lambda u: str(u).upper(), id="uppercase"),
        pytest.param(lambda u: u.hex, id="no-hyphens"),
        pytest.param(lambda u: u.hex.upper(), id="no-hyphens-uppercase"),
        pytest.param(lambda u: "{" + str(u) + "}", id="braces"),
        pytest.param(lambda u: "urn:uuid:" + str(u), id="urn"),
    ],
)
def test_detail_accepts_any_spelling_that_python_uuid_accepts(api: SeasonApi, spell: Any) -> None:
    token, _ = api.login_user()
    other, _ = api.login_user()
    season = create(api, token)
    theirs = create(api, other)
    sid = uuid.UUID(season["id"])
    text_id = spell(sid)
    assert uuid.UUID(text_id) == sid  # 전제: 파이썬 uuid.UUID가 받는 형식
    assert detail(api, token, text_id) == detail(api, token, season["id"])
    # 같은 형식이라도 남의 시즌·없는 시즌은 404다.
    r = api.get_season(token, spell(uuid.UUID(theirs["id"])))
    assert r.status_code == 404, r.text
    assert r.json() == NOT_FOUND
    r = api.get_season(token, spell(uuid.uuid4()))
    assert r.status_code == 404, r.text
    assert r.json() == NOT_FOUND
