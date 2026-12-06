"""사람 아이콘(#76 2a) 인수 테스트 도우미.

계약: `docs/architecture/contracts/answers.md` "사람 아이콘", "데이터"(아이콘 열).
테스트의 기대값은 계약 문장을 그대로 옮긴 이 모듈의 함수로 계산한다(구현을 보지 않았다).

자동으로 주는 아이콘(`fresh_icon`)은 `outfit_color == AUTO_OUTFIT`(7)인 비교 키만 쓴다.
테스트가 손으로 정한 아이콘은 `outfit_color`를 7이 아닌 값으로 두면 자동 아이콘과 겹치지 않는다.
"""

from __future__ import annotations

import itertools
import json
import threading
from collections import Counter
from collections.abc import Iterator, Mapping
from typing import Any

__all__ = [
    "AUTO_OUTFIT",
    "COUNTS",
    "ICON_COLUMNS",
    "ICON_KEYS",
    "ICON_PARTS",
    "all_icon_keys",
    "assert_icon",
    "detect_icon_key_generated",
    "fresh_icon",
    "icon",
    "icon_columns",
    "icon_from_key",
    "icon_key_is_generated",
    "icon_key_of",
    "icon_tuple",
    "icon_values_in_rows",
    "icons_do_not_contain_each_other",
    "is_valid_icon",
    "set_icon_key_generated",
    "writable_icon_columns",
]

# 계약 표 순서. (키, 개수). 값은 0 이상 개수 미만의 정수.
ICON_PARTS: tuple[tuple[str, int], ...] = (
    ("skin", 5),
    ("hair_style", 4),
    ("hair_color", 8),
    ("headwear", 5),
    ("headwear_color", 8),
    ("accessory", 2),
    ("accessory_color", 8),
    ("outfit_color", 8),
    ("scarf_color", 8),
)
ICON_KEYS: tuple[str, ...] = tuple(k for k, _ in ICON_PARTS)
COUNTS: dict[str, int] = dict(ICON_PARTS)
# 계약 "데이터": `User`의 9개 정수 열 이름(키 앞에 `icon_`)과 `icon_key`.
ICON_COLUMNS: tuple[str, ...] = tuple(f"icon_{k}" for k in ICON_KEYS)

AUTO_OUTFIT = 7


def icon(**values: int) -> dict[str, int]:
    """9개 키를 모두 가진 아이콘. 주지 않은 키는 0."""
    unknown = set(values) - set(ICON_KEYS)
    assert not unknown, unknown
    return {k: values.get(k, 0) for k in ICON_KEYS}


def is_valid_icon(value: object) -> bool:
    """계약 `Icon`: 키가 정확히 9개, 값은 JSON 정수(bool 아님), `0 <= 값 < 개수`."""
    if not isinstance(value, dict) or set(value) != set(ICON_KEYS):
        return False
    for k, n in ICON_PARTS:
        v = value[k]
        if type(v) is not int or not 0 <= v < n:
            return False
    return True


def assert_icon(value: object) -> dict[str, int]:
    assert is_valid_icon(value), value
    assert isinstance(value, dict)
    return value


def icon_key_of(value: Mapping[str, int]) -> str:
    """계약 `icon_key_of`: 8자리. 없음(0)인 부위의 색 자리는 `-`, `scarf_color`는 들지 않는다."""
    hc = "-" if value["headwear"] == 0 else str(value["headwear_color"])
    ac = "-" if value["accessory"] == 0 else str(value["accessory_color"])
    return (
        f"{value['skin']}.{value['hair_style']}.{value['hair_color']}.{value['headwear']}."
        f"{hc}.{value['accessory']}.{ac}.{value['outfit_color']}"
    )


def icon_from_key(key: str, *, scarf_color: int = 0, none_color: int = 0) -> dict[str, int]:
    """비교 키 하나에 해당하는 아이콘. 없음인 부위의 색은 `none_color`."""
    parts = key.split(".")
    assert len(parts) == 8, key
    skin, hs, hcol, hw, hwc, acc, acc_c, outfit = parts
    return icon(
        skin=int(skin),
        hair_style=int(hs),
        hair_color=int(hcol),
        headwear=int(hw),
        headwear_color=none_color if hwc == "-" else int(hwc),
        accessory=int(acc),
        accessory_color=none_color if acc_c == "-" else int(acc_c),
        outfit_color=int(outfit),
        scarf_color=scarf_color,
    )


def all_icon_keys() -> Iterator[str]:
    """서로 다른 비교 키 전부(380,160개)."""
    for skin, hs, hcol in itertools.product(range(5), range(4), range(8)):
        for hw in range(5):
            for hwc in ["-"] if hw == 0 else [str(c) for c in range(8)]:
                for acc in range(2):
                    for acc_c in ["-"] if acc == 0 else [str(c) for c in range(8)]:
                        for outfit in range(8):
                            yield f"{skin}.{hs}.{hcol}.{hw}.{hwc}.{acc}.{acc_c}.{outfit}"


# ---------------------------------------------------------------- icon_key를 테스트가 쓸 수 있는지
#
# 계약(e1d3912): `icon_key`는 늘 `icon_key_of(9개 값)`이고 DB가 보장한다(생성 열 또는 CHECK).
# 생성 열이면 INSERT·UPDATE에 `icon_key`를 넣을 수 없다. 계약 밖에서 행을 넣는 테스트는 이 차이만
# 따른다: 생성 열이면 9개 열만 쓰고, 아니면 `icon_key`도 함께 쓴다. 어느 쪽인지는 세션의 `engine`
# 픽스처가 head 스키마의 `information_schema`로 한 번 정한다(`set_icon_key_generated`).

_generated: list[bool] = []


def set_icon_key_generated(flag: bool) -> None:
    _generated[:] = [flag]


def icon_key_is_generated() -> bool:
    assert _generated, "engine 픽스처가 icon_key가 생성 열인지 아직 정하지 않았다"
    return _generated[0]


async def detect_icon_key_generated(engine: Any) -> bool:
    from sqlalchemy import text

    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT is_generated FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = 'users' "
                    "AND column_name = 'icon_key'"
                )
            )
        ).all()
    # 열이 없으면(2a 이전 스키마) 생성 열이 아니라고 본다. 열이 있는지는 다른 테스트가 본다.
    return bool(rows) and rows[0][0] == "ALWAYS"


def writable_icon_columns() -> tuple[str, ...]:
    """테스트가 계약 밖에서 직접 쓰는 아이콘 열: 9개 열과, 생성 열이 아니면 `icon_key`."""
    return ICON_COLUMNS if icon_key_is_generated() else (*ICON_COLUMNS, "icon_key")


def icon_columns(value: Mapping[str, int]) -> dict[str, Any]:
    """DB 행에 넣을 값: 9개 열과, 생성 열이 아니면 `icon_key`."""
    out: dict[str, Any] = {f"icon_{k}": value[k] for k in ICON_KEYS}
    if not icon_key_is_generated():
        out["icon_key"] = icon_key_of(value)
    return out


def icon_tuple(value: Mapping[str, int]) -> tuple[int, ...]:
    return tuple(value[k] for k in ICON_KEYS)


# ---------------------------------------------------------------- 자동 아이콘

_AUTO_RADIX = (5, 4, 8, 4, 8, 8)  # skin, hair_style, hair_color, headwear-1, hw색, 장신구 색
_AUTO_SPACE = 5 * 4 * 8 * 4 * 8 * 8
_counter = itertools.count()
_lock = threading.Lock()


def _auto_icon(n: int) -> dict[str, int]:
    digits: list[int] = []
    rest = n % _AUTO_SPACE
    for r in _AUTO_RADIX:
        digits.append(rest % r)
        rest //= r
    skin, hs, hcol, hw, hwc, acc_c = digits
    return icon(
        skin=skin,
        hair_style=hs,
        hair_color=hcol,
        headwear=hw + 1,
        headwear_color=hwc,
        accessory=1,
        accessory_color=acc_c,
        outfit_color=AUTO_OUTFIT,
        scarf_color=n % 8,
    )


def fresh_icon() -> dict[str, int]:
    """이 프로세스에서 아직 내준 적 없는 비교 키의 아이콘(`outfit_color` 7 구역)."""
    with _lock:
        n = next(_counter)
    return _auto_icon(n)


# ---------------------------------------------------------------- SELECT 결과 행의 표지
#
# 아이콘 값은 작은 정수라 문자열 표지로 찾을 수 없다. 두 가지를 본다.
# 1. `icon_key` 문자열(`"3.1.4.2.6.1.5.0"`처럼 점이 7개): `markers_in_rows`의 문자열 표지.
# 2. 9개 열 값: 한 행의 정수 칸(bool 제외)이 그 계정의 9개 값을 (순서와 상관없이) 모두 품으면 그
#    계정의 아이콘 값을 읽은 것으로 본다. 계정마다 9개 값의 묶음이 서로를 품지 않게 골라
#    다른 계정의 행과 헷갈리지 않게 한다. 9개 중 일부 열만 읽는 SELECT는 이 방법으로 찾지 못한다.


def _ints_in(value: Any) -> Iterator[int]:
    if value is None or isinstance(value, bool):
        return
    if isinstance(value, int):
        yield value
    elif isinstance(value, str) and value[:1] in "{[":  # json·jsonb 칸은 문자열로 온다
        try:
            parsed = json.loads(value)
        except ValueError:
            return
        yield from _ints_in(parsed)
    elif isinstance(value, dict):
        for v in value.values():
            yield from _ints_in(v)
    elif isinstance(value, list | tuple):
        for v in value:
            yield from _ints_in(v)
    elif hasattr(value, "values") and callable(value.values):  # asyncpg Record
        for v in value.values():
            yield from _ints_in(v)


def icon_values_in_rows(rows: list[list[Any]], icons: Mapping[str, Mapping[str, int]]) -> set[str]:
    """`icons`(설명 -> 아이콘) 중 9개 값이 한 행의 정수 칸에 모두 들어 있는 것의 설명."""
    found: set[str] = set()
    for row in rows:
        have = Counter(_ints_in(row))
        for what, value in icons.items():
            need = Counter(icon_tuple(value))
            if all(have[v] >= c for v, c in need.items()):
                found.add(what)
    return found


def icons_do_not_contain_each_other(icons: list[Mapping[str, int]]) -> bool:
    """어느 아이콘의 9개 값 묶음도 다른 아이콘의 묶음을 품지 않는다(표지 헷갈림 방지)."""
    bags = [Counter(icon_tuple(v)) for v in icons]
    for i, a in enumerate(bags):
        for j, b in enumerate(bags):
            if i != j and all(b[v] >= c for v, c in a.items()):
                return False
    return True
