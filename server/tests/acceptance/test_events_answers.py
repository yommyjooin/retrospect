"""계약: `contracts/events-and-logs.md` "행동 이벤트": `answer_written`, `answer_edited`,
`answer_deleted`, "성능과 동시성".

- `answer_written`: `POST /invites/{code}/answers` `201`에서 하나. `season_id`, `question_phase`
  (그 질문의 `answer_phase`).
- `answer_edited`: `PATCH /answers/{id}` `200`, `answer_deleted`: `DELETE /answers/{id}` `204`에서
  하나. `season_id`는 그 답의 질문이 속한 시즌.
- `409`(`already_answered`, `question_closed`, `nickname_required` …), `403 not_participant`,
  `404`, `409 answer_locked`, `401`, `400`에는 없다.
- 같은 계정·같은 질문의 동시 작성은 `201`이 하나이므로 `answer_written`도 하나다.
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import instant, run_concurrently
from tests.acceptance.support_answers import AFTER, BEFORE, Person
from tests.acceptance.support_lines import (
    EVENT_BASE_KEYS,
    LogsAppFactory,
    assert_no_events,
    assert_one_event,
    capture_lines,
)
from tests.acceptance.support_web import WebApi


class Scene:
    """주인, 미끼 시즌 하나, 질문 둘(공개 전·공개 뒤)인 시즌 하나, 닉네임 있는 참여자 하나."""

    def __init__(self, w: WebApi) -> None:
        self.w = w
        self.owner: Person = w.person("주인")
        w.new_season(self.owner)  # 미끼: season_id가 이 시즌이면 틀린 것
        self.season = w.new_season(
            self.owner,
            ["공개 전 질문?", {"text": "공개 뒤 질문?", "answer_phase": AFTER}],
        )
        self.code: str = self.season["invite_code"]
        self.id: str = self.season["id"]
        self.q_before: str = self.season["questions"][0]["id"]
        self.q_after: str = self.season["questions"][1]["id"]
        self.reveal = instant(self.season["reveal_at"])
        self.member: Person = w.person("참여")

    def post(self, p: Person, question_id: str, body: str = "답 본문") -> Any:
        return self.w.post_answer(p.token, self.code, {"question_id": question_id, "body": body})


@pytest.fixture
def scene(logs_app_factory: LogsAppFactory) -> Scene:
    return Scene(logs_app_factory(k_revision="rev-ans"))


# ---------------------------------------------------------------- answer_written


def test_answer_201_before_reveal_leaves_one_answer_written_with_before_reveal(
    scene: Scene,
) -> None:
    with capture_lines() as cap:
        r = scene.post(scene.member, scene.q_before)
    assert r.status_code == 201, r.text
    e = assert_one_event(cap, "answer_written")
    assert set(e) == EVENT_BASE_KEYS | {"season_id", "question_phase"}
    assert (e["season_id"], e["question_phase"]) == (scene.id, BEFORE)
    assert (e["platform"], e["server_build"]) == ("other", "rev-ans")


def test_answer_201_to_an_after_reveal_question_has_question_phase_after_reveal(
    scene: Scene,
) -> None:
    assert scene.post(scene.member, scene.q_before).status_code == 201
    scene.w.clock.set(scene.reveal)
    with capture_lines() as cap:
        r = scene.post(scene.member, scene.q_after)
    assert r.status_code == 201, r.text
    e = assert_one_event(cap, "answer_written")
    assert (e["season_id"], e["question_phase"]) == (scene.id, AFTER)


def test_answer_by_cookie_has_platform_web(scene: Scene) -> None:
    p = scene.w.web_login(nickname="웹참여")
    with capture_lines() as cap:
        r = scene.w.send(
            "POST",
            f"/invites/{scene.code}/answers",
            cookie=p.token,
            json={"question_id": scene.q_before, "body": "웹 답"},
        )
    assert r.status_code == 201, r.text
    assert assert_one_event(cap, "answer_written")["platform"] == "web"


@pytest.mark.parametrize(
    "case",
    [
        "already_answered_409",
        "question_closed_409",
        "question_not_open_409",
        "not_participant_403",
        "nickname_required_409",
        "invalid_question_400",
        "unknown_code_404",
        "no_token_401",
    ],
)
def test_answer_that_is_not_201_leaves_no_event(scene: Scene, case: str) -> None:
    w = scene.w
    outsider = w.person("구경")
    nameless = w.person()
    if case == "already_answered_409":
        assert scene.post(scene.member, scene.q_before).status_code == 201
    if case in ("question_closed_409", "not_participant_403"):
        w.clock.set(scene.reveal)
    with capture_lines() as cap:
        if case == "already_answered_409" or case == "question_closed_409":
            r, expected = scene.post(scene.member, scene.q_before), 409
        elif case == "question_not_open_409":
            r, expected = scene.post(scene.member, scene.q_after), 409
        elif case == "not_participant_403":
            r, expected = scene.post(outsider, scene.q_after), 403
        elif case == "nickname_required_409":
            r, expected = scene.post(nameless, scene.q_before), 409
        elif case == "invalid_question_400":
            r, expected = scene.post(scene.member, "not-a-uuid"), 400
        elif case == "unknown_code_404":
            r = w.post_answer(
                scene.member.token, "ZZZZ-ZZZZ", {"question_id": scene.q_before, "body": "x"}
            )
            expected = 404
        else:
            r = w.post_answer(None, scene.code, {"question_id": scene.q_before, "body": "x"})
            expected = 401
    assert r.status_code == expected, r.text
    assert_no_events(cap)


def test_concurrent_answers_to_the_same_question_leave_one_event_for_the_one_201(
    scene: Scene,
) -> None:
    with capture_lines() as cap:
        rs = run_concurrently([lambda: scene.post(scene.member, scene.q_before)] * 6)
    statuses = sorted(r.status_code for r in rs)
    assert statuses == [201] + [409] * 5, statuses
    assert [e["event"] for e in cap.events()] == ["answer_written"]


# ---------------------------------------------------------------- answer_edited / answer_deleted


def test_answer_edit_200_and_delete_204_each_leave_one_event_with_the_answers_season(
    scene: Scene,
) -> None:
    w = scene.w
    answer = w.answer(scene.member, scene.code, scene.q_before, "처음 답")
    with capture_lines() as cap:
        r = w.patch_answer(scene.member.token, answer["id"], {"body": "고친 답"})
    assert r.status_code == 200, r.text
    e = assert_one_event(cap, "answer_edited")
    assert set(e) == EVENT_BASE_KEYS | {"season_id"}
    assert (e["season_id"], e["server_build"]) == (scene.id, "rev-ans")

    with capture_lines() as cap:
        r = w.delete_answer(scene.member.token, answer["id"])
    assert r.status_code == 204, r.text
    e = assert_one_event(cap, "answer_deleted")
    assert set(e) == EVENT_BASE_KEYS | {"season_id"}
    assert e["season_id"] == scene.id


def test_answer_edit_twice_leaves_two_events(scene: Scene) -> None:
    w = scene.w
    answer = w.answer(scene.member, scene.code, scene.q_before, "처음 답")
    with capture_lines() as cap:
        for body in ("둘째", "셋째"):
            assert (
                w.patch_answer(scene.member.token, answer["id"], {"body": body}).status_code == 200
            )
    assert [e["event"] for e in cap.events()] == ["answer_edited", "answer_edited"]


@pytest.mark.parametrize(
    "case",
    [
        "edit_others_404",
        "delete_others_404",
        "delete_twice_404",
        "edit_locked_409",
        "delete_locked_409",
        "edit_no_token_401",
    ],
)
def test_answer_edit_or_delete_that_fails_leaves_no_event(scene: Scene, case: str) -> None:
    w = scene.w
    answer = w.answer(scene.member, scene.code, scene.q_before, "처음 답")
    other = w.person("남")
    if case == "delete_twice_404":
        assert w.delete_answer(scene.member.token, answer["id"]).status_code == 204
    if case.endswith("locked_409"):
        w.clock.set(scene.reveal)
    with capture_lines() as cap:
        if case == "edit_others_404":
            r, expected = w.patch_answer(other.token, answer["id"], {"body": "남이"}), 404
        elif case == "delete_others_404":
            r, expected = w.delete_answer(other.token, answer["id"]), 404
        elif case == "delete_twice_404":
            r, expected = w.delete_answer(scene.member.token, answer["id"]), 404
        elif case == "edit_locked_409":
            r, expected = w.patch_answer(scene.member.token, answer["id"], {"body": "늦음"}), 409
        elif case == "delete_locked_409":
            r, expected = w.delete_answer(scene.member.token, answer["id"]), 409
        else:
            r, expected = w.patch_answer(None, answer["id"], {"body": "x"}), 401
    assert r.status_code == expected, r.text
    assert_no_events(cap)
