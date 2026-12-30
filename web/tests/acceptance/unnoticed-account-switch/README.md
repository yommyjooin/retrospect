> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #755), 2026-12-26. 상태: 유효. 웹이 `X-Account`를 싣기 전에는 거의 모두 실패한다.

# 인수 테스트: 계정이 바뀐 것을 모르는 탭의 저장 (#755)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

- 계약: `docs/architecture/contracts/auth.md` "요청한 계정 확인 (X-Account)"
- 화면: `docs/design/flows/login-change-754.md` "저장이 `409 account_changed`로 거절됨 (#755)", 문장 34–50
- 문구: `docs/content/account-changed-copy-755.md` W-755a

실행(`web/`): `PW_PORT=4455 npx playwright test tests/acceptance/unnoticed-account-switch --project=chromium-390 --workers=4 --fully-parallel`

## 장치

- `../x-account.ts`: 거절 규칙 하나. 로그인이 필요한 쓰기를 받는 공용 가짜 API가 모두 이것을 부른다. 머리가 없으면 전과 같다. 규칙의 시험은 `../x-account.test.ts`다.
- `helpers.ts`의 `test`: 모든 시험의 끝에 `X-Account` 없이 나간 쓰기가 0인지 본다. W-755a와 성공 문장이 뜬 횟수도 적는다.
- `screens.ts`의 `ROWS`: 쓰기마다 누르기 직전까지 가는 길. 새 쓰기가 계약(`openapi.json`)에 생기면 `every_write_of_the_contract_that_needs_login_has_a_row`가 실패한다. 그때 줄을 더한다.
- `every-write`의 `NOT_CALLED_YET`: 계약에는 있지만 웹이 아직 부르지 않는 쓰기(알림 #872의 다섯). 웹 코드에 그 경로가 생기거나, 계약에서 이름이 없어지거나, `ROWS`에 줄이 생기면 `a_write_without_a_row_is_in_the_contract_and_is_not_called_by_the_web_yet`가 실패한다. 웹이 부르기 시작하면 `ROWS`에 줄을 더하고 목록에서 뺀다. 경로를 조각내어 이어 붙인 코드는 찾지 못한다.

## 이 탭이 모르는 순서 (`helpers.ts` `Order`)

| 이름                  | 순서                                                                                                                                   | 실제로 생기나                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `notice_lost`         | 쿠키만 바뀌고 알림이 끝내 오지 않는다                                                                                                  | 흉내다. Chromium에서는 만들지 못했다. iOS는 확인하지 않았다 |
| `notice_not_sent_yet` | A의 세션이 서버에서 끝났다 → 다른 탭이 B로 로그인했다 → 그 탭이 `GET /me/profile`을 기다린다(알림은 그 뒤에 보낸다) → 이 탭에서 누른다 | 생긴다. 앱의 진짜 순서다                                    |
| `recheck_running`     | 위와 같고, 알림이 와서 이 탭의 `GET /auth/me`가 답을 기다린다 → 이 탭에서 누른다                                                       | 생긴다. 앱의 진짜 순서다                                    |

다른 탭에서 A가 로그아웃한 뒤 B가 로그인하면 `logout` 알림이 먼저 와서 글을 지운다.

## 문장 ↔ 테스트

| 문장                                                                                                        | 테스트                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 싣는 계정: 화면이나 시트를 연 계정, 쓰기 모두                                                               | `every-write` `write_carries_the_account_that_opened_the_screen__{줄}`, `every_write_of_the_contract_that_needs_login_has_a_row`, 모든 시험의 끝 검사                                                              |
| 다른 계정이 된 것을 안 뒤 다시 눌러도 연 계정이 아닌 쓰기가 나가지 않음                                     | `every-write` `no_write_leaves_as_another_account_after_the_tab_learned_of_it__{줄}`                                                                                                                               |
| 로그아웃이 확인된 뒤에는 보내지 않음                                                                        | `every-write` `no_write_leaves_after_the_logout_was_confirmed__{줄}`, `opened-by` `press_after_a_logout_elsewhere_sends_nothing_while_the_first_address_loads__{화면}`                                             |
| 계정을 모르는 때 누름: 세션 확인 한 번, 실패하면 보통 실패 글과 글 남음                                     | `opened-by` `press_while_the_account_is_unknown_keeps_the_text_and_is_sent_after_the_check_succeeds`, `press_after_a_failed_check_never_makes_the_season_of_another_account`                                       |
| 닉네임 시트는 계정이 바뀌면 닫히고 칸의 값이 사라짐. 더보기는 머문다                                        | `opened-by` `naming_sheet_closes_when_another_account_logs_in_elsewhere__…`, `refused_naming_closes_the_sheet_and_never_names_the_current_account__{more,first_address}`                                           |
| 시즌 관리를 여는 중 계정이 바뀜                                                                             | `opened-by` `season_management_that_is_still_loading_never_shows_the_season_to_another_account`                                                                                                                    |
| 연출 본 기록은 어긋나면 알림 없이 버림                                                                      | `opened-by` `reveal_record_of_the_previous_account_is_dropped_without_a_word`                                                                                                                                      |
| 연출 본 기록이 `401`을 받은 뒤: 같은 계정이면 남기기가 한 번 나가고, 다른 계정이면 앞 글은 나가지 않음      | `opened-by` `answer_is_left_once_by_the_same_account_…_after_the_reveal_record_met_401__written_{before_the_401,after_the_login}`, `answer_of_the_previous_account_is_not_sent_…_after_the_reveal_record_met_401`  |
| 기기에 남은 앞 계정의 글은 보이지 않음, 주인이 없는 글은 이어짐                                             | `opened-by` `text_of_the_previous_account_left_on_the_device_is_not_shown_to_the_current_account__{new_answer,edit}`, `text_without_an_owner_goes_on_after_the_login_and_is_left_by_the_current_account`           |
| 45 이 탭이 A로 아는데 쿠키와 기기의 글은 B의 것. 내 답은 다시 열면 서버의 글                                | `opened-by` `text_of_the_real_account_stays_on_the_device_when_a_stale_tab_opens_the_writer__{new_answer,edit}`                                                                                                    |
| 46 확인이 A. 내 답은 읽기가 서버의 글로 열림                                                                | `opened-by` `text_of_another_account_is_dropped_only_after_the_check_confirms_this_account__{new_answer,edit}`                                                                                                     |
| 47 확인이 `401`                                                                                             | `opened-by` `text_of_another_account_stays_on_the_device_when_the_check_says_logged_out__{new_answer,edit}`                                                                                                        |
| 48 확인이 `503`, 다시 시도                                                                                  | `opened-by` `text_of_another_account_stays_on_the_device_when_the_check_fails_and_retry_decides__{new_answer,edit}`                                                                                                |
| 49 계정을 모르는 때 연 글이 A로 확인됨(#854)                                                                | `opened-by` `own_text_opened_before_the_account_is_known_stays_when_it_is_confirmed__{by_a_login_elsewhere,by_the_press}`                                                                                          |
| 50 49에서 B로 확인됨                                                                                        | `opened-by` `text_opened_before_the_account_is_known_closes_when_another_account_is_confirmed__{by_a_login_elsewhere,by_the_press}`                                                                                |
| 34·35 새 답 거절, 순서 셋                                                                                   | `leave` `s34_s35_refused_new_answer_shows_the_yard_of_the_current_account__{순서}`                                                                                                                                 |
| 35 세션 확인이 거절보다 먼저 끝나도 토스트 한 번                                                            | `leave` `s35_toast_is_shown_once_when_the_session_check_ends_before_the_refusal`                                                                                                                                   |
| 36 저절로 다시 보내지 않음, 새 글은 B의 답                                                                  | `leave` `s36_…`                                                                                                                                                                                                    |
| 37 확인 실패(`5xx`, 끊김, 20초)                                                                             | `leave` `s37_…` 다섯                                                                                                                                                                                               |
| 20초를 넘긴 확인이 늦게 다른 계정으로 옴("일어난 일" 14, PM 12-26)                                          | `leave` `s37_late_answer_after_20_seconds_with_another_account_closes_the_writing_and_removes_the_text`                                                                                                            |
| 확인하는 동안 닫기 ×·Esc·뒤로는 평소대로                                                                    | `leave` `writer_can_be_closed_while_the_session_is_checked_and_the_toast_still_comes_once__{close_button,escape,browser_back}`                                                                                     |
| 38 확인 결과가 같은 계정                                                                                    | `leave` `s38_…`                                                                                                                                                                                                    |
| 39 확인 결과가 `401`                                                                                        | `leave` `s39_…`                                                                                                                                                                                                    |
| 40 혼자 시즌                                                                                                | `leave` `s40_…`                                                                                                                                                                                                    |
| 41 로그인하지 않고 쓴 글                                                                                    | `leave` `s41_…`, `answer_written_before_any_login_is_left_by_the_account_that_logged_in_elsewhere`                                                                                                                 |
| 401 뒤 같은 계정으로 이어 보냄                                                                              | `leave` `answer_continues_as_the_same_account_after_a_401`                                                                                                                                                         |
| 42 공개 후 연출을 열지 않음                                                                                 | `leave` `s42_…`                                                                                                                                                                                                    |
| 43·44와 "화면마다 가는 곳" 표                                                                               | `refused-screens` `refused_write_goes_to_the_{yard,seasons}__{줄}`(아래 표)                                                                                                                                        |
| 마당 밖 화면의 같은 계정·확인 실패·`401`                                                                    | `other-results` `refused_write_stays_on_the_screen_with_an_error__…`, `refused_write_goes_to_the_web_first_address_when_the_session_ended__…`                                                                      |
| 여러 요청이 거절돼도 이동과 토스트 한 번                                                                    | `other-results` `two_refused_writes_make_one_move_and_one_toast`                                                                                                                                                   |
| 거절 전에 다른 화면으로 감                                                                                  | `other-results` `refusal_that_comes_after_moving_to_another_screen_follows_that_screen`                                                                                                                            |
| Q1-755a A 저장 없이 다른 계정이 된 것을 앎                                                                  | `other-results` `screen_goes_to_the_season_tab_without_a_toast_when_it_learns_of_another_account__{화면}`                                                                                                          |
| Q1-755b A 카카오 삭제                                                                                       | `delete-by-kakao` 모두(계정 id가 없는 옛 탭은 `kakao_delete_without_a_kept_account_id_sends_nothing_and_opens_the_preview`)                                                                                        |
| 토스트가 사라진 뒤 늦게 온 둘째 거절에도 토스트는 한 번                                                     | `other-results` `refusal_that_arrives_after_the_toast_is_gone_shows_no_second_toast`                                                                                                                               |
| 프로필을 받지 못하거나 늦어도 "다른 계정"이다                                                               | `other-ways` `text_of_the_previous_account_never_becomes_an_answer_of_the_current_account_when_the_profile_{fails,late}__{길}`                                                                                     |
| 처음 짓기를 보내는 중 로그인이 바뀌어도 앱 안에 있다                                                        | `other-ways` `login_change_while_the_first_profile_is_sent_does_not_leave_the_app__{화면}`(웹 첫 주소는 `../auth-late-check/profile-response.e2e.ts`)                                                              |
| 계정 삭제가 거절된 뒤 `401`: 끝 토스트 없음                                                                 | `other-ways` `refused_account_deletion_…`, `delete-by-kakao` `refused_kakao_delete_…`                                                                                                                              |
| 머무는 화면은 지금 계정의 자료                                                                              | `other-ways` `screen_that_stays_shows_the_current_account_and_nothing_of_the_previous_one__{seasons,diary,more}`                                                                                                   |
| 앞 계정으로 돌아온 뒤 또 거절되면 토스트를 다시 띄움                                                        | `other-ways` `second_refusal_after_the_first_account_came_back_shows_the_toast_once_more`                                                                                                                          |
| 나가는 화면은 안 순간 닫히고 지금 계정으로 제 자료를 다시 부르지 않음                                       | `leaving-screens` `screen_that_leaves_is_closed_at_once_and_asks_nothing_for_the_current_account__{화면}`, `refused_screen_is_closed_at_once_while_the_season_tab_loads__{줄}`                                     |
| 나가는 사이에 누른 만들기·저장이 지금 계정의 것이 되지 않음, 새 계정이 연 만들기에 앞 계정이 적던 글이 없음 | `leaving-screens` `season_being_made_by_the_previous_account_is_never_created_for_the_current_account`, `season_name_typed_…`, `season_making_opened_by_the_current_account_has_nothing_typed_by_the_previous_one` |
| 목록 화면에서 다른 탭 로그아웃(1-C): 목록을 더 부르지 않고, 새 계정의 목록이 보인다                         | `other-ways` `logout_elsewhere_sends_no_more_list_requests__{seasons,diary}`, `login_elsewhere_right_after_the_logout_shows_the_list_of_the_{new,same}_account__{seasons,diary}`                                   |
| 같은 계정이 다시 확인되면 만들던 시즌과 관리 화면이 그대로다                                                | `leaving-screens` `season_{being_made,management}_stays_when_the_same_account_is_confirmed_again__{at_once,after_an_interrupted_check}`                                                                            |

"화면마다 가는 곳" 표의 줄과 `ROWS`의 이름:

| 표의 줄                                   | 이름                                                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 새 답 남기기                              | `yard_new_answer`(혼자 시즌은 `s40`)                                                                            |
| 고치기·나만 보기·다시 남기기·지우기, 마당 | `yard_{edit,only_me,leave_again,delete}`                                                                        |
| 같은 동작, 다이어리                       | `diary_{edit,only_me,leave_again,delete}`                                                                       |
| 한마디, 넘겨보기                          | `yard_comment`, `yard_comment_{delete,hide}`                                                                    |
| 한마디, 남의 아지트·다이어리              | `{azit,diary}_comment`, `{azit,diary}_comment_delete`, `diary_comment_hide`(남의 아지트에는 숨기기가 없다)      |
| 질문 보태기·고치기·지우기                 | `yard_question_{add,edit,delete}`                                                                               |
| 연출 본 기록                              | `yard_reveal_seen`                                                                                              |
| 처음 짓기, 마당·그 밖                     | `yard_first_profile`, `create_first_profile`                                                                    |
| 닉네임·얼굴 바꾸기, 후보·제안             | `profile_{nickname,nickname_suggestions,face,face_candidates}`                                                  |
| 시즌 만들기                               | `create_season`                                                                                                 |
| 시즌 관리의 모든 저장                     | `manage_{title,reveal,who,deadline,past_season,question_add,question_edit,question_delete,close,reopen,delete}` |
| 아지트 말풍선                             | `azit_bubbles`                                                                                                  |
| 계정 삭제                                 | `delete_send_code`, `delete_confirm`, 카카오는 `delete-by-kakao`                                                |

## 시험 없음

- 거절된 뒤 페이지를 떠남: 화면이 없다. 다음에 열 때 앞 계정의 글을 지우는 규칙은 `../login-change`가 본다.
- 시즌 요약 실패 토스트와 W-755a가 겹치는 순간.
- 마당 밖 화면이 알림이 아니라 세션 확인만으로 다른 계정을 아는 때(Q1-755a). 확인이 도는 때가 명세에 화면별로 없다.
- 확인하는 동안 글쓰기를 닫았고 결과가 같은 계정·확인 실패·`401`인 때의 토스트: 규칙이 #454 가지의 `03-answer.md`에만 있다.
- 쓰는 중인 글의 주인을 다시 적는 틀린 구현: 화면이 먼저 닫혀 보이지 않는다. 단위 시험 `../ui/draft.test.ts`가 본다.
- 49·50에서 앱을 연 뒤 첫 확인이 멈춘 사이: 마당이 그려지지 않아("마당을 불러오고 있어요") 글쓰기를 열 수 없다. 첫 확인이 실패한 마당에서 본다.
- 49의 "확인 전에 A의 글이 보인다": 지금 동작의 기록이라 단언하지 않는다. #854에서 다시 본다.
- 머리가 둘인 요청: 서버 시험(`server/tests/acceptance`)이 본다.

## 브라우저 측정 (2026-12-26, Chromium 159, 빈 페이지, 한 번)

Playwright는 모든 탭을 보이는 탭으로 흉내 내서 `Page.setWebLifecycleState`를 불러도 `freeze` 이벤트가 오지 않는다. 그래서 Playwright 없이 CDP를 바로 불러 쟀다.

- 멈춘 탭: `freeze`가 왔고 타이머는 0번 돌았다. 멈춘 동안 보낸 `BroadcastChannel` 메시지 두 개가 순서대로 왔다. `resume`보다 먼저 왔다.
- 뒤로 가기 캐시: 떠나 있는 동안 메시지가 오면 문서가 버려지고 뒤로 갈 때 새로 열린다. 메시지가 없으면 옛 문서가 그대로 살아난다(`pageshow` `persisted: true`).
- WebKit: Playwright의 WebKit 27.2는 뒤로 갈 때 문서를 새로 열었다. 멈춤을 만드는 명령은 없다. iOS Safari의 멈춘 탭과 뒤로 가기 캐시는 재지 못했다.
