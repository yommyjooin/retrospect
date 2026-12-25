"""계약: `docs/architecture/contracts/seasons.md` "`GET /season-options` (#172)".

- 인증 필요 없음. `Authorization` 헤더·세션 쿠키가 있어도 무시(틀린 토큰이어도 401이 아니다).
- DB를 쓰지 않고 `clock`을 쓰지 않는다. DB 엔진·`PhoneCrypto`가 준비되지 않았어도 200.
- 본문은 정확히 계약 표 그대로(키·순서·문장). 쿼리 수 0.
- 모든 문장은 `POST /seasons`의 질문 규칙을 지키고, 웹이 그대로 보내면 시즌이 만들어진다.
- #295(Q-295d): `questions` 항목은 정확히 `{"text", "zone"}` 객체다. 구역은 계약 "세트 질문의
  구역"(year_end 1-5 past, 6-8 present, 9-12 future(#768) /
  relationship 1-3 past, 4-5 present, 6 future).
  구역 순위는 줄지 않는다. `reveal_question`은 그대로 문자열이다.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime
from typing import Any

import pytest

# isort: split
from tests.acceptance.support import (
    SERVER_DIR,
    SeasonApi,
    SeasonAppFactory,
    assert_season_detail,
    new_mac_keyset,
    season_body,
    tables_renamed,
)
from tests.acceptance.support_lists import count_queries
from tests.acceptance.support_web import ORIGIN, WebApi

YEAR_END_QUESTIONS = [
    {"text": "올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?", "zone": "past"},
    {"text": "작년의 나라면 안 했을 일, 올해 해 본 것은?", "zone": "past"},
    {"text": "올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?", "zone": "past"},
    {
        "text": "함께한 사람 가운데 한 사람을 떠올린다면, "
        "그 사람이 성장했다고 느꼈던 부분과 이유는?",
        "zone": "past",
    },
    {"text": "우리가 함께했던 시간 중 가장 좋았던 것은?", "zone": "past"},
    {"text": "요즘 하루 중 기다려지는 일이 있나요?", "zone": "present"},
    {
        "text": "1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?",
        "zone": "present",
    },
    {"text": "올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?", "zone": "present"},
    {"text": "내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?", "zone": "future"},
    {"text": "내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?", "zone": "future"},
    {
        "text": "내년에 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!",
        "zone": "future",
    },
    {"text": "내년 목표는?", "zone": "future"},
]
RELATIONSHIP_QUESTIONS = [
    {"text": "누군가와 함께라서 더 맛있던 음식은?", "zone": "past"},
    {"text": "최근 누군가의 이야기에서 배운 것은?", "zone": "past"},
    {"text": "누군가에게 고마웠던 작은 일은?", "zone": "past"},
    {"text": "요즘 누군가와 자주 나누는 이야기는?", "zone": "present"},
    {"text": "사람들이 나를 떠올릴 때 같이 떠오를 물건은?", "zone": "present"},
    {"text": "곁에 있는 사람과 같이 가 보고 싶은 곳은?", "zone": "future"},
]
ZONE_RANK = {"past": 0, "present": 1, "future": 2}

EXPECTED: dict[str, Any] = {
    "question_sets": [
        {
            "key": "year_end",
            "available": True,
            "questions": YEAR_END_QUESTIONS,
            "reveal_question": "지금 이 답들을 읽는 기분은?",
        },
        {
            "key": "n_day_challenge",
            "available": False,
            "questions": [],
            "reveal_question": None,
        },
        {
            "key": "relationship",
            "available": True,
            "questions": RELATIONSHIP_QUESTIONS,
            "reveal_question": "이 답들을 읽고 새로 알게 된 것은?",
        },
        {
            "key": "custom",
            "available": True,
            "questions": [],
            "reveal_question": "지금 이 답들을 읽는 기분은?",
        },
    ],
    "default_reveal_time": "19:00",
    "time_zone": "Asia/Seoul",
}


def options_ok(api: SeasonApi, headers: dict[str, str] | None = None) -> dict[str, Any]:
    r = api.season_options(headers=headers)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    return body


def test_season_options_body_is_exactly_the_contract_table(api: SeasonApi) -> None:
    assert options_ok(api) == EXPECTED


def test_season_options_keys_and_types_are_exactly_these(api: SeasonApi) -> None:
    body = options_ok(api)
    assert set(body) == {"question_sets", "default_reveal_time", "time_zone"}
    assert [s["key"] for s in body["question_sets"]] == [
        "year_end",
        "n_day_challenge",
        "relationship",
        "custom",
    ]
    for item in body["question_sets"]:
        assert set(item) == {"key", "available", "questions", "reveal_question"}, item
        assert type(item["available"]) is bool
        assert isinstance(item["questions"], list)
        for q in item["questions"]:
            assert isinstance(q, dict) and set(q) == {"text", "zone"}, q
            assert isinstance(q["text"], str), q
            assert q["zone"] in ZONE_RANK, q
        assert item["reveal_question"] is None or isinstance(item["reveal_question"], str)


def test_every_option_question_set_has_zones_that_never_go_down(api: SeasonApi) -> None:
    for item in options_ok(api)["question_sets"]:
        ranks = [ZONE_RANK[q["zone"]] for q in item["questions"]]
        assert ranks == sorted(ranks), item["key"]


def test_every_option_sentence_follows_the_season_question_rules(api: SeasonApi) -> None:
    body = options_ok(api)
    for item in body["question_sets"]:
        assert len(item["questions"]) <= 30, item["key"]
        texts = [q["text"] for q in item["questions"]]
        if item["reveal_question"] is not None:
            texts.append(item["reveal_question"])
        for t in texts:
            assert isinstance(t, str)
            assert 1 <= len(t) <= 200, t
            assert t == t.strip(), t
            assert "\x00" not in t
            assert not any(0xD800 <= ord(c) <= 0xDFFF for c in t), t


@pytest.mark.parametrize(
    "headers",
    [
        pytest.param({}, id="none"),
        pytest.param({"Authorization": "Bearer unknownTokenUnknownToken0123"}, id="unknown-bearer"),
        pytest.param({"Authorization": "Basic eDp5"}, id="basic"),
        pytest.param({"Authorization": "Bearer"}, id="bearer-without-token"),
        pytest.param({"Cookie": "__Host-session=unknown-cookie-value"}, id="unknown-cookie"),
    ],
)
def test_season_options_ignore_authentication(api: SeasonApi, headers: dict[str, str]) -> None:
    assert options_ok(api, headers) == EXPECTED


def test_season_options_are_the_same_with_a_valid_login(api: SeasonApi) -> None:
    token, _ = api.login_user()
    assert options_ok(api, {"Authorization": f"Bearer {token}"}) == EXPECTED


def test_season_options_with_a_cookie_and_a_foreign_origin_are_not_403(web: WebApi) -> None:
    p = web.web_login()
    r = web.send("GET", "/season-options", cookie=p.token, origin="https://evil.example")
    assert r.status_code == 200, r.text
    assert r.json() == EXPECTED
    r = web.send("GET", "/season-options", cookie="unknown", origin=ORIGIN)
    assert r.status_code == 200, r.text


def test_season_options_run_no_database_query(api: SeasonApi) -> None:
    api.season_options()  # 첫 요청의 지연 초기화와 상관없이 센다
    with count_queries() as captured:
        r = api.season_options()
    assert r.status_code == 200, r.text
    assert len(captured) == 0, [c.statement for c in captured]


def test_season_options_run_no_database_query_with_a_token(api: SeasonApi) -> None:
    token, _ = api.login_user()
    with count_queries() as captured:
        r = api.season_options(headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert len(captured) == 0, [c.statement for c in captured]


async def test_season_options_are_200_while_the_database_fails(
    api: SeasonApi, auth_db: Any
) -> None:
    async with tables_renamed(auth_db):
        r = api.season_options(headers={"Authorization": "Bearer unknownTokenUnknownToken0123"})
    assert r.status_code == 200, r.text
    assert r.json() == EXPECTED


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


class ExplodingClock:
    def __call__(self) -> datetime:
        raise AssertionError("GET /season-options는 clock을 쓰지 않는다")


def test_season_options_do_not_use_the_clock(season_app_factory: SeasonAppFactory) -> None:
    for c in (NaiveClock(), ExplodingClock()):
        app = season_app_factory(app_clock=c)
        assert options_ok(app) == EXPECTED
        assert options_ok(app, {"Authorization": "Bearer someTokenSomeToken0123"}) == EXPECTED


def test_the_options_can_be_sent_back_as_a_new_season(api: SeasonApi) -> None:
    token, _ = api.login_user()
    for item in options_ok(api)["question_sets"]:
        if not item["available"]:
            continue
        questions: list[Any] = list(item["questions"]) or ["내가 쓴 질문"]
        if item["reveal_question"] is not None:
            questions.append({"text": item["reveal_question"], "answer_phase": "after_reveal"})
        r = api.create_season(
            token, season_body(api.clock, questions=questions, question_set=item["key"])
        )
        assert r.status_code == 201, (item["key"], r.text)
        season = assert_season_detail(r.json()["season"])
        assert season["question_set"] == item["key"]
        texts = [q["text"] for q in season["questions"]]
        # #295: 객체 항목의 구역이 그대로 저장된다(세트를 그대로 보내면 구역 순서 검사를 지난다).
        sent = list(item["questions"])
        got = [
            {"text": q["text"], "zone": q["zone"]}
            for q in season["questions"]
            if q["answer_phase"] == "before_reveal"
        ]
        if sent:
            assert got == sent, item["key"]
        if item["reveal_question"] is not None:
            assert texts[-1] == item["reveal_question"]
            assert season["questions"][-1]["answer_phase"] == "after_reveal"


def test_an_unavailable_question_set_from_the_options_cannot_be_used_to_create(
    api: SeasonApi,
) -> None:
    token, _ = api.login_user()
    unavailable = [s["key"] for s in options_ok(api)["question_sets"] if not s["available"]]
    assert unavailable == ["n_day_challenge"]
    r = api.create_season(token, season_body(api.clock, question_set="n_day_challenge"))
    assert r.status_code == 400, r.text
    assert r.json() == {"error": "invalid_question_set"}


# ---------------------------------------------------------------- 준비 실패에도 200

_CHILD_SCRIPT = """
import importlib, json
from fastapi.testclient import TestClient

create_app = importlib.import_module("app.main").create_app
out = {}
with TestClient(create_app(), raise_server_exceptions=False) as client:
    for name, headers in {
        "plain": {},
        "bearer": {"Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789"},
    }.items():
        r = client.get("/season-options", headers=headers)
        out[name] = {"status": r.status_code, "text": r.text}
    r = client.get("/seasons", headers={"Authorization": "Bearer abcdefghijklmnop"})
    out["seasons"] = {"status": r.status_code, "text": r.text}
    bearer = {"Authorization": "Bearer abcdefghijklmnopqrstuvwxyz0123456789"}
    sid = "00000000-0000-4000-8000-000000000000"
    puts = {
        "reveal": (f"/seasons/{sid}/reveal-at", {"reveal_at": "2099-01-01T00:00:00Z"}, bearer),
        "reveal_no_header": (f"/seasons/{sid}/reveal-at", {"reveal_at": "x"}, {}),
        "reveal_not_uuid": ("/seasons/not-a-uuid/reveal-at", {}, bearer),
        "deadline": (f"/seasons/{sid}/contribute-closes-at", {"contribute_closes_at": 1}, bearer),
        "deadline_no_header": (f"/seasons/{sid}/contribute-closes-at", {}, {}),
        "deadline_not_uuid": ("/seasons/not-a-uuid/contribute-closes-at", [], bearer),
        "visibility": (f"/seasons/{sid}/visibility", {"visibility": "private"}, bearer),
        "visibility_no_header": (f"/seasons/{sid}/visibility", {"visibility": "x"}, {}),
        "visibility_not_uuid": ("/seasons/not-a-uuid/visibility", [], bearer),
    }
    for name, (path, body, headers) in puts.items():
        r = client.put(path, json=body, headers=headers)
        out[name] = {"status": r.status_code, "text": r.text}
print("RESULT:" + json.dumps(out))
"""

UNREADY_ENVS: dict[str, dict[str, str | None]] = {
    "broken-aead-keyset": {"PHONE_AEAD_KEYSET": "{not json"},
    "mac-keyset-in-aead-slot": {"PHONE_AEAD_KEYSET": new_mac_keyset()},
    "no-keysets": {"PHONE_AEAD_KEYSET": None, "PHONE_MAC_KEYSET": None},
    "bad-database-url": {"DATABASE_URL": "not-a-database-url"},
    "no-database-url": {"DATABASE_URL": None},
    "unreachable-database": {"DATABASE_URL": "postgresql+asyncpg://nobody:pw@127.0.0.1:1/nodb"},
}


def _run_child(changes: dict[str, str | None]) -> dict[str, Any]:
    env = dict(os.environ)
    for key, value in changes.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _CHILD_SCRIPT],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, f"앱 프로세스 실패\nstdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    line = next(ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT:"))
    result: dict[str, Any] = json.loads(line.removeprefix("RESULT:"))
    return result


@pytest.mark.parametrize("changes", list(UNREADY_ENVS.values()), ids=list(UNREADY_ENVS))
def test_season_options_are_200_even_when_startup_could_not_prepare(
    migrated: str, changes: dict[str, str | None]
) -> None:
    result = _run_child(changes)
    for name in ("plain", "bearer"):
        assert result[name]["status"] == 200, (name, result[name])
        assert json.loads(result[name]["text"]) == EXPECTED, name
    # 같은 앱에서 DB를 쓰는 엔드포인트는 503(준비 실패가 실제로 일어났다는 확인).
    assert result["seasons"]["status"] == 503, result["seasons"]


PUT_CALLS = [
    "reveal",
    "reveal_no_header",
    "reveal_not_uuid",
    "deadline",
    "deadline_no_header",
    "deadline_not_uuid",
    "visibility",
    "visibility_no_header",
    "visibility_not_uuid",
]
NOT_READY = {k: v for k, v in UNREADY_ENVS.items() if k != "unreachable-database"}


@pytest.mark.parametrize("changes", list(NOT_READY.values()), ids=list(NOT_READY))
def test_the_two_settings_puts_are_503_first_when_startup_could_not_prepare(
    migrated: str, changes: dict[str, str | None]
) -> None:
    # 계약 "실행 환경": 준비 실패 503은 400/401/404보다 먼저다(`GET /season-options`만 뺀다).
    result = _run_child(changes)
    for name in PUT_CALLS:
        assert result[name]["status"] == 503, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unavailable"}, name


def test_the_two_settings_puts_are_503_with_a_token_and_401_without_when_db_is_unreachable(
    migrated: str,
) -> None:
    result = _run_child(UNREADY_ENVS["unreachable-database"])
    for name in (
        "reveal",
        "reveal_not_uuid",
        "deadline",
        "deadline_not_uuid",
        "visibility",
        "visibility_not_uuid",
    ):
        assert result[name]["status"] == 503, (name, result[name])
    for name in ("reveal_no_header", "deadline_no_header", "visibility_no_header"):
        assert result[name]["status"] == 401, (name, result[name])
        assert json.loads(result[name]["text"]) == {"error": "unauthorized"}, name
