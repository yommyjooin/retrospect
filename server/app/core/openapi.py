"""OpenAPI 문서 도우미 (server-foundation "`app.core.openapi`", backend.md 7.1절).

문서에만 쓴다. 엔드포인트는 모든 분기에서 `Response`를 직접 돌려주고 본문·쿼리를 직접 읽으므로
응답 바이트와 검사 순서에 영향을 주지 않는다.
"""

from __future__ import annotations

from typing import Any, Final

from pydantic import BaseModel, ConfigDict

# 문서 모델은 응답 dict와 키가 같아야 한다(`extra="forbid"`).
CLOSED: Final = ConfigDict(extra="forbid")

UNAUTHORIZED_DOC: Final[dict[int | str, dict[str, Any]]] = {401: {"description": "`unauthorized`"}}
NOT_FOUND_DOC: Final[dict[int | str, dict[str, Any]]] = {404: {"description": "`not_found`"}}
TOO_MANY_DOC: Final[dict[int | str, dict[str, Any]]] = {429: {"description": "`too_many_requests`"}}
UNAVAILABLE_DOC: Final[dict[int | str, dict[str, Any]]] = {503: {"description": "`unavailable`"}}


def request_body(model: type[BaseModel]) -> dict[str, Any]:
    """요청 본문 문서. 본문은 직접 읽으므로(검사 순서와 오류 코드가 계약대로) 문서에만 적는다."""
    schema = {"content": {"application/json": {"schema": model.model_json_schema()}}}
    return {"requestBody": {"required": True, **schema}}


def page_params(default: int, maximum: int) -> list[dict[str, Any]]:
    """`limit`·`cursor` 쿼리 문서. 값은 `app.core.http.read_page`가 직접 읽는다."""
    return [
        {
            "name": "limit",
            "in": "query",
            "required": False,
            "schema": {"type": "integer", "minimum": 1, "maximum": maximum, "default": default},
        },
        {
            "name": "cursor",
            "in": "query",
            "required": False,
            "description": "앞 응답의 `next_cursor`",
            "schema": {"type": "string", "minLength": 1, "maxLength": 200},
        },
    ]
