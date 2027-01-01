> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #454, #744 2·3, #800), 2026-12-26. 상태: 구현 전.

# 인수 테스트: 답을 보내는 중의 닫기·뒤로·20초

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/03-answer.md` "보내는 중의 닫기 ×와 Esc", 같은 문서 "planner 판단: 고치기 중 `401`과 계정"의 #800 줄 둘, `login-change-754.md` "모두 닫힌다"(#800 1). 모양 `docs/design/system.md` 5-3. 문구 `docs/content/answer-sending-copy-454.md`.
"보내는 중과 `409 account_changed`"(#755)는 `../unnoticed-account-switch`가 본다. 여기서는 로그인이 바뀐 뒤에 온 거절의 토스트가 한 번인 것만 본다.

## 실행

`web/`에서 `npx playwright test tests/acceptance/sending-454 --project=chromium-390 --project=webkit-390`

## 방식

- 가짜 시계를 멈추면 rAF도 멈춘다. 그동안은 `settle`·`letFramesPass`를 쓰지 않고 `runFor`로 조금씩 돌린다(`after-leaving` `landHeld`).
- `helpers.ts` `wireEach`: 답 요청마다 따로 붙잡고 놓는 차례를 시험이 정한다(겹친 요청).
- `helpers.ts` `wireAnswers`: 답 요청(`POST`·`PATCH`·`DELETE`)을 가짜 서버에 닿기 전에 붙잡고, 풀 때 결과(평소 응답, 끊김, 상태 코드)를 정한다. 보낸 수와 웹이 끊은 수를 센다.
- `SENDS`: 보내는 일 여섯(새 답, 저장, 다시 남기기, 나만 보기, 지우기, 바꿔 남기기 시트). 같은 규칙은 여섯에 모두 돌린다.
- 고정 시간 기다림이 없다. 20초는 `../clock.ts`와 `page.clock.pauseAt`·`runFor`로 19,999ms와 20,000ms를 가른다.

## 구현이 맞춰야 할 것

| 것             | 정한 것                                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 20초           | `setTimeout`으로 잰다. `AbortSignal.timeout`은 시험의 시계를 따르지 않는다. 닿으면 요청을 끊는다(브라우저에 `requestfailed`)                  |
| 보내는 중 단추 | `button` 또는 `link`, 이름이 정확히 W-454a–e, `aria-busy="true"`, `aria-disabled="true"`, `disabled`·`aria-label` 없음                        |
| 보내는 중 ×    | 이름·자리 그대로, `aria-disabled="true"`, 단추나 그 안의 아이콘에 `opacity: .4`                                                               |
| 실패 문장      | 보이는 글 하나가 정확히 그 문장(끝 마침표는 있어도 없어도 된다). 나만 보기·지우기는 시트·창 안, 나머지는 글쓰기. 뒤로 나간 뒤에는 화면 어디든 |

## 분기표 줄과 시험

| 명세 줄                                                              | 시험                                                                                                                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 누른 단추, ×, 응답 뒤                                                | `while-sending` `…_shows_the_busy_words_and_a_dimmed_close_in_the_same_place`, `past_season_show_again_…`                                                                                       |
| 입력칸                                                               | `while-sending` `…_text_box_takes_no_input_…`                                                                                                                                                   |
| 그 밖(⋯, 임시 저장 줄, 읽기 글 칸)                                   | `while-sending` `more_button_text_box_and_temp_saved_buttons_…`                                                                                                                                 |
| 다시 눌러도 하나                                                     | `while-sending` `…_pressed_again_by_finger_mouse_and_keyboard_…`, `…_two_clicks_in_the_same_moment_…`                                                                                           |
| × · Esc, 기다림                                                      | `before-sending` `a_new_answer_closed_while_waiting_…`, `../check-pending-actions/close-while-waiting`                                                                                          |
| × · Esc, 보내는 중                                                   | `while-sending` `…_close_button_and_esc_do_nothing_…`                                                                                                                                           |
| 확인 시트·창, 기다림                                                 | `before-sending` `delete_window_…`                                                                                                                                                              |
| 확인 시트·창, 보내는 중                                              | `while-sending` `…_keep_button_scrim_and_esc_do_nothing_…`                                                                                                                                      |
| 로그인 시트·닉네임 짓기에서 이어 보냄                                | `login-resume`                                                                                                                                                                                  |
| 뒤로, 기다림                                                         | `before-sending` `…browser_back…`                                                                                                                                                               |
| 뒤로, 보내는 중                                                      | `back-while-sending`                                                                                                                                                                            |
| 새로고침, 보내는 중                                                  | `while-sending` `reload_while_sending_…`                                                                                                                                                        |
| 다른 탭 로그아웃·다른 계정, 보내는 중(#744 2)                        | `other-tab`                                                                                                                                                                                     |
| 다른 탭 로그아웃·다른 계정, 기다림                                   | `../check-pending-actions/leave-while-checking`, `../login-change/other-tab`                                                                                                                    |
| 막음은 그 글쓰기에만                                                 | `back-while-sending` `another_question_…`, `the_same_question_opened_again_…`                                                                                                                   |
| 뒤로 나간 뒤의 거절(#744 3)                                          | `back-while-sending` `late_…`, `back_then_…`, `leave_again_back_then_an_answer_deleted_…`                                                                                                       |
| 시간 제한, 끊김, `5xx`                                               | `time-limit`. 요청 전 기다림은 들지 않음은 `before-sending` `the_20_seconds_start_when_…`                                                                                                       |
| 기록 칸                                                              | `while-sending` `…_leave_no_extra_history_step`, `back-while-sending` `history_after_a_blocked_edit_back_…`                                                                                     |
| 360 폭, 움직임 줄이기                                                | `while-sending` `width 360`, `reduced motion`                                                                                                                                                   |
| 다이어리에서 연 글쓰기                                               | `diary`                                                                                                                                                                                         |
| 다이어리 고치기의 뒤로, 다른 답의 글쓰기                             | `diary` `diary_edit_back_while_saving_…`, `diary_late_…`                                                                                                                                        |
| 다이어리 메뉴에서 연 확인 창                                         | `diary` `diary_menu_…`                                                                                                                                                                          |
| 다이어리 메뉴의 다시 남기기(끊김·20초)                               | `diary` `diary_menu_leave_again_…`. `5xx`는 `../diary/refusals`                                                                                                                                 |
| 되돌리기 뒤 토스트(지난 시즌)                                        | `while-sending` `past_season_show_again_…`                                                                                                                                                      |
| 로그인 뒤 이어 보내는 동안 시트가 남음                               | `login-resume` 모두                                                                                                                                                                             |
| 겹친 요청(마당·다이어리, 나만 보기·지우기)                           | `two-requests` 모두                                                                                                                                                                             |
| 떠난 화면은 사람을 옮기지 않는다                                     | `after-leaving` `diary_last_answer_deleted_…`, `diary_not_found_of_the_first_…`, `diary_…_on_another_tab_…`                                                                                     |
| 늦은 토스트: 바로 한 번, 온 차례로 하나씩, 버림                      | `after-leaving` `…_that_arrives_on_…`, `two_late_results_…`, `a_late_result_waits_…`, `a_result_still_waiting_…`                                                                                |
| 어느 화면이든(나만 보기 실패 + 지우기 실패)                          | `after-leaving` `failed_make_private_and_…_on_…`, `yard_…_after_leaving_the_yard_…`                                                                                                             |
| `401`은 보이고 앞 로그인의 글은 버림, 웹 첫 주소                     | `after-leaving` `unauthorized_while_another_toast_is_up_…`                                                                                                                                      |
| 같은 답의 두 번째 쓰기, 메뉴의 고치기                                | `two-requests` `diary_menu_of_…`, `diary_menu_edit_of_…`, `yard_answer_whose_…`                                                                                                                 |
| 글 둘이 기다릴 때 `/`를 엶                                           | `after-leaving` `two_waiting_results_are_both_told_after_opening_the_first_address…`                                                                                                            |
| 보낼 때와 로그인이 다름                                              | `other-tab`(마당, 다른 탭), `after-leaving` `…_of_the_account_before_…`(다이어리, 같은 탭)                                                                                                      |
| 뒤로 나간 뒤 `last_visible_answer`                                   | `after-leaving` `…_then_last_visible_answer_…`                                                                                                                                                  |
| #800 1·2·3                                                           | `login-800`                                                                                                                                                                                     |
| 늦은 결과는 다른 답의 글쓰기를 바꾸지 않는다                         | `late-results` `late_…_of_…_leaves_the_edit_of_another_answer_…`, `after_a_late_success_of_…`, `late_season_past_…`                                                                             |
| 마당에 머문 채 늦은 결과 둘                                          | `late-results` `yard_failed_…_told_one_after_another_while_staying`                                                                                                                             |
| 확인이 끊긴 마당에서 남기고 돌아옴                                   | `late-results` `answer_left_after_a_failed_session_check_…`                                                                                                                                     |
| 토스트 뒤에 여는 화면은 바뀐 본문                                    | `late-results` `diary_opened_after_…`, `yard_opened_after_…`                                                                                                                                    |
| 돌아온 마당에 앞 요청의 `401`(13·15)                                 | `late-gaps` `late_unauthorized_…`                                                                                                                                                               |
| 다이어리를 다시 받는 동안의 성공                                     | `late-gaps` `diary_opened_after_a_success_told_on_…`, `diary_list_asked_before_…`                                                                                                               |
| 답을 지운 뒤 다시 받는 요약이 `401`                                  | `late-gaps` `summary_received_again_after_a_late_delete_…`                                                                                                                                      |
| 열린 글쓰기에서 질문이 보관·지워짐                                   | `late-gaps` `question_archived_of_…`, `question_deleted_of_…`, `invalid_question_of_…`                                                                                                          |
| 다이어리에 돌아와 같은 답을 연 뒤 실패                               | `late-gaps` `diary_late_…_after_leaving_and_opening_the_same_answer_…`                                                                                                                          |
| 같은 질문의 답이 지워지고 새로 생김                                  | `late-gaps` `late_…_of_an_answer_deleted_elsewhere_…`                                                                                                                                           |
| 글쓰기를 연 채 시즌이 끝난 것을 앎(12-30)                            | `season-ended-while-writing` 모두. 바뀐 글이 있는 고치기, 없는 고치기, 새 답, 다이어리, 카드                                                                                                    |
| 시즌이 끝난 뒤 글쓰기가 다시 열림(새로고침·뒤로)                     | `reload-after-close` 모두. 새 답 × 새로고침·뒤로·앞으로, 고치기 × 새로고침·뒤로, 함께하지 않은 사람 × 지난 시즌, 카카오에서 돌아옴 × 닫힌 시즌(지난 시즌은 `../past-season-yard-293/card-only`) |
| 기기의 글은 같은 답일 때만 지움(같은 글이어도)                       | `late-gaps` `late_…_keeps_the_same_words_on_the_device_for_the_new_answer_…`                                                                                                                    |
| 다이어리의 같은 화면에서 다시 연 글쓰기 × 늦은 `404`·`season_closed` | `late-gaps` `diary_late_…_opened_again_on_the_same_screen_…`                                                                                                                                    |
| 세션 확인의 `401`과 읽기 시트(계약 13)                               | `late-gaps` `check_unauthorized_…`                                                                                                                                                              |
| 다시 부르기가 실패해도 글쓰기 뒤에 닿지 않음                         | `late-gaps` `diary_received_again_with_…`                                                                                                                                                       |
| 읽기 전용 글쓰기의 닫기에서 Backspace(WebKit)                        | `reload-after-close` `backspace_on_the_close_button_…`                                                                                                                                          |
| 쓰던 글이 있는 글쓰기에서 기록을 움직임(12-30 QA 6차)                | `history-moves` 모두. 칸마다는 아래 "기록 움직임 × 쓰던 글"                                                                                                                                     |
| 뒤로 닫고 같은 마당에 머문 채 그 요청의 `401`(계약 13·②)             | `own-401` 모두. 아래 "자기 요청의 401"                                                                                                                                                          |
| 떠났다 돌아온 화면의 보내는 중                                       | `return-while-sending` `…_still_sending_after_…`                                                                                                                                                |
| 마당과 다이어리가 함께 안다                                          | `return-while-sending` `edit_sent_in_the_diary_…`, `edit_sent_in_the_yard_…`                                                                                                                    |
| 늦은 성공은 뒤에 쓴 글을 지우지 않는다                               | `return-while-sending` `text_written_after_a_…`, `text_loaded_again_…`, `text_written_in_another_tab_…`                                                                                         |
| 앞 계정의 보내는 중이 다음 계정을 안 막음                            | `return-while-sending` `the_next_account_can_write_…`                                                                                                                                           |
| 옮겨 갈 화면의 글은 한 번                                            | `handed-toasts` 모두. 로그아웃은 `../history-entries/logout-back`                                                                                                                               |
| 옮기면 이어 보임, 다 보였으면 끝(화면 여덟)                          | `after-leaving` `a_late_result_shown_halfway_on_…`, `a_late_result_shown_to_its_end_on_…`                                                                                                       |
| 그 화면의 다른 토스트가 끝난 뒤에 보임                               | `after-leaving` `toast_of_more_and_a_late_result_…`, `a_late_result_waits_…`                                                                                                                    |

### 기록 움직임 × 쓰던 글

마당의 글쓰기만 본다. 이름만 적은 것은 `history-moves`의 시험이다. "잃을 글 없음"은 친 글이 없는 칸이다.

| 글쓰기                     | 한 칸 뒤로                                             | 두 칸·세 칸·잇달아 두 번                                                                                                                                   | 앞으로                                                               | 새로고침                                                                                                                |
| -------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 고치기, 바꿈               | `../my-answer/edit-mode` `back_with_changes_…`         | 공개 전 `../feedback-737/writer-history-regressions` `going_back_two_entries_…`, `one jump back to the yard`. 공개 후 `changed_edit_of_a_question_stays_…` | `changed_edit_of_a_question_keeps_its_text_when_going_forward_…`     | `../my-answer/edit-mode` `reload_while_editing_…`. 치자마자 `changed_edit_of_a_question_reloaded_…`                     |
| 고치기, 안 바꿈            | `../my-answer/edit-mode` `back_without_changes_…`      | 잃을 글 없음                                                                                                                                               | 버린 글이 돌아오지 않음 `unchanged_answer_opened_again_by_forward_…` | `../my-answer/tap-to-edit` `reload_in_unchanged_edit_…`                                                                 |
| 새 답, 바꿈                | `new_answer_…_left_by_one_back_…`                      | `new_answer_…_left_by_go_minus_…`, `…_left_by_back_twice_…`                                                                                                | `new_answer_…_shows_its_text_after_back_and_forward_…`               | `../my-answer/new-answer` `new_answer_draft_survives_a_reload_…`. 치자마자 `new_answer_…_reloaded_right_after_typing_…` |
| 새 답, 안 바꿈             | 잃을 글 없음                                           | 잃을 글 없음                                                                                                                                               | 잃을 글 없음                                                         | 잃을 글 없음                                                                                                            |
| 공개일 질문의 고치기, 바꿈 | `changed_edit_of_a_reveal_question_…`(머문 뒤 앞으로)  | `changed_edit_of_a_reveal_question_stays_…`                                                                                                                | `changed_edit_of_a_reveal_question_keeps_…`                          | `changed_edit_of_a_reveal_question_reloaded_…`                                                                          |
| 공개일 질문의 새 답, 바꿈  | `new_answer_to_the_reveal_question_left_by_one_back_…` | 같은 이름의 `go_minus_…`, `back_twice`                                                                                                                     | `new_answer_to_the_reveal_question_shows_…`                          | `new_answer_to_the_reveal_question_reloaded_…`                                                                          |
| 공개일 질문, 안 바꿈       | 잃을 글 없음                                           | 잃을 글 없음                                                                                                                                               | 잃을 글 없음                                                         | 잃을 글 없음                                                                                                            |

새로고침으로 되살아난 고치던 글: 같은 탭에서 마당 밖에 다녀와 다시 열면 서버 본문이 보이고 고치던 글은 기기에 남는다 `edit_revived_by_a_reload_stays_on_the_device_…`, 주소로 다시 들어오면 지운다 `edit_revived_by_a_reload_is_erased_…`(새 탭은 `../my-answer/edit-mode` `closing_the_tab_while_editing_…`).

시즌이 끝난 뒤의 새로고침·뒤로·앞으로는 `reload-after-close`가 본다. 마당 밖(시즌 탭)까지 한 번에 뒤로 가는 것을 막는지는 명세가 말하지 않는다. `changed_edit_keeps_its_text_after_one_jump_out_of_the_yard_…`는 글이 남는 것만 본다.

### 자기 요청의 401

`own-401`이 본다. PM 판단(12-30): "남기기가 도는 중"은 아직 응답을 받지 못한 답 요청만 뜻한다.

- 고치기는 보내는 중 뒤로로 닫히지 않는다. 그래서 글쓰기가 있는 때(글쓰기와 시트가 남고 로그인 시트가 열림)로 본다.
- 답 요청 둘: 알림은 로그인을 끈 요청의 실패 문장 하나다. 그 뒤에 온 결과는 `401`, 성공, 끊김 모두 알리지 않는다(PM 12-30. 03 "보내는 중의 뒤로"의 "보낼 때와 응답이 온 때의 로그인이 다르면 토스트도 이동도 없다", `login-change-754.md` "응답 규칙").
- 답 요청이 아닌 요청(세션 확인, 한마디 목록, 한마디 숨기기, 한마디 쓰기)의 `401`: 답 요청이 도는 동안 시트가 남고 화면을 옮기지 않는다. 끝나면 시트가 닫힌다. 알림은 없다 `unauthorized_of_a_{session_check,comment_get,comment_hide,comment_post}_…`
- 두 결과가 함께 옴(QA 9차): 응답 둘을 페이지 안에서 붙잡아 한 작업 안에서 정한 차례로 넘긴다. 마당에 남고 뒤로 한 번에만 떠난다 `…_arriving_together_…`. 다른 결과가 `401`보다 먼저 오면 알림은 보지 않는다. 로그인이 같은 때의 결과라 따로 알릴 수 있다. 끊김은 `401` 바로 뒤에 넘겨도 알림을 보지 않는다. 화면이 `401`의 본문을 읽는 동안 본문이 없는 끊김이 먼저 다뤄져 어느 쪽이 먼저인지 시험이 정할 수 없다. 끊김의 알림이 하나인 것은 `…_until_the_other_answer_ends_with_cut`이 본다.
- 넘겨보기의 기록을 되돌리는 도중에 둘째의 결과가 옴(QA 9차) `other_answer_ending_midway_…`. 되돌리기를 부른 바로 뒤와, 옮겨진 것을 화면이 듣기 바로 앞에 넘긴다. 9차 결함을 잡는 것은 부른 바로 뒤(`back_called`)와 넘겨보기의 `…_arriving_together_…`다. `back_landed`는 9차 결함을 잡는 시험이 아니다. 고치기 전 앱(e1ab666e)에서도 통과한다. 그 순간의 규칙을 지키는지만 본다.
- 한마디의 `401`로 넘겨보기가 사라지고 남은 읽기 시트는 × 한 번, 뒤로 한 번에 닫힌다 `one_{close_button,back}_closes_the_read_sheet_left_after_a_comment_…`
- 나머지 답을 기다리는 동안 글쓰기를 열면 글이 남는다 `writer_opened_while_waiting_…`. 같은 계정이나 다른 계정으로 로그인하면 늦은 닫기가 새 로그인의 시트를 닫지 않는다 `login_of_…_while_waiting_…`
- 둘째의 글쓰기가 열린 채 둘째가 성공하는 때는 보지 않는다. 글쓰기를 닫는지 명세가 말하지 않는다.
- 공개 전 다른 답의 고치기는 `late-results` `late_unauthorized_of_…`도 본다.

### 늦은 결과 × 고치던 다른 답

`late-results`의 표에서 뺀 칸과 까닭:

- 남기기 `404`: 시즌이 지워진 것이다. 다른 답도 함께 없어진다.
- 남기기, 고치기, 다시 남기기의 `last_visible_answer`: 보이는 답을 줄이지 않는다.
- `already_answered`: 남기기(`POST`)만 받는다.
- 나만 보기, 지우기의 `season_closed`·`question_archived`: 닫힌 시즌과 보관한 질문에서도 된다. 지운 질문의 지우기도 된다.
- 고치기는 뒤로로 나갈 수 없다(마당에서 연 고치기). 시즌 탭에 다녀와 다른 답을 연다.
- `409 account_changed`: `../unnoticed-account-switch`가 본다.

시험이 없는 줄: 고치기(바뀐 글 있음)의 기다림(내 답을 연 사람은 이미 로그인한 것이 확인되어 "저장"이 바로 나간다. 다른 탭의 같은 계정 로그인으로 도는 다시 확인도 기다리지 않는다. 화면에서 만들 길을 찾지 못했다), 끌어내림(글쓰기에 끌어내림이 없다. "있으면"), 한글 조합 중 Esc(자동화가 조합을 만들지 못한다), 다른 탭 계정 삭제(로그아웃과 같은 알림이다).

## acceptance-change: 옛 시험에서 바꾼 것

| 파일                                                                                                                       | 바꾼 것                                                         | 이유                                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `my-answer/helpers.ts`, `my-answer/save-states`                                                                            | "저장 중" → "저장 중…", 글과 `aria-busy`를 둘 다 본다           | W-454b, `system.md` 5-3                                                             |
| `my-answer/save-states`, `madang-delete/failures`, `flow-01/login-hang`, `flow-02/write`, `flow-03/write`                  | 끊김의 문장을 W-454f로. `5xx`는 그대로                          | "시간 제한 (20초)"                                                                  |
| `check-pending-actions/leave-while-checking` 둘                                                                            | 기다리는 동안 단추 글이 "남기는 중…"                            | "상태마다 보이는 것"                                                                |
| `past-season-yard-293/became-past-while-open`, `card-only`                                                                 | 응답 전에 글쓰기를 나가는 길을 ×에서 브라우저 뒤로로            | 보내는 중의 ×는 닫지 않는다                                                         |
| `diary/helpers.ts` `LEAVE_AGAIN_FAILED`                                                                                    | 다시 남기기 `5xx` 문장을 "저장하지 못했어요. 다시 해 주세요."로 | C-454e: 마당 띠, 다이어리 토스트가 한 문장이 됐다. `diary/README.md` 문구 표도 고침 |
| `diary/refusals` `delete_network_drop_…`, `past-season-yard-293/turned-past` `an_answer_saved_before_the_reply_was_lost_…` | 끊김의 문장을 W-454f로                                          | "시간 제한 (20초)"                                                                  |

시험하지 않은 것: 마당에서 다시 연 같은 답에 바뀐 글이 있는 채 앞 요청의 늦은 `404`가 옴(마당의 내 답은 읽기로 다시 열리고 보내는 중에는 글을 받지 않아 사람이 만들 길이 없다. 다이어리에서 본다). "이미 열린 창의 확인 단추"가 막힘(같은 답의 요청이 나가 있는 동안 다른 창이 먼저 열려 있는 길을 화면에서 만들지 못했다). "/"에서 새 문서가 열릴 때 기다리던 글 둘(새 문서는 로그인 전 "/"에서만 열리고, 그 탭에는 나가 있는 답 요청이 없다).
