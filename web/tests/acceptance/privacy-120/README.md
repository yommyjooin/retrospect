> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #120), 2026-12-26. 상태: 구현 전.

# 인수 테스트: 개인정보 처리방침 화면과 링크 (#120)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/privacy-120.md`. 셀렉터 약속은 `helpers.ts` 머리에 있다.

실행(`web/`):

- `PW_PORT=4391 npx playwright test tests/acceptance/privacy-120 --project=chromium-390`
- `npx vitest run tests/acceptance/privacy-120`

## 원본과 견주기

- 본문 문장을 테스트에 적지 않는다. `docs/legal/privacy-policy.md`를 읽어 절 제목, 문단, 목록, 표를 화면과 견준다. 원본을 고치면 화면도 같이 바뀌어야 통과한다.
- 게시할 부분은 `# ` 제목부터 `<!-- 본문 끝 -->` 앞까지다. 표시 줄이 없으면 테스트가 멈춘다. 가로줄은 뺀다. 원본 맨 위의 "시행일:" 줄은 화면의 "시행일 …" 줄로 따로 본다.
- 원본의 시행일이 "00일"인 동안 `the_effective_date_is_filled_in` 하나가 실패한다. 게시 조건 3이다. 구현이 고칠 일이 아니다. 게시 PR이 날짜를 채우면 통과한다.
- 원본에 `[대표 확인`이 남은 글은 견주지 않는다. 화면에 그 글자가 나오면 `s09_no_placeholder_or_draft_mark_is_left`가 실패한다.

## 시험할 문장 ↔ 테스트

| 문장 | 테스트 |
|---|---|
| 1 | `page` `s01_*` |
| 2 | `page` `the_page_is_the_same_as_without_login__s02_every_api_request_cut` |
| 3 | `links` `s03_*`(웹 첫 주소 둘, 시트 둘) |
| 4 | `links` `s04_*`(웹 첫 주소, 시트) |
| 5 | `new-tab` `s05_*` |
| 6 | `new-tab` `s06_*`, `back` `back_from_a_pasted_address_*` |
| 7 | `links` `s07_*`, `back` `s07_*` |
| 8 | `page` `s08_*__{logout,account_delete}` |
| 9 | `page` `s09_*` |
| 10 | `page` `s10_*_at_{360,390}` |

## 분기표 ↔ 테스트

| 줄 | 테스트 |
|---|---|
| 로그인함, 안 함, 확인 중, 확인 실패 | `page` `the_page_is_the_same_as_without_login__{logged_in,session_check_pending,session_check_failed}`(안 함은 견주는 기준) |
| API 서버가 멈춤 | `page` `*__s02_every_api_request_cut`, `*__api_never_answers` |
| 다른 탭에서 로그아웃·계정 삭제 | `page` `s08_*` |
| 닉네임 짓기 전 | `page` `*__nickname_not_made` |
| 화면 파일을 받지 못함 | 쓰지 않는다. 0절에 화면 파일을 받지 못했을 때의 모습이 없다 |
| `#…`, 새로고침 | `page` `a_fragment_or_a_reload_shows_the_same_page` |
| 로그인 방법을 아직 모름, 둘 다 꺼짐 | `links` `s03_both_are_there_before_the_login_methods_arrive_and_when_both_are_off`(두 자리) |
| 카카오로 떠나는 중 | `links` `the_link_does_nothing_while_leaving_for_kakao` |
| 4-1에서 링크를 누름 | `new-tab` `s05_*`, `s06_*` |
| 4-1의 링크가 같은 창에서 문서를 새로 엶 | `new-tab` `the_text_stays_on_the_device_when_the_page_opens_in_the_same_window` |
| 더보기 × 세션 확인 실패 | `links` `after_a_failed_session_check_more_has_no_row_but_the_address_opens` |

## 그 밖의 규칙 ↔ 테스트

| 규칙 | 테스트 |
|---|---|
| 서버와 바깥 자원을 부르지 않음, CSP를 넓히지 않음 | `page` `the_page_asks_the_server_for_nothing_and_loads_nothing_from_outside`, `contract` `the_policy_page_widens_no_directive` |
| 본문은 원본과 같음, 제목 단계, 표 | `page` "the body is the source document" |
| 시행일에 연도를 늘 씀 | `page` `the_effective_date_keeps_its_year_in_any_year` |
| 좁은 화면에서 표 칸의 짧은 낱말이 중간에서 꺾이지 않음(PM 12-26 QA) | `page` `no_short_word_is_broken_inside_a_table_cell_at_{360,390}`. 10자 이하 낱말만 본다. 주소·메일·코드 이름은 뺀다 |
| 옆으로 밀리는 표 상자는 이름이 서로 다른 region이고 Tab과 화살표로 밀림(PM 12-26 QA) | `page` `tables_that_scroll_sideways_*_at_{360,390}` |
| 바깥 링크는 새 탭, 메일 주소는 메일 앱 | `page` `outside_links_*`. 지금 원본에는 바깥 링크가 없다. 생기면 본다 |
| ←는 기록을 쌓지 않음, 앱 밖으로 나가지 않음 | `back` 전부 |
| 새 탭이 앞 주소를 앎(방문 통계) | `new-tab` `the_new_tab_knows_it_came_from_an_invite_*` |
| 주소는 `/privacy` | `contract` `privacy_is_its_own_route_and_not_under_more`, `../flow-01c/routes.test.ts` |
| 서버 `WEB_ROUTES`에 `/privacy` | `server/tests/unit/test_client_reports_internals.py` `test_web_routes_match_the_sveltekit_routes_folder`(이미 있음) |
