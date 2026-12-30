> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #754), 2026-12-25. 상태: 유효.

# 인수 테스트: 열어 둔 마당에서 로그인이 바뀔 때 (#754)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/login-change-754.md`. PM 결정: Q1-754a A(혼자 시즌은 링크 오류 화면), Q1-754b A(시트와 글은 두고, 연출은 다음 진입). Q1-754d B(다른 탭의 로그인을 아는 순간 주인이 다른 글을 지움). Q1-754c는 범위 밖이다.

실행(`web/`): `npx playwright test tests/acceptance/login-change --project=chromium-390 --workers=1`

## 문장 ↔ 테스트

| 문장                                                                 | 테스트                                                                                                                                                                                                                            |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                                                                    | `leave-login` `s01_*__{before_reveal,after_reveal_seen}`                                                                                                                                                                          |
| 2                                                                    | `leave-login` `s02_*__{before_reveal,after_reveal_unseen}`                                                                                                                                                                        |
| 3                                                                    | `leave-login` `s03_*`. 503 없이 남긴 뒤의 연출·뒤로 가기·토스트 한 번은 `../history-entries/participant-leave-back.e2e.ts`                                                                                                        |
| 4                                                                    | `leave-login` `s04_*`. 카카오는 `../history-entries/kakao-leave-unfinished.e2e.ts`                                                                                                                                                |
| 5                                                                    | 여기서 쓰지 않는다. `../history-entries/link-login-reveal-back.e2e.ts` `link_*_reveal_opens_on_the_yard_and_no_toast_shows_during_it_or_on_the_end_scene`, `link_*_reveal_after_login_sends_the_reveal_seen_request_exactly_once` |
| 6                                                                    | `other-tab` `s06_*__{owner,participant}`                                                                                                                                                                                          |
| 7                                                                    | `other-tab` `s07_*`                                                                                                                                                                                                               |
| 8                                                                    | `other-tab` `s08_*_over_the_writer_and_leaves_nothing`, `s08_*_over_the_read_sheet`                                                                                                                                               |
| 9                                                                    | `late-replies` `s09_*__{first_open,login_again}__{logout,other_account,other_account_503}`                                                                                                                                        |
| 10                                                                   | `late-replies` `s10_*__{before,after}_reveal`                                                                                                                                                                                     |
| 11                                                                   | `late-replies` `s11_*__{before,after}_reveal`                                                                                                                                                                                     |
| 12                                                                   | `late-replies` `s12_a_late_delete_{204,401}_*`                                                                                                                                                                                    |
| 13                                                                   | `late-replies` `s13_*__{before,after}_reveal`. 함께한 적 없던 사람이 남긴다. 그래야 옛 요약이 덮었을 때 [함께한 사람]이 달라진다. 옛 요약은 다른 탭의 로그인을 따라갈 때 보낸 것을 붙잡는다. 로그인해서 이어 보내는 길에 요약 요청을 요구하지 않는다                                                                                                  |
| 14                                                                   | `solo` `s14_*__{before,after}_reveal`                                                                                                                                                                                             |
| 15                                                                   | `solo` `s15_*_looks_like_a_fresh_open__{before,after}_reveal`, `s15_*_is_an_entry_and_opens_the_unseen_reveal`("일어난 일" 13)                                                                                                    |
| 16                                                                   | `solo` `s16_*__{before,after}_reveal`                                                                                                                                                                                             |
| 17                                                                   | `solo` `s17_*__{my_seasons,summary}_late`                                                                                                                                                                                         |
| 18                                                                   | `solo` `s18_*_then_the_same_account_*__{before,after}_reveal`, `s18_*_then_another_account_*`                                                                                                                                     |
| 19                                                                   | `other-tab` `s19_*`                                                                                                                                                                                                               |
| 20                                                                   | `invite-404` `s20_*_link_*__{first,second}_page`, `s20_*_private_*__{first,second}_page`, `s20_*_not_in_my_list_*`                                                                                                                |
| 22 | `owner-of-text` `s22_*__{login_sheet_closed,login_sheet_open}`. 이 탭에서 B로 로그인하는 길(12)은 `../leave-other-account` |
| 23 | `owner-of-text` `s23_*`. 이 탭에서 로그인하는 길은 `../leave-other-account` `text_edited_further_in_the_same_writer_*`, `text_edited_after_the_401_and_a_reload_*` |
| 24 | `owner-of-text` `s24_*`. 이 탭에서 로그인하는 길은 `../leave-other-account` `new_text_written_after_emptying_the_401_text_*` |
| 25 | `owner-of-text` `s25_*` |
| 26 | `owner-of-text` `s26_*`. 닉네임 짓기가 열린 뒤 닫는 길은 `../leave-other-account` `leave_401_then_a_new_account_closing_the_naming_sheet_*` |
| 27 | `owner-of-text` `s27_*`. 닉네임 짓기가 열린 뒤 닫는 길은 `../leave-other-account` `text_written_before_any_login_stays_in_the_writer_*` |
| 28 | `owner-of-text` `s28_*` |
| 29 | `owner-of-text` `s29_*` |
| "일어난 일" 15 × `01-entry.md` 1-C "로그인 전 모습 × 다른 탭 로그인 알림의 다시 확인이 도는 중 × '남기기'"(#626). 다른 계정(닉네임 있음·없음)이면 보내지 않고, 같은 계정이면 한 번만 남는다 | `owner-of-text` `row15_leave_pressed_during_the_recheck_after_the_401_*__{another_account,new_account,same_account}__{summary_first,summary_late,writer_closes_late}` |
| "일어난 일" 12·15 뒤 지금 계정의 요약이 늦은 사이에 새로 쓴 글은 그 계정의 답으로 한 번 남는다. 닉네임이 없으면 닉네임 짓기가 먼저 열리고 글은 그대로다(PM 12-26, #626 QA) | `owner-of-text` `row12_new_text_written_before_the_late_summary_*__this_tab__{another_account,new_account}`, `row15_new_text_written_before_the_late_summary_*__other_tab__{another_account,new_account}` |
| "글의 주인" 아래 줄: 16에서 같은 계정으로 정해짐 | `owner-of-text` `row16_*` |
| 32와, 남긴 뒤의 요약이 늦은 사이 "남기기"를 다시 누름(PM 12-25) | `leave-login` `leaving_twice_*__summary_{200,503}` |
| 남긴 뒤의 요약과 답 목록이 늦어도 다음 질문의 답이 간다(QA 12-25) | `leave-login` `the_next_answer_*__{before_reveal,after_reveal_seen}` |
| 30 | `leave-login` `writing_another_question_*__{second_answer,summary,closing_the_writer}_first` |
| 31 | `late-replies` `the_late_summary_after_the_first_answer_*__{logout,other_account}` |
| 33과 "요약을 기다리는 사이" 표의 "로그인이 바뀌었다" 줄 | `leave-login` `s33_*__{opens_the_sheet,opens_and_closes_the_sheet,another_account_logs_in_elsewhere}` |
| "일어난 일" 14(이 탭이 세션이 끝난 것을 모름) | `other-tab` `row14_*__{reveal,sheet}_open__{profile_first,summary_first}`, `row14_*__writer_open__profile_first` |
| 21에서 멈춘 것이 초대 조회 | `late-replies` `opening_yard_asks_the_invite_again_*__{logout,other_account}` |
| "새 모습을 받는 동안" 표: 요약 `503` | `other-tab` `summary_503_*`. "남겼어요"가 있을 때 토스트를 겹치지 않는 것은 보지 않는다 |
| "새 모습을 받는 동안" 표: 요약 `404` | `other-tab` `summary_404_*__{after_logout,unnoticed_session_end}` |
| 규칙 1                                                               | `leave-login` `rule1_{owner,participant}_*__{길 9개}`: 새로고침한 모습과 비교                                                                                                                                                     |
| "일어난 일" 10                                                       | `solo` `row10_*`                                                                                                                                                                                                                  |
| "일어난 일" 15 × 다른 질문에 쓰던 글(앞 계정의 글은 지움, 주인 없는 글은 남음. PM 12-25) | `owner-of-text` `row15_drafts_of_the_previous_account_*`, `row15_a_draft_written_before_any_login_*` |
| "일어난 일" 15 × 혼자 시즌 | `solo` `row15_*` |
| "일어난 일" 12 × 링크 시즌                                           | `leave-login` `row12_*__{before_reveal,after_reveal_unseen}`                                                                                                                                                                      |
| 21, 규칙 2: 처음 여는 중이면 앞 응답을 기다리지 않고 다시 부름(PM 12-25) | `late-replies` `opening_yard_shows_the_current_login_*__{logout,other_account,same_account_again}`, `solo` `opening_only_me_season_turns_into_the_link_error_*__{my_seasons,summary}_held`                                        |
| "응답 규칙" 표: 고치기·나만 보기                                     | `late-replies` `a_late_{edit,only_me}_success_*__{other_account,same_account_again}`                                                                                                                                              |
| "초대 조회 `404`" 표의 나머지 줄                                     | `invite-404` `table_*`                                                                                                                                                                                                            |
| 링크 시즌 주인의 머리 초대 입구(QA 권고 12-25)                       | `leave-login` `link_owner_who_logs_in_again_*__{길 9개}`                                                                                                                                                                          |
| 요청이 겹칠 때(#755, `web-client-auth.md` 2-2의 13·14·15와 2-4, "응답 규칙", `07-after-reveal.md` "한마디 요청 결과" `401` 줄). 마당에서 닉네임 저장이 `401`이면 로그인 시트가 처음 단계로 남는다(PM 12-29) | `overlapping-401` `naming_401_*__{leaving,read_sheet}` |
| 한마디 쓰기가 도는 사이 다른 `GET`이 먼저 `401`. 한마디 `GET`이면 웹 첫 주소로 한 번, 세션 확인이면 같은 주소의 로그인 전 모습, 내 답 지우기의 한마디 판정이면 로그인 시트. 뒤에 온 쓰기 응답은 아무것도 하지 않는다. 한마디 지우기는 보내는 동안 확인 창이 화면을 덮어 여기에 없다 | `overlapping-401` `comment_get_401_*`, `session_check_401_*` `__{hide,post}__late_{401,success,cut}`, `delete_check_get_401_*` |
| 사람이 누른 쓰기 둘 중 하나가 `401` | `overlapping-401` `one_of_two_comment_writes_*`, `one_comment_write_succeeds_*`, `leave_401_while_a_comment_hide_runs_*` |
| 넘겨보기를 닫은 뒤 한마디 쓰기의 `401`이 처음으로 옴: 떠난 화면이다. 마당의 로그인 전 모습(PM 12-30) | `overlapping-401` `first_401_of_a_comment_write_*__{hide,post}__on_the_{read_sheet,yard}` |
| 마당에서 한마디 요청을 내고 다른 화면으로 떠난 뒤 그 `401`이 처음으로 옴(2-2의 15): 지금 화면의 로그아웃 규칙대로 웹 첫 주소로 한 번. 앞 화면의 내 답·남의 답·한마디가 문서에 없다(QA 8차 12-30) | `overlapping-401` `comment_401_after_going_back_from_the_yard_to_the_diary_season_*__{post,delete,hide,get}`(기기 뒤로 가기), `comment_401_after_leaving_the_yard_by_its_back_arrow_and_a_tab_*__post__on_{seasons,azit,diary,more}`(마당 ←, 그다음 아래 탭) |
| 마당에서 답 남기기·답 지우기·질문 추가를 누르고 떠난 뒤 온 `401`도 같다(PM 12-30). 남기던 글은 기기에 남는다 | `overlapping-401` `{leave,delete_answer}_401_after_going_back_from_the_yard_to_the_diary_season_*`, `question_add_401_after_leaving_the_yard_to_the_season_tab_*` |
| 마당에서 내 답 지우기를 보내고 떠난 뒤 `409 account_changed`, 이어진 세션 확인이 `401`: 계정 확인을 기다린 쓰기도 떠난 화면의 것이다. 다이어리에 있으면 웹 첫 주소, 같은 마당을 다시 열었으면 마당의 로그인 전 모습만(QA 10차 12-30, 2-2 "적용(#755 QA 9차)") | `overlapping-401` `account_changed_then_check_401_after_leaving_*`, `account_changed_then_check_401_after_opening_the_same_yard_again_*__{read_sheet,flip}_open` |
| 마당에서 한마디 목록 `GET`을 보내고 떠났다가 같은 마당을 다시 연 뒤 `401`: 돌아와도 떠난 것이다. 첫 주소로 가지 않는다 | `overlapping-401` `comment_get_401_after_opening_the_same_yard_again_*__{read_sheet,flip}_open` |
| 다이어리 시즌 안에서 나만 보기·지우기를 보내고 앞으로 가기로 마당에 온 뒤 온 `401`: 연 읽기 시트·넘겨보기가 닫히고 로그인 전 모습만 남는다. 뒤로 한 번이면 마당을 떠난다(빈 기록 칸 없음). 글쓰기가 열려 있으면 글쓰기와 글은 그대로다(QA 9차 12-30, 2-2의 13·15) | `overlapping-401` `diary_{only_me,delete}_401_in_the_yard_closes_*__{read_sheet,flip}_open`, `diary_only_me_401_in_the_yard_keeps_the_open_writer_*` |
| 기기 뒤로 가기로 넘겨보기만 닫은 뒤 그 `401`이 처음으로 옴: 마당의 로그인 전 모습이고 답과 한마디가 문서에 없다 | `overlapping-401` `comment_401_after_going_back_from_the_flip_*__{post,delete,hide,get}` |
| 글쓰기가 열려 있거나 남기기가 도는 중이면 어느 요청의 `401`이든 글쓰기와 글이 그대로(PM 12-30) | `overlapping-401` `comment_401_while_the_writer_is_open_*`, `comment_401_while_leaving_runs_*`, `session_check_401_while_the_writer_is_open_*` |
| 로그인 시트 아래 읽기 시트는 닫힌다. 로그인 시트를 닫으면 로그인 전 모습(PM 12-30) | `overlapping-401` `naming_401_from_the_read_sheet_*` |
| 쓰기가 도는 사이 다른 탭의 로그아웃 알림이 먼저 옴("일어난 일" 7) | `overlapping-401` `logout_elsewhere_while_{a_comment_write,leaving,naming}_runs_*` |
| "일어난 일" 6·15 × 내 답 지우기의 한마디 판정이 `401`(#755). 로그인 시트를 그냥 닫으면 내 답에 머문다 | `owner-of-text` `row15_delete_check_401_*`, `row6_delete_check_401_*` `__{login_sheet_open,login_sheet_closed}`, `delete_check_401_then_closing_*` |

"일어난 일" 7·9의 모습과 쓰던 글은 `../auth-check-failure/yard-after-logout.e2e.ts`, `check-failure-followups.e2e.ts` `leave_401_in_yard_*`가 본다. 로그인 전용 화면은 `../auth-late-check`가 본다.

## 시험 없음 (PM 2026-12-25)

- 로그인 시트 아래의 넘겨보기가 닫히는 것(PM 12-30). 넘겨보기 위에 로그인 시트가 뜨는 길이 없다: 넘겨보기에서 나가는 한마디 요청의 `401`은 웹 첫 주소로 간다
- 닉네임 짓기 전 계정
- 질문 보태기의 늦은 응답

## 방식

- `helpers.ts`의 `World`: 계정이 여럿인 가짜 서버. 응답은 요청이 도착한 때의 계정으로 정한다. `hold`로 붙잡고 풀어 순서를 만든다. `early`면 서버의 일도 풀 때 한다. 고정 시간을 기다리지 않는다.
- `owner-of-text`의 `answerSummaryAtOnce`는 시즌 요약을 네트워크 없이 바로 답하고, `delayHistoryBack`은 기록 되돌리기를 미룬다. 둘을 함께 쓰면 글쓰기를 닫기로 정했지만 아직 닫히지 않은 틈에 요약이 온다.
- `watch`: 그때부터 화면에 한 번이라도 나타난 글을 적는다. "한 번도 보이지 않는다"는 이것으로 본다.

## 새로고침 (12-26 #744)

- 시계는 `../clock.ts`로 깐다. 그래야 웹이 새로고침을 새로고침으로 읽는다. 앞 판은 새 방문으로 읽어 진짜 브라우저와 다른 길을 봤다.
- `look`이 연 시트는 새로고침하면 다시 열린다(`03-answer.md` "글쓰기·로그인 중 새로고침"). 새로 연 모습과 견주는 시험은 시트를 닫고 새로고침한다(acceptance-change).

## 떠난 뒤 `401`의 알림 (12-30 #454, acceptance-change)

- `overlapping-401`의 아홉은 정확히 한 문장을 본다: `{leave,delete_answer}_401_after_going_back_*` 둘, `account_changed_then_check_401_*` 셋, `diary_{only_me,delete}_401_in_the_yard_closes_*` 넷. 앞 판은 알림이 없음을 봤다.
- 까닭: 답의 쓰기가 `401`로 실패했다. 알리지 않으면 사람이 숨겼거나 지웠다고 믿는다. `03-answer.md` "보내는 중의 뒤로": 떠난 뒤의 `401`은 토스트로만 알리고, 문장은 누른 것의 `5xx` 문장이다. `account_changed` 뒤 확인이 `401`이면 그 화면의 `401` 줄이다(`web-client-auth.md`).
- `web-client-auth.md` 2-2의 11·13 "토스트 없음"은 로그인이 풀려 화면이 바뀌는 쪽의 말이다(PM 판단 12-30).
- 한마디와 읽기의 `401`은 그대로 알림이 없다. 도우미의 기본값은 빈 목록이다.
