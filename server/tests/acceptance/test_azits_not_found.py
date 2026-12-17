"""계약: `docs/architecture/contracts/azits.md` "`GET /azits/{nickname}`" 검사 순서와 "방문 불가
(`404`)"
(#501).

- 검사 순서: 인증(`503`/`401`) → `limit` `400 invalid_limit` → `cursor` `400 invalid_cursor` →
  형식 틀림
  `404` → 방문 불가 `404` → `200`.
- 방문 불가: 형식 틀림, 그 키의 계정 없음(지운 계정, 바꾼 뒤의 옛 닉네임 포함), 내 닉네임,
  함께한 시즌
  없음(혼자·지운·공개 전 시즌만 함께함, O가 나만 보는 답뿐, O의 답이 보관·지운 질문에만). 모두
  `404 {"error": "not_found"}`이고 상태·본문·헤더(`X-Request-Id` 값 말고)가 같다.
- 형식이 맞는 닉네임의 요청(404 경우들과 200)은 세션 조회 뒤 실행하는 SQL 문장 목록(글·순서, 바인드
  값 뺌)이 같다. 형식 틀림은 세션 조회 뒤 SQL을 실행하지 않는다.

세션 조회 문장의 경계: 계약은 세션 조회가 몇 문장인지 정하지 않는다. 같은 토큰·같은 시계의 세션
조회는 같은 문장이므로(auth 계약: 비활동 만료 없음) 형식이 맞는 요청끼리는 요청 전체의 문장 목록을
비교한다. 형식 틀림은 `limit`이 틀린 요청(인증 뒤 곧 `400`)의 문장 목록과 같고, `200` 요청 목록의
앞부분(진짜 앞부분)이어야 한다.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

# isort: split
from tests.acceptance.support import Factory
from tests.acceptance.support_answers import (
    AnswerAppFactory,
    Person,
    assert_error,
    assert_unauthorized,
    comparable,
)
from tests.acceptance.support_azits import AzWorld, azit, capture_texts, sql_texts
from tests.acceptance.support_delete import DeleteApi

DAY = timedelta(days=1)
Y2024 = datetime(2024, 12, 24, 15, 0, tzinfo=UTC)
Y2025 = datetime(2025, 12, 24, 15, 0, tzinfo=UTC)
Y2026 = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)

MALFORMED = {
    "21-chars": "가" * 21,
    "zero-width-space": "Gi​ni",
    "hangul-filler": "ㅤ",
    "combining-only": "́",
    "zwj-only": "‍",
    "spaces-only": "   ",
    "tab": "지\t니",
}


@dataclass
class NF:
    w: AzWorld
    v: Person
    ok: dict[str, str] = field(default_factory=dict)  # 200 경우 -> 경로 닉네임
    missing: dict[str, str] = field(default_factory=dict)  # 형식 맞는 404 경우 -> 경로 닉네임


async def build(api: DeleteApi, make: Factory, engine: Any) -> NF:
    w = AzWorld(api, make, engine)
    v = w.person("보는")
    nf = NF(w=w, v=v)

    async def shared(name: str, o: Person, reveal: datetime, **kw: Any) -> None:
        owner = kw.pop("owner", None)
        await w.season(name, owner, reveal, **kw)
        await w.answer(name, 0, v)
        await w.answer(name, 1, o)

    # 200: 함께한 시즌 하나 / 여럿(기념품도 여럿)
    o1 = w.person("하나")
    await shared("ok1", o1, Y2026)
    o2 = w.person("여럿")
    for i, reveal in enumerate([Y2024, Y2025, Y2026]):
        await shared(f"ok2-{i}", o2, reveal, object_type=("tree", "wreath", "star")[i])
    await w.season("ok2-own", None, Y2025)
    await w.answer("ok2-own", 0, o2)
    await w.season("ok2-later", None, w.now + 3 * DAY)
    await w.answer("ok2-later", 0, o2)
    assert o1.nickname is not None and o2.nickname is not None
    nf.ok = {"one-joint": o1.nickname, "many-joint": o2.nickname}

    # 함께한 시즌 없음
    solo = w.person("혼자만")
    await shared("solo", solo, Y2026, visibility="private", owner=solo)
    gone = w.person("지운만")
    await shared("gone", gone, Y2026, deleted=True)
    later = w.person("공개전만")
    await shared("later", later, w.now + 2 * DAY)
    private = w.person("나만만")
    await w.season("private", None, Y2026)
    await w.answer("private", 0, v)
    await w.answer("private", 1, private, private=True)
    archived = w.person("보관만")
    await w.season("archived", None, Y2026, states=["visible", "archived"])
    await w.answer("archived", 0, v)
    await w.answer("archived", 1, archived)
    stranger = w.person("남남")
    await w.season("stranger", stranger, Y2026)
    await w.answer("stranger", 0, o1)
    # 계정 없음
    renamed = w.person("옛이름")
    await shared("renamed", renamed, Y2025)
    old_name = renamed.nickname
    r = api.put_nickname(renamed.token, {"nickname": "새이름" + secrets.token_hex(3)})
    assert r.status_code == 200, r.text
    deleted = w.person("지운계정")
    await shared("deleted", deleted, Y2025)
    deleted_name = deleted.nickname
    api.delete_me(deleted)
    names = {
        "no-such-nickname": "없는이름" + secrets.token_hex(3),
        "deleted-account": deleted_name,
        "old-nickname": old_name,
        "my-own-nickname": v.nickname,
        "only-solo-season": solo.nickname,
        "only-deleted-season": gone.nickname,
        "only-unrevealed-season": later.nickname,
        "owner-only-private-answers": private.nickname,
        "owner-only-archived-question": archived.nickname,
        "no-shared-season": stranger.nickname,
    }
    for key, value in names.items():
        assert value is not None, key
        nf.missing[key] = value
    # 세션은 지운 계정 단계에서 시계가 움직였으니 다시 받는다(30일 안이라 필요는 없지만 같은
    # 시계로).
    api.relogin(v)
    return nf


@pytest.fixture
async def nf(dapi: DeleteApi, make: Factory, auth_db: Any) -> NF:
    return await build(dapi, make, auth_db)


# ---------------------------------------------------------------- 404 경우들


async def test_every_not_visitable_case_is_404_not_found(nf: NF) -> None:
    for case, name in {**nf.missing, **MALFORMED}.items():
        assert_error(azit(nf.w.api, nf.v.token, name), 404, "not_found")
        assert case


async def test_the_200_cases_really_are_visitable(nf: NF) -> None:
    for case, name in nf.ok.items():
        assert azit(nf.w.api, nf.v.token, name).status_code == 200, case


async def test_all_404_cases_have_the_same_status_body_and_headers(nf: NF) -> None:
    assert azit(nf.w.api, nf.v.token, nf.ok["one-joint"]).status_code == 200  # 전제
    responses = {
        case: azit(nf.w.api, nf.v.token, name) for case, name in {**nf.missing, **MALFORMED}.items()
    }
    first_case, first = next(iter(responses.items()))
    for case, r in responses.items():
        assert comparable(r) == comparable(first), (case, first_case)


async def test_404_cases_stay_404_with_limit_and_a_valid_cursor(nf: NF) -> None:
    ok = azit(nf.w.api, nf.v.token, nf.ok["many-joint"], limit=1)
    assert ok.status_code == 200
    cursor = ok.json()["next_cursor"]
    assert cursor is not None
    base = comparable(azit(nf.w.api, nf.v.token, nf.missing["no-such-nickname"]))
    for case, name in nf.missing.items():
        r = azit(nf.w.api, nf.v.token, name, limit=1, cursor=cursor)
        assert_error(r, 404, "not_found")
        assert comparable(r) == base, case


async def test_my_own_nickname_in_any_spelling_is_404(nf: NF) -> None:
    own = nf.v.nickname
    assert own is not None
    for name in (own, own.upper(), " " + own + " ", own + "　"):
        assert_error(azit(nf.w.api, nf.v.token, name), 404, "not_found")


# ---------------------------------------------------------------- SQL 문장 목록


def texts_of(nf: NF, name: str, **kw: Any) -> tuple[httpx.Response, list[str]]:
    r, captured = capture_texts(lambda: azit(nf.w.api, nf.v.token, name, **kw))
    return r, sql_texts(captured)


@pytest.mark.parametrize("limit", [None, 1], ids=["default", "limit-1"])
async def test_well_formed_404_and_200_requests_run_the_same_sql_statements(
    nf: NF, limit: int | None
) -> None:
    lists: dict[str, list[str]] = {}
    for case, name in {**nf.ok, **nf.missing}.items():
        r, texts = texts_of(nf, name, limit=limit)
        assert r.status_code == (200 if case in nf.ok else 404), (case, r.text)
        lists[case] = texts
    reference = lists["one-joint"]
    assert reference, "SQL을 잡지 못했다"
    differ = {case: t for case, t in lists.items() if t != reference}
    assert differ == {}, (
        "형식이 맞는 닉네임의 요청끼리 SQL 문장 목록이 다르다\n"
        f"기준(one-joint): {reference}\n다른 것: {differ}"
    )


async def test_a_malformed_nickname_runs_no_sql_after_the_session_lookup(nf: NF) -> None:
    bad_limit, auth_only = texts_of(nf, nf.ok["one-joint"], limit=0)
    assert_error(bad_limit, 400, "invalid_limit")
    ok, ok_texts = texts_of(nf, nf.ok["one-joint"])
    assert ok.status_code == 200
    assert len(auth_only) < len(ok_texts)
    assert ok_texts[: len(auth_only)] == auth_only, "세션 조회 문장이 200 요청의 앞부분이 아니다"
    for case, name in MALFORMED.items():
        r, texts = texts_of(nf, name)
        assert_error(r, 404, "not_found")
        assert texts == auth_only, (case, texts, auth_only)


# ---------------------------------------------------------------- 검사 순서


def bad_and_good_names(nf: NF) -> dict[str, str]:
    return {**MALFORMED, **nf.missing, **nf.ok}


async def test_without_a_token_every_nickname_is_401(nf: NF) -> None:
    for case, name in bad_and_good_names(nf).items():
        assert_unauthorized(azit(nf.w.api, None, name))
        assert case
        assert_unauthorized(azit(nf.w.api, None, name, limit=0, cursor=""))
        assert_unauthorized(azit(nf.w.api, "unknownTokenUnknownToken0123", name))


async def test_a_bad_limit_comes_before_any_404_or_200(nf: NF) -> None:
    for case, name in bad_and_good_names(nf).items():
        r = azit(nf.w.api, nf.v.token, name, limit="0")
        assert_error(r, 400, "invalid_limit")
        r = azit(nf.w.api, nf.v.token, name, limit="0", cursor="")
        assert_error(r, 400, "invalid_limit")
        assert case


async def test_a_bad_cursor_comes_after_limit_and_before_any_404_or_200(nf: NF) -> None:
    for case, name in bad_and_good_names(nf).items():
        assert_error(azit(nf.w.api, nf.v.token, name, cursor=""), 400, "invalid_cursor")
        assert_error(azit(nf.w.api, nf.v.token, name, cursor="A" * 201), 400, "invalid_cursor")
        assert case


class NaiveClock:
    def __call__(self) -> datetime:
        return datetime(2031, 3, 14, 1, 0, 0)  # noqa: DTZ001 - 일부러 naive


async def test_a_naive_clock_is_503_before_the_404_check(
    nf: NF, answer_app_factory: AnswerAppFactory
) -> None:
    naive = answer_app_factory(app_clock=NaiveClock())
    for case, name in {**MALFORMED, "missing": nf.missing["no-such-nickname"]}.items():
        assert_error(azit(naive, nf.v.token, name), 503, "unavailable")
        assert_unauthorized(azit(naive, None, name))
        assert case


# ---------------------------------------------------------------- 지운 계정·바꾼 닉네임


async def test_a_deleted_accounts_nickname_is_404_and_its_former_partner_is_still_visitable(
    nf: NF,
) -> None:
    assert_error(azit(nf.w.api, nf.v.token, nf.missing["deleted-account"]), 404, "not_found")
    assert azit(nf.w.api, nf.v.token, nf.ok["one-joint"]).status_code == 200
