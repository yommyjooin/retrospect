"""계약: `contracts/events-and-logs.md` "요청 id (`X-Request-Id`)", "요청 로그",
"실행 환경"(`K_REVISION`), `contracts/auth.md` "CORS"(Expose-Headers),
"기본 주소 직접 접근 막기"(404의 요청 id).

- 앱이 보내는 모든 HTTP 응답에 `X-Request-Id`가 정확히 하나, `^[0-9a-f]{32}$`, 응답마다 다르다.
  요청의 `X-Request-Id`는 쓰지 않는다.
- 허용 출처 요청의 응답(사전 요청 아님)의 `Access-Control-Expose-Headers`에 `X-Request-Id`.
- 요청 처리 중인 HTTP 요청 하나가 끝나면 요청 로그 줄 하나(키 여덟 개 + 공통 키).
  `/health`, 사전 요청, `ORIGIN_SECRET` `404`는 남기지 않는다.
- 등급: 응답 `500` 이상 `WARNING`, 그 밖 `INFO`.
- `trace_id` 등 Cloud Run 추적 값은 없다. 요청의 `X-Cloud-Trace-Context`는 어느 줄에도
  나오지 않는다.
- 서버 빌드 id: `create_app()`이 불릴 때 `K_REVISION`을 한 번 읽는다. `[A-Za-z0-9._-]{1,63}`에
  맞으면 그 값, 아니면 `"unknown"`.
"""

from __future__ import annotations

from typing import Any

import pytest

# isort: split
from tests.acceptance.support import new_phone, tables_renamed
from tests.acceptance.support_errors import BOOM_PATH, BoomSwitch, attach_boom_route
from tests.acceptance.support_lines import (
    LineCapture,
    LogsAppFactory,
    capture_lines,
    request_id_of,
    request_line_for,
    token,
)
from tests.acceptance.support_origin_secret import guard, new_secret
from tests.acceptance.support_web import ORIGIN, WebApi, header_tokens


def season_code(w: WebApi) -> tuple[str, str]:
    """새 시즌을 만들고 (초대 코드 보여주는 형, 시즌 id)."""
    owner = w.person("주인")
    season = w.new_season(owner)
    return season["invite_code"], season["id"]


def path_form(code: str) -> str:
    """요청 경로에 넣는 다른 형(소문자). 같은 시즌으로 정규화된다(seasons 계약)."""
    return code.lower()


def booming(
    logs_app_factory: LogsAppFactory, exc: BaseException | None = None, **kw: Any
) -> WebApi:
    switch = BoomSwitch(exc=exc if exc is not None else RuntimeError("boom"))
    w: WebApi = logs_app_factory(
        setup=lambda app: attach_boom_route(app, switch), raise_server_exceptions=False, **kw
    )
    return w


# ---------------------------------------------------------------- X-Request-Id


def test_every_kind_of_response_carries_exactly_one_request_id_and_they_all_differ(
    logs_app_factory: LogsAppFactory,
) -> None:
    secret = new_secret()
    w = booming(logs_app_factory, origin_secret=secret)
    g = guard(w, None)
    responses = {
        "health": (g.call("GET", "/health", secret=None), 200),
        "preflight": (g.preflight("/auth/otp/request", secret=secret), 200),
        "origin_secret_404": (g.call("GET", "/auth/me", secret=None), 404),
        "unknown_path_404": (g.call("GET", "/no-such-path", secret=secret), 404),
        "method_405": (g.call("PUT", "/seasons", secret=secret, json={}), 405),
        "global_503": (g.call("GET", BOOM_PATH, secret=secret), 503),
        "unauthorized_401": (g.call("GET", "/auth/me", secret=secret), 401),
        "accepted_202": (
            g.call(
                "POST",
                "/auth/otp/request",
                secret=secret,
                origin=None,
                x_client=None,
                json={"phone": new_phone()},
            ),
            202,
        ),
    }
    ids = []
    for name, (r, status) in responses.items():
        assert r.status_code == status, (name, r.status_code, r.text)
        ids.append(request_id_of(r))
    assert len(set(ids)) == len(ids), ids


def test_request_id_is_new_for_every_response_of_the_same_request(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    ids = [request_id_of(w.client.get("/health")) for _ in range(40)]
    assert len(set(ids)) == len(ids)


@pytest.mark.parametrize("shape", ["hex32", "other"], ids=["valid_shape", "other_shape"])
def test_a_request_id_sent_by_the_client_is_not_used(
    logs_app_factory: LogsAppFactory, shape: str
) -> None:
    w = logs_app_factory()
    sent_value = token("") + token("") if shape == "hex32" else token("client-rid-")
    with capture_lines() as cap:
        r = w.client.get("/auth/me", headers={"X-Request-Id": sent_value})
    assert r.status_code == 401
    rid = request_id_of(r)
    assert rid != sent_value
    assert request_line_for(cap, r)["request_id"] == rid
    assert all(sent_value not in ln.text for ln in cap.lines())


def test_allowed_origin_responses_expose_x_request_id(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    code, _ = season_code(w)
    for r in (w.send("GET", "/auth/me"), w.send("GET", f"/invites/{code}")):
        assert r.headers.get("access-control-allow-origin") == ORIGIN, r.headers
        exposed = header_tokens(r, "access-control-expose-headers")
        assert "x-request-id" in exposed, exposed
        assert "retry-after" in exposed, exposed
        request_id_of(r)


# ---------------------------------------------------------------- 요청 로그


def test_a_handled_request_leaves_exactly_one_request_line_with_the_contract_values(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory(k_revision="retrospect-api-00042-abc")
    code, _ = season_code(w)
    with capture_lines() as cap:
        r = w.send("GET", f"/invites/{path_form(code)}")
    assert r.status_code == 200, r.text
    line = request_line_for(cap, r)
    assert line == {
        **{k: line[k] for k in ("time", "logger", "duration_ms")},
        "severity": "INFO",
        "message": "request",
        "log_kind": "request",
        "request_id": request_id_of(r),
        "method": "GET",
        "route": "/invites/{code}",
        "status": 200,
        "platform": "web",
        "server_build": "retrospect-api-00042-abc",
    }
    assert len(cap.requests()) == 1, cap.requests()


@pytest.mark.parametrize(
    ("method", "path", "body", "route", "status"),
    [
        ("GET", "/seasons/{id}", None, "/seasons/{season_id}", 401),
        ("PATCH", "/answers/{id}", {"body": "x"}, "/answers/{answer_id}", 401),
        ("POST", "/auth/otp/request", {"phone": "not-a-phone"}, "/auth/otp/request", 400),
        ("GET", "/invites/{bad}", None, "/invites/{code}", 404),
    ],
    ids=["season_401", "answer_401", "otp_400", "invite_404"],
)
def test_request_line_route_is_the_path_template_not_the_real_path(
    logs_app_factory: LogsAppFactory,
    method: str,
    path: str,
    body: object,
    route: str,
    status: int,
) -> None:
    w = logs_app_factory()
    real = path.format(id=token("") + "-0000", bad=token("bad"))
    kwargs: dict[str, Any] = {} if body is None else {"json": body}
    with capture_lines() as cap:
        r = w.client.request(method, real, **kwargs)
    assert r.status_code == status, r.text
    line = request_line_for(cap, r)
    assert line["route"] == route
    assert line["method"] == method
    assert line["status"] == status
    if real != route:  # 경로 조각이 있는 경로: 실제 주소는 어느 줄에도 없다
        assert all(real not in ln.text for ln in cap.lines())


def test_unknown_path_request_line_has_null_route(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.client.get(f"/no-such-{token('p')}")
    assert r.status_code == 404
    line = request_line_for(cap, r)
    assert line["route"] is None
    assert line["status"] == 404
    assert line["severity"] == "INFO"


def test_method_not_allowed_leaves_one_request_line_with_status_405(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.client.put("/seasons", json={})
    assert r.status_code == 405
    line = request_line_for(cap, r)
    assert (line["method"], line["status"], line["severity"]) == ("PUT", 405, "INFO")


@pytest.mark.parametrize(
    ("x_client", "platform"),
    [("web", "web"), (None, "other"), ("Web", "other"), ("WEB", "other"), ("webapp", "other")],
    ids=["web", "absent", "capitalized", "upper", "longer"],
)
def test_request_line_platform_is_web_only_for_exact_x_client_web(
    logs_app_factory: LogsAppFactory, x_client: str | None, platform: str
) -> None:
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.send("GET", "/auth/me", x_client=x_client)
    assert r.status_code == 401
    assert request_line_for(cap, r)["platform"] == platform


def test_request_line_is_warning_for_an_unhandled_error_503(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = booming(logs_app_factory)
    with capture_lines() as cap:
        r = w.client.get(BOOM_PATH)
    assert r.status_code == 503
    line = request_line_for(cap, r)
    assert (line["status"], line["severity"], line["route"]) == (503, "WARNING", BOOM_PATH)


async def test_request_line_is_warning_for_a_db_error_503(
    logs_app_factory: LogsAppFactory, auth_db: Any
) -> None:
    w = logs_app_factory()
    code, _ = season_code(w)
    async with tables_renamed(auth_db):
        with capture_lines() as cap:
            r = w.client.get(f"/invites/{code}")
    assert r.status_code == 503, r.text
    line = request_line_for(cap, r)
    assert (line["status"], line["severity"]) == (503, "WARNING")


@pytest.mark.parametrize(
    ("call", "status"),
    [("unauthorized", 401), ("bad_body", 400), ("not_found", 404), ("rate_limited", 429)],
    ids=["s401", "s400", "s404", "s429"],
)
def test_request_line_for_4xx_is_info_not_error(
    logs_app_factory: LogsAppFactory, call: str, status: int
) -> None:
    w = logs_app_factory()
    phone = new_phone()
    if call == "rate_limited":
        w.issue(phone)
    with capture_lines() as cap:
        if call == "unauthorized":
            r = w.client.get("/auth/me")
        elif call == "bad_body":
            r = w.client.post("/auth/otp/request", json={"phone": "x"})
        elif call == "not_found":
            r = w.client.get(f"/invites/{token('nf')}")
        else:
            r = w.client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == status, r.text
    assert request_line_for(cap, r)["severity"] == "INFO"


def test_health_preflight_and_origin_secret_404_leave_no_request_line(
    logs_app_factory: LogsAppFactory,
) -> None:
    secret = new_secret()
    w = logs_app_factory(origin_secret=secret)
    g = guard(w, None)
    with capture_lines() as cap:
        rs = [
            g.call("GET", "/health", secret=None),
            g.call("GET", "/health", secret=secret),
            g.preflight("/auth/otp/request", secret=secret),
            g.preflight("/seasons", secret=secret, method="GET"),
            g.call("GET", "/auth/me", secret=None),
            g.call("POST", "/auth/otp/request", secret="wrong", json={"phone": new_phone()}),
            g.call("GET", "/no-such-path", secret=None),
        ]
    assert [r.status_code for r in rs] == [200, 200, 200, 200, 404, 404, 404], [
        (r.status_code, r.text) for r in rs
    ]
    for r in rs:
        request_id_of(r)
    assert cap.requests() == []
    # 대조: 같은 앱에서 비밀이 맞는 보통 요청은 줄을 남긴다.
    with capture_lines() as cap2:
        ok = g.call("GET", "/auth/me", secret=secret)
    assert ok.status_code == 401
    request_line_for(cap2, ok)


def test_request_line_has_no_trace_value_even_when_cloud_run_sends_one(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    trace = token("") + token("")
    with capture_lines() as cap:
        r = w.client.get("/auth/me", headers={"X-Cloud-Trace-Context": f"{trace}/4242;o=1"})
    assert r.status_code == 401
    request_line_for(cap, r)  # 키 집합은 정확히 계약의 것(check_line)
    leaked = [ln.text for ln in cap.lines() if trace in ln.text or trace in ln.message]
    assert leaked == []


def test_each_of_several_requests_has_its_own_request_line(
    logs_app_factory: LogsAppFactory,
) -> None:
    w = logs_app_factory()
    with capture_lines() as cap:
        rs = [w.client.get("/auth/me") for _ in range(5)]
    lines = cap.requests()
    assert sorted(d["request_id"] for d in lines) == sorted(request_id_of(r) for r in rs)


# ---------------------------------------------------------------- 서버 빌드 id (K_REVISION)


def _build_of(w: WebApi, cap: LineCapture) -> str:
    r = w.client.get("/auth/me")
    assert r.status_code == 401
    build: str = request_line_for(cap, r)["server_build"]
    return build


@pytest.mark.parametrize(
    "value",
    ["retrospect-api-00042-abc", "a", "A" * 63, "v1.2_3-X", "0"],
    ids=["cloud_run", "one_char", "max_63", "dots_underscores", "digit"],
)
def test_server_build_is_k_revision_when_it_matches_the_shape(
    logs_app_factory: LogsAppFactory, value: str
) -> None:
    w = logs_app_factory(k_revision=value)
    with capture_lines() as cap:
        assert _build_of(w, cap) == value


@pytest.mark.parametrize(
    "value",
    ["", "A" * 64, "bad/rev", "has space", "revé", "rev:1", "rev\t"],
    ids=["empty", "len_64", "slash", "space", "non_ascii", "colon", "tab"],
)
def test_server_build_is_unknown_when_k_revision_does_not_match(
    logs_app_factory: LogsAppFactory, value: str
) -> None:
    w = logs_app_factory(k_revision=value)
    with capture_lines() as cap:
        assert _build_of(w, cap) == "unknown"


def test_server_build_is_unknown_without_k_revision(logs_app_factory: LogsAppFactory) -> None:
    w = logs_app_factory(k_revision=None)
    with capture_lines() as cap:
        assert _build_of(w, cap) == "unknown"


def test_k_revision_is_read_once_when_the_app_is_created(
    logs_app_factory: LogsAppFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    w = logs_app_factory(k_revision="first-rev")
    monkeypatch.setenv("K_REVISION", "second-rev")
    with capture_lines() as cap:
        assert _build_of(w, cap) == "first-rev"
