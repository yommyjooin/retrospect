"""계약: `docs/architecture/contracts/seasons.md` "`PUT /seasons/{season_id}/visibility` (#172,
시즌 관리 "누가" 줄)", "경계와 오류"("누가" 바꾸기).

검사 순서(앞 단계에서 걸리면 뒤는 보지 않는다):
1 인증 401 → 2 404 not_found(`reveal-at`과 같은 규칙) → 3 공개 409 season_revealed →
4 본문 JSON 객체 아님 400 invalid_body → 5 `visibility`가 "link"·"private"가 아님 400
invalid_visibility → 6 "private"로 바꾸는데 주인 아닌 계정의 답 행이 있으면 409 others_answered
(지금 저장된 값이 이미 "private"이면 이 검사를 하지 않는다).

- 성공: `200 {"season": SeasonDetail}`. `visibility`만 바뀐다. `invite_code`는 그대로.
- "private"가 된 뒤 `GET /invites/{code}`는 404. "link"로 되돌리면 같은 코드가 다시 열린다.
- 실패한 요청은 아무것도 바꾸지 않는다. 성공 요청 쿼리 수 6 이하(#280에서 5 → 6).
동시성은 `test_season_settings_races.py`.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import Factory, FakeClock, dump_database, tables_renamed
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_settings import (
    SettingsWorld,
    assert_error,
    assert_unauthorized,
    make_world,
    season_ok,
    stored_season,
    without,
)
from tests.acceptance.support_visible import force_private
from tests.acceptance.support_web import WebApi, assert_forbidden

US = timedelta(microseconds=1)
DAY = timedelta(days=1)
CAP_VISIBILITY = 6  # #280: 5 → 6
PRIVATE = {"visibility": "private"}


@pytest.fixture
def sw(aapi: AnswerApi) -> SettingsWorld:
    return make_world(aapi)


def to(aapi: AnswerApi, sw: SettingsWorld, value: str, token: str | None = None) -> Any:
    return aapi.put_visibility(token or sw.owner.token, sw.id, {"visibility": value})


def guest(aapi: AnswerApi, name: str = "손님") -> Any:
    return aapi.person(f"{name}{uuid.uuid4().hex[:6]}")


def stored_visibility(aapi: AnswerApi, sw: SettingsWorld) -> str:
    r = aapi.get_season(sw.owner.token, sw.id)
    assert r.status_code == 200, r.text
    value: str = r.json()["season"]["visibility"]
    return value


# ---------------------------------------------------------------- 성공


async def test_a_link_season_without_answers_becomes_private(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    before = await stored_season(auth_db, sw.id)
    season = season_ok(to(aapi, sw, "private"))
    assert season["visibility"] == "private"
    assert season["invite_code"] == sw.code
    assert without(season, {"visibility"}) == without(sw.season, {"visibility"})
    after = await stored_season(auth_db, sw.id)
    assert {k for k in before if before[k] != after[k]} == {"visibility"}
    assert after["visibility"] == "private"


def test_a_link_season_with_only_the_owners_answers_becomes_private(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    aapi.answer(sw.owner, sw.code, sw.q_before, "내 답만 있다")
    season = season_ok(to(aapi, sw, "private"))
    assert season["visibility"] == "private"
    assert stored_visibility(aapi, sw) == "private"


def test_another_accounts_answer_makes_private_409_others_answered(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    aapi.answer(sw.owner, sw.code, sw.q_before, "내 답")
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "남의 답 하나")
    assert_error(to(aapi, sw, "private"), 409, "others_answered")
    assert stored_visibility(aapi, sw) == "link"
    assert aapi.invite(sw.code).status_code == 200


async def test_after_the_other_answer_is_deleted_private_succeeds(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    g = guest(aapi)
    item = aapi.answer(g, sw.code, sw.q_before, "곧 지울 답")
    assert_error(to(aapi, sw, "private"), 409, "others_answered")
    await force_private(auth_db, item["id"])  # 하나뿐인 보이는 답은 지울 수 없다(12-15 #420)
    r = aapi.delete_answer(g.token, item["id"])
    assert r.status_code == 204, r.text
    assert season_ok(to(aapi, sw, "private"))["visibility"] == "private"


async def test_one_other_answer_row_on_any_question_counts(
    aapi: AnswerApi, make: Factory, sw: SettingsWorld
) -> None:
    from app.db.models import Question

    async with make.sessionmaker() as s:
        q_after = await s.get(Question, uuid.UUID(sw.q_after))
    # 공개 뒤 질문의 남의 답 행(계약 밖에서 직접 넣는다): 행이면 센다.
    await make.answer(q_after, nickname="남")
    assert_error(to(aapi, sw, "private"), 409, "others_answered")


async def test_when_already_private_the_others_answered_check_is_skipped(
    aapi: AnswerApi, make: Factory
) -> None:
    owner = aapi.person(f"주인{uuid.uuid4().hex[:6]}")
    season = await make.season(
        SimpleNamespace(id=uuid.UUID(owner.user_id)),
        visibility="private",
        reveal_at=aapi.clock() + timedelta(days=3),
    )
    q = await make.question(season)
    await make.answer(q, nickname="남")  # 남의 답 행이 있는 혼자 시즌(직접 만든 상태)
    r = aapi.put_visibility(owner.token, str(season.id), PRIVATE)
    assert season_ok(r)["visibility"] == "private"


def test_private_back_to_link_succeeds_and_the_same_code_opens_again(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    season_ok(to(aapi, sw, "private"))
    assert_error(aapi.invite(sw.code), 404, "not_found")
    back = season_ok(to(aapi, sw, "link"))
    assert back["visibility"] == "link"
    assert back["invite_code"] == sw.code
    r = aapi.invite(sw.code)
    assert r.status_code == 200, r.text
    assert r.json()["season"]["invite_code"] == sw.code


def test_link_to_link_is_200_and_changes_nothing(aapi: AnswerApi, sw: SettingsWorld) -> None:
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "남의 답이 있어도 link는 된다")
    season = season_ok(to(aapi, sw, "link"))

    def before_280(s: dict[str, Any]) -> dict[str, Any]:
        # #280에서 더한 값(남의 답·답 있는 질문 표시)은 답을 걸었으니 바뀐다. 그 밖은 그대로다.
        out = {k: v for k, v in s.items() if k != "others_answered"}
        out["questions"] = [
            {k: v for k, v in q.items() if k != "has_answers"} for q in s["questions"]
        ]
        return out

    assert before_280(season) == before_280(sw.season)


def test_private_to_link_is_allowed_with_other_answers_check_irrelevant(
    aapi: AnswerApi,
) -> None:
    sw = make_world(aapi, visibility="private")
    aapi.answer(sw.owner, sw.code, sw.q_before, "혼자 시즌의 내 답")
    assert season_ok(to(aapi, sw, "link"))["visibility"] == "link"
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "이제 링크 시즌")
    assert_error(to(aapi, sw, "private"), 409, "others_answered")


def test_other_keys_in_the_body_are_ignored(aapi: AnswerApi, sw: SettingsWorld) -> None:
    body = {
        "visibility": "private",
        "reveal_at": (aapi.clock() + timedelta(days=100)).isoformat(),
        "title": "바꾼 제목",
        "invite_code": "ZZZZ-ZZZZ",
        "question_set": "year_end",
    }
    season = season_ok(aapi.put_visibility(sw.owner.token, sw.id, body))
    assert without(season, {"visibility"}) == without(sw.season, {"visibility"})


# ---------------------------------------------------------------- private 뒤 초대 경로


def test_after_private_the_invite_and_others_invite_paths_are_404(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    aapi.answer(sw.owner, sw.code, sw.q_before, "내 답")
    season_ok(to(aapi, sw, "private"))
    g = guest(aapi)
    for code in (sw.code, sw.code.replace("-", "").lower()):
        assert_error(aapi.invite(code), 404, "not_found")
        assert_error(aapi.summary(g.token, code), 404, "not_found")
        assert_error(aapi.answers_page(g.token, code), 404, "not_found")
        r = aapi.post_answer(g.token, code, {"question_id": sw.q_before, "body": "x"})
        assert_error(r, 404, "not_found")
    # 주인은 그대로 연다(혼자 시즌의 초대 코드 경로).
    assert aapi.summary(sw.owner.token, sw.code).status_code == 200


# ---------------------------------------------------------------- 3 공개 경계


def test_one_microsecond_before_reveal_private_succeeds(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    clock.set(sw.reveal_at - US)
    assert season_ok(to(aapi, sw, "private"))["visibility"] == "private"
    assert season_ok(to(aapi, sw, "link"))["visibility"] == "link"


@pytest.mark.parametrize("value", ["private", "link"])
def test_at_reveal_at_any_change_is_409_season_revealed(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld, value: str
) -> None:
    clock.set(sw.reveal_at)
    assert_error(to(aapi, sw, value), 409, "season_revealed")
    clock.set(sw.reveal_at + timedelta(days=3))
    assert_error(to(aapi, sw, value), 409, "season_revealed")
    assert stored_visibility(aapi, sw) == "link"


def test_a_revealed_private_season_cannot_go_back_to_link(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    sw = make_world(aapi, visibility="private")
    clock.set(sw.reveal_at)
    assert_error(to(aapi, sw, "link"), 409, "season_revealed")


def test_season_revealed_comes_before_others_answered_and_the_body(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "남의 답")
    clock.set(sw.reveal_at)
    assert_error(to(aapi, sw, "private"), 409, "season_revealed")
    assert_error(aapi.put_visibility_raw(sw.owner.token, sw.id, b"{"), 409, "season_revealed")
    assert_error(to(aapi, sw, "public"), 409, "season_revealed")


# ---------------------------------------------------------------- 4·5 본문


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{", id="broken-json"),
        pytest.param(b"", id="empty"),
        pytest.param(b"[]", id="array"),
        pytest.param(b'"private"', id="string"),
        pytest.param(b"null", id="null"),
        pytest.param(b"1", id="number"),
    ],
)
def test_a_body_that_is_not_a_json_object_is_invalid_body(
    aapi: AnswerApi, sw: SettingsWorld, content: bytes
) -> None:
    assert_error(aapi.put_visibility_raw(sw.owner.token, sw.id, content), 400, "invalid_body")


@pytest.mark.parametrize(
    "body",
    [
        pytest.param({}, id="missing"),
        pytest.param({"visibility": None}, id="null"),
        pytest.param({"visibility": "public"}, id="public"),
        pytest.param({"visibility": "PRIVATE"}, id="upper-private"),
        pytest.param({"visibility": "Link"}, id="capital-link"),
        pytest.param({"visibility": " private"}, id="padded"),
        pytest.param({"visibility": ""}, id="empty"),
        pytest.param({"visibility": 1}, id="int"),
        pytest.param({"visibility": True}, id="bool"),
        pytest.param({"visibility": ["private"]}, id="list"),
        pytest.param({"Visibility": "private"}, id="other-key"),
    ],
)
def test_anything_but_link_or_private_is_invalid_visibility(
    aapi: AnswerApi, sw: SettingsWorld, body: dict[str, Any]
) -> None:
    assert_error(aapi.put_visibility(sw.owner.token, sw.id, body), 400, "invalid_visibility")
    assert stored_visibility(aapi, sw) == "link"


def test_invalid_visibility_comes_before_others_answered(
    aapi: AnswerApi, sw: SettingsWorld
) -> None:
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "남의 답")
    assert_error(to(aapi, sw, "public"), 400, "invalid_visibility")
    assert_error(aapi.put_visibility_raw(sw.owner.token, sw.id, b"[]"), 400, "invalid_body")


# ---------------------------------------------------------------- 2 404


@pytest.mark.parametrize(
    "target",
    [
        pytest.param("not-a-uuid", id="not-uuid"),
        pytest.param("123", id="digits"),
        pytest.param("missing", id="missing"),
    ],
)
def test_a_non_uuid_or_missing_season_is_404(
    aapi: AnswerApi, sw: SettingsWorld, target: str
) -> None:
    sid = str(uuid.uuid4()) if target == "missing" else target
    assert_error(aapi.put_visibility(sw.owner.token, sid, PRIVATE), 404, "not_found")


async def test_another_accounts_season_is_404_even_for_a_participant(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "참여자")
    before = await stored_season(auth_db, sw.id)
    for value in ("private", "link", "public"):
        assert_error(to(aapi, sw, value, token=g.token), 404, "not_found")
    assert_error(aapi.put_visibility_raw(g.token, sw.id, b"{"), 404, "not_found")
    assert await stored_season(auth_db, sw.id) == before


async def test_an_ownerless_season_is_404(aapi: AnswerApi, make: Factory) -> None:
    me = guest(aapi, "나")
    season = await make.season(SimpleNamespace(id=None), reveal_at=aapi.clock() + DAY)
    assert_error(aapi.put_visibility(me.token, str(season.id), PRIVATE), 404, "not_found")


def test_404_comes_before_season_revealed(
    aapi: AnswerApi, clock: FakeClock, sw: SettingsWorld
) -> None:
    g = guest(aapi)
    clock.set(sw.reveal_at)
    g = aapi.relogin(g)
    assert_error(to(aapi, sw, "private", token=g.token), 404, "not_found")


# ---------------------------------------------------------------- 1 인증과 naive clock


def test_without_a_valid_login_the_change_is_401(aapi: AnswerApi, sw: SettingsWorld) -> None:
    for sid in (sw.id, "not-a-uuid", str(uuid.uuid4())):
        assert_unauthorized(aapi.put_visibility(None, sid, PRIVATE))
        assert_unauthorized(aapi.put_visibility(None, sid, PRIVATE, authorization="Basic eDp5"))
        assert_unauthorized(aapi.put_visibility("unknownTokenUnknownToken0123", sid, PRIVATE))
        assert_unauthorized(aapi.put_visibility_raw(None, sid, b"{"))
    assert stored_visibility(aapi, sw) == "link"


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_with_a_naive_clock_it_is_401_without_bearer_and_503_with_any_token(
    answer_app_factory: AnswerAppFactory, sw: SettingsWorld, auth_db: Any
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    for authorization in (None, "Basic eDp5", "Bearer"):
        assert_unauthorized(naive.put_visibility(None, sw.id, PRIVATE, authorization=authorization))
    before = await stored_season(auth_db, sw.id)
    for token in (sw.owner.token, "unknownTokenUnknownToken0123"):
        for r in (
            naive.put_visibility(token, sw.id, PRIVATE),
            naive.put_visibility(token, "not-a-uuid", PRIVATE),
            naive.put_visibility(token, sw.id, {"visibility": "public"}),
            naive.put_visibility_raw(token, sw.id, b"{"),
        ):
            assert_error(r, 503, "unavailable")
    assert await stored_season(auth_db, sw.id) == before


# ---------------------------------------------------------------- 실패·DB 오류·쿼리 수


async def test_failed_changes_leave_the_database_unchanged(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    g = guest(aapi)
    aapi.answer(g, sw.code, sw.q_before, "남의 답")
    before = await dump_database(auth_db)
    for r in (
        to(aapi, sw, "private"),
        to(aapi, sw, "public"),
        aapi.put_visibility_raw(sw.owner.token, sw.id, b"["),
        to(aapi, sw, "private", token=g.token),
    ):
        assert r.status_code in (400, 404, 409), r.text
    assert await dump_database(auth_db) == before


async def test_a_database_error_during_the_change_is_503(
    aapi: AnswerApi, sw: SettingsWorld, auth_db: Any
) -> None:
    async with tables_renamed(auth_db):
        r = to(aapi, sw, "private")
    assert_error(r, 503, "unavailable")
    assert stored_visibility(aapi, sw) == "link"


@pytest.mark.parametrize("n_owner_answers", [0, 2], ids=["no-answers", "owner-answers"])
def test_a_successful_change_takes_at_most_6_queries(aapi: AnswerApi, n_owner_answers: int) -> None:
    owner = aapi.person(f"주인{uuid.uuid4().hex[:6]}")
    season = aapi.new_season(owner, ["하나", "둘", "셋"])
    for q in season["questions"][:n_owner_answers]:
        aapi.answer(owner, season["invite_code"], q["id"], "내 답")
    for value in ("private", "private", "link", "link"):
        with count_queries() as captured:
            r = aapi.put_visibility(owner.token, season["id"], {"visibility": value})
        assert r.status_code == 200, (value, r.text)
        assert len(captured) <= CAP_VISIBILITY, "\n---\n".join(c.statement for c in captured)


# ---------------------------------------------------------------- 웹 세션


def test_a_cookie_change_with_a_foreign_origin_is_403_and_changes_nothing(web: WebApi) -> None:
    owner = web.web_login(nickname=f"주인{uuid.uuid4().hex[:6]}")
    season = web.new_season(owner)
    path = f"/seasons/{season['id']}/visibility"
    assert_forbidden(web.send("PUT", path, cookie=owner.token, json=PRIVATE, origin="https://e.x"))
    assert_forbidden(web.send("PUT", path, cookie=owner.token, json=PRIVATE, x_client=None))
    assert_forbidden(
        web.send("PUT", "/seasons/x/visibility", cookie=owner.token, content=b"{", origin=None)
    )
    assert web.invite(season["invite_code"]).status_code == 200
    r = web.send("PUT", path, cookie=owner.token, json=PRIVATE)
    assert r.status_code == 200, r.text
    assert r.json()["season"]["visibility"] == "private"


def test_the_change_response_is_not_cached(aapi: AnswerApi, sw: SettingsWorld) -> None:
    r = to(aapi, sw, "link")
    assert r.status_code == 200, r.text
    assert r.headers.get("cache-control") == "no-store", r.headers
