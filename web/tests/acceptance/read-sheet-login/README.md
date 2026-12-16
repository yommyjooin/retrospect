> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #262), 2026-12-15. 상태: 구현 전(링크가 보여야 하는 테스트는 지금 실패한다).

# 인수 테스트: 공개 후 읽기 시트의 로그인 버튼 (#262, 자리·모양 #459)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/01-entry.md` 1-C "공개 후 읽기 시트의 로그인 링크" 두 표, `07-after-reveal.md` "함께하지 않은 사람의 읽기 시트"(로그인 링크·닫힌 시즌 줄), `04-login.md` 들어오는 길·화면 순서 1·4·5·"카카오 로그인" 돌아갈 곳 표. 문구: `docs/content/season-tab-copy.md` 6·7·8절, `kakao-login-copy.md` 1-D. 계약: `contracts/auth.md`(새 계약 없음).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/read-sheet-login --project=chromium-390 --project=chromium-360 --workers 2` | 이 폴더 e2e |

- CI 목록(`ci.yml` `playwright test --list` 단계, `tests/rules/ci-steps.test.ts`)에 `link`, `sheet`, `after-login`, `kakao-leave`(#402) 네 파일이 있다.

## 테스트 방식

- 흐름 03 ①의 가짜 API(`../flow-03/fake-api.ts`, `page.route`, 시계 NOW = 12-26 낮, 공개 12-25 19:00)를 그대로 쓴다. `helpers.ts` `installReadSheetApi`가 덮어쓰기(`api.on`)로 로그인(`/auth/otp/*`, `/auth/kakao/*`), 처음 짓기(`POST /me/profile`), `GET /auth/me`(user 키 셋), 닫힌 시즌(`InviteSeason.closed: true`)을 더한다.
- 처음 온 사람으로 시작한다(`loggedIn: false`). 로그인을 마치면 옵션의 계정이 된다: 함께한 사람(털실, `standardSeeds`), 시즌 주인(`viewerIsOwner`), 다른 계정(이 시즌에 답 없음), 새 계정(`isNewUser`, 닉네임 없음).
- 연출을 봤는지는 `revealSeenAt`(`SEEN_AT` / `null`)로 고른다. 연출이 열린 것은 "건너뛰기" 버튼으로 본다.
- "토스트 없음"은 `watchLoginToast`로 본다. 페이지보다 먼저 감시를 심어, 새로고침·주소 이동을 지나도 "로그인했어요"가 상태 알림에 나타난 횟수를 센다.
- 카카오: `authorize_url`은 같은 출처 `/auth/kakao?code&state`다(flow-01c와 같은 방법).

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| 로그인 버튼(#459) | 읽기 시트 안 **버튼**(링크 아님), 이름 정확히 "이미 답을 남겼다면 로그인, 로그인 시트 열기". 보이는 글 정확히 "이미 답을 남겼다면 로그인". 밑줄 없음. 면(요소·자손·`::before/::after` 바탕) 중 주황(색상 15–40°)이 있고, 글쓰기 머리 "남기기"의 주황과 같은 색. 높이 48px 이상 | copy 6-B·8-A, read-sheet-459-460-copy 5, 1-C 모양(12-16 대표 "주황색으로") |
| 버튼 자리(#459) | 시트 맨 아래 가운데: 버튼 아래 끝이 시트가 보이는 아래 끝에서 48px 안, 가로 가운데 ±2px. 세로로 스크롤되는 시트 영역 밖(그 안에 없음), 끝까지 스크롤해도 자리 ±1px 그대로·덮이지 않음, 끝까지 내리면 맨 아래 공개일 질문 글은 버튼 위. [질문]·[함께한 사람] 두 칸 모두 같은 자리. 닫힌 시즌도 같음 | 1-C 자리·두 칸·겹침·닫힌 시즌, ❓Q1-459a A |
| 로그인 시트를 닫고 돌아옴(#459) | 같은 칸, 같은 스크롤 자리, 버튼 같은 자리 | 1-C |
| 로그인 시트 | 읽기 시트가 아닌 `dialog`. 글 "로그인"(제목), "로그인하면 내가 남긴 답과 시즌이 이어져요.", 두 계정 안내, 버튼 "휴대폰 번호로 로그인"·카카오. 번호 칸 없음(4-1부터). "나중에" 없음, 남기기 한 줄 없음. 닫기 "닫기" | copy 7-A·7-a, 04 화면 순서 1 |
| 로그인 뒤 | 주소 `/i/{code}`(정규형이 같은 코드). 토스트 `role="status"` 정확히 "로그인했어요". 연출은 "건너뛰기". 주인 "관리". 함께한 사람 트리 "트리: 모두의 답 읽기", 함께하지 않은 사람 "트리: 질문 보기" | 1-C 두 번째 표, flow-03 README |
| 새 계정 | "닉네임" 칸 + "이 이름으로 시작하기"("이 이름으로 남기기" 없음) | 1-C, Q4-7 |

## 모호한 점

1. 로그인 뒤 읽기 시트를 닫고 마당만 보일지, 읽기 시트를 다시 열어 둘지 명세가 말하지 않는다. 테스트는 시트가 열려 있든 아니든 "링크가 없다"와 "마당 트리가 있다"만 본다.
2. 닫힌 시즌의 맨 위 한 줄(닫힌 시즌 문장 또는 없음, content-writer)이 정해지지 않았다. 링크가 모든 질문 글 앞에 있는지만 본다.
3. 링크와 [질문 | 함께한 사람] 칸·시트 제목의 위아래는 정해지지 않았다. 보지 않는다. [함께한 사람] 칸에서 링크를 보일지도 보지 않는다.

## #459 판(test-designer, 2026-12-16)

12-16 대표(#459) "'이미 답을 남겼다면 로그인' 버튼을 맨 아래 가운데로 옮겨주고, 주황색으로". 누가 보나·언제·누르면·로그인 끝은 그대로라 `sheet.e2e.ts`·`after-login.e2e.ts`·`kakao-leave.e2e.ts`는 바꾸지 않았다(`loginLink`는 버튼이든 링크든 찾는다). `link.e2e.ts`만 바꿨다(acceptance-change):

| 앞 판 | 지금 | 이유 |
|---|---|---|
| `the_login_link_is_an_underlined_text_link` | `the_login_entry_is_a_button_not_a_link`, `the_login_button_is_not_an_underlined_text_link`, `the_login_button_is_filled_orange`, `the_login_button_has_the_same_fill_as_the_writer_leave_button` | 모양: 주 버튼(주황) |
| `the_link_sits_right_below_the_top_line_and_above_the_questions`, `nothing_else_stands_between_the_top_line_and_the_link` | `the_login_button_sits_at_the_bottom_center_of_the_read_sheet`, `…_is_seen_without_scrolling_and_nothing_covers_it`, `…_is_outside_the_scrolling_area`, `…_stays_put_while_the_sheet_content_scrolls_to_the_end`, `the_last_question_card_can_scroll_clear_of_the_login_button`, `…_is_on_the_people_tab_too_at_the_same_place` | 자리: 맨 아래 가운데 고정, 두 칸 |
| `closed_season_guest_read_sheet_has_the_link_at_the_top` | `closed_season_guest_read_sheet_has_the_button_at_the_bottom_center` | 닫힌 시즌 자리도 같음 |
| 이름의 `link` | `button` | 나머지 테스트는 단언 그대로(로그인한 사람의 시트는 [함께한 사람] 칸도 본다) |
| (없음) | `closing_the_login_sheet_opened_on_the_people_tab_keeps_that_tab_and_the_button_at_the_bottom`, `closing_the_login_sheet_keeps_the_scroll_position_of_the_read_sheet` | 1-C "로그인 시트를 닫고 돌아옴" |

내용을 길게 하려고 흐름 03 가짜 API의 `extraRevealQuestions`로 공개일 질문 열둘을 더 둔다(함께하지 않은 사람도 공개일 질문 문장을 본다).

#459 모호한 점:

1. "시트 아래쪽에 붙음"의 여백: designer 몫이라 버튼 아래 끝과 시트가 보이는 아래 끝 사이 48px 안만 본다.
2. "주황": 토큰 이름을 보지 않고 칠한 색의 색상 각도(15–40°)와 "남기기"와 같은 색으로 본다. 테마가 바뀌어 `--cta`가 노랑(약 45°)이 되면 첫 검사는 실패한다(대표 원문이 "주황").
3. 스크롤 영역은 시트 안에서 세로로 넘치는 가장 큰 요소(`overflow-y: auto|scroll`)로 찾는다. 스크롤을 시트 밖(문서)에 두면 이 검사는 실패한다(`system.md` 시트 규칙은 시트 안 스크롤).

## `kakao-leave.e2e.ts` (#402, 2026-12-15)

남기기 → 카카오 로그인 → 돌아옴 뒤에 쓰던 글이 남겨지는지 본다. 명세: `04-login.md` 화면 순서 5(로그인을 연 동작을 마저 한다), "카카오 로그인" 화면 순서 2·7과 돌아갈 곳 표 첫 세 줄, `07-after-reveal.md` "로그인한 함께하지 않은 사람"(하나 남기면 바로 연출).

| 테스트 | 가짜 API | 보는 것 |
|---|---|---|
| `guest_leaves_before_reveal_with_kakao_…` | 흐름 01(공개 전) + 카카오 덮어쓰기 | `POST /invites/{code}/answers` 하나(쓴 글), 토스트 "남겼어요", 그 마당 |
| `outsider_who_saw_the_reveal_leaves_with_kakao_…` | 흐름 03(공개 후), 답 없는 털실, 연출 본 기록 있음 | 같은 질문·쓴 글로 남기기 하나, 토스트 "남겼어요", 그 마당 |
| `outsider_who_has_not_seen_the_reveal_leaves_with_kakao_…` | 위, 연출 본 기록 없음 | 남기기 하나, 그 뒤 연출("건너뛰기"). 연출 중에는 "남겼어요"가 한 번도 없고, 끝 장면 "나중에…"를 고른 뒤 보인다(04 화면 순서 5 토스트, QA 1차 권고) |
| `new_kakao_account_from_leave_…` | 위, 새 계정 | 닉네임 짓기 주 버튼 "이 이름으로 남기기"(시작하기 아님), 짓기 전에는 남기지 않음, 지은 뒤 남기기 하나 |
| `control_outsider_…_phone_login_…` | 공개 후, 번호 로그인 | 비교용: 같은 경로를 번호로 하면 남겨진다 |
| `kakao_leave_before_reveal_on_a_question_this_account_already_answered_…` | 흐름 01 + 카카오, 로그인하면 첫 질문에 이 계정의 답이 생김 | 아래 "같은 질문" 기대 |
| `control_phone_leave_before_reveal_on_a_question_this_account_already_answered_…` | 위, 번호 로그인 | 비교용: 같은 기대 |
| `kakao_leave_after_reveal_on_a_question_this_account_already_answered_…` | 흐름 03, 함께한 사람(털실, 질문 0에 답), 연출 본 기록 있음 | 아래 "같은 질문" 기대 |
| `control_phone_leave_after_reveal_on_a_question_this_account_already_answered_…` | 위, 번호 로그인 | 비교용: 같은 기대 |
| `participant_who_has_not_seen_the_reveal_leaves_a_new_question_with_kakao_…` | 흐름 03, 함께한 사람, 연출 본 기록 없음, 답 없는 질문 2에 씀 | 연출("건너뛰기")이 보일 때 남기기 요청이 이미 갔다(04 돌아갈 곳 둘째 줄 "남긴 뒤 바로 연출"), PATCH 없음. 연출 중에는 "남겼어요"가 한 번도 없고, 끝 장면 "나중에…"를 고른 뒤 보인다(04 화면 순서 5 토스트, QA 2차 반려) |

"같은 질문" 기대(04 돌아갈 곳 셋째 줄은 두 답 고르기지만 웹에 아직 없다. PM 판단 #402 QA 1차 반려: 그때까지 번호 경로와 같게): `POST /invites/{code}/answers` 하나(서버가 `409 already_answered`로 거절), `PATCH /answers/{id}` 없음, 기존 답 본문 그대로, 그 질문 글쓰기에 쓴 글 그대로, #458 띠 "이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요."(`role="status"`, 12-17 대표, 문구 9)와 링크 "남긴 답 보기"(앞 판 "남기지 못했어요. 다시 남겨 주세요.", 12-16 "쓴 글은 이 기기에 그대로 둘게요."), 기기 저장(`draft:`)에 쓴 글이 남음, 토스트 "남겼어요" 없음. 두 답 고르기가 생기면 이 기대는 바뀐다(PM이 따로 이슈).

2026-12-15 실행 결과(구현 `29e5432`): 공개 전 카카오와 공개 후 번호는 통과한다. 공개 후 카카오 세 테스트는 실패한다(돌아온 뒤 마당만 보이고 남기기 요청이 없다).

2026-12-15 2차 실행 결과(구현 `462da06`, chromium-390): 10개 중 8개 통과, 2개 실패. 처음 다섯 테스트(연출 중 토스트 없음 검사 포함)와 번호 비교 둘, 연출 안 본 함께한 사람은 통과한다. 실패: 카카오 × 같은 질문 둘. 공개 전은 띠·글은 맞지만 남기기 요청(POST)을 보내지 않는다. 공개 후는 띠가 없다(QA가 본 덮어쓰기 경로).

2026-12-15 3차 실행 결과(구현 `2ac823d`, chromium-390): 10개 중 9개 통과, 1개 실패. 실패: 연출 안 본 함께한 사람 × 카카오 × 답 없는 질문. 연출 중 "남겼어요"가 1번 나온다(QA 2차 반려).

2026-12-15 4차 실행 결과(구현 `e4119bb`, chromium-390): 10개 모두 통과(QA 3차 통과).
