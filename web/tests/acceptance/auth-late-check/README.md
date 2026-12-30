> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #583, 후속 #598 #599 #600), 2026-12-19. 고침: 계약 6(7f2d63d)·QA R2·R4, QA P3, 2026-12-19. 상태: 계약 1–6 구현됨(c3cc5f5). c3cc5f5에서 이 폴더 e2e 520/520(`--repeat-each=20`, QA 2차)과 모듈 시험 `late-check.test.ts` 모두 통과. 계약 7–11(#598 #599 #600)은 ff23f7a에서 구현됐다. 그 시험과 ff23f7a 결과(e2e 74개 중 72 통과, 모듈은 `late-profile-response.test.ts` 둘 실패)는 아래 "계약 7–11" 절. 2026-12-20 QA 1차 공백을 메움. QA 2차(R2, 98de4ca) 시험은 아래 "QA 2차" 절.

# 인수 테스트: 늦은 세션 확인(#583)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/architecture/web-client-auth.md` 2-2 "늦은 세션 확인" 1–5(f709102), 2-3 끝나는 경우, 2-4 탭 여러 개. `docs/design/flows/01-entry.md` 1-C 분기표(`/`: 세션 확인 중, 다른 탭에서 로그인, 401). `docs/design/flows/12-more.md` 로그아웃 분기표(401 줄, 같은 브라우저의 다른 탭). 배경: `progress/2026-12-19-579-kakao-delete-401.md`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/auth-late-check --project=chromium-390 --project=chromium-360` | 이 폴더 e2e |
| `npx vitest run src/lib/features/auth/late-check.test.ts` | 모듈 시험(계약 1–6) |
| `npx vitest run src/lib/features/auth/late-check-followups.test.ts` | 모듈 시험(계약 7·8, 가짜 시계) |

## 가짜 서버

- 응답 모양은 `../flow-04/fake-api.ts`의 `FakeApi` 그대로다(고치지 않고 가져다 쓴다).
- 다른 점: 길을 page가 아니라 BrowserContext에 건다. 탭 여러 개가 서버 세션 하나를 나눠 쓴다(쿠키는 모든 탭이 나눠 쓴다, 2-4).
- 세션이 끝나면(`api.loggedIn = false`) 그 뒤에 닿는 `GET /auth/me`와 모든 로그인 엔드포인트가 401이다(auth.md "웹 세션", #579 결정). 401만 주고 세션을 살려 두는 가짜는 쓰지 않는다.
- 경쟁은 `GET /auth/me`·`GET /me/profile`의 응답을 붙잡아서(`holdNext`)만 만든다. 붙잡은 응답의 내용은 요청이 서버에 닿은 때의 세션으로 정한다(서버는 이미 답했고, 응답이 오는 길이 늦다). 붙잡는 동안은 지연이 끝없는 것과 같다.
- 응답을 놓은 뒤에는 그 응답이 탭에 닿고, 그 응답이 부른 요청(예: 이어지는 `GET /me/profile`)과 화면 이동이 끝난 뒤에 단언한다(`releaseAndSettle`). 고정 시간 기다림은 쓰지 않는다.
- 새로고침 없이 다른 화면으로 가는 것은 앱 안에 같은 출처 링크를 두고 누르는 방법이다(`clientNavigate`, 문서가 그대로인지 함께 본다).

## 시험과 계약

| 파일 | 시험 | 계약 | 구현 전(f709102) | 42c4346 | c3cc5f5 |
|---|---|---|---|---|---|
| `after-logout.e2e.ts` | `late_auth_me_200_after_401_keeps_web_first_address_and_login_button` | 3 | 통과 | 통과 | 통과 |
| | `late_profile_200_after_other_tab_logout_keeps_this_tab_logged_out` | 1(다른 탭 logout), 3 | 통과 | 통과 | 통과 |
| | `late_auth_me_200_after_other_tab_logout_keeps_this_tab_logged_out` | 1, 3 | 통과 | 통과 | 통과 |
| | `after_late_check_logout_moving_to_more_in_same_tab_shows_no_nickname` | 3 | 통과 | 통과 | 통과 |
| | `after_late_profile_and_other_tab_logout_moving_to_more_shows_no_nickname` | 3 | 통과 | 통과 | 통과 |
| `after-login.e2e.ts` | `late_401_check_sent_before_other_tab_login_does_not_log_this_tab_out` | 2(새 세션 확인) | **실패** | 통과 | 통과 |
| | `late_401_check_sent_before_login_in_same_tab_does_not_log_this_tab_out` | 4 | **실패** | 통과 | 통과 |
| `new-check-after-logout.e2e.ts` | `other_tab_login_after_logout_logs_this_tab_back_in` | 5 | 통과 | 통과 | 통과 |
| | `new_check_after_logout_applies_even_while_an_older_check_is_still_late` | 2, 5 | 통과 | 통과 | 통과 |
| `delete-401.e2e.ts` | `preview_load_401_goes_to_web_first_address_logged_out` | 1, 3 | 통과 | 통과 | 통과 |
| | `code_request_401_goes_to_web_first_address_logged_out` | 1, 3 | 통과 | 통과 | 통과 |
| | `delete_confirm_401_goes_to_web_first_address_logged_out` | 1, 3 | 통과 | 통과 | 통과 |
| `login-overtaken.e2e.ts` | `login_whose_profile_read_is_overtaken_by_other_tab_login_shows_no_failure_and_ends_logged_in` | 6 | — | **실패**(시트에 실패 문구) | 통과 |

- 모듈 시험: `web/src/lib/features/auth/late-check.test.ts`(vitest)가 화면에 드러나지 않는 메모리 상태(닉네임·아이콘·userId·로그인 방법·로그인 알림·다른 탭 알림)를 본다. 구현 전 10개 중 8개 실패. 42c4346에서 16개 중 계약 6의 셋 실패(`login_superseded_by_new_check_…` 셋), 나머지 통과. c3cc5f5에서 모두 통과.
- e2e로 못 잡은 변형(아래 표 "못 잡음")은 모듈 시험이 잡는다: 프로필 뒤 검사 없음(4 실패), 로그아웃이 세대를 안 올림(5 실패), 로그인이 세대를 안 올림(1 실패). 새 확인이 세대를 안 올림(1)·로그아웃 뒤 모든 확인을 버림(4)도 잡는다.
- QA R2 변형: m6(check가 프로필 읽기 결과를 무시하고 in·로그인 알림을 진행)은 `check_profile_discarded_by_new_login…`·`check_profile_discarded_by_new_check…`가 잡는다. m7(markLoggedIn이 프로필 읽기 결과를 무시)은 계약 6 시험 셋이 잡는다.
- 계약 6 e2e는 상태만 고쳐서는 초록이 되지 않았다(사본). 다른 탭 login 알림으로 시트가 닫히는 것과 로그인 끝(`done`)이 둘 다 시트를 닫아 `/`가 "불러오는 중"에 머물렀다. `routes/+page.svelte`에서 둘이 겹치지 않게 하자 초록(5번 반복 10/10)이었다. 고치는 방법은 구현이 정한다.
- PR #584 QA 권고 M1(로그아웃 처리 빼기): `kakaoDelete.ts`의 401 분기는 이 폴더가 더는 보지 않는다. #755부터 카카오 삭제는 세션 확인이 끝난 뒤에만 나간다. 그래서 `late_auth_me_200_after_401…`·`after_late_check_logout_moving_to_more…`는 다이어리 목록의 401로 만든다(12-26). `/more/delete`의 `unauthorized()`는 `preview_load_401…`·`code_request_401…`가 잡는다. `delete_confirm_401…`은 그 변형을 잡지 않는다(그 401은 다른 길로 끝난다). 끝 상태만 본다.

- 계약 3의 시험은 구현 전 코드에서도 통과했다. 까닭: 정직한 서버에서는 늦은 `GET /auth/me` 200 뒤의 프로필 요청이 로그아웃 뒤에 나가서 401이다. 늦은 프로필 200만 오면 구현 전 코드도 로그인 상태로 되돌리지 않는다. 이 시험들은 회귀를 막는 몫이다.
- #579의 `/seasons` 되돌림은 "로그아웃 뒤에 늦은 `/auth/me` 200과 그 뒤 프로필 200"이 둘 다 와야 생긴다. 세션이 끝난 서버에서 로그아웃 뒤에 보낸 프로필 요청이 200일 수 없어 이 폴더에서는 만들지 않는다.

## 변형으로 확인한 것(2026-12-19, 커밋하지 않은 사본, chromium-390·360)

| 구현 | 결과 |
|---|---|
| 구현 전 코드(f709102) | `after-login.e2e.ts` 두 시험 실패, 3번 반복 12/12 실패. 나머지 통과 |
| 상태 세대를 둔 구현(계약 "고른 방법") | 5번 반복 90/90 통과. 기존 `kakao-delete`·`more-logout`·`flow-01/login-hang` 96/96 통과 |
| 로그아웃 뒤 모든 확인을 버림(계약 5를 깸) | `new-check-after-logout.e2e.ts` 두 시험 실패(잡음) |
| 새 세션 확인이 세대를 올리지 않음 | `late_401_check_sent_before_other_tab_login…` 실패(잡음) |
| 프로필 뒤에는 세대를 보지 않음 | 모두 통과(못 잡음) |
| 로그아웃이 세대를 올리지 않음 | 모두 통과(못 잡음) |
| 로그인이 세대를 올리지 않음 | 모두 통과(못 잡음. 화면으로 가는 길에서는 로그인 전에 로그아웃이 늘 세대를 올린다) |

- 못 잡은 셋은 화면에 드러나지 않는다: 늦은 프로필 200은 로그아웃된 메모리에 닉네임을 다시 채우지만 `/`, `/more`, `/diary`, `/seasons`, `/more/profile`, `/seasons/new`, 초대 마당 어디에도 보이지 않았다. 같은 탭의 로그인 시트(번호·인증번호 단계)와 그 탭에서 다른 새 계정으로 로그인한 직후(닉네임 짓기)에도 옛 닉네임이 보이지 않았다(지금 코드, 2026-12-19). 그래서 "프로필 200이 401보다 늦게 닿아 닉네임·아이콘을 다시 채움"(계약 3, HTTP/2 응답 순서)은 e2e로 볼 수 없다. 모듈 수준 시험은 구현 쪽이 맡는다(PM 12-19).

## 계약 7–11(#598 #599 #600)

명세: `web-client-auth.md` 2-2 "늦은 세션 확인" 7–11(9814fbf, 11의 화면 목록 f8918e6, 11의 대상은 다른 탭 알림만 ca9a339, 9의 "새 확인만" f6953e4), `flows/01-entry.md` 12절 새 두 줄(2462a9f). 지금 코드는 9814fbf(계약 7–11 구현 전). chromium-390·360.

| 파일 | 시험 | 계약 | 구현 전(9814fbf) | ff23f7a |
|---|---|---|---|---|
| `follow-logout.e2e.ts` | `checking_{seasons,more,diary,seasons_new,azit}_{auth_me,profile}_held_goes_to_web_first_address_on_other_tab_logout_before_check_ends`(10개, 시트·토스트 없음도 봄) | 11 | **실패**(붙잡은 동안 그 화면에 머묾) | 통과 |
| | `checking_diary_season_page_goes_to_web_first_address_on_other_tab_logout_before_check_ends` | 11 | **실패** | 통과 |
| | `checking_more_profile_goes_to_web_first_address_on_other_tab_logout_before_check_ends` | 11 | **실패** | 통과 |
| | `checking_seasons_goes_to_web_first_address_on_other_tab_account_delete_before_check_ends` | 11 | **실패** | 통과 |
| | `loaded_diary_goes_to_web_first_address_on_other_tab_logout` | 11 | **실패**(`/diary`에 머묾) | 통과 |
| | `loaded_season_create_goes_to_web_first_address_without_login_sheet_on_other_tab_logout` | 11(Q1-598a A) | **실패**(`/seasons/new`에 머묾) | 통과 |
| | `loaded_azit_tab_goes_to_web_first_address_on_other_tab_logout` | 11 | 통과(회귀 몫. 가짜 서버에 아지트 끝점이 없어 기념품 실패 줄인 채로 본다) | 통과 |
| | `invite_yard_stays_on_its_address_on_other_tab_logout` | 11 끝 문장(대상 아님) | 통과(회귀 몫) | 통과 |
| | `writing_in_invite_yard_stays_on_the_yard_address_on_other_tab_logout` | 11 끝 문장 | 통과(회귀 몫) | 통과 |
| `login-wait-timeout.e2e.ts` | `sheet_login_overtaken_by_a_check_that_does_not_end_in_20s_shows_the_server_line_and_stays` | 7, flows 12절 | **실패**(20초 뒤에도 문구 없음) | 통과 |
| `profile-response.e2e.ts` | `late_put_nickname_200_from_previous_account_does_not_reach_the_next_account` | 9, 10 | 통과(아래) | 통과 |
| | `late_post_profile_201_from_previous_account_does_not_reach_the_next_account` | 9, 10 | **실패**(더보기에 앞 계정의 "첫이름") | 통과 |
| `late-check-followups.test.ts`(모듈) | `login_waiting_for_a_new_check_fails_after_20s_without_login_alerts` | 7 | **실패** | 통과 |
| | `check_finishing_after_the_failed_login_still_applies_200_as_logged_in` | 7, 5 | **실패** | 통과 |
| | `being_overtaken_again_does_not_restart_the_20s` | 7 | **실패** | 통과 |
| | `time_before_the_overtake_does_not_count_toward_the_20s` | 7 | 통과 | 통과 |
| | `check_finishing_within_20s_still_ends_the_login_as_success` | 7, 6 | 통과 | 통과 |
| | `late_refresh_200_sent_before_a_refresh_401_does_not_fill_nickname` | 8 | **실패** | 통과 |
| | `late_login_profile_200_sent_before_a_refresh_401_does_not_set_in` | 8 | **실패** | 통과 |
| | `late_check_profile_200_sent_before_a_refresh_401_does_not_set_in` | 8 | **실패** | 통과 |
| | `late_refresh_200_sent_before_a_check_profile_401_does_not_fill_nickname` | 8 | 통과 | 통과 |
| | `discarded_refresh_401_after_logout_and_new_login_changes_nothing` | 8 | 통과 | 통과 |
| | `discarded_check_401_after_a_newer_check_succeeded_changes_nothing` | 8 | 통과 | 통과 |
| `follow-logout.e2e.ts`(QA 1차 뒤) | `checking_season_manage_goes_to_web_first_address_on_other_tab_logout_before_check_ends` | 11 | — | **실패**(놓기 전 `/`, 확인 응답을 놓은 뒤 `/i/{코드}`로 감) |
| | `checking_other_azit_goes_to_web_first_address_on_other_tab_logout_before_check_ends` | 11 | — | 통과 |
| `create-401.e2e.ts` | `season_create_request_401_opens_the_login_sheet_for_create` | 11 아님(#561, flows 01-entry 1-C) | — | 통과(회귀 몫) |
| `late-check-followups.test.ts`(모듈) | `late_refresh_200_sent_after_a_check_started_does_not_fill_nickname_once_that_check_gets_401` | 8 | — | 통과 |
| | `put_nickname_result_sent_before_logout_and_other_login_does_not_change_nickname` | 9 | — | 통과 |
| | `put_icon_result_sent_before_logout_and_other_login_does_not_change_icon` | 9 | — | 통과 |
| | `post_profile_result_sent_before_logout_and_other_login_does_not_change_nickname_or_icon` | 9 | — | 통과 |
| | `put_nickname_and_icon_results_with_the_current_generation_are_applied` | 9 | — | 통과 |
| `src/lib/features/account/late-profile-response.test.ts`(모듈) | `late_edit_profile_read_from_previous_account_does_not_reach_the_next_account` | 10(QA R1) | — | **실패**(앞 계정의 "솔방울"이 들어감) |
| | `late_edit_profile_read_before_naming_from_previous_account_does_not_clear_next_account_tickets` | 10 | — | **실패**(변경권이 null이 됨) |
| | `late_put_nickname_from_previous_account_applied_with_its_sent_at_does_not_reach_the_next_account` | 9, 10 | — | 통과 |
| | `late_put_icon_from_previous_account_applied_with_its_sent_at_does_not_reach_the_next_account` | 9, 10 | — | 통과 |

- 계약 11 시험에는 요청의 401 경우가 없다(ca9a339: 401은 2-3과 각 화면 flows를 따른다).
- 계약 11 시험은 확인 응답(`GET /auth/me` 또는 `GET /me/profile`)을 붙잡은 채로 `/`와 로그인 버튼을 본다. 기다림은 expect 기본 시간뿐이다. 그 뒤 응답을 놓고 끝날 때까지 기다린 뒤에도 `/`에 머무는지 본다.
- `late_put_nickname_200…`이 지금 코드에서 통과하는 까닭: 더보기 화면(ProfileEdit)이 다른 탭 알림으로 화면을 떠나 늦은 응답을 쓰지 않는 것으로 보인다(추측, 구현은 읽지 않았다). 회귀를 막는 몫이다.
- 계약 9·10 e2e는 늦은 응답 뒤 새로고침 없이 더보기로 가고, 더보기의 프로필 다시 읽기를 붙잡은 채 메모리로 그린 닉네임을 본다.

### 변형(2026-12-19, 커밋하지 않은 사본, 이 폴더 e2e chromium-390·360 + 모듈)

| 구현 | 결과 |
|---|---|
| 고친 구현의 밑그림(7: 20초 한 번, 8: 401은 markLoggedOut, 9: 로그아웃·로그인 세대를 보낼 때 잡아 비교, 11: 레이아웃이 out이면 replace) | 이 폴더 e2e 52/52, 새 세 파일 5번 반복 130/130, 모듈 109/109 |
| 7: 20초 없음(지금 코드) | 모듈 계약 7 셋 실패, `login-wait-timeout` 실패 |
| 7: 다시 밀릴 때마다 20초를 새로 시작 | `being_overtaken_again_does_not_restart_the_20s` 실패(잡음) |
| 8: 다시 읽기의 401이 세대를 올리지 않음(확인의 401은 올림) | 모듈 계약 8 셋 실패(잡음) |
| 9: 처음 짓기 응답이 세대를 보지 않음 | `late_post_profile_201…` 실패(잡음) |
| 11: 따라가지 않음(지금 코드) | `follow-logout` 10개 실패 |
| 11: 화면이 처음 확인이 끝나기를 기다린 뒤 따라감 | `follow-logout` 9개 실패, `loaded_diary…`만 통과(잡음. 시즌 만들기·마당 시험을 더하기 전에 잼) |
| 11: 초대 마당도 웹 첫 주소로 보냄(대상을 넓게) | `invite_yard_stays…`·`writing_in_invite_yard…` 주소 단언에서 실패, 3번 반복 12/12(잡음) |
| 밑그림 11에 `/seasons/new`·`/azit` 더함 | 이 폴더 e2e 모두 통과(마당 모습 시험은 #607로 옮겨 지움) |

- 밑그림 주의: 이 탭의 로그아웃·계정 삭제 길(토스트 "로그아웃했어요")은 지킨다. 밑그림 11(모든 out에 바로 replace)은 기존 `tests/acceptance/more-logout/`(`logout.e2e.ts`·`logout-timeout.e2e.ts`) 7개를 깼다: 그 토스트가 사라졌다. 계약 11은 다른 탭 알림만이고(ca9a339), 요청의 401은 각 화면 flows를 따른다. 시즌 만들기 중 401 → 만들기용 로그인 시트(#561)는 `create-401.e2e.ts`가 본다(앞 판의 "flow-04가 본다"는 틀렸다. flow-04에 그 시험은 없다).

## WebKit

- 로컬 macOS WebKit(Playwright 1.65.2)에서는 이 폴더도 기존 시험(`more-logout`, CI WebKit 목록의 `azit-tab/tabs`)도 누르기가 `<html> intercepts pointer events`로 막혀 실패한다. 환경 문제라 WebKit 결과는 이 폴더에서 확인하지 못했다.
- 이 폴더를 CI WebKit 목록(ci.yml `web-e2e-webkit`, `tests/rules/ci-steps.test.ts`)에 넣지 않는다(#603, #621 재확인: WebKit 390에서 49개가 3번 모두 통과했지만, 끊김·떠남을 보는 시험이 없어 WebKit에서만 보이는 것이 없다). Chromium e2e는 `acceptance/**/*.e2e.ts`라 따로 더할 것이 없다.

## 모호한 점

1. 계약 4를 같은 탭의 로그인으로 만들 길이 하나뿐이다. `/`는 확인 중에 로그인 버튼을 그리지 않고(1-C), 카카오 돌아온 주소(`/auth/kakao`)는 시작 확인이 끝난 뒤에 `POST /auth/kakao/login`을 보낸다(측정). 그래서 "세션이 이미 끝난 브라우저 → 다른 탭 로그아웃(401, 끝으로 봄) 알림 → 확인을 기다리던 탭이 로그인 버튼을 그림 → 그 탭에서 로그인" 순서로 만들었다.
2. (계약 11, 9814fbf로 풀림) 계약 3의 "401을 받은 화면은 `/`로 간다"를 다른 탭 logout 알림에도 적용하는지 계약이 말하지 않았다. 시작 확인 중인 `/seasons` 탭은 다른 탭 logout 알림 뒤에도 `/seasons`에 머물렀다(측정). 그래서 다른 탭 logout 시험은 탭 A를 `/`에서 시작한다.
3. (f6953e4로 풀림: 계약 9는 새 확인만 있었을 때를 정하지 않는다) 계약 9 "새 확인만 있었으면 적용"은 시험하지 않았다. 화면에서는 새 확인이 프로필을 다시 읽어 결과가 같다. 모듈에서는 `markNickname`·`markIcon`·`markNicknameChangeable`·`markIconChangeable`·`markProfile`이 "언제 보냈는지"를 받지 않아 볼 수 없다. 모듈로 보려면 보낼 때 세대를 잡는 공개 이름(예: 보낸 때 값을 주는 함수 + 그 값을 받는 mark 함수, 또는 요청을 보내는 공개 함수)이 필요하다.
4. `PUT /me/icon`은 e2e로 보지 않았다. 늦은 얼굴 응답이 다음 계정의 얼굴로 들어가도 화면 이름(닉네임)처럼 글자로 가릴 수 없다. 같은 길은 `PUT /me/nickname` 시험이 본다.
5. 계약 7의 실패 뒤 상태(`checking`인지 `out`인지)를 계약이 말하지 않는다. 시험은 `in`이 아님만 본다. e2e에서 늦은 확인 200 뒤 시즌 탭으로 가는 것은 01-entry "다른 탭에서 로그인" 줄을 따른 추천이다.
6. 계약 11의 시즌 관리·남의 아지트는 시험하지 않았다. 시즌 만들기·아지트 탭은 시험한다.
7. (3a28009로 풀림: 범위 밖) 초대 마당이 다른 탭 로그아웃 뒤 언제 로그인 전 모습으로 바뀌는지는 #607이다. 계약 11은 주소를 바꾸지 않음만 정한다. 모습 시험(efe97c3의 `invite_yard_shows_the_logged_out_look…`)은 지웠고 #607에서 되살린다. 되살림: `../auth-check-failure/yard-after-logout.e2e.ts`(계약 13, 2026-12-20).
8. 다른 탭 로그아웃 알림 뒤 이 탭 글쓰기의 쓰던 글: #605. 시험은 주소만 본다. 쓰던 글 시험: `../auth-check-failure/yard-after-logout.e2e.ts`(계약 14, 2026-12-20).

### QA 1차 변형(2026-12-20, ff23f7a 사본, chromium-390 + 모듈)

| 변형 | 결과 |
|---|---|
| R1 고친 밑그림(`loadEditProfile`가 보낼 때 세대를 잡고 다르면 메모리를 바꾸지 않음) | 모듈 158/158 통과 |
| M3b: 확인의 `GET /auth/me` 401이 세대를 올리지 않음 | `late_refresh_200_sent_after_a_check_started…` 실패(잡음) |
| M4n: `markNickname`이 `sentAt`을 보지 않음 | `put_nickname_result_sent_before_logout…`·`late_put_nickname_from_previous_account…` 실패(잡음) |
| M4i: `markIcon`이 `sentAt`을 보지 않음 | `put_icon_result_sent_before_logout…`·`late_put_icon_from_previous_account…` 실패(잡음) |
| M5: 모든 `markLoggedOut`이 `tabLogouts`를 올림 | `season_create_request_401…` 실패(잡음). `more-logout` 64개는 모두 통과: 이 탭의 로그아웃 토스트에는 드러나지 않았다 |
| M7: 따라가는 화면 목록에서 시즌 관리를 뺌 | `checking_season_manage…` 놓기 전 단언에서 실패(잡음) |
| M7: 아지트는 `/azit`만(남의 아지트 뺌) | `checking_other_azit…` 실패(잡음) |

- M5가 `more-logout`에 드러나지 않는 까닭(추측, 구현은 사본에서 변형 자리만 봤다): 이 탭의 로그아웃은 스스로 토스트와 함께 `/`로 간다. 넓힌 따라가기의 바꿔 넣기도 같은 `/`라 토스트를 지운 흔적이 끝 화면에 남지 않는다. 이 회귀는 `create-401.e2e.ts`가 잡는다.
- `checking_season_manage…`의 ff23f7a 실패: 바꿔 넣은 뒤 늦은 확인 응답이 끝나면 `/i/{코드}`(마당)로 간다. 계약 11 "그 뒤 늦게 온 확인 응답은 2에 따라 버린다"와 어긋난다.

### QA 2차(R2, 98de4ca)

계약 11 "그 뒤 늦게 온 확인 응답은 2에 따라 버린다". 확인(`GET /auth/me`)을 붙잡은 탭이 다른 탭 로그아웃으로 `/`에 간 뒤 사람이 다음 일을 한다. 그 뒤 응답을 놓아도 화면이 움직이지 않아야 한다.

| 파일 | 시험 | 98de4ca | 대조 사본 |
|---|---|---|---|
| `after-follow.e2e.ts` | `followed_from_{seasons,diary,more,diary_season,more_profile,more_delete,azit,other_azit,other_azit_season}_login_sheet_opened_on_first_address_stays_open_with_its_input_after_late_check`(9개) | **실패** 8개(시트가 닫힘). `more_profile`만 통과 | 통과 |
| | `followed_from_{seasons,diary,more}_invite_yard_entered_by_code_stays_after_late_check`(3개) | **실패**(마당에서 `/`로 끌려 나옴) | 통과 |
| `follow-logout.e2e.ts` | `expectFirstAddressBeforeAndAfterRelease`: 놓은 뒤에도 시트·토스트 없음(QA M13) | 통과 | 통과 |
| `late-check-followups.test.ts`(모듈) | `put_nickname_and_icon_results_sent_before_a_check_found_another_account_do_not_change_memory`(계약 10, QA M11) | 통과 | — |

- 화면 9개 모두 (가)를, `/seasons`·`/diary`·`/more`는 (나)도 본다. chromium-390·360.
- 대조 사본: 98de4ca의 로그인이 필요한 화면 9개가 `checkSession()`을 기다리기 전 주소를 잡고, 기다린 뒤 주소가 바뀌었으면 아무것도 하지 않게 고친 사본(커밋하지 않음). 이 폴더 e2e 98/98, 새 두 파일 3번 반복 192/192.
- 변형: M13(시즌 만들기의 주소 검사 뺌)은 `checking_seasons_new_*` 둘이 놓은 뒤 시트 단언에서 잡는다. M11(확인이 다른 계정을 확인할 때 세대를 올리지 않음)은 새 모듈 시험이 잡는다.
- M11 시험은 계약 10 안이다: 이 탭이 알림을 놓쳤어도 서버에서는 로그아웃 뒤 다른 계정 로그인이 있었다.
