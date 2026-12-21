> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #649), 2026-12-21. 상태: 구현 전. 기준 커밋 3c493a8(계약).

# 인수 테스트: 로그인 방법 켜짐 (`GET /auth/methods`, #649)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/architecture/web-client-auth.md` 2-7 "로그인 방법 켜짐" 1–8, `docs/architecture/contracts/auth.md` "`GET /auth/methods`". 시트 처음 단계의 모양은 `docs/design/flows/04-login.md` 화면 순서 1(4-1). 서버 쪽 인수 테스트는 `server/tests/acceptance/test_auth_methods*.py`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4189 npx playwright test tests/acceptance/auth-methods --project=chromium-390` | 이 폴더 e2e |
| `npx vitest run tests/acceptance/auth-methods` | 모의 API(MSW) 시험(`mock-auth-methods.test.ts`, Node) |

## 가짜 서버

- `../flow-01c/fake-api.ts`의 `installApi`(context.route)를 그대로 쓴다. `GET /auth/methods`만 `api.on`(응답)과 `api.hold`(붙잡기)로 더한다. 그 폴더의 파일은 고치지 않는다.
- 다른 폴더의 가짜 API는 `GET /auth/methods`를 모른다(`401`·`404`를 준다). 2-7 4에 따라 웹은 이것을 "결과를 받지 못함"으로 보고 둘 다 그린다. 그래서 다른 폴더의 시험은 #649 전과 같은 화면을 본다(모호한 점 2).
- "한 번도 그려지지 않음"은 `helpers.ts`의 감시(MutationObserver, 페이지보다 먼저 심음)로 본다. 로그인 방법 부분이 DOM에 한 번이라도 생기면 `{page|dialog}:{phone|kakao|notice|none}`을 적는다. 숨긴 것도 센다.
- 결과 전 상태는 `api.hold('GET /auth/methods')`로 응답을 붙잡아 만든다. 붙잡은 동안 1초를 기다려 버튼이 없음을 본다(고정 기다림은 이 "없음을 보는 창"과 늦은 결과 뒤 1초뿐이다).
- 20초는 `page.clock`(setTimeout 계열)으로 흘린다(`auth-check-failure`와 같은 방법, 그 README 모호한 점 4).

## 구현이 맞춰야 할 공개 이름

| 무엇 | 이름 | 근거 |
|---|---|---|
| 둘 다 꺼짐 문장 | 글 정확히 "지금은 로그인할 수 없어요."(웹 첫 주소, 시트 처음 단계 같음) | 2-7 2, 대표 12-21 |
| 웹 첫 주소 버튼 | "휴대폰 번호로 로그인"(버튼, 정확히), 카카오 "카카오 로그인"/"카카오로 로그인" | flow-01c README |
| 시트 처음 단계의 번호 부분 | "휴대폰 번호로 로그인" 버튼, 또는 번호 칸(`type="tel"`/`autocomplete="tel"`, 라벨 "휴대폰 번호")·"인증번호 받기…" 버튼 | 2-7 2, flows 04-login 4-1(모호한 점 1) |
| 두 계정 안내 | 글 정확히 "처음 로그인한 방법으로 다시 들어와야 내 답이 보여요." | C-30a |
| 모의 API 값 바꾸기 | `src/mocks/auth-methods.ts`가 `setMockAuthMethods(value: { phone: boolean; kakao: boolean } \| null): void`를 내보낸다. `null`은 기본값 `{phone: true, kakao: true}`로 되돌린다. MSW 핸들러 `GET /auth/methods`가 이 값을 준다 | 2-7 7. 이름은 이 시험이 정했다 |

## 시험과 계약

| 파일 | 시험 | 계약 |
|---|---|---|
| `landing.e2e.ts` | `first_address_with_{both_on,phone_only,kakao_only,both_off}_shows_only_the_enabled_methods` | 2-7 2, 8 |
| | `first_address_with_both_off_shows_exactly_the_one_line_and_still_the_code_link` | 2-7 2(한 줄, 다른 동작 없음), 3(다른 부분 그대로) |
| | `first_address_draws_no_login_button_until_the_result_then_{4조합}` | 2-7 3, 8 |
| | `methods_request_goes_out_with_the_session_check_not_after_it` | 2-7 1 |
| | `both_on_result_keeps_both_buttons_once_drawn` | 2-7 8 |
| | `first_address_methods_{status_500,status_502,status_503,network_cut,shape_*}_shows_both_buttons_and_the_notice`(13) | 2-7 4 |
| | `first_address_methods_not_answered_in_20s_shows_both_at_20s_and_not_before` | 2-7 3 20초, 4, 5 |
| | `first_address_asks_methods_once_while_moving_inside_the_document`, `a_failed_methods_request_is_not_asked_again_in_the_same_document` | 2-7 1, 4 "다시 묻지 않는다" |
| | `the_result_is_not_kept_on_the_device_across_documents` | 2-7 1 "기기에 저장하지 않는다" |
| `sheet.e2e.ts` | `login_sheet_with_{4조합}_shows_only_the_enabled_methods`(닫으면 같은 조합의 웹 첫 주소) | 2-7 2 |
| | `login_sheet_with_both_off_shows_exactly_the_one_line` | 2-7 2 |
| | `open_login_sheet_draws_no_method_until_the_result_then_{4조합}_and_stays_open` | 2-7 3, 5, 8 |
| | `open_login_sheet_shows_both_at_20s_and_a_later_result_does_not_change_them` | 2-7 3, 4, 5 |
| | `login_sheet_methods_{13 실패}_shows_both_and_the_notice` | 2-7 4 |
| | `kakao_only_sheet_kakao_button_starts_kakao_login` | 2-7 2(켜진 버튼은 그대로 동작) |
| `delete-recheck.e2e.ts` | `{phone,kakao}_account_delete_recheck_offers_{the_code,kakao}_when_methods_{both_off,kakao_only,phone_only,methods_503}`(8) | 2-7 6 |
| `mock-auth-methods.test.ts` | `defaults_to_both_true_with_exactly_two_keys`, `a_test_can_set_{phone_only,kakao_only,both_off}`, `null_returns_to_the_default`, `the_value_is_the_same_when_logged_in` | 2-7 7, auth 계약 "인증 없음" |

기존 시험 변경: `../flow-01c/landing.e2e.ts`의 `logged_out_root_calls_no_api_but_get_auth_me`, `opening_the_code_screen_still_calls_no_season_answer_or_nickname_api`는 API 목록에서 `GET /auth/methods`를 빼고 본다(2-7 1이 웹 첫 주소에서 이 요청을 보내게 했다). #649 전 구현에서도 통과한다.

## 결과 (2026-12-21, chromium-390)

- 지금 구현(3c493a8): 이 폴더 e2e 59개 중 23 실패, 36 통과(+ flow-01c `landing.e2e.ts` 23개 통과). 통과하는 것은 "둘 다 켜짐"과 "결과를 받지 못함" 줄, 계정 삭제 줄이다(지금 화면은 늘 둘 다 그린다). MSW 시험 6개 모두 실패(`src/mocks/auth-methods.ts` 없음).
- 버리는 사본(`/tmp`)에 2-7을 따르는 참조 구현을 넣으면 e2e 82개(이 폴더 + flow-01c landing) 모두 통과(`shape_empty_string_values` 2개는 더한 뒤 따로 돌림).

## 변형 (버리는 사본, chromium-390)

| 변형 | 결과 |
|---|---|
| W1: 결과 전에 버튼을 그림(결과가 오면 꺼진 것을 숨김) | 13개 실패. `*_draws_no_*_until_the_result_*`(8), 20초 2개, 감시가 깜박임을 잡은 `first_address_with_{phone_only,kakao_only,both_off}_*`(3) |
| W2: 결과를 받지 못하면 둘 다 숨김 | 41개 실패. 실패 24개 줄, 20초 2개, 다시 묻지 않음, 기기 저장, 그리고 flow-01c `landing.e2e.ts`(가짜가 401을 주므로) |
| W3: 본문 모양을 보지 않고 값을 씀(본문이 null일 때만 실패로 봄) | 12개 실패(`shape_*` 줄, 웹 첫 주소·시트 각 6). `shape_string_values`(`"false"`는 참으로 읽혀 둘 다 보임)는 이 변형에서 통과해서 `shape_empty_string_values`를 더했다 |

## 모호한 점

1. 시트 처음 단계의 번호 부분: 2-7 2는 "시트의 번호 칸과 '인증번호 받기'"라고 쓰지만, flows 04-login 화면 순서 1(4-1)과 기존 시험(`read-sheet-login/sheet.e2e.ts`)은 처음 단계에 "휴대폰 번호로 로그인" 버튼을 둔다(번호 칸은 4-2). 시험은 둘 다 받는다(`phonePart`). 제안: 2-7 2를 "시트의 '휴대폰 번호로 로그인'(4-1)"로 고친다.
2. `4xx`(예: `401`, `404`)는 2-7 4 "결과를 받지 못함"의 목록에 없다. `401 {"error": ...}`는 "본문 모양이 다름"으로 읽어 둘 다 그린다고 보았다(다른 폴더 가짜 API가 이 응답을 준다). 시험하지 않았다. 제안: 4 목록에 "그 밖의 `200`이 아닌 응답"을 넣는다.
3. 키가 더 있는 본문(`{"phone": true, "kakao": false, "x": 1}`)이 "모양이 다름"인지 정하지 않았다. 시험하지 않았다.
4. 결과 전 두 계정 안내 한 줄: 3은 "버튼"만 말한다. 2 "둘 다 켜졌을 때만 그린다"와 8 "깜박임 없음"을 합쳐, 결과 전에는 그리지 않는다고 보고 감시에 넣었다.
5. 결과가 늦게 와도 "아직 버튼을 그리지 않은 자리에만 쓴다"(5): 20초 뒤 둘 다 그린 다음 온 결과는 아무것도 바꾸지 않는다고 시험했다. 한 화면에 이미 그린 자리와 아직 안 그린 자리가 섞이는 경우(예: 20초 뒤 다른 화면을 처음 열 때 늦은 결과를 쓰는지)는 시험하지 않았다.
6. 로그인한 사람의 문서(예: `/seasons`로 바로 엶)도 `GET /auth/methods`를 보내는지(1 "앱이 시작할 때")는 시험하지 않았다. 웹 첫 주소·시트에서 한 문서에 정확히 한 번만 본다.
