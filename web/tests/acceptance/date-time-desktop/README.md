> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #461), 2026-12-16. 상태: 컴퓨터 테스트는 구현됨. 터치 테스트(`touch.e2e.ts`)는 #746(2026-12-24)에서 기대를 바꿔 #746 구현 전에는 실패가 정상이다.

# 인수 테스트: 컴퓨터 날짜·시각 고르기(달력, 시각 목록) #461

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/10-season-manage.md` "날짜·시각 고르기: 기기에 따라 둘"(기기 가르기, 두 부품에 같은 것, 달력 1–10, 시각 목록 1–7, 접근성), 같은 파일 분기표 "오늘 날짜 × 이미 지난 시각", 10-B(관리 공개일 지금 + 1시간, 전환일 공개일 + 1–90일), ❓Q10-461a 기본값 A(30분, 48줄), `docs/domain/glossary.md` "기기 선택기 / 달력 / 시각 목록", PM 브리핑 12-16(이름 "날짜"·"시각"·"이전 달"·"다음 달", 달 제목 "2026년 12월", 범위 밖 `aria-disabled="true"`).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/date-time-desktop --project chromium-390 --project webkit-390` | 이 폴더 전부. 컴퓨터 파일은 `test.use`로 1280×800, `hasTouch: false`가 된다 |
| `npx playwright test tests/acceptance/date-time-desktop/touch.e2e.ts` | 터치 쪽만, 세 프로젝트 |

- chromium-360도 컴퓨터 파일에서는 1280 창이 된다. chromium-390과 같은 것을 다시 본다.
- 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.
- 구현이 없으면 테스트마다 기다림 한도까지 기다린다. `--timeout=8000`이 빠르다.

## 테스트 방식

- 가짜 API·시계·손잡이는 흐름 04 것을 그대로 쓴다(`../flow-04/fake-api.ts`, `../flow-04/helpers.ts`, 고치지 않음). 지금 = 서울 2026-12-08(화) 10:00, 기본 공개일 2026-12-25(금) 19:00.
- 기기 가르기: 컴퓨터 파일은 `(hover: hover) and (pointer: fine)`가 참인지 먼저 확인한다(`this_desktop_setup_matches_hover_and_fine_pointer`). 터치 파일은 거짓인지 확인한다. 테스트는 `matchMedia`를 바꾸지 않는다.
- `showPicker`: 페이지보다 먼저 `HTMLInputElement.prototype.showPicker`를 부른 수만 세는 함수로 바꾼다(`spyShowPicker`). 컴퓨터는 0번이다. 터치는 세지 않는다(#746: 아이폰은 이 함수로 선택기를 열지 않는다. 누른 자리가 진짜 칸인지 본다, `../date-time-touch/`).
- 키보드가 가리키는 것: 포커스한 요소, 그 요소에 `aria-activedescendant`가 있으면 그 요소. 어느 방식이든 된다(`expectActiveName`, `expectActiveIs`).
- 범위 밖 날짜·시각을 누를 때는 `force: true`로 누른다(`aria-disabled`이면 Playwright가 기다리기 때문).

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| 날짜 줄 | 버튼, 이름이 "날짜"로 시작. 글에 "12월 25일 금요일" 꼴 | system.md 8-3 줄 모양, TD(버튼: 포커스가 돌아오는 곳) |
| 시각 줄 | 버튼, 이름이 "시각"으로 시작. 글에 "저녁 7시"·"저녁 7시 30분" 꼴 | system.md 8-3 |
| 달력 | `role="dialog"`, 이름 정확히 "날짜" | 정함 PM 12-16 |
| 달 제목 | 달력 안 글 정확히 "2026년 12월" 꼴 | 정함 PM 12-16 |
| 이전 달 / 다음 달 | 달력 안 버튼 정확히 "이전 달" / "다음 달". 범위 끝 달에서는 없다(흐린 버튼도 없음) | 정함 PM 12-16, 달력 5 |
| 날짜 버튼 | 달력 안 버튼, 이름에 "12월 25일 금요일"이 든다. 서울 오늘이면 이름에 "오늘". 고른 날짜 `aria-selected="true"`. 범위 밖 `aria-disabled="true"` | flows 10 접근성, 달력 2·4, 정함 PM 12-16 |
| 시각 목록 | `role="listbox"`, 이름 정확히 "시각". 줄은 `role="option"`, 00:00부터 시간 순서. 고른 줄 `aria-selected="true"` 하나. 범위 밖 줄 `aria-disabled="true"` | flows 10 접근성, 시각 목록 1·3·5 |
| 시각 줄 이름 | 19:00 = "저녁 7시", 19:30 = "저녁 7시 30분"(닫힌 줄과 같은 글). 다른 시각은 글자로 보지 않고 차례(30분 칸 번호)로 찾는다 | 시각 목록 1 |
| 관리 시트 | "저장" 버튼이 든 `dialog`(달력도 dialog라 저장 버튼으로 가른다) | 흐름 04 README |

## 파일과 명세

| 파일 | 테스트 | 덮는 명세 |
|---|---|---|
| `create.e2e.ts` | `this_desktop_setup_matches_hover_and_fine_pointer` | 테스트 설정 확인(1280·터치 없음 = 참) |
| | `date_row_opens_the_calendar_on_the_chosen_month_with_focus_on_the_chosen_date` | 달력 1·2, 10(시각 목록 같이 안 열림), showPicker 0번 |
| | `seoul_today_is_marked_today_in_its_name` | 달력 2, 접근성 "오늘" |
| | `picking_a_date_closes_the_calendar_changes_only_the_date_and_returns_focus_to_the_date_row` | 달력 3, 요청 `reveal_at` 서울 시각 |
| | `yesterday_is_disabled_and_pressing_it_keeps_the_value_and_the_calendar_open` | 달력 4, 범위 min = 서울 오늘 |
| | `previous_month_is_hidden_in_the_first_month_of_the_range` | 달력 5 |
| | `day_365_can_be_picked_and_day_366_cannot_and_next_month_is_hidden_in_the_last_month` | 달력 4·5, 범위 max = 오늘 + 365일 |
| | `escape_closes_only_the_calendar_keeps_the_value_and_focuses_the_date_row` | 달력 7 |
| | `arrow_keys_move_by_a_day_and_a_week_across_months_and_enter_picks` | 달력 6(←→↑↓, 달 넘김), 3(Enter) |
| | `page_down_and_page_up_move_by_a_month_and_space_picks` | 달력 6(PageUp·PageDown, Space) |
| | `keyboard_focus_never_lands_on_a_date_before_today` | 달력 6 "포커스는 범위 밖 날짜로 가지 않는다" |
| | `tab_out_of_the_calendar_closes_it_without_trapping_focus` | 달력 9 |
| | `pressing_outside_closes_the_calendar_and_the_press_does_not_reach_what_is_under` | 달력 8("다음"·시즌 이름 칸 중 달력 밖에 있는 것을 누른다) |
| | `pressing_the_time_row_while_the_calendar_is_open_closes_it_and_opens_the_time_list` | 달력 10 |
| | `calendar_stays_inside_a_320px_wide_window` | 접근성 "창 폭 320px" |
| | `time_list_has_48_half_hour_rows_with_the_chosen_one_selected_focused_and_scrolled_into_view` | 시각 목록 1·3, Q10-461a A |
| | `picking_a_time_closes_the_list_changes_only_the_time_and_is_sent_as_the_seoul_instant` | 시각 목록 4 |
| | `calendar_then_time_list_together_send_the_chosen_seoul_instant` | 두 부품을 함께, 요청 형식(오프셋 있는 시각) |
| | `arrow_down_moves_one_row_and_enter_picks` | 시각 목록 7(↑↓, Enter) |
| | `home_and_end_go_to_the_first_and_last_rows` | 시각 목록 7(Home·End), 00:00 공개 |
| | `escape_closes_only_the_time_list_and_keeps_the_time` | 시각 목록 7(Esc) |
| | `on_today_times_before_now_are_disabled_and_pressing_one_changes_nothing` | 시각 목록 5(만들기: 지금 이전) |
| | `on_a_later_day_morning_times_are_not_disabled` | 시각 목록 5의 반례 |
| | `changing_the_date_to_today_keeps_a_past_time_and_next_shows_the_error` | 시각 목록 6, 분기표 "오늘 날짜 × 이미 지난 시각" |
| | `untouched_default_is_still_december_25_at_19_seoul` | 기본값 그대로 |
| `manage.e2e.ts` | `reveal_sheet_uses_the_calendar_and_saves_only_reveal_at_as_the_seoul_instant` | 쓰는 곳 셋(관리 공개일), 본문 `{reveal_at}`만 |
| | `escape_in_the_calendar_closes_only_the_calendar_not_the_manage_sheet` | 달력 7 "관리의 시트는 닫히지 않는다" |
| | `escape_in_the_time_list_closes_only_the_list_not_the_manage_sheet` | 시각 목록 7 |
| | `pressing_save_while_the_calendar_is_open_only_closes_the_calendar` | 달력 8(저장이 눌리지 않는다) |
| | `reveal_calendar_disables_yesterday_and_allows_today` | 관리 공개일 범위 |
| | `on_today_times_before_now_plus_one_hour_are_disabled` | 시각 목록 5(관리: 지금 + 1시간 이전) |
| | `a_time_not_on_the_half_hour_grid_gets_its_own_selected_row_in_time_order` | 시각 목록 2(19:15 → 49줄) |
| | `transition_calendar_offers_one_to_ninety_days_after_reveal_and_saves_only_past_season_at` | 전환일 범위(공개일 + 1–90일), 달력 5, 본문 `{past_season_at}`만 |
| `touch.e2e.ts` | `touch_projects_do_not_match_hover_and_fine_pointer` | 테스트 설정 확인(터치 = 거짓) |
| | `on_touch_the_create_step_keeps_the_device_pickers_and_never_opens_the_calendar_or_time_list` | 기기 가르기 거짓 줄: 누른 자리가 진짜 칸(#746), 달력·목록 없음 |
| | `on_touch_the_manage_reveal_sheet_keeps_the_device_pickers` | 같은 것, 관리 공개일 |

## 테스트를 확인한 방법 (2026-12-16)

버린 사본에 컴퓨터 부품을 대충 만들어 이 테스트를 돌렸다(사본은 지웠다). chromium-390·webkit-390에서 36개 모두 통과했다. 그 뒤 일부러 틀리게 바꿨다.

| 틀린 구현 | 잡은 테스트 |
|---|---|
| 터치에서도 달력·시각 목록 | `on_touch_..._create_step_...`, `on_touch_..._manage_reveal_sheet_...` |
| 범위 밖 날짜·시각에 `aria-disabled` 없음 | 6개(`yesterday_...`, `day_365_...`, `reveal_calendar_disables_...`, `transition_calendar_...`, `keyboard_focus_never_...`, `on_today_times_before_now_...`) |
| `aria-disabled`는 있지만 눌러도 고름 | 5개(`yesterday_...`, `day_365_...`, `transition_calendar_...`, `keyboard_focus_never_...`, `on_today_times_before_now_...`) |

## 명세를 읽은 방법과 모호한 점

1. 날짜·시각 줄은 버튼으로 본다. 이름이 "날짜"·"시각"으로 시작한다(지금 부품이 그렇다). 명세는 "줄을 누르면"과 "포커스는 날짜 줄로 돌아간다"만 말한다.
2. 범위 밖 날짜: 명세는 "버튼이 아니거나 `aria-disabled`"다. PM 브리핑에 따라 `aria-disabled="true"`인 버튼으로 본다.
3. 달력이 시각 줄이나 관리 시트의 "저장"을 덮는 배치인지는 명세에 없다. 달력 10은 달력이 열린 채 시각 줄을 누를 수 있다고 본다. 테스트도 그렇게 본다. "저장" 테스트는 덮였으면 달력이 닫히는지는 보지 않고 저장이 안 일어나는 것만 본다.
4. 키보드로 범위 밖으로 갈 때 포커스가 그 자리에 남는지, 범위 끝으로 붙는지는 명세에 없다. 테스트는 포커스한 날짜가 범위 안인지만 본다.
5. Home·End의 "그 주의 첫 날"이 일요일인지 월요일인지 명세에 없다. 달력의 Home·End는 보지 않는다.
6. 시각 줄 글자는 "저녁 7시"·"저녁 7시 30분"만 글자로 본다. 00:00·09:00 같은 시각의 글(새벽·아침·밤)은 명세에 없어 차례로 찾는다.
7. 만들기의 끝 날(365일째)에 "끝 시각 뒤" 줄을 막는 기준(지금 시각인가, 하루 끝인가)이 명세에 없다. 보지 않는다.
8. 보지 않은 것: "열 때 한 번 가른다"(열린 사이 `matchMedia`가 바뀜), `prefers-reduced-motion`, 누르는 영역 크기(designer가 정함).
9. CI 목록(`tests/rules/ci-steps.test.ts`, ci.yml)에 이 폴더 세 파일을 더해야 한다(frontend-dev·PM 몫).
