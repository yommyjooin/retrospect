"""계약(#64): `SolapiSender` 생성자, 시그니처, `repr`.

`docs/architecture/server-foundation.md` "`app.sms`", "실행 환경"(`SOLAPI_*` 규칙):
- `SolapiSender(api_key, api_secret, sender_number, *, base_url="https://api.solapi.com",
  timeout_seconds=5.0, transport=None)`. `SmsSender`를 만족한다.
- 세 값은 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운 뒤 검사한다.
  키·시크릿: ASCII 영문자·숫자 1\u2013128자. 발신번호: 하이픈을 모두 지운 뒤 ASCII 숫자 8\u201312자.
- 어긋나면 `ValueError`. 메시지에 값이 없다. 생성할 때 네트워크에 접속하지 않는다.
- `repr(SolapiSender)`에 `api_secret`, `api_key`가 없다.
"""

from __future__ import annotations

import inspect
import string
import time
from collections.abc import Iterator
from typing import Any

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_solapi import (
    FakeSolapi,
    Script,
    block_real_solapi,
    exception_text,
    make_sender,
    new_key,
    new_sender_number,
    sms_module,
)

ALNUM = string.ascii_letters + string.digits
ASCII_BLANKS = " \t\n\r"


@pytest.fixture(autouse=True)
def no_real_solapi(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    with block_real_solapi(monkeypatch) as blocked:
        yield blocked


# ---------------------------------------------------------------- 시그니처


def test_solapi_sender_has_the_contract_signature_and_satisfies_sms_sender() -> None:
    cls = sms_module().SolapiSender
    params = inspect.signature(cls).parameters
    assert list(params) == [
        "api_key",
        "api_secret",
        "sender_number",
        "base_url",
        "timeout_seconds",
        "transport",
    ]
    positional = inspect.Parameter.POSITIONAL_OR_KEYWORD
    keyword = inspect.Parameter.KEYWORD_ONLY
    assert [p.kind for p in params.values()] == [positional] * 3 + [keyword] * 3
    assert params["base_url"].default == "https://api.solapi.com"
    assert params["timeout_seconds"].default == 5.0
    assert params["transport"].default is None
    assert inspect.iscoroutinefunction(cls.send)
    assert list(inspect.signature(cls.send).parameters) == ["self", "to_e164", "text"]


def test_sms_send_error_is_an_exception_class_in_app_sms() -> None:
    error_type = sms_module().SmsSendError
    assert isinstance(error_type, type)
    assert issubclass(error_type, Exception)


# ---------------------------------------------------------------- 키·시크릿 규칙

VALID_CREDENTIALS: dict[str, str] = {
    "one-char": "a",
    "one-digit": "7",
    "128-chars": ("Ab9" * 43)[:128],
    "mixed": "NCSAYU7YDBXYORXC",
    "padded-space": "  abc  ",
    "padded-tab": "\tabc\t",
    "padded-newlines": "\r\nabc\n\r",
}

INVALID_CREDENTIALS: dict[str, str] = {
    "empty": "",
    "blanks-only": " \t\r\n",
    "129-chars": ("Ab9" * 43)[:129],
    "129-after-strip": "  " + ("x" * 129) + "  ",
    "hyphen": "abc-def",
    "underscore": "abc_def",
    "plus": "abc+def",
    "slash": "abc/def",
    "equals": "abcdef==",
    "inner-space": "abc def",
    "nbsp-padded": "\u00a0abc",
    "vertical-tab-padded": "abc\x0b",
    "form-feed-padded": "\x0cabc",
    "fullwidth": "abc\uff41",
    "arabic-indic-digit": "abc\u0663",
    "superscript-digit": "abc\u00b2",
    "korean": "abc한",
    "accented": "abc\u00e9",
    "long-s": "abc\u017f",
    "nul": "abc\x00",
}


def _cons(api_key: str, api_secret: str, sender_number: str) -> Any:
    return make_sender(api_key, api_secret, sender_number)


@pytest.mark.parametrize("value", list(VALID_CREDENTIALS.values()), ids=list(VALID_CREDENTIALS))
@pytest.mark.parametrize("which", ["api_key", "api_secret"])
def test_ascii_alphanumeric_1_to_128_after_stripping_ascii_blanks_is_accepted(
    which: str, value: str
) -> None:
    args = {"api_key": "k", "api_secret": "s", "sender_number": "01012345678", which: value}
    _cons(**args)


@pytest.mark.parametrize("value", list(INVALID_CREDENTIALS.values()), ids=list(INVALID_CREDENTIALS))
@pytest.mark.parametrize("which", ["api_key", "api_secret"])
def test_any_other_api_key_or_secret_is_a_value_error(which: str, value: str) -> None:
    args = {"api_key": "k", "api_secret": "s", "sender_number": "01012345678", which: value}
    with pytest.raises(ValueError):
        _cons(**args)


# ---------------------------------------------------------------- 발신번호 규칙

VALID_NUMBERS: dict[str, str] = {
    "8-digits": "15881234",
    "8-digits-dashed": "1588-1234",
    "12-digits": "123456789012",
    "mobile": "01012345678",
    "mobile-dashed": "010-1234-5678",
    "seoul-dashed": "02-123-4567",
    "many-hyphens": "--0101234--5678--",
    "padded": " \t010-1234-5678\r\n",
    "blanks-outside-edge-hyphens": " \t-010-1234-5678-\n",
}

INVALID_NUMBERS: dict[str, str] = {
    "empty": "",
    "blanks-only": "  \t",
    "hyphens-only": "---",
    "7-digits": "1234567",
    "7-digits-dashed": "123-4567",
    "13-digits": "1234567890123",
    "13-digits-dashed": "010-1234-5678-90",
    "plus": "+821012345678",
    "inner-space": "010 1234 5678",
    "parens": "(02)1234567",
    "dot": "010.1234.5678",
    "letter": "0101234567a",
    "fullwidth-digits": "\uff10\uff11\uff10\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18",
    "arabic-indic-digits": "\u0660\u0661\u0660\u0661\u0662\u0663\u0664\u0665",
    "en-dash": "010\u20131234\u20135678",
    "nbsp-padded": "\u00a001012345678",
    "vertical-tab-padded": "01012345678\x0b",
    # 계약(de14598): 공백류를 먼저 지우고 하이픈을 지운다. 하이픈 안쪽의 공백류는 남아 틀린다.
    "hyphen-then-tab": "-\t01012345678",
    "tab-then-hyphen": "01012345678\t-",
    "hyphen-then-space": "- 01012345678",
}


@pytest.mark.parametrize("value", list(VALID_NUMBERS.values()), ids=list(VALID_NUMBERS))
def test_sender_number_of_8_to_12_ascii_digits_after_removing_hyphens_is_accepted(
    value: str,
) -> None:
    _cons("k", "s", value)


@pytest.mark.parametrize("value", list(INVALID_NUMBERS.values()), ids=list(INVALID_NUMBERS))
def test_any_other_sender_number_is_a_value_error(value: str) -> None:
    with pytest.raises(ValueError):
        _cons("k", "s", value)


# ---------------------------------------------------------------- 오류 메시지에 값 없음


@pytest.mark.parametrize("which", ["api_key", "api_secret", "sender_number"])
def test_the_value_error_contains_none_of_the_three_values(which: str) -> None:
    good_key, good_secret = new_key(24), new_key(36)
    good_number = new_sender_number()
    tag = new_key(20)
    bad = {
        "api_key": f"bad-{tag}",
        "api_secret": f"{tag} space",
        "sender_number": "0" + "".join(c for c in tag if c.isdigit()).ljust(14, "7") + "x",
    }[which]
    args = {"api_key": good_key, "api_secret": good_secret, "sender_number": good_number}
    args[which] = bad
    with pytest.raises(ValueError) as info:
        _cons(**args)
    exposed = exception_text(info.value)
    for value in [good_key, good_secret, good_number, bad, bad.strip(), tag]:
        assert value not in exposed, f"ValueError에 값이 나옴({which})"


# ---------------------------------------------------------------- 네트워크 없음, repr


def test_constructing_makes_no_request_and_no_name_lookup(no_real_solapi: list[str]) -> None:
    fake = FakeSolapi()
    try:
        script = Script()
        make_sender("k", "s", "01012345678", base_url=fake.url)
        make_sender("k", "s", "01012345678", transport=script.transport)
        make_sender("k", "s", "01012345678")
        time.sleep(0.2)
        assert fake.seen() == []
        assert script.attempts == []
        assert no_real_solapi == [], "생성할 때 이름 풀이(접속 준비)도 하지 않는다"
    finally:
        fake.close()


def test_repr_contains_neither_the_api_key_nor_the_api_secret() -> None:
    key, secret = new_key(32), new_key(40)
    sender = make_sender(key, secret, new_sender_number())
    for shown in (repr(sender), str(sender), f"{sender!r}"):
        assert key not in shown, "repr에 api_key가 나옴"
        assert secret not in shown, "repr에 api_secret가 나옴"


# ---------------------------------------------------------------- 성질


def expect_credential(value: str) -> bool:
    core = value.strip(ASCII_BLANKS)
    return 1 <= len(core) <= 128 and all(c in ALNUM for c in core)


def expect_number(value: str) -> bool:
    core = value.strip(ASCII_BLANKS).replace("-", "")
    return 8 <= len(core) <= 12 and all(c in "0123456789" for c in core)


_OTHER = "_-+/= .\u00a0\x0b\x0c\uff41\uff10\u0663\u00b2\u00e9한\u017f"
_BLANK_PADS = st.text(alphabet=ASCII_BLANKS, max_size=3)


@st.composite
def credentials(draw: st.DrawFn) -> str:
    core = draw(
        st.one_of(
            st.text(alphabet=ALNUM, min_size=0, max_size=130),
            st.text(alphabet=ALNUM + _OTHER, min_size=1, max_size=12),
            st.text(max_size=12),
        )
    )
    return draw(_BLANK_PADS) + core + draw(_BLANK_PADS)


@st.composite
def numbers(draw: st.DrawFn) -> str:
    """하이픈과 공백류가 끝에서 섞이는 값도 만든다(공백류 먼저, 하이픈 다음, de14598)."""
    core = draw(
        st.one_of(
            st.text(alphabet="0123456789-", min_size=0, max_size=16),
            st.text(alphabet="0123456789-+(). \uff10\u0663a", min_size=1, max_size=14),
            st.text(alphabet="0123456789- \t", min_size=8, max_size=16),
        )
    )
    return draw(_BLANK_PADS) + core + draw(_BLANK_PADS)


@settings(max_examples=300, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(key=credentials(), secret=credentials(), number=numbers())
@example(key="a" * 128, secret="b", number="12345678")
@example(key="a" * 129, secret="b", number="12345678")
@example(key="a", secret="b", number="1234567")
@example(key="a", secret="b", number="1234567890123")
@example(key="a", secret="\u0663", number="12345678")
@example(key="a", secret="b", number="-\t01012345678")
@example(key="a", secret="b", number=" -01012345678- ")
def test_the_constructor_accepts_exactly_the_values_the_rule_accepts(
    key: str, secret: str, number: str
) -> None:
    ok = expect_credential(key) and expect_credential(secret) and expect_number(number)
    if ok:
        _cons(key, secret, number)
    else:
        with pytest.raises(ValueError):
            _cons(key, secret, number)
