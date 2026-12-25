> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #714 2차 묶음 장면), 2026-12-23. 명세 커밋 53c417ff. 상태: 구현 전(실패가 정상).

# 인수 테스트: #714 2차 묶음 — 트리 칸 고리, 살아 있는 마당 1단계, 마당 멈춤 단추, 아지트 방 창밖(F3)·기념품 반짝(F4)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:
- `docs/design/flows/06-reveal.md` "트리 얼굴 공의 '나'" 표(12-22 밤 대표 R1-C). PM 판단 12-22 Q6-714m A: 반짝 점 8초 → 5초(트리 반짝 쉼과 같게, WCAG 2.2.2). 시간은 상수 하나(`helpers.ts` `SPARKLE_MS`).
- `docs/design/flows/07-after-reveal.md` "마당 구성" 첫 줄, "살아 있는 마당 (12-22 #714)" 규칙(1단계)·시험 문장 1–6. PM 판단 Q2-714j A(공개 후 마당만), Q7-714n A(멈춤 단추).
- 마당 멈춤 단추 이름: 대표 12-23 "마당 pause 버튼은 "정지" "재생" 으로". 움직일 때 "정지", 멈춘 뒤 "재생". 이름이 바뀌는 방식이라 `aria-pressed`는 쓰지 않는다(PM 12-22·12-23).
- `docs/design/flows/11-azit-diary.md` "아지트 방 F2·F3·F4 (12-22 #714)" F3·F4, "기념품 카드 누름 (12-22 #691)". PM 판단 Q11-714k A(방 → 카드 반대 방향 없음). `docs/product/requirements/azit.md`.
- 시안 `design/explorations/1222-714/azit-714-r2.md` R1-C, R2(요소·고르는 규칙·자리·성능 예산), R5 F3·F4.

범위 밖: F2 걷는 사람(1/8 이후), 살아 있는 마당 2·3단계. 공개 전 마당의 살아 있는 마당(#765, Q2-714j B)은 `../before-reveal-motion/`에 있다.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx vitest run tests/acceptance/feedback-714-scene` | 순수 함수(씨앗·순서표·그림 수·금지 구역, 창밖) |
| `PW_PORT=4715 npx playwright test tests/acceptance/feedback-714-scene --project=chromium-390 --workers=1` | 이 폴더 e2e |
| `PW_PORT=4715 npx playwright test tests/acceptance/reveal-participants tests/acceptance/flow-03-reveal/seats.e2e.ts --project=chromium-390 --workers=1` | 바꾼 기존 시험(아래) |

- dpr을 정한 고리 자리 시험(dpr 2·3)은 `chromium-390`에서만 돈다(다른 프로젝트는 건너뜀).
- 구현이 없으면 `--timeout=30000`이 빠르다.
- CI 목록(`ci.yml` web-e2e `--list` 확인, `tests/rules/ci-steps.test.ts`)에 이 폴더 다섯 파일(`azit-window keepsake-room living-yard tree-ring yard-pause`)을 더하는 것은 구현 PR이 한다(1차 묶음과 같다).

## 테스트 방식과 가정

- 가짜 API는 있는 것을 고치지 않고 쓴다: 공개 후 마당 `../flow-03/fake-api.ts`(15명 이하 기본 시즌, 16–30명·31명 이상은 `../flow-03-reveal/helpers.ts` `crowdSeeds`), 공개 전 마당 `../flow-02/fake-api.ts`, 내 아지트·남의 아지트 `../azit-bubble/world.ts`.
- **시간**: 페이지 시계만 쓴다. 마당은 가짜 API가 깐 시계를 열기 전에 멈추고(`pauseAt`), 트리가 보일 때까지 16ms씩 옮긴다. 그때가 "마당이 보인 때"(시각 0)다. 그 뒤는 `runFor`로만 옮긴다. 아지트 창밖은 기기 시각을 정한다: 칸·눈 값만 보는 시험은 `setFixedTime(그 시각)`(Date가 그 시각에 서 있어 경계 1ms 전이 그리는 동안 넘어가지 않는다), 시간이 흘러야 하는 시험(그림·경계 넘기·눈 내림)은 `pauseAt(그 시각)` 뒤 `runFor`. 실제 시간을 정해 두고 기다리지 않는다.
  - 가정: 반짝 점·살아 있는 마당·창밖 눈은 페이지 시계(타이머·`requestAnimationFrame`·`performance.now`)를 따른다. 무한 CSS 애니메이션으로 돌리면 "멈춘 뒤 두 번 잰 그림이 같다"가 실패한다.
- **층만 찍기**: 고리·공·살아 있는 마당·창은 aria-hidden 그림이라 아래 "공개 이름"의 표시 속성으로 찾는다. 그 층만 보이게(`body *{visibility:hidden}` + 그 층과 자손만 `visible`) 찍은 화면 사진을, 모두 숨긴 바탕 사진과 견준다. 그래서 눈·별 반짝 같은 다른 움직임이 재는 값에 섞이지 않는다. 같은 그림인지는 PNG 해시로 본다(픽셀 하나만 달라도 다르다).
  - 그래서 각 층은 **자기 요소(캔버스 등)로** 그려야 한다. 고리를 공 그림과 같은 캔버스에, 살아 있는 마당을 기존 장면 캔버스에 그리면 층을 나눠 찍을 수 없어 시험이 실패한다(시안 R2 "새 캔버스 2장, 기존 장면 캔버스는 건드리지 않는다"와 같다).
- **고리 자리(06 가로·세로 맞춤)**: 고리 가운데 = 고리 층 그린 픽셀 상자의 가운데. 공 가운데 = `[data-me-ball]` 요소 상자(테두리 상자, 그림자·outline 빼고)의 가운데. 둘의 차이가 가로·세로 각 1px 이하. 390×844, dpr 2·3, 15명 이하·16–30명. 반짝 점이 멈춘 뒤(6초) 잰다. 둘레 = 고리 상자가 공 상자를 품는다.
- **반짝 점(06 시험 문장)**: 고리 층만 200ms마다 찍어, 마당이 보인 뒤 5초 안에 서로 다른 그림이 둘 이상이다. 5초 + 1초 뒤 6초·7.9초·10.2초 그림이 같다. 움직임 줄이기는 처음부터 0.5초마다 5초 동안 같다. 읽기 시트를 열고 닫은 뒤 5초 동안 같다(다시 돌지 않음). 새로고침하면 다시 바뀐다.
- **주황 테두리 없음**: 내 공 버튼과 자손(고리 빼고, `::before`·`::after` 포함)의 테두리·outline·그림자 목록이 남의 공 버튼(가람)과 같다.
- **겹침(내 공이 맨 위 층)**: 16–30명에서 고리 층만 찍은 그림의 고리 픽셀 가운데 90% 이상이 장면 그대로 찍은 그림에서도 같은 색이다(채널 차 24 이하).
- **살아 있는 마당 금지 구역(시험 문장 4, e2e)**: 마당이 보인 뒤 8초부터 45초 동안 250ms마다 살아 있는 마당 층만 찍어, 그린 픽셀이 금지 구역 상자 안에 하나도 없다. 금지 구역은 그때마다 화면에서 모은다: `button`·`a[href]`·`role=button`(트리, 얼굴 공, 이름표, 31명 이상 눈길 사람·팻말, 머리 단추, 아래 탭), 글이 있는 `role=status`(말풍선), `header`·`banner`, `nav`·`navigation`, 글이 정확히 "공개 완료"인 칩. 얼굴 공 버튼은 둘레 6px(시안 R1 "바깥 반지름 +6px")을 더한다. 뺌: 살아 있는 마당 안의 것, 마당 멈춤 단추("정지"·"재생", 금지 구역 목록에 없다), 뷰포트 넓이의 반을 넘는 상자. 재는 동안 그린 때가 한 번은 있어야 한다(15명 이하, 이름표 열림).
- **누름(시험 문장 5)**: 살아 있는 마당 요소 상자 안 12px 격자의 모든 점에서 `elementFromPoint`가 살아 있는 마당 안의 요소가 아니다. 움직이는 그림이 그려진 점을 실제로 눌러, 살아 있는 마당을 치운(`display:none`) 화면에서 그 점의 요소가 click을 받는다. 트리 상자와 살아 있는 마당 상자가 겹치는 점(없으면 트리 가운데)을 누르면 읽기 시트가 열린다.
- **멈춤**: 읽기 시트가 덮는 동안 30초, 멈춤 단추를 누른 뒤 45초 동안 살아 있는 마당 층 그림이 같다. 멈춘 동안 마당 화면 전체(뷰포트)도 1초·8초·24초 그림이 같다(모호한 점 L5). "이어진다"·"움직인다" = 45초 안에 살아 있는 마당 층 그림이 바뀐다.
- **아지트 창밖**: 창 요소의 `data-time`·`data-snow` 값으로 고른 칸을 보고, 그림은 화면 사진으로 본다: 7월 네 시각대의 창 그림이 서로 다르고, 창을 숨긴 방 그림은 네 시각대에 같다(방 불빛 그대로). 이때 CSS 애니메이션은 끈다(`animations: 'disabled'`, 안내 말풍선 흔들림 때문). 12월 창은 200ms씩 16장이 둘 이상 다르고(눈 내림), 움직임 줄이기면 모두 같다.
- **F4**: 카드 → 방 반짝은 `../azit-691/world.ts` `rangeOverFrames`(방 안 기념품 그림 윗변이 3px 이상 움직임). 방 → 카드 없음은 누른 뒤 실제 1.5초 동안 브라우저가 그릴 때마다 카드 모양(테두리·outline·그림자·배경·filter·transform·opacity)을 적어 한 가지뿐인지 본다(없음을 보려면 시간이 필요하다. `../azit-691`과 같은 틀).

## 구현이 맞춰야 할 공개 이름

명세가 이름을 정하지 않은 것은 test-designer가 정했다. 순수 함수의 모양은 `contract.ts`가 원본이다.

| 화면·모듈 | 요소·export | 셀렉터·모양 | 근거 |
|---|---|---|---|
| 끝 장면·공개 후 마당 | 내 "나" 고리 | `[data-me-ring]` 요소(하나 이상). 트리 공 둘레 칸 고리 + 반짝 점, 31명 이상은 눈길 내 사람 발밑 고리. 이 요소(와 자손)만 보이게 하면 고리와 반짝 점만 그려진다. `aria-hidden` 안, 글자 없음. 연출 4단계 고리(`[data-reveal-me-mark]`, 1차 묶음)와 같은 요소여도 된다(두 속성) | TD. 06 "트리 얼굴 공의 '나'", "31명 이상" 줄 |
| 끝 장면·공개 후 마당(15명 이하·16–30명) | 내 얼굴 공 | `[data-me-ball]` 요소 하나. 요소 상자(테두리 상자)가 둥근 얼굴 공의 정사각 상자와 같다. 고리·고리 줄·이름표를 상자에 넣지 않는다(가운데가 한쪽으로 쏠린다) | TD. 06 "가로·세로 맞춤" |
| 공개 후 마당(15명 이하) | 내 공 버튼 | 이름 "{닉네임}(나)" 그대로. 화면에 "나" 글자 없음. 주황 테두리 없음(남의 공 버튼과 같은 테두리·outline·그림자) | 06 "모양"·"접근성" |
| 공개 후 마당 | 살아 있는 마당 층 | `[data-living-yard]` 요소 모두(땅 띠·하늘 띠 캔버스 등). 움직이는 그림·발자국·움직임 줄이기 정지 그림을 여기에만 그린다. `aria-hidden` 안, 글자 없음, 누름을 받지 않는다(`pointer-events: none` 등). 공개 전 마당에도 같은 것이 있다(#765) | TD. 07 "누름" 줄, 시안 R2 성능 예산 |
| 공개 후 마당 | 멈춤 단추 | `button`, 움직일 때 이름 정확히 "정지", 멈춘 뒤 "재생". `aria-pressed` 없음. 누르는 상자 48×48 이상. 이름이 바뀌어도 초점이 그 단추에 남는다. 공개 전 마당에도 같은 것이 있다(#765) | 대표 12-23, PM 12-22 Q7-714n A |
| 아지트 방(내 방·남의 방) | 창 | `[data-azit-window]` 요소 하나(창밖 그림). `data-time` = `dawn`·`day`·`dusk`·`night`, `data-snow` = `falls`·`sometimes`·`none`. 이 요소만 보이게 하면 창밖 그림만, 숨기면 창밖 그림만 빠진다 | TD. 11 F3 |
| `src/lib/scene/motion/living-yard.ts` | `createLivingYard(input)` | `input = { seed, width, height, blocked }`(CSS px, 마당 장면 상자 기준) → `{ castAt(t), slots(untilMs), frame(t), still() }`. 출연진 값 `'rabbit' \| 'snowball_kids' \| 'shooting_star'`. `slots` = `{ start, kind \| null }[]`(null = 쉼). `frame(t)` = `{ moving: { layer: 'ground' \| 'sky', kind, box }[], footprints: box[] }`. `still()` = `{ figure, footprints }`. 씨앗 말고는 `Math.random`·시계를 쓰지 않는다 | TD. 07 씨앗·출연진·사건 차례·오래 머묾·동시에 움직이는 것·발자국·금지 구역·움직임 줄이기 줄, 시안 R2 "`motion/`에 순서표 짜는 순수 함수" |
| `src/lib/features/azit/window-view.ts` | `windowView(at: Date)` | → `{ time, snow }`(값은 위 창과 같다). `at`의 지역 시각·지역 월로 정한다 | TD. 11 F3 |

- 기존 시험이 쓰는 이름은 그대로다: 트리 버튼 "트리: …", 얼굴 공 버튼(닉네임), 이름표 "{닉네임}님 답 넘겨 읽기", 칩 "공개 완료", 받은 기념품 카드 "{기념품 이름}, 방에서 보기", 방 그림 "내 아지트 방"·"{닉네임}의 아지트 방", 방 안 기념품 그림(`img` 이름 = 기념품 이름).

## 명세 문장 → 테스트

### 15. 트리 얼굴 공의 "나" (`tree-ring.e2e.ts`)

| 06 표 줄 | 테스트 |
|---|---|
| 모양: 내 공 둘레 칸 고리, 공 아래 "나" 글자 없음 | `my_ball_has_a_ring_around_it_and_no_na_letter_below_it_{big,mid}` |
| 모양: 주황 테두리가 없다 | `my_ball_has_no_orange_border_and_is_dressed_like_the_other_balls` |
| 가로·세로 맞춤 각 1px | `ring_is_centered_on_my_ball_within_1px_{big,mid}_dpr{2,3}` |
| 반짝 점: 마당이 보인 뒤 처음 5초 안에 자리가 바뀜(시험 문장) | `the_sparkle_changes_the_ring_picture_within_the_first_5s_after_the_yard_shows` |
| 반짝 점: 5초 + 1초 뒤 두 번 잰 그림이 같다, 정지 고리(시험 문장) | `from_5s_plus_1s_two_measured_ring_pictures_are_the_same` |
| 움직임 줄이기: 처음부터 정지 고리(시험 문장) | `with_reduced_motion_the_ring_is_still_from_the_start` |
| 다시 돎: 같은 페이지 안에서 다시 돌지 않는다 | `the_sparkle_does_not_start_again_after_the_read_sheet_opens_and_closes` |
| 다시 돎: 다음 진입(새로 엶)에 다시 | `reopening_the_page_runs_the_sparkle_again` |
| 겹침: 내 고리가 이웃 공 위 | `my_ring_sits_above_neighbouring_balls_mid` |
| 31명 이상: 눈길 내 사람 발밑 고리 | `with_forty_people_my_figure_on_the_path_has_a_ring_under_it_and_no_na_letter` |
| 접근성: 고리·반짝 점 `aria-hidden`, 버튼 이름 "(나)" 그대로 | `the_ring_is_hidden_from_screen_readers_and_my_ball_still_reads_as_me` |
| 끝 장면도 같다("끝 장면, 공개 후 마당") | 바꾼 기존 시험(아래): `../reveal-participants/reveal-walk.e2e.ts`, `../flow-03-reveal/seats.e2e.ts` |

### 16. 살아 있는 마당 1단계 (`living-yard.test.ts` 순수 함수, `living-yard.e2e.ts`)

| 07 줄·시험 문장 | 테스트 |
|---|---|
| 시험 1: 같은 씨앗 → 같은 출연진·같은 순서 | `same_seed_gives_the_same_cast_and_the_same_slot_order`, `the_plan_depends_only_on_the_seed_not_on_math_random_or_the_clock` |
| 시험 1: 다른 씨앗에서 순서가 다를 수 있다 | `different_seeds_can_give_different_orders` |
| 출연진: 1단계 후보에서, 땅 후보 하나 이상, 그 방문에는 고른 것만 | `the_cast_is_chosen_from_stage_one_candidates_and_has_a_ground_member`, `every_slot_event_belongs_to_the_cast_of_its_time` |
| 오래 머묾: 4분이 지나면 출연진 하나를 바꾼다 | `the_cast_stays_the_same_for_the_first_four_minutes`, `after_four_minutes_one_member_of_the_cast_is_swapped` |
| 시험 2: 사건 시작 간격 8–14초 | `slot_starts_are_8_to_14_seconds_apart_and_the_first_starts_within_14_seconds` |
| 시험 2: 같은 사건이 연달아 두 번 오지 않는다 | `the_same_event_never_comes_twice_in_a_row` |
| 사건 차례 괄호: 출연진이 하나뿐이면 사건과 쉼이 번갈아 | `with_a_one_member_cast_the_event_and_a_rest_alternate` |
| (반례) 쉼만 있는 순서표가 아니다 | `a_yard_has_events_not_only_rests` |
| 시험 3: 움직이는 그림 3개 이하(땅 둘 + 하늘 하나), 땅 사건은 한 번에 하나 | `at_any_time_at_most_three_things_move_two_on_the_ground_and_one_in_the_sky` |
| 시험 3: 발자국 24개 이하 | `at_any_time_at_most_24_footprints` |
| (반례) 아무것도 그리지 않는 구현 | `something_moves_and_footprints_appear_in_an_open_yard`, `with_typical_blocked_zones_something_still_moves` |
| 시험 4: 금지 구역과 겹치지 않음, 들어가야 하면 건너뜀 | `moving_figures_and_footprints_never_overlap_a_blocked_zone`, `typical_blocked_zones_are_never_crossed`, `a_yard_blocked_everywhere_draws_nothing`, `moving_figures_and_footprints_stay_inside_the_yard` |
| 시험 4(화면): 트리·얼굴 공 둘레·칩·머리·단추 | `living_things_never_cross_the_tree_balls_chip_head_or_buttons_fifteen_or_fewer` |
| 이름표·말풍선이 열림: 사건은 계속, 겹치지 않음 | `with_a_name_tag_open_living_things_keep_going_and_stay_off_the_tag` |
| 금지 구역: 31명 이상 눈길 사람·팻말 | `with_forty_people_living_things_never_cross_the_people_on_the_path_or_the_sign` |
| 시험 5: 움직이는 것 위를 누르면 아래가 눌린다(트리 → 읽기 시트) | `no_point_of_a_living_layer_takes_a_press`, `pressing_on_a_moving_figure_reaches_the_thing_below_it`, `pressing_the_tree_through_the_living_layers_opens_the_read_sheet` |
| 누름: 모두 `aria-hidden`, 숫자 없음 | `the_after_reveal_yard_has_living_layers_hidden_from_screen_readers` |
| 어디서: 공개 후 마당(움직임이 있다) | `something_in_the_after_reveal_yard_moves_within_45s` |
| 어디서: 공개 전 마당에도 있다(Q2-714j B, #765) | `the_yard_before_reveal_has_living_layers_and_a_stop_button_too` |
| 멈춤: 큰 시트가 덮음 | `living_yard_holds_still_while_the_read_sheet_covers_it` |
| 시험 6: 움직임 줄이기에서 시간이 지나도 장면 그림이 같다 | `with_reduced_motion_the_yard_picture_stays_the_same_over_time` |
| 움직임 줄이기: 출연진 하나 정지 그림 + 발자국 두세 개, 방문마다 다름 | `with_reduced_motion_one_still_figure_and_footprints_are_drawn`, `the_still_picture_has_one_cast_member_and_two_or_three_footprints`, `the_still_picture_avoids_blocked_zones_and_stays_inside`, `the_still_picture_is_the_same_for_the_same_seed_and_can_differ_between_visits` |
| 멈춤: 탭이 숨겨짐 / 공개일 연출 중 / 평균 프레임 24ms 넘음 | 쓰지 않음(모호한 점 L6) |
| 숫자 없음, 서버 새로 내려줄 것 없음 | 층에 글자 없음만 본다. 서버는 바뀌지 않는다 |

### 16b. 마당 멈춤 단추 (`yard-pause.e2e.ts`)

| 명세 | 테스트 |
|---|---|
| 공개 후 마당에 단추, 48px 이상, 이름 "정지", aria-pressed 없음 | `the_after_reveal_yard_has_a_stop_button_at_least_48px_without_aria_pressed` |
| 누르면 움직임이 멈추고(두 번 잰 그림이 같음), 이름 "재생" | `pressing_stop_holds_the_living_yard_and_the_name_becomes_play`, `while_stopped_two_measured_pictures_of_the_whole_yard_are_the_same` |
| 다시 누르면 이어진다, 이름 "정지" | `pressing_play_resumes_the_living_yard_and_the_name_returns_to_stop` |
| 키보드로도(단추 기본 동작), 이름이 바뀌어도 초점이 남음 | `the_stop_button_works_from_the_keyboard_and_keeps_focus_when_its_name_changes` |
| 다시 누를 때까지 그 방문 동안 | `the_stop_lasts_for_the_visit_and_a_new_visit_moves_again` |
| 공개 전 마당에도 있음(#765) | `living-yard.e2e.ts` `the_yard_before_reveal_has_living_layers_and_a_stop_button_too` |

### 23. 아지트 방 창밖 F3 (`window-view.test.ts` 순수 함수, `azit-window.e2e.ts`)

| 11 F3 문장 | 테스트 |
|---|---|
| 새벽 5–8, 낮 8–16, 노을 16–19, 밤 19–5, 경계는 뒤 칸(경계 시각과 1ms 전) | 순수: `boundary_hour_belongs_to_the_later_band_{…}`(10개), `every_minute_of_a_day_follows_the_four_bands`, `time_of_day_does_not_depend_on_the_month`. 화면: `my_room_window_shows_{…}`(8개) |
| 눈: 12·1·2월 내림, 3월 가끔, 4–11월 없음(달 첫·끝 1ms) | 순수: `month_boundary_snow_{…}`(10개), `every_month_follows_the_snow_table_at_any_hour`. 화면: `my_room_window_snow_{…}`(6개) |
| 보는 기기의 시각(서울이 아닌 기기 시간대) | `the_window_follows_the_device_time_zone_for_the_hour`, `the_window_follows_the_device_time_zone_for_the_month` |
| 남의 방도 보는 사람의 기기 시계 | `visited_room_window_follows_the_viewer_device_clock_{0759_59_999-dawn,0800-day-april}` |
| 창밖 그림이 시각을 따른다 | `the_window_picture_differs_for_dawn_day_dusk_and_night` |
| 방 불빛은 그대로 | `the_room_light_stays_the_same_from_dawn_to_night` |
| 열어 둔 채 경계 시각이 지나면 다음 그리기 때 바뀐다 | `crossing_8am_with_the_room_open_turns_the_window_to_day_on_the_next_draw` |
| 눈 내림 / 움직임 줄이기면 눈이 멈춘 그림 | `in_december_the_window_snow_moves`, `with_reduced_motion_the_december_window_is_a_still_picture` |
| 서버 값·저장 없음 | 따로 보지 않음(가짜 API에 새 요청이 없다) |

### F4. 기념품 반짝 (`keepsake-room.e2e.ts`)

| 명세 | 테스트 |
|---|---|
| 받은 기념품 카드를 누르면 방 안 그 기념품이 반짝(1차의 튀기와 같은 때) | `pressing_the_received_card_makes_that_keepsake_in_the_room_sparkle` (자세한 규칙은 `../azit-691/card.e2e.ts`) |
| Q11-714k A: 방 안 기념품을 눌러 카드에 표시하는 것은 없다, 방 그림에 누르는 곳이 늘지 않는다 | `the_keepsake_in_the_room_is_not_a_press_target`, `pressing_the_keepsake_in_the_room_neither_marks_its_card_nor_sparkles`, `tab_never_lands_on_the_keepsake_in_the_room` |

## 바꾼 기존 시험(같은 커밋)

06 "트리 얼굴 공의 '나'"(R1-C)가 끝 장면·공개 후 마당의 "나" 글자 표를 칸 고리로 덮었다(1차 묶음 모호한 점 1이 풀림). "나" 글자를 세던 시험을 고리로 바꿨다.

- `../reveal-participants/yard-faces.e2e.ts`: `expect(naMark).toHaveCount(1)` 세 곳 → `expectMeRing`(고리 픽셀이 있고 "나" 글자가 없다). 이름 바꿈: `my_face_in_a_two_person_yard_carries_the_na_mark` → `my_face_in_a_two_person_yard_wears_the_me_ring`, `with_twenty_one_participants_every_face_is_on_the_tree_and_mine_is_marked_na` → `…_mine_wears_the_me_ring`.
- `../reveal-participants/reveal-walk.e2e.ts`: 끝 장면 세 곳 같음. 이름 바꿈: `the_first_reveal_end_scene_marks_my_face_with_na` → `the_first_reveal_end_scene_rings_my_face`, `with_twenty_one_participants_the_reveal_is_not_empty_and_ends_with_my_face_marked_na` → `…_ends_with_my_face_ringed`.
- `../reveal-participants/helpers.ts`: `naMark` 설명만(지금은 쓰지 않음).
- `../flow-03-reveal/seats.e2e.ts`: 내 장식 자리를 "나" 글자의 가운데가 아니라 고리 층 그린 픽셀의 가운데로 잰다(허용 8px 그대로). 이름 바꿈: `the_end_scene_marks_my_ornament_with_na` → `the_end_scene_rings_my_ornament`, `the_end_scene_marks_the_answerless_owner_with_na` → `the_end_scene_rings_the_answerless_owner`.

## 모호한 점

- L1. **고리·공·살아 있는 마당·창의 공개 이름은 test-designer가 정했다**(`[data-me-ring]`, `[data-me-ball]`, `[data-living-yard]`, `[data-azit-window]` + `data-time`·`data-snow`, 순수 함수 두 모듈). 층마다 자기 요소로 그려야 한다(1차 묶음 모호한 점 3과 같은 방식). PM 확인이 필요하다.
- L2. **4분 출연진 바꿈과 후보 수.** 1단계 후보는 셋이다. 출연진이 늘 셋이면 바꿀 후보가 없어 "4분이 지나면 하나를 바꾼다"를 지킬 수 없다. 시험은 셋보다 적은 출연진이 나오는 씨앗이 있고(200개 중), 그 씨앗에서 4분 + 14초에 하나가 바뀌는지 본다. "4분이 지나면"을 "4분 뒤 다음 칸(14초) 안"으로 읽었다. 4분마다 되풀이하는지는 보지 않는다.
- L3. **출연진이 하나뿐일 때 "사건과 쉼이 번갈아"**: 그런 씨앗이 없으면 볼 것이 없다(조건부 시험). 이때 사건 시작 간격은 16–28초가 된다. 시험은 "칸" 간격(쉼 칸 포함) 8–14초로 읽었다(`slots`에 쉼 칸이 `kind: null`로 있다). 금지 구역 때문에 건너뛴 사건도 칸은 남는다고 읽었다.
- L4. **첫 사건 칸의 시작**은 명세에 없다. 시험은 마당이 보인 뒤 14초 안으로 본다.
- L5. **멈춤 단추가 멈추는 범위.** Q7-714n A는 "사건·눈을 함께 멈춘다"이고, 브리핑은 "누르면 움직임이 멈추고(두 번 잰 그림이 같음)"다. 시험은 멈춘 동안 마당 화면 전체(뷰포트)의 그림이 같다고 본다. 그래서 별 반짝(`TWINKLE_MS`)도 멈춰야 한다(WCAG 2.2.2는 깜빡임도 넣는다). 별 반짝은 멈추지 않아도 되면 `while_stopped_two_measured_pictures_of_the_whole_yard_are_the_same`을 뺀다. 움직임 줄이기에서 단추가 있는지, 단추 자리는 보지 않았다(designer).
- L6. **쓰지 않은 멈춤 조건**: 탭이 숨겨짐(`visibilitychange`, Playwright로 실제 숨김을 만들기 어렵다), 공개일 연출 중(연출 위에 살아 있는 마당이 보이는지부터 정해지지 않았다), 평균 프레임 24ms를 넘으면 하늘부터 끔(성능을 시험 환경에서 만들 수 없다). 땅 사건이 "정한 눈밭 띠 안에서만"도 띠가 구현이 정할 값이라 보지 않았다. 발자국이 "시간이 지나면 사라진다"도 박자가 designer 값이라 보지 않았다(24개 이하만).
- L7. **금지 구역의 트리 = 트리 버튼 상자**로 읽었다(그림 모양이 아니라). 하늘 사건이 트리 양옆을 지나다 트리 버튼 상자 귀퉁이에 닿으면 실패한다. 머리 띠는 `header`·`banner` 요소와 머리 단추로 찾는다. 머리 띠가 그런 요소가 아니면 단추 사이 빈 곳은 보지 않는다.
- L8. **"열어 둔 채 경계 시각이 지나면 다음 그리기 때"**: "다음 그리기"가 언제인지 없다. 시험은 7:59:30에 열고 경계(8:00) 뒤 약 1분(페이지 시계, 열고 92초) 안으로 본다.
- L9. **"3월 가끔"의 그림**은 보지 않았다(`data-snow="sometimes"`만). 가끔의 빈도가 명세에 없다.
- L10. **31명 이상 눈길 고리 자리**: 06 "연출 고리와 같은 발밑 고리"의 자세한 값은 연출 4단계 시험(1차 `../feedback-714/reveal-me-ring.e2e.ts`)이 본다. 마당에서는 고리 가로 가운데가 내 사람 버튼 가운데에서 3px 안, 고리가 버튼 아래 절반 이하에 있다만 본다(버튼 상자 = 사람 그림 자리라고 가정).
- L11. **공의 가운데 = `[data-me-ball]` 요소 상자의 가운데**로 읽었다(그림자·outline 빼고). 공 그림에 고리 줄·꼭지가 붙어 있으면 그 요소 상자에서 빼야 세로 가운데가 맞는다.
