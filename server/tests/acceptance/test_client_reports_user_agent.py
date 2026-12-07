"""계약: `contracts/client-reports.md` "User-Agent 거친 값".

`User-Agent`에서 `browser`, `browser_major`, `os`만 뽑고 원문은 버린다. 헤더가 없거나 512바이트를
넘으면 `"other"`, `null`, `"other"`. `browser`는 처음 맞는 규칙(KAKAOTALK → SamsungBrowser →
Edg/OPR/Whale/NAVER( → CriOS/Chrome → Safari+Version → other).
`browser_major`는 0-9999, 9999보다 크면 `browser`는 그대로 두고 `null`(C-80b).
`KAKAOTALK`만 대소문자를 구분하지 않고 그 밖의 조각은 구분한다(C-80c).
"""

from __future__ import annotations

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_client_reports import (
    BROWSERS,
    OSES,
    ReportsApp,
    assert_204,
    client_lines,
    error_item,
    page_view,
    report,
    vital,
)
from tests.acceptance.support_lines import capture_lines, token

IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko)"
)
ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko)"
WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"

CASES: list[tuple[str, str, tuple[str, int | None, str]]] = [
    ("kakao_ios", f"{IPHONE} Mobile/15E148 KAKAOTALK 10.4.5", ("kakaotalk", 10, "ios")),
    (
        "kakao_android_over_chrome",
        f"{ANDROID} Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36;KAKAOTALK/9.9.1",
        ("kakaotalk", 9, "android"),
    ),
    ("kakao_lowercase", f"{IPHONE} kakaotalk 11.0", ("kakaotalk", 11, "ios")),
    ("kakao_no_version", f"{IPHONE} KAKAOTALK", ("kakaotalk", None, "ios")),
    (
        "samsung_over_chrome",
        f"{ANDROID} SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
        ("samsung", 23, "android"),
    ),
    ("edge", f"{WINDOWS} Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0", ("other", None, "other")),
    (
        "opera",
        f"{ANDROID} Chrome/120.0.0.0 Mobile Safari/537.36 OPR/79.0",
        ("other", None, "android"),
    ),
    (
        "whale",
        f"{ANDROID} Whale/3.24.1 Chrome/120.0.0.0 Mobile Safari/537.36",
        ("other", None, "android"),
    ),
    (
        "naver_inapp",
        f"{IPHONE} Mobile/15E148 Safari/605.1 NAVER(inapp; search; 2000; 12.1.0)",
        ("other", None, "ios"),
    ),
    (
        "chrome_android",
        f"{ANDROID} Chrome/131.0.0.0 Mobile Safari/537.36",
        ("chrome", 131, "android"),
    ),
    (
        "chrome_ios",
        f"{IPHONE} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
        ("chrome", 131, "ios"),
    ),
    ("chrome_mac", f"{MAC} Chrome/131.0.0.0 Safari/537.36", ("chrome", 131, "other")),
    (
        "safari_ipad",
        "Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
        "Version/17.1 Mobile/15E148 Safari/604.1",
        ("safari", 17, "ios"),
    ),
    (
        "safari_ipod",
        "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) Version/15.0 Safari/604.1",
        ("safari", 15, "ios"),
    ),
    ("safari_mac", f"{MAC} Version/18.1 Safari/605.1.15", ("safari", 18, "other")),
    ("safari_without_version", f"{IPHONE} Mobile/15E148 Safari/604.1", ("other", None, "ios")),
    ("version_without_safari", f"{IPHONE} Version/17.1 Mobile/15E148", ("other", None, "ios")),
    (
        "firefox",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
        ("other", None, "other"),
    ),
    # C-80b: 9999 경계, 넘으면 browser 그대로 major null
    ("chrome_major_9999", f"{ANDROID} Chrome/9999.0 Mobile", ("chrome", 9999, "android")),
    ("chrome_major_10000", f"{ANDROID} Chrome/10000.0 Mobile", ("chrome", None, "android")),
    ("chrome_major_99999", f"{WINDOWS} Chrome/99999.0.0.0", ("chrome", None, "other")),
    ("chrome_major_zero", f"{WINDOWS} Chrome/0.1", ("chrome", 0, "other")),
    ("crios_major_huge", f"{IPHONE} CriOS/123456789 Mobile", ("chrome", None, "ios")),
    (
        "samsung_major_10000",
        f"{ANDROID} SamsungBrowser/10000.0 Chrome/115.0.0.0 Mobile Safari/537.36",
        ("samsung", None, "android"),
    ),
    ("safari_major_10000", f"{MAC} Version/10000.1 Safari/605.1.15", ("safari", None, "other")),
    ("kakao_major_10000", f"{IPHONE} KAKAOTALK 10000.1", ("kakaotalk", None, "ios")),
    # C-80c: KAKAOTALK 밖의 조각은 대소문자를 구분한다
    ("kakao_mixed_case", f"{IPHONE} KakaoTalk/10.2", ("kakaotalk", 10, "ios")),
    ("chrome_lowercase", "Mozilla/5.0 (X11) chrome/120.0", ("other", None, "other")),
    ("crios_lowercase", f"{IPHONE} crios/120.0", ("other", None, "ios")),
    (
        "samsung_lowercase_falls_to_chrome",
        f"{ANDROID} samsungbrowser/23.0 Chrome/115.0.0.0",
        ("chrome", 115, "android"),
    ),
    ("edge_lowercase_is_not_other", f"{WINDOWS} Chrome/120.0 edg/120.0", ("chrome", 120, "other")),
    ("naver_lowercase_is_not_other", f"{IPHONE} CriOS/120.0 naver(inapp)", ("chrome", 120, "ios")),
    ("safari_lowercase", f"{MAC} version/18.1 safari/605.1.15", ("other", None, "other")),
    ("safari_version_lowercase", f"{MAC} version/18.1 Safari/605.1.15", ("other", None, "other")),
    ("iphone_lowercase", "Mozilla/5.0 (iphone) Chrome/120.0", ("chrome", 120, "other")),
    ("ipad_upper", "Mozilla/5.0 (IPAD) Chrome/120.0", ("chrome", 120, "other")),
    ("android_upper", "Mozilla/5.0 (Linux; ANDROID 14) Chrome/120.0", ("chrome", 120, "other")),
    (
        "android_lowercase_with_iphone_case_wrong",
        "Mozilla/5.0 (iPHONE; android) Chrome/120.0",
        ("chrome", 120, "other"),
    ),
    ("empty", "", ("other", None, "other")),
    ("test_client", "testclient", ("other", None, "other")),
]


def coarse(app: ReportsApp, ua: str | None) -> list[tuple[object, object, object]]:
    with capture_lines() as cap:
        assert_204(app.post(report(page_view(), vital(), error_item()), user_agent=ua))
    lines = client_lines(cap)
    assert len(lines) == 3
    return [(d["browser"], d["browser_major"], d["os"]) for d in lines]


@pytest.mark.parametrize(
    ("ua", "expected"), [(u, e) for _, u, e in CASES], ids=[i for i, _, _ in CASES]
)
def test_user_agent_coarse_values_on_every_line(
    reports: ReportsApp, ua: str, expected: tuple[str, int | None, str]
) -> None:
    assert coarse(reports, ua) == [expected] * 3


def test_no_user_agent_header_is_other_null_other(reports: ReportsApp) -> None:
    assert coarse(reports, None) == [("other", None, "other")] * 3


def chrome_ua_of_bytes(n: int) -> str:
    base = f"{ANDROID} Chrome/131.0.0.0 Mobile Safari/537.36 "
    assert len(base) < n
    return base + "x" * (n - len(base))


def test_a_512_byte_user_agent_is_read(reports: ReportsApp) -> None:
    ua = chrome_ua_of_bytes(512)
    assert len(ua.encode()) == 512
    assert coarse(reports, ua)[0] == ("chrome", 131, "android")


def test_a_513_byte_user_agent_is_other_null_other(reports: ReportsApp) -> None:
    ua = chrome_ua_of_bytes(513)
    assert coarse(reports, ua)[0] == ("other", None, "other")


def test_the_raw_user_agent_never_reaches_a_line(reports: ReportsApp) -> None:
    mark = token("uamark")
    ua = f"{ANDROID} Chrome/131.0.0.0 Mobile Safari/537.36 {mark}"
    with capture_lines() as cap:
        assert_204(reports.post(report(page_view(), error_item()), user_agent=ua))
    lines = cap.lines()
    assert lines
    for ln in lines:
        assert mark not in ln.text and mark not in ln.message
        assert "SM-S918N" not in ln.text


# UA 조각: 규칙의 글자들과 그 비슷한 것(대소문자, 버전 숫자, 구분 글자)을 섞는다.
UA_PIECES = st.sampled_from(
    [
        "KAKAOTALK",
        "kakaotalk",
        "SamsungBrowser/",
        "Edg/",
        "OPR/",
        "Whale/",
        "NAVER(",
        "CriOS/",
        "Chrome/",
        "Safari/",
        "Version/",
        "iPhone",
        "iPad",
        "iPod",
        "Android",
        "iphone",
        "IPAD",
        "android",
        "ANDROID",
        "chrome/",
        "CHROME/",
        "Mozilla/5.0",
        "99999",
        "12345678901234567890",
        "0",
        "17.1",
        "/",
        " ",
        ";",
        "(",
        ")",
    ]
)
UA_TEXT = st.text(alphabet=st.characters(min_codepoint=0x20, max_codepoint=0x7E), max_size=40)


def expected_os(ua: str) -> str:
    """계약의 `os` 규칙(대소문자 구분, C-80c)."""
    if any(w in ua for w in ("iPhone", "iPad", "iPod")):
        return "ios"
    if "Android" in ua:
        return "android"
    return "other"


@settings(
    max_examples=200, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
)
@given(parts=st.lists(UA_PIECES | UA_TEXT, max_size=30), pad=st.integers(0, 600))
def test_any_user_agent_gives_coarse_values_from_the_contract_sets_and_never_the_raw_text(
    reports: ReportsApp, parts: list[str], pad: int
) -> None:
    mark = token("uaprop")
    # 앞뒤 공백은 HTTP가 지울 수 있어 바이트 수가 바뀌므로 글자로 시작하고 끝낸다.
    ua = "M" + "".join(parts) + f" {mark} " + "x" * pad
    with capture_lines() as cap:
        assert_204(reports.post(report(page_view(), error_item()), user_agent=ua))
    lines = client_lines(cap)  # browser_major 범위, other → null도 여기서 본다
    assert len(lines) == 2
    for d in lines:
        assert d["browser"] in BROWSERS and d["os"] in OSES, d
        if len(ua.encode()) > 512:
            assert (d["browser"], d["browser_major"], d["os"]) == ("other", None, "other"), d
        else:
            assert d["os"] == expected_os(ua), (ua, d)
    for ln in cap.lines():
        assert mark not in ln.text and mark not in ln.message
