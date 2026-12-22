> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #691 조각 C), 2026-12-22. 상태: 구현 전(실패가 정상). e2e는 아직 돌리지 않았다.

# 인수 테스트: 마당 불러오기 점 · 트리 반짝 쉼 · 트리 초점 표시 (#691)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/system.md` 7-1 "트리 반짝 쉼"·"불러오기 점"(main d4aecc0, PR #699), `design/explorations/1222-yard/loading.md`(정함·정한 값·움직임 줄이기·스크린리더·배치), `tree-pulse.md`("나 반짝 쉼" 줄, 언제 멈추는가, 접근성), `tree-edge.md`(네모의 정체, 안1 가는 선, 상태 나누기, 두 색 받침, forced-colors, 구현 제안 3). 대표 12-22 원문(이슈 #691 댓글): "글자 위에 로딩 애니메이션 … 픽셀로 있고 차례로 튕기는 모양", 움직임 줄이기 "기본", "네모박스 없애줘", "안1 가는 선 … 가장자리를 밝혔다 꺼졌다", "나 반짝 쉼", "이런 불러오는 중에서도 애니메이션 넣어줘".

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/yard-loading --project chromium-390` | 이 폴더 전부, 한 프로젝트 |

- 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`. 구현이 없으면 `--timeout=20000`이 빠르다.
- CI `--list` 확인(`ci.yml`)과 `tests/rules/ci-steps.test.ts`에 네 파일을 넣었다.

## 테스트 방식과 가정

- 가짜 API는 있는 것을 고치지 않고 쓴다: 공개 전 마당은 `../flow-02/fake-api.ts`(로그인한 사람), 로그인 전 처음 온 사람은 `../flow-01/fake-api.ts`, 다이어리 `../diary/fake-api.ts`, 내 아지트 `../azit-tab/fake-api.ts`. 불러오는 중은 응답을 붙잡아(gate) 세운다.
- **불러오기 점 찾기**: 점 하나는 요소 하나이고, 크기 size×size(±0.6px), 계산된 `background-color`가 점 색이다. 마당 점은 8px·`rgb(245, 200, 66)`, 작은 점은 6px·"불러오는 중…" 글자의 `color`(currentColor). 가상 요소(`::before`)나 SVG·캔버스로 그린 점은 찾지 못한다.
- **점 움직임 재기**: 점에 걸린 애니메이션을 `document.getAnimations()`로 찾아 멈추고, 각 애니메이션의 지금 시각에 같은 t를 더해 가며 점의 `getBoundingClientRect().y`와 밝기(조상까지 곱한 `opacity` × `filter: brightness()`)를 잰다. 점 사이 시차는 그대로 남는다. 가정: 점 움직임이 CSS 애니메이션이나 Web Animations다(시안 `loading.html`과 같은 방식). JS 타이머로 움직이면 이 테스트가 보지 못한다.
- **트리 가장자리 재기**: 트리 버튼 상자 + 8px 둘레를 화면 사진(`scale: 'css'`)으로 찍어 픽셀을 센다. 캔버스로 그리든 CSS로 그리든 상관없다.
  - "노랑": #F5C842에서 거리 40 안(블렌드 알파 약 0.85 이상). "가장자리 자리": 가장 노란 사진에서 노랑이고, 멈춘 뒤 사진에서 노랑이 아닌 픽셀(트리 별처럼 원래 노란 그림은 빠진다).
  - "켜짐": 가장자리 자리 중 멈춘 뒤 색에서 노랑 쪽으로 알파 0.06 이상 섞인 몫이 15% 넘음. 흰 말풍선이 덮은 자리는 노랑 쪽 직선에서 멀어 세지 않는다. 그래서 "숨쉬듯(20%까지만 어두워짐)"과 "쉼(완전히 꺼짐)"을 가른다.
  - "있다": 노랑 픽셀이 기준 사진보다 `RING_MIN`(300) 이상 많다. 트리 둘레 2px 선은 360·390 폭에서 수천 픽셀이다.
  - "네모 없음": 트리 버튼 상자 네 귀퉁이(14px 정사각)가 기준 사진과 같다(4px 안). "가는 선": 가장자리 자리 안에 4×4 노란 덩어리가 없다.
- **시계**: 트리 테스트는 `page.clock`을 멈추고 `runFor`로만 시간을 옮긴다. 장면이 보일 때까지 16ms씩 옮긴다(`runUntilVisible`). 가정: 반짝 쉼과 5초 고정 선은 페이지 시계(타이머·`requestAnimationFrame`·`performance.now`)를 따른다. CSS 애니메이션으로 깜빡이면 이 테스트가 보지 못한다.
- 흐름 02 가짜는 둘러보기 봄 키를 미리 적는다(`../tour-seen.ts`). 답이 없는 사람은 두 번째 진입에서 잰다(첫 진입은 초대 말풍선이 뜰 수 있다, 아래 모호한 점 1).

## 명세 문장 → 테스트

| 명세 문장 | 테스트 |
|---|---|
| 7-1 불러오기 점: 마당을 불러오는 중 글자 위에 픽셀 점 셋, `--dot-size` 8px, `--dot-color` `var(--gold)` | `loading-dots` `yard_loading_shows_three_gold_8px_square_dots` |
| 7-1 토큰 `--dot-size` 8px, `--dot-gap` 8px, `--dot-color` `var(--gold)`, `--dot-rise` 12px, `--dot-period` 1.4s, `--dot-stagger` .18s | `dot_tokens_have_the_spec_values` |
| 7-1 "점 줄 `aria-hidden`, 글은 `role="status"`", loading.md "`aria-busy="true"`는 그대로" | `loading_text_is_a_status_and_the_dots_are_hidden_from_screen_readers` |
| loading.md "점과 글은 지금처럼 1초 지연 뒤 같이 나타난다" | `dots_and_text_appear_together` (1초 지연은 `flow-01/entry.e2e.ts` `loading_shows_night_sky_without_text_then_one_line_after_one_second`) |
| 불러오기가 끝나면 점도 없다 | `dots_are_gone_once_the_yard_has_loaded` |
| 7-1 "차례로 튄다", `--dot-rise` 12px(4px씩 `step-end`), 주기 1.4s, 시차 .18s, loading.md "쉬는 0.5s 이상", "끝이 없는 반복" | `dots_hop_one_after_another_up_to_12px_in_4px_steps_with_a_rest` |
| loading.md 배치: 점 사이 8px, 점 줄 아래 16px 띄워 글, 합쳐 세로 가운데 | `dots_sit_in_one_row_8px_apart_centered_above_the_text_with_a_16px_gap` (움직임 줄이기에서 잰다: 점이 제자리) |
| 7-1 움직임 줄이기: 제자리에서 한 개씩 차례로 밝아짐(100% ↔ 50%, .7s), loading.md "계단 전환" | `with_reduced_motion_dots_stay_put_and_light_up_one_at_a_time_left_to_right` |
| 대표 12-22 "불러오는 중에서도 애니메이션", loading.md 제안(6px, `currentColor`), PM 12-22: 움직임은 큰 점과 같은 규칙(주기 1.4s, 시차 .18s) | `small-dots` `diary_loading_line_has_three_small_pixel_dots_that_hop_one_after_another`, `my_azit_..._that_hop_one_after_another` |
| PM 12-22: 작은 점의 움직임 줄이기도 큰 점과 같이 하나씩 밝아짐 | `with_reduced_motion_diary_small_dots_stay_put_and_light_up_one_at_a_time`, `with_reduced_motion_my_azit_...` |
| 7-1 트리 반짝 쉼: 주기 2.5초, 1.25초 서서히 밝았다 꺼짐 + 1.25초 쉼, 두 주기(5초) 뒤 멈춤 | `tree-pulse` `tree_edge_flashes_twice_with_a_full_rest_between_then_stops_within_five_seconds` |
| 7-1 "트리 가장자리 노랑 2px 선", 대표 "안1 가는 선", "네모박스 없애줘" | `tree_edge_is_a_thin_gold_line_around_the_tree_shape_not_a_box` |
| 7-1 "내 답이 없는 사람에게만"(로그인 전 사람도 답이 없다) | `logged_out_visitor_without_answers_also_sees_the_pulse` |
| 같은 문장의 반례: 답이 있는 사람은 첫 진입에도 없음(보이는 답, 나만 보는 답만) | `no_pulse_for_a_person_who_has_an_answer_even_on_the_first_entry_visible_answer`, `..._private_answer_only` |
| tree-pulse.md "공개 전·후 모두"(PM 12-22 확인, 답 없는 사람 기준 같음) | `after_reveal_a_person_without_answers_also_sees_the_pulse_and_it_stops_within_five_seconds` |
| 7-1 "트리를 누르면 즉시 멈춤", tree-pulse.md 4 "시트를 한 번 열었다 닫으면 그 방문에서는 다시 안 한다" | `pressing_the_tree_stops_the_pulse_and_it_does_not_come_back_after_the_sheet_closes` |
| 7-1 "사람을 누르거나 말풍선이 뜨면 즉시 멈춤" | `pressing_a_person_stops_the_pulse_at_once` |
| 7-1 "장식이라 `aria-hidden`" | `the_pulse_adds_nothing_for_screen_readers` |
| 7-1 "`prefers-reduced-motion`이면 깜빡임 없이 고정 선 5초" | `with_reduced_motion_the_tree_edge_is_a_steady_line_for_five_seconds_then_gone` |
| 7-1 "초점이 오면 즉시 멈춤", tree-pulse.md "키보드 초점: 깜빡이지 않고 고정" | `tree-focus` `keyboard_focus_stops_the_pulse_and_the_pulse_does_not_return_after_focus_leaves` |
| tree-edge.md 키보드 초점 = 노랑 + 바깥 남색 받침 2px(C40), 네모 없음, WCAG 2.4.7(표시를 없애지 않음) | `keyboard_focus_on_the_tree_shows_a_tree_shaped_gold_ring_with_a_navy_backing_and_no_box` |
| tree-pulse.md "키보드 초점: 깜빡이지 않고 … 고정" | `keyboard_focus_ring_on_the_tree_stays_steady_without_blinking` |
| tree-edge.md 네모의 정체(Esc로 시트를 닫으면 초점이 트리로 돌아옴) | `closing_the_question_sheet_with_escape_returns_focus_to_the_tree_with_the_tree_ring_not_a_box` |
| tree-edge.md 구현 제안 3 "터치로 닫았으면 표시 없음" | `closing_the_question_sheet_by_touch_leaves_neither_a_box_nor_a_ring_on_the_tree` |
| tree-edge.md "forced-colors: active에서는 기존 네모 outline을 그대로" | `in_forced_colors_mode_keyboard_focus_on_the_tree_keeps_an_outline` (Chromium만) |

## 모호한 점

1. (풀림, PM 12-22: 아래 읽은 대로) **"말풍선이 뜨면 즉시 멈춤"과 진입 말풍선.** 답이 없는 사람은 들어올 때마다 첫 진입 안내가 뜨고(02 "첫 진입 안내"), 이 기기 첫 진입에는 초대 말풍선이 뜬다. 문장을 그대로 읽으면 답이 없는 사람에게 반짝 쉼이 보일 때가 없다. 테스트는 "진입 때 함께 뜨는 말풍선(첫 진입 안내)은 멈추지 않는다, 진입 뒤에 뜨는 말풍선(사람 말풍선)은 멈춘다"로 읽었다. 초대 말풍선이 뜨는 첫 진입은 재지 않았다. planner·PM 확인이 필요하다.
2. (풀림, PM 12-22: 대표 원문이 정함, 움직임·움직임 줄이기는 큰 점과 같은 규칙, 두 화면으로 충분) **흰 종이 화면 "불러오는 중…"의 작은 점.** 대표 원문과 PM 댓글에는 있으나 system.md 7-1에는 없다(loading.md는 "이번 범위는 아님"이라 적고 6px·`currentColor`를 제안만 했다). 테스트는 제안 값(6px 정사각, 글자 색, 셋, aria-hidden, 끝없이 움직임)만 본다. 자리(글 위·옆)·움직임 값·움직임 줄이기 모양은 보지 않았다. 어느 화면에 넣는지도 정해지지 않아 다이어리 목록과 내 아지트 두 곳만 골랐다(SeasonView·AzitRoom·다이어리 시즌 안은 보지 않음).
3. (풀림, PM 12-22: 공개 후에도 반짝 쉼, 한 경우 시험) **공개 후 마당.** tree-pulse.md는 "공개 전·후 모두"라 했으나 system.md 7-1은 "마당 트리"라고만 한다. 공개 후는 테스트하지 않았다.
4. (PM 12-22: 그대로) **나만 보는 답만 있는 사람.** 7-1 "내 답이 없는 사람에게만"의 "내 답"에 나만 보는 답을 넣었다(02 첫 진입 안내 "나만 보는 답을 센다"와 같게). 반대면 `..._private_answer_only`를 바꾼다.
5. **초점 표시의 굵기.** 시안은 안1(2px)을 골랐고, tree-pulse.md는 초점을 "노랑 2px + 남색 받침 2px"이라 했다. 받침은 남색 #1B1530이 하늘 #0C1230과 거리 15라 하늘 위에서는 픽셀로 가르기 어렵다. 테스트는 받침이 새로 생긴 픽셀 수(`RING_MIN/3`)만 본다.
6. (PM 12-22: 시험 안 함) **누름 표시(마우스·터치를 누르는 동안 노랑).** tree-edge.md "상태 나누기"에 있으나 system.md 7-1에 없다. 누르는 동안의 모양은 보지 않았다. 터치로 닫은 뒤 표시가 없는 것만 본다.
7. **"1초 지연"의 끝.** 점과 글이 "같이" 나타나는 것만 본다. 1초는 흐름 01 테스트가 본다.
8. **점이 보이지 않아야 하는 화면(글 없는 `<Loading>`)**: 7-1 "글이 없는 화면에는 점도 없다". 글 없는 불러오기 화면을 겉에서 고정해 세울 길을 찾지 못했다(같은 주소가 곧 "불러오는 중…" 줄을 띄운다). `dots_and_text_appear_together`가 "점은 글과 함께만"을 본다.

## 확인

- `npm run lint`, `npm run check`, `npx vitest run tests/rules/ci-steps.test.ts`, `npx playwright test tests/acceptance/yard-loading --list`(84개 = 28 × 3 프로젝트) 통과. `tree-focus.e2e.ts`는 WebKit 목록(ci.yml `web-e2e-webkit`, ci-steps.test.ts)에도 넣었다(PM 12-22).
- e2e 실행과 변형 확인(버린 사본)은 다른 에이전트의 e2e가 끝난 뒤 한다(PM 지시 12-22).
