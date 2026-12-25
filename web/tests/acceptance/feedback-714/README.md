> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #714 1차 묶음), 2026-12-22. 명세 커밋 6a50cb08·43323b61. 상태: 구현 전(실패가 정상).

# 인수 테스트: #714 1차 묶음 (12/25 전)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:
- `docs/design/flows/06-reveal.md` "연출의 사람 자리와 '나' 표 (12-22 #714)"(서는 차례·나 먼저·31명 이상, "나" 표 가로 맞춤·다른 사람과·화면·모양을 바꾸면).
- 대표 결정(12-22, PM 브리핑): 연출 "나" 표는 시안 A1 발밑 금빛 고리(`design/explorations/1222-714/azit-714.md` A, `feedback-714.html`). 흐름 06 "모양을 바꾸면" 줄로 "표" 문장을 고리에 같은 뜻으로 쓴다.
- `docs/content/reveal-light-copy-714.md` "정함": 4단계 둘째 줄 "내 불빛을 톡 눌러서 트리에 불을 켜요".
- `docs/design/flows/00-common-states.md` "0-17. 불러오기 표시 자리 (12-22 #714)", `14-season-list.md` "목록 받는 중", `11-azit-diary.md` 다이어리 "불러오는 중".
- 시안 `azit-714.md` B(기념품 카드: 누르면 알림 줄 없음·튀기만, 이름은 우표 오른쪽 칸 가운데). 글꼴은 B3 간판체로 정함(PM 브리핑). 글꼴 이름은 보지 않는다.
- `docs/design/flows/07-after-reveal.md` "누르는 곳" 표 "질문 줄 오른쪽 '쓰기'/'내 답'"·"공개일 질문 카드", Q7-714e 시험 문장(A 접힌 줄에만).

범위 밖(다음 묶음): 얼굴 누르기 → 아지트, "아직 못 보는 아지트".

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4714 npx playwright test tests/acceptance/feedback-714 --project=chromium-390 --workers=1` | 이 폴더 |

- 화면 크기·dpr을 직접 정한 묶음(연출 고리 6가지, 320 자리, 1280 불러오기)은 `chromium-390` 프로젝트에서만 돈다(다른 프로젝트는 건너뜀).
- 구현이 없으면 `--timeout=25000`이 빠르다.

## 테스트 방식과 가정

- 가짜 API는 있는 것을 고치지 않고 쓴다: 연출·읽기 시트 `../flow-03/fake-api.ts`, 시즌 탭 `../flow-14/fake-api.ts`, 다이어리 `../diary/fake-api.ts`, 시즌 안(다이어리·남의 아지트) `../season-view/fake.ts`, 더보기 `../more-logout/helpers.ts`, 프로필 수정 `../face-change/fake-api.ts`, 내 아지트 `../azit-bubble/world.ts`.
- **연출 층 재기(1·2번)**: 4단계 안내가 보일 때까지 페이지 시계를 50ms씩 밀고(`../flow-03-reveal/helpers.ts` `stepUntil`), 0.4초 더 민 뒤 멈춘 채로 잰다. 아래 "공개 이름"의 표시 속성으로 층을 숨긴(`visibility: hidden`, `opacity: 0`) 화면 사진 넷을 기기 픽셀로 찍는다: 바탕(셋 다 숨김), 나 표만, 내 사람만, 다른 사람만. 각 사진과 바탕의 차이(채널 차 6 초과)가 그 층이 그린 픽셀이다. 층끼리 가려도 각 층 전체를 잰다.
  - 잡음 견디기(QA 12-23: 손의 불빛 흐림 그림자는 어느 층에도 없어서, 층 표시를 바꿔 다시 그릴 때 몇 기기 픽셀이 흔들렸다): 사진 넷을 두 번(둘째는 거꾸로 차례) 찍고, 두 번 모두 그 바탕과 다른 픽셀만 층 픽셀로 센다. 그래도 남은 덩어리가 2×2 CSS px(기기 픽셀 4·dpr²)보다 적으면 잡음으로 버린다. 불빛을 숨길 공개 이름은 두지 않는다. 가운데 = 차이 픽셀 상자의 가운데(CSS px = 기기 px / dpr).
  - 서는 자리: 장면 가운데 = 장면 group 상자(뷰포트 안)의 가로 가운데. 허용 8px(연출 한 칸 + 반올림). 같은 줄 = 발끝(그림 아래 끝) 차이 1px 이하. 나란히 = 왼쪽 사람 오른쪽 끝 ≤ 오른쪽 사람 왼쪽 끝 + 한 장면 칸(잰 그림 폭 / 8. 그림은 테두리까지 8–9칸) + 반올림 0.5px, 가운데 사이 > 그림 폭의 반. 앞줄 자리 간격이 공개 전 마당(#95 fitRow)과 같은 45px이라 이웃과 테두리 한 칸이 겹친다(PM 12-22 허용). 공개 전 마당 인수 시험은 canvas 안 그림 겹침을 보지 않는다.
  - 고리: 가로 가운데 차이 1px 이하(흐름 06). 발밑 = 고리 세로 가운데가 내 사람 발끝 ± 그림 높이 1/4 안이고, 고리 아래 끝이 발끝보다 위가 아니다(시안 A1). 다른 사람 = 고리 픽셀과 다른 사람 픽셀이 겹친 수가 2×2 CSS px보다 적다(잡음 한도. 정말 닿으면 한 장면 칸 넘게 겹친다).
- **31명 이상**: 공개 후 마당의 눈길 여덟은 닉네임 버튼이다. 앞줄 = 버튼 아래 끝이 가장 아래인 줄(1.5px 안). 앞줄 버튼과 팻말을 가로로 늘어놓아 내 버튼이 팻말 바로 옆인지 본다.
- **불러오기 점(4번)**: 점 하나가 요소 하나다. aria-hidden 안, 한 변 3–16px 정사각(±0.6), 투명이 아닌 배경색. 같은 크기·같은 색·같은 부모·세로 16px 안의 점 셋이 한 묶음이다(크기는 묻지 않는다: 0-17이 정하지 않았다). 묶음 가운데 = 세 점을 품은 상자의 가운데. 뷰포트 가운데 = `innerWidth/2`, `innerHeight/2`.
  - 자리는 움직임 줄이기에서 잰다(점이 제자리). 보통 움직임에서는 가로만 잰다(점이 튄다).
  - 페이지 기다림 = 세션 확인 `GET /auth/me`를 붙잡음. 목록 기다림 = 그 화면의 목록 요청을 붙잡음: 시즌 탭 `GET /seasons`, 다이어리·다이어리 시즌 안 `GET /me/diary*`, 프로필 수정 `GET /me/profile`, 남의 아지트 시즌 안 `GET /azits/*`·`GET /invites/*`. 붙잡기는 가짜 API 위에 `page.route`를 얹고 놓으면 `route.fallback()`.
  - "보이는 글 없음": 자기 글에 "불러오"가 있는 요소 중 2×2px보다 크고, 숨김·`clip`·`clip-path` inset으로 잘리지 않고, 뷰포트 안인 것이 없다. 화면 읽기용 숨긴 글(1px 상자)은 세지 않는다.
  - "화면 읽기에는 읽힘": `body`의 aria snapshot에 "불러오는 중"이 있다(`role="status"`의 글·이름 또는 숨긴 글).
- **기념품 카드(5번)**: 이름 가운데 = 이름 요소의 글 줄 상자(Range)의 가로 가운데. 칸 = 우표 칸(이름 왼쪽의 가장 바깥 aria-hidden 덩어리) 오른쪽 끝부터 카드 단추의 안쪽(테두리·안쪽 여백 뺀) 오른쪽 끝까지. 허용 8px(우표와 글 사이 틈이 칸 안이든 밖이든 받는다). 튀기는 `../azit-691/world.ts` `rangeOverFrames`(방 안 그 기념품 그림 윗변이 3px 이상 움직임)로 본다. "줄 없음"은 누른 직후(기다리지 않고 셈)와 튀기가 끝난 뒤(그림 윗변이 다시 섬, 조건)에 본다.
- **점이 나타나는 때**: 지연이 JS 타이머여도 CSS 애니메이션 지연이어도 시험이 정한 시각에 세운다. 페이지 시계는 열기 전에 멈추고 정한 만큼만 민다. 그 시각에 `document.getAnimations()`를 모두 멈추고 `currentTime`을 그 시각으로 둔다(기다림의 애니메이션은 기다림과 함께 시작했다고 본다). 그 바로 뒤에 점을 센다. 더보기·프로필 수정·남의 아지트 시즌 안·다이어리 시즌 안의 지연 값은 0-17에 없어 보지 않는다.
- 기다림은 조건으로 한다(요청이 붙잡힘, 점 묶음이 보임, 안내가 보임, 튀기가 끝남). 실제 시간을 정해 두고 기다리지 않는다. 연출의 시간은 페이지 시계로만 민다.

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 연출 장면 | "나" 표(A1 고리) | `[data-reveal-me-mark]` 요소(하나 이상). 이 요소를 숨기면 고리만 화면에서 없어진다. `aria-hidden` 안, 글자 없음 | TD(흐름 06 "나" 표 문장을 그린 그림으로 재려고). 시안 A1 "글자 없음" |
| 연출 장면 | 내 사람 그림 | `[data-reveal-figure="me"]` 요소(하나 이상). 숨기면 내 사람 그림만 없어진다. 손의 불빛·빛 번짐·고리는 넣지 않는다(가운데가 한쪽으로 쏠린다) | TD |
| 연출 장면 | 다른 사람 그림 | `[data-reveal-figure="other"]` 요소(하나 이상, 모두 한 요소여도 된다). 숨기면 다른 사람 그림만 없어진다. 불빛은 넣지 않는다 | TD |
| 연출 4단계 | 안내 | `role="status"`(지금 그대로), 글에 제목과 둘째 줄 "내 불빛을 톡 눌러서 트리에 불을 켜요"(두 줄로 꺾여도 된다) | content 정함 |
| 시즌 탭·다이어리·다이어리 시즌 안·더보기·프로필 수정·남의 아지트 시즌 안 | 불러오기 점 | aria-hidden 안 정사각 점 셋(요소 하나가 점 하나, 배경색). 화면 읽기 글 "불러오는 중"(보이지 않게) | 0-17, 가정은 `../yard-loading/README.md`와 같다 |
| 내 아지트 | 받은 기념품 카드 | `button` "{기념품 이름}, 방에서 보기"(그대로). 이름 줄은 글이 정확히 기념품 이름인 요소 하나, 우표 칸은 이름 왼쪽 aria-hidden 덩어리 | `../azit-691/README.md` 그대로 |

- 캔버스 하나에 사람과 고리를 모두 그리면 층을 숨길 수 없어 시험이 실패한다. 층마다 캔버스(또는 요소)를 나누거나, 같은 그림을 그 요소로 그린다.
- 층을 숨기는 동안 시계는 멈춰 있다. 숨김으로 다시 그리기가 일어나지 않아도 되게, 각 층은 그 요소의 보임으로만 화면에 나와야 한다.

## 명세 문장 → 테스트

### 1. 연출 서는 자리 (`reveal-seats.e2e.ts`)

| 명세 문장(흐름 06 표) | 테스트 |
|---|---|
| 서는 차례 = `waitingSeatOrder(W)`, 앞줄 가운데에서 바깥, 가운데 둘이면 왼쪽 먼저 / 누가 먼저 서나: 나 먼저 → 나는 앞줄 가운데(둘이면 왼쪽) | `alone_in_the_reveal_i_stand_at_the_front_row_center_not_at_the_left_edge` |
| 예: 두 사람, 앞줄 8칸 → 나 = 3, 다른 사람 = 4, 나란히 트리 아래(360은 앞줄 7칸: 나 = 3 가운데, 다른 사람 = 2) | `two_people_stand_side_by_side_in_the_front_row_under_the_tree_with_me_on_the_first_center_seat` |
| 앞줄 가운데에서 바깥으로 번갈아(셋) | `three_people_fill_the_front_row_from_the_center_outward` |
| 위 세 줄 × 320×568(앞줄 6칸) | 같은 이름 셋, describe "at 320x568" |
| 31명 이상: 팻말 자리를 뺀 차례로 여덟, 나 먼저 → 팻말 바로 옆 앞줄. 공개 후 마당 31명 이상도 같은 차례 | `with_forty_people_i_stand_in_the_front_row_right_next_to_the_sign` |
| 예: 나 없음(공개 전 참여가 아닌 사람이 남긴 직후) → 명단 첫 사람이 앞줄 가운데 | 쓰지 않음(모호한 점 4) |
| 공개 후 마당 15명 이하·16–30명 바뀌지 않음 / 걸어옴 출발 규칙 그대로 | 쓰지 않음(바뀌지 않는 것, 기존 시험) |

### 2. 연출 "나" 표 = A1 발밑 고리 (`reveal-me-ring.e2e.ts`)

| 명세 문장 | 테스트 |
|---|---|
| 가로 맞춤 1px, 세로(고리: 발밑), 다른 사람과 겹치지 않음 × 390×844·360×740·320×568 × dpr 2·3 | `ring_is_centered_under_my_figure_within_1px_{w390x844,w360x740,w320x568}_dpr{2,3}_alone`, `ring_is_centered_under_my_figure_and_clear_of_my_neighbor_…_two_people`, `ring_is_centered_under_my_figure_and_touches_nobody_…_ten_people` (18개) |
| 시안 A1 "글자 없음", 표는 aria-hidden, 화면 읽기는 내 사람 버튼 | `the_ring_adds_no_visible_letters_and_my_button_still_reads_my_light` |

### 3. 공개일 안내 둘째 줄 (`reveal-ask-line.e2e.ts`)

| 명세 문장 | 테스트 |
|---|---|
| 정한 둘째 줄 "내 불빛을 톡 눌러서 트리에 불을 켜요"(두 줄로 꺾여도 된다), 제목 그대로, 장면 위에 정말 보임 | `the_ask_second_line_says_tap_my_light_to_light_the_tree` |
| "기다려도 괜찮아요" 말고 다른 워딩 | `the_ask_no_longer_says_it_is_fine_to_wait` |
| 5초 규칙 그대로(카운트다운 없음) | `the_ask_has_no_countdown_digits` |

### 4. 불러오기 점 자리 (`loading-center.e2e.ts`)

| 0-17 줄 | 테스트 |
|---|---|
| 시즌 탭 × 페이지·목록 기다림: 뷰포트 가운데 8px, 글 없음, 화면 읽기 | `season_tab_{page,list}_wait_shows_dots_at_the_viewport_center_without_visible_text_but_spoken` |
| 다이어리·다이어리 시즌 안 × 페이지·목록 기다림: 같은 자리, 보이는 글 없음, 화면 읽기 | `diary_{page,list}_wait_…`, `diary_season_page_{page,list}_wait_…` |
| 두 화면 × 페이지 → 목록: 점이 옮겨 가지 않음(2px) | `{season_tab,diary,diary_season_page,profile_edit,visited_azit_season_page}_dots_do_not_move_from_page_wait_to_list_wait` |
| 더보기·프로필 수정·남의 아지트 시즌 안: 같은 부품, 같은 자리, 글 없음 | `more_page_wait_…`, `profile_edit_{page,list}_wait_…`, `visited_azit_season_page_{page,list}_wait_…` |
| (PM 12-23) 페이지 기다림의 점이 보인 뒤 목록 기다림으로 넘어가면 점이 한 프레임도 사라지지 않는다(다이어리, 다이어리 시즌 안, 프로필 수정, 시즌 탭). 매 프레임(requestAnimationFrame) 보이는 점 묶음 수를 세어 0인 프레임이 없다. 세션 확인 놓기 → 목록 붙잡힘 → 끝이 있는 애니메이션이 모두 끝날 때까지 | `{diary,diary_season_page,profile_edit,season_tab}_dots_stay_on_every_frame_from_page_wait_to_list_wait` |
| 넓은 화면 1280: 가운데 칸 가운데 = 뷰포트 가운데 | `{season_tab,diary}_list_wait_dots_are_at_the_viewport_center_at_1280` |
| 아래 탭이 있어도 뷰포트 가운데 | 위 시즌 탭·다이어리 시험(아래 탭이 있는 화면) |
| 14 "목록 받는 중": 머리 버튼 그대로, 목록이 오면 점 없음 | `season_tab_list_wait_keeps_the_head_buttons_and_the_dots_go_when_the_list_arrives` |
| 다이어리: 받은 뒤 점 없음, 그동안 글 없음 | `diary_list_wait_dots_go_and_no_loading_text_ever_shows_until_the_list_arrives` |
| 보통 움직임에서도 같은 자리(가로) | `{season_tab,diary}_list_wait_dots_are_horizontally_centered_while_hopping` |
| 점이 나타나는 때 그대로(PM 12-23 값: 시즌 탭 0, 다이어리 페이지 기다림 1000ms, 다이어리 목록 기다림 400ms) | `season_tab_{page,list}_wait_shows_dots_at_once_without_moving_the_clock`, `diary_page_wait_shows_no_dots_before_1000ms_and_shows_them_at_1000ms`, `diary_list_wait_shows_no_dots_before_400ms_and_shows_them_at_400ms` |
| 아지트 방·시트·한마디 부분 기다림 그대로 / 마당 등 밤하늘 화면 그대로 / 빈 상태·실패 그대로 | 쓰지 않음(바뀌지 않는 것, 기존 시험 `../yard-loading`, `../azit-layout`, `../flow-14/states.e2e.ts`) |

### 5. 기념품 카드 (`keepsake-name.e2e.ts`, 바꾼 `../azit-691/card.e2e.ts`)

| 명세 문장 | 테스트 |
|---|---|
| 이름이 카드 안 가운데(우표 오른쪽 칸 가로 가운데), 한 줄 | `received_card_name_is_horizontally_centered_right_of_the_stamp_{tree-2026-name-table,tree-2025-default-name}` |
| 누르면 "방 안에 놓여 있어요" 줄 없음, 튀기는 그대로 | `pressing_a_received_card_bounces_the_keepsake_and_shows_no_room_notice_line` |
| 움직임 줄이기에서도 줄 없음 | `reduced_motion_pressing_a_card_shows_no_room_notice_line_either` |

### 6. 읽기 시트 칩 (`read-sheet-chip.e2e.ts`) — #714 2차(12-22 밤)로 바꿈

앞 판(Q7-714e A "내 답 칩은 접힌 줄에만")은 #714 2차 17·18이 바꿨다: 읽는 사람 시트에는 "내 답"·"쓰기" 칩이 없다(07 "[질문] 칸: 접힌 줄과 펼침", C-714f).
앞 판 테스트 9개(`a_folded_row_with_my_answer_shows_the_my_answer_chip` 등)를 지우고 아래로 바꿨다(acceptance-change). 자세한 시험은 `../feedback-714-w2/read-sheet-rows.e2e.ts`.

| 명세 문장(#714 2차) | 테스트 |
|---|---|
| 접힌 줄에 칩이 없고 이름이 "{질문}, 내 답 있음" | `a_readers_folded_row_with_my_answer_has_no_chip_and_its_name_says_my_answer_exists` |
| 펼치면 맨 위 내 카드, 칩 없음 | `unfolding_the_row_shows_my_card_at_the_top_and_still_no_chip` |
| 다시 접어도 칩이 없다 | `folding_the_row_again_brings_no_chip_back` |
| 내 답 없는 줄: "쓰기" 칩 대신 펼친 줄 맨 아래 "이 질문에 답 쓰기" | `a_row_without_my_answer_has_no_write_chip_and_shows_the_write_line_when_unfolded` |
| 나만 보는 답도 같다 | `a_private_answer_row_has_no_chip_folded_or_unfolded` |
| 공개일 질문 카드(내 답 있음) | `the_reveal_question_card_with_my_answer_has_no_chip_and_my_card_on_top` |
| 공개일 질문 카드(내 답 없음) | `the_reveal_question_card_without_my_answer_has_no_write_chip_and_shows_the_write_line` |
| 함께하지 않은 사람의 읽기 시트는 바뀌지 않음 | 기존 `../flow-03/outsider.e2e.ts`, `../feedback-714-w2/read-sheet-rows.e2e.ts` "non-readers" |

## 바꾼 기존 시험(같은 커밋)

- `../azit-691/card.e2e.ts`(5번 알림 줄 뺌):
  - 지움: `pressing_a_received_card_shows_the_notice_line_in_that_card_for_2s_then_it_goes`, `pressing_the_same_card_again_restarts_the_2s_on_the_page_clock`, `the_notice_line_is_a_status_announced_once_inside_the_card`, `pressing_the_same_card_again_while_the_line_shows_bounces_again_and_counts_2s_anew`, `pressing_another_received_card_clears_the_first_line_at_once_and_shows_one_line_only`.
  - 새로(같은 자리): `pressing_a_received_card_shows_no_notice_line_after_the_bounce`, `pressing_the_same_card_again_after_the_bounce_bounces_again`, `pressing_another_received_card_bounces_that_keepsake_and_shows_no_line`, `pressing_a_card_announces_no_notice_status`.
  - 이름 바꿈: `the_notice_line_does_not_change_the_card_height_or_move_other_cards` → `pressing_a_card_does_not_change_the_card_height_or_move_other_cards`, `reduced_motion_pressing_a_card_changes_only_the_notice_line_without_bounce` → `reduced_motion_pressing_a_card_shows_neither_bounce_nor_notice_line`.
  - 기다림 조건 바꿈(알림 줄 대신 튀기·줄 없음): `pressing_keeps_the_address_scroll_bubble_pause_and_opens_nothing_and_sends_nothing`, `keyboard_{enter,space}_presses_the_card_and_focus_stays_on_it`.
- `../diary/list.e2e.ts`(4번): `shows_loading_line_while_the_season_list_is_on_its_way` → `while_the_season_list_is_on_its_way_no_loading_text_shows_but_screen_readers_hear_it`.
- `../azit-layout/season-band.e2e.ts`(4번, 남의 아지트 시즌 안 본문): `while_loading_the_band_is_174_high_…`, `loaded_one_line_title_does_not_push_…`, `summary_{503,404}_shows_no_band_…`가 불러오는 중을 보이는 글 "불러오는 중"으로 알았다 → 화면 읽기 글로 안다. 첫 시험은 보이는 글이 없는지도 본다.
- `../yard-loading/small-dots.e2e.ts`(4번): 다이어리 두 시험(`diary_loading_line_has_three_small_pixel_dots_…`, `with_reduced_motion_diary_small_dots_…`)을 지웠다. 내 아지트 방(부분 기다림)은 그대로.
- 바꾸지 않음(확인함): 연출 끝 장면·마당의 "나" 글자 표 시험(`../flow-03-reveal/seats.e2e.ts`, `../reveal-participants/*`, `../flow-03/yard.e2e.ts`)은 그대로 두었다(모호한 점 1). 읽기 시트 칩 시험(`../flow-03/write.e2e.ts`·`read-sheet.e2e.ts`, `../my-answer/preview.e2e.ts`)은 #714 2차에서 바꿨다(`../feedback-714-w2/README.md` "바꾼 기존 테스트"). 다른 폴더에 "기다려도 괜찮아요"를 보는 시험은 없다.

## 모호한 점

1. **끝 장면·공개 후 마당의 "나" 표 모양.** 시안 A1은 "공개일 연출 + 공개 후 마당"에 고리(장식은 칸 고리, 글자 없음)다. 브리핑은 "연출 나 표시"만 말한다. 지금 끝 장면·마당의 "나" 글자 표를 세는 시험이 여럿이다(`../flow-03-reveal/seats.e2e.ts` 끝 장면 → 마당 자리, `../reveal-participants/*` `naMark`, `../flow-03/yard.e2e.ts`). 장식에도 고리를 쓰고 글자 "나"를 빼면 이 시험들이 실패한다. 이 묶음은 4단계 내 사람의 고리만 시험하고, 끝 장면·마당 장식의 "나" 글자는 그대로 둔다. 장식도 고리로 바꾸면 PM이 알려 주고, 그 시험들을 `[data-reveal-me-mark]`와 장식 층으로 바꾼다.
2. **흐름 06 "세로" 문장.** "표의 아래 끝 ≤ 그림의 위 끝"(머리 위 표)은 발밑 고리와 맞지 않는다. "모양을 바꾸면" 줄로 "발밑: 고리 세로 가운데가 발끝 ± 그림 높이 1/4, 고리 아래 끝은 발끝 아래"로 바꿔 시험했다. 고리가 사람 그림과 겹쳐도(발이 고리 위에 섬) 실패로 보지 않는다. designer 값(간격 ± 1px)은 시안에 숫자가 없어 보지 않는다.
3. **공개 이름(층 표시 속성)은 test-designer가 정했다.** 연출 사람·고리는 aria-hidden이라 그린 그림을 재려면 층을 나눌 수 있어야 한다. 구현이 한 캔버스에 모두 그리면 이 시험을 통과할 수 없다. PM이 이 방식(층 표시 속성 셋)을 받아들이는지 확인이 필요하다.
4. **"나 없음" 연출(처음 남긴 직후)의 명단 첫 사람이 앞줄 가운데.** 처음 남긴 사람은 4단계가 없어 시계를 멈출 자리(안내)가 없다. 걸어옴이 끝난 때를 공개 이름으로 알 수 없어 쓰지 않았다.
5. **31명 이상 앞줄 7칸·6칸(360·320)에서 팻말 자리.** 흐름은 "팻말 자리(앞줄 가운데)를 뺀다"만 말한다. 시험은 "내 버튼이 앞줄이고 팻말 바로 옆"만 본다(왼쪽·오른쪽은 보지 않음).
6. **닫힌 시즌의 칩.** Q7-714e 시험 문장은 "닫힌 시즌도 같다"이다. 흐름 03 가짜 API에 닫힌 시즌 선택이 없어 쓰지 않았다(`../closed-season` 가짜로 다음에 더할 수 있다).
7. **공개일 질문 카드의 접힌 때.** 07은 "늘 펼친 모양"이라 적었지만 지금 카드에는 펼침 줄(aria-expanded)이 있고 기존 시험(`../flow-03/write.e2e.ts` `my_reveal_question_answer_appears_in_the_reveal_card`)이 접힌 카드의 "내 답" 칩을 본다. 시험은 "펼쳐서 목록에 내 카드가 있으면 칩 없음"만 본다. 접힌 카드에 칩이 있어야 하는지는 정하지 않았다.
8. **기념품 이름 "카드 안 가운데".** 브리핑은 "카드 안 가운데(가로 가운데 정렬)", 시안은 "우표 오른쪽 칸 가운데(가로·세로)"다. 시험은 우표 칸 오른쪽 끝 ~ 카드 안쪽 오른쪽 끝의 가로 가운데(8px, 우표와 글 사이 틈 12px의 반 + 반올림)로 본다. 세로 가운데와 곧 올 기념품 카드(이름 + 공개일 줄)는 보지 않았다.
9. **알림 줄을 빼면 움직임 줄이기에서 누름의 답이 없다.** 11절 "움직임 줄이기 켜짐: 빛·별·튀기가 없다. 알림 줄 글만 바뀐다"와 "방에 그 기념품 그림이 없음: 반짝 없고 알림 줄은 같다"(누름에 늘 답이 있게)가 줄을 빼면 성립하지 않는다. 화면 읽기도 누른 뒤 들을 것이 없다. 시험은 "줄 없음"만 본다. planner가 11절 "기념품 카드 누름" 표를 고쳐야 한다(시험 문장이 흐름 문서에 아직 없다).
10. **0-17 더보기의 "목록 기다림".** 더보기는 프로필 덩어리(`GET /me/profile`)가 부분 기다림인지 목록 기다림인지 정해지지 않아 페이지 기다림만 시험했다. 각 화면의 페이지 기다림에 점이 있다고 보았다(0-17 "점이 나타나는 때 지금 그대로"는 시즌 탭·다이어리만 말한다). 더보기·프로필 수정·남의 아지트 시즌 안의 페이지 기다림에 점이 없어도 되면 그 세 시험을 뺀다.
11. **점 크기.** 0-17은 "한 부품, 같은 모양"만 말하고 크기를 정하지 않는다(마당 8px, 종이 줄 6px). 시험은 3–16px 정사각 셋이면 받는다.
