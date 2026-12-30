# #714 2차 인수 테스트: 읽기 시트·얼굴 → 아지트·아직 못 보는 아지트

- 이슈: #714 2차 묶음(PM 번호 6–11, 13, 14, 17–20). 쓴 사람: test-designer. 구현(`web/src`)은 읽지 않고 명세로만 썼다.
- 명세(커밋 43323b61, 53c417ff):
  - `docs/design/flows/07-after-reveal.md` "[질문] 칸: 접힌 줄과 펼침 (12-22 #714)", "[함께한 사람] 칸" 접힌 줄 미리보기, "누르는 곳 → 결과", "함께하지 않은 사람의 읽기 시트"
  - `docs/design/flows/11-azit-diary.md` "얼굴 누르기 → 아지트 (12-22 #714)" 자리 표·공통 규칙, "공개 전 말풍선과 누르기", "아직 못 보는 아지트"
  - `docs/design/flows/02-yard-before.md` 아지트 길, `16-owner-decisions.md`, `17-conflicts.md` C-714e·C-714f, `docs/product/requirements/azit.md`
- 시안: `design/explorations/1222-714/azit-714-r5.md`·`feedback-714-r5.html`(읽기 시트), `azit-714-r2.md` G(G1 + 팻말).

## 실행

```
cd web
PW_PORT=4716 npx playwright test tests/acceptance/feedback-714-w2 --project=chromium-390 --workers=1
```

CI 목록(`.github/workflows/ci.yml`, `web/tests/rules/ci-steps.test.ts`)에 이 폴더를 더하는 것은 PM 몫이다.

## 테스트 방식과 가정

- 시간으로 기다리지 않는다. 화면 상태(펼침 `aria-expanded`, 링크 나타남, "돌아가기" 보임, heading)를 기다린다.
- 가짜 API는 다른 폴더 것을 쓴다(흐름 02·03, `../hanmadi`, `../season-view/fake.ts`, `../flow-04`, `../azit-visit`, `../closed-season`).
  흐름 03 가짜에는 `GET /azits/*`가 없어서 이 폴더 `helpers.ts` `routeAzits`가 그 위에 `page.route`를 하나 더 건다(나중에 건 route가 먼저 받는다).
  판정 함수가 `"room"`이면 200(흐름 03 시즌 한 줄), `"locked"`이면 404 `not_found`. 흐름 02 가짜는 모르는 경로에 404를 준다.
- 아지트 링크는 접근 이름이 아니라 `a[href]`의 디코딩한 경로로 찾는다(`/azit/{닉네임}`, 나는 `/azit`). 링크 글은 content-writer 몫이다.
- "얼굴 + 닉네임을 묶은 링크 하나"는 링크 글에 닉네임이 있고, 링크 안에 글 없는 12×12 이상 요소(얼굴)가 있는 것으로 본다.
- 아직 못 보는 아지트는 카드의 "돌아가기"(단추 또는 링크)와 heading "{닉네임}의 아지트"로 알아본다. 카드 한 줄의 글은 보지 않는다(content-writer가 정하는 중).
  네 경우가 같은지는 닉네임을 `{N}`으로 바꾼 정말 보이는 글·body aria 스냅샷·아래 탭 밖 단추와 링크 이름으로 견준다.
- 내 답 카드는 이름과 상관없이 "읽기 시트 안 단추 중 글에 `(나)`가 든 것"으로 찾는다(`../flow-03/helpers.ts` `myCards`). 접근 이름 "내 답, 읽기"(#870)는 `../my-answer/card-opens-read.e2e.ts`가 본다.

## 구현이 맞춰야 할 공개 이름

| 이름                                              | 뜻                                              | 정한 곳                                    |
| ------------------------------------------------- | ----------------------------------------------- | ------------------------------------------ |
| 접힌 줄 접근 이름 `{질문}` / `{질문}, 내 답 있음` | 읽는 사람 [질문] 접힌 줄(공개일 질문 카드 포함) | 07 "접힌 줄" 표                            |
| `[data-face-stack]` (aria-hidden)                 | 접힌 줄 단추 안 얼굴 묶음                       | test-designer, PM 받음(12-23)              |
| `[data-face="me"]` / `[data-face="other"]`        | 묶음 안 얼굴 하나(내 얼굴 / 남의 얼굴)          | test-designer, PM 받음(12-23)              |
| 묶음 안 글 `+{n}`                                 | 7명 이상일 때                                   | 07 "접힌 줄" 표                            |
| 단추 `이 질문에 답 쓰기`(이름에 이 글이 든다)     | 펼친 줄 맨 아래 쓰기 줄                         | 07 "펼침" 표                               |
| heading `{닉네임}의 아지트`                       | 아직 못 보는 아지트 화면                        | 11 "아직 못 보는 아지트" 글 줄             |
| 단추 또는 링크 `돌아가기`                         | 아직 못 보는 아지트 카드                        | 11 같은 곳(글은 바뀔 수 있음, 모호한 점 6) |

## 명세 문장 → 테스트

### 17. 읽는 사람 [질문] 접힌 줄 (`read-sheet-rows.e2e.ts` "folded question row")

| 명세 문장                            | 테스트                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| 칩·미리보기가 없다                   | `folded_rows_have_no_write_or_my_answer_chip_and_no_my_answer_preview`                                                         |
| 이름 "{질문}" / "{질문}, 내 답 있음" | `folded_row_name_is_the_question_or_question_comma_my_answer_exists`                                                           |
| 묶음은 aria-hidden                   | `the_face_stack_is_aria_hidden_so_the_row_name_carries_no_people_or_count`                                                     |
| 6명 이하면 모두(경계 6)              | `six_people_on_a_question_show_six_faces_and_no_plus_badge`, `with_six_people_including_me_all_six_faces_show_with_mine_first` |
| 7명 이상이면 5 + "+{n−5}"(경계 7)    | `seven_people_on_a_question_show_five_faces_and_plus_two`                                                                      |
| 내 얼굴 맨 앞(시안 12명 예)          | `twelve_people_with_me_show_me_first_four_others_and_plus_seven`, `fifteen_people_show_five_faces_and_plus_ten`                |
| 사람 수로 센다(한 사람 두 답)        | `a_person_with_two_answers_on_one_question_counts_once`                                                                        |
| 내 답 없는 질문에는 내 얼굴 없음     | `a_question_i_did_not_answer_has_no_face_of_mine`                                                                              |
| 내 나만 보는 답도 내 화면에서는 든다 | `my_private_answer_puts_my_face_first_on_my_screen_and_the_row_says_my_answer_exists`                                          |
| 답 없는 질문: 묶음 없음, 빈칸 없음   | `a_question_without_answers_has_no_face_stack_or_placeholder`                                                                  |

### 18. 펼침 (`read-sheet-rows.e2e.ts`)

| 펼침 표 줄                                              | 테스트                                                                                                                                                                                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 내 답 있음 × 열린 시즌: 맨 위 카드 전체가 단추(48 이상) | `my_card_is_at_the_top_of_the_unfolded_row_as_one_button_of_at_least_48px`                                                                                                                                         |
| 누르면 내 답 읽기(#870)                                 | `pressing_my_card_in_an_open_season_opens_my_answer_in_read_mode_not_edit`, `saving_an_edit_opened_from_my_card_patches_the_body_and_returns_to_the_yard_with_a_toast`                                             |
| 나만 보는 답도 같은 읽기                               | `my_private_card_opens_the_same_read_mode_and_a_tap_edits_it`                                                                                                                                                                        |
| 한 질문에 내 답 둘 이상                                 | `two_answers_of_mine_on_one_question_are_both_on_top_in_written_order_and_each_edits_itself`                                                                                                                       |
| 내 답 없음 × 열린 시즌: 맨 아래 "이 질문에 답 쓰기"(48) | `a_row_without_my_answer_ends_with_the_write_line_below_others_cards`                                                                                                                                              |
| 누르면 종이 글쓰기(새 답)                               | `pressing_the_write_line_opens_a_new_paper_writer_for_that_question`                                                                                                                                               |
| 남기면 그 질문에, 마당 + 토스트                         | `leaving_from_the_write_line_posts_to_that_question_and_returns_to_the_yard_with_a_toast`                                                                                                                          |
| 남긴 뒤 줄 이름·내 카드                                 | `after_leaving_the_new_answer_the_row_says_my_answer_exists_and_my_card_is_on_top`                                                                                                                                 |
| 펼쳐도 칩 없음                                          | `no_chip_appears_in_a_readers_sheet_when_rows_are_unfolded`                                                                                                                                                        |
| 답 없는 시즌 주인                                       | `an_answerless_owner_gets_the_write_line_on_every_unfolded_row_and_no_my_card`                                                                                                                                     |
| 내 답 있음 × 닫힌 시즌: 읽기 전용                       | `pressing_my_card_in_a_closed_season_opens_my_answer_read_only`                                                                                                                                                    |
| 내 답 없음 × 닫힌 시즌: 쓰기 줄 없음                    | `a_row_without_my_answer_in_a_closed_season_has_no_write_line`                                                                                                                                                     |
| 닫힌 시즌 접힌 줄도 같다                                | `closed_season_folded_rows_keep_the_same_names_and_faces`                                                                                                                                                          |
| 공개일 질문 카드도 같다                                 | `reveal_question_card_with_my_answer_shows_my_card_on_top_that_opens_read_mode`, `reveal_question_card_without_my_answer_shows_the_write_line_that_posts_to_it`, `reveal_question_card_in_a_closed_season_has_no_write_line` |

### 19. 함께하지 않은 사람 (`read-sheet-rows.e2e.ts` "non-readers")

| 명세 문장                                                 | 테스트                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 로그인한 함께하지 않은 사람: 칩 그대로, 묶음·쓰기 줄 없음 | `a_logged_in_outsiders_reading_sheet_keeps_write_chips_and_has_no_face_stack_or_write_line` |
| 나만 보는 답만 있는 사람: "내 답" 칩 그대로               | `a_person_with_only_private_answers_keeps_the_my_answer_chip`                               |
| 닫힌 시즌 × 나만 보는 답만 있는 사람                      | 기존 `../closed-season/after-reveal.e2e.ts`(그대로)                                         |

### 20. [함께한 사람] (`people-preview.e2e.ts`)

| 명세 문장                                             | 테스트                                                                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 2명이어도 모두 접힘(R4-C 안 씀)                       | `with_only_two_people_every_person_row_still_starts_folded`, `with_three_people_every_person_row_still_starts_folded` |
| 미리보기 = 첫 답의 첫 줄                              | `a_folded_row_shows_the_first_line_of_that_persons_first_answer`                                                      |
| 질문 글·우표 번호 없음                                | `the_preview_has_no_question_text_and_no_stamp_number`                                                                |
| "첫 답"은 답 줄 순서(질문 순서)의 첫 답               | `the_first_answer_follows_the_question_order_not_the_order_it_was_written`                                            |
| 첫 줄만                                               | `a_multi_line_first_answer_previews_only_its_first_line`                                                              |
| 답 없는 시즌 주인은 미리보기 없음                     | `an_answerless_owners_row_has_no_preview_line_and_no_placeholder`                                                     |
| 펼치면 미리보기 없음                                  | `unfolding_a_person_removes_the_preview_line_above_the_list`                                                          |
| 내 줄(내 화면에서 나만 보는 답 포함)                  | `my_row_previews_my_first_answer_even_when_it_is_private_on_my_screen`                                                |
| 미리보기는 aria-hidden, 사람 줄 이름 그대로(PM 12-23) | `the_preview_is_aria_hidden_and_the_person_row_name_stays_nickname_and_answer_list`                                   |
| 첫 줄 = 첫 줄바꿈까지, 한 줄 말줄임(PM 12-23)         | `a_long_first_line_is_cut_to_one_line_with_an_ellipsis`                                                               |
| 개수 없음(원칙)                                       | `the_preview_line_carries_no_counts`                                                                                  |

### 6·7·8·9. 얼굴 → 아지트 링크 (`azit-links.e2e.ts`)

| 11 자리 표 줄                                 | 테스트                                                                                                                                                                                                                                                                                       |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9 질문별 넘겨보기 쓴 사람                     | `question_flip_author_is_one_link_of_face_and_nickname_to_their_azit`, `pressing_the_flip_author_opens_their_azit_and_device_back_returns_to_the_yard_address`, `the_author_link_follows_the_card_when_flipping_to_the_next_person`, `a_nickname_with_a_space_opens_that_exact_azit_address` |
| 9 내 카드 → `/azit`                           | `my_card_author_in_the_question_flip_links_to_my_own_azit`, `my_person_flip_from_my_ornament_links_to_my_own_azit`                                                                                                                                                                           |
| 9 사람별 넘겨보기 머리                        | `person_flip_from_the_sheet_links_that_person_to_their_azit`                                                                                                                                                                                                                                 |
| 9 한 통씩 넘겨 읽기 카드(PM 12-23: 같은 규칙) | `one_by_one_flip_card_author_is_a_link_to_that_persons_azit_and_follows_the_card`                                                                                                                                                                                                            |
| 10 넘겨보기 한마디 쓴 사람                    | `a_comment_author_is_one_link_of_face_and_nickname_to_their_azit`, `my_own_comment_author_links_to_my_own_azit`                                                                                                                                                                              |
| 10 지우기·숨기기는 링크 밖                    | `the_delete_button_on_my_comment_is_not_part_of_the_link_and_stays_on_the_card`, `the_hide_button_on_a_comment_to_my_answer_is_not_part_of_the_link_and_stays_on_the_card`                                                                                                                   |
| 11 한 장 화면 한마디(남의 아지트·다이어리)    | `visited_azit_one_page_comment_author_links_to_their_azit`, `diary_one_page_comment_author_links_to_their_azit_and_mine_to_my_own`                                                                                                                                                           |
| 13 남의 아지트 시즌 안 주인 줄                | `the_owner_row_links_to_the_owners_room`                                                                                                                                                                                                                                                     |
| 15 시즌 관리 함께한 사람 보기(공개 전·후, 나) | `before_reveal_every_person_is_a_face_and_nickname_link_to_their_azit_and_mine_to_my_own`, `after_reveal_every_person_is_still_a_link_to_their_azit`, `pressing_a_person_in_manage_opens_their_azit_and_device_back_returns_to_manage`                                                       |

### 10. 링크가 없는 자리 (`no-link.e2e.ts`, `before-reveal-bubble.e2e.ts`)

| 11 자리 표 줄                                                  | 테스트                                                                                                                                                   |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 공개 전 뒷모습(함께하지 않은 사람)                           | `an_outsider_tapping_a_back_figure_sees_the_anonymous_bubble_without_any_azit_link`                                                                      |
| 로그인 전(공개 전)                                             | `a_logged_out_visitor_sees_no_azit_link_in_the_yard`                                                                                                     |
| 3 공개 후 무작위 얼굴(로그인 전·함께하지 않은 사람)            | `a_logged_out_visitor_after_reveal_sees_random_faces_without_any_azit_link`, `a_logged_in_outsider_after_reveal_sees_random_faces_without_any_azit_link` |
| 4 연출 중                                                      | `the_reveal_scene_has_no_azit_link_while_it_plays`                                                                                                       |
| 5 공개 후 마당 얼굴 장식 → 이름표 → 넘겨보기                   | `tapping_an_ornament_shows_the_name_tag_and_a_second_tap_opens_the_person_flip_not_the_azit`                                                             |
| 6 16–30명 장식                                                 | `a_sixteen_to_thirty_people_tree_has_no_azit_link`                                                                                                       |
| 7 읽기 시트 [질문] 답 카드 안 얼굴                             | `answer_cards_in_the_question_tab_hold_no_link_and_the_tab_has_no_azit_link`                                                                             |
| 8 [함께한 사람] 줄 안 얼굴(줄 옆 링크 그대로, 내 줄도 `/azit`) | `people_rows_hold_no_link_and_each_person_including_me_has_one_azit_link_beside_the_row`                                                                 |
| 12 시즌 안 목록 카드 아래 띠 얼굴                              | `a_season_page_list_card_holds_no_azit_link_for_the_comment_face`                                                                                        |

### 13. 공개 전 말풍선 (`before-reveal-bubble.e2e.ts`)

| 명세 문장                                  | 테스트                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 사람 누름은 지금처럼 말풍선                | `tapping_a_person_still_opens_the_bubble_with_the_reveal_line_and_does_not_leave_the_yard` |
| 닉네임 줄이 링크(48 이상, ›)               | `the_bubble_nickname_line_is_a_link_to_their_azit_at_least_48_high_ending_with_a_chevron`  |
| 공개 전이면 못 보는 아지트                 | `pressing_the_nickname_link_opens_the_not_yet_visible_azit_at_their_address`               |
| 뒤로 → 마당                                | `device_back_from_that_azit_returns_to_the_yard`                                           |
| 내 사람 → `/azit`                          | `my_own_bubble_links_to_my_own_azit`                                                       |
| 공개 안내 줄을 누르면 닫힘                 | `tapping_the_reveal_line_of_the_bubble_closes_it_without_leaving`                          |
| 같은 사람 다시 → 닫힘                      | `tapping_the_same_person_again_closes_the_bubble`                                          |
| [함께한 사람] 줄 → 시트 닫힘 → 같은 말풍선 | `a_people_tab_row_closes_the_sheet_and_opens_the_same_bubble_with_the_azit_link`           |

### 11·14. 아직 못 보는 아지트 (`azit-locked.e2e.ts`)

| 11 "아직 못 보는 아지트" 표 줄                                    | 테스트                                                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 네 경우(없는 닉네임·함께한 시즌 없음·옛 닉네임·시즌 안 주소) 같다 | `unknown_nickname_no_joint_season_old_nickname_and_season_address_show_the_same_screen`                                                                     |
| 팻말에 주소의 닉네임                                              | `the_sign_shows_the_nickname_from_the_address_even_for_an_unknown_nickname`, `the_nickname_shows_only_on_the_sign_and_the_head_title_not_again_on_the_card` |
| 보이는 머리 글 "{닉네임}의 아지트"(PM 12-23)                      | `the_visible_head_title_is_nickname_s_azit`                                                                                                                 |
| O의 아이콘·기념품·시즌 목록 없음, 다시 시도 없음                  | `the_screen_has_no_keepsakes_no_season_list_and_no_try_again`, `the_screen_reached_from_a_flip_card_shows_no_face_or_bubble_known_from_that_card`           |
| 누를 것: "돌아가기"와 ←                                           | `the_screen_has_a_back_arrow_and_only_the_two_ways_back_to_press`                                                                                           |
| "돌아가기"와 ←는 같은 곳                                          | `go_back_and_the_back_arrow_both_return_to_the_flip_i_came_from`                                                                                            |
| 움직임 줄이기                                                     | `with_reduced_motion_nothing_on_the_screen_keeps_moving`                                                                                                    |
| 14 공개 뒤 같은 주소 → 방, 연출 없음                              | `the_same_address_opens_the_room_once_the_server_allows_it_with_no_door_animation`, `the_same_link_inside_the_app_asks_the_server_again_and_opens_the_room` |
| 14 기기 저장 없음                                                 | `seeing_the_not_visible_azit_leaves_nothing_about_it_on_the_device`                                                                                         |

## 바꾼 기존 테스트(같은 커밋, acceptance-change)

공통: 읽는 사람 시트의 칩 → `../flow-03/helpers.ts` 새 도우미(`exactFoldRow`, `myCards`, `myCardWith`, `writeLines`, `openMyCardEditor`, `openWriteLine`, `readerCardOrder`).
`foldRow`는 "{질문}, 내 답 있음"도 받는다. `../flow-03-flip/helpers.ts` `openQuestionFlip(…, ME)`는 남의 카드로 열고 "이전 답"으로 내 장에 간다(07 "잃는 것").
함께하지 않은 사람·나만 보는 답만 있는 사람의 칩 시험은 그대로 두었다.

- `../feedback-714/read-sheet-chip.e2e.ts`: 9개 지우고 7개로 바꿈(README 6절). CI 목록의 파일 이름은 그대로다.
- `../flow-03/read-sheet.e2e.ts`: `question_rows_carry_my_answer_or_write_chips` → `question_rows_say_my_answer_exists_in_their_name_instead_of_chips`, `reveal_question_card_has_a_fold_row_and_a_write_chip_for_a_reader` → `…_and_no_write_chip_for_a_reader`, `reveal_question_without_answers_unfolds_to_nothing_but_write` → `…_but_the_write_line`, `answerless_owner_reads_others_answers_with_write_chips_everywhere` → `…_with_a_write_line_on_every_row`. 순서 시험(`unfolding_shows_my_answer_first_then_others_in_ganada_order` 등)은 `readerCardOrder`로, 230개 시험은 내 카드 4장 + 남의 카드 226장으로.
- `../flow-03/write.e2e.ts`: `write_chip_opens_…` → `write_line_opens_…`, `the_new_answer_shows_at_the_top_of_its_question_with_the_write_chip_now_my_answer` → `…_and_the_row_now_says_my_answer_exists`, `my_answer_chip_opens_the_editor_filled_with_the_private_link` → `my_card_opens_…`. 나머지는 여는 길만 바꿈.
- `../flow-03/last-visible.e2e.ts`, `owner-last-visible.e2e.ts`, `principles.e2e.ts`(읽는 사람 쪽 하나), `outsider.e2e.ts`(남긴 뒤 내 카드): 여는 길만.
- `../closed-season/after-reveal.e2e.ts`: `rows_and_reveal_card_have_no_write_chip_for_a_reader_in_a_closed_season` → `rows_and_reveal_card_have_no_chip_and_no_write_line_for_a_reader_in_a_closed_season`, `reader_sees_write_chip_on_rows_without_my_answer_and_on_reveal_card_in_an_open_season` → `reader_sees_the_write_line_…`. 읽는 사람의 칩 누름은 내 카드 누름으로. `../closed-season/open-season-backspace.e2e.ts`: 여는 길만.
- `../my-answer/preview.e2e.ts`: `collapsed_row_shows_my_preview_and_unfolding_hides_it`·`read_sheet_preview_row_has_no_dates_or_counts` → `a_readers_collapsed_rows_show_no_my_answer_preview_folded_or_unfolded_and_back`(C-714f).
- `../my-answer/read-mode.e2e.ts`: `after_reveal_my_answer_chip_opens_editable_read_mode_in_an_open_season` → `after_reveal_my_card_opens_my_answer_in_edit_state_in_an_open_season`(#870에서 `after_reveal_my_card_opens_editable_read_mode_in_an_open_season`). 닫힌 시즌 시험은 여는 길만. `edit-mode.e2e.ts`(공개 후 둘), `new-answer.e2e.ts`(`after_reveal_write_chip_…` → `after_reveal_write_line_…`): 여는 길.
- `../madang-delete/fixtures.ts` `openMineAfter`: 펼친 줄 내 카드로. `writeChipIn` → `foldRowIn`. `flow.e2e.ts` 지운 뒤 칩 검사 → 줄 이름 검사.
- `../face-change/everywhere.e2e.ts`: 내 카드는 `myCards`로.
- `../read-sheet-people/me-mark.e2e.ts` `my_answer_card_shows_my_nickname_with_the_me_mark`: 내 카드의 접근 이름(`^털실(나), `) 검사를 뺌(content-writer). `unfold.e2e.ts`: "쓰기" 칩 → 줄 이름.
- `../flow-03-flip/flip-write-and-failure.e2e.ts`, `../writer-esc/writer-esc.e2e.ts`, `../history-entries/kakao-leave-unfinished.e2e.ts`(읽는 사람 쪽 둘), `../azit-visit/yard-link.e2e.ts`(내 카드로 열기, "나가기" 뒤는 남은 것을 닫음): 여는 길.
- `../hanmadi/solo.e2e.ts`: `solo_season_question_flip_from_the_read_sheet_also_has_the_input`(입구 ② 내 답 카드 → 질문별 넘겨보기) → `solo_season_person_flip_from_the_read_sheet_people_tab_also_has_the_input`(입구 ③) + `solo_season_my_card_in_the_question_tab_opens_my_answer_read_mode_not_a_flip`. 07 혼자 시즌 절의 입구 표 ②는 #714 "잃는 것"과 부딪친다(planner에 알림).
- `../azit-visit/helpers.ts`: `NOT_VISITABLE`(글) → `notVisibleBack`("돌아가기"). `states.e2e.ts`: `unknown_nickname_shows_the_not_visitable_line_with_a_back_control` → `unknown_nickname_shows_the_not_yet_visible_azit_with_a_back_control`, `not_visitable_screen_does_not_show_the_nickname_or_keepsakes` → `not_visitable_screen_shows_the_address_nickname_on_the_sign_but_no_keepsakes`, 같은 화면 시험은 닉네임을 `{N}`으로 바꿔 견주고 300ms 기다림을 heading 기다림으로. `principles.e2e.ts`: 알아보는 법만.
- `../azit-visit/entry.e2e.ts`: `my_own_row_has_no_azit_link` → `my_own_row_has_the_same_link_to_my_own_azit`(11 자리 표 8).
- `../flow-02/helpers.ts` `personBubble`: 닉네임 뒤 짧은 글(›)을 받는다. `../flow-02/yard.e2e.ts`: `tapping_a_person_shows_nickname_and_reveal_date_without_a_way_to_answers` → `tapping_a_person_shows_nickname_and_reveal_date_with_only_the_azit_link_and_no_way_to_answers`.

## 모호한 점과 PM 판단(12-23)

PM이 12-23에 모두 답했다. 테스트는 아래 답을 따른다.

1. 시즌 관리 말풍선(`10-season-manage.md`) ↔ 11 자리 표 15: **11을 따른다**(링크 하나).
2. 나만 보는 답만 있는 질문 줄도 "{질문}, 내 답 있음": **그렇다**.
3. 내 카드의 접근 이름: ~~그대로(content-writer)~~ 12-27 #870 PM 판단 "내 답, 읽기". 카드를 찾는 법은 글 `(나)` 그대로다.
4. 사람 줄 미리보기: **보이는 글이되 aria-hidden.** 사람 줄 접근 이름은 지금 그대로("{닉네임}[(나)], 답 목록"). 기존 `person_row_screen_reader_name_is_nickname_and_answer_list`를 유지한다.
5. "첫 줄": **본문의 첫 줄바꿈까지, 그 줄을 한 줄 말줄임으로.**
6. "돌아가기" 글: **그대로**(바뀌면 `helpers.ts` `GO_BACK`, `../azit-visit/helpers.ts` `notVisibleBack`).
7. "{닉네임}의 아지트": **보이는 머리 글(heading).**
8. 말풍선 ›: **그대로**(글자·그림 둘 다 받는다).
9. r2 시안 카드 얼굴: **명세대로**(O의 얼굴 없음, 없는 닉네임에도 같은 화면).
10. 한 통씩 넘겨 읽기 카드 쓴 사람: **링크다**(넘겨보기와 같은 규칙). 테스트를 하나 더했다.
11. 내 카드에서 연 고치기의 "나가기" 뒤: **3절대로 "내 답 읽기".** `../my-answer/edit-mode.e2e.ts`가 본다.
12. 얼굴 묶음 공개 이름(`data-face-stack`, `data-face`): **받는다.**
