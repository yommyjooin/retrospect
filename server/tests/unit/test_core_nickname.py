"""`app.core.nickname` 구현 세부 (#501). 계약 동작은 인수 테스트가 지킨다."""

from __future__ import annotations

import pytest

from app.core import nickname as core_nickname
from app.features.accounts import nickname_key_of as exported_key_of


def test_accounts_re_exports_the_same_object() -> None:
    assert exported_key_of is core_nickname.nickname_key_of


@pytest.mark.parametrize(
    ("raw", "key"),
    [
        ("Gini", "gini"),
        ("\uff27\uff49\uff4e\uff49", "gini"),
        (" gini ", "gini"),
        ("포근한 털실", "포근한털실"),
        ("관리자", "관리자"),  # 막는 이름은 보지 않는다
        ("가" * 20, "가" * 20),
        ("", None),
        ("a" * 21, None),
        ("Gi​ni", None),
        ("ㅤ", None),
        ("́", None),
        ("‍", None),
        ("‍" * 21, None),
    ],
)
def test_lookup_key(raw: str, key: str | None) -> None:
    assert core_nickname.nickname_lookup_key(raw) == key


def test_lookup_key_is_the_key_of_the_cleaned_value_when_the_value_is_storable() -> None:
    for raw in ("  A  b ", "\u3000지\u00a0니", "e\u0301", "\u2764\ufe0f"):
        cleaned = core_nickname.clean_nickname(raw)
        assert core_nickname.nickname_lookup_key(raw) == core_nickname.nickname_key_of(cleaned)
