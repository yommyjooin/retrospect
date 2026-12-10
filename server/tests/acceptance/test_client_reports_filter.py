"""계약: `contracts/client-reports.md` "거르기 (서버에서 다시)", "경계와 오류".

`error` 항목의 `message`와 `stack`에 이 순서로 한다(그 뒤 자른다).
1. 확장 프로그램 주소가 있으면(대소문자 구분 없이) 그 항목을 버린다. 다른 항목은 남긴다.
2. 주소: `WEB_ORIGINS` 출처 + "남기는 `/_app/` 경로"(#209)는 쿼리·해시만 지우고 남긴다(그 주소와
   위치에는 3-6 없음). `WEB_ORIGINS` 출처의 다른 경로는 `<self>`, 그 밖은 `<other>`.
   남기는 경로의 경계는 `test_client_reports_app_paths.py`가 본다.
   위치(`:줄:열`)는 남기고 6을 하지 않는다.
3. `/i/`·`/invites/` 바로 뒤 경로 조각 → `<code>`.
4. `Bearer` 뒤 값 → `<t>`, 영숫자·`_`·`-` 21글자 이상(숫자와 영문자를 하나 이상씩) → `<t>`.
5. 초대 코드 모양 `XXXX-XXXX`, 숫자와 영문자가 섞인 정확히 8글자 → `<code>`.
6. 유니코드 십진 숫자 4개 이상 → `<n>`.

테스트 앱의 `WEB_ORIGINS`는 계약 예시의 출처 `https://retro.dogu.im`와 `https://retro.example.com`이다.
"""

from __future__ import annotations

import string

import pytest
from hypothesis import HealthCheck, assume, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_client_reports import (
    ReportsApp,
    ReportsFactory,
    assert_204,
    client_lines,
    error_item,
    page_view,
    report,
)
from tests.acceptance.support_lines import capture_lines

SITE = "https://retro.dogu.im"
OTHER_SITE = "https://retro.example.com"
# "남기는 `/_app/` 경로"(#209)에 맞는 빌드 파일 경로. 임의의 `/_app/` 경로는 이제 `<self>`다.
APP_A = "/_app/immutable/entry/app.js"
APP_B = "/_app/immutable/chunks/B_x-9.js"


@pytest.fixture
def app(reports_factory: ReportsFactory) -> ReportsApp:
    return reports_factory(origins=f"{SITE},{OTHER_SITE}")


def filtered(app: ReportsApp, text: str) -> tuple[str, str]:
    """`text`를 메시지와 스택 모두에 넣어 보낸다. (거른 메시지, 거른 스택)."""
    with capture_lines() as cap:
        assert_204(app.post(report(error_item(message=text[:500], stack=text))))
    lines = client_lines(cap, "client_error")
    assert len(lines) == 1, lines
    return str(lines[0]["error_message"]), str(lines[0]["stack"])


def stack_of(app: ReportsApp, stack: str) -> str:
    return filtered(app, stack)[1]


# ---------------------------------------------------------------- 계약 예시 그대로


def test_contract_example_message(app: ReportsApp) -> None:
    text = "01012345678 123456 K7MQ-XP2R k7mqxp2r Bearer abc.def"
    assert filtered(app, text) == ("<n> <n> <code> <code> Bearer <t>",) * 2


@pytest.mark.parametrize(
    ("stack", "expected"),
    [
        (
            f"{SITE}/_app/immutable/chunks/A1b2C3d4.js:1:23456",
            f"{SITE}/_app/immutable/chunks/A1b2C3d4.js:1:23456",
        ),
        ("https://evil.example/x.js:3:4", "<other>:3:4"),
        (f"{SITE}/i/K7MQ-XP2R:12:3", "<self>:12:3"),
    ],
    ids=["own_build_file", "other_site", "own_page"],
)
def test_contract_example_stack_addresses(app: ReportsApp, stack: str, expected: str) -> None:
    assert stack_of(app, stack) == expected


# ---------------------------------------------------------------- 1. 확장 프로그램


@pytest.mark.parametrize(
    "text",
    [
        "chrome-extension://abcdef/content.js:1:2",
        "moz-extension://1234/x.js",
        "safari-extension://com.x/y.js",
        "safari-web-extension://ABC/z.js",
        "CHROME-EXTENSION://abc/x.js",
        "Error at Moz-Extension://abc/x.js",
    ],
    ids=["chrome", "moz", "safari", "safari_web", "upper", "mixed_case_in_text"],
)
@pytest.mark.parametrize("where", ["message", "stack"])
def test_an_extension_address_drops_that_item_but_keeps_the_others(
    app: ReportsApp, text: str, where: str
) -> None:
    bad = error_item(**{where: text})
    good = error_item(message="ok", stack="ok")
    with capture_lines() as cap:
        assert_204(app.post(report(page_view(), bad, good)))
    lines = client_lines(cap)
    assert [d["log_kind"] for d in lines] == ["page_view", "client_error"]
    assert lines[1]["error_message"] == "ok"


def test_the_extension_check_comes_before_address_rewriting(app: ReportsApp) -> None:
    # 주소 바꾸기가 먼저면 `<other>`가 되어 남는다.
    with capture_lines() as cap:
        assert_204(app.post(report(error_item(stack="at x (chrome-extension://abc/x.js:1:2)"))))
    assert client_lines(cap) == []


# ---------------------------------------------------------------- 2. 주소


@pytest.mark.parametrize(
    ("stack", "expected"),
    [
        (
            f"{SITE}/_app/immutable/entry/app.js?v=K7MQ-XP2R:10:20",
            f"{SITE}/_app/immutable/entry/app.js:10:20",
        ),
        (
            f"{SITE}/_app/immutable/entry/app.js#k7mqxp2r:10:20",
            f"{SITE}/_app/immutable/entry/app.js:10:20",
        ),
        (
            f"{SITE}/_app/immutable/nodes/0.a1B2.js?q=1#h:7:8",
            f"{SITE}/_app/immutable/nodes/0.a1B2.js:7:8",
        ),
        (
            f"{SITE}/_app/immutable/chunks/aB3dEfGhIjKlMnOpQrStU.js:1234:5678",
            f"{SITE}/_app/immutable/chunks/aB3dEfGhIjKlMnOpQrStU.js:1234:5678",
        ),
        (f"{OTHER_SITE}{APP_A}:1:2", f"{OTHER_SITE}{APP_A}:1:2"),
        (f"{SITE}{APP_A}", f"{SITE}{APP_A}"),
        (f"{SITE}/invites/K7MQ-XP2R/answers?x=1:5:6", "<self>:5:6"),
        (f"{SITE}/", "<self>"),
        (f"{SITE}/app/x.js:1:2", "<self>:1:2"),
        (f"{SITE}:8443{APP_A}:1:2", "<other>:1:2"),
        (f"http://retro.dogu.im{APP_A}:1:2", "<other>:1:2"),
        (f"https://retro.dogu.im.evil.example{APP_A}:1:2", "<other>:1:2"),
        ("https://evil.example/x.js:12345:67890", "<other>:12345:67890"),
        ("webpack://app/src/K7MQ-XP2R.js:1:2", "<other>:1:2"),
        ("see https://evil.example/path?code=1234 now", "see <other> now"),
    ],
    ids=[
        "build_query_removed",
        "build_hash_removed",
        "build_query_and_hash_removed",
        "build_name_and_location_not_filtered",
        "second_web_origin",
        "build_without_location",
        "own_page_query",
        "own_root",
        "own_not_app_prefix",
        "own_host_other_port",
        "own_host_other_scheme",
        "lookalike_host",
        "location_digits_kept",
        "other_scheme",
        "no_location",
    ],
)
def test_addresses(app: ReportsApp, stack: str, expected: str) -> None:
    assert stack_of(app, stack) == expected


@pytest.mark.parametrize(
    ("stack", "expected"),
    [
        ("at f (https://evil.example/K7MQ-XP2R.js:1:2)", "at f (<other>:1:2)"),
        ('"https://evil.example/a b"', '"<other> b"'),
        ("'https://evil.example/a'x", "'<other>'x"),
        ("<https://evil.example/a>", "<<other>>"),
        ("(https://evil.example/a(b)", "(<other>(b)"),
    ],
    ids=["paren", "double_quote_and_space", "single_quote", "angle", "open_paren"],
)
def test_an_address_ends_before_space_parens_quotes_and_angle_brackets(
    app: ReportsApp, stack: str, expected: str
) -> None:
    assert stack_of(app, stack) == expected


def test_a_whole_browser_stack(app: ReportsApp) -> None:
    stack = (
        "TypeError: x is undefined\n"
        f"    at f ({SITE}/_app/immutable/chunks/A1b2C3d4.js:1:23456)\n"
        "    at g (https://cdn.example/lib.js:3:4)\n"
        f"    at {SITE}/i/K7MQ-XP2R:12:3"
    )
    expected = (
        "TypeError: x is undefined\n"
        f"    at f ({SITE}/_app/immutable/chunks/A1b2C3d4.js:1:23456)\n"
        "    at g (<other>:3:4)\n"
        "    at <self>:12:3"
    )
    assert stack_of(app, stack) == expected


@pytest.mark.parametrize(
    ("stack", "expected"),
    [
        (
            f"12345 K7MQ-XP2R {SITE}{APP_A}:1:2 Bearer abc /i/zz9 {SITE}{APP_B}:3:4 9876",
            f"<n> <code> {SITE}{APP_A}:1:2 Bearer <t> /i/<code> {SITE}{APP_B}:3:4 <n>",
        ),
        (f"{SITE}{APP_A}:1:2 01012345678", f"{SITE}{APP_A}:1:2 <n>"),
        (f"k7mqxp2r({SITE}{APP_A}:1:2)k7mqxp2r", f"<code>({SITE}{APP_A}:1:2)<code>"),
        (
            f"at ({SITE}{APP_A}:10:20)\nat ({SITE}{APP_B}:30:40) id=aB3dEfGhIjKlMnOpQrStU",
            f"at ({SITE}{APP_A}:10:20)\nat ({SITE}{APP_B}:30:40) id=<t>",
        ),
        (
            f"1234 {SITE}{APP_A}:1:2 https://evil.example/a:5:6 /invites/K7MQ-XP2R 5678",
            f"<n> {SITE}{APP_A}:1:2 <other>:5:6 /invites/<code> <n>",
        ),
    ],
    ids=[
        "before_between_and_after",
        "number_right_after",
        "codes_glued_by_parens",
        "token_after_two_kept",
        "mixed_with_other_address",
    ],
)
def test_text_around_and_between_kept_build_addresses_is_still_filtered(
    app: ReportsApp, stack: str, expected: str
) -> None:
    # C-80g: 남긴 `_app` 주소·위치는 그대로, 그 사이 조각마다 3-6을 한다.
    assert stack_of(app, stack) == expected


def test_without_web_origins_every_address_is_other(reports_factory: ReportsFactory) -> None:
    bare = reports_factory(origins=None)
    assert stack_of(bare, f"{SITE}{APP_A}:1:2") == "<other>:1:2"
    assert stack_of(bare, f"{SITE}/i/K7MQ-XP2R:1:2") == "<other>:1:2"


def test_only_the_configured_origins_count_as_ours(reports_factory: ReportsFactory) -> None:
    only_example = reports_factory(origins=OTHER_SITE)
    assert stack_of(only_example, f"{SITE}{APP_A}:1:2") == "<other>:1:2"
    assert stack_of(only_example, f"{OTHER_SITE}/i/abc:1:2") == "<self>:1:2"


# ---------------------------------------------------------------- 3-6


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        # 3. 초대 코드 경로
        ("failed /i/K7MQ-XP2R/answers", "failed /i/<code>/answers"),
        ("GET /invites/zz9 end", "GET /invites/<code> end"),
        ("/invites/abc?x=1", "/invites/<code>?x=1"),
        ("/i/abc#top", "/i/<code>#top"),
        ("/i/abc", "/i/<code>"),
        # 4. 토큰
        ("Bearer abc.def", "Bearer <t>"),
        ("bearer XYZ", "bearer <t>"),
        ("BEARER tok/en+1==", "BEARER <t>"),
        ("id=aB3dEfGhIjKlMnOpQrStU end", "id=<t> end"),
        ("abc_def-ghi_jkl-mno_p1", "<t>"),
        ("aB3dEfGhIjKlMnOpQrSt", "aB3dEfGhIjKlMnOpQrSt"),
        ("abcdefghijklmnopqrstuvwxyz", "abcdefghijklmnopqrstuvwxyz"),
        ("1" * 21, "<n>"),
        # 5. 초대 코드 모양
        ("K7MQ-XP2R", "<code>"),
        ("abcd-efgh", "<code>"),
        ("code:k7mq-xp2r.", "code:<code>."),
        ("_K7MQ-XP2R_", "_<code>_"),
        ("xK7MQ-XP2R", "xK7MQ-XP2R"),
        ("k7mqxp2r", "<code>"),
        ("(k7mqxp2r)", "(<code>)"),
        ("abcdefgh", "abcdefgh"),
        ("k7mqxp2rz", "k7mqxp2rz"),
        ("12345678", "<n>"),
        # 6. 숫자
        ("123", "123"),
        ("1234", "<n>"),
        ("a1234b", "a<n>b"),
        ("12a34", "12a34"),
        ("010-1234-5678", "010-<code>"),
        ("010 1234 5678", "010 <n> <n>"),
        ("\u0661\u0662\u0663\u0664", "<n>"),
        ("\uff11\uff12\uff13\uff14\uff15", "<n>"),
        ("\u0967\u0968\u0969", "\u0967\u0968\u0969"),
    ],
    ids=[
        "path_i",
        "path_invites",
        "path_query",
        "path_hash",
        "path_end",
        "bearer",
        "bearer_lower",
        "bearer_upper",
        "long_run",
        "long_run_dash_underscore",
        "run_20_kept",
        "letters_only_run_kept",
        "digits_only_run_is_number",
        "code_upper",
        "code_letters_only",
        "code_punct",
        "code_underscore_edges",
        "code_glued_letter_kept",
        "code8",
        "code8_parens",
        "letters8_kept",
        "nine_kept",
        "digits8_is_number",
        "three_digits",
        "four_digits",
        "digits_inside_word",
        "split_digits",
        "phone_dashes_look_like_a_code",
        "phone_spaces",
        "arabic_indic",
        "fullwidth",
        "devanagari_three",
    ],
)
def test_text_filters(app: ReportsApp, text: str, expected: str) -> None:
    assert filtered(app, text) == (expected, expected)


def test_route_and_api_route_are_not_filtered(app: ReportsApp) -> None:
    with capture_lines() as cap:
        assert_204(
            app.post(
                report(error_item("api", route="/i/[code]", api_route="/invites/{code}/answers"))
            )
        )
    (line,) = client_lines(cap, "client_error")
    assert line["route"] == "/i/[code]"
    assert line["api_route"] == "/invites/{code}/answers"


# ---------------------------------------------------------------- 성질


ALNUM = string.ascii_letters + string.digits
codes8 = st.text(alphabet=ALNUM, min_size=8, max_size=8).filter(
    lambda s: any(c.isdigit() for c in s) and any(c.isalpha() for c in s)
)
codes_dashed = st.tuples(
    st.text(alphabet=ALNUM, min_size=4, max_size=4), st.text(alphabet=ALNUM, min_size=4, max_size=4)
).map("-".join)
phones = st.text(alphabet=string.digits, min_size=8, max_size=8).map(lambda s: "010" + s)
tokens = st.text(alphabet=ALNUM + "_-", min_size=21, max_size=48).filter(
    lambda s: any(c.isdigit() for c in s) and any(c.isascii() and c.isalpha() for c in s)
)
seps = st.sampled_from([" ", "\n", ": ", " (", ") ", ", ", "=", "/", "'", '"'])


@settings(
    max_examples=200, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(
    secrets=st.lists(
        st.one_of(
            codes8,
            codes_dashed,
            phones,
            tokens,
            codes8.map(lambda c: f"{SITE}/i/{c}"),
            codes8.map(lambda c: f"https://x.example/invites/{c}?a=1"),
            tokens.map(lambda t: "Bearer " + t),
        ),
        min_size=1,
        max_size=5,
    ),
    glue=st.lists(seps, min_size=6, max_size=6),
)
def test_codes_phones_and_tokens_never_survive_filtering(
    app: ReportsApp, secrets: list[str], glue: list[str]
) -> None:
    text = glue[0] + "".join(s + g for s, g in zip(secrets, glue[1:], strict=False))
    assume(len(text) <= 500)
    message, stack = filtered(app, text)
    for s in secrets:
        core = s.rsplit("/", 1)[-1].split("?", 1)[0].removeprefix("Bearer ")
        assert core not in message, (core, message)
        assert core not in stack, (core, stack)
