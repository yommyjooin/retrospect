> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #746), 2026-12-24. 상태: 구현 전. `rows.e2e.ts`는 실패가 정상이고 `computer.e2e.ts`는 지금도 통과한다.

# 인수 테스트: 터치 기기의 날짜·시각 줄은 진짜 기기 칸이다 #746

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 이슈 #746 완료 기준, PM 확정 계약(12-24, 아래 표), `docs/design/flows/10-season-manage.md` "날짜·시각 고르기", `docs/design/system.md` 8-3(줄 모양)·8-1(초점 고리).

배경: 아이폰 사파리는 날짜·시각 칸의 `showPicker()`를 지원하지 않는다(MDN 호환 자료, webkit.org/b/261703). 앞 시험은 그 함수를 부른 수만 셌다.

## 실행

`web/`에서 `npx playwright test tests/acceptance/date-time-touch --workers=1`. 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.

## 재는 방법

- 시험은 진짜 아이폰 선택기를 열 수 없다. 대신 줄 위의 점 아홉에서 `elementFromPoint`가 그 줄의 칸인지 잰다. 마지막 확인은 대표의 실제 아이폰이다(이슈 완료 기준).
- 줄은 보이는 글 "날짜"·"시각"에서 찾는다. 칸의 크기로 줄을 정하지 않는다. 칸이 줄보다 작으면 드러난다.
- 값 고르기(`pickOnRow`)는 누른 자리에서 닿은 칸에만 값을 넣고 `input`·`change`를 보낸다. 숨은 칸을 찾아서 넣지 않는다. 재설정은 빈 값이다.
- 초점 표시는 초점 전후의 화면 사진을 견준다. 줄의 네 변 모두에서 뚜렷한 변화가 있어야 한다. 투명한 칸에만 그린 고리는 보이지 않아 실패한다.
- 시간으로 기다리지 않는다. 줄이 멈춤, 초점, 요청 수를 기다린다.

## 계약과 테스트

`{곳}`은 `create_reveal`, `create_deadline`, `manage_reveal`, `manage_deadline`, `manage_transition`이다(계약 5).

| 계약 | 테스트 |
|---|---|
| 1. 줄의 어느 곳을 눌러도 맨 위는 그 줄의 칸. disabled·readonly·`pointer-events: none` 아님, 높이 48 이상 | `{곳}_every_point_of_both_rows_is_the_real_device_field`, 폭 320은 `create_reveal_…_at_320px`·`manage_transition_…_at_320px` |
| 1. 누름이 칸에 닿고 화면이 누름을 취소하지 않는다 | `tapping_a_row_focuses_its_field_and_the_page_does_not_cancel_the_press` |
| 2. `showPicker`가 없거나 아무 일도 안 해도 고른 값이 저장 요청에 간다 | `{곳}_value_picked_where_the_row_is_pressed_is_saved_when_show_picker_is_missing`, `…_does_nothing` |
| 3. 이름 "날짜"·"시각", 줄마다 초점 한 곳, 보이는 초점 표시 | `{곳}_fields_are_named_and_each_row_has_one_focus_stop_with_a_visible_mark` |
| 3. 오류 문장과 연결 | `{곳}_error_sentence_is_linked_to_a_field_and_the_rows_stay_pressable`(`manage_transition` 빼고 넷) |
| 4. 비우면 앞의 값 유지, 줄의 글 = 칸의 값(두 번 비움) | `{곳}_clearing_a_field_keeps_the_last_value_in_the_row_the_field_and_the_request` |
| 6. 컴퓨터는 달력·시각 목록, 기기 칸 없음 | `on_a_computer_{곳}_opens_the_calendar_and_time_list_and_has_no_device_field`, 자세한 동작은 `../date-time-desktop/` |

## 테스트를 확인한 방법 (2026-12-24, chromium-390)

버린 사본에 투명한 칸이 줄을 덮는 부품을 만들어 돌렸다. 모두 통과했다. 그 뒤 일부러 틀리게 바꿨다(공개일 두 곳과 누름 시험만 돌림).

| 틀린 구현 | 잡은 테스트 |
|---|---|
| 칸이 줄의 왼쪽 절반만 덮음 | 11개(`every_point`, `value_picked`, `clearing`, `error_sentence`) |
| 칸이 `pointer-events: none` | 12개(위 11개와 `tapping_a_row_…`) |
| 빈 값이 그대로 저장됨 | `clearing` 2개 |
| 비운 뒤 칸의 값을 되돌리지 않음 | `clearing` 2개 |
| 초점 고리를 투명한 칸에만 그림 | `fields_are_named_…` 2개 |
| 칸의 `click`을 취소함 | `tapping_a_row_…` |
| 오류 문장과 연결하지 않음 | `error_sentence` 2개 |

## 모호한 점

1. 오류 문장을 날짜 칸과 시각 칸 중 어디에 연결하는지 계약에 없다. 시험은 둘 중 하나 이상이면 받는다. `aria-describedby`와 `aria-errormessage`를 모두 받는다.
2. 초점 표시의 모양은 계약에 없다. 시험은 줄 네 변에서 보이는지만 보고 색·두께는 보지 않는다.
3. 재설정을 누른 사이(`input`과 `change` 사이)의 값은 보지 않는다. `change` 뒤에 같아지면 된다.
4. `manage_transition`의 서버 거절 오류 연결은 보지 않는다. 같은 부품이다.
