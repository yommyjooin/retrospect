> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #730 A 묶음), 2026-12-23. 명세 커밋 2698575b. 상태: 구현 전(실패가 정상).

# 인수 테스트: #730 A 묶음 (12-23 미리 보기 피드백, 0.11.0)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:
- `docs/design/flows/10-season-manage.md` 1단계 줄, "테마 칸 없앰 (12-21 #675, #730)", '요약 "이렇게 만들어요"' 줄 순서, "시즌 이름 칸" 동작 표(3단계에 들어옴 ~ 빈 이름 × 지난 시각), "빈 이름 검사의 때", 분기표 "3단계에 들어옴 × 빈 칸"·"시즌 이름 빈 칸으로 다음".
- `docs/design/flows/11-azit-diary.md` "쓰기 시트 높이 (12-23 #730)", "12/25 아지트 탭 화면"(목록 없음·시작하기), "시작하기 두 카드 (12-21 #644)", "기념품 셈".
- `docs/design/flows/07-after-reveal.md` "[질문] 칸: 접힌 줄과 펼침" 표 "내 얼굴", "내 얼굴과 고리의 가운데".
- 계약: `contracts/seasons.md` `POST /seasons`(`title` 1–40자 `invalid_title`, `theme` 그대로), `contracts/azits.md` `GET /me/azit`.
- 모양 값: 시작 카드는 시안 `design/explorations/677-azit-head/677-azit-head-2.html` `.stc`(그림과 글 사이 `gap: 12px`, 안쪽 `12px 14px`, 그림 48), `docs/design/system.md` 7절 "카드 안쪽"(가장 작은 좌우 12).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4191 npx playwright test tests/acceptance/feedback-730 --project=chromium-390 --workers=1` | 이 폴더 e2e. 뷰포트는 파일이 정한다(390×844, 고리·시작 카드는 360×740도) |
| `PW_PORT=4191 npx playwright test tests/acceptance/feedback-730/create-double-press.e2e.ts --project=chromium-390 --workers=1` | 이어진 누름(dblclick) |
| `npx vitest run tests/acceptance/feedback-730` | 모의 API(MSW) 기념품(`mock-keepsake.test.ts`, `mock-keepsake-any-account.test.ts`) |

- 구현이 없으면 `--timeout=25000`이 빠르다.
- CI `--list`(`ci.yml`)와 `tests/rules/ci-steps.test.ts`에 이 폴더 파일을 넣는 것은 PM 일이다.

## 재는 법과 가정

- **가짜 API**는 있는 것을 고치지 않고 쓴다: 시즌 만들기 `../flow-04/fake-api.ts`(지금 = 서울 2026-12-08 10:00), 말풍선 `../azit-bubble/world.ts`(보통 판 키 `on`), 읽기 시트 `../flow-03/fake-api.ts`(나 = 털실, 질문 0·1에 내 답), 아지트 `../azit-tab/fake-api.ts`.
- **오류 상태**(`helpers.ts` `expectNameError`): 오류 줄(글 정확히 "시즌 이름을 적어 주세요.")이 보이고, 칸이 `aria-invalid="true"`, 칸의 접근 설명에 그 글이 있다. **오류 없음**(`expectNoNameError`): `aria-invalid`가 없거나 `"false"`, 그 글이 화면 어디에도 없다, 칸 설명에 없다.
- **빨강 없음**: 포커스를 푼 칸의 네 변 테두리 색이 글자를 적은 보통 칸과 같다(색 값을 정하지 않는다).
- **지난 시각**: 기기 선택기(터치 프로젝트)로 오늘 09:00(지금 10:00보다 앞). 지난 시각 오류 = 이름 오류 글이 없는 `role="alert"`(`../date-time-desktop/create.e2e.ts`와 같은 꼴).
- **시트 판**(`helpers.ts` `panelOf`): dialog 안에서 제목을 품고 올라가며 바탕이 칠해진 첫 요소(`../my-answer/sheet-height.e2e.ts`와 같은 규칙). "내용 높이" = 판에 `height:auto; min-height:0; max-height:none; flex:none`(위·아래를 둘 다 고정한 판이면 `top:auto`도)을 잠깐 주고 잰 높이와 지금 높이의 차이 1px 이하 + 판 안 보이는 내용 사이 가장 큰 빈틈 64px 이하. 재기 전에 판의 움직임이 끝나고 위·아래 끝이 두 번 같을 때까지 기다린다.
- **얼굴과 고리**(`read-sheet-me-ring.e2e.ts`): 펼침 단추(이름 "{질문}" 또는 "{질문}, 내 답 있음", `aria-expanded`) 안(없으면 부모·조부모 안)의 가장 바깥 `aria-hidden` 덩어리 중 얼굴 그림(img·canvas·svg·배경 그림, 12–64px)을 품은 것이 얼굴 묶음. 묶음의 자식 칸을 왼쪽부터 늘어놓아 맨 왼쪽이 내 얼굴 칸(07 "내 얼굴이 맨 앞"). 내 얼굴 그림 상자 = 그 칸 안 가장 작은 그림의 그림 칸(테두리·안쪽 여백 뺌). 고리 상자 = 다른 얼굴 칸을 숨기고 내 칸 둘레(6px 넓힘)를 dpr 2로 찍어, 금빛 색(토큰 `--gold`, `#F5C842`, 내 칸 요소·의사 요소의 테두리·외곽선·그림자 색 중 금빛)과 L1 거리 60 안인 픽셀을 품은 상자. 고리를 무엇으로 그리든 그린 픽셀로 잰다.
- **시작 카드**(`start-cards-shape.e2e.ts`): 카드 = 링크(이름 = 제목). 그림 = 카드 안 가장 바깥 `aria-hidden` 덩어리 중 12×12 이상, 가장 왼쪽. 글 상자 = 제목·설명 글 줄(Range)의 합. 화살표 = 그림·글 밖의 보이는 잎 요소·글자 마디 중 가운데가 글 오른쪽 끝보다 오른쪽인 것의 가장 오른쪽. 클래스 이름을 보지 않는다.
- **모의 API**: Playwright 빌드(`npm run build` → `preview`)에는 MSW가 들어가지 않는다(`vite.config.ts` "모의 API worker는 개발 서버에서만"). 그래서 15번은 화면 대신 화면이 읽는 모의 응답을 `msw/node`로 본다(`../azit-tab/mock-azit-states.test.ts` 방식). 시작 카드는 `GET /me/azit` `keepsakes`가 빈 목록일 때만 나온다(`../azit-tab/start-cards.e2e.ts`가 본다).
- 기다림은 조건으로만 한다(단계 제목, 칸 수, 움직임 끝, 상자 두 번 같음). 시간을 정해 두고 기다리지 않는다.

## 명세 문장 → 테스트

### 1–3. 테마 칸 없앰 (`create-theme.e2e.ts`, flows 10 "테마 칸 없앰")

| 명세 문장 | 테스트 |
|---|---|
| 1단계: 테마(주제 글) 칸이 없다. 질문 세트 카드만 있다 | `step_1_has_no_theme_text_field`, `choosing_the_{year_end,relationship,custom}_set_shows_no_theme_field` |
| 4단계 요약: 테마 줄이 없다. 줄 순서 시즌 이름 → 질문 → 공개일 → 누가 | `summary_rows_are_name_questions_reveal_who_without_theme_for_{year_end,relationship,custom}` |
| 만들기 요청: `"theme": null` | `create_request_body_has_theme_null_for_{year_end,relationship,custom}` |
| 절대 일어나지 않는다: 세트 이름("연말 회고", "관계 회고")이 `theme`으로 간다 | `set_names_never_go_out_as_theme_after_switching_sets` |
| × 그만두기 "적은 내용"에 테마가 들지 않음 / 관리에 테마 줄 없음 / 전에 만든 시즌의 테마 값 | 쓰지 않음: 칸이 없어 따름(그만두기는 `../create-polish/season-name.e2e.ts` quitting), 관리는 `../flow-04/manage.e2e.ts`가 본다, 서버 값은 화면 밖 |

### 4–9. 시즌 이름 빈 칸 오류 (`create-name-error.e2e.ts`, flows 10 "시즌 이름 칸" 동작 표)

| 동작 표 줄 | 테스트 |
|---|---|
| 3단계에 들어옴(2단계 "다음"). 칸이 비어 있어도 오류 없음, 테두리 보통, 오류 줄 없음, `aria-invalid` 없음 | `custom_set_enters_step_3_with_an_empty_name_and_no_error`, `the_empty_name_field_on_entry_has_the_normal_border_not_the_error_border`, `a_custom_name_coming_back_from_step_1_shows_no_error` |
| 분기표: 3단계에 들어옴 × 손댄 빈 이름 | `a_name_cleared_then_coming_back_from_step_2_shows_no_error` |
| 3단계에 들어옴(4단계 ←) | 쓰지 않음: 빈 이름으로는 4단계에 갈 수 없어 이 길로 빈 칸이 들어오지 않는다 |
| 칸을 비움(× 누름, 글을 모두 지움), 포커스가 칸을 떠남: 오류 없음 | `pressing_clear_on_the_prefilled_name_shows_no_error`, `pressing_clear_then_moving_focus_out_shows_no_error`, `deleting_every_letter_then_clicking_outside_shows_no_error`, `focusing_the_empty_custom_field_and_leaving_shows_no_error` |
| 빈 칸으로 "다음": 3단계에 머묾, 칸 아래 왼쪽 오류 한 줄, `aria-invalid="true"`, 오류 줄이 `aria-describedby`, 포커스가 칸 | `empty_name_next_stays_on_step_3_with_the_error_line_aria_invalid_and_focus_on_the_field` |
| 공백만 = 빈 이름(계약 앞뒤 공백 제거) | `spaces_only_name_{one_space,three_spaces,ideographic_space}_next_is_blocked_like_an_empty_name` |
| 포커스는 칸으로(화면 밖이면 보이게 스크롤) | `pressing_next_after_scrolling_away_brings_the_field_into_view_with_focus` |
| (반례) 보이는 글자 1자, 앞뒤 공백 + 글자는 막지 않는다 | `a_one_letter_name_next_goes_to_step_4`, `a_name_with_spaces_around_a_letter_next_goes_to_step_4` |
| 오류 뒤 보이는 글자 하나: 오류 줄과 오류 모양이 바로 사라짐 | `typing_one_visible_letter_removes_the_error_at_once_without_pressing_next`, `the_error_border_goes_back_to_normal_after_typing_a_letter` |
| 오류 뒤 공백만: 오류가 남는다 | `typing_only_spaces_after_the_error_keeps_the_error` |
| (성질) 오류 뒤 적은 글의 앞뒤 공백을 뺀 값이 비었을 때만 오류가 남는다 | `whether_the_error_shows_after_typing_follows_the_trimmed_value` (fast-check 12회 + 경계 4) |
| 오류가 보인 채 ← 2단계 → "다음": 오류 없음 | `error_shown_then_back_to_step_2_and_next_returns_without_the_error`, `error_comes_back_when_next_is_pressed_again_with_the_name_still_empty` |
| 빈 이름 × 지난 시각 → "다음": 두 오류를 함께, 포커스는 화면에서 위에 있는 오류 칸 | `empty_name_and_a_past_time_show_both_errors_on_one_next`, `with_both_errors_focus_goes_to_the_upper_error_field` |
| 서버 `400 invalid_title`(버그·옛 화면) | 쓰지 않음: 4단계 "만들기 실패" 줄 그대로(바뀌지 않음, `../flow-04/create-errors.e2e.ts`) |

### 10–12. 말풍선 쓰기 시트 높이 (`bubble-sheet-height.e2e.ts`, flows 11 "쓰기 시트 높이 (12-23 #730)", 390 × 844)

| 표 줄·시험 문장 | 테스트 |
|---|---|
| 열 때: 내용 높이, 최대 = 보이는 높이 − 56. 말풍선 1개면 높이 = 내용 높이(±1), 위끝 y > 56 | `one_saved_bubble_opens_a_content_height_sheet_whose_top_is_below_56`, `an_empty_list_opens_a_content_height_sheet_too`, `three_saved_bubbles_open_a_content_height_sheet` |
| 절대 일어나지 않는다: 칸이 1개인데 위끝이 머리 아래 56까지 | `one_field_sheet_does_not_reach_up_to_the_header` |
| 칸 1 → 2 → 3: 아래 끝 그대로, 위끝이 올라감 | `adding_a_field_keeps_the_bottom_and_raises_the_top`, `adding_the_third_field_keeps_the_bottom_and_raises_the_top_again` |
| 칸 지우기(×): 아래 끝 그대로, 위끝이 내려옴. 마지막 칸을 지우면 빈 칸 하나 높이 | `removing_a_field_with_x_keeps_the_bottom_and_lowers_the_top`, `removing_from_three_fields_lowers_the_top_and_brings_back_the_add_button`, `removing_the_last_field_leaves_one_empty_field_height` |
| 저장 단추 자리: 저장 줄은 시트 맨 아래, 칸 수와 상관없음(저장 단추 아래 끝 ↔ 시트 아래 끝 거리가 칸 1·2·3에서 같다) | `save_button_to_sheet_bottom_distance_is_the_same_with_one_two_and_three_fields`, `save_button_is_the_lowest_control_in_the_sheet_with_one_field` |
| 순서 안내 줄이 생김·사라짐 | 칸 1 ↔ 2 시험이 함께 본다(안내 줄은 칸 2개부터) |
| 내용이 최대를 넘음, 오류 줄 생김·사라짐, 끌어 옮기는 중, 저장 중, 화면을 돌림 | 쓰지 않음: 390 × 844에서 칸 3개는 최대를 넘지 않는다. 나머지는 이번 묶음 브리핑 밖(다음 묶음 후보) |
| 키보드가 열림·닫힘·다른 칸으로 옮김, "키보드가 열렸을 때 저장 단추가 가린다"(절대 일어나지 않는다) | 못 씀: 데스크톱 Playwright는 화면 키보드를 띄우지 않고 `visualViewport` 높이를 줄이지 않는다. 모바일 기기(실기기·BrowserStack)에서 손으로 본다 |

### 13. 내 얼굴과 고리의 가운데 (`read-sheet-me-ring.e2e.ts`, flows 07)

| 명세 문장 | 테스트 |
|---|---|
| 내 얼굴 그림 상자와 고리 상자의 가운데 점 x·y 차이가 각각 1px 이하(390과 360, 내 답이 있는 줄 둘) | `my_face_center_matches_the_gold_ring_center_within_1px_on_folded_row_q{0,1}_{w390x844,w360x740}` |
| 내 얼굴: 금 칸 고리(고리가 얼굴을 두른다) | `the_gold_ring_surrounds_my_face_{w390x844,w360x740}` |

### 14. 시작하기 두 카드 모양 (`start-cards-shape.e2e.ts`)

| 명세 문장(브리핑 14) | 테스트 |
|---|---|
| 그림 칸과 제목·설명 글 상자가 겹치지 않고 가로 간격 12px 이상 | `{new_season,enter_code}_card_art_and_text_do_not_overlap_and_keep_a_12px_gap_{w390x844,w360x740}` |
| 카드 안쪽 왼쪽 여백이 0이 아니다(12 이상) | `{new_season,enter_code}_card_has_inner_left_padding_before_the_art_{…}` |
| 오른쪽 화살표가 카드 세로 가운데(±2px), 글 오른쪽 | `{new_season,enter_code}_card_arrow_is_at_the_vertical_center_right_of_the_text_{…}` |
| (반례) 그림·글이 카드 밖으로 나가지 않는다, 두 카드의 그림 자리가 같다 | `{…}_card_art_and_text_sit_inside_the_card_{…}`, `both_start_cards_put_the_art_at_the_same_left_{…}` |
| 받은 기념품이 있으면 시작 카드 없음, 기념품 카드 모양(우표 → 이름, 안쪽 여백) 그대로 | `received_keepsake_hides_the_start_cards_and_its_card_keeps_stamp_then_name_without_overlap` |

### 15. 모의 API 기념품 (`mock-keepsake.test.ts`, vitest)

| 명세 문장 | 테스트 |
|---|---|
| (전제) 기본 모의 계정에게 공개가 지난 참여 시즌이 있다 | `the_default_mock_account_has_a_revealed_joined_season_to_test_with` |
| 참여해 공개된 시즌의 도착 장면을 본 계정이 `/azit`에 가면 시작 카드가 없다(목록 없음이 아니다) | `after_a_revealed_joined_season_my_azit_keepsakes_are_not_empty_so_no_start_cards` |
| 그 기념품이 목록에 있다(그 공개 해의 받은 트리) | `each_revealed_joined_season_year_is_a_received_tree_in_my_azit` |
| 마당을 읽고 연출 본 기록을 남긴 뒤에도 같다 | `the_received_keepsake_stays_after_reading_the_season_summary_and_answers_again` |

### 15b. 모의 API 기념품: 어떤 번호로 로그인하든 (`mock-keepsake-any-account.test.ts`, vitest, QA 반려 12-23)

QA 반려: `mock-keepsake.test.ts`는 기본 계정(0000)만 봤다. 새 번호(01055557777)로 로그인하면 시즌 탭에 J01N-BBBB가 공개된 참여 시즌으로 나오는데 `GET /me/azit` `keepsakes`가 `[]`였다(대표 #730 12번 증상). 근거: 계약 `azits.md` "용어"(근거 답·받은 기념품·곧 올 기념품·기념품 해), `answers.md` 요약 `viewer.is_participant`, `docs/engineering/frontend.md` 모의 상태 "`GET /me/azit`"·"끝자리 4891~4895", flows 11 "12/25 아지트 탭 화면"(시작 카드는 목록 없음일 때만).

| 성질 | 테스트 |
|---|---|
| (a) 시즌 탭(`GET /seasons`)의 공개된 시즌 중 요약이 참여자인 것마다 그 해의 받은 기념품이 있다. 그런 시즌이 있으면 `keepsakes`는 비지 않는다 | `season_tab_revealed_participating_seasons_give_received_keepsakes_for_{01055557777,01012340000,01012341111}` |
| (b) 다이어리(`GET /me/diary`)의 공개된 묶음 중 보이는 답(보이는 질문, `is_private` false)이 있는 것마다 그 해의 받은 기념품이 있다 | `diary_revealed_seasons_with_a_visible_answer_give_received_keepsakes_for_{…}` |
| (c) 반대로 받은 기념품의 해마다 시즌 탭(공개된 참여 시즌)이나 다이어리(공개된 묶음, 보이는 답)에 그 해의 시즌이 있다. 공개 전 시즌은 받은 기념품으로 세지 않는다. 고정 번호 4891~4895는 뺀다(근거 답 없는 고정 목록) | `no_received_keepsake_without_a_revealed_season_on_screen_for_{…}` |
| (a)~(c)를 아무 번호로(fast-check `010` + 8자리, 25번 + 위 세 번호) | `for_any_phone_number_season_tab_diary_and_keepsakes_agree` |
| (전제) 기본 계정에게 공개된 참여 시즌이 있다(빈 말 방지) | `the_new_number_qa_used_sees_a_revealed_participating_season_so_the_checks_are_not_empty` |

- (c)가 시즌 탭과 다이어리를 합치는 까닭: 모의 다이어리는 예시 시즌 하나만 묶는다(frontend.md 모의 상태 "`GET /me/diary`"). 서버 계약대로면 다이어리만으로 충분하다.
- 고치는 길은 둘 다 통과한다: 새 번호에도 J01N 기념품을 준다, 또는 새 번호의 시즌 탭에서 J01N을 뺀다(어느 쪽이 명세인지는 planner).
- 한계: 같은 해에 공개 전 시즌과 공개된 시즌이 함께 있으면(J01N-AAAA·BBBB 모두 2026) 공개 전 시즌을 받은 것으로 잘못 세어도 해로는 가를 수 없다.
- 12-23 HEAD 8bcb7c62: 11개 중 3개 실패(01055557777·01012341111의 (a), 성질 시험). 변형(버린 사본): 번호 가름을 없앰 → 11개 통과(고친 꼴), 받은 해 +1 → 7개 실패, 공개된 J01N을 빼고 공개 전만 → 4개 실패.

### 9b. 이어진 누름 (`create-double-press.e2e.ts`, flows 10 "이어진 누름 (12-23 #730 QA)", 명세 커밋 e4fb65f3)

이어진 누름 = `click`의 `detail`이 2 이상. 사람의 빠른 두 번 누름은 단추 가운데에 `page.mouse.dblclick`(click detail 1 → 2). 12-23 확인: 첫 누름으로 단추 요소가 새로 그려져도 두 번째 click은 새 요소에 `detail` 2로 간다(chromium·webkit, `locator.dblclick`도 같다). 누른 뒤에는 두 프레임(`requestAnimationFrame` 두 번)을 기다려 화면 바뀜이 다 그려진 뒤 본다.

| 명세 줄 | 테스트 |
|---|---|
| 시험 1. 동작 표 "2단계 '다음'을 두 번 눌러 들어옴": 3단계, 빈 이름이어도 `aria-invalid`·오류 줄 없음, 포커스가 칸으로 옮겨지지 않음 | `double_pressing_step_2_next_shows_step_3_with_an_empty_name_and_no_error` |
| 시험 2. "새 단계에서 따로 한 번 누름(`detail` 1)": 그 단추의 일(3단계 빈 이름 검사) | `after_a_double_press_into_step_3_one_press_on_next_with_an_empty_name_shows_the_error` |
| 시험 3. "2단계·3단계 '다음' × 이어진 누름": 4단계, `POST /seasons` 0번 | `double_pressing_step_3_next_with_a_valid_name_shows_step_4_and_creates_nothing` (뒤에 따로 한 번 눌러 만든 요청이 정확히 하나) |
| "1단계 '다음' × 이어진 누름" | `double_pressing_step_1_next_shows_step_2_and_stays_there` |
| "4단계 '시즌 만들기' × 이어진 누름" | `double_pressing_create_season_on_step_4_sends_one_create_request` |
| "같은 단계 안에서 두 번 누름": 첫 누름이 검사해 오류, 결과가 한 번 누름과 같다 | `double_pressing_step_3_next_with_an_empty_name_is_the_same_as_one_press` (오류 줄 하나, 3단계에 머묾. 포커스는 보지 않는다) |
| "키보드 Enter·Space(`detail` 0)": 늘 그 단추의 일 | `keyboard_{enter,space}_on_each_step_button_does_its_job_every_time` (1→2→3단계, 빈 이름 두 번 검사, 4단계, 만들기 요청 1번) |

- 12-23 HEAD 4d83187b: chromium-390·chromium-360·webkit-390 모두 8개 중 4개 실패(시험 1·2·3·1단계). 시험 3은 지금 두 번째 누름이 시즌을 만들어 초대 시트까지 간다. 1단계는 3단계까지 간다. 4단계 dblclick·같은 단계·키보드 넷은 지금도 통과(되돌림 막기).
- 변형(버린 사본, 단추 `onclick`): `detail >= 2`면 버림(맞는 꼴) → 8개 통과. 3단계에서만 버림 → 1단계 시험 실패. "시즌 만들기"는 막지 않음 → 시험 3 실패. `detail !== 1`이면 버림(키보드도 버림) → 키보드 둘 실패.

## 바꾼 기존 테스트(acceptance-change)

| 파일 | 앞 판 | 지금 | 이유 |
|---|---|---|---|
| `../create-polish/summary.e2e.ts` | `summary_is_a_dl_titled_this_way_in_order_name_theme_questions_reveal_who`: 연말 회고 요약에 "테마" 줄(값 "연말 회고") | `summary_is_a_dl_titled_this_way_in_order_name_questions_reveal_who`: 줄 순서 시즌 이름 → 질문 → 공개일 → 누가, 테마 줄 없음 | flows 10 "테마 칸 없앰"(명세 2698575b) |
| 같은 파일 `summary_has_no_theme_row_when_the_theme_is_empty` | 주석 "직접 짓기는 테마 칸이 빈다" | 주석만 "어느 세트든 줄이 없다". 기대 값은 그대로 | 같다 |

`grep -rn "theme\|테마" web/tests/acceptance`로 찾은 다른 곳은 색 테마(바탕 색), 가짜 API의 `theme` 값, 관리 화면 "색 테마 줄 없음"이라 만들기 테마 칸과 상관없다.
