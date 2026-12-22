> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #700), 2026-12-22. 상태: 구현 전(새 시험 대부분이 지금 실패한다. 아래 "테스트 자체 검증").

# 인수 테스트: 답 동작 메뉴 짧은 탭·포인터로 엶 포커스·메뉴 밖 누름 (#700)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

대표 원문(12-22, 실기기): "지금 내 다이어리에서 ... 가볍게 누르면 아래 선택 박스들 안 뜨고 길게 눌러야지 뜨고, 심지어 떠도 고치기는 회색바탕으로 칠해져있음." 결정: "그리고 ... 버그는 명세 바꿔". 뒤 결정(12-22): "표준방식으로 바꿔. 코딩을 똑바로 해야지 이상하게 하고있어"(WAI-ARIA 메뉴 버튼 패턴: ⋯에 click이 올 때 연다, 메뉴 밖 누름은 시작될 때 닫는다). 명세 7470f50a.

명세: `docs/design/flows/11-azit-diary.md` "답 동작 메뉴 열기와 포커스 (12-22 #700)"(상태 이름, 열기, 메뉴 밖 누름, 포커스, 포인터로 연 뒤 키, 줄 누르기, 닫은 뒤와 다시 열기, 경계, 시험), ❓Q11-700a(추천 A로 쓴다: `hover: hover` 기기에서만 옅은 올림 모양, 강조와 다른 모양), `03-answer.md` "내 답 읽기의 [지우기]"(마당 ⋯도 같은 규칙), `docs/product/requirements/diary.md` 12-22 #700, `17-conflicts.md` C-700b.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/answer-menu --project chromium-390 --project webkit-390` | 이 폴더 e2e |

- CI: `ci.yml` web-e2e의 `--list` 확인(일곱 파일)과 WebKit job 목록(`tests/acceptance/answer-menu` 폴더)에 넣었다. `tests/rules/ci-steps.test.ts` 기대도 맞췄다. 실기기 iOS 고장이라 WebKit에서도 돈다.
- `touch-phases.e2e.ts`는 Chromium에서만 돈다(CDP 터치. WebKit에서는 건너뛴다. 같은 규칙의 마우스 시험은 `press.e2e.ts`에서 두 브라우저로 돈다).

## 테스트 방식

- 세 곳(`places.ts` `PLACES`): `diary-card` 다이어리 목록 카드의 ⋯(`../diary` 가짜, 공개 전 링크 시즌, 줄 셋), `diary-page` 다이어리 한 장 화면의 ⋯(`../season-view` 가짜), `madang-read` 마당 내 답 읽기의 ⋯(`../madang-delete` 가짜, 줄 "지우기" 하나). 다른 폴더 파일은 고치지 않고 가져다 쓴다.
- 짧은 탭: `locator.tap()`. Chromium·WebKit 모두 터치 시작·끝 뒤 click까지 보낸다. 첫 판 구현은 pointerup에서 열고 따라온 click이 메뉴를 닫았다(실기기 고장과 같은 순서, 2026-12-22 확인). 명세는 "⋯에 click이 올 때 연다"라 따로 click을 보내지 않는다.
- 열린 동안 ⋯ 위를 다른 요소가 덮을 수 있어(구현에 따라), 열린 채 ⋯를 다시 누를 때는 요소가 아니라 ⋯의 자리를 누른다(`page.touchscreen.tap`, `page.mouse.click`).
- 누르기·움직이기·떼기를 나눠야 하는 터치(길게 누름, 미끄러짐, 끌어 스크롤, 메뉴 밖 누름의 시작): Chromium CDP `Input.dispatchTouchEvent`(`places.ts` `Touch`). CDP 터치는 떼면 click을 보낸다(길게 눌러도). WebKit은 마우스 down·move·up으로 본다.
- 누름 없는 click(키보드·화면 읽기 꼴): `new MouseEvent("click", {detail: 0})`(`bareClickOn`). 근거: UI Events는 포인터가 아닌 활성화(키보드 등)로 생긴 click의 `detail`을 0으로 둔다. React Aria `isVirtualClick`도 `detail === 0 && !pointerType`으로 가른다. 2026-12-22 QA 4차 전에는 detail 1로 보냈다. detail 1인 click은 브라우저가 누름 없이 보내지 않는 꼴이라, 구현이 이 꼴에 맞춰 판별을 좁히면 옛 브라우저의 손가락 탭을 누름 없는 click으로 잘못 본다.
- 옛 브라우저 손가락 탭(click이 PointerEvent가 아니라 MouseEvent로 오는 판, 예: iOS 16 Safari): ⋯에 pointerdown·pointerup(touch) 뒤 MouseEvent click(detail 1)(`legacyMouseEventTap`). 포인터로 엶이어야 한다.
- click이 오지 않는 누름(아이폰 Safari 길게 누름): 요소에 `pointerdown`·`pointerup`만 보낸다(`pointerPressWithoutClick`).
- 메뉴 밖 누름의 점: 메뉴 상자 아래(또는 위) 60px, 왼쪽 20px. 메뉴·⋯ 상자 밖이고 맨 위 요소가 메뉴·⋯가 아닌지만 본다. 그 점을 무엇이 받는지(덮개 요소 등)는 가정하지 않는다(`outsidePoint`).
- "열린 채 남는다"·"열리지 않는다"는 시간이 지난 뒤의 상태라 정해진 시간(300–500ms)을 화면 안에서 애니메이션 프레임마다 지켜본다(`menuStaysFor`, `menuNeverAppearsFor`). 그 밖의 기다림은 화면 상태를 기다린다.
- 강조: 메뉴 안 `[data-highlighted]` 수와 포커스가 있는 요소로 본다(`highlightState`). 포인터로 엶 = 포커스가 `role="menu"` 자체, 줄 포커스 없음, `data-highlighted` 0개.
- 포커스 고리: `outline`이 있거나 `:focus-visible`이면 고리로 본다. ⋯의 "열림 표시 색이 사라짐"은 열기 전과 닫은 뒤의 계산된 모양(배경·글자색·그림자·outline)이 같은지로 본다.
- 마우스 올림(❓Q11-700a A): `hasTouch: false` 묶음에서 본다(터치를 켠 설정에서는 브라우저가 `hover: none`). 모양은 designer라 "올리면 계산된 모양이 바뀐다"와 "올린 줄에 포커스 고리가 없고 ↓는 첫 줄부터"만 본다.

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| ⋯ | `button` 이름 정확히 "이 답에 할 수 있는 것", 열리면 `aria-expanded="true"` | 다이어리 README, 03 W1 |
| 메뉴 | `role="menu"` 하나. 접근 가능한 이름 "이 답에 할 수 있는 것". 포인터로 열면 이 요소에 포커스(고리 없음) | 11 #700 "포커스" 표 |
| 줄 | `role="menuitem"`. 키보드로 고른 줄에 포커스와 `data-highlighted`(Bits UI가 쓰는 표시. 다른 부품으로 바꾸면 같은 뜻의 `data-highlighted`를 둔다) | 11 #700 "상태 이름" 강조 |
| 지우기 확인 창 | `dialog`·`alertdialog` 이름 "이 답을 지울까요?" | 다이어리·03 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `places.ts` | 세 곳 열기, 강조·포커스 관찰, 시간 지켜보기, CDP 터치, 메뉴 밖 점 재기(`outsidePoint`), 메뉴 밖에서 끌어 뗌(`outsideDrag`), click 없는 누름(`pointerPressWithoutClick`) |
| `tap.e2e.ts` | 열기 표(짧은 탭 → 열리고 남음, 여는 click 뒤 연 누름이 닫지 않음, 같은 ⋯에 click → 닫힘, 빠르게 두 번 → 닫힌 채), 포커스 표 포인터로 엶(탭), 경계 "키보드 붙인 태블릿", 줄 누르기 "그 줄에 click"(탭)·"키보드로 엶 × 손가락으로 줄", 메뉴 밖 탭 |
| `touch-phases.e2e.ts` | 여는 때(click에서 엶, 닿을 때 열지 않음), 길게 누름: click 없으면 안 열림·click 오면 열림, 끌어 스크롤 → 안 열림, ⋯ 밖으로 미끄러져 뗌 → 안 열림, 줄을 누른 채 메뉴 밖·다른 줄로 미끄러져 뗌 → 동작 없음, 줄을 길게 누름: click 오면 동작·없으면 동작 없음 |
| `press.e2e.ts` | 마우스: 포커스 표 포인터로 엶(세 곳)·메뉴 이름(세 곳), 여는 때(click에서 엶), ⋯ 밖으로 미끄러짐, 같은 ⋯ 다시 누름, 두 번 누름, 메뉴 상자 고리 없음, 포인터로 닫음, 줄 미끄러짐 2가지, 같은 줄 뗌, Q11-700a A |
| `keys.e2e.ts` | 포커스 표 키보드로 엶(세 곳), 포인터로 연 뒤 키 표, 닫은 뒤와 다시 열기 표 |
| `tab.e2e.ts` | 포인터로 연 뒤 키 표 "Tab: 이 절은 바꾸지 않는다" = #483 메뉴(WAI-ARIA 메뉴 버튼): Tab·Shift+Tab은 메뉴를 닫고 포커스는 ⋯에서 누른 것과 같은 자리로. 포인터로 엶·키보드로 엶 × 세 곳 |
| `bare-click.e2e.ts` | 누름 없는 click → 열고 남고 첫 줄 포커스(❓Q11-700b A). 이벤트 순서 (a) 문서를 연 바로 뒤, (b) 탭으로 열고 닫은 바로 뒤, (c) click 없는 pointerdown·pointerup → 안 열림 → 그 뒤 click |
| `outside-press.e2e.ts` | 메뉴 밖 누름 표 전부(세 곳 또는 다이어리 카드), 경계 표 "다른 답의 ⋯"·"하단 탭"·"끌어 뗀 뒤 ⋯ 탭", 열기 표 "열린 채 같은 ⋯를 누르고 click 없이 끝남". 옛 `stale-scrim`·`scrim-second-press`(덮개 가정)를 대신한다 |

그대로 둔 기존 시험: `../diary/action-menu.e2e.ts` keyboard 묶음(Enter로 열어 첫 줄 포커스). 이름을 `opening_the_menu_with_the_keyboard_puts_focus_on_the_first_row_and_arrow_keys_move_between_rows`로, 머리 주석과 근거 주석을 "키보드로 엶"(#700)으로 고쳤다(C-700b). 기대 값은 바꾸지 않았다.

## 명세 표 줄 → 시험 (7470f50a 판)

`{place}` = `diary_card`, `diary_page`, `madang_read`.

| 표 · 줄 | 시험 |
|---|---|
| 열기 · 여는 때(⋯에 click) | `the_menu_opens_when_the_finger_lifts_not_when_it_touches`, `the_menu_opens_when_the_mouse_button_is_released_not_when_pressed`(결과 그대로, 근거 click) |
| 열기 · 짧게 한 번 누르고 뗌 | `a_short_tap_on_the_more_button_opens_the_menu_and_it_stays_open_after_the_finger_lifts`(세 곳 × 두 브라우저) |
| 열기 · Enter·Space / ↓·↑ | `opening_with_{enter,space,arrow_down,arrow_up}_puts_focus_on_the_first_row`(세 곳) |
| 열기 · 누름 없는 click | `a_bare_click_without_pointer_events_right_after_the_document_opens_opens_the_menu`, `a_bare_click_right_after_a_pointer_tap_opened_and_closed_the_menu_opens_it_again`, `a_pointer_press_without_a_click_does_not_open_the_menu_and_a_bare_click_after_it_does` |
| 열기 · 길게 누르고 뗌 | `pointerdown_and_pointerup_without_a_click_on_the_more_button_do_not_open_the_menu`(click 없음), `a_long_press_on_the_more_button_followed_by_a_click_opens_the_menu`(click 옴), 마우스 길게 누름은 `the_menu_opens_when_the_mouse_button_is_released_not_when_pressed` |
| 열기 · 누른 채 끌어 스크롤 | `dragging_from_the_more_button_to_scroll_does_not_open_the_menu` |
| 열기 · ⋯ 밖으로 미끄러져 뗌 | `sliding_off_the_more_button_before_lifting_does_not_open_the_menu`, `pressing_the_more_button_and_sliding_off_before_release_does_not_open_the_menu` |
| 열기 · 여는 click 뒤 | 짧은 탭 시험 전부(따라온 click이 닫지 않음), `after_an_outside_drag_a_short_tap_on_the_more_button_opens_the_menu_and_it_stays_on_{place}` |
| 열기 · 열린 채 같은 ⋯에 click | `tapping_the_more_button_again_while_open_closes_the_menu_and_it_stays_closed`, `pressing_the_same_more_button_again_while_open_closes_the_menu_and_it_stays_closed` |
| 열기 · 열린 채 같은 ⋯를 누르고 click 없이 끝남 | `pressing_the_open_menus_more_button_and_sliding_off_without_a_click_keeps_the_menu_open` |
| 열기 · 빠르게 두 번 | `two_quick_taps_on_the_more_button_end_with_the_menu_closed`, `a_double_click_on_the_more_button_ends_with_the_menu_closed` |
| 메뉴 밖 누름 · 시작됨 → 닫힘, 포커스 ⋯ | `an_outside_press_closes_the_menu_when_it_starts_before_it_is_released_on_{place}`, `tapping_outside_a_tap_opened_menu_closes_it_without_doing_the_action_there` |
| 메뉴 밖 누름 · 아래 요소 동작 없음 | `an_outside_horizontal_mouse_drag_on_the_diary_page_closes_the_menu_and_does_not_turn_the_page`(pointer 이벤트로 움직이는 아래 요소, 대조 포함), `an_outside_{tap,mouse}_on_another_card_closes_the_menu_without_opening_that_card`, `an_outside_{tap,mouse}_on_another_more_button_closes_the_menu_and_does_not_open_another`, `an_outside_tap_on_a_bottom_tab_closes_the_menu_without_moving`(마우스는 `../diary/action-menu.e2e.ts`). 링크·입력칸: 아래 모호한 점 7 |
| 메뉴 밖 누름 · 끌기로 이어짐 | `an_outside_press_that_turns_into_a_drag_closes_the_menu_and_it_stays_closed_on_{place}` |
| 메뉴 밖 누름 · 끝난 뒤 새 누름 | `after_an_outside_drag_closed_the_menu_a_bare_click_on_the_more_button_opens_it_with_focus_on_the_first_row_on_{place}`, `a_new_tap_{0ms,250ms,700ms}_after_an_outside_drag_on_the_bottom_tab_moves_to_that_tab`, `a_new_tap_{0ms,250ms,700ms}_after_an_outside_drag_on_another_more_button_opens_its_menu`, `after_closing_by_{escape,back,pick_row}_then_dragging_outside_a_short_tap_on_{place}_opens_the_menu_and_it_stays`(back은 다이어리 카드만) |
| 메뉴 밖 누름 · 메뉴 안에서 시작 | `a_press_on_the_menu_border_does_not_close_the_menu_on_{place}`, 줄 누르기 시험 |
| 메뉴 밖 누름 · 안에서 시작해 밖에서 뗌 | `pressing_a_row_and_sliding_out_of_the_menu_before_release_does_nothing_and_keeps_it_open`, `sliding_a_finger_off_a_row_out_of_the_menu_before_lifting_does_nothing_and_keeps_the_menu_open` |
| 메뉴 밖 누름 · 밖에서 시작해 안에서 뗌 | `a_press_that_starts_outside_and_ends_on_a_menu_row_closes_the_menu_and_does_not_do_the_row_on_{place}` |
| 메뉴 밖 누름 · 오른쪽·가운데 단추 | `a_{right,middle}_button_press_outside_closes_the_menu` |
| 포커스 · 포인터로 엶 | `a_short_tap_opens_with_no_row_highlighted_and_focus_on_the_menu_box`(세 곳), `a_mouse_opened_menu_has_no_row_highlighted_and_focus_on_the_menu_box`(세 곳), `the_menu_box_is_named_like_the_more_button`(세 곳), `the_menu_box_draws_no_focus_ring_when_opened_by_pointer`, `a_long_press_on_the_more_button_followed_by_a_click_opens_the_menu` |
| 포커스 · 키보드로 엶 | `opening_with_{enter,space,arrow_down,arrow_up}_puts_focus_on_the_first_row`(세 곳) |
| 포커스 · 누름 없는 click | bare-click 세 시험(첫 줄 포커스, detail 0) |
| 포커스 · 포인터로 엶(옛 브라우저 MouseEvent click) | `on_a_browser_whose_tap_click_is_a_plain_mouse_event_a_tap_still_opens_as_a_pointer_open` |
| 포인터로 연 뒤 키 · ↓·↑ | `the_down_arrow_after_a_pointer_open_focuses_the_first_row`(세 곳), `after_a_tap_open_the_down_arrow_key_focuses_the_first_row`(세 곳), `after_a_pointer_open_the_down_arrow_starts_at_the_first_row_then_moves_one_row_at_a_time`, `after_a_pointer_open_the_up_arrow_also_starts_at_the_first_row_not_the_last`, `enter_after_moving_to_a_row_with_the_arrow_does_that_rows_action` |
| 포인터로 연 뒤 키 · Enter·Space | `{enter,space}_with_no_row_highlighted_does_nothing_and_keeps_the_menu_open`(세 곳) |
| 포인터로 연 뒤 키 · Esc | `escape_after_a_pointer_open_closes_the_menu_and_focus_returns_to_the_more_button`(세 곳) |
| 포인터로 연 뒤 키 · Tab | `{tab,shift_tab}_in_a_{pointer,keyboard}_opened_menu_closes_it_and_moves_focus_like_from_the_more_button`(세 곳) |
| 줄 누르기 · 눌려 있음(눌림 모양) | 직접 보지 않음(모양은 designer). 떼면 사라짐은 줄 미끄러짐 시험 |
| 줄 누르기 · 그 줄에 click | `pressing_and_releasing_on_the_same_row_does_that_rows_action`, `tapping_the_delete_row_in_a_tap_opened_menu_opens_the_delete_window_and_it_stays`(세 곳), `enter_after_moving_to_a_row_with_the_arrow_does_that_rows_action` |
| 줄 누르기 · 줄 밖으로 미끄러져 뗌 | `pressing_a_row_and_sliding_{out_of_the_menu,to_another_row}_before_release_does_nothing_and_keeps_it_open`, `sliding_a_finger_{off_a_row_out_of_the_menu,from_one_row_to_another}_before_lifting_does_nothing_and_keeps_the_menu_open` |
| 줄 누르기 · 끌어 메뉴 뒤 스크롤 | 따로 없음(모호한 점 3) |
| 줄 누르기 · 줄을 길게 누르고 뗌 | `a_long_press_on_a_row_followed_by_a_click_does_that_rows_action`, `pointerdown_and_pointerup_without_a_click_on_a_row_do_nothing_and_keep_the_menu_open` |
| 줄 누르기 · 키보드로 엶 × 손가락 | `a_keyboard_opened_menu_then_tapping_a_row_does_that_rows_action` |
| 줄 누르기 · 마우스 올림(Q11-700a A) | `hovering_a_row_with_a_mouse_draws_no_focus_ring_and_the_down_arrow_still_starts_at_the_first_row`, `on_a_hover_capable_device_hovering_a_row_shows_a_hover_look` |
| 닫은 뒤 · 포커스는 ⋯ | `escape_after_a_pointer_open_…`, `an_outside_press_closes_the_menu_when_it_starts_…`, `after_a_pointer_close_the_more_button_has_focus_but_no_focus_ring_and_no_open_look` |
| 닫은 뒤 · 포인터로 닫음 | `after_a_pointer_close_the_more_button_has_focus_but_no_focus_ring_and_no_open_look` |
| 닫은 뒤 · 줄을 골라 창이 열림 | 시험 없음(이 절은 바꾸지 않는다) |
| 닫은 뒤 · 닫았다 다시 엶 | `a_pointer_reopen_after_a_keyboard_open_leaves_no_highlight`, `a_pointer_reopen_after_moving_with_arrow_keys_leaves_no_highlight`, `a_keyboard_reopen_after_a_pointer_open_puts_focus_on_the_first_row` |
| 경계 · 키보드 붙인 태블릿 | `after_a_tap_open_the_down_arrow_key_focuses_the_first_row` |
| 경계 · 컴퓨터 마우스 | `press.e2e.ts` 전부 |
| 경계 · 화면 읽기 | `the_menu_box_is_named_like_the_more_button`, bare-click 세 시험. 실기기 확인은 명세 몫 |
| 경계 · 아이폰 길게 누름 | `pointerdown_and_pointerup_without_a_click_on_the_more_button_do_not_open_the_menu`(뒤 짧은 탭이 엶도 본다) |
| 경계 · 다른 답의 ⋯ / 하단 탭 | 위 "메뉴 밖 누름 · 아래 요소" 줄 |
| 경계 · 끌어 뗀 뒤 ⋯ 탭 | `after_an_outside_drag_a_short_tap_on_the_more_button_opens_the_menu_and_it_stays_on_{place}` |
| 경계 · 네트워크·두 기기·움직임 줄이기 | 시험 없음("영향 없음"·"지금 규칙") |

지운 시험(7470f50a): `a_long_press_on_the_more_button_opens_the_menu_like_a_short_tap`, `stale-scrim.e2e.ts` 전부(`after_an_unfinished_press_outside_then_closing_by_…`), `scrim-second-press.e2e.ts` 전부(`a_new_press_outside_{250ms,700ms}_after_an_unfinished_one_closes_the_menu_on_…`). 이름 바꿈: `a_bare_click_after_a_pointer_press_that_got_no_click_opens_the_menu` → `a_pointer_press_without_a_click_does_not_open_the_menu_and_a_bare_click_after_it_does`.

## 테스트 자체 검증 (2026-12-22, 첫 판 명세 기준. 아래 "덮개"는 그때 구현의 요소다)

- 지금 코드(6e919448, chromium-390·webkit-390, 69개 × 2): 94개 실패, 38개 통과, 6개 건너뜀(WebKit의 CDP 터치). 실패 이유는 기능 부재·고장 재현이다: 짧은 탭이 열자마자 닫힘(세 곳, 두 브라우저), 포인터로 열면 포커스가 메뉴 상자가 아님(탭은 첫 줄, 마우스는 ⋯·body), 메뉴 이름 없음, ↑로 열리지 않음, 포인터로 연 뒤 ↓가 첫 줄로 가지 않음, 마우스는 누를 때 열림, ⋯ 밖으로 미끄러져도 열림, 다른 줄로 미끄러져 떼면 그 줄을 고름. 통과 38개는 지금도 맞는 지킴 시험이다(키보드 Enter·Space·↓로 엶, 끌어 스크롤, 같은 ⋯ 다시 누름, 두 번 누름, 같은 줄 뗌, 닫은 뒤 ⋯ 모양, 올림 모양 등).
- 폐기용 사본에 이 규칙대로 만든 참조 메뉴(Bits UI 대신 직접 만든 menu: 손을 뗄 때 엶, 덮개는 열린 뒤 시작한 누르기만 셈, 줄은 같은 줄에서 누르고 뗀 click으로 고름)를 넣었다. 이 폴더 chromium-360·chromium-390·webkit-390 × 두 번 402개 통과(건너뜀 12). 기존 `../diary/action-menu`·`../diary/actions`·`../season-view/diary`·`../madang-delete/flow` 150개도 통과.
- 그 위에 틀린 구현을 넣었다(chromium-390·webkit-390):
  1. 포인터로 열어도 첫 줄 포커스(옛 M-6) → 62개 실패
  2. 덮개가 아무 click에나 닫힘(지금 고장 모양) → 30개 실패(짧은 탭 시험 전부)
  3. 누를 때 엶 → 53개 실패
  4. 누른 줄과 상관없이 손을 뗀 줄을 pointerup에서 고름 → 8개 실패(마우스 다른 줄 미끄러짐, 탭 뒤 지우기 창이 남는지)
  5. pointerup의 target(터치는 처음 누른 줄에 묶임)으로 줄을 고름 → 6개 실패. 다만 CDP 터치 미끄러짐 시험은 이 변형을 잡지 못했다: Chromium이 손가락 이동을 스크롤 몸짓으로 보고 pointercancel을 보내 pointerup이 오지 않는다. 미끄러짐의 "동작 없음"은 마우스 시험이 주로 지킨다.

## 테스트 자체 검증 2 (2026-12-22, QA 반려 뒤 세 파일)

- 지금 구현(4549cf02, chromium-390·webkit-390): `tab` 24개 모두 실패(Tab·Shift+Tab에 메뉴가 닫히지 않음). `stale-scrim` Chromium 7개 모두 실패(다시 탭한 메뉴가 바로 닫힘, QA 재현과 같음). WebKit 마우스 꼴 3개는 통과(재현하지 못함, 고장은 Chromium 터치 시험이 잡는다). `bare-click` 2개 실패(click을 보낸 때: 문서를 연 뒤 474ms·532ms).
- 버린 사본(`scratchpad/td700/fix`)에서 QA 권고대로 고친 구현(덮개 누름 표시를 열 때·닫을 때 풀기, 처음 `lastUp` = -Infinity): `stale-scrim`·`bare-click` 모두 통과.
- `tab`의 기대가 "지금 규칙"인지 #700 전 구현(6e919448, Bits UI)에서 봤다: 키보드로 연 Tab·Shift+Tab 12개(세 곳 × 두 브라우저) 모두 통과. 포인터로 연 쪽은 그 구현이 포인터로 열어도 첫 줄에 포커스를 둬서 앞부분에서 실패한다(#700이 바꾼 부분).
- 뒤로 가기 길은 다이어리 목록 카드에서만 본다. 한 장 화면·마당 글쓰기에서 메뉴가 열린 채 뒤로 가기를 하면 메뉴와 함께 그 창도 닫힌다. #700 전 구현에서도 같다(아래 모호한 점 5).

## 테스트 자체 검증 3 (2026-12-22, QA 2차 반려 뒤)

- `scrim-second-press` 지금 구현(24c37faf): Chromium 250ms 6개(세 곳 × chromium-360·390) 실패(메뉴가 닫히지 않음, QA 재현과 같음). 700ms 대조 6개 통과. WebKit 6개는 건너뜀: 마우스 꼴(덮개를 누르고 메뉴 테두리에서 뗌)에서 메뉴가 이미 닫혀 둘째 누름이 볼 것이 없다.
- `bare-click` 지금 구현: 통과. 보낸 때 509ms(chromium-360)·500ms(chromium-390)·485ms(webkit-390). 버린 사본에서 처음 값을 `lastUp = 0`으로 되돌리면 세 프로젝트 모두 실패(열리지 않음).
- 남는 위험: 보낸 때가 600ms에 가깝다(약 100ms 여유). 느린 CI에서 세 번 모두 넘으면 "시험의 전제" 메시지로 실패한다. 구현 결함이 아니라 이 시험이 경계를 못 본 것이다.

## 테스트 자체 검증 4 (2026-12-22, bare-click을 이벤트 순서로)

- 600ms 전제는 옛 구현의 시간 창을 겨냥한 것이었다. 병렬 부하에서 새로 고침 뒤 ⋯가 약 970ms에 그려져 전제가 깨졌다. 그래서 시각은 annotation으로만 남기고, 성질("포인터 없이 온 click은 늘 연다")을 이벤트 순서 (a)(b)(c)로 본다. 시간 대기는 없다((c)는 두 애니메이션 프레임만 넘긴다).
- 지금 구현(5cd747bc), chromium-360·chromium-390·webkit-390, 기본 병렬, 두 번씩: (a) 6개 통과. (b) 6개·(c) 6개는 모두 실패한다(click만으로 열리지 않음).
- (b)의 이벤트 순서를 찍어 봤다(Chromium·WebKit 같음): 탭으로 엶(pointerdown·pointerup은 ⋯, 따라온 click은 덮개) → ⋯ 자리 탭(pointerdown·pointerup·click 모두 덮개, 메뉴 닫힘) → 시험의 click(isTrusted false, detail 1, 대상 ⋯, 메뉴 닫힌 채) → 열리지 않는다. 시험의 click보다 늦게 오는 합성 click은 없다. 그래서 실패는 시험 순서가 아니라 구현이 이 click을 앞 포인터 누르기의 뒤따르는 click으로 보고 버린 것으로 본다(구현은 읽지 않았다).
- 4549cf02(처음 값 `lastUp = 0`, 600ms 시간 창): (a)(b)(c) 9개 모두 실패.

## 모호한 점 (보고)

1. 마우스를 줄에 올렸을 때 그 줄에 포커스·`data-highlighted`가 가도 되는지 명세에 없다. 시험은 "올린 줄에 포커스 고리가 없다"와 "그 뒤 ↓는 첫 줄"만 본다(Q11-700a A "강조와 다른 모양"에서 따름).
2. 화살표로 끝 줄에서 ↓(또는 첫 줄에서 ↑)를 누를 때 돌아가는지(처음으로)·멈추는지는 "지금 규칙"이고 적혀 있지 않다. 시험은 끝을 넘는 키를 누르지 않는다.
3. "줄을 누른 채 끌어 메뉴 뒤 화면이 스크롤됨"은 "위 줄과 같다". 메뉴가 열린 동안 뒤 화면이 손가락으로 스크롤되는지 자체가 명세에 없어 따로 시험하지 않았다(줄 밖으로 미끄러짐 시험이 같은 결과를 본다).
4. (풀림, 7470f50a) 길게 누름은 click이 오는지로 가른다. click 없는 꼴은 pointer 이벤트만 보내 만든다(진짜 iOS 터치가 아니라 합성 이벤트, isTrusted false).
5. M-6 "뒤로 가기도 메뉴만 닫는다(화면에 머문다)"가 한 장 화면·마당 글쓰기 안의 ⋯ 메뉴에도 해당하는지 적혀 있지 않다. 지금(#700 전후 모두)은 그 창도 함께 닫힌다. 시험하지 않았다.
6. (풀림, 7470f50a) 누름 없는 click → 첫 줄 포커스(❓Q11-700b A).
7. "메뉴 밖 누름" 표의 아래 요소 중 링크·입력칸은 다이어리·마당 화면에서 메뉴가 열린 동안 메뉴 밖에 안정적으로 보이는 것이 정해져 있지 않아 카드·다른 ⋯·하단 탭으로 대신 본다.
8. "메뉴 밖 누름이 시작됨 → 닫힘"을 시험은 "누름 시작 뒤 누름을 끝내기 전에 메뉴가 없다"로 본다(Playwright가 시작 이벤트를 보낸 뒤 화면을 기다림). 시작 이벤트와 같은 프레임에 닫히는지는 보지 않는다.
10. 한 장 화면 가로 끌기는 마우스로만 본다. CDP 터치 가로 끌기는 메뉴가 없어도 답을 넘기지 않아(대조 실패) 시험이 아무것도 지키지 못한다. 시트 손잡이 끌기는 둘 곳이 없다: 마당 내 답 읽기는 손잡이 있는 시트가 아니라 화면 전체 창이다(2026-12-22 화면).
9. 오른쪽 단추: "브라우저 자체 메뉴는 막지 않는다"는 Playwright로 볼 수 없어 보지 않는다(contextmenu 기본 동작을 막는지 `defaultPrevented`로 볼 수는 있으나 명세가 이벤트 이름까지 정하지 않았다).
