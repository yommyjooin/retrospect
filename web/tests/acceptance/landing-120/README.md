> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #120), 2026-12-30. 상태: 구현 전. 기준 커밋 345e3621.

# 인수 테스트: 웹 첫 주소의 우체통 장면, 로그인 버튼, 로그인 표시 (#120)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/landing-120.md`(수용 기준 1–40과 표), `docs/architecture/web-client-auth.md` 2-2와 2-7. 장면의 시간은 `design/explorations/1230-landing2/landing2.md` 8절 장면표.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4189 npx playwright test tests/acceptance/landing-120 --project=chromium-390` | 이 폴더 e2e |

## 테스트 방식

- 가짜 API는 `../flow-01c/fake-api.ts`다. 차례는 응답을 붙잡았다 놓아 만든다. 고정 시간 기다림이 없다.
- 늦은 응답이 아무 일도 하지 않는 것은 그 응답이 페이지에 닿고 페이지의 일감이 여러 번 돈 뒤에 본다(`releaseAndDrain`, `drain`).
- 장면과 20초는 멈춘 시계를 흘려서 본다(`freezeClock`, `page.clock.runFor`).
- 카카오 주소(`https://kauth.kakao.com/…`)로 떠나는 이동은 `204`로 답한다. 브라우저는 앞 문서에 남는다. 이동 요청의 수로 떠났는지 본다.
- 로그인 표시는 `../login-mark.ts`의 `seedLoginMark`가 앱을 열기 전에 같은 출처의 빈 문서에서 적는다. 기록에 한 칸이 앞에 생긴다.
- 글자 200%는 화면의 모든 글자 크기와 줄 높이를 두 배로 두어 만든다(`doubleText`).

## 구현이 맞춰야 할 공개 이름

| 무엇 | 이름 | 근거 |
|---|---|---|
| 로그인 표시 | `localStorage`의 키 `hasLoggedIn`, 값은 글자 `true`(JSON 참) | 이름은 PM 12-30. 값의 글자는 이 시험이 정했다(모호한 점 1) |
| 그림 | 버튼 "장면 다시 보기"(정확히). 움직임 줄이기와 접힘에서는 없다 | "화면의 부분" |
| 그림 아래 문장 | 네 문장 가운데 하나만 보이는 글. 한 요소의 글이 문장 하나와 정확히 같다 | "화면의 부분" |
| 이어진 문장 | 글이 정확히 한 요소에 있다. 그림이 있으면 1px 상자 등으로 숨긴다 | "화면의 부분" |
| 장면의 시계 | `requestAnimationFrame`, `performance.now`, `setTimeout`, `Date`로 잰다(`page.clock`이 흘릴 수 있는 것). CSS 애니메이션만으로 문장을 바꾸지 않는다 | 이 시험이 정했다. 20초 시계와 같은 까닭(2-2 12) |
| 화면이 가려짐 | `document.visibilityState`나 `document.hidden`과 `visibilitychange` | 웹 표준 |
| 되살아난 앞 화면 | `pageshow`의 `persisted` | 웹 표준 |
| `start`의 주소로 떠남 | 전체 페이지 이동 | 2-7, `web-client.md` 5절 |

## 수용 기준과 시험

`{곳}`은 `landing`과 `sheet`다. 수용 기준 15는 `sheet` 쪽이 본다.

| 기준 | 파일 | 시험 |
|---|---|---|
| 1 | `buttons` | `{곳}_shows_only_a_working_kakao_button_while_methods_are_pending` |
| 2 | `mark` | `with_the_mark_nothing_of_the_first_screen_is_drawn_until_the_check_ends_logged_in` |
| 3 | `buttons` | `{곳}_kakao_only_result_changes_nothing_and_keeps_the_kakao_box` |
| 4 | `buttons` | `{곳}_both_on_result_adds_phone_and_notice_above_without_moving_kakao` |
| 5 | `buttons` | `{곳}_{phone_only,both_off}_result_removes_kakao_and_moves_its_focus_to_what_came`, `…_leaves_focus_alone_when_it_is_elsewhere`, `…_during_a_held_press_makes_the_press_do_nothing`, `{곳}_both_on_result_during_a_held_press_still_starts_kakao` |
| 6 | `buttons` | `{곳}_methods_not_received_{cut,status_503,other_shape}_after_waiting_shows_both`, `{곳}_methods_wait_ends_at_20s_with_both_and_ignores_the_late_result` |
| 7 | `buttons` | `{곳}_kakao_leaves_with_one_start_without_waiting_for_methods` |
| 8 | `buttons` | `{곳}_{4조합}_result_while_leaving_changes_nothing_and_it_still_leaves` |
| 9 | `buttons` | `{곳}_{4조합}_result_while_leaving_is_drawn_when_start_fails`, `{곳}_start_failure_then_{4조합}_result_follows_the_result`, `{곳}_start_failure_{403,503,cut,other_shape}_shows_the_line_and_kakao_can_be_pressed_again`, `{곳}_methods_20s_while_leaving_waits_for_the_end_of_start` |
| 10 | `buttons` | `{곳}_start_not_ended_in_20s_fails_and_its_late_answer_does_not_leave` |
| 11 | `leaving` | `code_link_does_nothing_while_leaving_and_works_after_a_failure`, `phone_button_does_nothing_while_leaving` |
| 12 | `leaving` | `login_in_another_tab_wins_and_the_late_start_answer_does_not_leave` |
| 13 | `leaving` | `kakao_{cancel,failure}_shows_kakao_at_once_while_methods_are_pending`, `kakao_failure_line_follows_a_later_{phone_only,both_off}_result` |
| 14 | `leaving` | `a_restored_first_screen_can_press_kakao_again_without_a_failure_line` |
| 15 | `buttons` | 위의 `sheet_*` 모두(시트가 열린 채인지도 본다) |
| 16 | `scene` | `scene_shows_the_four_captions_in_order_at_their_times_and_stops_at_the_last` |
| 17 | `scene` | `picture_{click,enter,space}_{while_playing,after_the_end}_replays_from_the_first_caption` |
| 18 | `scene` | `{kakao,phone,code_link}_works_while_the_scene_plays` |
| 19 | `scene` | `reduced_motion_shows_the_last_caption_at_once_and_no_replay_button`, `turning_reduced_motion_on_and_off_goes_to_the_end_and_does_not_play_by_itself` |
| 20 | `scene` | `open_login_sheet_stops_the_scene_and_closing_it_continues`, `hidden_page_stops_the_scene_and_showing_it_continues` |
| 21 | `scene` | `code_screen_{back_arrow,browser_back}_shows_the_last_look_and_does_not_play`, `reload_plays_the_scene_from_the_start_again` |
| 22 | `scene` | `kakao_{cancel,failure}_shows_the_last_look_and_does_not_play` |
| 23 | `scene` | `story_is_read_once_and_captions_never_at_{0_5,3,11}s` |
| 24 | `scene` | `two_buttons_at_{320x568,390x844_double_text}_fold_with_the_age_line_and_never_cut_the_picture_without_it`, `two_buttons_at_{320x480,390x720_double_text}_fold_the_picture_and_show_the_story`, 반례 `picture_and_caption_are_shown_and_story_is_not_seen_at_390x844` |
| 25 | `scene` | `picture_folds_exactly_when_its_room_is_under_184px_at_width_{320,390}`. 이 브랜치에는 14세 줄과 처리방침 링크가 없다. 1–24의 시험은 그것이 있어도 통과하게 썼다. 처리방침 브랜치와 합친 뒤 이 폴더를 다시 돌린다 |
| 26 | `mark` | `without_the_mark_the_first_screen_is_shown_while_the_check_is_pending` |
| 27 | `mark`, `waiting-dots` | 2의 시험(없는 것, 읽기, 탭 제목, 시즌 탭). 점 셋의 자리는 `marked_first_address_shows_dots_at_the_center_and_they_stay_until_the_season_list`, 바탕색은 `marked_first_address_waits_on_the_same_background_as_the_season_tab`에만 있다. 닉네임 짓기 시트 뒤에 점이 없는 것은 `no_dots_behind_the_nickname_step_after_{phone,kakao}_login_{with,without}_the_mark` |
| 28 | `mark` | `with_the_mark_a_401_…`, `with_the_mark_a_check_failure_{cut,status_503}_…`, `with_the_mark_a_check_not_ended_in_20s_…` |
| 29 | `mark` | `{phone,kakao}_login_writes_the_mark_for_{existing_account,new_account_before_naming}`, `logged_in_check_on_the_{season_tab,yard}_writes_the_mark`, `logged_in_check_writes_the_mark_even_when_the_profile_fails` |
| 30 | `mark` | `logout_removes_the_mark`, `account_deletion_removes_the_mark`, `failed_logout_{status_503,cut}_keeps_the_mark`, `{logout,account_deletion}_in_another_tab_leaves_no_mark` |
| 31 | `mark` | `the_mark_is_one_key_with_the_same_value_for_two_accounts_and_is_never_sent` |
| 32 | `mark` | `logged_in_person_without_the_mark_sees_the_first_screen_once_and_never_again` |
| 33 | `check-pending` | `{unauthorized,status_503,cut}_keeps_the_scene_going_and_the_focus_on_kakao`, `…_keeps_the_open_phone_sheet_and_its_number` |
| 34 | `check-pending` | `wins_over_a_pending_kakao_start` |
| 35 | `check-pending` | `closes_the_phone_sheet_and_goes_to_the_season_tab` |
| 36 | `check-pending` | `keeps_the_code_screen_and_its_code_and_back_goes_to_the_season_tab` |
| 37 | `mark` | `storage_{methods_throw,access_throws}_first_screen_login_and_logout_still_work_without_an_error_line` |
| 38 | `check-pending` | `the_visit_beacon_waits_for_the_401_even_when_the_first_screen_is_already_shown` |
| 39 | `mark` | `kakao_{cancel,failure}_{with,without}_the_mark_shows_the_first_screen_without_waiting_again` |
| 40 | `mark` | `late_{auth_me,profile}_200_sent_before_logout_does_not_bring_the_mark_back` |

## 수용 기준에 없는 표의 줄

| 줄 | 시험 |
|---|---|
| `401`로 로그인 전이 됨 → 표시를 지움(다른 주소) | `401_check_on_the_season_tab_removes_the_mark` |
| 세션 확인 실패 → 표시를 바꾸지 않음(없으면 없는 채) | `failed_check_on_the_season_tab_does_not_write_the_mark` |
| 저장·읽기의 `401`로 로그인 전이 됨 → 지움(#755) | `a_write_401_removes_the_mark`, `a_list_401_on_the_season_tab_removes_the_mark` |
| `409 account_changed` 뒤의 세션 확인(#755) | `a_write_refused_as_account_changed_then_check_{other_account,status_503}_keeps_the_mark`, `…_unauthorized_removes_the_mark` |
| 버리는 늦은 `401`은 표시를 바꾸지 않음(#755) | `a_late_write_401_from_before_another_login_keeps_the_mark` |
| 모르는 값은 없음과 같다 | `unknown_mark_value_{false,one,empty,object,broken_json}_is_the_same_as_no_mark` |
| 표시는 열릴 때 한 번 읽는다 | `changing_the_mark_after_opening_does_not_change_the_screen` |
| 떠나는 중 × 그림 | `picture_press_only_replays_the_scene_while_leaving` |
| 떠나는 중 × 화면을 떠남 | `moving_to_another_screen_makes_the_late_start_answer_do_nothing`, `closing_the_sheet_while_leaving_makes_the_late_start_answer_do_nothing` |
| 떠나는 중 × 화면이 가려짐 | `hiding_and_showing_the_page_keeps_the_running_start` |
| 세션 확인 실패 뒤 카카오 | `logged_in_recheck_goes_to_the_season_tab_without_start`, `{unauthorized,failed_again}_recheck_goes_on_to_kakao` |
| K → C `401`·실패 → S | `{unauthorized,status_503,cut}_while_leaving_keeps_leaving_without_another_check` |
| K → S 성공 → C | `does_not_stop_a_start_that_already_answered`(떠나는 것까지) |
| K → S 실패 → C 로그인함 | `after_a_failed_start_leaves_no_line_and_no_toast` |
| 그림만 누름 → C 로그인함 | `goes_to_the_season_tab_after_only_the_picture_was_pressed` |
| 번호 로그인을 끝냄 → 늦은 C | `a_late_401_after_phone_login_in_the_sheet_is_dropped_with_one_toast` |
| 코드 화면 → C 모든 끝, 다른 탭 로그인, 들어가기 | `code_screen_stays_after_{unauthorized,status_503,cut}`, `login_in_another_tab_also_keeps_the_code_screen`, `code_screen_then_enters_the_yard_as_the_logged_in_person` |
| C와 M은 서로 기다리지 않는다 | `the_methods_result_does_not_wait_for_the_check` |
| 그림을 접는 때(나중에 생긴 번호 버튼, 다시 펴짐, 캔버스를 못 씀) | `picture_folds_when_the_phone_button_comes_later_on_a_small_screen`, `a_picture_that_unfolds_again_shows_the_last_look`, `a_browser_without_canvas_folds_the_picture` |

시험을 쓰지 않은 줄: 처리방침 링크를 누름(링크가 이 브랜치에 없다), 같은 문서에서 로그아웃·계정 삭제로 `/`에 온 뒤의 장면, 카카오 화면에서 뒤로 와 문서를 새로 엶(새로고침과 같은 길).

## #906 QA 뒤에 더한 시험 (2026-12-30)

| 명세 | 파일 | 시험 |
|---|---|---|
| 01-entry 1-C 순서 5 "`/`는 기록에 남지 않는다", "로그인 끝난 뒤 브라우저 뒤로", 기준 32·35 | `history` | `after_{0,1,2,3}_back_and_forward_…` × `login`, `close`, `a_late_logged_in_check`, `login_in_another_tab` `…_then_back_is_the_previous_page` |
| 시트를 뒤로 벗어난 뒤 로그인함을 앎 → 시즌 탭 | `history` | `late_logged_in_check_after_{0,1,2}_…`, `login_in_another_tab_after_{0,1,2}_…`, `the_otp_answer_that_arrives_after_back_after_{0,1,2}_…` |
| 그만둔 `start` 뒤 `kakaoReturn`이 없음 | `abandoned-start` | `closing_the_sheet`, `moving_to_another_screen`, `login_in_another_tab`, `no_answer_in_20s` |
| "정한 제안" 1의 포커스(키보드로 누른 뒤) | `abandoned-start` | `{landing,sheet}_{Enter,Space}_{start_fails_then_result,result_then_start_fails}_{phone_only,both_off}_moves_focus_to_what_came` |
| "정한 제안" 1 "다른 곳에 있었으면 옮기지 않는다"(떠나는 중에 옮긴 포커스) | `abandoned-start` | `{landing,sheet}_{start_fails_then_result,result_then_start_fails}_{phone_only,both_off,both_on}_keeps_the_moved_focus` |
| "코드로 들어가기"를 누름 → 코드 화면에 머문다(확인 실패 뒤 번호 버튼의 다시 확인) | `check-pending` | `a_late_logged_in_recheck_keeps_the_code_and_back_goes_to_the_season_tab` |
| 사람·종이·우체통·달·달력·반짝임은 잘리지 않음 | `picture-edges` | `nothing_but_the_background_is_cut_at_{폭}x{높이}` 아홉 크기 |

- `picture-edges`는 그림 버튼 안의 캔버스 하나를 2D로 읽는다. 캔버스의 한 픽셀이 그림의 한 칸이라고 본다. 양 끝 열에 나오는 색은 하늘과 땅이다. 다섯 칸보다 작은 덩어리는 작은 별과 풀이다.
- 이 방법으로 잴 수 있어 단위 시험은 두지 않았다.

## 고친 옛 시험

| 파일 | 옛 문장 | 새 문장 |
|---|---|---|
| `auth-methods/landing`, `sheet` | 결과 전에는 로그인 방법을 하나도 그리지 않는다. 꺼진 방법은 한 번도 그려지지 않는다 | 결과 전에는 누를 수 있는 카카오 버튼만 그린다. 카카오 말고 꺼진 방법은 한 번도 그려지지 않는다(2-7 3, 8) |
| `flow-01c/landing` | 설명 문장 "질문에 답을 적어 남기면, …"이 보인다 | 이어진 문장이 한 번 있고 읽기 프로그램이 읽는다. 앞 문장은 없다 |
| `flow-01c/landing`, `login`, `page-titles/root-title`, `titles`, `auth-check-failure/check-failure` | 세션 확인 중 `/`는 바탕만이다 | 로그인 표시가 있으면 그렇다(27). 시험이 표시를 넣고 연다. 단언은 그대로다 |
| `flow-01c/announce`, `guest-back` | 코드 화면을 연 탭은 다른 탭에서 로그인하면 시즌 탭으로 간다 | 코드 화면에 머물고 코드가 그대로다. ←를 누르면 시즌 탭이다. 그 뒤 다른 탭의 계정 삭제는 앞과 같다(웹 첫 주소 화면, 코드를 버림) |

## 결과 (2026-12-30, 로컬 chromium-390)

- 구현 전 앱(#755가 든 main을 합친 뒤): 187개 가운데 172개 실패, 15개 통과. 실패의 까닭: 결과 전에 카카오 버튼이 없음, 그림과 네 문장이 없음, 표시를 적지 않음, 표시가 없어도 첫 화면 대신 바탕이 보임, 카카오 20초 제한이 없음. 통과한 15개는 앞 규칙과 같은 줄이다.
- 버리는 참조 구현(같은 main 위, 레포 밖 사본): 187개 통과. `login-change/`, `unnoticed-account-switch/`와 `/`, 로그인 시트를 쓰는 다른 시험 1734개도 통과했다(건너뜀 1).
- 일부러 틀린 구현 45개 가운데 42개를 잡았다. 38개는 #755를 합치기 전, 표시와 #755 규칙의 5개와 접는 값(168, 200)의 2개는 합친 뒤에 돌렸다. 남은 셋: 문장 시각이 0.1초 다른 것 둘(0.3초까지 허용한다. 0.4초 다른 것은 잡는다), 20초 뒤 상태를 덜 지운 것 하나(밖에서 보이는 동작이 같다. 20초 뒤 늦은 응답으로 떠나는 구현은 잡는다).
- 같은 참조 구현으로 GitHub에서(2026-12-30): WebKit 390의 `buttons`, `check-pending` 2번 되풀이 182개 통과, chromium-390 전체 e2e 6506개 통과, chromium-360의 이 폴더와 고친 옛 시험 폴더 494개 통과.

## 모호한 점

1. 표시 값의 글자가 명세에 없다. 다른 기기 저장 값처럼 JSON으로 보고 `true`로 정했다.
2. 글자 200%를 재는 법이 명세에 없다. 모든 글자를 두 배로 두고 `resize`를 보낸다. 실제 기기의 글자 크기 설정은 사람이 확인해야 한다.
3. Playwright의 Chromium은 앞 화면 되살리기를 끈다. 14는 `pageshow` 사건으로만 본다. 실제 휴대폰에서 한 번 확인해야 한다.
4. "떠나는 중 모양"의 생김새는 정해지지 않았다. 버튼이 하나 있고 다시 눌러도 요청이 하나인 것만 본다.
5. 그림 버튼의 높이로 그림 자리를 본다. 그림이 보이는 가장 낮은 화면에서 버튼이 184px 이상 186px 미만이어야 한다. 버튼이 그림보다 크거나 작게 잡히는 구현이면 여기서 실패한다.
6. 37의 "저장소를 막은 브라우저"에는 `window.localStorage`를 읽는 것부터 오류인 것이 있다. 구현 전 앱은 거기서 시작하지 못했다. 지금은 `platform/web/safe-store.ts`가 막아 앱이 시작하고, `storage_access_throws_…`가 통과한다.

7. 시트가 열린 채 새로고침한 뒤의 기록은 #908이 정한다(PM 12-30). 여기서 보지 않는다.
8. 앞으로 가기로 시트가 다시 열리는 것은 778e6e48의 동작이고 명세에 없다. `history`는 다시 열린다고 본다. 앞으로 갈 칸을 없애는 구현이면 이 시험을 고쳐야 한다.
9. 확인 실패 뒤 번호 버튼의 다시 확인이 `401`·실패로 끝나면 열어 둔 코드 화면이 번호 시트로 바뀐다. #908 10번이 고치고, 그 시험도 거기서 더한다.

## #755(PR #834)와 닿는 곳

#755가 든 main을 합친 뒤 다시 봤다(2026-12-30). 34, 35, 36, 40과 표시의 적고 지우는 때는 `web-client-auth.md` 2-2, 2-4와 부딪히지 않는다. 표시는 이 탭의 로그인 상태를 따른다: 저장이 받은 `401`은 지우고, `409 account_changed`는 그 뒤의 세션 확인이 정하고, 버리는 늦은 `401`은 바꾸지 않는다.

정하지 않은 줄 하나: 이미 로그인 전인 탭의 세션 확인이 또 `401`을 받을 때다(다른 탭이 로그인해 표시를 적은 바로 뒤 그 세션이 끊긴 경우). 상태가 바뀌지 않으므로 표시를 지우는지 명세에 없다. 시험하지 않는다.
