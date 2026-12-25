> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #671, #787), 2026-12-26. 상태: #787 구현 전(실패가 정상).

# 인수 테스트: 방문 분석 비콘이 싣는 경로

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 이슈 #787과 PM 확정 규칙(12-26), `docs/ops/analytics.md` "방식", `docs/architecture/web-client-rules.md` 1-2 "측정 요청", `docs/design/flows/11-azit-diary.md`(다이어리 화면 순서 5, "얼굴 누르기 → 아지트" 표 "이동", "마당 ←" 표 "브라우저 뒤로 가기").

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx vitest run tests/acceptance/analytics` | 경로 목록과 모든 라우트 |
| `npx playwright test tests/acceptance/analytics --project=chromium-390 --workers=4 --fully-parallel` | 실제 이동 |

## 방식

- 실어도 되는 경로는 `routes.ts`의 `ALLOWED_PATHS`에 있다. 줄을 더하는 것은 "이 주소를 밖으로 보내도 된다"는 결정이다.
- `routes.ts`는 `web/src/routes`의 폴더 이름만 읽는다. 새 라우트는 저절로 시험에 든다. 매개변수가 있으면 늘 막힌다. 고정 경로도 목록에 없으면 막힌다.
- 가짜 비콘은 load와 탭 숨김 때 `location.pathname`과 `document.referrer`를 `sessionStorage`에 적는다. 문서를 떠날 때 브라우저가 내는 `visibilitychange`도 적는다. 네트워크로 보내지 않는다. Cloudflare 주소로 가는 요청은 모두 가로챈다.
- 뒤로·앞으로 가기는 앱 코드가 돌기 전에 주소가 먼저 바뀐다. 그 상태로 문서를 떠나면 비콘이 바뀐 주소를 보고한다. 이 보고도 시험이 잡는다.
- 가짜 API의 `page.clock`은 `performance.getEntriesByType('navigation')`도 비운다. 이 값에 기대는 구현은 여기서 확인할 수 없다.

## 명세와 테스트

| 명세 | 테스트 |
|---|---|
| 목록에 있는 문서에서만 싣는다 | `listed_path_*_loads_the_beacon`, `document_*_loads_the_beacon` |
| 매개변수가 든 라우트는 하나도 들지 않는다(새 라우트 포함) | `the_route_reader_finds_the_routes_known_to_carry_a_value`, `no_route_with_a_parameter_ever_loads_the_beacon`, `document_*_does_not_load_the_beacon` |
| 목록에 없는 고정 경로·모르는 경로 | `every_fixed_route_outside_the_list_does_not_load_the_beacon`, `path_*_does_not_load_the_beacon`, `any_extra_segment_below_a_listed_path_does_not_load_the_beacon` |
| 끝 `/`·대소문자가 달라도 새지 않는다 | 위 두 줄의 시험이 네 모양을 함께 본다, `*_azit_upper_case_*`, `*_azit_trailing_slash_*` |
| 앞 문서가 목록에 없으면 싣지 않는다 | `a_listed_document_opened_from_a_document_with_a_nickname_does_not_load_the_beacon`. 반대쪽: `a_listed_document_opened_from_a_listed_document_loads_the_beacon` |
| 비콘 문서에서 링크 | `link_to_*_opens_a_new_document_without_the_beacon`, `link_pressed_before_the_beacon_file_arrives_also_opens_a_new_document` |
| 비콘 문서에서 goto | `entering_an_invite_code_on_the_first_address_opens_the_yard_in_a_new_document_without_the_beacon` |
| 비콘 문서에서 뒤로·앞으로 | `browser_back_to_a_nickname_path_opens_a_new_document_and_keeps_the_history_order`, `browser_forward_to_a_nickname_path_opens_a_new_document` |
| 앞 이동이 끝나기 전에 다시 이동 | `browser_back_…`·`link_to_a_nickname_path_while_another_move_is_still_loading_opens_a_new_document` |
| 비콘이 없는 문서는 앱 안 이동 그대로 | `a_document_without_the_beacon_keeps_moving_inside_the_app` |
| 목록 안 이동은 앱 안 이동 그대로 | `moving_between_listed_paths_stays_in_the_app` |
| 돌아오는 곳이 같다 | `back_arrow_…`·`browser_back_from_a_room_opened_on_my_azit_returns_to_my_azit`, `…_from_a_diary_season_card_returns_to_the_list`, `…_keeps_the_scroll_place_of_the_list` |
| 쿼리·해시·`Referer` | `the_beacon_request_carries_no_path_query_or_hash_of_the_page` |
| CSP를 넓히지 않는다, `Referrer-Policy: same-origin` | `tests/rules/csp-config.test.ts`, `tests/rules/build-output.test.ts`(이미 있음) |

## 옛 시험에서 바꾼 것 (#787)

- `invite-leak.e2e.ts`: 가짜 비콘을 `helpers.ts`로 옮겼다. 옛 가짜는 보고를 Cloudflare 주소로 보내, 문서를 떠날 때의 요청을 가로채지 못할 수 있었다. 고정 기다림 둘을 뺐다. 끼워 넣은 링크 대신 실제 코드 입력(goto)으로 마당에 간다. 링크 이동은 `allowlist.e2e.ts`가 본다.
