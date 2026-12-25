> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #671, #787), 2026-12-26. 상태: 구현됨. 모든 시험이 통과해야 한다.

# 인수 테스트: 방문 분석 비콘이 싣는 경로

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 이슈 #787과 PM 확정 규칙(12-26 2차: 싣는 곳은 웹 첫 주소 화면과 `/privacy`뿐. 4차: 목록 밖에 있었던 적이 있는 탭에서는 싣지 않는다), `docs/ops/analytics.md` "방식", `docs/architecture/web-client-rules.md` 1-2 "측정 요청", `docs/design/flows/01-entry.md` 1-C(로그인 끝 → 시즌 탭 + 토스트, 뒤로 → `/` 앞 페이지), `11-azit-diary.md`(다이어리 화면 순서 5, "다시 부르기").

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx vitest run tests/acceptance/analytics` | 경로 목록과 모든 라우트 |
| `npx playwright test tests/acceptance/analytics --project=chromium-390 --workers=4 --fully-parallel` | 실제 이동 |

## 방식

- 실어도 되는 경로는 `routes.ts`의 `ALLOWED_PATHS`에 있다. 줄을 더하는 것은 "이 주소를 밖으로 보내도 된다"는 결정이다.
- `routes.ts`는 `web/src/routes`의 폴더 이름만 읽는다. 새 라우트는 저절로 시험에 든다. 매개변수가 있으면 늘 막힌다. 고정 경로도 목록에 없으면 막힌다.
- 가짜 비콘은 load와 탭 숨김 때 `location.pathname`과 `document.referrer`를 `sessionStorage`에 적는다. 문서를 떠날 때 브라우저가 내는 `visibilitychange`도 적는다. 네트워크로 보내지 않는다. Cloudflare 주소로 가는 요청은 모두 가로챈다.
- 앱 안 기록의 뒤로·앞으로 가기는 앱 코드가 돌기 전에 주소가 먼저 바뀐다. 그 상태로 문서를 떠나거나 늦은 비콘 파일이 돌면 비콘이 바뀐 주소를 보고한다. 새로고침하거나 같은 주소를 새로 열어도 앞의 앱 안 기록은 새 문서와 이어진 채 남는다. 그래서 문서가 열린 방법이 아니라 탭의 표시로 막는다.
- 둘째 방어는 탭의 표시를 지운 상태에서 본다(`forgetTabOnNextDocument`). 어느 방어가 막았는지는 가르지 않고, 새지 않는지만 본다.
- 로그인 토스트는 나타날 때마다 경로를 탭에 적는다(`watchToast`). 잠깐 떴다 사라진 것도 센다.
- 비콘 스크립트가 문서에 들어온 순간 로그인 버튼이 보이는지 `MutationObserver`로 적는다(`screenAtBeacon`).

## 명세와 테스트

| 명세 | 테스트 |
|---|---|
| `/`는 로그인 화면이 보인 뒤에만 싣는다(세션 확인 중 아님) | `logged_out_person_gets_the_beacon_only_after_the_login_screen_is_shown` |
| 로그인한 사람의 `/`에서는 싣지 않는다. 문서를 새로 열지 않는다 | `logged_in_person_moves_on_in_the_same_document_without_the_beacon` |
| 세션 확인 실패 때는 로그인 화면이 보여도 싣지 않는다 | `session_check_*_shows_the_login_screen_without_the_beacon` |
| `/privacy`는 싣는다 | `privacy_path_loads_the_beacon`(경로 규칙만) |
| 매개변수가 든 라우트는 하나도 들지 않는다(새 라우트 포함) | `the_route_reader_finds_the_routes_known_to_carry_a_value`, `no_route_with_a_parameter_ever_loads_the_beacon` |
| 그 밖의 모든 경로에서 싣지 않는다(로그인 전·뒤) | `logged_out_document_*`·`logged_in_document_*_does_not_load_the_beacon`, `every_fixed_route_outside_the_list_does_not_load_the_beacon`, `path_*_does_not_load_the_beacon`, `any_extra_segment_below_a_listed_path_does_not_load_the_beacon` |
| 끝 `/`·대소문자가 달라도 새지 않는다 | 라우트 시험이 네 모양을 함께 본다, `*_azit_upper_case_*`, `*_azit_trailing_slash_*` |
| 목록 밖에 있던 문서는 `/`에 와도 싣지 않는다 | `document_that_was_an_invite_yard_does_not_load_the_beacon_on_the_first_address`, `login_screen_after_logging_out_does_not_load_the_beacon`, `logged_out_document_*`(`/`로 옮겨지는 라우트) |
| 우리 출처의 앞 문서가 목록 밖이면 싣지 않는다. 다른 사이트는 막지 않는다 | `document_opened_from_an_invite_document_does_not_load_the_beacon`, `first_address_in_a_noopener_tab_opened_from_*`(탭의 표시가 없는 새 탭), `document_opened_from_the_first_address_loads_the_beacon_again`, `visit_from_another_site_loads_the_beacon` |
| 비콘 문서에서 링크·goto → 새 문서 | `link_from_the_first_address_to_*`, `link_pressed_before_the_beacon_file_arrives_also_opens_a_new_document`, `invite-leak.e2e.ts` |
| 비콘 문서에서 로그인 → 시즌 탭 + 토스트, 뒤로는 `/` 앞 페이지 | `logging_in_opens_the_season_tab_in_a_new_document_with_its_toast`, `browser_back_after_logging_in_goes_to_the_page_before_the_first_address` |
| 목록 안에만 있던 탭의 새로고침: 싣는지는 정하지 않았다. 새지 않는다 | `reload_in_a_tab_that_stayed_on_the_first_address_reports_only_that_address` |
| 목록 밖에 갔다 돌아온 `/`에서는 싣지 않는다 | `first_address_reached_from_the_yard_by_*`, `first_address_after_cancelling_kakao_does_not_load_the_beacon`, `login_screen_after_logging_out_does_not_load_the_beacon` |
| 다른 새 탭의 `/`에서는 싣는다 | `another_new_tab_still_loads_the_beacon` |
| 같은 주소를 새로 연 뒤의 뒤로(비콘 파일이 제때·늦게) | `same_address_opened_anew_by_*` |
| 표시에 주소·코드·닉네임이 없다. sessionStorage를 못 쓰면 싣지 않는다 | `the_mark_kept_in_the_tab_holds_no_address_code_or_nickname`, `first_address_does_not_load_the_beacon_when_session_storage_blocks_*` |
| 둘째 방어(표시가 사라졌을 때) | `back_to_the_yard_opens_a_new_document_and_reports_only_the_first_address`, `beacon_file_arriving_after_back_while_the_yard_document_is_slow_reports_nothing` |
| 새로고침 뒤 같은 기록의 뒤로·앞으로 | `back_to_the_yard_after_a_reload_keeps_the_history_order_without_the_beacon` |
| 앞 이동이 끝나기 전의 뒤로 | `second_back_while_the_first_is_still_moving_reaches_the_yard_without_the_beacon` |
| 비콘 파일이 늦고 다음 문서가 느릴 때 | `beacon_file_arriving_after_back_…`, `beacon_file_arriving_after_a_link_…` |
| 로그인 토스트는 다음 문서에서 한 번만 | `toast_is_shown_once_and_not_again_after_a_reload`, `…_after_moving_to_other_tabs`, `…_when_the_season_tab_is_opened_anew`, `toast_does_not_come_late_on_another_screen_when_the_next_document_failed_to_open` |
| `/` 안의 화면 이동은 앱 안 이동 그대로 | `screens_on_the_first_address_open_and_close_in_the_same_document` |
| 시즌 탭·아지트·다이어리·더보기 이동은 앱 안 이동 그대로 | `tabs_rooms_and_seasons_never_open_a_new_document_or_load_the_beacon` |
| 다이어리 스크롤 자리, 다시 부르지 않기 | `*_to_the_diary_list_keeps_its_scroll_place_and_does_not_ask_again` |
| 쿼리·해시·`Referer` | `the_beacon_request_carries_no_path_query_or_hash_of_the_page` |
| CSP를 넓히지 않는다, `Referrer-Policy: same-origin` | `tests/rules/csp-config.test.ts`, `tests/rules/build-output.test.ts`(이미 있음) |

## 아직 보지 않는 것

- `/` ↔ `/privacy` 앱 안 이동과 `/privacy` 문서의 비콘: 라우트가 아직 없다. #120 머지 뒤 더함.
- `/`의 다른 모양(끝 `/`, 대소문자)에서 싣는지: 정하지 않았다. 새지 않는 것만 본다.
- 마당에서 브라우저 뒤로 → 코드 화면에 직전 코드가 남는지(#277, `flow-01c/guest-back.e2e.ts`): 그 시험은 비콘 없이 돈다. 비콘이 돌면 마당이 새 문서라 값이 남지 않을 수 있다. PM에게 물었다.

## 옛 시험에서 바꾼 것 (#787)

- `invite-leak.e2e.ts`: 가짜 비콘을 `helpers.ts`로 옮겼다. 옛 가짜는 보고를 Cloudflare 주소로 보내, 문서를 떠날 때의 요청을 가로채지 못할 수 있었다. 고정 기다림 둘을 뺐다. 끼워 넣은 링크 대신 실제 코드 입력(goto)으로 마당에 간다. 링크 이동은 `allowlist.e2e.ts`가 본다.
