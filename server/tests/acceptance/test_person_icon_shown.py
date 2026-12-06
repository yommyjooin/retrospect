"""계약: `docs/architecture/contracts/answers.md` "답 (`AnswerItem`)"의 `author_icon`,
"`GET /invites/{code}/summary`"의 `participants[].icon`(#76 2a).

- `author_icon`은 쓴 계정의 지금 아이콘이다. `participants`의 `icon`은 그 계정의 지금 값이다.
- 응답의 `Icon`은 저장한 9개 값 그대로다(없음인 부위의 색 포함). 응답에 `icon_key`는 나오지 않는다.

모양(키 집합)은 `support_answers`의 `assert_answer_item`·`assert_season_summary`가 모든
응답에서 본다.
볼 수 없는 계정에게 남의 아이콘이 오지 않는 것은 `test_summary.py`·`test_answers_list.py`(요약
`null`, 빈 목록)와 `test_nickname_select_leaks.py`(SELECT 결과 행).
"""

from __future__ import annotations

from datetime import timedelta

# isort: split
from tests.acceptance.support import FakeClock
from tests.acceptance.support_answers import AnswerApi
from tests.acceptance.support_icons import icon, icon_key_of

# 모자·장신구가 없음(0)인데 색 값은 0이 아니다: 비교 키에서 다시 만든 아이콘과 다르다.
OWNER = icon(skin=4, hair_style=0, hair_color=2, headwear=0, headwear_color=6, accessory=0,
             accessory_color=3, outfit_color=5, scarf_color=1)  # fmt: skip
WRITER = icon(skin=1, hair_style=3, hair_color=7, headwear=3, headwear_color=2, accessory=0,
              accessory_color=7, outfit_color=0, scarf_color=6)  # fmt: skip
VIEWER = icon(skin=2, hair_style=2, hair_color=0, headwear=0, headwear_color=1, accessory=1,
              accessory_color=4, outfit_color=2, scarf_color=3)  # fmt: skip


def test_answers_and_participants_carry_each_accounts_own_nine_icon_values(
    aapi: AnswerApi, clock: FakeClock
) -> None:
    owner = aapi.person("주인", icon=OWNER)
    writer = aapi.person("쓴이", icon=WRITER)
    viewer = aapi.person("보는이", icon=VIEWER)
    reveal = clock() + timedelta(days=1)
    season = aapi.new_season(owner, ["하나"], reveal_at=reveal)
    code, qid = season["invite_code"], season["questions"][0]["id"]
    mine = aapi.answer(viewer, code, qid, "내 답")
    assert mine["author_icon"] == VIEWER
    aapi.answer(writer, code, qid, "쓴이의 답")

    clock.set(reveal)
    for who in (owner, writer, viewer):
        items = aapi.answers_all(who, code)
        by_author = {a["author_nickname"]: a["author_icon"] for a in items}
        assert by_author == {"쓴이": WRITER, "보는이": VIEWER}, who.nickname
        summary = aapi.summary_ok(who, code)["summary"]
        icons = {p["nickname"]: p["icon"] for p in summary["participants"]}
        assert icons == {"주인": OWNER, "쓴이": WRITER, "보는이": VIEWER}, who.nickname
        text = aapi.summary(who.token, code).text + aapi.answers_page(who.token, code).text
        for value in (OWNER, WRITER, VIEWER):
            assert icon_key_of(value) not in text  # 응답에 `icon_key`는 나오지 않는다
