> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #609 #607 #605 #612), 2026-12-20. 상태: 구현 전. 기준 코드 1e1484a(fix/609-auth-unknown, 구현은 4558c30과 같음).

# 인수 테스트: 세션 확인의 세 끝, 로그아웃 뒤 마당·글쓰기, 떠난 화면의 늦은 401

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/architecture/web-client-auth.md` 2-2 "늦은 세션 확인" 12–15(a7dae46, 명확화 6afd75e), 2-3 "`401 unauthorized`"·"세션 확인 실패" 줄. `docs/design/flows/01-entry.md` 1-C "세션 확인 실패와 다른 탭 로그아웃" 절과 분기표 "세션 확인 실패" 줄, "다른 탭에서 로그아웃·계정 삭제 × 이 탭이 초대 마당" 줄(1e1484a). `00-common-states.md` 0-10, `03-answer.md` 3절 "다른 탭에서 로그아웃".

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/auth-check-failure --project=chromium-390 --project=chromium-360` | 이 폴더 e2e(150개) |

## 가짜 서버

- `../auth-late-check/helpers.ts`의 `installSharedApi`(BrowserContext에 건 `FakeApi`, 탭이 서버 세션 하나를 나눠 씀)를 그대로 쓴다.
- 더하는 것은 page 길(`page.route`)뿐이다. page 길은 context 길보다 먼저 불리고, `route.fallback()`은 요청을 공유 가짜 서버로 넘긴다.
  - `failNext`: 이 탭의 `GET /auth/me`·`GET /me/profile`을 서버에 닿기 전에 끊거나(`route.abort`) 503으로 답한다. 서버 세션은 그대로다.
  - `hang` + `page.clock`: 확인 응답을 붙잡고 시계를 19초·20초 흘린다.
  - `delayRequests`: 화면의 불러오기 요청을 서버에 닿기 전에 붙잡는다. 놓으면 그때의 서버 상태로 답한다(그 사이 로그아웃이면 401).
- `GET /me/diary`, `POST /invites/{code}/answers`는 flow-04 가짜에 없어 계약 모양으로 더한다(`serveEmptyDiary`, `serveLeaveAnswer`).
- 고정 시간 기다림은 #605의 "다시 저장하지 않음" 두 곳(0.5초 저장 간격의 두 배, 1초)뿐이다. 없음을 보는 창이다.

## 시험과 계약

| 파일 | 시험 | 계약 | 1e1484a |
|---|---|---|---|
| `check-failure.e2e.ts` | `{seasons,diary,more,seasons_new,diary_season,azit,other_azit,season_manage}_check_{cut,server_error}_shows_its_error_state_and_stays_on_its_address`(16) | 12 확인 실패, 1-C "세션 확인 실패 × 화면" 표 | 실패 |
| | `seasons_profile_read_server_error_in_check_shows_error_state_and_stays` | 12(확인 = `/auth/me` → `/me/profile`) | 실패 |
| | `seasons_check_not_ended_in_20s_shows_error_state_at_20s_and_not_before`, `more_check_not_ended_in_20s_shows_error_state_without_logout_row` | 12 20초, Q12-609a | 실패 |
| | `check_failure_keeps_drafts_on_the_device` | 12 "쓰던 글을 지우지 않는다", 2-3 | 실패 |
| | `{seasons,diary,more,seasons_new}_try_again_after_check_failure_loads_the_screen_when_logged_in`(4) | 12 "다시 시도하기"는 세션 확인부터 | 실패 |
| | `{seasons,diary,more,seasons_new}_try_again_after_check_failure_goes_to_web_first_address_on_401`(4) | 같음 | 실패 |
| | `seasons_try_again_failing_again_shows_the_same_error_state` | 같음 | 실패 |
| | `first_address_check_{cut,server_error}_shows_login_buttons_without_waiting_20s` | 12, 1-C 분기표 277행 | 통과 |
| | `first_address_check_not_ended_in_20s_shows_login_buttons_at_20s`(이 시험과 윗줄은 로그인 표시를 넣고 연다, #120) | 같음 | 통과 |
| | `check_401_on_{seasons,diary,more,azit}_goes_to_web_first_address`, `check_profile_401_on_seasons_goes_to_web_first_address` | 12 401, 8 | 통과 |
| `check-abort.e2e.ts` | `leaving_{diary,more,seasons,azit}_while_{auth_me,profile}_check_is_held_then_back_returns_to_…`(8), `leaving_diary_while_check_is_held_back_twice_reaches_the_page_before_diary`, `leaving_first_address_while_check_is_held_then_back_shows_first_address_screen` | 12 중단 | 통과(아래 "Chromium과 중단") |
| | `browser_stopping_the_held_check_on_{diary,more,seasons,azit}_does_not_go_to_web_first_address`(4) | 12 중단, 절대 문장 | 실패 |
| `check-failure-actions.e2e.ts` | `yard_leave_after_failed_check_rechecks_and_leaves_without_login_sheet_when_logged_in` | 12 다시 확인, 1-C "남기기" 줄 | 실패 |
| | `yard_leave_after_failed_check_opens_login_sheet_when_recheck_is_401` | 같음 | 통과 |
| | `first_address_login_after_failed_check_goes_to_season_tab_without_sheet_when_logged_in` | 12, 1-C "로그인" 줄 | 실패 |
| | `first_address_login_after_failed_check_opens_login_sheet_when_recheck_is_401` | 같음 | 통과 |
| `yard-after-logout.e2e.ts` | `invite_yard_shows_the_logged_out_look_on_its_address_on_other_tab_logout`, `…_on_other_tab_account_delete`, `…_after_a_request_401`, `invite_yard_question_sheet_closes_on_other_tab_logout` | 13 | 실패 |
| | `open_writer_closes_and_draft_is_not_saved_again_after_other_tab_logout` | 14 | 실패(글쓰기가 열려 있음) |
| | `typing_in_this_tab_after_other_tab_logout_does_not_save_a_draft_again` | 14 절대 문장 | 실패(`draft:*`가 다시 생김) |
| `late-401-after-leaving.e2e.ts` | `late_401_from_{seasons,season_manage}_keeps_the_login_sheet_open_on_first_address_with_its_input` | 15 | seasons 통과, season_manage 실패 |
| | `late_401_from_{seasons,season_manage}_keeps_the_invite_yard_entered_from_first_address` | 15 | 통과 |
| | `late_401_from_seasons_after_moving_to_the_invite_yard_keeps_the_yard_address_with_logged_out_look` | 15, 13 | 실패("(나)"가 남음) |
| | `late_401_from_seasons_after_moving_to_more_replaces_with_web_first_address` | 15 | 실패(더보기에 머묾) |
| | `late_401_of_a_nickname_save_after_moving_to_{the_invite_yard_logs_out_and_keeps_the_yard,more_goes_to_the_web_first_address}` | 15 × 저장(#755) | 실패(a07936b3: 로그인한 모습이 남음) |
| | `late_401_of_a_nickname_save_sent_before_a_logout_and_a_new_login_does_not_end_the_new_login` | 15 끝 문장 × 저장(#755) | 통과(지킴 시험) |
| `check-failure-seen.e2e.ts` (716560e) | `after_try_again_also_fails_on_seasons_tab_to_diary_checks_again_and_opens_diary` | 적용 줄 settleSession: recheckSession 실패는 받은 것(QA 5차 R1) | 실패(새 확인 0번) |
| | `late_cut_of_the_timed_out_seasons_check_does_not_undo_seen_and_diary_checks_again` | 같은 확인의 두 번째 실패(QA 5차 R2) | 실패(새 확인 0번) |
| | `diary_check_failing_after_seasons_failure_then_tab_to_more_checks_again_and_opens_more` | 화면이 기다린 확인의 실패(QA 뮤테이션 E) | 통과(회귀 막기) |
| | `after_login_recheck_fails_on_first_address_the_next_screen_checks_again` | 시트 전 다시 확인의 실패 | 실패(새 확인 0번) |
| | `after_other_tab_login_recheck_also_fails_tab_to_diary_checks_again_and_opens_diary` | 다른 탭 로그인의 다시 확인 실패(QA 6차 T) | 19c7f56 실패(새 확인 0번) |
| | `late_cut_of_the_first_check_timed_out_before_any_screen_does_not_undo_seen_and_diary_checks_again` | 예외 갈래(늦게 붙은 첫 화면) 뒤 같은 확인의 늦은 끊김(QA 6차 G) | 19c7f56 통과 |

| `check-failure-followups.e2e.ts` | `diary_error_state_stays_after_late_200_until_try_again_then_loads`, `diary_error_state_goes_to_web_first_address_on_late_401` | 12 "20초 뒤 늦은 응답의 화면"(6afd75e) | 실패 |
| | `first_address_after_timeout_goes_to_season_tab_on_late_200` | 같음 | 통과 |
| | `check_failure_in_one_tab_does_not_log_out_another_tab` | 12 "로그아웃 알림을 보내지 않는다" | 통과 |
| | `more_delete_check_{cut,server_error}_shows_its_error_state_and_stays_on_its_address` | 12, 1-C 표 계정 삭제 줄 | 실패 |
| | `seasons_error_state_loads_when_another_tab_logs_in` | 1-C "오류 상태 × 다른 탭에서 로그인" | 실패 |
| | `leave_401_in_yard_keeps_the_writer_open_with_its_text_and_opens_login_sheet` | 13 명확화(6afd75e) | 통과 |

1e1484a 결과(chromium-390·360 같음): 134개 중 88 실패, 46 통과. `check-failure-followups.e2e.ts`(6afd75e, 16개): 10 실패, 6 통과.

## 재현

- #605: 재현됨. 다른 탭 로그아웃이 기기의 `draft:*`를 지운 뒤, 이 탭에 열린 글쓰기에 더 입력하면 `draft:{코드}:{질문 id}`가 다시 생긴다. 입력 없이 화면 숨김만으로는 다시 생기지 않았다.
- #607: 재현됨. 다른 탭 로그아웃·계정 삭제 뒤 마당에 "솔방울(나)"·←·관리가 남고 질문 시트도 열려 있다. 요청의 401 뒤도 같다.
- #612: 시즌 관리는 재현됨(늦은 401이 `/`의 로그인 시트를 닫고 마당 `/i/{코드}`로 데려감). 시즌 탭 목록(`GET /seasons`)은 재현되지 않았다(시트·마당 그대로).
- #609 중단: Chromium에서 실제로 떠나는 길은 재현되지 않았다. `window.stop()`으로 문서가 살아 있는 채 확인을 끊으면 재현된다(`/`로 바꿔 넣음).

## Chromium과 중단

WebKit은 떠날 때 문서를 내리기 전에 fetch를 끊는다(#608 trace). Chromium은 문서와 JS를 함께 내려서, 떠난 페이지가 끊긴 응답을 볼 수 없다. 그래서 `leaving_*` 시험은 Chromium에서 지금 구현으로도 통과한다. 그 시험은 WebKit에서 #609를 잡는 몫이다(CI `web-e2e-webkit` 목록에 이 폴더가 있다, #621). Chromium에서는 `browser_stopping_*`이 같은 순간(문서가 살아 있는 채 확인이 응답 없이 끝남)을 만든다.

## 변형(2026-12-20, 커밋하지 않은 사본, chromium-390)

| 변형 | 결과 |
|---|---|
| A: `check()`가 401일 때만 로그아웃, 끊김·5xx는 `unknown`으로 둠(`/`가 로그인 버튼을 그리지 않음) | `first_address_check_{cut,server_error}_…` 실패(잡음). 401 시험 5개는 통과 |
| B: `check()`의 `/auth/me` 401도 로그아웃하지 않음 | `check_401_on_{seasons,diary,more,azit}_…` 실패(잡음). 프로필 401 시험은 다른 길이라 통과 |
| 1e1484a 그대로(확인 실패·중단을 `out`으로, 마당이 `out`을 따라 다시 그리지 않음) | 위 표의 "실패" 줄 |
| C: 다이어리 오류 상태가 늦은 200(상태 `in`)을 보고 바로 화면을 불러옴. 대조 사본(오류 상태 + 다시 시도는 세션 확인부터)은 두 시험 통과 | `diary_error_state_stays_after_late_200_…` 실패(잡음). 늦은 401 시험은 통과 |
| H4: `session-here.ts`가 처음 주소를 `untrack` 없이 읽음 | `more-logout/logout.e2e.ts` 22개 중 6개 실패(토스트·끝 화면). 같은 때 바꾸지 않은 코드는 22/22 |

## 모호한 점

1. (6afd75e로 풀림: 가를 수 없으면 확인 실패) `window.stop()`(브라우저 멈춤)이 계약 12의 "중단"인지 "확인 실패"인지 계약이 말하지 않는다. 그래서 `browser_stopping_*`은 "웹 첫 주소로 가지 않음"만 본다("다시 시도하기"가 보이는지는 보지 않는다).
2. (6afd75e로 풀림: 동작의 규칙이 먼저, 글쓰기 유지 + 로그인 시트. `leave_401_in_yard_…`) 초대 마당에서 요청의 401(예: "남기기")은 2-3 "로그인 시트를 연다"와 13 "열린 시트를 모두 닫는다"가 겹친다. 글쓰기를 닫는지도(2-3 "쓰던 글은 남는다", 14는 다른 탭 알림만) 정하지 않는다. 시험은 시트를 사람이 닫은 뒤 마당 모습만 본다.
3. 13의 로그인 전 모습은 초대 말풍선에 주인 닉네임을 그대로 둔다(1-A 화면 순서 2). 그래서 efe97c3의 `getByText(OWNER_NICKNAME)` 0개 단언은 되살리지 않고 "(나)"·←·관리만 본다. "[함께한 사람]에 나를 주인으로 그리지 않음"은 시험하지 않았다.
4. (6afd75e로 풀림: setTimeout 계열) 20초 시험은 시계가 `setTimeout` 계열이라고 본다(`page.clock`). `AbortSignal.timeout`은 `page.clock`이 움직이지 않는다(Playwright 문서의 가짜 목록에 없다).
5. (6afd75e로 풀림, `check-failure-followups.e2e.ts`) 20초 뒤 늦게 온 확인 응답의 화면(2·5 적용 뒤 오류 상태가 화면을 불러오는지)은 계약이 정하지 않아 시험하지 않았다.
6. 시험하지 않은 줄: `/more/profile`의 확인 실패 모양, 아지트의 "다시 시도" 성공(가짜 서버에 아지트 끝점이 없다), "질문 보태기"·공개 후 읽기 시트 로그인의 다시 확인, "오류 상태 × 다른 탭 로그아웃", 처음 온 사람으로 쓰던 글(14), 글쓰기 위 로그인 시트가 열린 때(03-answer 표).
