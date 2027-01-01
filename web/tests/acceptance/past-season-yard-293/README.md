> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(#293 조각 3·4), 2026-12-26. 상태: 구현 전(실패가 정상).

# 인수 테스트: 지난 시즌의 마당, "이 시즌은 끝났어요" 카드, 다이어리·관리 (#293 조각 3·4)

이 폴더의 파일은 구현이 고치지 않는다. 시험이 틀렸다고 생각하면 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/09-past-season.md` "1/8 조각"(분기표 셋), `10-season-manage.md` 관리 표, `docs/product/requirements/diary.md` 25·88·89행, `docs/content/past-season-copy-293.md`(2-A, 2-a, 2-α, 3-A, 3-C, 3-E). 계약 `answers.md` "지난 시즌 (#293)", `seasons.md` `InviteSeason.stage`, `diary.md` `DiarySeason.stage`.

실행(`web/`): `npx playwright test tests/acceptance/past-season-yard-293 --project chromium-390`

- 가짜 API는 `../flow-03`, `../read-sheet-login`, `../login-change`, `../diary`, `../azit-visit`, `../flow-04`의 것을 쓰고 `stage`와 거절만 더한다(`helpers.ts`).
- 시즌 단계는 서버의 `stage`만 믿는다. 공개 다음 날의 `past`와, 14일이 지난 `revealed`를 함께 본다. 웹이 14일을 세면 실패한다.
- 시간으로 기다리지 않는다. 화면의 타이머는 `page.clock.runFor`로 돌린다.

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 |
|---|---|
| 카드 제목 | `heading` 이름 정확히 "이 시즌은 끝났어요". 시즌 이름과 칩은 DOM에서 그 앞, 2-A 문장은 그 뒤 |
| 시즌 탭으로 | 단추 또는 링크, 이름 정확히 "시즌 탭으로 가기". 로그인한 사람에게만 |
| 로그인 | 단추 또는 링크, 글자 "이 시즌을 함께했다면 로그인", 이름 "이 시즌을 함께했다면 로그인, 로그인 시트 열기". 로그인 안 한 사람에게만 |
| 칩 | 글이 정확히 "{날짜} 공개"인 요소 하나 |
| 읽기 전용 줄 | 글이 정확히 "지난 시즌이라 고칠 수 없어요"인 요소 |
| 다시 보이기 | 단추 또는 링크(다이어리는 메뉴 줄), 이름 정확히 "함께한 사람에게도 보이기" |

## 명세 문장 ↔ 시험

### 마당 주소 × 지난 시즌

| 명세 | 시험 |
|---|---|
| 함께한 사람·주인: 공개 후 장면, 칩 하나, 쓰기 입구·초대·머리 공유 없음 | `yard` `*_sees_the_yard_with_one_date_chip_and_no_invite_or_write_entry` 넷 |
| 칩 날짜(0-16) | `yard` `chip_has_the_year_…`, `chip_has_no_year_…` |
| 읽기, 한마디, 넘겨보기는 공개 후와 같음 | `yard` `flip_moves_through_…`, `a_comment_can_be_written_and_deleted`, `a_comment_on_my_answer_can_be_hidden` |
| 첫 진입 안내 없음 | `yard` `no_first_entry_guide_is_shown`(반례 `the_same_entry_in_a_revealed_season_shows_the_guide`) |
| 내 답은 읽기 전용 | `my-answer` `my_visible_answer_is_read_only_…`, `a_text_kept_on_this_device_…` |
| 답하지 않은 질문: 빈칸·개수·"아직 안 씀" 없음 | `yard` `a_question_without_my_answer_…`, `empty_place_of_an_owner_…` |
| 주인: 머리 "관리" | `yard` `season_owner_still_has_manage_in_the_head`, `member_who_is_not_the_owner_has_no_manage` |
| 함께하지 않은 사람(나만 보는 답만 있는 사람 포함): 카드. 질문·닉네임·사람 수·답 없음 | `ended-card` `*_sees_only_the_ended_card` 다섯, `season_name_and_chip_…`, `the_button_goes_to_the_season_tab` |
| 로그인 안 함: 로그인 링크만. 로그인 뒤 표를 다시 봄 | `ended-card` `a_logged_out_person_…`, "login from the card" 일곱 |
| 닫힌 × 지난 | `yard` `member_of_a_closed_season_…`, `my-answer` `closed_and_past_private_answer_…` |
| 주인 없는 시즌 | `yard` `member_of_a_season_without_an_owner_…`, `ended-card` `…_without_an_owner_…` |
| 혼자 시즌 × 주인 | `yard` `owner_of_an_only_me_season_…` |
| 혼자 시즌 × 다른 사람, 지운 시즌 | `ended-card` `a_link_that_finds_no_season_…` |
| ←는 연 곳으로 | `other-screens` `a_past_yard_opened_from_the_diary_goes_back_to_the_diary` |
| 연출을 안 본 함께한 사람: 한 번 | `yard` `a_member_who_has_not_seen_the_reveal_gets_it_once` |
| 요약을 받는 중은 불러오기, 실패는 실패 화면 | `ended-card` "while the summary is not here" 여섯 |

| 카드일 때 질문·답·닉네임이 어떤 길로도 DOM에 없음 | `card-only`: 카카오 취소·실패·성공, 거절 뒤 앞으로·뒤로·새로고침, 열려 있던 읽기 시트·넘겨보기 뒤 다른 탭 로그아웃, 나만 보는 답을 연 채 새로고침, 기기 시계가 공개일보다 늦음 |
| 로그인했고 요약이 없으면 불러오기, 못 받으면 실패 화면. 카드는 한 프레임도 없음 | `summary-missing`: 카드에서 로그인, 카드의 로그인을 눌렀는데 이미 로그인됨, 남기기 로그인 사이 전환, 다른 탭 로그인(저마다 `503`과 끊김) |
| 읽기 시트의 로그인을 눌렀는데 이미 로그인됨 × 받은 요약의 단계가 past | `summary-missing` "the read sheet login finds a live session …" 둘 |
| 카드에 ← 없음 | `helpers.ts` `expectEndedCard`(카드를 보는 모든 시험) |

### 지난 시즌의 답 동작

| 명세 | 시험 |
|---|---|
| 보이는 답 둘 이상 | `my-answer` `my_visible_answer_…`, `make_private_sends_only_is_private_true`, `delete_removes_…`. 다이어리 `visible_answer_of_a_past_season_has_no_edit_row` |
| 마지막 보이는 답 | `my-answer` `make_private_is_refused_…`, `delete_is_refused_…` |
| 나만 보는 답 | `my-answer` `my_private_answer_is_read_only_…`, `my_private_answer_can_be_deleted`. 다이어리 `private_answer_of_a_past_season_…` |
| 닫힌 × 지난: 다시 남기기 없음 | `my-answer` `closed_and_past_…`. 다이어리 `private_answer_of_a_closed_and_past_season_…` |

### 전환 순간의 경계

| 명세 | 시험 |
|---|---|
| 마당을 연 채 전환: 안 바뀜, 타이머 없음 | `yard` `an_open_yard_does_not_change_…` |
| 새 답 × 남기기 | `turned-past` `refused_new_answer_…` 둘 |
| 고치는 중 × 저장 | `turned-past` `refused_edit_…` 둘. 다이어리 `an_edit_refused_…` |
| 로그인·닉네임 짓기 사이 | `turned-past` "while logging in to leave" 셋 |
| 응답이 끊겼지만 저장됨 | `turned-past` `an_answer_saved_before_the_reply_was_lost_…` |

| 거절로 카드가 되면 초점이 카드 제목 | `card-only` `focus_is_on_the_card_title*` 둘, `refused_edit_shows_the_card_…` |
| 내 답이 나만 보는 답뿐인 사람의 고치기 거절: 카드 + 토스트 한 번 | `card-only` `refused_edit_shows_the_card_with_one_sentence_…` |
| 다른 질문으로 옮긴 뒤 앞 요청의 거절이 옴: 토스트 한 번, 쓰던 글쓰기는 그대로, 닫거나 자기 거절 뒤 지난 시즌 마당·카드, 두 글 모두 기기에 | `card-only` "the refusal of an answer arrives after moving …" 넷 |
| 거절된 나만 보는 답을 이어서 다시 보이기: `{is_private:false}`만 | `turned-past`, `other-screens` `a_private_answer_whose_edit_was_refused_…` |

### 전환을 아는 때 × 열려 있는 것

화면은 전환을 셋으로 안다: 요약을 다시 받음, 서버의 거절, 다른 탭의 로그인 변화(요약을 다시 받음 + 열린 것을 닫는 규칙). 뜻이 다른 칸만 시험한다. 이름만 적은 시험은 `became-past-while-open`에 있다.

| 열려 있는 것 | 요약 | 거절 | 다른 탭 |
|---|---|---|---|
| 공개 전에 연 마당 | `making_my_answer_private_turns_it_into_the_past_yard_…` | `a_refused_new_answer_turns_it_…`, `…_of_a_person_who_did_not_join_…` | 뺌 1 |
| 로그인: 번호·인증번호 단계 | 뺌 2 | 뺌 3 | `login_of_a_member_closes_the_code_step_…` |
| 로그인: 닉네임 단계 | `a_new_account_goes_from_phone_to_nickname_…` 셋, `the_nickname_field_keeps_the_focus_…` 둘 | `turned-past` `a_new_account_keeps_its_name_…` | 뺌 4 |
| 확인 창 | `making_my_answer_private_…`(창을 누른 뒤) | 뺌 6 | `logout_closes_the_open_confirm_window_…` |
| 글쓰기 | `a_summary_after_a_saved_answer_that_says_past_…` | `turned-past` `refused_*`, `card-only` "arrives after moving …" 넷 | `login_of_a_person_who_did_not_join_closes_the_open_writer_…` |
| 읽기 시트 | `summary-missing` "the read sheet login finds a live session …" 둘 | `with_the_read_sheet_open_…` | `card-only` `read_sheet_is_gone_…` |
| 넘겨보기 | 뺌 5 | `with_the_flip_open_…` | `card-only` `flip_is_gone_…` |

뺀 칸:

1. 요약을 다시 받는 길이 공개 전 마당 × 요약과 같다. 열린 것을 닫는 규칙은 아래 줄들이 본다.
2. 이 단계에서는 이 탭이 요약을 받지 않는다. 로그인이 끝나야 받는다.
3. 로그인하기 전에는 거절될 요청이 나가지 않는다.
4. 시트를 닫는 규칙이 번호·인증번호 단계와 같다.
5. 넘겨보기를 연 채 요약을 다시 받는 동작이 없다. 늦게 온 요약은 글쓰기 줄과 같은 길이다.
6. 남기기를 보내는 동안에는 "나만 보기로 바꾸기"가 확인 창을 열지 않는다(지금 동작, 명세는 ❓Q3-448a). 나만 보기와 지우기는 지난 시즌이 거절하지 않는다.

다른 탭 로그아웃만으로는 화면이 새 단계를 받지 않는다. 공개 후에 연 마당은 로그인 전 공개 후 모습이 되고, 다음에 받은 단계에서 바뀐다("마당을 연 채 전환 시각이 지남"). 그래서 로그아웃 줄의 시험은 지난 시즌 마당에서 시작한다.

| 명세 | 시험 |
|---|---|
| 요약을 받지 못하면 불러오기 실패 화면(1-3): 탭 제목도 그 화면의 이름(`../page-titles`) | "the tab title of the failed screen" 셋 |
| 로그인 시트가 닫히면 초점이 `<body>`가 아님 | `the_nickname_field_…`, `a_member_who_logs_in_from_the_card_…`, `login_of_a_member_closes_the_code_step_…` |
| 카드에서 브라우저 뒤로 한 번이면 연 곳으로 감(PM 12-26) | "one browser back from the card …" 셋 |

### 그 밖

| 명세 | 시험 |
|---|---|
| 남의 아지트 시즌 안 화면: 그대로, "고치기" 없음 | `other-screens` `answers_of_a_past_season_look_the_same_…` |
| 관리: "답 받기 멈추기" 없음, 초대 줄 없음 | `other-screens` `past_season_has_no_stop_button_…` 둘(반례 `revealed_season_with_a_long_period_…`) |
| 앞 계정의 늦은 응답이 마당을 열지 않음(`web-client-auth.md` 세션 세대) | `account-switch` 넷 |
| 지난 시즌이 아닌 시즌은 그대로 | `yard` `revealed_season_*` 둘, `ended-card` `revealed_season_shows_the_yard_*` 넷, `my-answer` `revealed_season_keeps_save_and_leave_again`, `other-screens` `revealed_season_keeps_edit_…` |

## 보지 않는 것

- 요청이 전환 시각 앞뒤에 닿는 때, 두 기기에서 간격 바꾸기: 서버 시험.
- 시즌 탭을 연 채 전환됨: `../past-season-tab-293`.
- 카드와 칩의 그림(색, 여백).
- 지난 시즌에서 "함께한 사람에게도 보이기" 뒤의 토스트 글(명세에 없다).

## acceptance-change: 옛 시험에서 바꾼 것

- 12-30 #454 `card-only` "the refusal of an answer arrives after moving …": 앞 답의 거절 뒤 새 답 글쓰기가 바로 닫히기를 기대했다. 이제 글쓰기가 남고, 닫거나 자기 "남기기"가 거절된 뒤에 지난 시즌 마당이나 카드가 보인다. 둘을 넷으로 나눴다. 까닭: 쓴 글이 말없이 사라지지 않게 한다. 규칙: `03-answer.md` "글쓰기를 연 채 시즌이 지난 시즌·닫힌 시즌인 것을 앎"(C-454g), `09-past-season.md` 카드 줄의 예외.
