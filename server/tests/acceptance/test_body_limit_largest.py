"""계약: `docs/architecture/server-foundation.md` "요청 본문 크기 상한 (#573)" "근거".

정상 요청은 통과한다.

- 가장 큰 정상 `POST /seasons`(공개 전 질문 30 + 공개일 질문 3, 질문마다 200자, 이름·주제 40자)를
  BMP 밖 글자로 채우고 `\\uXXXX\\uXXXX` 이스케이프(`ensure_ascii`)로 보내면
  약 82200바이트이고 `201`이다.
- 가장 큰 답(`POST /invites/{code}/answers` 본문 2000자)은 약 24100바이트이고 `201`이다.
- 상한 이하의 본문은 엔드포인트가 보낸 바이트를 그대로(같은 순서, 같은 내용) 받는다. 어떻게
  조각으로 나눠 보내도 같다.
"""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_body_limit import (
    LIMIT,
    assert_chunked_request,
    chunks,
    emoji_text,
    largest_answer_body,
    largest_season_body,
    on_portal,
    split_at,
)

MODES = ["content-length", "chunked"]
JSON = {"Content-Type": "application/json"}


def content_for(mode: str, data: bytes) -> Any:
    if mode == "content-length":
        return data
    return chunks(data, 4093)  # 조각 경계가 이스케이프 한가운데에 떨어지도록 홀수 크기


def escaped(body: dict[str, Any]) -> bytes:
    data = json.dumps(body).encode()  # ensure_ascii=True: BMP 밖 글자는 `\uXXXX\uXXXX`
    assert data.isascii()
    return data


# ---------------------------------------------------------------- 계약 "근거"의 크기


def test_the_largest_valid_season_body_matches_the_contract_estimate(aapi: AnswerApi) -> None:
    data = escaped(largest_season_body(aapi.clock()))
    texts = 33 * 200 * 12 + 2 * 40 * 12  # 79200 + 960
    assert texts < len(data) <= texts + 4000, len(data)  # 틀은 약 2000바이트
    assert 1.5 < LIMIT / len(data) < 1.7, LIMIT / len(data)  # "약 1.6배"


def test_the_largest_valid_answer_body_matches_the_contract_estimate() -> None:
    data = escaped(largest_answer_body("0b7c4a52-6d0e-4c7e-9a43-2f1d6c3b8e15"))
    assert 2000 * 12 < len(data) <= 2000 * 12 + 200, len(data)


# ---------------------------------------------------------------- 가장 큰 정상 요청은 통과


@pytest.mark.parametrize("mode", MODES)
def test_the_largest_valid_season_escaped_outside_the_bmp_is_created(
    aapi: AnswerApi, mode: str
) -> None:
    owner = aapi.person("가장큰시즌")
    body = largest_season_body(aapi.clock())
    data = escaped(body)
    headers = {**JSON, "Authorization": f"Bearer {owner.token}"}
    if mode == "chunked":
        assert_chunked_request(aapi.client, "POST", "/seasons", content_for(mode, data))
    r = aapi.client.post("/seasons", content=content_for(mode, data), headers=headers)
    assert r.status_code == 201, r.text[:300]
    season = r.json()["season"]
    assert season["title"] == body["title"]
    assert season["theme"] == body["theme"]
    got = [q["text"] for q in season["questions"]]
    assert got == [q["text"] for q in body["questions"]]
    assert [q["answer_phase"] for q in season["questions"]] == ["before_reveal"] * 30 + [
        "after_reveal"
    ] * 3


@pytest.mark.parametrize("mode", MODES)
def test_the_largest_valid_answer_escaped_outside_the_bmp_is_saved(
    aapi: AnswerApi, mode: str
) -> None:
    owner = aapi.person("답상한주인")
    writer = aapi.person("답상한작성")
    season = aapi.new_season(owner, ["가장 긴 답을 남겨 볼까요?"])
    body = largest_answer_body(season["questions"][0]["id"])
    data = escaped(body)
    headers = {**JSON, "Authorization": f"Bearer {writer.token}"}
    path = f"/invites/{season['invite_code']}/answers"
    if mode == "chunked":
        assert_chunked_request(aapi.client, "POST", path, content_for(mode, data))
    r = aapi.client.post(path, content=content_for(mode, data), headers=headers)
    assert r.status_code == 201, r.text[:300]
    assert r.json()["answer"]["body"] == body["body"]


# ---------------------------------------------------------------- 받은 바이트는 그대로


@settings(
    max_examples=15,
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
)
@given(
    cuts=st.lists(st.integers(0, 4000), max_size=25),
    with_length=st.booleans(),
    salt=st.integers(0, 79),
)
def test_a_body_split_anywhere_reaches_the_endpoint_unchanged(
    aapi: AnswerApi, cuts: list[int], with_length: bool, salt: int
) -> None:
    # 시즌 생성 횟수(24시간 20개)에 걸리지 않게 예마다 시계를 두 시간 움직인다.
    aapi.clock.advance(timedelta(hours=2))
    owner = aapi.person()
    title = ("돌아" + emoji_text(3, salt) + "보기 é")[:40]
    questions = [f"{emoji_text(5, salt + i)} 질문 {i} — ✓" for i in range(3)]
    body = {
        "title": title,
        "theme": "주제" + emoji_text(2, salt),
        "questions": questions,
        "reveal_at": (aapi.clock() + timedelta(days=30)).isoformat(),
    }
    data = json.dumps(body, ensure_ascii=bool(salt % 2)).encode()
    pieces = split_at(data, cuts)
    out = on_portal(
        aapi.client,
        path="/seasons",
        content_length=[str(len(data))] if with_length else None,
        body=pieces,
        headers=[("authorization", f"Bearer {owner.token}")],
    )
    assert out.status == 201, (out.status, out.body[:300])
    season = out.json()["season"]
    assert season["title"] == title
    assert season["theme"] == body["theme"]
    assert [q["text"] for q in season["questions"]] == questions


@pytest.mark.parametrize("cut", [1, 7, 100], ids=lambda c: f"cut-{c}")
def test_broken_json_split_into_chunks_is_still_400_invalid_body(aapi: AnswerApi, cut: int) -> None:
    owner = aapi.person()
    data = b'{"title": "a", "questions": ["b"], "reveal_at": '
    out = on_portal(
        aapi.client,
        path="/seasons",
        content_length=None,
        body=split_at(data, range(0, len(data), cut)),
        headers=[("authorization", f"Bearer {owner.token}")],
    )
    assert out.status == 400, (out.status, out.body[:300])
    assert out.json() == {"error": "invalid_body"}
