> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #737 F 묶음, 웹만), 2026-12-24. 명세 커밋 b3aff452·1ff3c7f1·73f34b77·93d5ce37·e31a11d6·3271039e. 상태: 구현 전(실패가 정상).

# 인수 테스트: #737 F 묶음 (대표 12-24 피드백)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:

- `docs/design/flows/03-answer.md` 화면 순서 9, "남긴 뒤 가는 곳 (12-24 #737 F4)", "고치기에서 나가기" 표, "나가기 확인 시트가 뜨는 때와 뜨지 않는 때 (F6)", "나가기 확인 시트의 단추와 닫기 × (F5)", "바꿔 남기기 확인 시트" 버튼 줄.
- `docs/design/flows/02-yard-before.md` 질문 시트 표 "[함께한 사람] 사람 줄 모양 (F9)", "질문 시트의 구역 머리글 (F3)", "모의 API 예시 시즌의 질문".
- `docs/design/flows/07-after-reveal.md` "펼침" 표(남긴 뒤 읽기 시트에 머묾), "[함께한 사람] 칸" 사람 줄 값.
- `docs/design/flows/10-season-manage.md` "화면 이름 (12-24 #730)" 1–31, 10-C 화면 순서 2.
- `docs/content/737f-season-manage-copy.md` A절(관리 문구, 다르면 이 파일이 이긴다), B절 안 1(나가기 단추).
- `docs/product/requirements/my-answer-read-edit.md` "남긴 뒤 가는 곳", "나가기 확인 시트".
- PM 판단(12-24, 대표 결정 아님): Q3-737a A, Q3-737b A, Q7-737d A, Q3-737e A.
- 대표 결정(12-24, 3271039e): Q3-737c B(나만 보기도 시트에 머묾), 관리 밖 이름도 이번에(10-1–10-5), 구역 머리글 접기·펴기(02 "접기와 펴기"), Q7-737g(공개 후 읽기 시트 머리글, 07 7-1–7-7), 아지트 문서 스크롤(11 "방 화면 공통 배치" 11-1–11-7), 모의 질문은 다듬은 문장(2-M1–2-M3).
- `docs/design/flows/07-after-reveal.md` "마당 값 (12-24 #737 F7a)"(시험 문장 2·7–16, e31a11d6).

범위 밖: 시트를 닫을 때의 반짝(Q3-737a, 공개 이름 없음), 다이어리에서 연 글쓰기(바뀌지 않음).

## 실행

| 명령(`web/`)                                                                                           | 하는 일                                |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| `PW_PORT=5292 npx playwright test tests/acceptance/feedback-737 --project=webkit-390 --workers=1`      | 이 폴더 e2e(WebKit 390, 터치)          |
| `PW_PORT=5292 npx playwright test tests/acceptance/feedback-737 --project=chromium-390 --workers=1`    | 같은 것을 Chromium 390                 |
| `npx vitest run tests/acceptance/feedback-737 tests/acceptance/feedback-714-scene/living-yard.test.ts` | 모의 API, 살아 있는 마당 값(순수 함수) |

## 테스트 방식과 가정

- 가짜 API는 있는 것을 고치지 않고 쓴다: 공개 전 `../flow-02/fake-api.ts`, 공개 후 `../flow-03/fake-api.ts`, 시즌 관리 `../flow-04/fake-api.ts`. 대표 질문 11개는 흐름 02 가짜 API의 질문 목록을 바꿔 넣는다(`helpers.ts` `useQuestions`, `zone` 포함).
- **F6 경주 잡기**: 값 차례(기준+ㅎ → 기준 → 기준+하 → 기준 → 기준+한 → 기준 → 기준+한…)를 한 페이지 작업 안에서(사이에 그리기 없음) 보낸다. 조합 이벤트판(compositionstart·update·end, `deleteCompositionText`/`insertCompositionText`)과 보통 입력판 둘, 값 하나에 페이지 작업 하나인 판(진단 세션 순서) 하나, 값 하나에 브라우저 작업(task) 하나인 판(`setTimeout 0`으로 나눔, 옛 코드에서 시트가 뜬 순서) 하나. 한 시험 안에서 8번 되풀이한다.
  - 기다림의 조건: 끝 글이 기기 저장소에 생길 때(03 "쓰던 글 저장" 0.5초). 그 사이 popstate·시트 열림이 끝난다. 정해 둔 시간으로 기다리지 않는다.
  - 셈: `MutationObserver`로 제목 "고친 글을 저장하지 않고 나갈까요?"가 화면에 새로 붙은 횟수를 센다(잠깐 떴다 사라져도 센다).
  - 기록: 글 칸을 누른 직후 `history.length`를 h0로 둔다. 첫 바뀜 뒤 h0+1 이하, 그 뒤 되풀이마다 첫 바뀜 뒤 값과 같아야 한다(바뀐 글 있음 ↔ 없음을 오가도 기록이 늘지 않는다).
- **F6 "열지 않는 것" 표**: 줄마다 고치기(바뀐 글 있음)에서 그 일을 하고, 한 글자를 더 친 뒤 그 글이 저장될 때까지 기다려 센다. 붙여넣기·잘라내기·실행 취소는 `InputEvent` 종류(`insertFromPaste`·`deleteByCut`·`historyUndo`)로 흉내 낸다. 키보드 오르내림·기기 돌림은 뷰포트 크기 바꾸기 + blur로, 다른 앱 다녀옴은 `visibilitychange`(hidden → visible)로 흉내 낸다.
- **F4 초점**: 그 질문 줄 단추(`{질문}, 내 답 보기`)이거나 그 안에 포커스가 있다. 공개 후는 그 내 답 카드("(나)"가 든 단추) 안.
- **F4 높이·스크롤**: 질문 11개 시즌에서 10번 줄을 누르기 전과 남긴 뒤의 시트 상자 높이, 줄 위 첫 스크롤 상자의 `scrollTop`이 각각 2px 안.
- **F9 재기**: 사람 줄 = 공개 전 [함께한 사람] 칸의 보이는 listitem, 공개 후는 사람 줄 단추를 감싼 listitem(없으면 단추). 얼굴 = 줄 안에서 상자가 44×44(±1)인 첫 요소. 구분선 자리 = 줄 상자 위·아래 끝에서 줄 테두리 두께를 뺀 곳. 0.5px 반올림만 받는다.
- **F3 묶음**: 머리글 = `role=heading` 이름이 정확히 "지난날"·"오늘"·"다가올 날". 줄이 어느 머리글 아래인지는 문서 차례(`compareDocumentPosition`)로 본다. 아이콘 = 머리글 안(또는 머리글만 감싼 바로 위 요소 안) 글 없는 aria-hidden 그림 중 14–22px 정사각, 같은 상자는 하나로 센다.
- **모의 단위 시험**: `src/mocks/handlers`를 `msw/node`로 띄워 `GET /invites/7K3M-Q9TD` 응답만 본다(`../flow-04/mock-reveal-question.test.ts`와 같은 방식).

## 구현이 맞춰야 할 공개 이름

| 화면                                  | 요소               | 셀렉터                                                                                                                                                                                            | 근거                       |
| ------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 나가기 확인 시트                      | 시트               | dialog/alertdialog, 이름 "고친 글을 저장하지 않고 나갈까요?"(그대로)                                                                                                                              | 03                         |
| 나가기 확인 시트                      | 단추               | "이어서 하기"(처음 포커스), "나가기". 이름 "닫기"인 단추 없음. 단추는 둘뿐                                                                                                                        | F5                         |
| 바꿔 남기기 확인 시트                 | 단추               | "저장", "이어서 하기"(처음 포커스)                                                                                                                                                                | F5                         |
| 질문 시트 [질문]                      | 구역 머리글        | `role=heading`, 이름 "지난날"/"오늘"/"다가올 날"(아이콘은 aria-hidden)                                                                                                                            | F3                         |
| 질문 시트 [질문]                      | 구역 묶음          | `role=list`(또는 group·region), 이름 = 그 머리글(aria-labelledby)                                                                                                                                 | F3 접근성 줄               |
| 시즌 관리                             | 답 받는 기간 줄    | 단추, 이름이 "답 받는 기간"으로 시작. 보이는 글: 이름 줄 + 값 줄("…까지")                                                                                                                         | 10 화면 이름 1·2           |
| 시즌 관리                             | 확인 창            | dialog/alertdialog 이름 "답 받기를 멈출까요?", "답을 다시 받을까요?", "언제까지 답을 받을까요?"                                                                                                   | 10 화면 이름 3·9·17        |
| 질문 시트·읽기 시트                   | 구역 단추          | 머리글(`heading`) 안 `button` 1개, 이름 = 구역 이름, `aria-expanded`, `aria-controls` = 그 구역 줄 목록 id. 접힌 목록은 `hidden`. 높이 48 이상                                                    | 02 "접기와 펴기"           |
| 공개 후 읽기 시트                     | "공개일 질문" 묶음 | `heading` 이름 "공개일 질문" + 단추. 구역 아이콘 없음                                                                                                                                             | 07 Q7-737g                 |
| 공개 후 마당                          | 눈 겹              | `[data-living-snow="back"]`, `[data-living-snow="front"]` 두 요소. `aria-hidden` 안, `pointer-events: none`, 글자 없음. CSS(Web Animations) 애니메이션이라 `getAnimations()`로 재생 상태가 보인다 | TD, 07 F7a 눈 내림         |
| `src/lib/scene/motion/living-yard.ts` | 새 export          | `livingGapMs`, `livingSlotIsRest`, `bandStarCount`, `sceneTwinklingStarCount`, `livingSnow`, `livingLayersAfterDrops`. 모양은 `living-contract.ts`                                                | TD, 07 F7a 시험 9·13·14·16 |
| 아지트 방 화면                        | 목록 영역          | `role=list`, `tabindex` 없음, 안쪽 스크롤 없음(문서가 스크롤)                                                                                                                                     | 11 "방 화면 공통 배치"     |

## 명세 문장 → 테스트

### F4 남긴 뒤 가는 곳 (`stay-on-sheet-after-save.e2e.ts`)

"남김 성공 뒤" 표 줄 → 테스트:

| 표 줄                                           | 테스트                                                                                                                                                                                  |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 공개 전 × 질문 시트 새 답 × 로그인한 사람       | `new_answer_leave_closes_only_the_writer_and_the_row_becomes_my_answer_with_focus_on_it`                                                                                                |
| 공개 전 × 고쳐 저장(보이는 답)                  | `edit_save_of_a_visible_answer_stays_on_the_sheet_with_the_new_preview_and_focus_on_my_answer`                                                                                          |
| 공개 전 × 고쳐 저장(나만 보는 답)               | `edit_save_of_a_private_answer_stays_on_the_sheet_and_the_row_stays_private`                                                                                                            |
| 다시 남기기 성공                                | `leave_again_of_a_private_answer_stays_on_the_sheet_and_the_row_is_no_longer_private`                                                                                                   |
| 바꿔 남기기 확인 시트 "저장"                    | `replace_confirmation_save_stays_on_the_sheet`                                                                                                                                          |
| 처음 온 사람 × 로그인(번호) → 남김              | `first_time_visitor_phone_login_then_leave_stays_on_the_sheet_and_the_people_tab_lists_me`                                                                                              |
| 닉네임 짓기 전 × 닉네임 짓기 → 남김             | 없음(아래 "빠진 줄" 1)                                                                                                                                                                  |
| 카카오 로그인을 거친 남기기                     | `kakao_login_then_leave_reopens_the_question_sheet_with_that_row_visible_and_focused`                                                                                                   |
| 공개 후 × 읽기 시트 펼친 줄(내 답 카드·쓰기 줄) | `leaving_from_the_write_line_keeps_the_row_unfolded_with_my_new_card_on_top_and_focused`, `saving_an_edit_from_my_card_keeps_the_read_sheet_with_the_row_unfolded_and_focus_on_my_card` |
| 공개 후 × 함께하지 않던 사람이 처음 남김        | 바뀌지 않음. 있는 시험 `../flow-03/outsider.e2e.ts`가 본다                                                                                                                              |
| 다이어리에서 연 글쓰기                          | 범위 밖(바뀌지 않음, `../diary/`)                                                                                                                                                       |
| 나만 보기 성공                                  | `making_my_answer_private_still_goes_to_the_yard_with_its_toast`                                                                                                                        |

"기록", "경계", "절대 일어나지 않는다":

| 문장                                                                               | 테스트                                                                                               |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 성공 뒤 뒤로 한 번 = 시트가 닫히고 마당. 앞으로 가기로 글쓰기가 다시 열리지 않는다 | `after_success_one_browser_back_closes_the_sheet_to_the_yard_and_forward_does_not_reopen_the_writer` |
| 모든 질문에 남김 / 절대 4                                                          | `answering_every_question_shows_no_count_remaining_number_or_done_sentence`                          |
| 절대 6(한 번 누름에 요청 둘)                                                       | `one_press_of_leave_sends_one_request`                                                               |
| 절대 1·2·3                                                                         | 위 표의 테스트마다 본다(시트 보임, "내 답", 미리보기, 초점)                                          |
| 절대 5(시트가 열린 동안 반짝)                                                      | 없음(빠진 줄 2)                                                                                      |
| 실패·남기는 중·`season_closed`                                                     | 바뀌지 않음. 있는 시험(`../flow-02/write.e2e.ts`, `../closed-season/`)이 본다                        |

빠진 줄:

1. 닉네임 짓기 전 × 남김: 흐름 02 가짜 API에 `POST /me/profile`이 없어 이 폴더에서 만들지 않았다. 규칙은 번호 로그인 줄과 같다(표 "위 줄과 같다").
2. 시트 반짝 대기와 반짝 한 번(Q3-737a): 반짝을 셀 공개 이름이 없다. 구현에 `data-` 표식을 요청할지 PM이 정한다.
3. 남김 성공 뒤 새로고침: 앞 판 새로고침 규칙 그대로라 보지 않았다.

### F5 나가기 확인 시트 단추 (`leave-confirm-buttons.e2e.ts`)

| 명세 문장                                             | 테스트                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------ |
| 단추 "이어서 하기" 1, "나가기" 1, "닫기" 0, 옛 글자 0 | `the_sheet_has_keep_going_and_leave_buttons_and_no_close_button`         |
| 처음 포커스 "이어서 하기"                             | `focus_starts_on_keep_going`                                             |
| 절대: 두 단추 같은 이름                               | `the_stay_and_leave_buttons_have_different_names`                        |
| 절대: 나가는 쪽이 꽉 찬 빨강                          | `leave_button_is_not_filled_red`                                         |
| Esc → 시트 0, 글쓰기 열림, 글 그대로                  | `escape_closes_only_the_sheet_and_keeps_the_text_in_edit_mode`           |
| "이어서 하기"·뒤로 = 머문다                           | `keep_button_closes_only_…`, `browser_back_closes_only_…`                |
| "나가기" → 내 답 읽기(서버 본문), 보내지 않음         | `leave_returns_to_read_mode_with_the_server_body_and_sends_nothing`      |
| 제목·설명 그대로                                      | `the_sheet_title_and_sub_line_stay_the_same`                             |
| 바꿔 남기기 시트 "저장"/"이어서 하기", 처음 포커스    | `replace_sheet_buttons_are_save_and_keep_going_with_focus_on_keep_going` |

가림막 누름·끌어내림은 공개 이름이 없어 보지 않는다.

### F6 쓰는 동안 확인 시트 없음 (`no-discard-while-typing.e2e.ts`)

| 명세 문장 / 표 줄                                                | 테스트                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 시험할 문장(누름 → "가나다 abc" → 0, 알약 1 → 빈 곳 → 0 → × → 1) | `tap_then_typing_korean_and_latin_shows_no_confirmation_and_one_save_pill_then_close_opens_it_once`                                                                                                                                                                      |
| 기준+x → 기준 → 기준+y 간격 없이(대표 버그, PM 브리핑)           | `value_flipping_base_plus_x_base_base_plus_y_without_gaps_never_opens_the_confirmation_{composition_events,plain_input_events}`, `value_flips_sent_one_page_call_at_a_time_never_open_the_confirmation`, `value_flips_one_browser_task_each_never_open_the_confirmation` |
| 열지 않는 것: 글 칸 누름                                         | `after_tap_field_again_…`                                                                                                                                                                                                                                                |
| 열지 않는 것: 글자 입력(한글 조합, 영문, 숫자, 이모지, 줄바꿈)   | `after_typing_kinds_…`                                                                                                                                                                                                                                                   |
| 열지 않는 것: 붙여넣기, 잘라내기, 지우기 키, 실행 취소           | `after_paste_cut_delete_undo_…`                                                                                                                                                                                                                                          |
| 열지 않는 것: 커서·고르기·스크롤·높이                            | `after_caret_select_scroll_grow_…`                                                                                                                                                                                                                                       |
| 열지 않는 것: 키보드 오르내림·화면 높이·기기 돌림                | `after_keyboard_up_down_and_rotate_…`                                                                                                                                                                                                                                    |
| 열지 않는 것: 바뀐 글 없음 ↔ 있음                                | `after_pill_appears_and_disappears_…`                                                                                                                                                                                                                                    |
| 열지 않는 것: 0.5초 저장·숨을 때 저장 / 다른 앱 다녀옴           | `after_autosave_and_hidden_save_…`                                                                                                                                                                                                                                       |
| 열지 않는 것: 포커스가 밖으로                                    | `after_focus_leaves_field_…`                                                                                                                                                                                                                                             |
| 여는 것: 머리 닫기 ×, Esc, 뒤로                                  | `after_typing_{close_button,escape,browser_back}_opens_the_confirmation_exactly_once`                                                                                                                                                                                    |
| 여는 것: Esc(조합 중이 아님)                                     | `escape_during_hangul_composition_does_not_open_the_confirmation`                                                                                                                                                                                                        |
| 여는 것: 끌어내림(손잡이), 가림막                                | 없음: "있으면" 줄이고 공개 이름이 없다                                                                                                                                                                                                                                   |
| 절대: 확인 시트가 누름 없이 두 번 이상 열린다                    | 여는 것 테스트마다 "한 번"을 센다                                                                                                                                                                                                                                        |

### F9 사람 줄 (`people-row-spacing.e2e.ts`)

| 명세 문장                                           | 테스트                                                                             |
| --------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 줄 56, 얼굴 44, 가운데, 위·아래 6 이상(390)         | `each_person_row_is_56_high_with_a_44_face_centered_and_at_least_6_from_each_line` |
| 얼굴이 구분선에 닿지 않는다                         | 위 테스트 + `faces_never_touch_the_next_or_previous_row`                           |
| 구분선은 모든 줄이 같다(내 줄 아래도)               | `every_row_has_the_same_separator_style_including_my_row`                          |
| 07: 읽기 시트 사람 줄도 얼굴 44, 6 이상, 56 또는 72 | `each_read_sheet_person_row_has_a_44_face_at_least_6_from_each_line`               |

### F3 구역 머리글 (`zone-headings.e2e.ts`)

| 시험할 문장 / 표 줄                                               | 테스트                                                                                                                                                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 머리글 셋 차례, 5·3·3                                           | `three_headings_in_past_present_future_order_with_five_three_three_rows_under_them`                                                                                           |
| 2 아이콘 1개·이름 없음·heading                                    | `each_heading_is_a_heading_with_one_unnamed_18px_icon_and_no_number`                                                                                                          |
| 3 빈 구역 머리글 없음                                             | `a_zone_whose_questions_are_all_archived_has_no_heading`                                                                                                                      |
| 4 찬 구역이 하나뿐                                                | `a_season_with_only_one_present_question_shows_one_present_heading_and_one_row`                                                                                               |
| 5 [함께한 사람] 구역 글자 없음                                    | `the_people_tab_has_no_zone_words`                                                                                                                                            |
| 6 공개일 질문 없음                                                | `the_reveal_day_question_is_not_in_the_before_reveal_list`                                                                                                                    |
| 7 처음 모두 펼침, 줄 11개                                         | `at_first_all_three_zone_buttons_are_expanded_and_all_eleven_rows_show`                                                                                                       |
| 8 누르면 그 구역만 접힘·초점 그대로·글쓰기 없음, 다시 누르면 펼침 | `pressing_past_collapses_only_its_rows_keeps_focus_and_opens_no_writer_then_pressing_again_expands`, `pressing_a_heading_never_opens_the_writer`                              |
| 9 Enter·Space, 접힌 줄로 Tab 안 감                                | `keyboard_enter_collapses_space_expands_and_tab_skips_collapsed_rows`                                                                                                         |
| 10 시트 닫고 열기·[함께한 사람]·글쓰기 뒤에도 접힘                | `a_collapsed_zone_stays_collapsed_after_closing_and_reopening_the_sheet_and_visiting_the_people_tab`, `a_collapsed_zone_stays_collapsed_after_opening_and_closing_the_writer` |
| 11 새로고침 → 모두 펼침, 기기 저장 없음                           | `after_a_reload_every_zone_is_expanded_and_the_collapse_is_not_stored_on_the_device`                                                                                          |
| 12 마당 장면에 구역 글자 없음                                     | `the_yard_scene_before_reveal_has_no_zone_words`                                                                                                                              |
| 13 접힌 구역에 답이 생겨도 숫자 없음                              | `heading_and_button_names_have_no_number_even_after_an_answer_arrives_in_a_collapsed_zone`                                                                                    |
| 접기 표: 자리·시트 높이 그대로, 48px                              | `collapsing_keeps_the_heading_in_place_and_the_sheet_height_the_same`, `each_heading_button_is_at_least_48px_high`                                                            |
| 자리(첫 줄 다음)                                                  | `the_first_heading_comes_after_the_one_line_note`                                                                                                                             |
| 순서(구역 → position)                                             | `zone_order_wins_over_position_and_position_orders_rows_inside_a_zone`                                                                                                        |
| 접근성(묶음 이름 = 머리글)                                        | `each_zone_row_list_is_named_by_its_heading`                                                                                                                                  |
| 절대: 색 칩                                                       | `headings_have_no_colored_chip_background`                                                                                                                                    |

### 공개 후 읽기 시트 머리글 (`read-sheet-zone-headings.e2e.ts`, 07 7-1–7-7)

흐름 03 가짜 API 질문(같은 id)에 구역을 붙이고 "오늘" 질문 둘을 더한다. 7-1 `four_headings_…_with_the_reveal_card_under_the_last`, 7-2 `each_heading_holds_one_expanded_button_and_collapsing_today_hides_its_three_rows_keeping_focus`, 7-3 `collapsing_and_expanding_past_keeps_its_unfolded_question_row_unfolded`, 7-4 `a_collapsed_today_stays_collapsed_after_closing_and_reopening_the_read_sheet_and_a_reload_expands_all`, 7-5 `a_season_without_a_reveal_day_question_has_no_reveal_day_heading`, 7-6 `an_outsiders_read_sheet_has_the_same_four_headings`, 7-7 `the_after_reveal_yard_scene_has_no_zone_words`, 표 "[함께한 사람] 칸" `the_people_tab_of_the_read_sheet_has_no_zone_headings`.

### 나만 보기도 시트에 머묾 (F4 3-7)

`stay-on-sheet-after-save.e2e.ts` `making_my_answer_private_stays_on_the_sheet_with_the_private_preview_and_focus_on_my_answer`. 공개 후는 바꾼 `../flow-03/write.e2e.ts` `confirming_only_me_patches_is_private_and_stays_on_the_read_sheet_with_my_ornament_kept`. 3-8(`season_closed` → 마당)은 `../closed-season/`가 그대로 본다. 절대 7은 쓰지 않았다(모호한 점 6).

### 관리 밖 이름 (10-1–10-5)

10-4 `closed-names-outside-manage.e2e.ts` `new_answer_refused_with_season_closed_toasts_the_new_stop_receiving_sentence`. 10-1·10-2·10-3·10-5와 다이어리 거절 토스트는 있는 시험의 기대값을 바꿨다(아래 표).

### 아지트 문서 스크롤 (11-1–11-7, C-737l)

있는 `../azit-layout/` 시험을 고쳤다. `visit.e2e.ts`: 11-1 `one_big_card_is_fully_visible_between_the_head_and_the_tabs_at_the_bottom_of_the_document`, 11-2 `nine_seasons_start_like_before_and_the_last_card_ends_above_the_tabs_at_the_bottom`, 11-3 `scrolling_the_document_to_the_end_keeps_only_the_head_and_tabs_in_place_and_moves_the_room_up`, 11-4 `list_has_no_shading_with_the_document_at_the_{top,middle,bottom}`·안쪽 스크롤 없음·tabindex 없음. `mine.e2e.ts`: 같은 묶음(11-5), 11-6 `tapping_the_azit_tab_again_brings_the_document_back_to_the_top_with_the_room_showing`. `room-height.e2e.ts`: 11-7 `{my_keepsakes,someone_elses_seasons}_keep_the_room_{300,280}_…`. `wide.e2e.ts`: 1280 두 시험.

### F7a 살아 있는 마당 값 (`living-yard-737.test.ts`, `living-snow.e2e.ts`)

씨앗과 난수 r은 시험이 넣는다. 범위 문장은 씨앗 1–500에서 모두 본다. 통계로 보지 않는다.

| 07 시험 문장                                 | 테스트                                                                                                                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2 간격 5–8초, 연달아 없음                    | `every_seed_from_1_to_500_has_slot_gaps_from_5_to_8_seconds_and_no_event_twice_in_a_row`                                                                                                                                                   |
| 7 처음 출연진에 토끼·눈싸움                  | `every_seed_from_1_to_500_starts_with_both_rabbit_and_snowball_kids_in_the_cast`                                                                                                                                                           |
| 8 첫 칸 1.5초 토끼, 둘째 눈싸움              | `every_seed_from_1_to_500_has_the_rabbit_at_1_5_seconds_and_snowball_kids_next`                                                                                                                                                            |
| 9 띠 별 수, 반짝 별 24                       | `band_star_count_is_round_130_times_rows_times_0_02`, `twenty_four_scene_stars_twinkle`                                                                                                                                                    |
| 10 눈 두 겹, aria-hidden, 누름 없음          | `the_after_reveal_yard_has_two_snow_layers_hidden_from_screen_readers_that_take_no_press`, `pressing_the_tree_through_the_snow_opens_the_read_sheet`                                                                                       |
| 11 움직임 줄이기 눈 없음, 정지·재생          | `with_reduced_motion_there_is_no_snow`, `stop_freezes_the_snow_and_play_runs_it_again`                                                                                                                                                     |
| 12 공개 전 마당에도(#765)                    | `the_yard_before_reveal_has_two_snow_layers_too`                                                                                                                                                                                                |
| 13 쉼 r 경계(0.09 쉼, 0.1 사건), 간격 경계   | `a_slot_is_a_rest_when_r_is_below_0_1_and_an_event_at_0_1`, `the_first_two_slots_are_never_rests`, `the_gap_is_5000_at_r_0_and_below_8000_as_r_nears_1`                                                                                    |
| 14 눈송이 26·12, 바퀴 24·11초, 층, 같은 씨앗 | `the_back_layer_has_26_flakes_looping_in_24s_behind_the_tree`, `the_front_layer_has_12_flakes_looping_in_11s_in_front_of_the_tree_with_one_in_four_two_cells`, `the_same_seed_gives_the_same_flake_places_and_flakes_stay_inside_the_yard` |
| 15 정지 토끼 + 발자국 2–3                    | `every_seed_from_1_to_500_has_a_still_rabbit_and_two_or_three_footprints`                                                                                                                                                                  |
| 16 느린 기기 끄는 차례                       | `slow_devices_drop_front_snow_then_sky_then_ground_and_keep_back_snow`                                                                                                                                                                     |
| 상황 표 "큰 시트가 덮음"                     | `the_snow_stops_while_the_read_sheet_covers_the_yard`                                                                                                                                                                                      |

### 모의 예시 시즌 질문 (`mock-owner-questions.test.ts`)

| 명세 문장                                 | 테스트                                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 2-M1 11개, 대표 순서, 다듬은 문장 그대로  | `example_season_has_eleven_before_reveal_questions_in_the_owner_order`                               |
| 2-M2 원문에만 있는 낱말 없음              | `example_season_texts_have_none_of_the_original_only_words`                                          |
| 구역 1–5 지난날, 6–8 오늘, 9–11 다가올 날 | `example_season_zones_are_past_one_to_five_present_six_to_eight_future_nine_to_eleven`               |
| 2-M3 공개일 질문 12번째, 구역 없음        | `example_season_keeps_one_reveal_day_question_as_the_twelfth_with_no_zone_and_no_text_before_reveal` |
| 앞 판 예시 질문 빠짐                      | `example_season_has_none_of_the_old_three_sample_questions`                                          |

### 시즌 관리 문구 (`season-manage-copy.e2e.ts`)

문구 파일 번호 → 테스트: 1·2 `the_row_is_named_answer_receiving_period_and_its_value_ends_with_until`, 3·4·6 `the_sheet_asks_until_when_…`, 7 `the_reveal_sheet_says_…`, 2(닫힌·지난 시즌 값) `a_closed_season_still_shows_…`, `a_past_season_shows_…`, 8·9·10·12·13 `before_reveal_confirm_…`, 11 `after_reveal_confirm_…`, 14 `keep_sends_nothing_and_confirm_closes_then_toasts_on_the_yard`, 15 `someone_answering_while_deleting_…`, 16–20 `a_closed_before_reveal_season_offers_receive_again_…`, `a_closed_after_reveal_season_has_no_receive_again_button`, 21 `a_closed_season_question_sheet_says_editing_is_locked_with_the_new_name`, 29 `the_question_sheet_explains_archiving_…`, 보관 그대로 `archiving_still_happens_at_once_without_a_confirmation`, 30 `deleting_an_answered_question_…`, 31 `deleting_an_unanswered_question_…`. 5·18은 "그대로"라 따로 보지 않는다(18은 16–20 테스트가 본다).

관리 밖 22–28은 있는 시험의 기대값을 바꿔 본다(아래 "바꾼 있는 시험").

## 바꾼 있는 시험 (acceptance-change)

| 파일                                                                                                                                                                                 | 바꾼 것                                                                                                                         | 이유                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `../my-answer/helpers.ts`                                                                                                                                                            | `DISCARD_CONFIRM` "나가기", `DISCARD_KEEP`·`REPLACE_KEEP` "이어서 하기", `CLOSED_LINE` "답 받기를 멈춘 시즌이라 고칠 수 없어요" | F5, 10 화면 이름 25             |
| `../my-answer/edit-mode.e2e.ts`                                                                                                                                                      | 나가기 확인 시트 "sheet_close"(머리 ×) 줄 뺌                                                                                    | F5 Q3-737e A                    |
| `../flow-04/helpers.ts`, `manage.e2e.ts`, `after-create.e2e.ts`, `manage-fields.e2e.ts`                                                                                              | "답 받기 멈추기", "답 다시 받기", 확인 취소 "그대로", 줄 "답 받는 기간"                                                         | 10 화면 이름 1·8·12·13·16       |
| `../feedback-730/manage-table-rows.e2e.ts`, `../date-rule/other-screens.e2e.ts`                                                                                                      | 줄 이름 "답 받는 기간"                                                                                                          | 10 화면 이름 1                  |
| `../feedback-714b/list-cache-more.e2e.ts`, `../azit-visit/yard-link.e2e.ts`                                                                                                          | 관리 단추 새 이름, "나가기"                                                                                                     | 10 화면 이름, F5                |
| `../diary/helpers.ts`, `../season-view/diary.e2e.ts`                                                                                                                                 | 꼬리표 "답 받기 멈춤", 거절 "이 시즌은 답 받기를 멈췄어요."                                                                     | 10 화면 이름 22·27              |
| `../flow-14/helpers.ts`, `src/lib/features/season/list.test.ts`                                                                                                                      | 칩·읽는 이름 "답 받기 멈춤"                                                                                                     | 10 화면 이름 23·24              |
| `../invite-after-reveal/helpers.ts`                                                                                                                                                  | 초대 말풍선 "이 시즌은 답 받기를 멈췄어요."                                                                                     | 10 화면 이름 28                 |
| `../flow-02/helpers.ts`(`expectOnSheetThenBackToYard` 더함), `write.e2e.ts`, `private.e2e.ts`, `private-only.e2e.ts`, `last-visible.e2e.ts`, `../closed-season/before-reveal.e2e.ts` | 남김·다시 남기기·나만 보기 성공 뒤 "마당" → "질문 시트에 머묾, 뒤로 한 번에 마당"                                               | 03 "남긴 뒤 가는 곳", Q3-737c B |
| `../flow-03/write.e2e.ts`, `../feedback-714-w2/read-sheet-rows.e2e.ts`                                                                                                               | 같은 것(읽기 시트). 이름 `returns_to_the_yard` → `stays_on_the_read_sheet`                                                      | 03, 07 "펼침"                   |
| `../my-answer/edit-mode.e2e.ts`, `replace-confirm.e2e.ts`                                                                                                                            | 저장·바꿔 남기기 성공 뒤 트리 → 질문 시트. 이름 바꿈                                                                            | 03                              |
| `../azit-layout/helpers.ts`, `mine.e2e.ts`, `visit.e2e.ts`, `room-height.e2e.ts`, `wide.e2e.ts`                                                                                      | 목록만 스크롤·tabindex 0·그림자 → 문서 스크롤·tabindex 없음·그림자 없음                                                         | 11 (C-737l)                     |
| `../feedback-714-scene/living-yard.test.ts`                                                                                                                                          | 칸 8–14초 → 5–8초, 첫 칸 1.5초, 처음 출연진에 땅 둘, 정지 그림 = 토끼                                                           | 07 F7a (C-737k)                 |

### 되풀이 막기: QA 반려 (`writer-history-regressions.e2e.ts`, qa-737f 12-24)

| 명세 문장                                                                | 테스트                                                                                               |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| ① 뒤로 = 고치기에 머묾, 글 그대로(03 "나가는 길", F6). 기록 두 칸 뒤로   | `going_back_two_entries_while_editing_keeps_the_typed_text_{one_jump_of_two,two_backs_in_a_row}`     |
| ② 쓰던 글은 화면과 기기에 남는다. 앞 질문의 늦은 응답(03 "쓰던 글 저장") | `text_typed_for_the_second_question_stays_on_screen_and_device_when_the_first_response_arrives_late` |
| ③ [불러와 고치기] 뒤 저장 성공 = 글쓰기만 닫힘(03 F4, "임시 저장된 글")  | `load_and_edit_then_save_closes_the_writer_{after_an_undone_edit,right_away}`                        |
| ④ 시트를 닫았다 열어도 접힌 채(02 "접기와 펴기"). 막 남긴 질문의 구역    | `the_zone_of_the_question_just_answered_stays_collapsed_when_the_sheet_reopens`                      |
| ⑤ 닫기 ×를 두 번 눌러도 마당                                             | `pressing_close_twice_never_leaves_the_yard_{read,undone_edit}_{double_click,two_taps}`              |
| ⑥ 고치는 중 다른 기기에서 답 받기를 멈춤 → 새로고침 → 한 번에 닫힘       | `season_stopped_receiving_elsewhere_then_reload_then_one_{close_button,escape}_closes_the_writer`    |
| ⑦ 고치는 중 다른 기기에서 그 답을 지움 → 새로고침 → 한 번에 닫힘         | `answer_deleted_elsewhere_then_reload_then_one_{close_button,escape}_closes_the_writer`              |
| ⑧ 앞 질문의 남기기가 늦게 실패 → 알림 한 번, 쓰던 글 그대로              | `a_late_failure_of_the_first_question_shows_one_notice_and_keeps_the_second_text`                    |
| ⑨ #744: ⑥ ⑦과 같은 새로고침 뒤 보낸 요청이 성공 → 글쓰기만 닫히고 연 시트(03 "남긴 뒤 가는 곳"), 뒤로 한 번씩에 마당, 연 곳. 답이 그 사이 없어졌으면 글쓰기가 닫힘 | `answer_deleted_elsewhere_then_reload_then_leaving_a_new_answer_ends_on_the_sheet`, `season_stopped_receiving_elsewhere_then_reload_then_making_it_private_ends_on_the_sheet`, `answer_gone_when_making_it_private_after_that_reload_closes_the_writer` |
| ⑩ #744: 확인 창이 열린 채 새로고침 → 창은 닫힌 채, 뒤로 한 번이 그다음 층(03 "창이 열린 채 새로고침", 경계 표 두 줄) | `delete_window_then_reload_…`, `delete_window_with_a_temporary_text_then_reload_…`, `replace_window_then_reload_…` |
| ⑩에 이어 #744: 새로고침 뒤 확인 창(지우기, 나만 보기, 나가기)이 한 번도 그려지지 않는다. 문서 시작부터 적는다(`../seen-from-start.ts`) | `{delete_window,make_private_window,leave_edit_window}_is_not_drawn_even_once_after_a_reload` |
| ⑪ 시트 → 고치기(바뀐 글 있음)에서 뒤로를 한꺼번에 마당까지: 나가기를 묻고 쓴 글이 그대로다. "이어서 하기" 뒤 저장하면 글쓰기가 닫힌다. "나가기"는 내 답 읽기(서버 본문). 어느 쪽이든 빈 기록 칸이 없다(#744). 저장 뒤 시트가 남는지 마당만 남는지는 명세가 없어 고정하지 않는다 | `03-answer.md` "고치기에서 나가기" 뒤로 줄·확인 시트 표 | `writer-history-regressions` `then_stay_and_save_closes_the_writer_and_leaves_no_empty_entry`, `then_leave_returns_to_read_mode_and_leaves_no_empty_entry` |

"답 받는 기간" 값에는 요일이 없다(12-24 PM 결정): `the_period_value_is_exactly_year_date_time_and_until_without_a_weekday`, `../feedback-730/manage-table-rows.e2e.ts`, `../date-rule/other-screens.e2e.ts`. 명세는 flows 10의 날짜 값 꼴(a303b516)이다.

## 모호한 점

1. (풀림, 3271039e) 모의 질문은 다듬은 문장이다.
2. 사람 줄 높이 56에 구분선 1px이 드는지: 02는 "줄 높이 56"과 "얼굴과 구분선 사이 6 이상"을 함께 쓴다. 56 안에 1px 선이 들면 얼굴 44를 가운데 두면 5.5가 된다. 시험은 줄 상자 55.5–57.5, 간격은 테두리 뺀 6 − 0.5(반올림)로 본다.
3. F6 "history.length가 늘지 않음"(PM 브리핑): 명세는 "기록을 어떻게 쌓을지는 frontend-dev"다. 시험은 첫 바뀜에 +1까지 받고, 그 뒤 되풀이에서는 늘지 않음을 본다.
4. 구역 머리글 "아이콘 1개"(02 시험 2)와 "펼침 표시 픽셀 아이콘"(접기 표)이 함께 있다. 시험은 머리글 안 aria-hidden 그림을 1–2개 받고, 가장 왼쪽 것이 18px인지 본다. "공개일 질문"은 글자 왼쪽 그림 0개를 본다.
5. 눈 겹 공개 이름 `[data-living-snow]`와 F7a 순수 함수 이름은 명세에 없어 test-designer가 정했다. "정지"의 눈 멈춤은 `getAnimations()` 재생 상태로 본다(CSS 애니메이션 가정). 눈 겹이 트리 뒤·앞인지는 화면에서 재지 않고 `livingSnow().depth`로만 본다.
6. 03 절대 7(공개 후 나만 보기 뒤 남의 본문이 남지 않음): 공개 후 마지막 보이는 답은 나만 보기가 거절된다(03). 이 줄이 생기는 길을 가짜 API로 만들지 못해 쓰지 않았다.
7. 아지트 11-1·11-2 "머리 아래": 머리 높이 56으로 본다. 남의 아지트 ← 줄 높이는 명세에 없다.
8. 시트를 닫을 때의 반짝 0번·1번(3-1·3-2·3-7)은 공개 이름이 없어 보지 않는다.
9. 글쓰기를 떠난 뒤 늦게 온 실패의 알림 자리(토스트·띠)와 문장이 명세에 없다(03 "보내는 중"은 뒤로 가기를 막을 수 없다고만 적음). 시험 ⑧은 "남기지 못했어요"가 한 번 나타나는지만 본다.

## 인계 (2026-12-24, 시험 마무리)

### F6 멈춤의 원인 (풀림, 시험 쪽)

- 앞 판 `tapOn`은 글 칸 상자를 재고 바로 `page.touchscreen.tap(x, y)`로 좌표를 눌렀다. 글쓰기는 여는 움직임(220ms, `clip-path`로 아래부터 드러남) 중이라 글 칸 자리가 아직 가려져 있었다. 누름이 뒤 화면으로 갔다. 진짜 터치 이벤트였지만 사람은 안 보이는 글 칸을 누르지 않는다.
- 비교(Chromium·WebKit 390, 각각 2번): 바로 좌표 누름(터치·마우스) → 뒤 화면이 받음. 움직임이 끝난 뒤 좌표 누름, `locator.tap`, `locator.click` → 글 칸이 받고 포커스와 고치기가 된다. 화면 결함이 아니다.
- 고침: `tapOn`은 `locator.tap`(누름을 받을 수 있을 때까지 기다림)을 쓴다. 누른 자리에 커서가 놓이므로(03 "커서 자리") 글 끝으로 커서를 옮긴 뒤 친다. 줄바꿈이 든 글은 JSON으로 적힌 모양으로 기기 저장소에서 찾는다.
- 더한 시험: `value_flips_one_browser_task_each_never_open_the_confirmation`. 고치기 전 코드(73f34b77의 `web/src`)에서 "확인 시트가 뜨지 않는다"로 Chromium 5/5, WebKit 5/5 실패한다. 고친 코드에서 10/10 통과한다.
- 옛 코드에서 다른 시험: `value_flipping_…`(둘)는 기록이 3칸 늘어서 실패한다. `after_typing_…_opens_the_confirmation_exactly_once`(셋)는 F5 단추 이름이 없어 실패한다(F6 증거가 아니다). `tap_then_typing_…`, `value_flips_sent_one_page_call_at_a_time_…`, `escape_during_hangul_composition_…`, "열지 않는 것" 표 여덟은 옛 코드에서도 통과한다(회귀 막기).

### 변형(뮤테이션), Chromium 390

- M1(나만 보기 뒤 마당으로): `making_my_answer_private_stays_on_the_sheet_…`와 `../flow-02/private.e2e.ts` `choosing_private_sends_is_private_true_and_stays_on_the_sheet_…`가 잡았다.
- M2(처음 포커스를 "나가기"에): `focus_starts_on_keep_going`이 잡았다.
- M3(× 단추를 남김): `the_sheet_has_keep_going_and_leave_buttons_and_no_close_button`이 잡았다.

### 남은 실패 (구현 쪽)

- `each_read_sheet_person_row_has_a_44_face_at_least_6_from_each_line`: 미리보기 줄이 있는 사람 줄은 72여야 한다(07 "[함께한 사람] 칸" 사람 줄, `system.md` 10절). 화면은 62.98이다. `ReadSheet.svelte`의 `.person.two { min-height: 72px }`가 시트의 `.body :is(button, a[href], [role="button"]) { min-height: 48px }`에 우선순위로 진다(계산값 48px). 시험은 고치지 않는다.

### ci.yml WebKit 목록에 더할 파일 (전체)

`web/tests/acceptance/feedback-737/` 아래: `no-discard-while-typing.e2e.ts`, `leave-confirm-buttons.e2e.ts`, `stay-on-sheet-after-save.e2e.ts`, `people-row-spacing.e2e.ts`, `zone-headings.e2e.ts`, `read-sheet-zone-headings.e2e.ts`, `season-manage-copy.e2e.ts`, `closed-names-outside-manage.e2e.ts`, `living-snow.e2e.ts`, `writer-history-regressions.e2e.ts`. vitest 파일(`mock-owner-questions.test.ts`, `living-yard-737.test.ts`)은 glob이 잡는다.
