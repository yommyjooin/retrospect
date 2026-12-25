> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #737 10번), 2026-12-24. 상태: 구현 뒤(4891cb83·4df1c0fe·1c06e77a).
>
> 마지막 실행 2026-12-24(75a44a7e 위): 이 폴더는 chromium-390과 webkit-390에서 모두 통과했다.
> 가짜 기기의 글꼴 붙잡기는 `document.fonts` 객체가 아니라 그 prototype을 바꾼다. WebKit은 메모리 정리 때 그 객체를 다시 만들어 덮어쓴 `load`가 사라졌고, "만드는 중" 카드가 완성돼 T9가 흔들렸다.

# 인수 테스트: 초대장 보내기 (#737)

#766(2026-12-25 대표 "엽서 이미지를 카톡에 보내는걸 빼줘", 명세 b4cd1530): 공유는 늘 `{text, url}`만 보낸다. 엽서 그림은 시트 미리보기로만 남는다. T2·T3·T7은 없어졌고 T21–T27·N9가 새로 생겼다. 이 변경은 `acceptance-change`다.

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/invite-card-737.md`(967ded3c, #766은 b4cd1530, 시험 문장 T1–T27·N1–N9, 분기표), 요구사항 `docs/product/requirements/invite-card.md`, 문구 `docs/content/737-invite-card-copy.md`(추천안). ❓는 기본값으로 시험한다: Q0-737a B(주인 아닌 사람 입구도 초대 시트 + 카드), Q0-737d A(공유 창이 없으면 링크만 복사, 내려받기 없음), Q0-737b A(공개 후 날짜 줄 없음), Q0-737e(계정 삭제 접힌 목록의 "이미 보낸 초대장"은 `../contribute-737/delete-kept-list.e2e.ts`가 본다).

## 실행

| 명령(`web/`)                                                                          | 하는 일       |
| ------------------------------------------------------------------------------------- | ------------- |
| `npx playwright test tests/acceptance/invite-card --project=chromium-390 --workers=1` | 이 폴더의 e2e |

- CI: `web-e2e` 작업의 `playwright test --list` 검사 목록(ci.yml, `tests/rules/ci-steps.test.ts`)에 `invite-card/card.e2e.ts`, `invite-card/share.e2e.ts`, `invite-card/entries.e2e.ts`, `invite-card/og.e2e.ts`, `invite-card/session.e2e.ts`를 넣어야 한다(ci.yml은 PM이 고친다).

## 테스트 방식

- 가짜 API는 `../flow-04/fake-api.ts`(고치지 않음)를 쓴다. 시계는 서울 2026-12-08 10:00, 기본 공개일 2026-12-25 19:00 → 날짜 글자 "12월 25일". 내 시즌 주인 닉네임 "솔방울", 남의 시즌 주인 "귤껍질", 시즌 이름 "우리들의 크리스마스", 코드 `7K3M-Q9TD`.
- 가짜 기기 `card-device.ts`(브라우저 API 경계만):
  - 캔버스 `fillText`·`strokeText`·`drawImage`·`toBlob`을 감싸 적는다. 카드 캔버스는 1200×900(카드 만들기 4)이다. "그린 글"은 카드 캔버스가 받은 글이다. 글마다 `measureText` 너비와 `getTransform`으로 카드 안 자리를 잰다.
  - 같은 글을 바로 다시 그린 것(그림자 등)은 하나로 보고, 그린 순서대로 공백 없이 이어 붙여 "들었다·없다"를 본다. 시즌 이름 줄·보내는 사람 줄은 다른 글과 겹치지 않는 글자로 만든 값(`TITLE_40`, `NICK_20`)을 쓰고 세로 자리(6px 안)로 묶어 줄을 센다.
  - 고장(`armFault`): `getContext('2d')`가 null, `toBlob`이 null, `fillText`가 예외. 마당이 열린 뒤 "1200×900이거나 문서에 붙지 않은 캔버스"에만 건다.
  - `document.fonts.load`를 적고, `fonts: 'hang'`이면 끝나지 않게 둔다. 3초 상한은 `stopClock`(정해 둔 시각 NOW + 10분에 `page.clock.pauseAt`. 지금을 읽지 않는다) 뒤 `runFor(2_900)`·`runFor(200)`으로 본다.
  - `navigator.share`·`canShare`: `files`(파일 공유) / `linkOnly`(파일이 든 데이터에만 false, 링크 공유) / `none`. 결과 resolve·abort·notAllowed·pending. 공유 부름의 키·글·파일(이름·type·PNG 서명·가로세로)과 부른 순간 카드 `img`가 있었는지를 적는다. `files` 기기에서도 앱이 파일을 넘기지 않는지 본다(#766).
  - 클립보드 ok·fail(클립보드 API와 복사 대체 둘 다). `URL.createObjectURL`·`revokeObjectURL`, `a[download]` 누름, `sendBeacon`, 토스트(`role=status·alert`, MutationObserver로 잠깐 뜬 것도)를 적는다.
- "더 일어나지 않는다"는 결과를 기록으로 확인한 뒤 화면이 20번 그리게 두고(`letFramesPass`) 본다. 다음 동작을 시간으로 기다리지 않는다.
- 셀렉터: 시트 `dialog` 이름 "초대장 보내기", 카드 `img`(이름에 "초대장"), 만드는 중 `role=status` "초대장을 만드는 중", 주 단추 "초대장 보내기"/"공유하기", 보조 "링크 복사"·"코드 복사".

## 시험 문장 ↔ 테스트

| 번호 | 테스트                                                                                                                                                                                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1   | `card.e2e.ts` `owner_before_reveal_sheet_shows_the_card_img_with_alt_nickname_title_and_reveal_day`                                                                                                                                                             |
| T4   | `share.e2e.ts` `abort_error_shows_no_toast_copies_nothing_downloads_nothing_and_keeps_the_sheet`                                                                                                                                                                |
| T5   | `share.e2e.ts` `not_allowed_error_copies_the_invite_link_once_and_shows_one_link_copied_toast`                                                                                                                                                                  |
| T6   | `share.e2e.ts` `not_allowed_error_and_a_failed_copy_show_one_copy_failed_toast`                                                                                                                                                                                 |
| T8   | `share.e2e.ts` `without_a_share_sheet_send_copies_the_link_shows_link_copied_and_downloads_nothing`                                                                                                                                                             |
| T9   | `share.e2e.ts` `pressing_send_while_making_shares_the_same_text_and_url_right_away`, `pressing_send_while_making_without_a_share_sheet_copies_the_link_right_away`                                                                                         |
| T10  | `share.e2e.ts` `second_press_while_open_is_ignored_share_is_called_once__{resolve,abort,notAllowed}`                                                                                                                                                            |
| T11  | `card.e2e.ts` `card_failure_hides_the_card_place_names_the_main_button_share_and_shows_no_toast__toBlobNull`                                                                                                                                                    |
| T12  | `entries.e2e.ts` `closed_season_entry_keeps_its_name_but_draws_no_card_and_shares_the_plain_invite_sentence`                                                                                                                                                  |
| T13  | `card.e2e.ts` `logged_out_card_from_people_tab_has_no_sender_line_and_alt_starts_with_invite_card`, `before_nickname_card_from_head_has_no_sender_line_and_alt_starts_with_invite_card`                                                                         |
| T14  | `card.e2e.ts` `after_reveal_card_has_no_date_line_and_alt_has_no_reveal_day`                                                                                                                                                                                    |
| T15  | `card.e2e.ts` `a_40_character_title_takes_at_most_three_lines_ending_with_ellipsis_if_cut`, `a_20_character_nickname_sender_line_takes_at_most_two_lines_ending_with_ellipsis_if_cut`, `every_drawn_text_stays_inside_the_card`                                 |
| T16  | `card.e2e.ts` `fonts_that_never_load_are_given_up_after_three_seconds_and_the_card_is_ready`                                                                                                                                                                    |
| T17  | `card.e2e.ts` `closing_the_sheet_revokes_the_preview_object_url`                                                                                                                                                                                                |
| T18  | `entries.e2e.ts` `non_owner_head_button_opens_the_sheet_with_a_card_and_does_not_call_share__{not-joined,before-nickname}`, `../flow-02/head-share.e2e.ts` `head_button_opens_the_invite_sheet_without_calling_share__{participant,not-joined,before-nickname}` |
| T19  | `entries.e2e.ts` `only_me_season_owner_yard_has_no_invite_card_entry`(옛 이름 "초대 링크 보내기"도 없어야 한다. `../flow-02/solo-note.e2e.ts`도 새 이름으로 본다). 지난 시즌 화면은 "빠진 줄" |
| T20  | `og.e2e.ts` `invite_address_html_has_og_title_description_image_and_site_name`, `og_image_is_a_versioned_png_that_answers_200_with_its_declared_size`                                                                                                           |
| T21 | `share.e2e.ts` `send_shares_only_the_two_line_text_and_the_invite_url_without_the_image__{files,linkOnly}`, `a_device_with_share_but_no_can_share_gets_the_same_text_and_url` |
| T22 | `share.e2e.ts` `the_text_reads_exactly_as_the_spec_example`, `a_participant_shares_their_own_nickname_not_the_owners` |
| T23 | `share.e2e.ts` `a_reveal_day_in_another_year_uses_the_drawn_date_line_with_the_year_and_one_period` |
| T24 | `share.e2e.ts` `logged_out_text_starts_without_a_nickname`, `before_nickname_text_starts_without_a_nickname` |
| T25 | `share.e2e.ts` `after_reveal_the_second_line_is_only_the_quoted_title` |
| T26 | `entries.e2e.ts` `closed_season_entry_keeps_its_name_but_draws_no_card_and_shares_the_plain_invite_sentence` |
| T27 | `share.e2e.ts` `after_a_card_failure_share_sends_the_same_text_and_url`(시즌 이름 40자), `a_40_character_title_is_in_the_text_in_full` |
| N1   | `card.e2e.ts` `owner_card_draws_no_question_answer_body_people_count_or_other_nicknames`, `participant_card_never_draws_the_owner_nickname_or_other_people`                                                                                                     |
| N2   | `card.e2e.ts` `opening_and_closing_the_sheet_sends_no_api_request`                                                                                                                                                                                              |
| N3   | T5·T6·T8 테스트와 `without_a_share_sheet_a_failed_copy_shows_one_copy_failed_toast`(한 번에 보인 토스트 수 1, 서로 다른 글 1)                                                                                                                                   |
| N4   | T4 테스트(복사·토스트·`a[download]`·Playwright `download` 없음)                                                                                                                                                                                                 |
| N5 | `share.e2e.ts` `expectTextAndUrl`을 쓰는 모든 테스트(부름의 키가 `text`·`url` 둘뿐), 닫힌 시즌은 T26 |
| N6   | `share.e2e.ts` `sharing_twice_shows_no_count_and_sends_no_request_or_beacon`                                                                                                                                                                                    |
| N7   | `card.e2e.ts` `card_draws_only_same_origin_pictures`                                                                                                                                                                                                            |
| N8   | `og.e2e.ts` `og_values_carry_no_season_title_nickname_or_invite_code`                                                                                                                                                                                           |
| N9 | T21–T27 테스트(글 전체를 글자 그대로 견줌) |

## 분기표 줄 ↔ 테스트

"들어오는 길"

| 줄                                                     | 테스트                                                                                                                                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 시즌 만든 직후                                         | `entries` `right_after_creating_a_link_season_the_sheet_shows_a_card`                                                                                                  |
| 마당 머리 × 시즌 주인                                  | `entries` `owner_yard_head_button_named_send_invite_card_opens_the_sheet_with_a_card`                                                                                  |
| 마당 머리 × 주인 아닌 로그인한 사람                    | `entries` `non_owner_head_button_opens_the_sheet_with_a_card_and_does_not_call_share__*`                                                                               |
| [함께한 사람] 맨 아래 × 주인 아닌 사람(로그인 전 포함) | `entries` `logged_out_people_tab_bottom_button_opens_the_sheet_with_a_card_without_sender`, `non_owner_logged_in_people_tab_bottom_button_opens_the_sheet_with_a_card` |
| [함께한 사람] 맨 아래 × 시즌 주인                      | `entries` `owner_people_tab_bottom_button_opens_the_sheet_with_a_card`                                                                                                 |
| 관리 초대 줄                                           | `entries` `manage_invite_row_opens_the_sheet_with_a_card`                                                                                                              |
| 혼자 → 링크로 바꾼 뒤                                  | `entries` `switching_only_me_to_link_opens_the_sheet_with_a_card`                                                                                                      |
| 입구 없음(혼자) | T19 테스트 |
| 입구 없음(지난 시즌 화면) | 없음(아래 "빠진 줄") |
| 로그인 전 머리 공유 버튼 없음                          | `logged_out_people_tab_…`(시트가 닫힌 마당에 이름 "초대장 보내기" 버튼 0개)                                                                                            |
| 닫힌 시즌에도 입구 이름 "초대장 보내기"                | T12 테스트                                                                                                                                                             |

"시즌과 카드"

| 줄                        | 테스트                                                                    |
| ------------------------- | ------------------------------------------------------------------------- |
| 링크 × 열린 × 공개 전     | T1                                                                        |
| 링크 × 열린 × 공개 후     | T14, `entries` `after_reveal_the_entry_still_opens_the_sheet_with_a_card` |
| 닫힌 시즌                 | T12                                                                       |
| 주인 없는 시즌            | 없음(아래 "빠진 줄")                                                      |
| 혼자 시즌 | T19 |
| 지난 시즌 화면 | 없음(아래 "빠진 줄") |
| 지운 시즌                 | 없음(아래 "빠진 줄")                                                      |

"카드 만들기"

| 줄                                | 테스트                                                                              |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| 모두 됨                           | T1, `card_is_one_1200x900_png_made_with_to_blob`                                    |
| `getContext('2d')` null           | `card_failure_…__noContext`                                                         |
| `toBlob` null                     | `card_failure_…__toBlobNull`                                                        |
| 그리기 중 예외                    | `card_failure_…__throwDraw`                                                         |
| 글꼴 3초 넘음                     | T16                                                                                 |
| 얼굴 그리기만 실패                | 없음(아래)                                                                          |
| 네트워크 끊김                     | `offline_the_card_is_still_ready_and_no_toast_shows`                                |
| 1 시트가 열릴 때 만든다           | `while_making_the_card_place_says_making_as_a_status_and_the_main_button_says_send` |
| 2 `fonts.load(글꼴, 그릴 글)`     | T16(그릴 글에 큰 문장 글자)                                                         |
| 7 열린 동안 한 번, 다시 열면 새로 | `the_card_is_made_once_while_the_sheet_is_open_and_again_when_it_reopens`           |
| 8 닫으면 주소를 푼다              | T17                                                                                 |
| 9 서버를 부르지 않는다            | N2                                                                                  |

"공유"

| 줄                                    | 테스트                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 공유 창 × 보냄 | T21 |
| 준비됨 × 공유 창 × `AbortError`     | T4                                                                                               |
| 준비됨 × 공유 창 × 거절 → 복사 성공 | T5                                                                                               |
| 준비됨 × 공유 창 × 거절 → 복사 실패 | T6                                                                                               |
| 0-15 공유 결과 표의 나머지 줄 | `../flow-04/invite-share.e2e.ts` 전체, `../flow-02/head-share.e2e.ts` |
| 준비됨 × 공유 창 없음 × 복사 성공     | T8                                                                                               |
| 준비됨 × 공유 창 없음 × 복사 실패     | `without_a_share_sheet_a_failed_copy_shows_one_copy_failed_toast`                                |
| 만드는 중 × 어느 길이든               | T9                                                                                               |
| 실패 또는 없음 × "공유하기"           | `share` `after_a_card_failure_share_sends_the_same_text_and_url`, T12                                          |
| 열린 동안 다시 누름                   | T10                                                                                              |
| 보조 "링크 복사"·"코드 복사"          | `link_copy_and_code_copy_copy_the_link_and_the_code_with_their_toasts`                           |

"접근성"

| 줄                                | 테스트                                                                     |
| --------------------------------- | -------------------------------------------------------------------------- |
| `alt` 세 가지                     | T1, T13, T14, T15                                                          |
| 만드는 중 `role="status"`         | `while_making_…`                                                           |
| 카드 실패: 카드 자리 숨김         | `card_failure_…`                                                           |
| 주·보조 단추 이름, 48px           | `sheet_title_main_and_secondary_buttons_and_selectable_link_and_code_text` |
| 화면 순서 6 주소·코드 글자 고르기 | 같은 테스트                                                                |

"경계"

| 줄                          | 테스트                                        |
| --------------------------- | --------------------------------------------- |
| 시즌 이름 40자, 닉네임 20자 | T15                                           |
| 시트를 연 채 공개 시각이 지남 × 보냄 | `share.e2e.ts` `the_text_keeps_the_date_line_of_the_open_sheet_after_the_reveal_time_passes` |
| 시트를 닫고 바로 다시 엶    | `the_card_is_made_once_…`(새 주소, 만든 수 2) |
| 혼자 → 링크로 바꾼 직후     | `switching_only_me_to_link_…`                 |
| 다른 탭에서 로그아웃 → 다음 카드는 보내는 사람 없음 | `session.e2e.ts` `after_another_tab_logs_out_the_next_card_has_no_sender_line`, `a_late_profile_response_from_before_logout_does_not_put_the_old_nickname_on_the_card`, `after_logging_in_as_another_account_the_card_shows_the_new_nickname_only`(`web-client-auth.md` 세션 세대) |
| 혼자 시즌(입구 없음) × 다른 탭에서 로그아웃, 공개 전·후. 마당이 링크 오류 화면으로 바뀐다(`login-change-754.md` "일어난 일" 8, Q1-754a A) | `session.e2e.ts` `after_another_tab_logs_out_an_open_only_me_yard_has_no_invite_entry__{before,after}-reveal`. 짝: `after_another_tab_logs_out_an_open_link_yard_keeps_the_people_tab_entry__{before,after}-reveal` |
| 혼자 시즌 × 세션이 끝난 뒤 다시 불러오지 않고 로그인 → 머리와 [함께한 사람]에 입구 없음 | `session.e2e.ts` `only_me_yard_after_login_again_has_no_invite_entry__{길}`. 로그아웃한 혼자 시즌에는 마당이 남지 않으므로(Q1-754a A) 길은 둘이다: 남기기가 401을 받은 뒤 이 탭에서 로그인 `leave-401-{before,after}-reveal`, `leave-401-refused-already-answered-{before,after}-reveal`(409), `leave-401-failed-503-{before,after}-reveal`과, 링크 오류 화면에서 다른 탭의 로그인을 따라감 `login-in-another-tab-{before,after}-reveal` |
| 링크 시즌(위의 짝) × 로그아웃한 마당에서 다시 불러오지 않고 로그인 → [함께한 사람]에 입구 있음 | `session.e2e.ts` `link_yard_after_login_again_has_the_people_tab_entry_and_it_opens_the_sheet__{길}`. 길: `read-sheet-login-button-after-reveal`, `leave-{before,after}-reveal`, `leave-refused-already-answered-{before,after}-reveal`, `leave-failed-503-before-reveal`, `login-in-another-tab-{before,after}-reveal`. 머리 입구는 `read-sheet-login-button-after-reveal`에서만 본다. 카카오는 페이지를 새로 열어 메모리에 남는 값이 없으므로 넣지 않았다. [관리]·혼자 시즌 안내·늦게 온 앞 계정 응답은 `../login-change`가 본다 |
| 초대 조회는 404, 내 시즌 목록에서는 링크 시즌 × 새로 연 때 → 입구가 있고 시트가 열린다(명세에 없음, PM 기대 2026-12-25) | `session.e2e.ts` `link_season_with_a_404_invite_lookup_has_the_invite_entry_and_it_opens_the_sheet__fresh-open` |
| 그 밖의 경계 줄 | 없음(아래) |

## 빠진 줄과 이유

- T19 지난 시즌 화면: 그 화면은 [1/8 전]이라 아직 없다(`09-past-season.md`). 지금 지난 시즌 주소는 공개 후 마당을 보인다. 지난 시즌 화면을 만드는 작업이 이 줄의 시험을 쓴다.
- 주인 없는 시즌: 가짜 API(`flow-04`)에 주인 없는 시즌(`owner_nickname` null) 선택이 없다. 화면이 쓰는 값이 같아(보내는 사람 = 나) 남의 시즌 시험과 같은 길이다.
- 지운 시즌: 링크가 열리지 않는다(10-C). 지운 시즌 시험은 흐름 04가 이미 본다.
- 얼굴 그리기만 실패: 구현을 보지 않고는 얼굴 그리기만 실패시킬 경계가 없다.
- T13 "얼굴을 그리지 않는다": 얼굴 그림을 구현과 상관없이 가릴 수 없다. 대신 보내는 사람 있음의 얼굴이 `GET /me/profile` 아이콘을 따른다(`the_sender_face_comes_from_my_profile_icon`)와 보내는 사람 없음의 글·`alt`를 본다.
- 카드 만들기 7 "앞 만들기가 끝나지 않았으면 그 결과는 버린다": 앞·뒤 결과가 같은 그림이라 화면에서 가를 수 없다.
- 경계 "시트를 연 채 다른 기기에서 값이 바뀜·시즌을 닫음", "이미 보낸 초대장", "받는 사람이 링크를 엶", "앱 안 브라우저": 카드는 연 때의 값 그대로라는 줄이다. 공유 창이 없는 앱 안 브라우저는 T8과 같은 길이다. 나머지는 화면 밖(이미 보낸 그림) 또는 기존 흐름(초대 말풍선)이다.

## 모호한 점

- 주 단추 자리: `invite-card-737.md` "0-15에서 바뀌는 것"은 "3(맨 아래)"의 이름만 바꾼다고 읽힌다. 시안 1224 10절 A-1(대표 12-24 "추천대로")은 "링크·코드 복사는 아래 보조"다. `../flow-04/invite-share.e2e.ts`는 시안을 따른다(카드 → 주 단추 → 복사 둘). 닫힌 시즌·카드 실패의 "지금 시트 그대로"가 옛 순서(맨 아래)까지 뜻하는지도 명세에 없다. 시험하지 않는다.
- 닫힌 시즌의 시트 제목: 명세에 없다. 제목을 보지 않고 초대 코드로 시트를 찾는다.
