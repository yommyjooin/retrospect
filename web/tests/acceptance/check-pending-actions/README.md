> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #626), 2026-12-21. 상태: 구현 전. 기준 코드 35c7f15, 명세 51877a9.

# 인수 테스트: 세션 확인 중 × 로그인이 필요한 동작(#626)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/01-entry.md` 1-C "세션 확인 중 × 로그인이 필요한 동작 (#626, 12-21)" 표 전체(넓힌 줄 둘 포함), `03-answer.md` "빈 상태, 로딩, 오류" 표 "세션 확인 중(0-10)에 '남기기'를 누름" 줄, `docs/architecture/web-client-auth.md` 2-2 12 "세션 확인 중(`unknown`, 실패 아님)에 같은 동작을 누르면" 줄. 커밋 51877a9.

## 실행

| 명령(`web/`)                                                                                             | 하는 일                        |
| -------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `npx playwright test tests/acceptance/check-pending-actions --project=chromium-390 --project=webkit-390` | 이 폴더 e2e(브라우저마다 43개) |

## 확인 중인 마당을 만드는 길

표의 "생기는 길"(planner가 코드만 읽은 가정)을 화면에서 확인했다(2026-12-21, 35c7f15).

| 길                                                                            | 만들어지나                                                                                                                                                                                                                           | 이 폴더                                  |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| 첫 확인이 도는 중에 다른 탭 로그인 알림이 새 확인을 시작해 마당이 먼저 그려짐 | 된다. 탭 A의 첫 `GET /auth/me`를 붙잡은 채 마당을 열면 "마당을 불러오고 있어요"에 머문다. 탭 B가 로그인하면 A가 새 확인을 보낸다(붙잡음). 첫 확인에 401로 답하면 마당이 그려진다("(나)" 없음, 로그인 시트 없음). 새 확인은 아직 돈다 | `pendingYard`(남기기 시험 대부분)        |
| 앞 확인이 중단됨(`window.stop()` 말고)                                        | 만들지 않았다. 첫 확인만 붙잡으면 마당은 그 확인을 기다리며 그려지지 않는다. 페이지를 떠났다 돌아오는(bfcache) 길은 시도하지 않았다                                                                                                  | 없음(모호한 점 1)                        |
| 넓힌 줄 1: 로그인 전 모습 × 다른 탭 로그인 알림의 다시 확인이 도는 중         | 된다. 첫 확인이 401로 끝난 마당에서 B가 로그인하면 A의 다시 확인이 돈다(붙잡음)                                                                                                                                                      | `logged_out_look_*`                      |
| 넓힌 줄 2: 공개 후 읽기 시트 "이미 답을 남겼다면 로그인" × 확인 중            | 넓힌 줄 1과 같은 길로 만든다(흐름 03 가짜 서버, 탭마다 따로)                                                                                                                                                                         | `read-sheet-login-while-checking.e2e.ts` |

35c7f15에서는 두 길 모두 "남기기"를 누르면 확인 응답 전에 로그인 시트가 바로 열린다(#626 재현).

## 가짜 서버와 붙잡기

- 마당: `../auth-late-check/helpers.ts` `installSharedApi`(flow-04 FakeApi를 BrowserContext에 건 것, 탭이 세션 하나를 나눠 씀), `serveLeaveAnswer`.
- 읽기 시트: `../read-sheet-login/helpers.ts` `installReadSheetApi`(흐름 03). 탭마다 따로 건다. B가 로그인한 뒤 A의 가짜 서버도 로그인 상태로 두어 쿠키 나눔을 흉내 낸다. 로그인 알림은 브라우저가 보낸다.
- `holdChecks`(page 길): 이 탭의 `GET /auth/me`를 서버에 닿기 전에 모두 붙잡는다. 붙잡은 확인마다 서버로 보내기(그때 서버 상태), 401, 503, 끊김 중 하나로 답한다. 보낸 확인 수를 센다.
- 20초: A의 시계를 가짜 서버의 지금에 둔다(`page.clock.install({ time: NOW })`). 시각 없이 부르면 진짜 날짜가 되어, 가짜 시즌의 공개일이 지난 뒤로는 늘 실패한다. 확인이 시작한 뒤 10초를 흘리고 누른 다음 다시 10초를 흘린다. 누른 때부터 새 20초를 재는 구현은 띠가 나오지 않아 실패한다.
- 누름이 처리된 표지는 쓰던 글이 `draft:*`에 저장된 것이다(표 첫 줄 "쓰던 글을 기기에 바로 저장"). 고정 시간 기다림은 없다.

## 시험과 계약

| 시험                                                                                                                                                                                                 | 표 줄                       | planner 목록 | 35c7f15 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------ | ------- |
| `leave_while_checking_opens_no_login_sheet_keeps_the_text_and_sends_no_new_check`                                                                                                                    | "남기기"를 누름 × 확인 중   | 1, 2, 9      | 실패    |
| `leave_while_checking_leaves_exactly_once_without_login_sheet_when_the_check_is_logged_in`                                                                                                           | 로그인함 × 닉네임 있음      | 3            | 실패    |
| `leave_while_checking_opens_nickname_step_without_login_sheet_when_logged_in_without_nickname`                                                                                                       | 로그인함 × 닉네임 짓기 전   | 4            | 실패    |
| `leave_while_checking_opens_login_sheet_with_the_text_kept_when_the_check_is_401`                                                                                                                    | 401                         | 5            | 실패    |
| `leave_while_checking_shows_the_leave_failed_band_without_sheet_or_new_check_when_the_check_{cut,server_error,not_ended_in_20s}`                                                                     | 확인 실패, "바꾸지 않는 것" | 6, 13        | 실패    |
| `leave_again_after_the_failed_band_rechecks_before_any_sheet_and_leaves_when_logged_in`                                                                                                              | 실패 띠 뒤 다시 누름        | 7            | 실패    |
| `pressing_leave_many_times_while_checking_sends_no_new_check_and_at_most_one_leave`                                                                                                                  | 기다리는 동안 다시 누름     | 8            | 실패    |
| `other_tab_logout_while_waiting_leaves_nothing_opens_no_sheet_closes_the_writer_and_clears_drafts`                                                                                                   | 다른 탭 로그아웃            | 10           | 실패    |
| `other_tab_login_while_waiting_waits_for_that_new_check_and_leaves_without_sheet`                                                                                                                    | 다른 탭 로그인              | 11           | 실패    |
| `closing_the_writer_while_waiting_opens_nothing_and_leaves_nothing_after_check_{logged_in,401}_and_keeps_the_draft`                                                                                  | 글쓰기를 닫음               | 12           | 실패    |
| `logged_out_look_leave_during_other_tab_login_recheck_{waits_then_leaves_once_without_sheet,opens_login_sheet_when_it_is_401,shows_the_band_when_it_is_cut}`                                         | 넓힌 줄 1                   | 14           | 실패    |
| `read_sheet_login_while_checking_{shows_the_logged_in_yard_without_sheet_or_toast_when_logged_in,opens_login_sheet_when_the_check_is_401,shows_toast_with_retry_and_no_sheet_when_the_check_is_cut}` | 넓힌 줄 2                   | 15           | 실패    |

35c7f15 결과: 브라우저마다 19개 모두 실패(chromium-390·webkit-390 같음). 모두 "확인 응답 전 로그인 시트 없음" 단언에서 실패한다(실패 띠 뒤 다시 누름은 첫 누름에 띠 대신 시트가 열려 띠 단언에서).

## 기다리는 동안 닫은 글쓰기(2026-12-26, #626 QA)

`close-while-waiting.e2e.ts`. 근거는 1-C "기다리는 동안 글쓰기를 닫음" 줄이다. 가짜 서버는 `../login-change/helpers.ts`의 `World`다. 끝 이름 `check`는 세션 확인이 도는 때, `summary`는 확인이 끝나고 시즌 요약을 기다리는 때다.

| 문장 | 시험 |
| --- | --- |
| 요약을 기다리는 사이 닫으면(×, Esc, 뒤로) 남기지 않는다. 글은 기기에 남는다 | `closing_the_writer_while_the_summary_is_awaited_leaves_nothing_and_keeps_the_text__{close_button,escape,browser_back}` |
| 위 × 닉네임 짓기 전 계정: 닉네임 짓기를 열지 않는다 | `closing_the_writer_while_the_summary_is_awaited_opens_no_naming_for_an_account_without_nickname` |
| 닫고 다른 질문에 쓴 글쓰기는 그대로 열려 있다. 누르면 그 글만 한 번 남는다 | `another_question_written_after_closing_*__closed_during_{check,summary}` |
| 닫고 같은 질문을 다시 열어도 앞 누름이 뒤늦게 나가지 않는다. 다시 누르면 한 번 남는다 | `the_same_question_opened_again_after_closing_*__closed_during_{check,summary}` |
| 세션 확인이 실패한 뒤 다시 확인하는 갈래에서 닫아도 남기지 않는다 | `closing_the_writer_after_a_failed_check_is_retried_*__closed_during_{check,summary}` |
| 닫고 새로 연 글쓰기에서 요약이 오기 전에 누르면 그 글만 한 번 남는다 | `leave_pressed_again_after_closing_while_the_summary_is_still_awaited_*__{another_question,same_question}` |

## 기다리는 동안 친 글과 닫은 읽기 시트(2026-12-26, #742 #626)

근거는 `03-answer.md` "빈 상태, 로딩, 오류" 표 "남기는 중" 줄과 1-C "위 줄에서 기다리는 동안 읽기 시트를 닫음" 줄이다.

| 문장 | 시험 |
| --- | --- |
| 새 답도 기다리는 동안(세션 확인, 요약, 남기기 응답) 글을 받지 않는다. 포커스는 입력칸 그대로다. 남은 글은 화면의 글이다 | `typing-while-waiting` `typing_after_leave_is_pressed_*__typed_during_{check,summary,post}` |
| 실패 띠, 로그인 시트를 닫음, 닉네임 짓기를 닫음 뒤에는 다시 글을 받는다. 이어 쓴 글은 기기에 남고 다음 "남기기"로 한 번 남는다(끊김 띠는 기기까지만 본다) | `typing-while-waiting` `the_text_box_takes_input_again_*_after_{check_cut_band,post_503_band,login_sheet_closed,naming_closed}` |
| 확인 중에 읽기 시트를 닫으면(×, Esc, 뒤로) `401`이어도 로그인 시트가 열리지 않는다. 다시 연 시트에서도 같다 | `read-sheet-login-while-checking` `closing_the_read_sheet_while_waiting_opens_no_login_sheet_*__{close_button,escape,browser_back}`, `the_read_sheet_opened_again_after_closing_*` |
| 위 × 로그인함: 마당이 로그인한 사람으로 바뀐다 | `read-sheet-login-while-checking` `closing_the_read_sheet_while_waiting_still_turns_the_yard_*` |

## 변형(2026-12-21, 커밋하지 않은 사본, chromium-390)

사본에 시험용 고침(도는 확인을 기다림, 기다린 확인의 결과로 갈래, 실패면 띠·토스트, 글쓰기가 닫혔으면 아무것도 안 함)을 넣으면 이 폴더와 `../manage-login`의 52개(두 브라우저)가 모두 통과한다. 그 고침에서 하나씩 틀리게 했다. 결과는 `../manage-login/README.md` "변형" 표에 함께 적었다.

## 모호한 점

1. 표의 "생기는 길" 둘째(앞 확인이 중단됨, `window.stop()` 말고)는 만들지 않았다. 첫 확인만 붙잡은 마당은 확인을 기다리며 그려지지 않는다. bfcache로 돌아오는 길은 시도하지 않았다.
2. "남기기는 눌린 모양"(3절 "남기는 중")은 공개 이름(속성·글)이 정해지지 않아 보지 않는다. "남기기" 버튼이 그대로 있는지와 다시 눌러도 요청이 겹치지 않는지만 본다.
3. 첫 길에서 마당이 그려질 때 A의 상태가 `unknown`인지 `out`인지(첫 확인의 늦은 401을 버렸는지)는 화면에서 가를 수 없다. 표는 두 경우를 같게 다룬다(넓힌 줄 1). 시험은 둘을 가르지 않는다.
4. 다른 탭 로그인(11)의 셋째 확인이 둘째 확인보다 먼저 끝나는 순서는 보지 않았다. 시험은 둘째·셋째에 차례로 서버 상태로 답한다.
5. 기다리는 동안 페이지를 떠남(중단) 줄은 시험하지 않았다(Chromium은 떠날 때 문서를 함께 내린다, `../auth-check-failure/README.md` "Chromium과 중단").
6. 로그인 전 모습에서 다시 확인이 끊겨 띠가 나온 뒤 "남기기"를 다시 누름: 1-C는 "세션 확인 실패 상태: 시트 전에 다시 확인"이라 적는다. 로그인 전 모습(앞 확인 `401`)도 그 상태로 치는지 분명하지 않다. 508c8f44는 다시 확인하지 않고 로그인 시트를 연다. 시험하지 않는다.
7. 읽기 시트를 닫은 뒤 확인이 실패(끊김·`5xx`)했을 때 "마당을 본 뒤 네트워크 끊김" 토스트를 보이는지는 줄에 없다. 시험하지 않는다.
