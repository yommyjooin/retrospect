> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #714 1b 묶음), 2026-12-23. 상태: 구현 전(실패가 정상).

# 인수 테스트: #714 1b 묶음 (아지트 불러오기 점, 마당 반짝 쉼 없음, 공개일 질문 말풍선, 목록 캐시, 도착 엽서, 멈춤 단추 이름)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

근거: 대표 원문(12-22 밤, 이슈 #714) "[기념품 도착 엽서 사진] 이것도 정렬 좀 어떻게 해보고, 아지트에서 불러오기 로딩도 좀 더 아랫쪽으로 내리고 불러오기 글자 없애고 로딩 아이콘만 / 지금 시즌에서 로딩이랑 다이어리/아지트 에서 로딩이랑 다른 모양인데, 이것도 맞출 예정인가? / 마당에서 트리 둘레에 노란색 [트리 가장자리 금빛 선] … 이건 공개일 연출에서만 뜨게 해줘. 그리고 시즌>시즌하나선택>트리클릭>바깥클릭해서 다시마당으로 가면 1초정도 말풍선에 "공개일 질문이 열렸어요~~" 이거 뜨는데 이거 버그임. … [시즌 탭 목록] 이거 불러올 때도 계속 api 호출해서 로딩 보이는 것 같은데, 캐시가 없어서 그런건가?", 12-23 대표: 마당 멈춤 단추 "정지"/"재생", 내 아지트도 같게 "응". 시험은 PM 규칙 R1–R6(이슈 #714 1b 브리핑)으로 쓴다. 명세 문장은 planner가 flows에 옮긴다.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/feedback-714b --project chromium-390 --workers=1` | 이 폴더 전부 |
| `npx playwright test tests/acceptance/yard-loading/tree-pulse.e2e.ts tests/acceptance/yard-loading/tree-focus.e2e.ts tests/acceptance/yard-loading/small-dots.e2e.ts --project chromium-390` | R1·R2로 바꾼 앞 시험 |

- 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`. 구현이 없으면 `--timeout=25000`이 빠르다.
- CI `--list`(`ci.yml`)와 `tests/rules/ci-steps.test.ts`에 이 폴더 파일을 넣는 것은 PM 일이다. 12-23 새 파일: `list-cache-changes.e2e.ts`, `list-cache-more.e2e.ts`.
- 로그아웃은 아지트 첫 책장 장면 본 키를 지운다. 계정을 바꾸는 시험은 로그인 뒤 `reseedShelf`로 그 키를 다시 적는다(장면이 목록을 가리지 않게).

## 테스트 방식과 가정

- 가짜 API는 있는 것을 고치지 않고 쓴다: 시즌 탭 `../flow-14/fake-api.ts`, 다이어리·계정 둘 `../diary/fake-api.ts`·`../diary/accounts.ts`, 내 아지트·남의 아지트 `../azit-tab/fake-api.ts`, 공개 후 마당 `../flow-03/fake-api.ts`, 시즌 만들기·관리 `../flow-04/fake-api.ts`. 세 목록을 한 세상에 묶는 것은 `world.ts`.
- **기다림은 조건으로만**: 요청을 붙잡고(`holdApi`, 문에 갇힌 수를 셈) 풀어 준다. 응답 본문은 요청을 받은 때 정한다(늦게 온 앞 계정 응답은 앞 계정 값을 싣는다). 시간을 짐작하는 기다림은 없다. 시계를 쓰는 시험(R3)은 `page.clock`을 멈추고 `runFor`로만 옮긴다.
- **불러오기 점**: `../feedback-714/helpers.ts` `loadingDotGroups`(aria-hidden 안 같은 크기·색·부모의 정사각 셋). 화면 읽기 글은 aria 스냅숏(`spokenHas`), 보이는 글은 `visibleTextsMatching`(1×1 화면 읽기 전용 글은 세지 않음).
- **목록 화면 프레임만 센다(#727)**: 뒤로 가기는 주소를 먼저 바꾸고, 떠나는 화면(시즌 안 화면·마당·프로필 수정)이 몇 프레임 남는다. 주소로 고른 프레임 중 보이는 h1이 목록 화면 제목(시즌 탭 "시즌", 다이어리 "다이어리", 내 아지트 "나의 아지트…")이 아닌 것은 세지 않는다(`world.ts` `onListScreen`). h1이 없는 프레임은 센다.
- **"한 프레임도 보이지 않음"**: 페이지 안에서 `requestAnimationFrame`마다 그리고 DOM이 바뀔 때마다(MutationObserver) 화면 글을 적는다(`world.ts` `startFrames`, `../diary/accounts.ts` `textWatch`, `reveal-bubble.e2e.ts` `watchBubble`). 적은 것 중 하나라도 걸리면 실패.
- **목록 캐시 "한 번 다시 부름"**: 돌아온 뒤 그 API 요청이 문에 정확히 하나 갇힌다(`expectHeld` 수 1). 갇힌 동안 화면에 앞서 받은 목록이 있고 점이 없다.
- **기기 저장소**: localStorage, sessionStorage, IndexedDB 모든 저장소, Cache Storage 응답 본문, `document.cookie`에서 목록 글(시즌 이름, 다이어리 제목, 기념품 이름)을 찾는다.
- **트리 반짝 쉼 없음**: `../yard-loading/README.md` 모호한 점 첫 줄(재는 법).
- **도착 엽서**: 우표 = 엽서 안에서 `--postage-0-face`(2026 트리 우표 색) 배경 요소. 엽서 = 이름 요소와 우표 면을 함께 품은 가장 작은 조상. 이름 묶음 = 엽서 안쪽에서 우표 면 왼쪽 칸, 우표 위아래로 우표 높이 반만큼 넓힌 띠 안의 "잉크" 픽셀(바탕과 채널 차 48 넘음) 중 이름 가운데를 품은 덩어리(빈 세로줄 6개 넘게 떨어지면 다른 덩어리, 그래서 우표 둘레 점선 테두리는 빠진다)의 위·아래 끝. 줄을 DOM·CSS 어느 것으로 그리든 그린 픽셀로 잰다. 엽서가 기울어 있으면(지금 -1.5도) 이름 조상의 `transform`·`rotate` 각으로 엽서 안 세로 차(`-dx·sinθ + dy·cosθ`)로 바꿔 잰다.
- **시트 바깥 누르기**(`outside.ts`): 시트의 움직임이 모두 끝난 순간(`../when-still.ts`: `getAnimations()`·`finished`) 같은 evaluate 안에서 시트 위쪽을 재고, 맨 위 요소가 시트 밖이고 단추·링크·입력이 아닌 점을 고른다. 올라오는 중에 잰 상자로 누르면 시트 안이나 "공개 완료" 꼬리표를 누를 수 있었다(12-23 실행에서 찾아 고침). 누르는 동안 시계는 흐르고, 닫힘은 조건으로 기다린 뒤 시계를 멈춘다.

## 명세 문장 → 테스트

| 규칙 문장 | 테스트 |
|---|---|
| R1 내 아지트(`/azit`)·남의 아지트(`/azit/{닉네임}`) 방 불러오기: 점 묶음 가운데가 뷰포트 가운데와 8px 이하, 보이는 글 없음, 화면 읽기 "불러오는 중"(페이지 기다림·방 기다림) | `azit-loading` `my_azit_page_wait_…`, `my_azit_list_wait_shows_dots_at_the_viewport_center_without_visible_text_but_spoken`, `visited_azit_page_wait_…`, `visited_azit_list_wait_…` |
| R1 같은 자리: 페이지 기다림 → 방 기다림에 점이 옮겨 가지 않는다(2px) | `my_azit_dots_do_not_move_from_page_wait_to_list_wait`, `visited_azit_…` |
| R1 방이 오면 점·불러오는 중 글 없음 | `my_azit_dots_go_and_no_loading_text_shows_once_the_room_arrives`, `visited_azit_…` |
| R1 넓은 화면(1280)·보통 움직임(가로만) | `my_azit_list_wait_dots_are_at_the_viewport_center_at_1280`, `visited_azit_…`, `my_azit_list_wait_dots_are_horizontally_centered_while_hopping`, `visited_azit_…` |
| R1 "같은 모양"(시즌 탭 점과 크기·색·움직임이 같다) | `../yard-loading/small-dots.e2e.ts` `my_azit_loading_dots_have_the_same_size_color_and_motion_as_the_season_tab_dots`, `visited_azit_…`, 움직임 줄이기 둘 |
| R2 반짝 쉼은 공개 전·후 마당 어디에서도 없다 | `../yard-loading/tree-pulse.e2e.ts` 열 개, `../yard-loading/tree-focus.e2e.ts` 마지막 하나(`../yard-loading/README.md` 표) |
| R3(12-23 PM: 말풍선 없앰) 읽기 시트를 바깥 누름·"닫기" 단추·Esc·기기 뒤로 어느 것으로 닫아도 "공개일 질문이 열렸어요"가 한 프레임도 없다. 시즌 탭 → 시즌 → 마당 길 | `reveal-bubble` `from_the_season_tab_closing_the_read_sheet_by_{tapping_outside,the_close_button,escape,the_device_back}_never_shows_the_reveal_question_bubble` |
| R3 같은 문장, 바로 `/i/{code}`(기기 뒤로는 앱 밖으로 나가므로 뺌) | `on_the_yard_address_closing_the_read_sheet_by_{tapping_outside,the_close_button,escape}_never_shows_the_reveal_question_bubble` |
| R3 두 번 들어와도(시즌 탭으로 갔다가 다시 마당) | `going_back_to_the_season_tab_and_into_the_yard_again_then_closing_by_tapping_outside_shows_no_bubble_either` |
| R3 공개일 질문은 읽기 시트 맨 아래에 그대로 | `the_reveal_question_stays_at_the_bottom_of_the_read_sheet_after_closing_and_opening_again` |
| R3 앞 판 "처음 닫을 때 한 번"을 바꿈 | `../flow-03/yard.e2e.ts` `closing_the_reading_sheet_the_first_time_shows_no_reveal_question_bubble`, `opening_and_closing_the_reading_sheet_twice_shows_no_reveal_question_bubble`, `the_owner_gets_no_reveal_question_bubble_either` |
| R4 한 번 받은 뒤 다른 탭 갔다 돌아오면 점 없이 이전 목록이 바로(첫 그림에 점 없음), 뒤에서 같은 API 한 번 | `list-cache` `season_tab_comes_back_at_once_without_dots_and_asks_the_server_once_in_the_background`, `diary_…`, `my_azit_…` |
| R4 다시 받은 값이 다르면 새 값으로 | `season_tab_shows_the_new_list_when_the_background_answer_differs`, `diary_…`, `my_azit_…` |
| R4 세 탭이 각자 목록을 지킨다(두 바퀴) | `the_three_tabs_each_keep_their_own_list_while_going_round_them_twice` |
| R4 새로 고침에는 캐시가 없다 | `after_a_reload_season_tab_waits_with_dots_and_does_not_show_the_list_from_before`, `after_a_reload_diary_…`, `after_a_reload_my_azit_…` |
| R4 기기 저장소에 목록을 남기지 않는다(개인정보) | `lists_are_not_written_to_device_storage` |
| R4 로그아웃 → 다른 계정: 앞 계정 목록이 한 프레임도 없다(같은 탭) | `list-cache-accounts` `logging_out_in_the_same_tab_then_in_as_another_account_shows_no_list_of_the_first_account_on_any_tab` |
| R4 같은 문장, 다른 탭에서 로그아웃(web-client-auth.md 세션 세대) | `logging_out_in_another_tab_then_in_here_as_another_account_shows_no_list_of_the_first_account_on_any_tab` |
| R4 같은 문장, 늦게 온 앞 계정 응답 | `a_late_season_tab_answer_asked_by_the_first_account_never_shows_after_another_account_logs_in`, `a_late_diary_…`, `a_late_my_azit_…` |
| R4 시즌 이름 바꾸기·지우기·만들기 뒤 돌아오면 바뀐 값(앞 값이 한 프레임도 없음) | `list-cache-edits` `after_renaming_a_season_the_old_name_never_shows_on_the_season_tab`, `after_deleting_a_season_it_never_shows_on_the_season_tab`, `after_making_a_season_the_list_without_it_never_shows_on_the_season_tab` |
| (12-23 00 "목록 다시 보기" 표) 로그아웃: 늦은 앞 계정 응답이 B의 응답 **뒤에** 와도, 탭을 한 바퀴 돌아도 A 목록이 한 프레임도 없다 | `list-cache-accounts` `a_late_{season_tab,diary,my_azit}_answer_of_the_first_account_arriving_after_the_second_accounts_answer_never_shows_even_going_round_the_tabs` |
| 이 탭에서 바꾼 뒤(다이어리 예): 다이어리 시즌 안에서 답을 고치기·지우기·나만 보기 뒤 다이어리 목록으로 돌아오면 고치기 전 목록 없이 기다림 점 뒤 새 목록 | `list-cache-changes` `after_{editing,deleting,making_private}_an_answer_in_a_diary_season_coming_back_to_the_diary_list_shows_dots_not_the_list_from_before` |
| 이 탭에서 바꾼 뒤: 답 남기기(처음 남겨 함께한 시즌·다이어리 묶음·기념품이 생김) 뒤 세 목록에 옛 값 없음 | `after_leaving_the_first_answer_in_a_yard_the_{season_tab,diary,my_azit}_never_shows_the_list_from_before` |
| 이 탭에서 바꾼 뒤: 아지트 말풍선 저장 뒤 옛 말풍선 없음, 다시 받는 동안 저장하면 늦은 옛 응답이 와도 저장한 값이 남음 | `after_saving_a_bubble_coming_back_to_the_azit_tab_never_shows_the_old_bubble`, `saving_a_bubble_while_my_azit_is_asked_again_keeps_the_saved_bubble_when_the_late_answer_arrives` |
| 다시 받기 실패(끊김·5xx): 옛 목록 그대로, 실패 줄·토스트 없음 | `{season_tab,diary,my_azit}_refetch_{server_error,network_drop}_keeps_the_old_list_with_no_failure_line_or_toast` |
| 다시 받기 401: 로그인으로, 목록을 비움(다음 계정이 앞 목록을 보지 않음) | `{season_tab,diary,my_azit}_refetch_401_goes_to_log_in_and_the_next_account_never_sees_the_list` |
| 계정 삭제 끝: 비운다. 다음 계정이 앞 계정 목록을 보지 않는다(세 탭, 한 프레임도) | `list-cache-accounts` `finishing_account_deletion_then_logging_in_as_another_account_shows_no_list_of_the_deleted_account_on_any_tab` |
| 같은 줄, 지우기 전에 A가 부른 늦은 응답이 B 로그인 뒤에 옴 | `a_late_{season_tab,diary,my_azit}_answer_asked_before_account_deletion_never_shows_after_another_account_logs_in` |
| 이 탭에서 바꾼 뒤: 닉네임 바꾸기 → 내 아지트 머리에 옛 닉네임 없음 | `list-cache-more` `after_changing_the_nickname_the_my_azit_head_never_shows_the_old_nickname` |
| 이 탭에서 바꾼 뒤: 얼굴 바꾸기 → 내 아지트 방 얼굴에 옛 얼굴 없음(머리색 픽셀) | `after_changing_the_face_the_my_azit_room_never_draws_the_old_face` |
| 이 탭에서 바꾼 뒤: 초대 코드로 들어가기 → 시즌 탭에 들어가기 전 목록 없음 | `after_entering_a_season_by_invite_code_the_season_tab_never_shows_the_list_from_before` |
| 이 탭에서 바꾼 뒤: 답 받기 멈추기 → 시즌 탭에 "답 받기 멈춤" 없는 카드 없음 / 답 다시 받기 → "답 받기 멈춤" 카드 없음 | `after_closing_a_season_the_season_tab_never_shows_it_without_the_closed_tag`, `after_reopening_a_season_the_season_tab_never_shows_it_with_the_closed_tag` |
| 다이어리 여러 쪽: 받은 쪽까지 다시 보인다(점 없음, 1쪽만 보인 프레임 없음). 다시 받기는 첫 쪽부터(커서 없음) | `coming_back_to_the_diary_shows_every_page_received_and_the_refetch_starts_from_the_first_page` |
| R5 도착 엽서: 이름 묶음 세로 가운데 = 우표 세로 가운데(4px 이하) | `arrival-postcard` `arrival_postcard_name_group_is_vertically_centered_on_the_stamp_within_4px_w390x844`, `_w360x740`, `_w320x568` |
| R6 내 아지트 멈춤 단추 이름: 움직일 때 "정지", 멈춘 뒤 "재생"(aria-pressed 없음 그대로) | `../azit-bubble/copy.ts`의 값을 바꿨다. 이 값을 쓰는 시험(`../azit-bubble/buttons.e2e.ts`, `pause.e2e.ts`, `../azit-691/play.e2e.ts` 등)이 따라간다(아래 "바꾼 앞 시험") |

## 바꾼 앞 시험

| 파일 | 바꾼 것 | 근거 |
|---|---|---|
| `../yard-loading/small-dots.e2e.ts` | 작은 점 두 시험을 지우고 "시즌 탭 점과 같은 모양" 넷 | R1 |
| `../yard-loading/tree-pulse.e2e.ts` | 반짝 쉼 있음 시험 열 개 → 없음 시험 열 개 | R2 |
| `../yard-loading/tree-focus.e2e.ts` | `keyboard_focus_stops_the_pulse_…` → `for_a_person_without_answers_the_tree_edge_shows_only_while_the_keyboard_focus_is_on_the_tree` | R2 |
| `../azit-tab/room.e2e.ts` | `loading_shows_the_room_and_one_loading_line_without_the_bubble` → `loading_shows_the_room_and_no_visible_loading_text_without_the_bubble`(보이는 글 없음, 화면 읽기 "불러오는 중"). 멈춤 단추 수 세는 이름에 "정지"/"재생" | R1, R6 |
| `../azit-layout/mine.e2e.ts`, `room-height.e2e.ts`, `visit.e2e.ts`, `../azit-bubble/buttons.e2e.ts`, `../azit-visit/states.e2e.ts`, `../azit-layout/head-677.e2e.ts`, (12-23 더함) `../azit-bubble/mine.e2e.ts` `while_my_azit_is_loading_the_bubble_spot_is_empty`, `../azit-bubble/pause.e2e.ts` `pause_badge_is_absent_while_my_azit_is_loading`, `../azit-691/play.e2e.ts` `the_play_starts_when_the_guide_appears_after_loading_not_when_the_room_opens` | 보이는 "불러오는 중…" 글 찾기 → 방 요청(GET /me/azit)이 붙잡힌 것 + 화면 읽기 "불러오는 중"(페이지 기다림에도 같은 글을 읽으므로 요청 붙잡힘이 조건). states와 12-23 더한 셋은 보이는 글 없음도. head-677 360·390 시험은 h1이 보일 때까지 기다린다 | R1 |
| `../azit-layout/head-677.e2e.ts` | `when_coming_back_to_the_azit_tab_the_old_nickname_is_not_shown_while_my_azit_loads_again` → `when_coming_back_to_the_azit_tab_the_nickname_already_received_stays_while_my_azit_is_asked_again` | R4(같은 계정의 캐시는 바로 보인다) |
| `../azit-bubble/copy.ts` | `pauseText`/`resumeText` "멈추기"/"이어 보기" → "정지"/"재생", `pauseBadge`/`resumeBadge` "말풍선 멈추기"/"말풍선 이어 보기" → "정지"/"재생" | R6 |
| `../flow-03/yard.e2e.ts` "reveal question bubble (2-7)" 세 시험, `../flow-03/README.md` | "처음 닫을 때 뜬다" → "어떤 닫기에도 없다"(이름은 위 표) | R3(12-23) |
| `../azit-bubble/buttons.e2e.ts`, `pause.e2e.ts`, `visit.e2e.ts`, `../azit-691/play.e2e.ts`, `../azit-bubble/README.md` | 글자로 적은 "멈추기"를 "정지"로, 멈춤 단추를 찾는 정규식에 "정지"/"재생" | R6 |

## 뮤턴트로 잰 것 (12-23, 사본에서만)

QA 반려(12-23)의 뮤턴트를 버리는 사본에 넣고 이 폴더 시험을 돌렸다. 사본은 지웠다.

| 뮤턴트 | 잡은 시험 |
|---|---|
| M11 시즌 탭·내 아지트(바꾼 뒤 캐시를 그대로 둠) | `list-cache-changes` 첫 답 남기기 뒤 시험, `list-cache-edits` |
| M11 다이어리 | **같은 뮤턴트**(동작이 바뀌지 않음). 다이어리는 바꾼 뒤 이미 기다림 점 뒤 새 목록이라(위 표 다이어리 예) 그 줄을 지워도 다른 길이 같은 일을 한다. 시험을 더하지 않는다 |
| M3 마당 첫 답(세 목록) | `after_leaving_the_first_answer_in_a_yard_the_{season_tab,diary,my_azit}_…` |
| M4 말풍선 저장 | `after_saving_a_bubble_…` |
| M8 다시 받기 실패에 실패 줄 | `season_tab_refetch_{server_error,network_drop}_…` |
| M10 내 아지트 늦은 옛 응답 | `saving_a_bubble_while_my_azit_is_asked_again_…`(첫 요청만 붙잡음) |
| 닉네임·얼굴 바꾸기(`PUT /me/nickname`·`PUT /me/icon`)가 목록을 비우지 않음 | `list-cache-more` `after_changing_the_nickname_…`, `after_changing_the_face_…` |
| 답 받기 멈추기·답 다시 받기가 목록을 비우지 않음 | `after_closing_a_season_…`, `after_reopening_a_season_…` |
| 초대 코드로 들어간 뒤 목록을 비우지 않음 | `after_entering_a_season_by_invite_code_…` |
| 계정 삭제·로그인에서 목록을 비우지 않음(세션 세대는 그대로) | `finishing_account_deletion_…`, `a_late_{season_tab,my_azit}_answer_asked_before_account_deletion_…` |
| 다이어리로 돌아오면 앞 목록 없이 점(받은 쪽을 보이지 않음) / 1쪽만 보임 | `coming_back_to_the_diary_shows_every_page_received_…` |

## 모호한 점

1. (풀림, 12-23 대표 "없애는게 낫고" → PM: 말풍선 없앰) **R3과 흐름 07의 충돌.** flows 07 "공개 후 처음 읽기 시트를 닫을 때 한 번"은 planner가 고친다.
2. **R6 접근 이름.** "말풍선 정지"가 아니라 정확히 "정지"/"재생"으로 썼다(PM 문장과 wave2 문구 "정함 (12-23)"의 마당 이름과 같게). 남의 아지트에는 멈춤 단추가 없다(`../azit-bubble/visit.e2e.ts`가 없음을 본다).
3. **R2 공개일 연출의 반짝.** "공개일 연출에서만 남는다"의 모양·때가 문서에 없다. 연출 안 반짝은 시험하지 않았다.
4. **R4 "바뀐 값이 보인다"(만들기·지우기·이름 바꾸기).** 돌아와 다시 받는 동안 앞 값을 보이지 않는 것으로 읽었다(캐시를 비우거나 바뀐 값으로 고쳐 둠). 다시 받는 동안 점을 보일지 바뀐 값을 바로 보일지는 열어 두었다.
5. **R4 "한 번"**: 돌아온 뒤 문에 갇힌 요청 수가 1. 다른 탭에서 돌아오지 않은 채 창 초점·보이기로 다시 부르는 것은 보지 않았다.
6. **R1 방 그림.** 불러오는 동안 방 그림(벽·바닥)이 남는 것은 그대로 두었다(`../azit-layout/mine.e2e.ts` 방 상자 같음). 점은 방 위가 아니라 뷰포트 가운데에 있다.
7. **R1 "같은 모양"**은 시즌 탭 점과 크기·색·애니메이션 타이밍(길이·반복·늦춤)이 같음으로 쟀다. 같은 부품을 쓰면 통과한다.
8. **다른 탭 로그아웃 뒤** 이 탭이 로그인 화면으로 가는 것으로 두었다(web-client-auth.md 세션 세대).
9. **다이어리 여러 쪽, 다시 받은 뒤.** 이 시험은 2쪽까지 다 받은 뒤라(남은 쪽 없음) "앞 커서부터 다시 받기" 뮤턴트와 구별하지 못한다. "다시 받기는 첫 쪽부터"를 "돌아온 뒤 첫 요청에 커서가 없다"로 읽었다. 첫 쪽 응답이 온 뒤 받은 2쪽을 그대로 두는지, 2쪽도 다시 받는지, 2쪽을 비우고 내리면 다시 받는지는 문서에 없다. 그래서 놓은 뒤에는 "같은 시즌이 두 번 없다"만 본다.
10. **초대 코드로 들어가기의 "새 값".** 들어가기만으로 서버 시즌 목록이 바뀌는지는 계약에 없다. 시험은 들어간 뒤 서버 목록에 그 시즌이 든다고 두고, 옛 목록(그 시즌 없음)이 한 프레임도 없음을 본다. 들어가기로 목록이 바뀌지 않는 서버여도 "옛 값을 보이지 않음"은 같다(00 "바꾼 뒤에 드는 일").
11. **답 다시 받기 뒤 가는 곳.** 닫기 뒤는 마당이다(흐름 04). 답 다시 받기 뒤는 관리에 남거나 마당으로 갈 수 있게 두었다.
