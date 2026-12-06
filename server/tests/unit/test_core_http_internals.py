"""`app.core.http`, `app.core.openapi` (#46): 여러 라우터가 한 벌씩 갖던 도우미를 모은 것."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta, timezone

import pytest
from pydantic import create_model

from app.api import common
from app.core import http, openapi


def test_too_many_requests_is_429_with_retry_after() -> None:
    r = http.too_many_requests(17)
    assert r.status_code == 429
    assert r.body == b'{"error":"too_many_requests"}'
    assert r.headers["retry-after"] == "17"
    same = http.error(429, "too_many_requests", {"Retry-After": "17"})
    assert r.body == same.body
    assert r.headers.items() == same.headers.items()


def test_error_responses() -> None:
    assert http.unavailable().status_code == 503
    assert http.unavailable().body == b'{"error":"unavailable"}'
    assert http.not_found().status_code == 404
    assert http.unauthorized().headers["www-authenticate"] == "Bearer"


def test_iso_is_utc() -> None:
    kst = datetime(2031, 1, 1, 9, 0, 0, 5, tzinfo=timezone(timedelta(hours=9)))
    assert http.iso(kst) == "2031-01-01T00:00:00.000005+00:00"
    assert http.iso(kst) == kst.astimezone(UTC).isoformat()


def test_log_failure_keeps_the_contract_logger_name(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    http.log_failure("x", KeyError("secret"))
    assert [(r.name, r.levelno, r.getMessage()) for r in caplog.records] == [
        ("app.api.common", logging.ERROR, "x request failed (KeyError)")
    ]


def test_contract_path_reexports_the_same_functions() -> None:
    assert common.log_failure is http.log_failure
    assert common.read_page is http.read_page
    assert common.encode_cursor is http.encode_cursor


def test_current_time_rejects_naive_clock(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    with pytest.raises(http.Unavailable):
        http.current_time(lambda: datetime(2031, 1, 1), "season")  # noqa: DTZ001 - naive가 입력이다
    assert [r.getMessage() for r in caplog.records] == ["season request failed (ValueError)"]
    now = datetime(2031, 1, 1, tzinfo=UTC)
    assert http.current_time(lambda: now, "season") is now


def test_request_body_is_a_required_json_body() -> None:
    model = create_model("Thing", name=(str, ...))
    assert openapi.request_body(model) == {
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": model.model_json_schema()}},
        }
    }
    assert list(openapi.request_body(model)["requestBody"]) == ["required", "content"]


def test_page_params_document_limit_then_cursor() -> None:
    limit, cursor = openapi.page_params(20, 50)
    assert limit["name"] == "limit"
    assert limit["schema"] == {"type": "integer", "minimum": 1, "maximum": 50, "default": 20}
    assert cursor["name"] == "cursor"
    assert cursor["schema"] == {"type": "string", "minLength": 1, "maxLength": 200}


def test_error_docs() -> None:
    assert openapi.UNAUTHORIZED_DOC == {401: {"description": "`unauthorized`"}}
    assert openapi.NOT_FOUND_DOC == {404: {"description": "`not_found`"}}
    assert openapi.TOO_MANY_DOC == {429: {"description": "`too_many_requests`"}}
    assert openapi.UNAVAILABLE_DOC == {503: {"description": "`unavailable`"}}
    assert openapi.CLOSED == {"extra": "forbid"}
