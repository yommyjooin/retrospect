> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #871 첫 조각), 2026-12-30. 고침: 2027-01-02(봉투 줄 → 우체통, 대표 12-31). 상태: 구현 있음(PR #904).

# 인수 테스트: 공개 후 마당의 우체통

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/reading-together-871.md` 10-3(마당의 우체통), 10-9, 10-10. 기대는 명세: #755(`login-change-754.md`), #870(내 답 읽기), `09-past-season.md`.

실행(`web/`): `npx playwright test tests/acceptance/yard-letter --project=chromium-390 --workers 2`

## 구현이 맞춰야 할 공개 이름

| 것 | 약속 |
| --- | --- |
| 우체통 | 버튼 하나 `[data-yard-letter]`. 말도 이 버튼 안에 있다 |
| 모습 | `data-mailbox`가 `empty`, `flag`, `letter` |
| 접근 이름 | `empty` "공개일 질문", `flag` "새 질문이 있어요. 공개일 질문 열어보기", `letter` "공개일 질문. 내 답 보기" |
| 말 | 보이는 글 "새 질문이 있어요". `flag`에만 있다. 안내가 떠 있으면 보이지 않는다 |
| 우체통이 없음 | `[data-yard-letter]`, "공개일 질문" 이름의 버튼, 말, 질문 글이 모두 없다 |
| 튕김 | 우체통 안의 끝이 없는 CSS 움직임. 도는지는 `getAnimations({ subtree: true })`의 `playState`로 본다. 서 있으면 `paused`이거나 없다 |
| 장면 | 트리 버튼을 담은 가장 가까운 상자의 큰 그림(canvas·svg·img) |
| 기다리는 중 | 우체통에 `aria-busy="true"`. 끝나면 `true`가 아니다 |
| 반짝임 | 내 장식(`[data-me-ball]`)에 겹치는 새 요소(장식의 단추 안이어도 된다). 글이 없고 장식의 세 배보다 작다. 사라지면 문서에 없거나 투명하다. "나" 고리(`[data-me-ring]`)와는 다른 요소다 |
| 받지 못한 토스트 | 창(`role=dialog`) 밖의 버튼 "다시 시도…"(지금 `ActionToast`의 "다시 시도하기"도 맞는다). 앞의 글은 단언하지 않는다 |

## 문장 ↔ 테스트

이름의 `s01`–`s26`이 10-10 "테스트할 문장"의 번호다.

| 문장 | 파일 | 테스트 |
| --- | --- | --- |
| 1 모습과 이름 | `presence` | `s01_*`(함께한 사람, 주인, 주인 없는 시즌, 혼자인 주인, 혼자 시즌, 연출 뒤, 막 함께한 사람, 내 답 있음·나만 보기) |
| 2 없는 때, 닫힌·지난 시즌의 편지 | `presence` | `s02_*` |
| 3 질문이 셋 | `presence` | `s03_*`(받은 순서가 `position` 순서와 다를 때도) |
| 4 누르면 | `open-close` | `s04_*`(말을 누름, 키보드도) |
| 5 닫으면, 남기면 | `open-close` | `s04_s05_*`(새로고침 뒤에도), `s05_after_leaving_*` |
| 6 가리지 않음, 48px, 200% | `place` | `s06_*`(네 화면 × 8·22·40명) |
| 7 안내와 말 | `place` | `s07_*` |
| 8 글과 이름 | `presence` | `s08_*` |
| 9 목록을 처음 받는 중 | `waiting` | `s09_*` |
| 10 목록 실패 | `waiting` | `s10_*`(`503`, 끊김). 토스트가 떠 있는 동안 우체통을 덮어도 된다(PM 판단 2027-01-02) |
| 11 기다리는 사이 다른 것 | `waiting` | `s11_*`(트리, 얼굴, 초대, 시즌 탭 × 목록이 옴, 실패) |
| 12 두 번 누름 | `open-close`, `waiting` | `s12_*` |
| 13 요약을 모름 | `presence` | `s13_*` |
| 14 새로고침 | `open-close` | `s14_*` |
| 15 남긴 뒤 목록 실패 | `results` | `s15_*` |
| 16 `401` 뒤 같은 계정 | `results` | `s16_*` |
| 17 A → B | `account` | `s17_*`, `mailbox_follows_the_account_*` |
| 18 닫힘·지난 거절 | `results` | `s18_*`, `edit_refused_*` |
| 19 내 답 읽기 닫기 | `open-close` | `s04_s19_*` |
| 20 장면 높이, 안전 영역 | `place` | `s20_*`. main에서 잰 값과 견준다 |
| 21 나만 보기, 지움, 실패 | `results`, `presence` | `s21_*`, `making_it_private_*`, `deleting_it_*` |
| 22 튕김의 박자 | `bounce` | `s22_*` |
| 23 섬과 이어 감, 움직임 줄이기 | `bounce` | `s23_*`("정지", 읽기 시트, 편지지, 탭 숨음) |
| 24 튕기는 중 누름 | `bounce` | `s24_*` |
| 25 지난 시즌이 되는 시각 | `presence` | `s25_*` |
| 26 토끼와 눈싸움 | `place` | `s26_*` |
| 10-9 이름표가 말보다 위 | `place` | `name_tags_are_shown_above_*` |
| 둘러보기 중 누름(`02-yard-before.md` "넘기기와 건너뛰기") | `open-close` | `press_on_the_mailbox_during_the_first_tour_bubble_*`, `press_on_the_mailbox_during_the_last_tour_bubble_*`(요소가 아니라 화면의 좌표를 누른다) |
| 글 13px, 누르는 것 48px, 대비 4.5 | `place` | `words_and_mailbox_meet_*`. 말이 보이는 마당에서 잰다 |
| 눌린 모양(`mailbox-values.md` 7절) | `open-close` | `mailbox_looks_pressed_while_it_is_held_down_*`. 바뀌는 것과 자리만 본다 |
| 10-9 겹치면 안내가 위 | `place` | `s07_words_wait_for_the_tour_bubbles_*`. 네 화면에서는 둘러보기가 우체통과 겹치지 않는다. 우체통을 말풍선 자리로 잠깐 옮겨 본다 |
| "기다리는 동안" 표의 나머지   | `waiting`, `account`                          | `reload_while_waiting_*`, `session_that_ends_*`, `logout_in_another_tab_*`, `another_account_*`, `text_of_another_account_*`(누름, 앞으로 가기)                        |
| "편지지가 열린 뒤" 표의 나머지 | `results`, `open-close`                       | `edit_refused_*`, `failed_leave_*`, `answer_already_left_*`, `text_refused_because_*`, `my answer opened from the line`, `forward_after_*`(남긴 뒤, 남기지 않고 뒤로 간 뒤) |
| 남김 성공의 반짝임(새 답, 고치기, 다시 남기기. `03-answer.md` 35줄, 119줄) | `sparkle` | `leaving_a_new_answer_*`(움직임 있음·줄이기 × 8명·15명, 없음 × 16명·40명), `saving_an_edit_of_a_visible_answer_*`, `leaving_a_private_answer_again_*`, `saving_an_edit_of_a_private_answer_does_not_sparkle`, `changing_my_answer_to_private_does_not_sparkle` |
| 앞으로 가기 × 계정이 바뀜 | `account` | `forward_after_the_account_changed_*`(지금 계정이 있고 다르면 열지 않음), `forward_after_logout_in_another_tab_*`, `forward_after_the_session_ended_*`(로그인 전에는 엶. PM 판단 12-30) |
| 앞으로 가기 × 내 답 있음 × 빈 글만 남음 | `open-close` | `forward_with_only_an_emptied_text_*` |

## 방식

- 가짜 API는 `../past-season-yard-293/helpers.ts`와 `../login-change/helpers.ts`(계정 여럿)의 것을 고치지 않고 쓴다.
- 앞으로·뒤로 가기는 Playwright의 `goForward`·`goBack`으로 한다. 기록이 옮겨진 것까지 기다린다. 잠깐 떴다 닫힌 글쓰기는 `watchWriter`가 적는다.
- 글씨 200%는 지금 있는 모든 글의 크기와 줄 간격을 두 배로 해서 만든다(`doubleText`).
- 때는 요청을 붙잡았다 푸는 것으로 만든다(`gateList`, `World.hold`). 화면의 타이머는 `page.clock`으로 돌린다.
- CSS 움직임은 `page.clock`을 따르지 않는다. 튕김의 박자는 움직임의 `currentTime`을 직접 옮겨 본다. 시간을 기다리지 않는다.
- "이어 센다"는 시각을 5초로 옮기고 세웠다 풀어, 5초보다 작아지지 않는 것으로 본다.
- 장면의 높이와 트리의 상자는 main(99735c21)에서 2027-01-02에 잰 값이다(`place`의 `MAIN_TREE`). main의 트리 자리가 바뀌면 다시 잰다.
- "답 목록을 받는 중인 마당"은 두 길로 만든다: 처음 목록이 실패한 뒤 다시 받는 중, 마당에서 막 로그인해 처음 목록을 받는 중.

## 보지 않는 것

- 마당에 처음 들어올 때 답 목록이 늦은 때의 우체통. 지금처럼 불러오는 화면이다(10-10, PM 판단 12-30).
- 우체통, 깃발, 편지의 그림과 눌린 모양, 튕김의 높이와 모양. 눈으로 본다. 모습은 `data-mailbox`로만 본다.
- 깃발이 우체통 단추의 상자 밖에 그려지는 것. 가림은 단추와 말의 상자로 본다.
- 반짝임의 모양, 색, 길이. 떴다가 사라지는 것만 본다(`sparkle`). 눈으로 본다.
- 16–30명의 얼굴. 누르는 자리가 아니다. 내 자리 표시만 본다.
- `401` 뒤 로그인해 이어 남긴 다음의 초점이 우체통인가. `body`가 아닌 것만 본다(문장 16에 없다).
- "마당의 첫 단추"가 어느 단추인가. 초점이 `body`가 아닌 것만 본다.
- 기다리는 사이 "관리"를 엶. 마당을 떠나는 길은 시즌 탭으로 본다.
- WebKit의 아래 안전 영역. Chromium에서만 `Emulation.setSafeAreaInsetsOverride`로 만든다. 아이폰 실기기에서 본다.
- WebKit에서 남기기가 실패한 뒤 Esc로 닫기(#896). `s21_closing_after_a_failed_leave_*__esc`만 WebKit에서 건너뛴다. ×와 뒤로 가기는 돈다.
- 진짜로 숨은 탭. `visibilityState`와 `visibilitychange`로 흉내 낸다.
