> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #691 조각 A), 2026-12-23. 상태: 구현 전(아래 "지금 실패하는 것"이 실패한다).

# 인수 테스트: 버튼·그림자·시트 높이 규칙 (#691 조각 A)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

근거: 12-22 대표 "어떤 버튼은 그림자가 있고 어떤 버튼은 없는데, 있는 것들은 너무 굵은 것들도 있다", "6,9. 제안대로. 근데 (⋯ 메뉴 시안 그림) 이거 크기는 화면 꽉 채우게 말고..", "4. 시트높이 + 로그인 시트 모두 내용 높이로".
명세: `docs/design/system.md` 3절 "모양: 모서리, 테두리, 그림자", 5-1 "버튼 단계", 6절 "시트", 6-0 "⋯ 메뉴". 시안(근거): `design/explorations/1222-buttons/rules.md`, `sheet-height.md`.

## 실행

| 명령(`web/`)                                                                                          | 하는 일     |
| ----------------------------------------------------------------------------------------------------- | ----------- |
| `PW_PORT=<포트> npx playwright test tests/acceptance/button-rules --project=chromium-390 --workers=1` | 이 폴더 e2e |

- `chromium-390`에서만 돈다(다른 프로젝트는 건너뛴다). 누름 재기에 마우스 누름 상태(`:active`)를 쓴다.
- CI 목록(ci.yml `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 넣을 파일: `button-rules/shadow.e2e.ts`, `button-rules/floating.e2e.ts`, `button-rules/size-and-sheet.e2e.ts`, `button-rules/input-height.e2e.ts`.

## 명세 문장 ↔ 시험

| 명세 문장 (system.md)                                                                                                                                                                                                                                                                                               | 시험                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3절 "그림자는 두 단계뿐이다: 없음, 또는 `--shadow` 2px" (`0 2px 0 var(--ink)`, `--ink` #141414)                                                                                                                                                                                                                     | `<화면>__shadows_are_none_or_2px` (화면 표 34개)                                                                                                                                                                      |
| 3절 "버튼 그림자는 면이 정한다. 장면 위 버튼만 `--shadow`를 둔다. 종이 위 강조 버튼은 그림자가 없고…", "그림이 없어도 어두운 테마 바탕은 장면 쪽", 단계 표 "없음: 종이·시트 위 모든 버튼, 모든 카드, … 칩·세그먼트, 프로필 얼굴·배지, 넘기기 둥근 버튼, 도구 알약", 5-1 보조 "그림자 없음", 머리 알약 "그림자 없음" | `<화면>__button_shadow_follows_the_surface`                                                                                                                                                                           |
| 3절 "누르면 2px 내려앉고 그림자는 0이다", 단계 표 "눌림" 칸                                                                                                                                                                                                                                                         | `<화면>__pressed_buttons_sink_2px_with_no_shadow`                                                                                                                                                                     |
| 3절 "규칙을 건너뛴 곳(`BubbleSheet .save`, `LinkError .btn`)은 고쳐야 한다"                                                                                                                                                                                                                                         | `bubble_sheet__*`, `link_error__*` (이름에 화면이 나온다. 구현 이름은 보지 않는다)                                                                                                                                    |
| 3절 단계 표 `--shadow` (a) "⋯ 메뉴"                                                                                                                                                                                                                                                                                 | `answer_actions_menu_in_diary_has_the_2px_shadow`, `answer_actions_menu_on_my_answer_has_the_2px_shadow`                                                                                                              |
| (a) "확인창"                                                                                                                                                                                                                                                                                                        | `confirm_window_has_the_2px_shadow`                                                                                                                                                                                   |
| (a) "달력·시각 팝오버"                                                                                                                                                                                                                                                                                              | `calendar_popover_has_the_2px_shadow`, `time_popover_has_the_2px_shadow` (1280×800 마우스, 팝오버는 컴퓨터에서만 연다)                                                                                                |
| (a) "토스트"                                                                                                                                                                                                                                                                                                        | `toast_has_the_2px_shadow`                                                                                                                                                                                            |
| (a) "말풍선"                                                                                                                                                                                                                                                                                                        | `yard_person_bubble_has_the_2px_shadow`, `azit_bubble_has_the_2px_shadow`                                                                                                                                             |
| (a) "넘겨보기 종이 한 장"                                                                                                                                                                                                                                                                                           | `flip_leaf_has_the_2px_shadow`                                                                                                                                                                                        |
| 5-1 "시트·창 안 48 … 시트·창 안에서는 강조와 같은 높이 48"                                                                                                                                                                                                                                                          | `logout_sheet_confirm_and_keep_buttons_are_both_48_high`, `confirm_window_both_buttons_are_48_high`                                                                                                                   |
| 6-0 "줄 높이 48(전 52)"                                                                                                                                                                                                                                                                                             | `diary_actions_menu_every_row_is_48_high` (답 화면 ⋯ 메뉴는 `../my-answer/more-menu-box.e2e.ts`)                                                                                                                      |
| 8-1 "한 줄 입력칸 높이 56" (단추 높이 52·48을 따라 줄지 않는다)                                                                                                                                                                                                                                                     | `create_season_name_field_is_56_high`, `login_phone_field_is_56_high`, `manage_season_name_sheet_field_is_56_high`, `profile_nickname_field_is_56_high`, `azit_bubble_sheet_field_is_56_high` (`input-height.e2e.ts`) |
| 8-1 "초대 코드 … 높이 56"                                                                                                                                                                                                                                                                                           | `invite_code_boxes_are_56_high`                                                                                                                                                                                       |
| 8-1 "인증번호 6칸(50×60)"                                                                                                                                                                                                                                                                                           | `login_otp_box_is_56_high_or_six_boxes_of_50x60` (지금 화면은 칸 하나라 칸 하나면 한 줄 입력칸 56, 6칸이면 50×60)                                                                                                     |
| 6절 "높이: 내용 맞춤(기본) 내용만큼. 최대 = 화면 높이 − 56px"                                                                                                                                                                                                                                                       | `logout_sheet_is_content_height_below_the_header`, `invite_sheet_is_content_height_below_the_header` (확인 시트 넷과 로그인 시트 4-1은 `../my-answer/sheet-height.e2e.ts`)                                            |

## 화면 표 (`screens.ts`)

화면마다 위 세 규칙이 따로 돈다. 시험 이름 = `<화면 id>__<규칙>`(예: `bubble_sheet__button_shadow_follows_the_surface`).

| id                                                            | 화면                                                    | 여는 법(가짜 API·손잡이는 import만)     |
| ------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------- |
| `landing`                                                     | 웹 첫 주소 로그인 화면                                  | `flow-01c`                              |
| `link_error`                                                  | 링크 오류 화면                                          | `flow-01`, `/i/ZZZZ-ZZZZ`               |
| `season_tab`                                                  | 시즌 탭(카드 둘)                                        | `flow-14`                               |
| `create_step1`–`create_step4`                                 | 시즌 만들기 1–4단계                                     | `flow-04`                               |
| `create_question_row_open`, `create_question_add_open` | 만들기 2단계의 열린 줄, 더하기 칸(#778) | `flow-04/question-list.ts` |
| `manage_question_list`, `manage_question_row_open`, `manage_answered_row_open`, `manage_question_add_open`, `manage_archived_questions` | 관리의 질문 목록: 닫힌 줄, 열린 줄, 답이 있는 열린 줄, 더하기 칸, 목록 끝의 "보관한 질문"(#778) | `flow-04/question-list.ts` |
| `participant_question_list`, `participant_question_row_open`, `participant_question_add_open` | 참여자의 질문 목록: 닫힌 줄, 열린 내 줄, 더하기 칸(#778) | `contribute-737/helpers.ts` |
| `yard_before_reveal`                                          | 마당 공개 전                                            | `flow-02`, 시계 고정                    |
| `question_sheet`                                              | 질문 시트                                               | `flow-02`                               |
| `writer`                                                      | 글쓰기(로그인 전)                                       | `flow-01`, 시계 고정                    |
| `login_sheet`, `login_phone_step`, `login_otp_step`           | 로그인 시트 첫 단계, 번호 단계, 인증번호 화면           | `flow-01`                               |
| `my_answer`, `my_answer_menu`                                 | 내 답 읽기, 그 ⋯ 메뉴 연 채                             | `flow-02`, `my-answer`                  |
| `yard_after_reveal`, `read_sheet`, `reveal_end_scene`, `flip` | 마당 공개 후, 읽기 시트, 공개일 연출 끝 장면, 넘겨보기  | `flow-03`, `flow-03-flip`               |
| `diary_list`, `diary_season`, `diary_menu`, `confirm_window`  | 다이어리 목록, 시즌 안, ⋯ 메뉴 연 채, 확인창(나만 보기) | `diary`                                 |
| `azit_mine`, `bubble_sheet`                                   | 내 아지트, 말풍선 시트                                  | `azit-bubble`                           |
| `azit_visit`, `azit_visit_season`                             | 남의 아지트, 그 시즌 안                                 | `azit-bubble`, `azit-visit`             |
| `more`, `logout_sheet`, `profile_edit`, `account_delete`      | 더보기, 로그아웃 시트, 프로필 수정, 계정 삭제 첫 단계   | `more-logout`, `face-change`, `flow-04` |
| `owner_yard`, `invite_sheet`, `manage`                        | 시즌 주인 마당, 초대 링크 시트, 시즌 관리               | `flow-04`                               |

## 재는 법 (test-designer가 정함)

- **누르는 것**: `button, a[href], [role=button|link|tab|radio|checkbox|switch|menuitem|option]` 중 보이는 것(1px 넘는 상자, `checkVisibility` 참). input은 뺀다.
- **그림자**: 그 요소, `::before`·`::after`, 안쪽 요소(다른 누르는 것 안은 빼고)의 `box-shadow`와 `filter: drop-shadow`. 둘 다 그림자로 센다.
- **보이는 면**: 테두리(1px 이상) 또는 불투명 바탕을 그린 요소. 자기, 아니면 단추 상자의 너비 70%·높이 60% 이상을 덮는 안쪽 요소(보이는 36 / 누르는 48 알약의 안쪽 span). 줄 안의 작은 칩은 그 줄의 면이 아니다.
- **강조 버튼**: 면 바탕이 `--cta`(5-2: #F5C842, #FF8A1F, ±3).
- **면 판정**: 단추 밖 조상 중 처음 만나는 불투명 바탕(알파 0.5 이상)의 상대 휘도가 0.35 이상이면 종이, 미만이면 장면·테마 바탕. 끝까지 없으면 `<html>` 바탕. 3절 "면 구분"(어두운 테마 바탕 = 장면 쪽, 시트·카드·글쓰기·인증번호 화면·넘겨보기 종이 = 종이 쪽)을 화면에 그려진 색으로 옮긴 것이다. 클래스 이름은 보지 않는다.
- **면이 정하는 그림자**: 장면·테마 바탕 위 강조 버튼(면 높이 40 넘음)은 그림자가 정확히 하나. 나머지는 모두 없음. 면 높이 40 이하(머리 알약, 도구 알약, 칩)는 면과 상관없이 없음.
- **누름**: 테두리 1.5px 이상 면이 있고, 가운데 점이 그 요소에 닿고, disabled·aria-disabled가 아닌 것. 같은 모양(면 바탕·테두리·높이·면·그림자 수)은 하나만 누른다. 마우스를 가운데에 눌러 둔 채 면 위끝이 2px(±0.6) 내려가고 그림자가 0개가 될 때까지 1.5초 기다린다. 누름이 동작을 일으키지 않게 그동안 `click`을 창 맨 앞(capture)에서 막는다. 누른 뒤 주소나 열린 dialog 수가 바뀌면 시험 결함으로 멈춘다.
- **떠 있는 상자**: 그 요소 또는 조상 5단계 중 처음 불투명 바탕인 요소. 그림자가 `0 2px 0 #141414` 하나.
- **시트 높이**: 시트 판(제목을 품은 첫 불투명 조상) 위끝 > 56, 아래끝 = 화면 아래, 판 위끝 → 첫 내용 + 마지막 내용 → 판 아래끝 ≤ 120. 390 × 844.
- **크기**: 테두리 1.5px 이상 면의 높이(±1).
- **입력칸 높이**(`input-height.e2e.ts`): `<input>`이 테두리를 그리면 그 상자, 아니면 테두리를 그린 가까운 조상(4단계), 그것도 없고 input이 투명하게 겹친 꼴이면 그 조상 안의 테두리 칸들(초대 코드 8칸, 인증번호 6칸)의 높이(±1).
- 화면이 멈춘 뒤 잰다: 누르는 것의 그림자·면 자리가 두 번 연속 같을 때까지 기다린다(시간으로 기다리지 않는다). 재기 전에 마우스를 (0, 0)으로 옮겨 `:hover`를 뺀다.

### 규칙 밖 (뺀 것)

| 무엇                                                                            | 이유                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 공개 후 마당의 우체통(`data-yard-letter`이고 접근 이름 셋과 꼭 같은 것만. `measure.ts` `MAILBOX_LABELS`) | 그림이고 말은 말풍선이다(PM 판단 2027-01-02, 3절 그림자 표 (a)). 말의 2px 그림자는 `mailbox_words_have_the_2px_shadow`, 48px과 눌린 모양은 `../yard-letter` |
| 장면 안 그림 단추(공개 후 마당의 얼굴 장식: 이름 = 닉네임, "(나)", "얼굴 장식") | 시안 `rules.md` 3-1 "장면 안 그림(장식 구슬·반짝이) — 그림이라 규칙 밖". 화면 표 `drawings`                                                                                                                                                                     |
| 면 없는 단추(아이콘·글자)의 `drop-shadow`                                       | 머리 픽셀 아이콘의 `drop-shadow(2px 2px 0 var(--ink))`는 따로 정한 글리프 그림자다(`../flow-04/pixel-icon.ts`, 1-3 화면 제목 그림자와 같은 결). `box-shadow`는 센다                                                                                             |
| 시트 높이 예외                                                                  | 6절 "키보드가 올라오는 시트"(이름·공개일 입력, 질문 편집, 닉네임, 얼굴 고르기), "높음"(세그먼트로 내용이 바뀌는 질문 시트·읽기 시트), 로그인 번호·인증번호·닉네임 단계(지금 높이). 이 폴더는 높이를 재지 않는다                                                 |
| 끌어올린 줄 `0 8px 0`                                                           | 3절 "(끌 때) … 단계에 안 센다". 끄는 동안은 재지 않는다                                                                                                                                                                                                         |
| 퍼짐만 있는 `box-shadow`(가로·세로 0, 번짐 0)                                   | 떨어지는 그림자가 아니라 테두리 고리다. 3절 단계는 모두 아래로 떨어지는 값(`0 2px 0`, 끌 때 `0 8px 0`)이다. 예: 읽기 시트 접힌 줄의 "나" 금 칸 고리(`flows/07-after-reveal.md` "내 얼굴: 금 칸 고리(칸 2px)", #723). 12-23 PM 판단 "그림은 버튼 그림자 규칙 밖" |

## 지금 실패하는 것 (2026-12-23, origin/main 94218ad7 위, frontend-dev 할 일)

116개 중 59개 실패, 57개 통과(통과: `landing`, `yard_before_reveal`, `yard_after_reveal`, `writer`, 로그인 세 단계, `my_answer`, `my_answer_menu`, `diary_list`, `diary_season`, `diary_menu`, `owner_yard`, `azit_visit_season` 등과 각 화면의 일부 규칙, `logout_sheet_confirm_and_keep_buttons_are_both_48_high`, `diary_actions_menu_every_row_is_48_high`).

시험 이름과 잰 값. 고칠 곳은 화면의 값이다(구현 파일은 test-designer가 읽지 않았다).

| 시험                                                                                                                           | 잰 값                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `link_error__*` 셋                                                                                                             | "코드로 들어가기"(종이 위 강조) 그림자 `0 4px 0`, 누르면 0px                                                                |
| `bubble_sheet__*` 셋                                                                                                           | "저장"(시트 위 강조) 그림자 `0 4px 0`. "＋ 말풍선 추가" 누르면 0px                                                          |
| `season_tab__*` 셋                                                                                                             | 시즌 카드 둘 `0 4px 0`, "새 시즌 만들기" `0 4px 0`(누르면 3px + `0 1px 0`), "초대 코드로 들어가기" 누르면 0px               |
| `create_step1__*` 셋, `create_step4__*` 셋                                                                                     | 세트·누구와 카드 `0 4px 0`, 고른 카드 `0 1px 0`, 누르면 0px                                                                 |
| `create_step2__*` 셋, `create_step3__pressed…`                                                                                 | 질문 카드 `0 3px 0`, 누르면 0px. "+ 질문 추가하기" 누르면 0px                                                                 |
| `question_sheet__*` 셋, `read_sheet__*` 셋                                                                                     | 세그먼트 고른 칸 `0 1px 0`, 질문 줄 칩 `0 1px 0`, 누르면 0px                                                                |
| `flip__*` 셋                                                                                                                   | "다음 답" 둥근 단추 `0 3px 0`, 누르면 0px                                                                                   |
| `reveal_end_scene__shadows…`, `__pressed…`                                                                                     | "한 통씩 넘겨 읽기"(장면 위 강조) `0 4px 0`, 누르면 3px + `0 1px 0`                                                         |
| `azit_mine__pressed…`                                                                                                          | "말풍선 편집" 누르면 1px, 기념품 카드 누르면 3px                                                                            |
| `azit_visit__*` 셋                                                                                                             | 시즌 카드 `0 4px 0`, 누르면 0px                                                                                             |
| `more__*` 셋, `logout_sheet__shadows…`·`__button…`                                                                             | 프로필 덩어리 링크 `0 4px 0` + 배지 `0 2px 0`, 누르면 3px                                                                   |
| `logout_sheet__pressed…`, `account_delete__pressed…`, `invite_sheet__pressed…`, `manage__pressed…`, `confirm_window__pressed…` | 보조 버튼("그대로 두기", "그만두기" 등) 누르면 0px                                                                          |
| `profile_edit__*` 셋                                                                                                           | "얼굴 바꾸기" `0 4px 0` + `0 2px 0`, 누르면 3px                                                                             |
| 떠 있는 것 9개                                                                                                                 | ⋯ 메뉴 둘·확인창 `0 4px 0`, 토스트·마당 말풍선·달력·시각 팝오버 `0 3px 0`, 아지트 말풍선 `0 1px 0`, 넘겨보기 종이 `0 5px 0` |
| `confirm_window_both_buttons_are_48_high`                                                                                      | 두 단추 52                                                                                                                  |
| `logout_sheet_is_content_height_below_the_header`, `invite_sheet_is_content_height_below_the_header`                           | 판 224~844 고정(내용은 446, 554에서 끝남)                                                                                   |

## 바꾼 앞 시험 (acceptance-change, 12-23 PM 판단)

12-22 system.md 3절과 함께 통과할 수 없던 앞 시험을 고쳤다.

| 파일                                  | 앞 이름                                                                                              | 새 이름                                        | 바뀐 것                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `../azit-bubble/shadow.e2e.ts`        | `my_azit_bubble_shadow_is_1px`, `my_guide_bubble_shadow_is_1px`, `visited_azit_bubble_shadow_is_1px` | `…_shadow_is_2px` 셋                           | 말풍선 그림자 1px(12-21 #644) → 2px(3절 떠 있는 것 `--shadow`)                                   |
| `../create-polish/chosen-card.e2e.ts` | `{…}_chosen_card_is_pressed_with_a_smaller_shadow_and_sits_lower`                                    | `{…}_chosen_card_has_no_shadow_and_sits_lower` | "그림자가 준다" → 고르기 전·후 그림자 없음 + 내려앉음(3절 모든 카드 없음)                        |
| `../create-polish/step3-look.e2e.ts`  | `step2_question_rows_keep_their_shadow`                                                              | `step2_question_rows_have_no_shadow`           | "질문 다듬기 줄 그림자 그대로" → 없음(3절 모든 카드 없음, 이 폴더 `create_step2__*`와 같은 문장) |

## 변형 확인 (2026-12-23, 버린 사본에서)

| 틀린 구현                                     | 잡은 시험                                                                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 종이 면의 강조 버튼에 `0 2px 0 var(--ink)`    | `landing__button_shadow_follows_the_surface`, `login_sheet__button_shadow_follows_the_surface` ("휴대폰 번호로 로그인": 종이 위 강조 버튼인데 그림자)                                 |
| 보조 버튼(`.btn.line`)에 `0 2px 0 var(--ink)` | `logout_sheet__…`("그대로 두기"), `account_delete__…`("그만두기"), `invite_sheet__…`("링크 복사", "코드 복사"), `manage__…`("초대 링크 보내기")의 `button_shadow_follows_the_surface` |
| 장면·테마 면의 강조 버튼 그림자를 없앰        | `reveal_end_scene__button_shadow_follows_the_surface`("한 통씩 넘겨 읽기": 그림자가 0개)                                                                                              |

## 입력칸 높이 더함 (2026-12-23, QA 빈칸)

QA가 찾은 빈칸: 입력칸이 단추 높이 토큰을 따라 52·48로 줄어도 통과했다. `input-height.e2e.ts` 7개를 더했다. 깨끗한 da0fdb8e 사본(frontend-dev가 고치던 `web/src`는 섞지 않음)에서 6개가 실패하고 1개가 통과했다.

| 시험                                             | da0fdb8e 잰 값 |
| ------------------------------------------------ | -------------- |
| `create_season_name_field_is_56_high`            | 52             |
| `login_phone_field_is_56_high`                   | 52             |
| `manage_season_name_sheet_field_is_56_high`      | 48             |
| `profile_nickname_field_is_56_high`              | 52             |
| `invite_code_boxes_are_56_high`                  | 8칸 모두 52    |
| `login_otp_box_is_56_high_or_six_boxes_of_50x60` | 칸 하나 52     |
| `azit_bubble_sheet_field_is_56_high`             | 56(통과)       |

모호한 점: 8-1은 인증번호를 6칸 50×60으로 그린다고 하지만 지금 로그인 시트의 인증번호는 칸 하나다. 6칸 그림은 이번 조각 밖으로 보고, 칸 하나면 한 줄 입력칸 56을 본다.
