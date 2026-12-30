> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #737), 2026-12-24. 구현이 이 폴더를 고치지 않는다.

# #737 참여자 질문 보태기·보태기 마감·계정 삭제 접힌 목록 인수 테스트

명세: `docs/design/flows/10-season-manage.md` "질문 보태기 마감 정하기"·"참여자 보기", `05-questions.md` 참여자 줄, `02-yard-before.md` "목록 맨 아래", `12-more.md` "지워지지 않는 것". 문구: `docs/content/737-participant-and-delete-copy.md`. 계약: `seasons.md`·`answers.md` "질문 보태기 (#737)".
가짜 API: 참여자는 `../flow-02/fake-api.ts`, 시즌 주인과 계정 삭제는 `../flow-04/fake-api.ts`. `fake-contract.test.ts`가 두 가짜를 계약과 견준다.

화면 말은 "질문 추가하기"다(대표 12-24). flows에 남은 "질문 보태기"류와 다르면 문구 문서가 이긴다. "질문 보태기"는 문서와 계약의 일 이름이다. 참여자 보기에서 칸을 연 뒤의 단추는 "추가하기"다(문구 11번, PM 12-24). 시즌 주인 화면의 "더하기"는 그대로다.

## 구현이 맞춰야 할 공개 이름

| 자리 | 이름 |
|---|---|
| 질문 시트 맨 아래 | `button` "질문 추가하기" |
| 참여자 화면 | `heading` "질문 목록", `button` "질문 시트로 돌아가기" |
| 닫힌 내 줄 | `button` "{질문 글}, 열기"(10 "밀기의 대안") |
| 구역 끝 더하기 줄 | `button`, 이름에 "질문 추가하기", 차례는 지난날·오늘·다가올 날 |
| 칸 | `textbox` 하나, `button` "추가하기"·"취소" / 열린 줄 "저장"·"접기"·"지우기", 구역은 `radio` "지난날"·"오늘"·"다가올 날" |
| 지우기 확인 | `dialog` "이 질문을 지울까요?", `button` "지우기"·"그대로 두기" |
| 마지막 질문 안내 | `dialog` "마지막 질문은 지울 수 없어요", `button` "닫기" |
| 오류 한 줄 / 더한 뒤 알림 | `role="alert"` / `role="status"` |
| 시즌 주인 줄과 시트 | `button` 이름이 "질문 추가하기"로 시작하고 값이 든다, `dialog` "질문 추가하기", `radio` "공개될 때까지"·"날짜 정하기", `button` "저장" |
| 계정 삭제 | `heading` 안 `button` "지워지지 않는 것", `aria-controls` 영역 안 `listitem` |

## 문장 ↔ 시험

### 참여자 보기 (10 시험 1–13)

| 문장 | 파일 | 시험 |
|---|---|---|
| 1 | participant-list | `participant_opens_the_question_list_…`, `only_visible_before_reveal_questions_are_listed_…` |
| 2 | participant-change | `adding_in_today_sends_text_and_zone_once_…`, `the_add_row_of_{past,future}_sends_that_zone`, 연달아 두 번씩 `adding_saving_and_deleting_twice_in_a_row_…` |
| 3 | participant-list | `only_my_unanswered_question_is_a_button`, `tap_swipe_and_long_press_do_nothing_on_the_{owner,other_participant}_question` |
| 4 | participant-change | `saving_a_new_text_sends_only_text_once_…`, `changing_only_the_zone_sends_only_zone_…`, `fold_without_a_change_…` |
| 5 | participant-change | `swiping_past_half_asks_first_…`, `delete_in_the_open_row_asks_first_…`, 컴퓨터 `dragging_my_row_with_a_mouse_…` |
| 6 | participant-list | `my_answered_question_shows_the_locked_line_once_…`, `tap_swipe_and_long_press_do_nothing_on_the_my_locked_question` |
| 7 | participant-list, -change | `{head_back,browser_back}_returns_to_the_question_sheet_…`, `adding_in_today_…` 끝부분 |
| 8 | participant-change | `{contribute_closed,season_closed}_shows_one_line_keeps_the_text_…` |
| 9 | participant-list | `thirty_questions_have_no_add_row_…`, `adding_the_thirtieth_question_…` |
| 10 | participant-list | `season_owner_sees_no_contribute_button` |
| 11 | participant-list | `deadline_equal_to_reveal_says_until_reveal_without_a_date` |
| 12 | participant-list | `deadline_five_days_before_reveal_…`, `deadline_with_minutes_…`, `deadline_is_shown_in_seoul_time_…` |
| 13 | participant-change | `a_changed_deadline_updates_the_top_line_…` |
| 보태기 버튼이 없는 사람(5 분기표) | participant-list | `{a_person_without_an_answer,a_participant_after_the_deadline,a_participant_of_a_closed_season}_sees_no_…` |
| 거절 뒤 마감이 미뤄짐 | participant-change | `a_deadline_moved_later_meanwhile_…` |
| 같은 글·욕설·30개·끊김·5xx | participant-change | `{duplicate_question,question_text_blocked,server_503,connection_lost}_…`, `too_many_questions_meanwhile_…`, `a_failed_save_…` |
| 연 채 답이 달림 / 주인이 지움 | participant-change | `an_answer_that_arrived_meanwhile_…`(고치기·지우기) / `a_question_the_owner_removed_meanwhile_…` |
| 마지막 질문 | participant-change | `last_question_refusal_…` |
| 이중 누름은 요청 한 번 | participant-change | `{add,save,delete}_twice_by_{tap,mouse}_sends_one_request` |
| 브라우저 뒤로 닫아도 쓴 글이 남는다(PM 12-24) | typed-text-kept | `browser_back_keeps_the_text_typed_in_the_{add_field,open_row}_…` |
| QA ① 다른 계정·로그아웃 뒤에는 앞 글이 없다 | typed-text-kept | `another_account_logging_in_after_401_…`, `typed_text_is_gone_when_the_{same,other}_account_logs_in_…` |
| 질문 보태기·고치기가 `401`이면 목록과 쓴 질문이 남고 "다시 로그인해 주세요."(PM 12-30 #755). 쓰던 글이 없으면 `web-client-auth.md` 2-2의 13 | typed-text-kept | `question_{add,edit}_meeting_401_…`, `question_delete_meeting_401_without_typed_text_…` |
| 쓰던 글이 있는 채 다른 탭의 로그아웃을 알아도 같다. 다시 누르면 요청이 없고 글과 문장이 남는다(PM 12-30). 쓰던 글이 없으면 닫힌다 | typed-text-kept | `logout_in_another_tab_{with,without}_a_typed_question_…__{add,edit}` |
| 질문 칸의 글이 남은 채 다른 탭에서 로그인함(PM 12-30 F). 같은 계정이면 글을 두고 문장만 지우며 다시 누르면 한 번 간다. 다른 계정이면 글을 지우고 목록을 닫는다 | typed-text-kept | `same_account_logging_in_elsewhere_…`, `another_account_logging_in_elsewhere_…` `__{add,edit}` |
| QA ② 다른 시즌에는 없다 | typed-text-kept | `typed_text_of_one_season_…` |
| QA ③ 다른 줄을 지워도 글이 남는다 | typed-text-kept | `deleting_another_row_keeps_…` |
| QA ④ 늦은 응답, 보내는 중 다시 열기 | typed-text-kept | `a_late_response_does_not_erase_…`, `pressing_add_again_after_reopening_…`, `a_late_response_of_the_previous_account_…` |
| QA ⑤ 밀린 줄 밖을 누름 | participant-change | `pressing_outside_a_swiped_row_…` |
| QA ⑥ 공개 시각과 같은 때를 고른 뒤 공개일을 미룸 | deadline | `choosing_the_reveal_instant_then_postponing_reveal_…` |
| QA ⑦ 연 채 공개일이 미뤄짐 | participant-change | `a_reveal_postponed_meanwhile_…` |
| QA ⑧ 열린 줄 Tab 순서 | participant-change | `tab_in_the_open_row_…` |
| 390과 1280 | participant-list | `question_list_fits_and_works_at_width_{390,1280}` |
| 화면에 "보태기·보탠·보탤·보탰"이 없다 | -change, deadline, delete-kept-list | `participant_screens_never_use_…`, `create_step_4_and_its_sheet_never_use_…`, `manage_row_sheet_and_toast_never_use_…`, `delete_preview_never_uses_the_old_wording` |

### 질문 보태기 마감 정하기 (10 시험 1–9, `deadline.e2e.ts`)

| 문장 | 시험 |
|---|---|
| 1 | `untouched_row_says_until_reveal_and_create_sends_no_deadline` |
| 2 | `only_me_hides_the_row_…` |
| 3 | `a_day_before_reveal_is_sent_as_that_instant` |
| 4 | `moving_reveal_before_the_chosen_deadline_…` |
| 5 | `until_reveal_replaces_a_chosen_deadline_with_one_null_request` |
| 6 | `a_passed_deadline_can_be_moved_later_with_one_request` |
| 7 | `saving_without_a_change_from_{until_reveal,a_date}_…` |
| 8 | `{closed,revealed}_season_shows_only_the_value_…`, `only_me_season_has_no_row_…` |
| 9 | `row_and_sheet_use_seoul_time_…` |
| 표·경계 | `row_sits_between_…`, `choosing_{the_past,one_minute_after_reveal}_…`, `changing_reveal_earlier_…`, `a_deadline_that_passed_while_waiting_…`, `a_season_closed_on_another_device_…`, `a_failed_save_keeps_…`, `saving_twice_…`, `a_date_is_chosen_with_the_calendar_at_width_1280` |
| 보탠 질문의 글 고치기 `409 question_locked` | `owner_editing_the_text_of_a_contributed_question_…` |

### 계정 삭제 (12 시험 1–7, `delete-kept-list.e2e.ts`)

| 문장 | 시험 |
|---|---|
| 1, 새 줄 | `{phone,kakao}_preview_lists_my_unanswered_questions_and_starts_folded` |
| 2, 6 | `{tap,Enter,Space}_unfolds_and_folds_the_list_…` |
| 3 | 모든 시험의 `toggle`(제목 안 단추)과 `region`(`aria-controls`) |
| 4, 5, 항목 3 "이미 보낸 초대장"(늘, 문구 문서 (2), 시즌 다음·이미지 앞) | `{phone,kakao}_without_seasons_to_keep_…`, `{phone,kakao}_with_seasons_to_keep_the_invite_item_…` |
| 7 | `coming_back_after_giving_up_finds_the_list_folded` |
| 자리 | `the_list_sits_after_the_seasons_left_without_an_owner` |

### 누르는 곳 (`touch-targets.e2e.ts`)

| 문장 | 시험 |
|---|---|
| system.md "누르는 영역은 모든 단계에서 48×48px 이상이다" | `deadline_row_of_{season_manage,create_step_4}_…`, `rows_and_buttons_of_the_question_list_…`, `kept_list_button_of_account_delete_…` |

## 보지 않는 것

- 시즌 주인 화면의 새 질문 목록 모양(PM 12-24 범위 밖).
- 새 줄의 잠깐 강조, 고친 글을 버리는 확인 시트의 문구, 404 거절 문장(문구가 없다).
- 공개되어 거절된 경우(`season_revealed`)의 질문 시트 모양, 다른 계정으로 바뀐 뒤 늦게 온 요약.
- 손가락 밀기·길게 누름은 Chromium에서만 돈다(CDP). WebKit은 건너뛴다.
