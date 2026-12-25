> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #691 조각 D 아지트), 2026-12-22. 명세 main d4aecc0(PR #699). 상태: 구현 전(실패가 정상).

# 인수 테스트: 아지트 12-22(#691) — 안내 말풍선 한 번 재생, 쓰기 안내 숨김, 기념품 카드 누름, 엽서 이름 줄과 우표

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/11-azit-diary.md`의 12-22 #691 절 — "안내 말풍선의 한 번 재생", "쓰기 안내 숨김", "분기표: 내 아지트"(숨김 있음·없음 줄), "말풍선 단추 자리 (12-21 #644)"·"멈춤 (#593)"의 12-22 보이는 조건과 크기 줄, "말풍선(내 아지트)" 글 정렬, "기념품 카드 누름", "기념품 이름 줄과 우표". `docs/product/requirements/azit.md` 12-22 줄. `docs/design/system.md` 5-1(도구 알약)·7-1(엽서·우표 토큰). 대표 원문 flows 16-B #691 줄.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4191 npx playwright test tests/acceptance/azit-691 --project=chromium-390` | 이 폴더 e2e |
| `PW_PORT=4191 npx playwright test tests/acceptance/azit-691/play.e2e.ts tests/acceptance/azit-691/card.e2e.ts --project=webkit-390` | iPhone 쪽(WebKit) 한 번 재생·카드 누름 |

- CI: `ci.yml` web-e2e `--list` 확인에 `card hint play postcard`, WebKit 목록에 `play`·`card`(아지트는 iPhone에서 보는 화면). `tests/rules/ci-steps.test.ts`도 같이.

## 테스트 방식

- 가짜 API를 새로 만들지 않는다. 내 아지트·남의 아지트는 `../azit-bubble/world.ts`(→ `../azit-tab/fake-api.ts` 지금 = 서울 2026-12-20 낮, `../azit-visit/fake-api.ts`), 로그아웃·다른 계정은 `../diary/accounts.ts`. 2027·2038·케이크 기념품은 가짜 응답으로 만든다.
- 판: 보통 판 키(`dev:azit-bubble=on`)를 스스로 적는다(`../azit-bubble/hidden-edition.ts`).
- 글 바뀜(4초)은 가짜 시계(`page.clock`)로 잰다(알림 줄 2초는 12-22 #714에서 뺐다). 흔들림(2.4초 주기 2번)과 반짝(튀기 8px)은 CSS 애니메이션일 수 있어 가짜 시계와 상관없이 움직인다고 본다. 그래서 "5초·10초" 시험은 가짜 시계를 5초 넘기고 실제 시간도 나타난 때부터 5초(10초)가 지나기를 기다린 뒤 400ms 동안 잰다. 흔들림은 세로 자리 폭 1px 이상이면 흔들림, 0.5px 미만이면 섬. 반짝은 방 안 그 기념품 그림(`img` 이름 = 기념품 이름)과 자손 상자 윗변이 3px 이상 움직이면 튐으로 본다.
- "나타난 때"는 테스트가 처음 본 때다. 실제로 나타난 때보다 늦을 수 있어(폴링) 실제 경과는 그 이상이다.
- 4초 바뀜 경계를 재는 시험(두 안내 시간표, 글꼴 늦음, 불러온 뒤)은 브라우저가 적은 나타난 때(`world.ts` `watchAppearanceFromStart`·`watchAppearance`)부터 가짜 시계로 3.6초를 넘긴다(`runFromAppearance`, 불러온 뒤 시험은 같은 계산을 시험 안에서). 시험이 첫 글을 보고 시계를 멈추기까지의 틈이 느린 WebKit에서 0.4초를 넘어 "4초 전"이 쓰기 안내를 봤다(PR #720 CI, 12-23).
- "아무 일 없음"(곧 올 카드 누름, 숨김 뒤 기념품 안내 누름, 남의 방 기념품 누름)은 누른 뒤 실제 0.6초 동안 시트·알림 줄이 생기지 않는지 본다(없음을 보려면 시간이 필요하다).
- 우표 색: `--postage-N-face`를 계산된 rgb로 바꿔(`world.ts` `tokenColor`) 카드 안에 그 배경색(또는 SVG fill)인 요소가 있는지 본다. 색 번호는 `world.ts` `postageIndex`(이름 표 색 칸, 없으면 (시작 번호 + (해 − 2026)) mod 12).
- 이름 표는 `../azit-tab/helpers.ts` `NAME_TABLE`·`keepsakeName` 한 곳에 둔다. 대표가 새 이름을 지으면 PM이 그 표에 한 줄을 더한다.

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 내 아지트 | 받은 기념품 카드 | `button` 이름 정확히 "{기념품 이름}, 방에서 보기"(예 "2026 회고 트리, 방에서 보기"), 항목(`listitem`) 안 단추 하나, 링크 없음, 높이 64 이상(항목 높이 − 2 이상) | flows "기념품 카드 누름" 요소·접근 이름·누르는 영역 |
| 내 아지트 | 곧 올 기념품 카드 | 항목 안에 `button`·`link` 없음 | 같은 표 "누를 수 있는 카드" |
| 내 아지트 | 알림 줄 | (12-22 #714에서 뺌) "방 안에 놓여 있어요"와 카드 안 `role="status"`가 어디에도 없다 | 대표 12-22 #714, 시안 `design/explorations/1222-714/azit-714.md` B, `../feedback-714/README.md` |
| 내 아지트 | 이름 줄 | 항목 안 글이 정확히 기념품 이름인 요소. 한 줄(`white-space: nowrap`·`text-overflow: ellipsis`·`overflow-x: hidden|clip`) | "기념품 이름 줄과 우표" 이름 줄 |
| 내 아지트 | 소인 | 글이 정확히 해 네 자리인 요소, `aria-hidden` 안, 13px 이상, 우표 면의 오른쪽 아래 절반, 면 밖으로 8px 넘게 나가지 않음. 카드의 `aria-hidden` 부분 글은 해뿐 | 소인·소인 글자 크기·화면 읽기 |
| 내 아지트 | 우표 면 | 계산된 배경색(또는 SVG fill) = `var(--postage-N-face)`, `aria-hidden` 안, 이름 줄 왼쪽. 면 안 가장 큰 `svg`·`img`·`canvas`(그림) 가운데 = 면 가운데(±2px) | 우표 색, 그림, system.md 7-1 |
| 공통 | 토큰 | `:root`에 `--postage-0-face`…`--postage-11-face`, `--postage-0-art`…`--postage-11-art`, `--postmark` | system.md 7-1 |
| 내 아지트 | 쓰기 안내 숨김 키 | `localStorage['seen:azit-bubble-hint']`(값 아무거나) | flows "쓰기 안내 숨김" 저장 |
| 내 아지트 | 말풍선 편집·멈춤 단추 | 단추 상자 48×48 이상, 안에서 배경·테두리가 보이는 가장 넓은 요소의 높이 36(±1), 단추와 자손(::before·::after 포함)에 `box-shadow`·`drop-shadow` 없음 | flows 크기 줄, system.md 5-1 도구 알약 |
| 말풍선 | 글 | 글 줄마다 가로 가운데 = 몸통(배경·테두리가 있는 가장 가까운 조상) 가운데(±2.5px), 줄 묶음 세로 가운데도 같음 | "말풍선(내 아지트)" 글 정렬 |

## 명세 → 테스트

### 안내 말풍선의 한 번 재생 (`play.e2e.ts`)

| 명세 | 테스트 |
|---|---|
| 시간표 두 안내: 0초 기념품 안내, 4.0–4.3초 쓰기 안내, 뒤로 바뀌지 않음 | `two_guides_show_the_keepsake_guide_until_4s_then_change_once_to_the_write_guide_and_never_back` |
| 시험 문장 "나타난 뒤 5초 시점과 10초 시점의 글과 위치가 같다"(두 안내·쓰기 안내만 받은 것/곧 올 것) | `guide_text_and_position_are_the_same_at_5s_and_10s_after_it_appears_{two-guides,write-guide-only-received,write-guide-only-upcoming}` |
| 0초 흔들림 시작 | `the_guide_bobs_while_it_plays` |
| 2번째 주기 끝에서 섬(주기 중간에서 끊지 않음, 제자리) | `the_bob_stops_at_its_rest_position_where_reduced_motion_shows_the_same_guide` |
| 들어올 때: 방 화면이 새로 그려짐(새로고침·다른 탭에서 돌아옴·뒤로) | `redrawing_the_room_plays_the_guide_again_from_the_keepsake_guide_{reload,tab-away-and-back,back}` |
| 같은 아지트 탭을 다시 누름 → 다시 재생하지 않음 | `pressing_the_azit_tab_again_does_not_replay_the_guide` |
| 불러오는 중 → 받음: 안내 말풍선이 나타나는 그때 0초 | `the_play_starts_when_the_guide_appears_after_loading_not_when_the_room_opens` |
| 0초 = 나타난 때: 글꼴 파일이 2.5초 늦어도 기념품 안내가 방 준비 즉시 보이고 4초는 그때부터 센다(QA 반려 12-22) | `with_slow_fonts_the_guide_shows_the_keepsake_guide_as_soon_as_the_room_is_ready_and_counts_from_there` |
| 재생 중 마우스가 말풍선 위: 글 바뀜 안 셈, 흔들림은 2번 뒤 섬, 나가면 남은 시간 뒤 | `hovering_the_guide_mid_play_holds_the_text_change_but_the_bob_still_ends_and_leaving_continues` |
| 재생 중 쓰기 시트가 열림 → 닫으면 안내 말풍선이 다시 나오지 않음 | `opening_the_sheet_mid_play_and_closing_it_empty_does_not_bring_the_guide_back` |
| 움직임 줄이기 켜짐: 재생 안 함, 첫 글에 섬 | `reduced_motion_the_guide_does_not_play_and_stands_on_its_first_text_{two-guides,write-guide-only}` |
| 재생 중 움직임 줄이기 켜짐: 그 글에 섬, 흔들림 멎음 | `turning_reduced_motion_on_mid_play_stands_on_the_shown_text_and_stops_the_bob` |
| 움직임 줄이기 꺼짐(보는 중): 다시 재생 안 함 | `turning_reduced_motion_off_while_viewing_does_not_replay_the_guide` |
| 기념품 안내만(숨김 있음): 재생 안 함, 서 있음 | `hint.e2e.ts` `with_the_hide_key_and_no_keepsakes_only_the_keepsake_guide_stands_still_*` |
| 기념품 안내만(닉네임 짓기 전), 숨김 판, 아지트 말풍선 여럿·하나 | 그대로: `../azit-bubble/mine.e2e.ts`·`pause.e2e.ts`·`hidden.e2e.ts` |
| 멈춤 단추 보이는 조건: 목록 여럿만(빔·하나·숨김 있음이면 없음, 숨김과 상관없이 여럿이면 있음), 같은 화면에서 여럿으로 저장하면 생김 | `pause_button_is_absent_and_the_edit_button_stays_{two-guides,write-guide-only,hint-hidden-keepsake-guide-alone,hint-hidden-empty-spot,one-bubble}`, `pause_button_is_shown_for_two_or_more_saved_bubbles_{two-bubbles,three-bubbles,three-bubbles-with-hint-hidden}`, `saving_two_bubbles_in_an_empty_azit_brings_the_pause_button_on_the_same_screen` |
| 크기: 도구 알약 보이는 36 / 누르는 48, 그림자 없음 | `edit_and_pause_buttons_show_a_36px_pill_inside_a_48px_press_area_without_shadow` |
| 말풍선 글 가운데 정렬(한 줄·두 줄, 안내·아지트 말풍선, 내 아지트·남의 방) | `my_azit_bubble_text_is_centered_horizontally_and_vertically_{my-one-line-bubble,my-long-bubble,write-guide,keepsake-guide}`, `visited_azit_bubble_text_is_centered_horizontally_and_vertically` |

### 쓰기 안내 숨김 (`hint.e2e.ts`)

| 명세 | 테스트 |
|---|---|
| 닫힘 ① 닫기(닫기 단추·Esc), 바로 바뀜, 요청 없음 | `closing_without_saving_writes_the_hide_key_and_leaves_only_the_keepsake_guide_{close-button,escape}` |
| 닫힘 ② 빈 칸만 저장(요청 없이 닫힘) | `saving_only_an_empty_field_closes_without_a_request_and_hides_the_write_guide` |
| 닫힘 ③ 0개 저장 성공("비웠어요" 그대로) | `saving_zero_bubbles_successfully_hides_the_write_guide_and_still_shows_the_cleared_toast` |
| 닫힘 ④ 저장 실패 뒤 닫기 | `closing_after_a_failed_save_keeps_the_list_empty_and_hides_the_write_guide` |
| 연 길과 상관없음(안내 말풍선으로 연 시트) | `opening_the_sheet_by_pressing_the_guide_and_closing_it_empty_hides_the_same_way` |
| 숨긴 뒤: 기념품 목록이 있으면 사람 위 비움 + 편집 단추 | `with_keepsakes_closing_empty_clears_the_spot_above_me_and_keeps_the_edit_button_{upcoming-only,received}` |
| 알림 없음(토스트·문장·알림 자리) | `hiding_adds_no_toast_no_sentence_and_no_announcement` |
| 움직임 줄이기 켜짐도 같은 규칙 | `reduced_motion_closing_empty_also_hides_the_write_guide` |
| 들지 않는 것: 저장 성공(하나 이상), 원래 있던 목록 | `saving_one_bubble_successfully_does_not_write_the_hide_key`, `closing_the_sheet_over_an_existing_list_does_not_write_the_hide_key` |
| 키 없음 → 쓰기 안내 있음 | `without_the_hide_key_the_empty_azit_plays_the_two_guides` |
| 키 있음(값 아무거나) × 목록 없음 → 기념품 안내만 서 있음, 누름 없음 | `with_the_hide_key_and_no_keepsakes_only_the_keepsake_guide_stands_still_{json-mark,any-value}`, `with_the_hide_key_pressing_the_lone_keepsake_guide_does_nothing` |
| 키 있음 × 곧 올 것만·받은 것 있음 → 비움 | `with_the_hide_key_and_keepsakes_the_spot_above_me_is_empty_{upcoming-only,received}` |
| 하나·여럿은 숨김과 상관없음 | `the_hide_key_does_not_touch_saved_bubbles_{one-bubble,two-bubbles}` |
| 다시 보이지 않음(저장했다가 다시 모두 지워도, 새로고침) | `after_hiding_saving_bubbles_then_clearing_them_again_keeps_the_write_guide_hidden`, `the_hide_key_survives_a_reload` |
| 키를 적지 못함 → 이 화면만 숨김, 다시 그리면 보임 | `when_the_hide_key_cannot_be_written_the_guide_hides_on_this_screen_and_comes_back_after_redrawing` |
| `401`로 닫힘 → 키를 적지 않음, 웹 첫 주소 | `unauthorized_401_on_save_does_not_write_the_hide_key_and_goes_to_the_first_address` |
| 두 탭: 다른 탭은 새로 그릴 때 숨음 | `another_tab_hides_the_write_guide_only_after_it_redraws_the_room` |
| 로그아웃 때 지움, 같은 기기 다음 계정은 쓰기 안내를 봄 | `logout_removes_the_hide_key_and_the_next_account_on_this_device_sees_the_write_guide` |
| 남의 방: 상관없음 | `the_visited_room_ignores_the_hide_key` |
| 숨김 판: 키를 적지 않음 | `hidden_edition_never_writes_the_hide_key` |

### 기념품 카드 누름 (`card.e2e.ts`)

| 명세 | 테스트 |
|---|---|
| 받은 카드만 단추, 접근 이름 "{이름}, 방에서 보기", 링크 아님 | `received_card_is_one_button_named_with_the_keepsake_name_then_view_in_room_{tree-2026-from-the-name-table,tree-2025-not-in-the-table}` |
| 누르는 영역 카드 전체, 64 이상 | `received_card_press_area_is_the_whole_card_at_least_64px_tall` |
| 곧 올 카드는 단추가 아니다, 눌러도 아무 일 없음 | `upcoming_card_is_not_a_button_and_pressing_it_does_nothing` |
| (12-22 #714) 알림 줄 없음, 튀기만 | `pressing_a_received_card_shows_no_notice_line_after_the_bounce`, `pressing_a_card_announces_no_notice_status` |
| 누르면 ① 방 안 그 기념품이 한 번 반짝(튀기) | `pressing_a_received_card_bounces_that_keepsake_in_the_room_once` |
| 다시 누름: 다시 반짝 | `pressing_the_same_card_again_after_the_bounce_bounces_again` |
| 다른 받은 카드: 그 기념품이 반짝, 줄 없음 | `pressing_another_received_card_bounces_that_keepsake_and_shows_no_line` |
| 누름이 카드 높이·다른 카드 위치를 바꾸지 않음(1px 미만) | `pressing_a_card_does_not_change_the_card_height_or_move_other_cards` |
| 누르면 ③ 주소·스크롤·말풍선·멈춤 그대로, 방이 화면 밖은 생기지 않음(스크롤 안 옮김) | `pressing_keeps_the_address_scroll_bubble_pause_and_opens_nothing_and_sends_nothing` |
| 초점 그대로, Enter·Space | `keyboard_{enter,space}_presses_the_card_and_focus_stays_on_it` |
| 초점 순서: 편집 단추 → 방 아래 받은 카드 | `tab_reaches_the_received_cards_after_the_edit_button`(Chromium) |
| 움직임 줄이기: 빛·별·튀기 없음(12-22 #714 뒤 알림 줄도 없음) | `reduced_motion_pressing_a_card_shows_neither_bounce_nor_notice_line` |
| 남의 아지트 없음 | `the_visited_room_has_no_view_in_room_button_and_pressing_a_keepsake_shows_no_line` |

### 기념품 이름 줄과 우표 (`postcard.e2e.ts`, `../azit-tab/arrival.e2e.ts`)

| 명세 | 테스트 |
|---|---|
| 이름 표 트리 × 2026 = "2026 회고 트리"(받은·곧 올) | `received_tree_2026_card_name_line_is_2026_reminiscence_tree_from_the_name_table`, `upcoming_tree_2026_card_shows_the_same_name_and_the_reveal_day_line` |
| 표에 없는 (오브제, 해) → "{해} {오브제 기본 이름}" | `a_year_missing_from_the_name_table_shows_year_and_default_object_name_{upcoming-2027,received-2027,received-2025}` |
| 같은 오브제 여러 해는 이름 줄로 구분 | `two_years_of_the_tree_are_told_apart_by_their_name_lines` |
| 화면 읽기: 이름 한 번, 해를 두 번 읽지 않음, 곧 올 것은 이어서 공개일 줄 | `received_card_reads_the_name_once_and_the_year_only_once`, `upcoming_card_reads_the_name_once_then_the_reveal_day_line` |
| 소인: 해 네 자리만, `aria-hidden`, 13px 이상 | `postmark_holds_only_the_four_digit_year_is_aria_hidden_and_at_least_13px_{received-2026,upcoming-2026,received-2025}` |
| 토큰 `--postage-N-face/-art`, `--postmark` | `postage_tokens_for_all_twelve_colors_and_the_postmark_exist` |
| 우표 색 ① 색 칸 ② 공식(음수 +12, 13번째 해, 케이크 8) | `stamp_face_uses_the_postage_color_of_the_table_or_the_formula_{tree-2026-table-color-0,tree-2027-formula-1,tree-2025-formula-negative-wraps-to-11,tree-2038-thirteenth-year-wraps-to-0,cake-2026-formula-8,cake-2025-formula-7}` |
| 같은 해 다른 오브제는 색 칸이 비면 색이 다름 | `tree_and_cake_of_the_same_year_get_different_stamp_colors_without_a_chosen_color` |
| 짜임(우표 왼쪽·이름 오른쪽), 그림 가운데, 소인 오른쪽 아래·칸 안 | `stamp_sits_left_of_the_name_line_with_the_picture_centered_and_the_postmark_bottom_right_{received,upcoming}` |
| 곧 올 기념품은 그림만 흐림(면·소인·이름 또렷), 받은 것은 흐림 없음 | `upcoming_card_blurs_only_the_picture_and_keeps_the_face_postmark_and_name_sharp`, `received_card_has_no_blur` |
| 이름 줄 한 줄, 넘치면 말줄임(360·390·1280) | `name_line_is_one_line_and_ends_with_an_ellipsis_when_it_overflows_{w360,w390,w1280}` |
| 도착 장면 엽서: 이름 줄 = 이름 표 이름, 소인, 버튼 위 | `../azit-tab/arrival.e2e.ts` `arrival_scene_lays_one_postcard_with_the_name_line_and_a_hidden_postmark_year_above_the_place_button` |
| 지우기 확인 줄의 기념품 이름 | `../azit-tab/keepsake-line.e2e.ts`·`../madang-delete`(helpers `keepsakeName`이 이름 표를 쓴다) |

### 분기표: 내 아지트(12-22 줄) → 테스트

| 줄(불러오기 × 다이어리 × 닉네임 × 목록) | 테스트 |
|---|---|
| 받음 × 받음·목록 없음 × 있음 × 빔·숨김 없음 | `play.e2e.ts` 한 번 재생 시험 전부, `pause_button_is_absent_…_two-guides` |
| 받음 × 받음·목록 없음 × 있음 × 빔·숨김 있음 | `with_the_hide_key_and_no_keepsakes_only_the_keepsake_guide_stands_still_*`, `with_the_hide_key_pressing_the_lone_keepsake_guide_does_nothing`, `pause_button_is_absent_…_hint-hidden-keepsake-guide-alone` |
| 받음 × 곧 올 것만·받은 것 있음 × 있음 × 빔·숨김 없음 | `guide_text_and_position_…_write-guide-only-{received,upcoming}`, `the_guide_bobs_while_it_plays`, `pause_button_is_absent_…_write-guide-only` |
| 받음 × 곧 올 것만·받은 것 있음 × 있음 × 빔·숨김 있음 | `with_the_hide_key_and_keepsakes_the_spot_above_me_is_empty_{upcoming-only,received}`, `pause_button_is_absent_…_hint-hidden-empty-spot` |
| 받음 × 실패 × 있음 × 빔·숨김 없음/있음 | 쓰지 않음: #489 뒤 기념품은 `GET /me/azit`의 `keepsakes`로 와서 "다이어리 실패"가 따로 생기지 않는다(`../azit-bubble/README.md` 모호한 점 1과 같다) |
| 받음 × 아무거나 × 있음 × 하나 | `../azit-bubble/mine.e2e.ts`, `the_hide_key_does_not_touch_saved_bubbles_one-bubble`, `pause_button_is_absent_…_one-bubble` |
| 받음 × 아무거나 × 있음 × 여럿 | `../azit-bubble/mine.e2e.ts`·`pause.e2e.ts`, `the_hide_key_does_not_touch_saved_bubbles_two-bubbles`, `pause_button_is_shown_for_two_or_more_saved_bubbles_*` |
| 불러오는 중·실패·짓기 전 | 그대로: `../azit-bubble/mine.e2e.ts`·`buttons.e2e.ts` |

## 테스트하지 않는 것

- 재생 중 브라우저 탭이 숨겨짐(가려짐): Playwright에서 탭 숨김을 믿을 만하게 흉내 내지 못한다.
- 다이어리 실패 뒤 "다시 시도하기"로 안내 글이 바뀜(쓰기 안내만 → 두 안내): 위 분기표 "실패" 줄과 같은 이유로 생기지 않는다.
- 쓰기 시트 닫힘 중 시트 밖 누르기·아래로 밀기: 시트 덮개 자리가 정해지지 않았다(`../azit-bubble/README.md` 모호한 점 8과 같다). 닫기 단추·Esc로 본다.
- 계정 삭제 때 키 지움: 로그아웃만 본다.
- 숨김 판 동안 키를 "읽지 않음": 화면으로 볼 수 없다.
- 이름 표 색 칸이 비었거나 0–11 밖일 때 공식 색: 이름 표가 웹 코드 안에 있어 e2e로 넣을 수 없다. 2026 트리 색 칸 0만 본다.
- 방에 그 기념품 그림이 없을 때 반짝 없이 알림 줄만: 그리지 못하는 기념품을 만들 길이 없다(케이크도 그린다).
- 반짝의 "빛과 별": 모양이 designer 값이라 그림 윗변 움직임(튀기)만 본다. 우표 그림 색(`--postage-N-art`)은 토큰이 있는지만 본다.
- 여럿 도착(엽서 겹침 한 장면, 버튼 하나, 개수 낱말 없음, 키를 모두 적음): 마당 세 때에서 둘 이상이 한 번에 도착하는 가짜 상태를 흐름 03 가짜 API로 만들 길이 정해지지 않았다.

## 모호한 점

1. 케이크의 "오브제 기본 이름"이 정해지지 않았다(flows "새 오브제를 더하는 절차 4, content-writer"). 옛 copy 5절 "모르는 오브제는 {해} 기념품"을 그대로 기대한다(`../azit-tab/helpers.ts` `keepsakeName`). 화분은 `object_type` 값이 계약에 없어 쓰지 않았다.
2. 쓰기 안내 숨김 키의 로그아웃 규칙 "다른 `seen:` 키와 함께 지운다": 지금 로그아웃은 둘러보기 `seen:` 키를 남긴다(`../azit-tab/logout.e2e.ts`). 숨김 키는 장면 키처럼 지운다고 읽었다.
3. `401`로 시트가 닫힐 때 "로그아웃과 같이 기기 키가 지워진다": 키를 적지 않음(없던 키가 없음)만 본다. 이미 있던 키를 지우는지는 보지 않는다.
4. 도구 알약 "보이는 높이 36": 단추 안 배경·테두리가 보이는 가장 넓은 요소의 높이로 잰다. 바깥 단추(48)에 배경을 칠하면 보이는 높이가 48로 재진다(명세 "바깥 단추 48, 안쪽 보이는 면 36"과 같은 뜻으로 읽음).
5. 말풍선 글 세로 가운데: 몸통 상자(꼬리 그림 제외)의 가운데와 비교한다. 꼬리를 몸통 상자 안 패딩으로 그리면 어긋난다.
6. "소인이 우표 칸 밖으로 나가지 않는다": 우표 칸(점선 바깥틀)을 공개 이름으로 찾을 수 없어 면 상자 + 8px 안으로 본다.
7. "멈춤 단추 위치(말풍선 편집 단추 왼쪽, 방 바닥 오른쪽 아래)"는 12-22 #677에서 방 아래 한 줄로 옮겼다(`../azit-bubble/README.md` #677). flows 표의 "방 그림 안 바닥" 문장은 #677 이전 문장으로 읽었다.
