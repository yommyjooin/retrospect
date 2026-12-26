> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #757), 2026-12-25. 둘째 판: 401 뒤에 쓴 글과 카카오 돌아갈 곳을 더함.

# 인수 테스트: 남기기가 401을 받은 뒤 다른 계정으로 로그인 #757

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

실행(`web/`): `npx playwright test tests/acceptance/leave-other-account --project=chromium-390 --workers=1`

## 명세 문장과 테스트

이름의 끝 `__phone`·`__kakao`는 로그인한 길이다.

| 문장 | 근거 | 테스트(`leave-other-account.e2e.ts`) |
|---|---|---|
| A의 남기기가 401 → 번호로 B 로그인: 보내지 않는다. A의 글을 모두 지운다. 글쓰기와 시트를 닫는다. 마당은 B의 것이다. 토스트는 "로그인했어요"다 | `03-answer.md` "고치기 중 `401`과 계정" 다른 계정 줄(번호·카카오), Q3-170b, `web-client-parts.md` 2-5 | `leave_401_then_phone_login_as_another_account_sends_nothing_and_closes_everything__before_reveal`, `…__after_reveal_unseen` |
| 위 × 카카오. 돌아온 화면에 A의 글이 한 번도 보이지 않는다 | 같은 줄. 돌아오는 곳은 `04-login.md` "돌아갈 곳" | `leave_401_then_kakao_login_as_another_account_sends_nothing_and_never_shows_the_text__before_reveal`, `…__after_reveal_seen` |
| 위 × B가 그 질문에 답이 있음: B의 답은 그대로다. 글쓰기가 열리지 않는다 | 같은 줄(글쓰기를 닫는다) | `leave_401_then_another_account_with_an_answer_there_keeps_it_and_sees_no_writer__*` |
| 위 × 질문 줄, 글쓰기, 새로고침 뒤: A의 글(다른 질문에 쓰던 글도)이 없다. B가 쓴 글은 B의 답으로 남는다 | 같은 줄("그 밖의 앞 계정 쓰던 글", "화면 어디에도 남지 않는다") | `leave_401_then_another_account_never_finds_the_texts_in_rows_or_writer_even_after_reload__*` |
| A의 남기기가 401 → A로 다시 로그인: 이어 보낸다. 답은 하나다. "남겼어요" | `03-answer.md` 같은 계정 줄, `04-login.md` "돌아갈 곳" 남기기 줄 | `leave_401_then_login_as_the_same_account_leaves_the_text_once__*` |
| 로그인 전에 쓴 글은 로그인한 계정(B)의 답이 된다 | `web-client-parts.md` 2-5(`ownerUserId`가 `null`인 글) | `text_written_before_any_login_becomes_the_answer_of_whoever_logs_in__*` |
| 401 뒤 로그인 시트와 글쓰기를 닫고, 로그인하지 않은 채 다른 질문에 쓴 새 글은 B의 답이 된다. A의 글은 보내지지 않고 B에게 보이지 않는다 | `03-answer.md` "새 답 남기기의 `401`과 계정" 셋째 줄(새 글), 둘째 줄(A의 글) | `new_text_written_on_another_question_after_the_401_is_left_as_the_new_account_without_the_old_text__*` |
| 401 뒤 같은 글쓰기에서 이어 고친 글은 A의 것이다. B로 로그인하면 보내지 않는다 | 같은 표 둘째 줄, "앞 계정은 쓰던 글에 붙은 계정이다" | `text_edited_further_in_the_same_writer_after_the_401_is_not_sent_as_another_account__*` |
| 401 뒤 새로고침하고(글쓰기와 로그인 시트가 다시 열린다, `03-answer.md` "글쓰기·로그인 중 새로고침", acceptance-change 12-26 #744), 로그인하지 않은 채 저장된 A의 글을 이어 고쳐도 A의 것이다. B로 로그인하면 보내지 않는다. A로 로그인하면 한 번 남는다 | 같은 표 첫째·둘째 줄, "앞 계정은 쓰던 글에 붙은 계정이다" | `text_edited_after_the_401_and_a_reload_then_login_as_another_account_is_not_sent__*`, `…_as_the_same_account_is_left_once__*` |
| 401 뒤 글을 모두 지우면 그 글의 주인을 잊는다. 그 뒤에 쓴 새 글은 B의 답이 된다(새로고침이 사이에 있어도, 글쓰기를 닫지 않았어도) | PM 결정 12-25(#757 QA 회귀 2) | `new_text_written_after_emptying_the_401_text_is_left_as_the_new_account__*` |
| 로그인한 A가 쓰다가 모두 지운 질문에, 세션이 끝난 뒤 로그인 전 상태로 쓴 새 글은 B의 답이 된다 | PM 결정 12-25(글이 비면 주인을 잊는다), `03-answer.md` "새 답 남기기의 `401`과 계정" 셋째 줄 | `new_text_written_logged_out_where_a_logged_in_account_had_emptied_its_text_is_left_as_whoever_logs_in__*` |
| 401 뒤 닉네임이 없는 새 계정으로 로그인하고 닉네임 짓기를 닫음(× 또는 브라우저 뒤로): 글쓰기가 닫히고 "로그인했어요". A의 글이 화면과 기기에 없다. 그 뒤에 쓴 글만 새 계정의 답이다 | 같은 표 둘째 줄, "절대 일어나지 않는다" | `leave_401_then_a_new_account_closing_the_naming_sheet_finds_no_old_text_and_leaves_only_its_own__*` |
| 짝: 로그인 전부터 쓴 글은 닉네임 짓기를 닫아도 글쓰기에 남는다. 다음 남기기는 닉네임 짓기부터다 | `04-login.md` 분기표 "닉네임 짓기에서 나감" | `text_written_before_any_login_stays_in_the_writer_when_a_new_account_closes_the_naming_sheet__*` |
| 위 × 카카오. 닉네임 짓기가 열린다. 마치거나 닫으면(× 또는 브라우저 뒤로) A의 글이 가지 않고 글쓰기가 닫히고 "로그인했어요". 돌아온 화면에 A의 글이 없다 | 같은 표 둘째 줄, `04-login.md` 카카오 화면 순서 7 | `leave_401_then_kakao_login_as_a_new_account_shows_naming_and_sends_nothing__naming_{finished,close_button,browser_back}` |
| 짝: 로그인 전부터 쓴 글은 카카오로 로그인한 새 계정이 닉네임 짓기를 마치면 한 번 남는다 | `04-login.md` "돌아갈 곳" 남기기 줄, 4-B | `text_written_before_any_login_is_left_once_by_a_new_kakao_account_after_naming` |
| 기기 저장소의 목록을 읽지 못해도(`length`·`key`가 오류) 처음 온 사람의 글이 한 번 남고 "남겼어요"가 나온다 | `04-login.md` "돌아갈 곳" 남기기 줄. #757 QA 회귀 1(0.13.1에서 되던 일) | `first_visitor_leaves_once_with_phone_login_when_the_device_store_cannot_be_listed` |
| 카카오로 떠날 때 이 탭에 두는 것은 돌아갈 곳뿐이다. 계정 id, 닉네임, 번호, 글이 없다 | `04-login.md` "떠나기 전 저장", PM 결정 12-25(계정 id 없음) | `kakao_trip_keeps_only_the_place_to_return_in_the_tab_and_no_account_id__*` |

## 알아 둘 것

- 새 답 남기기의 규칙은 `03-answer.md` "새 답 남기기의 `401`과 계정" 표에 있다(PM 결정 12-25).
- `…__after_reveal_unseen`은 B가 로그인한 때에는 공개일 연출을 열지 않고 새로고침 때 여는 것도 본다. 근거는 같은 표 둘째 줄이다.
- 카카오로 B가 되고 연출을 아직 안 본 경우도 같은 줄이 정하지만 여기서 보지 않는다. 카카오 시험은 연출을 이미 본 B를 쓴다.

## 로그인 시트에서 새로고침 (#744 QA, `reload-at-login.e2e.ts`)

| 명세 | 시험 |
|---|---|
| 로그인 전에 쓴 새 답 → 남기기 → 로그인 시트 → 새로고침 → 로그인: 로그인 시트만 닫힌다. 글쓰기와 기기의 글이 그대로다. 저절로 보내지 않는다. "남기기"를 다시 누르면 그 계정의 답이다(PM 12-26) | `login_after_a_reload_keeps_the_writer_and_sends_only_when_leave_is_pressed_again__*` |
| 새로고침 사이에 다른 계정이 됐거나, 401 뒤 새로고침하고 다른 계정으로 로그인하면 앞 계정의 글을 보이지도 보내지도 않는다(`03-answer.md` "새 답 남기기의 `401`과 계정", #754 #757) | `text_of_the_previous_account_is_not_shown_or_sent_when_the_reload_finds_another_account__*`, `text_that_met_401_is_erased_when_another_account_logs_in_after_a_reload__*` |
| 다시 여는 단계는 그때의 로그인 상태를 따른다(PM 12-26, `04-login.md`): 로그인 전이면 처음 단계 | `login_sheet_reloaded_at_the_number_step_…`, `login_sheet_reloaded_at_the_code_step_…` |
| 위 × 로그인했고 닉네임이 없으면 닉네임 단계. 그 단계를 마쳐도 답을 보내지 않는다. "남기기"를 다시 누르면 나간다(PM 12-26) | `login_sheet_reloaded_at_the_naming_step_opens_it_again_and_finishing_it_does_not_send` |
| 위 × 다른 탭에서 로그인했고 닉네임이 있으면 로그인 시트 없이 글쓰기. 뒤로가 한 칸씩이다 | `login_sheet_reloaded_after_a_login_elsewhere_goes_to_the_writer_without_an_empty_entry` |
| 새로고침한 뒤 `GET /auth/me`나 `GET /me/profile`이 503: 글쓰기와 글이 보이고 빈 기록 칸이 없다. 남기기를 누르면 로그인 시트 하나가 열리고 한 번에 닫힌다(#744 QA 2차) | `login_sheet_reloaded_while_the_{session_check,profile}_answers_503_…`, `leave_pressed_after_a_reload_with_a_503_session_check_…` |

`page.clock`은 `performance`를 바꿔 `getEntriesByType`이 빈 목록이 된다. 웹은 새로고침을 새 방문으로 읽는다. 그래서 시계는 `../clock.ts`의 `installClock`·`startClockAt`으로 깐다(진짜 값을 돌려놓는다).
