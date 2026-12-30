"""OpenAPI 검사(#86): 문서가 실제 응답을 설명하는지.

1. 스냅샷: 모든 경로·메서드의 문서 상태 코드, 2xx 스키마, 오류 응답이 `Error`를 가리키는지.
2. 실제 응답: 대표 흐름의 응답(상태 코드, 본문)이 그 엔드포인트 문서와 맞는지. 문서 모델은
   `extra="forbid"`라서 응답에 문서에 없는 키가 있거나 키가 빠지면 실패한다.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.features.accounts import api as account_delete
from app.features.accounts import api as nickname
from app.features.accounts import service as profiles
from app.features.answers import api as answers
from app.features.auth import api as auth
from app.features.seasons import api as seasons
from app.main import _DatabaseHealth, _Error, create_app
from app.security.keys import generate_plaintext_keysets

T0 = datetime(2031, 3, 14, 1, 0, 0, tzinfo=UTC)

# 경로·메서드 → 문서에 적은 상태 코드. 상태 코드를 바꾸면 여기와 문서를 같이 고친다.
EXPECTED: dict[tuple[str, str], set[str]] = {
    ("/health", "get"): {"200"},
    ("/health/db", "get"): {"200", "503"},
    ("/auth/otp/request", "post"): {"202", "400", "403", "429", "503"},
    ("/auth/otp/verify", "post"): {"200", "400", "403", "429", "503"},
    ("/auth/methods", "get"): {"200"},
    ("/auth/me", "get"): {"200", "401", "503"},
    ("/auth/logout", "post"): {"204", "401", "403", "503"},
    ("/auth/kakao/start", "post"): {"200", "400", "403", "503"},
    ("/auth/kakao/login", "post"): {"200", "400", "403", "503"},
    ("/seasons", "post"): {"201", "400", "401", "403", "409", "429", "503"},
    ("/seasons", "get"): {"200", "400", "401", "503"},
    ("/seasons/{season_id}", "get"): {"200", "401", "404", "503"},
    ("/seasons/{season_id}/reveal-at", "put"): {"200", "400", "401", "403", "404", "409", "503"},
    ("/seasons/{season_id}/contribute-closes-at", "put"): {
        "200",
        "400",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/seasons/{season_id}/past-season-at", "put"): {
        "200",
        "400",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/seasons/{season_id}/visibility", "put"): {"200", "400", "401", "403", "404", "409", "503"},
    # 시즌 관리(#280).
    ("/seasons/{season_id}", "patch"): {"200", "400", "401", "403", "404", "409", "503"},
    ("/seasons/{season_id}", "delete"): {"204", "401", "403", "404", "409", "503"},
    ("/seasons/{season_id}/questions", "post"): {"201", "400", "401", "403", "404", "409", "503"},
    ("/seasons/{season_id}/questions/{question_id}", "patch"): {
        "200",
        "400",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/seasons/{season_id}/questions/{question_id}", "delete"): {
        "200",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/seasons/{season_id}/close", "post"): {"200", "401", "403", "404", "409", "503"},
    ("/seasons/{season_id}/reopen", "post"): {"200", "401", "403", "404", "409", "503"},
    ("/season-options", "get"): {"200"},
    ("/invites/{code}", "get"): {"200", "404", "503"},
    ("/invites/{code}/summary", "get"): {"200", "401", "404", "503"},
    ("/invites/{code}/answers", "get"): {"200", "400", "401", "404", "503"},
    ("/invites/{code}/answers", "post"): {"201", "400", "401", "403", "404", "409", "503"},
    ("/invites/{code}/reveal-seen", "post"): {"200", "201", "401", "403", "404", "409", "503"},
    ("/invites/{code}/questions", "post"): {"201", "400", "401", "403", "404", "409", "503"},
    ("/invites/{code}/questions/{question_id}", "patch"): {
        "204",
        "400",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/invites/{code}/questions/{question_id}", "delete"): {
        "204",
        "400",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/me/nickname", "get"): {"200", "401", "503"},
    ("/me/nickname", "put"): {"200", "400", "401", "403", "409", "503"},
    ("/me/profile", "get"): {"200", "401", "503"},
    ("/me/profile", "post"): {"200", "201", "400", "401", "403", "409", "503"},
    ("/me/icon", "put"): {"200", "400", "401", "403", "409", "503"},
    ("/me/icon-candidates", "post"): {"200", "401", "403", "409", "429", "503"},
    ("/me/nickname-suggestions", "post"): {"200", "400", "401", "403", "409", "429", "503"},
    ("/me/delete/preview", "get"): {"200", "401", "503"},
    ("/me/delete/otp", "post"): {"202", "401", "403", "409", "429", "503"},
    ("/me/delete", "post"): {"204", "400", "401", "403", "409", "429", "503"},
    ("/me/delete/kakao", "post"): {"204", "400", "401", "403", "409", "503"},
    # #76 3덩어리: `answer_locked`(409)가 없어졌다.
    ("/me/diary", "get"): {"200", "400", "401", "503"},
    ("/me/azit", "get"): {"200", "401", "503"},
    ("/me/azit/bubbles", "put"): {"200", "400", "401", "403", "409", "503"},
    ("/azits/{nickname}", "get"): {"200", "400", "401", "404", "503"},
    ("/answers/{answer_id}", "patch"): {"200", "400", "401", "403", "404", "409", "503"},
    ("/answers/{answer_id}", "delete"): {"204", "401", "403", "404", "409", "503"},
    # 한마디(#481).
    ("/answers/{answer_id}/comments", "get"): {"200", "401", "403", "404", "409", "503"},
    ("/answers/{answer_id}/comments", "post"): {
        "201",
        "400",
        "401",
        "403",
        "404",
        "409",
        "429",
        "503",
    },
    ("/comments/{comment_id}", "delete"): {"204", "401", "403", "404", "409", "503"},
    ("/comments/{comment_id}", "patch"): {"200", "400", "401", "403", "404", "409", "503"},
    ("/me/notices", "get"): {"200", "401", "503"},
    ("/me/notices/dot", "get"): {"200", "401", "503"},
    ("/me/notices/opened", "post"): {"204", "400", "401", "403", "409", "503"},
    ("/me/notices/clear", "post"): {"204", "400", "401", "403", "409", "503"},
    ("/me/notices/dismiss", "post"): {"204", "400", "401", "403", "409", "503"},
    ("/me/notices/restore", "post"): {"204", "400", "401", "403", "409", "503"},
    ("/answers/{answer_id}/comments/seen", "post"): {
        "204",
        "400",
        "401",
        "403",
        "404",
        "409",
        "503",
    },
    ("/client-reports", "post"): {"204"},
}

# 요청 본문을 문서에 적은 엔드포인트와 그 속성.
REQUEST_BODIES: dict[tuple[str, str], set[str]] = {
    ("/auth/otp/request", "post"): {"phone"},
    ("/me/azit/bubbles", "put"): {"bubbles"},
    ("/auth/otp/verify", "post"): {"phone", "code"},
    ("/seasons", "post"): {
        "title",
        "theme",
        "questions",
        "reveal_at",
        "visibility",
        "question_set",
        "contribute_closes_at",
    },
    ("/seasons/{season_id}/reveal-at", "put"): {"reveal_at"},
    ("/seasons/{season_id}/contribute-closes-at", "put"): {"contribute_closes_at"},
    ("/seasons/{season_id}/past-season-at", "put"): {"past_season_at"},
    ("/seasons/{season_id}/visibility", "put"): {"visibility"},
    ("/seasons/{season_id}", "patch"): {"title"},
    ("/seasons/{season_id}/questions", "post"): {"text", "zone"},
    ("/seasons/{season_id}/questions/{question_id}", "patch"): {
        "text",
        "archived",
        "zone",
        "zone_index",
    },
    ("/invites/{code}/answers", "post"): {"question_id", "body"},
    ("/invites/{code}/questions", "post"): {"text", "zone"},
    ("/invites/{code}/questions/{question_id}", "patch"): {"text", "zone"},
    ("/me/nickname", "put"): {"nickname"},
    ("/me/profile", "post"): {"nickname", "icon"},
    ("/me/icon", "put"): {"icon"},
    ("/me/nickname-suggestions", "post"): {"nickname"},
    ("/me/delete", "post"): {"code"},
    ("/auth/kakao/start", "post"): {"purpose"},
    ("/auth/kakao/login", "post"): {"code", "state"},
    ("/me/delete/kakao", "post"): {"code", "state"},
    ("/answers/{answer_id}", "patch"): {"body", "is_private"},
    ("/answers/{answer_id}/comments", "post"): {"body"},
    ("/comments/{comment_id}", "patch"): {"is_hidden"},
    ("/me/notices/opened", "post"): {"opened_at"},
    ("/me/notices/clear", "post"): {"through"},
    ("/me/notices/dismiss", "post"): {"kind", "id", "at"},
    ("/me/notices/restore", "post"): {"kind", "id"},
    ("/answers/{answer_id}/comments/seen", "post"): {"comment_id"},
    ("/client-reports", "post"): {"platform", "build", "signed_in", "items"},
}

# 계약 문서의 "키는 정확히 이것뿐이다" 모양.
CONTRACT_SHAPES: dict[str, set[str]] = {
    "AuthUser": {"id", "phone", "login_method"},  # contracts/auth.md "계정 모양"(#30)
    "KakaoStarted": {"authorize_url"},
    "AnswerItem": {
        "id",
        "question_id",
        "author_nickname",
        "author_icon",
        "created_at",
        "body",
        "is_mine",
        "is_private",
    },
    "CommentItem": {
        "id",
        "answer_id",
        "author_nickname",
        "author_icon",
        "created_at",
        "body",
        "is_mine",
        "is_hidden",
    },
    "CommentList": {"items"},
    "Icon": {
        "skin",
        "hair_style",
        "hair_color",
        "headwear",
        "headwear_color",
        "accessory",
        "accessory_color",
        "outfit_color",
        "scarf_color",
    },
    "MyProfile": {"nickname", "icon", "nickname_changeable", "icon_changeable"},
    "NicknameSuggestions": {"suggestions"},
    "SavedProfile": {"nickname", "icon"},
    "IconCandidates": {"candidates"},
    "SummaryParticipant": {"nickname", "icon", "is_me"},
    "SeasonDetail": {
        "id",
        "title",
        "theme",
        "object_type",
        "visibility",
        "question_set",
        "reveal_at",
        "contribute_closes_at",
        "past_season_at",
        "created_at",
        "invite_code",
        "questions",
        "closed",
        "others_answered",
    },
    "SeasonOptions": {"question_sets", "default_reveal_time", "time_zone"},
    "QuestionSetOption": {"key", "available", "questions", "reveal_question"},
    "InviteSeason": {
        "invite_code",
        "title",
        "theme",
        "object_type",
        "reveal_at",
        "stage",
        "questions",
        "closed",
        "people_count",
        "owner_nickname",
    },
    "SeasonQuestion": {
        "id",
        "position",
        "text",
        "answer_phase",
        "zone",
        "archived",
        "has_answers",
        "added_by_nickname",
    },
    "InviteSeasonQuestion": {"id", "position", "text", "answer_phase", "zone"},
    "SeasonSummary": {"questions", "participants"},
    "SummaryResult": {"season", "viewer", "summary"},
    "SummaryViewer": {
        "is_owner",
        "is_participant",
        "reveal_seen",
        "can_contribute",
        "contribute_closes_at",
    },
    "ContributedQuestion": {"question_id"},
    "QuestionSummary": {"question_id", "has_mine", "added_by_nickname", "added_by_me", "locked"},
    "RevealSeenResult": {"reveal_seen_at"},
    "DeletePreview": {"answer_count", "seasons_to_delete", "seasons_to_keep"},
    "LoginResult": {"token", "expires_at", "user", "is_new_user"},
    "WebLoginResult": {"expires_at", "user", "is_new_user"},
    "Error": {"error"},
}

_ERROR_REF = {"$ref": "#/components/schemas/Error"}


@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    return create_app().openapi()


def _operations(spec: dict[str, Any]) -> Iterator[tuple[str, str, dict[str, Any]]]:
    for path, methods in spec["paths"].items():
        for method, operation in methods.items():
            yield path, method, operation


def _walk(node: Any) -> Iterator[tuple[str, Any]]:
    if isinstance(node, dict):
        for key, value in node.items():
            yield key, value
            yield from _walk(value)
    elif isinstance(node, list):
        for item in node:
            yield from _walk(item)


# ---------------------------------------------------------------- 스냅샷


def test_documented_status_codes_match_the_snapshot(spec: dict[str, Any]) -> None:
    documented = {(p, m): set(op["responses"]) for p, m, op in _operations(spec)}
    assert documented == EXPECTED


# 성공 상태 코드가 둘인 엔드포인트. 나머지는 하나다.
TWO_SUCCESSES: dict[tuple[str, str], set[str]] = {
    # 처음 지음 201, 같은 것으로 다시 보냄 200(contracts/answers.md).
    ("/me/profile", "post"): {"200", "201"},
    # 처음 기록 201, 이미 기록됨 200(contracts/answers.md "연출 본 기록", #76 3덩어리).
    ("/invites/{code}/reveal-seen", "post"): {"200", "201"},
}


def test_every_operation_has_a_success_schema(spec: dict[str, Any]) -> None:
    for path, method, operation in _operations(spec):
        success = {s for s in operation["responses"] if s.startswith("2")}
        if (path, method) in TWO_SUCCESSES:
            assert success == TWO_SUCCESSES[path, method], (path, method)
        else:
            assert len(success) == 1, (path, method)
        for status in success:
            response = operation["responses"][status]
            if status == "204":
                assert "content" not in response, (path, method)
            else:
                assert response["content"]["application/json"]["schema"], (path, method, status)


def test_icon_schema_matches_the_parts_table(spec: dict[str, Any]) -> None:
    # 문서용 사본 `answers._ICON_PARTS`가 서비스의 부위 표와 같다(계약 "사람 아이콘").
    assert answers._ICON_PARTS == profiles._PARTS
    icon = spec["components"]["schemas"]["Icon"]
    assert list(icon["properties"]) == [name for name, _ in profiles._PARTS]
    for name, count in profiles._PARTS:
        assert icon["properties"][name]["type"] == "integer", name
        assert icon["properties"][name]["minimum"] == 0, name
        assert icon["properties"][name]["maximum"] == count - 1, name


def test_profile_request_icon_points_to_the_icon_schema(spec: dict[str, Any]) -> None:
    body = spec["paths"]["/me/profile"]["post"]["requestBody"]["content"]["application/json"]
    icon = body["schema"]["properties"]["icon"]
    assert icon == {"allOf": [{"$ref": "#/components/schemas/Icon"}]}


def test_every_error_response_points_to_the_error_schema(spec: dict[str, Any]) -> None:
    for path, method, operation in _operations(spec):
        for status, response in operation["responses"].items():
            if int(status) < 400:
                continue
            schema = response["content"]["application/json"]["schema"]
            if (path, status) == ("/health/db", "503"):
                # server-foundation: `{"database": "unavailable"}`. 오류 코드 본문이 아니다.
                assert schema == {"$ref": "#/components/schemas/DatabaseHealth"}
                continue
            assert schema == _ERROR_REF, (path, method, status)
            assert response["description"].startswith("`"), (path, method, status)


def test_error_schema_is_a_single_string_key(spec: dict[str, Any]) -> None:
    error = spec["components"]["schemas"]["Error"]
    assert error["type"] == "object"
    assert error["required"] == ["error"]
    assert set(error["properties"]) == {"error"}
    assert error["properties"]["error"]["type"] == "string"
    assert error["additionalProperties"] is False


def test_error_headers_are_documented(spec: dict[str, Any]) -> None:
    for path, method, operation in _operations(spec):
        for status, response in operation["responses"].items():
            headers = set(response.get("headers", {}))
            if status == "401":
                assert headers == {"WWW-Authenticate"}, (path, method)
            elif status == "429":
                assert headers == {"Retry-After"}, (path, method)
            else:
                assert headers == set(), (path, method, status)


def test_no_validation_error_responses(spec: dict[str, Any]) -> None:
    # 경로 파라미터가 모두 `str`이고 본문·쿼리는 직접 읽으므로 FastAPI의 422는 나지 않는다.
    for path, method, operation in _operations(spec):
        assert "422" not in operation["responses"], (path, method)
    assert "HTTPValidationError" not in spec["components"]["schemas"]
    assert "ValidationError" not in spec["components"]["schemas"]


def test_every_ref_resolves(spec: dict[str, Any]) -> None:
    schemas = spec["components"]["schemas"]
    refs = [value for key, value in _walk(spec) if key == "$ref"]
    assert refs
    for ref in refs:
        assert ref.startswith("#/components/schemas/"), ref
        assert ref.removeprefix("#/components/schemas/") in schemas, ref


def test_response_schemas_are_closed_and_fully_required(spec: dict[str, Any]) -> None:
    for name, schema in spec["components"]["schemas"].items():
        assert schema["additionalProperties"] is False, name
        assert set(schema["required"]) == set(schema["properties"]), name


def test_contract_shapes(spec: dict[str, Any]) -> None:
    schemas = spec["components"]["schemas"]
    for name, keys in CONTRACT_SHAPES.items():
        assert set(schemas[name]["properties"]) == keys, name


def test_summary_season_is_the_invite_season(spec: dict[str, Any]) -> None:
    season = spec["components"]["schemas"]["SummaryResult"]["properties"]["season"]
    assert season["allOf"] == [{"$ref": "#/components/schemas/InviteSeason"}]


def test_answer_body_is_nullable_without_examples_or_defaults(spec: dict[str, Any]) -> None:
    body = spec["components"]["schemas"]["AnswerItem"]["properties"]["body"]
    assert body["anyOf"] == [{"type": "string"}, {"type": "null"}]
    # 공개 전 남의 답 본문이 예시·기본값으로 문서에 들어갈 자리가 없다.
    keys = {key for key, _ in _walk(spec["components"])} | {
        key for _, _, op in _operations(spec) for key, _ in _walk(op.get("responses", {}))
    }
    assert not keys & {"example", "examples", "default"}


def test_request_bodies(spec: dict[str, Any]) -> None:
    documented = {
        (p, m): set(op["requestBody"]["content"]["application/json"]["schema"]["properties"])
        for p, m, op in _operations(spec)
        if "requestBody" in op
    }
    assert documented == REQUEST_BODIES


def test_query_parameters(spec: dict[str, Any]) -> None:
    def query(path: str) -> dict[str, dict[str, Any]]:
        params = spec["paths"][path]["get"].get("parameters", [])
        return {p["name"]: p["schema"] for p in params if p["in"] == "query"}

    assert query("/seasons") == {
        "limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 20},
        "cursor": {"type": "string", "minLength": 1, "maxLength": 200},
    }
    answers_query = query("/invites/{code}/answers")
    assert set(answers_query) == {"question_id", "author_nickname", "limit", "cursor"}
    assert answers_query["limit"] == {
        "type": "integer",
        "minimum": 1,
        "maximum": 100,
        "default": 50,
    }


def test_openapi_is_stable_across_calls(spec: dict[str, Any]) -> None:
    app = create_app()
    assert app.openapi() == app.openapi() == spec


# ---------------------------------------------------------------- 실제 응답


class _Sender:
    def __init__(self) -> None:
        self.texts: list[str] = []

    async def send(self, to_e164: str, text: str) -> None:
        self.texts.append(text)

    def last_code(self) -> str:
        found = re.search(r"\d{6}", self.texts[-1])
        assert found is not None
        return found.group(0)


class _Clock:
    def __init__(self) -> None:
        self.now = T0

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def unit_app_env(unit_db_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    keys = generate_plaintext_keysets()
    monkeypatch.setenv("DATABASE_URL", unit_db_url)
    monkeypatch.setenv("PHONE_AEAD_KEYSET", keys["phone_aead_keyset"])
    monkeypatch.setenv("PHONE_MAC_KEYSET", keys["phone_mac_keyset"])
    monkeypatch.delenv("KMS_KEK_URI", raising=False)


class _Checker:
    """응답이 문서와 맞는지 본다: 상태 코드가 문서에 있고, 본문이 그 상태의 모델에 맞다."""

    def __init__(self, client: TestClient, spec: dict[str, Any]) -> None:
        self.client = client
        self.spec = spec
        self.seen: set[tuple[str, str, int]] = set()

    def call(
        self,
        method: str,
        template: str,
        model: type[BaseModel] | None,
        *,
        path: str | None = None,
        token: str | None = None,
        **kwargs: Any,
    ) -> httpx.Response:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        response: httpx.Response = self.client.request(
            method, path or template, headers=headers, **kwargs
        )
        documented = self.spec["paths"][template][method.lower()]["responses"]
        assert str(response.status_code) in documented, (method, template, response.status_code)
        self.seen.add((template, method.lower(), response.status_code))
        if response.status_code == 204:
            assert response.content == b""
        elif response.status_code >= 400:
            _Error.model_validate_json(response.content, strict=True)
        else:
            assert model is not None
            model.model_validate_json(response.content, strict=True)
        return response


def _login(check: _Checker, sender: _Sender, phone: str) -> str:
    check.call("POST", "/auth/otp/request", auth._LoginCodeSent, json={"phone": phone})
    body = {"phone": phone, "code": sender.last_code()}
    token: str = check.call("POST", "/auth/otp/verify", auth._LoginResult, json=body).json()[
        "token"
    ]
    return token


def test_real_responses_match_the_documented_models(
    unit_app_env: None, sm: Any, spec: dict[str, Any]
) -> None:
    sender = _Sender()
    clock = _Clock()
    with TestClient(create_app(sms_sender=sender, clock=clock)) as client:
        check = _Checker(client, spec)
        check.call("GET", "/health/db", _DatabaseHealth)
        check.call("POST", "/auth/otp/request", None, json={"phone": "x"})
        owner = _login(check, sender, "010-1234-5678")
        check.call("POST", "/auth/otp/request", None, json={"phone": "010-1234-5678"})
        other = _login(check, sender, "010-2222-3333")
        stranger = _login(check, sender, "010-4444-5555")
        check.call("GET", "/auth/me", auth._CurrentUser, token=owner)
        check.call("GET", "/auth/me", None)
        check.call("GET", "/auth/methods", auth._Methods)

        check.call("GET", "/me/nickname", nickname._MyNickname, token=owner)
        check.call("GET", "/me/profile", nickname._MyProfile, token=owner)
        check.call("GET", "/me/profile", None)
        # 처음 짓기 전에는 닉네임 바꾸기가 409 profile_required다.
        check.call("PUT", "/me/nickname", None, token=owner, json={"nickname": "a"})
        candidates = check.call(
            "POST", "/me/icon-candidates", nickname._IconCandidates, token=owner
        ).json()["candidates"]
        assert len(candidates) == 8
        owner_profile = {"nickname": "a", "icon": candidates[0]}
        check.call("POST", "/me/profile", nickname._SavedProfile, token=owner, json=owner_profile)
        repeat = check.call(
            "POST", "/me/profile", nickname._SavedProfile, token=owner, json=owner_profile
        )
        assert repeat.status_code == 200
        check.call("POST", "/me/profile", None, token=other, json={"nickname": "A"})
        check.call(
            "POST", "/me/profile", None, token=other, json={"nickname": "A", "icon": candidates[1]}
        )
        check.call(
            "POST",
            "/me/profile",
            nickname._SavedProfile,
            token=other,
            json={"nickname": "b", "icon": candidates[1]},
        )
        check.call(
            "PUT", "/me/nickname", nickname._SavedNickname, token=other, json={"nickname": "bb"}
        )
        # #487: 얼굴 바꾸기. 변경권 1장으로 한 번 바뀌고, 다음은 409다.
        check.call(
            "PUT", "/me/icon", nickname._IconChanged, token=owner, json={"icon": candidates[2]}
        )
        check.call("PUT", "/me/icon", None, token=owner, json={"icon": candidates[3]})
        check.call("GET", "/me/nickname", nickname._MyNickname, token=owner)
        check.call("GET", "/me/profile", nickname._MyProfile, token=owner)
        # #487 12-17: 바꾼 뒤에는 `nickname_changeable`이 false이고, 두 번째는 409다.
        changed = check.call("GET", "/me/profile", nickname._MyProfile, token=other).json()
        assert changed["nickname_changeable"] is False
        check.call("PUT", "/me/nickname", None, token=other, json={"nickname": "cc"})
        check.call("PUT", "/me/nickname", None, token=other, json={"nickname": "나"})
        suggestions = check.call(
            "POST",
            "/me/nickname-suggestions",
            nickname._NicknameSuggestions,
            token=owner,
            json={"nickname": "a"},
        ).json()["suggestions"]
        assert len(suggestions) == 3
        check.call("POST", "/me/nickname-suggestions", None, token=owner, json={"nickname": "나"})
        check.call("POST", "/me/nickname-suggestions", None, token=owner, json=[])
        check.call("POST", "/me/nickname-suggestions", None, json={"nickname": "a"})
        # 후보 요청 제한: 60초에 10번까지 수락. 앞에서 owner가 1번 썼다.
        for _ in range(9):
            check.call("POST", "/me/icon-candidates", nickname._IconCandidates, token=owner)
        limited = check.call("POST", "/me/icon-candidates", None, token=owner)
        assert limited.status_code == 429
        assert int(limited.headers["Retry-After"]) >= 1

        new = {
            "title": "올해",
            "theme": None,
            "questions": ["무엇", {"text": "뒤", "answer_phase": "after_reveal"}],
            "reveal_at": (T0 + timedelta(days=1)).isoformat(),
        }
        created = check.call("POST", "/seasons", seasons._SeasonResult, token=owner, json=new)
        season = created.json()["season"]
        spare_new = {**new, "questions": ["무엇", "어떻게"]}  # 보이는 답 둘(#420)
        spare = check.call("POST", "/seasons", seasons._SeasonResult, token=owner, json=spare_new)
        check.call("POST", "/seasons", None, token=owner, json={})
        page = check.call(
            "GET", "/seasons", seasons._SeasonPage, path="/seasons?limit=1", token=owner
        )
        assert page.json()["next_cursor"] is not None
        check.call("GET", "/seasons", None, path="/seasons?limit=0", token=owner)
        detail = f"/seasons/{season['id']}"
        check.call("GET", "/seasons/{season_id}", seasons._SeasonResult, path=detail, token=owner)
        check.call("GET", "/seasons/{season_id}", None, path=detail, token=other)
        check.call("GET", "/season-options", seasons._SeasonOptions)

        # #172: 공개일·"누가" 바꾸기(성공, 400, 404).
        spare_id = spare.json()["season"]["id"]
        reveal_tpl = "/seasons/{season_id}/reveal-at"
        reveal_path = f"/seasons/{spare_id}/reveal-at"
        later_reveal = {"reveal_at": (T0 + timedelta(days=3)).isoformat()}
        check.call(
            "PUT",
            reveal_tpl,
            seasons._SeasonResult,
            path=reveal_path,
            token=owner,
            json=later_reveal,
        )
        check.call("PUT", reveal_tpl, None, path=reveal_path, token=owner, json={"reveal_at": 1})
        check.call("PUT", reveal_tpl, None, path=reveal_path, token=other, json=later_reveal)
        vis_tpl = "/seasons/{season_id}/visibility"
        vis_path = f"/seasons/{spare_id}/visibility"
        for value in ("private", "link"):
            check.call(
                "PUT",
                vis_tpl,
                seasons._SeasonResult,
                path=vis_path,
                token=owner,
                json={"visibility": value},
            )
        check.call("PUT", vis_tpl, None, path=vis_path, token=owner, json={"visibility": "public"})

        code = season["invite_code"]
        first, later = (q["id"] for q in season["questions"])
        check.call("GET", "/invites/{code}", seasons._InviteResult, path=f"/invites/{code}")
        check.call("GET", "/invites/{code}", None, path="/invites/nope")

        answers_path = f"/invites/{code}/answers"
        template = "/invites/{code}/answers"
        mine = check.call(
            "POST",
            template,
            answers._AnswerResult,
            path=answers_path,
            token=owner,
            json={"question_id": first, "body": "내 답"},
        ).json()["answer"]
        theirs = check.call(
            "POST",
            template,
            answers._AnswerResult,
            path=answers_path,
            token=other,
            json={"question_id": first, "body": "남의 답"},
        ).json()["answer"]
        for body in ({"question_id": first, "body": "또"}, {"question_id": later, "body": "x"}):
            check.call("POST", template, None, path=answers_path, token=other, json=body)
        no_name = {"question_id": first, "body": "x"}
        check.call("POST", template, None, path=answers_path, token=stranger, json=no_name)

        # 공개 전: 남의 답 행은 오지 않는다(#76 C-3). 내 답 행은 문서 모양에 맞다.
        listed = check.call("GET", template, answers._AnswerPage, path=answers_path, token=owner)
        bodies = {a["id"]: a["body"] for a in listed.json()["answers"]}
        assert bodies == {mine["id"]: "내 답"}
        assert theirs["id"] not in bodies
        check.call("GET", template, answers._AnswerPage, path=answers_path, token=stranger)
        check.call("GET", template, None, path=f"{answers_path}?cursor=x", token=owner)

        summary = check.call(
            "GET",
            "/invites/{code}/summary",
            answers._SummaryResult,
            path=f"/invites/{code}/summary",
            token=owner,
        ).json()
        seasons._InviteSeason.model_validate(summary["season"], strict=False)
        assert summary["summary"] is not None
        hidden = check.call(
            "GET",
            "/invites/{code}/summary",
            answers._SummaryResult,
            path=f"/invites/{code}/summary",
            token=stranger,
        ).json()
        assert hidden["summary"] is None

        edit = f"/answers/{mine['id']}"
        patch_ok = {"body": "고친 답"}
        check.call(
            "PATCH",
            "/answers/{answer_id}",
            answers._AnswerResult,
            path=edit,
            token=owner,
            json=patch_ok,
        )
        check.call("PATCH", "/answers/{answer_id}", None, path=edit, token=other, json=patch_ok)
        check.call("PATCH", "/answers/{answer_id}", None, path=edit, token=owner, json={"body": 1})

        spare_code = spare.json()["season"]["invite_code"]
        spare_first, spare_second = (q["id"] for q in spare.json()["season"]["questions"])
        dropped, kept = (
            check.call(
                "POST",
                template,
                answers._AnswerResult,
                path=f"/invites/{spare_code}/answers",
                token=owner,
                json={"question_id": qid, "body": "지울 답"},
            ).json()["answer"]
            for qid in (spare_first, spare_second)
        )
        check.call(
            "DELETE", "/answers/{answer_id}", None, path=f"/answers/{dropped['id']}", token=owner
        )  # 204
        check.call(
            "DELETE", "/answers/{answer_id}", None, path=f"/answers/{kept['id']}", token=owner
        )  # 409 마지막 보이는 답(#420)

        seen_path = f"/invites/{code}/reveal-seen"
        seen_template = "/invites/{code}/reveal-seen"
        check.call("POST", seen_template, None, path=seen_path, token=owner)  # 409 공개 전
        check.call("POST", seen_template, None, path="/invites/nope/reveal-seen", token=owner)

        clock.now = T0 + timedelta(days=2)
        # #76 3덩어리: 공개 뒤에도 고치기·나만 보기를 받는다.
        check.call(
            "PATCH",
            "/answers/{answer_id}",
            answers._AnswerResult,
            path=edit,
            token=owner,
            json={"is_private": True},
        )
        check.call("PATCH", "/answers/{answer_id}", None, path=edit, token=owner, json={})
        first_seen = check.call(
            "POST", seen_template, answers._RevealSeenResult, path=seen_path, token=owner
        )
        assert first_seen.status_code == 201
        again = check.call(
            "POST", seen_template, answers._RevealSeenResult, path=seen_path, token=owner
        )
        assert again.status_code == 200
        check.call("POST", seen_template, None, path=seen_path, token=stranger)  # 403
        check.call(
            "DELETE", "/answers/{answer_id}", None, path=f"/answers/{theirs['id']}", token=other
        )
        stranger_icon = check.call(
            "POST", "/me/icon-candidates", nickname._IconCandidates, token=stranger
        ).json()["candidates"][0]
        check.call(
            "POST",
            "/me/profile",
            nickname._SavedProfile,
            token=stranger,
            json={"nickname": "c", "icon": stranger_icon},
        )
        late = {"question_id": later, "body": "뒤"}
        check.call("POST", template, None, path=answers_path, token=stranger, json=late)
        check.call(
            "POST", template, answers._AnswerResult, path=answers_path, token=other, json=late
        )

        check.call("GET", "/me/delete/preview", account_delete._DeletePreview, token=owner)
        check.call("POST", "/me/delete/otp", account_delete._DeleteCodeSent, token=owner)
        check.call("POST", "/me/delete/otp", None, token=owner)
        check.call("POST", "/me/delete", None, token=owner, json={"code": "1"})
        check.call("POST", "/me/delete", None, token=owner, json={"code": sender.last_code()})
        check.call("DELETE", "/answers/{answer_id}", None, path="/answers/nope", token=other)
        check.call("POST", "/auth/logout", None, token=other)
        check.call("POST", "/auth/logout", None, token=other)

    # 흐름이 실제로 거친 상태 코드(각 엔드포인트의 성공 포함).
    statuses = {
        (t, m): {s for t2, m2, s in check.seen if (t2, m2) == (t, m)} for t, m, _ in check.seen
    }
    for (path, method), seen in statuses.items():
        assert any(200 <= s < 300 for s in seen), (path, method, seen)
    assert {s for _, _, s in check.seen} >= {200, 201, 202, 204, 400, 401, 403, 404, 409, 429}


def test_web_session_responses_match_the_documented_models(
    unit_app_env: None, sm: Any, spec: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    # 웹 요청(#80): 로그인 결과는 `WebLoginResult`(token 없음), CSRF 실패는 `Error`(403).
    origin = "https://web.example"
    monkeypatch.setenv("WEB_ORIGINS", origin)
    sender = _Sender()
    with TestClient(create_app(sms_sender=sender, clock=_Clock())) as client:
        web = {"X-Client": "web", "Origin": origin}
        bad = {"X-Client": "web", "Origin": "https://evil.example"}
        phone = {"phone": "010-1234-5678"}
        forbidden = client.post("/auth/otp/request", headers=bad, json=phone)
        assert forbidden.status_code == 403
        assert "403" in spec["paths"]["/auth/otp/request"]["post"]["responses"]
        _Error.model_validate_json(forbidden.content, strict=True)
        assert client.post("/auth/otp/request", headers=web, json=phone).status_code == 202
        login = client.post(
            "/auth/otp/verify", headers=web, json={**phone, "code": sender.last_code()}
        )
        assert login.status_code == 200
        auth._WebLoginResult.model_validate_json(login.content, strict=True)
        cookie = login.headers["set-cookie"].split(";", 1)[0]
        refused = client.post("/auth/logout", headers={"Cookie": cookie, **bad})
        assert refused.status_code == 403
        assert "403" in spec["paths"]["/auth/logout"]["post"]["responses"]
        _Error.model_validate_json(refused.content, strict=True)


def test_csrf_forbidden_is_added_once_to_existing_403(spec: dict[str, Any]) -> None:
    described = spec["paths"]["/invites/{code}/answers"]["post"]["responses"]["403"]
    assert described["description"] == "`forbidden`, `not_participant`"
    # 쿠키 출처의 GET은 CSRF 검사를 받지 않는다.
    assert "403" not in spec["paths"]["/seasons"]["get"]["responses"]
    assert "403" not in spec["paths"]["/auth/me"]["get"]["responses"]
