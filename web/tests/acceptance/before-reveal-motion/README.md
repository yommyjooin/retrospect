# 공개 전 마당의 움직임 인수 시험 (#765)

명세: `docs/design/flows/07-after-reveal.md` "살아 있는 마당"·"마당 값"·"공개 전 마당 (12-25 #765)" 시험 문장 12, 17–26, `docs/design/flows/02-yard-before.md` 26·27줄.
공개 후 마당의 시험은 `../feedback-714-scene/`와 `../feedback-737/`에 그대로 있다.

## 재는 방법

- 시계를 세우고(`page.clock`) 손으로 보낸다. 실제 시간을 기다리지 않는다. 난수는 `fixRandom`으로 정한다.
- 사건과 별은 페이지 시계를 따른다. 층만 보이게 찍은 사진으로 견준다. 눈은 브라우저 애니메이션이라 `getAnimations()`의 상태로 본다.
- 공개 이름: 사건 층 `[data-living-yard]`, 눈 겹 `[data-living-snow]`(`back`·`front`), 단추 "정지"·"재생".

## 명세 문장과 시험

| 문장 | 시험 | 파일 |
|---|---|---|
| 12·17 누구에게나 눈 겹 2, 사건, "정지" | `{logged_out,not_joined,participant,owner}_sees_two_snow_layers_events_and_the_stop_button_before_reveal` | `who-and-stop.e2e.ts` |
| 닫힌 시즌, 0명 | `a_closed_season_before_reveal_moves_the_same`, `a_yard_without_people_moves_the_same` | `who-and-stop.e2e.ts` |
| 스크린리더에 숨김, 숫자를 싣지 않음 | `the_layers_are_hidden_from_screen_readers_and_say_nothing` | `who-and-stop.e2e.ts` |
| 단추 48px, 칩·사람을 덮지 않음 | `the_stop_button_is_48px_and_covers_neither_the_chip_nor_a_person` | `who-and-stop.e2e.ts` |
| 18 정지·재생 | `stars_twinkle_and_stop_holds_events_snow_and_stars_together_until_play`, `play_continues_the_event_from_where_it_stopped` | `who-and-stop.e2e.ts` |
| 별 개수·반짝임이 공개 후와 같음 | `as_many_stars_twinkle_before_reveal_as_after_reveal__*` | `stars.e2e.ts` |
| 19 큰 시트가 덮으면 서고, 닫으면 이어짐 | `events_and_snow_hold_under_the_{question_sheet,writer,login_sheet,contribute_list,invite_sheet,invite_sheet_of_the_owner}_and_go_on_after_it_closes` | `sheets-and-bubbles.e2e.ts` |
| 19 "정지"는 시트 뒤에도 남음 | `a_stopped_yard_stays_stopped_after_a_sheet_opens_and_closes` | `sheets-and-bubbles.e2e.ts` |
| 20 둘러보기 말풍선 | `events_run_while_the_tour_is_up_and_never_cross_its_bubble_skip_or_the_people` | `sheets-and-bubbles.e2e.ts` |
| 20 사람·칩·머리·탭·첫 말풍선 | `events_never_cross_people_chip_head_tabs_or_the_first_bubbles`, `with_a_person_bubble_open_events_go_on_and_stay_off_it` | `sheets-and-bubbles.e2e.ts` |
| 5·10·21 누름이 지나감 | `pressing_a_person_under_the_snow_opens_that_persons_bubble`, `pressing_a_back_figure_under_the_snow_opens_its_nameless_bubble`, `pressing_the_tree_through_the_layers_opens_the_question_sheet` | `sheets-and-bubbles.e2e.ts` |
| 22 새로 드러나는 것 없음 | `a_person_who_has_not_joined_still_sees_only_back_figures_and_no_nickname`, `people_stay_still_while_the_yard_moves` | `who-and-stop.e2e.ts` |
| 23 사람 수와 상관없음 | `snowflake_places_do_not_depend_on_how_many_people_are_there` | `who-and-stop.e2e.ts` |
| 24 움직임 줄이기 | `reduced_motion_shows_one_still_picture_no_snow_and_no_stop_button` | `who-and-stop.e2e.ts` |
| 25 연 채 공개 시각이 지남 | `passing_the_reveal_time_with_the_yard_open_changes_nothing_and_motion_goes_on` | `who-and-stop.e2e.ts` |
| 26 맞는 자리가 있으면 건너뛰지 않음 | `for_every_gap_height_an_event_comes_for_all_seeds_or_for_none`, `scattered_people_leave_the_same_choice_for_all_seeds`, `with_a_wide_gap_the_rabbit_and_the_snowball_kids_come_for_every_seed`, `without_any_gap_both_are_skipped`, `events_squeezed_into_a_small_gap_never_overlap_a_blocked_box` | `living-place.test.ts` |
| 26 작은 화면, 사람 10명 | `with_ten_people_at_{375x667,360x640}_events_never_cross_a_blocked_box_seed_{1,2,3}` | `small-screen.e2e.ts` |

## 보지 않은 것

- 23의 사건 차례: 사람 버튼이 금지 구역이라 화면에서는 인원만 바꿀 수 없다. 눈송이 자리만 견준다.
- 22의 "트리 불이 꺼져 있다"는 직접 재지 않는다.
- 360×640에서 토끼가 반드시 나오는지는 요구하지 않는다. 겹치지 않는 것만 본다.
- 확인 시트, 탭을 숨긴 때, 느린 기기.

## 틀린 구현으로 확인한 것 (2026-12-25, 사본)

| 틀린 구현 | 떨어진 시험 |
|---|---|
| 시트가 덮어도 서지 않음 | 19의 시트 시험 6개 |
| 시트를 열면 "정지"가 풀림 | `a_stopped_yard_stays_stopped_after_a_sheet_opens_and_closes` |
| 단추·말풍선을 금지 구역에서 뺌 | `small-screen.e2e.ts` 3개(씨앗에 따라 겹침) |
| 별 값이 공개 전 옛 값 | `as_many_stars_twinkle_before_reveal_as_after_reveal__*` |
| 멈춘 동안 사건 시계가 감 | `play_continues_the_event_from_where_it_stopped` |
| 열두 번 뽑고 자리가 없으면 건너뜀(5181083e 앞) | `living-place.test.ts` 2개 |

## 사진을 찍기 전에 (12-26 #744)

`playState`는 멈춤을 부른 순간 `paused`가 되지만 눈 그림은 조금 더 간다. `passing_the_reveal_time_…`은 첫 사진 전에 `snowSettled`(애니메이션의 `ready`)를 기다린다. WebKit 30번: 앞 22번 실패, 뒤 0번 실패.
