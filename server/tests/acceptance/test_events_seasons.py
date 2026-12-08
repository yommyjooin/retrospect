"""계약: `contracts/events-and-logs.md` "행동 이벤트": `season_created`, `invite_opened`,
`contracts/seasons.md`(#80 변경: `GET /invites/{code}`의 `clock`·자격 증명은 이벤트 값에만),
`contracts/auth.md`(#80 변경: `GET /invites/{code}`는 자격 증명이 있는지만 본다).

- `season_created`: `POST /seasons` `201`에서 하나, `season_id`는 응답의 시즌 id.
- `invite_opened`: `GET /invites/{code}` `200`에서 하나. `season_id`, `season_phase`(그 요청의
  `clock()`이 `reveal_at`보다 앞이면 `before_reveal`, 같거나 뒤면 `after_reveal`), `signed_in`
  (`Authorization` 헤더가 있거나 `__Host-session` 쿠키가 있으면 값과 상관없이 `true`).
  세션을 조회하지 않는다(쿼리 수가 같다).
- (#137) 형식이 맞는 코드로 시즌을 찾은 뒤 `clock()`이 naive거나 예외를 올리면 응답은
  `503 {"error": "unavailable"}`이고 `invite_opened` 줄은 남지 않는다.
- (#137) 공개 전 공개일 질문 문장 가리기와 `season_phase`는 같은 `clock()` 값을 쓴다.
- 형식이 틀린·없는·`private` 코드의 `404`, DB 오류 `503`, `ORIGIN_SECRET` `404`에는 없다.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import (
    CodeFactory,
    Factory,
    FakeClock,
    assert_invite_season,
    instant,
    random_invite_code,
    season_body,
    tables_renamed,
)
from tests.acceptance.support_answers import ONE_US, capture_app_sql
from tests.acceptance.support_errors import RaisingClock
from tests.acceptance.support_lines import (
    EVENT_BASE_KEYS,
    LogsAppFactory,
    assert_no_events,
    assert_one_event,
    capture_lines,
)
from tests.acceptance.support_origin_secret import guard, new_secret
from tests.acceptance.support_web import SESSION_COOKIE, WebApi

# ---------------------------------------------------------------- season_created


def test_season_create_201_leaves_one_season_created_with_the_new_season_id(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory(k_revision="rev-season")
    owner = w.person("주인")
    w.new_season(owner)  # 다른 시즌이 있어도 새 시즌 id여야 한다
    with capture_lines() as cap:
        r = w.create_season(owner.token, season_body(w.clock))
    assert r.status_code == 201, r.text
    e = assert_one_event(cap, "season_created")
    assert set(e) == EVENT_BASE_KEYS | {"season_id"}
    assert e["season_id"] == r.json()["season"]["id"]
    assert (e["platform"], e["server_build"]) == ("other", "rev-season")


def test_season_create_by_cookie_has_platform_web(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    p = w.web_login(nickname="웹주인")
    with capture_lines() as cap:
        r = w.send("POST", "/seasons", cookie=p.token, json=season_body(w.clock))
    assert r.status_code == 201, r.text
    e = assert_one_event(cap, "season_created")
    assert (e["platform"], e["season_id"]) == ("web", r.json()["season"]["id"])


@pytest.mark.parametrize("case", ["bad_body_400", "no_token_401", "csrf_403"])
def test_season_create_that_is_not_201_leaves_no_event(
    logs_app_factory: LogsAppFactory, case: str
) -> None:
    w = logs_app_factory()
    p = w.web_login(nickname="주인")
    with capture_lines() as cap:
        if case == "bad_body_400":
            r = w.create_raw(p.token, b"[]")
            expected = 400
        elif case == "no_token_401":
            r = w.create_season(None, season_body(w.clock))
            expected = 401
        else:
            r = w.send("POST", "/seasons", cookie=p.token, origin=None, json=season_body(w.clock))
            expected = 403
    assert r.status_code == expected, r.text
    assert_no_events(cap)


def test_season_create_503_from_a_failing_code_factory_leaves_no_event(
    logs_app_factory: LogsAppFactory,
) -> None:
    def explode() -> str:
        raise RuntimeError("factory broke")

    w = logs_app_factory(
        invite_code_factory=CodeFactory(then=explode), raise_server_exceptions=False
    )
    owner = w.person("주인")
    with capture_lines() as cap:
        r = w.create_season(owner.token, season_body(w.clock))
    assert r.status_code == 503, r.text
    assert_no_events(cap)


# ---------------------------------------------------------------- invite_opened


def opened(w: WebApi, path_code: str, headers: dict[str, str] | None = None) -> dict[str, Any]:
    w.client.cookies.clear()
    with capture_lines() as cap:
        r = w.client.get(f"/invites/{path_code}", headers=headers or {})
    assert r.status_code == 200, r.text
    assert_invite_season(r.json()["season"])
    e = assert_one_event(cap, "invite_opened")
    assert set(e) == EVENT_BASE_KEYS | {"season_id", "season_phase", "signed_in"}
    return e


def test_invite_200_leaves_one_invite_opened_with_that_seasons_id(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory(k_revision="rev-inv")
    owner = w.person("주인")
    first = w.new_season(owner)
    second = w.new_season(owner)
    for season in (first, second):
        code = season["invite_code"]
        for form in (code, code.lower(), code.replace("-", "")):
            e = opened(w, form)
            assert e["season_id"] == season["id"]
            assert (e["platform"], e["server_build"]) == ("other", "rev-inv")
            assert e["season_phase"] == "before_reveal"


def test_invite_opened_by_a_web_request_has_platform_web(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    code = w.new_season(w.person("주인"))["invite_code"]
    e = opened(w, code, {"X-Client": "web"})
    assert e["platform"] == "web"


@pytest.mark.parametrize(
    ("make_headers", "signed_in"),
    [
        ("none", False),
        ("bearer_valid", True),
        ("bearer_wrong", True),
        ("authorization_other_scheme", True),
        ("authorization_empty", True),
        ("cookie_valid", True),
        ("cookie_empty", True),
        ("cookie_unknown_value", True),
        ("other_cookie_only", False),
    ],
)
def test_invite_opened_signed_in_only_looks_at_whether_credentials_are_present(
    logs_app_factory: LogsAppFactory, make_headers: str, signed_in: bool
) -> None:
    w = logs_app_factory()
    owner = w.person("주인")
    code = w.new_season(owner)["invite_code"]
    headers = {
        "none": {},
        "bearer_valid": {"Authorization": f"Bearer {owner.token}"},
        "bearer_wrong": {"Authorization": "Bearer not-a-real-token"},
        "authorization_other_scheme": {"Authorization": "Basic Zm9vOmJhcg=="},
        "authorization_empty": {"Authorization": ""},
        "cookie_valid": {"Cookie": f"{SESSION_COOKIE}={owner.token}"},
        "cookie_empty": {"Cookie": f"{SESSION_COOKIE}="},
        "cookie_unknown_value": {"Cookie": f"{SESSION_COOKIE}=expired-or-unknown"},
        "other_cookie_only": {"Cookie": "theme=dark"},
    }[make_headers]
    e = opened(w, code, headers)
    assert e["signed_in"] is signed_in


def test_invite_with_credentials_runs_no_more_queries_than_without(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    owner = w.person("주인")
    code = w.new_season(owner)["invite_code"]
    counts = []
    for headers in (
        {},
        {"Authorization": f"Bearer {owner.token}"},
        {"Cookie": f"{SESSION_COOKIE}={owner.token}"},
    ):
        w.client.cookies.clear()
        with capture_app_sql() as captured:
            r = w.client.get(f"/invites/{code}", headers=headers)
        assert r.status_code == 200
        counts.append(len(captured))
    assert counts[1] == counts[0] and counts[2] == counts[0], counts


def test_invite_opened_phase_is_before_reveal_one_microsecond_before_and_after_at_reveal(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    season = w.new_season(w.person("주인"))
    reveal = instant(season["reveal_at"])
    code = season["invite_code"]
    w.clock.set(reveal - ONE_US)
    assert opened(w, code)["season_phase"] == "before_reveal"
    w.clock.set(reveal)
    assert opened(w, code)["season_phase"] == "after_reveal"
    w.clock.set(reveal + ONE_US)
    assert opened(w, code)["season_phase"] == "after_reveal"


class SteppingClock(FakeClock):
    """`steps`가 있으면 부를 때마다 앞에서 하나씩 꺼내 준다. 마지막 값은 남겨 두고 계속 준다.

    `steps`가 비어 있으면 `now`를 준다(시즌 만들기 등 준비용).
    """

    def __init__(self) -> None:
        super().__init__()
        self.steps: list[datetime] = []

    def __call__(self) -> datetime:
        if not self.steps:
            return self.now
        if len(self.steps) == 1:
            return self.steps[0]
        return self.steps.pop(0)


@pytest.mark.parametrize(
    "order",
    ["1us_before_then_reveal", "reveal_then_1us_before"],
)
def test_invite_hides_after_reveal_question_text_with_the_same_clock_value_as_season_phase(
    logs_app_factory: LogsAppFactory, order: str
) -> None:
    """#137: `GET /invites/{code}`는 `invite_opened`의 `season_phase`와 같은 `clock()` 값으로
    공개 전 공개일 질문 문장을 가린다. 부를 때마다 값이 바뀌는 시계에서도 두 판정이 엇갈리지 않는다.
    """
    clock = SteppingClock()
    w = logs_app_factory(app_clock=clock)
    after_q = "공개일에 열릴 질문은?"
    before_q = "지금 쓰는 질문은?"
    season = w.new_season(
        w.person("주인"),
        [{"text": after_q, "answer_phase": "after_reveal"}, before_q],
    )
    reveal = instant(season["reveal_at"])
    code = season["invite_code"]
    first, then = reveal - ONE_US, reveal
    if order == "reveal_then_1us_before":
        first, then = then, first
    clock.steps = [first, then]
    try:
        w.client.cookies.clear()
        with capture_lines() as cap:
            r = w.client.get(f"/invites/{code}")
    finally:
        clock.steps = []
    assert r.status_code == 200, r.text
    got = r.json()["season"]
    assert_invite_season(got)
    texts = {q["answer_phase"]: q["text"] for q in got["questions"]}
    assert texts["before_reveal"] == before_q
    assert texts["after_reveal"] in (None, after_q), texts
    e = assert_one_event(cap, "invite_opened")
    assert e["season_id"] == season["id"]
    expected_phase = "before_reveal" if texts["after_reveal"] is None else "after_reveal"
    assert e["season_phase"] == expected_phase, (order, texts, e)


def test_invite_with_a_naive_clock_is_503_and_leaves_no_invite_opened(
    logs_app_factory: LogsAppFactory,
) -> None:
    """#137: 공개 전 공개일 질문 숨기기에 시각이 필요하다. naive면 `503`이고 줄이 없다."""
    w = logs_app_factory()
    code = w.new_season(w.person("주인"))["invite_code"]
    w.clock.set(datetime(2031, 3, 20, 12, 0, 0))  # noqa: DTZ001 - 일부러 naive
    with capture_lines() as cap:
        r = w.client.get(f"/invites/{code}")
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    assert_no_events(cap)


def test_invite_with_a_raising_clock_is_503_and_leaves_no_invite_opened(
    logs_app_factory: LogsAppFactory,
) -> None:
    clock = RaisingClock()
    w = logs_app_factory(app_clock=clock, raise_server_exceptions=False)
    code = w.new_season(w.person("주인"))["invite_code"]
    clock.exc = RuntimeError("clock broke")
    try:
        with capture_lines() as cap:
            r = w.client.get(f"/invites/{code}")
    finally:
        clock.exc = None
    assert r.status_code == 503, r.text
    assert r.json() == {"error": "unavailable"}
    assert_no_events(cap)
    with capture_lines() as cap:
        ok = w.client.get(f"/invites/{code}")
    assert ok.status_code == 200, ok.text
    assert_invite_season(ok.json()["season"])
    assert_one_event(cap, "invite_opened")


async def test_invite_404_for_malformed_missing_and_private_codes_leaves_no_event(
    logs_app_factory: LogsAppFactory, make: Factory
) -> None:
    w = logs_app_factory()
    w.new_season(w.person("주인"))
    private = await make.season(visibility="private")
    missing = random_invite_code()
    for path in ("!!bad!!", missing, private.invite_code):
        with capture_lines() as cap:
            r = w.client.get(f"/invites/{path}")
        assert r.status_code == 404, (path, r.text)
        assert_no_events(cap)


async def test_invite_db_error_503_leaves_no_event(
    logs_app_factory: LogsAppFactory, auth_db: Any
) -> None:
    w = logs_app_factory()
    code = w.new_season(w.person("주인"))["invite_code"]
    async with tables_renamed(auth_db):
        with capture_lines() as cap:
            r = w.client.get(f"/invites/{code}")
    assert r.status_code == 503, r.text
    assert_no_events(cap)


def test_invite_blocked_by_origin_secret_leaves_no_event(logs_app_factory: LogsAppFactory) -> None:
    secret = new_secret()
    w = logs_app_factory(origin_secret=secret)
    g = guard(w, secret)
    code = w.new_season(w.person("주인"))["invite_code"]
    with capture_lines() as cap:
        r = g.call("GET", f"/invites/{code}", secret="wrong-secret")
    assert r.status_code == 404, r.text
    assert_no_events(cap)
    with capture_lines() as cap:
        ok = g.call("GET", f"/invites/{code}", secret=secret)
    assert ok.status_code == 200
    assert_one_event(cap, "invite_opened")
