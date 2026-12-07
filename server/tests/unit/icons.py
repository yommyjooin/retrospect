"""단위 테스트가 DB에 직접 넣는 닉네임 계정의 아이콘(#76 2a).

닉네임이 있으면 아이콘도 있다(DB CHECK).

이 프로세스에서 아직 쓰지 않은 비교 키를 차례로 준다. `icon_key`는 DB 생성 열이라 넣지 않는다.
"""

from __future__ import annotations

import itertools
import threading

_counter = itertools.count()
_lock = threading.Lock()


def icon_values() -> dict[str, int]:
    """`User(...)`에 넘길 아이콘 9개 열. 부를 때마다 비교 키가 다르다."""
    with _lock:
        n = next(_counter)
    digits = []
    for radix in (5, 4, 8, 8, 8, 8):
        digits.append(n % radix)
        n //= radix
    skin, hair_style, hair_color, headwear_color, accessory_color, outfit = digits
    return {
        "icon_skin": skin,
        "icon_hair_style": hair_style,
        "icon_hair_color": hair_color,
        "icon_headwear": 1,
        "icon_headwear_color": headwear_color,
        "icon_accessory": 1,
        "icon_accessory_color": accessory_color,
        "icon_outfit_color": outfit,
        "icon_scarf_color": 0,
    }
