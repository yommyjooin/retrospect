"""계약: `docs/architecture/contracts/answers.md` "공통" (2ab98bc 명확화).

- 인증은 경로의 다른 검사(초대 코드 형식, `answer_id` 형식, 존재 여부)보다 먼저다.
  준비 안 됨 503 → 헤더 없음·형식 틀림 401 → naive `clock` 503 → 세션 조회(DB) 실패 503,
  모르는·만료된 토큰 401 → 그 뒤 엔드포인트별 검사.
- 형식이 맞는 토큰이 있으면 형식이 틀린 초대 코드나 UUID가 아닌 `answer_id`도 naive `clock`이면 503,
  세션 조회 중 DB 오류면 503.
- "DB를 거치지 않고 404"는 초대 코드로 시즌을 찾는 SELECT를 하지 않는다는 뜻이다.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import datetime
from typing import Any

import httpx
import pytest

# isort: split
from app.db.models import Season

# isort: split
from tests.acceptance.support import tables_renamed
from tests.acceptance.support_answers import (
    AnswerApi,
    AnswerAppFactory,
    assert_error,
    assert_unauthorized,
    capture_app_sql,
    is_select,
)

SEASONS = Season.__table__.name
MALFORMED_CODES = ["ZZZZ-ZZZU", "ZZZ", "K7MQ!XP2", "00000000-0000-4000-8000-000000000000"]
NOT_UUIDS = ["not-a-uuid", "1234", "zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz"]

Call = Callable[[AnswerApi, str | None], httpx.Response]


def _summary(code: str) -> Call:
    def call(a: AnswerApi, t: str | None) -> httpx.Response:
        return a.summary(t, code)

    return call


def _list(code: str) -> Call:
    def call(a: AnswerApi, t: str | None) -> httpx.Response:
        return a.answers_page(t, code, limit="0", cursor="", question_id="x")

    return call


def _post(code: str) -> Call:
    def call(a: AnswerApi, t: str | None) -> httpx.Response:
        return a.post_answer(t, code, {"question_id": "x", "body": "답"})

    return call


def _patch(answer_id: str) -> Call:
    def call(a: AnswerApi, t: str | None) -> httpx.Response:
        return a.patch_answer(t, answer_id, {"body": "답"})

    return call


def _delete(answer_id: str) -> Call:
    def call(a: AnswerApi, t: str | None) -> httpx.Response:
        return a.delete_answer(t, answer_id)

    return call


def path_calls() -> dict[str, Call]:
    """경로 검사가 틀린(형식이 틀린 코드, UUID 아닌 answer_id) 요청들."""
    calls: dict[str, Call] = {}
    for code in MALFORMED_CODES:
        calls[f"summary {code}"] = _summary(code)
        calls[f"list {code}"] = _list(code)
        calls[f"post {code}"] = _post(code)
    for aid in NOT_UUIDS:
        calls[f"patch {aid}"] = _patch(aid)
        calls[f"delete {aid}"] = _delete(aid)
    return calls


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


def test_with_a_naive_clock_a_well_formed_token_makes_bad_paths_503_not_404(
    aapi: AnswerApi, answer_app_factory: AnswerAppFactory
) -> None:
    me = aapi.person("나이브경로")
    naive = answer_app_factory(app_clock=NaiveClock())
    for name, call in path_calls().items():
        r = call(naive, me.token)
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
        unknown = call(naive, "unknownTokenUnknownToken0123")
        assert unknown.status_code == 503, (name, unknown.text)


def test_with_a_naive_clock_bad_paths_without_a_bearer_token_are_401(
    answer_app_factory: AnswerAppFactory,
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    for name, call in path_calls().items():
        r = call(naive, None)
        assert r.status_code == 401, (name, r.text)
        assert_unauthorized(r)


def test_an_unknown_token_with_a_bad_path_is_401_not_404(aapi: AnswerApi) -> None:
    for name, call in path_calls().items():
        r = call(aapi, "unknownTokenUnknownToken0123")
        assert r.status_code == 401, (name, r.text)
        assert_unauthorized(r)


async def test_a_database_error_during_the_session_lookup_makes_bad_paths_503_not_404(
    aapi: AnswerApi, auth_db: Any
) -> None:
    me = aapi.person("디비오류경로")
    async with tables_renamed(auth_db):
        responses = {name: call(aapi, me.token) for name, call in path_calls().items()}
        no_header = {name: call(aapi, None) for name, call in path_calls().items()}
    for name, r in responses.items():
        assert r.status_code == 503, (name, r.text)
        assert r.json() == {"error": "unavailable"}, name
    # 헤더가 없으면 DB를 거치기 전에 401이다.
    for name, r in no_header.items():
        assert r.status_code == 401, (name, r.text)
    # 대조군: DB가 돌아오면 같은 요청은 404다.
    for call in path_calls().values():
        assert_error(call(aapi, me.token), 404, "not_found")


def _mentions_seasons_table(statement: str) -> bool:
    return re.search(rf'(?<![\w"])"?{re.escape(SEASONS)}"?(?![\w"])', statement) is not None


def test_seasons_detector_matches_only_the_seasons_table() -> None:
    assert _mentions_seasons_table(f"SELECT {SEASONS}.id FROM {SEASONS} WHERE x")  # noqa: S608
    assert _mentions_seasons_table(f'SELECT 1 FROM "{SEASONS}"')  # noqa: S608
    assert not _mentions_seasons_table("SELECT 1 FROM auth_sessions")
    assert not _mentions_seasons_table(f"SELECT 1 FROM {SEASONS}_archive")  # noqa: S608


@pytest.mark.parametrize("code", MALFORMED_CODES)
@pytest.mark.parametrize("endpoint", ["summary", "list", "post"])
def test_a_malformed_code_is_404_without_a_select_that_looks_up_the_season(
    aapi: AnswerApi, code: str, endpoint: str
) -> None:
    me = aapi.person(f"형식{endpoint}")
    owner = aapi.person("시즌만든이")
    aapi.new_season(owner)  # 시즌이 있어도 형식이 틀린 코드로는 찾지 않는다
    with capture_app_sql() as captured:
        if endpoint == "summary":
            r = aapi.summary(me.token, code)
        elif endpoint == "list":
            r = aapi.answers_page(me.token, code)
        else:
            r = aapi.post_answer(me.token, code, {"question_id": "x", "body": "답"})
    assert_error(r, 404, "not_found")
    selects = [c.statement for c in captured if is_select(c.statement)]
    assert selects, "세션 조회 SELECT가 잡혀야 한다(인증이 먼저)"
    looked_up = [s for s in selects if _mentions_seasons_table(s)]
    assert looked_up == [], f"형식이 틀린 코드인데 시즌을 찾는 SELECT를 함: {looked_up}"


def test_a_well_formed_missing_code_does_look_up_the_season(aapi: AnswerApi) -> None:
    # 대조군: 형식이 맞는 코드는 시즌을 찾는 SELECT가 있다(판정 방법이 실제로 동작함).
    me = aapi.person("대조")
    with capture_app_sql() as captured:
        r = aapi.summary(me.token, "ZZZZ-ZZZZ")
    assert_error(r, 404, "not_found")
    assert any(_mentions_seasons_table(c.statement) for c in captured if is_select(c.statement))
