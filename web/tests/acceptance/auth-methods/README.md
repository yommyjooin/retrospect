> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #649), 2026-12-21. 상태: 구현 전. 기준 커밋 3c493a8(계약), 5f2c944(모호점 반영).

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
- 다른 폴더의 가짜 API는 `GET /auth/methods`를 모른다(`401`·`404`를 준다). 2-7 4(5f2c944: `200`이 아닌 모든 응답)에 따라 웹은 둘 다 그린다. 그래서 다른 폴더의 시험은 #649 전과 같은 화면을 본다.
- `after-timeout.e2e.ts`만 `../flow-02/fake-api.ts`(초대 마당, 로그인 전)를 쓰고 `GET /auth/methods`를 `page.route`로 덮는다(남기기에서 여는 시트).
- 결과 전에는 누를 수 있는 카카오 버튼만 보인다(2-7 3, 대표 12-30 #120). 앞 규칙(결과 전에는 아무것도 없음)의 시험을 2026-12-30에 고쳤다. 카카오가 꺼진 조합에서도 카카오 버튼은 결과 전에 그려질 수 있어 감시가 세지 않는다(`expectSeenFor`). 누름과 결과의 차례는 `../landing-120/`가 본다.
- "한 번도 그려지지 않음"은 `helpers.ts`의 감시(MutationObserver, 페이지보다 먼저 심음)로 본다. 로그인 방법 부분이 DOM에 한 번이라도 생기면 `{page|dialog}:{phone|kakao|notice|none}`을 적는다. 숨긴 것도 센다.
- 결과 전 상태는 `api.hold('GET /auth/methods')`로 응답을 붙잡아 만든다. 붙잡은 동안 1초를 기다려 카카오 버튼만 있음을 본다(고정 기다림은 이 "없음을 보는 창"과 늦은 결과 뒤 1초뿐이다).
- 20초는 `page.clock`(setTimeout 계열)으로 흘린다(`auth-check-failure`와 같은 방법, 그 README 모호한 점 4).

## 구현이 맞춰야 할 공개 이름

| 무엇 | 이름 | 근거 |
|---|---|---|
| 둘 다 꺼짐 문장 | 글 정확히 "지금은 로그인할 수 없어요."(웹 첫 주소, 시트 처음 단계 같음) | 2-7 2, 대표 12-21 |
| 웹 첫 주소 버튼 | "휴대폰 번호로 로그인"(버튼, 정확히), 카카오 "카카오 로그인"/"카카오로 로그인" | flow-01c README |
| 시트 처음 단계의 번호 부분 | "휴대폰 번호로 로그인" 버튼(정확히). 처음 단계에는 번호 칸·"인증번호 받기"가 없다 | 2-7 2, flows 04-login 4-1(5f2c944) |
| 두 계정 안내 | 글 정확히 "처음 로그인한 방법으로 다시 들어와야 내 답이 보여요." | C-30a |
| 모의 API 값 바꾸기 | `src/mocks/auth-methods.ts`가 `setMockAuthMethods(value: { phone: boolean; kakao: boolean } \| null): void`를 내보낸다. `null`은 기본값 `{phone: true, kakao: true}`로 되돌린다. MSW 핸들러 `GET /auth/methods`가 이 값을 준다 | 2-7 7. 이름은 이 시험이 정했다 |

## 시험과 계약

| 파일 | 시험 | 계약 |
|---|---|---|
| `landing.e2e.ts` | `first_address_with_{both_on,phone_only,kakao_only,both_off}_shows_only_the_enabled_methods` | 2-7 2, 8 |
| | `first_address_with_both_off_shows_exactly_the_one_line_and_still_the_code_link` | 2-7 2(한 줄, 다른 동작 없음), 3(다른 부분 그대로) |
| | `first_address_draws_only_kakao_until_the_result_then_{4조합}` | 2-7 3, 8 |
| | `methods_request_goes_out_with_the_session_check_not_after_it` | 2-7 1 |
| | `both_on_result_keeps_both_buttons_once_drawn` | 2-7 8 |
| | `first_address_methods_{status_500,status_502,status_503,status_401,status_404,status_429,status_201_with_valid_body,status_203_with_valid_body,network_cut,shape_*}_shows_both_buttons_and_the_notice`(18) | 2-7 4 |
| | `first_address_methods_not_answered_in_20s_shows_both_at_20s_and_not_before` | 2-7 3 20초, 4, 5 |
| | `first_address_asks_methods_once_while_moving_inside_the_document`, `a_failed_methods_request_is_not_asked_again_in_the_same_document` | 2-7 1, 4 "다시 묻지 않는다" |
| | `the_result_is_not_kept_on_the_device_across_documents` | 2-7 1 "기기에 저장하지 않는다" |
| | `first_address_ignores_extra_keys_and_draws_by_phone_and_kakao` | 2-7 4 본문 모양(5f2c944) |
| `sheet.e2e.ts` | `login_sheet_with_{4조합}_shows_only_the_enabled_methods`(닫으면 같은 조합의 웹 첫 주소) | 2-7 2 |
| | `login_sheet_ignores_extra_keys_and_draws_by_phone_and_kakao` | 2-7 4 본문 모양 |
| | `login_sheet_with_both_off_shows_exactly_the_one_line` | 2-7 2 |
| | `open_login_sheet_draws_only_kakao_until_the_result_then_{4조합}_and_stays_open` | 2-7 3, 5, 8 |
| | `open_login_sheet_shows_both_at_20s_and_a_later_result_does_not_change_them` | 2-7 3, 4, 5 |
| | `login_sheet_methods_{18 실패}_shows_both_and_the_notice` | 2-7 4 |
| | `kakao_only_sheet_kakao_button_starts_kakao_login` | 2-7 2(켜진 버튼은 그대로 동작) |
| `after-timeout.e2e.ts` | `a_login_sheet_first_opened_after_the_20s_timeout_shows_both_even_if_a_late_result_says_off`, 반례 `a_login_sheet_opened_before_20s_with_a_result_follows_the_result` | 2-7 5(5f2c944) |
| `start.e2e.ts` | `{logged_in_seasons,logged_in_more,logged_in_first_address,logged_out_invite_yard,logged_out_seasons_new}_opened_directly_asks_methods_exactly_once`, `logged_in_seasons_asks_methods_even_while_the_session_check_is_pending` | 2-7 1(5f2c944) |
| `delete-recheck.e2e.ts` | `{phone,kakao}_account_delete_recheck_offers_{the_code,kakao}_when_methods_{both_off,kakao_only,phone_only,methods_503}`(8) | 2-7 6 |
| `mock-auth-methods.test.ts` | `defaults_to_both_true_with_exactly_two_keys`, `a_test_can_set_{phone_only,kakao_only,both_off}`, `null_returns_to_the_default`, `the_value_is_the_same_when_logged_in` | 2-7 7, auth 계약 "인증 없음" |

기존 시험 변경: `../flow-01c/landing.e2e.ts`의 `logged_out_root_calls_no_api_but_get_auth_me`, `opening_the_code_screen_still_calls_no_season_answer_or_nickname_api`는 API 목록에서 `GET /auth/methods`를 빼고 본다(2-7 1이 웹 첫 주소에서 이 요청을 보내게 했다). #649 전 구현에서도 통과한다.

## 결과 (2026-12-21, chromium-390)

- 지금 구현(5f2c944, web/src 변경 없음): 이 폴더 e2e 79개 중 33 실패, 46 통과(+ flow-01c `landing.e2e.ts` 23개 통과). 통과하는 것은 "둘 다 켜짐"과 "결과를 받지 못함" 줄, 계정 삭제 줄이다(지금 화면은 늘 둘 다 그린다). MSW 시험 6개 모두 실패(`src/mocks/auth-methods.ts` 없음).
- 버리는 사본(`/tmp`)에 2-7(5f2c944)을 따르는 참조 구현을 넣으면 e2e 102개(이 폴더 + flow-01c landing) 모두 통과.

## 변형 (버리는 사본, chromium-390)

| 변형 | 결과 |
|---|---|
| W1: 결과 전에 버튼을 그림(결과가 오면 꺼진 것을 숨김) | 13개 실패. `*_draws_no_*_until_the_result_*`(8), 20초 2개, 감시가 깜박임을 잡은 `first_address_with_{phone_only,kakao_only,both_off}_*`(3) |
| W2: 결과를 받지 못하면 둘 다 숨김 | 41개 실패. 실패 24개 줄, 20초 2개, 다시 묻지 않음, 기기 저장, 그리고 flow-01c `landing.e2e.ts`(가짜가 401을 주므로) |
| W3: 본문 모양을 보지 않고 값을 씀(본문이 null일 때만 실패로 봄) | 12개 실패(`shape_*` 줄, 웹 첫 주소·시트 각 6). `shape_string_values`(`"false"`는 참으로 읽혀 둘 다 보임)는 이 변형에서 통과해서 `shape_empty_string_values`를 더했다 |
| W4(5f2c944): `200`이 아닌 2xx도 결과로 씀 | 4개 실패(`status_201_with_valid_body`, `status_203_with_valid_body`, 웹 첫 주소·시트) |
| W5(5f2c944): 다른 키가 있으면 모양이 다름으로 봄 | 2개 실패(`*_ignores_extra_keys_*`) |
| W6(5f2c944): 20초 뒤 온 결과도 씀 | 3개 실패(`a_login_sheet_first_opened_after_the_20s_timeout_*`, 20초 시험 둘) |

## 모호한 점

5f2c944가 처음 낸 모호점 1–6을 풀었다(시트 처음 단계는 4-1 버튼, `200`이 아닌 모든 응답과 다른 키 무시, 결과 전 안내·꺼짐 문장도 없음, 20초 뒤 고정, 어느 주소든 시작할 때 한 번). 남은 것:

1. 로그아웃·다른 탭 로그인처럼 문서를 새로 열지 않는 화면 바뀜 뒤에도 다시 묻지 않는지는 시험하지 않았다(1 "문서 하나에서 한 번"으로 읽는다).
