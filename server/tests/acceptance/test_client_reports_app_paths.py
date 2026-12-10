"""계약: `contracts/client-reports.md` "거르기" 2와 "남기는 `/_app/` 경로 (#209)", "경계와 오류"의
`/_app/` 예시.

- 우리 출처(`WEB_ORIGINS`)의 주소는 쿼리·해시를 뗀 경로가 아래 둘 중 하나와 **전체가 같을 때만**
  남는다(쿼리·해시는 지운다). 아니면 `/_app/`으로 시작해도 `<self>`다.
  빌드 파일 `^/_app/immutable/(?:entry|chunks|nodes|assets)/[A-Za-z0-9_-]{1,20}
  (?:\\.[A-Za-z0-9_-]{1,20}){0,2}\\.(?:js|mjs|css)$`,
  고정 파일 `^/_app/(?:version\\.json|env\\.js)$`.
- 빌드 파일은 경로 안에 ASCII 숫자 4개 이상이 이어진 곳이 없어야 한다(있으면 `<self>`).
- 이름 조각은 20글자까지다. 21글자 이상 토큰 모양은 `<self>`다.
- 쿼리·해시는 판단 전에 뗀다(빈 `?`도 지운다). 숫자 검사도 뗀 경로에만 한다.
- `$`는 문자열 끝, 글자는 ASCII다. 위치(`:줄:열`)는 `<self>`가 되어도, 남아도 그대로다.

테스트 앱의 `WEB_ORIGINS`는 `https://retro.dogu.im`와 `https://retro.example.com`이다.
"""

from __future__ import annotations

import re

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_client_reports import (
    ReportsApp,
    ReportsFactory,
    assert_204,
    client_lines,
    error_item,
    report,
)
from tests.acceptance.support_lines import capture_lines

SITE = "https://retro.dogu.im"
OTHER_SITE = "https://retro.example.com"

# 계약 정규식을 그대로 옮긴 판단 기준(성질 테스트용).
BUILD_FILE = re.compile(
    r"/_app/immutable/(?:entry|chunks|nodes|assets)/[A-Za-z0-9_-]{1,20}"
    r"(?:\.[A-Za-z0-9_-]{1,20}){0,2}\.(?:js|mjs|css)"
)
FIXED_FILE = re.compile(r"/_app/(?:version\.json|env\.js)")
DIGIT_RUN = re.compile(r"[0-9]{4,}")


def path_is_kept(path: str) -> bool:
    if FIXED_FILE.fullmatch(path):
        return True
    return bool(BUILD_FILE.fullmatch(path)) and not DIGIT_RUN.search(path)


@pytest.fixture
def app(reports_factory: ReportsFactory) -> ReportsApp:
    return reports_factory(origins=f"{SITE},{OTHER_SITE}")


def stack_of(app: ReportsApp, stack: str) -> str:
    with capture_lines() as cap:
        assert_204(app.post(report(error_item(message="m", stack=stack))))
    lines = client_lines(cap, "client_error")
    assert len(lines) == 1, lines
    return str(lines[0]["stack"])


# ---------------------------------------------------------------- 계약 예시 그대로


@pytest.mark.parametrize(
    "path",
    [
        "/_app/immutable/chunks/01012345678.js",
        "/_app/foo/bar.js",
        "/_app/immutable/chunks/../x.js",
    ],
    ids=["phone_in_name", "unknown_dir", "dot_dot"],
)
def test_contract_example_app_paths_become_self_with_their_location(
    app: ReportsApp, path: str
) -> None:
    assert stack_of(app, f"{SITE}{path}:1:2") == "<self>:1:2"


def test_contract_example_version_json_is_kept(app: ReportsApp) -> None:
    assert stack_of(app, f"{SITE}/_app/version.json") == f"{SITE}/_app/version.json"


# ---------------------------------------------------------------- 남는 경로


@pytest.mark.parametrize(
    "path",
    [
        "/_app/immutable/entry/start.BxY_z-9.js",
        "/_app/immutable/entry/app.js",
        "/_app/immutable/chunks/A1b2C3d4.js",
        "/_app/immutable/nodes/0.a1B2.js",
        "/_app/immutable/assets/app.Bc_d.css",
        "/_app/immutable/chunks/x.mjs",
        "/_app/immutable/chunks/a.b.c.js",
        "/_app/immutable/chunks/" + "a" * 20 + ".js",
        "/_app/immutable/chunks/" + "a" * 20 + "." + "b" * 20 + "." + "c" * 20 + ".js",
        "/_app/immutable/chunks/A123b.js",
        "/_app/immutable/chunks/1.2.3.js",
        "/_app/immutable/chunks/_.js",
        "/_app/immutable/chunks/-.js",
        "/_app/version.json",
        "/_app/env.js",
    ],
    ids=[
        "entry_with_hash",
        "entry_plain",
        "chunks",
        "nodes",
        "assets_css",
        "mjs",
        "two_extra_segments",
        "name_20",
        "segments_20",
        "three_digits_in_a_row",
        "digits_split_by_dots",
        "underscore_name",
        "dash_name",
        "version_json",
        "env_js",
    ],
)
def test_known_build_files_are_kept_with_their_location(app: ReportsApp, path: str) -> None:
    assert stack_of(app, f"{SITE}{path}:12:34") == f"{SITE}{path}:12:34"
    assert stack_of(app, f"{SITE}{path}") == f"{SITE}{path}"


def test_a_kept_build_file_on_the_second_web_origin_is_kept(app: ReportsApp) -> None:
    path = "/_app/immutable/chunks/A1b2C3d4.js"
    assert stack_of(app, f"{OTHER_SITE}{path}:1:2") == f"{OTHER_SITE}{path}:1:2"


# ---------------------------------------------------------------- <self>가 되는 `/_app/` 경로


@pytest.mark.parametrize(
    "path",
    [
        "/_app/a.js",
        "/_app/x.js",
        "/_app/",
        "/_app",
        "/_app/immutable/x.js",
        "/_app/immutable/chunks/",
        "/_app/immutable/chunks/.js",
        "/_app/immutable/chunks/x",
        "/_app/immutable/chunks/x.",
        "/_app/immutable/chunks/x..js",
        "/_app/immutable/chunks/x.ts",
        "/_app/immutable/chunks/x.JS",
        "/_app/immutable/chunks/x.js.map",
        "/_app/immutable/chunks/x.json",
        "/_app/immutable/chunks/x.js/",
        "/_app/immutable/chunks/sub/x.js",
        "/_app/immutable/CHUNKS/x.js",
        "/_app/immutable/other/x.js",
        "/_app/mutable/chunks/x.js",
        "/_app/immutable/chunks/a.b.c.d.js",
        "/_app/immutable/chunks/" + "a" * 21 + ".js",
        "/_app/immutable/chunks/a." + "b" * 21 + ".js",
        "/_app/immutable/chunks/a.b." + "c" * 21 + ".js",
        "/_app/immutable/chunks/aB3dEfGhIjKlMnOpQrStU.js",
        "/_app/immutable/entry/start.aB3dEfGhIjKlMnOpQrStU.js",
        "/_app/immutable/chunks/../../i/K7MQ-XP2R.js",
        "/_app/immutable/chunks/./x.js",
        "/_app/immutable/chunks/%2e%2e.js",
        "/_app/immutable/chunks/x%20y.js",
        "/_app/immutable/chunks/x~y.js",
        "/_app/immutable/chunks/x+y.js",
        "/_app/immutable/chunks/x,y.js",
        "/_app/immutable/chunks/x;y.js",
        "/_app/immutable/chunks/x@y.js",
        "/_app/immutable/chunks/" + chr(0x00E9) + ".js",
        "/_app/immutable/chunks/" + chr(0xD55C) + ".js",
        "/_app//immutable/chunks/x.js",
        "/_app/immutable//chunks/x.js",
        "/_app/version.js",
        "/_app/env.json",
        "/_app/version.json.js",
        "/_app/version.jsonx",
        "/_app/Version.json",
        "/_app/env.js/x",
        "/_app/immutable/version.json",
        "/_app/x/version.json",
        "/_APP/immutable/chunks/x.js",
        "/app/immutable/chunks/x.js",
        "/x/_app/immutable/chunks/x.js",
    ],
    ids=[
        "app_root_file_a",
        "app_root_file_x",
        "app_dir",
        "app_no_slash",
        "no_kind_dir",
        "kind_dir_only",
        "empty_name",
        "no_extension",
        "trailing_dot",
        "double_dot_in_name",
        "ts_extension",
        "upper_extension",
        "source_map",
        "json_extension",
        "trailing_slash",
        "sub_dir",
        "upper_kind_dir",
        "unknown_kind_dir",
        "not_immutable",
        "three_extra_segments",
        "name_21",
        "segment_21",
        "last_segment_21",
        "token_name_21",
        "token_segment_21",
        "dot_dot_to_invite",
        "dot_segment",
        "percent_dots",
        "percent_space",
        "tilde",
        "plus",
        "comma",
        "semicolon",
        "at_sign",
        "latin_letter",
        "hangul",
        "double_slash_after_app",
        "double_slash_after_immutable",
        "version_js",
        "env_json",
        "version_json_js",
        "version_jsonx",
        "version_upper",
        "env_js_sub",
        "version_in_immutable",
        "version_in_sub_dir",
        "upper_app",
        "no_underscore",
        "app_not_first",
    ],
)
def test_other_paths_on_our_origin_become_self_with_their_location(
    app: ReportsApp, path: str
) -> None:
    assert stack_of(app, f"{SITE}{path}:12:34") == "<self>:12:34"
    assert stack_of(app, f"{SITE}{path}") == "<self>"


# ---------------------------------------------------------------- 숫자 4개 연속


@pytest.mark.parametrize(
    "path",
    [
        "/_app/immutable/chunks/A1234b.js",
        "/_app/immutable/chunks/1234.js",
        "/_app/immutable/chunks/a.1234.js",
        "/_app/immutable/chunks/a.b.0101.js",
        "/_app/immutable/chunks/01012345678.js",
        "/_app/immutable/chunks/x-0101-2345.js",
        "/_app/immutable/nodes/12345678.js",
        "/_app/immutable/assets/a9999.css",
    ],
    ids=[
        "four_inside_name",
        "four_is_name",
        "four_in_middle_segment",
        "four_in_last_segment",
        "phone",
        "phone_dashes_runs_of_four",
        "eight_digits",
        "css",
    ],
)
def test_a_build_file_with_four_digits_in_a_row_becomes_self(app: ReportsApp, path: str) -> None:
    assert stack_of(app, f"{SITE}{path}:1:2") == "<self>:1:2"


def test_digits_in_the_location_do_not_make_a_build_file_self(app: ReportsApp) -> None:
    path = "/_app/immutable/chunks/A1b2C3d4.js"
    assert stack_of(app, f"{SITE}{path}:12345:67890") == f"{SITE}{path}:12345:67890"


def test_the_location_of_a_self_address_keeps_its_digits(app: ReportsApp) -> None:
    path = "/_app/immutable/chunks/01012345678.js"
    assert stack_of(app, f"{SITE}{path}:12345:67890") == "<self>:12345:67890"


# ---------------------------------------------------------------- 쿼리·해시는 떼고 판단


@pytest.mark.parametrize(
    ("stack", "expected"),
    [
        (
            f"{SITE}/_app/immutable/chunks/A1b2.js?v=01012345678:1:2",
            f"{SITE}/_app/immutable/chunks/A1b2.js:1:2",
        ),
        (
            f"{SITE}/_app/immutable/chunks/A1b2.js#01012345678:1:2",
            f"{SITE}/_app/immutable/chunks/A1b2.js:1:2",
        ),
        (
            f"{SITE}/_app/immutable/chunks/A1b2.js?x=../../a#/foo/bar:1:2",
            f"{SITE}/_app/immutable/chunks/A1b2.js:1:2",
        ),
        (f"{SITE}/_app/version.json?v=1234", f"{SITE}/_app/version.json"),
        (f"{SITE}/_app/env.js#K7MQ-XP2R:3:4", f"{SITE}/_app/env.js:3:4"),
        (f"{SITE}/_app/immutable/chunks/A1b2.js?:1:2", f"{SITE}/_app/immutable/chunks/A1b2.js:1:2"),
        (f"{SITE}/_app/foo.js?/_app/immutable/chunks/a.js:1:2", "<self>:1:2"),
        (f"{SITE}/_app/immutable/chunks/1234.js?v=1:1:2", "<self>:1:2"),
        (f"{SITE}/_app/immutable/chunks/x.ts?.js:1:2", "<self>:1:2"),
        (f"{SITE}/_app/immutable/chunks/x#.js:1:2", "<self>:1:2"),
    ],
    ids=[
        "query_digits_do_not_count",
        "hash_digits_do_not_count",
        "query_and_hash_paths_do_not_count",
        "fixed_file_query",
        "fixed_file_hash",
        "empty_query",
        "good_path_only_in_query",
        "bad_name_with_query",
        "extension_only_in_query",
        "extension_only_in_hash",
    ],
)
def test_the_path_is_judged_without_query_and_hash(
    app: ReportsApp, stack: str, expected: str
) -> None:
    assert stack_of(app, stack) == expected


# ---------------------------------------------------------------- 주변 글과 출처


def test_text_after_a_self_app_address_is_still_filtered(app: ReportsApp) -> None:
    stack = f"at ({SITE}/_app/foo/bar.js:1:2) 01012345678 K7MQ-XP2R"
    assert stack_of(app, stack) == "at (<self>:1:2) <n> <code>"


def test_a_whole_stack_keeps_only_the_known_build_files(app: ReportsApp) -> None:
    stack = (
        "Error: boom\n"
        f"    at f ({SITE}/_app/immutable/chunks/A1b2C3d4.js:1:23456)\n"
        f"    at g ({SITE}/_app/immutable/chunks/01012345678.js:2:3)\n"
        f"    at h ({SITE}/_app/x/K7MQ-XP2R.js:4:5)\n"
        f"    at i ({SITE}/_app/immutable/entry/start.BxY_z-9.js?v=1:6:7)"
    )
    expected = (
        "Error: boom\n"
        f"    at f ({SITE}/_app/immutable/chunks/A1b2C3d4.js:1:23456)\n"
        "    at g (<self>:2:3)\n"
        "    at h (<self>:4:5)\n"
        f"    at i ({SITE}/_app/immutable/entry/start.BxY_z-9.js:6:7)"
    )
    assert stack_of(app, stack) == expected


@pytest.mark.parametrize(
    "address",
    [
        "https://evil.example/_app/immutable/chunks/A1b2C3d4.js",
        "https://retro.dogu.im:8443/_app/version.json",
        "http://retro.dogu.im/_app/env.js",
    ],
    ids=["other_host", "other_port", "other_scheme"],
)
def test_a_known_build_file_on_another_origin_is_still_other(app: ReportsApp, address: str) -> None:
    assert stack_of(app, f"{address}:1:2") == "<other>:1:2"


def test_the_same_checks_apply_to_the_message(app: ReportsApp) -> None:
    good = f"{SITE}/_app/immutable/chunks/A1b2C3d4.js:1:2"
    bad = f"{SITE}/_app/immutable/chunks/01012345678.js:1:2"
    with capture_lines() as cap:
        assert_204(app.post(report(error_item(message=f"{good} {bad}", stack=""))))
    (line,) = client_lines(cap, "client_error")
    assert line["error_message"] == f"{good} <self>:1:2"


# ---------------------------------------------------------------- 성질

_PIECES = [
    "/_app/",
    "immutable/",
    "entry/",
    "chunks/",
    "nodes/",
    "assets/",
    "foo/",
    "../",
    "/",
    ".",
    ".js",
    ".mjs",
    ".css",
    ".ts",
    ".json",
    "version.json",
    "env.js",
    "a",
    "B",
    "_",
    "-",
    "0",
    "12",
    "1234",
    "%2e",
    "~",
    "".join(chr(0x0661 + d) for d in range(4)),
    "aB3dEfGhIj",
    "aB3dEfGhIjK",
    chr(0xD55C),
]
app_paths = st.lists(st.sampled_from(_PIECES), min_size=1, max_size=10).map(
    lambda ps: "/_app/" + "".join(ps).removeprefix("/_app/")
)
kept_paths = st.from_regex(BUILD_FILE, fullmatch=True).filter(lambda p: not DIGIT_RUN.search(p))


@settings(
    max_examples=300, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(path=app_paths, line=st.integers(0, 99999), col=st.integers(0, 99999))
def test_an_app_path_is_kept_exactly_when_it_is_a_known_build_file(
    app: ReportsApp, path: str, line: int, col: int
) -> None:
    got = stack_of(app, f"{SITE}{path}:{line}:{col}")
    expected = f"{SITE}{path}:{line}:{col}" if path_is_kept(path) else f"<self>:{line}:{col}"
    assert got == expected, (path, got)


@settings(
    max_examples=200, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(path=kept_paths)
def test_any_known_build_file_without_four_digits_is_kept(app: ReportsApp, path: str) -> None:
    assert stack_of(app, f"{SITE}{path}:1:2") == f"{SITE}{path}:1:2"
