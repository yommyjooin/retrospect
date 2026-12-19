> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #583), 2026-12-19. 고침: 계약 6(7f2d63d)·QA R2·R4, QA P3, 2026-12-19. 상태: 계약 1–6 구현됨(c3cc5f5). c3cc5f5에서 이 폴더 e2e 520/520(`--repeat-each=20`, QA 2차)과 모듈 시험 `late-check.test.ts` 모두 통과.

# 인수 테스트: 늦은 세션 확인(#583)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/architecture/web-client-auth.md` 2-2 "늦은 세션 확인" 1–5(f709102), 2-3 끝나는 경우, 2-4 탭 여러 개. `docs/design/flows/01-entry.md` 1-C 분기표(`/`: 세션 확인 중, 다른 탭에서 로그인, 401). `docs/design/flows/12-more.md` 로그아웃 분기표(401 줄, 같은 브라우저의 다른 탭). 배경: `progress/2026-12-19-579-kakao-delete-401.md`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/auth-late-check --project=chromium-390 --project=chromium-360` | 이 폴더 e2e |
| `npx vitest run src/lib/features/auth/late-check.test.ts` | 모듈 시험 |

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
- PR #584 QA 권고 M1(로그아웃 처리 빼기): `kakaoDelete.ts`의 401 분기는 `late_auth_me_200_after_401…`·`after_late_check_logout_moving_to_more…`가 잡는다(확인이 늦는 동안 로그인 버튼이 보여야 함). `/more/delete`의 `unauthorized()`는 `preview_load_401…`·`code_request_401…`가 잡는다. `delete_confirm_401…`은 그 변형을 잡지 않는다(그 401은 다른 길로 끝난다). 끝 상태만 본다.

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

## WebKit

- 로컬 macOS WebKit(Playwright 1.65.2)에서는 이 폴더도 기존 시험(`more-logout`, CI WebKit 목록의 `azit-tab/tabs`)도 누르기가 `<html> intercepts pointer events`로 막혀 실패한다. 환경 문제라 WebKit 결과는 이 폴더에서 확인하지 못했다.
- 이 폴더를 CI WebKit 목록(ci.yml `web-e2e-webkit`, `tests/rules/ci-steps.test.ts`)에 더할지는 PM·frontend-dev가 정한다. Chromium e2e는 `acceptance/**/*.e2e.ts`라 따로 더할 것이 없다.

## 모호한 점

1. 계약 4를 같은 탭의 로그인으로 만들 길이 하나뿐이다. `/`는 확인 중에 로그인 버튼을 그리지 않고(1-C), 카카오 돌아온 주소(`/auth/kakao`)는 시작 확인이 끝난 뒤에 `POST /auth/kakao/login`을 보낸다(측정). 그래서 "세션이 이미 끝난 브라우저 → 다른 탭 로그아웃(401, 끝으로 봄) 알림 → 확인을 기다리던 탭이 로그인 버튼을 그림 → 그 탭에서 로그인" 순서로 만들었다.
2. 계약 3의 "401을 받은 화면은 `/`로 간다"를 다른 탭 logout 알림에도 적용하는지 계약이 말하지 않는다. 시작 확인 중인 `/seasons` 탭은 다른 탭 logout 알림 뒤에도 `/seasons`에 머물렀다(측정). 그래서 다른 탭 logout 시험은 탭 A를 `/`에서 시작한다.
