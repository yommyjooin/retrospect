"""계약: `contracts/events-and-logs.md` "요청 id (`X-Request-Id`)", "요청 로그",
"실행 환경"(`K_REVISION`), `contracts/auth.md` "CORS"(Expose-Headers),
"기본 주소 직접 접근 막기"(404의 요청 id).

- 앱이 보내는 모든 HTTP 응답에 `X-Request-Id`가 정확히 하나, `^[0-9a-f]{32}$`, 응답마다 다르다.
  요청의 `X-Request-Id`는 쓰지 않는다.
- 허용 출처 요청의 응답(사전 요청 아님)의 `Access-Control-Expose-Headers`에 `X-Request-Id`.
- 요청 처리 중인 HTTP 요청 하나가 끝나면 요청 로그 줄 하나(키 여덟 개 + 공통 키).
  `/health`, 사전 요청, `ORIGIN_SECRET` `404`는 남기지 않는다. 그 밖(`/health/db`, 사전 요청이
  아닌 `OPTIONS`)은 남긴다.
- `route`: API 엔드포인트에 맞을 때만 경로 틀. 없는 경로 `404`와 문서 경로(`/docs`, `/redoc`,
  `/openapi.json`)는 `null`(12-06 명확화). 문서 경로 시험은 `API_DOCS=on`으로 연다(#670).
- "줄 형식" `request_id`: 요청 처리 중에 만든 `app` 줄에도 있고, 값은 그 요청의 응답 `X-Request-Id`.
- 등급: 응답 `500` 이상 `WARNING`, 그 밖 `INFO`.
- `trace_id` 등 Cloud Run 추적 값은 없다. 요청의 `X-Cloud-Trace-Context`는 어느 줄에도
  나오지 않는다.
- 서버 빌드 id: `create_app()`이 불릴 때 `K_REVISION`을 한 번 읽는다. `[A-Za-z0-9._-]{1,63}`에
  맞으면 그 값, 아니면 `"unknown"`.
"""

from __future__ import annotations

import asyncio
import logging
import threading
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


@pytest.mark.parametrize("path", ["/health/db"], ids=["health_db"])
def test_health_db_is_not_exempt_and_leaves_one_request_line(
    logs_app_factory: LogsAppFactory, path: str
) -> None:
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.client.get(path)
    assert r.status_code == 200, r.text
    line = request_line_for(cap, r)
    assert (line["method"], line["route"], line["status"]) == ("GET", path, 200)


@pytest.mark.parametrize(
    "headers",
    [{}, {"Origin": ORIGIN}],
    ids=["no_cors_headers", "origin_only"],
)
def test_an_options_request_that_is_not_a_preflight_leaves_one_request_line(
    logs_app_factory: LogsAppFactory, headers: dict[str, str]
) -> None:
    # 사전 요청 = `OPTIONS` + `Access-Control-Request-Method`. 그 헤더가 없으면 보통 요청이다.
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.client.options("/seasons", headers=headers)
    line = request_line_for(cap, r)
    assert (line["method"], line["status"]) == ("OPTIONS", r.status_code)


@pytest.mark.parametrize(
    "path", ["/openapi.json", "/docs", "/redoc"], ids=["openapi", "docs", "redoc"]
)
def test_fastapi_document_paths_have_null_route(
    logs_app_factory: LogsAppFactory, path: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 문서 경로는 `API_DOCS=on`일 때만 열린다(`contracts/auth.md` "API 문서 주소", #670).
    monkeypatch.setenv("API_DOCS", "on")
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.client.get(path)
    line = request_line_for(cap, r)
    assert line["route"] is None, line
    assert (line["method"], line["status"]) == ("GET", r.status_code)


def test_openapi_json_200_request_line_has_null_route(
    logs_app_factory: LogsAppFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("API_DOCS", "on")
    w = logs_app_factory()
    with capture_lines() as cap:
        r = w.client.get("/openapi.json")
    assert r.status_code == 200
    line = request_line_for(cap, r)
    assert (line["route"], line["status"], line["severity"]) == (None, 200, "INFO")


# ---------------------------------------------------------------- 요청 처리 중의 app 줄

PROBE_PATH = "/td80-probe-log"


def _attach_logging_route(app: Any, logger: str, mark: str, *, sync: bool) -> None:
    """`GET PROBE_PATH`: 처리 중에 `logger`로 표식 줄 하나를 남기는 라우트(FastAPI 공개 API)."""

    def sync_probe() -> dict[str, str]:
        logging.getLogger(logger).warning("probe %s", mark)
        return {"ok": "yes"}

    async def async_probe() -> dict[str, str]:
        logging.getLogger(logger).warning("probe %s", mark)
        return {"ok": "yes"}

    app.add_api_route(PROBE_PATH, sync_probe if sync else async_probe, methods=["GET"])


def _probe_lines(cap: LineCapture, mark: str) -> list[dict[str, Any]]:
    return [ln.data for ln in cap.lines() if ln.message == f"probe {mark}"]


@pytest.mark.parametrize("sync", [False, True], ids=["async_route", "sync_route"])
@pytest.mark.parametrize(
    "logger", ["app.probe", "acceptance.probe"], ids=["app_logger", "other_logger"]
)
def test_an_app_line_made_during_a_request_carries_that_requests_id(
    logs_app_factory: LogsAppFactory, logger: str, sync: bool
) -> None:
    mark = token("probe")
    w = logs_app_factory(setup=lambda app: _attach_logging_route(app, logger, mark, sync=sync))
    with capture_lines() as cap:
        r = w.client.get(PROBE_PATH)
    assert r.status_code == 200, r.text
    rid = request_id_of(r)
    lines = _probe_lines(cap, mark)
    assert len(lines) == 1, lines
    assert lines[0]["log_kind"] == "app", lines[0]
    assert lines[0]["request_id"] == rid, (lines[0], rid)
    assert request_line_for(cap, r)["request_id"] == rid


def test_an_app_line_after_the_request_has_ended_has_no_request_id(
    logs_app_factory: LogsAppFactory,
) -> None:
    mark = token("probe")
    w = logs_app_factory(
        setup=lambda app: _attach_logging_route(app, "app.probe", mark, sync=False)
    )
    with capture_lines() as cap:
        assert w.client.get(PROBE_PATH).status_code == 200
        logging.getLogger("app.probe").warning("probe %s", mark)
    lines = _probe_lines(cap, mark)
    assert len(lines) == 2, lines
    assert "request_id" in lines[0]
    assert "request_id" not in lines[1], lines[1]


def test_app_lines_of_two_overlapping_requests_each_carry_their_own_request_id(
    logs_app_factory: LogsAppFactory,
) -> None:
    marks = [token("probe-a"), token("probe-b")]
    barrier = threading.Barrier(2, timeout=20)

    def setup(app: Any) -> None:
        async def overlap(which: int) -> dict[str, str]:
            # 두 요청이 모두 처리 중일 때 각자 줄을 남긴다(요청 id가 섞이지 않는지).
            await asyncio.to_thread(barrier.wait)
            logging.getLogger("app.probe").warning("probe %s", marks[which])
            await asyncio.to_thread(barrier.wait)
            return {"ok": "yes"}

        app.add_api_route(PROBE_PATH + "/{which}", overlap, methods=["GET"])

    w = logs_app_factory(setup=setup)
    responses: dict[int, Any] = {}

    def call(which: int) -> None:
        responses[which] = w.client.get(f"{PROBE_PATH}/{which}")

    with capture_lines() as cap:
        threads = [threading.Thread(target=call, args=(i,)) for i in (0, 1)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=60)
    assert sorted(responses) == [0, 1]
    rids = [request_id_of(responses[i]) for i in (0, 1)]
    assert rids[0] != rids[1]
    for i in (0, 1):
        assert responses[i].status_code == 200, responses[i].text
        lines = _probe_lines(cap, marks[i])
        assert len(lines) == 1, lines
        assert lines[0]["request_id"] == rids[i], (i, lines[0], rids)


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
