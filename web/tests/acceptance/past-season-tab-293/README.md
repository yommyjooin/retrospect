> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(#293 조각 1), 2026-12-26. 상태: 구현 전(실패가 정상).

# 인수 테스트: 시즌 탭의 "지난 시즌" 구역 (#293 조각 1)

이 폴더의 파일은 구현이 고치지 않는다. 시험이 틀렸다고 생각하면 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/14-season-list.md` "지난 시즌 구역", `09-past-season.md` "1/8 조각" 1줄, `00-common-states.md` 0-16, `docs/content/past-season-copy-293.md` 1절, 계약 `contracts/seasons.md` "`GET /seasons`".

실행(`web/`): `npx playwright test tests/acceptance/past-season-tab-293 --project chromium-390`

- 가짜 API와 카드 이름 규칙은 `../flow-14`의 것을 쓴다. 서버가 주는 `stage`는 시드에 직접 적는다.
- 기기 시계는 `page.clock.install`로 고정한다(기본 서울 2027-01-10 12:00). 시간으로 기다리지 않는다.

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 |
|---|---|
| 구역 머리글 | `heading` 이름 정확히 "지난 시즌". 지난 시즌이 없으면 DOM에 없다 |
| 카드 | 링크 하나, `href` `/i/{코드}`, 접근 이름 정확히 "{시즌 이름}, {날짜} 공개[, 내가 만듦]" |
| 칩 | 카드 안에서 글이 정확히 "{날짜} 공개"인 요소 |

## 명세 문장 ↔ 시험

| 명세 | 시험 |
|---|---|
| 참여 중 있음 × 지난 시즌 있음: 두 구역, 지난 시즌이 아래 | `active_and_past_seasons_show_two_sections_with_the_past_one_below` |
| 있음 × 없음: "지난 시즌" 머리글 없음 | `without_past_seasons_there_is_no_past_heading` |
| 없음 × 있음: "참여 중"과 빈 상태 문장 없음, 두 버튼 그대로 | `only_past_seasons_show_the_past_section_without_active_heading_or_empty_line` |
| 없음 × 없음: 빈 상태 | `no_seasons_at_all_keep_the_empty_state_without_a_past_heading` |
| 드는 시즌: `stage`가 `past`인 항목 모두 | `section_follows_the_server_stage_and_not_fourteen_days_after_the_reveal`, `sections_and_order_follow_the_rule_for_any_list_and_page_size` |
| 순서: 공개일이 늦은 것이 위 | `the_later_reveal_date_is_higher_whatever_order_the_server_sends`, `order_uses_the_reveal_instant_and_not_the_day_text` |
| 순서: 같으면 받은 순서 | `past_seasons_with_the_same_reveal_at_keep_the_received_order_across_pages` |
| 여러 쪽(`next_cursor`), 한 쪽이라도 실패하면 버림 | `a_past_season_only_on_the_last_page_is_shown_in_order`, `while_a_later_page_is_loading_…`, `failure_on_a_later_page_…` |
| 연 채 전환됨: 다음 불러오기에서 옮겨 감 | `the_card_moves_to_the_past_section_on_the_next_load` |
| 다른 탭에 갔다 돌아오면 다시 받기 전에 바로 보임(목록 캐시 #714 R4) | `only_past_seasons_are_back_at_once_…`, `active_and_past_seasons_are_back_at_once_…` |
| 칩 "{날짜} 공개", 0-16 날짜 | `past_chip_*` 여섯 |
| 내가 주인이면 "내가 만듦", 읽는 이름 | `screen_reader_name_is_title_then_chip_and_owner_mark_only_on_my_season` |
| 칩은 하나("공개 예정"·"공개 완료"·"지난 시즌" 칩 없음) | `past_card_has_no_upcoming_revealed_or_past_season_chip` |
| 닫힌 시즌 × 지난 시즌: "답 받기 멈춤" 없음 | `closed_past_season_has_no_closed_mark_*` 둘 |
| 누르면 그 시즌 마당 주소 | `*_past_card_is_one_link_to_the_yard_of_its_invite_code` 셋 |
| 시즌 수, "아직 안 씀", 달성 표시 없음 | `screen_has_no_count_unanswered_or_achievement_words` |
| 390 폭(과 360)에서 옆 스크롤 없음 | `longest_title_does_not_scroll_sideways_or_hide_the_chips_*` 둘, `the_last_of_many_past_cards_can_be_reached_and_pressed` |

## 보지 않는 것

- 마당 주소를 연 뒤의 화면, 쓰기 거절, "이 시즌은 끝났어요" 카드(조각 2–4).
- 내 제목(#292, 조각 8).
- "참여 중" 카드와 "같은 모양"의 그림(색, 여백). 디자인 확인 몫이다.
- 탭을 연 채 전환 시각이 지날 때 카드가 그대로인지. 목록을 다시 받는 때는 `../feedback-714b`가 본다.
- 다른 계정으로 바뀐 뒤 늦게 온 앞 계정의 목록. 목록 전체의 규칙이라 `../feedback-714b/list-cache-accounts.e2e.ts`가 본다.
