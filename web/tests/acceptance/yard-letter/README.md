> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #871 첫 조각), 2026-12-30. 상태: 구현 있음(PR #904). QA 1차 반려(675b4e91)의 시험을 더함.

# 인수 테스트: 마당 아래 "공개일 질문" 봉투 줄

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/reading-together-871.md` 10-3(마당 칸), 10-9, 10-10. 기대는 명세: #755(`login-change-754.md`), #870(내 답 읽기), `09-past-season.md`.

실행(`web/`): `npx playwright test tests/acceptance/yard-letter --project=chromium-390 --workers 2`

## 구현이 맞춰야 할 공개 이름

| 것               | 약속                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| 줄               | 버튼 하나(`role=button`). 접근 이름에 "공개일 질문"과 질문의 전체 글이 있다. 차례와 사이 글자는 정하지 않는다     |
| 줄이 없음        | "공개일 질문" 이름의 버튼이 문서에 없다. 화면 읽기에서 가린 것도 없다. 마당에 질문 글도 없다                       |
| 장면             | 트리 버튼을 담은 가장 가까운 상자의 큰 그림(canvas·svg·img). 줄은 그 아래에 있다. 장면의 크기는 정하지 않는다 |
| 기다리는 중      | 줄에 `aria-busy="true"`. 끝나면 `true`가 아니다                                                                  |
| 반짝임 | 내 장식(`[data-me-ball]`)에 겹치는 새 요소(장식의 단추 안이어도 된다). 글이 없고 장식의 세 배보다 작다. 사라지면 문서에 없거나 투명하다. "나" 고리(`[data-me-ring]`)와는 다른 요소다 |
| 받지 못한 토스트 | 창(`role=dialog`) 밖의 버튼 "다시 시도…"(지금 `ActionToast`의 "다시 시도하기"도 맞는다). 앞의 글은 단언하지 않는다 |

## 문장 ↔ 테스트

이름의 `s01`–`s20`가 10-10 "테스트할 문장"의 번호다.

| 문장                          | 파일                                          | 테스트                                                                                                                 |
| ----------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1 줄 하나, 답 뒤에도 같음     | `presence`                                    | `s01_*`(함께한 사람, 주인, 주인 없는 시즌, 혼자인 주인, 혼자 시즌, 연출 뒤, 막 함께한 사람)                                         |
| 2 줄이 없는 때                | `presence`                                    | `s02_*`(닫힘, 지난 시즌, 함께하지 않음, 나만 보는 답만, 로그인 전, 공개 전, 질문 0개, 글이 `null`, 연 채 공개 시각이 됨) |
| 3 셋이어도 하나               | `presence`                                    | `s03_*`(받은 순서가 `position` 순서와 다를 때도)                                                                                                            |
| 4 누르면                      | `open-close`                                  | `s04_*`                                                                                                                |
| 5 뒤로 가기, 남긴 뒤          | `open-close`                                  | `s04_s05_*`, `s05_after_leaving_*`                                                                                     |
| 6 겹침, 48px                  | `place`                                       | `s06_*`(네 화면 크기 × 15명·40명·200자 질문. 글씨 200%)                                                                            |
| 20 장면 아래의 칸 | `place` | `s20_*`(390×844, 360×600, 320×568 × 8명, 40명, 40명과 200자 질문. 줄이 없으면 장면이 화면 끝까지) |
| 7 안내, 둘러보기              | `place`                                       | `s07_*`                                                                                                                |
| 8 수·"새"·"아직" 없음         | `presence`                                    | `s08_*`                                                                                                                |
| 9 목록이 늦음                 | `waiting`                                     | `s09_*`(다시 받는 중, 처음 받는 중 × 내 답 없음·보임·나만 보기)                                                          |
| 10 목록 실패                  | `waiting`                                     | `s10_*`(`503`, 끊김)                                                                                                   |
| 11 기다리는 사이 다른 것      | `waiting`                                     | `s11_*`(트리, 얼굴, 초대, 시즌 탭 × 목록이 옴, 실패)                                                                    |
| 12 두 번 누름                 | `open-close`, `waiting`                       | `s12_*`(처음 목록을 받는 중에도 요청 하나)                                                                                                                |
| 13 요약 받는 중, 실패         | `presence`                                    | `s13_*`                                                                                                                |
| 14 새로고침                   | `open-close`                                  | `s14_*`(닫기, 저장, 남기기 뒤 초점은 줄)                                                                                                                |
| 15 남긴 뒤 목록 실패          | `results`                                     | `s15_*`                                                                                                                |
| 16 `401` 뒤 같은 계정         | `results`                                     | `s16_*`                                                                                                                |
| 17 A → B                      | `account`                                     | `s17_*`(알림이 오지 않음, 아직 안 옴, 확인 중)                                                                          |
| 18 닫힘·지난 거절             | `results`                                     | `s18_*`                                                                                                                |
| 19 내 답 읽기 닫기            | `open-close`                                  | `s04_s19_*`                                                                                                            |
| "기다리는 동안" 표의 나머지   | `waiting`, `account`                          | `reload_while_waiting_*`, `session_that_ends_*`, `logout_in_another_tab_*`, `another_account_*`, `text_of_another_account_*`(누름, 앞으로 가기)                        |
| "편지지가 열린 뒤" 표의 나머지 | `results`, `open-close`                       | `edit_refused_*`, `failed_leave_*`, `answer_already_left_*`, `text_refused_because_*`, `my answer opened from the line`, `forward_after_*`(남긴 뒤, 남기지 않고 뒤로 간 뒤) |
| 남김 성공의 반짝임(새 답, 고치기, 다시 남기기. `03-answer.md` 35줄, 119줄) | `sparkle` | `leaving_a_new_answer_*`(움직임 있음·줄이기 × 8명·15명, 없음 × 16명·40명), `saving_an_edit_of_a_visible_answer_*`, `leaving_a_private_answer_again_*`, `saving_an_edit_of_a_private_answer_does_not_sparkle`, `changing_my_answer_to_private_does_not_sparkle` |
| 앞으로 가기 × 계정이 바뀜 | `account` | `forward_after_the_account_changed_*`(지금 계정이 있고 다르면 열지 않음), `forward_after_logout_in_another_tab_*`, `forward_after_the_session_ended_*`(로그인 전에는 엶. PM 판단 12-30) |
| 앞으로 가기 × 내 답 있음 × 빈 글만 남음 | `open-close` | `forward_with_only_an_emptied_text_*` |

## 방식

- 가짜 API는 `../past-season-yard-293/helpers.ts`와 `../login-change/helpers.ts`(계정 여럿)의 것을 고치지 않고 쓴다.
- 앞으로·뒤로 가기는 Playwright의 `goForward`·`goBack`으로 한다. 기록이 옮겨진 것까지 기다린다. 잠깐 떴다 닫힌 글쓰기는 `watchWriter`가 적는다.
- 글씨 200%는 지금 있는 모든 글의 크기와 줄 간격을 두 배로 해서 만든다(`doubleText`). 이 때는 마당을 내려 봐도 되므로 줄이 화면 안에 다 드는지는 보지 않는다(10-9).
- 때는 요청을 붙잡았다 푸는 것으로 만든다(`gateList`, `World.hold`). 화면의 타이머는 `page.clock`으로 돌린다.
- "답 목록을 받는 중인 마당"은 두 길로 만든다: 처음 목록이 실패한 뒤 줄이 다시 받는 중, 마당에서 막 로그인해 처음 목록을 받는 중.

## 보지 않는 것

- 마당에 처음 들어올 때 답 목록이 늦은 때의 줄. 지금처럼 불러오는 화면이다(10-10, PM 판단 12-30).
- 반짝임의 모양, 색, 길이. 떴다가 사라지는 것만 본다(`sparkle`). 눈으로 본다.
- 줄의 높이, 여백, 색, 눌린 모양. 디자인이 정한다.
- 줄과 트리 버튼 상자 전체의 겹침. 가운데만 본다(문장 6).
- `401` 뒤 로그인해 이어 남긴 다음의 초점이 줄인가. `body`가 아닌 것만 본다(문장 16에 없다).
- 문장 18의 "마당의 첫 단추"가 어느 단추인가. 초점이 `body`가 아닌 것만 본다.
- 기다리는 사이 "관리"를 엶. 마당을 떠나는 길은 시즌 탭으로 본다.
- WebKit의 아래 안전 영역. Chromium에서만 `Emulation.setSafeAreaInsetsOverride`로 만든다. 아이폰 실기기에서 줄이 홈 막대 위 8px인지 본다.
- 줄이 생기거나 없어질 때 장면이 늘어나는 움직임이 없는 것. 끝난 자리만 본다. 눈으로 본다.
