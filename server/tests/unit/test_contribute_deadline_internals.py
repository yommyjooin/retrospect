"""보태기 마감 정하기(#737) 구현 세부: 요청 검사와 저장 값. HTTP 규칙은 인수 테스트가 지킨다."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.features.seasons import service

NOW = datetime(2031, 6, 1, 12, 0, tzinfo=UTC)
REVEAL = NOW + timedelta(days=10)
_parse = service._parse_contribute_deadline


def _iso(t: datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%S.%f") + "Z"


def test_missing_or_null_means_until_the_reveal() -> None:
    assert _parse(None, NOW, REVEAL) is None


def test_a_time_between_now_and_the_reveal_is_stored_as_given() -> None:
    chosen = NOW + timedelta(days=3, microseconds=7)
    assert _parse(_iso(chosen), NOW, REVEAL) == chosen


def test_the_reveal_itself_is_stored_as_none() -> None:
    assert _parse(_iso(REVEAL), NOW, REVEAL) is None
    assert _parse("2031-06-11T21:00:00+09:00", NOW, REVEAL) is None  # 같은 시각, 다른 오프셋


def test_now_and_before_now_and_after_the_reveal_are_refused() -> None:
    micro = timedelta(microseconds=1)
    for t in (NOW, NOW - micro, REVEAL + micro):
        assert _parse(_iso(t), NOW, REVEAL) == service.Invalid("invalid_contribute_closes_at")
    assert _parse(_iso(NOW + micro), NOW, REVEAL) == NOW + micro


def test_wrong_types_and_formats_are_refused() -> None:
    bad = service.Invalid("invalid_contribute_closes_at")
    raws: list[object] = [
        123,
        True,
        [],
        {},
        "",
        "2031-06-05",
        "2031-06-05T00:00:00",
        "2031-06-05T00:00:60Z",
    ]
    for raw in raws:
        assert _parse(raw, NOW, REVEAL) == bad


def test_parse_new_season_checks_the_deadline_after_the_question_set() -> None:
    body = {
        "title": "t",
        "questions": ["q"],
        "reveal_at": _iso(REVEAL),
        "question_set": "n_day_challenge",
        "contribute_closes_at": "nope",
    }
    assert service.parse_new_season(body, NOW) == service.Invalid("invalid_question_set")
    body["question_set"] = "custom"
    assert service.parse_new_season(body, NOW) == service.Invalid("invalid_contribute_closes_at")
    del body["contribute_closes_at"]
    new = service.parse_new_season(body, NOW)
    assert isinstance(new, service._NewSeason) and new.contribute_deadline is None
